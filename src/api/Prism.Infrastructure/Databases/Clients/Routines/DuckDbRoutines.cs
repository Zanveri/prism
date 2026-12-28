using Prism.Infrastructure.Databases.Models;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no DuckDB: as macros do usuário, no `duckdb_functions()`, do banco da conexão. A macro com sobrecarga é uma rotina só, criada num comando só,
/// com uma linha do catálogo por versão. O DuckDB guarda a expressão e os nomes dos parâmetros: o `CREATE MACRO` é montado aqui, e sai sem o valor padrão dos
/// parâmetros, que o catálogo não diz. Por isso ele não leva `OR REPLACE`: executado como está, não troca a macro por outra sem o padrão.
/// </summary>
internal sealed partial class DuckDbRoutines : RoutineCatalog
{
    private const string UserMacros = "database_name = current_database() AND NOT internal AND function_type IN ('macro', 'table_macro')";

    public const string ObjectsSql = $@"SELECT function_name AS object_name,
                                               'function' AS object_kind,
                                               CAST(NULL AS BIGINT) AS estimated_rows,
                                               MAX(comment) AS object_comment,
                                               CAST(NULL AS VARCHAR) AS signature,
                                               CAST(function_oid AS VARCHAR) AS identifier
                                          FROM duckdb_functions()
                                         WHERE schema_name = ?
                                           AND {UserMacros}
                                         GROUP BY function_name, function_oid
                                         ORDER BY function_name, function_oid";

    /// <summary>As macros de cada esquema, para a contagem da lista dos esquemas.</summary>
    public const string CountSql = $"SELECT schema_name, COUNT(DISTINCT function_oid) AS routines FROM duckdb_functions() WHERE {UserMacros} GROUP BY schema_name";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind != RoutineKind.Function ? null : new($@"SELECT CAST(function_oid AS VARCHAR) AS key,
                                                                      CAST(function_oid AS VARCHAR) AS identifier,
                                                                      CAST(NULL AS VARCHAR) AS signature,
                                                                      'SQL' AS language,
                                                                      CASE WHEN bool_or(function_type = 'table_macro') THEN 'TABLE' END AS returns,
                                                                      MAX(comment) AS comment,
                                                                      '{RoutineDefinitionMissing.NotStored}' AS missing
                                                                 FROM duckdb_functions()
                                                                WHERE schema_name = ?
                                                                  AND function_name = ?
                                                                  AND {UserMacros}
                                                                GROUP BY function_oid
                                                                ORDER BY function_oid", target.Schema, target.Name);

    public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
        => null;

    /// <summary>As versões da macro, com os nomes e os tipos separados pelo caractere de controle que não cabe num nome: a lista do DuckDB não chega como texto.</summary>
    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [new($@"SELECT macro_definition,
                          function_type,
                          array_to_string(parameters, chr(31)) AS parameters,
                          array_to_string(list_transform(parameter_types, lambda type: COALESCE(type, '')), chr(31)) AS types,
                          len(parameters) AS parameter_count
                     FROM duckdb_functions()
                    WHERE function_oid = CAST(? AS BIGINT)
                      AND {UserMacros}", head.Key)];

    /// <summary>Os parâmetros são os da versão com mais deles: as outras são o mesmo nome com menos.</summary>
    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var versions = sources[0].Select(row => (Definition: row[0], IsTable: row[1] == "table_macro", Parameters: Split(row))).ToList();
        if (versions.Count == 0 || versions.Any(version => string.IsNullOrWhiteSpace(version.Definition)))
            return Info(target, head, [], null);

        var bodies = versions.Select(version => $"({string.Join(", ", version.Parameters.Select(parameter => parameter.Type is { } type ? $"{Quoted(parameter.Name)} {type}" : Quoted(parameter.Name)))}) AS {(version.IsTable ? "TABLE " : string.Empty)}{version.Definition}");
        var definition = $"CREATE MACRO {Quoted(target.Schema)}.{Quoted(target.Name)}{string.Join(",\n    ", bodies)}";
        var largest = versions.MaxBy(version => version.Parameters.Count).Parameters;
        var note = largest.Count == 0 ? RoutineDefinitionNote.Assembled : RoutineDefinitionNote.AssembledWithoutDefaults;

        return Info(target, head, Numbered(largest.Select(parameter => ((string?)parameter.Name, parameter.Type, RoutineParameterMode.In, (string?)null))), definition) with { DefinitionNote = note };
    }

    private static List<(string Name, string? Type)> Split(IReadOnlyList<string?> row)
    {
        if (row[4] is null or "0")
            return [];

        var names = (row[2] ?? string.Empty).Split('\u001f');
        var types = (row[3] ?? string.Empty).Split('\u001f');

        return [.. names.Select((name, index) => (name, index < types.Length ? Blank(types[index]) : null))];
    }

    private static string Quoted(string name)
        => Plain().IsMatch(name) ? name : $"\"{name.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";

    [GeneratedRegex(@"\A[a-z_][a-z0-9_]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex Plain();
}
