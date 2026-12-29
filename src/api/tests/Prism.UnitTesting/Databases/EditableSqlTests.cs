using Prism.Infrastructure.Databases.Clients;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-EDIT-002 e 003: a leitura do texto do comando, sem consultar o banco. Diz quando o resultado inteiro é só leitura, e com que
/// motivo, e, quando não é, cada tabela do `FROM` (com o apelido, na ordem em que aparece, também numa junção) e de onde vem cada item
/// da lista do `SELECT`.
/// </summary>
public sealed class EditableSqlTests
{
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK o que deixa o resultado inteiro só leitura tem o motivo da regra")]
    [InlineData("SELECT id FROM loja.pedido UNION SELECT id FROM loja.cliente", "união de consultas")]
    [InlineData("SELECT id FROM loja.pedido EXCEPT SELECT 1", "união de consultas")]
    [InlineData("SELECT DISTINCT status FROM loja.pedido", "DISTINCT")]
    [InlineData("SELECT DISTINCT ON (status) * FROM loja.pedido", "DISTINCT")]
    [InlineData("SELECT status, COUNT(*) FROM loja.pedido GROUP BY status", "agrupamento")]
    [InlineData("SELECT COUNT(*) FROM loja.pedido HAVING COUNT(*) > 1", "agrupamento")]
    [InlineData("SELECT * FROM loja.pedido FOR UPDATE", "SELECT ... FOR UPDATE")]
    [InlineData("SELECT * FROM loja.pedido FOR NO KEY UPDATE", "SELECT ... FOR UPDATE")]
    [InlineData("WITH x AS (SELECT * FROM loja.pedido) SELECT * FROM x", "subconsulta ou WITH no FROM")]
    [InlineData("SELECT * FROM (SELECT * FROM loja.pedido) AS x", "subconsulta ou WITH no FROM")]
    [InlineData("SELECT * FROM loja.pedido p JOIN (SELECT * FROM loja.cliente) c ON c.id = p.cliente_id", "subconsulta ou WITH no FROM")]
    [InlineData("SELECT 1", "o comando não lê uma tabela")]
    [InlineData("VALUES (1)", "o comando não é um SELECT")]
    [InlineData("SHOW search_path", "o comando não é um SELECT")]
    [InlineData("UPDATE loja.pedido SET status = 'x' RETURNING *", "o comando não é um SELECT")]
    [InlineData("SELECT * INTO nova FROM loja.pedido", "o comando não é um SELECT")]
    [InlineData("(SELECT * FROM loja.pedido)", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM ONLY loja.pedido", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM generate_series(1, 3)", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM banco.loja.pedido", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido p, LATERAL (SELECT 1) x", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM (loja.pedido p JOIN loja.cliente c ON c.id = p.cliente_id)", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido p JOIN loja.cliente c", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido AS p (a, b)", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido p, generate_series(1, 3) g", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido p JOIN", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM loja.pedido,", "o Prism não conseguiu saber de onde vêm as colunas")]
    public void Read_ShouldGiveTheReasonOfAReadOnlyResult(string sql, string reason)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.PostgreSql);

        //Assert
        Assert.Equal(reason, source.Reason);
        Assert.Empty(source.Tables);
    }

    /// <summary>RN-EDIT-002: as junções são permitidas; cada tabela do `FROM` vem na ordem em que aparece, com o apelido.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK cada forma de junção lê as tabelas do FROM na ordem, com o apelido")]
    [InlineData("SELECT * FROM loja.pedido JOIN loja.cliente ON cliente.id = pedido.cliente_id", "loja.pedido,loja.cliente")]
    [InlineData("SELECT * FROM loja.pedido p INNER JOIN loja.cliente AS c ON c.id = p.cliente_id", "loja.pedido p,loja.cliente c")]
    [InlineData("SELECT * FROM loja.pedido p LEFT OUTER JOIN loja.cliente c ON (c.id = p.cliente_id AND c.ativo) RIGHT JOIN item i ON i.pedido_id = p.id", "loja.pedido p,loja.cliente c,item i")]
    [InlineData("SELECT * FROM loja.pedido p FULL JOIN loja.cliente c ON c.id = p.cliente_id LEFT JOIN item ON left(item.codigo, 2) = c.full AND p.left = 1", "loja.pedido p,loja.cliente c,item")]
    [InlineData("SELECT * FROM loja.pedido p CROSS JOIN loja.cliente c", "loja.pedido p,loja.cliente c")]
    [InlineData("SELECT * FROM loja.pedido p, loja.cliente c WHERE c.id = p.cliente_id", "loja.pedido p,loja.cliente c")]
    [InlineData("SELECT * FROM loja.pedido p JOIN loja.cliente c USING (id) NATURAL JOIN item", "loja.pedido p,loja.cliente c,item")]
    [InlineData("SELECT * FROM loja.pedido p JOIN loja.cliente c ON c.id IN (SELECT id FROM loja.cliente x JOIN y ON y.a = x.a) ORDER BY 1", "loja.pedido p,loja.cliente c")]
    [InlineData("SELECT * FROM pedido p JOIN pedido q ON q.pai = p.id", "pedido p,pedido q")]
    public void Read_ShouldReadEachTableOfAJoin(string sql, string tables)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.PostgreSql);

        //Assert
        Assert.Null(source.Reason);
        Assert.Equal(tables.Split(','), source.Tables.Select(Written));
    }

    /// <summary>
    /// RN-EDIT-003: no Db2 e no Informix, `NATURAL JOIN` e `JOIN ... USING` com `*` deixam o resultado inteiro só leitura (a coluna da
    /// junção aparece uma vez só, e a leitura não sabe de que tabela). Com `tabela.*` ou as colunas escritas, não. No PostgreSQL quem diz
    /// de onde vem cada coluna é o banco, e a junção vale com `*`.
    /// </summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK NATURAL JOIN e USING com * são só leitura no Db2 e no Informix, e não no PostgreSQL")]
    [InlineData("SELECT * FROM pedido p JOIN cliente c USING (id)", "Db2", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT * FROM pedido NATURAL JOIN cliente", "Informix", "o Prism não conseguiu saber de onde vêm as colunas")]
    [InlineData("SELECT p.*, c.nome FROM pedido p JOIN cliente c USING (id)", "Informix", null)]
    [InlineData("SELECT * FROM pedido p JOIN cliente c USING (id)", "PostgreSql", null)]
    [InlineData("SELECT * FROM pedido NATURAL LEFT JOIN cliente", "PostgreSql", null)]
    public void Read_ShouldKeepAStarOverAMergedJoinReadOnlyInDb2AndInformix(string sql, string dialect, string? reason)
    {
        //Act
        var source = EditableSql.Read(sql, Enum.Parse<ESqlDialect>(dialect));

        //Assert
        Assert.Equal(reason, source.Reason);
        Assert.Equal(reason is null ? 2 : 0, source.Tables.Count);
    }

    /// <summary>O comando do dono (2026-10-14), no Informix: as colunas de uma tabela, numa junção de três, sem apelido.</summary>
    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK o SELECT com junção do dono lê as três tabelas e as colunas de uma delas")]
    public void Read_ShouldReadTheOwnersJoin()
    {
        //Arrange
        const string sql = """
            select pallets_items.*
              from pallets
             inner join pallets_items on pallets_items.pallet_id = pallets.id
             inner join items on pallets_items.item_id = items.id
             where pallets.is_integrated = 1 and pallets.location_id = 6 and items.code = '66903015';
            """;

        //Act
        var source = EditableSql.Read(sql, ESqlDialect.Informix);

        //Assert
        Assert.Null(source.Reason);
        Assert.Equal(["pallets", "pallets_items", "items"], source.Tables.Select(Written));
        Assert.Equal(["pallets_items"], Assert.IsType<SelectItem.AllOf>(Assert.Single(source.Items)).Qualifier);
    }

    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK o comando dos Registros, com a condição e a ordem, lê uma tabela só")]
    public void Read_ShouldReadTheRecordsCommandAsOneTable()
    {
        //Arrange
        const string sql = "SELECT * FROM \"loja\".\"pedido\"\nWHERE status = 'aberta' -- union\nORDER BY \"quantidade\" DESC";

        //Act
        var source = EditableSql.Read(sql, ESqlDialect.PostgreSql);

        //Assert
        Assert.Null(source.Reason);
        var table = Assert.Single(source.Tables);
        Assert.Equal(("loja", "pedido", "\"loja\".\"pedido\"", (string?)null), (table.Name.Schema, table.Name.Name, table.Name.Written, table.Alias));
        Assert.IsType<SelectItem.All>(Assert.Single(source.Items));
    }

    /// <summary>A palavra que deixaria o resultado só leitura não conta dentro de texto, de comentário, de identificador entre aspas nem de uma subconsulta do `WHERE`.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK as palavras dentro de texto, comentário, aspas e subconsulta do WHERE não contam")]
    [InlineData("SELECT * FROM loja.pedido WHERE nota = 'UNION GROUP BY' /* DISTINCT */")]
    [InlineData("SELECT * FROM loja.pedido WHERE \"group\" = 1")]
    [InlineData("SELECT * FROM loja.pedido WHERE cliente_id IN (SELECT id FROM loja.cliente GROUP BY id UNION SELECT 1)")]
    [InlineData("SELECT * FROM loja.pedido WHERE nota = $$ JOIN $$ AND nome = E'it\\'s, JOIN'")]
    [InlineData("SELECT * FROM loja.pedido ORDER BY id LIMIT 10 OFFSET 5")]
    [InlineData("SELECT * FROM loja.pedido FETCH FIRST 3 ROWS ONLY")]
    [InlineData(";  SELECT * FROM loja.pedido;")]
    public void Read_ShouldIgnoreWordsOutsideTheTopLevel(string sql)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.PostgreSql);

        //Assert
        Assert.Null(source.Reason);
        Assert.Equal("pedido", Assert.Single(source.Tables).Name.Name);
    }

    /// <summary>RN-EDIT-025: o banco que guarda o nome como foi escrito o tem de procurar assim: em maiúsculas, o catálogo do ClickHouse não achava a tabela, nem o do SQL Server a coluna.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK o nome sem aspas fica como foi escrito nos bancos que não o trocam")]
    [InlineData((int)ESqlDialect.MySql)]
    [InlineData((int)ESqlDialect.SqlServer)]
    [InlineData((int)ESqlDialect.Sqlite)]
    [InlineData((int)ESqlDialect.DuckDb)]
    [InlineData((int)ESqlDialect.ClickHouse)]
    public void Read_ShouldKeepUnquotedNamesAsWritten(int dialect)
    {
        //Act
        var source = EditableSql.Read("SELECT p.Situacao FROM Loja.Pedido p", (ESqlDialect)dialect);

        //Assert
        Assert.Equal(("Loja", "Pedido", "p"), (source.Tables[0].Name.Schema, source.Tables[0].Name.Name, source.Tables[0].Alias));
        Assert.Equal("Situacao", Assert.IsType<SelectItem.Column>(Assert.Single(source.Items!)).Name);
    }

    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK o nome sem aspas vai para as minúsculas no PostgreSQL e no Informix, e para as maiúsculas no Db2")]
    public void Read_ShouldFoldUnquotedNamesAsEachDatabase()
    {
        //Arrange
        const string sql = "select * from Loja.\"Pedido\" AS P";

        //Act
        var postgres = EditableSql.Read(sql, ESqlDialect.PostgreSql);
        var db2 = EditableSql.Read(sql, ESqlDialect.Db2);
        var informix = EditableSql.Read(sql, ESqlDialect.Informix);

        //Assert
        Assert.Equal(("loja", "Pedido", "p", "\"loja\".\"Pedido\""), (postgres.Tables[0].Name.Schema, postgres.Tables[0].Name.Name, postgres.Tables[0].Alias, postgres.Tables[0].Name.Written));
        Assert.Equal(("LOJA", "Pedido", "P"), (db2.Tables[0].Name.Schema, db2.Tables[0].Name.Name, db2.Tables[0].Alias));
        Assert.Equal(("loja", "Pedido", "p"), (informix.Tables[0].Name.Schema, informix.Tables[0].Name.Name, informix.Tables[0].Alias));
    }

    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK a tabela sem esquema fica com o esquema nulo")]
    public void Read_ShouldLeaveTheSchemaEmptyWhenTheCommandHasNone()
    {
        //Act
        var source = EditableSql.Read("SELECT * FROM PEDIDO WITH UR", ESqlDialect.Db2);

        //Assert
        Assert.Null(source.Reason);
        Assert.Equal((null, "PEDIDO", "\"PEDIDO\""), (source.Tables[0].Name.Schema, source.Tables[0].Name.Name, source.Tables[0].Name.Written));
    }

    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK cada item da lista do SELECT diz de onde vem: todas, todas de uma tabela, uma coluna com ou sem apelido, ou calculada")]
    public void Read_ShouldReadEachItemOfTheSelectList()
    {
        //Arrange
        const string sql = "SELECT p.*, id, p.status AS situacao, loja.p.\"Valor\" \"V\", quantidade * 2, 42, upper(nome) nome, NULL FROM loja.pedido p";

        //Act
        var items = EditableSql.Read(sql, ESqlDialect.PostgreSql).Items;

        //Assert
        Assert.Equal(["p"], Assert.IsType<SelectItem.AllOf>(items[0]).Qualifier);
        Assert.Equal(("", "id", "id"), Parts(items[1]));
        Assert.Equal(("p", "status", "situacao"), Parts(items[2]));
        Assert.Equal(("loja.p", "Valor", "V"), Parts(items[3]));
        Assert.All(items.Skip(4), item => Assert.IsType<SelectItem.Computed>(item));
        Assert.Equal(8, items.Count);
    }

    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK os modificadores do Informix na lista do SELECT ficam de fora, e o UNIQUE dele é o DISTINCT")]
    [InlineData("SELECT FIRST 10 * FROM pedido", null)]
    [InlineData("SELECT SKIP 5 LIMIT 10 * FROM pedido", null)]
    [InlineData("SELECT UNIQUE status FROM pedido", "DISTINCT")]
    [InlineData("SELECT * FROM pedido {GROUP BY} WHERE 1 = 1", null)]
    [InlineData("SELECT * FROM pedido INTO TEMP copia", "o comando não é um SELECT")]
    public void Read_ShouldReadTheInformixForms(string sql, string? reason)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.Informix);

        //Assert
        Assert.Equal(reason, source.Reason);
        if (reason is null)
        {
            Assert.Equal("pedido", Assert.Single(source.Tables).Name.Name);
            Assert.IsType<SelectItem.All>(Assert.Single(source.Items));
        }
    }

    /// <summary>
    /// RN-EDIT-024: no Informix a tabela pode vir com o banco (e o servidor) na frente, e o dono pode vir entre aspas simples. O nome do banco e o do
    /// servidor vão para as minúsculas, como todo nome sem aspas, e saem como se escrevem: sem aspas o que só tem letras minúsculas, dígitos, `_` e `$`, e
    /// entre aspas duplas, com a de dentro dobrada, o resto.
    /// </summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK no Informix a tabela com o banco e o servidor na frente, e o dono entre aspas simples, são lidos")]
    [InlineData("SELECT * FROM banco:pedido", "pedido", "banco")]
    [InlineData("SELECT * FROM Banco:Loja.Pedido p", "loja.pedido p", "banco")]
    [InlineData("SELECT * FROM banco@servidor:pedido AS p", "pedido p", "banco@servidor")]
    [InlineData("SELECT * FROM BANCO @ Servidor_1 : loja . pedido WHERE id = 1", "loja.pedido", "banco@servidor_1")]
    [InlineData("SELECT * FROM \"banco\"@\"servidor\":\"loja\".\"Pedido\"", "loja.Pedido", "banco@servidor")]
    [InlineData("SELECT * FROM 'banco':'Loja'.pedido", "Loja.pedido", "banco")]
    [InlineData("SELECT * FROM \"meu banco\"@\"srv-1\":pedido", "pedido", "\"meu banco\"@\"srv-1\"")]
    [InlineData("SELECT * FROM \"a\"\"b\":pedido", "pedido", "\"a\"\"b\"")]
    [InlineData("SELECT * FROM 'dono'.pedido", "dono.pedido", null)]
    [InlineData("SELECT * FROM 'd''ono'.pedido p", "d'ono.pedido p", null)]
    [InlineData("SELECT * FROM sysmaster:sysdatabases", "sysdatabases", "sysmaster")]
    [InlineData("SELECT * FROM order:pedido ORDER BY 1", "pedido", "order")]
    [InlineData("SELECT * FROM Group:loja.pedido p WHERE p.id = 1", "loja.pedido p", "group")]
    [InlineData("SELECT * FROM union@servidor:pedido", "pedido", "union@servidor")]
    [InlineData("SELECT * FROM (into:pedido) p", "pedido p", "into")]
    [InlineData("SELECT where:pedido.id FROM where:pedido WHERE where:pedido.id > 1", "pedido", "where")]
    public void Read_ShouldReadTheDatabaseInFrontOfAnInformixTable(string sql, string table, string? database)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.Informix);

        //Assert
        Assert.Null(source.Reason);
        var read = Assert.Single(source.Tables);
        Assert.Equal((table, database, false), (Written(read), read.Name.Database?.Written, read.Only));
    }

    /// <summary>
    /// RN-EDIT-003: num banco `MODE ANSI` do Informix o dono sem aspas vale em maiúsculas, menos o `informix`, e entre aspas, duplas ou simples, como está. O texto
    /// do comando só diz qual dos dois ele é; o modo do banco é o catálogo quem diz.
    /// </summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK no Informix o dono sem aspas é marcado, e o entre aspas, não")]
    [InlineData("SELECT * FROM Loja.pedido", "Informix", "loja", true)]
    [InlineData("SELECT * FROM (banco:loja.pedido) p", "Informix", "loja", true)]
    [InlineData("SELECT * FROM \"loja\".pedido", "Informix", "loja", false)]
    [InlineData("SELECT * FROM 'loja'.pedido", "Informix", "loja", false)]
    [InlineData("SELECT * FROM banco:\"loja\".pedido", "Informix", "loja", false)]
    [InlineData("SELECT * FROM informix.pedido", "Informix", "informix", false)]
    [InlineData("SELECT * FROM banco:INFORMIX.pedido", "Informix", "informix", false)]
    [InlineData("SELECT * FROM pedido", "Informix", null, false)]
    [InlineData("SELECT * FROM loja.pedido", "PostgreSql", "loja", false)]
    public void Read_ShouldMarkTheUnquotedOwnerOfInformix(string sql, string dialect, string? owner, bool unquoted)
    {
        //Act
        var name = Assert.Single(EditableSql.Read(sql, Enum.Parse<ESqlDialect>(dialect)).Tables).Name;

        //Assert
        Assert.Equal((owner, unquoted), (name.Schema, name.OwnerInCapitalsInAnsi));
    }

    /// <summary>RN-EDIT-024: fora do Informix o banco na frente, o dono entre aspas simples, a tabela entre parênteses e o `ONLY` continuam sem origem.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK fora do Informix, essas formas continuam sem origem; e nele, as malformadas também")]
    [InlineData("SELECT * FROM banco:pedido", "PostgreSql")]
    [InlineData("SELECT * FROM banco:pedido", "Db2")]
    [InlineData("SELECT * FROM 'dono'.pedido", "Db2")]
    [InlineData("SELECT * FROM (pedido)", "PostgreSql")]
    [InlineData("SELECT * FROM ONLY (pedido)", "Db2")]
    [InlineData("SELECT * FROM @servidor:pedido", "Informix")]
    [InlineData("SELECT * FROM banco@:pedido", "Informix")]
    [InlineData("SELECT * FROM banco@servidor.pedido", "Informix")]
    [InlineData("SELECT * FROM banco:", "Informix")]
    [InlineData("SELECT * FROM banco:a.b.pedido", "Informix")]
    [InlineData("SELECT * FROM banco:f(1)", "Informix")]
    [InlineData("SELECT * FROM 'pedido'", "Informix")]
    [InlineData("SELECT * FROM ONLY pedido", "Informix")]
    [InlineData("SELECT * FROM (pedido", "Informix")]
    [InlineData("SELECT * FROM (pedido p) q", "Informix")]
    [InlineData("SELECT * FROM (pedido p JOIN cliente c ON c.id = p.cliente_id)", "Informix")]
    [InlineData("SELECT * FROM TABLE(SET{1})", "Informix")]
    public void Read_ShouldNotReadTheseFormsElsewhere(string sql, string dialect)
    {
        //Act
        var source = EditableSql.Read(sql, Enum.Parse<ESqlDialect>(dialect));

        //Assert
        Assert.Equal(EditableSql.UnknownOrigin, source.Reason);
        Assert.Empty(source.Tables);
    }

    /// <summary>RN-EDIT-024: no Informix a tabela pode vir entre parênteses, uma ou mais vezes, com o apelido dentro ou fora, e com `ONLY`, que fica marcado.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK no Informix a tabela entre parênteses e com ONLY é lida, e o ONLY fica marcado")]
    [InlineData("SELECT * FROM (pedido)", "pedido", false)]
    [InlineData("SELECT * FROM ((loja.pedido))", "loja.pedido", false)]
    [InlineData("SELECT * FROM (pedido) p WHERE p.id = 1", "pedido p", false)]
    [InlineData("SELECT * FROM (pedido p)", "pedido p", false)]
    [InlineData("SELECT * FROM (pedido), (cliente) c", "pedido,cliente c", false)]
    [InlineData("SELECT * FROM (pedido) p JOIN (cliente) AS c ON c.id = p.cliente_id", "pedido p,cliente c", false)]
    [InlineData("SELECT * FROM ONLY (pedido)", "pedido", true)]
    [InlineData("SELECT * FROM only (loja.pedido) p", "loja.pedido p", true)]
    public void Read_ShouldReadAnInformixTableBetweenParentheses(string sql, string tables, bool only)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.Informix);

        //Assert
        Assert.Null(source.Reason);
        Assert.Equal(tables.Split(','), source.Tables.Select(Written));
        Assert.All(source.Tables, table => Assert.Equal(only, table.Only));
    }

    /// <summary>RN-EDIT-024: a subconsulta entre parênteses continua com o motivo dela, também com parênteses a mais.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK a subconsulta no FROM do Informix continua com o motivo dela")]
    [InlineData("SELECT * FROM (SELECT * FROM pedido)")]
    [InlineData("SELECT * FROM ((SELECT * FROM pedido)) p")]
    public void Read_ShouldKeepTheReasonOfAnInformixSubquery(string sql)
        => Assert.Equal(EditableSql.SubqueryOrWith, EditableSql.Read(sql, ESqlDialect.Informix).Reason);

    /// <summary>RN-EDIT-024: na lista do `SELECT` do Informix a coluna pode vir com o banco e com o dono entre aspas simples na frente da tabela.</summary>
    [Trait("EditableSql", "Read")]
    [Fact(DisplayName = "OK a lista do SELECT do Informix lê a coluna com o banco e com o dono entre aspas simples na frente")]
    public void Read_ShouldReadTheDatabaseInFrontOfAnInformixColumn()
    {
        //Arrange
        const string sql = "SELECT banco:pedido.id, banco@servidor:loja.pedido.status AS situacao, banco:pedido.*, 'loja'.pedido.total, 'texto', 'texto' rotulo FROM banco:pedido";

        //Act
        var items = EditableSql.Read(sql, ESqlDialect.Informix).Items;

        //Assert
        Assert.Equal(("pedido", "id", "id"), Parts(items[0]));
        Assert.Equal("banco", ((SelectItem.Column)items[0]).Database?.Written);
        Assert.Equal(("loja.pedido", "status", "situacao"), Parts(items[1]));
        Assert.Equal("banco@servidor", ((SelectItem.Column)items[1]).Database?.Written);
        var all = Assert.IsType<SelectItem.AllOf>(items[2]);
        Assert.Equal("banco", all.Database?.Written);
        Assert.Equal(["pedido"], all.Qualifier);
        Assert.Equal(("loja.pedido", "total", "total"), Parts(items[3]));
        Assert.All(items.Skip(4), item => Assert.IsType<SelectItem.Computed>(item));
        Assert.Equal(6, items.Count);
    }

    /// <summary>RN-EDIT-002 e 003: a forma `, OUTER tabela` do Informix é uma junção; o `OUTER (...)` com parênteses fica só leitura.</summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK a junção , OUTER tabela do Informix lê as tabelas; com parênteses, não; e fora do Informix não é junção")]
    [InlineData("SELECT * FROM pedido p, OUTER cliente c WHERE c.id = p.cliente_id", "pedido p,cliente c")]
    [InlineData("SELECT * FROM pedido, OUTER cliente, OUTER item", "pedido,cliente,item")]
    [InlineData("SELECT * FROM pedido p, OUTER (cliente c, OUTER item i) WHERE c.id = p.cliente_id", null)]
    public void Read_ShouldReadTheInformixOuterJoin(string sql, string? tables)
    {
        //Act
        var source = EditableSql.Read(sql, ESqlDialect.Informix);
        var postgres = EditableSql.Read(sql, ESqlDialect.PostgreSql);

        //Assert
        Assert.Equal(tables is null ? EditableSql.UnknownOrigin : null, source.Reason);
        Assert.Equal(tables?.Split(',') ?? [], source.Tables.Select(Written));
        Assert.Equal(EditableSql.UnknownOrigin, postgres.Reason);
    }

    /// <summary>
    /// RN-SQL-024: o comando que pode trocar o esquema atual da sessão começa, depois dos comentários, dos `;` soltos e dos parênteses de abertura, por
    /// `USE`, `SET`, `CALL` ou `EXECUTE`, é o `ALTER SESSION SET CURRENT_SCHEMA` ou um bloco do Oracle, um bloco do Db2, ou o que troca o banco. A palavra dentro de texto, de
    /// comentário ou mais adiante no comando não conta, menos no SQL Server, em que um envio tem vários comandos sem `;` entre eles. No SQLite e no DuckDB, também
    /// a tabela temporária, que cobre a de mesmo nome. No MySQL e no MariaDB a rotina volta ao banco de quem a chamou, e o Firebird não tem esquemas.
    /// </summary>
    [Trait("EditableSql", "MayChangeTheCurrentSchema")]
    [Theory(DisplayName = "OK SET, CALL, EXECUTE, USE e o que cada banco tem a mais podem trocar o esquema atual, e o resto não")]
    [InlineData("SET SCHEMA LOJA", "Db2", true)]
    [InlineData("set current schema = 'LOJA'", "Db2", true)]
    [InlineData("SET CURRENT SQLID = 'LOJA'", "Db2", true)]
    [InlineData("SET SESSION AUTHORIZATION operador", "Informix", true)]
    [InlineData("  -- troca o esquema\n/* antes */ SET SCHEMA LOJA;", "Db2", true)]
    [InlineData(";\n(CALL LOJA.TROCA())", "Db2", true)]
    [InlineData("CALL troca()", "Informix", true)]
    [InlineData("EXECUTE PROCEDURE troca_dono()", "Informix", true)]
    [InlineData("{ comentário } EXECUTE FUNCTION f()", "Informix", true)]
    [InlineData("DATABASE outro", "Informix", true)]
    [InlineData("DATABASE outro", "Db2", false)]
    [InlineData("SELECT * FROM pedido", "Db2", false)]
    [InlineData("UPDATE pedido SET status = 'x'", "Informix", false)]
    [InlineData("SETTINGS", "Db2", false)]
    [InlineData("'SET SCHEMA x'", "Db2", false)]
    [InlineData("-- SET SCHEMA x\nSELECT 1 FROM SYSIBM.SYSDUMMY1", "Db2", false)]
    [InlineData("", "Informix", false)]
    [InlineData("SET LOCK MODE TO WAIT 5", "Informix", false)]
    [InlineData("SET ISOLATION TO DIRTY READ", "Informix", false)]
    [InlineData("SET ROLE vendedor", "Informix", true)]
    [InlineData("SET CURRENT LOCK TIMEOUT 5", "Db2", false)]
    [InlineData("SET CURRENT ISOLATION = UR", "Db2", false)]
    [InlineData("SET @n = 1", "MySql", false)]
    [InlineData("SET NOCOUNT ON", "SqlServer", false)]
    [InlineData("SET search_path TO outro", "PostgreSql", true)]
    [InlineData("RESET search_path", "PostgreSql", true)]
    [InlineData("DO $$ BEGIN PERFORM troca(); END $$", "PostgreSql", true)]
    [InlineData("BEGIN SET SCHEMA LOJA; END", "Db2", true)]
    [InlineData("BEGIN WORK", "Informix", false)]
    [InlineData("USE outro", "MySql", true)]
    [InlineData("/*!50000 USE outro */", "MySql", true)]
    [InlineData("# USE outro\nSELECT 1", "MySql", false)]
    [InlineData("USE outro", "ClickHouse", true)]
    [InlineData("CALL troca()", "MySql", false)]
    [InlineData("EXECUTE s", "MySql", true)]
    [InlineData("SET TERM ^", "Firebird", false)]
    [InlineData("EXECUTE PROCEDURE TROCA", "Firebird", false)]
    [InlineData("EXECUTE BLOCK AS BEGIN END", "Firebird", false)]
    [InlineData("SET TRANSACTION READ ONLY", "Firebird", false)]
    [InlineData("ALTER SESSION SET CURRENT_SCHEMA = OUTRO", "Oracle", true)]
    [InlineData("alter session set nls_date_format = 'YYYY-MM-DD' current_schema = OUTRO", "Oracle", true)]
    [InlineData("ALTER SESSION SET CONTAINER = OUTRO", "Oracle", true)]
    [InlineData("ALTER SESSION SET NLS_DATE_FORMAT = 'YYYY-MM-DD'", "Oracle", false)]
    [InlineData("ALTER SESSION SET NLS_COMP = 'CURRENT_SCHEMA'", "Oracle", false)]
    [InlineData("BEGIN EXECUTE IMMEDIATE 'ALTER SESSION SET CURRENT_SCHEMA = OUTRO'; END;", "Oracle", true)]
    [InlineData("DECLARE n NUMBER; BEGIN TROCA(n); END;", "Oracle", true)]
    [InlineData("ALTER TABLE PEDIDO ADD (X NUMBER)", "Oracle", false)]
    [InlineData("EXEC dbo.troca", "SqlServer", true)]
    [InlineData("SELECT 1 EXEC dbo.troca", "SqlServer", true)]
    [InlineData("SELECT 1 REVERT", "SqlServer", true)]
    [InlineData("ALTER USER ana WITH DEFAULT_SCHEMA = outro", "SqlServer", true)]
    [InlineData("UPDATE pedido SET status = 'EXEC x'", "SqlServer", false)]
    [InlineData("SELECT [exec] FROM pedido -- EXEC x", "SqlServer", false)]
    [InlineData("ATTACH DATABASE 'x.db' AS outro", "Sqlite", true)]
    [InlineData("detach outro", "Sqlite", true)]
    [InlineData("CREATE TEMP TABLE pedido (id INT)", "Sqlite", true)]
    [InlineData("CREATE TEMPORARY VIEW pedido AS SELECT 1", "Sqlite", true)]
    [InlineData("CREATE TABLE \"temp\".pedido (id INT)", "Sqlite", true)]
    [InlineData("DROP TABLE temp.pedido", "Sqlite", true)]
    [InlineData("CREATE TABLE pedido (id INT)", "Sqlite", false)]
    [InlineData("PRAGMA foreign_keys = ON", "Sqlite", false)]
    [InlineData("SELECT * FROM temp.pedido", "Sqlite", false)]
    [InlineData("ATTACH 'x.duckdb'", "DuckDb", true)]
    [InlineData("USE outro", "DuckDb", true)]
    [InlineData("SET search_path = 'abc'", "DuckDb", true)]
    [InlineData("RESET search_path", "DuckDb", true)]
    [InlineData("PRAGMA search_path = 'abc'", "DuckDb", true)]
    [InlineData("CREATE OR REPLACE TEMP TABLE pedido (id INT)", "DuckDb", true)]
    [InlineData("INSERT INTO pedido VALUES (1)", "DuckDb", false)]
    [InlineData("PRAGMA threads = 4", "DuckDb", false)]
    [InlineData("ATTACH DATABASE x", "MySql", false)]
    [InlineData("CREATE TEMPORARY TABLE pedido (id INT)", "MySql", false)]
    public void MayChangeTheCurrentSchema_ShouldReadTheFirstWord(string sql, string dialect, bool changes)
        => Assert.Equal(changes, EditableSql.MayChangeTheCurrentSchema(sql, Enum.Parse<ESqlDialect>(dialect)));

    /// <summary>
    /// RN-SQL-024: o comando que pode trocar o banco atual, e com ele a tabela também do nome com o esquema escrito. No MySQL e no ClickHouse o banco é o
    /// esquema, e o `USE` só troca o nome sem ele.
    /// </summary>
    [Trait("EditableSql", "MayChangeTheDatabase")]
    [Theory(DisplayName = "OK o que cada banco usa para trocar o banco atual é visto, também depois de comentário, de parêntese e no meio de um envio do SQL Server")]
    [InlineData("DATABASE outro", "Informix", true)]
    [InlineData("-- antes\n{ e aqui } ;(DATABASE 'outro@servidor' EXCLUSIVE", "Informix", true)]
    [InlineData("CREATE DATABASE outro WITH LOG MODE ANSI", "Informix", true)]
    [InlineData("close database", "Informix", true)]
    [InlineData("CONNECT TO 'outro'", "Informix", true)]
    [InlineData("SET SESSION AUTHORIZATION TO 'outro'", "Informix", false)]
    [InlineData("EXECUTE PROCEDURE troca()", "Informix", false)]
    [InlineData("CREATE TABLE database (id INT)", "Informix", false)]
    [InlineData("DATABASE outro", "Db2", false)]
    [InlineData("USE outro", "SqlServer", true)]
    [InlineData("SET NOCOUNT ON\nUSE outro", "SqlServer", true)]
    [InlineData("IF DB_ID('outro') IS NOT NULL BEGIN USE [outro] END", "SqlServer", true)]
    [InlineData("SELECT * FROM dbo.pedido WHERE id = 1USE outro", "SqlServer", true)]
    [InlineData("SELECT * FROM dbo.pedido OPTION (USE HINT('FORCE_ORDER'), USE PLAN N'<x/>')", "SqlServer", false)]
    [InlineData("SELECT * FROM dbo.pedido OPTION (RECOMPILE, USE HINT('FORCE_ORDER'))", "SqlServer", false)]
    [InlineData("EXEC('USE outro') -- USE outro", "SqlServer", false)]
    [InlineData("SELECT [use] FROM dbo.pedido /* USE outro */", "SqlServer", false)]
    [InlineData("CREATE DATABASE outro", "SqlServer", false)]
    [InlineData("USE outro", "MySql", false)]
    [InlineData("USE outro", "ClickHouse", false)]
    [InlineData("use outro.main", "DuckDb", true)]
    [InlineData("SET search_path = 'outro.main'", "DuckDb", true)]
    [InlineData("RESET schema", "DuckDb", true)]
    [InlineData("ATTACH 'x.duckdb' AS outro", "DuckDb", true)]
    [InlineData("DETACH DATABASE outro", "Sqlite", true)]
    [InlineData("CREATE TEMP TABLE pedido (id INT)", "Sqlite", true)]
    [InlineData("DROP TABLE temp.pedido", "DuckDb", true)]
    [InlineData("CREATE TABLE pedido (id INT)", "DuckDb", false)]
    [InlineData("SELECT * FROM pedido", "Sqlite", false)]
    [InlineData("ALTER SESSION SET CONTAINER = OUTRO", "Oracle", true)]
    [InlineData("ALTER SESSION SET CURRENT_SCHEMA = OUTRO", "Oracle", false)]
    [InlineData("USE CATALOG outro", "Databricks", true)]
    [InlineData("SET CATALOG outro", "Databricks", true)]
    [InlineData("SET x = 1", "Databricks", false)]
    public void MayChangeTheDatabase_ShouldKnowTheCommandsOfEachDatabase(string sql, string dialect, bool changes)
        => Assert.Equal(changes, EditableSql.MayChangeTheDatabase(sql, Enum.Parse<ESqlDialect>(dialect)));

    /// <summary>
    /// RN-EDIT-002: no SQL Server o que vem emendado no `SELECT`, sem `;`, é outro comando, que pode ter trocado o banco: o resultado é só leitura, como o de
    /// um envio com `;`. A orientação da consulta não é um comando.
    /// </summary>
    [Trait("EditableSql", "Read")]
    [Theory(DisplayName = "OK no SQL Server o SELECT com outro comando emendado é só leitura")]
    [InlineData("SELECT * FROM dbo.pedido WHERE id = 1 USE outro", false)]
    [InlineData("SELECT * FROM dbo.pedido ORDER BY id\nEXEC dbo.troca", false)]
    [InlineData("SELECT * FROM dbo.pedido WHERE id = 1 OPTION (USE HINT('FORCE_ORDER'))", true)]
    [InlineData("SELECT [use], [set] FROM dbo.pedido WHERE id = 1", true)]
    public void Read_InSqlServer_ShouldRefuseAChainedCommand(string sql, bool readable)
        => Assert.Equal(readable ? null : EditableSql.NotASelect, EditableSql.Read(sql, ESqlDialect.SqlServer).Reason);

    /// <summary>
    /// RN-SQL-024: no Db2 o comentário de bloco aninhado é lido como o banco o lê e como o driver o lê, e basta uma das leituras começar pelo
    /// comando que troca o esquema: na dúvida, conta.
    /// </summary>
    [Trait("EditableSql", "MayChangeTheCurrentSchema")]
    [Fact(DisplayName = "OK no Db2 basta uma das duas leituras do comentário aninhado ver o SET")]
    public void MayChangeTheCurrentSchema_InDb2_ShouldReadTheCommentBothWays()
    {
        //Act
        var nested = EditableSql.MayChangeTheCurrentSchema("/* a /* b */ SET SCHEMA LOJA */ SELECT 1 FROM SYSIBM.SYSDUMMY1", ESqlDialect.Db2);
        var asTheDatabase = EditableSql.MayChangeTheCurrentSchema("/* a /* b */ c */ SET SCHEMA LOJA", ESqlDialect.Db2);

        //Assert
        Assert.True(nested);
        Assert.True(asTheDatabase);
    }

    /// <summary>A tabela como a leitura a guardou: `[esquema.]nome [apelido]`.</summary>
    private static string Written(FromTable table)
        => $"{(table.Name.Schema is null ? string.Empty : $"{table.Name.Schema}.")}{table.Name.Name}{(table.Alias is null ? string.Empty : $" {table.Alias}")}";

    private static (string Qualifier, string Name, string Output) Parts(SelectItem item)
    {
        var column = Assert.IsType<SelectItem.Column>(item);

        return (string.Join('.', column.Qualifier), column.Name, column.OutputName);
    }
}
