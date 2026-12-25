import { useState, type ReactNode } from "react";

import { Button, EyeIcon, EyeOffIcon, Field, FieldError, FieldLabel, FolderIcon, LockIcon, Select, TextField, type Engine } from "@/components/ui";
import { chooseSqliteFile } from "@/lib/api/bridge";
import type { FieldErrors } from "@/lib/utils/form";

import { buildConnectionTree, folderOptions } from "../_lib/connection-tree";
import { connectionsCopy } from "../_lib/connections.copy";
import { isFileBasedEngine, newVerification, verificationOf, type Connection, type Folder } from "../_lib/connections.schema";
import { sslSupportOf } from "../_lib/ssl-support";
import { environmentLookup } from "../_lib/environment";
import { inheritedInternalDescriptionsFolder } from "../_lib/internal-descriptions";
import { inheritedProtections, type ConfirmationChoice } from "../_lib/protections";
import type { UserEnvironment } from "../_lib/user-environments";
import { ConnectionNetworkPanels, ConnectionTabBar, tabForErrors, type ConnectionTabId, type NetworkTabId } from "./connection-network-tabs";
import { EnvironmentPicker } from "./environment-picker";
import { InternalDescriptionsSection } from "./internal-descriptions-section";
import { ProtectionsSection } from "./protections-section";
import { SessionSection } from "./session-section";

const copy = connectionsCopy.form;
const monoClassName = "font-mono text-sm";

type ConnectionFieldsProps = {
  /** A conexão gravada (os campos nascem com os valores dela), ou `null` para uma nova. */
  connection: Connection | null;
  /** A aba que abre primeiro: a do que falta para conectar, quando o diálogo abriu por isso. */
  folders: Folder[];
  errors: FieldErrors;
  folderID: string;
  onFolderChange: (folderID: string) => void;
  port: string;
  onPortChange: (port: string) => void;
  password: string;
  onPasswordChange: (password: string) => void;
  passwordShown: boolean;
  /** O olho da senha: mostra ou esconde a digitada, ou, numa conexão gravada sem nada no campo, pede a senha do usuário (RN-CONN-002). */
  onPasswordEye: () => void;
  color: string | null;
  onColorChange: (color: string | null) => void;
  /** Os ambientes do usuário (RN-AMB-001), que a seção Ambiente oferece para reaproveitar. */
  environments?: readonly UserEnvironment[];
  /** RN-PROT-001 e 002: as proteções PRÓPRIAS da conexão, estado do diálogo (o somente leitura que muda pede a senha ao salvar, RN-PROT-003). */
  confirm: ConfirmationChoice;
  onConfirmChange: (confirm: ConfirmationChoice) => void;
  readOnly: boolean;
  onReadOnlyChange: (readOnly: boolean) => void;
  /** RN-VERIF-001: o banco escolhido (a consulta dele é a dica da consulta de verificação) e "Verificar a cada", estado do diálogo. */
  engine: Engine | null;
  verifying: boolean;
  onVerifyingChange: (verifying: boolean) => void;
  useInternalDescriptions?: boolean | null;
  onUseInternalDescriptionsChange?: (value: boolean | null) => void;
  /** RN-VERIF-003: o indicador da última verificação da conexão gravada e conectada, no painel "Sessão da conexão". */
  checkIndicator?: ReactNode;
};

/**
 * Os campos da conexão (RN-CONN-010), no passo das configurações do diálogo:
 * - Para bancos em rede: barra de abas ("Principal", "SSH", "SSL" e "Proxy"), nome, pasta, host, porta, banco, usuário, senha, sessão da conexão, ambiente e proteções.
 * - Para SQLite (banco de arquivo local): apenas nome, pasta, arquivo do banco (com botão "Procurar…"), senha de criptografia opcional, ambiente e proteções — sem host, porta, usuário nem abas de rede.
 */
export function ConnectionFields({ connection, folders, errors, folderID, onFolderChange, port, onPortChange, password, onPasswordChange, passwordShown, onPasswordEye, color, onColorChange, environments = [], confirm, onConfirmChange, readOnly, onReadOnlyChange, engine, verifying, onVerifyingChange, useInternalDescriptions = null, onUseInternalDescriptionsChange, checkIndicator }: ConnectionFieldsProps) {
  const folder = folderID === "" ? null : folderID;
  const fileBased = isFileBasedEngine(engine);
  const [database, setDatabase] = useState(connection?.database ?? "");
  const [browsingFile, setBrowsingFile] = useState(false);
  const [activeTab, setActiveTab] = useState<ConnectionTabId>("main");
  const [enabledTabs, setEnabledTabs] = useState<Record<NetworkTabId, boolean>>({
    ssh: Boolean(connection?.ssh),
    ssl: Boolean(connection?.ssl),
    proxy: Boolean(connection?.proxy),
  });
  const [prevErrors, setPrevErrors] = useState(errors);

  if (errors !== prevErrors) {
    setPrevErrors(errors);
    const errorTab = fileBased ? "main" : tabForErrors(errors);
    if (errorTab !== null) setActiveTab(errorTab);
  }

  // RN-REDE-009: trocado o banco por um sem SSL, a aba some e o SSL dela não vai para a API.
  const withoutSsl = sslSupportOf(engine) === null;
  const effectiveTab: ConnectionTabId = fileBased || (withoutSsl && activeTab === "ssl") ? "main" : activeTab;
  const effectiveEnabledTabs: Record<NetworkTabId, boolean> = fileBased ? { ssh: false, ssl: false, proxy: false } : { ...enabledTabs, ssl: enabledTabs.ssl && !withoutSsl };

  function handleEnableTab(tab: NetworkTabId) {
    setEnabledTabs((current) => ({ ...current, [tab]: true }));
    setActiveTab(tab);
  }

  function handleDisableTab(tab: NetworkTabId) {
    setEnabledTabs((current) => ({ ...current, [tab]: false }));
    if (activeTab === tab) setActiveTab("main");
  }

  async function handleBrowseSqliteFile() {
    if (browsingFile) return;
    setBrowsingFile(true);
    try {
      const picked = await chooseSqliteFile();
      if (picked !== null) setDatabase(picked);
    } finally {
      setBrowsingFile(false);
    }
  }

  const savedVerification = connection === null ? newVerification : verificationOf(connection);

  return (
    <div className="flex flex-col gap-5">
      {fileBased ? null : (
        <ConnectionTabBar
          engine={engine}
          activeTab={effectiveTab}
          onSelectTab={setActiveTab}
          enabledTabs={effectiveEnabledTabs}
          onEnableTab={handleEnableTab}
          onDisableTab={handleDisableTab}
          errors={errors}
        />
      )}

      <div hidden={effectiveTab !== "main"} className={effectiveTab === "main" ? "flex flex-col gap-6" : undefined}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4">
          <TextField id="cx-name" name="name" label={copy.name} defaultValue={connection?.name ?? ""} autoComplete="off" error={errors.name} />

          <Field>
            <FieldLabel htmlFor="cx-folder">{copy.folder}</FieldLabel>
            <Select id="cx-folder" name="folderID" value={folderID} onChange={onFolderChange} options={folderOptions(buildConnectionTree(folders, []))} placeholder={copy.noFolder} invalid={Boolean(errors.folderID)} />
            <FieldError id="cx-folder-error">{errors.folderID}</FieldError>
          </Field>

          {fileBased ? (
            <>
              <input type="hidden" name="host" value="" />
              <input type="hidden" name="port" value="0" />
              <input type="hidden" name="userName" value="" />

              <div className="col-span-full flex flex-col gap-1.5">
                <TextField
                  id="cx-database"
                  name="database"
                  label={copy.sqlite.file}
                  value={database}
                  onChange={(event) => setDatabase(event.target.value)}
                  placeholder={copy.sqlite.filePlaceholder}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  error={errors.database}
                  className={monoClassName}
                  action={
                    <Button type="button" variant="secondary" onClick={() => void handleBrowseSqliteFile()} disabled={browsingFile} className="h-10 flex-none px-3">
                      <FolderIcon className="size-4" />
                      <span>{copy.sqlite.browse}</span>
                    </Button>
                  }
                />
                <p className="text-xs text-muted">{copy.sqlite.fileHint}</p>
              </div>

              <div className="col-span-full">
                <TextField
                  id="cx-password"
                  name="password"
                  label={copy.sqlite.passwordOptional}
                  type={passwordShown ? "text" : "password"}
                  value={password}
                  onChange={(event) => onPasswordChange(event.target.value)}
                  placeholder={connection?.hasPassword ? copy.passwordKept : copy.sqlite.passwordPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  error={errors.password}
                  action={
                    <button
                      type="button"
                      aria-label={passwordShown ? copy.hidePassword : copy.showPassword}
                      title={passwordShown ? copy.hidePassword : copy.showPassword}
                      onClick={onPasswordEye}
                      className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-md border border-border-strong text-ink transition-colors hover:bg-selected"
                    >
                      {passwordShown ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                  }
                />
              </div>
            </>
          ) : (
            <>
              <TextField id="cx-host" name="host" label={copy.host} defaultValue={connection?.host ?? ""} autoComplete="off" autoCapitalize="none" spellCheck={false} error={errors.host} className={monoClassName} />

              <TextField id="cx-port" name="port" label={copy.port} value={port} onChange={(event) => onPortChange(event.target.value)} inputMode="numeric" autoComplete="off" error={errors.port} className={monoClassName} />

              <TextField id="cx-database" name="database" label={copy.database} value={database} onChange={(event) => setDatabase(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} error={errors.database} className={monoClassName} />

              <TextField id="cx-user-name" name="userName" label={copy.userName} defaultValue={connection?.userName ?? ""} autoComplete="off" autoCapitalize="none" spellCheck={false} error={errors.userName} className={monoClassName} />

              <TextField
                id="cx-password"
                name="password"
                label={copy.password}
                type={passwordShown ? "text" : "password"}
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
                placeholder={connection?.hasPassword ? copy.passwordKept : undefined}
                autoComplete="off"
                spellCheck={false}
                error={errors.password}
                action={
                  <button
                    type="button"
                    aria-label={passwordShown ? copy.hidePassword : copy.showPassword}
                    title={passwordShown ? copy.hidePassword : copy.showPassword}
                    onClick={onPasswordEye}
                    className="flex size-10 flex-none cursor-pointer items-center justify-center rounded-md border border-border-strong text-ink transition-colors hover:bg-selected"
                  >
                    {passwordShown ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                }
              />

              <p className="col-span-full flex gap-2 text-xs text-muted">
                <LockIcon className="mt-px" />
                <span>{copy.passwordNotice}</span>
              </p>
            </>
          )}
        </div>

        {/* RN-VERIF-001: na conexão nova em rede, a verificação padrão; no SQLite (arquivo local), fica oculta com os valores preservados. */}
        {fileBased ? (
          <>
            <input type="hidden" name="verificationEnabled" value={String(connection ? savedVerification.verificationEnabled : false)} />
            <input type="hidden" name="verificationInterval" value={String(savedVerification.verificationInterval)} />
            <input type="hidden" name="verificationQuery" value={savedVerification.verificationQuery ?? ""} />
            <input type="hidden" name="connectTimeoutSeconds" value={connection?.connectTimeoutSeconds == null ? "" : String(connection.connectTimeoutSeconds)} />
            <input type="hidden" name="commandTimeoutSeconds" value={connection?.commandTimeoutSeconds == null ? "" : String(connection.commandTimeoutSeconds)} />
          </>
        ) : (
          <SessionSection
            idPrefix="cx"
            engine={engine}
            saved={savedVerification}
            verifying={verifying}
            onVerifyingChange={onVerifyingChange}
            indicator={checkIndicator}
            connectTimeoutSeconds={connection?.connectTimeoutSeconds ?? null}
            commandTimeoutSeconds={connection?.commandTimeoutSeconds ?? null}
            errors={errors}
          />
        )}

        {/* RN-PASTA-005: sem ambiente próprio, a conexão herda o da pasta escolhida aqui (a do campo, que pode ainda não estar gravada). */}
        <EnvironmentPicker
          idPrefix="cx"
          defaultName={connection?.environmentName ?? ""}
          color={color}
          onColorChange={onColorChange}
          errors={errors}
          hint={copy.environment.connectionHint}
          inherited={environmentLookup(folders).inheritedIn(folder)}
          environments={environments}
        />

        {/* RN-PROT-004: o que a pasta escolhida no campo impõe (antes de gravar, como o ambiente herdado), marcado e desabilitado. */}
        <ProtectionsSection idPrefix="cx" subject="connection" confirm={confirm} onConfirmChange={onConfirmChange} readOnly={readOnly} onReadOnlyChange={onReadOnlyChange} inherited={inheritedProtections(folders, folder)} errors={errors} />

        <InternalDescriptionsSection
          idPrefix="cx"
          subject="connection"
          value={useInternalDescriptions}
          onChange={(next) => onUseInternalDescriptionsChange?.(next)}
          inheritedFolder={inheritedInternalDescriptionsFolder(folders, folder)}
        />
      </div>

      <ConnectionNetworkPanels engine={engine} connection={connection} activeTab={effectiveTab} enabledTabs={effectiveEnabledTabs} errors={errors} />
    </div>
  );
}
