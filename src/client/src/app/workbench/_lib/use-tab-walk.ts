import { useEffect, useMemo, useRef, useState } from "react";

import { vaultLock } from "@/lib/api/vault-lock";

import { tabElementId } from "../_components/tab-strip";
import { resultEntryKey, resultTabElementId, stripEntries } from "./result-place";
import { focusedElement, popupTakesFocus, regionOf, tabFocus } from "./tab-focus";
import { createTabWalk, tabWalkShortcut } from "./tab-walk";
import { useWorkbench } from "./workbench-state";

/**
 * Andar entre as abas pelo teclado (RN-ABAS-020 e 021): Ctrl+PageDown e Ctrl+PageUp pela ordem da faixa, Ctrl+Tab e Ctrl+Shift+Tab pela ordem de uso. Valem com
 * o foco em qualquer lugar da janela da área de trabalho (`onScreen`), como o Ctrl+W, e ativam a aba pelo mesmo caminho do clique nela. Quem anda pela faixa fica na
 * faixa; de qualquer outro lugar, o foco entra na aba (`tabFocus`, RN-ABAS-019), para seguir digitando nela. A conta é de `tab-walk.ts`, e a ordem de uso fica só na
 * memória.
 */
export function useTabWalk(onScreen: boolean): void {
  const { tabs, activeTabId, resultActive, showEntry } = useWorkbench();
  const [walk] = useState(createTabWalk);

  const entries = useMemo(() => stripEntries(tabs), [tabs]);
  const activeKey = activeTabId !== null && resultActive ? resultEntryKey(activeTabId) : activeTabId;
  const latest = useRef({ entries, showEntry });
  useEffect(() => {
    latest.current = { entries, showEntry };
    walk.observe(entries.map((entry) => entry.key), activeKey);
  }, [walk, entries, activeKey, showEntry]);

  useEffect(() => {
    if (!onScreen) return;

    // O que está aberto se vê quando a tecla desce, na captura: um seletor fecha a lista dele com o próprio Tab, e na bolha já não haveria nada aberto. A lista de
    // sugestões do editor não segura a tecla, como não segura o Ctrl+W: ela é do editor, e fecha quando ele perde o foco.
    let blocked = false;
    function onKeyPress(event: KeyboardEvent) {
      if (tabWalkShortcut(event) !== null) blocked = vaultLock.isLocked() || popupTakesFocus(document);
    }

    // Na bolha, como o Ctrl+W: quem trata a tecla antes (o campo de edição de uma célula, um diálogo) fica com ela.
    function onKeyDown(event: KeyboardEvent) {
      const key = tabWalkShortcut(event);
      if (key === null || blocked || event.defaultPrevented) return;

      const target = walk.step(key);
      const entry = latest.current.entries.find((candidate) => candidate.key === target);
      if (entry === undefined) return;

      event.preventDefault();
      const from = focusedElement();
      const inStrip = regionOf(from) === "strip";
      latest.current.showEntry(entry.tab.id, entry.result ? "result" : "query");
      if (inStrip) document.getElementById(entry.result ? resultTabElementId(entry.tab.id) : tabElementId(entry.tab.id))?.focus({ preventScroll: true });
      else tabFocus.request(entry.tab.id, from);
    }

    function onKeyUp(event: KeyboardEvent) {
      if (event.key === "Control") walk.release();
    }

    window.addEventListener("keydown", onKeyPress, true);
    window.addEventListener("keydown", onKeyDown);
    // Soltar o Ctrl vale até com um componente parando a tecla. Com a janela sem o foco, ele é solto noutro lugar, e ninguém avisa aqui.
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", walk.release);
    return () => {
      window.removeEventListener("keydown", onKeyPress, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", walk.release);
      walk.release();
    };
  }, [walk, onScreen]);
}
