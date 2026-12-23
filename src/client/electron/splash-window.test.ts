import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeWindow = { insertCSS: ReturnType<typeof vi.fn<(css: string) => Promise<string>>> };

const fake = vi.hoisted(() => ({ windows: [] as unknown[] }));

/** Uma janela que só guarda quem a ouve e avisa que fechou; a página carrega na hora. */
vi.mock("electron", () => ({
  BrowserWindow: class {
    private readonly listeners = new Map<string, () => void>();
    insertCSS = vi.fn<(css: string) => Promise<string>>(async () => "key");
    webContents = { on: vi.fn(), setWindowOpenHandler: vi.fn(), insertCSS: (css: string) => this.insertCSS(css), removeInsertedCSS: async () => undefined };
    constructor() {
      fake.windows.push(this);
    }
    loadURL = async () => undefined;
    once = (name: string, listener: () => void) => void this.listeners.set(name, listener);
    // Ainda não consta como destruída quando a inserção falha: é o que o Electron faz.
    isDestroyed = () => false;
    show = () => undefined;
    close = () => this.listeners.get("closed")?.();
  },
}));

const { createSplash, splashGeometry } = await import("./splash");

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("a janela do splash", () => {
  let log: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fake.windows.length = 0;
    log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  function open(onClosed = () => {}) {
    const splash = createSplash({ iconPath: undefined, version: "0.1.0", locale: "pt-BR", geometry: splashGeometry(1, { width: 1920, height: 1040 }), onClosed });
    return { splash, window: fake.windows[0] as FakeWindow };
  }

  it("a falha ao desenhar um passo com o splash aberto vai para o log", async () => {
    const { splash, window } = open();
    window.insertCSS.mockRejectedValue(new Error("quebrou"));

    splash.setStep("api");
    await settle();

    expect(log).toHaveBeenCalledWith("[prism] splash: quebrou");
  });

  it("o passo que o fechamento interrompeu não vai para o log", async () => {
    const { splash, window } = open();
    window.insertCSS.mockRejectedValue(new Error("Render frame was disposed before the request completed"));

    splash.setStep("ui");
    splash.close();
    await settle();

    expect(log).not.toHaveBeenCalled();
  });

  it("avisa uma vez que fechou", () => {
    const onClosed = vi.fn();
    const { splash } = open(onClosed);

    splash.close();

    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
