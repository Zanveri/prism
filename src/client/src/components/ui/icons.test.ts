import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SettingsIcon } from "@/app/settings/_components/settings-icon";
import { DataFormatIcon, DatabaseTargetIcon } from "@/app/workbench/_components/data-export/format-icons";
import { dataFormats } from "@/app/workbench/_lib/data-export/export-options";
import { ResultPlaceIcon, ResultTabIcon } from "@/app/workbench/_components/result-place-button";

import * as Icons from "./icons";

describe("ícones estáticos via lucide-react (icons.tsx)", () => {
  const entries = Object.entries(Icons).filter(([name, value]) => name.endsWith("Icon") && typeof value === "function");

  it("todos os 68+ ícones exportados renderizam <svg aria-hidden='true' data-icon='...'> sem animação", () => {
    expect(entries.length).toBeGreaterThanOrEqual(68);

    for (const [name, Component] of entries) {
      const markup = renderToStaticMarkup(createElement(Component));
      expect(markup, `${name} deve ter aria-hidden="true"`).toMatch(/^<svg[^>]*\baria-hidden="true"/);
      expect(markup, `${name} deve ter data-icon`).toMatch(/^<svg[^>]*\bdata-icon="[a-z-]+"/);
      expect(markup, `${name} não deve usar lucide-animated`).not.toContain("data-lucide-animated");
    }
  });

  it("identifica direções e ícones principais usados em grade, menu e alertas", () => {
    expect(renderToStaticMarkup(createElement(Icons.ArrowUpIcon))).toContain('data-icon="arrow-up"');
    expect(renderToStaticMarkup(createElement(Icons.ArrowDownIcon))).toContain('data-icon="arrow-down"');
    expect(renderToStaticMarkup(createElement(Icons.CheckIcon))).toContain('data-icon="check"');
    expect(renderToStaticMarkup(createElement(Icons.AlertIcon))).toContain('data-icon="alert"');
    expect(renderToStaticMarkup(createElement(Icons.ChevronIcon, { direction: "up" }))).toContain('data-icon="chevron-up"');
    expect(renderToStaticMarkup(createElement(Icons.ChevronIcon, { direction: "left" }))).toContain('data-icon="chevron-left"');
    expect(renderToStaticMarkup(createElement(Icons.ChevronIcon, { direction: "right" }))).toContain('data-icon="chevron-right"');
    expect(renderToStaticMarkup(createElement(Icons.ArrowLeftIcon))).toContain('data-icon="arrow-left"');
    expect(renderToStaticMarkup(createElement(Icons.ArrowRightIcon))).toContain('data-icon="arrow-right"');
  });

  it("SettingsIcon renderiza com data-icon='settings' via lucide-react", () => {
    const markup = renderToStaticMarkup(createElement(SettingsIcon));
    expect(markup).toContain('data-icon="settings"');
    expect(markup).not.toContain("data-lucide-animated");
  });

  it("DataFormatIcon mapeia todos os formatos sem animação e DatabaseTargetIcon usa database-backup", () => {
    for (const format of dataFormats) {
      const markup = renderToStaticMarkup(createElement(DataFormatIcon, { format }));
      expect(markup, `formato ${format} deve renderizar <svg aria-hidden="true">`).toMatch(/^<svg[^>]*\baria-hidden="true"/);
      expect(markup, `formato ${format} não deve usar lucide-animated`).not.toContain("data-lucide-animated");
    }

    const targetMarkup = renderToStaticMarkup(createElement(DatabaseTargetIcon));
    expect(targetMarkup).toContain('data-icon="database-backup"');
  });

  it("ResultTabIcon e ResultPlaceIcon renderizam com data-icon correto sem animação", () => {
    const tabMarkup = renderToStaticMarkup(createElement(ResultTabIcon));
    const placeMarkup = renderToStaticMarkup(createElement(ResultPlaceIcon));
    expect(tabMarkup).toContain('data-icon="table"');
    expect(tabMarkup).not.toContain("data-lucide-animated");
    expect(placeMarkup).toContain('data-icon="panel"');
    expect(placeMarkup).not.toContain("data-lucide-animated");
  });
});
