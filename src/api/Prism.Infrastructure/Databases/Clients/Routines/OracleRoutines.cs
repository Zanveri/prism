using Prism.Infrastructure.Databases.Models;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no Oracle: `ALL_OBJECTS`, `ALL_ARGUMENTS` e `ALL_SOURCE`. O nome é único no esquema; o que tem sobrecarga são as rotinas de dentro de um
/// package, que a lista não mostra: o package é uma linha só. O `ALL_SOURCE` guarda o texto por linha, cada uma com a quebra dela, a partir do tipo: falta o
/// `CREATE OR REPLACE`. O do package é a especificação e o corpo, separados pela barra, como num script.
/// </summary>
internal sealed partial class OracleRoutines : RoutineCatalog
{
    private const string Create = "CREATE OR REPLACE ";

    public override RoutineQuery Heads(RoutineTarget target)
        => new($@"SELECT o.OBJECT_NAME AS routine_key,
                         CAST(NULL AS VARCHAR2(1)) AS identifier,
                         CAST(NULL AS VARCHAR2(1)) AS signature,
                         'PL/SQL' AS language,
                         (SELECT MAX({Type}) FROM ALL_ARGUMENTS a WHERE a.OWNER = o.OWNER AND a.OBJECT_ID = o.OBJECT_ID AND a.PACKAGE_NAME IS NULL AND a.POSITION = 0 AND a.DATA_LEVEL = 0) AS returns,
                         CAST(NULL AS VARCHAR2(1)) AS object_comment,
                         '{RoutineDefinitionMissing.NoPermission}' AS missing
                    FROM ALL_OBJECTS o
                   WHERE o.OWNER = ?
                     AND o.OBJECT_NAME = ?
                     AND o.OBJECT_TYPE = '{target.Kind.ToUpperInvariant()}'", target.Schema, target.Name);

    /// <summary>
    /// A rotina sem parâmetro tem uma linha com o tipo nulo. O `DATA_LEVEL` maior que zero é um campo de um parâmetro composto. O padrão não vem: o `DEFAULT_VALUE`
    /// do catálogo é sempre nulo (só o `DEFAULTED` diz que há um), e ele se lê no código.
    /// </summary>
    public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT a.ARGUMENT_NAME AS name,
                                                                     {Type} AS type,
                                                                     CASE a.IN_OUT WHEN 'OUT' THEN 'out' WHEN 'IN/OUT' THEN 'inout' ELSE 'in' END AS argument_mode,
                                                                     CAST(NULL AS VARCHAR2(1)) AS default_value
                                                                FROM ALL_ARGUMENTS a
                                                               WHERE a.OWNER = ?
                                                                 AND a.OBJECT_NAME = ?
                                                                 AND a.PACKAGE_NAME IS NULL
                                                                 AND a.DATA_LEVEL = 0
                                                                 AND a.POSITION > 0
                                                                 AND a.DATA_TYPE IS NOT NULL
                                                               ORDER BY a.SEQUENCE", target.Schema, head.Key);

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => target.Kind == RoutineKind.Package ? [Source("PACKAGE", target, head), Source("PACKAGE BODY", target, head)] : [Source(target.Kind.ToUpperInvariant(), target, head)];

    /// <summary>
    /// O texto embrulhado (`wrapped`) está cifrado. Se só o corpo do package está, a especificação continua legível, e o corpo sai como o banco o guarda, que ainda
    /// recria o package.
    /// </summary>
    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var parts = sources.Select(rows => string.Concat(rows.Select(row => row[0]))).Where(part => !string.IsNullOrWhiteSpace(part)).ToList();
        if (parts.Count > 0 && parts.All(part => Wrapped().IsMatch(part)))
            return Info(target, head with { Missing = RoutineDefinitionMissing.Encrypted }, parameters, null);

        return Info(target, head, parameters, string.Join("\n/\n\n", parts.Select(part => Create + part.TrimEnd('\n'))));
    }

    /// <summary>O tipo do usuário, o do `%ROWTYPE` e o de um package têm dono e nome; o `PLS_TYPE` é o tipo do PL/SQL que o `DATA_TYPE` esconde (`PLS_INTEGER`, `BOOLEAN`).</summary>
    private const string Type = "CASE WHEN a.TYPE_NAME IS NOT NULL THEN CASE WHEN a.TYPE_OWNER IS NOT NULL THEN a.TYPE_OWNER || '.' END || a.TYPE_NAME || CASE WHEN a.TYPE_SUBNAME IS NOT NULL THEN '.' || a.TYPE_SUBNAME WHEN a.DATA_TYPE = 'PL/SQL RECORD' THEN '%ROWTYPE' END ELSE COALESCE(a.PLS_TYPE, a.DATA_TYPE) END";

    private static RoutineQuery Source(string type, RoutineTarget target, RoutineHead head)
        => new("SELECT TEXT FROM ALL_SOURCE WHERE OWNER = ? AND NAME = ? AND TYPE = ? ORDER BY LINE", target.Schema, head.Key, type);

    [GeneratedRegex("""\A\s*(?:PROCEDURE|FUNCTION|PACKAGE(?:\s+BODY)?)\s+(?:"[^"]+"|[^\s"]+)\s+wrapped\s""", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex Wrapped();
}
