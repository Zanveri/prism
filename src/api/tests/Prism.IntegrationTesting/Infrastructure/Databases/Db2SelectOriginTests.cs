using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Transfers.Imports;
using Prism.IntegrationTesting.Configurations;

namespace Prism.IntegrationTesting.Infrastructure.Databases;

/// <summary>
/// De onde vêm as colunas no Db2 11.5 quando o `FROM` não é uma tabela comum: a que tem coluna `IMPLICITLY HIDDEN`, que o catálogo lista e o `SELECT *` não
/// traz, e o apelido de tabela (o do esquema, o de outro apelido, o público e o de visão).
/// </summary>
[TestFixture]
[Category("Databases")]
[Category("Db2")]
public sealed class Db2SelectOriginTests : SelectOriginTests
{
    private readonly string _suffix = $"{Guid.NewGuid():N}"[..8].ToUpperInvariant();

    private string Schema => $"ORI_{_suffix}";

    protected override EDatabaseEngine Engine => EDatabaseEngine.Db2;

    protected override Task<ConnectionSettings> StartDatabaseAsync()
        => Db2Singleton.GetSettingsAsync();

    protected override Task CreateAsync()
        => RunAsync(
            $"CREATE SCHEMA {Schema}",
            $"CREATE TABLE {Schema}.PEDIDO (ID INTEGER NOT NULL PRIMARY KEY, SEGREDO VARCHAR(20) NOT NULL DEFAULT 'x' IMPLICITLY HIDDEN, STATUS VARCHAR(20), MUDADA TIMESTAMP NOT NULL GENERATED ALWAYS FOR EACH ROW ON UPDATE AS ROW CHANGE TIMESTAMP IMPLICITLY HIDDEN)",
            $"INSERT INTO {Schema}.PEDIDO (ID, STATUS) VALUES (1, 'aberta')",
            $"CREATE VIEW {Schema}.RESUMO AS SELECT ID, STATUS AS ESTADO FROM {Schema}.PEDIDO",
            $"CREATE ALIAS {Schema}.APELIDO FOR {Schema}.PEDIDO",
            $"CREATE ALIAS {Schema}.APELIDO2 FOR {Schema}.APELIDO",
            $"CREATE ALIAS {Schema}.DA_VISAO FOR {Schema}.RESUMO",
            $"CREATE ALIAS {Schema}.PERDIDO FOR {Schema}.NAO_EXISTE",
            $"CREATE PUBLIC ALIAS PUB_{_suffix} FOR TABLE {Schema}.PEDIDO");

    protected override Task DropAsync()
        => RunAsync(
            $"DROP PUBLIC ALIAS PUB_{_suffix}",
            $"DROP ALIAS {Schema}.PERDIDO",
            $"DROP ALIAS {Schema}.DA_VISAO",
            $"DROP ALIAS {Schema}.APELIDO2",
            $"DROP ALIAS {Schema}.APELIDO",
            $"DROP VIEW {Schema}.RESUMO",
            $"DROP TABLE {Schema}.PEDIDO",
            $"DROP SCHEMA {Schema} RESTRICT");

    /// <summary>RN-EDIT-025: a Estrutura mostra a coluna oculta, com a marca; o `*` não a conta, e a escrita é achada.</summary>
    [Test]
    public async Task EditTarget_OfATableWithHiddenColumns_KnowsItsColumns()
    {
        var session = await OpenSessionAsync();

        var columns = Value(await Service.GetColumnsAsync(session, Schema, "PEDIDO", CancellationToken.None));
        var star = await KnownTargetAsync(session, $"SELECT * FROM {Schema}.PEDIDO");
        var written = await KnownTargetAsync(session, $"SELECT P.SEGREDO, P.*, MUDADA FROM {Schema}.PEDIDO P");

        Assert.That(columns.Select(column => (column.Name, column.Hidden)), Is.EqualTo(new[] { ("ID", false), ("SEGREDO", true), ("STATUS", false), ("MUDADA", true) }));
        Assert.That(BaseColumns(star), Is.EqualTo(new[] { "ID", "STATUS" }));
        Assert.That((star.Tables[0].Editable, star.RowOperations), Is.EqualTo((true, true)), star.Tables[0].Reason);
        Assert.That(BaseColumns(written), Is.EqualTo(new[] { "SEGREDO", "ID", "STATUS", "MUDADA" }));
        Assert.That(written.Columns.Select(column => (column.Editable, column.Generated)), Is.EqualTo(new[] { (true, null), (true, null), (true, (string?)null), (false, ColumnGeneration.Always) }));
    }

    /// <summary>
    /// RN-EDIT-003: depois de um `SET SCHEMA`, a tabela sem esquema é a do esquema da sessão, que a conexão à parte não tem: o alvo do resultado diz a que a
    /// consulta leu, também pelo apelido do esquema e pelo público, e o "Salvar" grava nela. Vem com linhas por ler, e o "Carregar mais" continua.
    /// </summary>
    [Test]
    public async Task EditTarget_AfterASetSchema_IsTheTableTheSessionRead()
    {
        await RunAsync($"DELETE FROM {Schema}.PEDIDO", $"INSERT INTO {Schema}.PEDIDO (ID, STATUS) VALUES (1, 'aberta')");
        var session = await OpenSessionAsync();
        await ReadAsync(session, $"SET SCHEMA {Schema}");
        var page = await ReadAsync(session, "SELECT * FROM PEDIDO");

        var target = Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));
        var saved = await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "paga")])], CancellationToken.None);
        var many = await ReadAsync(session, $"SELECT P.ID FROM PEDIDO P, SYSCAT.COLUMNS C");
        var withRowsLeft = Value(await Service.GetEditTargetAsync(session, many.ResultID!.Value, null, CancellationToken.None));
        var more = await Service.FetchNextAsync(session, CancellationToken.None);
        var alias = await KnownTargetAsync(session, "SELECT * FROM APELIDO");
        var ofEveryone = await KnownTargetAsync(session, $"SELECT * FROM PUB_{_suffix}");

        Assert.That((target.Tables[0].Schema, target.Tables[0].Editable, string.Join(',', BaseColumns(target))), Is.EqualTo((Schema, true, "ID,STATUS")));
        Assert.That(Value(saved), Is.EqualTo(1));
        Assert.That((many.HasMore, withRowsLeft.Tables[0].Schema), Is.EqualTo((true, Schema)));
        Assert.That((alias.Tables[0].Schema, alias.Tables[0].KeyColumns.Single(), ofEveryone.Tables[0].Schema), Is.EqualTo((Schema, "ID", "SYSPUBLIC")));
        Assert.That(more.IsSuccess, Is.True, more.IsFailure ? more.Error.Message : null);
    }

    /// <summary>RN-IMPORT-009: a prévia da importação sabe que a coluna é oculta, e o mapeamento pela posição a pula.</summary>
    [Test]
    public async Task ImportMapping_ByPosition_SkipsTheHiddenColumns()
    {
        await using var connection = Value(await Client.OpenAsync(Settings, CancellationToken.None));

        var catalog = Value(await connection.DescribeImportTargetAsync(Schema, "PEDIDO", CancellationToken.None))!;
        var columns = ImportTargets.TableOf(EDatabaseEngine.Db2, catalog).Columns;

        Assert.That(ImportMapping.Suggest(["1", "2", "3"], byName: false, columns), Is.EqualTo(new[] { new ImportMappingEntry(0, "ID"), new ImportMappingEntry(1, "STATUS") }));
        Assert.That(ImportMapping.Suggest(["segredo"], byName: true, columns), Is.EqualTo(new[] { new ImportMappingEntry(0, "SEGREDO") }));
    }

    /// <summary>RN-EDIT-025: a tabela com coluna oculta se edita, também na coluna oculta que o comando pediu.</summary>
    [Test]
    public async Task Edits_OfATableWithHiddenColumns_AreSaved()
    {
        await RunAsync($"DELETE FROM {Schema}.PEDIDO", $"INSERT INTO {Schema}.PEDIDO (ID, STATUS) VALUES (1, 'aberta')");
        var session = await OpenSessionAsync();
        var page = await ReadAsync(session, $"SELECT ID, STATUS, SEGREDO FROM {Schema}.PEDIDO");
        Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));

        var applied = await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "paga"), new EditValue(2, "y")]), new EditChange(EEditKind.Insert, 0, [], [new EditValue(0, "2"), new EditValue(1, "nova")])], CancellationToken.None);

        Assert.That(Value(applied), Is.EqualTo(2));
        Assert.That((await ReadAsync(session, $"SELECT ID, STATUS, SEGREDO FROM {Schema}.PEDIDO ORDER BY 1")).Rows, Is.EqualTo(new[] { new[] { "1", "paga", "y" }, ["2", "nova", "x"] }));
    }

    /// <summary>RN-EDIT-026: o apelido traz as colunas e a chave da tabela a que leva, com o nome dele, e continua só leitura.</summary>
    [Test]
    [TestCase("{0}.APELIDO", "{0}", "APELIDO", "ID,STATUS", "ID")]
    [TestCase("{0}.APELIDO2 A", "{0}", "APELIDO2", "ID,STATUS", "ID")]
    [TestCase("{0}.DA_VISAO", "{0}", "DA_VISAO", "ID,ESTADO", "")]
    [TestCase("PUB_{1}", "SYSPUBLIC", "PUB_{1}", "ID,STATUS", "ID")]
    [TestCase("SYSPUBLIC.PUB_{1}", "SYSPUBLIC", "PUB_{1}", "ID,STATUS", "ID")]
    public async Task EditTarget_OfAnAlias_KnowsTheColumnsAndTheKeyOfItsTable(string from, string schema, string name, string columns, string key)
    {
        var session = await OpenSessionAsync();

        var target = await KnownTargetAsync(session, $"SELECT * FROM {string.Format(from, Schema, _suffix)}");

        var table = target.Tables.Single();
        var alias = string.Format(name, Schema, _suffix);
        Assert.That((table.Schema, table.Name, table.Kind, table.Editable, table.Reason, table.Database), Is.EqualTo((string.Format(schema, Schema), alias, EditTableKind.Other, false, (string?)$"{alias} não é uma tabela", (string?)null)));
        Assert.That(BaseColumns(target), Is.EqualTo(columns.Split(',')));
        Assert.That(table.KeyColumns, Is.EqualTo(key.Split(',', StringSplitOptions.RemoveEmptyEntries)));
        Assert.That(target.RowOperations, Is.False);
    }

    /// <summary>RN-EDIT-026: o apelido que não leva a tabela nenhuma cai como antes: só o nome dele, sem erro.</summary>
    [Test]
    public async Task DescribeEditTables_OfAnAliasThatLeadsNowhere_DoesNotFail()
    {
        await using var connection = Value(await Client.OpenAsync(Settings, CancellationToken.None));

        var described = Value(await connection.DescribeEditTablesAsync(new EditTables([new EditTableName(Schema, "PERDIDO", string.Empty)], []), CancellationToken.None));

        Assert.That((described[0]!.Kind, described[0]!.Synonym, described[0]!.Columns.Count), Is.EqualTo((EditTableKind.Other, false, 0)));
    }

    /// <summary>RN-GRADE-019: os comandos na forma em que o "Gerar SQL" os escreve, com o nome do apelido, rodam no servidor.</summary>
    [Test]
    [TestCase("\"{0}\".\"APELIDO2\"")]
    [TestCase("\"PUB_{1}\"")]
    [TestCase("\"SYSPUBLIC\".\"PUB_{1}\"")]
    public async Task GeneratedSql_WithTheNameOfAnAlias_Runs(string written)
    {
        var name = string.Format(written, Schema, _suffix);

        await RunAsync(
            $"INSERT INTO {name} (\"ID\", \"STATUS\") VALUES (8, 'nova')",
            $"UPDATE {name}\nSET \"STATUS\" = 'mudada'\nWHERE \"ID\" = 8",
            $"SELECT \"ID\", \"STATUS\"\nFROM {name}\nWHERE \"ID\" = 8",
            $"DELETE FROM {name}\nWHERE \"ID\" = 8");
    }
}
