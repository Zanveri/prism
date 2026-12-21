import { useId, useMemo, useState } from "react";

import { Button, FieldError, FormMessage, PlusIcon, type Engine } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { dataImportCopy } from "../../_lib/data-import/data-import.copy";
import { addColumnSql, isValidColumnType, type MissingColumn } from "../../_lib/data-import/missing-columns";

const mc = dataImportCopy.mapping.missingColumns;

export type CreateMissingColumnInput = { name: string; type: string };

export type MissingColumnsPanelProps = {
  place: { schema: string; table: string };
  engine: Engine | undefined;
  columns: readonly MissingColumn[];
  creating: boolean;
  error: string | null;
  onCreate: (columns: readonly CreateMissingColumnInput[]) => void;
};

/**
 * Painel de sugestão na etapa Mapeamento da cópia entre bancos: mostra as colunas da origem que
 * não existem na tabela de destino e permite selecionar uma, várias ou todas para criá-las (como
 * anuláveis) e mapeá-las automaticamente.
 */
export function MissingColumnsPanel({ place, engine, columns, creating, error, onCreate }: MissingColumnsPanelProps) {
  const titleId = useId();
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(() => new Set());
  const [customTypes, setCustomTypes] = useState<Record<string, string>>({});
  const [showSql, setShowSql] = useState(false);

  const typeOf = (column: MissingColumn) => customTypes[column.name] ?? column.suggestedType;

  const selected = useMemo(
    () =>
      columns
        .filter((column) => !unchecked.has(column.name))
        .map((column) => ({ name: column.name, type: typeOf(column) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, unchecked, customTypes],
  );

  const invalidSelected = selected.find((column) => !isValidColumnType(place, column, engine)) ?? null;
  const allSelected = selected.length === columns.length;

  const previewStatements = useMemo(
    () =>
      selected
        .filter((column) => isValidColumnType(place, column, engine))
        .map((column) => `${addColumnSql(place, column, engine)};`),
    [selected, place, engine],
  );

  if (columns.length === 0) return null;

  function toggleOne(name: string, checked: boolean) {
    setUnchecked((current) => {
      const next = new Set(current);
      if (checked) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) setUnchecked(new Set(columns.map((column) => column.name)));
    else setUnchecked(new Set());
  }

  function setType(name: string, value: string) {
    setCustomTypes((current) => ({ ...current, [name]: value }));
  }

  return (
    <section aria-labelledby={titleId} aria-busy={creating} className="flex flex-col gap-3 rounded-md border border-accent/50 bg-accent/10 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h4 id={titleId} className="text-sm font-medium text-ink">
            {mc.title(columns.length, place.schema, place.table)}
          </h4>
          <p className="text-xs text-muted">{mc.hint}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {columns.length > 1 ? (
            <Button type="button" variant="secondary" size="compact" onClick={toggleAll} disabled={creating}>
              {allSelected ? mc.deselectAll : mc.selectAll}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="compact" onClick={() => setShowSql((current) => !current)} disabled={selected.length === 0}>
            {showSql ? mc.hideSql : mc.showSql}
          </Button>
        </div>
      </div>

      <ul className="flex max-h-48 flex-col gap-1.5 overflow-y-auto rounded-md border border-border bg-background/80 p-1.5">
        {columns.map((column) => {
          const checked = !unchecked.has(column.name);
          const value = typeOf(column);
          const valid = isValidColumnType(place, { name: column.name, type: value }, engine);
          const showSourceType = column.sourceType.trim() !== "" && column.sourceType.trim().toLowerCase() !== value.trim().toLowerCase();
          return (
            <li key={column.name} className="flex flex-wrap items-center gap-2 rounded px-2 py-1 hover:bg-selected">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={creating}
                  onChange={(event) => toggleOne(column.name, event.target.checked)}
                  className="m-0 size-4 flex-none cursor-pointer accent-accent"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-mono text-sm text-ink" title={column.name}>
                    <bdi>{column.name}</bdi>
                  </span>
                  {showSourceType ? <span className="truncate font-mono text-[11px] text-subtle">{mc.sourceType(column.sourceType)}</span> : null}
                </span>
              </label>

              <input
                type="text"
                value={value}
                disabled={creating}
                aria-label={mc.typeLabel(column.name)}
                aria-invalid={!valid || undefined}
                onChange={(event) => setType(column.name, event.target.value)}
                className={cn(
                  "h-7 w-44 rounded border bg-background px-2 font-mono text-xs text-ink focus:border-accent focus:outline-none",
                  valid ? "border-border-strong" : "border-danger",
                )}
              />

              {columns.length > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  disabled={creating || !valid}
                  aria-label={mc.createOneLabel(column.name)}
                  onClick={() => onCreate([{ name: column.name, type: value.trim() }])}
                >
                  <PlusIcon />
                  {mc.createOne}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>

      {invalidSelected === null ? null : <FieldError>{mc.invalidType(invalidSelected.name)}</FieldError>}

      {showSql && previewStatements.length > 0 ? (
        <pre className="max-h-32 overflow-auto rounded-md border border-border bg-background px-2.5 py-2 font-mono text-xs text-ink">
          {previewStatements.join("\n")}
        </pre>
      ) : null}

      {error === null ? null : <FormMessage tone="error">{error}</FormMessage>}

      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="primary"
          size="compact"
          disabled={creating || selected.length === 0 || invalidSelected !== null}
          onClick={() => onCreate(selected.map((column) => ({ name: column.name, type: column.type.trim() })))}
        >
          <PlusIcon />
          {creating ? mc.creating : mc.createSelected(selected.length, columns.length)}
        </Button>
      </div>
    </section>
  );
}
