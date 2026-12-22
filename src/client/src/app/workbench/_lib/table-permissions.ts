import type { TablePermissionChange, TablePermissions, TableRolePermissions } from "./database-sessions.schema";

export type PrivilegeState = {
  granted: boolean;
  withGrantOption: boolean;
};

/** Estado editável de permissões: role -> privilege -> { granted, withGrantOption }. */
export type PermissionsDraft = Readonly<Record<string, Readonly<Record<string, PrivilegeState>>>>;

export function rolePrivilegeState(role: TableRolePermissions, privilege: string, draft: PermissionsDraft): PrivilegeState {
  const override = draft[role.role]?.[privilege];
  if (override !== undefined) return override;
  const current = role.privileges.find((item) => item.privilege === privilege);
  return current === undefined ? { granted: false, withGrantOption: false } : { granted: true, withGrantOption: current.withGrantOption };
}

export function roleHasAnyPrivilege(role: TableRolePermissions, availablePrivileges: readonly string[], draft: PermissionsDraft): boolean {
  return availablePrivileges.some((privilege) => rolePrivilegeState(role, privilege, draft).granted);
}

export function roleHasPendingChanges(role: TableRolePermissions, availablePrivileges: readonly string[], draft: PermissionsDraft): boolean {
  const roleDraft = draft[role.role];
  if (roleDraft === undefined) return false;
  return availablePrivileges.some((privilege) => {
    const next = roleDraft[privilege];
    if (next === undefined) return false;
    const orig = role.privileges.find((item) => item.privilege === privilege);
    const origGranted = orig !== undefined;
    const origGrantOption = orig?.withGrantOption ?? false;
    return next.granted !== origGranted || (next.granted && next.withGrantOption !== origGrantOption);
  });
}

export function setPrivilegeDraft(draft: PermissionsDraft, role: TableRolePermissions, privilege: string, next: PrivilegeState): PermissionsDraft {
  const normalized: PrivilegeState = next.granted ? { granted: true, withGrantOption: next.withGrantOption } : { granted: false, withGrantOption: false };
  const orig = role.privileges.find((item) => item.privilege === privilege);
  const origGranted = orig !== undefined;
  const origGrantOption = orig?.withGrantOption ?? false;
  const sameAsOriginal = normalized.granted === origGranted && (!normalized.granted || normalized.withGrantOption === origGrantOption);

  const currentRole = { ...(draft[role.role] ?? {}) };
  if (sameAsOriginal) {
    delete currentRole[privilege];
  } else {
    currentRole[privilege] = normalized;
  }

  const nextDraft = { ...draft };
  if (Object.keys(currentRole).length === 0) {
    delete nextDraft[role.role];
  } else {
    nextDraft[role.role] = currentRole;
  }
  return nextDraft;
}

export function grantAllDraft(draft: PermissionsDraft, role: TableRolePermissions, availablePrivileges: readonly string[]): PermissionsDraft {
  let next = draft;
  for (const privilege of availablePrivileges) {
    const current = rolePrivilegeState(role, privilege, next);
    next = setPrivilegeDraft(next, role, privilege, { granted: true, withGrantOption: current.withGrantOption });
  }
  return next;
}

export function revokeAllDraft(draft: PermissionsDraft, role: TableRolePermissions, availablePrivileges: readonly string[]): PermissionsDraft {
  let next = draft;
  for (const privilege of availablePrivileges) {
    next = setPrivilegeDraft(next, role, privilege, { granted: false, withGrantOption: false });
  }
  return next;
}

/** Calcula as alterações (GRANT / REVOKE) comparando o rascunho com o estado lido do banco. */
export function permissionChangesOf(permissions: TablePermissions, draft: PermissionsDraft): TablePermissionChange[] {
  const changes: TablePermissionChange[] = [];
  for (const role of permissions.roles) {
    const roleDraft = draft[role.role];
    if (roleDraft === undefined) continue;
    for (const privilege of permissions.availablePrivileges) {
      const next = roleDraft[privilege];
      if (next === undefined) continue;
      const orig = role.privileges.find((item) => item.privilege === privilege);
      const origGranted = orig !== undefined;
      const origGrantOption = orig?.withGrantOption ?? false;

      if (!origGranted && next.granted) {
        changes.push({ role: role.role, privilege, action: next.withGrantOption ? "grantWithOption" : "grant" });
      } else if (origGranted && !next.granted) {
        changes.push({ role: role.role, privilege, action: "revoke" });
      } else if (origGranted && next.granted && !origGrantOption && next.withGrantOption) {
        changes.push({ role: role.role, privilege, action: "grantWithOption" });
      } else if (origGranted && next.granted && origGrantOption && !next.withGrantOption) {
        changes.push({ role: role.role, privilege, action: "revokeGrantOption" });
      }
    }
  }
  return changes;
}

/** Filtra roles pelo texto de busca e pela opção "apenas roles com permissões" (mantendo roles com alterações pendentes visíveis). */
export function filterPermissionRoles(permissions: TablePermissions, draft: PermissionsDraft, query: string, onlyWithPermissions: boolean): TableRolePermissions[] {
  const normalized = query.trim().toLowerCase();
  return permissions.roles.filter((role) => {
    if (normalized.length > 0 && !role.role.toLowerCase().includes(normalized)) return false;
    if (!onlyWithPermissions) return true;
    return roleHasAnyPrivilege(role, permissions.availablePrivileges, draft) || roleHasPendingChanges(role, permissions.availablePrivileges, draft);
  });
}

/** Quantas roles têm ao menos um privilégio concedido na tabela (para a contagem na barra lateral). */
export function countRolesWithPermissions(permissions: TablePermissions | undefined): number {
  if (permissions === undefined) return 0;
  return permissions.roles.filter((role) => role.privileges.length > 0).length;
}
