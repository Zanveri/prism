import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { driversQuery } from "@/app/drivers/_lib/drivers.service";
import type { Driver } from "@/app/drivers/_lib/drivers.schema";
import { sessionQuery } from "@/app/sign-in/_lib/sign-in.service";
import { stripTags } from "@/lib/testing/text";

import { TopBar } from "./top-bar";

// O `ToastProvider` desenha num portal em `document.body`, que o renderizador de servidor não tem: "Verificar atualizações"
// e o diálogo de versão nova só precisam de um `useToast` que não faça nada.
vi.mock("@/components/ui", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui")>()), useToast: () => ({ success() {}, warning() {}, error() {} }) }));

const ibm: Driver = {
  id: "ibm-data-server",
  name: "IBM Data Server",
  vendor: "IBM",
  engines: [2, 3],
  state: "installed",
  version: "12.1.3",
  sizeBytes: 115343360,
  license: null,
  dependencyLicenses: [],
  platformNote: null,
  progress: null,
  error: null,
  restartRequired: false,
};

function render(drivers?: Driver[], leading?: ReactNode) {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { unlocked: true, userName: "ana" });
  if (drivers !== undefined) client.setQueryData(driversQuery.queryKey, drivers);

  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(TopBar, { leading }))));
}

describe("a barra superior", () => {
  it("sem Conexões e sem Drivers (RN-NAV-001): ficam o seletor de modo e as Configurações, com ícone e texto como os outros (RN-CONFIG-002)", () => {
    const markup = render();

    // O texto de cada link, sem as marcas; antes das Configurações fica o seletor de modo (RN-CONSTRUIR-001).
    expect([...markup.matchAll(/<a [^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map((match) => [match[1], stripTags(match[2])])).toEqual([
      ["/settings", "Configurações"],
    ]);
    expect(markup).toMatch(/<button [^>]*aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*>[\s\S]*?<span>Área de trabalho<\/span>[\s\S]*?<\/button>/);
    expect(markup.indexOf("Área de trabalho")).toBeLessThan(markup.indexOf("Configurações"));
    expect(markup).not.toContain("Conexões");
    expect(markup).not.toMatch(/>Drivers</);
  });

  it("o link das Configurações tem o ícone ao lado do texto e a dica do atalho (o nome acessível é o próprio texto)", () => {
    const link = /<a [^>]*href="\/settings"[^>]*>.*?<\/a>/.exec(render())?.[0];

    expect(link).toContain('title="Configurações (Ctrl+,)"');
    expect(link).toMatch(/<svg[^>]*aria-hidden="true"[\s\S]*<\/svg><span>Configurações<\/span>/);
    expect(link).not.toContain("aria-label");
  });

  it("cabe numa linha só em 1024 px (RN-CONFIG-002): sem quebra de linha, sem nome de usuário nem versão/atualizações na barra superior", () => {
    vi.stubGlobal("window", { prism: { version: "0.7.1-beta.1" } });
    const markup = render();

    expect(markup).not.toMatch(/<header[^>]*\bflex-wrap\b/);
    expect(markup).not.toContain(">ana<");
    expect(markup).not.toContain("data-app-version");
    expect(markup).not.toContain("Verificar atualizações");
    vi.unstubAllGlobals();
  });

  it("é a barra da janela (RN-JANELA-001): arrasta a janela e deixa à direita o lugar dos botões do sistema (`window-bar`, em globals.css)", () => {
    expect(render()).toMatch(/<header class="window-bar /);
  });

  it("o lembrete de reinício pendente (RN-DRIVER-005) mora aqui, à vista em qualquer tela, e leva a Configurações › Drivers (o endereço de Drivers)", () => {
    const markup = render([{ ...ibm, restartRequired: true }]);
    const reminder = /<a [^>]*href="\/drivers"[^>]*>.*?<\/a>/.exec(markup)?.[0] ?? "";

    expect(reminder).toContain("<span>Reinício pendente</span>");
    expect(reminder).toContain('title="Um driver espera o reinício do serviço para valer. Abre Configurações › Drivers."');
    // O ícone é desenho; o nome é o texto.
    expect(reminder).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(render([ibm])).not.toContain("Reinício pendente");
  });

  it("sem a lista no cache (ninguém abriu Configurações › Drivers nem o formulário de conexão) não há lembrete, e a barra não a pede à API", () => {
    expect(render()).not.toContain("Reinício pendente");
  });

  it("quem a monta pode pôr um controle logo depois da marca", () => {
    const markup = render(undefined, createElement("button", { type: "button", "data-leading": "" }, "alternar"));

    expect(markup.indexOf("data-leading")).toBeGreaterThan(markup.indexOf("powered by"));
    expect(markup.indexOf("data-leading")).toBeLessThan(markup.indexOf("Área de trabalho"));
    expect(render()).not.toContain("data-leading");
  });

  it("a barra é compacta estilo VS Code (min-h-9), com a marca parada do Prism (RN-MARCA-009) e 'powered by Zanveri' lado a lado", () => {
    const markup = render();
    const brand = /<header[^>]*><div class="([^"]*)"><div[^>]*><svg([^>]*)>/.exec(markup);
    const attributes = Object.fromEntries([...(brand?.[2] ?? "").matchAll(/\s([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));

    expect(attributes).toMatchObject({ height: "20", width: String((20 * 720) / 281), viewBox: "0 34 720 281" });
    expect(attributes.class).toBe("flex-none");
    expect(markup).not.toContain("data-light-particles");
    expect(brand?.[1].split(" ")).toEqual(expect.arrayContaining(["h-7", "items-center"]));
    expect(brand?.[1]).not.toContain("flex-col");
    expect(markup).toMatch(/<header class="[^"]*\bmin-h-9\b/);
    expect(markup).not.toMatch(/<header class="(?:[^"]*\s)?h-\d/);
    expect(markup.indexOf("powered by")).toBeGreaterThan(markup.indexOf(">Prism<"));
    expect(markup.indexOf("powered by")).toBeLessThan(markup.indexOf("Área de trabalho"));
  });

  it("os controles da barra são compactos com 28 px (h-7)", () => {
    const markup = render([{ ...ibm, restartRequired: true }]);
    const items = [...markup.matchAll(/<(a|button) [^>]*class="([^"]*\bh-(\d+)\b[^"]*)"/g)].map((match) => `${match[1]} h-${match[3]}`);

    // O seletor de modo, o lembrete, Configurações e Sair.
    expect(items).toEqual(["button h-7", "a h-7", "a h-7", "button h-7"]);
  });
});
