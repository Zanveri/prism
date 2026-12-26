import { useState } from "react";

import { Button, Dialog, KeyIcon } from "@/components/ui";

import { virtualKeyCopy } from "../_lib/virtual-key.copy";

const text = virtualKeyCopy;

export type VirtualKeyCandidate = {
  index: number;
  name: string;
  type: string;
  nullable: boolean;
};

export type OpenVirtualKeyDialog = {
  tableName: string;
  candidates: readonly VirtualKeyCandidate[];
  initialColumns: readonly number[];
  hasActiveKey: boolean;
  applying: boolean;
  onApply: (columns: number[]) => void;
  onRemove?: () => void;
  onClose: () => void;
};

export function VirtualKeyDialog({
  tableName,
  candidates,
  initialColumns,
  hasActiveKey,
  applying,
  onApply,
  onRemove,
  onClose,
}: OpenVirtualKeyDialog) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(() =>
    new Set(initialColumns.length > 0 ? initialColumns : candidates.map((column) => column.index)),
  );

  const allSelected = candidates.length > 0 && selected.size === candidates.length;
  const chosenOrdered = candidates.filter((column) => selected.has(column.index)).map((column) => column.index);

  function toggle(index: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <Dialog
      open
      size="md"
      pending={applying}
      icon={<KeyIcon className="size-5 text-amber-500" />}
      title={text.title}
      description={text.description(tableName)}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {hasActiveKey && onRemove !== undefined ? (
            <Button type="button" variant="secondary" disabled={applying} onClick={onRemove} className="mr-auto">
              {text.remove}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" disabled={applying} onClick={onClose}>
            {text.cancel}
          </Button>
          {!allSelected ? (
            <Button
              type="button"
              variant="secondary"
              disabled={applying || candidates.length === 0}
              onClick={() => onApply(candidates.map((column) => column.index))}
            >
              {text.useAllColumns}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="primary"
            disabled={applying || chosenOrdered.length === 0}
            onClick={() => onApply(chosenOrdered)}
          >
            {applying ? text.applying : allSelected ? text.useAllColumns : text.confirm}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-muted">{text.chooseColumns}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={applying || allSelected}
              onClick={() => setSelected(new Set(candidates.map((column) => column.index)))}
              className="cursor-pointer text-accent hover:underline disabled:cursor-default disabled:opacity-40 disabled:no-underline"
            >
              {text.selectAll}
            </button>
            <button
              type="button"
              disabled={applying || selected.size === 0}
              onClick={() => setSelected(new Set())}
              className="cursor-pointer text-muted hover:text-ink hover:underline disabled:cursor-default disabled:opacity-40 disabled:no-underline"
            >
              {text.clearSelection}
            </button>
          </div>
        </div>

        <div className="max-h-64 overflow-y-auto rounded-md border border-border bg-background p-1.5">
          {candidates.map((column) => {
            const checked = selected.has(column.index);
            return (
              <label
                key={column.index}
                className="flex cursor-pointer items-center gap-2.5 rounded px-2.5 py-1.5 text-xs hover:bg-selected/50"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={applying}
                  onChange={() => toggle(column.index)}
                  className="size-3.5 rounded border-border accent-accent"
                />
                <span className="min-w-0 flex-1 truncate font-mono font-medium text-ink">{column.name}</span>
                <span className="flex-none font-mono text-[11px] text-subtle">{column.type}</span>
                {column.nullable ? (
                  <span className="flex-none rounded bg-raised px-1.5 py-0.5 text-[10px] text-muted">{text.nullableBadge}</span>
                ) : null}
              </label>
            );
          })}
        </div>

        <p className="text-xs text-muted">{text.safetyNote}</p>
      </div>
    </Dialog>
  );
}
