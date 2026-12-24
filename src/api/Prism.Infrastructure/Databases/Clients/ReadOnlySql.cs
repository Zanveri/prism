using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Globalization;
using System.Resources;
using static Prism.Infrastructure.Databases.Clients.EditableSql;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-PROT-005: o que é leitura numa conexão somente leitura (RN-PROT-002) e numa consulta de verificação (RN-VERIF-001), pelo texto, sem ir ao banco.
/// O texto é lido com as aspas, os nomes, os comentários e as outras formas de texto de cada banco (<see cref="SqlLexis"/>), e cada comando separado por `;` tem de
/// ser uma leitura pela lista do banco (<see cref="ReadOnlyRules"/>).
///
/// Na dúvida não é leitura: uma coluna chamada `update` sem aspas é recusada, e também o texto, o nome ou o comentário que não fecha. Quando o banco pode ler o
/// mesmo texto de mais de um jeito, conforme a sessão, a versão ou o driver (<see cref="SqlLexis.ReadingsOf"/>), basta uma das leituras ver o que não é leitura.
/// Conta também o texto como a conexão o envia (<see cref="SqlText.Sent"/>), que nem sempre é o que foi escrito.
/// Quem afrouxar isto abre a porta da conexão somente leitura nos bancos em que só o texto a guarda (Db2, Informix, SQL Server, Oracle, BigQuery e Databricks); nos
/// outros o banco também recusa, com o que cada um deixa passar.
///
/// Pública, como o `VaultFileName.IsAllowed`: os validators da Application a reaproveitam para a consulta de verificação, e o registro de sessões a aplica
/// antes de qualquer comando de uma conexão somente leitura.
/// </summary>
public static class ReadOnlySql
{
    /// <summary>Os textos, no idioma do pedido: <c>ReadOnlySql.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(ReadOnlySql));

    /// <summary>RN-PROT-002: a recusa das rotas da edição de registros numa conexão somente leitura.</summary>
    public static string EditsRefusal => Texts.Get(nameof(EditsRefusal));

    /// <summary>RN-EDIT-002: o motivo do resultado inteiro só leitura de uma conexão somente leitura, que a grade mostra.</summary>
    public static string ResultReason => Texts.Get(nameof(ResultReason));

    /// <summary>
    /// RN-PROT-002: por que o comando não é uma leitura no banco dado, ou nulo quando é. O texto sem comando nenhum (só comentários, só `;`) não é
    /// recusado: quem responde é o banco.
    /// </summary>
    public static string? Refusal(string sql, EDatabaseEngine engine)
        => Refusal(sql, FindDialect(engine));

    /// <summary>RN-VERIF-001: por que a consulta de verificação não é uma leitura só (um comando só, e leitura), ou nula quando é.</summary>
    public static string? VerificationRefusal(string sql, EDatabaseEngine engine)
        => Refusal(sql, FindDialect(engine), singleStatement: true);

    /// <summary>RN-PROT-002: a recusa de `CONNECTION_READ_ONLY`, com o motivo da <see cref="Refusal(string, EDatabaseEngine)"/>.</summary>
    public static string Message(string reason)
        => Texts.Get("RefusalMessage", reason);

    /// <summary>
    /// RN-EXPORT-002: por que o comando não se exporta, ou nulo quando se exporta. Exportar executa o comando de novo, numa conexão à parte, e só vale para
    /// uma leitura só, pela mesma lista do somente leitura: é o que diz o `read` da página do resultado e o que o começo da exportação confere de novo.
    /// </summary>
    public static string? ExportRefusal(string sql, EDatabaseEngine engine)
        => Refusal(sql, FindDialect(engine), singleStatement: true);

    /// <summary>
    /// RN-EXPORT-016: o texto tem mais de um comando, separados por `;` fora de aspas e de comentário, em qualquer das leituras dele
    /// (<see cref="SqlLexis.ReadingsOf"/>). Os `;` soltos nas pontas não contam. É a recusa `MULTIPLE_STATEMENTS_NOT_SUPPORTED`, que vem antes da de leitura.
    /// </summary>
    public static bool HasSeveralStatements(string sql, EDatabaseEngine engine)
    {
        var dialect = DialectOf(engine);

        return SqlLexis.ReadingsOf(sql, dialect).Select((reading, index) => StatementsOf(TokensOf(sql, reading, dialect, other: index > 0))).Any(statements => statements.Count > 1);
    }

    /// <param name="dialect">Nulo quando o Prism não conhece as regras do banco: aí nada passa.</param>
    internal static string? Refusal(string sql, ESqlDialect? dialect, bool singleStatement = false)
    {
        if (dialect is not { } known)
            return Texts.Get("UnknownEngineMessage");

        return RefusalOf(sql, known, singleStatement) ?? (SqlText.Sent(sql, known) is var sent && sent != sql ? RefusalOf(sent, known, singleStatement) : null);
    }

    /// <summary>A recusa de um texto só, em todas as leituras dele.</summary>
    private static string? RefusalOf(string sql, ESqlDialect dialect, bool singleStatement)
    {
        if (UnreadableReason(sql, dialect) is { } unreadable)
            return unreadable;

        var readings = SqlLexis.ReadingsOf(sql, dialect);
        if (readings.Any(reading => SqlText.Spans(sql, reading).Any(span => span.Executable)))
            return Texts.Get("ExecutableCommentMessage");

        return readings.Select((reading, index) => Read(sql, reading, dialect, other: index > 0, singleStatement)).FirstOrDefault(reason => reason is not null);
    }

    /// <summary>Por que não dá para saber, pelo texto, o que o banco vai executar, ou nulo quando dá.</summary>
    internal static string? UnreadableReason(string sql, ESqlDialect dialect)
    {
        // O caractere nulo acaba o texto em alguns bancos, e o que vem depois dele em outros é comando.
        if (sql.Contains('\0') || HasOddCharacter(sql, dialect))
            return Texts.Get("OddCharacterMessage");

        return SqlText.Spans(sql, SqlLexis.Of(dialect)).Any(span => !span.Closed) ? Texts.Get("UnclosedMessage") : null;
    }

    /// <summary>
    /// Os pedaços do texto numa das leituras dele. Numa que não é a da tabela (`other`), o comando que fica com um texto ou um nome aberto é descartado: quem lesse
    /// assim o recusaria por erro de sintaxe, sem o executar. O comentário aberto não, porque há banco que o aceita, nem o que o driver da IBM envia dividido.
    /// </summary>
    internal static List<Token> TokensOf(string sql, SqlLexis lexis, ESqlDialect dialect, bool other)
    {
        var tokens = ReadOnlyRules.Unglue(Lex(sql, lexis));
        if (other && dialect != ESqlDialect.Db2 && SqlText.Spans(sql, lexis).LastOrDefault() is { Kind: ESqlSpan.Text or ESqlSpan.Name, Closed: false })
            tokens.RemoveRange(tokens.FindLastIndex(token => token.Is(";")) + 1, tokens.Count - tokens.FindLastIndex(token => token.Is(";")) - 1);

        return tokens;
    }

    internal static ESqlDialect DialectOf(EDatabaseEngine engine)
        => FindDialect(engine) ?? throw new NotSupportedException($"{engine}");

    /// <summary>Um dialeto por banco, sem caso padrão: um banco novo sem regra não cai nas de outro.</summary>
    private static ESqlDialect? FindDialect(EDatabaseEngine engine)
        => engine switch
        {
            EDatabaseEngine.PostgreSql => ESqlDialect.PostgreSql,
            EDatabaseEngine.Db2 => ESqlDialect.Db2,
            EDatabaseEngine.Informix => ESqlDialect.Informix,
            EDatabaseEngine.Sqlite => ESqlDialect.Sqlite,
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => ESqlDialect.MySql,
            EDatabaseEngine.SqlServer => ESqlDialect.SqlServer,
            EDatabaseEngine.Oracle => ESqlDialect.Oracle,
            EDatabaseEngine.Firebird => ESqlDialect.Firebird,
            EDatabaseEngine.DuckDb => ESqlDialect.DuckDb,
            EDatabaseEngine.ClickHouse => ESqlDialect.ClickHouse,
            EDatabaseEngine.BigQuery => ESqlDialect.BigQuery,
            EDatabaseEngine.Databricks => ESqlDialect.Databricks,
            _ => null
        };

    /// <summary>A recusa numa das leituras do texto.</summary>
    private static string? Read(string sql, SqlLexis lexis, ESqlDialect dialect, bool other, bool singleStatement)
    {
        var statements = StatementsOf(TokensOf(sql, lexis, dialect, other));
        if (singleStatement && statements.Count > 1)
            return Texts.Get("SeveralStatementsMessage");

        return statements.Select(statement => ReadOnlyRules.Refusal(statement, dialect) ?? (ReadOnlyRules.ExplainsAWriteTheBankRefuses(statement, dialect) ? Texts.Get("ExplainWriteMessage") : null)).FirstOrDefault(reason => reason is not null);
    }

    /// <summary>
    /// Um espaço que não é o comum, um caractere invisível ou uma aspa curva, fora de texto, de nome e de comentário: uns bancos separam as palavras ali, e outros o
    /// leem como parte do nome. O PostgreSQL, o Db2 e o Informix leem todo caractere fora do ASCII como letra, que é também como o Prism lê.
    /// </summary>
    private static bool HasOddCharacter(string sql, ESqlDialect dialect)
    {
        if (dialect is ESqlDialect.PostgreSql or ESqlDialect.Db2 or ESqlDialect.Informix)
            return false;

        var at = 0;
        foreach (var span in SqlText.Spans(sql, SqlLexis.Of(dialect)))
        {
            if (sql.AsSpan(at, span.Start - at).ContainsOdd(dialect))
                return true;

            at = span.End;
        }

        return sql.AsSpan(at).ContainsOdd(dialect);
    }

    private static bool ContainsOdd(this ReadOnlySpan<char> code, ESqlDialect dialect)
    {
        foreach (var character in code)
        {
            if (character is >= '\u2018' and <= '\u201f' || IsOddSpace(character) || (dialect == ESqlDialect.Oracle && character > '~' && !IsPlainLetter(character)))
                return true;
        }

        return false;
    }

    /// <summary>
    /// Uma letra, com ou sem acento, que o Oracle só pode ler como parte de um nome. A pontuação de largura inteira ele lê como a comum (`s．NEXTVAL` é `s.NEXTVAL`), e o
    /// `ı` e o `ſ`, sem aspas, viram o `I` e o `S` do nome.
    /// </summary>
    private static bool IsPlainLetter(char character)
        => character is not ('\u0131' or '\u017f') && (char.IsLetter(character) || char.GetUnicodeCategory(character) is UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark);

    /// <summary>Um espaço que não é o comum ou um caractere invisível.</summary>
    private static bool IsOddSpace(char character)
        => character is (> '~' or < ' ') and not ('\t' or '\n' or '\v' or '\f' or '\r')
            && (char.IsWhiteSpace(character) || char.GetUnicodeCategory(character) is UnicodeCategory.Format or UnicodeCategory.Control);

    /// <summary>
    /// O texto com o espaço comum no lugar de cada um dos incomuns, nas mesmas posições (no Oracle, também com a pontuação comum no lugar da de largura inteira), ou
    /// nulo quando não há nenhum. É para os bancos em que ele separa as palavras
    /// (provado com `DROP`, o espaço e `TABLE t`, menos no BigQuery, que fica por segurança); nos outros ele é parte do nome.
    /// </summary>
    internal static string? WithPlainSpaces(string sql, ESqlDialect dialect)
        => dialect is ESqlDialect.SqlServer or ESqlDialect.Oracle or ESqlDialect.DuckDb or ESqlDialect.ClickHouse or ESqlDialect.BigQuery or ESqlDialect.Databricks && HasOddCharacter(sql, dialect) ? string.Create(sql.Length, sql, (plain, original) =>
        {
            for (var index = 0; index < plain.Length; index++)
                plain[index] = IsOddSpace(original[index]) ? ' ' : dialect == ESqlDialect.Oracle ? OracleReadsAs(original[index]) : original[index];
        }) : null;

    /// <summary>O caractere que o Oracle lê no lugar deste: medido, um a um, fora de texto e de nome entre aspas.</summary>
    private static char OracleReadsAs(char character)
        => character switch
        {
            '\uff08' or '\uff09' or '\uff0a' or '\uff0b' or '\uff0c' or '\uff0d' or '\uff0e' or '\uff0f' or '\uff1b' or '\uff1c' or '\uff1d' or '\uff1e' => (char)(character - 0xfee0),
            '\u0131' => 'I',
            '\u017f' => 'S',
            _ => character
        };

    /// <summary>Os comandos do texto, divididos nos `;` do nível de código, sem os vazios.</summary>
    private static List<List<Token>> StatementsOf(IEnumerable<Token> tokens)
    {
        var statements = new List<List<Token>> { new() };
        foreach (var token in tokens)
        {
            if (token.Is(";"))
                statements.Add([]);
            else
                statements[^1].Add(token);
        }

        statements.RemoveAll(statement => statement.Count == 0);

        return statements;
    }
}
