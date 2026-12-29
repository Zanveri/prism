import type { Engine } from "@/components/ui/engine-tag";
import { locale } from "@/lib/i18n";

import { fold } from "./navigator-search";
import { replicatesCopy as copy } from "./replicates.copy";
import type { Replicate, ReplicateParticipant, ReplicatesInfo } from "./replicates.schema";

/** RN-REPL-001: só o Informix tem replicates (Enterprise Replication). */
export function supportsReplicates(engine: Engine | undefined): boolean {
  return engine === 3;
}

/** O nome do banco para comparar: o Informix o guarda em minúsculas, e o de uma conexão pode vir com o servidor (`loja@matriz`). */
const databaseName = (name: string) => name.split("@")[0]!.trim().toLowerCase();

export const isSameDatabase = (left: string | null, right: string): boolean => left !== null && databaseName(left) === databaseName(right);

/** O catálogo do servidor tem também os replicates entre outros servidores, que podem ter um banco e uma tabela de mesmo nome. Sem o nome deste servidor, não há como separá-los. */
const isLocal = ({ server }: Pick<ReplicatesInfo, "server">, participant: ReplicateParticipant) => server === null || participant.server === server;

/** RN-REPL-005: os replicates que têm um participante no banco, neste servidor. */
export function replicatesOfDatabase(info: Pick<ReplicatesInfo, "server" | "replicates">, database: string): Replicate[] {
  return info.replicates.filter((replicate) => replicate.participants.some((participant) => isLocal(info, participant) && isSameDatabase(participant.database, database)));
}

/** RN-REPL-008: os replicates de uma tabela: este servidor, o banco, o dono e o nome dela no mesmo participante. */
export function replicatesOfTable(info: Pick<ReplicatesInfo, "server" | "replicates">, table: { database: string; schema: string; name: string }): Replicate[] {
  return info.replicates.filter((replicate) => replicate.participants.some((participant) => isLocal(info, participant) && isSameDatabase(participant.database, table.database) && participant.owner === table.schema && participant.table === table.name));
}

/** O que está em `texts`, na ordem e sem repetir, numa linha. */
const joined = (texts: readonly (string | null)[]) => [...new Set(texts.filter((text): text is string => text !== null))].join(", ");

export const serversText = (replicate: Replicate): string => joined(replicate.participants.map((participant) => participant.server));

/** As tabelas dos participantes, com o dono: quase sempre a mesma em todos os servidores. */
export const tablesText = (replicate: Replicate): string => joined(replicate.participants.map((participant) => tableText(participant)));

export const tableText = ({ owner, table }: { owner: string | null; table: string | null }): string | null => (table === null ? null : owner === null ? table : `${owner}.${table}`);

/** RN-REPL-007: o filtro da vista, pelo nome, a tabela, o servidor e o estado, sem diferenciar a caixa nem os acentos. */
export function filterReplicates(replicates: readonly Replicate[], text: string): readonly Replicate[] {
  const needle = fold(text.trim());
  if (needle === "") return replicates;
  return replicates.filter((replicate) => [replicate.name, tablesText(replicate), serversText(replicate), stateText(replicate.state)].some((value) => fold(value).includes(needle)));
}

/** A palavra de um código, ou o código como veio: um valor que não está na lista não ganha um significado inventado. */
function wordOf(words: Readonly<Record<string, string>>, code: string | null): string {
  if (code === null) return copy.unknown;
  return Object.hasOwn(words, code) ? words[code]! : code;
}

export const stateText = (state: string | null): string => wordOf(copy.states, state);

/** RN-REPL-005: o que não é ativo, inclusive o que o banco não disse, chama a atenção. */
export const isReplicateActive = (state: string | null): boolean => state === "Active";

export const scopeText = (scope: string | null): string => wordOf(copy.scopes, scope);

export const modeText = (mode: string | null): string => wordOf(copy.modes, mode);

export function kindText(replicate: Pick<Replicate, "master" | "shadowOf">): string {
  if (replicate.shadowOf !== null) return copy.kinds.shadow(replicate.shadowOf);
  return replicate.master ? copy.kinds.master : copy.kinds.common;
}

/** A regra de conflito, com a segunda (a que decide quando a primeira empata) e o nome da rotina, quando é uma rotina que decide. */
export function conflictText({ conflictRule, secondaryConflictRule, storedProcedure }: Pick<Replicate, "conflictRule" | "secondaryConflictRule" | "storedProcedure">): string {
  const ruleText = (rule: string | null) => (rule === "S" ? copy.conflictRoutine(storedProcedure) : wordOf(copy.conflicts, rule));

  return secondaryConflictRule === null ? ruleText(conflictRule) : copy.conflictWithSecond(ruleText(conflictRule), ruleText(secondaryConflictRule));
}

const clock = (hours: number | null, minutes: number | null) => `${String(hours ?? 0).padStart(2, "0")}:${String(minutes ?? 0).padStart(2, "0")}`;

/**
 * De quanto em quanto tempo o replicate envia: na hora (`C`), de tanto em tanto (`I`), numa hora do dia (`T`), num dia da semana (`W`, de 1, segunda-feira, a 7,
 * domingo) ou num dia do mês (`M`). O que não cabe em nenhuma delas aparece como o código que veio.
 */
export function frequencyText({ type, days, hours, minutes }: Replicate["frequency"]): string {
  const words = copy.frequency;

  switch (type) {
    case "C":
      return words.immediate;
    case "I": {
      const parts = [...(days ? [words.days(days)] : []), ...(hours ? [words.hours(hours)] : []), ...(minutes ? [words.minutes(minutes)] : [])];
      if (parts.length === 0) return type;
      return words.every(parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")}${words.and}${parts.at(-1)}`);
    }
    case "T":
      return words.daily(clock(hours, minutes));
    case "W": {
      const weekday = words.weekdays[(days ?? 0) - 1];
      return weekday === undefined ? type : words.weekly(weekday, clock(hours, minutes));
    }
    case "M":
      return days ? words.monthly(days, clock(hours, minutes)) : type;
    default:
      return type ?? copy.unknown;
  }
}

/** A data que o Informix guarda (`aaaa-mm-dd hh:mm:ss`), no jeito do idioma e sem converter: é a do relógio do servidor. */
export function dateText(value: string | null): string {
  if (value === null) return copy.unknown;
  const date = new Date(value.replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "medium" }).format(date);
}
