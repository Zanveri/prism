import { AlertIcon } from "@/components/ui";

import { buildUiCopy } from "../_lib/build-ui.copy";

const copy = buildUiCopy.tableCommands;

export type TableCommandsProps = {
  ddl: string;
  removedColumnNames: string[];
};

export function TableCommands({ ddl, removedColumnNames }: TableCommandsProps) {
  const trimmed = ddl.trim();
  if (!trimmed) {
    return null;
  }

  const commandCount = trimmed
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean).length;

  return (
    <section
      aria-labelledby="h-mudancas"
      className="flex flex-col gap-2 border-t border-border pt-3"
    >
      <div className="flex h-7 items-center gap-2">
        <h2 id="h-mudancas" className="m-0 text-[13px] font-semibold">
          {copy.title}
        </h2>
        <span className="text-xs text-subtle">
          {copy.count(commandCount)}
        </span>
      </div>

      <pre className="m-0 box-border overflow-x-auto rounded-md border border-border bg-background px-3 py-2.5 font-mono text-xs leading-5 whitespace-pre text-body">
        {trimmed}
      </pre>

      {removedColumnNames.length > 0 ? (
        <p className="m-0 flex items-start gap-2 text-xs leading-[18px] text-body">
          <AlertIcon className="mt-px shrink-0 text-accent" />
          <span>
            {copy.removedWarning.before}{" "}
            <span className="font-mono">{removedColumnNames[0]}</span>
            {copy.removedWarning.middle}
            <span className="font-mono">RENAME COLUMN</span>
            {copy.removedWarning.after}
          </span>
        </p>
      ) : null}
    </section>
  );
}
