import { useState } from "react";

import { Button, CloseIcon, ContextMenu, LockIcon, PinIcon, type ContextMenuGroup } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import { environmentAccent } from "../_lib/environment-accent";
import type { PinnedResult, PinScope } from "../_lib/pinned-results";
import { pinnedResultsCopy } from "../_lib/pinned-results.copy";
import { controlHeight, type ControlSize } from "../_lib/result-bar";

const copy = pinnedResultsCopy;

/**
 * Botão na barra da área de resultado para fixar o resultado atual no script ou no programa.
 */
export function PinResultButton({ disabled = false, size = "bar", onPin }: { disabled?: boolean; size?: ControlSize; onPin: (scope: PinScope) => void }) {
  const [menuPoint, setMenuPoint] = useState<{ x: number; y: number } | null>(null);

  const groups: ContextMenuGroup[] = [
    [
      {
        id: "pin-script",
        label: copy.pinToScript,
        hint: copy.pinToScriptHint,
        icon: <PinIcon className="size-3.5" />,
        onSelect: () => onPin("script"),
      },
      {
        id: "pin-app",
        label: copy.pinToApp,
        hint: copy.pinToAppHint,
        icon: <LockIcon className="size-3.5" />,
        onSelect: () => onPin("app"),
      },
    ],
  ];

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="compact"
        data-pin-result
        disabled={disabled}
        aria-label={copy.pinAction}
        title={copy.pinAction}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setMenuPoint({ x: rect.left, y: rect.bottom + 4 });
        }}
        className={cn("px-2 text-xs", controlHeight[size])}
      >
        <PinIcon className="size-3.5" />
      </Button>
      {menuPoint === null ? null : (
        <ContextMenu
          label={copy.pinAction}
          point={menuPoint}
          initialFocus="first"
          groups={groups}
          onClose={() => setMenuPoint(null)}
        />
      )}
    </>
  );
}

type PinnedResultTabProps = {
  item: PinnedResult;
  selected: boolean;
  panelId: string;
  id: string;
  onSelect: () => void;
  onUnpin: () => void;
  onContextMenu: (point: { x: number; y: number }) => void;
};

/**
 * Aba individual de um resultado fixado (no script ou no programa) na barra de resultados.
 */
export function PinnedResultTab({ item, selected, panelId, id, onSelect, onUnpin, onContextMenu }: PinnedResultTabProps) {
  const isApp = item.scope === "app";
  const origin = copy.origin(item.connectionName, item.database, item.sourceScriptTitle);
  const titleTip = `${item.title} (${isApp ? copy.pinToApp : copy.pinToScript})\n${origin}\n${item.rows.target.sql.trim()}`;

  return (
    <div
      role="presentation"
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu({ x: event.clientX, y: event.clientY });
      }}
      className={cn(
        "group/pintab flex h-7 max-w-64 flex-none items-center border-b-2 transition-colors",
        selected ? `${environmentAccent.border} text-ink` : "border-transparent text-muted hover:text-ink",
      )}
    >
      <button
        type="button"
        role="tab"
        id={id}
        data-pinned-tab={item.id}
        data-pinned-scope={item.scope}
        aria-selected={selected}
        aria-controls={panelId}
        tabIndex={selected ? 0 : -1}
        title={titleTip}
        onClick={onSelect}
        className={cn("flex h-full min-w-0 cursor-pointer items-center gap-1.5 pl-2 pr-1 text-left whitespace-nowrap", selected && "font-semibold")}
      >
        {isApp ? <LockIcon className="size-3 flex-none text-accent" /> : <PinIcon className="size-3 flex-none text-accent" />}
        <span className="truncate">{item.title}</span>
        {isApp ? <span className="flex-none rounded bg-accent/15 px-1 py-px text-[10px] font-medium text-accent">{copy.scopeAppBadge}</span> : null}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={copy.close(item.title)}
        title={copy.unpin}
        onClick={(event) => {
          event.stopPropagation();
          onUnpin();
        }}
        className="mr-1 flex size-4 flex-none cursor-pointer items-center justify-center rounded-sm text-subtle opacity-60 transition-opacity hover:bg-selected hover:text-ink hover:opacity-100 group-hover/pintab:opacity-100"
      >
        <CloseIcon className="size-3" />
      </button>
    </div>
  );
}

/**
 * Faixa de rodapé exibida quando o usuário visualiza uma aba de resultado fixada, permitindo
 * alternar entre "Fixar no script" e "Fixar no programa" ou desafixar em um clique.
 */
export function PinnedResultNote({ item, onChangeScope, onUnpin }: { item: PinnedResult; onChangeScope: (next: PinScope) => void; onUnpin: () => void }) {
  const isApp = item.scope === "app";
  const origin = copy.origin(item.connectionName, item.database, item.sourceScriptTitle);

  return (
    <div data-pinned-note={item.scope} className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border bg-raised px-3 py-1.5 text-xs">
      {isApp ? <LockIcon className="size-3.5 flex-none text-accent" /> : <PinIcon className="size-3.5 flex-none text-accent" />}
      <span className="min-w-0 flex-1 text-ink">
        {isApp ? copy.appNote : copy.scriptNote}
        <span className="ml-2 font-mono text-[11px] text-muted">({origin})</span>
      </span>
      <div className="flex flex-none items-center gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="compact"
          onClick={() => onChangeScope(isApp ? "script" : "app")}
          className="h-7 px-2.5 text-xs"
        >
          {isApp ? copy.moveToScript : copy.moveToApp}
        </Button>
        <Button type="button" variant="ghost" size="compact" onClick={onUnpin} className="h-7 px-2.5 text-xs">
          {copy.unpin}
        </Button>
      </div>
    </div>
  );
}
