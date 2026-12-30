import { formatCount } from "@/lib/utils/format";

import type { GridFindCopy } from "./grid-find.copy";

export const gridFindCopyEn: GridFindCopy = {
  menu: "Find…",
  menuShortcut: "Ctrl+F",
  menuShortcutMac: "Cmd+F",

  label: "Find in the grid",
  field: "Find",
  matchCase: "Match case (Alt+C)",
  wholeWord: "Match whole word (Alt+W)",
  regex: "Use regular expression (Alt+R)",
  previous: "Previous match (Shift+Enter or Shift+F3)",
  next: "Next match (Enter or F3)",
  close: "Close (Esc)",

  inSelection: "Only in the selection",
  inSelectionHint: "Searches only the cells that are chosen when you turn it on.",
  inSelectionBlocked: "Choose more than one cell to search only in them.",
  onlyMatching: "Only matching rows",
  onlyMatchingHint: (shortcut: string) => `Hides the rows without any matching cell (${shortcut}).`,
  onlyMatchingShortcut: "Ctrl+Enter",
  onlyMatchingShortcutMac: "Cmd+Enter",

  invalidRegex: "Invalid expression",
  searching: "Searching…",
  noResults: "No results",
  results: (total: number) => formatCount(total, "result", "results"),
  place: (current: number, total: number) => `${current.toLocaleString("en")} of ${total.toLocaleString("en")}`,
  loadedOnly: (rows: number) => (rows === 1 ? "in the loaded row" : `in the ${formatCount(rows, "loaded row", "loaded rows")}`),
  rows: (shown: number, of: number) => `${shown.toLocaleString("en")} of ${formatCount(of, "row", "rows")}`,
};
