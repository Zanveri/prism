using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Clients.Routines;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;
using System.Data.Common;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-ROTINA-001 a 004: a lista e o detalhe de uma rotina na base dos drivers, com um catálogo de mentira. O que cada banco devolve de verdade é dos fixtures de
/// integração, e a montagem de cada um é do <see cref="RoutineCatalogTests"/>.
/// </summary>
public sealed partial class AdoDatabaseConnectionTests
{
    [Trait("AdoDatabaseConnection", "GetObjectsAsync")]
    [Fact(DisplayName = "OK a assinatura e o identificador vêm da consulta das rotinas, e são nulos na que não os traz")]
    public async Task GetObjects_ShouldBringTheSignatureAndTheIdentifier_WhenTheQueryHasThem()
    {
        //Arrange
        var connection = await OpenRoutinesAsync();
        _catalog["ROUTINES"] = [["soma", "function", null, null, "(integer)", "560"], ["soma", "function", null, "Soma texto", "(text)", "561"], ["pacote", "package", null, null, null, null]];
        _catalog["TABLES"] = [["pedido", "table", 1000L, "Os pedidos"]];

        //Act
        var routines = await connection.GetObjectsAsync("loja", "routines", CancellationToken.None);
        var tables = await connection.GetObjectsAsync("loja", "tables", CancellationToken.None);

        //Assert
        Assert.Equal([new DatabaseObjectInfo("soma", "function", null, null, "(integer)", "560"), new DatabaseObjectInfo("soma", "function", null, "Soma texto", "(text)", "561"), new DatabaseObjectInfo("pacote", "package", null, null, null, null)], routines.Value);
        Assert.Equal([new DatabaseObjectInfo("pedido", "table", 1000, "Os pedidos", null, null)], tables.Value);
    }

    [Trait("AdoDatabaseConnection", "GetRoutineAsync")]
    [Fact(DisplayName = "OK o detalhe é da sobrecarga pedida pelo identificador, com o nome só nos parâmetros da consulta")]
    public async Task GetRoutine_ShouldBeTheOverloadOfTheIdentifier()
    {
        //Arrange
        var connection = await OpenRoutinesAsync();
        _catalog["HEADS function"] = [["k1", "560", "(integer)", "sql", "integer", null, null], ["k2", "561", "(text)", "plpgsql", "text", "Soma texto", null]];
        _catalog["PARAMETERS"] = [["a", "text", "in", "'x'"], ["", "text", "out", null], ["linha", "text", "return", null]];
        _catalog["SOURCE"] = [["create function soma(a text)\n"], ["-- ação   \n"], ["return a;  \n"]];

        //Act
        var routine = await connection.GetRoutineAsync("loja", "so\"ma; drop", "function", "561", CancellationToken.None);

        //Assert
        Assert.Equal(("so\"ma; drop", "function", "561", "(text)", "plpgsql", "text", "Soma texto", "create function soma(a text)\n-- ação   \nreturn a;  \n", null), (routine.Value.Name, routine.Value.Kind, routine.Value.Identifier, routine.Value.Signature, routine.Value.Language, routine.Value.Returns, routine.Value.Comment, routine.Value.Definition, routine.Value.DefinitionMissing));
        Assert.Equal([new RoutineParameterInfo(1, "a", "text", "in", "'x'"), new RoutineParameterInfo(2, null, "text", "out", null), new RoutineParameterInfo(1, "linha", "text", "return", null)], routine.Value.Parameters);
        Assert.Equal([("HEADS function", "loja|so\"ma; drop"), ("PARAMETERS", "loja|k2"), ("SOURCE", "loja|k2")], _readerCommands.Select(command => (command.Sql, string.Join('|', command.Parameters.Select(parameter => parameter.Value)))));
    }

    /// <summary>RN-ROTINA-002: a rotina recriada muda de identificador: se o nome continua com uma só, é ela.</summary>
    [Trait("AdoDatabaseConnection", "GetRoutineAsync")]
    [Theory(DisplayName = "OK a única com o nome vale para o identificador que não existe mais, e para nenhum")]
    [InlineData("999")]
    [InlineData(null)]
    public async Task GetRoutine_ShouldBeTheOnlyOne_WhenTheIdentifierIsGone(string? identifier)
    {
        //Arrange
        var connection = await OpenRoutinesAsync();
        _catalog["HEADS procedure"] = [["k1", "560", "()", "sql", null, " ", "external"]];
        _catalog["PARAMETERS"] = [];
        _catalog["SOURCE"] = [[" "]];

        //Act
        var routine = await connection.GetRoutineAsync("loja", "fecha", "procedure", identifier, CancellationToken.None);

        //Assert
        Assert.Equal(("560", null, null, "external"), (routine.Value.Identifier, routine.Value.Comment, routine.Value.Definition, routine.Value.DefinitionMissing));
        Assert.Empty(routine.Value.Parameters);
    }

    [Trait("AdoDatabaseConnection", "GetRoutineAsync")]
    [Fact(DisplayName = "Erro rotina que não existe, identificador que não existe entre várias, nome com várias sem identificador e tipo que o banco não tem")]
    public async Task GetRoutine_ShouldBeError_WhenThereIsNoSingleRoutine()
    {
        //Arrange
        var connection = await OpenRoutinesAsync();
        _catalog["HEADS function"] = [];

        //Act
        var missing = await connection.GetRoutineAsync("loja", "nao_existe", "function", null, CancellationToken.None);
        _catalog["HEADS function"] = [["k1", "560", "(integer)", "sql", "integer", null, null], ["k2", "561", "(text)", "sql", "text", null, null]];
        var gone = await connection.GetRoutineAsync("loja", "soma", "function", "999", CancellationToken.None);
        var ambiguous = await connection.GetRoutineAsync("loja", "soma", "function", null, CancellationToken.None);
        var unknown = await connection.GetRoutineAsync("loja", "soma", "package", null, CancellationToken.None);

        //Assert
        Assert.All([missing, gone, ambiguous, unknown], result => Assert.Equal(EDatabaseFailure.RoutineNotFound, result.Error.Kind));
        Assert.Equal("A rotina não existe mais neste esquema, ou esta conta não pode vê-la.", missing.Error.Message);
        Assert.Equal(missing.Error.Message, gone.Error.Message);
        Assert.Equal("Há mais de uma rotina com este nome: atualize a lista e escolha uma delas.", ambiguous.Error.Message);
        Assert.Equal(["HEADS function", "HEADS function", "HEADS function"], _sent);
    }

    [Trait("AdoDatabaseConnection", "GetRoutineAsync")]
    [Fact(DisplayName = "Erro no banco sem rotinas, sem ir ao banco")]
    public async Task GetRoutine_ShouldBeError_WhenTheEngineHasNoRoutines()
    {
        //Arrange
        var connection = await OpenAsync();
        _sent.Clear();

        //Act
        var routine = await connection.GetRoutineAsync("main", "soma", "function", null, CancellationToken.None);

        //Assert
        Assert.Equal(EDatabaseFailure.RoutineNotFound, routine.Error.Kind);
        Assert.Empty(_sent);
    }

    private async Task<RoutinesEngineConnection> OpenRoutinesAsync()
    {
        var connection = new RoutinesEngineConnection(_driver.Object);
        await connection.OpenAsync(CancellationToken.None);
        _sent.Clear();
        _readerCommands.Clear();

        return connection;
    }

    private sealed class RoutinesEngineConnection(DbConnection driver) : FakeEngineConnection(driver, () => null, () => null, Logger.None)
    {
        protected override RoutineCatalog? Routines { get; } = new FakeRoutines();

        protected override string? ObjectsSql(string kind)
            => kind == "routines" ? "ROUTINES" : base.ObjectsSql(kind);
    }

    private sealed class FakeRoutines : RoutineCatalog
    {
        public override RoutineQuery? Heads(RoutineTarget target)
            => target.Kind == RoutineKind.Package ? null : new($"HEADS {target.Kind}", target.Schema, target.Name);

        public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
            => new("PARAMETERS", target.Schema, head.Key);

        public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
            => [new("SOURCE", target.Schema, head.Key)];
    }
}
