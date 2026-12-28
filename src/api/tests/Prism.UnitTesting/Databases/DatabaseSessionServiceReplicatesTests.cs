using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Serilog.Core;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-REPL-001: os replicates são só do Informix; nos outros bancos o serviço de sessões recusa sem ir ao banco. É a mesma classe do
/// `DatabaseSessionServiceTests`, em outro arquivo.
/// </summary>
public sealed partial class DatabaseSessionServiceTests
{
    [Trait("DatabaseSessionService", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK no Informix devolve o que a conexão leu")]
    public async Task GetReplicates_ShouldReadTheConnection_OnInformix()
    {
        //Arrange
        var service = new DatabaseSessionService([new ReplicatingClient(_connection)], _vault.Object, _clock, Logger.None);
        var session = (await service.OpenAsync(Guid.NewGuid(), Settings with { Engine = EDatabaseEngine.Informix }, 0, CancellationToken.None)).Value;

        //Act
        var read = await service.GetReplicatesAsync(session.ID, CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.Same(ReplicatesInfo.NotConfigured, read.Value);
    }

    [Trait("DatabaseSessionService", "GetReplicatesAsync")]
    [Fact(DisplayName = "Erro em outro banco a recusa diz que os replicates existem apenas no Informix")]
    public async Task GetReplicates_ShouldRefuse_OnAnotherEngine()
    {
        //Arrange
        var service = CreateService();
        var session = await OpenAsync(service);

        //Act
        var read = await service.GetReplicatesAsync(session.ID, CancellationToken.None);

        //Assert
        Assert.True(read.IsFailure);
        Assert.Equal(EDatabaseFailure.ExecutionFailed, read.Error.Kind);
        Assert.Equal("Os replicates existem apenas no Informix.", read.Error.Message);
    }

    [Trait("DatabaseSessionService", "GetReplicatesAsync")]
    [Fact(DisplayName = "Erro sessão não existe")]
    public async Task GetReplicates_ShouldBeError_WhenTheSessionDoesNotExist()
    {
        //Arrange
        var service = CreateService();

        //Act
        var read = await service.GetReplicatesAsync(Guid.CreateVersion7(), CancellationToken.None);

        //Assert
        Assert.True(read.IsFailure);
        Assert.Equal(EDatabaseFailure.SessionNotFound, read.Error.Kind);
    }

    private sealed class ReplicatingClient(FakeConnection connection) : IDatabaseClient
    {
        public EDatabaseEngine Engine => EDatabaseEngine.Informix;

        public Task<Result<IDatabaseConnection, DatabaseFailure>> OpenAsync(ConnectionSettings settings, CancellationToken cancellationToken)
            => Task.FromResult(Result.Success<IDatabaseConnection, DatabaseFailure>(connection));
    }
}
