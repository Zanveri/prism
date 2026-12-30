import { formatCount } from "@/lib/utils/format";
import { pickCopy, type Localized } from "@/lib/i18n";

import { gridCalcCopyEn } from "./grid-calc.copy.en";
import { gridCalcCopyEs } from "./grid-calc.copy.es";

/** Os textos do painel de cálculo da grade (RN-GRADE-032), do botão da barra do resultado e do item do menu que o abrem. */
const pt = {
  button: "Cálculo",
  buttonTitle: "Resumir as células escolhidas: contagem, soma, média…",
  menu: "Calcular a seleção",

  title: "Cálculo",
  close: "Fechar o painel Cálculo",
  resize: "Ajustar a largura do painel Cálculo",
  perColumn: "Por coluna",
  calculating: "Calculando…",
  noCells: "Escolha as células a calcular.",
  // O nome do grupo único para o leitor de tela, com "Por coluna" desligado.
  allCells: "Todas as células escolhidas",

  cells: "Células",
  nulls: "Nulos",
  distinct: "Distintos",
  mode: "Moda",
  sum: "Soma",
  mean: "Média",
  median: "Mediana",
  min: "Mínimo",
  max: "Máximo",

  count: (count: number) => count.toLocaleString("pt-BR"),
  times: (count: number) => formatCount(count, "vez", "vezes"),
  // O traço no lugar do que não há, e o que o leitor de tela diz dele.
  none: "—",
  noMode: "Nenhum valor se repete",
  noValue: "Sem valores para esta conta",
  // O texto vazio, que é um valor e não se vê.
  emptyValue: "(vazio)",
  copyHint: "Clique para copiar o valor.",

  loadedOnly: (rows: number) => (rows === 1 ? "Conta da única linha carregada." : `Conta das ${formatCount(rows, "linha carregada", "linhas carregadas")}.`),
  loadAll: "Carregar todas",
  truncated: (cells: number) => (cells === 1 ? "1 célula chegou cortada e conta pelo que a grade tem dela." : `${formatCount(cells, "célula", "células")} chegaram cortadas e contam pelo que a grade tem delas.`),
  numbersLeftOut: (values: number) => (values === 1 ? "1 valor ficou fora da conta: não é um número, ou é grande demais." : `${formatCount(values, "valor", "valores")} ficaram fora da conta: não são números, ou são grandes demais.`),
  datesLeftOut: (values: number) => (values === 1 ? "1 valor ficou fora do mínimo e do máximo: não se compara com os outros." : `${formatCount(values, "valor", "valores")} ficaram fora do mínimo e do máximo: não se comparam com os outros.`),
} as const;

export type GridCalcCopy = Localized<typeof pt>;
export const gridCalcCopy = pickCopy({ "pt-BR": pt, en: gridCalcCopyEn, es: gridCalcCopyEs });
