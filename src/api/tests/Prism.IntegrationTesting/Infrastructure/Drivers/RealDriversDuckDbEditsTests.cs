using Microsoft.Extensions.DependencyInjection;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;

namespace Prism.IntegrationTesting.Infrastructure.Drivers;

/// <summary>
/// RN-EDIT-002 e 003 no DuckDB, com o banco de verdade e o serviço das sessões de verdade: a tabela que o alvo diz é a que o comando leu (o esquema e o banco
/// atuais, o caminho de busca e a tabela temporária), e é nela que o "Salvar" grava. A chave é a virtual, porque o Prism não lê as do DuckDB.
/// </summary>
public sealed partial class RealDriversTests
{
    /// <summary>`main.pedido`, `abc.pedido`, `abc.so_abc` e, no arquivo anexado `outro`, outra `main.pedido`: cada linha diz de onde é.</summary>
    private async Task<(IDatabaseSessionService Service, Guid Session)> OpenDuckDbEditsAsync(params string[] commands)
    {
        var service = _provider.GetRequiredService<IDatabaseSessionService>();
        var file = Path.Combine(Directory.CreateTempSubdirectory("prism-tests-duckdb-").FullName, "edicao.duckdb");
        var opened = await service.OpenAsync(Guid.NewGuid(), new ConnectionSettings(EDatabaseEngine.DuckDb, "localhost", 1, file, "duckdb", ServerPassword), 0, CancellationToken.None);
        Assert.That(opened.IsSuccess, Is.True, opened.IsFailure ? opened.Error.Message : null);

        string[] tables = ["CREATE SCHEMA abc", "ATTACH ':memory:' AS outro", .. Table("main.pedido"), .. Table("abc.pedido"), .. Table("abc.so_abc"), .. Table("outro.main.pedido")];
        foreach (var sql in tables.Concat(commands))
            await RunDuckDbAsync(service, opened.Value.ID, sql);

        return (service, opened.Value.ID);
    }

    private static string[] Table(string name)
        => [$"CREATE {(name.StartsWith("temp.", StringComparison.Ordinal) ? "TEMP " : string.Empty)}TABLE {name} (Id INTEGER, Nome VARCHAR)", $"INSERT INTO {name} VALUES (1, '{name}')"];

    private static async Task<QueryPage?> RunDuckDbAsync(IDatabaseSessionService service, Guid session, string sql, params Guid[] keep)
    {
        var ran = await service.ExecuteAsync(session, sql, null, QueryPaging.DefaultPageSize, false, keep, CancellationToken.None);
        Assert.That(ran.IsSuccess, Is.True, ran.IsFailure ? $"{sql}: {ran.Error.Message}" : null);

        return ran.Value.Page;
    }

    [TestCase("SELECT * FROM pedido", null, "main.pedido", TestName = "DuckDb_Edits_TheTableOfTheCurrentSchema")]
    [TestCase("SELECT p.ID, NOME FROM Pedido P", null, "main.pedido", TestName = "DuckDb_Edits_WhateverTheCase")]
    [TestCase("SELECT * FROM ABC.PEDIDO", null, "abc.pedido", TestName = "DuckDb_Edits_TheTableOfTheWrittenSchema")]
    [TestCase("SELECT * FROM pedido", "SET search_path = 'abc,main'", "abc.pedido", TestName = "DuckDb_Edits_TheFirstTableOfTheSearchPath")]
    [TestCase("SELECT * FROM pedido", "SET schema = 'ABC'", "abc.pedido", TestName = "DuckDb_Edits_TheTableOfTheChosenSchema")]
    [TestCase("SELECT * FROM pedido", "USE abc", "abc.pedido", TestName = "DuckDb_Edits_TheTableOfTheUsedSchema")]
    [TestCase("SELECT * FROM main.pedido", "USE abc", "main.pedido", TestName = "DuckDb_Edits_TheWrittenSchemaInsteadOfTheUsedOne")]
    [TestCase("SELECT * FROM pedido", "USE outro", "outro.main.pedido", TestName = "DuckDb_Edits_TheTableOfTheUsedDatabase")]
    public async Task DuckDb_Edits_TheTableTheQueryRead(string sql, string? command, string expected)
    {
        var (service, session) = await OpenDuckDbEditsAsync(command is null ? [] : [command]);
        var page = (await RunDuckDbAsync(service, session, sql))!;
        Assert.That(page.Rows[0][1], Is.EqualTo(expected), "o banco leu outra tabela, e o caso está errado");

        var target = await service.GetEditTargetAsync(session, page.ResultID!.Value, null, [new VirtualTableKey(0, [0])], CancellationToken.None);
        Assert.That(target.IsSuccess, Is.True, target.IsFailure ? target.Error.Message : null);
        var table = target.Value.Tables.Single();
        Assert.That((table.Schema, table.Name, table.Editable, table.Reason), Is.EqualTo((expected.Split('.')[^2], "pedido", true, (string?)null)));
        Assert.That(target.Value.Columns.Select(column => column.BaseColumn), Is.EqualTo(new[] { "Id", "Nome" }));

        var saved = await service.ApplyEditsAsync(session, page.ResultID!.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "EDITADO")])], CancellationToken.None);
        Assert.That(saved.IsSuccess, Is.True, saved.IsFailure ? saved.Error.Message : null);

        // Só a tabela que o comando leu mudou.
        await RunDuckDbAsync(service, session, "USE edicao.main");
        foreach (var name in new[] { "main.pedido", "abc.pedido", "outro.main.pedido" })
            Assert.That((await RunDuckDbAsync(service, session, $"SELECT Nome FROM {(name.StartsWith("outro.", StringComparison.Ordinal) ? name : "edicao." + name)}"))!.Rows[0][0], Is.EqualTo(name == expected ? "EDITADO" : name), name);
    }

    [TestCase("SELECT * FROM outro.pedido", null, "outro.main.pedido", "pedido não foi achada no banco atual da sessão", TestName = "DuckDb_ReadsOnly_TheTableOfAnAttachedDatabase")]
    [TestCase("SELECT * FROM so_abc", "SET search_path = 'edicao.abc,outro.main'", "abc.so_abc", "so_abc não foi achada no banco atual da sessão", TestName = "DuckDb_ReadsOnly_ASearchPathOfTwoDatabases")]
    [TestCase("SELECT * FROM pedido", "temp", "temp.pedido", "pedido é uma tabela temporária da sessão", TestName = "DuckDb_ReadsOnly_TheTemporaryTable")]
    [TestCase("SELECT * FROM main.pedido", "temp", "temp.pedido", "pedido é uma tabela temporária da sessão", TestName = "DuckDb_ReadsOnly_TheTemporaryTableThatHidesTheOneOfMain")]
    public async Task DuckDb_ReadsOnly_WhatItCannotName(string sql, string? command, string expected, string reason)
    {
        var (service, session) = await OpenDuckDbEditsAsync(command switch { null => [], "temp" => Table("temp.pedido"), _ => [command] });
        var page = (await RunDuckDbAsync(service, session, sql))!;
        Assert.That(page.Rows[0][1], Is.EqualTo(expected), "o banco leu outra tabela, e o caso está errado");

        var target = await service.GetEditTargetAsync(session, page.ResultID!.Value, null, [new VirtualTableKey(0, [0])], CancellationToken.None);
        Assert.That(target.IsSuccess, Is.True, target.IsFailure ? target.Error.Message : null);
        Assert.That((target.Value.Tables.Single().Editable, target.Value.Tables.Single().Reason), Is.EqualTo((false, reason)));

        var saved = await service.ApplyEditsAsync(session, page.ResultID!.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "EDITADO")])], CancellationToken.None);
        Assert.That(saved.IsFailure, Is.True, "o Salvar gravou numa tabela só leitura");
        Assert.That((await RunDuckDbAsync(service, session, "SELECT Nome FROM edicao.main.pedido"))!.Rows[0][0], Is.EqualTo("main.pedido"));
    }

    /// <summary>RN-SQL-024: depois de um `USE`, o `main.pedido` do resultado guardado é o de outro banco: nada se grava.</summary>
    [Test]
    public async Task DuckDb_LocksTheKeptResult_AfterTheDatabaseChanges()
    {
        var (service, session) = await OpenDuckDbEditsAsync();
        var kept = (await RunDuckDbAsync(service, session, "SELECT * FROM main.pedido"))!.ResultID!.Value;
        var target = await service.GetEditTargetAsync(session, kept, null, [new VirtualTableKey(0, [0])], CancellationToken.None);
        Assert.That(target.Value.Tables.Single().Editable, Is.True);
        await RunDuckDbAsync(service, session, "USE outro", kept);

        var saved = await service.ApplyEditsAsync(session, kept, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "EDITADO")])], CancellationToken.None);

        Assert.That(saved.Error.Kind, Is.EqualTo(EDatabaseFailure.ResultChanged));
        Assert.That((await RunDuckDbAsync(service, session, "SELECT Nome FROM outro.main.pedido"))!.Rows[0][0], Is.EqualTo("outro.main.pedido"));
    }
}
