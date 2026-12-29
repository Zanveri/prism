using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Clients.Routines;
using Prism.Infrastructure.Databases.Models;
using System.Data;
using System.Data.Common;
using System.Globalization;
using System.Reflection;
using System.Runtime.Loader;
using ILogger = Serilog.ILogger;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// Conexão ADO.NET para os motores com driver gerenciado sob demanda (SQLite, MySQL, MariaDB, SQL Server, Oracle, Firebird, DuckDB,
/// ClickHouse, BigQuery e Databricks). Carrega o tipo de <see cref="DbConnection"/> do assembly ativado pelo gerenciador de drivers,
/// traduz marcadores posicionais (`?`) para a sintaxe de parâmetro exigida pelo driver e expõe o catálogo de cada banco.
/// </summary>
internal sealed class ManagedEngineDatabaseConnection(EDatabaseEngine engine, ConnectionSettings settings, ILogger logger) : AdoDatabaseConnection(logger)
{
    protected override int CommandTimeoutSeconds => settings.CommandTimeoutSeconds;

    private int ConnectTimeoutSeconds => Math.Clamp(settings.ConnectTimeoutSeconds, ConnectionTimeoutDefaults.ConnectMinSeconds, ConnectionTimeoutDefaults.ConnectMaxSeconds);

    protected override EDatabaseEngine Engine => engine;

    protected override ESqlDialect QueryDialect => ReadOnlySql.DialectOf(engine);

    /// <summary>
    /// RN-PROT-006: a transação só de leitura do banco. A do MariaDB vale para toda leitura, como a do MySQL. A do DuckDB só entra no comando que só pode ler: ela
    /// recusa também o plano de um `DELETE`, que a conexão comum pede. O SQLite tem o modo da sessão, o Firebird, a transação do driver, e o ClickHouse, o ajuste do
    /// comando. O SQL Server, o Oracle, o BigQuery e o Databricks não têm nenhuma, e ficam com a recusa pelo texto.
    /// </summary>
    protected override string? BeginReadOnlySql => engine switch
    {
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => "START TRANSACTION READ ONLY",
        EDatabaseEngine.DuckDb when ReadOnlyCommand => "BEGIN TRANSACTION READ ONLY",
        _ => null
    };

    protected override string? SessionModeSql(bool readOnly)
        => engine switch
        {
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => readOnly ? "SET SESSION TRANSACTION READ ONLY" : "SET SESSION TRANSACTION READ WRITE",
            EDatabaseEngine.Sqlite => readOnly ? "PRAGMA query_only = 1" : "PRAGMA query_only = 0",
            _ => null
        };

    /// <summary>O driver do Firebird abre a transação pela própria opção dele; o tipo só existe no driver baixado, e por isso vem por reflexão.</summary>
    protected override async Task<DbTransaction?> BeginReadOnlyTransactionAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (engine != EDatabaseEngine.Firebird)
            return null;

        var driver = connection.GetType();
        var optionsType = driver.Assembly.GetType($"{driver.Namespace}.FbTransactionOptions", throwOnError: true)!;
        var behavior = optionsType.GetProperty("TransactionBehavior")!;
        var options = Activator.CreateInstance(optionsType)!;
        behavior.SetValue(options, Enum.Parse(Nullable.GetUnderlyingType(behavior.PropertyType) ?? behavior.PropertyType, "Read, ReadCommitted, RecVersion, Wait"));

        var begun = (Task)driver.GetMethod("BeginTransactionAsync", [optionsType, typeof(CancellationToken)])!.Invoke(connection, [options, cancellationToken])!;
        await begun;

        return (DbTransaction)begun.GetType().GetProperty(nameof(Task<object>.Result))!.GetValue(begun)!;
    }

    /// <summary>RN-TX-013: os motores analíticos não têm transação, e o driver deles recusa a do ADO.NET.</summary>
    protected override bool HasTransactions => engine is not (EDatabaseEngine.ClickHouse or EDatabaseEngine.BigQuery or EDatabaseEngine.Databricks);

    protected override string PingSql => engine switch
    {
        EDatabaseEngine.Oracle => "SELECT 1 FROM DUAL",
        EDatabaseEngine.Firebird => "SELECT 1 FROM RDB$DATABASE",
        _ => "SELECT 1"
    };

    protected override string LockTimeoutSql => engine switch
    {
        EDatabaseEngine.Sqlite => "PRAGMA busy_timeout = 5000",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => "SET SESSION innodb_lock_wait_timeout = 5",
        EDatabaseEngine.SqlServer => "SET LOCK_TIMEOUT 5000",
        _ => string.Empty
    };

    protected override string SchemasSql => engine switch
    {
        EDatabaseEngine.Sqlite => @"SELECT 'main' AS schema_name,
                                           0 AS is_system,
                                           (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%') AS tables,
                                           (SELECT COUNT(*) FROM sqlite_master WHERE type = 'view') AS views,
                                           0 AS routines",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT s.SCHEMA_NAME AS schema_name,
                                                                     CASE WHEN LOWER(s.SCHEMA_NAME) IN ('information_schema', 'mysql', 'performance_schema', 'sys') THEN 1 ELSE 0 END AS is_system,
                                                                     COALESCE(t.tables, 0) AS tables,
                                                                     COALESCE(t.views, 0) AS views,
                                                                     COALESCE(r.routines, 0) AS routines
                                                                FROM information_schema.SCHEMATA AS s
                                                                LEFT JOIN (SELECT TABLE_SCHEMA,
                                                                                  SUM(CASE WHEN TABLE_TYPE = 'BASE TABLE' THEN 1 ELSE 0 END) AS tables,
                                                                                  SUM(CASE WHEN TABLE_TYPE = 'VIEW' THEN 1 ELSE 0 END) AS views
                                                                             FROM information_schema.TABLES
                                                                            GROUP BY TABLE_SCHEMA) AS t ON t.TABLE_SCHEMA = s.SCHEMA_NAME
                                                                LEFT JOIN (SELECT ROUTINE_SCHEMA, COUNT(*) AS routines
                                                                             FROM information_schema.ROUTINES
                                                                            WHERE ROUTINE_TYPE <> 'PACKAGE BODY'
                                                                            GROUP BY ROUTINE_SCHEMA) AS r ON r.ROUTINE_SCHEMA = s.SCHEMA_NAME
                                                               ORDER BY is_system, s.SCHEMA_NAME",
        EDatabaseEngine.SqlServer => $@"SELECT s.name AS schema_name,
                                              CASE WHEN s.name IN ('sys', 'INFORMATION_SCHEMA', 'guest') OR s.name LIKE 'db[_]%' THEN 1 ELSE 0 END AS is_system,
                                              COALESCE(SUM(CASE WHEN o.type = 'U' THEN 1 ELSE 0 END), 0) AS tables,
                                              COALESCE(SUM(CASE WHEN o.type = 'V' THEN 1 ELSE 0 END), 0) AS views,
                                              COALESCE(SUM(CASE WHEN o.type IN ({SqlServerRoutines.ProcedureTypes}, {SqlServerRoutines.FunctionTypes}) THEN 1 ELSE 0 END), 0) AS routines
                                         FROM sys.schemas AS s
                                         LEFT JOIN sys.objects AS o ON o.schema_id = s.schema_id AND o.type IN ('U', 'V', {SqlServerRoutines.ProcedureTypes}, {SqlServerRoutines.FunctionTypes})
                                        GROUP BY s.name
                                        ORDER BY is_system, s.name",
        EDatabaseEngine.Oracle => @"SELECT u.USERNAME AS schema_name,
                                           CASE WHEN u.ORACLE_MAINTAINED = 'Y' THEN 1 ELSE 0 END AS is_system,
                                           COALESCE(t.tables, 0) AS tables,
                                           COALESCE(v.views, 0) AS views,
                                           COALESCE(r.routines, 0) AS routines
                                      FROM ALL_USERS u
                                      LEFT JOIN (SELECT OWNER, COUNT(*) AS tables FROM ALL_TABLES GROUP BY OWNER) t ON t.OWNER = u.USERNAME
                                      LEFT JOIN (SELECT OWNER, COUNT(*) AS views FROM ALL_VIEWS GROUP BY OWNER) v ON v.OWNER = u.USERNAME
                                      LEFT JOIN (SELECT OWNER, COUNT(*) AS routines FROM ALL_OBJECTS WHERE OBJECT_TYPE IN ('PROCEDURE', 'FUNCTION', 'PACKAGE') GROUP BY OWNER) r ON r.OWNER = u.USERNAME
                                     ORDER BY is_system, u.USERNAME",
        EDatabaseEngine.Firebird => $@"SELECT 'PUBLIC' AS schema_name,
                                             0 AS is_system,
                                             (SELECT COUNT(*) FROM RDB$RELATIONS WHERE COALESCE(RDB$SYSTEM_FLAG, 0) = 0 AND RDB$VIEW_BLR IS NULL) AS tables,
                                             (SELECT COUNT(*) FROM RDB$RELATIONS WHERE COALESCE(RDB$SYSTEM_FLAG, 0) = 0 AND RDB$VIEW_BLR IS NOT NULL) AS views,
                                             {Firebird.CountSql} AS routines
                                        FROM RDB$DATABASE",
        EDatabaseEngine.ClickHouse => $@"SELECT d.name AS schema_name,
                                               CASE WHEN d.name IN ('system', 'information_schema', 'INFORMATION_SCHEMA') THEN 1 ELSE 0 END AS is_system,
                                               COALESCE(SUM(CASE WHEN t.engine NOT IN ('View', 'MaterializedView') AND t.name IS NOT NULL THEN 1 ELSE 0 END), 0) AS tables,
                                               COALESCE(SUM(CASE WHEN t.engine IN ('View', 'MaterializedView') THEN 1 ELSE 0 END), 0) AS views,
                                               CASE WHEN d.name = currentDatabase() THEN {ClickHouse.CountSql} ELSE 0 END AS routines
                                          FROM system.databases AS d
                                          LEFT JOIN system.tables AS t ON t.database = d.name
                                         GROUP BY d.name
                                         ORDER BY is_system, d.name",
        EDatabaseEngine.DuckDb => $@"SELECT s.schema_name AS schema_name,
                                            CASE WHEN LOWER(s.schema_name) IN ('information_schema', 'pg_catalog') THEN 1 ELSE 0 END AS is_system,
                                            CAST(COALESCE(t.tables, 0) AS BIGINT) AS tables,
                                            CAST(COALESCE(t.views, 0) AS BIGINT) AS views,
                                            CAST(COALESCE(r.routines, 0) AS BIGINT) AS routines
                                       FROM information_schema.schemata AS s
                                       LEFT JOIN (SELECT table_schema,
                                                         SUM(CASE WHEN table_type = 'BASE TABLE' THEN 1 ELSE 0 END) AS tables,
                                                         SUM(CASE WHEN table_type = 'VIEW' THEN 1 ELSE 0 END) AS views
                                                    FROM information_schema.tables
                                                   GROUP BY table_schema) AS t ON t.table_schema = s.schema_name
                                       LEFT JOIN ({DuckDbRoutines.CountSql}) AS r ON r.schema_name = s.schema_name
                                      ORDER BY is_system, s.schema_name",
        _ => @"SELECT s.schema_name AS schema_name,
                      CASE WHEN LOWER(s.schema_name) IN ('information_schema', 'pg_catalog', 'sys') THEN 1 ELSE 0 END AS is_system,
                      CAST(COALESCE(t.tables, 0) AS BIGINT) AS tables,
                      CAST(COALESCE(t.views, 0) AS BIGINT) AS views,
                      0 AS routines
                 FROM information_schema.schemata AS s
                 LEFT JOIN (SELECT table_schema,
                                   SUM(CASE WHEN table_type = 'BASE TABLE' THEN 1 ELSE 0 END) AS tables,
                                   SUM(CASE WHEN table_type = 'VIEW' THEN 1 ELSE 0 END) AS views
                              FROM information_schema.tables
                             GROUP BY table_schema) AS t ON t.table_schema = s.schema_name
                ORDER BY is_system, s.schema_name"
    };

    protected override string ColumnsSql => engine switch
    {
        // `table_info` esconde a coluna calculada; `table_xinfo` a traz com `hidden` 2 (virtual) ou 3 (guardada). A `hidden` 1 é a coluna interna de uma tabela virtual.
        EDatabaseEngine.Sqlite => $@"SELECT p.name AS column_name,
                                           COALESCE(NULLIF(p.type, ''), 'ANY') AS column_type,
                                           CASE WHEN p.""notnull"" = 0 THEN 1 ELSE 0 END AS is_nullable,
                                           CASE WHEN p.pk > 0 THEN 1 ELSE 0 END AS is_primary_key,
                                           p.cid + 1 AS column_position,
                                           p.dflt_value AS default_value,
                                           CASE WHEN p.hidden IN (2, 3) THEN '{ColumnGeneration.Always}' END AS generated
                                      FROM {SqliteTable}
                                     CROSS JOIN pragma_table_xinfo(w.table_name, d.name) AS p
                                     WHERE p.hidden <> 1
                                     ORDER BY p.cid",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => $@"SELECT COLUMN_NAME AS column_name,
                                                                      COLUMN_TYPE AS column_type,
                                                                      CASE IS_NULLABLE WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                                                                      CASE COLUMN_KEY WHEN 'PRI' THEN 1 ELSE 0 END AS is_primary_key,
                                                                      ORDINAL_POSITION AS column_position,
                                                                      COLUMN_DEFAULT AS default_value,
                                                                      CASE WHEN EXTRA LIKE '% GENERATED%' THEN '{ColumnGeneration.Always}'
                                                                           WHEN EXTRA LIKE '%auto_increment%' THEN '{ColumnGeneration.ByDefault}'
                                                                       END AS generated_by, NULLIF(COLUMN_COMMENT, '') AS column_comment,
                                                                      CASE WHEN EXTRA LIKE '%INVISIBLE%' THEN 1 ELSE 0 END AS is_hidden
                                                                 FROM information_schema.COLUMNS
                                                                WHERE TABLE_SCHEMA = ?
                                                                  AND TABLE_NAME = ?
                                                                ORDER BY ORDINAL_POSITION",
        EDatabaseEngine.SqlServer => SqlServerColumnsSql(database: null),
        // A coluna `INVISIBLE` não tem `COLUMN_ID`, e fica no fim; `USER_GENERATED` a separa das que o próprio banco cria escondidas (a de um índice de expressão).
        EDatabaseEngine.Oracle => $@"SELECT c.COLUMN_NAME AS column_name,
                                            c.DATA_TYPE AS column_type,
                                            CASE c.NULLABLE WHEN 'Y' THEN 1 ELSE 0 END AS is_nullable,
                                            CASE WHEN EXISTS (SELECT 1
                                                                FROM ALL_CONSTRAINTS cons
                                                                JOIN ALL_CONS_COLUMNS cols ON cols.OWNER = cons.OWNER AND cols.CONSTRAINT_NAME = cons.CONSTRAINT_NAME
                                                               WHERE cons.OWNER = c.OWNER AND cons.TABLE_NAME = c.TABLE_NAME AND cons.CONSTRAINT_TYPE = 'P' AND cols.COLUMN_NAME = c.COLUMN_NAME) THEN 1 ELSE 0 END AS is_primary_key,
                                            ROW_NUMBER() OVER (ORDER BY c.COLUMN_ID, c.INTERNAL_COLUMN_ID) AS column_position,
                                            c.DATA_DEFAULT AS default_value,
                                            CASE WHEN c.VIRTUAL_COLUMN = 'YES' THEN '{ColumnGeneration.Always}'
                                                 WHEN c.IDENTITY_COLUMN = 'YES' THEN (SELECT CASE i.GENERATION_TYPE WHEN 'ALWAYS' THEN '{ColumnGeneration.Always}' ELSE '{ColumnGeneration.ByDefault}' END
                                                                                        FROM ALL_TAB_IDENTITY_COLS i
                                                                                       WHERE i.OWNER = c.OWNER AND i.TABLE_NAME = c.TABLE_NAME AND i.COLUMN_NAME = c.COLUMN_NAME)
                                             END AS generated_by,
                                            (SELECT cc.COMMENTS FROM ALL_COL_COMMENTS cc WHERE cc.OWNER = c.OWNER AND cc.TABLE_NAME = c.TABLE_NAME AND cc.COLUMN_NAME = c.COLUMN_NAME) AS column_comment,
                                            CASE c.IDENTITY_COLUMN WHEN 'YES' THEN 1 ELSE 0 END AS is_identity,
                                            CASE c.HIDDEN_COLUMN WHEN 'YES' THEN 1 ELSE 0 END AS is_hidden
                                       FROM ALL_TAB_COLS c
                                      WHERE c.OWNER = ?
                                        AND c.TABLE_NAME = ?
                                        AND c.USER_GENERATED = 'YES'
                                      ORDER BY c.COLUMN_ID, c.INTERNAL_COLUMN_ID",
        // `RDB$IDENTITY_TYPE` é 0 na identidade "sempre", que só existe do Firebird 4 em diante, e 1 na "por padrão".
        EDatabaseEngine.Firebird => $@"SELECT TRIM(rf.RDB$FIELD_NAME) AS column_name,
                                              CASE f.RDB$FIELD_TYPE
                                                   WHEN 7 THEN 'SMALLINT'
                                                   WHEN 8 THEN 'INTEGER'
                                                   WHEN 10 THEN 'FLOAT'
                                                   WHEN 12 THEN 'DATE'
                                                   WHEN 13 THEN 'TIME'
                                                   WHEN 14 THEN 'CHAR(' || f.RDB$FIELD_LENGTH || ')'
                                                   WHEN 16 THEN 'BIGINT'
                                                   WHEN 23 THEN 'BOOLEAN'
                                                   WHEN 27 THEN 'DOUBLE PRECISION'
                                                   WHEN 35 THEN 'TIMESTAMP'
                                                   WHEN 37 THEN 'VARCHAR(' || f.RDB$FIELD_LENGTH || ')'
                                                   WHEN 261 THEN 'BLOB'
                                                   ELSE 'TEXT'
                                               END AS column_type,
                                              CASE WHEN COALESCE(rf.RDB$NULL_FLAG, 0) = 1 THEN 0 ELSE 1 END AS is_nullable,
                                              CASE WHEN EXISTS (SELECT 1
                                                                  FROM RDB$RELATION_CONSTRAINTS rc
                                                                  JOIN RDB$INDEX_SEGMENTS s ON s.RDB$INDEX_NAME = rc.RDB$INDEX_NAME
                                                                 WHERE rc.RDB$RELATION_NAME = rf.RDB$RELATION_NAME
                                                                   AND rc.RDB$CONSTRAINT_TYPE = 'PRIMARY KEY'
                                                                   AND s.RDB$FIELD_NAME = rf.RDB$FIELD_NAME) THEN 1 ELSE 0 END AS is_primary_key,
                                              rf.RDB$FIELD_POSITION + 1 AS column_position,
                                              COALESCE(TRIM(SUBSTRING(COALESCE(rf.RDB$DEFAULT_SOURCE, f.RDB$DEFAULT_SOURCE) FROM 8)), f.RDB$COMPUTED_SOURCE) AS default_value,
                                              TRIM(CASE WHEN f.RDB$COMPUTED_BLR IS NOT NULL THEN '{ColumnGeneration.Always}'
                                                        WHEN rf.RDB$IDENTITY_TYPE = 0 THEN '{ColumnGeneration.Always}'
                                                        WHEN rf.RDB$IDENTITY_TYPE IS NOT NULL THEN '{ColumnGeneration.ByDefault}'
                                                    END) AS generated, rf.RDB$DESCRIPTION AS comment,
                                              CASE WHEN rf.RDB$IDENTITY_TYPE IS NULL THEN 0 ELSE 1 END AS is_identity
                                         FROM RDB$RELATION_FIELDS rf
                                         JOIN RDB$FIELDS f ON f.RDB$FIELD_NAME = rf.RDB$FIELD_SOURCE
                                        WHERE 'PUBLIC' = ?
                                          AND TRIM(rf.RDB$RELATION_NAME) = ?
                                        ORDER BY rf.RDB$FIELD_POSITION",
        EDatabaseEngine.ClickHouse => $@"SELECT name AS column_name,
                                               type AS column_type,
                                               CASE WHEN type LIKE 'Nullable(%' THEN 1 ELSE 0 END AS is_nullable,
                                               is_in_primary_key AS is_primary_key,
                                               position AS column_position,
                                               NULLIF(default_expression, '') AS default_value,
                                               CASE WHEN default_kind IN ('MATERIALIZED', 'ALIAS') THEN '{ColumnGeneration.Always}' END AS generated, NULLIF(comment, '') AS comment,
                                               CASE WHEN default_kind IN ('MATERIALIZED', 'ALIAS', 'EPHEMERAL') THEN 1 ELSE 0 END AS is_hidden
                                          FROM system.columns
                                         WHERE database = ?
                                           AND table = ?
                                         ORDER BY position",
        // O DuckDB põe a expressão da coluna calculada no lugar do padrão, e nenhuma coluna do catálogo separa as duas: quem separa é o texto da tabela, que ele mesmo
        // escreve (`nome TIPO GENERATED ALWAYS AS(...)`, com o nome entre aspas só quando precisa).
        EDatabaseEngine.DuckDb => DuckDbColumnsSql("c.table_schema = ? AND c.table_name = ?"),
        _ => @"SELECT column_name AS column_name,
                      data_type AS column_type,
                      CASE is_nullable WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                      0 AS is_primary_key,
                      ordinal_position AS column_position,
                      column_default AS default_value,
                      CAST(NULL AS VARCHAR) AS generated
                 FROM information_schema.columns
                WHERE table_schema = ?
                  AND table_name = ?
                ORDER BY ordinal_position"
    };

    /// <param name="scope">De que tabela são as colunas: a condição, com os parâmetros do esquema e da tabela, nessa ordem.</param>
    private static string DuckDbColumnsSql(string scope)
        => $@"SELECT c.column_name AS column_name,
                                            c.data_type AS column_type,
                                            CASE c.is_nullable WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                                            0 AS is_primary_key,
                                            c.ordinal_position AS column_position,
                                            c.column_default AS default_value,
                                            CASE WHEN regexp_matches(t.sql, '[( ](' || regexp_escape(c.column_name) || '|' || regexp_escape('""' || replace(c.column_name, '""', '""""') || '""') || ') '
                                                                            || regexp_escape(c.data_type) || ' GENERATED ALWAYS AS[(]') THEN '{ColumnGeneration.Always}'
                                             END AS generated
                                       FROM information_schema.columns AS c
                                       LEFT JOIN duckdb_tables() AS t ON t.database_name = c.table_catalog AND t.schema_name = c.table_schema AND t.table_name = c.table_name
                                      WHERE {scope}
                                      ORDER BY c.ordinal_position";

    /// <summary>RN-EDIT-003: a tabela de um esquema do SQLite, que é um arquivo da sessão (`main`, `temp` ou o nome do `ATTACH`): o que não existe não devolve nada.</summary>
    private const string SqliteTable = @"(SELECT ? AS schema_name, ? AS table_name) AS w
                                     CROSS JOIN pragma_database_list AS d ON d.name = w.schema_name COLLATE NOCASE";

    /// <summary>O DuckDB só iguala as letras do ASCII, e o `lower` dele iguala todas.</summary>
    private static string DuckDbFold(string name)
        => $"translate({name}, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')";

    protected override string IndexesSql => engine switch
    {
        EDatabaseEngine.Sqlite => @"SELECT il.name AS index_name,
                                           il.""unique"" AS is_unique,
                                           ii.name AS column_name,
                                           'btree' AS method
                                      FROM pragma_index_list((SELECT name FROM sqlite_master WHERE 'main' = ? AND name = ?)) AS il
                                      JOIN pragma_index_info(il.name) AS ii
                                     ORDER BY il.name, ii.seqno",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT INDEX_NAME AS index_name,
                                                                     CASE NON_UNIQUE WHEN 0 THEN 1 ELSE 0 END AS is_unique,
                                                                     COLUMN_NAME AS column_name,
                                                                     LOWER(INDEX_TYPE) AS method
                                                                FROM information_schema.STATISTICS
                                                               WHERE TABLE_SCHEMA = ?
                                                                 AND TABLE_NAME = ?
                                                               ORDER BY INDEX_NAME, SEQ_IN_INDEX",
        EDatabaseEngine.SqlServer => @"SELECT i.name AS index_name,
                                              CAST(i.is_unique AS INT) AS is_unique,
                                              c.name AS column_name,
                                              LOWER(i.type_desc) AS method
                                         FROM sys.indexes AS i
                                         JOIN sys.index_columns AS ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.is_included_column = 0
                                         JOIN sys.columns AS c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
                                         JOIN sys.objects AS o ON o.object_id = i.object_id
                                         JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                        WHERE s.name = ?
                                          AND o.name = ?
                                          AND i.name IS NOT NULL
                                        ORDER BY i.name, ic.key_ordinal",
        EDatabaseEngine.Oracle => @"SELECT i.INDEX_NAME AS index_name,
                                           CASE i.UNIQUENESS WHEN 'UNIQUE' THEN 1 ELSE 0 END AS is_unique,
                                           ic.COLUMN_NAME AS column_name,
                                           LOWER(i.INDEX_TYPE) AS method
                                      FROM ALL_INDEXES i
                                      JOIN ALL_IND_COLUMNS ic ON ic.INDEX_OWNER = i.OWNER AND ic.INDEX_NAME = i.INDEX_NAME
                                     WHERE i.TABLE_OWNER = ?
                                       AND i.TABLE_NAME = ?
                                     ORDER BY i.INDEX_NAME, ic.COLUMN_POSITION",
        EDatabaseEngine.Firebird => @"SELECT TRIM(i.RDB$INDEX_NAME) AS index_name,
                                             COALESCE(i.RDB$UNIQUE_FLAG, 0) AS is_unique,
                                             TRIM(s.RDB$FIELD_NAME) AS column_name,
                                             'btree' AS method
                                        FROM RDB$INDICES i
                                        JOIN RDB$INDEX_SEGMENTS s ON s.RDB$INDEX_NAME = i.RDB$INDEX_NAME
                                       WHERE 'PUBLIC' = ?
                                         AND TRIM(i.RDB$RELATION_NAME) = ?
                                       ORDER BY i.RDB$INDEX_NAME, s.RDB$FIELD_POSITION",
        _ => "SELECT '' AS index_name, 0 AS is_unique, '' AS column_name, '' AS method WHERE 1 = 0 AND ? IS NOT NULL AND ? IS NOT NULL"
    };

    protected override string ForeignKeysSql => engine switch
    {
        EDatabaseEngine.Sqlite => @"SELECT 'fk_' || fk.id AS foreign_key_name,
                                           'main' AS referencing_schema,
                                           m.name AS referencing_table,
                                           fk.""from"" AS column_name,
                                           'main' AS referenced_schema,
                                           fk.""table"" AS referenced_table,
                                           fk.""to"" AS referenced_column,
                                           LOWER(fk.on_delete) AS on_delete,
                                           LOWER(fk.on_update) AS on_update
                                      FROM sqlite_master AS m
                                      JOIN pragma_foreign_key_list(m.name) AS fk
                                     WHERE 'main' = ?
                                       AND m.name = ?
                                     ORDER BY fk.id, fk.seq",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
                                                                     kcu.TABLE_SCHEMA AS referencing_schema,
                                                                     kcu.TABLE_NAME AS referencing_table,
                                                                     kcu.COLUMN_NAME AS column_name,
                                                                     kcu.REFERENCED_TABLE_SCHEMA AS referenced_schema,
                                                                     kcu.REFERENCED_TABLE_NAME AS referenced_table,
                                                                     kcu.REFERENCED_COLUMN_NAME AS referenced_column,
                                                                     LOWER(rc.DELETE_RULE) AS on_delete,
                                                                     LOWER(rc.UPDATE_RULE) AS on_update
                                                                FROM information_schema.KEY_COLUMN_USAGE AS kcu
                                                                JOIN information_schema.REFERENTIAL_CONSTRAINTS AS rc
                                                                  ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
                                                                 AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
                                                               WHERE kcu.TABLE_SCHEMA = ?
                                                                 AND kcu.TABLE_NAME = ?
                                                                 AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
                                                               ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION",
        _ => "SELECT '' AS foreign_key_name, '' AS referencing_schema, '' AS referencing_table, '' AS column_name, '' AS referenced_schema, '' AS referenced_table, '' AS referenced_column, NULL AS on_delete, NULL AS on_update WHERE 1 = 0 AND ? IS NOT NULL AND ? IS NOT NULL"
    };

    protected override string ReferencedBySql => engine switch
    {
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
                                                                     kcu.TABLE_SCHEMA AS referencing_schema,
                                                                     kcu.TABLE_NAME AS referencing_table,
                                                                     kcu.COLUMN_NAME AS column_name,
                                                                     kcu.REFERENCED_TABLE_SCHEMA AS referenced_schema,
                                                                     kcu.REFERENCED_TABLE_NAME AS referenced_table,
                                                                     kcu.REFERENCED_COLUMN_NAME AS referenced_column,
                                                                     LOWER(rc.DELETE_RULE) AS on_delete,
                                                                     LOWER(rc.UPDATE_RULE) AS on_update
                                                                FROM information_schema.KEY_COLUMN_USAGE AS kcu
                                                                JOIN information_schema.REFERENTIAL_CONSTRAINTS AS rc
                                                                  ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
                                                                 AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
                                                               WHERE kcu.REFERENCED_TABLE_SCHEMA = ?
                                                                 AND kcu.REFERENCED_TABLE_NAME = ?
                                                               ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION",
        _ => "SELECT '' AS foreign_key_name, '' AS referencing_schema, '' AS referencing_table, '' AS column_name, '' AS referenced_schema, '' AS referenced_table, '' AS referenced_column, NULL AS on_delete, NULL AS on_update WHERE 1 = 0 AND ? IS NOT NULL AND ? IS NOT NULL"
    };

    protected override string ChecksSql => engine switch
    {
        EDatabaseEngine.SqlServer => @"SELECT cc.name AS check_name,
                                              cc.definition AS expression
                                         FROM sys.check_constraints AS cc
                                         JOIN sys.objects AS o ON o.object_id = cc.parent_object_id
                                         JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                        WHERE s.name = ?
                                          AND o.name = ?
                                        ORDER BY cc.name",
        _ => "SELECT '' AS check_name, '' AS expression WHERE 1 = 0 AND ? IS NOT NULL AND ? IS NOT NULL"
    };

    protected override string ViewDefinitionSql => engine switch
    {
        EDatabaseEngine.Sqlite => "SELECT sql AS definition FROM sqlite_master WHERE type = 'view' AND 'main' = ? AND name = ?",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => "SELECT VIEW_DEFINITION AS definition FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?",
        EDatabaseEngine.SqlServer => @"SELECT m.definition AS definition
                                         FROM sys.sql_modules AS m
                                         JOIN sys.objects AS o ON o.object_id = m.object_id
                                         JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                        WHERE s.name = ?
                                          AND o.name = ?",
        EDatabaseEngine.Oracle => "SELECT TEXT AS definition FROM ALL_VIEWS WHERE OWNER = ? AND VIEW_NAME = ?",
        EDatabaseEngine.Firebird => "SELECT RDB$VIEW_SOURCE AS definition FROM RDB$RELATIONS WHERE 'PUBLIC' = ? AND TRIM(RDB$RELATION_NAME) = ? AND RDB$VIEW_BLR IS NOT NULL",
        EDatabaseEngine.ClickHouse => "SELECT create_table_query AS definition FROM system.tables WHERE database = ? AND name = ? AND engine IN ('View', 'MaterializedView')",
        _ => "SELECT view_definition AS definition FROM information_schema.views WHERE table_schema = ? AND table_name = ?"
    };

    protected override string DiagramColumnsSql => engine switch
    {
        EDatabaseEngine.Sqlite => @"SELECT m.name AS table_name,
                                           p.name AS column_name,
                                           COALESCE(NULLIF(p.type, ''), 'ANY') AS column_type,
                                           CASE WHEN p.""notnull"" = 0 THEN 1 ELSE 0 END AS is_nullable,
                                           CASE WHEN p.pk > 0 THEN 1 ELSE 0 END AS is_primary_key
                                      FROM sqlite_master AS m
                                      JOIN pragma_table_xinfo(m.name) AS p
                                     WHERE 'main' = ?
                                       AND m.type = 'table'
                                       AND p.hidden <> 1
                                       AND m.name NOT LIKE 'sqlite_%'
                                     ORDER BY m.name, p.cid",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT c.TABLE_NAME AS table_name,
                                                                     c.COLUMN_NAME AS column_name,
                                                                     c.COLUMN_TYPE AS column_type,
                                                                     CASE c.IS_NULLABLE WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                                                                     CASE c.COLUMN_KEY WHEN 'PRI' THEN 1 ELSE 0 END AS is_primary_key
                                                                FROM information_schema.TABLES AS t
                                                                JOIN information_schema.COLUMNS AS c ON c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME
                                                               WHERE t.TABLE_SCHEMA = ?
                                                                 AND t.TABLE_TYPE = 'BASE TABLE'
                                                               ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION",
        _ => "SELECT '' AS table_name, '' AS column_name, '' AS column_type, 1 AS is_nullable, 0 AS is_primary_key WHERE 1 = 0 AND ? IS NOT NULL"
    };

    protected override string DiagramForeignKeysSql => engine switch
    {
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
                                                                     kcu.TABLE_SCHEMA AS referencing_schema,
                                                                     kcu.TABLE_NAME AS referencing_table,
                                                                     kcu.COLUMN_NAME AS column_name,
                                                                     kcu.REFERENCED_TABLE_SCHEMA AS referenced_schema,
                                                                     kcu.REFERENCED_TABLE_NAME AS referenced_table,
                                                                     kcu.REFERENCED_COLUMN_NAME AS referenced_column,
                                                                     LOWER(rc.DELETE_RULE) AS on_delete,
                                                                     LOWER(rc.UPDATE_RULE) AS on_update
                                                                FROM information_schema.KEY_COLUMN_USAGE AS kcu
                                                                JOIN information_schema.REFERENTIAL_CONSTRAINTS AS rc
                                                                  ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
                                                                 AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
                                                               WHERE kcu.TABLE_SCHEMA = ?
                                                                 AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
                                                               ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION",
        _ => "SELECT '' AS foreign_key_name, '' AS referencing_schema, '' AS referencing_table, '' AS column_name, '' AS referenced_schema, '' AS referenced_table, '' AS referenced_column, NULL AS on_delete, NULL AS on_update WHERE 1 = 0 AND ? IS NOT NULL"
    };

    protected override string DatabasesSql => engine switch
    {
        EDatabaseEngine.Sqlite => "SELECT 'main', 1",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => "SELECT SCHEMA_NAME, CASE WHEN SCHEMA_NAME = DATABASE() THEN 1 ELSE 0 END FROM information_schema.SCHEMATA ORDER BY SCHEMA_NAME",
        EDatabaseEngine.SqlServer => "SELECT name, CASE WHEN name = DB_NAME() THEN 1 ELSE 0 END FROM sys.databases WHERE state = 0 ORDER BY name",
        EDatabaseEngine.Oracle => "SELECT SYS_CONTEXT('USERENV', 'DB_NAME'), 1 FROM DUAL",
        EDatabaseEngine.Firebird => "SELECT TRIM(MON$DATABASE_NAME), 1 FROM MON$DATABASE",
        EDatabaseEngine.DuckDb => "SELECT database_name, CASE WHEN database_name = current_database() THEN 1 ELSE 0 END FROM duckdb_databases() ORDER BY database_name",
        EDatabaseEngine.ClickHouse => "SELECT name, CASE WHEN name = currentDatabase() THEN 1 ELSE 0 END FROM system.databases ORDER BY name",
        _ => "SELECT 'default', 1"
    };

    protected override IReadOnlyList<string> PropertiesSql => [];

    protected override string? PlaceSql => engine switch
    {
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => "SELECT NULL, DATABASE()",
        EDatabaseEngine.SqlServer => "SELECT DB_NAME(), SCHEMA_NAME()",
        // O banco fica nulo: a troca de `CONTAINER` leva a um serviço que a sessão não diz qual é, e o que se lê depois dela não tem alvo.
        EDatabaseEngine.Oracle => "SELECT CAST(NULL AS VARCHAR2(1)), SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') FROM DUAL",
        EDatabaseEngine.ClickHouse => "SELECT CAST(NULL AS Nullable(String)), currentDatabase()",
        EDatabaseEngine.Databricks => "SELECT current_catalog(), current_schema()",
        _ => null
    };

    protected override (string Sql, IReadOnlyList<object> Parameters) EditRelationQuery(EditTableName table)
        => engine switch
        {
            // Como o SQLite procura o nome sem esquema: na temporária, na `main` e nos arquivos anexados, na ordem do `ATTACH`.
            EDatabaseEngine.Sqlite => ($@"SELECT t.schema,
                                                 t.name,
                                                 CASE t.type WHEN 'view' THEN 'view' ELSE 'table' END,
                                                 CAST(NULL AS INTEGER),
                                                 0
                                            FROM pragma_table_list(?) AS t
                                            JOIN pragma_database_list AS d ON d.name = t.schema
                                           WHERE t.name NOT IN ('sqlite_schema', 'sqlite_temp_schema'){(table.Schema is null ? string.Empty : " AND t.schema = ? COLLATE NOCASE")}
                                           ORDER BY CASE t.schema WHEN 'temp' THEN -1 ELSE d.seq END
                                           LIMIT 1", table.Schema is null ? [table.Name] : [table.Name, table.Schema]),
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => ($@"SELECT TABLE_SCHEMA,
                                                                           TABLE_NAME,
                                                                           CASE TABLE_TYPE WHEN 'BASE TABLE' THEN 'table' WHEN 'VIEW' THEN 'view' ELSE 'other' END,
                                                                           CAST(NULL AS SIGNED),
                                                                           0
                                                                      FROM information_schema.TABLES
                                                                     WHERE TABLE_SCHEMA = {(table.SchemaOrCurrent is null ? "DATABASE()" : "?")}
                                                                       AND TABLE_NAME = ?", table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name]),
            EDatabaseEngine.SqlServer => ($@"SELECT s.name,
                                                    o.name,
                                                    CASE o.type WHEN 'U' THEN 'table' WHEN 'V' THEN 'view' ELSE 'other' END,
                                                    CAST(NULL AS BIGINT),
                                                    0
                                               FROM {SqlServerCatalog(table.Database)}.objects AS o
                                               JOIN {SqlServerCatalog(table.Database)}.schemas AS s ON s.schema_id = o.schema_id
                                              WHERE s.name = {(table.SchemaOrCurrent is null ? "SCHEMA_NAME()" : "?")}
                                                AND o.name = ?
                                                AND o.type IN ('U', 'V')", table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name]),
            EDatabaseEngine.Oracle => ($@"SELECT OWNER,
                                                 OBJECT_NAME,
                                                 CASE OBJECT_TYPE WHEN 'TABLE' THEN 'table' WHEN 'VIEW' THEN 'view' WHEN 'MATERIALIZED VIEW' THEN 'materializedView' ELSE 'other' END,
                                                 CAST(NULL AS NUMBER(19)),
                                                 0
                                            FROM ALL_OBJECTS
                                           WHERE OWNER = {(table.SchemaOrCurrent is null ? "SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA')" : "?")}
                                             AND OBJECT_NAME = ?
                                             AND OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW')", table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name]),
            EDatabaseEngine.Firebird => (@"SELECT 'PUBLIC',
                                                  TRIM(RDB$RELATION_NAME),
                                                  CASE WHEN RDB$VIEW_BLR IS NULL THEN 'table' ELSE 'view' END,
                                                  CAST(NULL AS BIGINT),
                                                  0
                                             FROM RDB$RELATIONS
                                            WHERE COALESCE(RDB$SYSTEM_FLAG, 0) = 0
                                              AND TRIM(RDB$RELATION_NAME) = ?", [table.Name]),
            // O ClickHouse não tem transação, e a edição e a carga dependem dela para desfazer o que falha: nenhuma tabela dele se edita pela grade.
            EDatabaseEngine.ClickHouse => ($@"SELECT table_schema,
                                                     table_name,
                                                     CASE table_type WHEN 'VIEW' THEN 'view' ELSE 'other' END,
                                                     CAST(NULL AS Nullable(Int64)),
                                                     0
                                                FROM information_schema.tables
                                               WHERE table_schema = {(table.SchemaOrCurrent is null ? "currentDatabase()" : "?")}
                                                 AND table_name = ?", table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name]),
            // Como o DuckDB procura: na temporária (também a escrita com `main`), nos esquemas do caminho de busca, na ordem dele, e na `main`. Só no banco atual: o nome
            // de duas partes que o Prism escreve é dele. O caminho que passa por mais de um banco não é seguido.
            EDatabaseEngine.DuckDb => ($@"SELECT CASE t.table_catalog WHEN 'temp' THEN 'temp' ELSE t.table_schema END,
                                                 t.table_name,
                                                 CASE t.table_type WHEN 'BASE TABLE' THEN 'table' WHEN 'VIEW' THEN 'view' WHEN 'LOCAL TEMPORARY' THEN '{EditCatalogTable.Temporary}' ELSE 'other' END,
                                                 CAST(NULL AS BIGINT),
                                                 0
                                            FROM (SELECT *,
                                                         {DuckDbFold("table_schema")} AS schema_key,
                                                         table_catalog <> 'temp' AND {DuckDbFold("table_catalog")} = {DuckDbFold("current_database()")} AS is_current,
                                                         list_position(string_split({DuckDbFold("array_to_string(current_schemas(false), chr(31))")}, chr(31)), {DuckDbFold("table_schema")}) AS path_position
                                                    FROM information_schema.tables
                                                   WHERE {DuckDbFold("table_name")} = {DuckDbFold("CAST(? AS VARCHAR)")}
                                                     AND NOT (contains(current_setting('search_path'), '.') AND contains(current_setting('search_path'), ','))) AS t
                                           WHERE {(table.Schema is null
                                                     ? "t.table_catalog = 'temp' OR (t.is_current AND (t.path_position > 0 OR t.schema_key = 'main'))"
                                                     : $"(t.table_catalog = 'temp' AND {DuckDbFold("CAST(? AS VARCHAR)")} IN ('temp', 'main')) OR (t.is_current AND t.schema_key = {DuckDbFold("CAST(? AS VARCHAR)")})")}
                                           ORDER BY CASE WHEN t.table_catalog = 'temp' THEN 0 WHEN t.path_position > 0 THEN t.path_position ELSE 2147483647 END
                                           LIMIT 1", table.Schema is null ? [table.Name] : [table.Name, table.Schema, table.Schema]),
            _ => ($@"SELECT table_schema,
                            table_name,
                            CASE table_type WHEN 'BASE TABLE' THEN 'table' WHEN 'VIEW' THEN 'view' ELSE 'other' END,
                            CAST(NULL AS BIGINT),
                            0
                       FROM information_schema.tables
                      WHERE {(table.SchemaOrCurrent is null ? "1 = 1" : "table_schema = ?")}
                        AND table_name = ?", table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name])
        };

    /// <summary>
    /// RN-EDIT-026: o sinônimo do Oracle (o do esquema e, sem esquema no comando, também o público) e o do SQL Server, que pode levar a outro banco do mesmo
    /// servidor. O que passa por outro servidor (`DB_LINK`, o nome de quatro partes) não é seguido: no Oracle o link vem na linha, porque é o sinônimo do esquema
    /// que vale, e não o público de mesmo nome.
    /// </summary>
    protected override (string Sql, IReadOnlyList<object> Parameters)? SynonymQuery(EditTableName table)
        => engine switch
        {
            EDatabaseEngine.Oracle => ($@"SELECT OWNER,
                                                 SYNONYM_NAME,
                                                 TABLE_OWNER,
                                                 TABLE_NAME,
                                                 CAST(NULL AS VARCHAR2(1)),
                                                 DB_LINK
                                            FROM ALL_SYNONYMS
                                           WHERE SYNONYM_NAME = ?
                                             AND {(table.Schema is null ? $"OWNER IN ({(table.CurrentSchema is null ? "SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA')" : "?")}, 'PUBLIC')" : "OWNER = ?")}
                                           ORDER BY CASE OWNER WHEN 'PUBLIC' THEN 1 ELSE 0 END", table.SchemaOrCurrent is { } schema ? [table.Name, schema] : [table.Name]),
            EDatabaseEngine.SqlServer => ($@"SELECT s.name,
                                                    y.name,
                                                    COALESCE(PARSENAME(y.base_object_name, 2), CASE WHEN PARSENAME(y.base_object_name, 3) IS NULL THEN {(table.CurrentSchema is null ? "SCHEMA_NAME()" : "?")} ELSE 'dbo' END),
                                                    PARSENAME(y.base_object_name, 1),
                                                    PARSENAME(y.base_object_name, 3),
                                                    CAST(NULL AS NVARCHAR(1))
                                               FROM sys.synonyms AS y
                                               JOIN sys.schemas AS s ON s.schema_id = y.schema_id
                                              WHERE y.name = ?
                                                AND s.name = {(table.SchemaOrCurrent is null ? "SCHEMA_NAME()" : "?")}
                                                AND PARSENAME(y.base_object_name, 4) IS NULL", [.. table.CurrentSchema is { } current ? [current] : Array.Empty<object>(), table.Name, .. table.SchemaOrCurrent is { } schema ? [schema] : Array.Empty<object>()]),
            _ => null
        };

    protected override (string Columns, string Keys) CatalogSql(EditDatabaseName? database)
        => engine switch
        {
            EDatabaseEngine.SqlServer => (SqlServerColumnsSql(database), SqlServerEditKeysSql(database)),
            // A árvore lista os esquemas de todos os bancos anexados; a edição, só o da tabela que `EditRelationQuery` achou.
            EDatabaseEngine.DuckDb => (DuckDbColumnsSql($@"EXISTS (SELECT 1
                                                      FROM (SELECT CAST(? AS VARCHAR) AS schema_name, CAST(? AS VARCHAR) AS table_name) AS w
                                                     WHERE c.table_name = w.table_name
                                                       AND CASE w.schema_name
                                                                WHEN 'temp' THEN c.table_catalog = 'temp'
                                                                ELSE c.table_schema = w.schema_name AND {DuckDbFold("c.table_catalog")} = {DuckDbFold("current_database()")}
                                                            END)"), EditKeysSql),
            _ => base.CatalogSql(database)
        };

    /// <summary>RN-EDIT-026: o catálogo do SQL Server do banco da sessão (nulo) ou do banco de um sinônimo, com o nome dele entre colchetes, que é como ele entra no comando.</summary>
    private static string SqlServerCatalog(EditDatabaseName? database)
        => database is null ? "sys" : $"[{database.Name.Replace("]", "]]", StringComparison.Ordinal)}].sys";

    /// <summary>
    /// RN-EDIT-025: `is_hidden` é a coluna `HIDDEN` de uma tabela com histórico, e `generated_always_type`, a que o banco preenche nela sempre. As duas só
    /// existem do SQL Server 2016 em diante: num anterior, o nome sem a tabela é o do zero de `absent`, no lugar de um erro.
    /// </summary>
    private static string SqlServerColumnsSql(EditDatabaseName? database)
    {
        var sys = SqlServerCatalog(database);

        return $@"SELECT c.name AS column_name,
                         t.name AS column_type,
                         CAST(c.is_nullable AS INT) AS is_nullable,
                         CASE WHEN EXISTS (SELECT 1
                                             FROM {sys}.indexes AS i
                                             JOIN {sys}.index_columns AS ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id
                                            WHERE i.object_id = c.object_id AND i.is_primary_key = 1 AND ic.column_id = c.column_id) THEN 1 ELSE 0 END AS is_primary_key,
                         c.column_id AS column_position,
                         COALESCE(dc.definition, (SELECT cc.definition FROM {sys}.computed_columns AS cc WHERE cc.object_id = c.object_id AND cc.column_id = c.column_id)) AS default_value,
                         CASE WHEN c.is_computed = 1 OR period.generated_type <> 0 THEN '{ColumnGeneration.Always}'
                              WHEN c.is_identity = 1 THEN '{ColumnGeneration.ByDefault}'
                          END AS generated,
                         (SELECT CAST(ep.value AS NVARCHAR(4000)) FROM {sys}.extended_properties AS ep WHERE ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.class = 1 AND ep.name = 'MS_Description') AS comment,
                         c.is_identity AS is_identity,
                         CAST(period.hidden AS INT) AS is_hidden
                    FROM (SELECT 0 AS is_hidden, 0 AS generated_always_type) AS absent
                   CROSS JOIN {sys}.columns AS c
                   CROSS APPLY (SELECT is_hidden AS hidden, generated_always_type AS generated_type FROM {sys}.columns AS named WHERE named.object_id = c.object_id AND named.column_id = c.column_id) AS period
                    JOIN {sys}.objects AS o ON o.object_id = c.object_id
                    JOIN {sys}.schemas AS s ON s.schema_id = o.schema_id
                    JOIN {sys}.types AS t ON t.user_type_id = c.user_type_id
                    LEFT JOIN {sys}.default_constraints AS dc ON dc.object_id = c.default_object_id
                   WHERE s.name = ?
                     AND o.name = ?
                   ORDER BY c.column_id";
    }

    private static string SqlServerEditKeysSql(EditDatabaseName? database)
    {
        var sys = SqlServerCatalog(database);

        return $@"SELECT i.name,
                         CAST(i.is_primary_key AS INT) AS is_primary,
                         c.name
                    FROM {sys}.indexes AS i
                    JOIN {sys}.index_columns AS ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.is_included_column = 0
                    JOIN {sys}.columns AS c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
                    JOIN {sys}.objects AS o ON o.object_id = i.object_id
                    JOIN {sys}.schemas AS s ON s.schema_id = o.schema_id
                   WHERE s.name = ?
                     AND o.name = ?
                     AND i.is_unique = 1
                     AND i.has_filter = 0
                   ORDER BY is_primary DESC, i.name, ic.key_ordinal";
    }

    protected override string EditKeysSql => engine switch
    {
        // A `INTEGER PRIMARY KEY` sozinha é o próprio número da linha (o `rowid`) e nunca é nula, mas o catálogo não o diz. Quem a separa da que aceita nulo é a falta
        // do índice da chave: a `INTEGER PRIMARY KEY DESC`, a `INT`, a composta e a `WITHOUT ROWID` têm um (a última já vem como não nula no catálogo).
        EDatabaseEngine.Sqlite => $@"SELECT 'pk',
                                           1,
                                           p.name,
                                           CASE WHEN COUNT(*) OVER () = 1
                                                 AND p.type = 'INTEGER' COLLATE NOCASE
                                                 AND NOT EXISTS (SELECT 1 FROM pragma_index_list(w.table_name, d.name) AS i WHERE i.origin = 'pk') THEN 1 ELSE 0 END AS never_null
                                      FROM {SqliteTable}
                                     CROSS JOIN pragma_table_info(w.table_name, d.name) AS p
                                     WHERE p.pk > 0
                                     ORDER BY p.pk",
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => @"SELECT INDEX_NAME,
                                                                     CASE WHEN INDEX_NAME = 'PRIMARY' THEN 1 ELSE 0 END AS is_primary,
                                                                     COLUMN_NAME
                                                                FROM information_schema.STATISTICS
                                                               WHERE TABLE_SCHEMA = ?
                                                                 AND TABLE_NAME = ?
                                                                 AND NON_UNIQUE = 0
                                                               ORDER BY is_primary DESC, INDEX_NAME, SEQ_IN_INDEX",
        EDatabaseEngine.SqlServer => SqlServerEditKeysSql(database: null),
        EDatabaseEngine.Oracle => @"SELECT cons.CONSTRAINT_NAME,
                                           CASE cons.CONSTRAINT_TYPE WHEN 'P' THEN 1 ELSE 0 END AS is_primary,
                                           cols.COLUMN_NAME
                                      FROM ALL_CONSTRAINTS cons
                                      JOIN ALL_CONS_COLUMNS cols ON cols.OWNER = cons.OWNER AND cols.CONSTRAINT_NAME = cons.CONSTRAINT_NAME
                                     WHERE cons.OWNER = ?
                                       AND cons.TABLE_NAME = ?
                                       AND cons.CONSTRAINT_TYPE IN ('P', 'U')
                                       AND cons.STATUS = 'ENABLED'
                                     ORDER BY is_primary DESC, cons.CONSTRAINT_NAME, cols.POSITION",
        EDatabaseEngine.Firebird => @"SELECT TRIM(rc.RDB$CONSTRAINT_NAME),
                                             CASE WHEN rc.RDB$CONSTRAINT_TYPE = 'PRIMARY KEY' THEN 1 ELSE 0 END AS is_primary,
                                             TRIM(s.RDB$FIELD_NAME)
                                        FROM RDB$RELATION_CONSTRAINTS rc
                                        JOIN RDB$INDEX_SEGMENTS s ON s.RDB$INDEX_NAME = rc.RDB$INDEX_NAME
                                       WHERE 'PUBLIC' = ?
                                         AND TRIM(rc.RDB$RELATION_NAME) = ?
                                         AND rc.RDB$CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE')
                                       ORDER BY is_primary DESC, rc.RDB$CONSTRAINT_NAME, s.RDB$FIELD_POSITION",
        _ => "SELECT '' AS key_name, 0 AS is_primary, '' AS column_name WHERE 1 = 0 AND ? IS NOT NULL AND ? IS NOT NULL"
    };

    /// <summary>RN-ROTINA-002: nulo no SQLite, que não tem rotina.</summary>
    protected override RoutineCatalog? Routines => _routines ??= engine switch
    {
        EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => new MySqlRoutines(),
        EDatabaseEngine.SqlServer => new SqlServerRoutines(),
        EDatabaseEngine.Oracle => new OracleRoutines(),
        EDatabaseEngine.Firebird => new FirebirdRoutines(ServerVersion),
        EDatabaseEngine.ClickHouse => new ClickHouseRoutines(ServerVersion),
        EDatabaseEngine.DuckDb => new DuckDbRoutines(),
        _ => null
    };

    private FirebirdRoutines Firebird => (FirebirdRoutines)Routines!;

    private ClickHouseRoutines ClickHouse => (ClickHouseRoutines)Routines!;

    private RoutineCatalog? _routines;

    protected override string? ObjectsSql(string kind)
        => (engine, kind) switch
        {
            (EDatabaseEngine.Sqlite, "tables") => @"SELECT name AS object_name,
                                                           'table' AS object_kind,
                                                           CAST(NULL AS INTEGER) AS estimated_rows,
                                                           CAST(NULL AS TEXT) AS object_comment
                                                      FROM sqlite_master
                                                     WHERE 'main' = ?
                                                       AND type = 'table'
                                                       AND name NOT LIKE 'sqlite_%'
                                                     ORDER BY name",
            (EDatabaseEngine.Sqlite, "views") => @"SELECT name AS object_name,
                                                          'view' AS object_kind,
                                                          CAST(NULL AS INTEGER) AS estimated_rows,
                                                          CAST(NULL AS TEXT) AS object_comment
                                                     FROM sqlite_master
                                                    WHERE 'main' = ?
                                                      AND type = 'view'
                                                    ORDER BY name",
            (EDatabaseEngine.Sqlite, "routines") => "SELECT '' AS object_name, 'function' AS object_kind, CAST(NULL AS INTEGER) AS estimated_rows, CAST(NULL AS TEXT) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            (EDatabaseEngine.Sqlite, "sequences") => "SELECT '' AS object_name, 'sequence' AS object_kind, CAST(NULL AS INTEGER) AS estimated_rows, CAST(NULL AS TEXT) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            (EDatabaseEngine.MySql, "sequences") => "SELECT '' AS object_name, 'sequence' AS object_kind, CAST(NULL AS SIGNED) AS estimated_rows, CAST(NULL AS CHAR) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            (EDatabaseEngine.MariaDb, "sequences") => @"SELECT TABLE_NAME AS object_name,
                                                               'sequence' AS object_kind,
                                                               CAST(NULL AS SIGNED) AS estimated_rows,
                                                               NULLIF(TABLE_COMMENT, '') AS object_comment
                                                          FROM information_schema.TABLES
                                                         WHERE TABLE_SCHEMA = ?
                                                           AND TABLE_TYPE = 'SEQUENCE'
                                                         ORDER BY TABLE_NAME",
            (EDatabaseEngine.SqlServer, "sequences") => @"SELECT o.name AS object_name,
                                                                 'sequence' AS object_kind,
                                                                 CAST(NULL AS BIGINT) AS estimated_rows,
                                                                 CAST(NULL AS NVARCHAR(1)) AS object_comment
                                                            FROM sys.objects AS o
                                                            JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                                           WHERE s.name = ?
                                                             AND o.type = 'SO'
                                                           ORDER BY o.name",
            (EDatabaseEngine.Oracle, "sequences") => @"SELECT SEQUENCE_NAME AS object_name,
                                                              'sequence' AS object_kind,
                                                              CAST(NULL AS NUMBER(19)) AS estimated_rows,
                                                              CAST(NULL AS VARCHAR2(1)) AS object_comment
                                                         FROM ALL_SEQUENCES
                                                        WHERE SEQUENCE_OWNER = ?
                                                        ORDER BY SEQUENCE_NAME",
            (EDatabaseEngine.Firebird, "sequences") => @"SELECT TRIM(RDB$GENERATOR_NAME) AS object_name,
                                                                'sequence' AS object_kind,
                                                                CAST(NULL AS BIGINT) AS estimated_rows,
                                                                TRIM(RDB$DESCRIPTION) AS object_comment
                                                           FROM RDB$GENERATORS
                                                          WHERE 'PUBLIC' = ?
                                                            AND COALESCE(RDB$SYSTEM_FLAG, 0) = 0
                                                          ORDER BY RDB$GENERATOR_NAME",
            (EDatabaseEngine.ClickHouse, "sequences") => "SELECT '' AS object_name, 'sequence' AS object_kind, CAST(NULL AS Nullable(Int64)) AS estimated_rows, CAST(NULL AS Nullable(String)) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            (_, "sequences") => "SELECT '' AS object_name, 'sequence' AS object_kind, CAST(NULL AS BIGINT) AS estimated_rows, CAST(NULL AS VARCHAR) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            (EDatabaseEngine.MySql or EDatabaseEngine.MariaDb, "tables") => @"SELECT TABLE_NAME AS object_name,
                                                                                     'table' AS object_kind,
                                                                                     TABLE_ROWS AS estimated_rows,
                                                                                     NULLIF(TABLE_COMMENT, '') AS object_comment
                                                                                FROM information_schema.TABLES
                                                                               WHERE TABLE_SCHEMA = ?
                                                                                 AND TABLE_TYPE = 'BASE TABLE'
                                                                               ORDER BY TABLE_NAME",
            (EDatabaseEngine.MySql or EDatabaseEngine.MariaDb, "views") => @"SELECT TABLE_NAME AS object_name,
                                                                                    'view' AS object_kind,
                                                                                    CAST(NULL AS SIGNED) AS estimated_rows,
                                                                                    CAST(NULL AS CHAR) AS object_comment
                                                                               FROM information_schema.TABLES
                                                                              WHERE TABLE_SCHEMA = ?
                                                                                AND TABLE_TYPE = 'VIEW'
                                                                              ORDER BY TABLE_NAME",
            (EDatabaseEngine.MySql or EDatabaseEngine.MariaDb, "routines") => @"SELECT ROUTINE_NAME AS object_name,
                                                                                       LOWER(ROUTINE_TYPE) AS object_kind,
                                                                                       CAST(NULL AS SIGNED) AS estimated_rows,
                                                                                       NULLIF(ROUTINE_COMMENT, '') AS object_comment
                                                                                  FROM information_schema.ROUTINES
                                                                                 WHERE ROUTINE_SCHEMA = ?
                                                                                   AND ROUTINE_TYPE <> 'PACKAGE BODY'
                                                                                 ORDER BY ROUTINE_NAME",
            (EDatabaseEngine.SqlServer, "tables") => @"SELECT o.name AS object_name,
                                                              'table' AS object_kind,
                                                              SUM(p.rows) AS estimated_rows,
                                                              CAST(NULL AS NVARCHAR(1)) AS object_comment
                                                         FROM sys.objects AS o
                                                         JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                                         LEFT JOIN sys.partitions AS p ON p.object_id = o.object_id AND p.index_id IN (0, 1)
                                                        WHERE s.name = ?
                                                          AND o.type = 'U'
                                                        GROUP BY o.name
                                                        ORDER BY o.name",
            (EDatabaseEngine.SqlServer, "views") => @"SELECT o.name AS object_name,
                                                             'view' AS object_kind,
                                                             CAST(NULL AS BIGINT) AS estimated_rows,
                                                             CAST(NULL AS NVARCHAR(1)) AS object_comment
                                                        FROM sys.objects AS o
                                                        JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                                       WHERE s.name = ?
                                                         AND o.type = 'V'
                                                       ORDER BY o.name",
            (EDatabaseEngine.SqlServer, "routines") => $@"SELECT o.name AS object_name,
                                                                CASE WHEN o.type IN ({SqlServerRoutines.ProcedureTypes}) THEN 'procedure' ELSE 'function' END AS object_kind,
                                                                CAST(NULL AS BIGINT) AS estimated_rows,
                                                                CAST(NULL AS NVARCHAR(1)) AS object_comment
                                                           FROM sys.objects AS o
                                                           JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                                          WHERE s.name = ?
                                                            AND o.type IN ({SqlServerRoutines.ProcedureTypes}, {SqlServerRoutines.FunctionTypes})
                                                          ORDER BY o.name",
            (EDatabaseEngine.Oracle, "tables") => @"SELECT TABLE_NAME AS object_name,
                                                           'table' AS object_kind,
                                                           NUM_ROWS AS estimated_rows,
                                                           CAST(NULL AS VARCHAR2(1)) AS object_comment
                                                      FROM ALL_TABLES
                                                     WHERE OWNER = ?
                                                     ORDER BY TABLE_NAME",
            (EDatabaseEngine.Oracle, "views") => @"SELECT VIEW_NAME AS object_name,
                                                          'view' AS object_kind,
                                                          CAST(NULL AS NUMBER(19)) AS estimated_rows,
                                                          CAST(NULL AS VARCHAR2(1)) AS object_comment
                                                     FROM ALL_VIEWS
                                                    WHERE OWNER = ?
                                                    ORDER BY VIEW_NAME",
            (EDatabaseEngine.Oracle, "routines") => @"SELECT OBJECT_NAME AS object_name,
                                                             LOWER(OBJECT_TYPE) AS object_kind,
                                                             CAST(NULL AS NUMBER(19)) AS estimated_rows,
                                                             CAST(NULL AS VARCHAR2(1)) AS object_comment
                                                        FROM ALL_OBJECTS
                                                       WHERE OWNER = ?
                                                         AND OBJECT_TYPE IN ('PROCEDURE', 'FUNCTION', 'PACKAGE')
                                                       ORDER BY OBJECT_NAME",
            (EDatabaseEngine.Firebird, "tables") => @"SELECT TRIM(RDB$RELATION_NAME) AS object_name,
                                                             'table' AS object_kind,
                                                             CAST(NULL AS BIGINT) AS estimated_rows,
                                                             TRIM(RDB$DESCRIPTION) AS object_comment
                                                        FROM RDB$RELATIONS
                                                       WHERE 'PUBLIC' = ?
                                                         AND COALESCE(RDB$SYSTEM_FLAG, 0) = 0
                                                         AND RDB$VIEW_BLR IS NULL
                                                       ORDER BY RDB$RELATION_NAME",
            (EDatabaseEngine.Firebird, "views") => @"SELECT TRIM(RDB$RELATION_NAME) AS object_name,
                                                            'view' AS object_kind,
                                                            CAST(NULL AS BIGINT) AS estimated_rows,
                                                            TRIM(RDB$DESCRIPTION) AS object_comment
                                                       FROM RDB$RELATIONS
                                                      WHERE 'PUBLIC' = ?
                                                        AND COALESCE(RDB$SYSTEM_FLAG, 0) = 0
                                                        AND RDB$VIEW_BLR IS NOT NULL
                                                      ORDER BY RDB$RELATION_NAME",
            (EDatabaseEngine.Firebird, "routines") => Firebird.ObjectsSql,
            (EDatabaseEngine.ClickHouse, "tables") => @"SELECT name AS object_name,
                                                               'table' AS object_kind,
                                                               total_rows AS estimated_rows,
                                                               NULLIF(comment, '') AS object_comment
                                                          FROM system.tables
                                                         WHERE database = ?
                                                           AND engine NOT IN ('View', 'MaterializedView')
                                                         ORDER BY name",
            (EDatabaseEngine.ClickHouse, "views") => @"SELECT name AS object_name,
                                                              'view' AS object_kind,
                                                              CAST(NULL AS Nullable(Int64)) AS estimated_rows,
                                                              NULLIF(comment, '') AS object_comment
                                                         FROM system.tables
                                                        WHERE database = ?
                                                          AND engine IN ('View', 'MaterializedView')
                                                        ORDER BY name",
            (EDatabaseEngine.ClickHouse, "routines") => ClickHouse.ObjectsSql,
            (EDatabaseEngine.DuckDb, "routines") => DuckDbRoutines.ObjectsSql,
            (_, "tables") => @"SELECT table_name AS object_name,
                                      'table' AS object_kind,
                                      CAST(NULL AS BIGINT) AS estimated_rows,
                                      CAST(NULL AS VARCHAR) AS object_comment
                                 FROM information_schema.tables
                                WHERE table_schema = ?
                                  AND table_type = 'BASE TABLE'
                                ORDER BY table_name",
            (_, "views") => @"SELECT table_name AS object_name,
                                     'view' AS object_kind,
                                     CAST(NULL AS BIGINT) AS estimated_rows,
                                     CAST(NULL AS VARCHAR) AS object_comment
                                FROM information_schema.tables
                               WHERE table_schema = ?
                                 AND table_type = 'VIEW'
                               ORDER BY table_name",
            (_, "routines") => "SELECT '' AS object_name, 'function' AS object_kind, CAST(NULL AS BIGINT) AS estimated_rows, CAST(NULL AS VARCHAR) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            _ => null
        };

    protected override string ObjectNamesSql(int rows)
        => engine switch
        {
            EDatabaseEngine.Sqlite => $@"SELECT 'main' AS schema_name,
                                                0 AS is_system,
                                                name AS object_name,
                                                CASE type WHEN 'view' THEN 'view' ELSE 'table' END AS object_kind
                                           FROM sqlite_master
                                          WHERE type IN ('table', 'view')
                                            AND name NOT LIKE 'sqlite_%'
                                          ORDER BY name
                                          LIMIT {rows}",
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => $@"SELECT TABLE_SCHEMA AS schema_name,
                                                                          CASE WHEN LOWER(TABLE_SCHEMA) IN ('information_schema', 'mysql', 'performance_schema', 'sys') THEN 1 ELSE 0 END AS is_system,
                                                                          TABLE_NAME AS object_name,
                                                                          CASE WHEN TABLE_TYPE = 'VIEW' THEN 'view' ELSE 'table' END AS object_kind
                                                                     FROM information_schema.TABLES
                                                                    WHERE TABLE_TYPE IN ('BASE TABLE', 'VIEW')
                                                                    ORDER BY is_system, TABLE_SCHEMA, TABLE_NAME
                                                                    LIMIT {rows}",
            EDatabaseEngine.SqlServer => $@"SELECT TOP ({rows})
                                                   s.name AS schema_name,
                                                   CASE WHEN s.name IN ('sys', 'INFORMATION_SCHEMA', 'guest') OR s.name LIKE 'db[_]%' THEN 1 ELSE 0 END AS is_system,
                                                   o.name AS object_name,
                                                   CASE WHEN o.type = 'V' THEN 'view' ELSE 'table' END AS object_kind
                                              FROM sys.objects AS o
                                              JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                             WHERE o.type IN ('U', 'V')
                                             ORDER BY is_system, s.name, o.name",
            EDatabaseEngine.Oracle => $@"SELECT o.OWNER AS schema_name,
                                                CASE WHEN u.ORACLE_MAINTAINED = 'Y' THEN 1 ELSE 0 END AS is_system,
                                                o.OBJECT_NAME AS object_name,
                                                CASE WHEN o.OBJECT_TYPE = 'VIEW' THEN 'view' ELSE 'table' END AS object_kind
                                           FROM ALL_OBJECTS o
                                           JOIN ALL_USERS u ON u.USERNAME = o.OWNER
                                          WHERE o.OBJECT_TYPE IN ('TABLE', 'VIEW')
                                          ORDER BY is_system, o.OWNER, o.OBJECT_NAME
                                          FETCH FIRST {rows} ROWS ONLY",
            EDatabaseEngine.Firebird => $@"SELECT FIRST {rows}
                                                  'PUBLIC' AS schema_name,
                                                  0 AS is_system,
                                                  TRIM(RDB$RELATION_NAME) AS object_name,
                                                  CASE WHEN RDB$VIEW_BLR IS NOT NULL THEN 'view' ELSE 'table' END AS object_kind
                                             FROM RDB$RELATIONS
                                            WHERE COALESCE(RDB$SYSTEM_FLAG, 0) = 0
                                            ORDER BY RDB$RELATION_NAME",
            EDatabaseEngine.ClickHouse => $@"SELECT database AS schema_name,
                                                    CASE WHEN database IN ('system', 'information_schema', 'INFORMATION_SCHEMA') THEN 1 ELSE 0 END AS is_system,
                                                    name AS object_name,
                                                    CASE WHEN engine IN ('View', 'MaterializedView') THEN 'view' ELSE 'table' END AS object_kind
                                               FROM system.tables
                                              ORDER BY is_system, database, name
                                              LIMIT {rows}",
            _ => $@"SELECT table_schema AS schema_name,
                           CASE WHEN LOWER(table_schema) IN ('information_schema', 'pg_catalog', 'sys') THEN 1 ELSE 0 END AS is_system,
                           table_name AS object_name,
                           CASE WHEN table_type = 'VIEW' THEN 'view' ELSE 'table' END AS object_kind
                      FROM information_schema.tables
                     WHERE table_type IN ('BASE TABLE', 'VIEW')
                     ORDER BY is_system, table_schema, table_name
                     LIMIT {rows}"
        };

    protected override string CountSql(string sql)
        => $"SELECT COUNT(*) FROM (\n{SqlText.Statement(sql, QueryDialect)}\n) prism_total";

    protected override bool TriesAsRead(string sql)
        => SqlText.IsSingleRead(sql, QueryDialect);

    protected override bool IsTransactionControl(string sql)
        => SqlText.IsTransactionControl(sql, QueryDialect);

    /// <summary>
    /// RN-SESSAO-005: o lote do SQL Server abre e fecha transação por dentro (`BEGIN TRAN UPDATE ... COMMIT`), e o que não a fecha a deixaria aberta sem ninguém
    /// saber: o `COMMIT` seguinte da pessoa não acharia transação nenhuma, e a gravação se perderia com a sessão. Custa uma ida ao banco por comando que grava. O
    /// lote que falha no meio, numa tabela que não existe, por exemplo, também a deixa.
    /// </summary>
    protected override bool MayHaveOpenedATransaction(bool returnedRows, int recordsAffected)
        => engine == EDatabaseEngine.SqlServer || base.MayHaveOpenedATransaction(returnedRows, recordsAffected);

    protected override bool MayLeaveATransactionOpenWhenItFails => engine == EDatabaseEngine.SqlServer;

    protected override string StrayTransactionMessage => engine == EDatabaseEngine.SqlServer ? Texts.Get("OpenBatchMessage") : base.StrayTransactionMessage;

    protected override async Task<ETransactionProbe> ProbeTransactionAsync(DbConnection connection)
    {
        if (engine != EDatabaseEngine.SqlServer)
            return ETransactionProbe.Idle;

        var open = false;
        var passed = await TryAsync(nameof(ProbeTransactionAsync), async () =>
        {
            await using var probe = connection.CreateCommand();
            probe.CommandText = "SELECT @@TRANCOUNT";
            open = await probe.ExecuteScalarAsync() is > 0;
        });

        return !passed ? ETransactionProbe.Failed : open ? ETransactionProbe.InTransaction : ETransactionProbe.Idle;
    }

    protected override bool HasSeveralStatements(string sql)
        => SqlText.HasSeveralStatements(sql, QueryDialect);

    protected override bool MayBeCounted(string sql)
        => SqlText.IsSingleRead(sql, QueryDialect);

    protected override bool IsWriteRefusal(DatabaseFailure failure)
        => engine is EDatabaseEngine.MySql or EDatabaseEngine.MariaDb && failure.SqlState is "25006" or "25001";

    protected override void ConfigureUserCommand(DbCommand command)
    {
        command.CommandText = SqlText.Sent(command.CommandText, QueryDialect);

        // RN-PROT-006: com `readonly = 2` o ClickHouse recusa a gravação do comando e deixa os ajustes que o próprio driver manda.
        if (engine == EDatabaseEngine.ClickHouse && ReadOnlyCommand && command.GetType().GetProperty("CustomSettings")?.GetValue(command) is IDictionary<string, object> custom)
            custom["readonly"] = 2;
    }

    protected override string QuotedName(string name)
        => engine is EDatabaseEngine.MySql or EDatabaseEngine.MariaDb or EDatabaseEngine.ClickHouse or EDatabaseEngine.BigQuery or EDatabaseEngine.Databricks
            ? $"`{name.Replace("`", "``", StringComparison.Ordinal)}`"
            : base.QuotedName(name);

    protected override void BindQueryParameter(DbParameter parameter, BoundQueryParameter bound)
    {
        if (bound.DbType is { } type)
            parameter.DbType = type;

        if (bound.Ibm == EIbmParameterType.Decimal && bound.Value is string text && decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed))
        {
            parameter.Value = parsed;
            return;
        }

        parameter.Value = bound.Value ?? DBNull.Value;
    }

    protected override void PrepareCommand(DbCommand command)
    {
        if (command.Parameters.Count == 0)
            return;

        Func<ParameterMarker, string>? tokenOf = engine switch
        {
            EDatabaseEngine.Sqlite or EDatabaseEngine.DuckDb => static marker => $"${marker.Index + 1}",
            EDatabaseEngine.SqlServer or EDatabaseEngine.ClickHouse => static marker => $"@p{marker.Index + 1}",
            EDatabaseEngine.Oracle => static marker => $":p{marker.Index + 1}",
            _ => null
        };

        if (tokenOf is null)
            return;

        // O Oracle guarda o código da visão e o padrão da coluna em colunas LONG, e o driver as devolve vazias quando não se diz quanto ler (-1 é tudo).
        if (engine == EDatabaseEngine.Oracle)
            command.GetType().GetProperty("InitialLONGFetchSize")?.SetValue(command, -1);

        var markers = ParameterMarkers.Find(command.CommandText, QueryDialect);
        if (markers.Count > 0)
            command.CommandText = ParameterMarkers.Rewrite(command.CommandText, markers, tokenOf);

        for (var i = 0; i < command.Parameters.Count; i++)
        {
            command.Parameters[i].ParameterName = engine switch
            {
                EDatabaseEngine.Sqlite => $"${i + 1}",

                // O DuckDB guarda o nome do parâmetro sem o `$` do texto.
                EDatabaseEngine.DuckDb => (i + 1).ToString(CultureInfo.InvariantCulture),
                EDatabaseEngine.SqlServer => $"@p{i + 1}",
                EDatabaseEngine.Oracle or EDatabaseEngine.ClickHouse => $"p{i + 1}",
                _ => command.Parameters[i].ParameterName
            };
        }
    }

    /// <summary>O driver do ClickHouse fala HTTP e não diz a versão do servidor (`ServerVersion` lança): quem diz é o banco.</summary>
    protected override async Task<string> ReadServerVersionAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        if (engine != EDatabaseEngine.ClickHouse)
            return await base.ReadServerVersionAsync(connection, cancellationToken);

        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT version()";

        return Convert.ToString(await command.ExecuteScalarAsync(cancellationToken), CultureInfo.InvariantCulture) ?? string.Empty;
    }

    /// <summary>O `SqlCommand` recusa preparar um texto ou um binário sem tamanho declarado, e o da carga muda a cada linha.</summary>
    protected override bool PreparesTheLoad => engine != EDatabaseEngine.SqlServer;

    /// <summary>RN-IMPORT-015: o SQL Server aceita até 2.100 parâmetros num comando.</summary>
    protected override int RowsPerLoadCommand(int columns)
        => engine == EDatabaseEngine.SqlServer ? Math.Clamp(2_000 / Math.Max(1, columns), 1, 500) : base.RowsPerLoadCommand(columns);

    protected override ConnectionSettings? TunnelSettings => settings;

    /// <summary>RN-DRIVER-002: o banco "em breve" pode ter uma conexão gravada de antes, e ela diz isso em vez de falhar pelo driver que falta.</summary>
    protected override string? SettingsRefusal
        => engine switch
        {
            EDatabaseEngine.BigQuery => Texts.Get("EngineNotConnectedYet", "Google BigQuery"),
            EDatabaseEngine.Databricks => Texts.Get("EngineNotConnectedYet", "Databricks"),

            // RN-REDE-009: a conexão gravada antes da regra não passou pelo formulário, e hoje abriria em claro.
            _ => SslRules.Refusal(engine, settings.Ssl, settings.Host, settings.Database, settings.Ssh is not null || settings.Proxy is not null)
        };

    /// <summary>
    /// RN-REDE-009: no Oracle, os certificados existem como carteira só enquanto a conexão abre. No Firebird que exige cifra, o servidor é
    /// perguntado antes de a senha sair e conferido depois de abrir.
    /// </summary>
    protected override async Task OpenDriverAsync(DbConnection connection, CancellationToken cancellationToken)
    {
        using var wallet = engine == EDatabaseEngine.Oracle && settings.Ssl is { } ssl && SslRules.ModeOf(ssl) != "disable" ? OracleWallet.Create(ssl) : null;
        if (wallet is not null)
            connection.ConnectionString = BuildConnectionString(wallet.Location);

        if (RequiresFirebirdEncryption && !await SpeaksAnEncryptingProtocolAsync(cancellationToken))
            throw new SslFailureException(Texts.Get("FirebirdNotEncrypted"));

        await base.OpenDriverAsync(connection, cancellationToken);

        if (RequiresFirebirdEncryption && !FirebirdWireCrypt.IsEncrypted(connection.ServerVersion))
            throw new SslFailureException(Texts.Get("FirebirdNotEncrypted"));
    }

    private bool RequiresFirebirdEncryption
        => engine == EDatabaseEngine.Firebird && settings.Ssl is { } ssl && SslRules.ModeOf(ssl) is "" or "require";

    private async Task<bool> SpeaksAnEncryptingProtocolAsync(CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(ConnectTimeoutSeconds));

        return await FirebirdWireCrypt.SpeaksAnEncryptingProtocolAsync(EffectiveHost, EffectivePort, settings.Database, timeout.Token);
    }

    protected override DbConnection CreateConnection()
    {
        var (assemblyName, typeName) = DriverTypeOf(engine);
        var connectionType = FindConnectionType(assemblyName, typeName)
            ?? throw new InvalidOperationException($"O driver de {engine} ({typeName}) não foi encontrado nos assemblies carregados.");

        return (DbConnection)Activator.CreateInstance(connectionType, BuildConnectionString())!;
    }

    protected override DatabaseFailure ToFailure(EDatabaseFailure kind, Exception exception)
    {
        var sqlState = (exception as DbException ?? exception.InnerException as DbException)?.SqlState is { Length: > 0 } state ? state : null;

        return new DatabaseFailure(kind, engine == EDatabaseEngine.Oracle ? OracleCauseText(exception) : CauseText(exception), sqlState);
    }

    /// <summary>
    /// O driver do Oracle embrulha a falha da ligação mais de uma vez, e as de fora só dizem que ela não abriu (ORA-50201). O que a pessoa
    /// precisa saber (o nome do servidor que não confere, a autoridade desconhecida, a porta fechada) está nas de dentro: vão todas, de
    /// fora para dentro, sem repetir.
    /// </summary>
    internal static string OracleCauseText(Exception exception)
    {
        List<string> messages = [];
        for (var cause = exception; cause is not null; cause = cause.InnerException)
            if (cause.Message is { Length: > 0 } message && !messages.Exists(said => said.Contains(message, StringComparison.Ordinal)))
                messages.Add(message);

        return string.Join(": ", messages);
    }

    /// <param name="walletLocation">A pasta da carteira do Oracle com os certificados da aba SSL, que só existe durante a abertura.</param>
    internal string BuildConnectionString(string? walletLocation = null)
    {
        var builder = new DbConnectionStringBuilder();
        var host = EffectiveHost;
        var port = EffectivePort;
        var fileTarget = string.IsNullOrWhiteSpace(settings.Database) ? settings.Host : settings.Database;

        switch (engine)
        {
            case EDatabaseEngine.Sqlite:
                builder["Data Source"] = fileTarget;
                builder["Mode"] = "ReadWriteCreate";
                builder["Pooling"] = false;
                if (!string.IsNullOrEmpty(settings.Password))
                    builder["Password"] = settings.Password;
                break;

            case EDatabaseEngine.MySql:
            case EDatabaseEngine.MariaDb:
                builder["Server"] = host;
                builder["Port"] = port;

                builder["Database"] = settings.Database;
                builder["User ID"] = settings.UserName;
                builder["Password"] = settings.Password;
                builder["Pooling"] = false;
                builder["ConnectionTimeout"] = ConnectTimeoutSeconds;
                builder["DefaultCommandTimeout"] = Math.Max(0, settings.CommandTimeoutSeconds);
                builder["AllowUserVariables"] = true;
                break;

            case EDatabaseEngine.SqlServer:
                builder["Data Source"] = $"{host},{port}";
                builder["Initial Catalog"] = settings.Database;
                builder["User ID"] = settings.UserName;
                builder["Password"] = settings.Password;
                builder["Pooling"] = false;
                builder["Connect Timeout"] = ConnectTimeoutSeconds;
                builder["TrustServerCertificate"] = true;
                break;

            case EDatabaseEngine.Oracle:
                builder["Data Source"] = OracleDataSource(host, port);
                builder["User Id"] = settings.UserName;
                builder["Password"] = settings.Password;
                builder["Pooling"] = false;
                builder["Connection Timeout"] = ConnectTimeoutSeconds;
                if (walletLocation is not null)
                    builder["Wallet_Location"] = walletLocation;
                break;

            case EDatabaseEngine.Firebird:
                builder["DataSource"] = host;
                builder["Port"] = port;

                builder["Database"] = settings.Database;
                builder["UserID"] = settings.UserName;
                builder["Password"] = settings.Password;
                builder["Pooling"] = false;
                builder["ConnectionTimeout"] = ConnectTimeoutSeconds;
                builder["Charset"] = "UTF8";
                break;

            case EDatabaseEngine.DuckDb:
                builder["Data Source"] = fileTarget;
                break;

            case EDatabaseEngine.ClickHouse:
                builder["Host"] = host;
                builder["Port"] = port;

                builder["Database"] = settings.Database;
                builder["Username"] = settings.UserName;
                builder["Password"] = settings.Password;
                break;

            case EDatabaseEngine.BigQuery:
                builder["Driver"] = "{Google BigQuery}";
                builder["Host"] = host;
                builder["Port"] = port;

                builder["Catalog"] = settings.Database;
                builder["UID"] = settings.UserName;
                builder["PWD"] = settings.Password;
                break;

            case EDatabaseEngine.Databricks:
                builder["Driver"] = "{Simba Spark ODBC Driver}";
                builder["Host"] = host;
                builder["Port"] = port;

                builder["Schema"] = settings.Database;
                builder["UID"] = settings.UserName;
                builder["PWD"] = settings.Password;
                builder["AuthMech"] = 3;
                builder["SSL"] = 1;
                builder["ThriftTransport"] = 2;
                break;
        }

        ApplySsl(builder, engine, settings.Ssl);

        return builder.ConnectionString;
    }

    /// <summary>
    /// RN-REDE-009: TCPS é outro protocolo, noutra porta. A conferência do nome do servidor vai sempre escrita: sem ela, um `sqlnet.ora` da
    /// máquina a desligaria. A autoridade do certificado o driver confere em todos os modos.
    /// </summary>
    private string OracleDataSource(string host, int port)
    {
        if (settings.Ssl is not { } ssl || SslRules.ModeOf(ssl) == "disable")
            return $"//{host}:{port}/{settings.Database}";

        var checksTheName = SslRules.ModeOf(ssl) is "" or "verify-full";

        return $"tcps://{host}:{port}/{settings.Database}?ssl_server_dn_match={(checksTheName ? "true" : "false")}";
    }

    private static void ApplySsl(DbConnectionStringBuilder builder, EDatabaseEngine engine, ConnectionSslSettings? ssl)
    {
        if (ssl is null)
            return;

        switch (engine)
        {
            case EDatabaseEngine.MySql:
            case EDatabaseEngine.MariaDb:
                builder["SslMode"] = ssl.SslMode?.ToLowerInvariant() switch
                {
                    "disable" => "None",
                    "allow" or "prefer" => "Preferred",
                    "verify-ca" => "VerifyCA",
                    "verify-full" => "VerifyFull",
                    _ => "Required"
                };
                if (!string.IsNullOrWhiteSpace(ssl.CaCertificatePath))
                    builder["SslCa"] = ssl.CaCertificatePath;
                if (!string.IsNullOrWhiteSpace(ssl.ClientCertificatePath))
                    builder["SslCert"] = ssl.ClientCertificatePath;
                if (!string.IsNullOrWhiteSpace(ssl.ClientKeyPath))
                    builder["SslKey"] = ssl.ClientKeyPath;
                break;

            case EDatabaseEngine.SqlServer:
                builder["Encrypt"] = !string.Equals(ssl.SslMode, "disable", StringComparison.OrdinalIgnoreCase);
                builder["TrustServerCertificate"] = ssl.SslMode is not ("verify-ca" or "verify-full");
                if (!string.IsNullOrWhiteSpace(ssl.CaCertificatePath))
                    builder["ServerCertificate"] = ssl.CaCertificatePath;
                break;

            case EDatabaseEngine.ClickHouse:
                builder["Protocol"] = string.Equals(ssl.SslMode, "disable", StringComparison.OrdinalIgnoreCase) ? "http" : "https";
                break;

            case EDatabaseEngine.Firebird:
                builder["WireCrypt"] = SslRules.ModeOf(ssl) switch
                {
                    "disable" => "Disabled",
                    "allow" or "prefer" => "Enabled",
                    _ => "Required"
                };
                break;

            // O protocolo já diz, na `OracleDataSource`.
            case EDatabaseEngine.Oracle:
                break;

            // As regras recusam antes o banco sem SSL. Quem chegar aqui não pode abrir em claro achando que está protegido.
            default:
                throw new SslFailureException(Texts.Get("SslNotApplied", engine));
        }
    }

    private static (string AssemblyName, string TypeName) DriverTypeOf(EDatabaseEngine engine)
        => engine switch
        {
            EDatabaseEngine.Sqlite => ("Microsoft.Data.Sqlite", "Microsoft.Data.Sqlite.SqliteConnection"),
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => ("MySqlConnector", "MySqlConnector.MySqlConnection"),
            EDatabaseEngine.SqlServer => ("Microsoft.Data.SqlClient", "Microsoft.Data.SqlClient.SqlConnection"),
            EDatabaseEngine.Oracle => ("Oracle.ManagedDataAccess", "Oracle.ManagedDataAccess.Client.OracleConnection"),
            EDatabaseEngine.Firebird => ("FirebirdSql.Data.FirebirdClient", "FirebirdSql.Data.FirebirdClient.FbConnection"),
            EDatabaseEngine.DuckDb => ("DuckDB.NET.Data", "DuckDB.NET.Data.DuckDBConnection"),
            EDatabaseEngine.ClickHouse => ("ClickHouse.Driver", "ClickHouse.Driver.ADO.ClickHouseConnection"),
            EDatabaseEngine.BigQuery => ("Google.Cloud.BigQuery.V2", "System.Data.Odbc.OdbcConnection"),
            EDatabaseEngine.Databricks => ("System.Data.Odbc", "System.Data.Odbc.OdbcConnection"),
            _ => throw new ArgumentOutOfRangeException(nameof(engine), engine, null)
        };

    private static Type? FindConnectionType(string assemblyName, string typeName)
    {
        foreach (var assembly in AssemblyLoadContext.Default.Assemblies)
        {
            if (assembly.GetType(typeName, throwOnError: false) is { } found)
                return found;
        }

        var loaded = AssemblyLoadContext.Default.LoadFromAssemblyName(new AssemblyName(assemblyName));
        if (loaded.GetType(typeName, throwOnError: false) is { } loadedType)
            return loadedType;

        return loaded.GetExportedTypes().FirstOrDefault(type => !type.IsAbstract && typeof(DbConnection).IsAssignableFrom(type));
    }
}
