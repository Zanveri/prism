import { Button, Field, FieldLabel, Input, PlusIcon, Select, TrashIcon, UndoIcon } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import {
  cellColorStyle,
  dataColorMatchByOptions,
  dataColorOperators,
  dataColorTargets,
  dataTypeColorKeys,
  effectiveTypeColor,
  isValidRegexPattern,
  resolveCellColor,
  themeDataColors,
  type DataColorMatchBy,
  type DataColorOperator,
  type DataColorRule,
  type DataColorTarget,
  type DataTypeColorKey,
} from "../_lib/data-colors";
import { formatCellValue } from "../_lib/data-format";
import { settingsCopy } from "../_lib/settings.copy";
import type { ThemeId } from "../_lib/theme";
import { themePreviews } from "../_lib/themes";
import { usePreferences } from "../_lib/use-preferences";

const copy = settingsCopy.appearance.dataColors;

const sampleCells = [
  { column: { name: "ped_nroped", type: "bigint", kind: "number" as const }, raw: "8443528254" },
  { column: { name: "cliente", type: "varchar", kind: "text" as const }, raw: "Zanveri" },
  { column: { name: "last_modification", type: "timestamp", kind: "datetime" as const }, raw: "2026-12-09 15:46:14.502" },
  { column: { name: "ativo", type: "boolean", kind: "boolean" as const }, raw: "true" },
  { column: { name: "deleted", type: "boolean", kind: "boolean" as const }, raw: "false" },
  { column: { name: "payload", type: "bytea", kind: "binary" as const }, raw: "0x48656C6C6F" },
  { column: { name: "obs", type: "text", kind: "text" as const }, raw: null },
] as const;

const matchByOptions = dataColorMatchByOptions.map((value) => ({
  value,
  label: copy.matchBy[value],
}));

const operatorOptions = dataColorOperators.map((value) => ({
  value,
  label: copy.operators[value],
}));

const targetOptions = dataColorTargets.map((value) => ({
  value,
  label: copy.targets[value],
}));

const overrideTargetOptions = [
  { value: "inherit", label: copy.targets.inherit },
  ...targetOptions,
];

function createRuleId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID().slice(0, 12);
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Configuração de colorização da grade de resultados por tipo de dado ou identificador avançado.
 * Vem desativada por padrão; quando desativada, apenas o interruptor e a explicação aparecem.
 */
export function DataColorsSection({ appliedTheme }: { appliedTheme: ThemeId }) {
  const { preferences, update } = usePreferences();
  const dataColors = preferences.dataColors;
  const previewColors = themePreviews[appliedTheme];
  const themePalette = themeDataColors(appliedTheme);

  const hasAnyOverride = Object.keys(dataColors.overrides).length > 0;

  function setTypeColor(key: DataTypeColorKey, color: string) {
    const normalized = color.toLowerCase();
    const themeDefault = themePalette[key].toLowerCase();
    const current = dataColors.overrides[key];
    const nextOverrides = { ...dataColors.overrides };

    if (normalized === themeDefault) {
      if (current?.target === undefined) delete nextOverrides[key];
      else nextOverrides[key] = { target: current.target };
    } else {
      nextOverrides[key] = { ...(current ?? {}), color };
    }

    update({ dataColors: { overrides: nextOverrides } });
  }

  function setTypeTarget(key: DataTypeColorKey, targetValue: string) {
    const current = dataColors.overrides[key];
    const nextOverrides = { ...dataColors.overrides };

    if (targetValue === "inherit") {
      if (current?.color === undefined) delete nextOverrides[key];
      else nextOverrides[key] = { color: current.color };
    } else if ((dataColorTargets as readonly string[]).includes(targetValue)) {
      nextOverrides[key] = { ...(current ?? {}), target: targetValue as DataColorTarget };
    }

    update({ dataColors: { overrides: nextOverrides } });
  }

  function resetType(key: DataTypeColorKey) {
    if (!(key in dataColors.overrides)) return;
    const nextOverrides = { ...dataColors.overrides };
    delete nextOverrides[key];
    update({ dataColors: { overrides: nextOverrides } });
  }

  function resetAllTypes() {
    update({ dataColors: { overrides: {} } });
  }

  function addRule() {
    const nextRule: DataColorRule = {
      id: createRuleId(),
      enabled: true,
      matchBy: "columnName",
      operator: "contains",
      pattern: "",
      color: themePalette.number,
      target: dataColors.target,
    };
    update({ dataColors: { rules: [...dataColors.rules, nextRule] } });
  }

  function updateRule(id: string, patch: Partial<DataColorRule>) {
    update({
      dataColors: {
        rules: dataColors.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
      },
    });
  }

  function removeRule(id: string) {
    update({
      dataColors: {
        rules: dataColors.rules.filter((rule) => rule.id !== id),
      },
    });
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <h3 className="text-sm font-semibold text-ink">{copy.title}</h3>
      <label className="flex cursor-pointer items-center gap-2.5">
        <input
          id="cfg-cor-dados"
          type="checkbox"
          checked={dataColors.enabled}
          onChange={(event) => update({ dataColors: { enabled: event.target.checked } })}
          className="m-0 size-[18px] flex-none cursor-pointer accent-accent"
        />
        <span>{copy.toggle}</span>
      </label>
      <p className="-mt-1.5 text-xs text-muted">{copy.hint}</p>

      {dataColors.enabled ? (
        <div data-data-colors-panel className="flex flex-col gap-4 rounded-lg border border-border bg-panel/50 p-4">
          <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
            <legend className="mb-1 p-0 text-sm text-muted">{copy.defaultTargetLabel}</legend>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {dataColorTargets.map((target) => (
                <label key={target} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="cfg-cor-dados-alvo"
                    value={target}
                    checked={dataColors.target === target}
                    onChange={() => update({ dataColors: { target } })}
                    className="m-0 size-[18px] flex-none cursor-pointer accent-accent"
                  />
                  <span>{copy.targets[target]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Prévia ao vivo da grade com as cores e regras atuais */}
          <div className="flex flex-col overflow-hidden rounded-md border" style={{ background: previewColors.bg, color: previewColors.fg, borderColor: previewColors.linha }}>
            <div className="border-b px-3 py-1.5 text-xs font-medium" style={{ background: previewColors.painel, borderColor: previewColors.linha }}>
              {copy.previewTitle}
            </div>
            <div className="overflow-x-auto">
              <div className="flex min-w-max border-b text-xs font-semibold" style={{ background: previewColors.painel, borderColor: previewColors.linha }}>
                {sampleCells.map((sample) => (
                  <div key={sample.column.name} className="w-36 flex-none truncate border-r px-2.5 py-1.5" style={{ borderColor: previewColors.linha }}>
                    <span>{sample.column.name}</span>
                    <span className="ml-1.5 font-normal opacity-65">{sample.column.type}</span>
                  </div>
                ))}
              </div>
              <div className="flex min-w-max font-mono text-xs">
                {sampleCells.map((sample) => {
                  const display = sample.raw === null ? preferences.results.nullText : formatCellValue(sample.raw, sample.column, preferences.dataFormat);
                  const resolved = resolveCellColor(dataColors, appliedTheme, sample.column, sample.raw, display);
                  const colorStyle = cellColorStyle(resolved);
                  const align = sample.column.kind === "number" ? "text-right" : sample.column.kind === "boolean" && preferences.dataFormat.boolean === "checkbox" ? "text-center" : "text-left";
                  return (
                    <div
                      key={sample.column.name}
                      className={cn("w-36 flex-none truncate border-r px-2.5 py-1.5", align)}
                      style={{ borderColor: previewColors.linha, ...colorStyle }}
                    >
                      {display}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Cores por tipo de dado */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">{copy.typesTitle}</span>
              {hasAnyOverride ? (
                <Button type="button" variant="secondary" size="compact" onClick={resetAllTypes} className="h-7 px-2.5 text-xs">
                  <UndoIcon className="size-3.5" />
                  {copy.resetAll}
                </Button>
              ) : null}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-2">
              {dataTypeColorKeys.map((key) => {
                const { color, customized } = effectiveTypeColor(key, appliedTheme, dataColors);
                const overrideTarget = dataColors.overrides[key]?.target ?? "inherit";
                return (
                  <div key={key} className="flex items-center gap-2 rounded-md border border-border bg-raised px-2.5 py-2">
                    <label className="relative flex size-7 flex-none cursor-pointer items-center justify-center overflow-hidden rounded border border-border-strong" style={{ backgroundColor: color }}>
                      <input
                        type="color"
                        aria-label={copy.types[key]}
                        value={color.toLowerCase()}
                        onChange={(event) => setTypeColor(key, event.target.value)}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-xs font-medium text-ink">{copy.types[key]}</span>
                      <span className="font-mono text-[11px] text-muted uppercase">{color}</span>
                    </div>
                    <div className="w-28 flex-none">
                      <Select
                        aria-label={`${copy.types[key]} · ${copy.defaultTargetLabel}`}
                        value={overrideTarget}
                        options={overrideTargetOptions}
                        onChange={(value) => setTypeTarget(key, value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="compact"
                      disabled={!customized}
                      title={copy.resetOne}
                      aria-label={`${copy.resetOne} ${copy.types[key]}`}
                      onClick={() => resetType(key)}
                      className="size-7 flex-none px-0"
                    >
                      <UndoIcon className="size-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Identificadores avançados (regras personalizadas) */}
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-ink">{copy.rulesTitle}</span>
                <p className="text-xs text-muted">{copy.rulesHint}</p>
              </div>
              <Button type="button" variant="secondary" size="compact" onClick={addRule} disabled={dataColors.rules.length >= 50} className="h-7 px-2.5 text-xs">
                <PlusIcon className="size-3.5" />
                {copy.addRule}
              </Button>
            </div>

            {dataColors.rules.length === 0 ? (
              <p className="text-xs text-muted">{copy.noRules}</p>
            ) : (
              <div className="flex flex-col gap-2">
                {dataColors.rules.map((rule) => {
                  const regexInvalid = rule.operator === "regex" && !isValidRegexPattern(rule.pattern);
                  return (
                    <div key={rule.id} className="flex flex-col gap-1.5 rounded-md border border-border bg-raised p-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={copy.ruleEnabled}
                          checked={rule.enabled}
                          onChange={(event) => updateRule(rule.id, { enabled: event.target.checked })}
                          className="m-0 size-4 flex-none cursor-pointer accent-accent"
                        />
                        <div className="w-36 flex-none">
                          <Select
                            aria-label={copy.matchByLabel}
                            value={rule.matchBy}
                            options={matchByOptions}
                            onChange={(value) => {
                              if ((dataColorMatchByOptions as readonly string[]).includes(value)) updateRule(rule.id, { matchBy: value as DataColorMatchBy });
                            }}
                          />
                        </div>
                        <div className="w-32 flex-none">
                          <Select
                            aria-label={copy.operatorLabel}
                            value={rule.operator}
                            options={operatorOptions}
                            onChange={(value) => {
                              if ((dataColorOperators as readonly string[]).includes(value)) updateRule(rule.id, { operator: value as DataColorOperator });
                            }}
                          />
                        </div>
                        <Field className="min-w-[160px] flex-1">
                          <FieldLabel className="sr-only">{copy.patternPlaceholder}</FieldLabel>
                          <Input
                            type="text"
                            value={rule.pattern}
                            placeholder={copy.patternPlaceholder}
                            aria-invalid={regexInvalid || undefined}
                            onChange={(event) => updateRule(rule.id, { pattern: event.target.value })}
                            className={cn("h-8 text-xs", regexInvalid && "border-danger")}
                          />
                        </Field>
                        <div className="w-32 flex-none">
                          <Select
                            aria-label={copy.defaultTargetLabel}
                            value={rule.target}
                            options={targetOptions}
                            onChange={(value) => {
                              if ((dataColorTargets as readonly string[]).includes(value)) updateRule(rule.id, { target: value as DataColorTarget });
                            }}
                          />
                        </div>
                        <label className="relative flex size-8 flex-none cursor-pointer items-center justify-center overflow-hidden rounded border border-border-strong" style={{ backgroundColor: rule.color }}>
                          <input
                            type="color"
                            aria-label={copy.title}
                            value={rule.color.toLowerCase()}
                            onChange={(event) => updateRule(rule.id, { color: event.target.value })}
                            className="absolute inset-0 cursor-pointer opacity-0"
                          />
                        </label>
                        <Button
                          type="button"
                          variant="secondary"
                          size="compact"
                          title={copy.removeRule}
                          aria-label={copy.removeRule}
                          onClick={() => removeRule(rule.id)}
                          className="size-8 flex-none px-0 text-danger"
                        >
                          <TrashIcon className="size-3.5" />
                        </Button>
                      </div>
                      {regexInvalid ? <p className="text-xs text-danger">{copy.invalidRegex}</p> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
