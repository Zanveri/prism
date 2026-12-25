using Prism.Core.Extensions;
using System.Resources;
using static Prism.Infrastructure.Databases.Clients.EditableSql;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-PROT-005: o que é leitura em cada banco, um comando por vez, sobre os pedaços do texto já lidos com as regras dele (<see cref="SqlLexis"/>). O
/// <see cref="ReadOnlySql"/> diz se o texto passa numa conexão somente leitura, e o <see cref="CommandDanger"/>, se ele é registrado como leitura.
///
/// É uma lista do que passa: a palavra que começa o comando tem de estar em <see cref="Starts"/> (ou ser um `EXPLAIN`, um `PRAGMA` ou uma rotina de consulta do
/// SQL Server que se sabe que só lê), e depois dela não pode haver o que grava, trava, avança uma sequência ou executa um comando em outro lugar. A função do
/// usuário dentro de um `SELECT` passa: o texto não a distingue de uma que só lê.
/// </summary>
internal static class ReadOnlyRules
{
    /// <summary>Os textos são os do <see cref="ReadOnlySql"/>.</summary>
    private static readonly ResourceManager Texts = new(typeof(ReadOnlySql));

    /// <summary>As palavras que gravam, em qualquer lugar do comando: o `WITH` que grava do PostgreSQL e o `FROM FINAL TABLE (UPDATE ...)` do Db2 também.</summary>
    private static readonly HashSet<string> WriteWords = ["INSERT", "UPDATE", "DELETE", "MERGE"];

    /// <summary>A palavra da trava de linha e as que vêm antes dela: `FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE`, `FOR KEY SHARE` e o `KEEP UPDATE LOCKS` do Db2.</summary>
    private static readonly HashSet<string> LockWords = ["UPDATE", "SHARE", "EXCLUSIVE"];
    private static readonly HashSet<string> LockLeads = ["FOR", "KEY", "KEEP"];

    /// <summary>O que começa uma leitura em todos os bancos.</summary>
    private static readonly HashSet<string> Queries = ["SELECT", "WITH", "VALUES"];

    /// <summary>O que mais começa uma leitura em cada um. As palavras que gravam também não podem aparecer nelas.</summary>
    private static readonly Dictionary<ESqlDialect, HashSet<string>> Starts = new()
    {
        [ESqlDialect.PostgreSql] = ["TABLE"],
        [ESqlDialect.MySql] = ["TABLE", "SHOW", "CHECKSUM", "HELP"],
        [ESqlDialect.DuckDb] = ["FROM", "TABLE", "PIVOT", "UNPIVOT", "SHOW", "DESCRIBE", "DESC", "SUMMARIZE"],
        [ESqlDialect.ClickHouse] = ["FROM", "SHOW", "DESCRIBE", "DESC", "EXISTS"],
        [ESqlDialect.BigQuery] = ["FROM"],
        [ESqlDialect.Databricks] = ["FROM", "TABLE", "SHOW", "DESCRIBE", "DESC"]
    };

    /// <summary>O que o `EXPLAIN` do SQLite e o do DuckDB só planejam, sem executar. O de um `PRAGMA`, de um `ATTACH` ou de um `COPY` não passa.</summary>
    private static readonly HashSet<string> Explained = [.. Queries, "FROM", "TABLE", "PIVOT", "UNPIVOT", "INSERT", "REPLACE", "UPDATE", "DELETE"];

    /// <summary>O que pode vir entre o `EXPLAIN` do Databricks e a consulta.</summary>
    private static readonly HashSet<string> DatabricksExplainModes = ["EXTENDED", "CODEGEN", "COST", "FORMATTED", "LOGICAL"];

    /// <summary>Os `PRAGMA` do SQLite que só leem quando vêm sem valor. O `=` e o valor entre parênteses gravam (`PRAGMA user_version(7)`).</summary>
    private static readonly HashSet<string> SqlitePragmas =
    [
        "APPLICATION_ID", "AUTO_VACUUM", "BUSY_TIMEOUT", "CACHE_SIZE", "COLLATION_LIST", "COMPILE_OPTIONS", "DATA_VERSION", "DATABASE_LIST", "ENCODING", "FOREIGN_KEYS",
        "FREELIST_COUNT", "FUNCTION_LIST", "JOURNAL_MODE", "JOURNAL_SIZE_LIMIT", "LOCKING_MODE", "MAX_PAGE_COUNT", "MMAP_SIZE", "MODULE_LIST", "PAGE_COUNT", "PAGE_SIZE",
        "PRAGMA_LIST", "QUERY_ONLY", "RECURSIVE_TRIGGERS", "SCHEMA_VERSION", "SECURE_DELETE", "SYNCHRONOUS", "TEMP_STORE", "USER_VERSION", "WAL_AUTOCHECKPOINT"
    ];

    /// <summary>Os que leem com e sem o argumento, que diz de que objeto.</summary>
    private static readonly HashSet<string> SqlitePragmasOfAnObject =
        ["TABLE_INFO", "TABLE_XINFO", "TABLE_LIST", "INDEX_LIST", "INDEX_INFO", "INDEX_XINFO", "FOREIGN_KEY_LIST", "FOREIGN_KEY_CHECK", "INTEGRITY_CHECK", "QUICK_CHECK"];

    /// <summary>O começo do nome da função de tabela que cada `PRAGMA` do SQLite também é: `FROM pragma_table_info('t')`.</summary>
    private const string SqlitePragmaFunction = "PRAGMA_";

    /// <summary>Os do DuckDB, na mesma divisão.</summary>
    private static readonly HashSet<string> DuckDbPragmas =
        ["VERSION", "PLATFORM", "USER_AGENT", "DATABASE_LIST", "DATABASE_SIZE", "SHOW_TABLES", "SHOW_TABLES_EXPANDED", "SHOW_DATABASES", "COLLATIONS", "FUNCTIONS"];

    private static readonly HashSet<string> DuckDbPragmasOfAnObject = ["TABLE_INFO", "STORAGE_INFO"];

    /// <summary>
    /// As palavras reservadas que começam um comando do SQL Server. O banco não pede `;` entre os comandos de um envio: `SELECT 1 DROP TABLE t` são dois. Nenhuma
    /// aparece num `SELECT` sem estar entre colchetes, menos o `USE` do `OPTION (USE HINT(...))`; `CONVERSATION` e `RENAME` não são reservadas, e só contam no comando
    /// delas (<see cref="IsSqlServerCommand"/>). `INSERT`, `UPDATE`, `DELETE`, `MERGE` e `INTO` já são de todos.
    /// </summary>
    private static readonly HashSet<string> SqlServerCommands =
    [
        "ADD", "ALTER", "BACKUP", "BEGIN", "BULK", "CHECKPOINT", "CLOSE", "COMMIT", "CONVERSATION", "CREATE", "DBCC", "DEALLOCATE", "DECLARE", "DENY", "DROP", "EXEC",
        "EXECUTE", "GRANT", "IF", "KILL", "OPEN", "PRINT", "RAISERROR", "RECONFIGURE", "RENAME", "RESTORE", "REVERT", "REVOKE", "ROLLBACK", "SAVE", "SET",
        "SETUSER", "SHUTDOWN", "TRIGGER", "TRUNCATE", "UPDATETEXT", "USE", "WAITFOR", "WHILE", "WRITETEXT"
    ];

    /// <summary>As orientações do SQL Server que travam as linhas como quem vai gravar.</summary>
    private static readonly HashSet<string> SqlServerLocks = ["UPDLOCK", "XLOCK", "TABLOCKX"];

    /// <summary>As rotinas de consulta do SQL Server que só leem o catálogo e o estado do servidor. A `sp_spaceused`, só com o nome do objeto (<see cref="ProcedureRefusal"/>).</summary>
    private static readonly HashSet<string> SqlServerProcedures =
    [
        "SP_COLUMNS", "SP_DATABASES", "SP_DEPENDS", "SP_FKEYS", "SP_HELP", "SP_HELPCONSTRAINT", "SP_HELPDB", "SP_HELPFILE", "SP_HELPINDEX", "SP_HELPTEXT", "SP_HELPTRIGGER",
        "SP_LOCK", "SP_PKEYS", "SP_SPACEUSED", "SP_STATISTICS", "SP_STORED_PROCEDURES", "SP_TABLES", "SP_WHO", "SP_WHO2"
    ];

    /// <summary>As funções que mandam a outro servidor (ou a um provedor) um comando que o texto não mostra por inteiro, ou que pode ser qualquer um.</summary>
    private static readonly Dictionary<ESqlDialect, HashSet<string>> RemoteFunctions = new()
    {
        [ESqlDialect.SqlServer] = ["OPENQUERY", "OPENROWSET", "OPENDATASOURCE"],
        [ESqlDialect.DuckDb] = ["POSTGRES_EXECUTE", "POSTGRES_QUERY", "MYSQL_EXECUTE", "MYSQL_QUERY"],
        [ESqlDialect.BigQuery] = ["EXTERNAL_QUERY"],
        [ESqlDialect.Databricks] = ["REMOTE_QUERY"]
    };

    /// <summary>
    /// O começo do nome dos pacotes que vêm com o Oracle e que qualquer usuário executa. Há neles funções que gravam ou que executam o comando que recebem como texto, e
    /// o `SELECT` as chama como a qualquer outra (`DBMS_XMLGEN.GETXML('SELECT s.NEXTVAL FROM dual')`, `DBMS_SQLTUNE.CREATE_TUNING_TASK(...)`).
    /// </summary>
    private static readonly string[] OraclePackagePrefixes = ["DBMS", "UTL_", "OWA", "PRVT", "KUP"];

    /// <summary>Os esquemas do próprio Oracle: a função de um pacote deles, chamada com o esquema na frente, também tem de estar na lista.</summary>
    private static readonly HashSet<string> OracleOwners = ["SYS", "XDB"];

    /// <summary>
    /// As rotinas desses pacotes que só leem ou só calculam; com a lista vazia, o pacote inteiro. O que não está aqui é recusado: a lista é a das que se usam numa
    /// consulta, e não a de todas as que só leem.
    /// </summary>
    private static readonly Dictionary<string, HashSet<string>> OracleReads = new()
    {
        ["DBMS_ASSERT"] = [],
        ["DBMS_COMPRESSION"] = ["GET_COMPRESSION_TYPE"],
        ["DBMS_CRYPTO"] = [],
        ["DBMS_FLASHBACK"] = ["GET_SYSTEM_CHANGE_NUMBER"],
        ["DBMS_JSON"] = ["FORMAT_FLAT", "FORMAT_HIERARCHICAL", "FORMAT_SCHEMA", "GEOJSON", "PRETTY"],
        ["DBMS_LOB"] = ["COMPARE", "FILEEXISTS", "GETCHUNKSIZE", "GETCONTENTTYPE", "GETLENGTH", "GETOPTIONS", "GET_STORAGE_LIMIT", "INSTR", "ISREMOTE", "ISSECUREFILE", "ISTEMPORARY", "SUBSTR"],
        ["DBMS_METADATA"] =
        [
            "GET_DDL", "GET_DEPENDENT_DDL", "GET_DEPENDENT_SXML", "GET_DEPENDENT_XML", "GET_GRANTED_DDL", "GET_GRANTED_XML", "GET_SXML", "GET_SXML_DDL", "GET_VERSION", "GET_XML"
        ],
        ["DBMS_RANDOM"] = ["NORMAL", "RANDOM", "STRING", "VALUE"],
        ["DBMS_ROWID"] = [],
        ["DBMS_SCHEDULER"] = ["GET_SYS_TIME_ZONE_NAME", "STIME"],
        ["DBMS_SESSION"] = ["CURRENT_IS_ROLE_ENABLED", "IS_ROLE_ENABLED", "IS_SESSION_ALIVE", "SESSION_IS_ROLE_ENABLED", "UNIQUE_SESSION_ID"],
        ["DBMS_SQLTUNE"] = ["REPORT_SQL_DETAIL", "REPORT_SQL_MONITOR", "REPORT_SQL_MONITOR_LIST", "REPORT_TUNING_TASK", "SQLTEXT_TO_SIGNATURE"],
        ["DBMS_SQL_MONITOR"] = ["REPORT_SQL_MONITOR", "REPORT_SQL_MONITOR_LIST"],
        ["DBMS_STATS"] = ["GET_PARAM", "GET_PREFS", "GET_STATS_HISTORY_AVAILABILITY", "GET_STATS_HISTORY_RETENTION"],
        ["DBMS_UTILITY"] =
        [
            "CURRENT_INSTANCE", "DATA_BLOCK_ADDRESS_BLOCK", "DATA_BLOCK_ADDRESS_FILE", "FORMAT_CALL_STACK", "FORMAT_ERROR_BACKTRACE", "FORMAT_ERROR_STACK", "GET_CPU_TIME",
            "GET_ENDIANNESS", "GET_HASH_VALUE", "GET_TIME", "IS_BIT_SET", "IS_CLUSTER_DATABASE", "MAKE_DATA_BLOCK_ADDRESS", "PORT_STRING", "SQLID_TO_SQLHASH"
        ],
        ["DBMS_WORKLOAD_REPOSITORY"] = ["ASH_REPORT_HTML", "ASH_REPORT_TEXT", "AWR_REPORT_HTML", "AWR_REPORT_TEXT", "AWR_SQL_REPORT_HTML", "AWR_SQL_REPORT_TEXT"],
        ["DBMS_XDB"] = ["GETFTPPORT", "GETHTTPPORT"],
        ["DBMS_XDB_CONFIG"] = ["GETFTPPORT", "GETHTTPPORT", "GETHTTPSPORT"],
        ["DBMS_XMLGEN"] = ["CONVERT"],
        ["DBMS_XPLAN"] = ["DISPLAY", "DISPLAY_AWR", "DISPLAY_CURSOR", "DISPLAY_SQLSET", "DISPLAY_SQL_PLAN_BASELINE", "DISPLAY_WORKLOAD_REPOSITORY"],
        // As duas só passam por aqui com o `SYS.` na frente, e fazem o mesmo que sem ele.
        ["STANDARD"] = [],
        ["XMLTYPE"] = [],
        ["UTL_ENCODE"] = [],
        ["UTL_I18N"] = [],
        ["UTL_INADDR"] = ["GET_HOST_ADDRESS", "GET_HOST_NAME"],
        ["UTL_LMS"] = ["FORMAT_MESSAGE"],
        ["UTL_MATCH"] = [],
        ["UTL_RAW"] = [],
        ["UTL_URL"] = []
    };

    /// <summary>O que encerra a lista de tabelas de um `FROM` do Firebird.</summary>
    private static readonly HashSet<string> FirebirdFromEnd = ["WHERE", "GROUP", "HAVING", "ORDER", "PLAN", "UNION", "WINDOW", "ROWS", "OFFSET", "FETCH", "FOR", "WITH", "SELECT"];

    /// <summary>As palavras que as regras procuram, e que podem vir coladas a um número (<see cref="Unglue"/>).</summary>
    private static readonly HashSet<string> GluedWords =
    [
        .. WriteWords, .. LockWords, .. LockLeads, .. SqlServerCommands, .. SqlServerLocks, "INTO", "NEXT", "NEXTVAL", "WITH", "LOCK", "FROM", "JOIN", "SELECT", "WHERE", "PARALLEL", "USING"
    ];

    /// <summary>O tamanho da maior delas: só o fim de um pedaço pode ser uma, por mais longo que ele seja.</summary>
    private static readonly int LongestGluedWord = GluedWords.Max(word => word.Length);

    /// <summary>Por que o comando (sem o `;` que o encerra) não é uma leitura no banco dado, ou nulo quando é.</summary>
    public static string? Refusal(List<Token> tokens, ESqlDialect dialect)
    {
        // A consulta entre parênteses, `(SELECT ...)`: eles não mudam o que ela faz.
        var start = 0;
        while (start < tokens.Count && tokens[start].Is("("))
            start++;

        if (start == tokens.Count || tokens[start].Kind != ETokenKind.Word)
            return Texts.Get("WithoutAReadMessage");

        var first = tokens[start].Upper;
        if (Queries.Contains(first) || (Starts.TryGetValue(dialect, out var starts) && starts.Contains(first)))
            return QueryRefusal(tokens, start, dialect);

        return (first, dialect) switch
        {
            ("SHOW", ESqlDialect.PostgreSql) => null,
            ("EXPLAIN", _) => ExplainRefusal(tokens, start, dialect),
            // No MySQL são o próprio `EXPLAIN`, também com `ANALYZE`, que executa.
            ("DESCRIBE" or "DESC", ESqlDialect.MySql) => ExplainRefusal(tokens, start, dialect),
            ("PRAGMA", ESqlDialect.Sqlite) => PragmaRefusal(tokens, start, SqlitePragmas, SqlitePragmasOfAnObject),
            ("PRAGMA", ESqlDialect.DuckDb) => PragmaRefusal(tokens, start, DuckDbPragmas, DuckDbPragmasOfAnObject),
            ("CHECK", ESqlDialect.ClickHouse) when WordAt(tokens, start + 1) == "TABLE" => QueryRefusal(tokens, start, dialect),
            (_, ESqlDialect.SqlServer) => ProcedureRefusal(tokens, start),
            _ => NotARead(first)
        };
    }

    /// <summary>
    /// No SQL Server, a palavra do comando que vem emendado na consulta sem `;` (`SELECT 1 DROP TABLE t`), ou nulo. `INSERT`, `UPDATE`, `DELETE` e `MERGE` ficam de
    /// fora: quem chama já os procura.
    /// </summary>
    public static string? ChainedCommand(string sql)
    {
        var tokens = Unglue(Lex(sql, ESqlDialect.SqlServer));
        var index = Enumerable.Range(1, Math.Max(0, tokens.Count - 1)).FirstOrDefault(index => IsSqlServerCommand(tokens, index));

        return index == 0 ? null : tokens[index].Upper;
    }

    /// <summary>
    /// Os pedaços com a palavra colada a um número separada dele: vários bancos leem `1DROP`, `0x1FOR` e `1.eDROP` como dois pedaços, e o leitor, como um nome. Só
    /// separa o que as regras procuram, e só depois do que é um número inteiro na forma dele (`2024_update` é um nome).
    /// </summary>
    public static List<Token> Unglue(IEnumerable<Token> tokens)
    {
        var separated = new List<Token>();
        foreach (var token in tokens)
        {
            var at = token.Kind == ETokenKind.Word ? GluedWordAt(token.Upper, afterADot: EndsInNumberDot(separated, separated.Count, token.Start)) : 0;
            if (at > 0)
                separated.Add(token with { Text = token.Text[..at], Upper = token.Upper[..at], End = token.Start + at });

            separated.Add(at == 0 ? token : token with { Text = token.Text[at..], Upper = token.Upper[at..], Start = token.Start + at });
        }

        return separated;
    }

    /// <summary>Se os `count` primeiros pedaços acabam, colados a `end`, no ponto que fecha um número (`1.`, `$.`), e não no que separa as partes de um nome.</summary>
    internal static bool EndsInNumberDot(List<Token> tokens, int count, int end)
        => count > 1 && tokens[count - 1].Is(".") && tokens[count - 1].End == end && tokens[count - 2] is var number && number.End == tokens[count - 1].Start
            && (number.Kind == ETokenKind.Word && !number.Upper.AsSpan().ContainsAnyExceptInRange('0', '9')
                || number.Kind == ETokenKind.Symbol && SqlText.IsCurrencySign(number.Text[0]));

    /// <summary>Onde começa a palavra colada ao número, ou zero quando não há. Depois do ponto de um número, os dígitos podem faltar: `1.eDROP`.</summary>
    private static int GluedWordAt(string word, bool afterADot)
    {
        if (!char.IsAsciiDigit(word[0]) && !(afterADot && word[0] == 'E'))
            return 0;

        for (var at = Math.Max(1, word.Length - LongestGluedWord); at < word.Length; at++)
        {
            if (GluedWords.Contains(word[at..]) && (IsNumber(word.AsSpan(0, at)) || afterADot && word[0] == 'E' && !word.AsSpan(1, at - 1).ContainsAnyExceptInRange('0', '9')))
                return at;
        }

        return 0;
    }

    /// <summary>`12`, `1_000`, `1E5`, `1E` (o SQL Server o aceita), `1D`, `2L` e `0x1F`, também o `0x` sozinho.</summary>
    private static bool IsNumber(ReadOnlySpan<char> text)
    {
        if (text.StartsWith("0X", StringComparison.Ordinal))
            return !text[2..].ContainsAnyExcept("0123456789ABCDEF_");

        if (text[^1] is 'D' or 'F' or 'L' && text.Length > 1)
            text = text[..^1];

        var exponent = text.IndexOf('E');
        var digits = exponent < 0 ? text : text[..exponent];

        return digits.Length > 0 && digits[^1] != '_' && !digits.ContainsAnyExcept("0123456789_") && (exponent < 0 || !text[(exponent + 1)..].ContainsAnyExceptInRange('0', '9'));
    }

    /// <summary>A consulta, a partir da palavra que a começa: o que a faz deixar de ser leitura.</summary>
    private static string? QueryRefusal(List<Token> tokens, int start, ESqlDialect dialect)
    {
        // As palavras, cada uma com a de antes: os símbolos entre as duas não contam.
        var words = Enumerable.Range(start, tokens.Count - start).Where(index => tokens[index].Kind == ETokenKind.Word).ToList();
        var pairs = words.Zip(words.Skip(1), (before, index) => (Index: index, Word: tokens[index].Upper, Previous: tokens[before].Upper)).ToList();

        foreach (var (index, word, previous) in pairs)
        {
            if (LockWords.Contains(word) && LockLeads.Contains(previous))
                return Texts.Get("LockMessage");

            if (WriteWords.Contains(word) && !IsNotTheCommand(tokens, index, dialect))
                return Texts.Get("HasWriteWord", word);

            // O `UNPIVOT ... INTO NAME n VALUE v` do DuckDB dá nome às colunas; o `SELECT ... INTO` ele não tem.
            if (word == "INTO" && !(dialect == ESqlDialect.DuckDb && WordAt(tokens, index + 1) == "NAME"))
                return Texts.Get("IntoMessage");

            if (word == "NEXTVAL" || (word == "VALUE" && previous == "NEXT"))
                return Texts.Get("SequenceMessage");
        }

        if (tokens.Any(token => token.Kind == ETokenKind.Identifier && token.Text.Equals("NEXTVAL", StringComparison.OrdinalIgnoreCase)))
            return Texts.Get("SequenceMessage");

        if (RemoteFunctions.TryGetValue(dialect, out var remote) && Enumerable.Range(start, tokens.Count - start).Select(index => CallOf(tokens, index)).FirstOrDefault(function => function is not null && remote.Contains(function)) is { } called)
            return Texts.Get("RemoteMessage", called);

        if (Enumerable.Range(start, tokens.Count - start).Select(index => BankRoutine(tokens, index, dialect)).FirstOrDefault(name => name is not null) is { } routine)
            return dialect == ESqlDialect.Oracle ? Texts.Get("OraclePackageMessage", routine) : NotARead(routine);

        if (pairs.Select(pair => BankRefusal(tokens, pair.Index, pair.Previous, dialect)).FirstOrDefault(reason => reason is not null) is { } bankReason)
            return bankReason;

        return dialect switch
        {
            // A função de tabela do Db2, com qualquer espaço ou comentário entre as duas partes (o leitor já os pulou). Vem depois das palavras que gravam:
            // `FROM FINAL TABLE (UPDATE ...)` é dito pelo `UPDATE`.
            ESqlDialect.Db2 when tokens.Skip(start).Zip(tokens.Skip(start + 1)).Any(pair => pair.First.IsWord("TABLE") && pair.Second.Is("(")) => Texts.Get("Db2TableFunctionMessage"),
            ESqlDialect.Firebird when CalledProcedure(tokens, start) is { } procedure => Texts.Get("ProcedureMessage", procedure),
            _ => null
        };
    }

    /// <summary>
    /// A rotina que vem com o banco e que grava, ou que não se sabe se só lê, quando é uma que o texto chama aqui; nulo quando não é. No Firebird é o pacote do
    /// medidor: `RDB$PROFILER.START_SESSION(...)` cria as tabelas dele até de dentro da transação só de leitura. No Informix, a `task` e a `admin`, que executam um
    /// comando de administração dado como texto, e a `lotofile`, que grava um arquivo (pela documentação dele).
    /// </summary>
    private static string? BankRoutine(List<Token> tokens, int index, ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.Oracle => OracleRoutine(tokens, index),
            ESqlDialect.Sqlite => PragmaFunction(tokens, index),
            ESqlDialect.Informix when CallOf(tokens, index) is "TASK" or "ADMIN" or "LOTOFILE" => NameAt(tokens, index),
            ESqlDialect.Firebird when NameAt(tokens, index) == "RDB$PROFILER" && index + 1 < tokens.Count && tokens[index + 1].Is(".") => "RDB$PROFILER",
            _ => null
        };

    /// <summary>
    /// A rotina de um pacote do Oracle que não está em <see cref="OracleReads"/>, também entre aspas, sem os parênteses e com o esquema na frente; e a `OLAP_TABLE`, que
    /// executa o comando que recebe como texto. Nulo quando o que começa aqui não é uma.
    /// </summary>
    private static string? OracleRoutine(List<Token> tokens, int index)
    {
        var name = NameAt(tokens, index);
        if (name == "OLAP_TABLE" && CallOf(tokens, index) is not null)
            return name;

        if (name.Length == 0 || index + 2 >= tokens.Count || !tokens[index + 1].Is(".") || NameAt(tokens, index + 2) is not { Length: > 0 } routine)
            return null;

        var packaged = OraclePackagePrefixes.Any(prefix => name.StartsWith(prefix, StringComparison.Ordinal))
            || index > 1 && tokens[index - 1].Is(".") && OracleOwners.Contains(NameAt(tokens, index - 2)) && CallOf(tokens, index + 2) is not null;

        return packaged && !(OracleReads.TryGetValue(name, out var reads) && (reads.Count == 0 || reads.Contains(routine))) ? $"{name}.{routine}" : null;
    }

    /// <summary>
    /// A função de tabela de um `PRAGMA` do SQLite que não está entre os que só leem: `FROM pragma_optimize(65538)` grava como o `PRAGMA optimize(65538)`. O nome dela
    /// pode vir entre aspas, também simples: no lugar de uma tabela o SQLite lê um texto como nome.
    /// </summary>
    private static string? PragmaFunction(List<Token> tokens, int index)
    {
        var name = NameAt(tokens, index);
        if (tokens[index].Kind == ETokenKind.Text && index > 0 && (tokens[index - 1].IsWord("FROM") || tokens[index - 1].IsWord("JOIN") || tokens[index - 1].Is(",") || tokens[index - 1].Is(".") || tokens[index - 1].Is("(")))
            name = tokens[index].Text.Trim('\'').ToUpperInvariant();

        return name.StartsWith(SqlitePragmaFunction, StringComparison.Ordinal) && name[SqlitePragmaFunction.Length..] is var pragma && !SqlitePragmas.Contains(pragma) && !SqlitePragmasOfAnObject.Contains(pragma) ? name : null;
    }

    /// <summary>A palavra que grava, onde ela não é o comando: a função `insert(...)` do MySQL, o `MERGE JOIN` e o `MERGE UNION` do SQL Server e a `merge(...)` do ClickHouse.</summary>
    private static bool IsNotTheCommand(List<Token> tokens, int index, ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.MySql => tokens[index].Upper == "INSERT" && index + 1 < tokens.Count && tokens[index + 1].Is("("),
            ESqlDialect.SqlServer => tokens[index].Upper == "MERGE" && WordAt(tokens, index + 1) is "JOIN" or "UNION",
            // A função que lê várias tabelas como uma só. O ClickHouse não tem o comando.
            ESqlDialect.ClickHouse => tokens[index].Upper == "MERGE" && index + 1 < tokens.Count && tokens[index + 1].Is("("),
            _ => false
        };

    /// <summary>O que só um dos bancos tem. `previous` é a palavra de antes, sem contar os símbolos entre as duas.</summary>
    private static string? BankRefusal(List<Token> tokens, int index, string previous, ESqlDialect dialect)
    {
        var word = tokens[index].Upper;

        return dialect switch
        {
            ESqlDialect.MySql when word == "LOCK" && WordAt(tokens, index + 1) == "IN" => Texts.Get("LockWordMessage", "LOCK IN SHARE MODE"),
            ESqlDialect.MySql when word == "SETVAL" && CallOf(tokens, index) is not null => Texts.Get("SequenceWordMessage", word),
            ESqlDialect.SqlServer when IsSqlServerCommand(tokens, index) => Texts.Get("ChainedMessage", word),
            ESqlDialect.SqlServer when SqlServerLocks.Contains(word) => Texts.Get("LockWordMessage", word),
            ESqlDialect.Oracle when word is "FUNCTION" or "PROCEDURE" && previous == "WITH" => Texts.Get("OracleRoutineMessage", word),
            ESqlDialect.Firebird when word == "LOCK" && previous == "WITH" => Texts.Get("LockWordMessage", "WITH LOCK"),
            ESqlDialect.Firebird when word == "GEN_ID" && CallOf(tokens, index) is not null && !ReadsTheGenerator(tokens, index + 1) => Texts.Get("SequenceWordMessage", word),
            ESqlDialect.ClickHouse when word == "WITH" && previous == "PARALLEL" => NotARead("PARALLEL WITH"),
            ESqlDialect.BigQuery when word is "CREATE" or "EXPORT" && index > 1 && tokens[index - 1].Is(">") && tokens[index - 2].Is("|") => NotARead($"|> {word}"),
            ESqlDialect.Databricks when word == "USING" && index + 1 < tokens.Count && tokens[index + 1].Kind == ETokenKind.Text => Texts.Get("ScriptMessage"),
            _ => null
        };
    }

    private static bool IsSqlServerCommand(List<Token> tokens, int index)
        => tokens[index].Kind == ETokenKind.Word && SqlServerCommands.Contains(tokens[index].Upper) && tokens[index].Upper switch
        {
            "USE" => !tokens[index - 1].Is("(") && !tokens[index - 1].Is(","),
            "CONVERSATION" => tokens[index - 1].IsWord("END"),
            "RENAME" => WordAt(tokens, index + 1) is "OBJECT" or "DATABASE",
            _ => true
        };

    /// <summary>
    /// O `EXPLAIN` de um comando que grava, nos bancos que o recusam na transação só de leitura mesmo sem o executar: numa conexão somente leitura ele nunca chega a
    /// um plano, e a recusa sai daqui, com o motivo. O PostgreSQL e o SQLite o respondem.
    /// </summary>
    public static bool ExplainsAWriteTheBankRefuses(List<Token> tokens, ESqlDialect dialect)
        => dialect is ESqlDialect.MySql or ESqlDialect.DuckDb && (tokens[0].IsWord("EXPLAIN") || dialect == ESqlDialect.MySql && (tokens[0].IsWord("DESCRIBE") || tokens[0].IsWord("DESC")))
            && Enumerable.Range(1, tokens.Count - 1).Any(index => (WriteWords.Contains(tokens[index].Upper) || tokens[index].IsWord("REPLACE")) && CallOf(tokens, index) is null && !LockLeads.Contains(WordAt(tokens, index - 1)));

    /// <summary>O `EXPLAIN` que só planeja. Com `ANALYZE` (também entre as opções, e na grafia britânica) ele executa o comando.</summary>
    private static string? ExplainRefusal(List<Token> tokens, int start, ESqlDialect dialect)
    {
        if (dialect is not (ESqlDialect.PostgreSql or ESqlDialect.MySql or ESqlDialect.Sqlite or ESqlDialect.DuckDb or ESqlDialect.ClickHouse or ESqlDialect.Databricks))
            return dialect switch
            {
                ESqlDialect.Db2 => Texts.Get("Db2ExplainMessage"),
                ESqlDialect.Oracle => Texts.Get("OracleExplainMessage"),
                _ => NotARead("EXPLAIN")
            };

        if (tokens.Any(token => token.IsWord("ANALYZE") || token.IsWord("ANALYSE")))
            return Texts.Get("ExplainAnalyzeMessage");

        // Sem `ANALYZE` não executa o comando, nem o de um `DELETE`.
        if (dialect is ESqlDialect.PostgreSql or ESqlDialect.MySql)
            return null;

        var at = start + 1;
        if (dialect == ESqlDialect.ClickHouse)
        {
            // Entre o `EXPLAIN` e a consulta há o tipo (`AST`, `QUERY TREE`) e as opções (`indexes = 1`).
            while (at < tokens.Count && !(tokens[at].IsWord("SELECT") || tokens[at].IsWord("WITH") || tokens[at].IsWord("FROM")))
                at++;

            return at == tokens.Count ? NotARead($"EXPLAIN {WordAt(tokens, start + 1)}".TrimEnd()) : QueryRefusal(tokens, start, dialect);
        }

        if (dialect == ESqlDialect.Sqlite && WordAt(tokens, at) == "QUERY" && WordAt(tokens, at + 1) == "PLAN")
            at += 2;
        else if (dialect == ESqlDialect.DuckDb && at < tokens.Count && tokens[at].Is("("))
            at = tokens.FindIndex(at, token => token.Is(")")) is var close and >= 0 ? close + 1 : tokens.Count;
        else if (dialect == ESqlDialect.Databricks && DatabricksExplainModes.Contains(WordAt(tokens, at)))
            at++;

        while (at < tokens.Count && tokens[at].Is("("))
            at++;

        var explained = WordAt(tokens, at);
        if (dialect == ESqlDialect.Databricks)
            return Queries.Contains(explained) || explained is "FROM" or "TABLE" ? QueryRefusal(tokens, at, dialect) : NotARead($"EXPLAIN {explained}".TrimEnd());

        return Explained.Contains(explained) ? null : NotARead($"EXPLAIN {explained}".TrimEnd());
    }

    /// <summary>`PRAGMA [banco.]nome`, com `(objeto)` só nos que o aceitam. O argumento é um pedaço só, sem aspa nem barra dentro.</summary>
    private static string? PragmaRefusal(List<Token> tokens, int start, HashSet<string> plain, HashSet<string> ofAnObject)
    {
        var at = start + 1;
        if (at + 2 < tokens.Count && tokens[at + 1].Is("."))
            at += 2;

        var name = WordAt(tokens, at);
        var rest = tokens.Count - at - 1;
        var reads = rest == 0 ? plain.Contains(name) || ofAnObject.Contains(name) : rest == 3 && ofAnObject.Contains(name) && tokens[at + 1].Is("(") && IsPlainArgument(tokens[at + 2]) && tokens[at + 3].Is(")");

        return reads ? null : NotARead($"PRAGMA {name}".TrimEnd());
    }

    private static bool IsPlainArgument(Token token)
        => token.Kind switch
        {
            ETokenKind.Word => true,
            ETokenKind.Text => token.Text.Length > 1 && token.Text[0] == '\'' && !token.Text.AsSpan(1, token.Text.Length - 2).ContainsAny('\'', '\\'),
            ETokenKind.Identifier => !token.Text.AsSpan().ContainsAny('\'', '"', '\\'),
            _ => false
        };

    /// <summary>
    /// `[EXEC] [sys.]sp_help ['argumento', ...]`: só as rotinas da lista, e só com argumentos escritos no comando, porque uma palavra solta depois delas já é outro
    /// comando (`sp_who CHECKPOINT`). A do próprio banco de dados (`dbo.sp_help`) é do usuário, e não a do servidor. A `sp_spaceused` só com o nome do objeto: o
    /// `@updateusage` dela acerta as contagens guardadas no catálogo.
    /// </summary>
    private static string? ProcedureRefusal(List<Token> tokens, int start)
    {
        var at = tokens[start].Upper is "EXEC" or "EXECUTE" ? start + 1 : start;
        if (WordAt(tokens, at) == "SYS" && at + 1 < tokens.Count && tokens[at + 1].Is("."))
            at += 2;

        if (start > 0 || !SqlServerProcedures.Contains(WordAt(tokens, at)))
            return NotARead(tokens[start].Upper);

        var procedure = tokens[at++].Upper;
        for (var arguments = 1; at < tokens.Count; arguments++)
        {
            // `@nome = valor`.
            var name = string.Empty;
            if (at + 2 < tokens.Count && tokens[at].Is("@") && tokens[at + 1].Kind == ETokenKind.Word && tokens[at + 2].Is("="))
            {
                name = tokens[at + 1].Upper;
                at += 3;
            }

            if (procedure == "SP_SPACEUSED" && (arguments > 1 || name is not ("" or "OBJNAME")))
                return Texts.Get("SpaceUsedMessage");

            var valued = at < tokens.Count && (tokens[at].Kind is ETokenKind.Text or ETokenKind.Identifier || (tokens[at].Kind == ETokenKind.Word && IsNumber(tokens[at].Upper)) || tokens[at].IsWord("NULL"));
            if (!valued || (++at < tokens.Count && !(tokens[at].Is(",") && ++at < tokens.Count)))
                return Texts.Get("ProcedureArgumentMessage", procedure);
        }

        return null;
    }

    /// <summary>O `GEN_ID(gerador, 0)`, que lê o valor sem o avançar; `open` é o parêntese dele.</summary>
    private static bool ReadsTheGenerator(List<Token> tokens, int open)
        => tokens.FindIndex(open, token => token.Is(",") || token.Is(")")) is var comma and > 0 && tokens[comma].Is(",") && comma + 2 < tokens.Count && tokens[comma + 1].IsWord("0") && tokens[comma + 2].Is(")");

    /// <summary>
    /// No Firebird, o nome seguido de parêntese onde vai uma tabela, no `FROM` e no `JOIN` de qualquer consulta do comando: é um procedimento, que pode gravar sem que o
    /// texto mostre. O que não tem argumentos (`FROM grava`) o texto não distingue de uma tabela. O `FROM` de dentro de uma função (`EXTRACT(YEAR FROM d)`) e o do
    /// `IS DISTINCT FROM` não são o da consulta.
    /// </summary>
    private static string? CalledProcedure(List<Token> tokens, int start)
    {
        // Um nível por parêntese aberto: se há um `SELECT` nele, se está na lista de tabelas e se o próximo nome é o de uma tabela.
        var levels = new Stack<(bool Query, bool From, bool Table)>([(false, false, false)]);

        for (var index = start; index < tokens.Count; index++)
        {
            var token = tokens[index];
            var (query, from, table) = levels.Pop();

            if (token.Is("("))
            {
                // O que abre no lugar de uma tabela é uma subconsulta ou uma junção entre parênteses.
                levels.Push((query, from, false));
                levels.Push((false, table, table));
                continue;
            }

            if (token.Is(")") && levels.Count > 0)
                continue;

            if (token.Kind == ETokenKind.Word && FirebirdFromEnd.Contains(token.Upper))
                levels.Push((query || token.Upper == "SELECT", false, false));
            else if (token.IsWord("FROM") && query && !(index > 0 && tokens[index - 1].IsWord("DISTINCT")))
                levels.Push((query, true, true));
            else if (from && (token.IsWord("JOIN") || token.Is(",")))
                levels.Push((query, from, true));
            else if (table && token.Kind is ETokenKind.Word or ETokenKind.Identifier && !token.IsWord("LATERAL"))
            {
                while (index + 2 < tokens.Count && tokens[index + 1].Is("."))
                    index += 2;

                if (index + 1 < tokens.Count && tokens[index + 1].Is("("))
                    return tokens[index].Text;

                levels.Push((query, from, false));
            }
            else
                levels.Push((query, from, table));
        }

        return null;
    }

    /// <summary>O nome, em maiúsculas e também entre aspas, da função que é chamada aqui; nulo quando não há parêntese depois.</summary>
    private static string? CallOf(List<Token> tokens, int index)
        => tokens[index].Kind is ETokenKind.Word or ETokenKind.Identifier && index + 1 < tokens.Count && tokens[index + 1].Is("(") ? tokens[index].Text.ToUpperInvariant() : null;

    /// <summary>O nome desta posição, em maiúsculas e também entre aspas; vazio quando não há, ou quando é outra coisa.</summary>
    private static string NameAt(List<Token> tokens, int index)
        => tokens[index].Kind is ETokenKind.Word or ETokenKind.Identifier ? tokens[index].Text.ToUpperInvariant() : string.Empty;

    /// <summary>A palavra desta posição, em maiúsculas; vazio quando não há, ou quando é outra coisa.</summary>
    private static string WordAt(List<Token> tokens, int index)
        => index < tokens.Count && tokens[index].Kind == ETokenKind.Word ? tokens[index].Upper : string.Empty;

    private static string NotARead(string command)
        => Texts.Get("NotARead", command);
}
