import type { GridFind } from "./grid-find";
import type { GridColumnsView } from "./use-grid-view";
import { cn } from "@/lib/utils/cn";
import { isMacPlatform } from "@/lib/utils/platform";

import type { EditBarAction, EditBarButton } from "./edit-bar";
import type { GridCell } from "./grid-cursor";
import type { GridLayout, GridSelection } from "./grid-selection";
import type { QueryColumn, QueryRow } from "./query.schema";
import type { EditAccess } from "./cell-editing";
import type { ChangeOrigin, EditValue, PendingEdits } from "./record-edits";
import { recordsCopy } from "./records.copy";
import type { RecordsSort } from "./table-sql";

const shortcutCopy = recordsCopy.edit.shortcuts;

/**
 * O que uma linha da grade mostra das pendências (RN-EDIT-004): lida do banco ou nova, marcada para exclusão (riscada), as células
 * alteradas com o valor novo (a lida mostra o valor lido riscado ao lado) e a que falhou no último Salvar (destacada).
 */
export type RowMark = { kind: "read" | "new"; deleted: boolean; pending: ReadonlyMap<number, EditValue>; failed: boolean };

/**
 * O fundo da linha excluída no passar do mouse: o vermelho a 10% sobre a superfície elevada (o mesmo 10% do repouso, sobre outro fundo). Mais que 10% sobre
 * o elevado reprova o texto vermelho em 4,5:1 (Dracula, Nord e Kanagawa), por isso a que também falhou tem o seu abaixo.
 */
const deletedHover = "hover:bg-[color-mix(in_srgb,var(--color-danger)_10%,var(--color-raised))]";

/** O passar do mouse da excluída que também falhou: mantém o 12% (o tom mais forte) sobre a metade do caminho entre o painel e o elevado, onde o texto ainda passa em 4,5:1. */
const deletedFailedHover = "hover:bg-[color-mix(in_srgb,var(--color-danger)_12%,color-mix(in_srgb,var(--color-raised)_50%,var(--color-panel)))]";

/** As classes que a marca da linha dá à linha da grade (`row`), ao número dela (`number`) e a cada célula (`cell`). */
export type RowMarkClasses = { row: string; number: string; cell: string };

/**
 * RN-EDIT-004 e 015: como a grade pinta a linha pela marca. A marcada para exclusão fica riscada e vermelha: o texto das células em `text-danger` com
 * `line-through`, o número da linha também, e um tom de vermelho no fundo (`bg-danger/10`; o passar do mouse troca o fundo elevado pelo mesmo vermelho sobre ele,
 * para a linha seguir vermelha). A que falhou no último Salvar tem o tom mais forte (`bg-danger/15`) e o número em negrito vermelho; a excluída que também falhou
 * mostra as duas coisas, com o tom a 12%, o máximo em que o texto vermelho ainda passa em 4,5:1 sobre o painel em todos os temas, também no passar do mouse
 * (`globals.test.ts` lê os tons destas próprias classes e confere o contraste).
 * A célula escolhida (`bg-selected`, que a grade põe por célula) e a ativa (o contorno) vêm por cima: a escolha cobre o tom, e o texto vermelho passa sobre ela.
 * `rowChosen`: a linha tem células escolhidas, e o número dela fica destacado.
 */
export function rowMarkClasses(mark: RowMark | undefined, rowChosen: boolean): RowMarkClasses {
  const deleted = mark?.deleted === true;
  const failed = mark?.failed === true;
  const row = deleted ? (failed ? `bg-danger/12 ${deletedFailedHover}` : `bg-danger/10 ${deletedHover}`) : cn("hover:bg-raised", failed && "bg-danger/15");

  return {
    row,
    number: cn(rowChosen && "bg-selected font-semibold text-ink group-hover:bg-selected", deleted && "text-danger line-through", failed && "font-semibold text-danger"),
    cell: deleted ? "text-danger line-through" : "",
  };
}

/**
 * RN-GRADE-021: o botão de ordenar do cabeçalho, pelo mesmo caminho do "Ordenar" do menu (RN-TABELA-010 nos Registros, RN-GRADE-011 no resultado): a ordem
 * aplicada (a seta fica à vista na coluna dela, quando é de uma coluna só), o motivo de ele não valer agora (o mesmo do "Ordenar" do menu, nulo quando vale)
 * e o clique, que segue o ciclo crescente, decrescente e sem ordem para a coluna dele (pelo nome).
 */
export type HeaderSort = { applied: RecordsSort | null; reason: string | null; onSort: (column: string) => void };

/**
 * O campo de edição aberto numa célula, com o texto que está nele. RN-EDIT-017: `touched` diz se o texto mudou desde que o campo abriu (uma tecla, colar,
 * apagar; começar a digitar já é mexer); `hint`, para quantas células a edição vale ("Vale para as 37 células escolhidas da coluna preco."), nula com uma só.
 */
export type CellEditorState = GridCell & { draft: string; touched?: boolean; hint?: string | null };

/** O estado do painel "Valor" (F7), que exibe o conteúdo da célula ativa ao lado da grade de resultados. */
export type CellValueViewerState = {
  open: boolean;
  active: GridCell | null;
  column: QueryColumn | null;
  value: string | null;
  editable?: EditAccess;
  setNullAccess?: EditAccess;
  onCommitValue?: (value: string | null) => void;
  onClose: () => void;
};

/**
 * A edição que a vista Registros e a aba de consulta entregam à grade (RN-EDIT-001). A grade só desenha e avisa: quem decide o que cada célula
 * permite e o que cada ação faz é `use-record-edits.ts`, com as funções puras de `record-edits.ts`, `cell-editing.ts` e `cell-menu.ts`.
 */
export type GridEditing = {
  /** As linhas da grade: as lidas e, depois delas, as novas. */
  rows: readonly QueryRow[];
  /**
   * RN-GRADE-001: a seleção e a grade de agora (`grid-selection.ts`). A grade desenha as células escolhidas por elas (`rowChosen`, `selectedColumns`), e cada
   * gesto do ponteiro e do teclado muda a seleção pela função pura que recebe a de agora (`onSelection`).
   */
  selection: GridSelection;
  layout: GridLayout;
  onSelection: (change: (selection: GridSelection, layout: GridLayout) => GridSelection) => void;
  /** A seleção está mudando (o arraste, a tecla com Shift): a contagem da barra só muda quando ela para (`false`, ao soltar o botão ou a tecla). */
  onSelecting: (selecting: boolean) => void;
  /** RN-GRADE-001: a contagem da barra do resultado, com mais de uma célula escolhida ("3 linhas escolhidas", "12 células escolhidas"); nula sem isso. */
  status: string | null;
  /** As alterações não salvas: sem nenhuma, o Ctrl+S da grade segue para quem o trata (`savesEdits`). */
  pending: number;
  /** As marcas das linhas com pendência, pela posição na grade. */
  marks: ReadonlyMap<number, RowMark>;
  active: GridCell | null;
  editor: CellEditorState | null;
  /**
   * A dica do cabeçalho de cada coluna (RN-EDIT-002): o motivo de ela não se editar e, num resultado de junção, a tabela e a coluna que a
   * editável altera; nulo enquanto o catálogo não respondeu.
   */
  columnHints: readonly (string | null)[] | null;
  /** Descrição/comentário de cada coluna no catálogo do banco, para aparecer na dica do cabeçalho abaixo de nome e tipo. */
  columnDescriptions?: readonly (string | null)[] | null;
  /** As colunas que não se editam, marcadas no cabeçalho ("somente leitura", como no canvas): só na aba de consulta, com o catálogo respondido. */
  columnReadOnly?: readonly boolean[] | null;
  /** Colunas que compõem a chave primária virtual ativa: exibe ícone de chave no cabeçalho e dica com a lista de colunas. */
  columnVirtualKeys?: readonly (string | null)[] | null;
  /**
   * RN-EDIT-018: as alterações da coluna inteira pendentes, por coluna (o valor e a dica do cabeçalho): a grade desenha a célula daquela coluna em cada linha
   * lida com o valor novo e o lido riscado ao lado, e o cabeçalho ganha a marca. O MESMO mapa enquanto as pendências não mudam; nulo sem nenhuma.
   */
  columnPending?: ReadonlyMap<number, { value: EditValue; hint: string; uncertain: boolean }> | null;
  /** O clique numa célula: ela é a ativa e a seleção (`select`). */
  onActivate: (cell: GridCell) => void;
  /** Abrir o campo na célula: duplo clique, F2, Enter, ou começar a digitar (`initial` substitui o valor). */
  onEdit: (cell: GridCell, initial?: string) => void;
  /** Alternar valor booleano na célula (Espaço / clique na caixinha `[x]` / `[ ]`), respeitando permissões e seleção. */
  onToggleBoolean?: (cell: GridCell) => void;
  onDraft: (text: string) => void;
  /** Confirmar o campo (Enter, o botão, sair dele); com Tab e Shift+Tab, passar à próxima célula editável. */
  onCommit: (move?: 1 | -1) => void;
  onCancel: () => void;
  /**
   * O menu da grade: o ponto do clique, ou o pé da célula quando veio do teclado. O botão direito numa célula fora da seleção a escolhe antes; dentro dela, a
   * seleção fica, e ela passa a ser a ativa (RN-GRADE-004).
   */
  onMenu: (cell: GridCell, point: { x: number; y: number }, keyboard: boolean) => void;
  /** O botão direito no número da linha: fora da seleção, escolhe a linha inteira antes; dentro dela, deixa como está; e abre o menu (RN-GRADE-001). */
  onRowMenu: (row: number, point: { x: number; y: number }) => void;
  /**
   * RN-GRADE-021: o botão direito no nome da coluna: fora das colunas inteiras escolhidas, escolhe a coluna antes; entre elas, deixa como está; e abre o menu
   * com a célula ativa naquela coluna (`contextColumn`).
   */
  onColumnMenu: (column: number, point: { x: number; y: number }) => void;
  /** RN-GRADE-021: o botão de ordenar do cabeçalho; sem ele, o cabeçalho não tem o botão, e o nome ocupa tudo (as abas guardadas do script, RN-SQL-023). */
  sort?: HeaderSort;
  /** RN-GRADE-002 e RN-SQL-017: Ctrl+C com o foco na grade copia a seleção, com o valor completo das células cortadas. Sem célula ativa, nada. */
  onCopy: () => void;
  /** RN-GRADE-003: Ctrl+Shift+C abre o "Copiar avançado…", quando a grade o tem; sem célula ativa, nada. */
  onCopyAdvanced?: () => void;
  /** RN-EDIT-015: o Delete sozinho, com alguma célula escolhida (menos colunas inteiras), marca na hora para exclusão as linhas da seleção, as do Alt+Delete. */
  onDeleteRows: () => void;
  /** Ctrl+S com o foco na grade. */
  onSave: () => void;
  /** Ctrl+Z (Cmd+Z no macOS) com o foco na grade: desfaz a última alteração pendente (e descarta tudo ao desfazer a última sobrando). */
  onUndo?: () => void;
  /** Alt+Insert com o foco na grade (RN-EDIT-015). */
  onNewRow: () => void;
  /** Ctrl+Alt+Insert com o foco na grade: duplica as linhas da seleção (RN-EDIT-015 e 016). */
  onDuplicateRow: () => void;
  /** Alt+Delete com o foco na grade: exclui as linhas da seleção (RN-EDIT-015). */
  onDeleteRow: () => void;
  /**
   * RN-GRADE-013: F11 com o foco na grade abre o menu da célula ativa com o submenu "Filtrar" aberto (`menu`), e Ctrl+F11 abre direto o
   * "Filtrar por valor…" (`values`). Só existe na grade que tem campo de filtro.
   */
  onFilter?: (cell: GridCell, point: { x: number; y: number }, mode: "menu" | "values") => void;
  /**
   * RN-EDIT-013 e 014: a barra de edição, com os quatro botões (`editBar`) e o que cada um faz sobre a célula ativa. A área de resultado a desenha onde a
   * grade tem a edição: no rodapé dos Registros e numa linha própria sob a grade do resultado da aba de consulta e das abas do script.
   */
  bar: { buttons: readonly EditBarButton[]; onAction: (id: EditBarAction) => void };
  /** As colunas à vista, a ordem delas e as ocultas, e o que a pessoa faz com elas (RN-GRADE-024 a 027). */
  columnsView?: GridColumnsView;
  /**
   * O valor que a grade mostra numa célula, pela posição dela no resultado: a pendência, quando há (a da coluna inteira também), o preenchido na linha nova e o
   * lido no resto. Identidade estável enquanto as linhas e as pendências não mudam (a lista das linhas lidas cresce no lugar: `layout.read` diz quantas são).
   */
  valueAt?: (row: number, column: number) => EditValue;
  /** RN-GRADE-028 e 029: a barra de localizar, quando a grade a tem. */
  find?: GridFind;
  /** RN-GRADE-028: as células achadas, por linha (as colunas de cada uma, na ordem da grade). O mesmo mapa enquanto a busca não muda. */
  found?: ReadonlyMap<number, readonly number[]>;
  /** RN-GRADE-030: "Carregar todas"; nulo sem linhas a carregar, na aba guardada e na fixada. `busy`: as linhas já estão vindo. */
  loadAll?: { busy: boolean; onLoad: () => void } | null;
  /** RN-GRADE-031: a visão de registro no lugar da grade. */
  recordView?: { open: boolean; onToggle: () => void };
  /** RN-GRADE-032: o painel de cálculo ao lado da grade, no lugar do painel "Valor". */
  calc?: { open: boolean; onToggle: () => void };
  /** RN-GRADE-025 e 027: abrir o "Escolher colunas…" e o "Ir para a coluna…". */
  onChooseColumns?: () => void;
  onGoToColumn?: () => void;
  /** RN-GRADE-027: a coluna que o "Ir para a coluna…" pediu; a cada pedido (`seq`) a grade rola até ela, também sem linhas. */
  columnAsked?: { column: number; seq: number } | null;
  /** RN-GRADE-028: a busca foi à célula ativa: a cada vez a grade rola até ela, também quando ela já era a ativa. */
  revealSeq?: number;
  /** RN-GRADE-022: a escolha é de colunas inteiras, também com linhas ocultas, quando `selection` é a das células à vista delas. */
  columnsChosen?: boolean;
  /** Muda quando uma linha lida pode ter mudado de lugar: o "Salvar" que tirou linhas. */
  rowsPlace?: number;
  /** RN-GRADE-030: Alt+End. Sem linhas a carregar não faz nada; o que impede de carregar vai à faixa. */
  onLoadAll?: () => void;
  /** Alterna a exibição do painel "Valor" (F7) ao lado da grade de resultados. */
  onToggleValueViewer?: () => void;
  /** Estado do painel "Valor" (F7), exibido ao lado da grade quando `open === true`. */
  valueViewer?: CellValueViewerState;
};

/**
 * RN-EDIT-004: Ctrl+S (Cmd+S) com o foco na grade salva as alterações, quando há alguma. Sem nenhuma, ou com Shift, a tecla segue para quem a trata:
 * na aba de consulta, salvar o script e "Salvar como" (RN-SCRIPT-001).
 */
export function savesEdits(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, pending: number): boolean {
  return pending > 0 && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "s";
}

type KeyEvent = { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean };

/**
 * Ctrl+Z (Cmd+Z no macOS) com o foco na grade desfaz a última alteração pendente (sem Shift nem Alt).
 * Sem nenhuma pendência, a tecla segue normalmente.
 */
export function undoesEdits(event: KeyEvent, pending: number): boolean {
  return pending > 0 && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z";
}

/**
 * RN-GRADE-002: Ctrl+C (Cmd+C) com o foco na grade copia a seleção. Com Shift é o copiar avançado (RN-GRADE-003, `copiesAdvanced`), e com Alt não é cópia:
 * a tecla segue.
 */
export function copiesCell(event: KeyEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "c";
}

/** RN-GRADE-003: Ctrl+Shift+C (Cmd+Shift+C) abre o "Copiar avançado…"; com Alt não (o Ctrl+Shift+Alt+C do DBeaver, que repete o último, fica para depois). */
export function copiesAdvanced(event: KeyEvent): boolean {
  return (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "c";
}

/** RN-GRADE-001: Ctrl+A (Cmd+A) escolhe todas as linhas da grade. */
export function selectsAll(event: KeyEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "a";
}

/** RN-GRADE-001: Shift+Espaço escolhe as linhas inteiras das células escolhidas (e por isso não abre o campo de edição com um espaço, RN-EDIT-001). */
export function selectsRows(event: KeyEvent): boolean {
  return event.key === " " && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
}

/**
 * RN-GRADE-022: Ctrl+Espaço escolhe as colunas inteiras das células escolhidas. No macOS é o Control+Espaço, como no Excel (o Cmd+Espaço é do sistema): a
 * tecla é a mesma, o Control, nas duas plataformas. Não abre o campo de edição com um espaço (RN-EDIT-001).
 */
export function selectsColumns(event: KeyEvent): boolean {
  return event.key === " " && event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/**
 * RN-EDIT-015: o Delete sozinho, sem Ctrl, Alt, Shift nem Cmd, que marca para exclusão as linhas das células escolhidas, sem perguntar. No macOS, a tecla "delete" (a de apagar para trás,
 * `Backspace`) e o fn+delete (`Delete`) também, sozinhas.
 */
export function deletesRows(event: KeyEvent, platform: string): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  return event.key === "Delete" || (isMacPlatform(platform) && event.key === "Backspace");
}

/**
 * RN-GRADE-013: F11 abre o submenu "Filtrar" na célula ativa, e Ctrl+F11 (Cmd+F11) abre o "Filtrar por valor…". Com Shift ou Alt não é o
 * filtro: a tecla segue.
 */
export function filterKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): "menu" | "values" | null {
  if (event.key !== "F11" || event.shiftKey || event.altKey) return null;
  return event.ctrlKey || event.metaKey ? "values" : "menu";
}

/**
 * RN-GRADE-012: F5 atualiza (os Registros lidos de novo, o resultado executado de novo, a Estrutura e o Diagrama recarregados, o nó do navegador), como
 * no DBeaver. Só a tecla sozinha: Ctrl+F5 e Shift+F5 também não recarregam a janela (o processo principal as segura), mas não atualizam nada.
 */
export function refreshKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return event.key === "F5" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/** F7 sozinho (sem modificadores) alterna o painel "Valor" da célula ativa, igual ao DBeaver. */
export function valueViewerKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return event.key === "F7" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/** As ações da linha que têm atalho com o foco na grade (RN-EDIT-015): adicionar, duplicar e excluir. */
export type RowShortcut = "newRow" | "duplicateRow" | "deleteRow";

/**
 * RN-EDIT-015: os atalhos da linha com o foco na grade, como no DBeaver, com os modificadores exatos. Alt+Insert adiciona (sem Ctrl, Shift nem Cmd);
 * Ctrl+Alt+Insert duplica as linhas da seleção (sem Shift), conferido antes do Alt+Insert, que está dentro dele; Alt+Delete exclui as linhas da seleção
 * (sem Ctrl, Shift nem Cmd). No Windows o AltGr chega como Ctrl+Alt: com ele o Insert duplica, e o Delete não faz nada. No macOS o Option faz o
 * papel do Alt e o Cmd o do Ctrl: Option+Insert, Cmd+Option+Insert (e o Control+Option+Insert do DBeaver, sem Cmd) e Option+Delete, que é também a
 * tecla "delete" do Mac (a de apagar para trás, `Backspace`) e o fn+delete. Com Shift nada acontece: o Shift+Alt+Insert e o Ctrl+Shift+Alt+Insert do
 * DBeaver 26.1 ficam para depois. O Delete sozinho é `deletesRows`, que marca as linhas do mesmo modo, sem perguntar (RN-EDIT-015).
 */
export function rowShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }, platform: string): RowShortcut | null {
  if (!event.altKey || event.shiftKey) return null;
  const mac = isMacPlatform(platform);

  if (event.key === "Insert") {
    if (!event.ctrlKey && !event.metaKey) return "newRow";
    return (mac ? event.ctrlKey !== event.metaKey : event.ctrlKey && !event.metaKey) ? "duplicateRow" : null;
  }
  const deletes = event.key === "Delete" || (mac && event.key === "Backspace");
  return deletes && !event.ctrlKey && !event.metaKey ? "deleteRow" : null;
}

/** Um atalho como a tela o escreve (`label`, no menu e na dica) e como o leitor de tela o recebe (`aria`, o `aria-keyshortcuts`, nos nomes das teclas da web). */
export type EditShortcut = { label: string; aria: string };

/** RN-EDIT-013 e 015: os atalhos da edição como a plataforma os escreve: os mesmos no menu da célula e nas dicas da barra de edição (`navigator.platform`). */
export function editShortcuts(platform: string): Record<"edit" | RowShortcut, EditShortcut> {
  const mac = isMacPlatform(platform);
  return {
    edit: { label: shortcutCopy.edit, aria: "F2" },
    newRow: { label: mac ? shortcutCopy.newRowMac : shortcutCopy.newRow, aria: "Alt+Insert" },
    duplicateRow: mac ? { label: shortcutCopy.duplicateRowMac, aria: "Meta+Alt+Insert Control+Alt+Insert" } : { label: shortcutCopy.duplicateRow, aria: "Control+Alt+Insert" },
    deleteRow: mac ? { label: shortcutCopy.deleteRowMac, aria: "Alt+Backspace Alt+Delete" } : { label: shortcutCopy.deleteRow, aria: "Alt+Delete" },
  };
}

/** As linhas que a grade desenha: as lidas e, depois, as novas, com o que foi preenchido (o resto vazio, para o padrão da tabela). */
export function gridRowsOf(rows: readonly QueryRow[], edits: PendingEdits, columns: number): QueryRow[] {
  if (edits.added.length === 0) return rows as QueryRow[];
  return [...rows, ...edits.added.map((row) => Array.from({ length: columns }, (_, column) => row.values[column] ?? null))];
}

/** As marcas das linhas com pendência, pela posição na grade; `failedRow` é a da alteração que falhou no último Salvar. */
export function rowMarksOf(edits: PendingEdits, rowCount: number, failedRow: number | null): ReadonlyMap<number, RowMark> {
  const marks = new Map<number, RowMark>();
  const mark = (row: number, kind: RowMark["kind"]) => {
    const found = marks.get(row) ?? { kind, deleted: false, pending: new Map<number, EditValue>(), failed: false };
    marks.set(row, found);
    return found as { kind: RowMark["kind"]; deleted: boolean; pending: Map<number, EditValue>; failed: boolean };
  };

  for (const cell of edits.cells) mark(cell.row, "read").pending.set(cell.column, cell.value);
  for (const row of edits.deleted) mark(row, "read").deleted = true;
  edits.added.forEach((row, position) => {
    const found = mark(rowCount + position, "new");
    for (const [column, value] of Object.entries(row.values)) found.pending.set(Number(column), value ?? null);
  });
  if (failedRow !== null) mark(failedRow, failedRow >= rowCount ? "new" : "read").failed = true;

  return marks;
}

/** A linha da grade de uma alteração do pedido (a que falhou, para destacá-la), ou nula se ela não está mais lá. */
export function gridRowOf(origin: ChangeOrigin, edits: PendingEdits, rowCount: number): number | null {
  if (origin.kind === "row") return origin.row;
  // RN-EDIT-021: a coluna inteira não é de uma linha.
  if (origin.kind === "all") return null;
  const position = edits.added.findIndex((row) => row.id === origin.id);
  return position < 0 ? null : rowCount + position;
}
