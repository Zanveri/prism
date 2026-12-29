using System.Globalization;
using System.Text;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// O texto de um comando SQL, lido como o banco o leria: sem os espaços, os comentários e os `;` soltos. É o que basta para recusar
/// controle de transação (RN-SQL-003) e o envio com mais de um comando (RN-SQL-001), e para saber se vale tentar o comando como
/// leitura (RN-SQL-013). O comando em si nunca é alterado nem dividido; só no Db2 e no Informix os `;` soltos em volta dele ficam de
/// fora do que é enviado (<see cref="Statement"/>), e no texto entre aspas duplas as aspas são trocadas (<see cref="Sent"/>). No Db2 o envio com mais de um comando e a leitura são conferidos também como
/// o driver da IBM lê o texto: é ele quem divide o envio, e não encerra o comentário de bloco onde o banco encerra.
/// </summary>
internal static class SqlText
{
    private static readonly HashSet<string> ValuePredecessorWords =
    [
        "LIKE",
        "ILIKE",
        "SIMILAR",
        "ESCAPE",
        "BETWEEN",
        "THEN",
        "ELSE",
        "WHEN",
        "RETURN",
        "DEFAULT",
        "CASE"
    ];

    /// <summary>
    /// Converte textos entre aspas duplas (<c>"..."</c>) escritos em posição de valor ou parâmetro (comparações, <c>LIKE</c>,
    /// <c>BETWEEN</c>, <c>IN (...)</c>, <c>VALUES (...)</c>) em constantes de texto entre aspas simples
    /// (<c>'...'</c>), preservando identificadores qualificados (<c>"esquema"."tabela"</c>, <c>tabela."coluna"</c>) e nomes de tabelas
    /// ou colunas nas cláusulas da consulta. O texto já convertido volta como está: converter de novo não muda nada.
    ///
    /// No MySQL e no MariaDB não há o que converter: o <c>"..."</c> já é um texto deles, com a barra invertida como escape, e trocar as aspas mudaria onde ele acaba.
    /// </summary>
    public static string RewriteDoubleQuotedLiterals(string sql, ESqlDialect dialect)
    {
        if (string.IsNullOrEmpty(sql) || dialect == ESqlDialect.MySql || !sql.Contains('"', StringComparison.Ordinal))
            return sql;

        var lexis = SqlLexis.Of(dialect);
        var tokens = EditableSql.Lex(sql, lexis).ToList();
        if (tokens.Count == 0)
            return sql;

        StringBuilder? builder = null;
        var lastCopied = 0;

        for (var index = 0; index < tokens.Count; index++)
        {
            var token = tokens[index];
            if (!IsDoubleQuotedLiteralToken(sql, tokens, index) || !SpanAt(sql, token.Start, lexis).Closed)
                continue;

            builder ??= new StringBuilder(sql.Length + 8);
            builder.Append(sql, lastCopied, token.Start - lastCopied);
            AppendAsText(builder, sql.AsSpan(token.Start + 1, token.End - token.Start - 2), lexis.BackslashInDouble);
            lastCopied = token.End;
        }

        if (builder is null)
            return sql;

        builder.Append(sql, lastCopied, sql.Length - lastCopied);
        return builder.ToString();
    }

    /// <summary>
    /// O que está entre as aspas duplas, como um texto entre aspas simples de mesmo valor: a aspa dupla dobrada é uma só, e a simples se dobra. Onde a barra
    /// invertida escapa, o caractere depois dela segue com ela, porque no texto novo ela escapa também: o `\'` já é uma aspa do texto, e não o fim dele.
    /// </summary>
    private static void AppendAsText(StringBuilder builder, ReadOnlySpan<char> content, bool backslashEscapes)
    {
        builder.Append('\'');
        for (var index = 0; index < content.Length; index++)
        {
            if (backslashEscapes && content[index] == '\\' && index + 1 < content.Length)
                builder.Append(content[index++]);
            else if (content[index] == '\'')
                builder.Append('\'');
            else if (content[index] == '"')
                index++;

            builder.Append(content[index]);
        }

        builder.Append('\'');
    }

    /// <summary>
    /// O texto como a conexão o envia ao banco, numa função só: sem os `;` soltos em volta (<see cref="Statement"/>) e com o texto entre aspas duplas entre aspas
    /// simples (<see cref="RewriteDoubleQuotedLiterals"/>). O PostgreSQL aceita os `;` soltos, e os recebe. É também este que a recusa do somente leitura confere
    /// (<see cref="ReadOnlySql"/>): o que se envia nunca é um texto que ela não leu.
    /// </summary>
    public static string Sent(string sql, ESqlDialect dialect)
        => RewriteDoubleQuotedLiterals(Statement(sql, dialect), dialect);

    private static bool IsDoubleQuotedLiteralToken(string sql, List<EditableSql.Token> tokens, int index)
    {
        var token = tokens[index];
        if (token.Kind != EditableSql.ETokenKind.Identifier || token.End - token.Start < 2 || sql[token.Start] != '"' || sql[token.End - 1] != '"')
            return false;

        if ((index > 0 && tokens[index - 1].Is(".")) || (index + 1 < tokens.Count && tokens[index + 1].Is(".")))
            return false;

        if (index == 0)
            return false;

        var prev = tokens[index - 1];

        if (prev.Kind == EditableSql.ETokenKind.Symbol && prev.Text is "=" or "<" or ">" or "!" or "|" or "^" or "~")
            return true;

        if (prev.Kind == EditableSql.ETokenKind.Word)
        {
            if (ValuePredecessorWords.Contains(prev.Upper))
                return true;

            if (prev.Upper == "FROM" && index >= 2 && tokens[index - 2].IsWord("DISTINCT"))
                return true;

            if (prev.Upper == "AND" && IsBetweenAnd(tokens, index - 1))
                return true;
        }

        if (prev.Is("(") || prev.Is(","))
            return IsValueParenthesisItem(tokens, index);

        return false;
    }

    private static bool IsBetweenAnd(List<EditableSql.Token> tokens, int andIndex)
    {
        var depth = 0;
        for (var index = andIndex - 1; index >= 0; index--)
        {
            var token = tokens[index];
            if (token.Is(")"))
                depth++;
            else if (token.Is("("))
            {
                if (--depth < 0)
                    return false;
            }
            else if (depth == 0 && token.Kind == EditableSql.ETokenKind.Word)
            {
                if (token.Upper == "BETWEEN")
                    return true;

                if (token.Upper is "AND" or "OR" or "WHERE" or "ON" or "HAVING" or "WHEN" or "THEN" or "ELSE" or "CASE" or "SELECT" or "FROM" or "JOIN" or "SET")
                    return false;
            }
            else if (depth == 0 && token.Is(";"))
                return false;
        }

        return false;
    }

    private static bool IsValueParenthesisItem(List<EditableSql.Token> tokens, int itemIndex)
    {
        var depth = 0;
        var openParen = -1;

        for (var index = itemIndex - 1; index >= 0; index--)
        {
            if (tokens[index].Is(")"))
                depth++;
            else if (tokens[index].Is("("))
            {
                if (depth == 0)
                {
                    openParen = index;
                    break;
                }

                depth--;
            }
        }

        if (openParen <= 0)
            return false;

        var beforeParen = tokens[openParen - 1];
        return beforeParen.IsWord("IN") || IsValuesTupleParen(tokens, openParen);
    }

    private static bool IsValuesTupleParen(List<EditableSql.Token> tokens, int openParen)
    {
        var cursor = openParen;
        while (cursor > 0)
        {
            var prev = tokens[cursor - 1];
            if (prev.IsWord("VALUES"))
                return true;

            if (!prev.Is(",") || cursor < 2 || !tokens[cursor - 2].Is(")"))
                return false;

            var depth = 0;
            var previousOpen = -1;
            for (var index = cursor - 2; index >= 0; index--)
            {
                if (tokens[index].Is(")"))
                    depth++;
                else if (tokens[index].Is("("))
                {
                    if (--depth == 0)
                    {
                        previousOpen = index;
                        break;
                    }
                }
            }

            if (previousOpen <= 0)
                return false;

            cursor = previousOpen;
        }

        return false;
    }

    /// <summary>
    /// RN-SQL-003: `BEGIN`, `START TRANSACTION`, `COMMIT`, `END`, `ROLLBACK`, `ABORT`, `SAVEPOINT`, `RELEASE` e `PREPARE TRANSACTION` como
    /// primeira palavra do comando. `START` pede `TRANSACTION` depois. `PREPARE TRANSACTION` só é a confirmação em duas fases quando o
    /// que vem depois é o identificador dela, uma constante de texto: `PREPARE transaction AS SELECT 1` prepara uma consulta chamada
    /// `transaction`.
    /// </summary>
    public static bool IsTransactionControl(string sql)
        => IsTransactionControl(sql, ESqlDialect.PostgreSql);

    /// <summary>
    /// A mesma recusa, como cada banco escreve o comando. O que muda é o que vem antes da primeira palavra (o Informix também pula
    /// comentário entre chaves) e, no Db2, duas formas que não são controle de transação: `BEGIN` seguido de mais alguma coisa é um
    /// bloco composto (`BEGIN ATOMIC ... END`), que o banco executa e confirma inteiro, e `RELEASE` sem `SAVEPOINT` solta uma conexão,
    /// e não um ponto de salvamento.
    /// </summary>
    public static bool IsTransactionControl(string sql, ESqlDialect dialect)
    {
        var (first, second, next) = Scan(sql, dialect);

        if (first == "BEGIN" && (StartsABlock(second, dialect) || dialect == ESqlDialect.SqlServer && !IsOnlyTheSqlServerBegin(sql)))
            return false;

        if (first == "RELEASE" && dialect.UsesDb2Rules() && dialect != ESqlDialect.Sqlite && second is not ("SAVEPOINT" or "TO"))
            return false;

        return first is "BEGIN" or "COMMIT" or "END" or "ROLLBACK" or "ABORT" or "SAVEPOINT" or "RELEASE"
            || (first == "START" && second == "TRANSACTION")
            || (first == "PREPARE" && second == "TRANSACTION" && IsTextConstantAt(sql, next));
    }

    /// <summary>
    /// O `BEGIN` seguido desta palavra começa um bloco composto, e não uma transação? Só no banco que tem bloco (<see cref="SqlDialectExtensions.HasBlocks"/>):
    /// o `BEGIN IMMEDIATE` do SQLite abre uma transação. O SQL Server escreve a dele também como `BEGIN TRAN`.
    /// </summary>
    private static bool StartsABlock(string second, ESqlDialect dialect)
        => dialect.HasBlocks() && second is not ("" or "WORK" or "TRANSACTION") && !(dialect == ESqlDialect.SqlServer && second is "TRAN" or "DISTRIBUTED");

    /// <summary>
    /// O texto do SQL Server que começa por `BEGIN` é só a abertura da transação (`BEGIN [DISTRIBUTED] TRAN [nome] [WITH MARK 'x']`)? Quando continua, é um
    /// lote (`BEGIN TRAN UPDATE ... COMMIT`, com ou sem `;` entre os comandos): ele vai inteiro ao banco.
    /// </summary>
    private static bool IsOnlyTheSqlServerBegin(string sql)
    {
        // `@nome` são dois pedaços, e o `;` do fim não conta.
        var tokens = Tokens(sql, ESqlDialect.SqlServer).Select(token => token.Token).SkipWhile(token => token == ";").ToList();
        while (tokens.Count > 0 && tokens[^1] == ";")
            tokens.RemoveAt(tokens.Count - 1);

        var rest = tokens.Skip(1).SkipWhile(token => token == "DISTRIBUTED").Skip(1).Where(token => token != "@").Take(5).ToList();

        return rest switch
        {
            [] => true,
            [var name] => name is not ("BREAK" or "CHECKPOINT" or "COMMIT" or "CONTINUE" or "RECONFIGURE" or "RETURN" or "REVERT" or "ROLLBACK" or "SHUTDOWN"),
            [_, "WITH", "MARK"] or [_, "WITH", "MARK", "'"] => true,
            _ => false
        };
    }

    /// <summary>Os pedaços do primeiro comando do texto, até o `;` que o separa do seguinte.</summary>
    private static IEnumerable<string> FirstStatement(string sql, ESqlDialect dialect)
        => Tokens(sql, dialect).Select(token => token.Token).SkipWhile(token => token == ";").TakeWhile(token => token != ";");

    /// <summary>O que cada banco aceita entre o `BEGIN` (ou o `START`) e o fim do comando que só abre a transação.</summary>
    private static readonly HashSet<string> BeginOptions =
    [
        "WORK", "TRANSACTION", "ISOLATION", "LEVEL", "SERIALIZABLE", "REPEATABLE", "READ", "COMMITTED", "UNCOMMITTED", "ONLY", "WRITE", "NOT", "DEFERRABLE", ",", "WITH", "CONSISTENT",
        "SNAPSHOT", "DEFERRED", "IMMEDIATE", "EXCLUSIVE", "WITHOUT", "REPLICATION"
    ];

    /// <summary>
    /// RN-TX-004: o que o controle de transação digitado faz no Commit manual, na forma de cada banco. `COMMIT` e `ROLLBACK` (com `WORK` ou
    /// `TRANSACTION`, e no PostgreSQL também `END` e `ABORT`) são os botões; os pontos de salvamento vão ao banco, dentro da transação; o `BEGIN`
    /// não, porque o Prism já abre a transação no primeiro comando; e a confirmação em duas fases e o `AND CHAIN` nunca valem. O que vem depois
    /// da forma conhecida (`COMMIT COMMENT 'x'`, do Informix) também não vale: o Prism não sabe o que o banco faria com a transação. Nem o que vem depois do
    /// `BEGIN` sem ser uma opção dele: como o Prism abre a transação sem enviar o texto, o `INSERT` de `BEGIN INSERT ...` se perderia sem aviso.
    /// </summary>
    public static ETransactionControl TransactionControlOf(string sql, ESqlDialect dialect)
    {
        if (!IsTransactionControl(sql, dialect))
            return ETransactionControl.None;

        var words = Tokens(sql, dialect).Select(token => token.Token).Where(token => token != ";").Take(4).ToList();
        var verb = words[0];
        if (verb is "BEGIN" or "START")
            return dialect == ESqlDialect.SqlServer && verb == "BEGIN" || FirstStatement(sql, dialect).Skip(1).All(BeginOptions.Contains) ? ETransactionControl.Begin : ETransactionControl.Never;

        if (verb is "SAVEPOINT" or "RELEASE")
            return ETransactionControl.Savepoint;

        if (verb is not ("COMMIT" or "END" or "ROLLBACK" or "ABORT"))
            return ETransactionControl.Never;

        var named = words.Count > 1 && (words[1] is "WORK" or "TRANSACTION" || (dialect == ESqlDialect.SqlServer && words[1] == "TRAN"));
        var rest = words.Skip(named ? 2 : 1).ToList();
        if (rest.Count == 0 || rest is ["AND", "NO", ..])
            return verb is "COMMIT" or "END" ? ETransactionControl.Commit : ETransactionControl.Rollback;

        return verb == "ROLLBACK" && rest[0] == "TO" ? ETransactionControl.RollbackToSavepoint : ETransactionControl.Never;
    }

    /// <summary>RN-TX-004: o comando começa por `ROLLBACK WORK` (a forma que o driver da IBM toma pelo `ROLLBACK` da transação inteira).</summary>
    public static bool IsRollbackWork(string sql, ESqlDialect dialect)
        => Tokens(sql, dialect).Select(token => token.Token).Where(token => token != ";").Take(2).SequenceEqual(["ROLLBACK", "WORK"]);

    /// <summary>
    /// RN-TX-004: no PostgreSQL, o comando que o banco não aceita dentro de transação. A recusa dele estragaria a transação manual inteira
    /// (RN-TX-009), então o Prism o recusa sem enviar, e ele roda numa aba em Auto-commit. O que a lista não conhece chega ao banco.
    /// </summary>
    public static bool RunsOnlyOutsideTransaction(string sql)
    {
        var words = Tokens(sql, ESqlDialect.PostgreSql).Select(token => token.Token).Where(token => token != ";").Take(8).ToList();

        return words switch
        {
            ["VACUUM", ..] => true,
            ["CREATE" or "DROP", "DATABASE" or "TABLESPACE", ..] => true,
            ["ALTER", "SYSTEM", ..] => true,
            ["CREATE", "INDEX", "CONCURRENTLY", ..] or ["CREATE", "UNIQUE", "INDEX", "CONCURRENTLY", ..] or ["DROP", "INDEX", "CONCURRENTLY", ..] => true,
            ["REINDEX", ..] => words.Contains("CONCURRENTLY") || words.Contains("DATABASE") || words.Contains("SYSTEM"),
            _ => false
        };
    }

    /// <summary>
    /// RN-SQL-013: o comando começa por `WITH`, com ou sem parênteses na frente, e tem `INSERT`, `UPDATE`, `DELETE` ou `MERGE` como
    /// palavra inteira, fora de texto entre aspas simples, de `$marca$ ... $marca$`, de identificador entre aspas duplas e de comentário.
    /// É um comando que grava, mesmo começando como leitura. `updated_at`, `is_deleted` e `"update"` são nomes, e não contam.
    ///
    /// Quando erra, erra para o lado seguro: um `FOR UPDATE` ou uma coluna chamada `update` sem aspas fazem a leitura rodar até o fim,
    /// sem cursor, e nada se perde. O contrário (não ver a palavra) deixaria só a tentativa de leitura, em que o banco recusa a
    /// gravação em tabela comum.
    /// </summary>
    public static bool WithModifiesData(string sql)
    {
        // A consulta pode vir entre parênteses, `(WITH ... )`: eles não mudam o que ela faz.
        var words = Tokens(sql, ESqlDialect.PostgreSql).Select(token => token.Token).SkipWhile(token => token is ";" or "(").ToList();

        return words.FirstOrDefault() == "WITH" && words.Any(word => word is "INSERT" or "UPDATE" or "DELETE" or "MERGE");
    }

    /// <summary>
    /// RN-SQL-013, para o banco que não tem transação só de leitura (Db2 e Informix), em que quem diz se o comando grava é o texto:
    /// ele é uma leitura só, que pode ficar com o cursor aberto entre as páginas? Começa por `SELECT`, `WITH`, `VALUES` ou parêntese,
    /// é um comando só (<see cref="HasSeveralStatements"/>) e não tem `INSERT`, `UPDATE`, `DELETE` nem `MERGE` como palavra inteira
    /// (no Db2 um `SELECT` grava por `FROM FINAL TABLE (UPDATE ...)`). No Db2 também não tem `TABLE (`: é como se chama uma função
    /// de tabela, e a que foi criada com `MODIFIES SQL DATA` grava sem que o texto do `SELECT` mostre. No Informix a função de
    /// tabela não grava: o banco a recusa. Tudo fora de texto, de identificador entre aspas e de comentário.
    ///
    /// No Db2 isso vale nas duas leituras do comentário de bloco, a do banco e a do driver (<see cref="HasSeveralStatements"/>):
    /// com um comentário aninhado, o que uma lê como leitura a outra pode ler como gravação, e só é leitura o que as duas leem assim.
    ///
    /// No SQL Server também não tem outro comando emendado sem `;` (`SELECT 1 DROP TABLE t`): lido em páginas, ele só rodaria no fim das linhas.
    ///
    /// Quando erra, erra para o lado seguro: um `FOR UPDATE`, uma coluna chamada `update` sem aspas ou uma função de tabela que só
    /// lê fazem a leitura rodar até o fim, sem cursor, e nada se perde.
    /// </summary>
    public static bool IsSingleRead(string sql, ESqlDialect dialect)
        => !HasSeveralStatements(sql, dialect) && IsRead(sql, dialect, asTheDriver: false) && (dialect != ESqlDialect.Db2 || IsRead(Statement(sql, dialect), dialect, asTheDriver: true));

    /// <summary>O texto começa como leitura e não tem palavra de gravação (nem, no Db2, `TABLE (`), na leitura pedida do comentário de bloco?</summary>
    private static bool IsRead(string sql, ESqlDialect dialect, bool asTheDriver)
    {
        var tokens = Tokens(sql, dialect, asTheDriver).Select(token => token.Token).ToArray();

        return tokens.FirstOrDefault(token => token != ";") is "SELECT" or "WITH" or "VALUES" or "("
            && !tokens.Any(token => token is "INSERT" or "UPDATE" or "DELETE" or "MERGE")
            && !(dialect.UsesDb2Rules() && tokens.Zip(tokens.Skip(1)).Any(pair => pair is ("TABLE", "(")))
            && !(dialect == ESqlDialect.SqlServer && ReadOnlyRules.ChainedCommand(sql) is not null);
    }

    /// <summary>
    /// RN-SQL-001, no Db2 e no Informix: o envio tem mais de um comando? É o que tem outro comando depois de um `;`, fora de texto, de
    /// identificador entre aspas e de comentário; o `;` do fim e o comentário depois dele não são um segundo comando. O driver da IBM
    /// executaria os comandos um por um, cada um com a própria confirmação: um erro no meio deixaria gravado o que veio antes, e um
    /// `BEGIN WORK` no fim deixaria a conexão dentro de uma transação.
    ///
    /// O bloco que tem `;` no corpo é um comando só. No Db2, o que começa por `CREATE [OR REPLACE] PROCEDURE`, `FUNCTION` ou `TRIGGER`,
    /// a rotina acrescentada a um módulo (`ALTER MODULE ... ADD` ou `PUBLISH PROCEDURE` ou `FUNCTION`) e o bloco composto
    /// (`BEGIN ... END`): o driver manda o texto que começa assim inteiro, e o banco, que só executa um comando por envio, recusa
    /// o que vier depois do fim do bloco sem executar nada.
    ///
    /// No Db2 quem divide o envio é o driver, e ele não lê o comentário de bloco como o banco: o banco aceita um comentário
    /// dentro de outro, e o driver encerra o comentário no primeiro `*/`. Com um comentário aninhado antes das palavras do bloco
    /// (ou entre `CREATE` e `PROCEDURE`), o banco vê o bloco e o driver não: ele divide no `;` e executa os pedaços. Por isso ali
    /// valem as duas leituras do texto que vai ao driver (<see cref="Statement"/>): só é bloco o que as duas começam pelas
    /// palavras dele, e fora do bloco basta uma delas ver um `;` ao lado de um comando para o envio ser mais de um. Nada legítimo
    /// se perde: o bloco com um comentário aninhado na frente já não era executado.
    ///
    /// No Informix, `CREATE [OR REPLACE] [DBA] PROCEDURE` e
    /// `FUNCTION`, até o `END PROCEDURE` ou `END FUNCTION`: o servidor executa o que vier depois, e por isso depois do fim o `;` volta
    /// a separar. A rotina externa do Informix (`EXTERNAL NAME '...'` no cabeçalho, a única forma que o banco aceita) não tem corpo
    /// nem fim: nela todo `;` separa, mesmo que o envio tenha, mais adiante, o `END PROCEDURE` de outra rotina. O par sem o texto
    /// entre aspas depois não é rotina externa: `SELECT external name FROM t` lê a coluna `external` com o apelido `name`. O
    /// gatilho do Informix não tem `;` no corpo.
    /// </summary>
    public static bool HasSeveralStatements(string sql, ESqlDialect dialect)
    {
        if (dialect.UsesDb2Rules())
        {
            // A segunda leitura só difere no Db2, o único em que o driver divide o envio.
            var sent = Statement(sql, dialect);

            return HasMoreAfterTheOracleBlock(sql, dialect) || !(StartsABlock(sent, dialect, asTheDriver: false) && StartsABlock(sent, dialect, asTheDriver: true))
                && (HasSemicolonBesideAStatement(sent, dialect, asTheDriver: false) || HasSemicolonBesideAStatement(sent, dialect, asTheDriver: true));
        }

        if (dialect == ESqlDialect.MySql)
            return HasSeveralMySqlStatements(sql);

        // O cabeçalho: o que vem antes do primeiro `;`, sem os soltos da frente.
        var header = Tokens(sql, dialect).Select(token => token.Token).SkipWhile(token => token == ";").TakeWhile(token => token != ";").ToArray();

        // As duas primeiras palavras, sem o que fica entre `CREATE` e o tipo do objeto.
        var words = header.Where(token => token is not ("OR" or "REPLACE" or "DBA")).Take(2).ToArray();
        var routine = words is ["CREATE", "PROCEDURE" or "FUNCTION"] && !header.Zip(header.Skip(1), header.Skip(2)).Any(triple => triple is ("EXTERNAL", "NAME", "'"));

        // `routine` daqui em diante: dentro do corpo de uma rotina do Informix, onde o `;` ainda não separa comandos.
        var afterSemicolon = false;
        var semicolonInTheBody = false;
        var started = false;
        var previous = string.Empty;

        foreach (var (token, _, _) in Tokens(sql, dialect))
        {
            if (token == ";")
            {
                afterSemicolon = started;
                continue;
            }

            if (afterSemicolon && !routine)
                return true;

            semicolonInTheBody |= afterSemicolon;
            afterSemicolon = false;
            started = true;

            if (previous == "END" && token is "PROCEDURE" or "FUNCTION")
                routine = false;

            previous = token;
        }

        return routine && semicolonInTheBody;
    }

    /// <summary>
    /// O texto que vai ao driver começa pelas palavras de um bloco do Db2, na leitura pedida do comentário de bloco? São as que
    /// fazem o driver mandar o envio inteiro, sem dividir: `CREATE [OR REPLACE] PROCEDURE`, `FUNCTION` ou `TRIGGER`, `BEGIN` e
    /// `ALTER MODULE ... ADD` ou `PUBLISH PROCEDURE` ou `FUNCTION`. Os bancos do driver gerenciado seguem as mesmas palavras; no que não
    /// tem bloco (<see cref="SqlDialectExtensions.HasBlocks"/>), o `BEGIN` só abre transação, e o `;` depois dele separa.
    /// </summary>
    private static bool StartsABlock(string sent, ESqlDialect dialect, bool asTheDriver)
    {
        // O cabeçalho: o que vem antes do primeiro `;`.
        var header = Tokens(sent, dialect, asTheDriver).Select(token => token.Token).TakeWhile(token => token != ";").ToArray();

        // As duas primeiras palavras, sem o que fica entre `CREATE` e o tipo do objeto.
        var words = header.Where(token => token is not ("OR" or "REPLACE")).Take(2).ToArray();

        // ponytail: o bloco inteiro é um comando porque o driver não divide o texto que começa por essas palavras (conferido com
        // espaços, quebras de linha e comentários entre elas; com um comentário aninhado ali ele não as reconhece, e por isso a
        // pergunta é feita nas duas leituras). Se uma versão dele passar a dividir, contar a profundidade de `BEGIN` e `END` para
        // achar o fim do bloco.
        return words is ["CREATE", "PROCEDURE" or "FUNCTION" or "TRIGGER"]
            || (dialect.HasBlocks() && words is ["BEGIN", ..])
            || (header is ["ALTER", "MODULE", ..] && header.Zip(header.Skip(1)).Any(pair => pair is ("ADD" or "PUBLISH", "PROCEDURE" or "FUNCTION")))
            || StartsARoutineOf(header, dialect);
    }

    /// <summary>
    /// As outras formas de cada banco para começar uma rotina, que são as do código que a aba dela mostra (RN-ROTINA-007) e as de quem o altera. O `ALTER TRIGGER` do
    /// Firebird costuma só ligar e desligar o gatilho num script, e nele o `;` separa.
    /// </summary>
    private static bool StartsARoutineOf(string[] header, ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.SqlServer => header is ["CREATE", "PROC", ..]
                or ["CREATE", "OR", "ALTER", "PROC" or "PROCEDURE" or "FUNCTION" or "TRIGGER", ..]
                or ["ALTER", "PROC" or "PROCEDURE" or "FUNCTION" or "TRIGGER", ..],
            ESqlDialect.Oracle => header is ["CREATE", "PACKAGE", ..] or ["CREATE", "OR", "REPLACE", "PACKAGE", ..],
            ESqlDialect.Firebird => header is ["CREATE", "PACKAGE", ..]
                or ["CREATE", "OR", "ALTER", "PROCEDURE" or "FUNCTION" or "TRIGGER" or "PACKAGE", ..]
                or ["RECREATE", "PROCEDURE" or "FUNCTION" or "TRIGGER" or "PACKAGE", ..]
                or ["ALTER", "PROCEDURE" or "FUNCTION" or "PACKAGE", ..],
            _ => false
        };

    /// <summary>
    /// O texto é um bloco do Oracle que acaba numa linha só com uma barra, e depois dela vem outro comando? O banco tomaria a barra e o resto por parte do bloco: a rotina
    /// ficaria gravada, inválida, no lugar da que funcionava.
    /// </summary>
    private static bool HasMoreAfterTheOracleBlock(string sql, ESqlDialect dialect)
        => IsOracleBlock(sql, dialect)
            && Tokens(sql, dialect).SkipWhile(token => !EndsTheOracleBlock(sql, token.Token, token.Start)).Any(token => token.Token is not ("/" or ";"));

    /// <summary>O texto, sem os `;` soltos da frente, começa por um bloco do Oracle?</summary>
    private static bool IsOracleBlock(string sql, ESqlDialect dialect)
        => dialect == ESqlDialect.Oracle && StartsABlock(sql[Tokens(sql, dialect).SkipWhile(token => token.Token == ";").FirstOrDefault().Start..], dialect, asTheDriver: false);

    /// <summary>A barra que é o único caractere da linha dela. Num bloco do Oracle ela o acaba, como num script, e não vai ao banco.</summary>
    private static bool EndsTheOracleBlock(string sql, string token, int start)
    {
        if (token != "/")
            return false;

        var line = sql.LastIndexOf('\n', start) + 1;
        var end = sql.IndexOf('\n', start);

        return sql.AsSpan(line, (end < 0 ? sql.Length : end) - line).Trim().Length == 1;
    }

    /// <summary>
    /// O texto que vai ao driver tem, na leitura pedida do comentário de bloco, um `;` e um comando? Sem os `;` das pontas
    /// (<see cref="Statement"/>), o que sobra separa dois comandos, ou é um `;` que só uma das duas leituras vê fora de comentário.
    /// </summary>
    private static bool HasSemicolonBesideAStatement(string sent, ESqlDialect dialect, bool asTheDriver)
    {
        var tokens = Tokens(sent, dialect, asTheDriver).Select(token => token.Token).ToArray();

        return tokens.Contains(";") && tokens.Any(token => token != ";");
    }

    /// <summary>
    /// No MySQL e no MariaDB a rotina, o gatilho, o evento e o package são um comando só até o fim do corpo (<see cref="MySqlBody"/>), e depois dele o `;` volta a separar.
    /// </summary>
    private static bool HasSeveralMySqlStatements(string sql)
    {
        var body = new MySqlBody();
        var started = false;
        var afterSemicolon = false;

        foreach (var (token, _, _) in Tokens(sql, ESqlDialect.MySql).SkipWhile(token => token.Token == ";"))
        {
            if (token == ";")
                afterSemicolon |= started && !body.IsOpen;
            else if (afterSemicolon)
                return true;

            started = true;
            body.Next(token);
        }

        return false;
    }

    /// <summary>
    /// O corpo de um `CREATE [DEFINER=...] PROCEDURE|FUNCTION|TRIGGER|EVENT`, com a profundidade do `BEGIN` e dos comandos que têm `END` (`CASE`, `IF`, `LOOP`,
    /// `REPEAT`, `WHILE` e `FOR`) até o `END` correspondente (igual ao `mysqlBody` da tela). No `sql_mode=ORACLE` do MariaDB há declarações com `;` entre o `AS` (ou o
    /// `IS`) e o `BEGIN`, o `WHILE` e o `FOR` acabam no `END LOOP`, e o package vai do `AS` dele até o `END`: o `BEGIN` que não é de uma rotina dele é o do bloco que o
    /// inicia, sem `END` próprio.
    /// </summary>
    private sealed class MySqlBody
    {
        private string _first = string.Empty;
        private string _kind = string.Empty;
        private string _previous = string.Empty;
        private bool _mayBePackage = true;

        /// <summary>Entre o nome da rotina e o corpo dela.</summary>
        private bool _header;

        /// <summary>A função com o `RETURNS`, que a do `sql_mode=ORACLE` escreve `RETURN`.</summary>
        private bool _standard;

        private bool _oracleMode;

        /// <summary>Nas declarações da rotina do `sql_mode=ORACLE`, entre o `AS` e o `BEGIN`.</summary>
        private bool _declaring;

        /// <summary>No começo de uma rotina de dentro do package.</summary>
        private bool _unit;

        private int _depth;
        private int _parentheses;

        /// <summary>Um `;` agora é do corpo, e não separa?</summary>
        public bool IsOpen => _depth > 0 || _declaring;

        /// <summary>Lê o próximo pedaço do texto, em maiúsculas.</summary>
        public void Next(string token)
        {
            if (token == "(")
                _parentheses++;
            else if (token == ")")
                _parentheses--;
            else if (token == ";")
                _unit = false;
            else
                Read(token);

            _previous = token;
        }

        private void Read(string token)
        {
            if (_first.Length == 0)
                _first = token;

            if (_first != "CREATE")
                return;

            if (_kind.Length == 0)
            {
                if (token is "PROCEDURE" or "FUNCTION" or "TRIGGER" or "EVENT" || (token == "PACKAGE" && _mayBePackage))
                {
                    _kind = token;
                    _header = token is "PROCEDURE" or "FUNCTION";
                    _oracleMode = token == "PACKAGE";
                }

                _mayBePackage = _mayBePackage && (token is "CREATE" or "OR" or "REPLACE" or "DEFINER" or "CURRENT_USER" or "CURRENT_ROLE" or "=" or "@" || _previous is "=" or "@");
                return;
            }

            var declares = token is "AS" or "IS";
            var starts = StartsACommand(_previous);
            if (_kind == "PACKAGE")
            {
                if (_depth == 0 && declares)
                    _depth = 1;
                else if (_depth == 1 && !_declaring)
                {
                    _declaring = _unit && declares;
                    _unit = (_unit && !declares) || token is "PROCEDURE" or "FUNCTION";
                }
            }
            else if (_header && _parentheses == 0)
            {
                if (token == "RETURNS")
                    _standard = true;
                else if (declares && !_standard)
                    _oracleMode = _declaring = true;

                starts |= StartsABody(token) && (token != "RETURN" || _standard) && (token != "SET" || _previous != "CHARACTER");
                _header = !_declaring && !starts;
            }

            Count(token, starts);
        }

        private void Count(string token, bool starts)
        {
            if (token == "END")
                _depth = Math.Max(_depth - 1, 0);
            else if (_previous == "END")
                return;
            else if (token == "BEGIN")
            {
                if (_kind != "PACKAGE" || _declaring || _depth != 1)
                    _depth++;

                _declaring = false;
            }
            else if (token is "CASE" or "LOOP" || (starts && (token is "IF" or "REPEAT" || (!_oracleMode && token is "WHILE" or "FOR"))))
                _depth++;
        }

        /// <summary>As palavras que começam o corpo de uma rotina sem `BEGIN`: depois delas o `AS` e o `IS` são outra coisa (`SELECT 1 AS x`, `RETURN a IS NULL`).</summary>
        private static bool StartsABody(string token)
            => token is "BEGIN" or "SELECT" or "INSERT" or "REPLACE" or "UPDATE" or "DELETE" or "WITH" or "VALUES" or "CREATE" or "ALTER" or "SET" or "DO" or "CALL" or "EXPLAIN" or "RETURN"
                or "IF" or "CASE" or "WHILE" or "REPEAT" or "LOOP" or "FOR";

        /// <summary>Depois do que um comando do corpo começa: ali o `IF` é o que tem `END IF`, e não a função `IF(…)` nem o `DROP TABLE IF EXISTS`.</summary>
        private static bool StartsACommand(string previous)
            => previous is ";" or ":" or "BEGIN" or "THEN" or "ELSE" or "DO" or "LOOP" or "REPEAT" or "ROW" or "FOUND" or "SQLEXCEPTION" or "SQLWARNING";
    }

    /// <summary>
    /// O comando como vai ao driver da IBM: sem os `;` soltos da frente (e o que há antes deles) e sem o `;` do fim e o que vem depois
    /// dele. O driver manda cada pedaço entre dois `;` como um comando: o pedaço vazio da frente faz o banco recusar o envio, e o
    /// comentário depois do `;` do fim é recusado depois de o comando já estar executado e confirmado. O comentário sem `;` antes
    /// fica: no Db2 o do fim pode ser uma orientação ao otimizador. Sem comando nenhum, o texto volta como veio, e quem responde é o
    /// banco. Os `;` são os que o banco vê fora de comentário; o que o driver do Db2 vê a mais, dentro de um comentário aninhado,
    /// fica no texto, e é a <see cref="HasSeveralStatements"/> que recusa o envio.
    ///
    /// No bloco do Oracle o `;` do fim é dele, e vai: sem ele o banco recusa o bloco solto e grava a rotina inválida. O que vem da linha só com uma barra em diante, não.
    /// </summary>
    public static string Statement(string sql, ESqlDialect dialect)
    {
        var start = 0;
        var end = sql.Length;
        var started = false;
        var oracleBlock = IsOracleBlock(sql, dialect);

        foreach (var (token, tokenStart, tokenEnd) in Tokens(sql, dialect))
        {
            if (oracleBlock && EndsTheOracleBlock(sql, token, tokenStart))
            {
                end = Math.Min(end, tokenStart);
                break;
            }

            if (token != ";")
            {
                started = true;
                end = sql.Length;
            }
            else if (!started)
                start = tokenEnd;
            else if (end == sql.Length)
                end = oracleBlock ? tokenEnd : tokenStart;
        }

        return started ? sql[start..end] : sql;
    }

    /// <summary>
    /// A chamada `<c>rotina(...)</c>` de um `<c>EXECUTE FUNCTION</c>` ou `<c>EXECUTE PROCEDURE</c>` isolado do Informix, como foi
    /// escrita; nulo quando o texto é outro comando, não tem lista de argumentos ou traz mais alguma coisa além dos parênteses.
    /// </summary>
    public static string? InformixRoutineCall(string sql)
    {
        var tokens = Tokens(sql, ESqlDialect.Informix).SkipWhile(token => token.Token == ";").ToArray();
        var end = tokens.Length;
        while (end > 0 && tokens[end - 1].Token == ";")
            end--;

        if (end < 5 || tokens[0].Token != "EXECUTE" || tokens[1].Token is not ("FUNCTION" or "PROCEDURE"))
            return null;

        var depth = 0;
        var opened = false;

        for (var index = 2; index < end; index++)
        {
            var token = tokens[index].Token;
            if (token == "(")
            {
                if (index == 2)
                    return null;

                opened = true;
                depth++;
            }
            else if (token == ")")
            {
                if (--depth <= 0 && index < end - 1)
                    return null;
            }
            else if (!opened && token == ";")
                return null;
        }

        return opened && depth == 0 ? sql[tokens[2].Start..tokens[end - 1].End] : null;
    }

    /// <summary>
    /// As duas primeiras palavras, em maiúsculas; vazio onde o que vem não é palavra. Um parêntese na frente conta como a primeira (é como
    /// começa uma consulta entre parênteses).
    /// </summary>
    public static (string First, string Second) LeadingWords(string sql)
    {
        var (first, second, _) = Scan(sql, ESqlDialect.PostgreSql);

        return (first, second);
    }

    /// <summary>As duas primeiras palavras e a posição do que vem depois delas, já sem os espaços e comentários do meio.</summary>
    private static (string First, string Second, int Next) Scan(string sql, ESqlDialect dialect)
    {
        var position = SkipBlanks(sql, 0, dialect);
        if (position < sql.Length && sql[position] == '(')
            return ("(", string.Empty, position);

        var first = ReadWord(sql, ref position);
        if (first.Length == 0)
            return (string.Empty, string.Empty, position);

        position = SkipBlanks(sql, position, dialect);
        var second = ReadWord(sql, ref position);

        return (first, second, SkipBlanks(sql, position, dialect));
    }

    /// <summary>
    /// O texto fora de comentário, pedaço por pedaço e com a posição de cada um: a palavra (em maiúsculas), o texto ou o
    /// identificador entre aspas (que sai como `'`, seja qual for o conteúdo) e cada outro caractere que não é espaço. É o leitor da edição
    /// (<see cref="EditableSql.Lex(string, SqlLexis)"/>), com as regras de cada banco.
    /// </summary>
    /// <param name="asTheDriver">O comentário de bloco como o driver da IBM o lê, e não como o banco (<see cref="SqlLexis.Of"/>).</param>
    private static IEnumerable<(string Token, int Start, int End)> Tokens(string sql, ESqlDialect dialect, bool asTheDriver = false)
        => EditableSql.Lex(sql, dialect, asTheDriver).Select(token => (token.Kind switch
        {
            EditableSql.ETokenKind.Word => token.Upper,
            EditableSql.ETokenKind.Symbol => token.Text,
            _ => "'"
        }, token.Start, token.End));

    /// <summary>Começa aqui uma constante de texto, em qualquer das formas do PostgreSQL: `'...'`, `$marca$...$marca$`, `E'...'` ou `U&amp;'...'`.</summary>
    private static bool IsTextConstantAt(string sql, int position)
        => position < sql.Length && (sql[position] is '\'' or '$' || StartsAt(sql, position, "E'") || StartsAt(sql, position, "U&'"));

    /// <summary>
    /// Letra, dígito e `_` do ASCII, e todo caractere a partir de U+0080: é como o PostgreSQL lê um identificador e a marca de um
    /// `$marca$` (para ele, todo byte acima de 127 é letra). `é$a$` é um nome, e `$é$ ... $é$` é um texto.
    /// </summary>
    internal static bool IsWordCharacter(char character)
        => char.IsAsciiLetterOrDigit(character) || character == '_' || character >= '\u0080';

    /// <summary>
    /// A palavra em maiúsculas, quando é toda do ASCII. O banco só iguala maiúsculas e minúsculas do ASCII: uma palavra com caractere de
    /// fora dele nunca é palavra reservada, e volta como foi escrita (em maiúsculas, `begın`, com o i sem pingo do turco, viraria `BEGIN`).
    /// </summary>
    private static string ReadWord(string sql, ref int position)
    {
        var start = position;
        while (position < sql.Length && IsWordCharacter(sql[position]))
            position++;

        var word = sql[start..position];

        return Ascii.IsValid(word) ? word.ToUpperInvariant() : word;
    }

    /// <summary>
    /// O comentário, o texto ou o nome entre aspas que começa aqui, pelas regras do banco: onde acaba e se fechou. É o único lugar que sabe disso, e quem o
    /// chama está no começo de um pedaço do texto (nunca no meio de uma palavra): o prefixo de um texto (`E'...'`, `N'...'`, `X'...'`, `U&amp;'...'`,
    /// `q'[...]'`, `r'...'`) leva o texto junto.
    /// </summary>
    internal static SqlSpan SpanAt(string sql, int position, SqlLexis lexis)
    {
        if (CommentAt(sql, position, lexis) is { Kind: ESqlSpan.Comment } comment)
            return comment;

        return sql[position] switch
        {
            '\'' => TextAt(sql, position, lexis, lexis.BackslashInText),
            '"' => TextAt(sql, position, lexis, lexis.BackslashInDouble) with { Kind = lexis.DoubleQuotedText ? ESqlSpan.Text : ESqlSpan.Name },
            '`' when lexis.Backticks => Quoted(ESqlSpan.Name, sql, position, '`', lexis.BackslashInBacktick, doubles: !lexis.NoDoubledQuotes),
            '[' when lexis.Brackets => Quoted(ESqlSpan.Name, sql, position, ']', backslashEscapes: false, doubles: lexis.DoubledBrackets),
            '$' when lexis.DollarQuotes => DollarQuotedAt(sql, position, lexis.DollarTagsAreWords),
            '$' or '@' or '#' or ':' when lexis.ParameterArguments => ParameterAt(sql, position),
            '\u2018' when lexis.CurlyQuotes => Until(ESqlSpan.Text, sql, "\u2019", position + 1),
            '\u201c' when lexis.CurlyQuotes => Until(ESqlSpan.Name, sql, "\u201d", position + 1),
            var first when char.IsAsciiLetter(first) => PrefixedTextAt(sql, position, lexis),
            _ => default
        };
    }

    /// <summary>Os comentários, os textos e os nomes entre aspas de um comando, na ordem. O que não fecha só pode ser o último: ele leva o resto do texto.</summary>
    internal static IEnumerable<SqlSpan> Spans(string sql, SqlLexis lexis)
    {
        var position = 0;
        while (position < sql.Length)
        {
            if (SpanAt(sql, position, lexis) is { Kind: not ESqlSpan.None } span)
            {
                yield return span with { Start = position };
                position = span.End;
            }
            else
                position = IsWordCharacter(sql[position]) ? SkipWord(sql, position) : position + 1;
        }
    }

    /// <summary>O fim da palavra que começa aqui, com o `$` do meio, que os bancos aceitam num nome (`RDB$DATABASE`, `k$a$`).</summary>
    internal static int SkipWord(string sql, int position)
    {
        while (position < sql.Length && (IsWordCharacter(sql[position]) || sql[position] == '$'))
            position++;

        return position;
    }

    /// <summary>O texto (ou o nome entre aspas duplas) que começa na aspa desta posição, também entre três aspas, onde o banco as tem.</summary>
    private static SqlSpan TextAt(string sql, int position, SqlLexis lexis, bool backslashEscapes)
    {
        var quote = sql[position];
        if (!lexis.TripleQuotes || position + 2 >= sql.Length || sql[position + 1] != quote || sql[position + 2] != quote)
            return Quoted(ESqlSpan.Text, sql, position, quote, backslashEscapes, doubles: !lexis.NoDoubledQuotes);

        for (position += 3; position < sql.Length; position++)
        {
            if (backslashEscapes && sql[position] == '\\')
                position++;
            else if (sql[position] == quote && position + 2 < sql.Length && sql[position + 1] == quote && sql[position + 2] == quote)
                return new SqlSpan(ESqlSpan.Text, position + 3, Closed: true);
        }

        return new SqlSpan(ESqlSpan.Text, sql.Length, Closed: false);
    }

    /// <summary>
    /// O texto com prefixo que começa nesta letra. Uma letra só seguida da aspa é sempre prefixo (`N'...'`, `X'...'`, `B'...'`); os outros são os do banco:
    /// `E'...'`, `U&amp;'...'`, `q'[...]'`, `nq'[...]'`, `r'...'` e, no que tem três aspas, `rb'...'` e `br'...'`.
    ///
    /// O `E'...'` continua na aspa da linha de baixo, e a parte de lá também tem a barra invertida como escape: `E'a'`, a quebra de linha e `'\''` são um texto só.
    /// </summary>
    private static SqlSpan PrefixedTextAt(string sql, int position, SqlLexis lexis)
    {
        var quoteAt = position + 1;
        if (lexis.ChosenDelimiters && StartsAt(sql, position, "q'"))
            return ChosenDelimiterAt(sql, quoteAt);

        if (lexis.NationalChosenDelimiters && StartsAt(sql, position, "nq'"))
            return ChosenDelimiterAt(sql, quoteAt + 1);

        if (!lexis.BackslashInText && StartsAt(sql, position, "U&'"))
            return Quoted(ESqlSpan.Text, sql, position + 2, '\'', backslashEscapes: false, doubles: true);

        var raw = lexis.RawText && sql[position] is 'r' or 'R';
        if (lexis.RawText && lexis.TripleQuotes && (StartsAt(sql, position, "rb") || StartsAt(sql, position, "br")))
        {
            raw = true;
            quoteAt++;
        }

        if (quoteAt >= sql.Length || !(sql[quoteAt] == '\'' || (lexis.DoubleQuotedText && sql[quoteAt] == '"')))
            return default;

        if (lexis.EscapeText && sql[position] is 'e' or 'E')
        {
            var text = Quoted(ESqlSpan.Text, sql, quoteAt, '\'', backslashEscapes: true, doubles: true);
            while (text.Closed && ContinuationAt(sql, text.End) is var next and > 0)
                text = Quoted(ESqlSpan.Text, sql, next, '\'', backslashEscapes: true, doubles: true);

            return text;
        }

        if (!raw)
            return TextAt(sql, quoteAt, lexis, lexis.BackslashInText);

        return lexis.TripleQuotes
            ? TextAt(sql, quoteAt, lexis, lexis.BackslashInRawText)
            : Quoted(ESqlSpan.Text, sql, quoteAt, sql[quoteAt], lexis.BackslashInRawText, doubles: false);
    }

    /// <summary>
    /// A aspa em que continua o texto que acaba de fechar em `position`, ou zero quando ele acaba mesmo ali: entre os dois só pode haver espaços e comentários de
    /// linha, com uma quebra de linha ao menos. Na mesma linha, ou com um comentário de bloco no meio, o banco recusa o comando.
    /// </summary>
    private static int ContinuationAt(string sql, int position)
    {
        var broken = false;
        while (position < sql.Length)
        {
            if (sql[position] is '\r' or '\n')
                broken = true;
            else if (StartsAt(sql, position, "--"))
            {
                while (position + 1 < sql.Length && sql[position + 1] is not ('\r' or '\n'))
                    position++;
            }
            else if (sql[position] is not (' ' or '\t' or '\v' or '\f'))
                return broken && sql[position] == '\'' ? position : 0;

            position++;
        }

        return 0;
    }

    /// <summary>O texto com o delimitador que se escolhe, a partir da aspa: o caractere depois dela abre, e o par dele (ou ele mesmo) seguido da aspa fecha.</summary>
    private static SqlSpan ChosenDelimiterAt(string sql, int quoteAt)
    {
        if (quoteAt + 1 >= sql.Length)
            return new SqlSpan(ESqlSpan.Text, sql.Length, Closed: false);

        var open = sql.Substring(quoteAt + 1, char.IsHighSurrogate(sql[quoteAt + 1]) && quoteAt + 2 < sql.Length ? 2 : 1);
        var close = open switch
        {
            "[" => "]",
            "{" => "}",
            "(" => ")",
            "<" => ">",
            _ => open
        };

        return Until(ESqlSpan.Text, sql, $"{close}'", quoteAt + 1 + open.Length);
    }

    /// <summary>
    /// O parâmetro do SQLite que leva parênteses (`$a(...)`, `@a::b(...)`): até o `)`, a aspa inclusive, é o nome dele. Com um espaço dentro, ou sem o `)`, o SQLite
    /// recusa o texto: o nome não fecha. Sem os parênteses ele não esconde nada.
    /// </summary>
    private static SqlSpan ParameterAt(string sql, int position)
    {
        var open = position + 1;
        while (open < sql.Length && (IsWordCharacter(sql[open]) || sql[open] == '$' || StartsAt(sql, open, "::")))
            open += sql[open] == ':' ? 2 : 1;

        if (open == position + 1 || open >= sql.Length || sql[open] != '(')
            return default;

        var close = open + 1;
        while (close < sql.Length && sql[close] != ')' && !char.IsWhiteSpace(sql[close]))
            close++;

        return close < sql.Length && sql[close] == ')' ? new SqlSpan(ESqlSpan.Text, close + 1, Closed: true) : new SqlSpan(ESqlSpan.Text, close, Closed: false);
    }

    /// <summary>O trecho que vai até o primeiro `close`, a partir de `from`; sem fecho, vai até o fim.</summary>
    private static SqlSpan Until(ESqlSpan kind, string sql, string close, int from)
        => sql.IndexOf(close, from, StringComparison.Ordinal) is var found and >= 0
            ? new SqlSpan(kind, found + close.Length, Closed: true)
            : new SqlSpan(kind, sql.Length, Closed: false);

    /// <summary>Do fecho que abre ao que fecha. Com `doubles`, o fecho dobrado é ele mesmo; sem fecho, vai até o fim.</summary>
    private static SqlSpan Quoted(ESqlSpan kind, string sql, int position, char close, bool backslashEscapes, bool doubles)
    {
        for (position++; position < sql.Length; position++)
        {
            if (backslashEscapes && sql[position] == '\\')
                position++;
            else if (sql[position] == close && (!doubles || position + 1 >= sql.Length || sql[position + 1] != close))
                return new SqlSpan(kind, position + 1, Closed: true);
            else if (sql[position] == close)
                position++;
        }

        return new SqlSpan(kind, sql.Length, Closed: false);
    }

    /// <summary>
    /// O texto `$marca$ ... $marca$` que começa no `$` desta posição; a marca pode ser vazia (`$$`) e tem os caracteres de um identificador, inclusive os de fora do
    /// ASCII (`$é$`). Um `$1` é parâmetro, e não texto, e um `$` logo depois de um caractere de palavra faz parte do identificador (`k$a$b`, `é$a$`): nos dois casos
    /// não começa nada.
    /// </summary>
    /// <param name="tagsAreWords">A marca pode começar por número, e a que não fecha é um nome, e não um texto aberto.</param>
    private static SqlSpan DollarQuotedAt(string sql, int position, bool tagsAreWords)
    {
        var tagEnd = position + 1;
        while (tagEnd < sql.Length && IsWordCharacter(sql[tagEnd]))
            tagEnd++;

        if ((position > 0 && IsWordCharacter(sql[position - 1])) || tagEnd >= sql.Length || sql[tagEnd] != '$' || (!tagsAreWords && tagEnd > position + 1 && char.IsAsciiDigit(sql[position + 1])))
            return default;

        var text = Until(ESqlSpan.Text, sql, sql[position..(tagEnd + 1)], tagEnd + 1);

        return tagsAreWords && !text.Closed ? default : text;
    }

    /// <summary>Pula o que o banco pula antes de um comando: espaços, `;` soltos (um comando vazio) e comentários.</summary>
    private static int SkipBlanks(string sql, int position, ESqlDialect dialect)
    {
        var lexis = SqlLexis.Of(dialect);

        while (position < sql.Length)
        {
            if (char.IsWhiteSpace(sql[position]) || sql[position] == ';')
                position++;
            else if (CommentAt(sql, position, lexis) is { Kind: ESqlSpan.Comment } comment)
                position = comment.End;
            else
                break;
        }

        return position;
    }

    /// <summary>
    /// O comentário que começa aqui, nas formas do banco: de linha (`--`, `#` e `//`; o fim dele é a quebra de linha e, em alguns, também o retorno de carro),
    /// de bloco (`/* */`, que em alguns pode ter outro dentro) e, no Informix, entre chaves. Do comentário executável do MySQL e do MariaDB só a marca
    /// (<see cref="SqlSpan.Executable"/>) e o fecho são pulados: o que está dentro é código.
    /// </summary>
    private static SqlSpan CommentAt(string sql, int position, SqlLexis lexis)
    {
        var next = position + 1 < sql.Length ? sql[position + 1] : '\0';

        return sql[position] switch
        {
            '-' when next == '-' && ((lexis.ExponentTakesADash && EndsInExponent(sql, position)) || (lexis.CurrencySigns && EndsInCurrencySign(sql, position))) => default,
            '-' when next == '-' && (!lexis.DashesNeedASpace || position + 2 >= sql.Length || sql[position + 2] is <= ' ' or '\u007f') => LineCommentAt(sql, position, lexis),
            '#' when lexis.HashComments && (!lexis.HashNeedsASpace || next is ' ' or '!') => LineCommentAt(sql, position, lexis),
            '/' when next == '/' && lexis.SlashComments => LineCommentAt(sql, position, lexis),
            '/' when next == '*' && lexis.ExecutableComments && ExecutableMarkEnd(sql, position) is var mark and > 0 => new SqlSpan(ESqlSpan.Comment, mark, Closed: true, Executable: true),
            '/' when next == '*' && lexis.HintsAreCode && StartsAt(sql, position, "/*+") => HintAt(sql, position, lexis),
            '/' when next == '*' && !lexis.NestedComments => Until(ESqlSpan.Comment, sql, "*/", position + 2),
            '/' when next == '*' => NestedCommentAt(sql, position, lexis),
            '*' when next == '/' && lexis.ExecutableComments && !StartsACommentAfterTheSign(sql, position, lexis) => new SqlSpan(ESqlSpan.Comment, position + 2, Closed: true),
            '{' when lexis.BraceComments => Until(ESqlSpan.Comment, sql, "}", position + 1),
            _ => default
        };
    }

    /// <summary>
    /// Se o que está colado antes é um número que acaba no `e` do expoente (`1e`, `1.5E`, `.5e`), e não o fim de um nome (`a1e`, `t.e`) ou de um `0x1e`. O número com
    /// sinal de moeda não tem expoente (`$1e` é o `$1` e o nome `e`), e o que já teve o dele não tem outro (`1e-1e` é o `1e-1` e o nome `e`).
    /// </summary>
    private static bool EndsInExponent(string sql, int end)
    {
        // Cada passo é o número de antes do traço: se ele acaba num expoente, o de depois é o expoente dele.
        var takes = true;
        while (ExponentOf(sql, end) is var start and >= 0)
        {
            if (EndsInMoney(sql, start))
                return !takes;

            if (start == 0 || sql[start - 1] is not ('-' or '+'))
                return takes;

            takes = !takes;
            end = start - 1;
        }

        return !takes;
    }

    /// <summary>Onde começa o número que acaba no `e` logo antes de `end`, ou menos um quando não há um.</summary>
    private static int ExponentOf(string sql, int end)
    {
        if (end == 0 || sql[end - 1] is not ('e' or 'E'))
            return -1;

        var start = end - 1;
        while (start > 0 && (char.IsAsciiDigit(sql[start - 1]) || sql[start - 1] == '.'))
            start--;

        var number = sql.AsSpan(start, end - 1 - start);

        return number.ContainsAnyInRange('0', '9') && number.Count('.') <= 1 && (start == 0 || EndsInCurrencySign(sql, start) || !(IsWordCharacter(sql[start - 1]) || sql[start - 1] is '$' or '#' or '@')) ? start : -1;
    }

    /// <summary>Se o número que começa em `start` é o de um sinal de moeda: `$1`, `$ -1`. A vírgula não faz parte dele: em `$1,000e--1` o segundo número tem expoente.</summary>
    private static bool EndsInMoney(string sql, int start)
    {
        while (start > 0 && sql[start - 1] == ' ')
            start--;

        return EndsInCurrencySign(sql, start > 0 && sql[start - 1] is '-' or '+' ? start - 1 : start);
    }

    /// <summary>
    /// Se o que vem antes, com espaços comuns no meio ou não, é o sinal de moeda de um número (`$`, `€`, `\`): o traço é o sinal desse número, e `$--1` é a conta
    /// `$-` menos 1. Só o espaço comum: depois de uma tabulação ou de uma quebra de linha o `--` já é o comentário. O `$` de um nome (`a$`, `@$`) não é o de moeda.
    /// </summary>
    private static bool EndsInCurrencySign(string sql, int end)
    {
        while (end > 0 && sql[end - 1] == ' ')
            end--;

        return end > 0 && IsCurrencySign(sql[end - 1]) && !(sql[end - 1] == '$' && end > 1 && (IsWordCharacter(sql[end - 2]) && !IsCurrencySign(sql[end - 2]) || sql[end - 2] is '$' or '#' or '@'));
    }

    /// <summary>O que o SQL Server lê como sinal de moeda: os do Unicode e a barra invertida.</summary>
    internal static bool IsCurrencySign(char character)
        => character == '\\' || char.GetUnicodeCategory(character) == UnicodeCategory.CurrencySymbol;

    private static SqlSpan LineCommentAt(string sql, int position, SqlLexis lexis)
    {
        for (; position < sql.Length; position++)
        {
            if (lexis.LineCommentsContinue && StartsAt(sql, position, "\\\n"))
                position++;
            else if (lexis.LineEnds.Contains(sql[position], StringComparison.Ordinal))
                return new SqlSpan(ESqlSpan.Comment, position + 1, Closed: true);
        }

        return new SqlSpan(ESqlSpan.Comment, sql.Length, Closed: true);
    }

    /// <summary>
    /// O fim da marca do comentário executável (`/*!`, `/*!50000`, `/*M!100100`), ou zero quando o que começa aqui é um comentário comum. Com menos de cinco
    /// dígitos o número já é do comando: `/*!2*/`.
    /// </summary>
    private static int ExecutableMarkEnd(string sql, int position)
    {
        // A marca do MariaDB é com o `M` maiúsculo: `/*m!` é um comentário comum.
        var end = position + (sql.AsSpan(position).StartsWith("/*M!", StringComparison.Ordinal) ? 4 : 3);
        if (end > sql.Length || sql[end - 1] != '!')
            return 0;

        var digits = 0;
        while (digits < 6 && end + digits < sql.Length && char.IsAsciiDigit(sql[end + digits]))
            digits++;

        return digits < 5 ? end : end + digits;
    }

    /// <summary>
    /// Se o `*/*` que começa aqui é a multiplicação seguida de um comentário (`2 */* x */ 3`), e não o fecho de um comentário executável seguido do sinal: fora de um
    /// deles o `*/` não fecha nada. Quando há uma marca antes, que pode estar num texto ou já ter fechado, vale uma e, na outra leitura, a outra (<see cref="SqlLexis.ReadingsOf"/>).
    /// </summary>
    private static bool StartsACommentAfterTheSign(string sql, int position, SqlLexis lexis)
        => position + 2 < sql.Length && sql[position + 2] == '*'
            && (lexis.StarBeforeComment || !(sql.AsSpan(0, position).Contains("/*!", StringComparison.Ordinal) || sql.AsSpan(0, position).Contains("/*M!", StringComparison.Ordinal)));

    /// <summary>A orientação que é código para o banco: vai até o `*/` que está fora dos textos, dos nomes e dos comentários de dentro dela.</summary>
    private static SqlSpan HintAt(string sql, int position, SqlLexis lexis)
    {
        for (position += 3; position < sql.Length;)
        {
            if (StartsAt(sql, position, "*/"))
                return new SqlSpan(ESqlSpan.Comment, position + 2, Closed: true);

            position = SpanAt(sql, position, lexis) is { Kind: not ESqlSpan.None } span ? span.End : IsWordCharacter(sql[position]) ? SkipWord(sql, position) : position + 1;
        }

        return new SqlSpan(ESqlSpan.Comment, sql.Length, Closed: false);
    }

    private static SqlSpan NestedCommentAt(string sql, int position, SqlLexis lexis)
    {
        var depth = 0;

        while (position < sql.Length)
        {
            if (StartsAt(sql, position, "/*") && !(depth > 0 && lexis.HintsAreCode && StartsAt(sql, position, "/*+")))
            {
                depth++;
                position += 2;
            }
            else if (StartsAt(sql, position, "*/"))
            {
                position += 2;
                if (--depth == 0)
                    return new SqlSpan(ESqlSpan.Comment, position, Closed: true);
            }
            else
                position++;
        }

        return new SqlSpan(ESqlSpan.Comment, sql.Length, Closed: false);
    }

    /// <summary>Sem diferenciar maiúsculas: `e'...'` é o mesmo que `E'...'`.</summary>
    private static bool StartsAt(string sql, int position, string token)
        => string.Compare(sql, position, token, 0, token.Length, StringComparison.OrdinalIgnoreCase) == 0;
}
