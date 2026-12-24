using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.TestingCore.Extensions;
using Serilog.Core;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-PROT-006 nos bancos com driver sob demanda: a segunda barreira do SQLite, num arquivo de verdade (o driver vem com o produto). Os comandos daqui entram pela
/// conexão, depois da recusa pelo texto (<see cref="ReadOnlySql"/>), como entraria um que o leitor não reconhecesse.
/// </summary>
public sealed class ManagedEngineReadOnlyTests : IDisposable
{
    private readonly string _file = Path.Combine(Path.GetTempPath(), $"prism-leitura-{Guid.NewGuid():N}.db");

    public void Dispose()
        => File.Delete(_file);

    private async Task<IDatabaseConnection> OpenAsync()
    {
        var opened = await new ManagedEngineDatabaseClient(EDatabaseEngine.Sqlite, Logger.None).OpenAsync(new ConnectionSettings(EDatabaseEngine.Sqlite, string.Empty, 0, _file, string.Empty, string.Empty), CancellationToken.None);
        Assert.True(opened.IsSuccess, opened.IsFailure ? opened.Error.Message : null);

        Assert.True((await opened.Value.ExecuteAsync("CREATE TABLE t (id INTEGER)", CancellationToken.None)).IsSuccess);
        Assert.True((await opened.Value.ExecuteAsync("INSERT INTO t VALUES (1), (2)", CancellationToken.None)).IsSuccess);

        return opened.Value;
    }

    private static async Task<string?> CountAsync(IDatabaseConnection connection)
        => (await connection.ExecuteAsync("SELECT COUNT(*) FROM t", CancellationToken.None)).Value.Page!.Rows[0][0];

    [Trait("ManagedEngineDatabaseConnection", "ExecuteReadOnlyAsync")]
    [Fact(DisplayName = "Erro o SQLite recusa a gravação de uma conexão somente leitura, e volta a gravar quando ela deixa de ser")]
    public async Task ExecuteReadOnly_ShouldBeRefusedBySqlite()
    {
        //Arrange
        await using var connection = await OpenAsync();

        //Act
        var deleted = await connection.ExecuteReadOnlyAsync("DELETE FROM t", QueryPaging.DefaultPageSize, CancellationToken.None);
        var version = await connection.ExecuteReadOnlyAsync("PRAGMA user_version = 7", QueryPaging.DefaultPageSize, CancellationToken.None);
        var read = await connection.ExecuteReadOnlyAsync("SELECT id FROM t ORDER BY id", QueryPaging.DefaultPageSize, CancellationToken.None);
        var kept = await CountAsync(connection);
        var common = await connection.ExecuteAsync("DELETE FROM t WHERE id = 1", CancellationToken.None);

        //Assert
        Assert.Contains("readonly database", deleted.Error.Message, StringComparison.Ordinal);
        Assert.Contains("readonly database", version.Error.Message, StringComparison.Ordinal);
        Assert.Equal([["1"], ["2"]], read.Value.Page!.Rows);
        Assert.Equal("2", kept);
        Assert.Equal(1, common.Value.RowsAffected);
    }

    [Trait("ManagedEngineDatabaseConnection", "ExplainAsync")]
    [Fact(DisplayName = "Erro o que se esconde num Explicar somente leitura também é recusado pelo SQLite")]
    public async Task Explain_ReadOnly_ShouldBeRefusedBySqlite()
    {
        //Arrange
        await using var connection = await OpenAsync();

        //Act
        var hidden = await connection.ExplainAsync("SELECT 1; DELETE FROM t", new ExplainOptions(), readOnly: true, null, CancellationToken.None);
        var plan = await connection.ExplainAsync("SELECT * FROM t", new ExplainOptions(), readOnly: true, null, CancellationToken.None);
        var kept = await CountAsync(connection);

        //Assert
        Assert.True(hidden.IsFailure);
        Assert.True(plan.IsSuccess, plan.IsFailure ? plan.Error.Message : null);
        Assert.Equal("2", kept);
    }

    /// <summary>RN-PROT-006 e RN-TX-002: a transação aberta com o arquivo ainda no modo só de leitura não aceitaria gravação nenhuma até o fim.</summary>
    [Trait("ManagedEngineDatabaseConnection", "ExecuteAsync")]
    [Fact(DisplayName = "OK no Commit manual o SQLite volta a gravar quando a conexão deixa de ser somente leitura")]
    public async Task Execute_ManualCommitAfterReadOnly_ShouldWrite()
    {
        //Arrange
        await using var connection = await OpenAsync();
        await connection.ExecuteReadOnlyAsync("SELECT id FROM t", QueryPaging.DefaultPageSize, CancellationToken.None);
        connection.ManualCommit = true;

        //Act
        var deleted = await connection.ExecuteAsync("DELETE FROM t WHERE id = 1", CancellationToken.None);
        var committed = await connection.CommitAsync(CancellationToken.None);
        var kept = await CountAsync(connection);

        //Assert
        Assert.True(deleted.IsSuccess, deleted.IsFailure ? deleted.Error.Message : null);
        Assert.True(committed.IsSuccess);
        Assert.Equal("1", kept);
    }

    /// <summary>RN-VAR-034 e RN-VERIF-001: as duas só leem também numa conexão que não é somente leitura. A `pragma_optimize` cria a sqlite_stat1 de dentro de um SELECT.</summary>
    [Trait("ManagedEngineDatabaseConnection", "ReadVariableAsync")]
    [Theory(DisplayName = "Erro a consulta de variável e a de verificação que gravam são recusadas pelo SQLite, e a conexão continua gravando")]
    [InlineData("SELECT * FROM pragma_optimize(65538)")]
    [InlineData("DELETE FROM t RETURNING id")]
    public async Task ReadVariable_ShouldBeRefusedBySqlite(string sql)
    {
        //Arrange
        await using var connection = await OpenAsync();
        await connection.ExecuteAsync("CREATE INDEX i ON t (id)", CancellationToken.None);
        // A `pragma_optimize` só mede a tabela de que o planejador já quis as estatísticas nesta conexão.
        await connection.ExecuteAsync("SELECT * FROM t WHERE id > 1", CancellationToken.None);

        //Act
        await connection.ReadVariableAsync(sql, [], 100, CancellationToken.None);
        await connection.VerifyAsync(sql, CancellationToken.None);
        var read = await connection.ReadVariableAsync("SELECT COUNT(*) FROM sqlite_master WHERE name = 'sqlite_stat1'", [], 100, CancellationToken.None);
        var kept = await CountAsync(connection);
        var common = await connection.ExecuteAsync("INSERT INTO t VALUES (3)", CancellationToken.None);

        //Assert
        Assert.Equal([["0"]], read.Value.Rows);
        Assert.Equal("2", kept);
        Assert.True(common.IsSuccess, common.IsFailure ? common.Error.Message : null);
    }
}
