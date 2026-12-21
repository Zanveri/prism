import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { connectionsQuery } from "@/app/connections/_lib/connections.service";
import { CheckIcon, ChevronIcon, DatabaseIcon, useToast, type Engine, type SelectOption } from "@/components/ui";
import { controlClassName } from "@/components/ui/field";
import { cn } from "@/lib/utils/cn";

import { loadServerDatabases, treeQuery } from "../_lib/database-sessions.service";
import { choiceKeyTarget } from "../_lib/tab-connection";
import { databaseChoices, databaseOfValue, filterDatabaseOptions, type DatabaseChoices } from "../_lib/tab-database";
import { workbenchCopy } from "../_lib/workbench.copy";
import { focusBack } from "./connection-picker";

const copy = workbenchCopy.editor.database;

/** A largura mínima da lista e o espaço até o botão; a largura real acompanha o maior texto visível, limitada pela janela. */
const minPanelWidth = 240;
const gap = 6;
const margin = 8;
const maxPanelHeight = 400;

type DatabasePickerViewProps = {
  id: string;
  choices: DatabaseChoices;
  /** A lista dos bancos está a caminho (a pessoa abriu a lista, e ela ainda não estava em cache). */
  loading: boolean;
  /** Há comando em andamento na aba: a troca espera, porque a resposta dele é do banco de agora. */
  busy: boolean;
  open?: boolean;
  panelId?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  onToggle: () => void;
};

/**
 * RN-ARVORE-007, só o desenho do botão: o ícone de banco, o banco em que a aba roda e, no Db2, o motivo de ela estar presa, à vista e ligado ao controle.
 * Segue o mesmo visual do botão de conexões (`ConnectionButtonView`).
 */
export function DatabasePickerView({ id, choices, loading, busy, open = false, panelId, buttonRef, onToggle }: DatabasePickerViewProps) {
  const reasonId = `${id}-motivo`;
  const selectedLabel = choices.options.find((option) => option.value === choices.value)?.label;
  const disabled = choices.locked || busy;

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <label htmlFor={id} className="sr-only">
        {copy.label}
      </label>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        title={selectedLabel === undefined ? copy.label : `${copy.label}: ${selectedLabel}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-describedby={choices.locked ? reasonId : undefined}
        onClick={onToggle}
        className={cn(
          "flex h-7 max-w-52 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-raised px-2 text-xs text-ink transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-60",
          open && "border-accent",
        )}
      >
        <DatabaseIcon className="size-3.5 flex-none text-subtle" />
        <span className="min-w-0 truncate">{selectedLabel ?? copy.connectionDatabase}</span>
        <ChevronIcon aria-hidden className="size-3.5 flex-none text-subtle" />
      </button>
      {choices.locked ? (
        <span id={reasonId} className="text-xs text-muted">
          {copy.locked}
        </span>
      ) : null}
      <span role="status" className={loading ? "text-xs text-muted" : "sr-only"}>
        {loading ? copy.loading : null}
      </span>
    </div>
  );
}

type DatabaseListViewProps = {
  id: string;
  query: string;
  options: readonly SelectOption[];
  /** A opção marcada pelas setas (`-1`: nenhuma). */
  active: number;
  /** O valor do banco atual da aba, marcado na lista. */
  current: string;
  loading: boolean;
  busy: boolean;
  onQuery: (query: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onActive: (index: number) => void;
  onChoose: (option: SelectOption) => void;
};

/**
 * A lista pesquisável dos bancos do servidor, no mesmo componente visual da lista de conexões (`ConnectionListView`): campo de busca no topo (combobox
 * com setas, Enter e Esc), lista rolável com largura dinâmica para não cortar nomes e marcação no banco atual.
 */
export function DatabaseListView({ id, query, options, active, current, loading, busy, onQuery, onKeyDown, onActive, onChoose }: DatabaseListViewProps) {
  const listId = `${id}-lista`;
  const statusId = `${id}-situacao`;
  const empty = options.length === 0 ? copy.noMatch(query.trim()) : null;

  return (
    <div className="flex min-h-0 flex-col gap-1">
      <input
        type="text"
        role="combobox"
        aria-label={copy.search}
        aria-autocomplete="list"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={active >= 0 && active < options.length ? `${listId}-${active}` : undefined}
        aria-describedby={busy || loading ? statusId : undefined}
        placeholder={copy.searchPlaceholder}
        value={query}
        spellCheck={false}
        autoComplete="off"
        autoFocus
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={onKeyDown}
        className={cn(controlClassName, "h-8 flex-none px-2.5 text-sm")}
      />
      {busy || loading ? (
        <p id={statusId} role="status" className="px-1 text-xs text-muted">
          {busy ? copy.busy : copy.loading}
        </p>
      ) : null}
      {/* O clique numa opção não tira o foco do campo: sem isto, ele cairia no corpo da página até a escolha o devolver. */}
      <div id={listId} role="listbox" aria-label={copy.list} onMouseDown={(event) => event.preventDefault()} className="min-h-0 overflow-y-auto">
        {options.map((option, index) => {
          const selected = option.value === current;
          return (
            <div
              key={option.value}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={selected}
              aria-disabled={busy || undefined}
              onPointerEnter={() => onActive(index)}
              onClick={() => onChoose(option)}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-sm px-2.5 py-1.5 whitespace-nowrap",
                busy ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                index === active ? "bg-selected" : "bg-transparent",
                selected ? "font-semibold text-ink" : "text-body",
              )}
            >
              <DatabaseIcon className="size-3.5 flex-none text-subtle" />
              <span>{option.label}</span>
              {selected ? <CheckIcon aria-label={copy.current} className="ml-auto flex-none text-accent" /> : null}
            </div>
          );
        })}
      </div>
      {empty === null ? null : <p className="px-2.5 py-2 text-sm text-subtle">{empty}</p>}
    </div>
  );
}

type DatabaseListPanelProps = {
  id: string;
  choices: DatabaseChoices;
  loading: boolean;
  busy: boolean;
  onClose: (restoreFocus: boolean) => void;
  onChoose: (value: string) => void;
};

function DatabaseListPanel({ id, choices, loading, busy, onClose, onChoose }: DatabaseListPanelProps) {
  const [query, setQuery] = useState("");
  const filtered = filterDatabaseOptions(choices.options, query);
  const [active, setActive] = useState(() => Math.max(0, filtered.findIndex((option) => option.value === choices.value)));

  const boundedActive = filtered.length === 0 ? -1 : Math.min(Math.max(0, active), filtered.length - 1);

  function choose(option: SelectOption | undefined) {
    if (option === undefined || busy) return;
    onClose(true);
    if (option.value !== choices.value) onChoose(option.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const target = choiceKeyTarget(event.key, boundedActive, filtered.length);
    if (target !== null) {
      event.preventDefault();
      setActive(target);
      document.getElementById(`${id}-lista-${target}`)?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(filtered[boundedActive]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose(true);
    }
  }

  return (
    <DatabaseListView
      id={id}
      query={query}
      options={filtered}
      active={boundedActive}
      current={choices.value}
      loading={loading}
      busy={busy}
      onQuery={(text) => {
        setQuery(text);
        setActive(0);
      }}
      onKeyDown={handleKeyDown}
      onActive={setActive}
      onChoose={choose}
    />
  );
}

type PanelPosition = { left: number; width: "max-content"; minWidth: number; maxWidth: number; maxHeight: number; top?: number; bottom?: number };

type DatabasePickerProps = {
  connectionId: string;
  /** O banco da aba; sem ele, o da conexão. */
  database: string | undefined;
  engine: Engine | undefined;
  busy: boolean;
  /** A pessoa escolheu outro banco (`undefined`: o da conexão). Quem recebe pergunta antes, se for o caso, e troca. */
  onChoose: (database: string | undefined) => void;
};

/**
 * RN-ARVORE-007: o banco em que a aba de consulta roda, na barra do editor, e a troca dele. A lista é a dos bancos do servidor da árvore (RN-ARVORE-006): a
 * mesma consulta e o mesmo cache. Esta barra só LÊ o cache (a consulta desligada nunca abre sessão sozinha, nem depois de "Desconectar", RN-SESSAO-004);
 * quem busca é abrir a lista, como expandir a conexão na árvore, e só quando ela ainda não está em cache ou foi atualizada.
 */
export function DatabasePicker({ connectionId, database, engine, busy, onChoose }: DatabasePickerProps) {
  const id = useId();
  const panelId = useId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const connections = useQuery(connectionsQuery);
  const listed = useQuery(treeQuery({ type: "connection", connectionId }, queryClient, false));
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PanelPosition | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<Element | null>(null);

  const connectionDatabase = connections.data?.find((connection) => connection.id === connectionId)?.database;
  const choices = databaseChoices({ nodes: listed.data, current: database, connectionDatabase, engine });
  const isOpen = open && !choices.locked && !busy;

  function load() {
    if (choices.locked || loading || (listed.data !== undefined && !listed.isStale)) return;

    setLoading(true);
    void loadServerDatabases(queryClient, connectionId)
      .then((outcome) => {
        if (outcome === "reopened") toast.warning(workbenchCopy.toasts.sessionReopened);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (isOpen) returnFocus.current = document.activeElement;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function place() {
      const rect = button.current?.getBoundingClientRect();
      if (rect === undefined) return;
      const maxWidth = Math.max(0, window.innerWidth - 2 * margin);
      const minWidth = Math.min(Math.max(rect.right - rect.left, minPanelWidth), maxWidth);
      const measured = panel.current?.getBoundingClientRect().width;
      const effectiveWidth = measured !== undefined && measured > 0 ? Math.min(measured, maxWidth) : minWidth;
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - effectiveWidth - margin));
      const below = window.innerHeight - rect.bottom - gap - margin;
      const above = rect.top - gap - margin;
      const dropUp = below < Math.min(maxPanelHeight, panel.current?.scrollHeight ?? maxPanelHeight) && above > below;
      setPosition({
        left,
        width: "max-content",
        minWidth,
        maxWidth,
        maxHeight: Math.max(0, Math.min(maxPanelHeight, dropUp ? above : below)),
        ...(dropUp ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }),
      });
    }

    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      setPosition(null);
    };
  }, [isOpen]);

  const panelMounted = position !== null;
  useEffect(() => {
    if (!isOpen || !panelMounted || panel.current === null || typeof ResizeObserver === "undefined") return;
    const node = panel.current;
    const observer = new ResizeObserver(() => {
      const rect = button.current?.getBoundingClientRect();
      if (rect === undefined) return;
      const maxWidth = Math.max(0, window.innerWidth - 2 * margin);
      const measured = Math.min(node.getBoundingClientRect().width, maxWidth);
      const nextLeft = Math.max(margin, Math.min(rect.left, window.innerWidth - measured - margin));
      setPosition((current) => (current === null || Math.abs(current.left - nextLeft) < 1 ? current : { ...current, left: nextLeft }));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [isOpen, panelMounted]);

  useEffect(() => {
    if (!isOpen) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (button.current?.contains(target) || panel.current?.contains(target)) return;
      setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [isOpen]);

  function close(restoreFocus: boolean) {
    if (restoreFocus) focusBack(returnFocus.current, button.current);
    setOpen(false);
  }

  function handleToggle() {
    if (choices.locked || busy) return;
    const next = !isOpen;
    setOpen(next);
    if (next) load();
  }

  return (
    <>
      <DatabasePickerView
        id={id}
        choices={choices}
        loading={loading}
        busy={busy}
        open={isOpen}
        panelId={panelId}
        buttonRef={button}
        onToggle={handleToggle}
      />
      {isOpen && position !== null
        ? createPortal(
            <div
              ref={panel}
              id={panelId}
              role="dialog"
              aria-label={copy.list}
              style={{ position: "fixed", ...position }}
              // O teclado da lista é dela: F5, Ctrl+W e Ctrl+S da aba não valem enquanto se digita a busca.
              onKeyDown={(event) => event.stopPropagation()}
              onBlur={(event) => {
                const next = event.relatedTarget as Node | null;
                if (next !== null && !panel.current?.contains(next) && !button.current?.contains(next)) setOpen(false);
              }}
              className="z-50 flex flex-col overflow-hidden rounded-md border border-border-strong bg-raised p-1.5 text-sm shadow-2xl"
            >
              <DatabaseListPanel
                id={panelId}
                choices={choices}
                loading={loading}
                busy={busy}
                onClose={close}
                onChoose={(value) => {
                  if (value !== choices.value) onChoose(databaseOfValue(value));
                }}
              />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
