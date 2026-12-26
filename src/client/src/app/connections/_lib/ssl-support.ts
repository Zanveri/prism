import type { Engine } from "@/components/ui/engine-tag";

import { connectionsCopy } from "./connections.copy";
import type { SslMode } from "./connections.schema";

const copy = connectionsCopy.form.ssl;

/** O que a aba SSL oferece a um banco: os modos, os campos de certificado e o que a pessoa precisa saber antes de escolher. */
export type SslSupport = {
  modes: readonly SslMode[];
  certificates: boolean;
  notice: string;
};

const everyMode: readonly SslMode[] = ["", "disable", "allow", "prefer", "require", "verify-ca", "verify-full"];

/**
 * RN-REDE-009: cada banco só mostra o que o driver dele cumpre, como a API confere (`SslRules`). `null` é o banco sem aba SSL: os de arquivo
 * (SQLite e DuckDB) e os que o Prism ainda não conecta (BigQuery e Databricks).
 */
export function sslSupportOf(engine: Engine | null): SslSupport | null {
  switch (engine) {
    case 4:
    case 10:
    case 12:
    case 13:
      return null;
    case 8:
      return { modes: ["", "disable", "require", "verify-ca", "verify-full"], certificates: true, notice: copy.noticeOracle };
    case 9:
      return { modes: ["", "disable", "prefer", "require"], certificates: false, notice: copy.noticeFirebird };
    default:
      return { modes: everyMode, certificates: true, notice: copy.notice };
  }
}

/** As opções do modo. O modo gravado que o banco não aceita continua na lista: é ele que a recusa da API manda trocar. */
export function sslModeOptionsOf(support: SslSupport, current: SslMode): { value: SslMode; label: string }[] {
  const modes = support.modes.includes(current) ? support.modes : [...support.modes, current];
  return modes.map((mode) => ({ value: mode, label: mode === "" ? copy.sslModeDefault : mode }));
}
