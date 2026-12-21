import { describe, expect, it } from "vitest";

import { createRememberedUserStore, rememberedUserKey, type RememberedUserStorage } from "./remembered-user";

function fakeStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const storage: RememberedUserStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
  return { storage, items };
}

describe("lembrar o usuário na tela de entrada", () => {
  it("sem nada salvo, devolve nulo", () => {
    const { storage } = fakeStorage();
    expect(createRememberedUserStore(() => storage).read()).toBeNull();
  });

  it("salva o usuário aparado, lê na abertura seguinte e apaga quando desmarcado", () => {
    const { storage, items } = fakeStorage();
    const store = createRememberedUserStore(() => storage);

    store.save("  pedro.persch  ");
    expect(items.get(rememberedUserKey)).toBe("pedro.persch");
    expect(createRememberedUserStore(() => storage).read()).toBe("pedro.persch");

    store.clear();
    expect(items.has(rememberedUserKey)).toBe(false);
    expect(createRememberedUserStore(() => storage).read()).toBeNull();
  });

  it("texto vazio ou só espaços limpa o valor salvo em vez de gravar lixo", () => {
    const { storage, items } = fakeStorage({ [rememberedUserKey]: "pedro" });
    const store = createRememberedUserStore(() => storage);

    store.save("   ");
    expect(items.has(rememberedUserKey)).toBe(false);
    expect(store.read()).toBeNull();
  });

  it("sem armazenamento ou quando o navegador bloqueia o acesso, não lança erro", () => {
    const throwing: RememberedUserStorage = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("cota cheia");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    };

    for (const getStorage of [() => null, () => throwing, () => { throw new Error("SecurityError"); }]) {
      const store = createRememberedUserStore(getStorage);
      expect(store.read()).toBeNull();
      expect(() => store.save("pedro")).not.toThrow();
      expect(() => store.clear()).not.toThrow();
    }
  });
});
