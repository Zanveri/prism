import type { PinnedResultsCopy } from "./pinned-results.copy";

export const pinnedResultsCopyEn: PinnedResultsCopy = {
  pinAction: "Pin result tab",
  pinToScript: "Pin to script",
  pinToScriptHint: "Stays bound to this script and hides when switching to another script.",
  pinToApp: "Pin to app",
  pinToAppHint: "Stays visible across any script or database connection.",
  moveToApp: "Pin to app",
  moveToScript: "Pin to script",
  unpin: "Unpin tab",
  close: (title: string) => `Unpin ${title}`,
  scopeAppBadge: "app",
  menuLabel: (title: string) => `Actions for tab ${title}`,
  scriptNote: "Pinned to script — running new queries in this script will not overwrite this result.",
  appNote: "Pinned to app — stays visible even when switching scripts or connections.",
  origin: (connection: string | null, database: string | null, script: string) => {
    const place = [connection, database].filter(Boolean).join(" / ");
    return place === "" ? script : `${place} · ${script}`;
  },
  fallbackTitle: "Result",
};
