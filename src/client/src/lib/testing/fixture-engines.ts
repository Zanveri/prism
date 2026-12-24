import type { Engine } from "@/components/ui/engine-tag";

const engines: Readonly<Record<string, Engine>> = {
  postgresql: 1,
  db2: 2,
  informix: 3,
  sqlite: 4,
  mysql: 5,
  mariadb: 6,
  sqlserver: 7,
  oracle: 8,
  firebird: 9,
  duckdb: 10,
  clickhouse: 11,
  bigquery: 12,
  databricks: 13,
};

/** O banco que uma fixture de `src/test-fixtures` diz pelo nome. O nome que não está aqui é um erro: sem o banco, o leitor do SQL leria o caso como PostgreSQL. Só para testes. */
export function fixtureEngine(name: string): Engine {
  const engine = engines[name];
  if (engine === undefined) throw new Error(`A fixture tem um banco desconhecido: ${name}.`);
  return engine;
}
