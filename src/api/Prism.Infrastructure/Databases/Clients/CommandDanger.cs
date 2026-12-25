using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Journal.Models;
using static Prism.Infrastructure.Databases.Clients.EditableSql;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-AUDIT-005, RN-AUDIT-006 e RN-AUDIT-007: classifica o nível de perigo, o motivo em português e a ação principal de um comando SQL.
/// Usa o mesmo leitor do <see cref="ReadOnlySql"/>, com as regras de cada banco, e a mesma lista de leituras: o que o somente leitura recusa não é registrado como
/// Informação. O nível Crítico segue o leitor de irreversível da tela. O texto que o banco pode ler de mais de um jeito fica com o nível da leitura mais perigosa.
/// </summary>
public static class CommandDanger
{
    private const string NotRecognized = "Comando não reconhecido pelo leitor: classificado como Atenção.";

    private static readonly HashSet<string> BlockStarts = [";", "BEGIN", "ATOMIC"];

    private static readonly HashSet<string> ExplainedWords = ["SELECT", "INSERT", "UPDATE", "DELETE", "MERGE", "VALUES", "WITH", "TABLE", "EXECUTE", "CREATE", "DECLARE"];

    private static readonly HashSet<string> ObjectModifiers =
    [
        "OR", "REPLACE", "TEMP", "TEMPORARY", "UNIQUE", "CONCURRENTLY", "IF", "EXISTS", "ONLY", "EXTERNAL", "GLOBAL", "LOCAL", "UNLOGGED"
    ];

    private static readonly HashSet<string> DdlObjects =
    [
        "TABLE", "VIEW", "INDEX", "SEQUENCE", "SCHEMA", "FUNCTION", "PROCEDURE", "ROUTINE", "TRIGGER", "TYPE", "DOMAIN", "DATABASE", "USER", "ROLE", "SYNONYM",
        "ALIAS", "EXTENSION", "TABLESPACE", "MODULE", "NICKNAME", "VARIABLE", "PACKAGE", "SERVER", "PUBLICATION", "SUBSCRIPTION", "POLICY", "RULE"
    ];

    private static readonly HashSet<string> ObjectWords =
    [
        "TABLE", "VIEW", "INDEX", "SEQUENCE", "SCHEMA", "FUNCTION", "PROCEDURE", "ROUTINE", "TRIGGER", "TYPE", "DOMAIN", "DATABASE", "USER", "ROLE", "SYNONYM",
        "ALIAS", "EXTENSION", "TABLESPACE", "MODULE", "NICKNAME", "VARIABLE", "PACKAGE", "SERVER", "PUBLICATION", "SUBSCRIPTION", "POLICY", "RULE", "AGGREGATE",
        "OPERATOR", "COLLATION", "STATISTICS", "LANGUAGE", "CAST", "EVENT", "MATERIALIZED", "FOREIGN", "DATA", "WRAPPER", "TEMPORARY", "TEMP", "UNIQUE", "IF",
        "EXISTS", "CONCURRENTLY", "ONLY", "FROM", "COLUMN", "CONSTRAINT"
    ];

    private static readonly HashSet<string> KnownMaintenanceVerbs =
    [
        "SET", "BEGIN", "COMMIT", "ROLLBACK", "SAVEPOINT", "LOCK", "VACUUM", "ANALYZE", "ANALYSE", "REINDEX", "DECLARE", "FETCH", "CLOSE", "MOVE", "DATABASE", "END"
    ];

    /// <summary>
    /// No SQL Server o `;` entre os comandos é opcional, e um comando pode começar em qualquer ponto do envio. Depois destas palavras não começa: a permissão do
    /// `GRANT`, o evento do gatilho, o `THEN DELETE` do `MERGE`, o `FOR UPDATE OF` do cursor.
    /// </summary>
    private static readonly HashSet<string> NeverBeforeCommand = [".", ",", "GRANT", "DENY", "REVOKE", "FOR", "AFTER", "OF", "THEN"];

    /// <summary>As rotinas do SQL Server: o resto do envio é o corpo delas, que não executa com o comando que as cria.</summary>
    private static readonly HashSet<string> RoutineWords = ["PROCEDURE", "PROC", "FUNCTION", "TRIGGER"];

    /// <summary>O que começa outro comando com `WHERE` no nível de fora: o `WHERE` que vem depois já não é do `DELETE` nem do `UPDATE` de cima.</summary>
    private static readonly HashSet<string> WhereOwners = ["SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "ALTER", "RECEIVE"];

    /// <summary>O que divide o envio do SQL Server em comandos, para o nível de cada um. O que falta aqui fica no comando de cima, que deixa de ser leitura.</summary>
    private static readonly HashSet<string> BatchCommands = ["CREATE", "ALTER", "GRANT", "REVOKE", "INSERT", "UPDATE", "DELETE", "MERGE", "EXEC", "EXECUTE"];

    /// <summary>O que o `CREATE` cria sem guardar comandos: o `;` acaba com ele, e o que vem depois executa.</summary>
    private static readonly HashSet<string> PlainObjects = ["TABLE", "VIEW", "INDEX", "SCHEMA", "DATABASE", "SEQUENCE", "USER", "ROLE", "SYNONYM"];

    /// <summary>O que o `CREATE` cria com comandos dentro, em que o `;` é do corpo.</summary>
    private static readonly HashSet<string> CodeObjects = ["FUNCTION", "PROCEDURE", "PROC", "TRIGGER", "EVENT", "PACKAGE", "TYPE", "RULE", "MODULE", "AGGREGATE"];

    private static readonly HashSet<string> LockWords = ["UPDATE", "SHARE", "EXCLUSIVE"];
    private static readonly HashSet<string> LockLeads = ["FOR", "KEY", "KEEP"];

    /// <summary>RN-AUDIT-005 a 007: devolve o nível de perigo, o motivo e a ação principal do comando para o banco indicado.</summary>
    public static (EJournalLevel Level, string Reason, string Action) Classify(string sql, EDatabaseEngine engine)
    {
        var dialect = ReadOnlySql.DialectOf(engine);

        // No Db2 vale a leitura do banco, e não a do driver, que divide o texto dentro de um comentário aninhado: é também a que a tela usa para pedir a confirmação.
        var readings = dialect == ESqlDialect.Db2 ? [SqlLexis.Of(dialect)] : SqlLexis.ReadingsOf(sql, dialect);
        // O espaço que não é o comum separa as palavras em uns bancos e é parte do nome em outros: vale também a leitura com ele no lugar do comum.
        var texts = ReadOnlySql.WithPlainSpaces(sql, dialect) is { } plain ? new[] { sql, plain } : [sql];
        var danger = texts
            .SelectMany(text => readings.Select((reading, index) => ClassifyReading(sql, ReadOnlySql.TokensOf(text, reading, dialect, other: index > 0), dialect)))
            .MaxBy(found => found.Level);

        // O que o leitor não entende sobe para Atenção, no mínimo (RN-AUDIT-006).
        return danger.Level == EJournalLevel.Info && ReadOnlySql.UnreadableReason(sql, dialect) is not null
            ? (EJournalLevel.Warning, NotRecognized, danger.Action)
            : danger;
    }

    private static (EJournalLevel Level, string Reason, string Action) ClassifyReading(string sql, List<Token> tokens, ESqlDialect dialect)
    {
        if (tokens.All(token => token.Kind != ETokenKind.Word))
            return (EJournalLevel.Info, "Leitura.", "SQL");

        var batch = dialect == ESqlDialect.SqlServer && !IsRoutine(tokens, tokens.FindIndex(token => token.Kind == ETokenKind.Word));

        return FindCritical(sql, tokens, dialect, batch)
            ?? SplitStatements(tokens, dialect, batch).Select(statement => ClassifyNonCriticalStatement(statement, dialect)).MaxBy(found => found.Level);
    }

    /// <summary>Se o comando que começa em `head` cria ou altera uma rotina, também com o `CREATE OR ALTER`.</summary>
    private static bool IsRoutine(List<Token> list, int head)
    {
        if (!list[head].IsWord("CREATE") && !list[head].IsWord("ALTER"))
            return false;

        var kind = head + 1 < list.Count && list[head + 1].IsWord("OR") ? head + 3 : head + 1;

        return kind < list.Count && RoutineWords.Contains(list[kind].Upper);
    }

    /// <summary>Se a palavra em `index` começa um comando no meio de um envio do SQL Server.</summary>
    private static bool StartsInBatch(List<Token> list, int index)
    {
        if (index == 0)
            return true;

        if (NeverBeforeCommand.Contains(list[index - 1].Upper) && !ReadOnlyRules.EndsInNumberDot(list, index, list[index].Start))
            return false;

        // O `IF UPDATE(coluna)` do gatilho.
        if (list[index].IsWord("UPDATE") && index + 1 < list.Count && list[index + 1].Is("("))
            return false;

        // O `ON DELETE CASCADE` da chave estrangeira; em `SET NOCOUNT ON DELETE FROM t` ele começa um comando.
        var next = index + 1 < list.Count ? list[index + 1].Upper : string.Empty;

        return !(list[index - 1].IsWord("ON") && (next is "CASCADE" or "SET" || (next == "NO" && index + 2 < list.Count && list[index + 2].IsWord("ACTION"))));
    }

    /// <param name="batch">O envio do SQL Server, em que um comando pode começar sem `;` antes.</param>
    private static (EJournalLevel Level, string Reason, string Action)? FindCritical(string sql, List<Token> list, ESqlDialect dialect, bool batch)
    {
        var depths = DepthsOf(list);
        var firstWord = list.FindIndex(token => token.Kind == ETokenKind.Word);
        var explainHead = -1;

        // O `EXPLAIN` sem `ANALYZE` e o `CREATE` de um objeto sem corpo não apagam nada, mas o que vem depois do `;` deles executa.
        while (!batch && firstWord >= 0)
        {
            var creates = list[firstWord].IsWord("CREATE");
            if (!creates && !IsExplain(list[firstWord].Upper, dialect))
                break;

            var end = EndOf(list, depths, firstWord);
            if (creates && !CreatesPlainObject(list, firstWord, end))
                return null;

            explainHead = creates ? -1 : ExecutedByExplain(list, depths, firstWord, end);
            if (explainHead >= 0)
                break;

            firstWord = end + 1 < list.Count ? list.FindIndex(end + 1, token => token.Kind == ETokenKind.Word) : -1;
        }

        if (firstWord < 0)
            return null;

        // Até onde já se sabe que não há um `DROP`: num envio longo do SQL Server sem `;`, cada `ALTER` procuraria outra vez até o fim.
        var withoutDrop = 0;
        for (var index = firstWord; index < list.Count; index++)
        {
            var token = list[index];
            if (token.Kind != ETokenKind.Word)
                continue;

            var previous = index > 0 ? list[index - 1].Upper : string.Empty;
            var previousSymbol = index > 0 ? list[index - 1].Text : string.Empty;
            var opens = index == firstWord || index == explainHead || index > 0 && (BlockStarts.Contains(previous) || BlockStarts.Contains(previousSymbol)) || batch && StartsInBatch(list, index);
            var dml = token.Upper is "DELETE" or "UPDATE" && (opens || previousSymbol is "(" or ")");
            if (!opens && !dml)
                continue;

            var target = NameAt(sql, list, index + 1);
            var action = ActionAt(list, index);

            switch (token.Upper)
            {
                case "DROP":
                    return (EJournalLevel.Critical, $"DROP: exclui {target ?? "um objeto do banco"}.", action);
                case "TRUNCATE":
                    return (EJournalLevel.Critical, $"TRUNCATE: apaga todas as linhas de {target ?? "uma tabela"}.", "TRUNCATE");
                case "ALTER":
                    if (index < withoutDrop)
                        break;

                    var end = EndOf(list, depths, index);
                    if (HasWordAnywhere(list, index, end, "DROP"))
                        return (EJournalLevel.Critical, HasWordAnywhere(list, index, end, "COLUMN") ? $"DROP COLUMN dentro de {action}." : $"DROP dentro de {action}.", action);

                    withoutDrop = end;
                    break;
                case "DELETE":
                    if (!HasWhere(list, depths, index, batch))
                        return (EJournalLevel.Critical, $"DELETE sem WHERE: apaga todas as linhas de {target ?? "uma tabela"}.", "DELETE");
                    break;
                case "UPDATE":
                    if (!(index + 1 < list.Count && list[index + 1].IsWord("STATISTICS")) && !HasWhere(list, depths, index, batch))
                        return (EJournalLevel.Critical, $"UPDATE sem WHERE: altera todas as linhas de {target ?? "uma tabela"}.", "UPDATE");
                    break;
            }
        }

        return null;
    }

    private static (EJournalLevel Level, string Reason, string Action) ClassifyNonCriticalStatement(List<Token> tokens, ESqlDialect dialect)
    {
        var start = 0;
        while (start < tokens.Count && tokens[start].Is("("))
            start++;

        if (start >= tokens.Count || tokens[start].Kind != ETokenKind.Word)
            return (EJournalLevel.Info, "Leitura.", "SQL");

        var first = tokens[start].Upper;
        var action = ActionAt(tokens, start);

        if (ReadOnlyRules.Refusal(tokens, dialect) is null)
            return (EJournalLevel.Info, "Leitura.", action);

        switch (first)
        {
            case "CREATE":
                return (EJournalLevel.High, $"Criação de estrutura ({action}).", action);
            case "ALTER":
                return (EJournalLevel.High, $"Alteração de estrutura ({action}).", action);
            case "RENAME":
                return (EJournalLevel.High, "Renomeação de objeto (RENAME).", "RENAME");
            case "GRANT":
                return (EJournalLevel.High, "Concessão de permissão (GRANT).", "GRANT");
            case "REVOKE":
                return (EJournalLevel.High, "Revogação de permissão (REVOKE).", "REVOKE");
            case "COMMENT":
                return (EJournalLevel.High, "Comentário no catálogo (COMMENT).", "COMMENT");
            case "INSERT":
                return (EJournalLevel.Warning, "INSERT grava linhas.", "INSERT");
            case "UPDATE":
                return action == "UPDATE STATISTICS"
                    ? (EJournalLevel.Warning, "Comando de sessão ou manutenção (UPDATE STATISTICS).", "UPDATE STATISTICS")
                    : (EJournalLevel.Warning, "UPDATE com WHERE.", "UPDATE");
            case "DELETE":
                return (EJournalLevel.Warning, "DELETE com WHERE.", "DELETE");
            case "MERGE":
                return (EJournalLevel.Warning, "MERGE grava linhas.", "MERGE");
            case "CALL" or "EXECUTE" or "EXEC":
                return (EJournalLevel.Warning, $"Execução de rotina ({first}).", first);
            case "EXPLAIN":
                return (EJournalLevel.Warning, "EXPLAIN com gravação ou execução.", action);
        }

        if (first is "SELECT" or "WITH" or "VALUES" or "TABLE" or "FROM")
            return ClassifyNonPureQuery(tokens, start, action, dialect);

        if (KnownMaintenanceVerbs.Contains(first))
            return (EJournalLevel.Warning, $"Comando de sessão ou manutenção ({action}).", action);

        return (EJournalLevel.Warning, NotRecognized, action);
    }

    private static (EJournalLevel Level, string Reason, string Action) ClassifyNonPureQuery(List<Token> tokens, int start, string action, ESqlDialect dialect)
    {
        var words = tokens.Skip(start + 1).Where(token => token.Kind == ETokenKind.Word).Select(token => token.Upper).ToList();

        for (var index = 0; index < words.Count; index++)
        {
            var word = words[index];
            var previous = index > 0 ? words[index - 1] : string.Empty;

            if (LockWords.Contains(word) && LockLeads.Contains(previous))
                return (EJournalLevel.Warning, "Leitura com trava de linha.", action);

            if (word == "DELETE")
                return (EJournalLevel.Warning, "DELETE com WHERE.", action);

            if (word == "UPDATE")
                return (EJournalLevel.Warning, "UPDATE com WHERE.", action);

            if (word == "INSERT")
                return (EJournalLevel.Warning, "INSERT grava linhas.", action);

            if (word == "MERGE")
                return (EJournalLevel.Warning, "MERGE grava linhas.", action);

            if (word == "INTO")
                return (EJournalLevel.Warning, "SELECT INTO grava numa tabela.", action);

            if (word == "NEXTVAL" || word == "VALUE" && previous == "NEXT")
                return (EJournalLevel.Warning, "Avança sequência.", action);
        }

        if (dialect == ESqlDialect.Db2 && tokens.Skip(start).Zip(tokens.Skip(start + 1)).Any(pair => pair.First.IsWord("TABLE") && pair.Second.Is("(")))
            return (EJournalLevel.Warning, "Função de tabela no Db2 pode gravar.", action);

        // O que só alguns bancos têm. Aqui já se sabe que não é uma leitura; falta dizer por quê.
        if (words.Any(word => word is "LOCK" or "UPDLOCK" or "XLOCK" or "TABLOCKX"))
            return (EJournalLevel.Warning, "Leitura com trava de linha.", action);

        if (words.Any(word => word is "GEN_ID" or "SETVAL"))
            return (EJournalLevel.Warning, "Avança sequência.", action);

        if (dialect == ESqlDialect.Firebird)
            return (EJournalLevel.Warning, "Procedimento no FROM do Firebird pode gravar.", action);

        return (EJournalLevel.Warning, NotRecognized, action);
    }

    /// <summary>Se o comando só planeja o que vem depois dele, menos com `ANALYZE`. No SQL Server o `EXPLAIN` não existe: é o nome de uma rotina, e o que vem depois executa.</summary>
    private static bool IsExplain(string word, ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.SqlServer => false,
            // O `DESCRIBE` do MySQL é o mesmo comando, e o `ANALYZE DELETE ...` do MariaDB executa.
            ESqlDialect.MySql => word is "EXPLAIN" or "DESCRIBE" or "DESC" or "ANALYZE",
            _ => word == "EXPLAIN"
        };

    private static List<List<Token>> SplitStatements(List<Token> tokens, ESqlDialect dialect, bool batch)
    {
        // O `;` de dentro da rotina é do corpo dela.
        var head = tokens.FindIndex(token => token.Kind == ETokenKind.Word);
        if (!batch && (dialect == ESqlDialect.SqlServer || tokens[head].IsWord("CREATE") && !CreatesPlainObject(tokens, head, tokens.Count)))
            return [tokens];

        var statements = new List<List<Token>> { new() };
        for (var index = 0; index < tokens.Count; index++)
        {
            if (batch && tokens[index].Kind == ETokenKind.Word && BatchCommands.Contains(tokens[index].Upper) && StartsInBatch(tokens, index))
                statements.Add([]);

            if (tokens[index].Is(";"))
                statements.Add([]);
            else
                statements[^1].Add(tokens[index]);
        }

        statements.RemoveAll(statement => statement.All(token => token.Kind != ETokenKind.Word));

        return statements;
    }

    private static string ActionAt(List<Token> list, int head)
    {
        var verb = list[head].Upper;
        if (verb is "CREATE" or "ALTER" or "DROP")
        {
            var index = head + 1;
            while (index < list.Count && list[index].Kind == ETokenKind.Word && ObjectModifiers.Contains(list[index].Upper))
                index++;

            if (index + 1 < list.Count && list[index].IsWord("MATERIALIZED") && list[index + 1].IsWord("VIEW"))
                return $"{verb} MATERIALIZED VIEW";

            if (index < list.Count && list[index].Kind == ETokenKind.Word && DdlObjects.Contains(list[index].Upper))
                return $"{verb} {list[index].Upper}";

            return verb;
        }

        if (verb == "UPDATE" && head + 1 < list.Count && list[head + 1].IsWord("STATISTICS"))
            return "UPDATE STATISTICS";

        if (verb == "EXPLAIN" && list.Skip(head + 1).Any(token => token.IsWord("ANALYZE") || token.IsWord("ANALYSE")))
            return "EXPLAIN ANALYZE";

        return verb;
    }

    private static string? NameAt(string sql, List<Token> list, int from)
    {
        var at = from;
        while (at < list.Count && list[at].Kind == ETokenKind.Word && ObjectWords.Contains(list[at].Upper))
            at++;

        if (at >= list.Count || list[at].Kind is not (ETokenKind.Word or ETokenKind.Identifier or ETokenKind.Text))
            return null;

        var first = list[at];
        var last = first;
        for (var next = at + 1; next + 1 < list.Count && list[next].Is(".") && list[next + 1].Kind is ETokenKind.Word or ETokenKind.Identifier or ETokenKind.Text; next += 2)
            last = list[next + 1];

        return sql[first.Start..last.End];
    }

    private static int[] DepthsOf(List<Token> list)
    {
        var depths = new int[list.Count];
        var depth = 0;

        for (var index = 0; index < list.Count; index++)
        {
            if (list[index].Is(")") && depth > 0)
                depth--;

            depths[index] = depth;
            if (list[index].Is("("))
                depth++;
        }

        return depths;
    }

    private static int EndOf(List<Token> list, int[] depths, int head)
    {
        for (var at = head + 1; at < list.Count; at++)
        {
            if (depths[at] < depths[head] || depths[at] == depths[head] && list[at].Is(";"))
                return at;
        }

        return list.Count;
    }

    /// <summary>Se há um `WHERE` no nível de fora do comando que começa em `head`; no envio do SQL Server, só até o começo do comando seguinte.</summary>
    private static bool HasWhere(List<Token> list, int[] depths, int head, bool batch)
    {
        for (var at = head + 1; at < list.Count && depths[at] >= depths[head]; at++)
        {
            if (depths[at] != depths[head])
                continue;

            if (list[at].Is(";"))
                return false;

            if (list[at].Kind != ETokenKind.Word)
                continue;

            if (list[at].IsWord("WHERE"))
                return true;

            if (batch && WhereOwners.Contains(list[at].Upper))
                return false;
        }

        return false;
    }

    private static bool HasWordAnywhere(List<Token> list, int head, int end, string word)
    {
        for (var at = head + 1; at < end; at++)
        {
            if (list[at].IsWord(word))
                return true;
        }

        return false;
    }

    /// <summary>Se o que o `CREATE` em `head` cria não guarda comandos: decide a primeira palavra que diz o tipo do objeto. Na dúvida, guarda.</summary>
    private static bool CreatesPlainObject(List<Token> list, int head, int end)
    {
        var kind = list.Take(end).Skip(head + 1).FirstOrDefault(token => token.Kind == ETokenKind.Word && (PlainObjects.Contains(token.Upper) || CodeObjects.Contains(token.Upper)));

        return kind.Kind == ETokenKind.Word && PlainObjects.Contains(kind.Upper ?? string.Empty);
    }

    /// <summary>O comando explicado que executa, no `EXPLAIN` de `head`: o de dentro do `ANALYZE`. Sem ele, menos um.</summary>
    private static int ExecutedByExplain(List<Token> list, int[] depths, int head, int end)
    {
        var analyze = false;
        for (var index = head; index < end; index++)
        {
            if (index > head && list[index].Kind == ETokenKind.Word && depths[index] == depths[head] && ExplainedWords.Contains(list[index].Upper))
                return analyze ? index : -1;

            analyze |= list[index].IsWord("ANALYZE") || list[index].IsWord("ANALYSE");
        }

        return -1;
    }
}
