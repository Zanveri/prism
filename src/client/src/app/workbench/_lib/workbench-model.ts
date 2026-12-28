import type { QueryClient } from "@tanstack/react-query";

import type { RoutineKind } from "./database-sessions.schema";
import { parseNavKey } from "./navigator-model";
import type { ScriptRef } from "./saved-scripts";
import type { RunValueEntry } from "./scripts.schema";
import { evictSharedCatalogForConnection } from "./sql-catalog-cache";
import { replicatesOfKey } from "./table-structure.service";

/** As vistas da aba de uma tabela: os registros, a estrutura (colunas, chaves estrangeiras e índices) e o diagrama. */
export type TableView = "data" | "structure" | "diagram";

/** A tabela (ou visão) que uma aba mostra, e a vista em que ela está. */
export type TableTarget = { schema: string; name: string; view: TableView };

/** As vistas da aba de um esquema (RN-ESQUEMA-001): Tabelas, Visões, Rotinas e Diagrama. */
export type SchemaView = "tables" | "views" | "routines" | "diagram";

/** O esquema que uma aba mostra, e a vista em que ele está. */
export type SchemaTarget = { schema: string; view: SchemaView };

/** As vistas da aba de um banco (RN-BANCO-001 + Diagrama): Esquemas, Diagrama e Propriedades. */
/** `replicates` é só do Informix (RN-REPL-007): quem monta a aba a tira nos outros (`databaseViewsOf`). */
export type DatabaseView = "schemas" | "diagram" | "properties" | "replicates";

/** O banco que uma aba mostra, e a vista em que ele está. */
export type DatabaseTarget = {
  name: string;
  view: DatabaseView;
  /** RN-REPL-007: o replicate escolhido na vista Replicates, pelo nome. */
  replicate?: string;
};

/**
 * A rotina que uma aba mostra (RN-ROTINA-005). `identifier` é o do banco e muda quando a rotina é recriada; `signature`, a da lista. Os dois são nulos nos bancos em
 * que o nome basta (sem sobrecarga).
 */
export type RoutineTarget = { schema: string; name: string; kind: RoutineKind; identifier: string | null; signature: string | null };

/**
 * Uma aba. `sessionId` é a sessão da aba (RN-SESSAO-001), aberta na primeira execução; `sql`, o texto do editor.
 * Com `table`, é a aba de uma tabela, aberta pelo navegador (RN-TABELA-001): tem a sessão dela como qualquer aba, e os
 * registros vêm do mesmo executor. Com `schemaTarget`, é a aba de um esquema (RN-ESQUEMA-001). Com `databaseTarget`, é a aba de um banco (RN-BANCO-001).
 * Com `routineTarget`, é a aba de uma rotina (RN-ROTINA-005).
 * Com `database`, foi aberta a partir de outro banco do servidor da conexão (RN-ARVORE-006):
 * a sessão dela, a Estrutura e o Diagrama são desse banco.
 *
 * Com `script`, a aba de consulta é um script salvo (RN-SCRIPT-001 a 003): o título é o nome dele, e o ponto da faixa diz que o texto mudou desde a última
 * gravação. `connectionId` nulo é a aba de um script cuja conexão não existe mais (RN-SCRIPT-003): ela abre sem conexão e pede uma antes de executar. Só a
 * aba de consulta fica sem conexão; a de uma tabela sempre tem a dela.
 *
 * `resultPlace` é o lugar do resultado da aba de consulta (RN-ABAS-011 e 016): no painel, abaixo do editor (o padrão, também sem o campo), numa aba própria
 * logo depois dela, ou numa janela própria. É da aba: vai com ela para outra janela e volta com ela na próxima entrada. A aba de tabela não o tem. Quem o lê
 * é `placeOf` (`result-place.ts`), que diz também o que vale enquanto a janela do resultado não existe.
 */
export type QueryTab = {
  id: string;
  title: string;
  connectionId: string | null;
  database?: string;
  sessionId: string | null;
  sql: string;
  table?: TableTarget;
  schemaTarget?: SchemaTarget;
  databaseTarget?: DatabaseTarget;
  routineTarget?: RoutineTarget;
  script?: ScriptRef;
  resultPlace?: ResultPlace;
  execution?: ExecutionTarget;
};

/**
 * RN-VAR-029: a aba de execução de um script salvo, aberta pelo "Executar com valores…" do navegador: uma aba de consulta sem editor, com o texto do script como
 * foi lido do cofre (`sql`). `values`: os valores da última execução, pelo nome da variável; nulos antes da primeira e depois do bloqueio por inatividade, e
 * "Executar de novo" então abre o diálogo. `pending`: o pedido que a aba atende quando monta (com os valores, executa; sem eles, abre o diálogo); `fresh` diz
 * que a aba nasceu dele, e cancelar o diálogo a fecha. O pedido não vai para outra janela, nem a aba volta na próxima entrada.
 */
export type ExecutionValues = Record<string, RunValueEntry>;

export type ExecutionTarget = {
  scriptId: string;
  name: string;
  generic: boolean;
  values: ExecutionValues | null;
  ranAt: number | null;
  pending: { values: ExecutionValues | null; fresh: boolean } | null;
};

/** RN-ABAS-011: os três lugares do resultado da aba de consulta. */
export const resultPlaces = ["panel", "tab", "window"] as const;

export type ResultPlace = (typeof resultPlaces)[number];

/** A aba de uma tabela: sempre tem a conexão dela (só a aba de consulta de um script fica sem conexão, RN-SCRIPT-003). */
export type TableTab = QueryTab & { table: TableTarget; connectionId: string };

export function isTableTab(tab: QueryTab): tab is TableTab {
  return tab.table !== undefined && tab.connectionId !== null;
}

/** A aba de um esquema (RN-ESQUEMA-001): sempre tem a conexão dela. */
export type SchemaTab = QueryTab & { schemaTarget: SchemaTarget; connectionId: string };

export function isSchemaTab(tab: QueryTab): tab is SchemaTab {
  return tab.schemaTarget !== undefined && tab.connectionId !== null;
}

/** A aba de um banco (RN-BANCO-001): sempre tem a conexão dela. */
export type DatabaseTab = QueryTab & { databaseTarget: DatabaseTarget; connectionId: string };

export function isDatabaseTab(tab: QueryTab): tab is DatabaseTab {
  return tab.databaseTarget !== undefined && tab.connectionId !== null;
}

/** A aba de uma rotina (RN-ROTINA-005): sempre tem a conexão dela. */
export type RoutineTab = QueryTab & { routineTarget: RoutineTarget; connectionId: string };

export function isRoutineTab(tab: QueryTab): tab is RoutineTab {
  return tab.routineTarget !== undefined && tab.connectionId !== null;
}

/**
 * RN-ROTINA-005: a mesma rotina, para a que já está aberta vir à frente em vez de abrir outra. Entre sobrecargas vale a assinatura, que continua a mesma quando a
 * rotina é recriada; sem ela, o identificador.
 */
export function isSameRoutine(a: RoutineTarget, b: RoutineTarget): boolean {
  return a.schema === b.schema && a.name === b.name && a.kind === b.kind && (a.signature !== null && b.signature !== null ? a.signature === b.signature : a.identifier === b.identifier);
}

/**
 * A definição única de "conectada", para o ponto e o "Desconectar" do navegador e para a barra de
 * status: a conexão tem sessão aberta na API, seja a da árvore, seja a de alguma aba (RN-SESSAO-001).
 * Com a árvore fechada e uma aba que já executou, ainda há sessão para desconectar.
 */
export function isConnected(connectionId: string | null, tabs: readonly QueryTab[], treeSessionOpen: boolean): boolean {
  return treeSessionOpen || tabs.some((tab) => tab.connectionId === connectionId && tab.sessionId !== null);
}

/**
 * As conexões conectadas (`isConnected`), na ordem recebida: a conta e o filtro "Só as conectadas" do navegador (RN-NAV-013), a lista da troca da conexão
 * da aba, que as põe primeiro (RN-ARVORE-008), e o script genérico, que abre na única que houver (RN-SCRIPT-005). `treeSessionOpen` diz se a árvore abriu a
 * sessão da conexão (a consulta da sessão tem dado). `notConnected` são as que a verificação periódica achou sem sessão na API (`notConnectedIds`, o "Sem
 * sessão aberta" da RN-VERIF-003): a sessão da árvore em cache e a das abas ainda estão lá, mas morreram, e elas só voltam a contar quando uma sessão nova
 * abre (a próxima ação na árvore ou na aba).
 */
export function connectedConnectionIds(connectionIds: readonly string[], tabs: readonly QueryTab[], treeSessionOpen: (connectionId: string) => boolean, notConnected: ReadonlySet<string>): string[] {
  return connectionIds.filter((connectionId) => !notConnected.has(connectionId) && isConnected(connectionId, tabs, treeSessionOpen(connectionId)));
}

/** O que a área de trabalho guarda e que aponta para conexões: as abas e os nós abertos da árvore. */
export type WorkbenchSnapshot = { tabs: QueryTab[]; activeTabId: string | null; expanded: ReadonlySet<string> };

/**
 * A aba ativa depois de algumas saírem: a mesma, se ainda existe; senão a primeira que resta à
 * direita de onde ela estava, e, sem nenhuma à direita, a última que resta à esquerda.
 */
export function nextActiveTab(tabs: QueryTab[], activeTabId: string | null, remaining: QueryTab[]): string | null {
  if (activeTabId === null || remaining.some((tab) => tab.id === activeTabId)) return activeTabId;

  const position = tabs.findIndex((tab) => tab.id === activeTabId);
  const stay = new Set(remaining.map((tab) => tab.id));
  const right = tabs.slice(position + 1).find((tab) => stay.has(tab.id));
  const left = tabs.slice(0, position).findLast((tab) => stay.has(tab.id));
  return (right ?? left)?.id ?? null;
}

/**
 * O que sobra da área de trabalho quando uma conexão some da lista (excluída na tela de Conexões,
 * ou por qualquer outro caminho): a API já encerrou as sessões dela (RN-CONN-014), então as abas,
 * com a sessão morta, e os nós abertos da árvore dela não servem mais. `null` quando não há o que
 * podar, e também enquanto a lista não chegou (`existing` nulo): ainda não se sabe o que sumiu.
 */
export function pruneWorkbench(snapshot: WorkbenchSnapshot, existing: ReadonlySet<string> | null): WorkbenchSnapshot | null {
  if (existing === null) return null;

  // A aba sem conexão (o script cuja conexão sumiu, RN-SCRIPT-003) não aponta para conexão nenhuma, e fica.
  const tabs = snapshot.tabs.filter((tab) => tab.connectionId === null || existing.has(tab.connectionId));
  // Os nós abertos guardam só caminhos de conexão, nunca de pasta (`setNodeOpen` só recebe esses).
  const expanded = [...snapshot.expanded].filter((key) => {
    const path = parseNavKey(key);
    return path.type === "folder" || existing.has(path.connectionId);
  });
  if (tabs.length === snapshot.tabs.length && expanded.length === snapshot.expanded.size) return null;

  return { tabs, activeTabId: nextActiveTab(snapshot.tabs, snapshot.activeTabId, tabs), expanded: new Set(expanded) };
}

/**
 * As famílias de consulta que são de UMA conexão, com o id dela na posição 1 da chave: a sessão da árvore, os níveis da árvore, a
 * estrutura de cada tabela (`["table-structure", conexão, esquema, tabela, nível]`) e os metadados de plugins ligados à conexão.
 */
export const connectionOwnedFamilies = [
  "database-session",
  "tree",
  "table-structure",
  "plugin-table-enrichment",
  "internal-table-description",
  "plugin-boolean-detection",
] as const;

/** Famílias derivadas da conexão cujas entradas sem observador ativo podem ser descartadas ao desconectar sem reabrir sessão em abas abertas. */
const inactiveOnDisconnectFamilies = [
  "table-structure",
  "plugin-table-enrichment",
  "internal-table-description",
  "plugin-boolean-detection",
] as const;

/** Uma consulta de uma dessas famílias: de quem a conexão sumiu da lista? */
export function ownedByMissingConnection(queryKey: readonly unknown[], existing: ReadonlySet<string>): boolean {
  return !existing.has(String(queryKey[1]));
}

/**
 * A conexão saiu da lista (excluída, ou de qualquer outro jeito): a API já encerrou as sessões dela (RN-CONN-014), e o que a tela
 * guardava em cache dela não aponta para mais nada. Quem chama já tirou os nós abertos e as abas dela, para
 * nenhuma consulta removida ser refeita na hora.
 */
export function forgetMissingConnections(queryClient: QueryClient, existing: ReadonlySet<string>): void {
  const predicate = (query: { queryKey: readonly unknown[] }) => ownedByMissingConnection(query.queryKey, existing);
  for (const family of connectionOwnedFamilies) queryClient.removeQueries({ queryKey: [family], predicate });
}

/**
 * Limpa do cache tudo o que uma conexão desconectada não precisa segurar em memória: a sessão e a árvore inteiras, e todas as
 * consultas inativas (sem aba aberta observando) da Estrutura e dos plugins — evitando reabrir sessão em vistas abertas desconectadas.
 */
export function purgeDisconnectedCaches(queryClient: QueryClient, connectionId: string): void {
  queryClient.removeQueries({ queryKey: ["database-session", connectionId] });
  queryClient.removeQueries({ queryKey: ["tree", connectionId] });
  evictSharedCatalogForConnection(queryClient, connectionId);
  for (const family of inactiveOnDisconnectFamilies) {
    queryClient.removeQueries({
      queryKey: [family, connectionId],
      predicate: (query) => query.getObserversCount() === 0,
    });
  }
  // RN-REPL-006: os replicates são também da árvore, que recomeça ao conectar de novo. O grupo aberto ainda observa a consulta dele nesta hora: ela volta ao começo, em
  // vez de sair do cache, para ninguém buscar (e abrir outra sessão) antes de a pessoa conectar.
  const replicates = queryClient.getQueryCache().findAll({ queryKey: ["table-structure", connectionId], predicate: (query) => replicatesOfKey(query.queryKey) !== null });
  for (const query of replicates) query.reset();
}
