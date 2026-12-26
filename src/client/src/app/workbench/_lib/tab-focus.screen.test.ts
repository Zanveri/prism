import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/toast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/ui/toast")>()), useToast: () => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }) }));

import { Select } from "@/components/ui";
import { staticPage } from "@/lib/testing/static-page";

import { ConnectionListView } from "../_components/connection-picker";
import { DiagramCanvas } from "../_components/table-tab/diagram-canvas";
import { PermissionsSection } from "../_components/table-tab/permissions-section";
import type { TablePermissions } from "./database-sessions.schema";
import { modalOpen, popupOpen, popupTakesFocus, regionOf } from "./tab-focus";
import { layoutDiagram } from "./table-diagram";

// O que os componentes de verdade desenham, perguntado às contas do foco e dos atalhos da janela: o que faz parte da tela não é "uma lista aberta" nem "um menu
// aberto", mesmo com o papel (`role`) de um. As contas em si estão em `tab-focus.test.ts`.
const noop = () => {};

const permissions: TablePermissions = {
  supported: true,
  owner: "mes",
  availablePrivileges: ["SELECT"],
  roles: [
    { role: "PUBLIC", isOwner: false, isSuperuser: false, canLogin: false, privileges: [] },
    { role: "mes", isOwner: true, isSuperuser: false, canLogin: true, privileges: [] },
  ],
};
const permissionsMarkup = renderToStaticMarkup(createElement(PermissionsSection, { permissions, readOnly: false, onPreviewSql: async () => null, onApply: async () => true }));

const layout = layoutDiagram({ center: { ref: { schema: "public", name: "pedido" }, columns: [] }, foreignKeys: [], neighbors: [] });
const diagramMarkup = renderToStaticMarkup(createElement(DiagramCanvas, { layout, schema: "public", tableCount: 1, foreignKeyCount: 0, omitted: 0, fetching: false, onOpenTable: noop, onRefresh: noop }));

/** O conteúdo de uma aba, à vista ou escondido atrás de outra. */
const tab = (content: string, hidden = false) => `<div data-tab-content=""${hidden ? ' hidden=""' : ""}>${content}</div>`;

describe("o que faz parte da tela não é um diálogo, um menu nem uma lista aberta (RN-ABAS-001, 018, 019, 020 e 021)", () => {
  it.each([
    ["a lista de papéis das Permissões", 'role="listbox"', tab(permissionsMarkup)],
    ["a lista de papéis das Permissões, numa aba escondida", 'role="listbox"', tab(permissionsMarkup, true)],
    ["o menu Exportar do diagrama, fechado", 'role="menu"', tab(diagramMarkup)],
    ["uma lista qualquer desenhada na aba, sem ninguém que a abra", 'role="listbox"', tab('<ul role="listbox"><li role="option"></li></ul>')],
    ["um menu deixado aberto numa aba que ficou escondida", 'role="menu"', tab('<div role="menu"></div>', true)],
    ["um diálogo deixado aberto numa tela que ficou montada e escondida (o Construir)", 'aria-modal="true"', '<div hidden=""><div role="dialog" aria-modal="true"></div></div>'],
  ])("%s", (_name, role, html) => {
    expect(html).toContain(role);
    const page = staticPage(html);

    expect(popupOpen(page)).toBe(false);
    expect(popupTakesFocus(page)).toBe(false);
    expect(modalOpen(page)).toBe(false);
  });

  it("o foco num papel das Permissões está no conteúdo da aba, e fechar a aba sabe de onde ele saiu", () => {
    const [option] = staticPage(tab(permissionsMarkup)).querySelectorAll('[role="option"]');

    expect(regionOf(option)).toBe("content");
  });
});

describe("o que está aberto por cima da tela continua contando", () => {
  const list = renderToStaticMarkup(createElement(ConnectionListView, { id: "lista", query: "", choices: [], total: 0, active: -1, current: null, environments: { connection: () => null } as never, busy: false, onQuery: noop, onKeyDown: noop, onActive: noop, onChoose: noop, onReveal: noop }));
  const select = renderToStaticMarkup(createElement(Select, { "aria-label": "Formato", value: "a", onChange: noop, options: [{ value: "a", label: "A" }] }));

  it.each([
    ["a lista de conexões da barra do editor", list],
    ["um seletor com a lista aberta", select.replace('aria-expanded="false"', 'aria-expanded="true"')],
    ["o botão que abriu um menu ou um calendário", '<button aria-haspopup="dialog" aria-expanded="true"></button>'],
    ["um menu", '<div role="menu"></div>'],
    ["um diálogo", '<div role="dialog" aria-modal="true"></div>'],
    ["o diálogo do navegador", '<dialog open=""></dialog>'],
  ])("%s, também com as Permissões na página", (_name, open) => {
    const page = staticPage(tab(permissionsMarkup) + open);

    expect(popupOpen(page)).toBe(true);
    expect(popupTakesFocus(page)).toBe(true);
  });

  it("um seletor com a lista fechada não conta", () => {
    expect(select).toContain('aria-expanded="false"');
    expect(popupOpen(staticPage(select))).toBe(false);
  });

  it("a lista de sugestões do editor segura os atalhos da janela, e não o foco", () => {
    const page = staticPage('<div class="cm-tooltip cm-tooltip-autocomplete"><ul role="listbox"></ul></div>');

    expect(popupOpen(page)).toBe(true);
    expect(popupTakesFocus(page)).toBe(false);
  });

  it("só um diálogo modal é um diálogo aberto para o Ctrl+O, o Ctrl+N e o Ctrl+R", () => {
    expect(modalOpen(staticPage('<div role="dialog" aria-modal="true"></div>'))).toBe(true);
    expect(modalOpen(staticPage('<dialog open=""></dialog>'))).toBe(true);
    expect(modalOpen(staticPage('<div role="menu"></div>'))).toBe(false);
  });
});
