using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.TestingCore.Extensions;
using Serilog.Core;
using System.Reflection;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-CAT-001 e RN-CAT-012 nos bancos com driver sob demanda. O SQLite roda de verdade, num arquivo (o driver vem com o produto). O Firebird e o MySQL não têm
/// servidor aqui: o que se confere é o pedaço da consulta que cada versão deles provou, num contêiner, que devolve o certo.
/// </summary>
public sealed class ManagedEngineColumnsTests : IDisposable
{
    private readonly string _file = Path.Combine(Path.GetTempPath(), $"prism-colunas-{Guid.NewGuid():N}.db");

    public void Dispose()
        => File.Delete(_file);

    private async Task<IDatabaseConnection> OpenSqliteAsync(params string[] commands)
    {
        var opened = await new ManagedEngineDatabaseClient(EDatabaseEngine.Sqlite, Logger.None).OpenAsync(new ConnectionSettings(EDatabaseEngine.Sqlite, string.Empty, 0, _file, string.Empty, string.Empty), CancellationToken.None);
        Assert.True(opened.IsSuccess, opened.IsFailure ? opened.Error.Message : null);

        foreach (var sql in commands)
        {
            var ran = await opened.Value.ExecuteAsync(sql, CancellationToken.None);
            Assert.True(ran.IsSuccess, ran.IsFailure ? ran.Error.Message : null);
        }

        return opened.Value;
    }

    private static string ColumnsSql(AdoDatabaseConnection connection)
        => (string)connection.GetType().GetProperty("ColumnsSql", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(connection)!;

    private static ManagedEngineDatabaseConnection Connection(EDatabaseEngine engine)
        => new(engine, new ConnectionSettings(engine, "db.exemplo.local", 1, "estoque", "analista", "segredo"), Logger.None);

    [Trait("ManagedEngineDatabaseConnection", "GetColumnsAsync")]
    [Fact(DisplayName = "OK a coluna calculada do SQLite aparece na lista e no diagrama, como gerada sempre")]
    public async Task GetColumns_ShouldShowTheComputedColumnsOfSqlite()
    {
        //Arrange
        await using var connection = await OpenSqliteAsync(
            "CREATE TABLE t (id INTEGER PRIMARY KEY, a INT DEFAULT 1, g INT GENERATED ALWAYS AS (a * 2) VIRTUAL, h NUMERIC(10,2) AS (a * 3) STORED NOT NULL, z TEXT)");

        //Act
        var columns = await connection.GetColumnsAsync("main", "t", CancellationToken.None);
        var diagram = await connection.GetDiagramAsync("main", CancellationToken.None);

        //Assert
        Assert.Equal(
            [
                new ColumnInfo("id", "INTEGER", true, true, 1, null, null),
                new ColumnInfo("a", "INT", true, false, 2, "1", null),
                new ColumnInfo("g", "INT", true, false, 3, null, ColumnGeneration.Always),
                new ColumnInfo("h", "NUMERIC(10,2)", false, false, 4, null, ColumnGeneration.Always),
                new ColumnInfo("z", "TEXT", true, false, 5, null, null)
            ],
            columns.Value);
        Assert.Equal(["id", "a", "g", "h", "z"], diagram.Value.Tables.Single().Columns.Select(column => column.Name));
    }

    [Trait("ManagedEngineDatabaseConnection", "GetColumnsAsync")]
    [Fact(DisplayName = "OK as colunas escondidas de uma tabela virtual do SQLite continuam de fora")]
    public async Task GetColumns_ShouldNotShowTheHiddenColumnsOfAVirtualTable()
    {
        //Arrange
        await using var connection = await OpenSqliteAsync("CREATE VIRTUAL TABLE busca USING fts5(titulo, corpo)");

        //Act
        var columns = await connection.GetColumnsAsync("main", "busca", CancellationToken.None);

        //Assert: a tabela tem mais duas, `busca` e `rank`, que só servem a quem escreve a busca.
        Assert.Equal(["titulo", "corpo"], columns.Value.Select(column => column.Name));
    }

    /// <summary>`RDB$IDENTITY_TYPE` é 0 na `GENERATED ALWAYS` (do 4 em diante) e 1 na `BY DEFAULT` (a única do 3).</summary>
    [Trait("ManagedEngineDatabaseConnection", "GetColumnsAsync")]
    [Fact(DisplayName = "OK a identidade \"sempre\" do Firebird não sai como \"por padrão\", e as duas saem como identidade")]
    public void ColumnsSql_ShouldTellTheFirebirdIdentitiesApart()
    {
        //Act
        var sql = ColumnsSql(Connection(EDatabaseEngine.Firebird));

        //Assert
        Assert.Matches(@"WHEN rf\.RDB\$IDENTITY_TYPE = 0 THEN 'always'\s+WHEN rf\.RDB\$IDENTITY_TYPE IS NOT NULL THEN 'byDefault'", sql);
        Assert.Matches(@"CASE WHEN rf\.RDB\$IDENTITY_TYPE IS NULL THEN 0 ELSE 1 END AS is_identity\s+FROM RDB\$RELATION_FIELDS", sql);
    }

    /// <summary>
    /// O MySQL guarda o literal sem aspas, e só ele sabe dizer que `novo` é texto e `uuid()` é expressão. O MariaDB já devolve com aspas, também quando a conexão
    /// foi criada como MySQL.
    /// </summary>
    [Trait("MySqlDatabaseConnection", "GetColumnsAsync")]
    [Fact(DisplayName = "OK o padrão de texto e de data do MySQL sai entre aspas, e a expressão, o CURRENT_TIMESTAMP e o MariaDB ficam como estão")]
    public void ColumnsSql_ShouldQuoteTheLiteralDefaultsOfMySql()
    {
        //Arrange
        var settings = new ConnectionSettings(EDatabaseEngine.MySql, "db.exemplo.local", 1, "estoque", "analista", "segredo");

        //Act
        var sql = ColumnsSql(new MySqlDatabaseConnection(settings, Logger.None));

        //Assert
        Assert.Contains("THEN QUOTE(COLUMN_DEFAULT) ELSE COLUMN_DEFAULT END AS default_value", sql, StringComparison.Ordinal);
        foreach (var condition in new[]
        {
            "DATA_TYPE IN ('char', 'varchar', 'enum', 'set', 'date', 'time', 'datetime', 'timestamp')",
            "COLUMN_DEFAULT IS NOT NULL",
            "EXTRA NOT LIKE '%DEFAULT_GENERATED%'",
            "NOT (DATA_TYPE IN ('datetime', 'timestamp') AND COLUMN_DEFAULT LIKE 'CURRENT_TIMESTAMP%')",
            "VERSION() NOT LIKE '%MariaDB%'"
        })
            Assert.Contains(condition, sql, StringComparison.Ordinal);
        Assert.Contains("COLUMN_DEFAULT AS default_value", ColumnsSql(Connection(EDatabaseEngine.MariaDb)), StringComparison.Ordinal);
    }

    /// <summary>
    /// RN-EDIT-026: o Oracle escolhe o sinônimo do esquema antes do público, também quando ele passa por um link. Tirar da consulta o que tem link dava o lugar dele
    /// ao público de mesmo nome, que é o de outra tabela: o link vem na linha, e quem a lê para nele.
    /// </summary>
    [Trait("ManagedEngineDatabaseConnection", "SynonymQuery")]
    [Fact(DisplayName = "OK o sinônimo do Oracle que passa por um link vem na consulta, antes do público")]
    public void SynonymQuery_ShouldBringTheLinkOfOracle()
    {
        //Act
        var query = ((string Sql, IReadOnlyList<object> Parameters)?)typeof(ManagedEngineDatabaseConnection).GetMethod("SynonymQuery", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(Connection(EDatabaseEngine.Oracle), [new EditTableName(null, "PEDIDO", "\"PEDIDO\"")]);

        //Assert
        var sql = query!.Value.Sql;
        Assert.Matches(@"CAST\(NULL AS VARCHAR2\(1\)\),\s+DB_LINK\s+FROM ALL_SYNONYMS", sql);
        Assert.DoesNotContain("DB_LINK IS NULL", sql, StringComparison.Ordinal);
        Assert.EndsWith("ORDER BY CASE OWNER WHEN 'PUBLIC' THEN 1 ELSE 0 END", sql, StringComparison.Ordinal);
        Assert.Equal(["PEDIDO"], query.Value.Parameters);
    }
}
