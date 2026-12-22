import type { PinnedResultsCopy } from "./pinned-results.copy";

export const pinnedResultsCopyEs: PinnedResultsCopy = {
  pinAction: "Fijar pestaña de resultados",
  pinToScript: "Fijar en el script",
  pinToScriptHint: "Queda ligada a este script y desaparece al cambiar a otro script.",
  pinToApp: "Fijar en el programa",
  pinToAppHint: "Permanece visible incluso al abrir otro script u otra conexión.",
  moveToApp: "Fijar en el programa",
  moveToScript: "Fijar en el script",
  unpin: "Desfijar pestaña",
  close: (title: string) => `Desfijar ${title}`,
  scopeAppBadge: "app",
  menuLabel: (title: string) => `Acciones de la pestaña ${title}`,
  scriptNote: "Fijada en el script — nuevas consultas en este script no alteran este resultado.",
  appNote: "Fijada en el programa — permanece visible en cualquier script o conexión.",
  origin: (connection: string | null, database: string | null, script: string) => {
    const place = [connection, database].filter(Boolean).join(" / ");
    return place === "" ? script : `${place} · ${script}`;
  },
  fallbackTitle: "Resultado",
};
