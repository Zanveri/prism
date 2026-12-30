import { formatCount } from "@/lib/utils/format";

import type { GridCalcCopy } from "./grid-calc.copy";

export const gridCalcCopyEs: GridCalcCopy = {
  button: "Cálculo",
  buttonTitle: "Resumir las celdas elegidas: recuento, suma, media…",
  menu: "Calcular la selección",

  title: "Cálculo",
  close: "Cerrar el panel Cálculo",
  resize: "Ajustar el ancho del panel Cálculo",
  perColumn: "Por columna",
  calculating: "Calculando…",
  noCells: "Elige las celdas que quieres calcular.",
  allCells: "Todas las celdas elegidas",

  cells: "Celdas",
  nulls: "Nulos",
  distinct: "Distintos",
  mode: "Moda",
  sum: "Suma",
  mean: "Media",
  median: "Mediana",
  min: "Mínimo",
  max: "Máximo",

  count: (count: number) => count.toLocaleString("es"),
  times: (count: number) => formatCount(count, "vez", "veces"),
  none: "—",
  noMode: "Ningún valor se repite",
  noValue: "Sin valores para este cálculo",
  emptyValue: "(vacío)",
  copyHint: "Haz clic para copiar el valor.",

  loadedOnly: (rows: number) => (rows === 1 ? "Cálculo de la única fila cargada." : `Cálculo de las ${formatCount(rows, "fila cargada", "filas cargadas")}.`),
  loadAll: "Cargar todas",
  truncated: (cells: number) => (cells === 1 ? "1 celda llegó cortada y cuenta por lo que la cuadrícula tiene de ella." : `${formatCount(cells, "celda", "celdas")} llegaron cortadas y cuentan por lo que la cuadrícula tiene de ellas.`),
  numbersLeftOut: (values: number) => (values === 1 ? "1 valor quedó fuera del cálculo: no es un número, o es demasiado grande." : `${formatCount(values, "valor", "valores")} quedaron fuera del cálculo: no son números, o son demasiado grandes.`),
  datesLeftOut: (values: number) => (values === 1 ? "1 valor quedó fuera del mínimo y del máximo: no se compara con los demás." : `${formatCount(values, "valor", "valores")} quedaron fuera del mínimo y del máximo: no se comparan con los demás.`),
};
