import { afterEach, describe, expect, it } from "vitest";

import type { QueryColumn } from "./query.schema";
import type { EditTarget } from "./record-edits.schema";
import {
  forgetAllVirtualKeys,
  rememberedVirtualKeysFor,
  rememberVirtualKey,
  virtualKeyConfigurableTable,
  virtualKeyHeadersOf,
  virtualKeyNeededFor,
} from "./virtual-key";

const cols: QueryColumn[] = [
  { name: "salesforce_eventid", type: "bigint", kind: "number" },
  { name: "salesforce_event", type: "text", kind: "text" },
  { name: "payload", type: "jsonb", kind: "text" },
];

const targetWithoutPk: EditTarget = {
  tables: [{ schema: "public", name: "events", key: [], editable: false, reason: 'A tabela "events" não tem chave primária nem índice único sem nulos.', virtualKey: false, virtualKeyCandidates: [0, 1, 2] }],
  columns: [
    { table: 0, baseColumn: "salesforce_eventid", editable: false, reason: "no pk", nullable: true, generated: null, comment: null },
    { table: 0, baseColumn: "salesforce_event", editable: false, reason: "no pk", nullable: true, generated: null, comment: null },
    { table: 0, baseColumn: "payload", editable: false, reason: "no pk", nullable: true, generated: null, comment: null },
  ],
  rowOperations: false,
  oneAtATime: false,
};

const targetWithVirtualKey: EditTarget = {
  tables: [{ schema: "public", name: "events", key: [0, 1, 2], editable: true, reason: null, virtualKey: true, virtualKeyCandidates: [0, 1, 2] }],
  columns: [
    { table: 0, baseColumn: "salesforce_eventid", editable: true, reason: null, nullable: true, generated: null, comment: null },
    { table: 0, baseColumn: "salesforce_event", editable: true, reason: null, nullable: true, generated: null, comment: null },
    { table: 0, baseColumn: "payload", editable: true, reason: null, nullable: true, generated: null, comment: null },
  ],
  rowOperations: true,
  oneAtATime: false,
};

afterEach(() => forgetAllVirtualKeys());

describe("virtual-key", () => {
  it("identifica quando uma tabela sem PK precisa de chave virtual", () => {
    expect(virtualKeyNeededFor(targetWithoutPk, 1)).toBe(0);
    expect(virtualKeyNeededFor(targetWithVirtualKey, 1)).toBeNull();
    expect(virtualKeyConfigurableTable(targetWithoutPk)).toBe(0);
    expect(virtualKeyConfigurableTable(targetWithVirtualKey)).toBe(0);
  });

  it("lembra colunas da chave virtual por conexão, banco, esquema e tabela", () => {
    rememberVirtualKey("conn-1", "app", "public", "events", ["salesforce_eventid", "salesforce_event"]);

    expect(rememberedVirtualKeysFor(targetWithoutPk, "conn-1", "app")).toEqual([{ table: 0, columns: [0, 1] }]);
    expect(rememberedVirtualKeysFor(targetWithoutPk, "conn-2", "app")).toBeNull();
  });

  it("gera tooltip de chave primária virtual para os cabeçalhos das colunas da chave", () => {
    expect(virtualKeyHeadersOf(targetWithoutPk, cols)).toBeNull();
    const headers = virtualKeyHeadersOf(targetWithVirtualKey, cols);
    expect(headers).toEqual([
      "Chave única: CHAVE PRIMÁRIA VIRTUAL salesforce_eventid,salesforce_event,payload",
      "Chave única: CHAVE PRIMÁRIA VIRTUAL salesforce_eventid,salesforce_event,payload",
      "Chave única: CHAVE PRIMÁRIA VIRTUAL salesforce_eventid,salesforce_event,payload",
    ]);
  });
});
