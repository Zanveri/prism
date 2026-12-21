import { useState, type FormEvent } from "react";

import { Button, Dialog, type Engine } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { executionPlanCopy } from "../_lib/execution-plan.copy";
import type { ExplainOptions } from "../_lib/execution-plan.schema";

const copy = executionPlanCopy.dialog;

type ExplainOptionsDialogProps = {
  open: boolean;
  engine: Engine | undefined;
  initial: ExplainOptions;
  onConfirm: (options: ExplainOptions) => void;
  onClose: () => void;
};

type OptionKey = keyof ExplainOptions;

const postgresOptions: readonly OptionKey[] = ["analyze", "verbose", "costs", "settings", "buffers", "wal", "timing"];
const mysqlOptions: readonly OptionKey[] = ["analyze"];

/**
 * Diálogo de configuração do EXPLAIN (no formato do DBeaver): no PostgreSQL expõe ANALYZE, VERBOSE, COSTS,
 * SETTINGS, BUFFERS, WAL e TIMING; no MySQL/MariaDB permite alternar entre EXPLAIN FORMAT=JSON e EXPLAIN ANALYZE.
 */
export function ExplainOptionsDialog({ open, engine, initial, onConfirm, onClose }: ExplainOptionsDialogProps) {
  const [options, setOptions] = useState<ExplainOptions>(initial);
  const isPostgres = engine === 1;
  const isInformix = engine === 3;
  const visibleKeys = isPostgres ? postgresOptions : mysqlOptions;

  function toggle(key: OptionKey) {
    setOptions((prev) => {
      const nextValue = !prev[key];
      const next = { ...prev, [key]: nextValue };
      if (key === "analyze" && nextValue) {
        next.timing = true;
      }
      if (key === "analyze" && !nextValue) {
        next.wal = false;
      }
      return next;
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onConfirm(options);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title}
      description={isPostgres ? copy.descriptionPg : isInformix ? copy.descriptionInformix : copy.descriptionMysql}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button type="submit" form="prism-explain-options-form" autoFocus>
            {copy.confirm}
          </Button>
        </>
      }
    >
      <form id="prism-explain-options-form" onSubmit={handleSubmit} className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
          {visibleKeys.map((key) => {
            const requiresAnalyze = isPostgres && (key === "wal" || key === "timing");
            const disabled = requiresAnalyze && !options.analyze;
            const checked = disabled ? false : options[key];
            const meta = copy.options[key];
            return (
              <label
                key={key}
                className={cn(
                  "flex items-start gap-2.5 rounded-md border border-border bg-raised/50 px-3 py-2 text-sm transition-colors",
                  disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer hover:border-border-strong hover:bg-selected/40",
                )}
              >
                <input
                  type="checkbox"
                  name={key}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(key)}
                  className="mt-0.5 size-4 accent-accent"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2 font-mono text-xs font-semibold text-ink">
                    <span>{meta.label}</span>
                    {requiresAnalyze && disabled ? (
                      <span className="font-sans text-[11px] font-normal text-muted">({copy.requiresAnalyze})</span>
                    ) : null}
                  </span>
                  <span className="text-xs text-muted">{meta.hint}</span>
                </span>
              </label>
            );
          })}
        </div>

        {options.analyze ? (
          <p role="note" className="rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-ink">
            {copy.analyzeWarning}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
