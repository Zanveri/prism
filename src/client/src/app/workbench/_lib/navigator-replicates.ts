import { byName } from "@/app/connections/_lib/connection-tree";

import { inDatabase, leafKey, navKey, parseNavKey, type DatabaseRef, type NavNode, type NavPath } from "./navigator-model";
import { isReplicateActive, replicatesOfDatabase, stateText } from "./replicates";
import { replicatesCopy as copy } from "./replicates.copy";
import type { ReplicatesInfo } from "./replicates.schema";

/** O caminho do grupo "Replicates" de um banco do Informix (RN-REPL-005): o banco da conexão vem sem `database`, como nos outros caminhos (RN-ARVORE-006). */
export type ReplicatesPath = Extract<NavPath, { type: "replicates" }>;

/** O grupo "Replicates", o último filho do banco, depois dos esquemas. */
export function replicatesGroupNode({ connectionId, database }: DatabaseRef): NavNode {
  return { key: navKey({ type: "replicates", connectionId, ...inDatabase(database) }), kind: "group", label: copy.title, depth: 0, hasChildren: true };
}

/**
 * RN-REPL-005: os replicates do servidor que têm um participante neste banco, em ordem de nome, com o estado; o que não está ativo chama a atenção (`attention`), com o
 * sinal e a palavra, e não só com a cor. Com a replicação parada, a primeira linha diz isso. Sem nenhum, a linha que diz por quê: o servidor não replica, o banco não tem log, ou o banco não está em replicate nenhum.
 */
export function replicateNodes(info: ReplicatesInfo, parent: ReplicatesPath, databaseName: string): NavNode[] {
  const notice = noticeOf(info);
  if (notice !== null) return [noticeNode(parent, notice)];

  const replicates = replicatesOfDatabase(info, databaseName);
  if (replicates.length === 0) return [noticeNode(parent, copy.emptyDatabase)];

  const rows = [...replicates].sort(byName).map((replicate, index): NavNode => ({
    key: leafKey(parent, "replicate", index),
    kind: "replicate",
    label: replicate.name,
    depth: 0,
    hasChildren: false,
    detail: stateText(replicate.state),
    ...(isReplicateActive(replicate.state) ? {} : { attention: true }),
  }));
  // O estado é o da definição: com a replicação parada, um "Ativo" sem esta linha diria que ele está enviando.
  return info.running === false ? [noticeNode(parent, copy.stoppedShort), ...rows] : rows;
}

/** O que o servidor diz quando não há lista: ele não replica, ou não a mostra a partir deste banco (RN-REPL-004). */
export function noticeOf(info: ReplicatesInfo): string | null {
  if (!info.databaseLogged) return copy.noLog;
  return info.configured ? null : copy.notConfigured;
}

const noticeNode = (parent: ReplicatesPath, label: string): NavNode => ({ key: leafKey(parent, "notice", 0), kind: "notice", label, depth: 0, hasChildren: false });

/** O grupo de replicates a que a linha pertence, o próprio ou o do pai, ou `null` se ela é de outra coisa: é o que o "Atualizar" e o "Tentar de novo" buscam de novo. */
export function replicatesPathOf(node: NavNode): ReplicatesPath | null {
  if (node.kind === "group") {
    const path = parseNavKey(node.key);
    return path.type === "replicates" ? path : null;
  }
  if (node.kind !== "replicate") return null;

  const parent = parseNavKey(node.key.slice(0, node.key.lastIndexOf("#")));
  return parent.type === "replicates" ? parent : null;
}

/** A conexão, o banco (quando é outro do servidor) e o nome do replicate de uma linha, ou `null` se ela é de outra coisa. */
export type ReplicateRef = DatabaseRef & { name: string };

export function replicateTargetOf(node: NavNode): ReplicateRef | null {
  if (node.kind !== "replicate") return null;
  const path = replicatesPathOf(node);
  return path === null ? null : { connectionId: path.connectionId, ...inDatabase(path.database), name: node.label };
}
