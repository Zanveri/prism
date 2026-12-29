using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;
using System.Data;
using System.Data.Common;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// Os replicates na base dos drivers (RN-REPL-001 a 004), com o driver de mentira do `AdoDatabaseConnectionTests` (é a mesma classe, em outro
/// arquivo): o que se pergunta ao banco, a montagem da resposta e o que acontece quando ele recusa uma das consultas. A leitura do catálogo de
/// verdade é do `InformixReplicatesTests`, na integração.
/// </summary>
public sealed partial class AdoDatabaseConnectionTests
{
    /// <summary>As consultas de um servidor com replicação, na ordem em que vão ao banco.</summary>
    private static readonly string[] AllReplicationQueries = ["REPL STATUS", "REPL LIST", "REPL PARTICIPANTS", "REPL SERVERS", "REPL DATES", "REPL SELECTS", "REPL SETS"];

    private async Task<IDatabaseConnection> OpenReplicatingAsync()
        => (await new ReplicatingConnection(_driver.Object, BeginProbe, () => _probeRoundTrip()).OpenAsync(CancellationToken.None)).Value;

    /// <summary>Um servidor com dois replicates: o primeiro com todos os campos, o segundo com o mínimo que o catálogo guarda.</summary>
    private void SetUpReplicates()
    {
        _catalog["REPL STATUS"] = [[1, 1]];
        _catalog["REPL LIST"] =
        [
            [65537, "r_cliente", "Active", 1, null, "T", "S", "regra_cliente", "I", 0, 48, 5, "R", 1, 0, 1, 1],
            [65538, "r_sombra", "Inactive", 0, "r_cliente", "A", " ", "", "C", null, null, null, "T", 0, 1, 0, 0]
        ];
        _catalog["REPL PARTICIPANTS"] =
        [
            ["r_cliente", "g_filial", null, "R", 0, "filial", "loja", "cliente"],
            ["r_cliente", "g_matriz", "Active", "P", 1, "matriz", "loja", "cliente"],
            ["r_sombra", "g_matriz", "Inactive", "P", 0, "matriz", "loja", "cliente"]
        ];
        _catalog["REPL SERVERS"] = [["g_filial", 0, 1], ["g_matriz", 1, 1]];
        _catalog["REPL DATES"] = [[65537, "2026-12-28 09:30:00", "2026-12-28 10:15:20"], [65538, "2026-12-28 11:00:00", null]];
        _catalog["REPL SELECTS"] = [[65537, "g_filial", "select id from"], [65537, "g_filial", " cliente"], [65537, "g_matriz", "select * from cliente"]];
        _catalog["REPL SETS"] = [["r_cliente", "diario"], ["r_cliente", "vendas"]];
    }

    /// <summary>RN-REPL-001 e 002: a lista inteira, com os participantes, as datas, os `SELECT` (os pedaços juntos) e os conjuntos de cada replicate.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK monta cada replicate com os participantes, as datas, os SELECT e os conjuntos dele")]
    public async Task GetReplicates_ShouldAssembleEachReplicate()
    {
        //Arrange
        SetUpReplicates();
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.True(read.Value.Configured);
        Assert.True(read.Value.DatabaseLogged);
        Assert.True(read.Value.Running);
        Assert.Equal("g_matriz", read.Value.Server);
        Assert.Equal(["r_cliente", "r_sombra"], read.Value.Replicates.Select(replicate => replicate.Name));

        var client = read.Value.Replicates[0];
        Assert.Equal((65537, "Active", true, null), (client.ID, client.State, client.Master, client.ShadowOf));
        Assert.Equal(("T", "S", "regra_cliente", "R"), (client.ConflictRule, client.SecondaryConflictRule, client.StoredProcedure, client.Scope));
        Assert.Equal(new ReplicateFrequencyInfo("I", 0, 48, 5), client.Frequency);
        Assert.Equal((true, false, true, true), (client.Ats, client.Ris, client.FireTriggers, client.FullRow));
        Assert.Equal(("2026-12-28 09:30:00", "2026-12-28 10:15:20"), (client.CreatedAt, client.ModifiedAt));
        Assert.Equal(["diario", "vendas"], client.Sets!);
        Assert.Equal([new ReplicateParticipantInfo("g_filial", null, "R", false, "filial", "loja", "cliente", "select id from cliente"), new ReplicateParticipantInfo("g_matriz", "Active", "P", true, "matriz", "loja", "cliente", "select * from cliente")], client.Participants);

        // O que o catálogo guarda em branco vem nulo, e o replicate sem conjunto tem a lista vazia, que não é a mesma coisa que não se saber.
        var shadow = read.Value.Replicates[1];
        Assert.Equal(("Inactive", false, "r_cliente"), (shadow.State, shadow.Master, shadow.ShadowOf));
        Assert.Equal(("A", null, null), (shadow.ConflictRule, shadow.SecondaryConflictRule, shadow.StoredProcedure));
        Assert.Equal(new ReplicateFrequencyInfo("C", null, null, null), shadow.Frequency);
        Assert.Equal(("2026-12-28 11:00:00", null), (shadow.CreatedAt, shadow.ModifiedAt));
        Assert.Equal([], shadow.Sets!);
        Assert.Null(Assert.Single(shadow.Participants).Select);
        Assert.Equal(AllReplicationQueries, _sent);
    }

    /// <summary>RN-REPL-001: o servidor sem replicação não é erro, e nada mais é perguntado a ele.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK o servidor sem replicação responde que não a usa, sem outra consulta")]
    public async Task GetReplicates_ShouldSayTheServerDoesNotReplicate()
    {
        //Arrange
        _catalog["REPL STATUS"] = [[1, 0]];
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.False(read.Value.Configured);
        Assert.Null(read.Value.Server);
        Assert.Empty(read.Value.Replicates);
        Assert.Equal(["REPL STATUS"], _sent);
    }

    /// <summary>RN-REPL-001: `databaseLogged` é do banco da sessão, também num servidor que não replica.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK o servidor sem replicação ainda diz que o banco não tem log")]
    public async Task GetReplicates_ShouldSayTheDatabaseHasNoLog_WithoutReplication()
    {
        //Arrange
        _catalog["REPL STATUS"] = [[0, 0]];
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.False(read.Value.Configured);
        Assert.False(read.Value.DatabaseLogged);
        Assert.Equal(["REPL STATUS"], _sent);
    }

    /// <summary>RN-REPL-004: num banco sem log, o servidor recusa toda leitura da replicação: a resposta diz isso, em vez da recusa dele.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK o banco sem log responde que não tem log, sem outra consulta")]
    public async Task GetReplicates_ShouldSayTheDatabaseHasNoLog()
    {
        //Arrange
        _catalog["REPL STATUS"] = [[0, 1]];
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.True(read.Value.Configured);
        Assert.False(read.Value.DatabaseLogged);
        Assert.Empty(read.Value.Replicates);
        Assert.Equal(["REPL STATUS"], _sent);
    }

    /// <summary>RN-REPL-003: as datas, os `SELECT`, os conjuntos e o nome do servidor são um acréscimo: recusados, vêm nulos, e a lista vem do mesmo jeito.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK o que o banco recusa além da lista vem nulo, e a lista vem")]
    public async Task GetReplicates_ShouldKeepTheList_WhenTheExtrasAreRefused()
    {
        //Arrange
        SetUpReplicates();
        _commandFailure = sql => sql is "REPL SERVERS" or "REPL DATES" or "REPL SELECTS" or "REPL SETS" ? new FakeDatabaseException("No SELECT permission for repdef.") : null;
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.Null(read.Value.Server);
        Assert.Null(read.Value.Running);
        Assert.Equal(["r_cliente", "r_sombra"], read.Value.Replicates.Select(replicate => replicate.Name));
        Assert.All(read.Value.Replicates, replicate => Assert.Equal((null, null, null), (replicate.CreatedAt, replicate.ModifiedAt, replicate.Sets)));
        Assert.All(read.Value.Replicates.SelectMany(replicate => replicate.Participants), participant => Assert.Null(participant.Select));
        Assert.Equal(AllReplicationQueries, _sent);
    }

    /// <summary>RN-REPL-001: com a replicação parada não há servidor no ar, mas os replicates e os participantes continuam definidos.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK a replicação parada diz que está parada, com os replicates e os participantes")]
    public async Task GetReplicates_ShouldSayTheReplicationIsStopped()
    {
        //Arrange
        SetUpReplicates();
        _catalog["REPL SERVERS"] = [["g_matriz", 1, 0]];
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess, read.IsFailure ? read.Error.Message : null);
        Assert.False(read.Value.Running);
        Assert.Equal("g_matriz", read.Value.Server);
        Assert.Equal([2, 1], read.Value.Replicates.Select(replicate => replicate.Participants.Count));
    }

    /// <summary>RN-REPL-003: a lista e os participantes são a resposta: recusados, a mensagem do banco chega à tela como veio.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Theory(DisplayName = "Erro a recusa da lista ou dos participantes é a resposta, com a mensagem do banco")]
    [InlineData("REPL STATUS")]
    [InlineData("REPL LIST")]
    [InlineData("REPL PARTICIPANTS")]
    public async Task GetReplicates_ShouldFail_WhenTheListIsRefused(string refused)
    {
        //Arrange
        SetUpReplicates();
        _commandFailure = sql => sql == refused ? new FakeDatabaseException("The specified table (syscdrrepl) is not in the database.") : null;
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsFailure);
        Assert.Equal(EDatabaseFailure.ExecutionFailed, read.Error.Kind);
        Assert.Equal("The specified table (syscdrrepl) is not in the database.", read.Error.Message);
        Assert.Equal(refused, _sent[^1]);
    }

    /// <summary>RN-REPL-003: a recusa que veio com a conexão caída não é a do acréscimo: a resposta é ela, e não uma lista pela metade.</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "Erro a conexão que cai durante os acréscimos é a resposta")]
    public async Task GetReplicates_ShouldFail_WhenTheConnectionDrops()
    {
        //Arrange
        SetUpReplicates();
        _commandFailure = sql =>
        {
            if (sql != "REPL DATES")
                return null;

            _state = ConnectionState.Closed;

            return new FakeDatabaseException("the connection was closed");
        };
        var connection = await OpenReplicatingAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsFailure);
        Assert.Equal("the connection was closed", read.Error.Message);
        Assert.Equal("REPL DATES", _sent[^1]);
    }

    /// <summary>O banco que não tem replicates não é consultado (quem recusa a rota é o serviço de sessões, RN-REPL-001).</summary>
    [Trait("AdoDatabaseConnection", "GetReplicatesAsync")]
    [Fact(DisplayName = "OK o banco sem replicates não é consultado")]
    public async Task GetReplicates_ShouldNotAskTheDatabase_WhenItHasNone()
    {
        //Arrange
        var connection = await OpenAsync();

        //Act
        var read = await connection.GetReplicatesAsync(CancellationToken.None);

        //Assert
        Assert.True(read.IsSuccess);
        Assert.False(read.Value.Configured);
        Assert.Empty(_sent);
    }

    /// <summary>O banco de mentira com replicação, como o Informix.</summary>
    private sealed class ReplicatingConnection(DbConnection driver, Func<Exception?> beginProbe, Func<Exception?> probeRoundTrip) : FakeEngineConnection(driver, beginProbe, probeRoundTrip, Logger.None)
    {
        protected override ReplicationSql? ReplicationSql => new("REPL STATUS", "REPL LIST", "REPL PARTICIPANTS", "REPL SERVERS", "REPL DATES", "REPL SELECTS", "REPL SETS");
    }
}
