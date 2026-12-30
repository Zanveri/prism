import { formatCount } from "@/lib/utils/format";

import type { GridFindCopy } from "./grid-find.copy";

export const gridFindCopyEs: GridFindCopy = {
  menu: "Buscar…",
  menuShortcut: "Ctrl+F",
  menuShortcutMac: "Cmd+F",

  label: "Buscar en la cuadrícula",
  field: "Buscar",
  matchCase: "Coincidir mayúsculas y minúsculas (Alt+C)",
  wholeWord: "Coincidir palabra completa (Alt+W)",
  regex: "Usar expresión regular (Alt+R)",
  previous: "Coincidencia anterior (Shift+Enter o Shift+F3)",
  next: "Siguiente coincidencia (Enter o F3)",
  close: "Cerrar (Esc)",

  inSelection: "Solo en la selección",
  inSelectionHint: "Busca solo en las celdas que están elegidas al activarlo.",
  inSelectionBlocked: "Elige más de una celda para buscar solo en ellas.",
  onlyMatching: "Solo las filas que coinciden",
  onlyMatchingHint: (shortcut: string) => `Oculta las filas sin ninguna celda encontrada (${shortcut}).`,
  onlyMatchingShortcut: "Ctrl+Enter",
  onlyMatchingShortcutMac: "Cmd+Enter",

  invalidRegex: "Expresión no válida",
  searching: "Buscando…",
  noResults: "Ningún resultado",
  results: (total: number) => formatCount(total, "resultado", "resultados"),
  place: (current: number, total: number) => `${current.toLocaleString("es")} de ${total.toLocaleString("es")}`,
  loadedOnly: (rows: number) => (rows === 1 ? "en la fila cargada" : `en las ${formatCount(rows, "fila cargada", "filas cargadas")}`),
  rows: (shown: number, of: number) => `${shown.toLocaleString("es")} de ${formatCount(of, "fila", "filas")}`,
};
