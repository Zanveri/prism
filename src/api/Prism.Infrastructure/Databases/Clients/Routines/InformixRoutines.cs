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
    /// <summary>O tamanho de um pedaço de `sysprocbody.data`, em bytes.</summary>
    private const int ChunkBytes = 256;

    /// <summary>Até onde, no fim de um pedaço, o servidor procura um espaço em branco para não cortar uma palavra.</summary>
    private const int BreakBytes = 128;

    /// <summary>
    /// Os tipos dos parâmetros, sem o tamanho e com a direção da saída (`inout decimal`), como o servidor os guarda para separar as sobrecargas. O tamanho vai escrito:
    /// sem ele a coluna chega com os 2.048 bytes do `LVARCHAR`, e a assinatura de mais de 200 parâmetros vinha cortada, sem aviso.
    /// </summary>
    public const string Signature = "('(' || REPLACE(NVL(sysprocedures.paramtypes::LVARCHAR, ''), ',', ', ') || ')')::LVARCHAR(8000)";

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

        return Info(target, head with { Returns = returns, Comment = Documentation(sources[1].Select(row => row[0])) }, declared, Joined([.. sources[0].Select(row => row[0]).OfType<string>()]));
    }

    private static RoutineQuery Body(string key, RoutineHead head)
        => new($"SELECT data FROM sysprocbody WHERE procid = ?::INTEGER AND datakey = '{key}' ORDER BY seqno", head.Key);

    /// <summary>
    /// O código de uma rotina num banco em UTF-8. Quando um caractere não cabe no fim de um pedaço, o servidor corta antes: no último espaço em branco, que passa para o
    /// pedaço seguinte com a palavra, ou no próprio caractere, se não houver espaço por perto. O que sobra ele completa com espaços, e não com o nulo das visões
    /// (<see cref="InformixConnection.Joined"/>), e eles entrariam no meio do código. Num banco de um byte por caractere nada é cortado: o pedaço com acento passa dos 256
    /// bytes em UTF-8, e o texto se junta como está.
    /// </summary>
    private static string Joined(IReadOnlyList<string> chunks)
    {
        var bytes = chunks.Select(Encoding.UTF8.GetBytes).ToList();
        if (bytes.SkipLast(1).Any(chunk => chunk.Length != ChunkBytes) || bytes.Count > 0 && bytes[^1].Length > ChunkBytes)
            return InformixConnection.Joined(chunks);

        return InformixConnection.Joined(bytes.Select((chunk, index) => Encoding.UTF8.GetString(chunk, 0, chunk.Length - (index + 1 < bytes.Count ? Padding(chunk, bytes[index + 1]) : 0))));
    }

    /// <summary>
    /// Quantos dos espaços do fim de um pedaço são do servidor, e não do código. O corte só acontece no meio de um caractere: é o do pedaço seguinte que estaria sobre a
    /// borda deste. O que sobra é do código, que tem espaços antes da palavra (a margem de uma linha). Com vários espaços seguidos pode haver mais de uma conta possível, e
    /// o catálogo não diz qual: vale a que deixa menos espaços.
    /// </summary>
    private static int Padding(ReadOnlySpan<byte> chunk, ReadOnlySpan<byte> next)
    {
        var blanks = chunk.Length - chunk.TrimEnd((byte)' ').Length;
        if (blanks == 0 || next.IsEmpty)
            return 0;

        if (!IsWhiteSpace(next[0]))
            return blanks < next.Length && !next.Slice(1, blanks).ContainsAnyExceptInRange((byte)0x80, (byte)0xBF) && chunk[(ChunkBytes - BreakBytes)..^blanks].IndexOfAny(" \t\n\r"u8) < 0 ? blanks : 0;

        var word = next[1..].IndexOfAny(" \t\n\r"u8) is var end and >= 0 ? next[..(end + 1)] : next;
        for (var size = Math.Min(blanks, word.Length - 1); size > 0; size--)
        {
            if (word[size] is >= 0x80 and <= 0xBF)
                return size;
        }

        return 0;
    }

    private static bool IsWhiteSpace(byte value)
        => value is (byte)' ' or (byte)'\t' or (byte)'\n' or (byte)'\r';

    /// <summary>O texto do `DOCUMENT`: uma linha por frase. Da frase maior que o pedaço o servidor não guarda o resto.</summary>
    private static string? Documentation(IEnumerable<string?> phrases)
        => Blank(string.Join('\n', phrases.OfType<string>().Select(phrase => phrase.TrimEnd('\0', ' '))).TrimEnd('\n'));

    [GeneratedRegex(@"\Aarg\[\d+\]\z", RegexOptions.CultureInvariant)]
    private static partial Regex InventedName();
}
#endif
