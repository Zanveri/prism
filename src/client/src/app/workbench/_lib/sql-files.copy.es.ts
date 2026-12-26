import type { SqlFilesCopy } from "./sql-files.copy";

export const sqlFilesCopyEs: SqlFilesCopy = {
  open: {
    action: "Abrir archivo .sql…",
    home: "Abrir archivo .sql",
    tooLarge: (name: string) => `${name} no se abrió: el archivo supera el límite de 1 MB.`,
    notText: (name: string) => `${name} no se abrió: no es un archivo de texto.`,
    unreadable: (name: string, reason: string) => `${name} no se abrió: ${reason}.`,
    failed: "No se pudo abrir el archivo. Inténtalo de nuevo.",
  },
  save: {
    action: "Guardar en archivo…",
    saved: (name: string) => `Archivo ${name} guardado.`,
    failed: (reason: string) => `El archivo no se guardó: ${reason}. El texto sigue en la pestaña.`,
    unknownReason: "error al escribir",
  },
};
