import type { RecordViewCopy } from "./record-view.copy";

export const recordViewCopyEs: RecordViewCopy = {
  button: "Registro",
  buttonTitle: "Ver una fila a la vez, en vertical (F8)",
  menu: "Ver como registro",
  menuBack: "Volver a la cuadrícula",
  shortcut: "F8",

  label: "Registro del resultado",
  field: "Campo",
  position: (row: number, total: number) => `Fila ${row.toLocaleString("es")} de ${total.toLocaleString("es")}`,
  row: (row: number) => `Fila ${row.toLocaleString("es")}`,
  newRow: "Fila nueva",
  previous: "Fila anterior",
  next: "Fila siguiente",
  back: "Volver a la cuadrícula",
  firstOf: (shown: number, total: number) => `Mostrando las ${shown.toLocaleString("es")} primeras de ${total.toLocaleString("es")} filas elegidas.`,
  empty: "Ninguna fila.",
};
