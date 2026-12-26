using CSharpFunctionalExtensions;
using Microsoft.Extensions.Time.Testing;
using Moq;
using Prism.Application.Common.Protections;
using Prism.Application.Connections.Domain;
using Prism.Application.Connections.Features.UpdateConnection;
using Prism.Application.Connections.Models;
using Prism.Application.Connections.Models.Dtos;
using Prism.Application.Connections.Queries;
using Prism.Application.Connections.Repositories;
using Prism.Application.Folders.Models;
using Prism.Core.Api.Models.Dtos;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Vault.Models;
using Prism.TestingCore.Fakers.Connections;
using Prism.TestingCore.Fakers.Vault;
using System.Net;

namespace Prism.UnitTesting.Connections;

public sealed class UpdateConnectionHandlerTests
{
    private readonly Mock<IConnectionQueries> _connectionQueries = new();
    private readonly Mock<IConnectionRepository> _connectionRepository = new();
    private readonly FakeTimeProvider _timeProvider = new(new DateTimeOffset(2026, 10, 9, 12, 0, 0, TimeSpan.Zero));

    /// <summary>As proteções que valem para uma conexão sem nenhuma (RN-PROT-004).</summary>
    private static readonly EffectiveProtections NoProtections = new(false, null, null, null);

    private static Result<VaultConnectionRecord?, EVaultError> Found(VaultConnectionRecord record)
        => Result.Success<VaultConnectionRecord?, EVaultError>(record);

    /// <summary>RN-CONN-004: sem senha no pedido, a gravada segue valendo.</summary>
    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "OK senha omitida mantém a gravada, e a criação também")]
    public async Task Handle_ShouldBeOK_WithoutPassword()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var stored = VaultFakers.CreateConnection(password: "senha-gravada");
        var folderID = Guid.CreateVersion7();
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid(iD: stored.ID, folderID: folderID, name: "  Novo   Nome ", engine: EDatabaseEngine.Db2, host: " db2.local ", port: 50000, environmentName: "Homologação", environmentColor: "#00FF00");
        Connection? updated = null;
        _connectionQueries.Setup(q => q.GetRecordByID(stored.ID, cancellationToken)).ReturnsAsync(Found(stored));
        _connectionRepository.Setup(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken)).Callback<Connection, string?, string?, CancellationToken>((connection, _, _, _) => updated = connection).ReturnsAsync(Result.Success<EffectiveProtections, ApiErrorDto>(NoProtections));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        Assert.NotNull(updated);
        Assert.Equal(stored.ID, updated.ID);
        Assert.Equal("senha-gravada", updated.Password);
        Assert.Equal(stored.CreatedAt, updated.CreatedAt);
        Assert.Equal(_timeProvider.GetUtcNow().UtcDateTime, updated.UpdatedAt);
        Assert.Equal(folderID, updated.FolderID);
        Assert.Equal("Novo Nome", updated.Name);
        Assert.Equal(EDatabaseEngine.Db2, updated.Engine);
        Assert.Equal("db2.local", updated.Host);
        Assert.Equal(50000, updated.Port);
        Assert.Equal("Homologação", updated.EnvironmentName);
        Assert.Equal(stored.ID, result.Value.ID);
        Assert.Equal("Novo Nome", result.Value.Name);
        Assert.True(result.Value.HasPassword);
        Assert.Equal(stored.CreatedAt, result.Value.CreatedAt);
        _connectionQueries.Verify(q => q.GetRecordByID(stored.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(updated, null, null, cancellationToken), Times.Once);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }

    /// <summary>RN-REDE-009: renomear e mover mandam a conexão inteira, e a gravada antes da regra não fica presa.</summary>
    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Theory(DisplayName = "O SSL que o banco não cumpre: a gravada antes da regra ainda muda de nome, e a que o muda é recusada")]
    [InlineData("nome", true)]
    [InlineData("modo", false)]
    [InlineData("host", false)]
    [InlineData("banco", false)]
    [InlineData("tunel", false)]
    [InlineData("motor", false)]
    public async Task Handle_SslOfTheEngine(string change, bool accepted)
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var stored = VaultFakers.CreateConnection(engine: EDatabaseEngine.Oracle, host: "ora.local", database: "erp") with { Ssl = new ConnectionSslSettings(SslMode: "prefer") };
        if (change == "motor")
            stored = stored with { Engine = EDatabaseEngine.PostgreSql };
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid(iD: stored.ID, name: "Novo Nome", engine: EDatabaseEngine.Oracle, host: change == "host" ? "ora2.local" : " ora.local ", database: change == "banco" ? "erp2" : "erp") with
        {
            Ssl = new ConnectionSslSettings(SslMode: change == "modo" ? "allow" : " PREFER "),
            Proxy = change == "tunel" ? new ConnectionProxyInputDto { Host = "socks.local", Port = 1080 } : null
        };
        _connectionQueries.Setup(q => q.GetRecordByID(stored.ID, cancellationToken)).ReturnsAsync(Found(stored));
        _connectionRepository.Setup(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken)).ReturnsAsync(Result.Success<EffectiveProtections, ApiErrorDto>(NoProtections));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.Equal(accepted, result.IsSuccess);
        _connectionRepository.Verify(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken), accepted ? Times.Once : Times.Never);
        if (!accepted)
        {
            Assert.Equal(HttpStatusCode.UnprocessableEntity, result.Error.StatusCode);
            Assert.Equal("CONNECTION_INVALID", result.Error.Type);
            Assert.Equal(["CONNECTION_INVALID"], ((Dictionary<string, string[]>)result.Error.Extensions["errorCodes"]!)["Ssl"]);
        }
    }

    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "OK senha enviada troca a gravada")]
    public async Task Handle_ShouldBeOK_WithPassword()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var stored = VaultFakers.CreateConnection(password: "senha-gravada");
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid(iD: stored.ID, password: "senha-nova");
        Connection? updated = null;
        _connectionQueries.Setup(q => q.GetRecordByID(stored.ID, cancellationToken)).ReturnsAsync(Found(stored));
        _connectionRepository.Setup(r => r.Update(It.IsAny<Connection>(), "senha-nova", null, cancellationToken)).Callback<Connection, string?, string?, CancellationToken>((connection, _, _, _) => updated = connection).ReturnsAsync(Result.Success<EffectiveProtections, ApiErrorDto>(NoProtections));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        Assert.Equal("senha-nova", updated!.Password);
        _connectionQueries.Verify(q => q.GetRecordByID(stored.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(updated, "senha-nova", null, cancellationToken), Times.Once);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }

    /// <summary>O cofre fechou entre a barreira e a leitura: a consulta carrega a falha, e a resposta é 401, e não 404.</summary>
    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "Erro cofre fechado na leitura")]
    public async Task Handle_ShouldBeError_ConnectionQueries_GetRecordByID_Locked()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid();
        _connectionQueries.Setup(q => q.GetRecordByID(command.ID, cancellationToken)).ReturnsAsync(Result.Failure<VaultConnectionRecord?, EVaultError>(EVaultError.Locked));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("VAULT_LOCKED", result.Error.Type);
        Assert.Equal(HttpStatusCode.Unauthorized, result.Error.StatusCode);
        _connectionQueries.Verify(q => q.GetRecordByID(command.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(It.IsAny<Connection>(), It.IsAny<string?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }

    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "Erro conexão não existe")]
    public async Task Handle_ShouldBeError_ConnectionQueries_GetRecordByID_NotFound()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid();
        _connectionQueries.Setup(q => q.GetRecordByID(command.ID, cancellationToken)).ReturnsAsync(Result.Success<VaultConnectionRecord?, EVaultError>(null));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("CONNECTION_NOT_FOUND", result.Error.Type);
        Assert.Equal(HttpStatusCode.NotFound, result.Error.StatusCode);
        _connectionQueries.Verify(q => q.GetRecordByID(command.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(It.IsAny<Connection>(), It.IsAny<string?>(), It.IsAny<string?>(), It.IsAny<CancellationToken>()), Times.Never);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }

    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "Erro nome já existe na pasta, dito pela gravação")]
    public async Task Handle_ShouldBeError_ConnectionRepository_Update_AlreadyExists()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var stored = VaultFakers.CreateConnection();
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid(iD: stored.ID);
        _connectionQueries.Setup(q => q.GetRecordByID(stored.ID, cancellationToken)).ReturnsAsync(Found(stored));
        _connectionRepository.Setup(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken)).ReturnsAsync(Result.Failure<EffectiveProtections, ApiErrorDto>(ConnectionErrors.AlreadyExists(command.Name)));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("CONNECTION_ALREADY_EXISTS", result.Error.Type);
        Assert.Equal(HttpStatusCode.Conflict, result.Error.StatusCode);
        _connectionQueries.Verify(q => q.GetRecordByID(stored.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken), Times.Once);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }

    [Trait("UpdateConnectionHandler", "UpdateConnectionCommand")]
    [Fact(DisplayName = "Erro pasta não existe, dita pela gravação")]
    public async Task Handle_ShouldBeError_ConnectionRepository_Update_FolderNotFound()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var stored = VaultFakers.CreateConnection();
        var folderID = Guid.CreateVersion7();
        var command = ConnectionFakers.ReturnUpdateConnectionCommandValid(iD: stored.ID, folderID: folderID);
        _connectionQueries.Setup(q => q.GetRecordByID(stored.ID, cancellationToken)).ReturnsAsync(Found(stored));
        _connectionRepository.Setup(r => r.Update(It.IsAny<Connection>(), null, null, cancellationToken)).ReturnsAsync(Result.Failure<EffectiveProtections, ApiErrorDto>(FolderErrors.NotFound(folderID)));
        var handler = new UpdateConnectionHandler(_connectionQueries.Object, _connectionRepository.Object, _timeProvider);

        //Act
        var result = await handler.Handle(command, cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("FOLDER_NOT_FOUND", result.Error.Type);
        Assert.Equal(HttpStatusCode.NotFound, result.Error.StatusCode);
        _connectionQueries.Verify(q => q.GetRecordByID(stored.ID, cancellationToken), Times.Once);
        _connectionRepository.Verify(r => r.Update(It.Is<Connection>(connection => connection.FolderID == folderID), null, null, cancellationToken), Times.Once);
        _connectionQueries.VerifyNoOtherCalls();
        _connectionRepository.VerifyNoOtherCalls();
    }
}
