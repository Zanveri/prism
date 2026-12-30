import type { RecordViewCopy } from "./record-view.copy";

export const recordViewCopyEn: RecordViewCopy = {
  button: "Record",
  buttonTitle: "See one row at a time, vertically (F8)",
  menu: "View as record",
  menuBack: "Back to the grid",
  shortcut: "F8",

  label: "Result record",
  field: "Field",
  position: (row: number, total: number) => `Row ${row.toLocaleString("en")} of ${total.toLocaleString("en")}`,
  row: (row: number) => `Row ${row.toLocaleString("en")}`,
  newRow: "New row",
  previous: "Previous row",
  next: "Next row",
  back: "Back to the grid",
  firstOf: (shown: number, total: number) => `Showing the first ${shown.toLocaleString("en")} of ${total.toLocaleString("en")} chosen rows.`,
  empty: "No rows.",
};
