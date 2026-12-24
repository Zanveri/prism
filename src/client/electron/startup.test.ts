import { describe, expect, it } from "vitest";

import type { SplashStep } from "./splash";
import { startUp } from "./startup";

/** Dependências falsas que anotam a ordem em que são chamadas; quem libera a API e a tela é o teste. */
function setup(options: { createFails?: boolean } = {}) {
  const calls: string[] = [];
  let answerApi = () => {};
  let failApi = () => {};
  let releaseReady = () => {};
  let closeSplash = () => {};
  let quitting = false;
  const api = new Promise<void>((resolve, reject) => {
    answerApi = resolve;
    failApi = () => reject(new Error("não subiu"));
  });
  const ready = new Promise<void>((resolve) => {
    releaseReady = resolve;
  });

  const deps = {
    showSplash(onClosed: () => void) {
      calls.push("splash:show");
      closeSplash = onClosed;
      return {
        setStep: (step: SplashStep) => void calls.push(`splash:${step}`),
        // Como o de verdade: fechar por aqui também avisa.
        close() {
          calls.push("splash:close");
          onClosed();
        },
      };
    },
    startApi() {
      calls.push("api:start");
      return api;
    },
    createMainWindow() {
      calls.push("main:create");
      if (options.createFails === true) throw new Error("sem janela");
      return { whenReadyToShow: () => ready, show: () => void calls.push("main:show") };
    },
    quit() {
      calls.push("app:quit");
      quitting = true;
    },
    isQuitting: () => quitting,
  };

  return { calls, deps, answerApi: () => answerApi(), failApi: () => failApi(), releaseReady: () => releaseReady(), closeSplash: () => closeSplash(), beginQuit: () => void (quitting = true) };
}

/** Deixa as promessas já resolvidas andarem, sem esperar relógio. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("startUp (RN-MARCA-011)", () => {
  it("a API começa a subir antes de a janela principal ser criada, e a janela não espera por ela", async () => {
    const { calls, deps } = setup();

    void startUp(deps);
    await settle();

    expect(calls).toEqual(["splash:show", "splash:api", "api:start", "main:create"]);
  });

  it.each([
    ["a API responde e a tela fica pronta", ["answerApi", "releaseReady"]],
    ["a tela fica pronta e a API responde", ["releaseReady", "answerApi"]],
    ["a API falha e a tela fica pronta", ["failApi", "releaseReady"]],
    ["a tela fica pronta e a API falha", ["releaseReady", "failApi"]],
  ] as const)("%s: a janela só aparece depois das duas", async (_case, [first, second]) => {
    const context = setup();
    const { calls } = context;

    const running = startUp(context.deps);
    context[first]();
    await settle();
    // O passo 2 é da API que respondeu ou falhou, e não da tela (RN-MARCA-003).
    expect(calls.includes("splash:ui")).toBe(first !== "releaseReady");
    expect(calls).not.toContain("main:show");
    expect(calls).not.toContain("splash:close");

    context[second]();
    await running;

    expect(calls.slice(4)).toEqual(["splash:ui", "main:show", "splash:close"]);
    expect(calls).not.toContain("app:quit");
  });

  it("fechar o splash antes de a janela aparecer encerra o app, uma vez, e a janela não aparece", async () => {
    const { calls, deps, closeSplash, answerApi, releaseReady } = setup();

    const running = startUp(deps);
    await settle();
    closeSplash();
    answerApi();
    releaseReady();
    await running;

    expect(calls.filter((call) => call === "app:quit")).toHaveLength(1);
    expect(calls).not.toContain("main:show");
  });

  it("se o app está saindo, a janela principal não aparece", async () => {
    const { calls, deps, beginQuit, answerApi, releaseReady } = setup();

    const running = startUp(deps);
    beginQuit();
    answerApi();
    releaseReady();
    await running;

    expect(calls).not.toContain("main:show");
  });

  it("se a janela não puder ser criada, o splash fecha", async () => {
    const { calls, deps, failApi } = setup({ createFails: true });

    const running = startUp(deps);
    failApi();

    await expect(running).rejects.toThrow("sem janela");
    expect(calls.at(-1)).toBe("splash:close");
  });
});
