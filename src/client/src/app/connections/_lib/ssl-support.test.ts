import { describe, expect, it } from "vitest";

import { engineOptions } from "./connections.schema";
import { sslModeOptionsOf, sslSupportOf } from "./ssl-support";

describe("o que a aba SSL oferece a cada banco (RN-REDE-009)", () => {
  it("só os bancos de arquivo e os que o Prism ainda não conecta ficam sem a aba", () => {
    const withoutTab = engineOptions.filter((option) => sslSupportOf(option.value) === null).map((option) => option.label);

    expect(withoutTab).toEqual(["SQLite", "DuckDB", "Google BigQuery", "Databricks"]);
  });

  it("o Oracle não negocia: sem allow nem prefer, com os certificados e o aviso da porta", () => {
    const support = sslSupportOf(8)!;

    expect(support.modes).toEqual(["", "disable", "require", "verify-ca", "verify-full"]);
    expect(support.certificates).toBe(true);
    expect(support.notice).toContain("2484");
  });

  it("o Firebird cifra sem conferir o servidor: sem verify-* e sem certificados", () => {
    const support = sslSupportOf(9)!;

    expect(support.modes).toEqual(["", "disable", "prefer", "require"]);
    expect(support.certificates).toBe(false);
    expect(support.notice).toContain("WireCrypt");
  });

  it("os outros têm os seis modos e o padrão do driver", () => {
    for (const engine of [1, 2, 3, 5, 6, 7, 11] as const) expect(sslSupportOf(engine)!.modes).toHaveLength(7);
  });

  it("o modo gravado que o banco não aceita aparece na lista, para ser trocado", () => {
    const oracle = sslSupportOf(8)!;

    expect(sslModeOptionsOf(oracle, "prefer").map((option) => option.value)).toEqual(["", "disable", "require", "verify-ca", "verify-full", "prefer"]);
    expect(sslModeOptionsOf(oracle, "require")).toHaveLength(5);
  });
});
