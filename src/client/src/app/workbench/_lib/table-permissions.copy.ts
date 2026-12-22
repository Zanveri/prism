import { pickCopy, type Localized } from "@/lib/i18n";

import { tablePermissionsCopyEn } from "./table-permissions.copy.en";
import { tablePermissionsCopyEs } from "./table-permissions.copy.es";

const pt = {
  title: "Permissões",
  rolesHeading: "Roles",
  filterPlaceholder: "Filtrar roles por nome…",
  filterLabel: "Filtrar roles",
  onlyWithPermissions: "Mostrar apenas roles com permissões",
  noRoles: "Nenhuma role encontrada.",
  noMatch: (query: string) => `Nenhuma role encontrada para “${query}”.`,
  selectRole: "Selecione uma role à esquerda para ver ou editar as permissões.",
  permissionColumn: "Permissão",
  withGrantColumn: "Com GRANT",
  grantAll: "Conceder tudo",
  revokeAll: "Revogar tudo",
  ownerBadge: "dono",
  superuserBadge: "superuser",
  publicBadge: "público",
  ownerLabel: (owner: string) => `Dono: ${owner}`,
  pendingCount: (count: number) => (count === 1 ? "1 alteração pendente" : `${count.toLocaleString("pt-BR")} alterações pendentes`),
  viewSql: "Ver SQL",
  discard: "Descartar",
  save: "Salvar",
  saving: "Salvando…",
  saved: (count: number) => (count === 1 ? "1 comando de permissão aplicado." : `${count.toLocaleString("pt-BR")} comandos de permissão aplicados.`),
  readOnlyHint: "Conexão somente leitura: permissões exibidas apenas para consulta.",
  sqlTitle: "SQL das alterações de permissões",
  sqlDescription: "Os comandos GRANT e REVOKE que serão executados ao salvar.",
  copySql: "Copiar",
  copied: "SQL copiado.",
  notCopied: "Não foi possível copiar.",
  close: "Fechar",
  unsupported: "Permissões de tabela estão disponíveis apenas para PostgreSQL.",
};

export type TablePermissionsCopy = Localized<typeof pt>;

export const tablePermissionsCopy = pickCopy<TablePermissionsCopy>({ "pt-BR": pt, en: tablePermissionsCopyEn, es: tablePermissionsCopyEs });
