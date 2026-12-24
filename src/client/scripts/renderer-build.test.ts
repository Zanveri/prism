import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, type Rollup } from "vite";
import { afterAll, describe, expect, it } from "vitest";

import config from "../electron.vite.config";
import { screenLicenses } from "./licenses.mjs";

const folder = mkdtempSync(join(tmpdir(), "prism-renderer-build-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const entry = `/** @license Prova 1.0 */
export function soma(primeiroNumero, segundoNumero) {
  // comentário comum
  return primeiroNumero + segundoNumero;
}
globalThis.soma = soma;
`;

describe("a tela construída (RN-SHELL-003)", () => {
  it("vai minificada, e o aviso `@license` de uma biblioteca fica", async () => {
    const input = join(folder, "entry.js");
    writeFileSync(input, entry);
    // Sem `minify` na configuração, o electron-vite não minifica, ao contrário do Vite chamado direto aqui.
    const { minify = false, rollupOptions } = config.renderer?.build ?? {};

    // Uma entrada pequena com as opções do próprio app, em memória: construir a tela inteira aqui levaria segundos.
    const result = (await build({
      configFile: false,
      logLevel: "silent",
      root: folder,
      build: { write: false, minify, rollupOptions: { input, output: rollupOptions?.output } },
    })) as Rollup.RollupOutput;
    const { code } = result.output[0];

    expect(code).toContain("@license Prova 1.0");
    expect(code).not.toContain("primeiroNumero");
    expect(code).not.toContain("comentário comum");
  });

  // O minificador só poupa o aviso marcado (`@license`, `@preserve`, `/*!`). Estas bibliotecas o trazem num comentário comum, que sai do JavaScript.
  it("a licença de uma biblioteca que não marca o aviso vai como arquivo", () => {
    const shipped = screenLicenses.map((path) => readFileSync(join(import.meta.dirname, "..", path), "utf8")).join("\n");

    for (const holder of ["Joe Bell", "Luke Edwards", "Dany Castillo", "Tailwind Labs"]) expect(shipped).toContain(holder);
  });

  it("o processo principal e o preload não são minificados", () => {
    expect(config.main?.build?.minify).toBeUndefined();
    expect(config.preload?.build?.minify).toBeUndefined();
  });
});
