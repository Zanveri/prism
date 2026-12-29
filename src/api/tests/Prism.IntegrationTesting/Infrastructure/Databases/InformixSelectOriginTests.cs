using Prism.Infrastructure.Databases.Models;
using Prism.IntegrationTesting.Configurations;

namespace Prism.IntegrationTesting.Infrastructure.Databases;

/// <summary>
/// As formas de `FROM` do Informix 14.10 em que o Prism não sabia de onde vêm as colunas: a tabela com as colunas ocultas da replicação e da versão da linha,
/// o sinônimo (público, privado, de visão e para outro banco), a tabela com o banco na frente, o dono entre aspas simples, os parênteses e o `ONLY`. O outro
/// banco é criado e apagado aqui, com log como o `prism`: o Informix só lê, de uma sessão, bancos com o mesmo modo de log.
/// </summary>
[TestFixture]
[Category("Databases")]
[Category("Informix")]
public sealed class InformixSelectOriginTests : SelectOriginTests
{
    private readonly string _suffix = $"{Guid.NewGuid():N}"[..8];
    private readonly string _owner = $"ori_{Guid.NewGuid():N}"[..14];

    /// <summary>O outro banco do mesmo servidor.</summary>
    private string Other => $"outro_{_suffix}";

    /// <summary>Um banco `MODE ANSI`, em que o dono sem aspas vale em maiúsculas: aqui há duas `pedido`, a do dono em maiúsculas e a do em minúsculas.</summary>
    private string Ansi => $"ansi_{_suffix}";

    /// <summary>Um banco com o nome de uma palavra do comando.</summary>
    private const string Keyword = "order";

    protected override EDatabaseEngine Engine => EDatabaseEngine.Informix;

    protected override Task<ConnectionSettings> StartDatabaseAsync()
        => InformixSingleton.GetSettingsAsync();

    protected override async Task CreateAsync()
    {
        await InformixSingleton.RunScriptAsync($"""
            CREATE DATABASE {Other} WITH LOG;
            CREATE TABLE {_owner}.{Table("pedido")} (id INTEGER NOT NULL PRIMARY KEY, situacao VARCHAR(20), numero SERIAL) WITH REPLCHECK;
            INSERT INTO {_owner}.{Table("pedido")} VALUES (7, 'do outro', 0);
            CREATE TABLE {_owner}.{Table("la")} (id INTEGER NOT NULL PRIMARY KEY);
            CREATE TABLE {_owner}.{Table("gemea")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20));
            INSERT INTO {_owner}.{Table("gemea")} VALUES (1, 'do outro');
            CREATE TABLE {_owner}.{Table("alheia")} (codigo INTEGER NOT NULL PRIMARY KEY);
            CREATE PRIVATE SYNONYM a_{_owner}.{Table("beta")} FOR {_owner}.{Table("alheia")};
            CREATE SYNONYM {_owner}.{Table("beta")} FOR {_owner}.{Table("pedido")};
            CREATE DATABASE {Ansi} WITH LOG MODE ANSI;
            CREATE TABLE {_owner}.{Table("pedido")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20));
            CREATE TABLE "{_owner}".{Table("pedido")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20));
            CREATE TABLE {_owner}.{Table("so_maiusculo")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20));
            INSERT INTO {_owner}.{Table("pedido")} VALUES (1, 'MAIUSCULO');
            INSERT INTO "{_owner}".{Table("pedido")} VALUES (1, 'minusculo');
            CREATE TABLE {Table("do_servidor")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20));
            INSERT INTO {Table("do_servidor")} VALUES (1, 'aberta');
            COMMIT WORK;
            CREATE DATABASE {Keyword} WITH LOG;
            CREATE TABLE {_owner}.{Table("pedido")} (id INTEGER NOT NULL PRIMARY KEY, situacao VARCHAR(20));
            """, new Dictionary<string, byte[]>());

        await RunAsync([
            $"CREATE TABLE {_owner}.{Table("pedido")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20))",
            $"INSERT INTO {_owner}.{Table("pedido")} VALUES (1, 'aberta')",
            $"CREATE TABLE {_owner}.{Table("gemea")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20))",
            $"INSERT INTO {_owner}.{Table("gemea")} VALUES (1, 'daqui')",
            $"CREATE TABLE {_owner}.{Table("replcheck")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20)) WITH REPLCHECK",
            $"CREATE UNIQUE INDEX {_owner}.ix_{Table("replcheck")} ON {_owner}.{Table("replcheck")} (id, ifx_replcheck)",
            $"CREATE TABLE {_owner}.{Table("erkey")} (id INTEGER, status VARCHAR(20)) WITH ERKEY",
            $"CREATE TABLE {_owner}.{Table("erkeypk")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20)) WITH ERKEY",
            $"CREATE TABLE {_owner}.{Table("vercols")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20)) WITH VERCOLS",
            $"CREATE TABLE {_owner}.{Table("crcols")} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20)) WITH CRCOLS",
            .. HiddenTables.Select(table => $"INSERT INTO {_owner}.{Table(table)} (id, status) VALUES (1, 'aberta')"),
            $"CREATE VIEW {_owner}.{Table("resumo")} AS SELECT id, status AS estado FROM {_owner}.{Table("replcheck")}",
            $"CREATE SYNONYM {_owner}.{Table("sin")} FOR {_owner}.{Table("replcheck")}",
            $"CREATE PRIVATE SYNONYM {Table("sinp")} FOR {_owner}.{Table("pedido")}",
            $"CREATE SYNONYM {_owner}.{Table("sinv")} FOR {_owner}.{Table("resumo")}",
            $"CREATE SYNONYM {_owner}.{Table("sinf")} FOR {Other}:{_owner}.{Table("pedido")}",
            $"CREATE SYNONYM {_owner}.{Table("sins")} FOR {Other}@informix:{_owner}.{Table("la")}",
            $"CREATE TABLE {_owner}.{Table("alheia")} (codigo INTEGER NOT NULL PRIMARY KEY)",
            $"CREATE PRIVATE SYNONYM a_{_owner}.{Table("beta")} FOR {_owner}.{Table("alheia")}",
            $"CREATE PRIVATE SYNONYM z_{_owner}.{Table("beta")} FOR {_owner}.{Table("alheia")}",
            $"CREATE SYNONYM {_owner}.{Table("beta")} FOR {_owner}.{Table("pedido")}",
            $"CREATE PRIVATE SYNONYM a_{_owner}.{Table("gama")} FOR {_owner}.{Table("alheia")}",
            $"CREATE PRIVATE SYNONYM {Table("gama")} FOR {_owner}.{Table("pedido")}"]);
    }

    protected override async Task DropAsync()
    {
        await RunAsync([.. new[] { "sins", "sinf", "sinv", "sinp", "sin", $"a_{_owner}.beta", $"z_{_owner}.beta", "beta", $"a_{_owner}.gama", "gama" }.Select(name => $"DROP SYNONYM {Table(name)}"), $"DROP VIEW {_owner}.{Table("resumo")}", .. HiddenTables.Concat(["pedido", "alheia", "gemea"]).Select(table => $"DROP TABLE {_owner}.{Table(table)}")]);
        await InformixSingleton.RunScriptAsync($"DATABASE sysmaster;\nDROP DATABASE {Other};\nDROP DATABASE {Ansi};\nDROP DATABASE {Keyword};", new Dictionary<string, byte[]>());
    }

    private static readonly string[] HiddenTables = ["replcheck", "erkey", "erkeypk", "vercols", "crcols"];

    /// <summary>
    /// RN-EDIT-025: as colunas que a replicação e a versão da linha acrescentam não saem no `SELECT *` nem se escrevem num `CREATE TABLE`: a leitura do
    /// catálogo não as traz, e a tabela diz de onde vêm as colunas como uma comum.
    /// </summary>
    [Test]
    [TestCase("replcheck", true)]
    [TestCase("erkeypk", true)]
    [TestCase("vercols", true)]
    [TestCase("crcols", true)]
    [TestCase("erkey", false)]
    public async Task EditTarget_OfATableWithHiddenColumns_KnowsItsColumns(string table, bool withKey)
    {
        var session = await OpenSessionAsync();

        var target = await KnownTargetAsync(session, $"SELECT * FROM {_owner}.{Table(table)}");
        var columns = Value(await Service.GetColumnsAsync(session, _owner, Table(table), CancellationToken.None));

        Assert.That(BaseColumns(target), Is.EqualTo(new[] { "id", "status" }));
        Assert.That(columns.Select(column => (column.Name, column.Hidden)), Is.EqualTo(new[] { ("id", false), ("status", false) }));
        Assert.That((target.Tables[0].Kind, target.Tables[0].Editable, target.Tables[0].Database), Is.EqualTo((EditTableKind.Table, withKey, (string?)null)), target.Tables[0].Reason);
        Assert.That(target.Tables[0].KeyColumns, Is.EqualTo(withKey ? new[] { "id" } : []));

        // A chave que a replicação põe na tabela sem chave é só de colunas ocultas: não serve à edição, e a pessoa escolhe a virtual.
        Assert.That(target.Tables[0].VirtualKeyCandidates, Is.EqualTo(withKey ? Array.Empty<int>() : [0, 1]));
    }

    /// <summary>RN-EDIT-025: a tabela replicada se edita: o "Salvar" grava a alteração, a linha nova e a exclusão.</summary>
    [Test]
    [TestCase("replcheck")]
    [TestCase("erkeypk")]
    [TestCase("vercols")]
    public async Task Edits_OfATableWithHiddenColumns_AreSaved(string table)
    {
        var name = $"{_owner}.{Table(table)}";
        await RunAsync($"DELETE FROM {name}", $"INSERT INTO {name} (id, status) VALUES (1, 'aberta')", $"INSERT INTO {name} (id, status) VALUES (2, 'aberta')");
        var session = await OpenSessionAsync();
        var page = await ReadAsync(session, $"SELECT * FROM {name} ORDER BY 1");
        Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));

        var applied = await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "paga")]), new EditChange(EEditKind.Delete, 0, ["2"], []), new EditChange(EEditKind.Insert, 0, [], [new EditValue(0, "3"), new EditValue(1, "nova")])], CancellationToken.None);

        Assert.That(Value(applied), Is.EqualTo(3));
        Assert.That((await ReadAsync(session, $"SELECT * FROM {name} ORDER BY 1")).Rows, Is.EqualTo(new[] { new[] { "1", "paga" }, ["3", "nova"] }));
    }

    /// <summary>RN-EDIT-025: numa junção com `*`, a tabela de colunas ocultas não desloca as colunas da outra.</summary>
    [Test]
    public async Task EditTarget_OfAStarOverAJoinWithHiddenColumns_KnowsTheColumnsOfEachTable()
    {
        var session = await OpenSessionAsync();

        var target = await KnownTargetAsync(session, $"SELECT * FROM {Table("replcheck")} r INNER JOIN {Table("vercols")} v ON v.id = r.id INNER JOIN {Table("pedido")} p ON p.id = r.id");

        Assert.That(target.Columns.Select(column => (column.Table, column.BaseColumn)), Is.EqualTo(new[] { ((int?)0, (string?)"id"), (0, "status"), (1, "id"), (1, "status"), (2, "id"), (2, "status") }));
        Assert.That(target.Tables.Select(table => table.Editable), Is.All.True);
    }

    /// <summary>RN-EDIT-025: o diagrama do esquema também não traz as colunas ocultas.</summary>
    [Test]
    public async Task Diagram_DoesNotBringTheHiddenColumns()
    {
        var session = await OpenSessionAsync();

        var diagram = Value(await Service.GetDiagramAsync(session, _owner, CancellationToken.None));

        Assert.That(diagram.Tables.Where(table => HiddenTables.Select(Table).Contains(table.Name)).Select(table => table.Columns.Count), Is.EqualTo(new[] { 2, 2, 2, 2, 2 }));
    }

    /// <summary>
    /// RN-EDIT-026: o sinônimo traz as colunas e a chave da tabela a que leva, com o nome dele, e continua só leitura. O que leva a uma visão não tem chave.
    /// </summary>
    [Test]
    [TestCase("sin", "id,status", "id")]
    [TestCase("sinp", "id,status", "id")]
    [TestCase("sinv", "id,estado", "")]
    [TestCase("sinf", "id,situacao,numero", "id")]
    [TestCase("sins", "id", "id")]
    public async Task EditTarget_OfASynonym_KnowsTheColumnsAndTheKeyOfItsTable(string synonym, string columns, string key)
    {
        var session = await OpenSessionAsync();
        var first = columns.Split(',')[^1];

        var star = await KnownTargetAsync(session, $"SELECT * FROM {Table(synonym)}");
        var written = await KnownTargetAsync(session, $"SELECT {Table(synonym)}.{first} AS apelido FROM {Table(synonym)}");

        Assert.That(BaseColumns(star), Is.EqualTo(columns.Split(',')));
        Assert.That(BaseColumns(written), Is.EqualTo(new[] { first }));
        foreach (var table in new[] { star.Tables.Single(), written.Tables.Single() })
        {
            Assert.That((table.Name, table.Kind, table.Editable, table.Reason, table.Database), Is.EqualTo((Table(synonym), EditTableKind.Other, false, (string?)$"{Table(synonym)} não é uma tabela", (string?)null)));
            Assert.That(table.KeyColumns, Is.EqualTo(key.Split(',', StringSplitOptions.RemoveEmptyEntries)));
        }

        Assert.That(star.Columns.Select(column => column.Editable), Is.All.False);
        Assert.That(star.RowOperations, Is.False);
    }

    /// <summary>
    /// RN-EDIT-026: sem o dono escrito, o sinônimo privado de outra pessoa nunca é o do nome, nem no banco da sessão nem no que vem na frente: o banco lê pelo
    /// da própria pessoa e, sem ele, pelo público. Com o dono, é o dele. As tabelas têm colunas diferentes, e o alvo diz por qual delas o nome passou.
    /// </summary>
    [Test]
    public async Task EditTarget_OfASynonymWithoutItsOwner_NeverUsesThePrivateOneOfSomeoneElse()
    {
        var session = await OpenSessionAsync();

        var ofEveryone = await KnownTargetAsync(session, $"SELECT * FROM {Table("beta")}");
        var mine = await KnownTargetAsync(session, $"SELECT * FROM {Table("gama")}");
        var elsewhere = await KnownTargetAsync(session, $"SELECT * FROM {Other}:{Table("beta")}");
        var ofSomeoneElse = await KnownTargetAsync(session, $"SELECT * FROM a_{_owner}.{Table("beta")}");

        Assert.That((ofEveryone.Tables[0].Schema, string.Join(',', BaseColumns(ofEveryone))), Is.EqualTo((_owner, "id,status")));
        Assert.That((mine.Tables[0].Schema, string.Join(',', BaseColumns(mine))), Is.EqualTo((Settings.UserName, "id,status")));
        Assert.That((elsewhere.Tables[0].Database, elsewhere.Tables[0].Schema, string.Join(',', BaseColumns(elsewhere))), Is.EqualTo((Other, _owner, "id,situacao,numero")));
        Assert.That((ofSomeoneElse.Tables[0].Schema, string.Join(',', BaseColumns(ofSomeoneElse))), Is.EqualTo(($"a_{_owner}", "codigo")));
    }

    /// <summary>
    /// RN-SQL-024: o `DATABASE` e o `CREATE DATABASE`, que entra no banco que cria, trocam o banco da sessão, e o outro tem uma tabela de mesmo dono, mesmo
    /// nome, mesmas colunas e mesma chave: o "Salvar" do resultado guardado gravaria nela. Recusa, também com o dono escrito, e nenhuma das duas muda; o
    /// resultado lido depois da troca edita a do banco novo.
    /// </summary>
    [Test]
    [TestCase(false)]
    [TestCase(true)]
    public async Task Edits_OfAKeptResult_AreRefusedAfterTheDatabaseChanges(bool creates)
    {
        var session = await OpenSessionAsync();
        var (twin, created) = ($"{_owner}.{Table("gemea")}", $"nova_{_suffix}");
        EditChange[] change = [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "gravada")])];
        Assert.That((await KnownTargetAsync(session, $"SELECT * FROM {twin}")).Tables[0].Editable, Is.True);
        var kept = (await ReadAsync(session, $"SELECT * FROM {twin}")).ResultID!.Value;

        if (creates)
        {
            await ReadAsync(session, $"CREATE DATABASE {created} WITH LOG", kept);
            await ReadAsync(session, $"CREATE TABLE {twin} (id INTEGER NOT NULL PRIMARY KEY, status VARCHAR(20))", kept);
            await ReadAsync(session, $"INSERT INTO {twin} VALUES (1, 'da nova')", kept);
        }
        else
        {
            await ReadAsync(session, $"DATABASE {Other}", kept);
        }

        var target = await Service.GetEditTargetAsync(session, kept, null, CancellationToken.None);
        var saved = await Service.ApplyEditsAsync(session, kept, change, CancellationToken.None);
        var current = await ReadAsync(session, $"SELECT * FROM {twin}");
        var there = Value(await Service.ApplyEditsAsync(session, current.ResultID!.Value, change, CancellationToken.None));
        var written = (await ReadAsync(session, $"SELECT status FROM {twin}")).Rows[0][0];
        await ReadAsync(session, $"UPDATE {twin} SET status = 'do outro'");
        await Service.CloseAsync(session);
        if (creates)
            await InformixSingleton.RunScriptAsync($"DATABASE sysmaster;\nDROP DATABASE {created};", new Dictionary<string, byte[]>());

        var here = (await ReadAsync(await OpenSessionAsync(), $"SELECT status FROM {twin}")).Rows[0][0];
        Assert.That((target.IsFailure, saved.IsFailure), Is.EqualTo((true, true)));
        Assert.That((target.Error.Kind, saved.Error.Kind), Is.EqualTo((EDatabaseFailure.ResultChanged, EDatabaseFailure.ResultChanged)));
        Assert.That(saved.Error.Message, Does.Contain("pode ter trocado o banco atual da sessão"));
        Assert.That(current.Rows[0][1], Is.EqualTo(creates ? "da nova" : "do outro"));
        Assert.That((there, written, here), Is.EqualTo((1, "gravada", "daqui")));
    }

    /// <summary>
    /// RN-EDIT-003 e RN-GRADE-020: depois de um `DATABASE`, o alvo é o da tabela do banco em que a sessão entrou, também a que só ele tem, a do sinônimo e a sem
    /// dono, e diz esse banco, em que o "Gerar SQL" abre a aba. Vem com linhas por ler, e o "Salvar" grava lá. De volta ao banco da aba, ele não diz mais nenhum.
    /// </summary>
    [Test]
    public async Task EditTarget_AfterADatabaseStatement_IsTheTableOfThatDatabase()
    {
        var session = await OpenSessionAsync();
        await ReadAsync(session, $"DATABASE {Other}");

        var many = await ReadAsync(session, $"SELECT P.id, P.situacao FROM {_owner}.{Table("pedido")} P, syscolumns C");
        var withRowsLeft = Value(await Service.GetEditTargetAsync(session, many.ResultID!.Value, null, CancellationToken.None));
        var more = await Service.FetchNextAsync(session, CancellationToken.None);
        var onlyThere = await KnownTargetAsync(session, $"SELECT * FROM {Table("la")}");
        var synonym = await KnownTargetAsync(session, $"SELECT * FROM {Table("beta")}");
        var twin = await ReadAsync(session, $"SELECT * FROM {Table("gemea")}");
        var target = Value(await Service.GetEditTargetAsync(session, twin.ResultID!.Value, null, CancellationToken.None));
        var saved = Value(await Service.ApplyEditsAsync(session, twin.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "gravada")])], CancellationToken.None));
        var there = (await ReadAsync(session, $"SELECT status FROM {Table("gemea")}")).Rows[0][0];
        await ReadAsync(session, $"UPDATE {Table("gemea")} SET status = 'do outro'");
        await ReadAsync(session, $"DATABASE {Ansi}");
        var ansi = await KnownTargetAsync(session, $"SELECT * FROM {Table("do_servidor")}");
        await ReadAsync(session, $"DATABASE {Settings.Database}");
        var back = await ReadAsync(session, $"SELECT * FROM {Table("gemea")}");
        var here = Value(await Service.GetEditTargetAsync(session, back.ResultID!.Value, null, CancellationToken.None));

        Assert.That((many.HasMore, more.IsSuccess, withRowsLeft.Database, withRowsLeft.Tables[0].Schema, string.Join(',', BaseColumns(withRowsLeft))), Is.EqualTo((true, true, Other, _owner, "id,situacao")));
        Assert.That((onlyThere.Database, onlyThere.Tables[0].Schema, onlyThere.Tables[0].KeyColumns.Single()), Is.EqualTo((Other, _owner, "id")));
        Assert.That((synonym.Database, synonym.Tables[0].Schema, string.Join(',', BaseColumns(synonym))), Is.EqualTo((Other, _owner, "id,situacao,numero")));
        Assert.That((target.Database, target.Tables[0].Editable, saved, there), Is.EqualTo((Other, true, 1, "gravada")));
        Assert.That((ansi.Database, ansi.Tables[0].Schema, ansi.Tables[0].Editable), Is.EqualTo((Ansi, "informix", true)));
        Assert.That((here.Database, here.Tables[0].Schema, back.Rows[0][1]), Is.EqualTo(((string?)null, _owner, "daqui")));
        Assert.That((many.TablesRead, twin.TablesRead, back.TablesRead), Is.EqualTo(($"{Other}.{Settings.UserName}", $"{Other}.{Settings.UserName}", $".{Settings.UserName}")));
    }

    /// <summary>
    /// RN-SQL-024: o resultado atual também muda de banco sem outro comando: o nível de isolamento novo abre outra ligação, que volta ao banco da conexão, e o
    /// plano de um `DATABASE` o executa. O "Salvar" dele recusa, e nenhuma das duas tabelas muda.
    /// </summary>
    [Test]
    [TestCase(true)]
    [TestCase(false)]
    public async Task Edits_OfTheCurrentResult_AreRefusedAfterPrismItselfChangesTheDatabase(bool isolation)
    {
        var session = await OpenSessionAsync();
        var twin = $"{_owner}.{Table("gemea")}";
        if (isolation)
            await ReadAsync(session, $"DATABASE {Other}");

        var current = await ReadAsync(session, $"SELECT * FROM {twin}");
        if (isolation)
            Assert.That((await Service.SetIsolationLevelAsync(session, IsolationLevels.RepeatableRead, CancellationToken.None)).IsSuccess, Is.True);
        else
            await Service.ExplainAsync(session, $"DATABASE {Other}", new ExplainOptions(), readOnly: false, [], CancellationToken.None);

        var saved = await Service.ApplyEditsAsync(session, current.ResultID!.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "gravada")])], CancellationToken.None);

        var fresh = await OpenSessionAsync();
        var (here, there) = ((await ReadAsync(fresh, $"SELECT status FROM {twin}")).Rows[0][0], (await ReadAsync(fresh, $"SELECT status FROM {Other}:{twin}")).Rows[0][0]);
        Assert.That(current.Rows[0][1], Is.EqualTo(isolation ? "do outro" : "daqui"));
        Assert.That((here, there), Is.EqualTo(("daqui", "do outro")));
        Assert.That(saved.IsFailure && saved.Error.Kind == EDatabaseFailure.ResultChanged, Is.True, saved.IsFailure ? saved.Error.Message : null);
    }

    /// <summary>
    /// RN-EDIT-003: num banco `MODE ANSI` o dono sem aspas é o em maiúsculas, e o entre aspas, duplas ou simples, vale como está. O "Salvar" grava na tabela que
    /// a consulta leu, e a outra, do dono em minúsculas, fica como estava.
    /// </summary>
    [Test]
    [TestCase("{0}.{1}", true)]
    [TestCase("\"{0}\".{1}", false)]
    [TestCase("'{0}'.{1}", false)]
    public async Task Edits_InAnAnsiDatabase_ReachTheTableOfTheOwnerAsTheDatabaseReadsIt(string from, bool capitals)
    {
        var session = await OpenSessionAsync(Ansi);
        var (table, value) = (Table("pedido"), $"{Guid.NewGuid():N}"[..10]);
        var page = await ReadAsync(session, $"SELECT * FROM {string.Format(from, _owner, table)}");

        var target = Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));
        var saved = await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, value)])], CancellationToken.None);

        Assert.That((target.Tables[0].Schema, target.Tables[0].Kind, target.Tables[0].Editable), Is.EqualTo((capitals ? _owner.ToUpperInvariant() : _owner, EditTableKind.Table, true)));
        Assert.That(Value(saved), Is.EqualTo(1));
        var (upper, lower) = ((await ReadAsync(session, $"SELECT status FROM \"{_owner.ToUpperInvariant()}\".{table}")).Rows[0][0], (await ReadAsync(session, $"SELECT status FROM \"{_owner}\".{table}")).Rows[0][0]);
        Assert.That((upper == value, lower == value), Is.EqualTo((capitals, !capitals)));
    }

    /// <summary>RN-EDIT-003: o `informix` é o único dono que, sem aspas, o banco `MODE ANSI` não passa às maiúsculas, escrito de que jeito for.</summary>
    [Test]
    [TestCase("informix.{0}")]
    [TestCase("INFORMIX.{0}")]
    [TestCase("{1}:informix.{0}")]
    public async Task EditTarget_InAnAnsiDatabase_FindsTheTableOfTheInformixOwner(string from)
    {
        var session = await OpenSessionAsync(Ansi);
        var page = await ReadAsync(session, $"SELECT * FROM {string.Format(from, Table("do_servidor"), Ansi)}");

        var target = Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));

        Assert.That((target.Tables[0].Schema, target.Tables[0].Kind, target.Tables[0].KeyColumns.SingleOrDefault()), Is.EqualTo(("informix", EditTableKind.Table, "id")));
        if (target.Tables[0].Database is null)
            Assert.That(Value(await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.Update, 0, ["1"], [new EditValue(1, "gravada")])], CancellationToken.None)), Is.EqualTo(1));
    }

    /// <summary>RN-EDIT-003: a tabela que só o dono em maiúsculas tem também diz a chave dela, com o dono escrito sem aspas, e o próprio banco ANSI na frente.</summary>
    [Test]
    public async Task EditTarget_InAnAnsiDatabase_FindsTheOwnerWrittenWithoutQuotes()
    {
        var session = await OpenSessionAsync(Ansi);
        var (table, owner) = (Table("so_maiusculo"), _owner.ToUpperInvariant());

        var target = await KnownTargetAsync(session, $"SELECT * FROM {_owner}.{table}");
        var withTheDatabase = await KnownTargetAsync(session, $"SELECT * FROM {Ansi}:{_owner}.{table}");
        var qualified = await KnownTargetAsync(session, $"SELECT \"{owner}\".{table}.status FROM {_owner}.{table}");

        Assert.That((target.Tables[0].Schema, target.Tables[0].Editable, target.Tables[0].KeyColumns.Single()), Is.EqualTo((owner, true, "id")));
        Assert.That((withTheDatabase.Tables[0].Database, withTheDatabase.Tables[0].Schema, withTheDatabase.Tables[0].KeyColumns.Single()), Is.EqualTo((Ansi, owner, "id")));
        Assert.That(BaseColumns(qualified), Is.EqualTo(new[] { "status" }));
    }

    /// <summary>RN-EDIT-026: o sinônimo com o dono escrito, sem ele e com o banco na frente é o mesmo, e o que o banco grava sozinho (o `SERIAL`) vem marcado.</summary>
    [Test]
    public async Task EditTarget_OfASynonymWithItsOwnerOrItsDatabase_IsTheSame()
    {
        var session = await OpenSessionAsync();

        var owned = await KnownTargetAsync(session, $"SELECT * FROM {_owner}.{Table("sinf")}");
        var ofTheDatabase = await KnownTargetAsync(session, $"SELECT * FROM {Settings.Database}:{_owner}.{Table("sin")}");

        Assert.That((owned.Tables[0].Schema, owned.Columns[2].Generated), Is.EqualTo((_owner, ColumnGeneration.ByDefault)));
        Assert.That((ofTheDatabase.Tables[0].Database, ofTheDatabase.Tables[0].Kind), Is.EqualTo((Settings.Database, EditTableKind.Other)));
        Assert.That(ofTheDatabase.Tables[0].KeyColumns, Is.EqualTo(new[] { "id" }));
        Assert.That(BaseColumns(ofTheDatabase), Is.EqualTo(new[] { "id", "status" }));
    }

    /// <summary>
    /// RN-EDIT-026: o sinônimo que leva aonde não se lê (a tabela dele foi apagada no outro banco) cai como antes: sem erro na tela. A consulta dele já falha no
    /// banco; o que se confere aqui é a leitura do catálogo, na mesma ligação que a edição usa.
    /// </summary>
    [Test]
    public async Task DescribeEditTables_OfASynonymThatLeadsNowhere_DoesNotFail()
    {
        await using var connection = Value(await Client.OpenAsync(Settings, CancellationToken.None));
        var gone = $"some_{_suffix}";
        await InformixSingleton.RunScriptAsync($"CREATE DATABASE {gone} WITH LOG;\nCREATE TABLE {_owner}.x{_suffix} (id INTEGER);", new Dictionary<string, byte[]>());
        await RunAsync($"CREATE SYNONYM {_owner}.{Table("sumiu")} FOR {gone}:{_owner}.x{_suffix}");

        try
        {
            await InformixSingleton.RunScriptAsync($"DATABASE sysmaster;\nDROP DATABASE {gone};", new Dictionary<string, byte[]>());

            var described = Value(await connection.DescribeEditTablesAsync(new EditTables([new EditTableName(null, Table("sumiu"), string.Empty), new EditTableName(null, "x", string.Empty, new EditDatabaseName(gone, null)), new EditTableName(null, "x", string.Empty, new EditDatabaseName(gone, "servidor_que_nao_ha")), new EditTableName(_owner, Table("pedido"), string.Empty)], []), CancellationToken.None));

            Assert.That((described[0]!.Kind, described[0]!.Synonym, described[0]!.Columns.Count), Is.EqualTo((EditTableKind.Other, false, 0)));
            Assert.That(described[1], Is.Null);
            Assert.That(described[2], Is.Null);
            Assert.That(described[3]!.Columns.Select(column => column.Name), Is.EqualTo(new[] { "id", "status" }));
            Assert.That(connection.IsOpen, Is.True);
        }
        finally
        {
            await RunAsync($"DROP SYNONYM {_owner}.{Table("sumiu")}");
        }
    }

    /// <summary>
    /// RN-EDIT-024: a tabela com o banco na frente traz as colunas e a chave do catálogo daquele banco (aqui há uma de mesmo nome no da sessão, com outras
    /// colunas), com o banco como se escreve, e não se edita.
    /// </summary>
    [Test]
    [TestCase("{0}:{1}", "{0}")]
    [TestCase("{0}:{2}.{1}", "{0}")]
    [TestCase("{0}@informix:{1}", "{0}@informix")]
    [TestCase("{0}@informix:{2}.{1}", "{0}@informix")]
    [TestCase("{0} : '{2}'.{1} AS p", "{0}")]
    [TestCase("\"{0}\"@\"informix\":\"{2}\".\"{1}\"", "{0}@informix")]
    [TestCase("({0}:{2}.{1})", "{0}")]
    public async Task EditTarget_OfATableOfAnotherDatabase_IsReadThere(string from, string database)
    {
        var session = await OpenSessionAsync();
        var (table, reason) = (Table("pedido"), $"{Table("pedido")} foi escrita com o banco na frente: para editar, abra-a na conexão desse banco");

        var target = await KnownTargetAsync(session, $"SELECT * FROM {string.Format(from, Other, table, _owner)}");

        Assert.That((target.Tables[0].Database, target.Tables[0].Schema, target.Tables[0].Name, target.Tables[0].Kind, target.Tables[0].Editable, target.Tables[0].Reason), Is.EqualTo((string.Format(database, Other), _owner, table, EditTableKind.Table, false, reason)));
        Assert.That(target.Tables[0].KeyColumns, Is.EqualTo(new[] { "id" }));
        Assert.That(target.Tables[0].VirtualKeyCandidates, Is.Empty);
        Assert.That(BaseColumns(target), Is.EqualTo(new[] { "id", "situacao", "numero" }));
        Assert.That(target.Columns.Select(column => (column.Editable, column.Reason)), Is.All.EqualTo((false, (string?)reason)));
        Assert.That(target.Columns[2].Generated, Is.EqualTo(ColumnGeneration.ByDefault));
        Assert.That((target.RowOperations, target.OneAtATime), Is.EqualTo((false, false)));
    }

    /// <summary>RN-EDIT-024: o banco com o nome de uma palavra do comando também diz de onde vêm as colunas, e o comando que o "Gerar SQL" escreve roda nele.</summary>
    [Test]
    [TestCase("SELECT * FROM {0}:{1} ORDER BY 1")]
    [TestCase("SELECT * FROM ({0}:{2}.{1}) p")]
    [TestCase("SELECT {0}:{1}.id, {0}:{1}.situacao FROM {0}@informix:{1} WHERE {0}:{1}.id > 0")]
    public async Task EditTarget_OfADatabaseNamedAsAKeyword_IsReadThere(string sql)
    {
        var session = await OpenSessionAsync();

        var target = await KnownTargetAsync(session, string.Format(sql, Keyword, Table("pedido"), _owner));
        var written = await Service.ExecuteAsync(session, $"UPDATE {target.Tables[0].Database}:\"{_owner}\".\"{Table("pedido")}\"\nSET \"situacao\" = 'x'\nWHERE \"id\" = 1", QueryPaging.DefaultPageSize, CancellationToken.None);

        Assert.That((target.Tables[0].Database!.Split('@')[0], target.Tables[0].Schema, target.Tables[0].KeyColumns.Single()), Is.EqualTo((Keyword, _owner, "id")));
        Assert.That(BaseColumns(target), Is.EqualTo(new[] { "id", "situacao" }));
        Value(written);
    }

    /// <summary>
    /// RN-EDIT-024: as colunas escritas com o banco na frente, o próprio banco da sessão escrito na frente, a visão e o catálogo de outro banco; e a junção de
    /// uma tabela da sessão com a de outro banco, em que só a da sessão se edita.
    /// </summary>
    [Test]
    public async Task EditTarget_OfTheOtherFormsWithTheDatabase_KnowsTheColumns()
    {
        var session = await OpenSessionAsync();
        var table = Table("pedido");

        var qualified = await KnownTargetAsync(session, $"SELECT {Other}:{table}.situacao, {Other}:{table}.* FROM {Other}:{table}");
        var own = await KnownTargetAsync(session, $"SELECT * FROM {Settings.Database}:{table}");
        var catalog = await KnownTargetAsync(session, "SELECT * FROM sysmaster:sysdatabases");
        var join = await KnownTargetAsync(session, $"SELECT * FROM {_owner}.{Table("replcheck")} r LEFT JOIN {Other}:{table} o ON o.id = r.id");

        Assert.That(BaseColumns(qualified), Is.EqualTo(new[] { "situacao", "id", "situacao", "numero" }));
        Assert.That((own.Tables[0].Database, own.Tables[0].Editable, own.Tables[0].KeyColumns.Single()), Is.EqualTo((Settings.Database, false, "id")));
        Assert.That(BaseColumns(own), Is.EqualTo(new[] { "id", "status" }));
        Assert.That((catalog.Tables[0].Database, catalog.Tables[0].Kind), Is.EqualTo(("sysmaster", EditTableKind.View)));
        Assert.That(BaseColumns(catalog), Does.Contain("name").And.Contain("is_logging").And.All.Not.Null);
        Assert.That(join.Tables.Select(item => (item.Database, item.Editable)), Is.EqualTo(new[] { ((string?)null, true), (Other, false) }));
        Assert.That(join.Columns.Select(column => (column.Table, column.BaseColumn, column.Editable)), Is.EqualTo(new[] { ((int?)0, (string?)"id", false), (0, "status", true), (1, "id", false), (1, "situacao", false), (1, "numero", false) }));
    }

    /// <summary>
    /// RN-GRADE-019 e RN-EDIT-024: os comandos na forma em que o "Gerar SQL" os escreve para uma tabela de outro banco e para um sinônimo rodam no servidor e
    /// alcançam aquela tabela, e não a de mesmo nome do banco da sessão.
    /// </summary>
    [Test]
    public async Task GeneratedSql_WithTheDatabaseInFront_ReachesTheOtherTable()
    {
        var session = await OpenSessionAsync();
        var table = Table("pedido");

        async Task RunSqlAsync(string sql)
            => Value(await Service.ExecuteAsync(session, sql, QueryPaging.DefaultPageSize, CancellationToken.None));

        foreach (var name in new[] { $"{Other}:\"{table}\"", $"{Other}:\"{_owner}\".\"{table}\"", $"{Other}@informix:\"{_owner}\".\"{table}\"", $"\"{Table("sinf")}\"", $"\"{_owner}\".\"{Table("sinf")}\"" })
        {
            await RunSqlAsync($"INSERT INTO {name} (\"id\", \"situacao\") VALUES (8, 'nova')");
            await RunSqlAsync($"UPDATE {name}\nSET \"situacao\" = 'mudada'\nWHERE \"id\" = 8");
            Assert.That((await ReadAsync(session, $"SELECT \"id\", \"situacao\"\nFROM {name}\nWHERE \"id\" = 8")).Rows.Single(), Is.EqualTo(new[] { "8", "mudada" }), name);
            await RunSqlAsync($"DELETE FROM {name}\nWHERE \"id\" = 8");
            Assert.That((await ReadAsync(session, $"SELECT \"id\" FROM {name} WHERE \"id\" = 8")).Rows, Is.Empty, name);
        }
    }

    /// <summary>RN-EDIT-024: o dono entre aspas simples e a tabela entre parênteses são a tabela, e se editam; com `ONLY`, ela fica só leitura, com o motivo.</summary>
    [Test]
    [TestCase("'{0}'.{1}", true)]
    [TestCase("({1})", true)]
    [TestCase("(({0}.{1}))", true)]
    [TestCase("({1}) p", true)]
    [TestCase("({1} p)", true)]
    [TestCase("ONLY ({1})", false)]
    [TestCase("ONLY ({0}.{1}) p", false)]
    public async Task EditTarget_OfTheOtherWaysToWriteATable_KnowsTheColumns(string from, bool editable)
    {
        var session = await OpenSessionAsync();
        var table = Table("replcheck");

        var target = await KnownTargetAsync(session, $"SELECT * FROM {string.Format(from, _owner, table)}");

        Assert.That(BaseColumns(target), Is.EqualTo(new[] { "id", "status" }));
        Assert.That((target.Tables[0].Schema, target.Tables[0].Name, target.Tables[0].Kind, target.Tables[0].Editable), Is.EqualTo((_owner, table, EditTableKind.Table, editable)));
        Assert.That(target.Tables[0].Reason, Is.EqualTo(editable ? null : $"{table} foi lida com ONLY, sem as linhas das subtabelas: para editar, tire o ONLY"));
        Assert.That(target.Tables[0].KeyColumns, Is.EqualTo(new[] { "id" }));
    }

    /// <summary>RN-EDIT-018 e 024: a coluna inteira de uma tabela escrita entre parênteses e com o dono entre aspas simples é contada e gravada nela.</summary>
    [Test]
    [TestCase("({0}.{1}) WHERE id > 1")]
    [TestCase("'{0}'.{1} WHERE id > 1")]
    [TestCase("({1} p) WHERE p.id > 1")]
    public async Task Edits_OfAWholeColumn_ReachTheTableWrittenInTheOtherWays(string from)
    {
        var name = $"{_owner}.{Table("vercols")}";
        await RunAsync([$"DELETE FROM {name}", .. Enumerable.Range(1, 3).Select(id => $"INSERT INTO {name} (id, status) VALUES ({id}, 'aberta')")]);
        var session = await OpenSessionAsync();
        var page = await ReadAsync(session, $"SELECT * FROM {string.Format(from, _owner, Table("vercols"))}");
        Value(await Service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None));

        var applied = await Service.ApplyEditsAsync(session, page.ResultID.Value, [new EditChange(EEditKind.UpdateAll, 0, [], [new EditValue(1, "todas")], Rows: 2)], CancellationToken.None);

        Assert.That(applied.IsSuccess, Is.True, applied.IsFailure ? applied.Error.Message : null);
        Assert.That((await ReadAsync(session, $"SELECT status FROM {name} ORDER BY id")).Rows.Select(row => row[0]), Is.EqualTo(new[] { "aberta", "todas", "todas" }));
    }

    /// <summary>RN-EDIT-003: o que continua sem origem mantém o motivo de antes.</summary>
    [Test]
    public async Task EditTarget_OfWhatHasNoOrigin_KeepsTheReason()
    {
        var session = await OpenSessionAsync();

        var ofASet = await TargetAsync(session, "SELECT * FROM TABLE(SET{1, 2})");
        var subquery = await TargetAsync(session, $"SELECT * FROM (SELECT * FROM {Table("pedido")})");

        Assert.That(ofASet.Error.Reason, Is.EqualTo("o Prism não conseguiu saber de onde vêm as colunas"));
        Assert.That(subquery.Error.Reason, Is.EqualTo("subconsulta ou WITH no FROM"));
    }

    private string Table(string name)
        => $"{name}_{_suffix}";
}
