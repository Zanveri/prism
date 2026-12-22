import { useMemo, useState } from "react";

import { Button, Dialog, SearchIcon, ShieldCheckIcon, UserIcon, useHost, useToast } from "@/components/ui";
import { hostClipboard } from "@/lib/host/host";
import { cn } from "@/lib/utils/cn";

import type { TablePermissionChange, TablePermissions } from "../../_lib/database-sessions.schema";
import {
  filterPermissionRoles,
  grantAllDraft,
  permissionChangesOf,
  revokeAllDraft,
  roleHasAnyPrivilege,
  roleHasPendingChanges,
  rolePrivilegeState,
  setPrivilegeDraft,
  type PermissionsDraft,
} from "../../_lib/table-permissions";
import { tablePermissionsCopy } from "../../_lib/table-permissions.copy";

const text = tablePermissionsCopy;

type PermissionsSectionProps = {
  permissions: TablePermissions;
  readOnly: boolean;
  onPreviewSql: (changes: readonly TablePermissionChange[]) => Promise<string[] | null>;
  onApply: (changes: readonly TablePermissionChange[]) => Promise<boolean>;
};

export function PermissionsSection({ permissions, readOnly, onPreviewSql, onApply }: PermissionsSectionProps) {
  const toast = useToast();
  const host = useHost();
  const [filterText, setFilterText] = useState("");
  const [onlyWithPermissions, setOnlyWithPermissions] = useState(false);
  const [draft, setDraft] = useState<PermissionsDraft>({});
  const [saving, setSaving] = useState(false);
  const [previewStatements, setPreviewStatements] = useState<string[] | null>(null);

  const filteredRoles = useMemo(
    () => filterPermissionRoles(permissions, draft, filterText, onlyWithPermissions),
    [permissions, draft, filterText, onlyWithPermissions],
  );

  const [selectedRoleName, setSelectedRoleName] = useState<string | null>(() => {
    const firstGranted = permissions.roles.find((role) => role.privileges.length > 0);
    return firstGranted?.role ?? permissions.roles[0]?.role ?? null;
  });

  const selectedRole = useMemo(() => {
    if (selectedRoleName !== null) {
      const exact = permissions.roles.find((role) => role.role === selectedRoleName);
      if (exact !== undefined) return exact;
    }
    return filteredRoles[0] ?? permissions.roles[0] ?? null;
  }, [permissions.roles, filteredRoles, selectedRoleName]);

  const changes = useMemo(() => permissionChangesOf(permissions, draft), [permissions, draft]);
  const hasChanges = changes.length > 0;

  if (!permissions.supported) {
    return <p className="px-4 py-3 text-muted">{text.unsupported}</p>;
  }

  async function handlePreviewSql() {
    if (!hasChanges || saving) return;
    const statements = await onPreviewSql(changes);
    if (statements !== null) {
      setPreviewStatements(statements);
    }
  }

  async function handleSave() {
    if (!hasChanges || saving || readOnly) return;
    setSaving(true);
    try {
      const ok = await onApply(changes);
      if (ok) {
        setDraft({});
      }
    } finally {
      setSaving(false);
    }
  }

  async function copySql(statements: readonly string[]) {
    try {
      await hostClipboard(host).writeText(statements.map((sql) => `${sql};`).join("\n"));
      toast.success(text.copied);
    } catch {
      toast.warning(text.notCopied);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {readOnly ? (
        <div className="flex flex-none items-center gap-2 border-b border-border bg-raised/60 px-4 py-1.5 text-xs text-muted">
          <ShieldCheckIcon className="size-3.5 flex-none text-muted" />
          <span>{text.readOnlyHint}</span>
        </div>
      ) : null}

      {hasChanges && !readOnly ? (
        <div className="flex flex-none flex-wrap items-center gap-2 border-b border-border bg-accent/10 px-4 py-2 text-xs">
          <span className="font-medium text-ink">{text.pendingCount(changes.length)}</span>
          <div className="ml-auto flex items-center gap-2">
            <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" disabled={saving} onClick={() => void handlePreviewSql()}>
              {text.viewSql}
            </Button>
            <Button type="button" variant="secondary" size="compact" className="h-7 px-2.5 text-xs" disabled={saving} onClick={() => setDraft({})}>
              {text.discard}
            </Button>
            <Button type="button" size="compact" className="h-7 px-3 text-xs" disabled={saving} onClick={() => void handleSave()}>
              {saving ? text.saving : text.save}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col @2xl:flex-row">
        {/* Lista de roles à esquerda (como no DBeaver: busca, filtro de roles com permissão, negrito para roles com privilégios) */}
        <div className="flex min-h-0 flex-col border-b border-border bg-panel @2xl:w-[46%] @2xl:max-w-[380px] @2xl:min-w-[230px] @2xl:border-r @2xl:border-b-0">
          <div className="flex flex-none items-center gap-1.5 border-b border-border px-2.5 py-2">
            <div className="relative min-w-0 flex-1">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={filterText}
                onChange={(event) => setFilterText(event.target.value)}
                placeholder={text.filterPlaceholder}
                aria-label={text.filterLabel}
                className="h-7 w-full rounded border border-border bg-background pr-2 pl-7 text-xs text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="button"
              aria-pressed={onlyWithPermissions}
              title={text.onlyWithPermissions}
              onClick={() => setOnlyWithPermissions((current) => !current)}
              className={cn(
                "flex h-7 flex-none cursor-pointer items-center justify-center rounded border px-2 text-xs transition-colors",
                onlyWithPermissions
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-border bg-background text-muted hover:bg-selected hover:text-ink",
              )}
            >
              <ShieldCheckIcon className="size-3.5" />
            </button>
          </div>

          <div className="flex flex-none items-center justify-between border-b border-border/60 bg-raised/50 px-3 py-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">
            <span>{text.rolesHeading}</span>
            {permissions.owner ? <span className="truncate font-normal normal-case">{text.ownerLabel(permissions.owner)}</span> : null}
          </div>

          <div role="listbox" aria-label={text.rolesHeading} className="min-h-0 flex-1 overflow-y-auto p-1">
            {filteredRoles.length === 0 ? (
              <p className="px-2.5 py-3 text-xs text-muted">
                {filterText.trim().length > 0 ? text.noMatch(filterText.trim()) : text.noRoles}
              </p>
            ) : (
              filteredRoles.map((role) => {
                const active = selectedRole?.role === role.role;
                const granted = roleHasAnyPrivilege(role, permissions.availablePrivileges, draft);
                const dirty = roleHasPendingChanges(role, permissions.availablePrivileges, draft);

                return (
                  <button
                    key={role.role}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => setSelectedRoleName(role.role)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors",
                      active ? "bg-selected text-ink" : "hover:bg-selected/50",
                      granted ? "font-semibold text-ink" : "font-normal text-muted",
                    )}
                  >
                    <UserIcon className={cn("size-3.5 flex-none", granted ? "text-accent" : "text-subtle")} />
                    <span className="min-w-0 flex-1 truncate font-mono">{role.role}</span>
                    {dirty ? <span aria-hidden className="size-1.5 flex-none rounded-full bg-accent" /> : null}
                    {role.isOwner ? (
                      <span className="flex-none rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">{text.ownerBadge}</span>
                    ) : role.role === "PUBLIC" ? (
                      <span className="flex-none rounded bg-raised px-1.5 py-0.5 text-[10px] font-normal text-muted">{text.publicBadge}</span>
                    ) : role.isSuperuser ? (
                      <span className="flex-none rounded bg-raised px-1.5 py-0.5 text-[10px] font-normal text-muted">{text.superuserBadge}</span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Grade de privilégios da role selecionada à direita */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          {selectedRole === null ? (
            <p className="px-4 py-3 text-sm text-muted">{text.selectRole}</p>
          ) : (
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b border-border bg-raised/40 px-4 py-2">
                <UserIcon className="size-4 text-accent" />
                <span className="font-mono text-sm font-semibold text-ink">{selectedRole.role}</span>
                {selectedRole.isOwner ? (
                  <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-medium text-accent">{text.ownerBadge}</span>
                ) : null}
                {selectedRole.isSuperuser ? (
                  <span className="rounded border border-border bg-raised px-1.5 py-0.5 text-[11px] text-muted">{text.superuserBadge}</span>
                ) : null}
              </div>

              <table className="w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="h-9 border-b border-border bg-raised px-4 text-left text-xs font-medium text-muted">
                      {text.permissionColumn}
                    </th>
                    <th scope="col" className="h-9 w-32 border-b border-border bg-raised px-4 text-left text-xs font-medium text-muted">
                      {text.withGrantColumn}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {permissions.availablePrivileges.map((privilege) => {
                    const state = rolePrivilegeState(selectedRole, privilege, draft);
                    return (
                      <tr key={privilege} className="hover:bg-selected/30">
                        <td className="h-9 border-b border-selected px-4 py-1.5">
                          <label className={cn("inline-flex items-center gap-2.5 font-mono text-xs", readOnly ? "cursor-default" : "cursor-pointer")}>
                            <input
                              type="checkbox"
                              checked={state.granted}
                              disabled={readOnly || saving}
                              onChange={(event) =>
                                setDraft((current) =>
                                  setPrivilegeDraft(current, selectedRole, privilege, {
                                    granted: event.target.checked,
                                    withGrantOption: event.target.checked ? state.withGrantOption : false,
                                  }),
                                )
                              }
                              className="size-3.5 rounded border-border accent-accent"
                            />
                            <span className={state.granted ? "font-medium text-ink" : "text-body"}>{privilege}</span>
                          </label>
                        </td>
                        <td className="h-9 border-b border-selected px-4 py-1.5">
                          <label className={cn("inline-flex items-center", readOnly || !state.granted ? "cursor-default opacity-50" : "cursor-pointer")}>
                            <input
                              type="checkbox"
                              aria-label={`${privilege} ${text.withGrantColumn}`}
                              checked={state.withGrantOption}
                              disabled={readOnly || saving || !state.granted}
                              onChange={(event) =>
                                setDraft((current) =>
                                  setPrivilegeDraft(current, selectedRole, privilege, {
                                    granted: true,
                                    withGrantOption: event.target.checked,
                                  }),
                                )
                              }
                              className="size-3.5 rounded border-border accent-accent"
                            />
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  className="h-7 px-2.5 text-xs"
                  disabled={readOnly || saving}
                  onClick={() => setDraft((current) => grantAllDraft(current, selectedRole, permissions.availablePrivileges))}
                >
                  {text.grantAll}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  className="h-7 px-2.5 text-xs"
                  disabled={readOnly || saving}
                  onClick={() => setDraft((current) => revokeAllDraft(current, selectedRole, permissions.availablePrivileges))}
                >
                  {text.revokeAll}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {previewStatements === null ? null : (
        <Dialog
          open
          size="lg"
          title={text.sqlTitle}
          description={text.sqlDescription}
          onClose={() => setPreviewStatements(null)}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setPreviewStatements(null)}>
                {text.close}
              </Button>
              <Button type="button" onClick={() => void copySql(previewStatements)}>
                {text.copySql}
              </Button>
            </>
          }
        >
          <div className="flex max-h-80 flex-col gap-2 overflow-auto rounded-md border border-border bg-background p-3">
            {previewStatements.map((statement, index) => (
              <pre key={index} className="font-editor text-xs break-words whitespace-pre-wrap text-ink">
                {`${statement};`}
              </pre>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}
