import type { CommandNoticeCopy } from "./command-notice.copy";

export const commandNoticeCopyEs: CommandNoticeCopy = {
  done: "Comando terminado",
  error: "Comando con error",
  rows: (count, text) => (count === 1 ? "1 fila" : `${text} filas`),
  firstRows: (count, text) => (count === 1 ? "primera fila" : `primeras ${text} filas`),
};
