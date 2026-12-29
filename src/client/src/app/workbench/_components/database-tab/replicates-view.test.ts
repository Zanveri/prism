import { createElement, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiRequestError } from "@/lib/api/prism-api";
import { elementsOf } from "@/lib/testing/react-tree";

// O editor só de leitura precisa do DOM: aqui basta ver o texto, o banco do realce e o rótulo que ele recebe (o componente tem o teste dele).
vi.mock("../generate-sql/sql-viewer", () => ({ SqlViewer: ({ text, engine, label }: { text: string; engine: number; label: string }) => createElement("pre", { "data-engine": engine, "aria-label": label }, text) }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock("@/components/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui")>()), useToast: () => toasts }));

import { databaseSessionKey } from "../../_lib/database-sessions.service";
import { replicatesInfoSchema, type ReplicatesInfo } from "../../_lib/replicates.schema";
import { replicatesKey } from "../../_lib/table-structure.service";
import { DatabaseTabPanel, databaseViewOf, databaseViewsOf, DatabaseViewTabs } from "./database-tab";
import { ReplicateDetails, ReplicatesBody, ReplicatesView } from "./replicates-view";

const select = "select id, nome from cliente";
const participant = (server: string, database: string, over: object = {}) => ({ server, state: "Active", mode: "P", asTableOwner: false, database, owner: "dono", table: "cliente", select, ...over });
const replicate = (name: string, over: object = {}) => ({
  ...{ id: 7, name, state: "Active", master: false, conflictRule: "A", frequency: { type: "C" }, scope: "T", ats: true, ris: false, fireTriggers: false, fullRow: true, sets: [] },
  ...{ createdAt: "2026-12-28 09:05:07", participants: [participant("g_matriz", "loja"), participant("g_filial", "loja_filial", { mode: "R", state: "Inactive", asTableOwner: true, select: null })] },
  ...over,
});
const infoOf = (over: object = {}): ReplicatesInfo =>
  replicatesInfoSchema.parse({
    configured: true,
    databaseLogged: true, running: true,
    server: "g_matriz",
    replicates: [replicate("r_cliente"), replicate("r_pedido", { state: "Suspend", master: true, conflictRule: "T", frequency: { type: "I", minutes: 30 }, participants: [participant("g_matriz", "estoque", { table: "pedido" })] })],
    ...over,
  });

const bodyProps = (over: Partial<ComponentProps<typeof ReplicatesBody>> = {}): ComponentProps<typeof ReplicatesBody> => ({
  ...{ info: infoOf(), databaseName: "loja", scope: "database" as const, onScopeChange: vi.fn(), filter: "", onFilterChange: vi.fn(), selected: undefined, onSelect: vi.fn(), fetching: false, onRefresh: vi.fn(), onCopySelect: vi.fn() },
  ...over,
});
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|")
    .replaceAll("&quot;", '"');
const draw = (over: Partial<ComponentProps<typeof ReplicatesBody>> = {}) => renderToStaticMarkup(createElement(ReplicatesBody, bodyProps(over)));

describe("a vista Replicates, só no Informix (RN-REPL-007)", () => {
  it("o Informix ganha a vista; os outros bancos ficam com as três, e a aba que a pedisse abre nos Esquemas", () => {
    expect(databaseViewsOf(3)).toEqual(["schemas", "diagram", "properties", "replicates"]);
    for (const engine of [1, 2, 4, undefined] as const) {
      expect(databaseViewsOf(engine)).toEqual(["schemas", "diagram", "properties"]);
      expect(databaseViewOf("replicates", engine)).toBe("schemas");
    }
    expect(databaseViewOf("replicates", 3)).toBe("replicates");

    const tabs = (engine: 1 | 3) => renderToStaticMarkup(createElement(DatabaseViewTabs, { tabId: "db", engine, view: "schemas", onChange: vi.fn() }));
    expect(tabs(3)).toContain("Replicates");
    expect(tabs(1)).not.toContain("Replicates");
  });
});

describe("a lista", () => {
  it("cada aba tem o seu grupo de botões: a escolha de uma não desmarca a da outra, que continua montada", () => {
    const both = renderToStaticMarkup(createElement("div", null, createElement(ReplicatesBody, bodyProps()), createElement(ReplicatesBody, bodyProps({ databaseName: "estoque" }))));
    const names = [...both.matchAll(/<input type="radio" name="([^"]+)"/g)].map((match) => match[1]);
    expect(names).toHaveLength(4);
    expect(names[0]).toBe(names[1]);
    expect(names[2]).toBe(names[3]);
    expect(names[0]).not.toBe(names[2]);
  });

  it("mostra os do banco, com tudo por extenso; 'Todos do servidor' mostra os outros também", () => {
    const own = text(draw());
    expect(own).toContain("|r_cliente|Ativo|dono.cliente|g_matriz, g_filial|Sempre aplica|Imediata|Comum|");
    expect(own).not.toContain("r_pedido");
    expect(own).toContain("|1 replicate|Este servidor: g_matriz|");

    const all = text(draw({ scope: "server" }));
    expect(all).toContain("|r_pedido|Suspenso|dono.pedido|g_matriz|Pela data e hora|A cada 30 minutos|Mestre|");
    expect(all).toContain("|2 replicates|");
  });

  it("o estado que não é ativo leva o sinal, e não só a cor", () => {
    expect(draw()).not.toContain('data-icon="alert"');
    expect(draw({ scope: "server" })).toMatch(/data-icon="alert".*Suspenso/);
  });

  it("o filtro diz quantos sobraram, e que nenhum tem o texto", () => {
    expect(text(draw({ scope: "server", filter: "pedi" }))).toContain("|1 de 2 replicates|");
    expect(text(draw({ filter: "nada" }))).toContain("|Nenhum replicate com esse texto.|");
  });

  it("vazia, diz de que é o vazio: do banco, do servidor, sem replicação ou banco sem log", () => {
    expect(text(draw({ databaseName: "outro" }))).toContain("|Nenhum replicate neste banco.|");
    expect(text(draw({ scope: "server", info: infoOf({ replicates: [] }) }))).toContain("|Nenhum replicate neste servidor.|");

    const none = draw({ info: infoOf({ configured: false, server: null, replicates: [] }) });
    expect(text(none)).toContain("|Este servidor não usa replicação (Enterprise Replication).|");
    // Não há o que filtrar; atualizar, sim.
    expect(none).not.toContain("<input");
    expect(none).toContain("Atualizar");
    expect(text(draw({ info: infoOf({ configured: false, databaseLogged: false, server: null, replicates: [] }) }))).toContain("Este banco não tem log");
  });
});

describe("a replicação parada (RN-REPL-001)", () => {
  const stopped = "A replicação está parada neste servidor";

  it("avisa que nada é enviado, com a lista à mostra", () => {
    const shown = text(draw({ info: infoOf({ running: false, server: null }) }));
    expect(shown).toContain(stopped);
    expect(shown).toContain("r_cliente");
  });

  it("no ar, ou sem o banco dizer, não avisa nada; sem replicação, basta a frase dela", () => {
    expect(text(draw())).not.toContain(stopped);
    expect(text(draw({ info: infoOf({ running: null }) }))).not.toContain(stopped);
    expect(text(draw({ info: infoOf({ configured: false, running: false, server: null, replicates: [] }) }))).not.toContain(stopped);
  });
});

describe("o detalhe do escolhido (RN-REPL-002)", () => {
  it("sem escolher, diz o que fazer; escolhido, marca a linha e mostra os campos e os participantes por extenso", () => {
    expect(text(draw())).toContain("|Escolha um replicate para ver os detalhes.|");

    const html = draw({ selected: "r_cliente" });
    expect(html).toContain('aria-pressed="true"');
    const shown = text(html);
    expect(shown).not.toContain("Escolha um replicate");
    for (const part of [
      "|Escopo do conflito|A transação inteira|",
      "|Guarda as transações recusadas (ATS)|Sim|",
      "|Guarda as linhas recusadas (RIS)|Não|",
      "|Conjuntos|Nenhum|",
      "|Alterado em|O banco não informou|",
      "|Identificador|7|",
      "|g_matriz| (este servidor)|Estado|Ativo|Modo|Envia e recebe|Tabela|loja:dono.cliente|Aplica as alterações como|o usuário informix|",
      "|g_filial|Estado|Inativo|Modo|Só recebe|Tabela|loja_filial:dono.cliente|Aplica as alterações como|o dono da tabela|O banco não informou o SELECT deste participante.|",
    ])
      expect(shown.replaceAll("(|este servidor|)", "(este servidor)")).toContain(part);
    expect(shown).toMatch(/\|Criado em\|28\/12\/2026[^|]*09:05:07\|/);
  });

  it("o detalhe continua com o filtro ou o escopo escondendo a linha, e some com o replicate", () => {
    expect(text(draw({ selected: "r_pedido" }))).toContain("|estoque:dono.pedido|");
    expect(text(draw({ selected: "r_cliente", filter: "nada" }))).toContain("|Participantes|");
    expect(text(draw({ selected: "r_que_sumiu" }))).toContain("|Escolha um replicate para ver os detalhes.|");
  });

  it("o SELECT de cada participante sai com o realce do Informix, e o Copiar copia o dele", () => {
    const onCopySelect = vi.fn();
    const [chosen] = infoOf().replicates;
    expect(renderToStaticMarkup(createElement(ReplicateDetails, { replicate: chosen!, server: null, onCopySelect }))).toContain(`<pre data-engine="3" aria-label="SELECT: g_matriz">${select}</pre>`);

    const participants = elementsOf(ReplicateDetails({ replicate: chosen!, server: null, onCopySelect })).filter((element) => "participant" in element.props);
    const drawParticipant = participants[0]!.type as (props: unknown) => ReturnType<typeof ReplicateDetails>;
    const copy = elementsOf(drawParticipant(participants[0]!.props)).find((element) => element.props["aria-label"] === "Copiar o SELECT de g_matriz")!;
    (copy.props.onClick as () => void)();
    expect(onCopySelect).toHaveBeenCalledExactlyOnceWith(select);
  });
});

describe("a busca da vista", () => {
  let client: QueryClient;
  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(databaseSessionKey("c1"), { id: "s1", database: "loja" });
  });
  const view = () => text(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(ReplicatesView, { connectionId: "c1", databaseName: "loja", selected: undefined, onSelect: vi.fn(), visible: true }))));

  it("carregando, a falha com a mensagem do banco e 'Tentar de novo', e a lista pronta do cache das três telas", async () => {
    expect(view()).toBe("|Carregando…|");

    const refused = new ApiRequestError({ status: 422, code: "SQL_EXECUTION_FAILED", title: "O banco recusou.", detail: "No SELECT permission.", errors: null, extensions: {} });
    await client.prefetchQuery({ queryKey: replicatesKey("c1"), queryFn: () => Promise.reject(refused) });
    client.setDefaultOptions({ queries: { retryOnMount: false } });
    expect(view()).toBe("|No SELECT permission.|Tentar de novo|");

    client.setQueryData(replicatesKey("c1"), infoOf());
    expect(view()).toContain("|r_cliente|Ativo|");
  });

  it("a aba do banco desconectada mostra o aviso, e não a lista; conectada, a vista recebe o escolhido da aba e o devolve", () => {
    client.setQueryData(replicatesKey("c1"), infoOf());
    const onView = vi.fn();
    const panel = (disconnected: boolean) => {
      const props = {
        tab: { id: "t1", connectionId: "c1", databaseTarget: { name: "loja", view: "replicates", replicate: "r_cliente" } },
        databaseTarget: { name: "loja", view: "replicates", replicate: "r_cliente" },
        connection: { id: "c1", name: "Matriz", engine: 3 },
        ...{ environment: null, visible: true, disconnected, onView, onOpenSchema: vi.fn(), onOpenTable: vi.fn() },
      } as unknown as ComponentProps<typeof DatabaseTabPanel>;
      return text(renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(DatabaseTabPanel, props))));
    };

    expect(panel(false)).toContain("|Participantes|");
    expect(panel(true)).not.toContain("r_cliente");
  });
});
