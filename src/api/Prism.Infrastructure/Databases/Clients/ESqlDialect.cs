namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// De que banco é o comando que o <see cref="SqlText"/> lê: muda o que é comentário, o que é texto (a tabela é a <see cref="SqlLexis"/>) e o que é
/// controle de transação. É interno desta pasta, e não um modelo: só os drivers o informam. Cada banco tem o seu: um que caísse nas regras de outro
/// leria como texto ou comentário o que o banco executa (RN-PROT-005).
/// </summary>
internal enum ESqlDialect
{
    PostgreSql,

    /// <summary>Comentário de bloco pode ter outro dentro, como no PostgreSQL; não há `$marca$`, e um comando que começa por `BEGIN` e continua é um bloco composto.</summary>
    Db2,

    /// <summary>Comentário também entre chaves (`{ ... }`); o de bloco não tem outro dentro, e não há `$marca$`.</summary>
    Informix,

    /// <summary>MySQL e MariaDB. Identificador entre crases (`` `...` ``), comentário de linha `#` além de `--`, comentário de bloco não aninhado e escape por barra invertida em textos.</summary>
    MySql,

    Sqlite,

    /// <summary>O único em que um envio tem vários comandos sem `;` entre eles.</summary>
    SqlServer,

    Oracle,
    Firebird,
    DuckDb,
    ClickHouse,
    BigQuery,
    Databricks
}

internal static class SqlDialectExtensions
{
    /// <summary>
    /// O banco usa as regras do Db2 no que não é léxico nem leitura: o nome sem aspas em maiúsculas, o valor e o parâmetro da edição e da carga e a função
    /// `TABLE (...)`, que não é lida em páginas. Os motores do driver gerenciado seguem com elas, por escrito e num lugar só, até terem as próprias.
    /// </summary>
    public static bool UsesDb2Rules(this ESqlDialect dialect)
        => dialect is not (ESqlDialect.PostgreSql or ESqlDialect.Informix or ESqlDialect.MySql);

    /// <summary>O banco em que `"..."` é um texto (sempre, ou como a sessão vem): o nome que o Prism escreve vai entre crases.</summary>
    public static bool QuotesNamesWithBackticks(this ESqlDialect dialect)
        => dialect is ESqlDialect.MySql or ESqlDialect.BigQuery or ESqlDialect.Databricks;

    /// <summary>
    /// RN-TABELA-002: o banco tem esquemas, e o nome de uma tabela leva o dela. O Firebird não tem: o `PUBLIC` que o navegador mostra é só o lugar das tabelas na
    /// árvore, e um comando com ele na frente é recusado pelo banco.
    /// </summary>
    public static bool HasSchemas(this ESqlDialect dialect)
        => dialect != ESqlDialect.Firebird;

    /// <summary>
    /// RN-EDIT-003: os dois nomes são o mesmo. No SQLite, no DuckDB e no SQL Server a caixa não conta, nem entre aspas, e o nome fica guardado como foi escrito:
    /// quem compara o comando com o catálogo tem de ignorá-la. Os dois primeiros só igualam as letras do ASCII. No SQL Server quem diz é a collation do banco, e a que
    /// diferencia a caixa aceita dois nomes que só mudam nela: a grafia exata vale antes, e entre duas parecidas não se escolhe.
    /// </summary>
    public static bool SameName(this ESqlDialect dialect, string? first, string? second)
        => first == second || first is not null && second is not null && dialect switch
        {
            ESqlDialect.SqlServer => first.Equals(second, StringComparison.OrdinalIgnoreCase),
            ESqlDialect.Sqlite or ESqlDialect.DuckDb => first.Length == second.Length && first.Zip(second).All(pair => pair.First == pair.Second || char.IsAsciiLetter(pair.First) && char.IsAsciiLetter(pair.Second) && (pair.First | ' ') == (pair.Second | ' ')),
            _ => false
        };

    /// <summary>
    /// RN-EDIT-003: o banco em que a sessão tem tabelas e bancos que nenhuma outra conexão vê (a tabela temporária, o arquivo do `ATTACH`, o `USE`): depois de um
    /// comando assim, só ela sabe de que tabela é um nome.
    /// </summary>
    public static bool NamesBelongToTheSession(this ESqlDialect dialect)
        => dialect is ESqlDialect.Sqlite or ESqlDialect.DuckDb;

    /// <summary>RN-EDIT-003: o banco em que o esquema É o banco: o `USE` troca os dois de uma vez, e a aba se abre no esquema.</summary>
    public static bool SchemaIsTheDatabase(this ESqlDialect dialect)
        => dialect is ESqlDialect.MySql or ESqlDialect.ClickHouse;

    /// <summary>O banco em que `BEGIN` seguido de mais alguma coisa pode começar um bloco (`BEGIN ... END`). No SQLite, no DuckDB e no ClickHouse ele só abre transação.</summary>
    public static bool HasBlocks(this ESqlDialect dialect)
        => dialect.UsesDb2Rules() && dialect is not (ESqlDialect.Sqlite or ESqlDialect.DuckDb or ESqlDialect.ClickHouse);
}
