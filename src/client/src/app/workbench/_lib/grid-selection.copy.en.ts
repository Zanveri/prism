import { formatCount } from "@/lib/utils/format";

import type { GridSelectionCopy } from "./grid-selection.copy";

export const gridSelectionCopyEn: GridSelectionCopy = {
  count: (rows: number, cells: number, whole: boolean) => (whole ? `${formatCount(rows, "row chosen", "rows chosen")}` : `${formatCount(cells, "cell chosen", "cells chosen")}`),
  wholeColumns: (names: readonly string[], known: { total: number } | { loaded: number; added: number }) => {
    const label = names.length === 1 ? `Column ${names[0]}` : `${names.length.toLocaleString("en")} columns`;
    if ("total" in known) return known.total === 1 ? `${label}: the only row` : known.total === 0 ? `${label}: all rows` : `${label}: all ${known.total.toLocaleString("en")} rows`;
    const loaded = formatCount(known.loaded, "loaded", "loaded");
    return `${label}: all rows (${known.added === 0 ? loaded : `${loaded} and ${formatCount(known.added, "new", "new")}`})`;
  },
  selectAll: "Choose all rows",

  copy: {
    copied: "Copied.",
    copiedWithHeader: "Copied, with the header.",
    rows: (rows: number, header: boolean) => `${rows === 1 ? "1 row copied" : `${formatCount(rows, "row", "rows")} copied`}${header ? ", with the header." : "."}`,
    tooLarge: "The text went over 10 MiB, the clipboard limit. Choose fewer cells, or use Export data… to write a file.",
    copying: "Copying…",
    chooseCell: "Choose a cell in the grid.",
  },

  names: {
    copied: (count: number) => (count === 1 ? "Column name copied." : `${formatCount(count, "column name", "column names")} copied.`),
  },
  numbers: {
    copied: (count: number) => (count === 1 ? "Row number copied." : `${formatCount(count, "row number", "row numbers")} copied.`),
    onlyNew: "New rows have no number.",
  },

  menu: {
    copy: "Copy",
    copyWithHeader: "Copy with header",
    advanced: "Advanced copy",
    advancedDialog: "Advanced copy…",
    columnNames: "Copy column name(s)",
    rowNumbers: "Copy row number(s)",
    copyAs: (format: string) => `Copy as ${format}`,
    configureCopyAs: "Configure 'Copy as' commands…",
    sort: "Sort",
    sortAscending: "Ascending",
    sortDescending: "Descending",
    sortNone: "No order",
    follow: "Go to the referenced record",
    generateSql: "Generate SQL",
    sql: {
      selectEquals: "SELECT .. WHERE .. =",
      selectIn: "SELECT .. WHERE .. IN",
      insert: "INSERT",
      update: "UPDATE",
      delete: "DELETE by unique key",
      create: "CREATE",
    },
    oneCellOnly: "Applies to a single cell: choose one.",
    sortUnavailable: (reason: string) => `Unavailable: ${reason}.`,
    sortNotRead: "sorting runs the result's statement again, and it is not read-only",
    followUnavailable: "Unavailable: this value does not lead to a record.",
    copyShortcut: "Ctrl+C",
    copyShortcutMac: "Cmd+C",
    advancedShortcut: "Ctrl+Shift+C",
    advancedShortcutMac: "Cmd+Shift+C",
  },

  loadRest: {
    progress: (loaded: number, total: number | null) =>
      total === null ? `Loading the missing rows… ${formatCount(loaded, "row", "rows")}` : `Loading the missing rows… ${loaded.toLocaleString("en")} of ${formatCount(total, "row", "rows")}`,
    tooMany: "The result has more than 100,000 rows, the limit of what the grid loads to copy or generate SQL. Use Export data…, which reads all of them from the database.",
    closed: (subject: "table" | "result") =>
      `The missing rows cannot be read: this result's cursor closed. ${subject === "table" ? "Refresh the records, or choose only the loaded rows (Ctrl+A)." : "Run the statement again, or choose only the loaded rows (Ctrl+A)."}`,
    busy: "A statement is running in the tab: try again when it finishes.",
    refreshing: "The automatic refresh is reading the rows again; try again in a moment.",
    failed: "Could not read the missing rows.",
  },

  loadAll: {
    button: "Load all",
    hint: (mac: boolean) => `Loads the remaining rows (${mac ? "Option+End" : "Alt+End"})`,
    title: "Load all rows?",
    known: (total: number) => `The result has ${formatCount(total, "row", "rows")}. Loading all of them takes time and memory.`,
    unknown: (loaded: number) => `${formatCount(loaded, "row", "rows")} loaded so far, and the result has more. Going on takes time and memory.`,
    start: "Load all",
    goOn: "Continue",
    stop: "Stop here",
  },

  rows: {
    chooseRows: "Choose the rows by their row number.",
    duplicate: "Duplicate rows",
    remove: "Delete rows",
    duplicateTitle: (count: number, shortcut: string) => `Duplicate the ${count.toLocaleString("en")} chosen rows (${shortcut})`,
    removeTitle: (count: number, shortcut: string) => `Delete the ${count.toLocaleString("en")} chosen rows (${shortcut})`,
    duplicateDescription: (count: number) => `Duplicate the ${count.toLocaleString("en")} chosen rows`,
    removeDescription: (count: number) => `Delete the ${count.toLocaleString("en")} chosen rows`,
    duplicateLimit: "Duplicate works for up to 1,000 rows at a time: choose fewer rows.",
    keyTruncatedAt: (row: number) => `the key of row ${row.toLocaleString("en")} came cut`,
    keyGeneratedAt: (row: number) => `the key of row ${row.toLocaleString("en")} was generated by the database; run again to edit it`,
    alreadyDeleted: "the rows are already marked for deletion; Undo change brings them back",
    keyCopied: (table: string, columns: readonly string[]) => `The duplicated rows copied the key of ${table} (${columns.join(", ")}): change it in each one before saving, or the database will refuse the repeated rows.`,
    fullValueMissing: (column: string, row: number, subject: "table" | "result") =>
      `The rows were not duplicated: the full value of ${column}, in row ${row.toLocaleString("en")}, could not come. ${subject === "table" ? "Refresh the records to duplicate them." : "Run the statement again to duplicate them."}`,
    fetchCancelled: "The rows were not duplicated: the fetch of the full values was cancelled.",
  },
};
