import { formatCount } from "@/lib/utils/format";

import type { GridViewCopy } from "./grid-view.copy";

export const gridViewCopyEn: GridViewCopy = {
  hiddenColumns: (count: number) => formatCount(count, "hidden column", "hidden columns"),

  menu: {
    title: "Columns",
    hide: (count: number) => (count === 1 ? "Hide column" : `Hide the ${count.toLocaleString("en")} columns`),
    hideEmpty: "Hide the empty columns",
    showAll: "Show all columns",
    choose: "Choose columns…",
    goTo: "Go to column…",
    goToShortcut: "Ctrl+Shift+G",
    goToShortcutMac: "Cmd+Shift+G",
  },

  reasons: {
    lastColumn: "At least one column stays in view.",
    noneHidden: "No column is hidden.",
    noRows: "There are no loaded rows.",
    noneEmpty: "No column in view is empty in the loaded rows.",
  },

  choose: {
    title: "Choose columns",
    description: "The grid shows the checked ones and hides the others, which stay in the result.",
    search: "Filter the columns by name",
    searchPlaceholder: "Filter…",
    list: "Result columns",
    selectAll: "Check all",
    selectNone: "Uncheck all",
    noMatch: "No column has this text in its name.",
    marked: (marked: number, total: number) => (marked === 0 ? "No column checked." : `${marked.toLocaleString("en")} of ${formatCount(total, "column", "columns")} checked.`),
    apply: "Apply",
    cancel: "Cancel",
  },

  goTo: {
    title: "Go to column",
    search: "Column name",
    searchPlaceholder: "Column name…",
    list: "Result columns",
    hidden: "hidden",
    noMatch: "No column has this text in its name.",
  },
};
