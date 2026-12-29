namespace Prism.Infrastructure.Databases.Models;

/// <summary>
/// RN-EDIT-003: uma tabela do `FROM` como o comando a escreveu, já com os nomes como o banco os guarda (sem aspas, o PostgreSQL e o
/// Informix guardam em minúsculas, e o Db2 em maiúsculas). `Schema` nulo é o esquema atual da sessão (Db2), o dono que o banco
/// resolver (Informix) ou o caminho de busca (PostgreSQL). `Written` é o nome entre aspas, como o PostgreSQL o resolve (`to_regclass`).
/// </summary>
/// <param name="Database">RN-EDIT-024: o banco que o comando escreveu na frente dela (Informix); nulo quando não escreveu nenhum, que é o banco da sessão.</param>
/// <param name="OwnerInCapitalsInAnsi">
/// RN-EDIT-003: no Informix, o dono foi escrito sem aspas, e `Schema` o traz em minúsculas. Num banco criado com `MODE ANSI` ele vale em maiúsculas, e só o
/// catálogo diz de que modo é o banco. O dono entre aspas, duplas ou simples, e o `informix`, com aspas ou sem elas, valem como estão em qualquer um.
/// </param>
/// <param name="CurrentSchema">
/// RN-EDIT-003: o esquema atual (no Informix, o usuário) da sessão que leu o resultado (<see cref="SessionPlace"/>), para a consulta que vai em outra conexão;
/// nulo quando vale o da própria conexão que consulta.
/// </param>
public sealed record EditTableName(string? Schema, string Name, string Written, EditDatabaseName? Database = null, bool OwnerInCapitalsInAnsi = false, string? CurrentSchema = null)
{
    /// <summary>O esquema em que a tabela se procura: o escrito, ou o atual da sessão que a leu; nulo é o atual da conexão que consulta.</summary>
    public string? SchemaOrCurrent => Schema ?? CurrentSchema;
}

/// <summary>RN-EDIT-024: o banco escrito na frente de uma tabela no Informix, `banco:` ou `banco@servidor:`, com os nomes como o banco os guarda.</summary>
/// <param name="Server">O servidor; nulo quando o comando não o escreveu, que é o da sessão.</param>
public sealed record EditDatabaseName(string Name, string? Server)
{
    /// <summary>
    /// Como se escreve na frente da tabela, sem os dois pontos. É a única forma em que ele entra num comando (o nome de um banco não pode ser parâmetro): o
    /// nome só de letras minúsculas do ASCII, dígitos, `_` e `$`, que não começa por dígito, sai como está; qualquer outro, entre aspas duplas, com a de
    /// dentro dobrada.
    /// </summary>
    public string Written => Server is null ? Escaped(Name) : $"{Escaped(Name)}@{Escaped(Server)}";

    private static string Escaped(string name)
        => IsPlain(name) ? name : $"\"{name.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";

    private static bool IsPlain(string name)
        => name.Length > 0 && (char.IsAsciiLetterLower(name[0]) || name[0] == '_') && name.All(character => char.IsAsciiLetterLower(character) || char.IsAsciiDigit(character) || character is '_' or '$');
}

/// <summary>
/// RN-EDIT-003 e 010: as tabelas que o catálogo da edição consulta: as do `FROM`, como o comando as escreveu, na ordem dele, e os
/// identificadores das tabelas de onde a resposta do comando diz que vêm as colunas (PostgreSQL; vazio nos outros).
/// </summary>
public sealed record EditTables(IReadOnlyList<EditTableName> Names, IReadOnlyList<long> Relations);

/// <summary>
/// RN-EDIT-002 e 010: o que o catálogo diz de uma tabela do `FROM`, numa consulta só para a edição: o tipo dela (`table`, `view`,
/// `materializedView`, `foreign`, `other` ou <see cref="Elsewhere"/>), as colunas e as chaves (a primária primeiro).
/// </summary>
/// <param name="Id">O identificador da tabela no banco, quando a resposta do comando diz de onde vem cada coluna por ele (PostgreSQL).</param>
/// <param name="OneAtATime">RN-EDIT-012: o banco não tem log de transação.</param>
/// <param name="Synonym">RN-EDIT-026: é um sinônimo (ou o apelido de tabela do Db2), com o esquema e o nome dele, e as colunas e as chaves são as da tabela a que ele leva.</param>
public sealed record EditCatalogTable(string Schema, string Name, string Kind, long? Id, bool OneAtATime, IReadOnlyList<ColumnInfo> Columns, IReadOnlyList<EditKey> Keys, bool Synonym = false)
{
    /// <summary>
    /// RN-SQL-024: a tabela que o comando leu (PostgreSQL, pelo identificador), escrita sem esquema, a que o nome não leva mais na sessão
    /// do resultado: o caminho de busca dela mudou depois do comando. Não se edita.
    /// </summary>
    public const string Elsewhere = "elsewhere";

    /// <summary>RN-EDIT-003: a tabela temporária do DuckDB, que cobre a de mesmo nome da `main`, mesmo escrita com o esquema. Não se edita.</summary>
    public const string Temporary = "temporary";
}

/// <summary>Uma chave primária, restrição única ou índice único sem condição e só de colunas, com as colunas na ordem dela.</summary>
/// <param name="NeverNull">O banco nunca guarda nulo nela, mesmo que o catálogo diga que a coluna aceita (a `INTEGER PRIMARY KEY` do SQLite, que é o número da linha).</param>
public sealed record EditKey(string Name, bool Primary, IReadOnlyList<string> Columns, bool NeverNull = false);
