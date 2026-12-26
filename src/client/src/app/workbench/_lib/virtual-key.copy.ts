import { pickCopy, type Localized } from "@/lib/i18n";

import { virtualKeyCopyEn } from "./virtual-key.copy.en";
import { virtualKeyCopyEs } from "./virtual-key.copy.es";

const pt = {
  title: "Chave única virtual",
  description: (table: string) => `A tabela “${table}” não possui chave primária nem índice único sem nulos. Escolha quais colunas usar como chave virtual para identificar cada linha ao atualizar ou excluir.`,
  chooseColumns: "Colunas da chave virtual",
  selectAll: "Selecionar todas",
  clearSelection: "Limpar seleção",
  useAllColumns: "Usar todas as colunas",
  confirm: "Aplicar chave virtual",
  applying: "Aplicando…",
  remove: "Remover chave virtual",
  cancel: "Cancelar",
  nullableBadge: "anulável",
  safetyNote: "Se uma atualização ou exclusão atingir mais de uma linha (ou nenhuma), o Prism cancela e desfaz o salvamento com segurança.",
  defineButton: "Definir chave virtual…",
  configureButton: (count: number) => (count === 1 ? "Chave virtual (1 coluna)" : `Chave virtual (${count} colunas)`),
  pendingHint: "Salve ou descarte as alterações pendentes antes de alterar a chave virtual.",
  headerTooltip: (columns: readonly string[]) => `Chave única: CHAVE PRIMÁRIA VIRTUAL ${columns.join(",")}`,
  headerMark: "chave primária virtual",
};

export type VirtualKeyCopy = Localized<typeof pt>;

export const virtualKeyCopy = pickCopy<VirtualKeyCopy>({ "pt-BR": pt, en: virtualKeyCopyEn, es: virtualKeyCopyEs });
