using Prism.Infrastructure.Databases.Models;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no ClickHouse: as funções que não são do servidor, em `system.functions`. Elas não têm banco: valem no servidor inteiro, e aparecem no banco da
/// conexão (`currentDatabase()`), que está sempre na árvore. A em SQL é uma expressão (`(x, k) -> x * k`), sem tipo nenhum, e o servidor guarda o `CREATE FUNCTION`
/// dela; a executável e a em WebAssembly são de arquivos do servidor, e não têm texto.
/// </summary>
internal sealed partial class ClickHouseRoutines : RoutineCatalog
{
    public const string ObjectsSql = @"SELECT name AS object_name,
                                              'function' AS object_kind,
                                              CAST(NULL AS Nullable(Int64)) AS estimated_rows,
                                              NULLIF(description, '') AS object_comment
                                         FROM system.functions
                                        WHERE currentDatabase() = ?
                                          AND origin <> 'System'
                                        ORDER BY name";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind != RoutineKind.Function ? null : new($@"SELECT name AS routine_key,
                                                                      CAST(NULL AS Nullable(String)) AS identifier,
                                                                      CAST(NULL AS Nullable(String)) AS signature,
                                                                      CASE origin WHEN 'SQLUserDefined' THEN 'SQL' ELSE toString(origin) END AS language,
                                                                      CAST(NULL AS Nullable(String)) AS returns,
                                                                      NULLIF(description, '') AS comment,
                                                                      '{RoutineDefinitionMissing.External}' AS missing,
                                                                      create_query AS create_query
                                                                 FROM system.functions
                                                                WHERE currentDatabase() = ?
                                                                  AND name = ?
                                                                  AND origin <> 'System'", target.Schema, target.Name);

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

    [GeneratedRegex(@"`[^`]+`|\w+", RegexOptions.CultureInvariant)]
    private static partial Regex Name();
}
