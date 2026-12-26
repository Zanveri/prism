import type { VirtualKeyCopy } from "./virtual-key.copy";

export const virtualKeyCopyEn: VirtualKeyCopy = {
  title: "Virtual unique key",
  description: (table: string) => `Table “${table}” has no primary key or non-null unique index. Choose which columns to use as a virtual key to identify each row when updating or deleting.`,
  chooseColumns: "Virtual key columns",
  selectAll: "Select all",
  clearSelection: "Clear selection",
  useAllColumns: "Use all columns",
  confirm: "Apply virtual key",
  applying: "Applying…",
  remove: "Remove virtual key",
  cancel: "Cancel",
  nullableBadge: "nullable",
  safetyNote: "If an update or delete affects more than one row (or none), Prism safely cancels and rolls back the save.",
  defineButton: "Define virtual key…",
  configureButton: (count: number) => (count === 1 ? "Virtual key (1 column)" : `Virtual key (${count} columns)`),
  pendingHint: "Save or discard pending edits before changing the virtual key.",
  headerTooltip: (columns: readonly string[]) => `Unique key: VIRTUAL PRIMARY KEY ${columns.join(",")}`,
  headerMark: "virtual primary key",
};
