using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.TestingCore.Extensions;
using Serilog.Core;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-SQL-024: os resultados que a tela pede para a sessão continuar guardando (as abas do script, RN-SQL-023), com a conexão de mentira. É a
/// mesma classe do `DatabaseSessionServiceTests`, em outro arquivo, para dividir o client de mentira de cada banco.
/// </summary>
public sealed partial class DatabaseSessionServiceTests
{
    private static readonly QueryColumn[] PedidoColumns = [new("ID", "INTEGER", "number"), new("STATUS", "VARCHAR(20)", "text")];

    private static readonly EditCatalogTable Db2Pedido = new("LOJA", "PEDIDO", "table", null, false, [new("ID", "INTEGER", false, true, 1, null, null), new("STATUS", "VARCHAR(20)", true, false, 2, null, null)], [new EditKey("PK_PEDIDO", true, ["ID"])]);

    private static readonly EditChange PaidOrder = new(EEditKind.Update, 0, ["1"], [new EditValue(1, "paga")]);

    /// <summary>O registro com a conexão de mentira num banco dado, e a sessão aberta nele.</summary>
    private async Task<(DatabaseSessionService Service, Guid Session)> OpenAsync(EDatabaseEngine engine)
    {
        _connection.Catalog = [Db2Pedido];
        var service = new DatabaseSessionService([new EngineClient(engine, _connection)], _vault.Object, _clock, Logger.None);
        var opened = await service.OpenAsync(Guid.NewGuid(), Settings with { Engine = engine }, 0, CancellationToken.None);

        return (service, opened.Value.ID);
    }

    /// <summary>Executa um comando que devolve linhas de `PEDIDO`, guardando os da lista, e devolve o `resultID` da página.</summary>
    private async Task<Guid> ReadAsync(DatabaseSessionService service, Guid session, string sql, bool hasMore = false, params Guid[] keep)
    {
        _connection.Outcomes.Enqueue(new QueryOutcome(new QueryPage(PedidoColumns, [["1", "aberta"]], hasMore, 1, []), null, 1));

        return (await service.ExecuteAsync(session, sql, null, QueryPaging.DefaultPageSize, false, keep, CancellationToken.None)).Value.Page!.ResultID!.Value;
    }

    /// <summary>Executa um comando sem linhas (`SET`, `UPDATE`), que vai ao banco, guardando os da lista.</summary>
    private async Task RunAsync(DatabaseSessionService service, Guid session, string sql, params Guid[] keep)
    {
        _connection.Outcomes.Enqueue(new QueryOutcome(null, 0, 1));
        Assert.True((await service.ExecuteAsync(session, sql, null, QueryPaging.DefaultPageSize, false, keep, CancellationToken.None)).IsSuccess);
    }

    /// <summary>
    /// O resultado de antes que a lista do comando seguinte leva continua se editando: o `edit-target`, o "Ver SQL" e o "Salvar" o acham pelo
    /// `resultID`. O "Salvar" dele é um comando na sessão: fecha o cursor do atual, que continua o atual, e o guardado continua guardado.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "OK o resultado da lista continua se editando, e o Salvar dele fecha o cursor do atual sem trocar nenhum dos dois")]
    public async Task Keep_TheListedResult_IsStillEditable()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Db2);
        var first = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO WHERE ID > 0", true, first);

        //Act
        var target = await service.GetEditTargetAsync(session, first, null, CancellationToken.None);
        var preview = await service.PreviewEditsAsync(session, first, [PaidOrder], CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, first, [PaidOrder], CancellationToken.None);
        var keptAfterTheSave = await service.PreviewEditsAsync(session, first, [PaidOrder], CancellationToken.None);
        var currentAfterTheSave = await service.GetEditTargetAsync(session, current, null, CancellationToken.None);

        //Assert
        Assert.True(target.IsSuccess, target.IsFailure ? target.Error.Message : null);
        Assert.True(target.Value.RowOperations);
        Assert.Equal(["UPDATE \"LOJA\".\"PEDIDO\" SET \"STATUS\" = 'paga' WHERE \"ID\" = 1"], preview.Value.Statements.Select(statement => statement.Sql));
        Assert.Equal(1, saved.Value);
        Assert.Single(_connection.Saved);
        Assert.False(_connection.HasOpenCursor);
        Assert.True(keptAfterTheSave.IsSuccess);
        Assert.True(currentAfterTheSave.IsSuccess);
    }

    /// <summary>
    /// O comando sem a lista (o Ctrl+Enter, "Executar este comando", o primeiro de outro script) esquece os guardados; o resultado que não é o
    /// atual nem um guardado responde `ResultChanged`, com o texto novo, nas três rotas, e nada vai à conexão.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "Erro sem a lista, os guardados são esquecidos, e as três rotas respondem que o resultado não está mais guardado")]
    public async Task Keep_WithoutTheList_ForgetsTheKeptResults()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Db2);
        var first = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        var second = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO", false, first);
        await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");

        //Act
        var target = await service.GetEditTargetAsync(session, first, null, CancellationToken.None);
        var preview = await service.PreviewEditsAsync(session, second, [PaidOrder], CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, first, [PaidOrder], CancellationToken.None);

        //Assert
        const string Message = "O resultado não está mais guardado na sessão: outro comando foi executado nela depois dele. Execute o comando de novo para editar.";
        Assert.Equal([(EDatabaseFailure.ResultChanged, Message), (EDatabaseFailure.ResultChanged, Message), (EDatabaseFailure.ResultChanged, Message)], new[] { target.Error, preview.Error, saved.Error }.Select(failure => (failure.Kind, failure.Message)));
        Assert.Equal(0, _connection.DescribeCalls);
        Assert.Empty(_connection.Saved);
    }

    /// <summary>
    /// A lista vale entre o resultado atual e os já guardados: o atual que ela leva passa a guardado, o guardado que ela deixa de fora é
    /// esquecido, o identificador que a sessão não conhece é ignorado e o repetido conta uma vez. Vale também quando o comando falha no banco,
    /// e quando ele rodou e foi desfeito (o controle de transação com `executed`, RN-SESSAO-005): ele foi ao banco, e a sessão fica sem
    /// resultado atual. A recusa sem `executed` não muda nada (`Keep_RefusalBeforeTheDatabase_ChangesNothing`).
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "OK a lista guarda o atual e os guardados que leva, esquece os outros e ignora o desconhecido, também no comando que falha e no desfeito com executed")]
    [InlineData(EDatabaseFailure.ExecutionFailed, "SELECT * FROM LOJA.NADA", false)]
    [InlineData(EDatabaseFailure.TransactionControlNotSupported, "COMMIT PREPARED 'x'", true)]
    public async Task Keep_AppliesToTheCurrentAndTheKept_WhenTheCommandRuns(EDatabaseFailure kind, string command, bool executed)
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Db2);
        var first = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        var second = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO", false, first);
        var third = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO", false, first, second);
        _connection.Failure = new DatabaseFailure(kind, "O banco recusou o comando.", Executed: executed);

        //Act
        var failed = await service.ExecuteAsync(session, command, null, QueryPaging.DefaultPageSize, false, [second, third, third, Guid.NewGuid()], CancellationToken.None);
        var targets = new List<Result<EditPreview, DatabaseFailure>>();
        foreach (var result in new[] { first, second, third })
            targets.Add(await service.PreviewEditsAsync(session, result, [PaidOrder], CancellationToken.None));

        //Assert
        Assert.Equal(kind, failed.Error.Kind);
        Assert.Equal([false, true, true], targets.Select(target => target.IsSuccess));
        Assert.Equal(EDatabaseFailure.ResultChanged, targets[0].Error.Kind);
    }

    /// <summary>
    /// A recusa antes de ir ao banco (o controle de transação, o filtro, a conexão somente leitura, a sessão ocupada) não muda nada: o resultado
    /// atual continua o atual, e os guardados continuam guardados, mesmo com uma lista vazia.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "OK a recusa antes de ir ao banco não muda o atual nem os guardados")]
    public async Task Keep_RefusalBeforeTheDatabase_ChangesNothing()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Db2);
        var first = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO", false, first);
        _connection.Refusal = new DatabaseFailure(EDatabaseFailure.TransactionControlNotSupported, "O Prism não executa COMMIT PREPARED.");

        //Act
        var refused = await service.ExecuteAsync(session, "COMMIT PREPARED 'x'", null, QueryPaging.DefaultPageSize, false, [], CancellationToken.None);
        var readOnly = await service.ExecuteAsync(session, "DELETE FROM LOJA.PEDIDO", null, QueryPaging.DefaultPageSize, true, [], CancellationToken.None);
        var kept = await service.PreviewEditsAsync(session, first, [PaidOrder], CancellationToken.None);
        var stillCurrent = await service.PreviewEditsAsync(session, current, [PaidOrder], CancellationToken.None);

        //Assert
        Assert.Equal(EDatabaseFailure.TransactionControlNotSupported, refused.Error.Kind);
        Assert.Equal(EDatabaseFailure.ConnectionReadOnly, readOnly.Error.Kind);
        Assert.True(kept.IsSuccess);
        Assert.True(stillCurrent.IsSuccess);
    }

    /// <summary>
    /// O guardado não leva os valores completos das células cortadas (RN-SQL-017): a rota das células responde que o resultado não existe, e a
    /// tela copia o valor cortado. O atual continua com os dele.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "Erro o guardado não tem os valores completos das células cortadas")]
    public async Task Keep_TheKeptResult_HasNoFullValues()
    {
        //Arrange
        var service = CreateService();
        var session = await OpenAsync(service);
        _connection.Outcomes.Enqueue(new QueryOutcome(CutPage(1, 0, new string('a', 10001), hasMore: false), null, 0));
        _connection.Outcomes.Enqueue(new QueryOutcome(CutPage(1, 0, new string('b', 10001), hasMore: false), null, 0));
        var first = (await service.ExecuteAsync(session.ID, "SELECT id, corpo FROM documento", CancellationToken.None)).Value.Page!.ResultID!.Value;

        //Act
        var current = (await service.ExecuteAsync(session.ID, "SELECT id, corpo FROM documento", null, QueryPaging.DefaultPageSize, false, [first], CancellationToken.None)).Value.Page!.ResultID!.Value;
        var kept = service.GetCells(session.ID, first, [new CellPosition(0, 1)]);
        var ofTheCurrent = service.GetCells(session.ID, current, [new CellPosition(0, 1)]);

        //Assert
        Assert.Equal(EDatabaseFailure.ResultNotFound, kept.Error.Kind);
        Assert.Equal([new string('b', 10001)], ofTheCurrent.Value);
    }

    /// <summary>
    /// No Db2 e no Informix, o guardado com uma tabela escrita sem esquema deixa de se editar depois de um comando que pode trocar o esquema atual
    /// da sessão (`SET`, `CALL`, `EXECUTE`; no Informix também `DATABASE`): as três rotas respondem `ResultChanged` com o detalhe dele, sem
    /// consultar nada nem executar. A tabela com o esquema escrito continua se editando, e o comando que nem foi ao banco não conta.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "Erro tabela sem esquema de um guardado depois de um SET, CALL, EXECUTE ou DATABASE do Informix")]
    [InlineData(EDatabaseEngine.Db2, "SET SCHEMA OUTRO")]
    [InlineData(EDatabaseEngine.Db2, "-- troca\n  set current schema = 'OUTRO'")]
    [InlineData(EDatabaseEngine.Db2, "CALL LOJA.TROCA_ESQUEMA()")]
    [InlineData(EDatabaseEngine.Informix, "EXECUTE PROCEDURE troca_dono()")]
    [InlineData(EDatabaseEngine.Informix, "SET SESSION AUTHORIZATION TO 'outro'")]
    [InlineData(EDatabaseEngine.MySql, "USE outro")]
    [InlineData(EDatabaseEngine.MariaDb, "/* antes */ use `outro`")]
    [InlineData(EDatabaseEngine.ClickHouse, "USE outro")]
    [InlineData(EDatabaseEngine.Oracle, "ALTER SESSION SET CURRENT_SCHEMA = OUTRO")]
    [InlineData(EDatabaseEngine.Oracle, "BEGIN TROCA_ESQUEMA; END;")]
    [InlineData(EDatabaseEngine.SqlServer, "EXEC sp_setapprole 'papel', 'x'")]
    [InlineData(EDatabaseEngine.SqlServer, "PRINT 'antes' EXECUTE AS USER = 'outro'")]
    public async Task Keep_UnqualifiedTable_IsLockedAfterACommandThatMayChangeTheSchema(EDatabaseEngine engine, string command)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);
        var unqualified = await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO");
        var qualified = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO", false, unqualified);
        await RunAsync(service, session, command, unqualified, qualified);

        //Act
        var target = await service.GetEditTargetAsync(session, unqualified, null, CancellationToken.None);
        var preview = await service.PreviewEditsAsync(session, unqualified, [PaidOrder], CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, unqualified, [PaidOrder], CancellationToken.None);
        var withTheSchema = await service.PreviewEditsAsync(session, qualified, [PaidOrder], CancellationToken.None);

        //Assert
        // O nome como o banco o guarda quando é escrito sem aspas: em minúsculas no Informix, e nos outros daqui, em maiúsculas ou como foi escrito.
        var message = $"Um comando executado depois deste resultado (como um SET ou um CALL) pode ter trocado o esquema atual da sessão, e {(engine == EDatabaseEngine.Informix ? "pedido" : "PEDIDO")}, escrita sem esquema, pode ser outra tabela agora. Nada foi gravado; escreva o esquema no comando (esquema.tabela), ou execute-o de novo.";
        Assert.Equal([(EDatabaseFailure.ResultChanged, message), (EDatabaseFailure.ResultChanged, message), (EDatabaseFailure.ResultChanged, message)], new[] { target.Error, preview.Error, saved.Error }.Select(failure => (failure.Kind, failure.Message)));
        Assert.Empty(_connection.Saved);
        Assert.False(withTheSchema.IsFailure && withTheSchema.Error.Kind == EDatabaseFailure.ResultChanged, withTheSchema.IsFailure ? withTheSchema.Error.Message : null);
    }

    /// <summary>
    /// O que não troca o esquema não tranca (`SELECT`, `UPDATE`, o `DATABASE` no Db2, que nem é comando dele); o comando recusado antes de ir ao
    /// banco também não, porque não rodou; e no PostgreSQL a contagem dos comandos não tranca nada, porque a origem das colunas é a tabela pelo
    /// identificador interno dela: quem confere se o nome sem esquema ainda leva a ela é o "Salvar", na própria sessão, dentro da transação
    /// (`AdoDatabaseConnectionTests` e, contra o banco, `DatabaseSessionEditsTests`).
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "OK o guardado com tabela sem esquema continua se editando depois do que não troca o esquema, e no PostgreSQL")]
    [InlineData(EDatabaseEngine.Db2, "UPDATE PEDIDO SET STATUS = 'x'")]
    [InlineData(EDatabaseEngine.Db2, "DATABASE OUTRO")]
    [InlineData(EDatabaseEngine.Informix, "SELECT * FROM pedido")]
    [InlineData(EDatabaseEngine.SqlServer, "UPDATE PEDIDO SET STATUS = 'x' WHERE ID = 1")]
    [InlineData(EDatabaseEngine.SqlServer, "CREATE DATABASE OUTRO")]
    [InlineData(EDatabaseEngine.MySql, "UPDATE PEDIDO SET STATUS = 'USE outro'")]
    [InlineData(EDatabaseEngine.PostgreSql, "SET search_path TO outro")]
    public async Task Keep_UnqualifiedTable_StaysEditable_WhenNothingMayHaveChangedTheSchema(EDatabaseEngine engine, string command)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);
        var unqualified = await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO");
        await RunAsync(service, session, command, unqualified);
        _connection.Refusal = new DatabaseFailure(EDatabaseFailure.MultipleStatementsNotSupported, "Só um comando por execução.");
        await service.ExecuteAsync(session, "SET SCHEMA OUTRO; SELECT 1 FROM SYSIBM.SYSDUMMY1", null, QueryPaging.DefaultPageSize, false, [unqualified], CancellationToken.None);

        //Act
        var preview = await service.PreviewEditsAsync(session, unqualified, [PaidOrder], CancellationToken.None);

        //Assert
        Assert.False(preview.IsFailure && preview.Error.Kind == EDatabaseFailure.ResultChanged, preview.IsFailure ? preview.Error.Message : null);
    }

    /// <summary>
    /// O comando que pode ter trocado o banco atual tranca toda tabela sem o banco na frente, também a do esquema escrito: o outro banco pode ter uma igual,
    /// com as mesmas colunas e a mesma chave, e a conferência do "Salvar" não veria a diferença. O detalhe não manda escrever o esquema, que não resolve.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "Fail o guardado com o esquema escrito, depois de um comando que pode ter trocado o banco, não se edita nem gera SQL")]
    [InlineData(EDatabaseEngine.Informix, "DATABASE outro")]
    [InlineData(EDatabaseEngine.Informix, "{ antes } CREATE DATABASE outro WITH LOG")]
    [InlineData(EDatabaseEngine.SqlServer, "USE OUTRO")]
    [InlineData(EDatabaseEngine.SqlServer, "SET NOCOUNT ON USE [OUTRO]")]
    [InlineData(EDatabaseEngine.DuckDb, "USE outro")]
    [InlineData(EDatabaseEngine.DuckDb, "SET schema = 'outro.LOJA'")]
    [InlineData(EDatabaseEngine.Sqlite, "DETACH LOJA")]
    [InlineData(EDatabaseEngine.Sqlite, "CREATE TEMP TABLE PEDIDO (ID INT)")]
    [InlineData(EDatabaseEngine.DuckDb, "CREATE OR REPLACE TEMP TABLE PEDIDO (ID INT)")]
    [InlineData(EDatabaseEngine.DuckDb, "CALL troca()")]
    [InlineData(EDatabaseEngine.Oracle, "ALTER SESSION SET CONTAINER = OUTRO")]
    [InlineData(EDatabaseEngine.Databricks, "USE CATALOG outro")]
    public async Task Keep_QualifiedTable_IsLockedAfterACommandThatMayChangeTheDatabase(EDatabaseEngine engine, string command)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);
        var qualified = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        await RunAsync(service, session, command, qualified);

        //Act
        var target = await service.GetEditTargetAsync(session, qualified, null, CancellationToken.None);
        var preview = await service.PreviewEditsAsync(session, qualified, [PaidOrder], CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, qualified, [PaidOrder], CancellationToken.None);

        //Assert
        // No SQLite e no DuckDB o nome pode ter passado a outro arquivo, banco ou tabela temporária, e a frase não fala só do banco.
        var message = engine is EDatabaseEngine.Sqlite or EDatabaseEngine.DuckDb
            ? "Um comando executado depois deste resultado (como um ATTACH ou um USE) pode ter trocado o que PEDIDO quer dizer nesta sessão, e ela pode ser outra tabela agora. Nada foi gravado; execute o comando de novo."
            : $"Um comando executado depois deste resultado (como um DATABASE ou um USE) pode ter trocado o banco atual da sessão, e {(engine == EDatabaseEngine.Informix ? "pedido" : "PEDIDO")} pode ser a tabela de outro banco agora, mesmo com o esquema escrito. Nada foi gravado; volte ao banco deste resultado e execute o comando de novo.";
        Assert.Equal([(EDatabaseFailure.ResultChanged, message), (EDatabaseFailure.ResultChanged, message), (EDatabaseFailure.ResultChanged, message)], new[] { target.Error, preview.Error, saved.Error }.Select(failure => (failure.Kind, failure.Message)));
        Assert.Empty(_connection.Saved);
    }

    /// <summary>
    /// O resultado atual não tem comando depois dele, mas o plano de execução e a troca do nível de isolamento não o substituem, e no Informix os dois podem
    /// trocar o banco: o plano executa o que não é uma leitura, e o nível novo abre outra ligação, no banco da conexão.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "Fail o resultado atual do Informix não se edita depois do plano de um DATABASE nem da troca do isolamento que desfaz um DATABASE")]
    [InlineData(null, "DATABASE outro")]
    [InlineData("DATABASE outro", null)]
    public async Task CurrentResult_IsLocked_WhenPrismItselfMayHaveChangedTheDatabase(string? before, string? explained)
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Informix);
        if (before is not null)
            await RunAsync(service, session, before);

        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        var editable = await service.PreviewEditsAsync(session, current, [PaidOrder], CancellationToken.None);

        //Act
        if (explained is null)
            Assert.True((await service.SetIsolationLevelAsync(session, IsolationLevels.RepeatableRead, CancellationToken.None)).IsSuccess);
        else
            await service.ExplainAsync(session, explained, new ExplainOptions(), false, [], CancellationToken.None);

        var saved = await service.ApplyEditsAsync(session, current, [PaidOrder], CancellationToken.None);

        //Assert
        Assert.False(editable.IsFailure && editable.Error.Kind == EDatabaseFailure.ResultChanged, editable.IsFailure ? editable.Error.Message : null);
        Assert.Equal(EDatabaseFailure.ResultChanged, saved.Error.Kind);
        Assert.Contains("pode ter trocado o banco atual da sessão", saved.Error.Message);
        Assert.Empty(_connection.Saved);
    }

    /// <summary>A troca do nível de isolamento sem nenhum comando que mude a sessão antes não tranca o resultado: a ligação nova é igual à de antes.</summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "OK a troca do isolamento, sozinha, não tranca o resultado atual do Informix")]
    public async Task CurrentResult_StaysEditable_AfterTheIsolationLevelChanges()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Informix);
        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO");
        await service.SetIsolationLevelAsync(session, IsolationLevels.RepeatableRead, CancellationToken.None);

        //Act
        var preview = await service.PreviewEditsAsync(session, current, [PaidOrder], CancellationToken.None);

        //Assert
        Assert.False(preview.IsFailure && preview.Error.Kind == EDatabaseFailure.ResultChanged, preview.IsFailure ? preview.Error.Message : null);
    }

    /// <summary>
    /// No SQL Server o `USE` troca o banco da sessão, e o `dbo.pedido` do guardado passa a ser o do outro: também com o esquema escrito, nada se grava. O `USE` vale em
    /// qualquer ponto do lote, porque o T-SQL dispensa o `;`; o da dica de consulta (`USE HINT`) não é ele, e um `SET` não troca o banco.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "Erro a tabela de um guardado depois de um USE do SQL Server, e OK depois do que não troca o banco")]
    [InlineData("USE outro", true)]
    [InlineData("-- troca\nuse [outro]", true)]
    [InlineData("DECLARE @a INT = 1 USE outro", true)]
    [InlineData("SET NOCOUNT ON", false)]
    [InlineData("SELECT 1 OPTION (USE HINT ('RECOMPILE'))", false)]
    [InlineData("SELECT 'USE outro' AS [use]", false)]
    public async Task Keep_InSqlServer_IsLockedAfterAUse(string command, bool locked)
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.SqlServer);
        var kept = await ReadAsync(service, session, "SELECT ID, STATUS FROM LOJA.PEDIDO");
        await RunAsync(service, session, command, kept);

        //Act
        var preview = await service.PreviewEditsAsync(session, kept, [PaidOrder], CancellationToken.None);
        var saved = await service.ApplyEditsAsync(session, kept, [PaidOrder], CancellationToken.None);

        //Assert
        Assert.Equal((!locked, !locked), (preview.IsSuccess, saved.IsSuccess));
        Assert.Equal(locked ? 0 : 1, _connection.Saved.Count);
        if (locked)
            Assert.Equal((EDatabaseFailure.ResultChanged, "Um comando executado depois deste resultado (como um DATABASE ou um USE) pode ter trocado o banco atual da sessão, e PEDIDO pode ser a tabela de outro banco agora, mesmo com o esquema escrito. Nada foi gravado; volte ao banco deste resultado e execute o comando de novo."), (saved.Error.Kind, saved.Error.Message));
    }

    /// <summary>
    /// RN-EDIT-024: a tabela escrita com o banco na frente é a daquele banco, qualquer que seja o atual da sessão: um `DATABASE` ou um `SET` depois dela
    /// não a troca, e o "Gerar SQL" de um resultado guardado continua valendo.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Theory(DisplayName = "OK a tabela com o banco na frente continua a mesma depois de um DATABASE do Informix")]
    [InlineData("SELECT id, status FROM outro:pedido")]
    [InlineData("SELECT id, status FROM outro@servidor:pedido")]
    public async Task Keep_TableOfAnotherDatabase_StaysTheSame_AfterTheDatabaseChanges(string sql)
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.Informix);
        var other = await ReadAsync(service, session, sql);
        await RunAsync(service, session, "DATABASE terceiro", other);

        //Act
        var target = await service.GetEditTargetAsync(session, other, null, CancellationToken.None);

        //Assert
        Assert.False(target.IsFailure && target.Error.Kind == EDatabaseFailure.ResultChanged, target.IsFailure ? target.Error.Message : null);
    }

    /// <summary>
    /// RN-EDIT-003 e 010: depois de um comando que pode ter trocado o esquema ou o banco, o lugar é lido na sessão uma vez, antes do próximo comando que lê tabelas,
    /// e o catálogo é perguntado fora dela, com esse esquema; o de outro banco, numa conexão aberta nele. Assim o alvo vem com linhas por ler, e a sessão não
    /// espera a trava de outra. Sem comando desses, nenhuma consulta a mais.
    /// </summary>
    [Trait("DatabaseSessionService", "GetEditTargetAsync")]
    [Theory(DisplayName = "OK o alvo do resultado lido depois de uma troca é perguntado fora da sessão, no esquema e no banco em que ela estava")]
    [InlineData(EDatabaseEngine.MySql, "USE LOJA", null, "LOJA", null, "LOJA")]
    [InlineData(EDatabaseEngine.MySql, "USE producao", null, "producao", null, null)]
    [InlineData(EDatabaseEngine.Db2, "SET SCHEMA LOJA", null, "LOJA", null, null)]
    [InlineData(EDatabaseEngine.SqlServer, "USE OUTRO", "OUTRO", "dbo", "OUTRO", "OUTRO")]
    [InlineData(EDatabaseEngine.SqlServer, "USE producao", "producao", "dbo", null, null)]
    [InlineData(EDatabaseEngine.SqlServer, "EXEC dbo.troca", "producao", "dbo", null, null)]
    [InlineData(EDatabaseEngine.Informix, "DATABASE outro", "outro", "operador", "outro", "outro")]
    [InlineData(EDatabaseEngine.MySql, "SET NAMES utf8mb4", null, null, null, null)]
    [InlineData(EDatabaseEngine.MySql, "CALL p()", null, null, null, null)]
    [InlineData(EDatabaseEngine.MySql, null, null, null, null, null)]
    public async Task GetEditTarget_AfterTheSessionMoved_AsksElsewhereInThatPlace(EDatabaseEngine engine, string? command, string? database, string? schema, string? connects, string? answered)
    {
        //Arrange
        var elsewhere = new FakeConnection { Catalog = [Db2Pedido] };
        var client = new TwoPlacesClient(engine, _connection, elsewhere);
        _connection.Place = () => Task.FromResult(Result.Success<SessionPlace?, DatabaseFailure>(new SessionPlace(database, schema)));
        var service = new DatabaseSessionService([client], _vault.Object, _clock, Logger.None);
        var session = (await service.OpenAsync(Guid.NewGuid(), Settings with { Engine = engine }, 0, CancellationToken.None)).Value.ID;
        if (command is not null)
            await RunAsync(service, session, command);

        await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO");
        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO", true);

        //Act
        var target = await service.GetEditTargetAsync(session, current, null, CancellationToken.None);

        //Assert
        Assert.True(target.IsSuccess, target.IsFailure ? target.Error.Message : null);
        Assert.Equal((0, 1, true), (_connection.DescribeCalls, elsewhere.DescribeCalls, _connection.HasOpenCursor));
        Assert.Equal(schema is null ? 0 : 1, _connection.PlaceReads);
        Assert.Equal(schema, Assert.Single(Assert.Single(elsewhere.Described).Names).CurrentSchema);
        Assert.Equal((connects ?? Settings.Database, answered), (client.Databases[^1], target.Value.Database));
    }

    /// <summary>
    /// RN-EDIT-003: sem saber onde a sessão está, o resultado fica só leitura, e nunca com a tabela do lugar em que ela abriu; o comando roda do mesmo jeito. O
    /// próximo pergunta de novo. No banco de outro servidor do Informix nem se pergunta: nenhuma outra conexão chega lá.
    /// </summary>
    [Trait("DatabaseSessionService", "ExecuteAsync")]
    [Theory(DisplayName = "OK sem saber o lugar da sessão o comando roda, e o resultado é só leitura")]
    [InlineData(EDatabaseEngine.SqlServer, "USE OUTRO", 1)]
    [InlineData(EDatabaseEngine.Informix, "DATABASE outro@servidor", 0)]
    public async Task ExecuteAsync_WithoutKnowingThePlace_RunsAndStaysReadOnly(EDatabaseEngine engine, string command, int reads)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);
        _connection.Place = () => Task.FromResult(Result.Failure<SessionPlace?, DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ExecutionFailed, "sem resposta")));
        await RunAsync(service, session, command);

        //Act
        var current = await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO");
        var target = await service.GetEditTargetAsync(session, current, null, CancellationToken.None);
        _connection.Place = () => Task.FromResult(Result.Success<SessionPlace?, DatabaseFailure>(new SessionPlace("producao", "dbo")));
        await RunAsync(service, session, engine == EDatabaseEngine.Informix ? "DATABASE producao" : "SET NOCOUNT ON");
        var again = await service.GetEditTargetAsync(session, await ReadAsync(service, session, "SELECT ID, STATUS FROM PEDIDO"), null, CancellationToken.None);

        //Assert
        Assert.Equal(EDatabaseFailure.ResultNotEditable, target.Error.Kind);
        Assert.StartsWith("Um comando anterior pode ter trocado o esquema ou o banco atual da sessão, e ela não disse em qual está", target.Error.Reason);
        Assert.Equal((reads + 1, 1), (_connection.PlaceReads, _connection.DescribeCalls));
        Assert.True(again.IsSuccess, again.IsFailure ? again.Error.Message : null);
    }

    /// <summary>RN-SQL-010: o "cancelar" que chega durante a leitura do lugar é do comando inteiro: o SELECT não roda depois dela.</summary>
    [Trait("DatabaseSessionService", "Cancel")]
    [Fact(DisplayName = "OK cancelar durante a leitura do lugar da sessão cancela o comando, que não chega ao banco")]
    public async Task Cancel_WhileThePlaceIsRead_StopsTheCommand()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.SqlServer);
        var place = new TaskCompletionSource<Result<SessionPlace?, DatabaseFailure>>();
        _connection.Place = () => place.Task;
        await RunAsync(service, session, "USE OUTRO");
        var running = service.ExecuteAsync(session, "SELECT ID, STATUS FROM PEDIDO", null, QueryPaging.DefaultPageSize, false, [], CancellationToken.None);

        //Act
        service.Cancel(session);
        place.SetResult(new SessionPlace("OUTRO", "dbo"));
        var ran = await running;

        //Assert
        Assert.Equal(ECancelOutcome.Canceled, ran.Error.Outcome);
        Assert.Equal(["USE OUTRO"], _connection.Executed);
    }

    /// <summary>
    /// RN-GRADE-020: a tela guarda o alvo do "Gerar SQL" por comando, e o mesmo texto pode ler outra tabela: a página leva a identidade das tabelas lidas, que só
    /// muda quando elas podem ter mudado.
    /// </summary>
    [Trait("DatabaseSessionService", "ExecuteAsync")]
    [Theory(DisplayName = "OK a identidade das tabelas da página é a do lugar da sessão, e volta a ser a mesma quando ela volta")]
    [InlineData(EDatabaseEngine.MySql, "USE outro", null, "outro", ".outro")]
    [InlineData(EDatabaseEngine.SqlServer, "USE outro", "outro", "dbo", "outro.dbo")]
    [InlineData(EDatabaseEngine.Informix, "DATABASE outro", "outro", "operador", "outro.operador")]
    public async Task ExecuteAsync_ShouldIdentifyTheTablesByThePlace(EDatabaseEngine engine, string command, string? database, string schema, string identity)
    {
        //Arrange
        var (service, session) = await OpenAsync(engine);
        _connection.Place = () => Task.FromResult(Result.Success<SessionPlace?, DatabaseFailure>(new SessionPlace(database, schema)));

        //Act
        var before = await TablesReadAsync(service, session, PedidoColumns);
        await RunAsync(service, session, command);
        var after = await TablesReadAsync(service, session, PedidoColumns);
        await RunAsync(service, session, command);
        var again = await TablesReadAsync(service, session, PedidoColumns);

        //Assert
        Assert.Equal((null, identity, identity), (before, after, again));
    }

    /// <summary>
    /// No PostgreSQL a resposta diz a tabela de cada coluna, e a identidade é a delas: não muda com a conta de outra sessão, nem com um `SET` que não trocou a
    /// tabela, e muda quando o caminho de busca leva a outra, também depois do Rollback que o desfaz.
    /// </summary>
    [Trait("DatabaseSessionService", "ExecuteAsync")]
    [Fact(DisplayName = "OK no PostgreSQL a identidade das tabelas da página são os identificadores que a resposta traz")]
    public async Task ExecuteAsync_InPostgreSql_ShouldIdentifyTheTablesByTheResponse()
    {
        //Arrange
        var (service, session) = await OpenAsync(EDatabaseEngine.PostgreSql);
        static QueryColumn[] From(long table) => [.. PedidoColumns.Select((column, index) => column with { Origin = new ColumnOrigin(table, index + 1) })];

        //Act
        var before = await TablesReadAsync(service, session, From(10));
        await RunAsync(service, session, "SET lock_timeout = '5s'");
        var same = await TablesReadAsync(service, session, From(10));
        await RunAsync(service, session, "SET search_path TO outro");
        var other = await TablesReadAsync(service, session, From(20));

        //Assert
        Assert.Equal(("10", "10", "20"), (before, same, other));
        Assert.Null(await TablesReadAsync(service, session, PedidoColumns));
    }

    /// <summary>Executa o SELECT de `PEDIDO` com as colunas dadas, e devolve a identidade das tabelas que a página traz.</summary>
    private async Task<string?> TablesReadAsync(DatabaseSessionService service, Guid session, IReadOnlyList<QueryColumn> columns)
    {
        _connection.Outcomes.Enqueue(new QueryOutcome(new QueryPage(columns, [["1", "aberta"]], false, 1, []), null, 1));

        return (await service.ExecuteAsync(session, "SELECT ID, STATUS FROM PEDIDO", null, QueryPaging.DefaultPageSize, false, [], CancellationToken.None)).Value.Page!.TablesRead;
    }

    /// <summary>O client de mentira em que a primeira conexão é a da sessão, e as seguintes, as abertas à parte, estão em outro lugar.</summary>
    private sealed class TwoPlacesClient(EDatabaseEngine engine, FakeConnection session, FakeConnection elsewhere) : IDatabaseClient
    {
        /// <summary>O banco de cada conexão aberta, na ordem: a da sessão e a do catálogo à parte.</summary>
        public List<string> Databases { get; } = [];

        public EDatabaseEngine Engine => engine;

        public Task<Result<IDatabaseConnection, DatabaseFailure>> OpenAsync(ConnectionSettings settings, CancellationToken cancellationToken)
        {
            Databases.Add(settings.Database);

            return Task.FromResult(Result.Success<IDatabaseConnection, DatabaseFailure>(Databases.Count == 1 ? session : elsewhere));
        }
    }

    /// <summary>O client de mentira de um banco dado, com a mesma conexão sempre (a da sessão, a do catálogo à parte).</summary>
    private sealed class EngineClient(EDatabaseEngine engine, FakeConnection connection) : IDatabaseClient
    {
        public EDatabaseEngine Engine => engine;

        public Task<Result<IDatabaseConnection, DatabaseFailure>> OpenAsync(ConnectionSettings settings, CancellationToken cancellationToken)
            => Task.FromResult(Result.Success<IDatabaseConnection, DatabaseFailure>(connection));
    }
}
