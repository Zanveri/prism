import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// A lista dos replicates com os ganchos do React simulados (`createHookRuntime`: o vitest deste projeto não tem DOM): o que os cliques, o filtro e o escopo avisam. O
// que se desenha está em `replicates-view.test.ts`.
const rt = await vi.hoisted(async () => (await import("@/lib/testing/react-hooks")).createHookRuntime());
vi.mock("react", async (importOriginal) => ({ ...(await importOriginal<typeof import("react")>()), ...rt.hooks, useId: () => "vista-1" }));

import { elementsOf } from "@/lib/testing/react-tree";

import { replicatesInfoSchema } from "../../_lib/replicates.schema";
import { ReplicatesBody } from "./replicates-view";

const info = replicatesInfoSchema.parse({
  configured: true,
  databaseLogged: true, running: true,
  server: "g_matriz",
  replicates: ["r_cliente", "r_pedido"].map((name, id) => ({ id, name, state: "Active", master: false, frequency: { type: "C" }, ats: false, ris: false, fireTriggers: false, fullRow: true, participants: [{ server: "g_matriz", asTableOwner: false, database: "loja", table: name }] })),
});
const props = { info, databaseName: "loja", scope: "database" as const, onScopeChange: vi.fn(), filter: "", onFilterChange: vi.fn(), selected: "r_pedido", onSelect: vi.fn(), fetching: false, onRefresh: vi.fn(), onCopySelect: vi.fn() } satisfies ComponentProps<typeof ReplicatesBody>;
const elements = () => elementsOf(rt.render(() => ReplicatesBody(props)));

afterEach(() => {
  rt.unmount();
  vi.clearAllMocks();
});

describe("a lista da vista Replicates (RN-REPL-007)", () => {
  it("o clique em qualquer ponto da linha escolhe o replicate dela, e o botão do nome, dentro da linha, é a parada do teclado", () => {
    const rows = elements().filter((element) => element.type === "tr" && element.props.onClick !== undefined);
    expect(rows).toHaveLength(2);
    (rows[0]!.props.onClick as () => void)();
    expect(props.onSelect).toHaveBeenCalledExactlyOnceWith("r_cliente");

    const names = elements().filter((element) => element.type === "button" && "aria-pressed" in element.props);
    expect(names.map((element) => [element.props.children, element.props["aria-pressed"]])).toEqual([
      ["r_cliente", false],
      ["r_pedido", true],
    ]);
  });

  it("o escolhido vem à vista quando chega de fora (a árvore, a Estrutura)", () => {
    const chosen = (selected: string) => elementsOf(rt.render(() => ReplicatesBody({ ...props, selected }))).find((element) => element.type === "tr" && element.props.ref !== undefined)!;
    const first = chosen("r_cliente");
    expect(first.key).toBe("r_cliente");

    // No Chromium a rolagem devolve uma promessa, que o efeito não pode devolver.
    const scrollIntoView = vi.fn(() => Promise.resolve());
    (first.props.ref as { current: unknown }).current = { scrollIntoView };
    chosen("r_cliente");
    expect(scrollIntoView).not.toHaveBeenCalled();

    expect(chosen("r_pedido").key).toBe("r_pedido");
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
  });

  it("o filtro, o escopo e o Atualizar avisam quem os guarda", () => {
    const inputs = elements().filter((element) => element.type === "input");
    (inputs.find((element) => element.props.type === "search")!.props.onChange as (event: unknown) => void)({ target: { value: "ped" } });
    (inputs.filter((element) => element.props.type === "radio")[1]!.props.onChange as () => void)();
    (elements().find((element) => element.props.onClick === props.onRefresh)!.props.onClick as () => void)();

    expect(props.onFilterChange).toHaveBeenCalledExactlyOnceWith("ped");
    expect(props.onScopeChange).toHaveBeenCalledExactlyOnceWith("server");
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
  });
});
