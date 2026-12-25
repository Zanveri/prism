import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { mainWindowFileName, placeMainWindow, placeToRemember, readMainWindow } from "./main-window";
import { resultWindowMinimum, writeResultWindow, type SavedResultWindow } from "./result-window-file";

const saved: SavedResultWindow = { x: 120, y: 80, width: 1300, height: 800, maximized: false };
const screen1 = { x: 0, y: 0, width: 1920, height: 1040 };
const screen2 = { x: 1920, y: 0, width: 2560, height: 1400 };

describe("o arquivo do lugar da janela principal (RN-JANELA-002): desta instalação, na pasta de dados, fora do cofre", () => {
  const dir = mkdtempSync(join(tmpdir(), "prism-main-window-"));
  const file = join(dir, "dados", mainWindowFileName);
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("chama-se main-window.json, e o que é gravado volta igual, sem nada pela metade ao lado", () => {
    writeResultWindow(file, { ...saved, maximized: true });

    expect(mainWindowFileName).toBe("main-window.json");
    expect(readMainWindow(file)).toEqual({ ...saved, maximized: true });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ x: 120, y: 80, width: 1300, height: 800, maximized: true });
    expect(readdirSync(join(dir, "dados"))).toEqual([mainWindowFileName]);
  });

  it("arquivo que não existe, ou que é uma pasta, é como se não houvesse lugar lembrado", () => {
    expect(readMainWindow(file)).toBeNull();

    mkdirSync(file, { recursive: true });
    expect(readMainWindow(file)).toBeNull();
  });

  it.each([
    ["texto cortado", '{"x": 12'],
    ["outra forma", '{"zoom": 125}'],
    ["menor que o mínimo da janela principal (e não o da janela do resultado)", JSON.stringify({ ...saved, width: 700, height: 500 })],
    ["coordenada que não é inteira", JSON.stringify({ ...saved, x: 1.5 })],
    ["campo a mais", JSON.stringify({ ...saved, extra: true })],
  ])("arquivo estragado (%s): não vale", (_name, text) => {
    mkdirSync(join(dir, "dados"), { recursive: true });
    writeFileSync(file, text);

    expect(readMainWindow(file)).toBeNull();
  });
});

describe("onde a janela principal reabre (RN-JANELA-002 e 003)", () => {
  const base = { workAreas: [screen1, screen2], primaryWorkArea: screen1 };

  it("no tamanho e no lugar lembrados, também no segundo monitor", () => {
    expect(placeMainWindow({ ...base, remembered: saved })).toEqual({ x: 120, y: 80, width: 1300, height: 800 });
    expect(placeMainWindow({ ...base, remembered: { ...saved, x: 2100, y: 60, maximized: true } })).toEqual({ x: 2100, y: 60, width: 1300, height: 800 });
  });

  it("o monitor saiu: o tamanho lembrado, no centro do monitor principal", () => {
    expect(placeMainWindow({ workAreas: [screen1], primaryWorkArea: screen1, remembered: { ...saved, x: 2100, y: 60 } })).toEqual({ x: 310, y: 120, width: 1300, height: 800 });
  });

  it("a barra de título ficaria fora de todos os monitores: o tamanho lembrado, no centro do monitor principal", () => {
    expect(placeMainWindow({ ...base, remembered: { ...saved, y: -500 } })).toEqual({ x: 310, y: 120, width: 1300, height: 800 });
  });

  it("empurrada um pouco para fora do monitor, que ainda existe: volta para dentro dele, na mesma altura", () => {
    const only = { workAreas: [screen1], primaryWorkArea: screen1 };
    const left = { x: -1920, y: 0, width: 1920, height: 1040 };

    expect(placeMainWindow({ ...only, remembered: { ...saved, x: -100, y: 30 } })).toEqual({ x: 0, y: 30, width: 1300, height: 800 });
    expect(placeMainWindow({ ...only, remembered: { ...saved, x: 1890, y: 30 } })).toEqual({ x: 620, y: 30, width: 1300, height: 800 });
    // No monitor da esquerda, que não é o principal, para fora da borda que não tem vizinho.
    expect(placeMainWindow({ workAreas: [screen1, left], primaryWorkArea: screen1, remembered: { ...saved, x: -1980, y: 30 } })).toEqual({ x: -1920, y: 30, width: 1300, height: 800 });
  });

  it("entre dois monitores, reabre no que tem o maior pedaço da barra de título", () => {
    expect(placeMainWindow({ ...base, remembered: { ...saved, x: 1870, y: 30 } })).toEqual({ x: 1920, y: 30, width: 1300, height: 800 });
    expect(placeMainWindow({ ...base, remembered: { ...saved, x: 700, y: 30 } })).toEqual({ x: 620, y: 30, width: 1300, height: 800 });
    // É a barra que conta, e não a janela: um monitor embaixo do outro, com a barra no de cima.
    const below = { x: 0, y: 1040, width: 1920, height: 1040 };
    expect(placeMainWindow({ workAreas: [below, screen1], primaryWorkArea: below, remembered: { ...saved, y: 990 } })).toEqual({ x: 120, y: 240, width: 1300, height: 800 });
  });

  it("o tamanho lembrado que não cabe mais encolhe até caber", () => {
    const small = { x: 0, y: 0, width: 1366, height: 728 };

    expect(placeMainWindow({ workAreas: [small], primaryWorkArea: small, remembered: { ...saved, x: 3000, width: 2400, height: 1300 } })).toEqual({ x: 0, y: 0, width: 1366, height: 728 });
    expect(placeMainWindow({ workAreas: [small], primaryWorkArea: small, remembered: { ...saved, x: 300, y: 100, width: 1300, height: 700 } })).toEqual({ x: 66, y: 28, width: 1300, height: 700 });
  });

  it("nunca abaixo do mínimo da janela, mesmo num monitor menor que ele: o canto de cima à esquerda fica à vista", () => {
    const tiny = { x: 0, y: 0, width: 1000, height: 600 };

    expect(placeMainWindow({ workAreas: [tiny], primaryWorkArea: tiny, remembered: saved })).toEqual({ x: 0, y: 0, width: 1024, height: 700 });
  });
});

describe("o que se lembra de como a janela está (RN-JANELA-003)", () => {
  const display = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: screen1 };
  const rect = { x: 120, y: 80, width: 1300, height: 800 };
  const now = { normal: rect, bounds: rect, maximized: false, minimized: false, fullScreen: false, display, before: null };

  it("no estado normal, o tamanho e o lugar; maximizada, os de antes de maximizar, com a marca", () => {
    expect(placeToRemember(now)).toEqual({ ...rect, maximized: false });
    expect(placeToRemember({ ...now, bounds: screen1, maximized: true })).toEqual({ ...rect, maximized: true });
  });

  it("minimizada e em tela cheia não são lembradas: vale o que havia antes", () => {
    expect(placeToRemember({ ...now, minimized: true })).toBeNull();
    expect(placeToRemember({ ...now, fullScreen: true, bounds: display.bounds })).toBeNull();
  });

  it("a caminho da tela cheia, quando o tamanho muda antes de o sistema dizer que ela está em tela cheia, também não", () => {
    expect(placeToRemember({ ...now, normal: display.bounds, bounds: display.bounds })).toBeNull();
  });

  it("maximizada em outro monitor, o lugar lembrado fica nele: é lá que ela reabre maximizada", () => {
    const other = { bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, workArea: screen2 };

    expect(placeToRemember({ ...now, bounds: screen2, maximized: true, display: other })).toEqual({ x: 1920, y: 80, width: 1300, height: 800, maximized: true });
  });

  it("maximizada pelo sistema no Linux, que diz como normal o tamanho maximizado: vale o último lugar de antes", () => {
    const byTheSystem = { ...now, normal: screen1, bounds: screen1, maximized: true };

    expect(placeToRemember({ ...byTheSystem, before: { ...rect, maximized: false } })).toEqual({ ...rect, maximized: true });
    // Os avisos seguintes, com a janela já lembrada como maximizada, não trocam o lugar.
    expect(placeToRemember({ ...byTheSystem, before: { ...rect, maximized: true } })).toEqual({ ...rect, maximized: true });
    // Sem nada de antes, fica o que o sistema diz.
    expect(placeToRemember(byTheSystem)).toEqual({ ...screen1, maximized: true });
  });

  it("a janela do resultado segue a mesma regra, com o mínimo dela", () => {
    const small = { x: 100, y: 60, width: 500, height: 330 };

    expect(placeToRemember({ ...now, normal: small, bounds: small }, resultWindowMinimum)).toEqual({ ...small, maximized: false });
    expect(placeToRemember({ ...now, normal: screen1, bounds: screen1, maximized: true, before: { ...small, maximized: false } }, resultWindowMinimum)).toEqual({ ...small, maximized: true });
  });

  it("os números são os do `getNormalBounds()`, arredondados e nunca abaixo do mínimo da janela principal", () => {
    expect(placeToRemember({ ...now, normal: { x: 10.4, y: 20.6, width: 900, height: 650.7 } })).toEqual({ x: 10, y: 21, width: 1024, height: 700, maximized: false });
  });
});

/** A ligação com o Electron, lida como texto, como em `result-window-main.test.ts`: o `main.ts` não roda fora dele. */
describe("a ligação no processo principal (RN-JANELA-002 a 004)", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  const bodyOf = (start: string) => {
    const at = main.indexOf(start);
    expect(at).toBeGreaterThanOrEqual(0);
    const indent = /^ */.exec(main.slice(main.lastIndexOf("\n", at) + 1))?.[0] ?? "";
    return main.slice(at, main.indexOf(`\n${indent}}`, at));
  };

  it("só a janela da abertura lê o lugar lembrado; sem ele, ela abre como antes, e as outras nascem como antes", () => {
    const create = bodyOf("function createMainWindow(");

    expect(create).toContain("readMainWindow(mainWindowFilePath)");
    expect(create).toContain("createAppWindow()");
    expect(main.match(/readMainWindow\(/g)).toHaveLength(1);
    expect(main).toContain("createAppWindow(newWindowBounds({ at, source, workArea: display.workArea }))");
  });

  it("ela só é maximizada na hora de aparecer: maximizar mostra a janela, e o splash ainda estaria na tela", () => {
    const create = bodyOf("function createAppWindow(");

    expect(create.match(/window\.maximize\(\)/g)).toHaveLength(1);
    expect(create.slice(create.indexOf("    show() {"))).toMatch(/if \(maximized\) window\.maximize\(\);\s+window\.show\(\);/);
  });

  it("aberta maximizada, o lugar de antes é o com que ela nasceu, mesmo que o sistema já não o diga na hora de aparecer", () => {
    const create = bodyOf("function createAppWindow(");

    expect(create).toContain("let ownPlace: SavedResultWindow | null = bounds === undefined ? null : { ...bounds, maximized };");
    expect(create).toContain("const placeNow = () => placeOf(window, ownPlace, appWindowMinimum);");
    // `show()` só troca o lugar depois de o usar como o de antes.
    expect(create.slice(create.indexOf("    show() {"))).toMatch(/window\.show\(\);\s+shown = true;\s+ownPlace = placeNow\(\);/);
  });

  it("toda janela do app grava ao se mover, mudar de tamanho, maximizar e fechar; a janela do resultado, não", () => {
    const create = bodyOf("function createAppWindow(");

    for (const event of ["move", "resize", "maximize", "unmaximize"]) expect(create).toContain(`window.on("${event}", placeChanged);`);
    expect(bodyOf('window.on("close", (event) => {')).toContain("placeClosed()");
    expect(bodyOf("function adoptResultWindow(")).not.toMatch(/mainPlaceSaver|placeToRemember/);
  });
});
