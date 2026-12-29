using Microsoft.Extensions.DependencyInjection;
using Prism.Infrastructure;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Drivers.Models;
using Prism.Infrastructure.Drivers.Services;
using Prism.Infrastructure.Vault.Services;
using Prism.IntegrationTesting.Api.Support;
using Prism.IntegrationTesting.Configurations;
using Prism.TestingCore.Extensions;
using System.Runtime.Loader;

namespace Prism.IntegrationTesting.Infrastructure.Drivers;

/// <summary>
/// Os drivers que dependem de outros pacotes (SQL Server, DuckDB e ClickHouse), com o catálogo de verdade e os pacotes de verdade: a
/// instalação confere o hash e o tamanho de cada um, e o reinício carrega o driver. Um pacote a menos aparece aqui como a falha de carga
/// que a pessoa veria ao conectar. O DuckDB abre um banco de verdade, num arquivo; os outros dois não têm servidor neste teste, e a prova é
/// a tentativa chegar à rede: a recusa é a da porta fechada, e não a de um assembly que falta.
/// </summary>
[TestFixture]
public sealed partial class RealDriversTests
{
    private const string ServerPassword = "senha-que-nao-chega-a-lugar-nenhum";

    private static readonly string Platform = OperatingSystem.IsWindows() ? "win-x64" : OperatingSystem.IsMacOS() ? "osx-arm64" : "linux-x64";
    private static readonly string[] DriverIDs = ["sql-server", "duckdb", "clickhouse"];

    private string _driversDirectory = null!;
    private PackageServer _server = null!;
    private ServiceProvider _provider = null!;

    [OneTimeSetUp]
    public async Task InstallAndRestartAsync()
    {
        _driversDirectory = NuGetCache.CreateDriversDirectory();
        _server = await PackageServer.StartAsync(NuGetCache.ServeAsync);

        await using (var installing = CreateProvider(Platform, _driversDirectory))
            foreach (var driverID in DriverIDs)
                await InstallAsync(installing, driverID);

        // O driver só vale na partida seguinte (RN-DRIVER-005): é este provedor que confere a pasta e carrega o assembly.
        _provider = CreateProvider(Platform, _driversDirectory);
    }

    [OneTimeTearDown]
    public async Task StopAsync()
    {
        await _provider.DisposeAsync();
        await _server.DisposeAsync();
    }

    private ServiceProvider CreateProvider(string platform, string directory)
        => new ServiceCollection().AddInfrastructure(Path.Combine(Path.GetTempPath(), "prism-tests-sem-cofre")).UseDriverSource(_server.Address, platform: platform, directory: directory).BuildServiceProvider();

    private static async Task<DriverInfo> InstallAsync(ServiceProvider provider, string driverID)
    {
        var drivers = provider.GetRequiredService<IDriverService>();
        Assert.That(drivers.Install(driverID, acceptedLicense: true).IsSuccess, Is.True, driverID);

        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(2));
        while (drivers.Find(driverID)!.State == EDriverState.Installing)
            await Task.Delay(20, timeout.Token);

        var driver = drivers.Find(driverID)!;
        Assert.That(driver.State, Is.EqualTo(EDriverState.Installed), $"{driverID}: {driver.Error?.Detail} (o pacote falta no cache do NuGet? rode o restore da solução)");

        return driver;
    }

    private IDatabaseClient Client(EDatabaseEngine engine)
        => _provider.GetServices<IDatabaseClient>().Single(client => client.Engine == engine);

    /// <summary>As plataformas que esta máquina não roda também são conferidas: hash, tamanho e entradas de cada pacote do catálogo.</summary>
    [Test]
    public async Task Install_EveryPlatform_MatchesTheRealPackages([Values("win-x64", "linux-x64", "osx-arm64")] string platform, [Values("sql-server", "duckdb", "clickhouse")] string driverID)
    {
        if (platform == Platform)
            Assert.Pass("A desta plataforma foi instalada antes dos testes.");

        var directory = Directory.CreateTempSubdirectory("prism-tests-drivers-").FullName;
        try
        {
            await using var provider = CreateProvider(platform, directory);
            var driver = await InstallAsync(provider, driverID);

            Assert.That(driver.RestartRequired, Is.True);
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Test]
    public async Task DuckDb_OpensAFile_AndAnswersQueriesParametersAndTheCatalog()
    {
        var file = Path.Combine(_driversDirectory, "prova.duckdb");
        var settings = new ConnectionSettings(EDatabaseEngine.DuckDb, "localhost", 1, file, "duckdb", ServerPassword);

        var opened = await Client(EDatabaseEngine.DuckDb).OpenAsync(settings, CancellationToken.None);
        Assert.That(opened.IsSuccess, Is.True, opened.IsFailure ? opened.Error.Message : null);
        await using var connection = opened.Value;

        foreach (var sql in new[] { "CREATE TABLE pedido (numero INTEGER PRIMARY KEY, nome VARCHAR)", "INSERT INTO pedido VALUES (1, 'um'), (2, 'dois')" })
        {
            var ran = await connection.ExecuteAsync(sql, CancellationToken.None);
            Assert.That(ran.IsSuccess, Is.True, ran.IsFailure ? ran.Error.Message : null);
        }

        var page = await connection.ExecuteAsync("SELECT nome FROM pedido WHERE numero = ? AND nome = ?", 10, CancellationToken.None, [new QueryParameter(EQueryParameterType.Number, "2"), new QueryParameter(EQueryParameterType.Text, "dois")]);
        Assert.That(page.IsSuccess, Is.True, page.IsFailure ? page.Error.Message : null);
        Assert.That(page.Value.Page!.Rows, Is.EqualTo(new[] { new[] { "dois" } }));

        var schemas = await connection.GetSchemasAsync(CancellationToken.None);
        Assert.That(schemas.IsSuccess, Is.True, schemas.IsFailure ? schemas.Error.Message : null);
        Assert.That(schemas.Value.Select(schema => schema.Name), Does.Contain("main"));
        Assert.That(connection.ServerVersion, Is.Not.Empty);
    }

    /// <summary>
    /// RN-CAT-012: o catálogo do DuckDB guarda a expressão da coluna calculada no lugar do padrão, e quem separa as duas é o texto da tabela que ele mesmo escreve.
    /// Os nomes daqui são os que confundiriam a procura: um dentro do outro, com espaço, com aspa, e uma palavra reservada.
    /// </summary>
    [Test]
    public async Task DuckDb_TellsTheComputedColumnFromTheDefault()
    {
        var file = Path.Combine(_driversDirectory, "calculadas.duckdb");
        var opened = await Client(EDatabaseEngine.DuckDb).OpenAsync(new ConnectionSettings(EDatabaseEngine.DuckDb, "localhost", 1, file, "duckdb", ServerPassword), CancellationToken.None);
        Assert.That(opened.IsSuccess, Is.True, opened.IsFailure ? opened.Error.Message : null);
        await using var connection = opened.Value;

        foreach (var sql in new[]
        {
            """
            CREATE TABLE t (dobro INTEGER GENERATED ALWAYS AS (a * 2), a INTEGER DEFAULT 1, total DECIMAL(10,2) DEFAULT 0, "valor total" DECIMAL(10,2) AS (a * 3),
                            subtotal DECIMAL(10,2) AS (a * 4), "as""pa" INTEGER AS (a), "select" INTEGER AS (a), lista INTEGER[] AS ([a]), nome VARCHAR DEFAULT 'x GENERATED ALWAYS AS(')
            """,
            "CREATE SCHEMA outro",
            "CREATE TABLE outro.t (dobro INTEGER DEFAULT 1)",
            "CREATE VIEW v AS SELECT * FROM t"
        })
        {
            var ran = await connection.ExecuteAsync(sql, CancellationToken.None);
            Assert.That(ran.IsSuccess, Is.True, ran.IsFailure ? ran.Error.Message : null);
        }

        var columns = await connection.GetColumnsAsync("main", "t", CancellationToken.None);
        var other = await connection.GetColumnsAsync("outro", "t", CancellationToken.None);
        var view = await connection.GetColumnsAsync("main", "v", CancellationToken.None);

        Assert.That(columns.IsSuccess, Is.True, columns.IsFailure ? columns.Error.Message : null);
        Assert.That(columns.Value.Where(column => column.Generated == ColumnGeneration.Always).Select(column => column.Name), Is.EqualTo(new[] { "dobro", "valor total", "subtotal", "as\"pa", "select", "lista" }));
        Assert.That(columns.Value.Where(column => column.Generated is null).Select(column => (column.Name, column.DefaultValue)), Is.EqualTo(new[] { ("a", "1"), ("total", "0"), ("nome", "'x GENERATED ALWAYS AS('") }));
        Assert.That(columns.Value[0].DefaultValue, Is.EqualTo("CAST((a * 2) AS INTEGER)"));
        Assert.That(columns.Value.Any(column => column.Identity), Is.False);
        Assert.That(other.Value.Single().Generated, Is.Null);
        Assert.That(view.Value.Select(column => column.Generated), Is.All.Null);
    }

    /// <summary>
    /// RN-SQL-024: o `USE` e o `SET schema` do DuckDB trocam o banco da sessão, e com ele a tabela de um nome com o esquema escrito. O resultado guardado de antes
    /// não se edita nem gera SQL, e o alvo do atual sai do catálogo lido na própria sessão antes do comando: a conexão à parte abre o arquivo da conexão, onde a tabela é outra.
    /// </summary>
    [TestCase("USE outro")]
    [TestCase("SET schema = 'outro.main'")]
    public async Task DuckDb_AfterTheDatabaseChanges_TheKeptResultIsLocked_AndTheCurrentOneIsOfTheNewDatabase(string change)
    {
        var (file, other) = (Path.Combine(_driversDirectory, $"{Guid.NewGuid():N}.duckdb"), Path.Combine(_driversDirectory, $"{Guid.NewGuid():N}.duckdb"));
        var service = _provider.GetRequiredService<IDatabaseSessionService>();
        var opened = await service.OpenAsync(Guid.NewGuid(), new ConnectionSettings(EDatabaseEngine.DuckDb, "localhost", 1, file, "duckdb", ServerPassword), _provider.GetRequiredService<IVaultService>().Generation, CancellationToken.None);
        Assert.That(opened.IsSuccess, Is.True, opened.IsFailure ? opened.Error.Message : null);
        var session = opened.Value.ID;
        async Task<QueryPage?> RunAsync(string sql, params Guid[] keep)
        {
            var ran = await service.ExecuteAsync(session, sql, null, QueryPaging.DefaultPageSize, false, keep, CancellationToken.None);
            Assert.That(ran.IsSuccess, Is.True, ran.IsFailure ? $"{sql}: {ran.Error.Message}" : null);

            return ran.Value.Page;
        }

        await RunAsync($"ATTACH '{other}' AS outro");
        await RunAsync("CREATE TABLE main.pedido (id INTEGER PRIMARY KEY, status VARCHAR)");
        await RunAsync("INSERT INTO main.pedido VALUES (1, 'daqui')");
        await RunAsync("CREATE TABLE outro.main.pedido (id INTEGER PRIMARY KEY, status VARCHAR)");
        await RunAsync("CREATE TABLE outro.main.so_la (id INTEGER PRIMARY KEY, status VARCHAR)");
        await RunAsync("INSERT INTO outro.main.pedido VALUES (1, 'do outro')");
        var kept = (await RunAsync("SELECT id, status FROM main.pedido"))!;
        await RunAsync(change, kept.ResultID!.Value);

        var target = await service.GetEditTargetAsync(session, kept.ResultID.Value, null, CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, kept.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "gravada")])], CancellationToken.None);
        var now = (await RunAsync("SELECT id, status FROM main.pedido"))!;
        var onlyThere = (await RunAsync("SELECT id, status FROM so_la"))!;
        var current = await service.GetEditTargetAsync(session, onlyThere.ResultID!.Value, null, CancellationToken.None);
        await service.CloseAsync(session);

        Assert.That((kept.Rows[0][1], now.Rows[0][1]), Is.EqualTo(("daqui", "do outro")));
        Assert.That((target.IsFailure, saved.IsFailure), Is.EqualTo((true, true)));
        Assert.That((target.Error.Kind, saved.Error.Kind), Is.EqualTo((EDatabaseFailure.ResultChanged, EDatabaseFailure.ResultChanged)));
        Assert.That(saved.Error.Message, Does.Contain("pode ter trocado o que pedido quer dizer nesta sessão"));
        Assert.That(current.IsSuccess, Is.True, current.IsFailure ? current.Error.Message : null);
        Assert.That((current.Value.Tables.Single().Schema, current.Value.Tables.Single().Name, current.Value.Tables.Single().Kind), Is.EqualTo(("main", "so_la", EditTableKind.Table)));
    }

    [TestCase(EDatabaseEngine.SqlServer, "Microsoft.Data.SqlClient")]
    [TestCase(EDatabaseEngine.ClickHouse, "ClickHouse.Driver")]
    public async Task Open_OnClosedPort_ReachesTheNetwork(EDatabaseEngine engine, string assemblyName)
    {
        var settings = new ConnectionSettings(engine, "127.0.0.1", 1, "banco", "usuario", ServerPassword, ConnectTimeoutSeconds: 5);

        var opened = await Client(engine).OpenAsync(settings, CancellationToken.None);

        Assert.That(opened.IsFailure, Is.True);
        Assert.That(opened.Error.Kind, Is.EqualTo(EDatabaseFailure.ConnectionFailed));
        Assert.That(opened.Error.Message, Does.Not.Contain("assembly").And.Not.Contain("type initializer").And.Not.Contain("não foi encontrado"));
        Assert.That(opened.Error.Message, Does.Contain("network").Or.Contain("refused").Or.Contain("127.0.0.1"));
        Assert.That(AssemblyLoadContext.Default.Assemblies.Single(assembly => assembly.GetName().Name == assemblyName).Location, Does.StartWith(_driversDirectory));
    }
}
