using CSharpFunctionalExtensions;
using Microsoft.Extensions.DependencyInjection;
using Prism.Infrastructure;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.IntegrationTesting.Configurations;
using Prism.TestingCore.Extensions;
using System.Diagnostics;
using System.Text.Json;

namespace Prism.IntegrationTesting.Infrastructure.Databases;

/// <summary>
/// Os replicates (RN-REPL-001 a 004) lidos de um Informix com replicação de verdade: o mesmo servidor das outras classes, lido antes de entrar na
/// replicação, posto nela pelo `cdr` e tirado no fim. A replicação tem um servidor só, e por isso cada replicate tem um participante: um segundo
/// servidor pediria reiniciar o Informix.
/// </summary>
[TestFixture]
[Category("Databases")]
[Category("Informix")]
public sealed class InformixReplicatesTests
{
    private const string ReplicatedDatabase = "prism_replicado";

    /// <summary>As colunas de uma tabela larga: o `SELECT` dela passa de seis mil caracteres, e o driver corta um texto assim.</summary>
    private static readonly string[] WideColumns = [.. Enumerable.Range(1, 200).Select(column => $"coluna_de_nome_bem_comprido_{column}")];

    private ServiceProvider _provider = null!;
    private IDatabaseClient _client = null!;
    private ConnectionSettings _settings = null!;
    private ConnectionSettings _reader = null!;
    private ReplicatesInfo _before = null!;
    private ReplicatesInfo _beforeAsReader = null!;
    private ReplicatesInfo _replicates = null!;
    private ReplicatesInfo _stopped = null!;

    private static string Script
    {
        get
        {
            const string Participant = $"{ReplicatedDatabase}@{InformixSingleton.ReplicationGroup}:informix.cliente";
            const string Define = "cdr define replicate --connect=informix";

            return $@"dbaccess - - <<'SQL'
CREATE DATABASE {ReplicatedDatabase} WITH LOG;
CREATE TABLE cliente (id INTEGER NOT NULL PRIMARY KEY, nome VARCHAR(40)) WITH CRCOLS;
CREATE PROCEDURE regra_cliente (servidor CHAR(18), hora DATETIME YEAR TO FRACTION(5), tipo CHAR(1), id INTEGER, nome VARCHAR(40), outro_servidor CHAR(18), outra_hora DATETIME YEAR TO FRACTION(5), outro_tipo CHAR(1), outro_id INTEGER, outro_nome VARCHAR(40)) RETURNING CHAR(1), INTEGER, VARCHAR(40); RETURN 'A', id, nome; END PROCEDURE;
CREATE TABLE larga (id INTEGER NOT NULL PRIMARY KEY, {string.Join(", ", WideColumns.Select(column => $"{column} SMALLINT"))}) WITH CRCOLS;
SQL
{Define} --conflict=always --immed r_sempre ""P {Participant}"" ""select * from cliente""
{Define} --conflict=timestamp --every=1:30 --scope=trans --ats --ris --firetrigger --fullrow=n r_intervalo ""S {Participant}"" ""select id, nome from cliente where id > 10""
{Define} --conflict=ignore --at=20:15 --scope=row r_horario ""R {Participant}"" ""select * from cliente""
{Define} --conflict=deletewins --at=Sunday.18:40 r_semana ""O {Participant}"" ""select * from cliente""
{Define} --conflict=ignore --at=31.23:59 r_mes ""{Participant}"" ""select * from cliente""
{Define} --classic --conflict=always --every=2885 r_classico ""{Participant}"" ""select * from cliente""
{Define} --conflict=always --mirrors r_sempre r_sombra ""{Participant}"" ""select * from cliente""
{Define} --conflict=timestamp,regra_cliente --scope=row r_rotina ""P {Participant}"" ""select * from cliente""
{Define} --conflict=always r_larga ""P {ReplicatedDatabase}@{InformixSingleton.ReplicationGroup}:informix.larga"" ""select * from larga""
cdr define replicateset --connect=informix vendas r_sempre r_horario
cdr define replicateset --connect=informix diario r_sempre
cdr start replicate --connect=informix r_sempre
cdr start replicate --connect=informix r_horario
cdr suspend replicate --connect=informix r_horario";
        }
    }

    [OneTimeSetUp]
    public async Task StartAsync()
    {
        _settings = await InformixSingleton.GetSettingsAsync();

        var services = new ServiceCollection().AddInfrastructure(Path.Combine(Path.GetTempPath(), "prism-tests-sem-cofre"));
        services.UseDriverSource(directory: await IbmDriverSingleton.GetDirectoryAsync());
        _provider = services.BuildServiceProvider();
        _client = _provider.GetServices<IDatabaseClient>().Single(client => client.Engine == EDatabaseEngine.Informix);

        _reader = await InformixSingleton.CreateReaderAsync(_settings.Database);
        _before = Value(await ReadAsync(_settings));
        _beforeAsReader = Value(await ReadAsync(_reader));

        var started = Stopwatch.GetTimestamp();
        await InformixSingleton.StartReplicationAsync(Script);
        await TestContext.Progress.WriteLineAsync($"replicação ligada e replicates criados em {Stopwatch.GetElapsedTime(started).TotalSeconds:0.0} s");

        _replicates = Value(await ReadAsync(_settings));

        // Parada só depois da leitura, e ligada de novo: as outras provas a querem no ar.
        await InformixSingleton.PauseReplicationAsync();
        _stopped = Value(await ReadAsync(_reader));
        await InformixSingleton.ResumeReplicationAsync();
    }

    /// <summary>RN-REPL-001: com a replicação parada, a resposta diz isso, e os replicates continuam com os participantes e o `SELECT` deles, que a visão `syscdrpart` já não mostra.</summary>
    [Test]
    public void AStoppedReplication_StillReportsTheDefinition()
    {
        Assert.That(_replicates.Running, Is.True);
        Assert.That(_stopped.Running, Is.False);
        Assert.That(_stopped.Server, Is.EqualTo(InformixSingleton.ReplicationGroup));
        Assert.That(JsonSerializer.Serialize(_stopped.Replicates.Select(replicate => replicate.Participants)), Is.EqualTo(JsonSerializer.Serialize(_replicates.Replicates.Select(replicate => replicate.Participants))));
        Assert.That(_stopped.Replicates.SelectMany(replicate => replicate.Participants), Is.Not.Empty);
    }

    /// <summary>RN-REPL-001: antes de o servidor entrar numa replicação, as visões dela nem existem: a resposta diz isso, e não é erro, também para uma conta comum.</summary>
    [Test]
    public void AServerWithoutReplication_SaysSo()
    {
        Assert.That(_before, Is.EqualTo(ReplicatesInfo.NotConfigured));
        Assert.That(_beforeAsReader, Is.EqualTo(ReplicatesInfo.NotConfigured));
    }

    /// <summary>RN-REPL-001 e 002: cada replicate com os campos dele, nos códigos do banco: a regra de conflito, a frequência nas suas cinco formas, o alcance e os sinais.</summary>
    [Test]
    public void Replicates_ReportEveryField()
    {
        Assert.That(_replicates.Configured, Is.True);
        Assert.That(_replicates.DatabaseLogged, Is.True);
        Assert.That(_replicates.Server, Is.EqualTo(InformixSingleton.ReplicationGroup));

        // Os `_ifx_` que o próprio Informix cria não entram, e a ordem é a do nome.
        Assert.That(_replicates.Replicates.Select(replicate => (replicate.Name, replicate.State, replicate.Master, replicate.ShadowOf)), Is.EqualTo(new (string, string?, bool, string?)[]
        {
            ("r_classico", "Inactive", false, null),
            ("r_horario", "Suspend", true, null),
            ("r_intervalo", "Inactive", true, null),
            ("r_larga", "Inactive", true, null),
            ("r_mes", "Inactive", true, null),
            ("r_rotina", "Inactive", true, null),
            ("r_semana", "Inactive", true, null),
            ("r_sempre", "Active", true, null),
            ("r_sombra", "Active", true, "r_sempre")
        }));

        Assert.That(_replicates.Replicates.Select(replicate => (replicate.Name, replicate.ConflictRule, replicate.SecondaryConflictRule, replicate.StoredProcedure, replicate.Scope)), Is.EqualTo(new (string, string?, string?, string?, string?)[]
        {
            ("r_classico", "A", null, null, "T"),
            ("r_horario", "I", null, null, "R"),
            ("r_intervalo", "T", null, null, "T"),
            ("r_larga", "A", null, null, "T"),
            ("r_mes", "I", null, null, "T"),
            ("r_rotina", "T", "S", "regra_cliente", "R"),
            ("r_semana", "D", null, null, "T"),
            ("r_sempre", "A", null, null, "T"),
            ("r_sombra", "A", null, null, "T")
        }));

        // Na hora, no intervalo (o Informix guarda horas e minutos: 2.885 minutos são 48 horas e 5), numa hora do dia, num dia da semana (domingo é 7) e num dia do mês.
        Assert.That(Replicate("r_sempre").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("C", null, null, null)));
        Assert.That(Replicate("r_intervalo").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("I", 0, 1, 30)));
        Assert.That(Replicate("r_classico").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("I", 0, 48, 5)));
        Assert.That(Replicate("r_horario").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("T", 0, 20, 15)));
        Assert.That(Replicate("r_semana").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("W", 7, 18, 40)));
        Assert.That(Replicate("r_mes").Frequency, Is.EqualTo(new ReplicateFrequencyInfo("M", 31, 23, 59)));

        Assert.That(Flags("r_intervalo"), Is.EqualTo((true, true, true, false)));
        Assert.That(Flags("r_sempre"), Is.EqualTo((false, false, false, true)));
    }

    /// <summary>RN-REPL-002: o participante, com o modo dele, o banco, o dono e a tabela, e o `SELECT` que o Informix guarda, que não é o que foi escrito.</summary>
    [Test]
    public void Replicates_ReportTheParticipants()
    {
        Assert.That(_replicates.Replicates.SelectMany(replicate => replicate.Participants).Select(participant => (participant.Server, participant.Database, participant.Owner)).Distinct(), Is.EqualTo(new[] { (InformixSingleton.ReplicationGroup, ReplicatedDatabase, "informix") }));

        Assert.That(Participant("r_sempre"), Is.EqualTo(new ReplicateParticipantInfo(InformixSingleton.ReplicationGroup, "Active", "P", false, ReplicatedDatabase, "informix", "cliente", "select t.id, t.nome from cliente t")));
        Assert.That(Participant("r_intervalo"), Is.EqualTo(new ReplicateParticipantInfo(InformixSingleton.ReplicationGroup, "Inactive", "S", false, ReplicatedDatabase, "informix", "cliente", "select t.id, t.nome from cliente t where id > 10")));
        Assert.That(Participant("r_horario").Mode, Is.EqualTo("R"));
        Assert.That(Participant("r_semana").AsTableOwner, Is.True);
    }

    /// <summary>RN-REPL-003: o `SELECT` comprido vem inteiro, com os espaços que caem no corte de um pedaço.</summary>
    [Test]
    public void ALongSelect_ComesWhole()
        => Assert.That(Participant("r_larga").Select, Is.EqualTo($"select t.id, {string.Join(", ", WideColumns.Select(column => $"t.{column}"))} from larga t"));

    /// <summary>RN-REPL-003: as datas e os conjuntos, que não são da consulta principal.</summary>
    [Test]
    public void Replicates_ReportTheDatesAndTheSets()
    {
        Assert.That(_replicates.Replicates.Select(replicate => replicate.CreatedAt), Is.All.Match(@"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$"));
        Assert.That(_replicates.Replicates.Select(replicate => replicate.ModifiedAt), Is.All.Match(@"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$"));
        Assert.That(Replicate("r_sempre").Sets, Is.EqualTo(new[] { "diario", "vendas" }));
        Assert.That(Replicate("r_horario").Sets, Is.EqualTo(new[] { "vendas" }));
        Assert.That(Replicate("r_mes").Sets, Is.Empty);
    }

    /// <summary>RN-REPL-003: uma conta comum, que não é a `informix` e só tem o direito de conectar, lê a mesma resposta inteira.</summary>
    [Test]
    public async Task ACommonAccount_ReadsTheSame()
        => Assert.That(JsonSerializer.Serialize(Value(await ReadAsync(_reader))), Is.EqualTo(JsonSerializer.Serialize(_replicates)));

    /// <summary>RN-REPL-004: do banco sem log o servidor recusa a leitura da replicação (-569): a resposta diz que o banco não tem log.</summary>
    [Test]
    public async Task FromADatabaseWithoutLog_SaysSo()
        => Assert.That(JsonSerializer.Serialize(Value(await ReadAsync(await InformixSingleton.GetUnloggedSettingsAsync()))), Is.EqualTo(JsonSerializer.Serialize(new ReplicatesInfo(true, false, null, null, []))));

    /// <summary>RN-REPL-003: de um banco em outra localidade (UTF-8) a lista vem igual.</summary>
    [Test]
    public async Task FromADatabaseInAnotherLocale_ReadsTheSame()
        => Assert.That(JsonSerializer.Serialize(Value(await ReadAsync(_settings with { Database = InformixSingleton.Utf8Database }))), Is.EqualTo(JsonSerializer.Serialize(_replicates)));

    [OneTimeTearDown]
    public async Task StopAsync()
    {
        var started = Stopwatch.GetTimestamp();
        await InformixSingleton.StopReplicationAsync(ReplicatedDatabase);
        // As outras classes usam o mesmo servidor: ele tem de ficar como era.
        Assert.That(Value(await ReadAsync(_settings)), Is.EqualTo(ReplicatesInfo.NotConfigured));
        await TestContext.Progress.WriteLineAsync($"replicação desligada em {Stopwatch.GetElapsedTime(started).TotalSeconds:0.0} s");
        await _provider.DisposeAsync();
    }

    private ReplicateInfo Replicate(string name)
        => _replicates.Replicates.Single(replicate => replicate.Name == name);

    private ReplicateParticipantInfo Participant(string replicate)
        => Replicate(replicate).Participants.Single();

    private (bool Ats, bool Ris, bool FireTriggers, bool FullRow) Flags(string name)
        => (Replicate(name).Ats, Replicate(name).Ris, Replicate(name).FireTriggers, Replicate(name).FullRow);

    private async Task<Result<ReplicatesInfo, DatabaseFailure>> ReadAsync(ConnectionSettings settings)
    {
        var opened = await _client.OpenAsync(settings, CancellationToken.None);
        Assert.That(opened.IsSuccess, Is.True, opened.IsFailure ? opened.Error.Message : null);

        await using var connection = opened.Value;

        return await connection.GetReplicatesAsync(CancellationToken.None);
    }

    private static T Value<T>(Result<T, DatabaseFailure> result)
    {
        Assert.That(result.IsSuccess, Is.True, result.IsFailure ? result.Error.Message : null);

        return result.Value;
    }
}
