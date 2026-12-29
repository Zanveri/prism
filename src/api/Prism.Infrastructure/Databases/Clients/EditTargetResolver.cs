using CSharpFunctionalExtensions;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Resources;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-EDIT-002 e 003: o que se edita num resultado, tabela por tabela do `FROM` e coluna por coluna, a partir da leitura do comando
/// (<see cref="EditableSql"/>), das colunas que o banco devolveu e do catálogo de cada tabela. No PostgreSQL de onde vem cada coluna é o
/// banco que diz, na resposta (a tabela e o número da coluna, <see cref="ColumnOrigin"/>); no Db2 e no Informix é a lista do `SELECT`
/// (`*` são as colunas de cada tabela na ordem do catálogo, sem as ocultas (RN-EDIT-025), tabela por tabela, na ordem do `FROM`; a coluna sem
/// tabela é da única tabela que a tem), e o resultado tem de bater com ela (o número de colunas e o nome de cada uma, como o banco os devolve): se não bate, o
/// resultado inteiro é só leitura. No SQLite, no DuckDB e no SQL Server o comando se compara com o catálogo sem a caixa (<see cref="SqlDialectExtensions.SameName"/>),
/// e o alvo leva a grafia do catálogo.
///
/// Cada tabela se edita quando é tabela (e não visão, visão materializada, tabela estrangeira, sinônimo ou apelido), aparece uma vez só no
/// `FROM` (pelo nome: a mesma tabela duas vezes, ou duas de mesmo nome em esquemas diferentes, ficam só leitura) e tem uma chave inteira
/// no resultado, como colunas dela: a primária, ou uma restrição ou índice único sem condição, só de colunas e com todas elas não nulas. A
/// coluna se edita quando vem de uma tabela que se edita e não é calculada no comando, gerada sempre pelo banco, binária, de um tipo que o
/// Prism ainda não converte naquele banco nem, num resultado de junção, uma coluna da chave. Adicionar, duplicar e excluir linha, só no
/// resultado de uma tabela só. O sinônimo (RN-EDIT-026) e a tabela escrita com o banco na frente (RN-EDIT-024) dizem de onde vêm as colunas e qual é a chave,
/// para o "Gerar SQL", e não se editam.
/// </summary>
internal static class EditTargetResolver
{
    /// <summary>Os textos, no idioma do pedido: <c>EditTargetResolver.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(EditTargetResolver));

    private static string Computed => Texts.Get(nameof(Computed));
    private static string GeneratedByTheDatabase => Texts.Get(nameof(GeneratedByTheDatabase));
    private static string UnsupportedType => Texts.Get(nameof(UnsupportedType));
    private static string KeyInAJoin => Texts.Get(nameof(KeyInAJoin));
    private static string Ambiguous => Texts.Get(nameof(Ambiguous));

    /// <param name="catalogs">O que o catálogo achou de cada tabela do `FROM`, na mesma ordem; nulo na que ele não acha como tabela nem visão. Nulo no todo: o catálogo não foi consultado (o resultado inteiro é só leitura).</param>
    /// <param name="virtualKeys">Chaves primárias virtuais escolhidas pelo usuário para tabelas sem chave real no resultado.</param>
    public static Result<EditTarget, DatabaseFailure> Resolve(ESqlDialect dialect, ResultSource source, IReadOnlyList<QueryColumn> columns, IReadOnlyList<EditCatalogTable?>? catalogs, IReadOnlyList<VirtualTableKey>? virtualKeys = null)
    {
        if (source.Reason is not null || source.Tables.Count == 0 || catalogs is null || catalogs.Count != source.Tables.Count)
            return NotEditable(source.Reason ?? EditableSql.UnknownOrigin);

        // O resultado de uma tabela só que o catálogo não achou (um sinônimo que leva aonde não se lê): todas as colunas são dela, e só leitura.
        var origins = catalogs is [null] ? [.. columns.Select(_ => new Origin(0, null, null))] : dialect == ESqlDialect.PostgreSql ? PostgresOrigins(columns, catalogs) : SelectListOrigins(dialect, source, columns, catalogs);
        if (origins is null)
            return NotEditable(EditableSql.UnknownOrigin);

        var join = source.Tables.Count > 1;
        var names = source.Tables.Select((table, index) => catalogs[index]?.Name ?? table.Name.Name).ToList();
        var tables = new List<EditTable>();
        for (var index = 0; index < source.Tables.Count; index++)
        {
            var catalog = catalogs[index];
            var name = names[index];
            var kind = KindOf(catalog);
            var database = source.Tables[index].Name.Database?.Written;
            var reason = kind switch
            {
                _ when database is not null => Texts.Get("OtherDatabaseReason", name),
                _ when catalog?.Kind == EditCatalogTable.Temporary => Texts.Get("TemporaryReason", name),
                EditTableKind.Table when source.Tables[index].Only => Texts.Get("OnlyReason", name),
                EditTableKind.Table => null,
                EditTableKind.View => Texts.Get("ViewReason", name),
                EditTableKind.MaterializedView => Texts.Get("MaterializedViewReason", name),
                EditTableKind.Foreign => Texts.Get("ForeignTableReason", name),
                EditTableKind.Elsewhere => Texts.Get("ElsewhereReason", name),
                // A do banco anexado, que se lê com o nome dele na frente: é uma tabela, mas o nome de duas partes que o Prism escreve é o do banco atual.
                _ when catalog is null && dialect == ESqlDialect.DuckDb => Texts.Get("NotInTheDatabaseReason", name),
                _ => Texts.Get("NotATableReason", name)
            };

            // Duas tabelas do mesmo esquema cujo nome só muda na caixa são duas (o SQL Server que a diferencia); em esquemas diferentes, o nome serve às duas.
            if (reason is null && names.Where((other, position) => other == name || (dialect.SameName(other, name) && catalogs[position]?.Schema != catalog?.Schema)).Count() > 1)
                reason = Texts.Get("AppearsManyTimesReason", name);

            // RN-GRADE-020: a chave pelo nome, para o "Gerar SQL": a que a edição usa, quando ela acha uma; senão, a primeira candidata.
            IReadOnlyList<int> key = [];
            IReadOnlyList<string> keyColumns = kind == EditTableKind.Table || catalog is { Synonym: true } ? CandidateKeys(catalog!).FirstOrDefault()?.Columns ?? [] : [];
            var isVirtualKey = false;
            IReadOnlyList<int> virtualKeyCandidates = [];
            if (reason is null)
            {
                var table = index;
                var tableOrigins = origins.Select(origin => origin.Table == table ? origin.Column : null).ToArray();
                (key, var used, reason) = KeyOf(dialect, name, catalog!, tableOrigins, columns);
                keyColumns = used?.Columns ?? keyColumns;

                if (reason is not null)
                {
                    virtualKeyCandidates = EligibleVirtualKeyColumns(dialect, tableOrigins, columns);
                    if (virtualKeyCandidates.Count > 0 && virtualKeys?.FirstOrDefault(item => item.Table == table) is { Columns.Count: > 0 } requested)
                    {
                        var candidateSet = virtualKeyCandidates.ToHashSet();
                        var chosen = requested.Columns.Distinct().ToList();
                        if (chosen.Count > 0 && chosen.All(candidateSet.Contains))
                        {
                            key = chosen;
                            keyColumns = [.. chosen.Select(position => tableOrigins[position]!.Name)];
                            isVirtualKey = true;
                            reason = null;
                        }
                    }
                }
            }

            tables.Add(new EditTable(catalog?.Schema ?? source.Tables[index].Name.Schema ?? string.Empty, name, key, reason is null, reason, kind, keyColumns, isVirtualKey, virtualKeyCandidates, database));
        }

        var editColumns = columns.Select((column, index) =>
        {
            var (table, origin, why) = origins[index];
            // Num resultado de uma tabela só que não se edita, a calculada também diz o motivo da tabela.
            if (table is not { } position)
                return new EditColumn(null, null, false, why ?? (join || tables[0].Editable ? Computed : tables[0].Reason), true, null, null);

            if (origin is null)
                return new EditColumn(position, null, false, tables[position].Reason, true, null, null);

            var reason = tables[position].Reason ?? ColumnReason(dialect, origin, column);
            if (reason is null && join && tables[position].Key.Any(key => origins[key].Column?.Name == origin.Name))
                reason = KeyInAJoin;

            return new EditColumn(position, origin.Name, reason is null, reason, origin.IsNullable, GenerationOf(dialect, origin), origin.Type, origin.Comment);
        });

        return new EditTarget(tables, [.. editColumns], !join && tables[0].Editable, catalogs.Any(catalog => catalog?.OneAtATime == true));
    }

    /// <summary>
    /// RN-GRADE-020 e RN-PROT-002: o alvo do "Gerar SQL" numa conexão somente leitura. As tabelas, as chaves e as colunas são as de uma conexão comum, e nada
    /// se edita: todas as tabelas e colunas com o motivo, e sem "Adicionar linha", "Duplicar linha" e "Excluir linha". A chave da edição (`Key`) fica como
    /// estava; quem a usaria é o "Salvar", que a conexão recusa.
    /// </summary>
    public static EditTarget ReadOnly(EditTarget target, string reason)
        => target with
        {
            Tables = [.. target.Tables.Select(table => table with { Editable = false, Reason = reason })],
            Columns = [.. target.Columns.Select(column => column with { Editable = false, Reason = reason })],
            RowOperations = false
        };

    /// <summary>O alvo de agora é o mesmo do da consulta: as tabelas, as chaves e o que cada coluna é. É o que o "Salvar" confere no catálogo, dentro da transação.</summary>
    public static bool Same(EditTarget before, EditTarget now)
        => before.RowOperations == now.RowOperations
           && before.OneAtATime == now.OneAtATime
           && before.Tables.Count == now.Tables.Count
           && before.Tables.Zip(now.Tables).All(pair => pair.First.Database == pair.Second.Database && pair.First.Schema == pair.Second.Schema && pair.First.Name == pair.Second.Name && pair.First.Editable == pair.Second.Editable && pair.First.VirtualKey == pair.Second.VirtualKey && pair.First.Key.SequenceEqual(pair.Second.Key))
           && before.Columns.SequenceEqual(now.Columns);

    private static Result<EditTarget, DatabaseFailure> NotEditable(string reason)
        => new DatabaseFailure(EDatabaseFailure.ResultNotEditable, Texts.Get("ReadOnlyDetail", reason), Reason: reason);

    /// <summary>
    /// De onde vem uma coluna do resultado: a tabela (a posição dela no `FROM`) e a coluna dela no catálogo. Sem tabela é coluna
    /// calculada, ou a que não se sabe de que tabela é (`Reason`); com tabela e sem coluna, a tabela é uma que o catálogo não achou.
    /// </summary>
    private readonly record struct Origin(int? Table, ColumnInfo? Column, string? Reason);

    /// <summary>
    /// No PostgreSQL, pelo identificador da tabela e o número da coluna que a resposta do comando traz. A tabela que aparece duas vezes
    /// fica com a primeira posição (as duas ficam só leitura); a coluna de uma tabela que não está no `FROM` é calculada.
    /// </summary>
    private static Origin[] PostgresOrigins(IReadOnlyList<QueryColumn> columns, IReadOnlyList<EditCatalogTable?> catalogs)
        => [.. columns.Select(column =>
        {
            if (column.Origin is not { Table: not 0 } origin)
                return default;

            for (var index = 0; index < catalogs.Count; index++)
            {
                if (catalogs[index] is { } catalog && catalog.Id == origin.Table)
                    return catalog.Columns.FirstOrDefault(info => info.Position == origin.Column) is { } info ? new Origin(index, info, null) : default;
            }

            return default;
        })];

    /// <summary>
    /// No Db2 e no Informix, pela lista do `SELECT`, em que um `*` são as colunas que não são ocultas (RN-EDIT-025). Nulo no todo quando o resultado não bate com ela, quando o qualificador de um `*` não
    /// é de nenhuma tabela do `FROM`, ou quando um `*` passa por uma tabela que o catálogo não achou (não se sabe quantas colunas ela tem):
    /// o Prism não sabe de onde vêm as colunas.
    /// </summary>
    private static Origin[]? SelectListOrigins(ESqlDialect dialect, ResultSource source, IReadOnlyList<QueryColumn> columns, IReadOnlyList<EditCatalogTable?> catalogs)
    {
        var expanded = new List<(Origin Origin, string? Name)>();
        bool AddAllOf(int table)
        {
            if (catalogs[table] is not { } catalog)
                return false;

            expanded.AddRange(catalog.Columns.Where(column => !column.Hidden).Select(column => (new Origin(table, column, null), (string?)column.Name)));

            return true;
        }

        foreach (var item in source.Items)
        {
            switch (item)
            {
                case SelectItem.All:
                    for (var table = 0; table < source.Tables.Count; table++)
                    {
                        if (!AddAllOf(table))
                            return null;
                    }

                    break;
                case SelectItem.AllOf all:
                    if (TableOf(dialect, source, catalogs, all.Qualifier, all.Database) is not { } named || !AddAllOf(named))
                        return null;

                    break;
                case SelectItem.Column { Qualifier.Count: > 0 } column:
                    expanded.Add(QualifiedOrigin(dialect, source, catalogs, column));
                    break;
                case SelectItem.Column column:
                    expanded.Add(UnqualifiedOrigin(dialect, catalogs, column));
                    break;
                default:
                    expanded.Add((default, null));
                    break;
            }
        }

        if (expanded.Count != columns.Count || expanded.Where((item, index) => item.Name is not null && !dialect.SameName(item.Name, columns[index].Name)).Any())
            return null;

        return [.. expanded.Select(item => item.Origin)];
    }

    /// <summary>`tabela.coluna` ou `apelido.coluna`. O qualificador que não é de nenhuma tabela do `FROM` (`sequencia.NEXTVAL`) é coluna calculada.</summary>
    private static (Origin, string?) QualifiedOrigin(ESqlDialect dialect, ResultSource source, IReadOnlyList<EditCatalogTable?> catalogs, SelectItem.Column column)
    {
        if (TableOf(dialect, source, catalogs, column.Qualifier, column.Database) is not { } table)
            return (default, null);

        if (catalogs[table] is not { } catalog)
            return (new Origin(table, null, null), column.OutputName);

        return ColumnOf(dialect, catalog, column.Name) is { } info ? (new Origin(table, info, null), column.OutputName) : (default, null);
    }

    /// <summary>A coluna da tabela com esse nome, a de grafia igual antes; entre duas que só mudam na caixa, nenhuma.</summary>
    private static ColumnInfo? ColumnOf(ESqlDialect dialect, EditCatalogTable catalog, string name)
        => catalog.Columns.FirstOrDefault(info => info.Name == name) ?? (catalog.Columns.Where(info => dialect.SameName(info.Name, name)).Take(2).ToList() is [var only] ? only : null);

    /// <summary>
    /// A coluna sem tabela é da única tabela do `FROM` que tem uma coluna com esse nome. A que está em mais de uma (ou pode estar numa que
    /// o catálogo não achou) não se edita; a que não está em nenhuma é calculada (`TODAY`, `USER`).
    /// </summary>
    private static (Origin, string?) UnqualifiedOrigin(ESqlDialect dialect, IReadOnlyList<EditCatalogTable?> catalogs, SelectItem.Column column)
    {
        var having = Enumerable.Range(0, catalogs.Count).Where(table => catalogs[table] is not { } catalog || ColumnOf(dialect, catalog, column.Name) is not null).ToList();

        // O SQL Server que diferencia a caixa: a coluna de grafia igual, e não a parecida de outra tabela.
        if (dialect == ESqlDialect.SqlServer && having.Any(table => catalogs[table]?.Columns.Any(info => info.Name == column.Name) == true))
            having.RemoveAll(table => catalogs[table]?.Columns.Any(info => info.Name == column.Name) == false);

        return having switch
        {
            [] => (default, null),
            [var only] when catalogs[only] is { } catalog => (new Origin(only, ColumnOf(dialect, catalog, column.Name), null), column.OutputName),
            _ => (new Origin(null, null, Ambiguous), column.OutputName)
        };
    }

    /// <summary>
    /// A tabela do `FROM` que o qualificador nomeia: o apelido, quando ela tem um; sem ele, o nome da tabela, com ou sem o esquema (o do
    /// catálogo, quando ele a achou), e, escrito com o banco na frente (RN-EDIT-024), só a desse banco. A de grafia igual antes; entre duas que só mudam na
    /// caixa, nenhuma. Nulo quando não é nenhuma.
    /// </summary>
    private static int? TableOf(ESqlDialect dialect, ResultSource source, IReadOnlyList<EditCatalogTable?> catalogs, IReadOnlyList<string> qualifier, EditDatabaseName? database)
    {
        bool IsNamed(int index, Func<string?, string?, bool> same)
        {
            var table = source.Tables[index];
            var schema = catalogs[index]?.Schema ?? table.Name.Schema;
            var name = catalogs[index]?.Name ?? table.Name.Name;

            return table.Alias is { } alias ? database is null && qualifier is [var only] && same(only, alias) : IsIn(table.Name.Database, database) && qualifier switch
            {
                [var single] => same(single, name),
                [var owner, var single] => same(owner, schema) && same(single, name),
                _ => false
            };
        }

        for (var index = 0; index < source.Tables.Count; index++)
        {
            if (IsNamed(index, string.Equals))
                return index;
        }

        return Enumerable.Range(0, source.Tables.Count).Where(index => IsNamed(index, (first, second) => dialect.SameName(first, second))).Take(2).ToList() is [var found] ? found : null;
    }

    /// <summary>A tabela é do banco que o qualificador escreveu; o servidor só conta quando os dois o escreveram. Sem banco no qualificador, qualquer uma serve.</summary>
    private static bool IsIn(EditDatabaseName? table, EditDatabaseName? written)
        => written is null || (table?.Name == written.Name && (table.Server is null || written.Server is null || table.Server == written.Server));

    /// <summary>
    /// RN-GRADE-020: o tipo de cada tabela como a tela o lê. A que o catálogo não acha (um sinônimo, um apelido de tabela) e o tipo que ele não conhece são
    /// `other`.
    /// </summary>
    private static string KindOf(EditCatalogTable? catalog)
        => catalog?.Kind is EditTableKind.Table or EditTableKind.View or EditTableKind.MaterializedView or EditTableKind.Foreign or EditTableKind.Elsewhere ? catalog.Kind : EditTableKind.Other;

    /// <summary>As chaves que servem (RN-EDIT-002): a primária antes, e só as de colunas não nulas, pelo que o catálogo diz delas ou pela própria chave.</summary>
    private static List<EditKey> CandidateKeys(EditCatalogTable catalog)
        => [.. catalog.Keys
            .OrderByDescending(key => key.Primary)
            .Where(key => key.Columns.Count > 0 && (key.NeverNull || key.Columns.All(column => catalog.Columns.Any(info => info.Name == column && !info.IsNullable))))];

    /// <summary>A primeira chave da tabela inteira no resultado, como colunas dela, a primária antes, e qual ela é; sem nenhuma, o motivo.</summary>
    private static (IReadOnlyList<int> Key, EditKey? Used, string? Reason) KeyOf(ESqlDialect dialect, string name, EditCatalogTable catalog, ColumnInfo?[] origins, IReadOnlyList<QueryColumn> columns)
    {
        var candidates = CandidateKeys(catalog);
        if (candidates.Count == 0)
            return ([], null, Texts.Get("NoKeyReason", name));

        foreach (var key in candidates)
        {
            var positions = key.Columns.Select(column => Array.FindIndex(origins, origin => origin?.Name == column)).ToList();
            if (positions.Any(position => position < 0))
                continue;

            if (positions.Any(position => EditValues.TypeOf(dialect, origins[position]!.Type, columns[position].Kind) is EEditType.Binary or EEditType.Unsupported))
                continue;

            return (positions, key, null);
        }

        var missing = candidates[0].Columns.Where(column => !origins.Any(origin => origin?.Name == column)).ToList();

        return missing.Count > 0
            ? ([], null, Texts.Get("KeyIncompleteReason", name, string.Join(", ", missing)))
            : ([], null, Texts.Get("KeyUnsupportedTypeReason", name));
    }

    /// <summary>As colunas da tabela presentes no resultado que podem compor uma chave primária virtual (tipos comparáveis/suportados, exceto binários).</summary>
    private static List<int> EligibleVirtualKeyColumns(ESqlDialect dialect, ColumnInfo?[] origins, IReadOnlyList<QueryColumn> columns)
    {
        var eligible = new List<int>();
        for (var position = 0; position < origins.Length; position++)
        {
            if (origins[position] is not { } origin)
                continue;

            if (EditValues.TypeOf(dialect, origin.Type, columns[position].Kind) is EEditType.Binary or EEditType.Unsupported)
                continue;

            eligible.Add(position);
        }

        return eligible;
    }

    /// <summary>
    /// RN-EDIT-016: quem preenche o valor da coluna na linha nova, que o "Duplicar linha" da tela não copia. No PostgreSQL, a coluna cujo padrão é o
    /// próximo valor de uma sequência (`nextval(...)`: o `serial` e o `bigserial`) é "por padrão", como a identidade "por padrão": o banco a preenche
    /// quando o valor não vem. Só no alvo da edição: o catálogo continua a mostrá-la como padrão, e não como coluna gerada (RN-CAT-001).
    /// </summary>
    private static string? GenerationOf(ESqlDialect dialect, ColumnInfo origin)
        => origin.Generated is null && dialect == ESqlDialect.PostgreSql && IsNextValue(origin.DefaultValue) ? ColumnGeneration.ByDefault : origin.Generated;

    /// <summary>O padrão é uma chamada de `nextval`, como o `pg_get_expr` o escreve (`nextval('loja.pedido_id_seq'::regclass)`).</summary>
    private static bool IsNextValue(string? expression)
        => expression?.Trim() is { } text && text.StartsWith("nextval(", StringComparison.OrdinalIgnoreCase) && text.EndsWith(')');

    private static string? ColumnReason(ESqlDialect dialect, ColumnInfo origin, QueryColumn column)
    {
        if (origin.Generated == ColumnGeneration.Always)
            return GeneratedByTheDatabase;

        return EditValues.TypeOf(dialect, origin.Type, column.Kind) switch
        {
            EEditType.Unsupported => UnsupportedType,
            _ => null
        };
    }
}
