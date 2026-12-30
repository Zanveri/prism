import { formatCount } from "@/lib/utils/format";
import { pickCopy, type Localized } from "@/lib/i18n";

import { gridViewCopyEn } from "./grid-view.copy.en";
import { gridViewCopyEs } from "./grid-view.copy.es";

/** Os textos das colunas da grade: ocultar, mostrar, escolher e ir para uma (RN-GRADE-025 a 027), no menu, na barra do resultado e nos dois diálogos. */
const pt = {
  // O botão da barra do resultado, que abre o "Escolher colunas…".
  hiddenColumns: (count: number) => formatCount(count, "coluna oculta", "colunas ocultas"),

  // O submenu "Colunas" do menu da grade.
  menu: {
    title: "Colunas",
    hide: (count: number) => (count === 1 ? "Ocultar coluna" : `Ocultar as ${count.toLocaleString("pt-BR")} colunas`),
    hideEmpty: "Ocultar as colunas vazias",
    showAll: "Mostrar todas as colunas",
    choose: "Escolher colunas…",
    goTo: "Ir para a coluna…",
    goToShortcut: "Ctrl+Shift+G",
    goToShortcutMac: "Cmd+Shift+G",
  },

  // Por que um item do submenu (ou o "Aplicar" do diálogo) está desabilitado.
  reasons: {
    lastColumn: "Ao menos uma coluna fica à vista.",
    noneHidden: "Nenhuma coluna está oculta.",
    noRows: "Não há linhas carregadas.",
    noneEmpty: "Nenhuma coluna à vista está vazia nas linhas carregadas.",
  },

  // RN-GRADE-025: o diálogo "Escolher colunas…".
  choose: {
    title: "Escolher colunas",
    description: "A grade mostra as marcadas e oculta as outras, que continuam no resultado.",
    search: "Filtrar as colunas pelo nome",
    searchPlaceholder: "Filtrar…",
    /** A lista para o leitor de tela. */
    list: "Colunas do resultado",
    selectAll: "Marcar todas",
    selectNone: "Desmarcar todas",
    noMatch: "Nenhuma coluna tem esse texto no nome.",
    marked: (marked: number, total: number) => (marked === 0 ? "Nenhuma coluna marcada." : `${marked.toLocaleString("pt-BR")} de ${formatCount(total, "coluna marcada", "colunas marcadas")}.`),
    apply: "Aplicar",
    cancel: "Cancelar",
  },

  // RN-GRADE-027: o diálogo "Ir para a coluna…".
  goTo: {
    title: "Ir para a coluna",
    search: "Nome da coluna",
    searchPlaceholder: "Nome da coluna…",
    list: "Colunas do resultado",
    /** A marca da coluna oculta: ir até ela a mostra. */
    hidden: "oculta",
    noMatch: "Nenhuma coluna tem esse texto no nome.",
  },
} as const;

export type GridViewCopy = Localized<typeof pt>;
export const gridViewCopy = pickCopy({ "pt-BR": pt, en: gridViewCopyEn, es: gridViewCopyEs });
