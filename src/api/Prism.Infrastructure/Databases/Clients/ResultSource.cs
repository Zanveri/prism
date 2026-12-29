using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-EDIT-002 e 003: o que o texto do comando diz sobre a edição do resultado, sem consultar o banco. Ou o resultado inteiro é só
/// leitura (`Reason`), ou ele lê as tabelas do `FROM` (`Tables`, na ordem em que aparecem, com o apelido de cada uma; mais de uma é
/// junção), e cada item da lista do `SELECT` diz de onde vem.
/// </summary>
internal sealed record ResultSource(string? Reason, IReadOnlyList<FromTable> Tables, IReadOnlyList<SelectItem> Items)
{
    public static ResultSource ReadOnly(string reason)
        => new(reason, [], []);
}

/// <summary>Uma tabela do `FROM`, `[esquema.]tabela [[AS] apelido]`, com os nomes como o banco os guarda.</summary>
/// <param name="Only">RN-EDIT-024: escrita com `ONLY (...)` (Informix): o resultado não traz as linhas das subtabelas dela.</param>
internal sealed record FromTable(EditTableName Name, string? Alias, bool Only = false);

/// <summary>Um item da lista do `SELECT`, com os nomes como o banco os guarda.</summary>
internal abstract record SelectItem
{
    /// <summary>`*`: as colunas de cada tabela, na ordem do catálogo, tabela por tabela, na ordem do `FROM`.</summary>
    public sealed record All : SelectItem;

    /// <summary>`tabela.*` ou `apelido.*`; `Database` é o banco escrito na frente da tabela (Informix, RN-EDIT-024).</summary>
    public sealed record AllOf(IReadOnlyList<string> Qualifier, EditDatabaseName? Database = null) : SelectItem;

    /// <summary>`[tabela.]coluna [[AS] nome]`: `OutputName` é o nome com que o banco devolve a coluna; `Database`, o banco escrito na frente da tabela.</summary>
    public sealed record Column(IReadOnlyList<string> Qualifier, string Name, string OutputName, EditDatabaseName? Database = null) : SelectItem;

    /// <summary>Qualquer outra coisa: expressão, função, constante.</summary>
    public sealed record Computed : SelectItem;
}
