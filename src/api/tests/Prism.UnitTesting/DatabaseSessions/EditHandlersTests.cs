using CSharpFunctionalExtensions;
using FluentValidation.TestHelper;
using Moq;
using Prism.Application.Connections.Queries;
using Prism.Application.DatabaseSessions.Features.ApplyEdits;
using Prism.Application.DatabaseSessions.Features.CountWholeColumn;
using Prism.Application.DatabaseSessions.Features.GetEditTarget;
using Prism.Application.DatabaseSessions.Features.PreviewEdits;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Vault.Models;
using System.Net;
using System.Text.Json;

namespace Prism.UnitTesting.DatabaseSessions;

/// <summary>
/// RN-EDIT-002, 005 e 008: as rotas `queries/edit-target`, `queries/edits` e `queries/edits/preview`. Os handlers são uma linha cada: o
/// pedido vira as alterações do registro de sessões, e a resposta, o DTO da seção 22 (sem o tipo de catálogo de cada coluna, que fica
/// na API). O validator recusa o pedido sem resultado, sem alterações ou com um tipo de alteração que não existe.
/// </summary>
public sealed class EditHandlersTests
{
    private static readonly GetEditTargetValidator GetEditTargetValidator = new();
    private static readonly ApplyEditsValidator ApplyEditsValidator = new();
    private static readonly PreviewEditsValidator PreviewEditsValidator = new();
    private static readonly CountWholeColumnValidator CountWholeColumnValidator = new();

    private readonly Mock<IConnectionQueries> _connectionQueries = new();
    private readonly Mock<IDatabaseSessionService> _databaseSessionService = new();

    [Trait("GetEditTargetHandler", "GetEditTargetCommand")]
    [Fact(DisplayName = "OK devolve as tabelas, as colunas, a linha nova e excluir e o uma por vez, sem o tipo do catálogo")]
    public async Task GetEditTarget_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID, treeID) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        var target = new EditTarget([new EditTable("loja", "pedido", [0], true, null, EditTableKind.Table, ["id"])], [new EditColumn(0, "id", true, null, false, null, "integer"), new EditColumn(null, null, false, "coluna calculada", true, null, null)], true, false);
        _databaseSessionService.Setup(s => s.GetEditTargetAsync(sessionID, resultID, treeID, cancellationToken)).ReturnsAsync(Result.Success<EditTarget, DatabaseFailure>(target));

        //Act
        var result = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID, CatalogSessionID = treeID }, cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        var table = Assert.Single(result.Value.Tables);
        Assert.Equal(("loja", "pedido", true, (string?)null), (table.Schema, table.Name, table.Editable, table.Reason));
        Assert.Equal([0], table.Key);
        Assert.Equal("table", table.Kind);
        Assert.Equal(["id"], table.KeyColumns);
        Assert.Equal([new EditColumnDto(0, "id", true, null, false, null), new EditColumnDto(null, null, false, "coluna calculada", true, null)], result.Value.Columns);
        Assert.True(result.Value.RowOperations);
        Assert.False(result.Value.OneAtATime);
    }

    /// <summary>RN-EDIT-024: a tabela escrita com o banco na frente leva o prefixo na resposta; a do banco da sessão não tem o campo no JSON.</summary>
    [Trait("GetEditTargetHandler", "GetEditTargetCommand")]
    [Theory(DisplayName = "OK o banco escrito na frente da tabela vai na resposta, e só quando há um")]
    [InlineData("outro@servidor", true)]
    [InlineData(null, false)]
    public async Task GetEditTarget_ShouldBeOK_WithTheDatabaseOfTheTable(string? database, bool written)
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        var target = new EditTarget([new EditTable("loja", "pedido", [], false, "outro banco", EditTableKind.Table, ["id"], Database: database)], [new EditColumn(0, "id", false, "outro banco", true, null, "integer")], false, false);
        _databaseSessionService.Setup(s => s.GetEditTargetAsync(sessionID, resultID, null, cancellationToken)).ReturnsAsync(Result.Success<EditTarget, DatabaseFailure>(target));

        //Act
        var result = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID }, cancellationToken);

        //Assert
        Assert.Equal(database, Assert.Single(result.Value.Tables).Database);
        Assert.Equal(written, JsonSerializer.Serialize(result.Value, JsonSerializerOptions.Web).Contains("\"database\":", StringComparison.Ordinal));
    }

    [Trait("GetEditTargetHandler", "GetEditTargetCommand")]
    [Fact(DisplayName = "Erro resultado inteiro só leitura vira 422 RESULT_NOT_EDITABLE com o motivo")]
    public async Task GetEditTarget_ShouldBeError_ResultNotEditable()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        _databaseSessionService.Setup(s => s.GetEditTargetAsync(sessionID, resultID, null, cancellationToken)).ReturnsAsync(Result.Failure<EditTarget, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ResultNotEditable, "Somente leitura: DISTINCT.", Reason: "DISTINCT")));

        //Act
        var result = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID }, cancellationToken);

        //Assert
        Assert.Equal(("RESULT_NOT_EDITABLE", HttpStatusCode.UnprocessableEntity, "DISTINCT"), (result.Error.Type, result.Error.StatusCode, result.Error.Extensions["reason"]));
    }

    [Trait("ApplyEditsHandler", "ApplyEditsCommand")]
    [Fact(DisplayName = "OK as alterações do pedido chegam ao registro como foram feitas, com o set da alteração e os values da linha nova")]
    public async Task ApplyEdits_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        IReadOnlyList<EditChange>? received = null;
        _databaseSessionService.Setup(s => s.ApplyEditsAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken)).Callback<Guid, Guid, IReadOnlyList<EditChange>, CancellationToken>((_, _, changes, _) => received = changes).ReturnsAsync(Result.Success<int, DatabaseFailure>(3));
        var command = new ApplyEditsCommand
        {
            SessionID = sessionID,
            ResultID = resultID,
            Changes =
            [
                new EditChangeDto { Kind = "update", Table = 0, Key = ["1"], Set = [new EditValueDto(1, "paga")] },
                new EditChangeDto { Kind = "delete", Table = 0, Key = ["2"] },
                new EditChangeDto { Kind = "insert", Table = 0, Values = [new EditValueDto(0, "9"), new EditValueDto(1, null)] }
            ]
        };

        //Act
        var result = await new ApplyEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(command, cancellationToken);

        //Assert
        Assert.Equal(3, result.Value.Applied);
        Assert.NotNull(received);
        Assert.Equal([EEditKind.Update, EEditKind.Delete, EEditKind.Insert], received.Select(change => change.Kind));
        Assert.Equal([new EditValue(1, "paga")], received[0].Values);
        Assert.Equal(["2"], received[1].Key);
        Assert.Empty(received[1].Values);
        Assert.Equal([new EditValue(0, "9"), new EditValue(1, null)], received[2].Values);
        Assert.Empty(received[2].Key);
    }

    [Trait("ApplyEditsHandler", "ApplyEditsCommand")]
    [Fact(DisplayName = "Erro a linha que não existe mais vira 422 EDIT_ROW_MISMATCH com a alteração, as linhas afetadas e as já gravadas")]
    public async Task ApplyEdits_ShouldBeError_EditRowMismatch()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        _databaseSessionService.Setup(s => s.ApplyEditsAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken)).ReturnsAsync(Result.Failure<int, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.EditRowMismatch, "A linha não existe mais.", Change: 1, RowsAffected: 0, Applied: 1)));

        //Act
        var result = await new ApplyEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new ApplyEditsCommand { SessionID = sessionID, ResultID = resultID, Changes = [new EditChangeDto { Kind = "delete", Key = ["1"] }] }, cancellationToken);

        //Assert
        Assert.Equal(("EDIT_ROW_MISMATCH", HttpStatusCode.UnprocessableEntity), (result.Error.Type, result.Error.StatusCode));
        Assert.Equal((1, 0L, 1), ((int)result.Error.Extensions["change"]!, (long)result.Error.Extensions["rowsAffected"]!, (int)result.Error.Extensions["applied"]!));
    }

    [Trait("PreviewEditsHandler", "PreviewEditsCommand")]
    [Fact(DisplayName = "OK devolve os comandos com os literais e o uma por vez")]
    public async Task PreviewEdits_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        var preview = new EditPreview([new EditStatement("DELETE FROM \"loja\".\"pedido\" WHERE \"id\" = 1", [])], OneAtATime: true);
        _databaseSessionService.Setup(s => s.PreviewEditsAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken)).ReturnsAsync(Result.Success<EditPreview, DatabaseFailure>(preview));

        //Act
        var result = await new PreviewEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new PreviewEditsCommand { SessionID = sessionID, ResultID = resultID, Changes = [new EditChangeDto { Kind = "delete", Key = ["1"] }] }, cancellationToken);

        //Assert
        Assert.Same(preview, result.Value);
    }

    [Trait("ApplyEditsValidator", "ApplyEditsCommand")]
    [Fact(DisplayName = "Erro sem resultado, sem alterações ou com um tipo que não existe é EDIT_INVALID")]
    public void ApplyEditsValidator_ShouldBeError_EditInvalid()
    {
        //Act
        var noResult = ApplyEditsValidator.TestValidate(new ApplyEditsCommand { Changes = [new EditChangeDto { Kind = "delete", Key = ["1"] }] });
        var noChanges = ApplyEditsValidator.TestValidate(new ApplyEditsCommand { ResultID = Guid.CreateVersion7(), Changes = [] });
        var unknownKind = PreviewEditsValidator.TestValidate(new PreviewEditsCommand { ResultID = Guid.CreateVersion7(), Changes = [new EditChangeDto { Kind = "merge" }] });
        var ok = ApplyEditsValidator.TestValidate(new ApplyEditsCommand { ResultID = Guid.CreateVersion7(), Changes = [new EditChangeDto { Kind = "update", Key = ["1"], Set = [new EditValueDto(0, "x")] }] });

        //Assert
        noResult.ShouldHaveValidationErrorFor(command => command.ResultID).WithErrorCode("EDIT_INVALID");
        noChanges.ShouldHaveValidationErrorFor(command => command.Changes).WithErrorCode("EDIT_INVALID");
        unknownKind.ShouldHaveValidationErrorFor("Changes[0].Kind").WithErrorCode("EDIT_INVALID");
        ok.ShouldNotHaveAnyValidationErrors();
    }

    [Trait("GetEditTargetValidator", "GetEditTargetCommand")]
    [Fact(DisplayName = "Erro sem resultado é EDIT_INVALID")]
    public void GetEditTargetValidator_ShouldBeError_NoResult()
    {
        //Act
        var result = GetEditTargetValidator.TestValidate(new GetEditTargetCommand());

        //Assert
        result.ShouldHaveValidationErrorFor(command => command.ResultID).WithErrorCode("EDIT_INVALID");
    }

    [Trait("GetEditTargetValidator", "GetEditTargetCommand")]
    [Fact(DisplayName = "Erro o pedido fora de edit e sql é EDIT_INVALID no purpose; ausente, edit e sql passam")]
    public void GetEditTargetValidator_ShouldBeError_UnknownPurpose()
    {
        //Arrange
        var resultID = Guid.CreateVersion7();

        //Act
        var unknown = GetEditTargetValidator.TestValidate(new GetEditTargetCommand { ResultID = resultID, Purpose = "SQL" });
        var accepted = new[] { null, "edit", "sql" }.Select(purpose => GetEditTargetValidator.TestValidate(new GetEditTargetCommand { ResultID = resultID, Purpose = purpose }));

        //Assert
        unknown.ShouldHaveValidationErrorFor(command => command.Purpose).WithErrorCode("EDIT_INVALID").WithErrorMessage("O pedido (purpose) deve ser edit ou sql.");
        Assert.All(accepted, result => result.ShouldNotHaveAnyValidationErrors());
    }

    /// <summary>
    /// RN-GRADE-020: o pedido do "Gerar SQL" numa conexão somente leitura não é recusado: vai ao alvo que não fica guardado, com o motivo da conexão, e a
    /// resposta traz o tipo e a chave pelo nome de cada tabela, com tudo só leitura.
    /// </summary>
    [Trait("GetEditTargetHandler", "GetEditTargetCommand")]
    [Fact(DisplayName = "OK com purpose sql na conexão somente leitura o alvo vem, só leitura, com o tipo e a chave pelo nome, e não se guarda")]
    public async Task GetEditTarget_ShouldBeOK_ForGeneratedSqlOnAReadOnlyConnection()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID, connectionID) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        const string reason = "a conexão é somente leitura";
        var target = new EditTarget([new EditTable("loja", "resumo", [], false, reason, EditTableKind.View, [])], [new EditColumn(0, "id", false, reason, true, null, "integer")], false, false);
        _databaseSessionService.Setup(s => s.ConnectionOf(sessionID)).Returns(connectionID);
        _connectionQueries.Setup(q => q.IsReadOnly(connectionID, cancellationToken)).ReturnsAsync(Result.Success<bool?, EVaultError>(true));
        _databaseSessionService.Setup(s => s.GetReadOnlyEditTargetAsync(sessionID, resultID, null, reason, cancellationToken)).ReturnsAsync(Result.Success<EditTarget, DatabaseFailure>(target));

        //Act
        var result = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID, Purpose = "sql" }, cancellationToken);

        //Assert
        Assert.True(result.IsSuccess);
        var table = Assert.Single(result.Value.Tables);
        Assert.Equal(("loja", "resumo", false, reason, "view"), (table.Schema, table.Name, table.Editable, table.Reason, table.Kind));
        Assert.Empty(table.KeyColumns);
        Assert.Equal([new EditColumnDto(0, "id", false, reason, true, null)], result.Value.Columns);
        _databaseSessionService.Verify(s => s.GetEditTargetAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    /// <summary>RN-GRADE-020: numa conexão comum, o pedido do "Gerar SQL" é o alvo da edição, o mesmo guardado com o resultado, com o tipo e a chave pelo nome.</summary>
    [Trait("GetEditTargetHandler", "GetEditTargetCommand")]
    [Fact(DisplayName = "OK com purpose sql numa conexão comum o alvo é o da edição, com o tipo e a chave pelo nome")]
    public async Task GetEditTarget_ShouldBeOK_ForGeneratedSqlOnAnOrdinaryConnection()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        var target = new EditTarget([new EditTable("loja", "pedido", [], false, "a chave de pedido não está inteira no resultado: faltam id", EditTableKind.Table, ["id"])], [new EditColumn(0, "status", false, "a chave de pedido não está inteira no resultado: faltam id", true, null, "text")], false, false);
        _databaseSessionService.Setup(s => s.GetEditTargetAsync(sessionID, resultID, null, cancellationToken)).ReturnsAsync(Result.Success<EditTarget, DatabaseFailure>(target));

        //Act
        var result = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID, Purpose = "sql" }, cancellationToken);

        //Assert
        var table = Assert.Single(result.Value.Tables);
        Assert.Equal(("table", false), (table.Kind, table.Editable));
        Assert.Equal(["id"], table.KeyColumns);
        Assert.Empty(table.Key);
        _databaseSessionService.Verify(s => s.GetReadOnlyEditTargetAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<Guid?>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    /// <summary>RN-PROT-002: a edição de registros não existe numa conexão somente leitura; as três rotas recusam antes de chegar ao registro de sessões.</summary>
    [Trait("EditHandlers", "ConnectionReadOnly")]
    [Fact(DisplayName = "Erro na conexão somente leitura edit-target, edits e preview viram 422 CONNECTION_READ_ONLY sem ir ao banco")]
    public async Task EditHandlers_ShouldBeError_WhenTheConnectionIsReadOnly()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID, connectionID) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        _databaseSessionService.Setup(s => s.ConnectionOf(sessionID)).Returns(connectionID);
        _connectionQueries.Setup(q => q.IsReadOnly(connectionID, cancellationToken)).ReturnsAsync(Result.Success<bool?, EVaultError>(true));
        IReadOnlyList<EditChangeDto> changes = [new EditChangeDto { Kind = "delete", Table = 0, Key = ["1"] }];

        //Act
        var target = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID }, cancellationToken);
        var edit = await new GetEditTargetHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new GetEditTargetCommand { SessionID = sessionID, ResultID = resultID, Purpose = "edit" }, cancellationToken);
        var applied = await new ApplyEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new ApplyEditsCommand { SessionID = sessionID, ResultID = resultID, Changes = changes }, cancellationToken);
        var preview = await new PreviewEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new PreviewEditsCommand { SessionID = sessionID, ResultID = resultID, Changes = changes }, cancellationToken);

        //Assert
        const string refusal = "A conexão é somente leitura: nada se grava nela, e a edição de registros não vale. Nada foi enviado ao banco.";
        Assert.Equal(("CONNECTION_READ_ONLY", HttpStatusCode.UnprocessableEntity, refusal), (target.Error.Type, target.Error.StatusCode, target.Error.Detail));
        Assert.Equal(("CONNECTION_READ_ONLY", refusal), (edit.Error.Type, edit.Error.Detail));
        Assert.Equal(("CONNECTION_READ_ONLY", refusal), (applied.Error.Type, applied.Error.Detail));
        Assert.Equal(("CONNECTION_READ_ONLY", refusal), (preview.Error.Type, preview.Error.Detail));
        _databaseSessionService.Verify(s => s.ConnectionOf(sessionID), Times.Exactly(4));
        _databaseSessionService.VerifyNoOtherCalls();
    }
    /// <summary>RN-EDIT-023: a coluna inteira chega ao registro com o `set` e o `rows`; o `rows` que não é um inteiro vira -1, e o que falta, nulo, para o registro recusar com o `change`.</summary>
    [Trait("ApplyEditsHandler", "ApplyEditsCommand")]
    [Fact(DisplayName = "OK a coluna inteira chega com o set e o rows; o rows que falta é nulo, e o que não é inteiro é -1")]
    public async Task ApplyEdits_ShouldBeOK_WithTheWholeColumn()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        IReadOnlyList<EditChange>? received = null;
        _databaseSessionService.Setup(s => s.ApplyEditsAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken)).Callback<Guid, Guid, IReadOnlyList<EditChange>, CancellationToken>((_, _, changes, _) => received = changes).ReturnsAsync(Result.Success<int, DatabaseFailure>(1));
        static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement.Clone();
        var command = new ApplyEditsCommand
        {
            SessionID = sessionID,
            ResultID = resultID,
            Changes =
            [
                new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "paga"), new EditValueDto(2, null)], Rows = Json("1234") },
                new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "x")] },
                new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "x")], Rows = Json("1.5") },
                new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "x")], Rows = Json("\"3\"") },
                new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "x")], Rows = Json("null") }
            ]
        };

        //Act
        await new ApplyEditsHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(command, cancellationToken);

        //Assert
        Assert.NotNull(received);
        Assert.All(received, change => Assert.Equal(EEditKind.UpdateAll, change.Kind));
        Assert.Equal([new EditValue(1, "paga"), new EditValue(2, null)], received[0].Values);
        Assert.Empty(received[0].Key);
        Assert.Equal([1234, null, -1, -1, null], received.Select(change => change.Rows));
    }

    /// <summary>RN-EDIT-019 e 023: a contagem da coluna inteira devolve `{ rows }`, com a alteração como o "Salvar" a manda.</summary>
    [Trait("CountWholeColumnHandler", "CountWholeColumnCommand")]
    [Fact(DisplayName = "OK a contagem da coluna inteira devolve as linhas, com a alteração do pedido")]
    public async Task CountWholeColumn_ShouldBeOK()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        IReadOnlyList<EditChange>? received = null;
        _databaseSessionService.Setup(s => s.CountWholeColumnAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken)).Callback<Guid, Guid, IReadOnlyList<EditChange>, CancellationToken>((_, _, changes, _) => received = changes).ReturnsAsync(Result.Success<long, DatabaseFailure>(1234));

        //Act
        var result = await new CountWholeColumnHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new CountWholeColumnCommand { SessionID = sessionID, ResultID = resultID, Changes = [new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "paga")] }] }, cancellationToken);

        //Assert
        Assert.Equal(new WholeColumnCountDto(1234), result.Value);
        Assert.Equal((EEditKind.UpdateAll, (long?)null), (Assert.Single(received!).Kind, received![0].Rows));
    }

    /// <summary>RN-EDIT-023: as recusas do registro de sessões chegam à rota com o código e as extensões da seção 6.</summary>
    [Trait("CountWholeColumnHandler", "CountWholeColumnCommand")]
    [Fact(DisplayName = "Erro a coluna inteira que não se altera vira 422 EDIT_ALL_ROWS_NOT_SUPPORTED com change, column e reason; o resultado que mudou, 409 RESULT_CHANGED")]
    public async Task CountWholeColumn_ShouldBeError_WhenTheRegistryRefuses()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        IReadOnlyList<EditChangeDto> changes = [new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(0, "1")] }];
        _databaseSessionService.SetupSequence(s => s.CountWholeColumnAsync(sessionID, resultID, It.IsAny<IReadOnlyList<EditChange>>(), cancellationToken))
            .ReturnsAsync(Result.Failure<long, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.EditAllRowsNotSupported, "A coluna inteira não se altera neste resultado: id é da chave de pedido: na coluna inteira, todas as linhas ficariam com a mesma chave.", Reason: "id é da chave de pedido: na coluna inteira, todas as linhas ficariam com a mesma chave", Change: 0, Column: 0)))
            .ReturnsAsync(Result.Failure<long, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ResultChanged, "A tabela pedido mudou desde a consulta (a chave, as colunas ou o tipo delas). Nada foi gravado; execute o comando de novo.")));
        var handler = new CountWholeColumnHandler(_connectionQueries.Object, _databaseSessionService.Object);

        //Act
        var refused = await handler.Handle(new CountWholeColumnCommand { SessionID = sessionID, ResultID = resultID, Changes = changes }, cancellationToken);
        var changed = await handler.Handle(new CountWholeColumnCommand { SessionID = sessionID, ResultID = resultID, Changes = changes }, cancellationToken);

        //Assert
        Assert.Equal(("EDIT_ALL_ROWS_NOT_SUPPORTED", HttpStatusCode.UnprocessableEntity), (refused.Error.Type, refused.Error.StatusCode));
        Assert.Equal(((object?)0, (object?)0, (object?)"id é da chave de pedido: na coluna inteira, todas as linhas ficariam com a mesma chave"), (refused.Error.Extensions["change"], refused.Error.Extensions["column"], refused.Error.Extensions["reason"]));
        Assert.Equal(("RESULT_CHANGED", HttpStatusCode.Conflict), (changed.Error.Type, changed.Error.StatusCode));
    }

    /// <summary>RN-PROT-002: a contagem da coluna inteira também é recusada na conexão somente leitura, antes de chegar ao registro de sessões.</summary>
    [Trait("CountWholeColumnHandler", "ConnectionReadOnly")]
    [Fact(DisplayName = "Erro na conexão somente leitura a contagem da coluna inteira vira 422 CONNECTION_READ_ONLY sem ir ao banco")]
    public async Task CountWholeColumn_ShouldBeError_WhenTheConnectionIsReadOnly()
    {
        //Arrange
        var cancellationToken = new CancellationToken();
        var (sessionID, resultID, connectionID) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        _databaseSessionService.Setup(s => s.ConnectionOf(sessionID)).Returns(connectionID);
        _connectionQueries.Setup(q => q.IsReadOnly(connectionID, cancellationToken)).ReturnsAsync(Result.Success<bool?, EVaultError>(true));

        //Act
        var result = await new CountWholeColumnHandler(_connectionQueries.Object, _databaseSessionService.Object).Handle(new CountWholeColumnCommand { SessionID = sessionID, ResultID = resultID, Changes = [new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "paga")] }] }, cancellationToken);

        //Assert
        Assert.Equal(("CONNECTION_READ_ONLY", HttpStatusCode.UnprocessableEntity), (result.Error.Type, result.Error.StatusCode));
        _databaseSessionService.Verify(s => s.ConnectionOf(sessionID), Times.Once);
        _databaseSessionService.VerifyNoOtherCalls();
    }

    [Trait("CountWholeColumnValidator", "CountWholeColumnCommand")]
    [Fact(DisplayName = "OK o tipo updateAll passa nos três pedidos da edição; sem resultado ou sem alterações a contagem é EDIT_INVALID")]
    public void Validators_ShouldAcceptTheWholeColumn()
    {
        //Arrange
        IReadOnlyList<EditChangeDto> changes = [new EditChangeDto { Kind = "updateAll", Table = 0, Set = [new EditValueDto(1, "paga")] }];

        //Act
        var count = CountWholeColumnValidator.TestValidate(new CountWholeColumnCommand { ResultID = Guid.CreateVersion7(), Changes = changes });
        var save = ApplyEditsValidator.TestValidate(new ApplyEditsCommand { ResultID = Guid.CreateVersion7(), Changes = changes });
        var preview = PreviewEditsValidator.TestValidate(new PreviewEditsCommand { ResultID = Guid.CreateVersion7(), Changes = changes });
        var noResult = CountWholeColumnValidator.TestValidate(new CountWholeColumnCommand { Changes = changes });
        var noChanges = CountWholeColumnValidator.TestValidate(new CountWholeColumnCommand { ResultID = Guid.CreateVersion7(), Changes = [] });
        var unknownKind = CountWholeColumnValidator.TestValidate(new CountWholeColumnCommand { ResultID = Guid.CreateVersion7(), Changes = [new EditChangeDto { Kind = "updateall" }] });

        //Assert
        count.ShouldNotHaveAnyValidationErrors();
        save.ShouldNotHaveAnyValidationErrors();
        preview.ShouldNotHaveAnyValidationErrors();
        noResult.ShouldHaveValidationErrorFor(command => command.ResultID).WithErrorCode("EDIT_INVALID");
        noChanges.ShouldHaveValidationErrorFor(command => command.Changes).WithErrorCode("EDIT_INVALID");
        unknownKind.ShouldHaveValidationErrorFor("Changes[0].Kind").WithErrorCode("EDIT_INVALID").WithErrorMessage("O tipo da alteração deve ser update, delete, insert ou updateAll.");
    }
}
