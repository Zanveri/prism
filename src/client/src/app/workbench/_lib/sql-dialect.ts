import { MariaSQL, MSSQL, MySQL, PLSQL, PostgreSQL, SQLDialect, SQLite, StandardSQL } from "@codemirror/lang-sql";

import type { Engine } from "@/components/ui/engine-tag";

/*
 * Os bancos que a biblioteca não traz, com as palavras-chave do SQL padrão e só o que muda na leitura do texto, do nome e do comentário (RN-SQL-002). Uma constante para
 * cada um: o editor compara o dialeto pela identidade.
 */
const sqliteDialect = SQLDialect.define({ ...SQLite.spec, identifierQuotes: "`\"[" });
const firebirdDialect = SQLDialect.define({ plsqlQuotingMechanism: true });
const duckDbDialect = SQLDialect.define({ doubleDollarQuotedStrings: true });
const clickHouseDialect = SQLDialect.define({ backslashEscapes: true, hashComments: true, slashComments: true, doubleDollarQuotedStrings: true, identifierQuotes: "\"`" });
const bigQueryDialect = SQLDialect.define({ backslashEscapes: true, hashComments: true, doubleQuotedStrings: true, identifierQuotes: "`" });
const databricksDialect = SQLDialect.define({ backslashEscapes: true, doubleQuotedStrings: true, identifierQuotes: "`" });

/**
 * Dialeto do CodeMirror para o banco da aba: realce de sintaxe, comentários (`#` no MySQL/MariaDB),
 * identificadores delimitados (crase no MySQL/MariaDB/SQLite) e palavras-chave nativas.
 */
export function sqlDialectOf(engine: Engine | undefined): SQLDialect {
  switch (engine) {
    case 1:
      return PostgreSQL;
    case 4:
      return sqliteDialect;
    case 5:
      return MySQL;
    case 6:
      return MariaSQL;
    case 7:
      return MSSQL;
    case 8:
      return PLSQL;
    case 9:
      return firebirdDialect;
    case 10:
      return duckDbDialect;
    case 11:
      return clickHouseDialect;
    case 12:
      return bigQueryDialect;
    case 13:
      return databricksDialect;
    default:
      return StandardSQL;
  }
}
