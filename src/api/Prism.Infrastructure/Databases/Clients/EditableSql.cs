using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Globalization;
using System.Resources;
using System.Text;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-EDIT-002 e 003: a leitura do texto do comando para a edição, sem consultar o banco (RN-EDIT-010). Diz quando o resultado inteiro
/// é só leitura, com o motivo da regra, e, quando não é, cada tabela do `FROM`, com o apelido, na ordem em que aparece, e de onde vem
/// cada item da lista do `SELECT`. O que conta é o nível de fora do comando: dentro de parênteses (uma subconsulta do `WHERE` ou do
/// `ON`, os argumentos de uma função), de texto, de identificador entre aspas e de comentário nada muda a decisão. Comentário e texto
/// são lidos como cada banco os lê (<see cref="SqlText"/>).
///
/// O `FROM` é uma lista de `[esquema.]tabela [[AS] apelido]` ligadas por vírgula, por `[INNER | LEFT | RIGHT | FULL [OUTER]] JOIN ...
/// ON` ou `USING (...)`, `CROSS JOIN`, `NATURAL ... JOIN` e, no Informix, `, OUTER tabela`. O que ela não reconhece deixa o resultado
/// inteiro só leitura (o Prism só edita quando sabe de onde vem cada coluna): a junção entre parênteses, o `OUTER (...)` do Informix,
/// `LATERAL`, função, três partes, a lista de nomes de coluna depois do apelido. No Db2 e no Informix, o `*` sobre um `NATURAL JOIN` ou um
/// `USING` também, porque a coluna da junção aparece uma vez só e a lista do `SELECT` não diz de que tabela. Só no Informix (RN-EDIT-024), a
/// tabela pode ter o banco e o servidor na frente (`banco@servidor:dono.tabela`), o dono entre aspas simples, e vir entre parênteses, também
/// com `ONLY`.
/// </summary>
internal static class EditableSql
{
    /// <summary>Os textos, no idioma do pedido: <c>EditableSql.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(EditableSql));

    public static string NotASelect => Texts.Get(nameof(NotASelect));
    public static string NoTable => Texts.Get(nameof(NoTable));
    public static string Union => Texts.Get(nameof(Union));
    public const string Distinct = "DISTINCT";
    public static string Grouping => Texts.Get(nameof(Grouping));
    public const string ForUpdate = "SELECT ... FOR UPDATE";
    public static string SubqueryOrWith => Texts.Get(nameof(SubqueryOrWith));
    public static string WroteRows => Texts.Get(nameof(WroteRows));
    public static string UnknownOrigin => Texts.Get(nameof(UnknownOrigin));

    /// <summary>RN-GRADE-011: o filtro embrulhou um comando que a leitura aceitaria, mas cujas cláusulas a junção do filtro não conhece.</summary>
    public static string FilteredOutside => Texts.Get(nameof(FilteredOutside));

    /// <summary>As palavras que encerram o `FROM` no nível de fora. O `WITH` do fim é o nível de isolamento do Db2 (`WITH UR`).</summary>
    private static readonly HashSet<string> FromEnd = ["WHERE", "GROUP", "HAVING", "ORDER", "LIMIT", "OFFSET", "FETCH", "FOR", "UNION", "INTERSECT", "EXCEPT", "MINUS", "WINDOW", "WITH", "INTO"];

    /// <summary>As palavras de junção, inclusive o `, OUTER tabela` do Informix e o `LATERAL` do PostgreSQL.</summary>
    private static readonly HashSet<string> JoinWords = ["JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL", "OUTER", "LATERAL"];

    /// <summary>As palavras que começam uma junção depois de uma tabela (e encerram o `ON` da anterior).</summary>
    private static readonly HashSet<string> JoinStart = ["JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "NATURAL"];

    /// <summary>O que não é nome de tabela nem apelido, logo no começo ou depois do nome.</summary>
    private static readonly HashSet<string> NotAName = ["ONLY", "TABLE", "ON", "USING", "TABLESAMPLE", .. FromEnd, .. JoinWords];

    /// <summary>As palavras que, sozinhas e sem aspas na lista do `SELECT`, são um valor, e não uma coluna.</summary>
    private static readonly HashSet<string> ValueWords = ["NULL", "TRUE", "FALSE", "DEFAULT", "CURRENT", "CURRENT_DATE", "CURRENT_TIME", "CURRENT_TIMESTAMP", "LOCALTIME", "LOCALTIMESTAMP", "CURRENT_USER", "SESSION_USER", "USER", "TODAY", "SYSDATE"];

    /// <summary>Os modificadores do Informix entre o `SELECT` e a lista, cada um com um valor depois.</summary>
    private static readonly HashSet<string> InformixModifiers = ["SKIP", "FIRST", "LIMIT", "MIDDLE"];

    public static ResultSource Read(string sql, ESqlDialect dialect)
    {
        var tokens = Lex(sql, dialect).ToList();
        while (tokens.Count > 0 && tokens[^1].Is(";"))
            tokens.RemoveAt(tokens.Count - 1);
        while (tokens.Count > 0 && tokens[0].Is(";"))
            tokens.RemoveAt(0);

        if (tokens.Count == 0)
            return ResultSource.ReadOnly(NotASelect);

        if (tokens[0].Is("("))
            return ResultSource.ReadOnly(UnknownOrigin);

        if (tokens[0].IsWord("WITH"))
            return ResultSource.ReadOnly(SubqueryOrWith);

        if (!tokens[0].IsWord("SELECT"))
            return ResultSource.ReadOnly(NotASelect);

        // No SQL Server os comandos de um envio não precisam do `;` entre eles: o que vem depois do `SELECT` pode ter trocado o banco ou gravado.
        if (dialect == ESqlDialect.SqlServer && ReadOnlyRules.ChainedCommand(sql) is not null)
            return ResultSource.ReadOnly(NotASelect);

        var from = -1;
        var depth = 0;
        for (var index = 1; index < tokens.Count; index++)
        {
            var token = tokens[index];
            if (token.Is("("))
                depth++;
            else if (token.Is(")"))
                depth--;

            if (depth > 0 || token.Kind != ETokenKind.Word && !token.Is(";") || NamesADatabase(tokens, index, dialect))
                continue;

            if (token.Is(";"))
                return ResultSource.ReadOnly(NotASelect);

            if (token.Upper is "UNION" or "INTERSECT" or "EXCEPT" or "MINUS")
                return ResultSource.ReadOnly(Union);

            if (token.Upper is "GROUP" or "HAVING")
                return ResultSource.ReadOnly(Grouping);

            if (token.Upper == "FOR" && index + 1 < tokens.Count && tokens[index + 1].Upper is "UPDATE" or "SHARE" or "NO" or "KEY")
                return ResultSource.ReadOnly(ForUpdate);

            // `SELECT ... INTO` grava (PostgreSQL, `INTO TEMP` do Informix) e não devolve linhas.
            if (token.Upper == "INTO")
                return ResultSource.ReadOnly(NotASelect);

            if (token.Upper == "FROM" && from < 0)
                from = index;
        }

        var listStart = 1;
        while (listStart < tokens.Count)
        {
            var token = tokens[listStart];
            if (token.IsWord("ALL"))
                listStart++;
            else if (token.IsWord("DISTINCT") || dialect == ESqlDialect.Informix && token.IsWord("UNIQUE"))
                return ResultSource.ReadOnly(Distinct);
            else if (dialect == ESqlDialect.Informix && token.Kind == ETokenKind.Word && InformixModifiers.Contains(token.Upper) && listStart + 2 < (from < 0 ? tokens.Count : from))
                listStart += 2;
            else
                break;
        }

        if (from < 0)
            return ResultSource.ReadOnly(NoTable);

        var fromEnd = from + 1;
        depth = 0;
        for (; fromEnd < tokens.Count; fromEnd++)
        {
            var token = tokens[fromEnd];
            if (token.Is("("))
                depth++;
            else if (token.Is(")"))
                depth--;
            else if (depth == 0 && token.Kind == ETokenKind.Word && FromEnd.Contains(token.Upper) && !tokens[fromEnd - 1].Is(".") && !NamesADatabase(tokens, fromEnd, dialect))
                break;
        }

        var read = ReadFrom(tokens[(from + 1)..fromEnd], dialect);
        if (read.Reason is { } reason)
            return ResultSource.ReadOnly(reason);

        var items = Split(tokens[listStart..from]).Select(item => ReadItem(item, dialect)).ToList();

        // A coluna da junção por `USING` e `NATURAL` aparece uma vez só no `*`, e a lista do `SELECT` não diz de que tabela (no
        // PostgreSQL é o banco quem diz).
        if (read.Merged && dialect != ESqlDialect.PostgreSql && items.Any(item => item is SelectItem.All))
            return ResultSource.ReadOnly(UnknownOrigin);

        return new ResultSource(null, read.Tables, items);
    }

    /// <summary>
    /// RN-SQL-024: o comando pode ter trocado a tabela que um nome escrito sem esquema leva: começa, depois dos comentários, dos `;` soltos e dos parênteses
    /// de abertura (o leitor da RN-PROT-005), por `USE`, `SET` (`SET SCHEMA`, `SET CURRENT SCHEMA`, `SET CURRENT SQLID`, `SET SESSION AUTHORIZATION`...),
    /// `CALL` ou `EXECUTE` (a rotina pode trocá-lo por dentro), é o `ALTER SESSION SET CURRENT_SCHEMA` ou um bloco do Oracle, um bloco do Db2, o `RESET`, o `DISCARD` ou o `DO`
    /// do PostgreSQL, ou troca o banco inteiro (<see cref="MayChangeTheDatabase"/>). No SQL Server, que não pede `;` entre os comandos de um envio, o `EXEC` e o que troca o usuário contam em qualquer lugar
    /// dele. Onde o texto tem mais de uma leitura (o comentário de bloco do Db2, do banco e do driver), basta uma delas. Na dúvida, sim: do `SET`, só não conta o que com certeza mexe em outra coisa
    /// (<see cref="SetsSomethingElse"/>).
    /// </summary>
    internal static bool MayChangeTheCurrentSchema(string sql, ESqlDialect dialect)
        => AnyReading(sql, dialect, tokens => ChangesTheSchema(tokens, dialect) || ChangesTheDatabase(tokens, dialect));

    /// <summary>
    /// RN-SQL-024: o comando pode ter trocado o banco atual da sessão, e com ele a tabela de todo nome sem o banco na frente, também o que tem o esquema: o
    /// `DATABASE`, o `CREATE DATABASE` (que entra no banco que cria) e o `CLOSE DATABASE` do Informix; o `USE` do SQL Server, em qualquer lugar do envio, do
    /// DuckDB e do Databricks; no DuckDB, também o `SET`, o `RESET` e o `PRAGMA` do esquema (o `SET schema` aceita `banco.esquema`); nele e no SQLite, o
    /// `ATTACH`, o `DETACH` e o que cria ou apaga uma tabela temporária, que cobre a de mesmo nome; e o `ALTER SESSION SET CONTAINER` do Oracle. No MySQL, no MariaDB e no ClickHouse o banco É o esquema: o `USE` deles troca só o nome
    /// sem ele (<see cref="MayChangeTheCurrentSchema"/>).
    /// </summary>
    internal static bool MayChangeTheDatabase(string sql, ESqlDialect dialect)
        => AnyReading(sql, dialect, tokens => ChangesTheDatabase(tokens, dialect));

    private static bool AnyReading(string sql, ESqlDialect dialect, Func<IEnumerable<Token>, bool> changes)
        => SqlLexis.ReadingsOf(sql, dialect).Any(reading => changes(dialect == ESqlDialect.SqlServer ? ReadOnlyRules.Unglue(Lex(sql, reading)) : Lex(sql, reading)));

    /// <summary>As três primeiras palavras do comando, vazias quando ele não começa por elas.</summary>
    private static (string First, string Second, string Third) StartOf(IEnumerable<Token> tokens)
    {
        string[] words = [.. tokens.SkipWhile(token => token.Is("(") || token.Is(";")).Take(3).Select(token => token.Upper), string.Empty, string.Empty, string.Empty];

        return (words[0], words[1], words[2]);
    }

    /// <summary>
    /// O `SET` que não troca o esquema nem o banco: no MySQL, no SQL Server e no ClickHouse ele só muda variáveis e opções; no Informix e no Db2, os da espera de
    /// trava, do isolamento e do plano, comuns no começo de um script.
    /// </summary>
    private static bool SetsSomethingElse(string second, string third, ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.MySql or ESqlDialect.SqlServer or ESqlDialect.ClickHouse => true,
            ESqlDialect.Informix => second is "ISOLATION" or "LOCK" or "EXPLAIN" or "PDQPRIORITY" or "OPTIMIZATION" or "TRANSACTION",
            ESqlDialect.Db2 => second == "ISOLATION" || (second == "CURRENT" && third is "ISOLATION" or "LOCK" or "DEGREE"),
            _ => false
        };

    private static bool ChangesTheSchema(IEnumerable<Token> tokens, ESqlDialect dialect)
    {
        var (first, second, third) = StartOf(tokens);

        // O Firebird não tem esquemas, e a rotina do MySQL e do MariaDB volta ao banco de quem a chamou: nela o `USE` não vale, e só o `EXECUTE` de um texto o roda.
        if (dialect == ESqlDialect.Firebird || dialect == ESqlDialect.MySql && first == "CALL")
            return false;

        return first is "USE" or "CALL" or "EXECUTE" or "EXEC" || (first == "SET" && !SetsSomethingElse(second, third, dialect)) || dialect switch
        {
            ESqlDialect.Oracle => first is "BEGIN" or "DECLARE" || (first == "ALTER" && second == "SESSION" && tokens.Any(token => token.IsWord("CURRENT_SCHEMA"))),
            ESqlDialect.Db2 => first == "BEGIN",
            ESqlDialect.PostgreSql => first is "RESET" or "DISCARD" or "DO",
            ESqlDialect.SqlServer => tokens.Any(token => token.Kind == ETokenKind.Word && token.Upper is "EXEC" or "EXECUTE" or "SETUSER" or "REVERT" or "DEFAULT_SCHEMA"),
            _ => false
        };
    }

    private static bool ChangesTheDatabase(IEnumerable<Token> tokens, ESqlDialect dialect)
    {
        var (first, second, _) = StartOf(tokens);

        return dialect switch
        {
            ESqlDialect.Informix => first is "DATABASE" or "CONNECT" || (first is "CREATE" or "CLOSE" && second == "DATABASE"),

            // O `USE` do `OPTION (USE HINT(...))` e do `OPTION (USE PLAN N'...')` é de uma orientação da consulta.
            ESqlDialect.SqlServer => tokens.Prepend(default).Zip(tokens).Any(pair => pair.Second.IsWord("USE") && !pair.First.Is("(") && !pair.First.Is(",")),
            ESqlDialect.DuckDb => first is "USE" or "SET" or "RESET" or "CALL" or "EXECUTE" or "ATTACH" or "DETACH" || (first == "PRAGMA" && tokens.Any(token => token.Upper is "SCHEMA" or "SEARCH_PATH")) || ChangesATemporary(first, tokens),
            ESqlDialect.Sqlite => first is "ATTACH" or "DETACH" || ChangesATemporary(first, tokens),
            ESqlDialect.Databricks => first == "USE" || (first == "SET" && second == "CATALOG"),
            ESqlDialect.Oracle => first == "ALTER" && second == "SESSION" && tokens.Any(token => token.IsWord("CONTAINER")),
            _ => false
        };
    }

    /// <summary>A tabela temporária do SQLite e do DuckDB cobre a de mesmo nome da sessão inteira: criá-la ou apagá-la troca o que o nome diz.</summary>
    private static bool ChangesATemporary(string first, IEnumerable<Token> tokens)
        => first is "CREATE" or "ALTER" or "DROP" && tokens.Any(IsTemporary);

    /// <summary>`TEMP`, `TEMPORARY`, ou o esquema `temp`, também entre aspas.</summary>
    private static bool IsTemporary(Token token)
        => token.Kind is ETokenKind.Word or ETokenKind.Identifier && (token.Text.Equals("TEMP", StringComparison.OrdinalIgnoreCase) || token.Text.Equals("TEMPORARY", StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// RN-SQL-024: depois de um comando de <see cref="MayChangeTheDatabase"/>, o nome pode levar a outra tabela, com ou sem o esquema escrito. O com o banco na
    /// frente (RN-EDIT-024) é sempre o daquele banco, e no SQLite `main` e `temp` são sempre os da sessão.
    /// </summary>
    internal static bool MayBeInAnotherDatabase(EditTableName table, ESqlDialect dialect)
        => table.Database is null && !(dialect == ESqlDialect.Sqlite && (dialect.SameName(table.Schema, "main") || dialect.SameName(table.Schema, "temp")));

    /// <summary>
    /// As tabelas do `FROM`, na ordem em que aparecem, ou o motivo de o resultado inteiro ficar só leitura. `Merged` diz se há `USING` ou
    /// `NATURAL`, que juntam as colunas da junção numa só.
    /// </summary>
    private static (IReadOnlyList<FromTable> Tables, bool Merged, string? Reason) ReadFrom(List<Token> tokens, ESqlDialect dialect)
    {
        var tables = new List<FromTable>();
        var merged = false;
        var position = 0;

        if (ReadTable(tokens, ref position, dialect) is not { } first)
            return Refused(tokens, position);

        tables.Add(first);
        while (position < tokens.Count)
        {
            if (tokens[position].Is(","))
            {
                position++;

                // O `, OUTER tabela` do Informix; o `OUTER (...)`, com parênteses, não é reconhecido.
                if (dialect == ESqlDialect.Informix && position < tokens.Count && tokens[position].IsWord("OUTER"))
                {
                    position++;
                    if (position < tokens.Count && tokens[position].Is("("))
                        return ([], false, UnknownOrigin);
                }

                if (ReadTable(tokens, ref position, dialect) is not { } listed)
                    return Refused(tokens, position);

                tables.Add(listed);
                continue;
            }

            if (!IsJoinStart(tokens, position))
                return ([], false, UnknownOrigin);

            var natural = tokens[position].IsWord("NATURAL");
            if (natural)
                position++;

            var cross = position < tokens.Count && tokens[position].IsWord("CROSS");
            if (position < tokens.Count && tokens[position].Kind == ETokenKind.Word && tokens[position].Upper is "INNER" or "CROSS")
                position++;
            else if (position < tokens.Count && tokens[position].Kind == ETokenKind.Word && tokens[position].Upper is "LEFT" or "RIGHT" or "FULL")
            {
                position++;
                if (position < tokens.Count && tokens[position].IsWord("OUTER"))
                    position++;
            }

            if (position >= tokens.Count || !tokens[position].IsWord("JOIN"))
                return ([], false, UnknownOrigin);

            position++;
            if (ReadTable(tokens, ref position, dialect) is not { } joined)
                return Refused(tokens, position);

            tables.Add(joined);
            merged |= natural;
            if (natural || cross)
                continue;

            if (position < tokens.Count && tokens[position].IsWord("ON"))
                position = SkipCondition(tokens, position + 1);
            else if (position + 1 < tokens.Count && tokens[position].IsWord("USING") && tokens[position + 1].Is("("))
            {
                merged = true;
                position = SkipCondition(tokens, position + 1);
            }
            else
                return ([], false, UnknownOrigin);
        }

        return (tables, merged, null);
    }

    /// <summary>A tabela que não se leu: entre parênteses, uma subconsulta (ou um `WITH`, um `VALUES`) é a regra; o resto, o Prism não reconhece.</summary>
    private static (IReadOnlyList<FromTable>, bool, string?) Refused(List<Token> tokens, int position)
        => ([], false, position + 1 < tokens.Count && tokens[position].Is("(") && (tokens[position + 1].Upper is "SELECT" or "WITH" or "VALUES" || tokens[position + 1].Is("(")) ? SubqueryOrWith : UnknownOrigin);

    /// <summary>A palavra começa uma junção: não é nome qualificado (`p.left`, `left.x`) nem as funções `left(...)` e `right(...)`.</summary>
    private static bool IsJoinStart(List<Token> tokens, int position)
        => tokens[position].Kind == ETokenKind.Word
           && JoinStart.Contains(tokens[position].Upper)
           && (position == 0 || !tokens[position - 1].Is("."))
           && (position + 1 >= tokens.Count || !tokens[position + 1].Is(".") && !(tokens[position + 1].Is("(") && tokens[position].Upper is "LEFT" or "RIGHT"));

    /// <summary>A condição do `ON` (ou a lista do `USING`), até a próxima junção ou vírgula do nível de fora: devolve a posição dela.</summary>
    private static int SkipCondition(List<Token> tokens, int position)
    {
        var depth = 0;
        for (; position < tokens.Count; position++)
        {
            var token = tokens[position];
            if (token.Is("("))
                depth++;
            else if (token.Is(")"))
                depth--;
            else if (depth == 0 && (token.Is(",") || IsJoinStart(tokens, position)))
                break;
        }

        return position;
    }

    /// <summary>
    /// `[esquema.]tabela [[AS] apelido]`, a partir de `position`, que fica depois dela. Três partes, uma função e a lista de nomes de coluna
    /// depois do apelido não são reconhecidas (nulo). No Informix (RN-EDIT-024) a tabela pode vir entre parênteses, uma ou mais vezes, e com
    /// `ONLY (...)`, com o apelido dentro ou fora deles.
    /// </summary>
    /// <param name="wrapped">A tabela está entre parênteses: depois dela pode vir o que os fecha.</param>
    private static FromTable? ReadTable(List<Token> tokens, ref int position, ESqlDialect dialect, bool wrapped = false)
    {
        FromTable? table;
        var opening = position < tokens.Count && tokens[position].IsWord("ONLY") ? position + 1 : position;
        if (dialect == ESqlDialect.Informix && opening < tokens.Count && tokens[opening].Is("("))
        {
            var inside = opening + 1;
            table = ReadTable(tokens, ref inside, dialect, wrapped: true);
            if (table is null || inside >= tokens.Count || !tokens[inside].Is(")"))
                return null;

            table = table with { Only = table.Only || opening > position };
            position = inside + 1;
        }
        else
            table = ReadTableName(tokens, ref position, dialect);

        if (table is null)
            return null;

        if (position < tokens.Count && tokens[position].IsWord("AS"))
            position++;

        if (position < tokens.Count && IsName(tokens[position]))
        {
            // Um apelido dentro dos parênteses e outro fora: o Prism não diz qual vale.
            if (table.Alias is not null)
                return null;

            table = table with { Alias = Fold(tokens[position++], dialect) };
        }

        var ended = position >= tokens.Count || tokens[position].Is(",") || (wrapped && tokens[position].Is(")")) || IsJoinStart(tokens, position) || tokens[position].IsWord("ON") || tokens[position].IsWord("USING");

        return ended ? table : null;
    }

    /// <summary>`[esquema.]tabela`, sem o apelido; no Informix, `[banco[@servidor]:][dono.]tabela`. Uma função e três partes não são uma tabela (nulo).</summary>
    private static FromTable? ReadTableName(List<Token> tokens, ref int position, ESqlDialect dialect)
    {
        var database = ReadDatabase(tokens, ref position, dialect);
        var unquoted = dialect == ESqlDialect.Informix && position < tokens.Count && tokens[position].Kind == ETokenKind.Word;
        var parts = ReadDotted(tokens, ref position, dialect);
        if (parts is not { Count: 1 or 2 } || position < tokens.Count && (tokens[position].Is(".") || tokens[position].Is("(")))
            return null;

        var schema = parts.Count == 2 ? parts[0] : null;
        var written = string.Join('.', parts.Select(part => Quote(part, dialect)));

        // O `informix` é o único dono sem aspas que o banco `MODE ANSI` não passa às maiúsculas.
        return new FromTable(new EditTableName(schema, parts[^1], written, database, unquoted && schema is not (null or "informix")), null);
    }

    /// <summary>
    /// RN-EDIT-024: a palavra é o nome de um banco do Informix (`order:pedido`, `limit@servidor:pedido`). Com os dois pontos depois, a palavra do comando também
    /// é um nome: não encerra o `FROM` nem diz nada dele. `FROM @servidor:pedido`, sem o banco, continua malformado.
    /// </summary>
    private static bool NamesADatabase(List<Token> tokens, int position, ESqlDialect dialect)
        => dialect == ESqlDialect.Informix
           && tokens[position].Kind == ETokenKind.Word
           && (position + 1 < tokens.Count && tokens[position + 1].Is(":") || position + 3 < tokens.Count && tokens[position].Upper != "FROM" && tokens[position + 1].Is("@") && tokens[position + 3].Is(":"));

    /// <summary>
    /// RN-EDIT-024: o `banco:` e o `banco@servidor:` na frente de uma tabela do Informix. `position` só anda quando eles estão ali; fora do Informix, ou sem
    /// eles, nulo.
    /// </summary>
    private static EditDatabaseName? ReadDatabase(List<Token> tokens, ref int position, ESqlDialect dialect)
    {
        if (dialect != ESqlDialect.Informix || position >= tokens.Count)
            return null;

        if ((NamesADatabase(tokens, position, dialect) ? Fold(tokens[position], dialect) : PrefixName(tokens[position], dialect)) is not { } name)
            return null;

        var next = position + 1;
        string? server = null;
        if (next + 1 < tokens.Count && tokens[next].Is("@"))
        {
            server = PrefixName(tokens[next + 1], dialect);
            if (server is null)
                return null;

            next += 2;
        }

        if (next >= tokens.Count || !tokens[next].Is(":"))
            return null;

        position = next + 1;

        return new EditDatabaseName(name, server);
    }

    /// <summary>
    /// O nome que vem na frente de outro: o do banco, o do servidor e o do dono. No Informix ele também se escreve entre aspas simples (`'dono'.tabela`), e
    /// vale como está.
    /// </summary>
    private static string? PrefixName(Token token, ESqlDialect dialect)
    {
        if (IsName(token))
            return Fold(token, dialect);

        return dialect == ESqlDialect.Informix && token.Kind == ETokenKind.Text && token.Text is ['\'', .., _, '\''] ? token.Text[1..^1].Replace("''", "'", StringComparison.Ordinal) : null;
    }

    /// <summary>Um item da lista do `SELECT`, sem a vírgula.</summary>
    private static SelectItem ReadItem(List<Token> tokens, ESqlDialect dialect)
    {
        if (tokens is [{ Kind: ETokenKind.Symbol, Text: "*" }])
            return new SelectItem.All();

        // Um número e uma palavra de valor (`NULL`, `CURRENT_DATE`) são constantes, e não nome de coluna.
        if (tokens[0].Kind == ETokenKind.Word && (char.IsAsciiDigit(tokens[0].Text[0]) || ValueWords.Contains(tokens[0].Upper) && (tokens.Count == 1 || !tokens[1].Is("."))))
            return new SelectItem.Computed();

        var position = 0;
        var database = ReadDatabase(tokens, ref position, dialect);
        if (ReadDotted(tokens, ref position, dialect) is not { Count: > 0 } parts)
            return new SelectItem.Computed();

        if (position + 2 == tokens.Count && tokens[position].Is(".") && tokens[position + 1].Is("*"))
            return new SelectItem.AllOf(parts, database);

        string? output = null;
        if (position < tokens.Count && tokens[position].IsWord("AS"))
            position++;

        if (position < tokens.Count && IsName(tokens[position]))
            output = Fold(tokens[position++], dialect);

        return position == tokens.Count ? new SelectItem.Column(parts[..^1], parts[^1], output ?? parts[^1], database) : new SelectItem.Computed();
    }

    /// <summary>
    /// Nomes separados por ponto, já com a regra de maiúsculas do banco. Para no primeiro que não for nome. No Informix o primeiro pode ser o dono entre aspas
    /// simples (<see cref="PrefixName"/>), que só é um nome com o ponto depois.
    /// </summary>
    private static List<string>? ReadDotted(List<Token> tokens, ref int position, ESqlDialect dialect)
    {
        if (position >= tokens.Count || !IsName(tokens[position]) && !(position + 2 < tokens.Count && tokens[position + 1].Is(".") && IsName(tokens[position + 2])))
            return null;

        if (PrefixName(tokens[position], dialect) is not { } first)
            return null;

        position++;
        var parts = new List<string> { first };
        while (position + 1 < tokens.Count && tokens[position].Is(".") && IsName(tokens[position + 1]))
        {
            parts.Add(Fold(tokens[position + 1], dialect));
            position += 2;
        }

        return parts;
    }

    private static bool IsName(Token token)
        => token.Kind == ETokenKind.Identifier || token.Kind == ETokenKind.Word && !NotAName.Contains(token.Upper);

    /// <summary>
    /// O nome como o banco o guarda: entre aspas, como está; sem aspas, em minúsculas no PostgreSQL (só as letras do ASCII, como ele
    /// faz num banco UTF-8) e no Informix, em maiúsculas no Db2, no Oracle e no Firebird, e como foi escrito nos que não o trocam
    /// (MySQL, SQL Server, SQLite, DuckDB e ClickHouse).
    /// </summary>
    private static string Fold(Token token, ESqlDialect dialect)
    {
        if (token.Kind == ETokenKind.Identifier)
            return token.Text;

        return dialect switch
        {
            ESqlDialect.MySql or ESqlDialect.SqlServer or ESqlDialect.Sqlite or ESqlDialect.DuckDb or ESqlDialect.ClickHouse => token.Text,
            ESqlDialect.Informix => token.Text.ToLowerInvariant(),
            _ when dialect.UsesDb2Rules() => token.Text.ToUpperInvariant(),
            _ => string.Create(token.Text.Length, token.Text, (characters, text) =>
            {
                for (var index = 0; index < text.Length; index++)
                    characters[index] = char.IsAsciiLetterUpper(text[index]) ? (char)(text[index] + 32) : text[index];
            })
        };
    }

    private static string Quote(string name, ESqlDialect dialect)
        => dialect.QuotesNamesWithBackticks()
            ? $"`{name.Replace("`", "``", StringComparison.Ordinal)}`"
            : $"\"{name.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";

    /// <summary>Os itens separados pelas vírgulas do nível de fora.</summary>
    private static IEnumerable<List<Token>> Split(List<Token> tokens)
    {
        var item = new List<Token>();
        var depth = 0;

        foreach (var token in tokens)
        {
            if (token.Is("("))
                depth++;
            else if (token.Is(")"))
                depth--;

            if (depth == 0 && token.Is(","))
            {
                yield return item;
                item = [];
            }
            else
                item.Add(token);
        }

        if (item.Count > 0)
            yield return item;
    }

    /// <summary>
    /// O texto fora de comentário, pedaço por pedaço: a palavra (com `$` no meio, que os bancos aceitam num nome), o identificador entre aspas (com o
    /// conteúdo, a aspa dobrada desfeita), o texto (em qualquer forma: `'...'`, `E'...'`, `X'...'`, `U&amp;'...'`, `$marca$`) e cada outro caractere que não é
    /// espaço, com a posição de cada um no texto. O que é comentário, texto e nome em cada banco é a tabela <see cref="SqlLexis"/>. É também o leitor do filtro
    /// do resultado (<see cref="SqlFilter"/>), que junta o filtro ao comando pelas posições, e o da leitura do somente leitura (<see cref="ReadOnlySql"/>).
    /// </summary>
    /// <param name="asTheDriver">O comentário de bloco como o driver da IBM o lê, e não como o banco (<see cref="SqlLexis.Of"/>): no Db2 as duas leituras divergem.</param>
    internal static IEnumerable<Token> Lex(string sql, ESqlDialect dialect, bool asTheDriver = false)
        => Lex(sql, SqlLexis.Of(dialect, asTheDriver));

    /// <summary>O mesmo, com as regras de léxico dadas.</summary>
    internal static IEnumerable<Token> Lex(string sql, SqlLexis lexis)
    {
        var position = 0;

        // O sinal de moeda de fora do ASCII separa a palavra onde ele é um número; o `$` nunca começa uma, e no meio é parte do nome.
        bool IsSignOutsideAscii(char character)
            => lexis.CurrencySigns && character > '~' && SqlText.IsCurrencySign(character);

        while (position < sql.Length)
        {
            var start = position;
            if (sql[position] is ' ' or (>= '\t' and <= '\r') || (lexis.WideSpaces && char.IsWhiteSpace(sql[position])))
                position++;
            else if (SqlText.SpanAt(sql, position, lexis) is { Kind: not ESqlSpan.None } span)
            {
                position = span.End;
                if (span.Kind == ESqlSpan.Text)
                    yield return new Token(ETokenKind.Text, sql[start..position], string.Empty, start, position);
                else if (span.Kind == ESqlSpan.Name)
                    yield return new Token(ETokenKind.Identifier, NameIn(sql, start, span), string.Empty, start, position);
            }
            else if (SqlText.IsWordCharacter(sql[position]) && !IsSignOutsideAscii(sql[position]))
            {
                while (position < sql.Length && (SqlText.IsWordCharacter(sql[position]) || sql[position] == '$') && !IsSignOutsideAscii(sql[position]))
                    position++;

                var word = sql[start..position];
                yield return new Token(ETokenKind.Word, word, Ascii.IsValid(word) ? word.ToUpperInvariant() : word, start, position);
            }
            else
            {
                var symbol = sql[position++].ToString();
                yield return new Token(ETokenKind.Symbol, symbol, symbol, start, position);
            }
        }
    }

    /// <summary>O nome sem o que o delimita, com o fecho dobrado desfeito (`""`, ` `` `, `]]`).</summary>
    private static string NameIn(string sql, int start, SqlSpan span)
    {
        var content = sql[(start + 1)..(span.Closed ? span.End - 1 : span.End)];
        var close = sql[start] switch
        {
            '[' => "]",
            '"' or '`' => sql[start].ToString(),
            _ => null
        };

        return close is null ? content : content.Replace(close + close, close, StringComparison.Ordinal);
    }

    internal enum ETokenKind
    {
        Word,
        Identifier,
        Text,
        Symbol
    }

    /// <param name="Upper">A palavra em maiúsculas, quando é toda do ASCII: só assim ela pode ser palavra reservada.</param>
    /// <param name="Start">Onde o pedaço começa no texto lido.</param>
    /// <param name="End">Onde ele acaba (a posição depois do último caractere).</param>
    internal readonly record struct Token(ETokenKind Kind, string Text, string Upper, int Start, int End)
    {
        public bool Is(string symbol)
            => Kind == ETokenKind.Symbol && Text == symbol;

        public bool IsWord(string word)
            => Kind == ETokenKind.Word && Upper == word;
    }
}
