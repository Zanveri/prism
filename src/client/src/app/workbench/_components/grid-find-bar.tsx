import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";

import { ArrowDownIcon, ArrowUpIcon, Button, CloseIcon } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

import type { GridFind } from "../_lib/grid-find";
import { gridFindCopy as copy } from "../_lib/grid-find.copy";
import type { FindOptions } from "../_lib/sql-editor-vscode";

/** As teclas com que um campo de texto trabalha também com Ctrl, Cmd ou Alt: escolher tudo, copiar, recortar, colar, desfazer, andar e apagar por palavra. */
const fieldKeys = new Set(["a", "c", "x", "v", "z", "y", " ", "enter", "insert", "backspace", "delete", "arrowleft", "arrowright", "arrowup", "arrowdown", "home", "end"]);

/** A tecla é do campo (o que se digita, o que anda e o que apaga nele), e não um atalho da aba, como o F5, o F8 e o Ctrl+W? */
function belongsToField({ key, ctrlKey, metaKey, altKey }: KeyboardEvent, mac: boolean): boolean {
  if (/^F\d+$/.test(key)) return false;
  if (!ctrlKey && !metaKey && !altKey) return true;
  // Com Alt, o que escreve um caractere: o Option do macOS e o AltGr do Windows, que chega como Ctrl+Alt.
  if (altKey && key.length === 1) return !metaKey && ctrlKey !== mac;
  return fieldKeys.has(key.toLowerCase());
}

/**
 * A barra de localizar (RN-GRADE-028 e 029): uma faixa em cima da grade, que não cobre as células, com o campo e as opções da busca do editor, a contagem, a
 * anterior e a próxima, "Só na seleção" e "Só as linhas que casam". Sem estado: o texto, as opções e o resultado são de `use-grid-find.ts`. Fechada, não desenha
 * nada. O campo recebe o foco, com o texto escolhido, quando a barra abre e a cada `focusSeq` novo.
 *
 * O teclado dela não chega à grade: as teclas da busca são tratadas aqui, e as do campo param aqui. Os atalhos da aba e da área do resultado (F5, F8,
 * Ctrl+Shift+G, Ctrl+W) seguem subindo. O botão que não vale usa `aria-disabled`, e não `disabled`, para não perder o foco no meio da busca.
 */
export function GridFindBar({ find, mac }: { find: GridFind; mac: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  const selectionHintId = useId();
  const { open, focusSeq, takeFocus, options } = find;

  useEffect(() => {
    if (!open || !takeFocus(focusSeq)) return;
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [open, focusSeq, takeFocus]);

  if (!open) return null;

  const toggle = (option: keyof FindOptions) => find.onOptions({ ...options, [option]: !options[option] });

  /** O que a tecla faz na barra; nulo quando ela não é da busca. O que liga e desliga não se repete com a tecla segurada. */
  function actionOf(event: KeyboardEvent): (() => void) | null {
    const { key, code, shiftKey, altKey, repeat } = event;
    const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const noMod = !event.ctrlKey && !event.metaKey;
    const once = (action: () => void) => (repeat ? () => undefined : action);

    if (key === "Escape") return find.onClose;
    if (key === "F3" && noMod && !altKey) return shiftKey ? find.onPrevious : find.onNext;
    if (mod && !shiftKey && !altKey && key.toLowerCase() === "f") return find.onOpen;
    if (mod && !shiftKey && !altKey && key === "Enter") return once(() => find.onOnlyMatching(!find.onlyMatching));
    // Pelo lugar da tecla: no macOS o Option+C escreve "ç".
    if (altKey && noMod && !shiftKey) {
      if (code === "KeyC") return once(() => toggle("matchCase"));
      if (code === "KeyW") return once(() => toggle("wholeWord"));
      if (code === "KeyR") return once(() => toggle("regex"));
    }
    return null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // O Enter e o Esc que terminam a composição de um caractere são dela.
    const action = event.nativeEvent.isComposing ? null : actionOf(event);
    if (action !== null) event.preventDefault();
    if (action !== null || belongsToField(event, mac)) event.stopPropagation();
    action?.();
  }

  /** O Enter anda pelas achadas só no campo: num botão, ele é o clique do botão. */
  function handleFieldKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) find.onPrevious();
    else find.onNext();
  }

  const { total, current, invalidRegex, rows, loadedOnly, inSelection, selectionAvailable, onlyMatching } = find;
  const nothing = !invalidRegex && !find.searching && find.query !== "" && total === 0;
  const status = invalidRegex
    ? copy.invalidRegex
    : find.query === ""
      ? ""
      : total > 0
        ? current === null
          ? copy.results(total)
          : copy.place(current, total)
        : find.searching
          ? copy.searching
          : copy.noResults;
  const selectionHint = selectionAvailable ? copy.inSelectionHint : copy.inSelectionBlocked;

  return (
    <div role="search" aria-label={copy.label} onKeyDown={handleKeyDown} className="flex flex-none flex-wrap items-center gap-x-1.5 gap-y-1 border-b border-border bg-panel px-3 py-1 text-xs">
      <div
        className={cn(
          "flex h-6 w-60 max-w-full items-center gap-0.5 rounded border bg-raised pr-0.5 pl-2 focus-within:ring-1",
          invalidRegex ? "border-danger focus-within:border-danger focus-within:ring-danger" : "border-border-strong focus-within:border-accent focus-within:ring-accent",
        )}
      >
        <input
          ref={field}
          type="text"
          value={find.query}
          aria-label={copy.field}
          aria-invalid={invalidRegex || undefined}
          placeholder={copy.field}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => find.onQuery(event.target.value)}
          onKeyDown={handleFieldKeyDown}
          className="min-w-0 flex-1 bg-transparent font-sans text-xs text-ink outline-none placeholder:text-subtle"
        />
        <OptionToggle pressed={options.matchCase} label={copy.matchCase} onClick={() => toggle("matchCase")}>
          Aa
        </OptionToggle>
        <OptionToggle pressed={options.wholeWord} label={copy.wholeWord} onClick={() => toggle("wholeWord")}>
          <span className="underline decoration-current underline-offset-2">ab</span>
        </OptionToggle>
        <OptionToggle pressed={options.regex} label={copy.regex} onClick={() => toggle("regex")}>
          .*
        </OptionToggle>
      </div>

      <p aria-live="polite" className="flex min-w-28 flex-wrap gap-x-1 px-1 text-muted select-none">
        <span className={cn((invalidRegex || nothing) && "text-danger")}>{status}</span>
        <span>{loadedOnly === null ? "" : copy.loadedOnly(loadedOnly)}</span>
      </p>

      <span className="flex flex-none items-center gap-0.5">
        <StepButton label={copy.previous} blocked={total === 0} onStep={find.onPrevious}>
          <ArrowUpIcon className="size-3.5" />
        </StepButton>
        <StepButton label={copy.next} blocked={total === 0} onStep={find.onNext}>
          <ArrowDownIcon className="size-3.5" />
        </StepButton>
      </span>

      <Button
        type="button"
        variant="secondary"
        size="compact"
        aria-pressed={inSelection}
        aria-disabled={!selectionAvailable || undefined}
        aria-describedby={selectionHintId}
        title={selectionHint}
        onClick={() => {
          if (selectionAvailable) find.onInSelection(!inSelection);
        }}
        className={cn(choiceButton, inSelection && pressedChoice)}
      >
        {copy.inSelection}
      </Button>
      <span id={selectionHintId} className="sr-only">
        {selectionHint}
      </span>
      <Button
        type="button"
        variant="secondary"
        size="compact"
        aria-pressed={onlyMatching}
        title={copy.onlyMatchingHint(mac ? copy.onlyMatchingShortcutMac : copy.onlyMatchingShortcut)}
        onClick={() => find.onOnlyMatching(!onlyMatching)}
        className={cn(choiceButton, onlyMatching && pressedChoice)}
      >
        {copy.onlyMatching}
      </Button>
      <span aria-live="polite" className="text-muted select-none">
        {rows === null ? "" : copy.rows(rows.shown, rows.of)}
      </span>

      <Button type="button" variant="ghost" size="icon" className="ml-auto size-6" aria-label={copy.close} title={copy.close} onClick={find.onClose}>
        <CloseIcon className="size-3.5" />
      </Button>
    </div>
  );
}

const choiceButton = "h-6 px-2 text-xs aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
const pressedChoice = "border-accent bg-selected";

/** A seta que anda pelas achadas. */
function StepButton({ label, blocked, onStep, children }: { label: string; blocked: boolean; onStep: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-disabled={blocked || undefined}
      aria-label={label}
      title={label}
      onClick={() => {
        if (!blocked) onStep();
      }}
      className="size-6 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      {children}
    </Button>
  );
}

/** Uma opção da busca, dentro do campo, com a cara das do editor (`sql-editor-find-bar.tsx`). */
function OptionToggle({ pressed, label, onClick, children }: { pressed: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "inline-flex h-5 min-w-5 cursor-pointer items-center justify-center rounded px-1 font-mono text-[11px] leading-none transition-colors",
        pressed ? "border border-accent bg-selected font-semibold text-ink" : "border border-transparent text-muted hover:bg-selected hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
