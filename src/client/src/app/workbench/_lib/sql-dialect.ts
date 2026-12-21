import { MariaSQL, MSSQL, MySQL, PLSQL, PostgreSQL, SQLite, StandardSQL, type SQLDialect } from "@codemirror/lang-sql";

import type { Engine } from "@/components/ui/engine-tag";

/**
 * Dialeto do CodeMirror para o banco da aba: realce de sintaxe, comentários (`#` no MySQL/MariaDB),
 * identificadores delimitados (crase no MySQL/MariaDB/SQLite) e palavras-chave nativas.
 */
export function sqlDialectOf(engine: Engine | undefined): SQLDialect {
  switch (engine) {
    case 1:
      return PostgreSQL;
    case 4:
      return SQLite;
    case 5:
      return MySQL;
    case 6:
      return MariaSQL;
    case 7:
      return MSSQL;
    case 8:
      return PLSQL;
    default:
      return StandardSQL;
  }
}
