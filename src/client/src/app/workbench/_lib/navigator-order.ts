import type { Connection, Folder } from "@/app/connections/_lib/connections.schema";

import { parseNavKey, type LevelState, type NavNode } from "./navigator-model";
import { folderIdOfKey } from "./navigator-folders";

/**
 * Ordenação personalizada por usuário no navegador:
 * - Pastas dentro de um pai (`folder:<parentId|"root">`)
 * - Conexões dentro de uma pasta (`connection:<folderId|"root">`)
 * - Bancos de dados de uma conexão (`database:<connectionId>`)
 * - Esquemas de um banco (`schema:<connectionId>:<database|"">`)
 *
 * Cada entrada guarda os identificadores na ordem escolhida pelo usuário. Se a ordem voltar
 * a coincidir com a ordem padrão da API, a entrada é removida automaticamente.
 */
export type NavigatorOrderMap = Readonly<Record<string, readonly string[]>>;

export type OrderScope = {
  scopeKey: string;
  itemId: string;
  kind: "folder" | "connection" | "database" | "schema";
};

export const emptyNavigatorOrders: NavigatorOrderMap = Object.freeze({});

export function navigatorOrderKey(userName: string): string {
  return `prism:navigator-order:${userName.trim().toLowerCase()}`;
}

export function folderOrderScopeKey(parentFolderId: string | null): string {
  return `folder:${parentFolderId ?? "root"}`;
}

export function connectionOrderScopeKey(folderId: string | null): string {
  return `connection:${folderId ?? "root"}`;
}

export function databaseOrderScopeKey(connectionId: string): string {
  return `database:${connectionId}`;
}

export function schemaOrderScopeKey(connectionId: string, database: string | undefined): string {
  return `schema:${connectionId}:${database ?? ""}`;
}

/**
 * Retorna o escopo e o identificador estável de um nó reordenável (pasta, conexão, banco ou esquema),
 * ou `null` para os demais tipos de linha.
 */
export function orderScopeOf(
  node: NavNode,
  folderParentById: ReadonlyMap<string, string | null>,
  connectionFolderById: ReadonlyMap<string, string | null>,
): OrderScope | null {
  switch (node.kind) {
    case "folder": {
      const id = folderIdOfKey(node.key);
      if (id === null) return null;
      return { scopeKey: folderOrderScopeKey(folderParentById.get(id) ?? null), itemId: id, kind: "folder" };
    }
    case "connection": {
      const path = parseNavKey(node.key);
      if (path.type !== "connection") return null;
      return { scopeKey: connectionOrderScopeKey(connectionFolderById.get(path.connectionId) ?? null), itemId: path.connectionId, kind: "connection" };
    }
    case "database": {
      const path = parseNavKey(node.key);
      if (path.type !== "database") return null;
      return { scopeKey: databaseOrderScopeKey(path.connectionId), itemId: node.label, kind: "database" };
    }
    case "schema": {
      const path = parseNavKey(node.key);
      if (path.type !== "schema") return null;
      return { scopeKey: schemaOrderScopeKey(path.connectionId, path.database), itemId: path.schema, kind: "schema" };
    }
    default:
      return null;
  }
}

/**
 * Aplica uma ordem personalizada a uma lista de itens preservando no fim os itens novos
 * que ainda não estavam presentes na lista salva, na ordem padrão deles.
 */
export function applyCustomOrder<T>(items: readonly T[], idOf: (item: T) => string, customOrder: readonly string[] | undefined): T[] {
  if (customOrder === undefined || customOrder.length === 0 || items.length <= 1) return [...items];

  const rank = new Map<string, number>();
  for (let i = 0; i < customOrder.length; i++) rank.set(customOrder[i], i);

  const inCustom: { item: T; rank: number }[] = [];
  const rest: T[] = [];

  for (const item of items) {
    const r = rank.get(idOf(item));
    if (r !== undefined) inCustom.push({ item, rank: r });
    else rest.push(item);
  }

  inCustom.sort((a, b) => a.rank - b.rank);
  return [...inCustom.map((entry) => entry.item), ...rest];
}

/**
 * Verifica se a lista efetiva com a ordem personalizada realmente difere da ordem padrão da API.
 * Só então o menu de contexto exibe "Voltar à ordenação padrão".
 */
export function isOutOfDefaultOrder(defaultIds: readonly string[], customOrder: readonly string[] | undefined): boolean {
  if (customOrder === undefined || customOrder.length === 0 || defaultIds.length <= 1) return false;
  const effective = applyCustomOrder(defaultIds, (id) => id, customOrder);
  return effective.some((id, index) => id !== defaultIds[index]);
}

/**
 * Calcula a nova lista de ids ao arrastar `draggedId` para antes ou depois de `targetId`.
 * Retorna `null` se o movimento não altera nada.
 */
export function computeReorderedIds(
  currentIds: readonly string[],
  draggedId: string,
  targetId: string,
  position: "before" | "after",
): string[] | null {
  if (draggedId === targetId) return null;
  const fromIndex = currentIds.indexOf(draggedId);
  const targetIndex = currentIds.indexOf(targetId);
  if (fromIndex < 0 || targetIndex < 0) return null;

  const withoutDragged = currentIds.filter((id) => id !== draggedId);
  const newTargetIndex = withoutDragged.indexOf(targetId);
  const insertAt = position === "before" ? newTargetIndex : newTargetIndex + 1;
  const next = [...withoutDragged.slice(0, insertAt), draggedId, ...withoutDragged.slice(insertAt)];

  if (next.every((id, index) => id === currentIds[index])) return null;
  return next;
}

/**
 * Reordena pastas e conexões dentro de cada nível da árvore respeitando o bloco de pastas
 * antes do bloco de conexões, aplicando a ordem personalizada de cada escopo.
 */
export function applyOrdersToTreeNodes(
  tree: { roots: NavNode[]; levels: Map<string, LevelState>; folderKeys: string[] },
  orders: NavigatorOrderMap,
  folders: readonly Folder[],
  connections: readonly Connection[],
): { roots: NavNode[]; levels: Map<string, LevelState>; folderKeys: string[] } {
  if (Object.keys(orders).length === 0) return tree;

  const folderParentById = new Map(folders.map((folder) => [folder.id, folder.parentID]));
  const connectionFolderById = new Map(connections.map((connection) => [connection.id, connection.folderID]));

  const reorderChildren = (nodes: readonly NavNode[], parentFolderId: string | null): NavNode[] => {
    const folderNodes = nodes.filter((node) => node.kind === "folder");
    const connectionNodes = nodes.filter((node) => node.kind === "connection");
    const otherNodes = nodes.filter((node) => node.kind !== "folder" && node.kind !== "connection");

    const orderedFolders = applyCustomOrder(
      folderNodes,
      (node) => folderIdOfKey(node.key) ?? node.key,
      orders[folderOrderScopeKey(parentFolderId)],
    );
    const orderedConnections = applyCustomOrder(
      connectionNodes,
      (node) => {
        const path = parseNavKey(node.key);
        return path.type === "connection" ? path.connectionId : node.key;
      },
      orders[connectionOrderScopeKey(parentFolderId)],
    );

    return [...orderedFolders, ...orderedConnections, ...otherNodes];
  };

  const roots = reorderChildren(tree.roots, null);
  const levels = new Map<string, LevelState>();
  for (const [key, state] of tree.levels) {
    if (state.status !== "loaded") {
      levels.set(key, state);
      continue;
    }
    const rawParentKey = key.startsWith("children:") ? key.slice("children:".length) : key;
    const parentId = folderIdOfKey(rawParentKey);
    levels.set(key, { ...state, children: reorderChildren(state.children, parentId) });
  }

  void folderParentById;
  void connectionFolderById;
  return { roots, levels, folderKeys: tree.folderKeys };
}

type OrderStorage = Pick<Storage, "getItem" | "setItem">;

export function parseNavigatorOrders(raw: string | null): NavigatorOrderMap {
  if (raw === null) return emptyNavigatorOrders;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return emptyNavigatorOrders;
    const clean: Record<string, readonly string[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
        clean[key] = Object.freeze([...value]);
      }
    }
    return Object.keys(clean).length === 0 ? emptyNavigatorOrders : Object.freeze(clean);
  } catch {
    return emptyNavigatorOrders;
  }
}

export function createNavigatorOrderStore(getStorage: () => OrderStorage | null) {
  const cache = new Map<string, NavigatorOrderMap>();
  const listeners = new Set<() => void>();

  function storage() {
    try {
      return getStorage();
    } catch {
      return null;
    }
  }

  function get(userName: string): NavigatorOrderMap {
    const key = navigatorOrderKey(userName);
    let orders = cache.get(key);
    if (orders === undefined) {
      let raw: string | null = null;
      try {
        raw = storage()?.getItem(key) ?? null;
      } catch {
        // Leitura recusada: ordem padrão.
      }
      orders = parseNavigatorOrders(raw);
      cache.set(key, orders);
    }
    return orders;
  }

  function write(userName: string, next: NavigatorOrderMap) {
    const key = navigatorOrderKey(userName);
    cache.set(key, next);
    try {
      storage()?.setItem(key, JSON.stringify(next));
    } catch {
      // Cota cheia ou acesso bloqueado: vale na sessão atual.
    }
    for (const listener of listeners) listener();
  }

  function setScope(userName: string, scopeKey: string, nextIds: readonly string[], defaultIds: readonly string[]): void {
    const current = get(userName);
    const matchesDefault = !isOutOfDefaultOrder(defaultIds, nextIds);
    if (matchesDefault) {
      if (!(scopeKey in current)) return;
      const copy = { ...current };
      delete copy[scopeKey];
      write(userName, Object.keys(copy).length === 0 ? emptyNavigatorOrders : Object.freeze(copy));
      return;
    }

    const prev = current[scopeKey];
    if (prev !== undefined && prev.length === nextIds.length && prev.every((id, i) => id === nextIds[i])) return;
    write(userName, Object.freeze({ ...current, [scopeKey]: Object.freeze([...nextIds]) }));
  }

  function resetScope(userName: string, scopeKey: string): void {
    const current = get(userName);
    if (!(scopeKey in current)) return;
    const copy = { ...current };
    delete copy[scopeKey];
    write(userName, Object.keys(copy).length === 0 ? emptyNavigatorOrders : Object.freeze(copy));
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  function refresh(key: string | null): void {
    if (key === null) cache.clear();
    else if (!key.startsWith(navigatorOrderKey(""))) return;
    else cache.delete(key);
    for (const listener of listeners) listener();
  }

  return { get, setScope, resetScope, subscribe, refresh };
}

function browserStorage(): OrderStorage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

export const navigatorOrderStore = createNavigatorOrderStore(browserStorage);

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => navigatorOrderStore.refresh(event.key));
}
