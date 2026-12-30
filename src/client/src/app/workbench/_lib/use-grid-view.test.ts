import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O gancho com os do React simulados (`createHookRuntime`: o vitest deste projeto não tem DOM). A memória da aba é a de verdade (`tab-memory.ts`).
const rt = await vi.hoisted(async () => (await import("@/lib/testing/react-hooks")).createHookRuntime());
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks }));

import type { QueryColumn, QueryRow } from "./query.schema";
import { forgetExcept, recall, recallForTransfer, rememberTransferred } from "./tab-memory";
import { useGridView, type GridColumnsView } from "./use-grid-view";

const columnsNamed = (...names: string[]): QueryColumn[] => names.map((name) => ({ name, type: "integer", kind: "number" }));

const nothing: ReadonlySet<number> = new Set();
let params: Parameters<typeof useGridView>[0];

/** O que o gancho entrega depois de uma nova renderização, com o que mudou nas propriedades. */
function draw(change: Partial<typeof params> = {}): GridColumnsView {
  params = { ...params, ...change };
  return rt.render(() => useGridView(params));
}

const hiddenOf = (view: GridColumnsView) => [...view.hidden].sort((left, right) => left - right);

beforeEach(() => {
  params = { tabId: "aba-1", columns: columnsNamed("a", "b", "c", "d"), rows: [["1", null, null, "4"]], withValue: nothing };
});
afterEach(() => {
  rt.unmount();
  forgetExcept(new Set());
});

describe("useGridView: ocultar e mostrar (RN-GRADE-025)", () => {
  it("começa com todas à vista, na ordem do resultado; sem resultado, sem nenhuma", () => {
    expect(draw()).toMatchObject({ shown: [0, 1, 2, 3], all: [0, 1, 2, 3], reordered: false });
    expect(hiddenOf(draw())).toEqual([]);
    expect(draw({ columns: null }).shown).toEqual([]);
  });

  it("ocultar tira da vista e deixa na lista de todas; mostrar uma e mostrar todas as devolvem ao lugar", () => {
    draw().hide([1, 2]);
    expect(draw()).toMatchObject({ shown: [0, 3], all: [0, 1, 2, 3] });
    expect(hiddenOf(draw())).toEqual([1, 2]);

    draw().show([2]);
    expect(draw().shown).toEqual([0, 2, 3]);

    draw().showAll();
    expect(draw().shown).toEqual([0, 1, 2, 3]);
    expect(recall("aba-1", "gridColumns")).toEqual([]);
  });

  it("sempre fica ao menos uma: ocultar todas as que restam, e \"só nenhuma\", não mudam nada", () => {
    draw().hide([0, 1, 2]);
    draw().hide([3]);
    expect(draw().shown).toEqual([3]);
    draw().showOnly([]);
    expect(draw().shown).toEqual([3]);
  });

  it("só estas à vista: mostra as escolhidas, também as ocultas, e oculta as outras, na ordem da grade", () => {
    draw().hide([1]);
    draw().showOnly([3, 1]);
    expect(draw().shown).toEqual([1, 3]);
    expect(hiddenOf(draw())).toEqual([0, 2]);
  });

  it("arrastar com uma oculta no meio muda só as que estão à vista, e a oculta volta para perto de onde estava", () => {
    draw().hide([1]);
    draw().reorder([3, 0, 2]);
    expect(draw()).toMatchObject({ shown: [3, 0, 2], all: [3, 1, 0, 2], reordered: true });

    draw().show([1]);
    expect(draw().shown).toEqual([3, 1, 0, 2]);
  });

  it("restaurar a ordem não mostra as ocultas", () => {
    draw().hide([1]);
    draw().reorder([3, 0, 2]);
    draw().resetOrder();
    expect(draw()).toMatchObject({ shown: [0, 2, 3], all: [0, 1, 2, 3], reordered: false });
  });
});

describe("useGridView: as colunas vazias (RN-GRADE-026)", () => {
  it("diz quais estão vazias à vista: o texto vazio e o valor ainda não salvo contam como valor", () => {
    expect(draw().emptyColumns()).toEqual([1, 2]);
    expect(draw({ withValue: new Set([2]) }).emptyColumns()).toEqual([1]);
    expect(draw({ withValue: nothing, rows: [["1", "", null, "4"]] }).emptyColumns()).toEqual([2]);
    draw().hide([2]);
    expect(draw().emptyColumns()).toEqual([]);
  });

  it("sem linhas carregadas não há coluna vazia, e ocultar as vazias não faz nada", () => {
    expect(draw({ rows: [] }).emptyColumns()).toEqual([]);
    draw().hideEmpty();
    expect(draw().shown).toEqual([0, 1, 2, 3]);
  });

  it("a ocultada volta sozinha quando o \"Carregar mais\" traz um valor nela, com a lista crescendo no lugar", () => {
    const rows: QueryRow[] = [["1", null, null, "4"]];
    draw({ rows }).hideEmpty();
    expect(draw().shown).toEqual([0, 3]);

    rows.push(["2", null, null, "5"]);
    expect(draw().shown).toEqual([0, 3]);

    rows.push(["3", null, "", "6"]);
    expect(draw().shown).toEqual([0, 2, 3]);
    expect(hiddenOf(draw())).toEqual([1]);
  });

  it("volta também numa nova execução com valor, e com uma alteração não salva; a que a pessoa ocultou, não", () => {
    draw().hide([0]);
    draw().hideEmpty();
    expect(draw().shown).toEqual([3]);
    expect(draw({ withValue: new Set([1]) }).shown).toEqual([1, 3]);
    expect(draw({ withValue: nothing, rows: [["9", "9", "9", "9"]] }).shown).toEqual([1, 2, 3]);
  });

  it("um filtro que não traz linha nenhuma não devolve as vazias: só um valor as devolve", () => {
    draw().hideEmpty();
    expect(draw({ rows: [] }).shown).toEqual([0, 3]);
    expect(draw({ rows: [["1", "2", null, "4"]] }).shown).toEqual([0, 1, 3]);
  });

  it("com todas vazias, a primeira da grade fica", () => {
    draw({ rows: [[null, null, null, null]] }).reorder([2, 0, 1, 3]);
    draw().hideEmpty();
    expect(draw().shown).toEqual([2]);
    expect(hiddenOf(draw())).toEqual([0, 1, 3]);
  });

  it("nunca fica sem nenhuma: a pessoa ocultou o resto e a nova execução deixou vazia a que tinha voltado", () => {
    draw().hideEmpty();
    draw({ rows: [["1", "2", null, "4"]] }).hide([0, 3]);
    expect(draw().shown).toEqual([1]);

    const view = draw({ rows: [["1", null, null, "4"]] });
    expect(view.shown).toEqual([0]);
    expect(hiddenOf(view)).toEqual([1, 2, 3]);
  });

  it("o \"Aplicar\" do diálogo não prende a vazia que ficou desmarcada: ela ainda volta com um valor", () => {
    draw().hideEmpty();
    draw().showOnly([0, 1]);
    expect(draw().shown).toEqual([0, 1]);
    // A 2 estava oculta por vazia e volta; a 3 a pessoa tirou, e fica.
    expect(draw({ rows: [["1", null, "3", "4"]] }).shown).toEqual([0, 1, 2]);
  });
});

describe("useGridView: a memória da aba (RN-GRADE-025)", () => {
  it("executar de novo com as mesmas colunas mantém; outras colunas começam todas à vista, e as de antes voltam como estavam", () => {
    const first = params.columns;
    draw().hide([1]);
    draw().reorder([3, 0, 2]);

    expect(draw({ columns: null, rows: [] }).shown).toEqual([]);
    expect(draw({ columns: columnsNamed("a", "b", "c", "d"), rows: [["7", null, null, "7"]] }).shown).toEqual([3, 0, 2]);

    expect(draw({ columns: columnsNamed("x", "y"), rows: [["1", "2"]] })).toMatchObject({ shown: [0, 1], reordered: false });
    draw().hide([0]);
    expect(draw().shown).toEqual([1]);

    expect(draw({ columns: first, rows: [["1", null, null, "4"]] })).toMatchObject({ shown: [3, 0, 2], reordered: true });
    expect(draw({ columns: columnsNamed("x", "y"), rows: [["1", "2"]] }).shown).toEqual([1]);
  });

  it("a grade que some e volta (outra vista, o bloqueio) acha as escolhas da aba, e a outra aba não as herda", () => {
    draw().hide([1]);
    draw().hideEmpty();
    draw();
    rt.unmount();
    expect(draw().shown).toEqual([0, 3]);
    // A vazia lembrada continua voltando sozinha.
    expect(draw({ rows: [["1", null, "3", "4"]] }).shown).toEqual([0, 2, 3]);

    rt.unmount();
    expect(draw({ tabId: "aba-2" }).shown).toEqual([0, 1, 2, 3]);
  });

  it("a aba leva as escolhas para outra janela, e a que fecha as esquece", () => {
    draw().hide([1]);
    draw();
    const taken = recallForTransfer("aba-1");
    rt.unmount();
    forgetExcept(new Set());
    expect(draw().shown).toEqual([0, 1, 2, 3]);

    rt.unmount();
    rememberTransferred("aba-1", structuredClone(taken));
    expect(draw().shown).toEqual([0, 2, 3]);
  });

  it("nada muda de identidade numa renderização em que nada mudou: a grade memorizada não se redesenha", () => {
    draw().hide([1]);
    const before = draw();
    expect(draw()).toBe(before);
  });
});
