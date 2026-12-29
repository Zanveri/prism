using Moq;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Vault.Services;
using Serilog.Core;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-EDIT-002 e 003 no SQLite, com o banco de verdade num arquivo e o serviço das sessões de verdade: a tabela que o alvo diz é a que o comando leu, e é nela que
/// o "Salvar" grava. Cada teste que grava confere também a tabela de mesmo nome que NÃO podia mudar.
/// </summary>
public sealed class SqliteSelectOriginTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("prism-origem-").FullName;
    private readonly DatabaseSessionService _service = new([new ManagedEngineDatabaseClient(EDatabaseEngine.Sqlite, Logger.None)], new Mock<IVaultService>().Object, TimeProvider.System, Logger.None);

    public void Dispose()
        => Directory.Delete(_folder, recursive: true);

    private string File(string name)
        => Path.Combine(_folder, name);

    private async Task<Guid> OpenAsync(params string[] commands)
    {
        var opened = await _service.OpenAsync(Guid.NewGuid(), new ConnectionSettings(EDatabaseEngine.Sqlite, string.Empty, 0, File("base.db"), string.Empty, string.Empty), 0, CancellationToken.None);
        Assert.True(opened.IsSuccess, opened.IsFailure ? opened.Error.Message : null);
        foreach (var sql in commands)
            await RunAsync(opened.Value.ID, sql);

        return opened.Value.ID;
    }

    private async Task<QueryOutcome> RunAsync(Guid session, string sql, params Guid[] keep)
    {
        var ran = await _service.ExecuteAsync(session, sql, null, QueryPaging.DefaultPageSize, false, keep, CancellationToken.None);
        Assert.True(ran.IsSuccess, ran.IsFailure ? $"{sql}: {ran.Error.Message}" : null);

        return ran.Value;
    }

    private async Task<QueryPage> ReadAsync(Guid session, string sql, params Guid[] keep)
        => (await RunAsync(session, sql, keep)).Page!;

    private async Task<EditTarget> TargetAsync(Guid session, QueryPage page)
    {
        var target = await _service.GetEditTargetAsync(session, page.ResultID!.Value, null, CancellationToken.None);
        Assert.True(target.IsSuccess, target.IsFailure ? target.Error.Message : null);

        return target.Value;
    }

    /// <summary>Altera a segunda coluna da primeira linha: o "Ver SQL" e o "Salvar". A chave é a primeira.</summary>
    private async Task<string> SaveAsync(Guid session, QueryPage page, string value)
    {
        EditChange[] changes = [new(EEditKind.Update, 0, [page.Rows[0][0]], [new EditValue(1, value)])];
        var preview = await _service.PreviewEditsAsync(session, page.ResultID!.Value, changes, CancellationToken.None);
        var saved = await _service.ApplyEditsAsync(session, page.ResultID!.Value, changes, CancellationToken.None);
        Assert.True(saved.IsSuccess, saved.IsFailure ? saved.Error.Message : null);
        Assert.Equal(1, saved.Value);

        return Assert.Single(preview.Value.Statements).Sql;
    }

    private async Task<string?> ValueAsync(Guid session, string sql)
        => (await ReadAsync(session, sql)).Rows[0][0];

    /// <summary>O SQLite compara os nomes sem a caixa, também os entre aspas. O alvo leva sempre a grafia do catálogo.</summary>
    [Trait("DatabaseSessionService", "GetEditTargetAsync")]
    [Theory(DisplayName = "OK no SQLite a tabela, o esquema, o apelido e as colunas são achados em qualquer caixa, e o Salvar grava")]
    [InlineData("CLIENTE", "SELECT * FROM cliente")]
    [InlineData("CLIENTE", "SELECT id, nome FROM cliente")]
    [InlineData("CLIENTE", "SELECT c.* FROM CLIENTE C")]
    [InlineData("CLIENTE", "SELECT cliente.* FROM CLIENTE")]
    [InlineData("CLIENTE", "SELECT c.ID, c.NOME FROM CLIENTE C")]
    [InlineData("CLIENTE", "SELECT * FROM CLIENTE")]
    [InlineData("CLIENTE", "SELECT * FROM \"cliente\"")]
    [InlineData("CLIENTE", "SELECT Main.Cliente.Id, main.cliente.Nome FROM MAIN.Cliente")]
    [InlineData("cliente", "SELECT * FROM CLIENTE")]
    [InlineData("cliente", "SELECT C.ID, NOME FROM cliente c")]
    [InlineData("cliente", "SELECT * FROM cliente")]
    public async Task Names_AreFound_WhateverTheCase(string table, string sql)
    {
        //Arrange
        var upper = table == "CLIENTE";
        var session = await OpenAsync($"CREATE TABLE {table} ({(upper ? "ID INTEGER NOT NULL PRIMARY KEY, NOME VARCHAR(20)" : "id INTEGER NOT NULL PRIMARY KEY, nome VARCHAR(20)")})", $"INSERT INTO {table} VALUES (1, 'ana')");
        var page = await ReadAsync(session, sql);

        //Act
        var target = await TargetAsync(session, page);
        var update = await SaveAsync(session, page, "bia");

        //Assert
        var found = Assert.Single(target.Tables);
        Assert.Equal(("main", table, EditTableKind.Table, true, null), (found.Schema, found.Name, found.Kind, found.Editable, found.Reason));
        Assert.Equal(upper ? ["ID"] : ["id"], found.KeyColumns);
        Assert.Equal(upper ? ["ID", "NOME"] : ["id", "nome"], target.Columns.Select(column => column.BaseColumn));
        Assert.All(target.Columns, column => Assert.True(column.Editable, column.Reason));
        Assert.Equal($"UPDATE \"main\".\"{table}\" SET \"{(upper ? "NOME" : "nome")}\" = 'bia' WHERE \"{(upper ? "ID" : "id")}\" = 1", update);
        Assert.Equal("bia", await ValueAsync(session, $"SELECT nome FROM {table}"));
    }

    /// <summary>Fora do ASCII a caixa conta no SQLite: `É` e `é` são dois nomes, e podem ser duas tabelas e duas colunas.</summary>
    [Trait("DatabaseSessionService", "GetEditTargetAsync")]
    [Fact(DisplayName = "OK no SQLite a letra acentuada maiúscula e a minúscula são nomes diferentes")]
    public async Task Names_OutsideAscii_KeepTheCase()
    {
        //Arrange
        var session = await OpenAsync(
            "CREATE TABLE \"MÊS\" (id INTEGER NOT NULL PRIMARY KEY, \"É\" TEXT, \"é\" TEXT)", "INSERT INTO \"MÊS\" VALUES (1, 'grande', 'pequeno')",
            "CREATE TABLE \"mês\" (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO \"mês\" VALUES (1, 'outra')");
        var page = await ReadAsync(session, "SELECT ID, \"é\" FROM \"mÊs\"");

        //Act
        var target = await TargetAsync(session, page);
        await SaveAsync(session, page, "novo");

        //Assert
        Assert.Equal("MÊS", target.Tables[0].Name);
        Assert.Equal(["id", "é"], target.Columns.Select(column => column.BaseColumn));
        Assert.Equal(("grande", "novo", "outra"), (await ValueAsync(session, "SELECT \"É\" FROM \"MÊS\""), await ValueAsync(session, "SELECT \"é\" FROM \"MÊS\""), await ValueAsync(session, "SELECT nome FROM \"mês\"")));
    }

    /// <summary>
    /// A tabela de um arquivo anexado, com o nome dele na frente ou sem nada (o SQLite procura na temporária, na `main` e nos anexados, nessa ordem): só existe
    /// nesta sessão, e a de mesmo nome da `main` não é tocada.
    /// </summary>
    [Trait("DatabaseSessionService", "ApplyEditsAsync")]
    [Theory(DisplayName = "OK a tabela de um arquivo anexado se edita nele, e a de mesmo nome da main não muda")]
    [InlineData("SELECT * FROM outro.pedido", "pedido")]
    [InlineData("SELECT OUTRO.Pedido.ID, NOME FROM Outro.PEDIDO", "pedido")]
    [InlineData("SELECT p.* FROM outro.pedido P", "pedido")]
    [InlineData("SELECT * FROM so_no_outro", "so_no_outro")]
    public async Task AttachedTable_IsEditedInItsOwnFile(string sql, string table)
    {
        //Arrange
        var session = await OpenAsync(
            "CREATE TABLE pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO pedido VALUES (1, 'da main')",
            $"ATTACH DATABASE '{File("outro.db")}' AS outro",
            "CREATE TABLE outro.pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO outro.pedido VALUES (1, 'do outro')",
            "CREATE TABLE outro.so_no_outro (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO outro.so_no_outro VALUES (1, 'do outro')");
        var page = await ReadAsync(session, sql);

        //Act
        var target = await TargetAsync(session, page);
        var update = await SaveAsync(session, page, "EDITADO");

        //Assert
        Assert.Equal("do outro", page.Rows[0][1]);
        Assert.Equal(("outro", table, true), (target.Tables[0].Schema, target.Tables[0].Name, target.Tables[0].Editable));
        Assert.Equal($"UPDATE \"outro\".\"{table}\" SET \"nome\" = 'EDITADO' WHERE \"id\" = 1", update);
        Assert.Equal(("EDITADO", "da main"), (await ValueAsync(session, $"SELECT nome FROM outro.{table}"), await ValueAsync(session, "SELECT nome FROM main.pedido")));
    }

    [Trait("DatabaseSessionService", "ApplyEditsAsync")]
    [Theory(DisplayName = "OK a tabela temporária que cobre a da main é a que se edita, e a da main não muda")]
    [InlineData("SELECT * FROM pedido", "temp")]
    [InlineData("SELECT * FROM TEMP.Pedido", "temp")]
    [InlineData("SELECT * FROM main.pedido", "main")]
    public async Task TemporaryTable_IsTheOneTheNameReaches(string sql, string schema)
    {
        //Arrange
        var session = await OpenAsync(
            "CREATE TABLE pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO pedido VALUES (1, 'main')",
            "CREATE TEMP TABLE pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO temp.pedido VALUES (1, 'temp')");
        var page = await ReadAsync(session, sql);

        //Act
        var target = await TargetAsync(session, page);
        var update = await SaveAsync(session, page, "EDITADO");

        //Assert
        Assert.Equal(schema, page.Rows[0][1]);
        Assert.Equal((schema, "pedido", true), (target.Tables[0].Schema, target.Tables[0].Name, target.Tables[0].Editable));
        Assert.StartsWith($"UPDATE \"{schema}\".\"pedido\" ", update);
        Assert.Equal(schema == "temp" ? ("EDITADO", "main") : ("temp", "EDITADO"), (await ValueAsync(session, "SELECT nome FROM temp.pedido"), await ValueAsync(session, "SELECT nome FROM main.pedido")));
    }

    /// <summary>
    /// RN-SQL-024: o resultado guardado de antes de um comando que troca o que os nomes dizem nesta sessão. Sem esquema, a tabela pode ser outra; com o nome de um
    /// arquivo anexado, o arquivo pode ser outro. A `main` é sempre a da conexão.
    /// </summary>
    [Trait("DatabaseSessionService", "Keep")]
    [Fact(DisplayName = "Erro o guardado de antes de uma tabela temporária ou de um anexo trocado não se edita; o da main, sim")]
    public async Task KeptResult_IsLocked_WhenItsNameMayReachAnotherTable()
    {
        //Arrange
        var session = await OpenAsync(
            "CREATE TABLE pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO pedido VALUES (1, 'da main')",
            $"ATTACH DATABASE '{File("um.db")}' AS anexo", "CREATE TABLE anexo.pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO anexo.pedido VALUES (1, 'do um')",
            $"ATTACH DATABASE '{File("dois.db")}' AS dois", "CREATE TABLE dois.pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO dois.pedido VALUES (1, 'do dois')", "DETACH dois");
        var bare = (await ReadAsync(session, "SELECT * FROM pedido")).ResultID!.Value;
        var main = (await ReadAsync(session, "SELECT * FROM main.pedido", bare)).ResultID!.Value;
        var attached = (await ReadAsync(session, "SELECT * FROM anexo.pedido", bare, main)).ResultID!.Value;
        await RunAsync(session, "DETACH anexo", bare, main, attached);
        await RunAsync(session, $"ATTACH DATABASE '{File("dois.db")}' AS anexo", bare, main, attached);
        EditChange[] changes = [new(EEditKind.Update, 0, ["1"], [new EditValue(1, "EDITADO")])];

        //Act
        var ofBare = await _service.ApplyEditsAsync(session, bare, changes, CancellationToken.None);
        var ofAttached = await _service.ApplyEditsAsync(session, attached, changes, CancellationToken.None);
        var ofMain = await _service.ApplyEditsAsync(session, main, changes, CancellationToken.None);

        //Assert
        Assert.Equal((EDatabaseFailure.ResultChanged, EDatabaseFailure.ResultChanged), (ofBare.Error.Kind, ofAttached.Error.Kind));
        Assert.StartsWith("Um comando executado depois deste resultado (como um ATTACH ou um USE) ", ofAttached.Error.Message);
        Assert.True(ofMain.IsSuccess, ofMain.IsFailure ? ofMain.Error.Message : null);
        Assert.Equal(("do dois", "EDITADO"), (await ValueAsync(session, "SELECT nome FROM anexo.pedido"), await ValueAsync(session, "SELECT nome FROM main.pedido")));
    }

    [Trait("DatabaseSessionService", "GetEditTargetAsync")]
    [Theory(DisplayName = "OK duas tabelas de mesmo nome em arquivos diferentes ficam só leitura, também com a caixa trocada")]
    [InlineData("pedido")]
    [InlineData("PEDIDO")]
    public async Task SameNameInTwoFiles_IsReadOnly(string other)
    {
        //Arrange
        var session = await OpenAsync(
            "CREATE TABLE pedido (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", "INSERT INTO pedido VALUES (1, 'da main')",
            $"ATTACH DATABASE '{File("outro.db")}' AS outro", $"CREATE TABLE outro.{other} (id INTEGER NOT NULL PRIMARY KEY, nome TEXT)", $"INSERT INTO outro.{other} VALUES (1, 'do outro')");
        var page = await ReadAsync(session, "SELECT * FROM main.pedido, outro.pedido");

        //Act
        var target = await TargetAsync(session, page);

        //Assert
        Assert.Equal([("main", false), ("outro", false)], target.Tables.Select(table => (table.Schema, table.Editable)));
        Assert.Equal(["pedido aparece mais de uma vez no comando", $"{other} aparece mais de uma vez no comando"], target.Tables.Select(table => table.Reason));
    }

    /// <summary>
    /// RN-EDIT-002: a `INTEGER PRIMARY KEY` sozinha é o próprio número da linha, e nunca é nula, apesar de o catálogo não dizer. As outras formas aceitam nulo no
    /// SQLite (a `INT`, a composta e a `INTEGER PRIMARY KEY DESC`, que não é o número da linha), menos na `WITHOUT ROWID` e na `STRICT`, que o catálogo diz.
    /// </summary>
    [Trait("DatabaseSessionService", "GetEditTargetAsync")]
    [Theory(DisplayName = "OK a INTEGER PRIMARY KEY do SQLite serve de chave, e a que aceita nulo não")]
    [InlineData("id INTEGER PRIMARY KEY, nome TEXT)", true)]
    [InlineData("id integer primary key autoincrement, nome TEXT)", true)]
    [InlineData("id INTEGER, nome TEXT, PRIMARY KEY (id DESC))", true)]
    [InlineData("id INTEGER PRIMARY KEY, nome TEXT) WITHOUT ROWID", true)]
    [InlineData("id INT PRIMARY KEY, nome TEXT) WITHOUT ROWID", true)]
    [InlineData("id INT PRIMARY KEY, nome TEXT)", false)]
    [InlineData("id INTEGER PRIMARY KEY DESC, nome TEXT)", false)]
    [InlineData("id INTEGER, nome TEXT, PRIMARY KEY (id, nome))", false)]
    [InlineData("id INTEGER, nome TEXT)", false)]
    public async Task IntegerPrimaryKey_IsAKey(string table, bool isKey)
    {
        //Arrange
        var session = await OpenAsync($"CREATE TABLE t ({table}", "INSERT INTO t VALUES (7, 'antes')");
        var page = await ReadAsync(session, "SELECT * FROM t");

        //Act
        var target = await TargetAsync(session, page);

        //Assert
        Assert.Equal((isKey, isKey ? null : "t não tem chave primária nem chave única de colunas não nulas"), (target.Tables[0].Editable, target.Tables[0].Reason));
        Assert.Equal(isKey ? ["id"] : [], target.Tables[0].KeyColumns);
        if (!isKey)
            return;

        Assert.Equal("UPDATE \"main\".\"t\" SET \"nome\" = 'depois' WHERE \"id\" = 7", await SaveAsync(session, page, "depois"));
        Assert.Equal("depois", await ValueAsync(session, "SELECT nome FROM t"));
    }
}
