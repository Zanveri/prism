import { Fragment, useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";

import { Button, RefreshIcon } from "@/components/ui";
import { pluginsCopy } from "@/lib/plugins/plugins.copy";
import type { AttributeDetailField, TableStructureEnrichment } from "@/lib/plugins/plugin-runtime";
import { cn } from "@/lib/utils/cn";

import { breakableParts, entryMark, visibleStructureSections, type EntryMark, type StructureSection } from "../../_lib/structure-sections";
import type { TablePermissionChange, TablePermissions } from "../../_lib/database-sessions.schema";
import { countRolesWithPermissions } from "../../_lib/table-permissions";
import { replicatesCopy } from "../../_lib/replicates.copy";
import type { Replicate } from "../../_lib/replicates.schema";
import type { DdlState } from "../../_lib/table-ddl";
import type { ColumnFill, LevelView, StructureColumn, StructureForeignKey, StructureIndex } from "../../_lib/table-structure";
import { workbenchCopy } from "../../_lib/workbench.copy";
import { SqlViewer } from "../generate-sql/sql-viewer";
import { PermissionsSection } from "./permissions-section";
import { ReplicatesSection } from "./replicates-section";
import { StructureNav, structurePanelId, structureTabId, type NavEntry } from "./structure-nav";
import { useNavOrientation } from "./use-nav-orientation";

const copy = workbenchCopy.tableTab;
const text = copy.structure;

/**
 * As células da tabela, na medida do canvas (`TabelaDetalhe`): cabeçalho de 36 px com o texto de 12 px, linhas de 36 px no mínimo. O cabeçalho fica fixo no topo
 * da rolagem da seção (`sticky`, o que pede `border-separate`: com `border-collapse` a borda de baixo dele rolaria embora).
 *
 * **Nada de barra horizontal na tabela, e nada cortado: o texto quebra.** As células de texto (nome, tipo, colunas, referência) levam `wrap-anywhere`, que
 * quebra nos espaços e, só se uma palavra sozinha não cabe, no meio dela; e é `anywhere`, e não `break-word`, porque só ele diminui a largura mínima da
 * célula, e então a tabela cabe no painel em vez de empurrá-lo. Escolhi quebrar, e não cortar com reticências e `title`, porque o que mais importa num
 * nome de restrição ou de índice é o fim dele (`..._system_id`, `..._systems_id`), e ele seria o que as reticências esconderiam. Os nomes ainda ganham um ponto
 * de quebra depois de cada `_` e `.` (`Breakable`), para a linha cair entre as palavras; o `anywhere` fica como último recurso. As células de uma palavra só e
 * de largura conhecida (o número, "sim" e "não", a marca de chave) não quebram. O padrão é a exceção (`Fill`): uma expressão não tem tamanho, e o que passa de
 * duas linhas fica na dica.
 *
 * O navegador reparte a largura pelo tamanho do conteúdo, e um padrão comprido tomaria a do nome e a do tipo, que quebrariam no meio da palavra ("descric/ao").
 * Num painel que comporta (`@2xl`), as células dos dois guardam a largura da maior palavra delas (`wordWidth`), com teto.
 */
const headerCell = "sticky top-0 z-10 h-9 border-b border-border bg-raised px-4 text-left text-xs font-medium whitespace-nowrap text-muted";
const cell = "h-9 border-b border-selected px-4 py-2";
const textCell = cn(cell, "wrap-anywhere");
const mono = "font-mono";
/** A última linha não leva a divisória de baixo: o painel já tem a borda dele. */
const tableClass = "w-full border-separate border-spacing-0 text-sm [&_tbody_tr:last-child_td]:border-b-0";

/**
 * Formata o valor exibido na célula de uma coluna extra da Estrutura (ex.: "Descrição"):
 * se houver quebras de linha com conteúdo adicional, exibe apenas a primeira linha com reticências (`...`)
 * indicando que o usuário pode clicar na linha para abrir o drawer com a descrição completa.
 */
export function formatExtraCellPreview(value: string | null | undefined): { text: string; truncated: boolean } {
  if (!value) return { text: "", truncated: false };
  const normalized = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (!normalized.includes("\n")) {
    return { text: normalized, truncated: false };
  }
  const lines = normalized.split("\n");
  const firstIndex = lines.findIndex((line) => line.trim().length > 0);
  if (firstIndex === -1) return { text: "", truncated: false };
  const firstLine = lines[firstIndex]!.trim();
  const hasMoreLines = lines.slice(firstIndex + 1).some((line) => line.trim().length > 0);
  if (!hasMoreLines) {
    return { text: firstLine, truncated: false };
  }
  return { text: firstLine.endsWith("...") ? firstLine : `${firstLine}...`, truncated: true };
}

/** Um nome com um ponto de quebra depois de cada `_` e `.` (`breakableParts`): ao quebrar, a linha cai entre as palavras. O `<wbr>` não é caractere, e o texto é o mesmo. */
function Breakable({ text: value }: { text: string }) {
  return breakableParts(value).map((part, index) =>
    index === 0 ? (
      part
    ) : (
      <Fragment key={index}>
        <wbr />
        {part}
      </Fragment>
    ),
  );
}

/** A largura da maior palavra de uma célula, em caracteres, até `most`: a variável que `wordCell` lê. */
const wordWidth = (words: readonly string[], most: number) => ({ "--word": `${Math.min(Math.max(...words.map((word) => word.length)), most)}ch` }) as CSSProperties;
const wordCell = "@2xl:min-w-[calc(var(--word)+2rem)]";

/** A marca de chave: a primária no acento, a estrangeira no azul do canvas (o mesmo do PostgreSQL: o canvas não tem outro). */
function Keys({ keys }: { keys: StructureColumn["keys"] }) {
  return (
    <span className="flex gap-2 font-mono text-xs font-semibold">
      {keys.map((key) => (
        <span key={key} title={text.keys[key]} className={key === "PK" ? "text-accent" : "text-postgres"}>
          {key}
        </span>
      ))}
    </span>
  );
}

/**
 * O que preenche a coluna quando o valor não vem (RN-CAT-012): o padrão e a expressão da coluna gerada como o banco os descreve, na fonte de código, ou a
 * identidade. Cortado em duas linhas, com o texto inteiro na dica; a da identidade explica o que o banco faz.
 */
function Fill({ fill }: { fill: ColumnFill }) {
  if (fill === null) return null;

  const copy = text.columns.fill;
  switch (fill.kind) {
    case "default":
      return (
        <div title={fill.expression} className={cn("line-clamp-2", mono)}>
          {fill.expression}
        </div>
      );
    case "identity":
      return <div title={fill.always ? copy.identityAlwaysHint : copy.identityByDefaultHint}>{fill.always ? copy.identityAlways : copy.identityByDefault}</div>;
    case "generated":
      return fill.expression === null ? (
        <div>{copy.generatedByDatabase}</div>
      ) : (
        <div title={fill.expression} className="line-clamp-2">
          {copy.generated} <span className={mono}>{fill.expression}</span>
        </div>
      );
  }
}

/** O que a seção mostra no lugar da tabela: o carregando, o erro (a mensagem do banco, com "Tentar de novo") ou o vazio. Pronta, a tabela dela. */
function LevelBody({ view, empty, onRetry, children }: { view: LevelView; empty: string; onRetry: () => void; children: ReactNode }) {
  switch (view.kind) {
    case "loading":
      return (
        <p role="status" className="px-4 py-3 text-muted">
          {copy.loading}
        </p>
      );
    case "error":
      return (
        <div className="flex flex-col items-start gap-3 px-4 py-3">
          {/* A mensagem do banco, como veio (decisão 4 da seção 8): é texto, e pode ter várias linhas. */}
          <p className="break-words whitespace-pre-wrap text-danger">{view.message}</p>
          {view.sessionLost ? <p className="text-xs text-muted">{copy.sessionLost}</p> : null}
          <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" onClick={onRetry}>
            {copy.retry}
          </Button>
        </div>
      );
    case "empty":
      return <p className="px-4 py-3 text-muted">{empty}</p>;
    case "ready":
      return children;
  }
}

/**
 * O corpo da seção DDL (RN-TABELA-008): o `CREATE TABLE` que o Prism monta do catálogo, com o aviso de que não é o DDL do banco. É texto para ler e copiar: o
 * Prism não o executa. O aviso fica sempre à vista, e a primeira linha do texto copiado o repete. Sem saber se o objeto é tabela ou visão (a árvore da conexão
 * ainda não o mostrou, e o banco não devolveu o código de uma visão), o texto sai com o aviso de que pode ser uma visão.
 * As linhas compridas (a de uma chave estrangeira composta passa de 150 caracteres) quebram, em vez de rolar na horizontal: o botão copia o texto, e não a quebra.
 *
 * Uma visão não tem `CREATE TABLE`: a seção mostra o código que o banco guarda (RN-CAT-011), com o realce do SQL do banco. O foco não vai para ele: a seção abre
 * pela lista lateral, que anda pelas setas.
 */
function DdlBody({ ddl, onRetry }: { ddl: DdlState; onRetry: () => void }) {
  const warningId = useId();

  if (ddl.kind === "view") {
    return (
      <LevelBody view={ddl.level} empty={text.ddl.view.missing} onRetry={onRetry}>
        {null}
      </LevelBody>
    );
  }
  if (ddl.kind === "viewCode") {
    return (
      <div className="flex flex-col gap-3 px-4 py-3">
        <p className="text-xs text-muted">{text.ddl.view.hint}</p>
        <SqlViewer text={ddl.text} engine={ddl.engine} label={text.ddl.view.title} autoFocus={false} maxHeight="none" />
      </div>
    );
  }

  return (
    <>
      <p id={warningId} className="px-4 pt-3 text-xs text-muted">
        {text.ddl.warning}
      </p>
      {ddl.kind === "loading" ? (
        <p className="px-4 py-3 text-muted">{text.ddl.unavailable}</p>
      ) : ddl.kind === "empty" ? (
        <p className="px-4 py-3 text-muted">{text.ddl.empty}</p>
      ) : (
        <>
          {ddl.maybeView ? <p className="px-4 pt-2 text-xs text-accent">{text.ddl.maybeView}</p> : null}
          {/* `tabIndex`: o bloco é texto para ler e copiar, e o teclado e o leitor de tela precisam alcançá-lo. */}
          <pre tabIndex={0} aria-label={text.ddl.label} aria-describedby={warningId} className="px-4 py-3 font-editor text-[13px] leading-5 whitespace-pre-wrap wrap-anywhere text-body">
            {ddl.text}
          </pre>
        </>
      )}
    </>
  );
}

type Level<Row> = {
  view: LevelView;
  rows: Row[];
};

type StructureSectionsProps = {
  /** A seção escolhida na lista lateral (RN-TABELA-009): é a única que se desenha. */
  section: StructureSection;
  onSection: (section: StructureSection) => void;
  columns: Level<StructureColumn>;
  foreignKeys: Level<StructureForeignKey>;
  indexes: Level<StructureIndex>;
  /** Permissões da tabela (PostgreSQL): quando fornecido, a seção "Permissões" entra na lista lateral logo antes de DDL. */
  permissions?: {
    view: LevelView;
    data: TablePermissions | undefined;
    readOnly: boolean;
    onPreviewSql: (changes: readonly TablePermissionChange[]) => Promise<string[] | null>;
    onApply: (changes: readonly TablePermissionChange[]) => Promise<boolean>;
  };
  /** RN-REPL-008: os replicates da tabela, só no Informix: quando fornecidos, a seção "Replicates" entra na lista lateral logo antes de DDL. `empty`: o que dizer sem nenhum; `stopped`: a replicação está parada. */
  replicates?: Level<Replicate> & { empty: string; stopped: boolean; onOpen: (name: string) => void };
  /** O DDL aproximado (RN-TABELA-008), montado de tudo o que a Estrutura já carregou, e o botão de copiá-lo. */
  ddl: DdlState;
  onCopyDdl: (ddl: string) => void;
  /** RN-CAT-011: "Abrir no editor", do código da visão. */
  onOpenInEditor?: (sql: string) => void;
  fetching: boolean;
  onRefresh: () => void;
  /** "Ver no diagrama", do canvas (`TabelaDetalhe`). */
  onOpenDiagram: () => void;
  /** "Tentar de novo": refaz as listas, e abre outra sessão da árvore se a API já não conhece a que elas usavam. */
  onRetry: () => void;
  /** Nome da tabela para exibir em maiúsculas (ex.: PCAORD) quando houver enriquecimento de informações/descrições. */
  tableName?: string;
  /** Mostra a coluna "Descrição" do catálogo (em bancos que suportam comentários de coluna, como PostgreSQL, Db2 e MySQL). */
  showDescription?: boolean;
  /** Enriquecimento de plugins de terceiros ou descrições internas (descrição da tabela, colunas extras e detalhes do atributo). */
  enrichment?: TableStructureEnrichment | null;
  selectedColumn?: string | null;
  onSelectColumn?: (columnName: string | null) => void;
};

/** O nome de cada seção na lista lateral e o título dela no painel: um para cada seção, ou o tipo reclama. */
const entryLabels: Record<StructureSection, string> = { columns: text.columns.title, foreignKeys: text.foreignKeys.title, indexes: text.indexes.title, permissions: text.permissions.title, replicates: replicatesCopy.title, ddl: text.ddl.entry };
const sectionTitles: Record<StructureSection, string> = { columns: text.columns.title, foreignKeys: text.foreignKeys.title, indexes: text.indexes.title, permissions: text.permissions.title, replicates: replicatesCopy.title, ddl: text.ddl.title };

/**
 * O que a Estrutura desenha (RN-TABELA-003 e 009), só de propriedades: à esquerda a lista de seções (Colunas, Chaves estrangeiras, Índices e DDL, cada uma com a
 * contagem), à direita só a seção escolhida, que ocupa toda a largura e a altura que sobram. O cabeçalho da seção (o título e os botões "Ver no diagrama",
 * "Atualizar" e, no DDL, "Copiar") fica fora da rolagem; o corpo rola na vertical, com o cabeçalho da tabela fixo no topo. Cada seção tem o estado dela (carregando,
 * erro com "Tentar de novo", vazio ou a tabela), e uma lista que falha não esconde as outras: a entrada dela só ganha a marca de aviso, e continua clicável.
 */
export function StructureSections({
  section,
  onSection,
  columns,
  foreignKeys,
  indexes,
  permissions,
  replicates,
  ddl,
  onCopyDdl,
  onOpenInEditor,
  fetching,
  onRefresh,
  onOpenDiagram,
  onRetry,
  tableName,
  showDescription = false,
  enrichment,
  selectedColumn,
  onSelectColumn,
}: StructureSectionsProps) {
  // Um id por Estrutura montada: com duas abas de tabela montadas, ids fixos fariam o painel da segunda ser nomeado pela entrada da primeira.
  const idBase = useId();
  const list = useRef<HTMLDivElement>(null);
  const tableContainer = useRef<HTMLDivElement>(null);
  const orientation = useNavOrientation(list);

  const marks: Record<StructureSection, EntryMark> = {
    columns: entryMark(columns.view, columns.rows.length),
    foreignKeys: entryMark(foreignKeys.view, foreignKeys.rows.length),
    indexes: entryMark(indexes.view, indexes.rows.length),
    permissions: permissions === undefined ? { kind: "none" } : entryMark(permissions.view, countRolesWithPermissions(permissions.data)),
    replicates: replicates === undefined ? { kind: "none" } : entryMark(replicates.view, replicates.rows.length),
    ddl: { kind: "none" },
  };
  const hasEnrichment = Boolean(enrichment);
  const columnsLabel = hasEnrichment ? copy.structure.infoAndColumns : entryLabels.columns;
  const sections = visibleStructureSections(permissions !== undefined, replicates !== undefined);
  const activeSection: StructureSection = sections.includes(section) ? section : "columns";
  const entries: NavEntry[] = sections.map((id) => ({ id, label: id === "columns" ? columnsLabel : entryLabels[id], mark: marks[id] }));
  const copyText = ddl.kind === "ready" || ddl.kind === "viewCode" ? ddl.text : null;
  const isView = ddl.kind === "view" || ddl.kind === "viewCode";
  const sectionTitle = activeSection === "columns" ? columnsLabel : activeSection === "ddl" && isView ? text.ddl.view.title : sectionTitles[activeSection];

  const extraColumns = enrichment?.extraColumns ?? [];
  const columnValues = enrichment?.columnValues ?? {};
  const attributeDetails = enrichment?.attributeDetails ?? {};
  const canOpenDrawer = section === "columns" && hasEnrichment && columns.view.kind === "ready" && columns.rows.length > 0;
  const activeColName = canOpenDrawer && selectedColumn ? selectedColumn : null;
  const activeColRow = activeColName ? columns.rows.find((row) => row.name.toLowerCase() === activeColName.toLowerCase()) ?? null : null;
  const activeDetails: AttributeDetailField[] = (() => {
    if (!activeColName) return [];
    const key = activeColName.toLowerCase();
    const explicit = attributeDetails[key] ?? attributeDetails[activeColName];
    if (explicit && explicit.length > 0) return explicit;
    const rowValues = columnValues[key] ?? columnValues[activeColName];
    if (!rowValues) return [];
    const fallback: AttributeDetailField[] = [];
    for (const extra of extraColumns) {
      const value = rowValues[extra.key];
      if (value && value.trim().length > 0) {
        fallback.push({ label: extra.label, value });
      }
    }
    return fallback;
  })();

  useEffect(() => {
    if (!activeColName || !onSelectColumn) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onSelectColumn(null);
        return;
      }

      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="tablist"], [role="tab"]')) {
        return;
      }

      const rows = columns.rows;
      if (rows.length === 0) return;

      const currentIndex = rows.findIndex((row) => row.name.toLowerCase() === activeColName.toLowerCase());
      if (currentIndex < 0) return;

      let nextIndex = currentIndex;
      if (event.key === "ArrowDown") nextIndex = Math.min(rows.length - 1, currentIndex + 1);
      else if (event.key === "ArrowUp") nextIndex = Math.max(0, currentIndex - 1);
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = rows.length - 1;

      if (nextIndex !== currentIndex) {
        event.preventDefault();
        const nextRow = rows[nextIndex];
        if (nextRow) {
          onSelectColumn(nextRow.name);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeColName, columns.rows, onSelectColumn]);

  useEffect(() => {
    if (!activeColName || !tableContainer.current) return;
    const rows = tableContainer.current.querySelectorAll<HTMLTableRowElement>("tbody tr[data-column-name]");
    const targetLower = activeColName.toLowerCase();
    for (const rowEl of rows) {
      if (rowEl.dataset.columnName === targetLower) {
        rowEl.scrollIntoView?.({ block: "nearest" });
        break;
      }
    }
  }, [activeColName]);

  function body(): ReactNode {
    switch (activeSection) {
      case "columns": {
        const clickable = hasEnrichment && Boolean(onSelectColumn);
        const hasExtraDescription = extraColumns.some((extra) => extra.key === "description" || extra.label.toLowerCase() === text.columns.description.toLowerCase());
        // As colunas de um plugin disputam a mesma largura: com elas, a tabela só cabe se tudo puder quebrar.
        const keepsWords = extraColumns.length === 0;
        const showCatalogDescription = !hasExtraDescription && (showDescription || columns.rows.some((row) => Boolean(row.comment?.trim())));

        const tableEl = (
          <table className={tableClass}>
            <thead>
              <tr>
                <th scope="col" className={cn(headerCell, "w-10 text-right")}>
                  {text.columns.number}
                </th>
                <th scope="col" className={headerCell}>
                  {text.columns.name}
                </th>
                {extraColumns.map((extra) => (
                  <th key={extra.key} scope="col" className={headerCell}>
                    {extra.label}
                  </th>
                ))}
                <th scope="col" className={headerCell}>
                  {text.columns.type}
                </th>
                <th scope="col" className={headerCell}>
                  {text.columns.nullable}
                </th>
                <th scope="col" className={headerCell}>
                  {text.columns.defaultValue}
                </th>
                <th scope="col" className={headerCell}>
                  {text.columns.key}
                </th>
                {showCatalogDescription ? (
                  <th scope="col" className={headerCell}>
                    {text.columns.description}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {columns.rows.map((row) => {
                const colKey = row.name.toLowerCase();
                const extraRow = columnValues[colKey] ?? columnValues[row.name];
                const isSelected = activeColName !== null && activeColName.toLowerCase() === colKey;

                return (
                  <tr
                    key={row.position}
                    data-column-name={colKey}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={clickable ? () => onSelectColumn?.(isSelected ? null : row.name) : undefined}
                    onKeyDown={
                      clickable
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              onSelectColumn?.(isSelected ? null : row.name);
                            }
                          }
                        : undefined
                    }
                    className={clickable ? cn("cursor-pointer transition-colors hover:bg-selected/40 focus:outline-none focus-visible:bg-selected/50", isSelected && "bg-selected/60") : undefined}
                    aria-selected={clickable ? isSelected : undefined}
                  >
                    <td className={cn(cell, "text-right whitespace-nowrap text-subtle")}>{row.position}</td>
                    <td className={cn(textCell, mono, "font-medium", keepsWords && wordCell)} style={keepsWords ? wordWidth(breakableParts(row.name), 16) : undefined}>
                      <Breakable text={row.name} />
                    </td>
                    {extraColumns.map((extra) => {
                      const fallbackComment = extra.key === "description" || extra.label.toLowerCase() === text.columns.description.toLowerCase() ? (row.comment ?? "") : "";
                      const rawValue = extraRow?.[extra.key] || fallbackComment;
                      const preview = formatExtraCellPreview(rawValue);
                      return (
                        <td key={extra.key} className={cn(textCell, extra.monospace ? mono : undefined, "text-body")}>
                          {preview.text}
                        </td>
                      );
                    })}
                    <td className={cn(textCell, mono, "text-body", keepsWords && wordCell)} style={keepsWords ? wordWidth(row.type.split(" "), 14) : undefined}>
                      {row.type}
                      {row.collation === null ? null : <span className="block font-sans text-xs text-muted">{text.columns.collation(row.collation)}</span>}
                      {row.hidden ? <span className="block font-sans text-xs text-muted">{text.columns.hidden}</span> : null}
                    </td>
                    <td className={cn(cell, "whitespace-nowrap text-body")}>{row.nullable ? text.columns.yes : text.columns.no}</td>
                    <td className={cn(textCell, "max-w-80 text-body")}>
                      <Fill fill={row.fill} />
                    </td>
                    <td className={cn(cell, "whitespace-nowrap")}>
                      <Keys keys={row.keys} />
                    </td>
                    {showCatalogDescription ? (
                      <td className={cn(textCell, "text-body")}>{row.comment ?? ""}</td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        );

        return (
          <LevelBody view={columns.view} empty={text.columns.empty} onRetry={onRetry}>
            {tableEl}
          </LevelBody>
        );
      }
      case "foreignKeys":
        return (
          <LevelBody view={foreignKeys.view} empty={text.foreignKeys.empty} onRetry={onRetry}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={headerCell}>
                    {text.foreignKeys.name}
                  </th>
                  <th scope="col" className={headerCell}>
                    {text.foreignKeys.columns}
                  </th>
                  <th scope="col" className={headerCell}>
                    {text.foreignKeys.references}
                  </th>
                </tr>
              </thead>
              <tbody>
                {foreignKeys.rows.map((row, index) => (
                  <tr key={index}>
                    <td className={cn(textCell, mono, "font-medium")}>
                      <Breakable text={row.name} />
                    </td>
                    <td className={cn(textCell, mono, "text-body")}>
                      <Breakable text={row.columns} />
                    </td>
                    <td className={cn(textCell, mono, "text-postgres")}>
                      <Breakable text={row.references} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LevelBody>
        );
      case "indexes":
        return (
          <LevelBody view={indexes.view} empty={text.indexes.empty} onRetry={onRetry}>
            <table className={tableClass}>
              <thead>
                <tr>
                  <th scope="col" className={headerCell}>
                    {text.indexes.name}
                  </th>
                  <th scope="col" className={headerCell}>
                    {text.indexes.columns}
                  </th>
                  <th scope="col" className={headerCell}>
                    {text.indexes.unique}
                  </th>
                </tr>
              </thead>
              <tbody>
                {indexes.rows.map((row, index) => (
                  <tr key={index}>
                    <td className={cn(textCell, mono, "font-medium")}>
                      <Breakable text={row.name} />
                    </td>
                    <td className={cn(textCell, mono, "text-body")}>
                      <Breakable text={row.columns} />
                    </td>
                    <td className={cn(cell, "whitespace-nowrap text-body")}>{row.unique ? text.columns.yes : text.columns.no}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LevelBody>
        );
      case "permissions":
        if (permissions === undefined) return null;
        return (
          <LevelBody view={permissions.view} empty="" onRetry={onRetry}>
            {permissions.data === undefined ? null : (
              <PermissionsSection
                permissions={permissions.data}
                readOnly={permissions.readOnly}
                onPreviewSql={permissions.onPreviewSql}
                onApply={permissions.onApply}
              />
            )}
          </LevelBody>
        );
      case "replicates":
        if (replicates === undefined) return null;
        return (
          <LevelBody view={replicates.view} empty={replicates.empty} onRetry={onRetry}>
            <ReplicatesSection rows={replicates.rows} stopped={replicates.stopped} onOpen={replicates.onOpen} classes={{ table: tableClass, header: headerCell, cell: textCell }} />
          </LevelBody>
        );
      case "ddl":
        return <DdlBody ddl={ddl} onRetry={onRetry} />;
    }
  }

  // A raiz é o contêiner da consulta (`@container`): a lista é uma fileira no topo, e uma coluna de 200 px ao lado da seção a partir de `@4xl` (56 rem) de largura
  // DELA, e não da janela. Quando a lista deixa de ser vertical, o `aria-orientation` e as setas a acompanham (`useNavOrientation`).
  return (
    <div aria-busy={fetching} className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col @4xl:flex-row">
        <StructureNav ref={list} orientation={orientation} idBase={idBase} entries={entries} selected={activeSection} onSelect={onSection} />

        <div role="tabpanel" id={structurePanelId(idBase)} aria-labelledby={structureTabId(idBase, activeSection)} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex flex-none flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-border bg-panel px-4 py-2">
            <h3 className="text-base leading-7 font-semibold">{sectionTitle}</h3>
            {hasEnrichment && tableName ? (
              <span className="rounded border border-border bg-raised px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                {tableName.toUpperCase()}
              </span>
            ) : null}
            {enrichment?.tableDescription ? (
              <span className="text-sm text-body">
                <span className="text-muted">{copy.structure.tableDescription} </span>
                <span className="font-medium text-ink">{enrichment.tableDescription}</span>
              </span>
            ) : null}
            <div className="ml-auto flex items-center gap-2">
              {activeSection === "ddl" ? (
                <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" aria-label={isView ? text.ddl.view.copyLabel : text.ddl.copyLabel} disabled={copyText === null} onClick={() => copyText !== null && onCopyDdl(copyText)}>
                  {text.ddl.copy}
                </Button>
              ) : null}
              {activeSection === "ddl" && isView ? (
                <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" disabled={copyText === null} onClick={() => copyText !== null && onOpenInEditor?.(copyText)}>
                  {text.ddl.view.openInEditor}
                </Button>
              ) : null}
              <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" onClick={onOpenDiagram}>
                {text.openDiagram}
              </Button>
              <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" disabled={fetching} onClick={onRefresh}>
                <RefreshIcon />
                {copy.refresh}
              </Button>
            </div>
          </div>

          {/* A rolagem é só da seção: o cabeçalho acima, com os botões, não sai da vista. O drawer do atributo cobre a lateral direita abaixo do cabeçalho da tabela. */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div ref={tableContainer} className={activeSection === "permissions" ? "h-full overflow-hidden" : "h-full overflow-y-auto"}>{body()}</div>
            {activeColName ? (
              <aside
                role="complementary"
                aria-label={copy.structure.attributeInfo(activeColName)}
                className="absolute top-9 right-0 bottom-0 z-20 flex w-full flex-col border-l border-border bg-panel shadow-xl @2xl:w-[40%] @2xl:min-w-[320px] @2xl:max-w-[540px]"
              >
                <div className="flex flex-none items-center justify-between gap-2 border-b border-border bg-raised px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-ink">{copy.structure.attributeInfo(activeColName)}</div>
                    {activeColRow ? (
                      <div className="mt-0.5 truncate font-mono text-[11px] text-muted">
                        {activeColRow.type} · {activeColRow.nullable ? text.columns.yes : text.columns.no}
                      </div>
                    ) : null}
                  </div>
                  {onSelectColumn ? (
                    <button
                      type="button"
                      aria-label={pluginsCopy.closeAttributeDrawer}
                      title={pluginsCopy.closeAttributeDrawer}
                      onClick={() => onSelectColumn(null)}
                      className="flex size-6 flex-none cursor-pointer items-center justify-center rounded text-muted transition-colors hover:bg-selected hover:text-ink"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {activeDetails.length > 0 ? (
                    <dl className="flex flex-col gap-3 text-xs">
                      {activeDetails.map((detail, index) => (
                        <div key={index} className="flex flex-col gap-1">
                          <dt className="font-medium text-muted">{detail.label}</dt>
                          <dd className="rounded border border-border bg-raised px-3 py-2 font-mono text-[12px] leading-5 whitespace-pre-wrap wrap-anywhere text-body">
                            {detail.value || "—"}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="text-xs text-muted">{pluginsCopy.noAttributeDetails}</p>
                  )}
                </div>
              </aside>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
