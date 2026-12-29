using CSharpFunctionalExtensions;
using Microsoft.Extensions.DependencyInjection;
using Prism.Infrastructure;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Vault.Services;
using Prism.IntegrationTesting.Configurations;
using Prism.TestingCore.Extensions;

namespace Prism.IntegrationTesting.Infrastructure.Databases;

/// <summary>
/// RN-EDIT-024 a 026 e RN-GRADE-020: de onde vêm as colunas de um resultado cujo `FROM` não é uma tabela comum, contra o banco de verdade. É o que o "Gerar
/// SQL" pergunta (`edit-target`): a tabela com colunas ocultas, o sinônimo e, no Informix, a de outro banco. Cada fixture monta um esquema só dele e o apaga
/// no fim.
/// </summary>
public abstract class SelectOriginTests
{
    private readonly List<Guid> _sessions = [];
    private ServiceProvider _provider = null!;
    private IVaultService _vault = null!;

    protected abstract EDatabaseEngine Engine { get; }

    protected ConnectionSettings Settings { get; private set; } = null!;

    protected IDatabaseSessionService Service { get; private set; } = null!;

    protected IDatabaseClient Client { get; private set; } = null!;

    protected abstract Task<ConnectionSettings> StartDatabaseAsync();

    protected abstract Task CreateAsync();

    protected abstract Task DropAsync();

    [OneTimeSetUp]
    public async Task StartAsync()
    {
        Settings = await StartDatabaseAsync();

        var services = new ServiceCollection().AddInfrastructure(Directory.CreateTempSubdirectory("prism-origin-").FullName);
        services.UseDriverSource(directory: await IbmDriverSingleton.GetDirectoryAsync());
        _provider = services.BuildServiceProvider();
        _vault = _provider.GetRequiredService<IVaultService>();
        Service = _provider.GetRequiredService<IDatabaseSessionService>();
        Client = _provider.GetServices<IDatabaseClient>().Single(client => client.Engine == Engine);

        await CreateAsync();
    }

    [OneTimeTearDown]
    public async Task StopAsync()
    {
        try
        {
            await DropAsync();
        }
        finally
        {
            await _provider.DisposeAsync();
        }
    }

    /// <summary>Fecha as sessões do teste: o Informix Developer Edition aceita só 25 no servidor inteiro.</summary>
    [TearDown]
    public async Task CloseSessionsAsync()
    {
        foreach (var session in _sessions)
            await Service.CloseAsync(session);

        _sessions.Clear();
    }

    protected static T Value<T>(Result<T, DatabaseFailure> result)
    {
        Assert.That(result.IsSuccess, Is.True, result.IsFailure ? $"{result.Error.Kind}: {result.Error.Message}" : null);

        return result.Value;
    }

    /// <param name="database">O banco da sessão; nulo é o das <see cref="Settings"/>.</param>
    protected async Task<Guid> OpenSessionAsync(string? database = null)
    {
        var session = Value(await Service.OpenAsync(Guid.NewGuid(), database is null ? Settings : Settings with { Database = database }, _vault.Generation, CancellationToken.None)).ID;
        _sessions.Add(session);

        return session;
    }

    /// <param name="keep">Os resultados que a sessão continua guardando depois deste comando, como os de um script (RN-SQL-024).</param>
    protected async Task<QueryPage> ReadAsync(Guid session, string sql, params Guid[] keep)
    {
        var read = await Service.ExecuteAsync(session, sql, filter: null, QueryPaging.DefaultPageSize, readOnly: false, keep, CancellationToken.None);
        Assert.That(read.IsSuccess, Is.True, read.IsFailure ? $"{sql}\n{read.Error.Message}" : null);

        return read.Value.Page!;
    }

    /// <summary>O comando executado e o alvo dele, como a tela o pede na primeira tentativa de editar ou no "Gerar SQL".</summary>
    protected async Task<Result<EditTarget, DatabaseFailure>> TargetAsync(Guid session, string sql)
        => await Service.GetEditTargetAsync(session, (await ReadAsync(session, sql)).ResultID!.Value, null, CancellationToken.None);

    protected async Task<EditTarget> KnownTargetAsync(Guid session, string sql)
    {
        var target = await TargetAsync(session, sql);
        Assert.That(target.IsSuccess, Is.True, target.IsFailure ? $"{sql}\n{target.Error.Message}" : null);

        return target.Value;
    }

    protected Task RunAsync(params string[] commands)
        => RunInAsync(Settings, commands);

    protected async Task RunInAsync(ConnectionSettings settings, params string[] commands)
    {
        await using var connection = Value(await Client.OpenAsync(settings, CancellationToken.None));

        foreach (var sql in commands)
        {
            var outcome = await connection.ExecuteAsync(sql, CancellationToken.None);
            Assert.That(outcome.IsSuccess, Is.True, outcome.IsFailure ? $"{sql}\n{outcome.Error.Message}" : null);
        }
    }

    /// <summary>As colunas do alvo pela tabela e pelo nome nela: o que o "Gerar SQL" escreve.</summary>
    protected static string?[] BaseColumns(EditTarget target)
        => [.. target.Columns.Select(column => column.BaseColumn)];
}
