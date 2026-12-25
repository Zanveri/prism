using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Models;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-PROT-002: o "Explicar" no registro de sessões, com a conexão de mentira. Numa conexão somente leitura ele passa sempre pela recusa do texto, com e sem
/// `ANALYZE`, e em qualquer conexão só vale para um comando: o `EXPLAIN` que o Prism põe na frente só alcança o primeiro. É a mesma classe do
/// `DatabaseSessionServiceTests`, em outro arquivo.
/// </summary>
public sealed partial class DatabaseSessionServiceTests
{
    private Task<Result<ExecutionPlanResult, DatabaseFailure>> ExplainAsync(Infrastructure.Databases.Services.DatabaseSessionService service, Guid session, string sql, bool analyze, bool readOnly)
        => service.ExplainAsync(session, sql, new ExplainOptions(Analyze: analyze), readOnly, [], CancellationToken.None);

    [Trait("DatabaseSessionService", "ExplainAsync")]
    [Theory(DisplayName = "Erro na conexão somente leitura o Explicar recusa o que não é leitura, com e sem ANALYZE, sem ir ao banco")]
    [InlineData(EDatabaseEngine.PostgreSql, "DELETE FROM loja.pedido", "um DELETE não é leitura")]
    [InlineData(EDatabaseEngine.MySql, "SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", "o que está num comentário /*! ... */ o banco executa")]
    [InlineData(EDatabaseEngine.MariaDb, "SELECT 5--1 INTO OUTFILE '/tmp/x'", "o SELECT ... INTO grava o resultado")]
    [InlineData(EDatabaseEngine.Sqlite, "SELECT 1 AS [a", "há um texto, um nome entre aspas ou um comentário que não fecha")]
    public async Task Explain_ReadOnly_ShouldAlwaysRefuseWhatIsNotARead(EDatabaseEngine engine, string sql, string reason)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);

        //Act
        var planned = await ExplainAsync(service, session, sql, analyze: false, readOnly: true);
        var analyzed = await ExplainAsync(service, session, sql, analyze: true, readOnly: true);

        //Assert
        Assert.All([planned, analyzed], refused =>
        {
            Assert.Equal(EDatabaseFailure.ConnectionReadOnly, refused.Error.Kind);
            Assert.Contains(reason, refused.Error.Message, StringComparison.Ordinal);
        });
        Assert.Empty(_connection.Explained);
    }

    [Trait("DatabaseSessionService", "ExplainAsync")]
    [Theory(DisplayName = "Erro o Explicar recusa mais de um comando em qualquer conexão, também o escondido no texto, sem ir ao banco")]
    [InlineData(EDatabaseEngine.PostgreSql, "SELECT 1; DELETE FROM t")]
    [InlineData(EDatabaseEngine.Sqlite, "SELECT 1 AS [/*]; DELETE FROM t; --*/")]
    [InlineData(EDatabaseEngine.MySql, "SELECT 5--1; DROP TABLE t")]
    [InlineData(EDatabaseEngine.MySql, @"SELECT '\'; DELETE FROM t; -- '")]
    [InlineData(EDatabaseEngine.MariaDb, "SELECT 1 /*M! ; DELETE FROM t */")]
    [InlineData(EDatabaseEngine.DuckDb, "SELECT $$'$$; DELETE FROM t; --'")]
    [InlineData(EDatabaseEngine.ClickHouse, @"SELECT 'a\''; DROP TABLE t; --'")]
    public async Task Explain_SeveralStatements_ShouldBeRefused(EDatabaseEngine engine, string sql)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);

        //Act
        var common = await ExplainAsync(service, session, sql, analyze: false, readOnly: false);
        var readOnly = await ExplainAsync(service, session, sql, analyze: false, readOnly: true);

        //Assert
        Assert.All([common, readOnly], refused => Assert.Equal(
            (EDatabaseFailure.MultipleStatementsNotSupported, "O Explicar vale para um comando só, e o texto tem mais de um; nada foi executado."),
            (refused.Error.Kind, refused.Error.Message)));
        Assert.Empty(_connection.Explained);
    }

    [Trait("DatabaseSessionService", "ExplainAsync")]
    [Fact(DisplayName = "OK o Explicar diz à conexão se ela é somente leitura, e na comum o DELETE continua com plano")]
    public async Task Explain_ShouldTellTheConnectionIfItIsReadOnly()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.PostgreSql);

        //Act
        await ExplainAsync(service, session, "SELECT * FROM loja.pedido;", analyze: true, readOnly: true);
        await ExplainAsync(service, session, "DELETE FROM loja.pedido", analyze: false, readOnly: false);

        //Assert
        Assert.Equal([("SELECT * FROM loja.pedido;", true), ("DELETE FROM loja.pedido", false)], _connection.Explained);
    }
}
