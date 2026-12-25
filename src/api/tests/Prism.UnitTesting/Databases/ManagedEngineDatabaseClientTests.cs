using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;
using System.Reflection;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// A string de conexão de cada um dos dez motores gerenciados sob demanda (<see cref="ManagedEngineDatabaseConnection"/>).
/// </summary>
public sealed class ManagedEngineDatabaseClientTests
{
    private static string Build(
        EDatabaseEngine engine,
        string host = "db.exemplo.local",
        int port = 3306,
        string database = "estoque",
        string userName = "analista",
        string password = "segredo",
        ConnectionSslSettings? ssl = null,
        string? walletLocation = null)
        => new ManagedEngineDatabaseConnection(engine, new ConnectionSettings(engine, host, port, database, userName, password, Ssl: ssl), Logger.None).BuildConnectionString(walletLocation);

    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Fact(DisplayName = "OK gera a string de conexão de cada um dos dez bancos sob demanda")]
    public void BuildConnectionString_AllManagedEngines_ShouldBeOK()
    {
        //Act & Assert
        Assert.Equal("Data Source=estoque;Mode=ReadWriteCreate;Pooling=False;Password=segredo", Build(EDatabaseEngine.Sqlite));
        Assert.Equal("Server=db.exemplo.local;Port=3306;Database=estoque;User ID=analista;Password=segredo;Pooling=False;ConnectionTimeout=30;DefaultCommandTimeout=0;AllowUserVariables=True", Build(EDatabaseEngine.MySql));
        Assert.Equal("Server=db.exemplo.local;Port=3306;Database=estoque;User ID=analista;Password=segredo;Pooling=False;ConnectionTimeout=30;DefaultCommandTimeout=0;AllowUserVariables=True", Build(EDatabaseEngine.MariaDb));
        Assert.Equal("Data Source=db.exemplo.local,1433;Initial Catalog=estoque;User ID=analista;Password=segredo;Pooling=False;Connect Timeout=30;TrustServerCertificate=True", Build(EDatabaseEngine.SqlServer, port: 1433));
        Assert.Equal("Data Source=//db.exemplo.local:1521/estoque;User Id=analista;Password=segredo;Pooling=False;Connection Timeout=30", Build(EDatabaseEngine.Oracle, port: 1521));
        Assert.Equal("DataSource=db.exemplo.local;Port=3050;Database=estoque;UserID=analista;Password=segredo;Pooling=False;ConnectionTimeout=30;Charset=UTF8", Build(EDatabaseEngine.Firebird, port: 3050));
        Assert.Equal("Data Source=estoque", Build(EDatabaseEngine.DuckDb));
        Assert.Equal("Host=db.exemplo.local;Port=8123;Database=estoque;Username=analista;Password=segredo", Build(EDatabaseEngine.ClickHouse, port: 8123));
        Assert.Equal("Driver=\"{Google BigQuery}\";Host=db.exemplo.local;Port=443;Catalog=estoque;UID=analista;PWD=segredo", Build(EDatabaseEngine.BigQuery, port: 443));
        Assert.Equal("Driver=\"{Simba Spark ODBC Driver}\";Host=db.exemplo.local;Port=443;Schema=estoque;UID=analista;PWD=segredo;AuthMech=3;SSL=1;ThriftTransport=2", Build(EDatabaseEngine.Databricks, port: 443));
    }

    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Fact(DisplayName = "OK aplica tempos limite configurados na conexão na string gerada")]
    public void BuildConnectionString_CustomTimeouts_ShouldBeApplied()
    {
        var mysql = new ManagedEngineDatabaseConnection(
            EDatabaseEngine.MySql,
            new ConnectionSettings(EDatabaseEngine.MySql, "db.exemplo.local", 3306, "estoque", "analista", "segredo", ConnectTimeoutSeconds: 90, CommandTimeoutSeconds: 600),
            Logger.None).BuildConnectionString();
        var sqlServer = new ManagedEngineDatabaseConnection(
            EDatabaseEngine.SqlServer,
            new ConnectionSettings(EDatabaseEngine.SqlServer, "db.exemplo.local", 1433, "estoque", "analista", "segredo", ConnectTimeoutSeconds: 120, CommandTimeoutSeconds: 300),
            Logger.None).BuildConnectionString();

        Assert.Contains("ConnectionTimeout=90;DefaultCommandTimeout=600", mysql);
        Assert.Contains("Connect Timeout=120", sqlServer);
    }

    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Fact(DisplayName = "OK escapa ponto e vírgula e aspas duplas nos campos da conexão")]
    public void BuildConnectionString_SpecialCharacters_ShouldBeEscaped()
    {
        //Act
        var connectionString = Build(EDatabaseEngine.MySql, password: "a;b\"c");

        //Assert
        Assert.Contains("Password='a;b\"c'", connectionString);
    }

    /// <summary>RN-REDE-009: TCPS é outro protocolo, e a conferência do nome vai sempre escrita.</summary>
    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Theory(DisplayName = "OK o SSL do Oracle está no endereço, com a conferência do nome por modo")]
    [InlineData("disable", "//db.exemplo.local:2484/estoque")]
    [InlineData("require", "tcps://db.exemplo.local:2484/estoque?ssl_server_dn_match=false")]
    [InlineData("verify-ca", "tcps://db.exemplo.local:2484/estoque?ssl_server_dn_match=false")]
    [InlineData("verify-full", "tcps://db.exemplo.local:2484/estoque?ssl_server_dn_match=true")]
    [InlineData(null, "tcps://db.exemplo.local:2484/estoque?ssl_server_dn_match=true")]
    public void BuildConnectionString_ShouldBeOK_OracleSsl(string? mode, string dataSource)
    {
        //Arrange
        var ssl = new ConnectionSslSettings(SslMode: mode);

        //Act
        var withoutWallet = new System.Data.Common.DbConnectionStringBuilder { ConnectionString = Build(EDatabaseEngine.Oracle, port: 2484, ssl: ssl) };
        var withWallet = new System.Data.Common.DbConnectionStringBuilder { ConnectionString = Build(EDatabaseEngine.Oracle, port: 2484, ssl: ssl, walletLocation: "/tmp/carteira") };

        //Assert
        Assert.Equal(dataSource, withoutWallet["Data Source"]);
        Assert.False(withoutWallet.ContainsKey("Wallet_Location"));
        Assert.Equal("/tmp/carteira", withWallet["Wallet_Location"]);
    }

    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Theory(DisplayName = "OK o SSL do Firebird é o WireCrypt")]
    [InlineData("disable", "Disabled")]
    [InlineData("allow", "Enabled")]
    [InlineData("prefer", "Enabled")]
    [InlineData("require", "Required")]
    [InlineData(null, "Required")]
    public void BuildConnectionString_ShouldBeOK_FirebirdSsl(string? mode, string wireCrypt)
        => Assert.EndsWith($";WireCrypt={wireCrypt}", Build(EDatabaseEngine.Firebird, port: 3050, ssl: new ConnectionSslSettings(SslMode: mode)));

    [Trait("ManagedEngineDatabaseConnection", "BuildConnectionString")]
    [Fact(DisplayName = "Erro o SSL pedido a um banco que não o tem não some calado")]
    public void BuildConnectionString_ShouldBeError_SslNotApplied()
    {
        //Act
        var exception = Assert.Throws<SslFailureException>(() => Build(EDatabaseEngine.DuckDb, ssl: new ConnectionSslSettings(SslMode: "require")));

        //Assert
        Assert.Equal("O SSL desta conexão não foi aplicado: o Prism não sabe usá-lo no DuckDb.", exception.Message);
    }

    /// <summary>A conexão gravada antes da RN-REDE-009 não passou pelo formulário, e abria em claro.</summary>
    [Trait("ManagedEngineDatabaseConnection", "OpenAsync")]
    [Fact(DisplayName = "Erro a conexão gravada com um SSL que o banco não cumpre é recusada ao conectar")]
    public async Task OpenAsync_ShouldBeConnectionFailed_WhenTheSslIsRefused()
    {
        //Arrange
        var client = new ManagedEngineDatabaseClient(EDatabaseEngine.Oracle, Logger.None);

        //Act
        var opened = await client.OpenAsync(new ConnectionSettings(EDatabaseEngine.Oracle, "db.exemplo.local", 1521, "estoque", "analista", "segredo", Ssl: new ConnectionSslSettings(SslMode: "prefer")), CancellationToken.None);

        //Assert
        Assert.True(opened.IsFailure);
        Assert.Equal(EDatabaseFailure.ConnectionFailed, opened.Error.Kind);
        Assert.Equal("O Oracle não negocia SSL: a porta é só TCP ou só TCPS. Escolha disable, require, verify-ca ou verify-full.", opened.Error.Message);
    }

    [Trait("ManagedEngineDatabaseConnection", "OracleCauseText")]
    [Fact(DisplayName = "OK a falha do Oracle leva as causas de dentro, sem repetir")]
    public void OracleCauseText_ShouldBeOK()
    {
        //Arrange
        var inner = new InvalidOperationException("ORA-29003: SSL transport detected mismatched server certificate.", new InvalidOperationException("The remote certificate was rejected."));

        //Act
        var text = ManagedEngineDatabaseConnection.OracleCauseText(new InvalidOperationException("ORA-50201: Failed to connect", inner));
        var repeated = ManagedEngineDatabaseConnection.OracleCauseText(new InvalidOperationException("ORA-01017: invalid credential", new InvalidOperationException("ORA-01017: invalid credential")));

        //Assert
        Assert.Equal("ORA-50201: Failed to connect: ORA-29003: SSL transport detected mismatched server certificate.: The remote certificate was rejected.", text);
        Assert.Equal("ORA-01017: invalid credential", repeated);
    }

    [Trait("ManagedEngineDatabaseConnection", "OpenAsync")]
    [Theory(DisplayName = "Erro conexão gravada de um banco em que o Prism ainda não conecta")]
    [InlineData(EDatabaseEngine.BigQuery, "O Prism ainda não conecta no Google BigQuery.")]
    [InlineData(EDatabaseEngine.Databricks, "O Prism ainda não conecta no Databricks.")]
    public async Task OpenAsync_ShouldBeConnectionFailed_WhenTheEngineIsComingSoon(EDatabaseEngine engine, string message)
    {
        //Arrange
        var client = new ManagedEngineDatabaseClient(engine, Logger.None);

        //Act
        var opened = await client.OpenAsync(new ConnectionSettings(engine, "db.exemplo.local", 443, "estoque", "analista", "segredo"), CancellationToken.None);

        //Assert
        Assert.True(opened.IsFailure);
        Assert.Equal(EDatabaseFailure.ConnectionFailed, opened.Error.Kind);
        Assert.Equal(message, opened.Error.Message);
    }

    /// <summary>RN-CAT-001: `generated` é palavra reservada do MySQL e `comment`, do Oracle: como apelido de coluna, o banco recusava a lista inteira.</summary>
    [Trait("ManagedEngineDatabaseConnection", "GetColumnsAsync")]
    [Theory(DisplayName = "OK a consulta das colunas não usa palavra reservada do banco como apelido")]
    [InlineData(EDatabaseEngine.MySql)]
    [InlineData(EDatabaseEngine.MariaDb)]
    [InlineData(EDatabaseEngine.Oracle)]
    public void ColumnsSql_ShouldNotUseReservedAliases(EDatabaseEngine engine)
    {
        //Arrange
        var settings = new ConnectionSettings(engine, "db.exemplo.local", 1, "estoque", "analista", "segredo");
        AdoDatabaseConnection[] connections = [new ManagedEngineDatabaseConnection(engine, settings, Logger.None), new MySqlDatabaseConnection(settings, Logger.None)];

        //Act
        var queries = connections.Select(connection => (string)connection.GetType().GetProperty("ColumnsSql", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(connection)!);

        //Assert
        Assert.All(queries, sql => Assert.DoesNotMatch(@"(?i)\bAS (generated|comment)\b", sql));
    }
}
