/**
 * Andar entre as abas pelo teclado, sem React: a leitura das teclas e a conta de para onde ir. Quem ouve as teclas e ativa a aba é `use-tab-walk.ts`.
 *
 * - Ctrl+PageDown e Ctrl+PageUp vão à aba seguinte e à anterior na ordem da faixa (RN-ABAS-020).
 * - Ctrl+Tab vai à última aba usada, e, com o Ctrl segurado, cada Tab à usada antes daquela; Ctrl+Shift+Tab, no sentido contrário (RN-ABAS-021).
 */

/** Por qual ordem andar (a da faixa ou a de uso) e para que lado. */
export type TabWalkKey = { by: "strip" | "use"; step: -1 | 1 };

/** A tecla de andar entre as abas, ou nulo. No macOS também é o Ctrl: o Cmd+Tab é do sistema. Ctrl+Shift+PageUp e PageDown movem a aba (`tabMoveShortcut`). */
export function tabWalkShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): TabWalkKey | null {
  if (!event.ctrlKey || event.metaKey || event.altKey) return null;
  if (event.key === "Tab") return { by: "use", step: event.shiftKey ? -1 : 1 };
  if (event.shiftKey) return null;
  if (event.key === "PageUp") return { by: "strip", step: -1 };
  return event.key === "PageDown" ? { by: "strip", step: 1 } : null;
}

/**
 * As duas ordens das entradas da faixa (a aba do resultado é uma entrada, RN-ABAS-012), pelas chaves delas. A de uso começa pela entrada de agora. Enquanto a
 * pessoa anda com o Ctrl segurado ela fica parada, para cada Tab ir à usada antes daquela, e só a entrada em que se para passa à frente, ao soltar o Ctrl:
 * as do caminho não contam como usadas.
 */
export function createTabWalk() {
  let strip: readonly string[] = [];
  let used: string[] = [];
  let active: string | null = null;
  /** A entrada a que a última tecla levou, com o Ctrl ainda segurado; nulo quando ninguém está andando. */
  let walked: { key: string; by: TabWalkKey["by"] } | null = null;

  const markUsed = (key: string) => void (used = [key, ...used.filter((candidate) => candidate !== key)]);

  function release() {
    if (walked !== null) markUsed(walked.key);
    walked = null;
  }

  return {
    /**
     * As entradas da faixa e a ativa agora. A que fechou sai da ordem de uso, e a nova entra no fim dela, na ordem da faixa. Uma ativa que não é a que a tecla
     * pediu (um clique, a aba que se fechou ou se abriu) conta como usada na hora.
     */
    observe(entries: readonly string[], current: string | null): void {
      strip = entries;
      active = current;
      used = [...used.filter((key) => entries.includes(key)), ...entries.filter((key) => !used.includes(key))];
      if (walked?.key !== current) walked = null;
      if (walked === null && current !== null) markUsed(current);
    },

    /** A entrada a que a tecla leva, ou nulo com menos de duas. */
    step({ by, step }: TabWalkKey): string | null {
      if (active === null || strip.length < 2) return null;
      // O Ctrl+Tab depois do Ctrl+PageDown, sem soltar o Ctrl, parte da entrada em que se parou.
      if (by === "use" && walked?.by === "strip") release();

      const order = by === "strip" ? strip : used;
      const target = order[(order.indexOf(active) + step + order.length) % order.length];
      walked = { key: target, by };
      active = target;
      return target;
    },

    /** O Ctrl foi solto, ou a janela perdeu o foco: a entrada de agora passa a ser a última usada. */
    release,
  };
}
