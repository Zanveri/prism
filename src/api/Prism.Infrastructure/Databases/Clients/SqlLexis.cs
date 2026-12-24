namespace Prism.Infrastructure.Databases.Clients;

/// <summary>O que começa numa posição do texto de um comando (<see cref="SqlText.SpanAt"/>): um comentário, um texto, um nome entre aspas, ou nada disso.</summary>
internal enum ESqlSpan
{
    None,
    Comment,
    Text,
    Name
}

/// <param name="End">A posição depois do último caractere; sem fecho, o fim do texto.</param>
/// <param name="Closed">Falso no texto, no nome e no comentário de bloco que chegam ao fim do comando sem fechar.</param>
/// <param name="Executable">A marca que abre um comentário executável (`/*!`): o comentário é ela, e o que vem depois é código.</param>
internal readonly record struct SqlSpan(ESqlSpan Kind, int End, bool Closed, bool Executable = false)
{
    /// <summary>Onde ele começa; só o <see cref="SqlText.Spans"/> o diz.</summary>
    public int Start { get; init; }
}

/// <summary>
/// As regras de léxico de um banco, numa linha da tabela única (<see cref="Of"/>): o que nele é comentário, texto e nome entre aspas. É por ela que passam o leitor
/// da edição, do filtro e do somente leitura (<see cref="EditableSql.Lex(string, SqlLexis)"/>), o dos envios (<see cref="SqlText"/>) e o dos marcadores
/// (<see cref="ParameterMarkers"/>), e a tela a espelha: um banco lido com a regra de outro esconde um comando dentro do que se julga texto (RN-PROT-005).
///
/// O padrão de cada campo é o do SQL comum: `'...'` e `"..."` com a aspa dobrada, `--` até a quebra de linha e `/* */` sem outro dentro.
/// </summary>
internal sealed record SqlLexis
{
    private const string LineFeed = "\n";
    private const string AnyLineBreak = "\r\n";

    /// <summary>Os caracteres que encerram o comentário de linha.</summary>
    public string LineEnds { get; private init; } = LineFeed;

    /// <summary>`--` só é comentário com um espaço, um controle ou o fim depois: em `5--1` são dois sinais.</summary>
    public bool DashesNeedASpace { get; private init; }

    /// <summary>O traço colado ao `e` de um número é do expoente, mesmo sem um dígito depois: `1e--2` é a conta `1e-` menos 2, e não um comentário.</summary>
    public bool ExponentTakesADash { get; private init; }

    /// <summary>
    /// O sinal de moeda (`€`, `£`) é um número, sozinho ou na frente dele, e nunca parte de um nome. O traço depois dele, colado ou com espaços no meio, é o sinal
    /// do número: `$--1` é a conta `$-` menos 1, e não um comentário.
    /// </summary>
    public bool CurrencySigns { get; private init; }

    /// <summary>A barra invertida no fim da linha continua o comentário de linha na seguinte.</summary>
    public bool LineCommentsContinue { get; private init; }

    /// <summary>`#` começa comentário de linha.</summary>
    public bool HashComments { get; private init; }

    /// <summary>O `#` só é comentário com um espaço ou `!` depois.</summary>
    public bool HashNeedsASpace { get; private init; }

    /// <summary>`//` começa comentário de linha.</summary>
    public bool SlashComments { get; private init; }

    /// <summary>O comentário de bloco pode ter outro dentro.</summary>
    public bool NestedComments { get; private init; }

    /// <summary>`{ ... }` é comentário.</summary>
    public bool BraceComments { get; private init; }

    /// <summary>A orientação ao otimizador (`/*+ ... */`) é código: o `*/` que está num texto dela não a fecha, e dentro de um comentário ela não conta como outro.</summary>
    public bool HintsAreCode { get; private init; }

    /// <summary>O que está entre `/*!` ou `/*M!` e o `*/` é código, e não comentário: só a marca (com a versão que ela pede) e o fecho são pulados.</summary>
    public bool ExecutableComments { get; private init; }

    /// <summary>O `*/*` é sempre a multiplicação seguida de um comentário, também com a marca de um comentário executável antes dele.</summary>
    public bool StarBeforeComment { get; private init; }

    /// <summary>A barra invertida escapa a aspa em `'...'`, em `"..."` e em `` `...` ``.</summary>
    public bool BackslashInText { get; private init; }
    public bool BackslashInDouble { get; private init; }
    public bool BackslashInBacktick { get; private init; }

    /// <summary>`"..."` é um texto, e não um nome.</summary>
    public bool DoubleQuotedText { get; private init; }

    /// <summary>A aspa dobrada não é a própria aspa: ela fecha um texto e abre outro.</summary>
    public bool NoDoubledQuotes { get; private init; }

    /// <summary>`` `...` `` é um nome.</summary>
    public bool Backticks { get; private init; }

    /// <summary>`[...]` é um nome.</summary>
    public bool Brackets { get; private init; }

    /// <summary>`]]` é um `]` dentro do nome entre colchetes.</summary>
    public bool DoubledBrackets { get; private init; }

    /// <summary>O texto entre ‘ ’ e o nome entre “ ”.</summary>
    public bool CurlyQuotes { get; private init; }

    /// <summary>`$marca$ ... $marca$` é um texto.</summary>
    public bool DollarQuotes { get; private init; }

    /// <summary>A marca do `$marca$` pode começar por número, e sem o fecho ela é um nome.</summary>
    public bool DollarTagsAreWords { get; private init; }

    /// <summary>O parêntese colado ao nome de um parâmetro, `$a(...)`, faz parte dele, com o que houver dentro, a aspa também.</summary>
    public bool ParameterArguments { get; private init; }

    /// <summary>
    /// Os espaços de fora do ASCII também separam as palavras. Sem isto eles são letras, que começam e continuam um nome: no PostgreSQL, depois de um U+00A0 o `$$` não
    /// abre texto nenhum.
    /// </summary>
    public bool WideSpaces { get; private init; }

    /// <summary>`E'...'` é um texto em que a barra invertida escapa a aspa, também na parte dele que continua na linha de baixo.</summary>
    public bool EscapeText { get; private init; }

    /// <summary>`q'[...]'` é um texto com o delimitador que se escolhe.</summary>
    public bool ChosenDelimiters { get; private init; }

    /// <summary>O mesmo com o `n` do texto nacional: `nq'[...]'`.</summary>
    public bool NationalChosenDelimiters { get; private init; }

    /// <summary>`r'...'` e `r"..."` são textos sem escape.</summary>
    public bool RawText { get; private init; }

    /// <summary>No texto cru, a aspa depois da barra não o fecha, mesmo que a barra fique no valor.</summary>
    public bool BackslashInRawText { get; private init; }

    /// <summary>`'''...'''` e `"""..."""` são textos.</summary>
    public bool TripleQuotes { get; private init; }

    private static readonly SqlLexis PostgreSql = new() { LineEnds = AnyLineBreak, NestedComments = true, DollarQuotes = true, EscapeText = true };
    private static readonly SqlLexis Db2 = new() { NestedComments = true };
    private static readonly SqlLexis Db2Driver = new();
    private static readonly SqlLexis Informix = new() { BraceComments = true };
    private static readonly SqlLexis MySql = new() { DashesNeedASpace = true, HashComments = true, ExecutableComments = true, BackslashInText = true, BackslashInDouble = true, Backticks = true };
    private static readonly SqlLexis Sqlite = new() { Backticks = true, Brackets = true, ParameterArguments = true };
    private static readonly SqlLexis SqlServer = new() { WideSpaces = true, LineEnds = AnyLineBreak, ExponentTakesADash = true, CurrencySigns = true, NestedComments = true, Brackets = true, DoubledBrackets = true };
    private static readonly SqlLexis Oracle = new() { WideSpaces = true, ChosenDelimiters = true, NationalChosenDelimiters = true };
    private static readonly SqlLexis Firebird = new() { LineEnds = AnyLineBreak, ChosenDelimiters = true };
    private static readonly SqlLexis DuckDb = new() { WideSpaces = true, LineEnds = AnyLineBreak, NestedComments = true, DollarQuotes = true, EscapeText = true };

    private static readonly SqlLexis ClickHouse = new()
    {
        WideSpaces = true,
        HashComments = true,
        HashNeedsASpace = true,
        SlashComments = true,
        NestedComments = true,
        BackslashInText = true,
        BackslashInDouble = true,
        Backticks = true,
        BackslashInBacktick = true,
        DollarQuotes = true,
        DollarTagsAreWords = true,
        CurlyQuotes = true
    };

    private static readonly SqlLexis BigQuery = new()
    {
        WideSpaces = true,
        LineEnds = AnyLineBreak,
        HashComments = true,
        BackslashInText = true,
        BackslashInDouble = true,
        DoubleQuotedText = true,
        NoDoubledQuotes = true,
        Backticks = true,
        RawText = true,
        TripleQuotes = true
    };

    private static readonly SqlLexis Databricks = new()
    {
        WideSpaces = true,
        LineEnds = AnyLineBreak,
        NestedComments = true,
        BackslashInText = true,
        BackslashInDouble = true,
        DoubleQuotedText = true,
        Backticks = true,
        RawText = true
    };

    /// <summary>A linha do banco na tabela.</summary>
    /// <param name="asTheDriver">
    /// No Db2, a leitura do driver da IBM, que divide o envio nos `;` e difere da do banco num ponto: ele encerra o comentário de bloco no primeiro `*/`, mesmo com
    /// outro dentro. Nos outros bancos, a mesma do banco.
    /// </param>
    public static SqlLexis Of(ESqlDialect dialect, bool asTheDriver = false)
        => dialect switch
        {
            ESqlDialect.PostgreSql => PostgreSql,
            ESqlDialect.Db2 => asTheDriver ? Db2Driver : Db2,
            ESqlDialect.Informix => Informix,
            ESqlDialect.MySql => MySql,
            ESqlDialect.Sqlite => Sqlite,
            ESqlDialect.SqlServer => SqlServer,
            ESqlDialect.Oracle => Oracle,
            ESqlDialect.Firebird => Firebird,
            ESqlDialect.DuckDb => DuckDb,
            ESqlDialect.ClickHouse => ClickHouse,
            ESqlDialect.BigQuery => BigQuery,
            ESqlDialect.Databricks => Databricks,
            _ => throw new ArgumentOutOfRangeException(nameof(dialect), dialect, null)
        };

    /// <summary>
    /// RN-PROT-005: as leituras possíveis de um texto, com a da tabela na frente. Quem pergunta se um comando grava passa por todas, porque o Prism não sabe qual
    /// vale; quem só separa os comandos usa a primeira.
    /// </summary>
    public static IReadOnlyList<SqlLexis> ReadingsOf(string sql, ESqlDialect dialect)
    {
        List<SqlLexis> readings = [Of(dialect)];
        foreach (var (sign, others) in Doubts.GetValueOrDefault(dialect, []))
        {
            if (sql.Contains(sign, StringComparison.Ordinal))
                readings = [.. readings.SelectMany(reading => others.Select(other => other(reading)).Prepend(reading))];
        }

        return readings;
    }

    /// <summary>
    /// O que o texto sozinho não decide: quando ele tem o sinal, o banco pode lê-lo de outro jeito, conforme a sessão, a versão do servidor ou o driver. No BigQuery e
    /// no Databricks, também o que não há como conferir sem o serviço.
    /// </summary>
    private static readonly Dictionary<ESqlDialect, (string Sign, Func<SqlLexis, SqlLexis>[] Others)[]> Doubts = new()
    {
        // O driver da IBM, que divide o envio e encerra o comentário no primeiro fecho.
        [ESqlDialect.Db2] = [("/*", [_ => Db2Driver])],
        // Com `standard_conforming_strings` desligado, na sessão (`set_config`), no usuário ou no banco de dados, a barra invertida escapa a aspa em todo texto.
        [ESqlDialect.PostgreSql] = [("\\", [reading => reading with { BackslashInText = true }])],
        [ESqlDialect.MySql] =
        [
            // O `sql_mode` da sessão desliga a barra invertida (`NO_BACKSLASH_ESCAPES`) ou faz do `"..."` um nome (`ANSI_QUOTES`).
            ("\\", [reading => reading with { BackslashInText = false, BackslashInDouble = false }, reading => reading with { BackslashInDouble = false }]),
            // O servidor pula o comentário que pede uma versão maior que a dele, com outro dentro, e o MySQL lê o do MariaDB como um comentário qualquer.
            ("/*!", [reading => reading with { ExecutableComments = false }, reading => reading with { ExecutableComments = false, NestedComments = true }]),
            ("/*M!", [reading => reading with { ExecutableComments = false }, reading => reading with { ExecutableComments = false, NestedComments = true }]),
            // Se a marca de antes está num texto, ou já fechou, o `*/` não fecha nada.
            ("*/*", [reading => reading with { StarBeforeComment = true }]),
            // O MySQL lê o traço de `1.e--` como o do expoente, e executa o que o comentário esconderia; o MariaDB e o MySQL no `1e--`, sem ponto, leem um comentário.
            ("e--", [reading => reading with { ExponentTakesADash = true }]),
            ("E--", [reading => reading with { ExponentTakesADash = true }])
        ],
        [ESqlDialect.Firebird] = [("\r", [reading => reading with { LineEnds = LineFeed }])],
        // As versões novas do DuckDB aceitam a crase como delimitador de nome; nas de hoje ela é um erro.
        [ESqlDialect.DuckDb] = [("`", [reading => reading with { Backticks = true }])],
        [ESqlDialect.ClickHouse] = [("/*", [reading => reading with { NestedComments = false }]), ("#", [reading => reading with { HashNeedsASpace = false }])],
        [ESqlDialect.BigQuery] =
        [
            // A documentação diz que a barra invertida segura a aspa também no texto cru e no nome entre crases.
            ("\\", [reading => reading with { BackslashInRawText = true }, reading => reading with { BackslashInBacktick = true }, reading => reading with { BackslashInRawText = true, BackslashInBacktick = true }]),
            ("\r", [reading => reading with { LineEnds = LineFeed }])
        ],
        [ESqlDialect.Databricks] = [("\\\n", [reading => reading with { LineCommentsContinue = true }]), ("/*+", [reading => reading with { HintsAreCode = true }])]
    };
}
