using MySqlConnector;
using Prism.Infrastructure.Databases.Clients.Routines;
using Prism.Infrastructure.Databases.Models;
using System.Data;
using System.Data.Common;
using System.Globalization;
using ILogger = Serilog.ILogger;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// Conexão nativa para MySQL sobre o driver embutido <c>MySqlConnector</c>. Usa consultas de catálogo do
/// <c>information_schema</c>, identificação entre crases, transação só de leitura (<c>START TRANSACTION READ ONLY</c>)
/// e modo de sessão somente leitura (<c>SET SESSION TRANSACTION READ ONLY</c>).
/// </summary>
internal sealed class MySqlDatabaseConnection(ConnectionSettings settings, ILogger logger) : AdoDatabaseConnection(logger)
{
    protected override int CommandTimeoutSeconds => settings.CommandTimeoutSeconds;

    private static readonly Dictionary<string, string> Kinds = new(StringComparer.OrdinalIgnoreCase)
    {
        ["bit"] = "boolean",
        ["bool"] = "boolean",
        ["boolean"] = "boolean",
        ["tinyint"] = "number",
        ["smallint"] = "number",
        ["mediumint"] = "number",
        ["int"] = "number",
        ["integer"] = "number",
        ["bigint"] = "number",
        ["decimal"] = "number",
        ["dec"] = "number",
        ["numeric"] = "number",
        ["float"] = "number",
        ["double"] = "number",
        ["real"] = "number",
        ["year"] = "number",
        ["date"] = "datetime",
        ["datetime"] = "datetime",
        ["timestamp"] = "datetime",
        ["time"] = "datetime",
        ["binary"] = "binary",
        ["varbinary"] = "binary",
        ["tinyblob"] = "binary",
        ["blob"] = "binary",
        ["mediumblob"] = "binary",
        ["longblob"] = "binary"
    };

    protected override EDatabaseEngine Engine => EDatabaseEngine.MySql;

    protected override ESqlDialect QueryDialect => ESqlDialect.MySql;

    protected override ConnectionSettings? TunnelSettings => settings;

    protected override string PingSql => "SELECT 1";

    protected override string LockTimeoutSql => "SET SESSION innodb_lock_wait_timeout = 5";

    protected override string? BeginReadOnlySql => "START TRANSACTION READ ONLY";

    protected override string? SessionModeSql(bool readOnly)
        => readOnly ? "SET SESSION TRANSACTION READ ONLY" : "SET SESSION TRANSACTION READ WRITE";

    protected override bool IsWriteRefusal(DatabaseFailure failure)
        => failure.SqlState is "25006" or "25001";

    protected override string SchemasSql => @"SELECT s.SCHEMA_NAME AS schema_name,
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
                                                            GROUP BY ROUTINE_SCHEMA) AS r ON r.ROUTINE_SCHEMA = s.SCHEMA_NAME
                                               ORDER BY is_system, s.SCHEMA_NAME";

    /// <summary>
    /// RN-CAT-001: o MySQL guarda o literal sem aspas (`novo`, `2024-01-01`), e aqui ele sai como se escreve num `CREATE TABLE`. A expressão é marcada em `EXTRA`
    /// (`DEFAULT_GENERATED`, do 8 em diante); no 5.7 a única é o `CURRENT_TIMESTAMP` da data e hora. Num servidor MariaDB, o literal já vem entre aspas.
    /// RN-EDIT-025: a coluna `INVISIBLE` (do 8.0.23 em diante) também está em `EXTRA`.
    /// </summary>
    protected override string ColumnsSql => $@"SELECT COLUMN_NAME AS column_name,
                                                      COLUMN_TYPE AS column_type,
                                                      CASE IS_NULLABLE WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                                                      CASE COLUMN_KEY WHEN 'PRI' THEN 1 ELSE 0 END AS is_primary_key,
                                                      ORDINAL_POSITION AS column_position,
                                                      CASE WHEN DATA_TYPE IN ('char', 'varchar', 'enum', 'set', 'date', 'time', 'datetime', 'timestamp')
                                                            AND COLUMN_DEFAULT IS NOT NULL
                                                            AND EXTRA NOT LIKE '%DEFAULT_GENERATED%'
                                                            AND NOT (DATA_TYPE IN ('datetime', 'timestamp') AND COLUMN_DEFAULT LIKE 'CURRENT_TIMESTAMP%')
                                                            AND VERSION() NOT LIKE '%MariaDB%'
                                                           THEN QUOTE(COLUMN_DEFAULT) ELSE COLUMN_DEFAULT END AS default_value,
                                                      CASE WHEN EXTRA LIKE '% GENERATED%' THEN '{ColumnGeneration.Always}'
                                                           WHEN EXTRA LIKE '%auto_increment%' THEN '{ColumnGeneration.ByDefault}'
                                                       END AS generated_by,
                                                      NULLIF(COLUMN_COMMENT, '') AS column_comment,
                                                      CASE WHEN EXTRA LIKE '%INVISIBLE%' THEN 1 ELSE 0 END AS is_hidden
                                                 FROM information_schema.COLUMNS
                                                WHERE TABLE_SCHEMA = ?
                                                  AND TABLE_NAME = ?
                                                ORDER BY ORDINAL_POSITION";

    protected override string IndexesSql => @"SELECT INDEX_NAME AS index_name,
                                                     CASE NON_UNIQUE WHEN 0 THEN 1 ELSE 0 END AS is_unique,
                                                     COLUMN_NAME AS column_name,
                                                     LOWER(INDEX_TYPE) AS method
                                                FROM information_schema.STATISTICS
                                               WHERE TABLE_SCHEMA = ?
                                                 AND TABLE_NAME = ?
                                               ORDER BY INDEX_NAME, SEQ_IN_INDEX";

    protected override string ForeignKeysSql => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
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
                                                   ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION";

    protected override string ReferencedBySql => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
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
                                                    ORDER BY kcu.CONSTRAINT_NAME, kcu.TABLE_SCHEMA, kcu.TABLE_NAME, kcu.ORDINAL_POSITION";

    protected override string ChecksSql => @"SELECT tc.CONSTRAINT_NAME AS check_name,
                                                    cc.CHECK_CLAUSE AS expression
                                               FROM information_schema.TABLE_CONSTRAINTS AS tc
                                               JOIN information_schema.CHECK_CONSTRAINTS AS cc
                                                 ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
                                                AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
                                              WHERE tc.CONSTRAINT_TYPE = 'CHECK'
                                                AND tc.TABLE_SCHEMA = ?
                                                AND tc.TABLE_NAME = ?
                                              ORDER BY tc.CONSTRAINT_NAME";

    protected override string ViewDefinitionSql => "SELECT VIEW_DEFINITION AS definition FROM information_schema.VIEWS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?";

    protected override string DiagramColumnsSql => @"SELECT c.TABLE_NAME AS table_name,
                                                            c.COLUMN_NAME AS column_name,
                                                            c.COLUMN_TYPE AS column_type,
                                                            CASE c.IS_NULLABLE WHEN 'YES' THEN 1 ELSE 0 END AS is_nullable,
                                                            CASE c.COLUMN_KEY WHEN 'PRI' THEN 1 ELSE 0 END AS is_primary_key
                                                       FROM information_schema.TABLES AS t
                                                       JOIN information_schema.COLUMNS AS c ON c.TABLE_SCHEMA = t.TABLE_SCHEMA AND c.TABLE_NAME = t.TABLE_NAME
                                                      WHERE t.TABLE_SCHEMA = ?
                                                        AND t.TABLE_TYPE = 'BASE TABLE'
                                                      ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION";

    protected override string DiagramForeignKeysSql => @"SELECT kcu.CONSTRAINT_NAME AS foreign_key_name,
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
                                                          ORDER BY kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION";

    protected override string DatabasesSql => "SELECT SCHEMA_NAME, CASE WHEN SCHEMA_NAME = DATABASE() THEN 1 ELSE 0 END FROM information_schema.SCHEMATA ORDER BY SCHEMA_NAME";

    protected override IReadOnlyList<string> PropertiesSql =>
    [
        "SELECT 'encoding', @@character_set_database",
        "SELECT 'collation', @@collation_database",
        "SELECT 'storageEngine', @@default_storage_engine",
        "SELECT 'sqlMode', @@sql_mode",
        "SELECT 'timeZone', @@session.time_zone"
    ];

    /// <summary>RN-ROTINA-002.</summary>
    protected override RoutineCatalog Routines { get; } = new MySqlRoutines();

    protected override string? ObjectsSql(string kind)
        => kind switch
        {
            "tables" => @"SELECT TABLE_NAME AS object_name,
                                 'table' AS object_kind,
                                 TABLE_ROWS AS estimated_rows,
                                 NULLIF(TABLE_COMMENT, '') AS object_comment
                            FROM information_schema.TABLES
                           WHERE TABLE_SCHEMA = ?
                             AND TABLE_TYPE = 'BASE TABLE'
                           ORDER BY TABLE_NAME",
            "views" => @"SELECT TABLE_NAME AS object_name,
                                'view' AS object_kind,
                                CAST(NULL AS SIGNED) AS estimated_rows,
                                CAST(NULL AS CHAR) AS object_comment
                           FROM information_schema.TABLES
                          WHERE TABLE_SCHEMA = ?
                            AND TABLE_TYPE = 'VIEW'
                          ORDER BY TABLE_NAME",
            "routines" => @"SELECT ROUTINE_NAME AS object_name,
                                   CASE ROUTINE_TYPE WHEN 'PROCEDURE' THEN 'procedure' ELSE 'function' END AS object_kind,
                                   CAST(NULL AS SIGNED) AS estimated_rows,
                                   NULLIF(ROUTINE_COMMENT, '') AS object_comment
                              FROM information_schema.ROUTINES
                             WHERE ROUTINE_SCHEMA = ?
                             ORDER BY ROUTINE_NAME",
            "sequences" => "SELECT '' AS object_name, 'sequence' AS object_kind, CAST(NULL AS SIGNED) AS estimated_rows, CAST(NULL AS CHAR) AS object_comment WHERE 1 = 0 AND ? IS NOT NULL",
            _ => null
        };

    protected override string ObjectNamesSql(int rows)
        => $@"SELECT TABLE_SCHEMA AS schema_name,
                     CASE WHEN LOWER(TABLE_SCHEMA) IN ('information_schema', 'mysql', 'performance_schema', 'sys') THEN 1 ELSE 0 END AS is_system,
                     TABLE_NAME AS object_name,
                     CASE WHEN TABLE_TYPE = 'VIEW' THEN 'view' ELSE 'table' END AS object_kind
                FROM information_schema.TABLES
               WHERE TABLE_TYPE IN ('BASE TABLE', 'VIEW')
               ORDER BY is_system, TABLE_SCHEMA, TABLE_NAME
               LIMIT {rows}";

    protected override string PlaceSql => "SELECT NULL, DATABASE()";

    protected override (string Sql, IReadOnlyList<object> Parameters) EditRelationQuery(EditTableName table)
        => ($@"SELECT TABLE_SCHEMA,
                      TABLE_NAME,
                      CASE TABLE_TYPE WHEN 'BASE TABLE' THEN 'table' WHEN 'VIEW' THEN 'view' ELSE 'other' END,
                      CAST(NULL AS SIGNED),
                      0
                 FROM information_schema.TABLES
                WHERE TABLE_SCHEMA = {(table.SchemaOrCurrent is null ? "DATABASE()" : "?")}
                  AND TABLE_NAME = ?",
            table.SchemaOrCurrent is { } schema ? [schema, table.Name] : [table.Name]);

    protected override string EditKeysSql => @"SELECT INDEX_NAME,
                                                      CASE WHEN INDEX_NAME = 'PRIMARY' THEN 1 ELSE 0 END AS is_primary,
                                                      COLUMN_NAME
                                                 FROM information_schema.STATISTICS
                                                WHERE TABLE_SCHEMA = ?
                                                  AND TABLE_NAME = ?
                                                  AND NON_UNIQUE = 0
                                                ORDER BY is_primary DESC, INDEX_NAME, SEQ_IN_INDEX";

    protected override string CountSql(string sql)
        => $"SELECT COUNT(*) FROM (\n{SqlText.Statement(sql, QueryDialect)}\n) AS prism_total";

    protected override bool TriesAsRead(string sql)
        => SqlText.IsSingleRead(sql, QueryDialect);

    protected override bool IsTransactionControl(string sql)
        => SqlText.IsTransactionControl(sql, QueryDialect);

    protected override bool HasSeveralStatements(string sql)
        => SqlText.HasSeveralStatements(sql, QueryDialect);

    protected override bool MayBeCounted(string sql)
        => SqlText.IsSingleRead(sql, QueryDialect);

    protected override string QuotedName(string name)
        => $"`{name.Replace("`", "``", StringComparison.Ordinal)}`";

    protected override void ConfigureUserCommand(DbCommand command)
        => command.CommandText = SqlText.Sent(command.CommandText, QueryDialect);

    protected override string ColumnKind(DbDataReader reader, int ordinal)
    {
        var bare = reader.GetDataTypeName(ordinal).Trim();
        var open = bare.IndexOf('(');
        if (open >= 0)
            bare = bare[..open].TrimEnd();
        var space = bare.IndexOf(' ');
        if (space >= 0)
            bare = bare[..space];

        if (Kinds.TryGetValue(bare, out var kind))
            return kind;

        return base.ColumnKind(reader, ordinal);
    }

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

    protected override DbConnection CreateConnection()
        => new MySqlConnection(BuildConnectionString());

    protected override DatabaseFailure ToFailure(EDatabaseFailure kind, Exception exception)
    {
        if ((exception as MySqlException ?? exception.InnerException as MySqlException) is { } mysql)
        {
            var sqlState = mysql.SqlState is { Length: > 0 } state ? state : null;
            return new DatabaseFailure(kind, mysql.Message, sqlState);
        }

        return new DatabaseFailure(kind, CauseText(exception));
    }

    internal string BuildConnectionString()
    {
        var connectTimeout = (uint)Math.Clamp(settings.ConnectTimeoutSeconds, ConnectionTimeoutDefaults.ConnectMinSeconds, ConnectionTimeoutDefaults.ConnectMaxSeconds);
        var commandTimeout = (uint)Math.Max(0, settings.CommandTimeoutSeconds);
        var builder = new MySqlConnectionStringBuilder
        {
            Server = EffectiveHost,
            Port = (uint)Math.Clamp(EffectivePort, 1, 65535),
            Database = settings.Database,
            UserID = settings.UserName,
            Password = settings.Password,
            Pooling = false,
            ConnectionTimeout = connectTimeout,
            DefaultCommandTimeout = commandTimeout,
            AllowUserVariables = true,
            AllowLoadLocalInfile = false
        };

        ApplySsl(builder, settings.Ssl);

        return builder.ConnectionString;
    }

    private static void ApplySsl(DbConnectionStringBuilder rawBuilder, ConnectionSslSettings? ssl)
    {
        if (ssl is null)
            return;

        var builder = (MySqlConnectionStringBuilder)rawBuilder;

        if (!string.IsNullOrWhiteSpace(ssl.SslMode))
        {
            builder.SslMode = ssl.SslMode.ToLowerInvariant() switch
            {
                "disable" => MySqlSslMode.None,
                "allow" or "prefer" => MySqlSslMode.Preferred,
                "verify-ca" => MySqlSslMode.VerifyCA,
                "verify-full" => MySqlSslMode.VerifyFull,
                _ => MySqlSslMode.Required
            };
        }
        else if (!string.IsNullOrWhiteSpace(ssl.CaCertificatePath) || !string.IsNullOrWhiteSpace(ssl.ClientCertificatePath) || !string.IsNullOrWhiteSpace(ssl.ClientKeyPath))
        {
            builder.SslMode = MySqlSslMode.Required;
        }

        if (!string.IsNullOrWhiteSpace(ssl.CaCertificatePath))
            builder.SslCa = ssl.CaCertificatePath;

        if (!string.IsNullOrWhiteSpace(ssl.ClientCertificatePath))
            builder.SslCert = ssl.ClientCertificatePath;

        if (!string.IsNullOrWhiteSpace(ssl.ClientKeyPath))
            builder.SslKey = ssl.ClientKeyPath;
    }
}
