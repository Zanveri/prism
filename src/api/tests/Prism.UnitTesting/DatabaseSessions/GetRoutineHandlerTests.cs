using CSharpFunctionalExtensions;
using Moq;
using Prism.Application.DatabaseSessions.Features.GetRoutine;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using System.Net;

namespace Prism.UnitTesting.DatabaseSessions;

public sealed class GetRoutineHandlerTests
{
    private readonly Mock<IDatabaseSessionService> _databaseSessionService = new();

    [Trait("GetRoutineHandler", "GetRoutineCommand")]
    [Fact(DisplayName = "OK devolve a rotina, com o esquema, o nome, o tipo e o identificador do pedido")]
    public async Task Handle_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        const string schema = "loja";
        const string routine = "soma";
        RoutineInfo value = new("soma", RoutineKind.Function, "16389", "(integer)", "sql", "integer", null, "CREATE FUNCTION loja.soma(a integer)...", null, [new RoutineParameterInfo(1, "a", "integer", RoutineParameterMode.In, "1")]);
        _databaseSessionService.Setup(s => s.GetRoutineAsync(sessionID, schema, routine, RoutineKind.Function, "16389", cancellationToken)).ReturnsAsync(Result.Success<RoutineInfo, DatabaseFailure>(value));
        var handler = new GetRoutineHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetRoutineCommand(sessionID, schema, routine, RoutineKind.Function, "16389"), cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        Assert.Same(value, result.Value);
        _databaseSessionService.Verify(s => s.GetRoutineAsync(sessionID, schema, routine, RoutineKind.Function, "16389", cancellationToken), Times.Once);
        _databaseSessionService.VerifyNoOtherCalls();
    }

    [Trait("GetRoutineHandler", "GetRoutineCommand")]
    [Fact(DisplayName = "Erro sessão não existe")]
    public async Task Handle_ShouldBeError_DatabaseSessionService_GetRoutineAsync_SessionNotFound()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        const string schema = "loja";
        const string routine = "soma";
        _databaseSessionService.Setup(s => s.GetRoutineAsync(sessionID, schema, routine, RoutineKind.Function, "16389", cancellationToken)).ReturnsAsync(Result.Failure<RoutineInfo, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.SessionNotFound, "A sessão com o banco não existe ou já foi fechada.")));
        var handler = new GetRoutineHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetRoutineCommand(sessionID, schema, routine, RoutineKind.Function, "16389"), cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("DATABASE_SESSION_NOT_FOUND", result.Error.Type);
        Assert.Equal(HttpStatusCode.NotFound, result.Error.StatusCode);
        _databaseSessionService.Verify(s => s.GetRoutineAsync(sessionID, schema, routine, RoutineKind.Function, "16389", cancellationToken), Times.Once);
        _databaseSessionService.VerifyNoOtherCalls();
    }

    [Trait("GetRoutineHandler", "GetRoutineCommand")]
    [Fact(DisplayName = "Erro o banco recusou a consulta de catálogo, com a mensagem dele")]
    public async Task Handle_ShouldBeError_DatabaseSessionService_GetRoutineAsync_ExecutionFailed()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        const string schema = "loja";
        const string routine = "soma";
        _databaseSessionService.Setup(s => s.GetRoutineAsync(sessionID, schema, routine, RoutineKind.Function, "16389", cancellationToken)).ReturnsAsync(Result.Failure<RoutineInfo, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ExecutionFailed, "permission denied for table pg_constraint", "42501")));
        var handler = new GetRoutineHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetRoutineCommand(sessionID, schema, routine, RoutineKind.Function, "16389"), cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal("SQL_EXECUTION_FAILED", result.Error.Type);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, result.Error.StatusCode);
        Assert.Equal("permission denied for table pg_constraint", result.Error.Detail);
        Assert.Equal("42501", result.Error.Extensions["sqlState"]);
    }

    [Trait("GetRoutineHandler", "GetRoutineCommand")]
    [Fact(DisplayName = "Erro a rotina não existe mais")]
    public async Task Handle_ShouldBeError_DatabaseSessionService_GetRoutineAsync_RoutineNotFound()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var sessionID = Guid.CreateVersion7();
        _databaseSessionService.Setup(s => s.GetRoutineAsync(sessionID, "loja", "soma", RoutineKind.Procedure, null, cancellationToken)).ReturnsAsync(Result.Failure<RoutineInfo, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.RoutineNotFound, "A rotina não existe mais neste esquema, ou esta conta não pode vê-la.")));
        var handler = new GetRoutineHandler(_databaseSessionService.Object);

        //Act
        var result = await handler.Handle(new GetRoutineCommand(sessionID, "loja", "soma", RoutineKind.Procedure, null), cancellationToken);

        //Assert
        Assert.True(result.IsFailure);
        Assert.Equal(("ROUTINE_NOT_FOUND", HttpStatusCode.NotFound, "Rotina não localizada."), (result.Error.Type, result.Error.StatusCode, result.Error.Title));
        Assert.Equal("A rotina não existe mais neste esquema, ou esta conta não pode vê-la.", result.Error.Detail);
    }
}
