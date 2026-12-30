import { formatCount } from "@/lib/utils/format";

import type { GridViewCopy } from "./grid-view.copy";

export const gridViewCopyEs: GridViewCopy = {
  hiddenColumns: (count: number) => formatCount(count, "columna oculta", "columnas ocultas"),

  menu: {
    title: "Columnas",
    hide: (count: number) => (count === 1 ? "Ocultar columna" : `Ocultar las ${count.toLocaleString("es")} columnas`),
    hideEmpty: "Ocultar las columnas vacías",
    showAll: "Mostrar todas las columnas",
    choose: "Elegir columnas…",
    goTo: "Ir a la columna…",
    goToShortcut: "Ctrl+Shift+G",
    goToShortcutMac: "Cmd+Shift+G",
  },

  reasons: {
    lastColumn: "Al menos una columna queda a la vista.",
    noneHidden: "Ninguna columna está oculta.",
    noRows: "No hay filas cargadas.",
    noneEmpty: "Ninguna columna a la vista está vacía en las filas cargadas.",
  },

  choose: {
    title: "Elegir columnas",
    description: "La cuadrícula muestra las marcadas y oculta las otras, que siguen en el resultado.",
    search: "Filtrar las columnas por el nombre",
    searchPlaceholder: "Filtrar…",
    list: "Columnas del resultado",
    selectAll: "Marcar todas",
    selectNone: "Desmarcar todas",
    noMatch: "Ninguna columna tiene ese texto en el nombre.",
    marked: (marked: number, total: number) => (marked === 0 ? "Ninguna columna marcada." : `${marked.toLocaleString("es")} de ${formatCount(total, "columna marcada", "columnas marcadas")}.`),
    apply: "Aplicar",
    cancel: "Cancelar",
  },

  goTo: {
    title: "Ir a la columna",
    search: "Nombre de la columna",
    searchPlaceholder: "Nombre de la columna…",
    list: "Columnas del resultado",
    hidden: "oculta",
    noMatch: "Ninguna columna tiene ese texto en el nombre.",
  },
};
