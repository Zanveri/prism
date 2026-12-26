import { describe, expect, it } from "vitest";

import type { TablePermissions } from "./database-sessions.schema";
import {
  countRolesWithPermissions,
  filterPermissionRoles,
  grantAllDraft,
  permissionChangesOf,
  revokeAllDraft,
  roleHasAnyPrivilege,
  roleHasPendingChanges,
  setPrivilegeDraft,
  type PermissionsDraft,
} from "./table-permissions";

const sample: TablePermissions = {
  supported: true,
  owner: "cloudsqlsuperuser",
  availablePrivileges: ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"],
  roles: [
    { role: "PUBLIC", isOwner: false, isSuperuser: false, canLogin: false, privileges: [] },
    {
      role: "cloudsqlsuperuser",
      isOwner: true,
      isSuperuser: true,
      canLogin: true,
      privileges: [
        { privilege: "SELECT", withGrantOption: false, grantor: "cloudsqlsuperuser" },
        { privilege: "INSERT", withGrantOption: false, grantor: "cloudsqlsuperuser" },
        { privilege: "UPDATE", withGrantOption: true, grantor: "cloudsqlsuperuser" },
      ],
    },
    {
      role: "devs",
      isOwner: false,
      isSuperuser: false,
      canLogin: false,
      privileges: [{ privilege: "SELECT", withGrantOption: false, grantor: "cloudsqlsuperuser" }],
    },
    { role: "datadog", isOwner: false, isSuperuser: false, canLogin: true, privileges: [] },
  ],
};

describe("table-permissions", () => {
  it("conta quantas roles possuem ao menos uma permissão", () => {
    expect(countRolesWithPermissions(sample)).toBe(2);
    expect(countRolesWithPermissions(undefined)).toBe(0);
  });

  it("gera grant, grantWithOption, revokeGrantOption e revoke ao comparar rascunho com o estado original", () => {
    const superRole = sample.roles[1]!;
    const devsRole = sample.roles[2]!;
    let draft: PermissionsDraft = {};
    // Conceder DELETE para devs
    draft = setPrivilegeDraft(draft, devsRole, "DELETE", { granted: true, withGrantOption: false });
    // Revogar SELECT de devs
    draft = setPrivilegeDraft(draft, devsRole, "SELECT", { granted: false, withGrantOption: false });
    // Adicionar WITH GRANT OPTION ao SELECT de superRole
    draft = setPrivilegeDraft(draft, superRole, "SELECT", { granted: true, withGrantOption: true });
    // Remover apenas WITH GRANT OPTION do UPDATE de superRole
    draft = setPrivilegeDraft(draft, superRole, "UPDATE", { granted: true, withGrantOption: false });

    expect(roleHasPendingChanges(devsRole, sample.availablePrivileges, draft)).toBe(true);
    expect(permissionChangesOf(sample, draft)).toEqual([
      { role: "cloudsqlsuperuser", privilege: "SELECT", action: "grantWithOption" },
      { role: "cloudsqlsuperuser", privilege: "UPDATE", action: "revokeGrantOption" },
      { role: "devs", privilege: "SELECT", action: "revoke" },
      { role: "devs", privilege: "DELETE", action: "grant" },
    ]);

    // Voltar ao original remove a pendência
    draft = setPrivilegeDraft(draft, devsRole, "DELETE", { granted: false, withGrantOption: false });
    draft = setPrivilegeDraft(draft, devsRole, "SELECT", { granted: true, withGrantOption: false });
    expect(roleHasPendingChanges(devsRole, sample.availablePrivileges, draft)).toBe(false);
  });

  it("Conceder tudo e Revogar tudo atualizam todas as permissões disponíveis da role", () => {
    const datadog = sample.roles[3]!;
    const granted = grantAllDraft({}, datadog, sample.availablePrivileges);
    expect(roleHasAnyPrivilege(datadog, sample.availablePrivileges, granted)).toBe(true);
    expect(permissionChangesOf(sample, granted)).toHaveLength(7);

    const revoked = revokeAllDraft(granted, datadog, sample.availablePrivileges);
    expect(roleHasAnyPrivilege(datadog, sample.availablePrivileges, revoked)).toBe(false);
    expect(permissionChangesOf(sample, revoked)).toEqual([]);
  });

  it("filtra roles por nome e pela opção apenas com permissões", () => {
    expect(filterPermissionRoles(sample, {}, "", true).map((role) => role.role)).toEqual(["cloudsqlsuperuser", "devs"]);
    expect(filterPermissionRoles(sample, {}, "dev", false).map((role) => role.role)).toEqual(["devs"]);
    expect(filterPermissionRoles(sample, {}, "data", true)).toEqual([]);
  });
});
