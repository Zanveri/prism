import { pickCopy, type Localized } from "@/lib/i18n";

import { pinnedResultsCopyEn } from "./pinned-results.copy.en";
import { pinnedResultsCopyEs } from "./pinned-results.copy.es";

const pt = {
  pinAction: "Fixar aba de resultado",
  pinToScript: "Fixar no script",
  pinToScriptHint: "Fica presa a este script e some ao trocar para outro script.",
  pinToApp: "Fixar no programa",
  pinToAppHint: "Permanece visível mesmo ao abrir outro script ou outra conexão.",
  moveToApp: "Fixar no programa",
  moveToScript: "Fixar no script",
  unpin: "Desafixar aba",
  close: (title: string) => `Desafixar ${title}`,
  scopeAppBadge: "app",
  menuLabel: (title: string) => `Ações da aba ${title}`,
  scriptNote: "Aba fixada no script — novas consultas neste script não alteram este resultado.",
  appNote: "Aba fixada no programa — permanece visível em qualquer script ou conexão.",
  origin: (connection: string | null, database: string | null, script: string) => {
    const place = [connection, database].filter(Boolean).join(" / ");
    return place === "" ? script : `${place} · ${script}`;
  },
  fallbackTitle: "Resultado",
} as const;

export type PinnedResultsCopy = Localized<typeof pt>;
export const pinnedResultsCopy = pickCopy({ "pt-BR": pt, en: pinnedResultsCopyEn, es: pinnedResultsCopyEs });
