using Prism.Infrastructure.Databases.Models;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no ClickHouse: as funções que não são do servidor, em `system.functions`. Elas não têm banco: valem no servidor inteiro, e aparecem no banco da
/// conexão (`currentDatabase()`), que está sempre na árvore. A em SQL é uma expressão (`(x, k) -> x * k`), sem tipo nenhum, e o servidor guarda o `CREATE FUNCTION`
/// dela; a executável e a em WebAssembly são de arquivos do servidor, e não têm texto. As colunas do catálogo são as da versão do servidor: a que falta faria falhar a
/// lista e também a árvore inteira, que conta as rotinas.
/// </summary>
internal sealed partial class ClickHouseRoutines(string serverVersion) : RoutineCatalog
{
    private static readonly Version FirstWithOrigin = new(21, 11);
    private static readonly Version FirstWithDescription = new(22, 9);

    /// <summary>A versão do `version()`: `22.8.21.38`. A que não se reconhece é tratada como nova.</summary>
    private readonly Version _version = VersionText().Match(serverVersion) is { Success: true } match
        ? new Version(int.Parse(match.Groups[1].ValueSpan, CultureInfo.InvariantCulture), int.Parse(match.Groups[2].ValueSpan, CultureInfo.InvariantCulture))
        : FirstWithDescription;

    /// <summary>As funções que não são do servidor. Antes da 21.11 o catálogo não diz quais são, e a lista vem vazia.</summary>
    private string User => _version >= FirstWithOrigin ? "origin <> 'System'" : "1 = 0";

    /// <summary>O `toString`: o `CASE` da 22.8 não compara o enum da coluna com um texto.</summary>
    private string Origin => _version >= FirstWithOrigin ? "CASE toString(origin) WHEN 'SQLUserDefined' THEN 'SQL' ELSE toString(origin) END" : "'SQL'";

    private string CreateQuery => _version >= FirstWithOrigin ? "create_query" : "''";

    private string Description => _version >= FirstWithDescription ? "NULLIF(description, '')" : "CAST(NULL AS Nullable(String))";

    public string CountSql => $"(SELECT COUNT() FROM system.functions WHERE {User})";

    public string ObjectsSql => $@"SELECT name AS object_name,
                                          'function' AS object_kind,
                                          CAST(NULL AS Nullable(Int64)) AS estimated_rows,
                                          {Description} AS object_comment
                                     FROM system.functions
                                    WHERE currentDatabase() = ?
                                      AND {User}
                                    ORDER BY name";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind != RoutineKind.Function ? null : new($@"SELECT name AS routine_key,
                                                                      CAST(NULL AS Nullable(String)) AS identifier,
                                                                      CAST(NULL AS Nullable(String)) AS signature,
                                                                      {Origin} AS language,
                                                                      CAST(NULL AS Nullable(String)) AS returns,
                                                                      {Description} AS comment,
                                                                      '{RoutineDefinitionMissing.External}' AS missing,
                                                                      {CreateQuery} AS create_query
                                                                 FROM system.functions
                                                                WHERE currentDatabase() = ?
                                                                  AND name = ?
                                                                  AND {User}", target.Schema, target.Name);

    public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
        => null;

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [];

    /// <summary>O catálogo só tem os nomes dentro do código, antes da seta: `x -> ...` ou `(x, k, b) -> ...`.</summary>
    public override IReadOnlyList<RoutineParameterInfo> ReadParameters(RoutineHead head, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var lambda = Lambda().Match(head.Details[0] ?? string.Empty);

        return lambda.Success ? Numbered(Name().Matches(lambda.Groups["names"].Value).Select(name => ((string?)name.Value.Trim('`'), (string?)null, RoutineParameterMode.In, (string?)null))) : [];
    }

    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
        => Info(target, head, parameters, head.Details[0]);

    [GeneratedRegex(@"\ACREATE\s+FUNCTION\s+(?:`[^`]+`|\S+)\s+AS\s+(?:\((?<names>[^)]*)\)|(?<names>`[^`]+`|\w+))\s*->", RegexOptions.CultureInvariant)]
    private static partial Regex Lambda();

    [GeneratedRegex(@"\A(\d{1,4})\.(\d{1,4})", RegexOptions.CultureInvariant)]
    private static partial Regex VersionText();

    [GeneratedRegex(@"`[^`]+`|\w+", RegexOptions.CultureInvariant)]
    private static partial Regex Name();
}
