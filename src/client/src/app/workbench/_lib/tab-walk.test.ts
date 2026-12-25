import { describe, expect, it } from "vitest";

import { createTabWalk, tabWalkShortcut } from "./tab-walk";

const next = { by: "strip", step: 1 } as const;
const previous = { by: "strip", step: -1 } as const;
const used = { by: "use", step: 1 } as const;
const usedBack = { by: "use", step: -1 } as const;

/** As abas dadas, ativadas na ordem dada (a última é a de agora), cada uma num gesto: o clique. */
function walkOf(entries: string[], activated: string[]) {
  const walk = createTabWalk();
  for (const key of activated) walk.observe(entries, key);
  /** A tecla, e a área de trabalho que ativa a aba e avisa, como no app. */
  const press = (key: Parameters<typeof walk.step>[0]) => {
    const target = walk.step(key);
    if (target !== null) walk.observe(entries, target);
    return target;
  };
  return { walk, press };
}

describe("tabWalkShortcut: as teclas de andar entre as abas (RN-ABAS-020 e 021)", () => {
  const key = (name: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({ key: name, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...extra });

  it("Ctrl+PageDown e Ctrl+PageUp andam pela ordem da faixa; Ctrl+Tab e Ctrl+Shift+Tab, pela ordem de uso", () => {
    expect(tabWalkShortcut(key("PageDown"))).toEqual(next);
    expect(tabWalkShortcut(key("PageUp"))).toEqual(previous);
    expect(tabWalkShortcut(key("Tab"))).toEqual(used);
    expect(tabWalkShortcut(key("Tab", { shiftKey: true }))).toEqual(usedBack);
  });

  it("com o Shift, PageUp e PageDown movem a aba (RN-ABAS-001), e não são daqui", () => {
    expect(tabWalkShortcut(key("PageDown", { shiftKey: true }))).toBeNull();
    expect(tabWalkShortcut(key("PageUp", { shiftKey: true }))).toBeNull();
  });

  it("sem o Ctrl, com o Alt ou com o Cmd (também no macOS) não é o atalho", () => {
    for (const name of ["Tab", "PageDown", "PageUp"]) {
      expect(tabWalkShortcut(key(name, { ctrlKey: false }))).toBeNull();
      expect(tabWalkShortcut(key(name, { altKey: true }))).toBeNull();
      expect(tabWalkShortcut(key(name, { metaKey: true }))).toBeNull();
      expect(tabWalkShortcut(key(name, { ctrlKey: false, metaKey: true }))).toBeNull();
    }
    expect(tabWalkShortcut(key("ArrowRight"))).toBeNull();
  });
});

describe("a aba seguinte e a anterior, na ordem da faixa (RN-ABAS-020)", () => {
  it("anda uma de cada vez e dá a volta nas pontas", () => {
    const { press } = walkOf(["a", "b", "c"], ["b"]);

    expect(press(next)).toBe("c");
    expect(press(next)).toBe("a");
    expect(press(previous)).toBe("c");
    expect(press(previous)).toBe("b");
  });

  it("a aba do resultado é uma entrada da faixa, logo depois da aba dela", () => {
    const { press } = walkOf(["a", "result:a", "b"], ["a"]);

    expect(press(next)).toBe("result:a");
    expect(press(next)).toBe("b");
  });

  it("a aba que muda de lugar muda a ordem", () => {
    const { walk } = walkOf(["a", "b", "c"], ["a"]);
    walk.observe(["a", "c", "b"], "a");

    expect(walk.step(next)).toBe("c");
  });

  it("com uma aba só, ou nenhuma, não há para onde ir", () => {
    expect(walkOf(["a"], ["a"]).press(next)).toBeNull();
    expect(walkOf(["a"], ["a"]).press(used)).toBeNull();

    const none = createTabWalk();
    none.observe([], null);
    expect(none.step(next)).toBeNull();
    expect(none.step(used)).toBeNull();
  });
});

describe("a última aba usada (RN-ABAS-021)", () => {
  it("Ctrl+Tab uma vez, e outra depois de soltar o Ctrl, alterna entre duas abas", () => {
    const { walk, press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d", "b"]);

    expect(press(used)).toBe("d");
    walk.release();
    expect(press(used)).toBe("b");
    walk.release();
    expect(press(used)).toBe("d");
  });

  it("com o Ctrl segurado, cada Tab vai à usada antes daquela, e dá a volta no fim", () => {
    const { press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d"]);

    expect([press(used), press(used), press(used), press(used), press(used)]).toEqual(["c", "b", "a", "d", "c"]);
  });

  it("com o Shift anda no sentido contrário: da de agora à menos usada, e de volta", () => {
    const { press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d"]);

    expect(press(usedBack)).toBe("a");
    expect(press(used)).toBe("d");
    expect(press(used)).toBe("c");
    expect(press(usedBack)).toBe("d");
  });

  it("a ordem de uso só muda quando o Ctrl é solto: a aba em que se parou passa a ser a de agora, e as do caminho ficam como estavam", () => {
    const { walk, press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d"]);
    press(used);
    press(used);
    walk.release();

    // d, c, b, a → b, d, c, a: a `c`, por onde se passou, não conta como usada agora.
    expect([press(used), press(used), press(used)]).toEqual(["d", "c", "a"]);
  });

  it("Ctrl+PageDown também só conta a aba em que se parou", () => {
    const { walk, press } = walkOf(["a", "b", "c", "d"], ["a"]);
    press(next);
    press(next);
    press(next);
    walk.release();

    expect(press(used)).toBe("a");
  });

  it("o Ctrl+Tab depois do Ctrl+PageDown, sem soltar o Ctrl, parte da aba em que se parou", () => {
    const { press } = walkOf(["a", "b", "c", "d"], ["d", "a"]);
    press(next);
    press(next);

    expect(press(used)).toBe("a");
    expect(press(used)).toBe("d");
  });

  it("a aba que se fecha sai da ordem", () => {
    const { walk } = walkOf(["a", "b", "c"], ["a", "b", "c"]);
    walk.observe(["a", "c"], "c");

    expect(walk.step(used)).toBe("a");
  });

  it("fechar a aba em que se parou, ainda com o Ctrl segurado, recomeça da que ficou ativa", () => {
    const { walk, press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d"]);
    expect(press(used)).toBe("c");
    // O Ctrl+W, sem soltar o Ctrl: a `c` sai, e a vizinha dela fica ativa.
    walk.observe(["a", "b", "d"], "b");

    expect(walk.step(used)).toBe("d");
  });

  it("as abas que voltam ao abrir o app entram na ordem da faixa, depois da ativa", () => {
    const { press } = walkOf(["a", "b", "c", "d"], ["c"]);

    expect([press(used), press(used), press(used), press(used)]).toEqual(["a", "b", "d", "c"]);
  });

  it("a aba que se abre fica ativa e passa à frente; a que chega sem ficar ativa vai para o fim", () => {
    const { walk } = walkOf(["a", "b"], ["a", "b"]);
    walk.observe(["a", "b", "c", "d"], "c");

    expect(walk.step(used)).toBe("b");
    expect(walk.step(used)).toBe("a");
    expect(walk.step(used)).toBe("d");
  });

  it("um clique noutra aba com o Ctrl ainda segurado conta como uso, e a volta recomeça dela", () => {
    const { walk, press } = walkOf(["a", "b", "c", "d"], ["a", "b", "c", "d"]);
    press(used);
    walk.observe(["a", "b", "c", "d"], "a");

    expect(walk.step(used)).toBe("d");
  });

  it("a mesma aba avisada de novo no meio da volta (a lista de abas muda a cada letra digitada) não a interrompe", () => {
    const { walk, press } = walkOf(["a", "b", "c"], ["a", "b", "c"]);
    press(used);
    walk.observe(["a", "b", "c"], "b");
    walk.observe(["a", "b", "c"], "b");

    expect(walk.step(used)).toBe("a");
  });
});
