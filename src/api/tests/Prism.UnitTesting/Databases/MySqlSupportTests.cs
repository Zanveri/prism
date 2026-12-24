using Prism.Application.DbeaverImports.Models;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Transfers.Writers;
using Serilog;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// Cobertura de suporte completo ao MySQL: string de conexão segura, dialeto SQL (comentários `#`,
/// crases, escape `\`, blocos de rotina), modo somente leitura, edição na grade, exportação e JDBC do DBeaver.
/// </summary>
public sealed class MySqlSupportTests
{
    private static readonly ILogger SilentLogger = new LoggerConfiguration().CreateLogger();

    [Trait("MySql", "ConnectionString")]
    [Fact(DisplayName = "OK BuildConnectionString monta host, porta, banco, SSL e desabilita AllowLoadLocalInfile")]
    public void BuildConnectionString_ShouldSetSafeDefaultsAndSsl()
    {
        //Arrange
        var settings = new ConnectionSettings(
            EDatabaseEngine.MySql,
            "mysql.exemplo.invalid",
            3307,
            "vendas",
            "app_user",
            "s;e'n\"h\\a",
            Ssl: new ConnectionSslSettings(CaCertificatePath: "/ca.pem", ClientCertificatePath: "/client.pem", ClientKeyPath: "/client.key", SslMode: "verify-full"));
        var connection = new MySqlDatabaseConnection(settings, SilentLogger);

        //Act
        var connectionString = connection.BuildConnectionString();

        //Assert
        var parsed = new MySqlConnector.MySqlConnectionStringBuilder(connectionString);
        Assert.Equal("mysql.exemplo.invalid", parsed.Server);
        Assert.Equal((uint)3307, parsed.Port);
        Assert.Equal("vendas", parsed.Database);
        Assert.Equal("app_user", parsed.UserID);
        Assert.Equal("s;e'n\"h\\a", parsed.Password);
        Assert.False(parsed.Pooling);
        Assert.False(parsed.AllowLoadLocalInfile);
        Assert.True(parsed.AllowUserVariables);
        Assert.Equal(MySqlConnector.MySqlSslMode.VerifyFull, parsed.SslMode);
        Assert.Equal("/ca.pem", parsed.SslCa);
        Assert.Equal("/client.pem", parsed.SslCert);
        Assert.Equal("/client.key", parsed.SslKey);
    }

    [Trait("MySql", "ReadOnly")]
    [Theory(DisplayName = "OK modo somente leitura do MySQL e do MariaDB aceita consultas e comandos de inspeção")]
    [InlineData("SELECT * FROM `vendas`.`pedidos`")]
    [InlineData("SHOW TABLES")]
    [InlineData("DESCRIBE `vendas`.`pedidos`")]
    [InlineData("DESC `vendas`.`pedidos`")]
    [InlineData("EXPLAIN SELECT * FROM `vendas`.`pedidos`")]
    [InlineData("TABLE `vendas`.`pedidos`")]
    public void ReadOnlySql_MySql_ShouldAllowReadStatements(string sql)
    {
        Assert.Null(ReadOnlySql.Refusal(sql, EDatabaseEngine.MySql));
        Assert.Null(ReadOnlySql.Refusal(sql, EDatabaseEngine.MariaDb));
    }

    [Trait("MySql", "ReadOnly")]
    [Theory(DisplayName = "ERRO modo somente leitura do MySQL e do MariaDB recusa gravação e EXPLAIN ANALYZE")]
    [InlineData("INSERT INTO `pedidos` (`id`) VALUES (1)")]
    [InlineData("UPDATE `pedidos` SET `status` = 'ok'")]
    [InlineData("DELETE FROM `pedidos` WHERE `id` = 1")]
    [InlineData("EXPLAIN ANALYZE SELECT * FROM `pedidos`")]
    public void ReadOnlySql_MySql_ShouldRefuseWriteStatements(string sql)
    {
        Assert.NotNull(ReadOnlySql.Refusal(sql, EDatabaseEngine.MySql));
        Assert.NotNull(ReadOnlySql.Refusal(sql, EDatabaseEngine.MariaDb));
    }

    [Trait("MySql", "SqlText")]
    [Fact(DisplayName = "OK SqlText reconhece comentários #, crases, escapes \\ e rotinas BEGIN...END no MySQL")]
    public void SqlText_MySql_ShouldHandleDialectSyntax()
    {
        // Comentário # com ponto e vírgula dentro é um comando só.
        Assert.False(SqlText.HasSeveralStatements("# comentario; com ponto e virgula\nSELECT `col;1`, 'it\\'s;ok' FROM `minha;tabela`", ESqlDialect.MySql));
        Assert.True(SqlText.HasSeveralStatements("SELECT 1; SELECT 2", ESqlDialect.MySql));

        // Rotina com BEGIN ... IF ... END IF; ... END é um comando só.
        const string routine = """
            CREATE PROCEDURE `p_teste`()
            BEGIN
                IF 1 = 1 THEN
                    SELECT 1;
                END IF;
                SELECT 2;
            END
            """;
        Assert.False(SqlText.HasSeveralStatements(routine, ESqlDialect.MySql));

        // Marcadores `?` dentro de crase, comentário `#` ou string escapada não contam.
        Assert.Equal(1, ParameterMarkers.Count("# ?\nSELECT `?`, 'a\\'?b' FROM `t` WHERE `id` = ?", ESqlDialect.MySql));
    }

    [Trait("MySql", "EditableSql")]
    [Fact(DisplayName = "OK EditableSql e EditPlanner usam crase e preservam caixa no MySQL")]
    public void EditableSql_MySql_ShouldUseBackticks()
    {
        var source = EditableSql.Read("SELECT `id`, `Nome` FROM `Vendas`.`Pedidos` WHERE `id` = 1", ESqlDialect.MySql);

        Assert.Null(source.Reason);
        var table = Assert.Single(source.Tables);
        Assert.Equal("Vendas", table.Name.Schema);
        Assert.Equal("Pedidos", table.Name.Name);
        Assert.Equal("`col``x`", EditPlanner.Quote("col`x", ESqlDialect.MySql));
    }

    [Trait("MySql", "ExportText")]
    [Fact(DisplayName = "OK ExportText formata identificadores com crase, escape \\ e binários X'...' no MySQL")]
    public void ExportText_MySql_ShouldQuoteWithBackticksAndHexBinary()
    {
        var table = ExportText.QualifiedTable(EDatabaseEngine.MySql, "vendas", "it`em");
        var literal = ExportText.ScriptLiteral(EDatabaseEngine.MySql, "c:\\a'b\r\n", "text");
        var binary = ExportText.BinaryLiteral(EDatabaseEngine.MySql, [0xDE, 0xAD, 0xBE, 0xEF], "blob");

        Assert.Equal("`vendas`.`it``em`", table);
        Assert.Equal("'c:\\\\a''b\\r\n'", literal);
        Assert.Equal("X'DEADBEEF'", binary);
    }

    [Trait("MySql", "DbeaverJdbcUrl")]
    [Fact(DisplayName = "OK DbeaverJdbcUrl lê jdbc:mysql:// com host, porta e banco")]
    public void DbeaverJdbcUrl_MySql_ShouldParse()
    {
        var withPort = DbeaverJdbcUrl.TryParse(EDatabaseEngine.MySql, "jdbc:mysql://db.exemplo.invalid:3307/vendas?useSSL=true");
        var defaultPort = DbeaverJdbcUrl.TryParse(EDatabaseEngine.MySql, "jdbc:mysql://db.exemplo.invalid/estoque");

        Assert.NotNull(withPort);
        Assert.Equal(("db.exemplo.invalid", "3307", "vendas"), (withPort.Host, withPort.Port, withPort.Database));
        Assert.NotNull(defaultPort);
        Assert.Equal(("db.exemplo.invalid", (string?)null, "estoque"), (defaultPort.Host, defaultPort.Port, defaultPort.Database));
    }
}
