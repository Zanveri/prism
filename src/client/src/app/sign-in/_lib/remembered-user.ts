export const rememberedUserKey = "prism:remembered-user";

const maxUserNameLength = 128;

export type RememberedUserStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Guarda só o nome de usuário da tela de entrada no `localStorage`, quando a pessoa marca "Salvar usuário".
 * A senha nunca passa por aqui (RN-COFRE-009). Sem `localStorage`, ou quando ele recusa acesso, nada quebra.
 */
export function createRememberedUserStore(getStorage: () => RememberedUserStorage | null) {
  function storage(): RememberedUserStorage | null {
    try {
      return getStorage();
    } catch {
      return null;
    }
  }

  return {
    read(): string | null {
      try {
        const raw = storage()?.getItem(rememberedUserKey);
        if (typeof raw !== "string") return null;
        const trimmed = raw.trim();
        return trimmed.length > 0 && trimmed.length <= maxUserNameLength ? trimmed : null;
      } catch {
        return null;
      }
    },

    save(userName: string): void {
      const trimmed = userName.trim();
      if (trimmed.length === 0 || trimmed.length > maxUserNameLength) {
        this.clear();
        return;
      }
      try {
        storage()?.setItem(rememberedUserKey, trimmed);
      } catch {
        // Sem armazenamento ou cota cheia: a tela segue funcionando normalmente.
      }
    },

    clear(): void {
      try {
        storage()?.removeItem(rememberedUserKey);
      } catch {
        // Sem armazenamento: nada a apagar.
      }
    },
  };
}

export const rememberedUserStore = createRememberedUserStore(() => (typeof localStorage === "undefined" ? null : localStorage));
