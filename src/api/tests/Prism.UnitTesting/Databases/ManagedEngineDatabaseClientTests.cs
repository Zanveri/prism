using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;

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
        string password = "segredo")
        => new ManagedEngineDatabaseConnection(engine, new ConnectionSettings(engine, host, port, database, userName, password), Logger.None).BuildConnectionString();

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
}
