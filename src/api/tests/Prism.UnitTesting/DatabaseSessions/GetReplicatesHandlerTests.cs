using CSharpFunctionalExtensions;
using Moq;
using Prism.Application.DatabaseSessions.Features.GetReplicates;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using System.Net;

namespace Prism.UnitTesting.DatabaseSessions;

public sealed class GetReplicatesHandlerTests
{
    private readonly Mock<IDatabaseSessionService> _databaseSessionService = new();

    [Trait("GetReplicatesHandler", "GetReplicatesCommand")]
    [Fact(DisplayName = "OK devolve os replicates do servidor")]
    public async Task Handle_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        var value = new ReplicatesInfo(true, true, true, "g_matriz", []);
        _databaseSessionService.Setup(s => s.GetReplicatesAsync(sessionID, cancellationToken)).ReturnsAsync(Result.Success<ReplicatesInfo, DatabaseFailure>(value));
        var handler = new GetReplicatesHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetReplicatesCommand(sessionID), cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        Assert.Same(value, result.Value);
        _databaseSessionService.Verify(s => s.GetReplicatesAsync(sessionID, cancellationToken), Times.Once);
        _databaseSessionService.VerifyNoOtherCalls();
    }

    [Trait("GetReplicatesHandler", "GetReplicatesCommand")]
    [Fact(DisplayName = "Erro sessão não existe")]
    public async Task Handle_ShouldBeError_DatabaseSessionService_GetReplicatesAsync_SessionNotFound()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        _databaseSessionService.Setup(s => s.GetReplicatesAsync(sessionID, cancellationToken)).ReturnsAsync(Result.Failure<ReplicatesInfo, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.SessionNotFound, "A sessão com o banco não existe ou já foi fechada.")));
        var handler = new GetReplicatesHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetReplicatesCommand(sessionID), cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("DATABASE_SESSION_NOT_FOUND", result.Error.Type);
        Assert.Equal(HttpStatusCode.NotFound, result.Error.StatusCode);
        _databaseSessionService.Verify(s => s.GetReplicatesAsync(sessionID, cancellationToken), Times.Once);
        _databaseSessionService.VerifyNoOtherCalls();
    }

    [Trait("GetReplicatesHandler", "GetReplicatesCommand")]
    [Fact(DisplayName = "Erro o banco recusou a consulta de catálogo, com a mensagem dele")]
    public async Task Handle_ShouldBeError_DatabaseSessionService_GetReplicatesAsync_ExecutionFailed()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        _databaseSessionService.Setup(s => s.GetReplicatesAsync(sessionID, cancellationToken)).ReturnsAsync(Result.Failure<ReplicatesInfo, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ExecutionFailed, "No SELECT permission for syscdrrepl.", "42501")));
        var handler = new GetReplicatesHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetReplicatesCommand(sessionID), cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("SQL_EXECUTION_FAILED", result.Error.Type);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, result.Error.StatusCode);
        Assert.Equal("No SELECT permission for syscdrrepl.", result.Error.Detail);
        Assert.Equal("42501", result.Error.Extensions["sqlState"]);
    }
}
