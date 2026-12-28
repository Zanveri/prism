#if PRISM_IBM_DRIVER
using Prism.Infrastructure.Databases.Models;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no Db2: `SYSCAT.ROUTINES` e `SYSCAT.ROUTINEPARMS`, só as rotinas de fora dos módulos. O nome específico (`SPECIFICNAME`) é único no esquema, e
/// é ele que separa as sobrecargas. O catálogo guarda o `CREATE` inteiro da rotina em SQL; a externa, a que vem de outra (`SOURCE`) e as que o banco cria para
/// um tipo do usuário não têm texto.
/// </summary>
internal sealed partial class Db2Routines : RoutineCatalog
{
    /// <summary>Mais parâmetros do que isso, e a assinatura da lista termina em reticências: o `LISTAGG` recusa um texto com mais de 4.000 bytes, e a lista inteira com ele.</summary>
    private const int SignatureParameters = 60;

    /// <summary>O tipo sem o tamanho: é assim que o Db2 separa as sobrecargas. O tipo que não é do banco sai com o esquema.</summary>
    private const string TypeName = "CASE WHEN SYSCAT.ROUTINEPARMS.TYPESCHEMA = 'SYSIBM' THEN SYSCAT.ROUTINEPARMS.TYPENAME ELSE RTRIM(SYSCAT.ROUTINEPARMS.TYPESCHEMA) || '.' || SYSCAT.ROUTINEPARMS.TYPENAME END";

    public static string Signature => $@"'(' || COALESCE((SELECT LISTAGG({TypeName}, ', ') WITHIN GROUP (ORDER BY SYSCAT.ROUTINEPARMS.ORDINAL)
                                                            FROM SYSCAT.ROUTINEPARMS
                                                           WHERE SYSCAT.ROUTINEPARMS.ROUTINESCHEMA = SYSCAT.ROUTINES.ROUTINESCHEMA
                                                             AND SYSCAT.ROUTINEPARMS.SPECIFICNAME = SYSCAT.ROUTINES.SPECIFICNAME
                                                             AND SYSCAT.ROUTINEPARMS.ROUTINEMODULENAME IS NULL
                                                             AND SYSCAT.ROUTINEPARMS.ROWTYPE IN ('P', 'O', 'B')
                                                             AND SYSCAT.ROUTINEPARMS.ORDINAL <= {SignatureParameters}), '')
                                                || CASE WHEN SYSCAT.ROUTINES.PARM_COUNT > {SignatureParameters} THEN ', ...' ELSE '' END || ')'";

    private static string ParameterType => $@"CASE WHEN SYSCAT.ROUTINEPARMS.TYPESCHEMA = 'SYSIBM' THEN {Db2Connection.TypeSql("SYSCAT.ROUTINEPARMS")} || CASE WHEN SYSCAT.ROUTINEPARMS.CODEPAGE = 0 AND SYSCAT.ROUTINEPARMS.TYPENAME IN ('CHARACTER', 'VARCHAR') THEN ' FOR BIT DATA' ELSE '' END
                                                  ELSE {TypeName}
                                              END";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT SPECIFICNAME AS key,
                                                                     SPECIFICNAME AS identifier,
                                                                     {Signature} AS signature,
                                                                     NULLIF(RTRIM(LANGUAGE), '') AS language,
                                                                     CASE FUNCTIONTYPE WHEN 'T' THEN 'TABLE' WHEN 'R' THEN 'ROW'
                                                                                       ELSE (SELECT {ParameterType}
                                                                                               FROM SYSCAT.ROUTINEPARMS
                                                                                              WHERE SYSCAT.ROUTINEPARMS.ROUTINESCHEMA = SYSCAT.ROUTINES.ROUTINESCHEMA
                                                                                                AND SYSCAT.ROUTINEPARMS.SPECIFICNAME = SYSCAT.ROUTINES.SPECIFICNAME
                                                                                                AND SYSCAT.ROUTINEPARMS.ROUTINEMODULENAME IS NULL
                                                                                                AND SYSCAT.ROUTINEPARMS.ORDINAL = 0
                                                                                                AND SYSCAT.ROUTINEPARMS.ROWTYPE = 'C') END AS returns,
                                                                     REMARKS AS comment,
                                                                     RTRIM(CASE WHEN ORIGIN = 'E' THEN '{RoutineDefinitionMissing.External}' ELSE '{RoutineDefinitionMissing.NotStored}' END) AS missing
                                                                FROM SYSCAT.ROUTINES
                                                               WHERE ROUTINESCHEMA = ?
                                                                 AND ROUTINENAME = ?
                                                                 AND ROUTINETYPE = '{(target.Kind == RoutineKind.Procedure ? 'P' : 'F')}'
                                                                 AND ROUTINEMODULENAME IS NULL
                                                               ORDER BY SPECIFICNAME", target.Schema, target.Name);

    /// <summary>`R` é a coluna de uma função de tabela; o `C` da posição zero é o retorno, que a resposta já diz.</summary>
    public override RoutineQuery Parameters(RoutineTarget target, RoutineHead head)
        => new($@"SELECT PARMNAME AS name,
                         {ParameterType} AS type,
                         RTRIM(CASE ROWTYPE WHEN 'P' THEN 'in' WHEN 'O' THEN 'out' WHEN 'B' THEN 'inout' ELSE 'return' END) AS mode,
                         ""DEFAULT"" AS default_value
                    FROM SYSCAT.ROUTINEPARMS
                   WHERE ROUTINESCHEMA = ?
                     AND SPECIFICNAME = ?
                     AND ROUTINEMODULENAME IS NULL
                     AND ORDINAL > 0
                     AND ROWTYPE IN ('P', 'O', 'B', 'R')
                   ORDER BY CASE ROWTYPE WHEN 'R' THEN 1 ELSE 0 END, ORDINAL", target.Schema, head.Key);

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [new("SELECT TEXT FROM SYSCAT.ROUTINES WHERE ROUTINESCHEMA = ? AND SPECIFICNAME = ? AND ROUTINEMODULENAME IS NULL", target.Schema, head.Key)];

    /// <summary>A rotina embrulhada (`DBMS_DDL.CREATE_WRAPPED`) guarda o cabeçalho e, depois de `WRAPPED`, o resto cifrado: não há o que ler.</summary>
    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var routine = base.Build(target, head, parameters, sources);

        return routine.Definition is { } text && Wrapped().IsMatch(text) ? routine with { Definition = null, DefinitionMissing = RoutineDefinitionMissing.Encrypted } : routine;
    }

    [GeneratedRegex(@"\sWRAPPED\s+SQL\d+\s+\S+\s*\z", RegexOptions.CultureInvariant)]
    private static partial Regex Wrapped();
}
#endif
