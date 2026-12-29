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
    /// <summary>
    /// Mais parâmetros do que isso, e a assinatura termina em reticências e em quantos faltam (`+10`), que ainda separam duas sobrecargas: a do Db2 em procedures é pelo
    /// número deles. O tipo com o nome maior que isso (o do usuário, com o esquema) também é cortado. O `LISTAGG` recusa um texto com mais de 4.000 bytes, e a lista
    /// inteira com ele.
    /// </summary>
    private const int SignatureParameters = 60;
    private const int SignatureTypeBytes = 62;

    /// <summary>O tipo sem o tamanho: é assim que o Db2 separa as sobrecargas. O tipo que não é do banco sai com o esquema.</summary>
    private const string TypeName = "CASE WHEN SYSCAT.ROUTINEPARMS.TYPESCHEMA = 'SYSIBM' THEN SYSCAT.ROUTINEPARMS.TYPENAME ELSE RTRIM(SYSCAT.ROUTINEPARMS.TYPESCHEMA) || '.' || SYSCAT.ROUTINEPARMS.TYPENAME END";

    private static string ShortTypeName => $"CASE WHEN LENGTH({TypeName}) > {SignatureTypeBytes} THEN LEFT({TypeName}, {SignatureTypeBytes - 3}) || '...' ELSE {TypeName} END";

    /// <summary>Os tipos dos parâmetros da rotina, do que o <see cref="ParametersJoin"/> trouxe: a consulta agrupa pelas colunas da rotina.</summary>
    public static string Signature => $@"'(' || COALESCE(LISTAGG(CASE WHEN SYSCAT.ROUTINEPARMS.ROWTYPE <> 'C' THEN {ShortTypeName} END, ', ') WITHIN GROUP (ORDER BY SYSCAT.ROUTINEPARMS.ORDINAL), '')
                                                || CASE WHEN SYSCAT.ROUTINES.PARM_COUNT > {SignatureParameters} THEN ', ... +' || (SYSCAT.ROUTINES.PARM_COUNT - {SignatureParameters}) ELSE '' END || ')'";

    /// <summary>
    /// Os parâmetros e o retorno (`C`, na posição zero) numa junção só, e não numa subconsulta por rotina: a visão `SYSCAT.ROUTINEPARMS` chama, a cada leitura, uma
    /// função que monta os parâmetros das rotinas internas do Db2, uns 8 ms por rotina da lista.
    /// </summary>
    public static string ParametersJoin => $@"LEFT JOIN SYSCAT.ROUTINEPARMS ON SYSCAT.ROUTINEPARMS.ROUTINESCHEMA = SYSCAT.ROUTINES.ROUTINESCHEMA
                                                                           AND SYSCAT.ROUTINEPARMS.SPECIFICNAME = SYSCAT.ROUTINES.SPECIFICNAME
                                                                           AND SYSCAT.ROUTINEPARMS.ROUTINEMODULENAME IS NULL
                                                                           AND (SYSCAT.ROUTINEPARMS.ROWTYPE IN ('P', 'O', 'B') AND SYSCAT.ROUTINEPARMS.ORDINAL <= {SignatureParameters}
                                                                                OR SYSCAT.ROUTINEPARMS.ROWTYPE = 'C' AND SYSCAT.ROUTINEPARMS.ORDINAL = 0)";

    private static string ParameterType => $@"CASE WHEN SYSCAT.ROUTINEPARMS.TYPESCHEMA = 'SYSIBM' THEN {Db2Connection.TypeSql("SYSCAT.ROUTINEPARMS")} || CASE WHEN SYSCAT.ROUTINEPARMS.CODEPAGE = 0 AND SYSCAT.ROUTINEPARMS.TYPENAME IN ('CHARACTER', 'VARCHAR') THEN ' FOR BIT DATA' ELSE '' END
                                                  ELSE {TypeName}
                                              END";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT SYSCAT.ROUTINES.SPECIFICNAME AS key,
                                                                     SYSCAT.ROUTINES.SPECIFICNAME AS identifier,
                                                                     {Signature} AS signature,
                                                                     NULLIF(RTRIM(SYSCAT.ROUTINES.LANGUAGE), '') AS language,
                                                                     CASE SYSCAT.ROUTINES.FUNCTIONTYPE WHEN 'T' THEN 'TABLE' WHEN 'R' THEN 'ROW'
                                                                                                       ELSE MAX(CASE WHEN SYSCAT.ROUTINEPARMS.ROWTYPE = 'C' THEN {ParameterType} END) END AS returns,
                                                                     SYSCAT.ROUTINES.REMARKS AS comment,
                                                                     RTRIM(CASE WHEN SYSCAT.ROUTINES.ORIGIN = 'E' THEN '{RoutineDefinitionMissing.External}' ELSE '{RoutineDefinitionMissing.NotStored}' END) AS missing
                                                                FROM SYSCAT.ROUTINES
                                                                {ParametersJoin}
                                                               WHERE SYSCAT.ROUTINES.ROUTINESCHEMA = ?
                                                                 AND SYSCAT.ROUTINES.ROUTINENAME = ?
                                                                 AND SYSCAT.ROUTINES.ROUTINETYPE = '{(target.Kind == RoutineKind.Procedure ? 'P' : 'F')}'
                                                                 AND SYSCAT.ROUTINES.ROUTINEMODULENAME IS NULL
                                                               GROUP BY SYSCAT.ROUTINES.SPECIFICNAME, SYSCAT.ROUTINES.PARM_COUNT, SYSCAT.ROUTINES.LANGUAGE, SYSCAT.ROUTINES.FUNCTIONTYPE, SYSCAT.ROUTINES.REMARKS, SYSCAT.ROUTINES.ORIGIN
                                                               ORDER BY SYSCAT.ROUTINES.SPECIFICNAME", target.Schema, target.Name);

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
