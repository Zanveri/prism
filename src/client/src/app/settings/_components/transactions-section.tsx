import { isolationLevels, transactionModes, type IsolationLevel, type TransactionMode } from "@/app/workbench/_lib/transaction";
import { transactionCopy } from "@/app/workbench/_lib/transaction.copy";
import { Field, FieldLabel, Select } from "@/components/ui";

import { preferenceLimits } from "../_lib/preferences";
import { settingsCopy } from "../_lib/settings.copy";
import { usePreferences } from "../_lib/use-preferences";
import { NumberField } from "./number-field";
import { SettingsCard } from "./settings-card";

const copy = settingsCopy.transactions;
const editorCopy = transactionCopy.editor;

const modeOptions = transactionModes.map((mode) => ({
  value: mode,
  label: mode === "manual" ? editorCopy.manual : editorCopy.autoCommit,
}));

const isolationOptions = isolationLevels.map((level) => ({
  value: level,
  label: editorCopy.levels[level],
}));

/**
 * Transações (RN-CONFIG-007 e RN-ISOL-006): o modo de transação padrão (`autoCommit` ou `manual`), o nível de isolamento padrão das abas novas
 * e os tempos limite (timeout) padrão de conexão e comando aplicados às conexões que não definem um valor próprio.
 */
export function TransactionsSection({ anchor }: { anchor: string }) {
  const { preferences, update } = usePreferences();

  return (
    <SettingsCard anchor={anchor} title={copy.title}>
      <div className="grid max-w-2xl grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-4">
        <Field>
          <FieldLabel htmlFor="cfg-modo-transacao">{copy.defaultMode}</FieldLabel>
          <Select
            id="cfg-modo-transacao"
            value={preferences.transactions.mode}
            options={modeOptions}
            onChange={(value) => {
              if ((transactionModes as readonly string[]).includes(value)) {
                update({ transactions: { mode: value as TransactionMode } });
              }
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="cfg-nivel-isolamento">{copy.defaultIsolation}</FieldLabel>
          <Select
            id="cfg-nivel-isolamento"
            value={preferences.transactions.isolationLevel}
            options={isolationOptions}
            onChange={(value) => {
              if ((isolationLevels as readonly string[]).includes(value)) {
                update({ transactions: { isolationLevel: value as IsolationLevel } });
              }
            }}
          />
        </Field>
      </div>
      <p className="text-xs text-muted">{copy.note}</p>

      <div className="mt-2 flex flex-col gap-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold text-ink">{copy.timeouts.title}</h3>
        <div className="grid max-w-2xl grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-4">
          <NumberField
            id="cfg-timeout-conexao"
            label={copy.timeouts.connectLabel}
            value={preferences.timeouts.connectSeconds}
            {...preferenceLimits.connectTimeoutSeconds}
            onCommit={(connectSeconds) => update({ timeouts: { connectSeconds } })}
          />
          <NumberField
            id="cfg-timeout-comando"
            label={copy.timeouts.commandLabel}
            value={preferences.timeouts.commandSeconds}
            {...preferenceLimits.commandTimeoutSeconds}
            onCommit={(commandSeconds) => update({ timeouts: { commandSeconds } })}
          />
        </div>
        <p className="text-xs text-muted">{copy.timeouts.hint}</p>
      </div>
    </SettingsCard>
  );
}
