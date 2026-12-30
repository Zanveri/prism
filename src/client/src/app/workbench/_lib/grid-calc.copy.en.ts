import { formatCount } from "@/lib/utils/format";

import type { GridCalcCopy } from "./grid-calc.copy";

export const gridCalcCopyEn: GridCalcCopy = {
  button: "Calculate",
  buttonTitle: "Summarize the chosen cells: count, sum, mean…",
  menu: "Calculate the selection",

  title: "Calculate",
  close: "Close the Calculate panel",
  resize: "Resize the Calculate panel",
  perColumn: "By column",
  calculating: "Calculating…",
  noCells: "Choose the cells to calculate.",
  allCells: "All the chosen cells",

  cells: "Cells",
  nulls: "Nulls",
  distinct: "Distinct",
  mode: "Mode",
  sum: "Sum",
  mean: "Mean",
  median: "Median",
  min: "Minimum",
  max: "Maximum",

  count: (count: number) => count.toLocaleString("en"),
  times: (count: number) => formatCount(count, "time", "times"),
  none: "—",
  noMode: "No value repeats",
  noValue: "No values for this calculation",
  emptyValue: "(empty)",
  copyHint: "Click to copy the value.",

  loadedOnly: (rows: number) => (rows === 1 ? "Calculated from the only loaded row." : `Calculated from the ${formatCount(rows, "loaded row", "loaded rows")}.`),
  loadAll: "Load all",
  truncated: (cells: number) => (cells === 1 ? "1 cell came cut and counts as what the grid has of it." : `${formatCount(cells, "cell", "cells")} came cut and count as what the grid has of them.`),
  numbersLeftOut: (values: number) => (values === 1 ? "1 value was left out: it is not a number, or it is too large." : `${formatCount(values, "value", "values")} were left out: they are not numbers, or they are too large.`),
  datesLeftOut: (values: number) => (values === 1 ? "1 value was left out of the minimum and the maximum: it cannot be compared with the others." : `${formatCount(values, "value", "values")} were left out of the minimum and the maximum: they cannot be compared with the others.`),
};
