#if PRISM_IBM_DRIVER
using Prism.Infrastructure.Databases.Models;
using System.Text;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no Informix: `sysprocedures`, `sysproccolumns` e `sysprocbody`. O `procid` separa as sobrecargas. O texto vem em pedaços de 256 bytes
/// (`datakey` 'T'), como o das visões, e o da rotina externa é a declaração dela (`EXTERNAL NAME`). O catálogo não guarda o padrão de um parâmetro: ele só
/// aparece no código.
/// </summary>
internal sealed partial class InformixRoutines : RoutineCatalog
{
    /// <summary>O tamanho de um pedaço de `sysprocbody.data`. O texto do `DOCUMENT` tem uma linha por frase, e só a frase maior que isso continua na linha seguinte.</summary>
    private const int ChunkBytes = 256;

    /// <summary>Os tipos dos parâmetros, sem o tamanho e com a direção da saída (`inout decimal`), como o servidor os guarda para separar as sobrecargas.</summary>
    public const string Signature = "'(' || REPLACE(NVL(sysprocedures.paramtypes::LVARCHAR, ''), ',', ', ') || ')'";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT sysprocedures.procid::VARCHAR(20) AS key,
                                                                     sysprocedures.procid::VARCHAR(20) AS identifier,
                                                                     {Signature} AS signature,
                                                                     (SELECT TRIM(sysroutinelangs.langname) FROM sysroutinelangs WHERE sysroutinelangs.langid = sysprocedures.langid) AS language,
                                                                     CAST(NULL AS VARCHAR(1)) AS returns,
                                                                     CAST(NULL AS VARCHAR(1)) AS comment,
                                                                     TRIM(CASE WHEN sysprocedures.externalname IS NULL THEN '{RoutineDefinitionMissing.NotStored}' ELSE '{RoutineDefinitionMissing.External}' END) AS missing
                                                                FROM sysprocedures
                                                               WHERE sysprocedures.owner = ?
                                                                 AND sysprocedures.procname = ?
                                                                 AND sysprocedures.isproc = '{(target.Kind == RoutineKind.Procedure ? 't' : 'f')}'
                                                                 AND sysprocedures.mode IN ({InformixConnection.RoutineModes})
                                                               ORDER BY sysprocedures.procid", target.Schema, target.Name);

    /// <summary>`paramattr`: 1 é entrada, 2 é entrada e saída, 3 e 5 são o que ela devolve, e 4 é saída. Os do retorno vêm antes no catálogo.</summary>
    public override RoutineQuery Parameters(RoutineTarget target, RoutineHead head)
        => new($@"SELECT sysproccolumns.paramname AS name,
                         {InformixConnection.TypeSql("sysproccolumns.paramtype", "sysproccolumns.paramlen", "sysproccolumns.paramxid")} AS type,
                         TRIM(CASE sysproccolumns.paramattr WHEN 2 THEN 'inout' WHEN 3 THEN 'return' WHEN 4 THEN 'out' WHEN 5 THEN 'return' ELSE 'in' END) AS mode,
                         CAST(NULL AS VARCHAR(1)) AS default_value,
                         CASE WHEN sysproccolumns.paramattr IN (3, 5) THEN 1 ELSE 0 END AS is_returned,
                         sysproccolumns.paramid AS position
                    FROM sysproccolumns
                   WHERE sysproccolumns.procid = ?::INTEGER
                   ORDER BY 5, 6", head.Key);

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [Body("T", head), Body("D", head)];

    /// <summary>O parâmetro sem nome de uma rotina externa vem com um nome que o servidor inventa (`arg[0]`).</summary>
    public override IReadOnlyList<RoutineParameterInfo> ReadParameters(RoutineHead head, IReadOnlyList<IReadOnlyList<string?>> rows)
        => Numbered(rows.Select(row => (row[0] is { } name && InventedName().IsMatch(name) ? null : Blank(row[0]), Blank(row[1]), row[2]!, Blank(row[3]))));

    /// <summary>O retorno está entre as colunas: o que é um só, e sem nome, é o tipo do retorno, e não uma coluna dele.</summary>
    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var returned = parameters.Where(parameter => parameter.Mode == RoutineParameterMode.Return).ToList();
        var returns = returned.Count == 0 ? null : string.Join(", ", returned.Select(parameter => parameter.Type));
        IReadOnlyList<RoutineParameterInfo> declared = returned is [{ Name: null }] ? [.. parameters.Except(returned)] : parameters;

        return Info(target, head with { Returns = returns, Comment = Documentation(sources[1].Select(row => row[0])) }, declared, InformixConnection.Joined(sources[0].Select(row => row[0]).OfType<string>()));
    }

    private static RoutineQuery Body(string key, RoutineHead head)
        => new($"SELECT data FROM sysprocbody WHERE procid = ?::INTEGER AND datakey = '{key}' ORDER BY seqno", head.Key);

    private static string? Documentation(IEnumerable<string?> chunks)
    {
        var text = new StringBuilder();
        foreach (var chunk in chunks.OfType<string>())
        {
            var phrase = chunk.TrimEnd('\0', ' ');
            text.Append(phrase);
            if (Encoding.UTF8.GetByteCount(phrase) < ChunkBytes - 3)
                text.Append('\n');
        }

        return Blank(text.ToString().TrimEnd('\n'));
    }

    [GeneratedRegex(@"\Aarg\[\d+\]\z", RegexOptions.CultureInvariant)]
    private static partial Regex InventedName();
}
#endif
