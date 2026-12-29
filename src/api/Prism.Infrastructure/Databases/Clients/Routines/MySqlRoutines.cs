using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no MySQL e no MariaDB. Uma procedure e uma função podem ter o mesmo nome, e duas do mesmo tipo não. O código é o do `SHOW CREATE`, que traz o
/// `CREATE` inteiro: o nome não pode ser parâmetro dele, e vai entre crases, com o que o catálogo acabou de devolver. A conta sem permissão recebe o texto nulo. O MariaDB
/// tem também o package (`sql_mode=ORACLE`), com a especificação e o corpo em duas rotinas do catálogo.
/// </summary>
internal sealed class MySqlRoutines : RoutineCatalog
{
    /// <summary>A coluna do código no que o `SHOW CREATE` devolve: antes dela vêm o nome e o `sql_mode`.</summary>
    private const int DefinitionColumn = 2;

    public override RoutineQuery Heads(RoutineTarget target)
        => new($@"SELECT ROUTINE_NAME AS routine_key,
                         NULL AS identifier,
                         NULL AS signature,
                         COALESCE(NULLIF(EXTERNAL_LANGUAGE, ''), ROUTINE_BODY) AS language,
                         NULLIF(DTD_IDENTIFIER, '') AS returns,
                         NULLIF(ROUTINE_COMMENT, '') AS comment,
                         '{RoutineDefinitionMissing.NoPermission}' AS missing,
                         (SELECT COUNT(*) FROM information_schema.ROUTINES AS body WHERE body.ROUTINE_SCHEMA = routines.ROUTINE_SCHEMA AND body.ROUTINE_NAME = routines.ROUTINE_NAME AND body.ROUTINE_TYPE = 'PACKAGE BODY') AS bodies
                    FROM information_schema.ROUTINES AS routines
                   WHERE ROUTINE_SCHEMA = ?
                     AND ROUTINE_NAME = ?
                     AND ROUTINE_TYPE = '{target.Kind.ToUpperInvariant()}'", target.Schema, target.Name);

    /// <summary>A posição zero é o retorno da função, que a resposta já diz. O package não tem parâmetros: os que o catálogo mostra são de outra rotina com o nome dele.</summary>
    public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT PARAMETER_NAME AS name,
                                                                     DTD_IDENTIFIER AS type,
                                                                     LOWER(COALESCE(PARAMETER_MODE, 'IN')) AS mode,
                                                                     NULL AS default_value
                                                                FROM information_schema.PARAMETERS
                                                               WHERE SPECIFIC_SCHEMA = ?
                                                                 AND SPECIFIC_NAME = ?
                                                                 AND ROUTINE_TYPE = '{target.Kind.ToUpperInvariant()}'
                                                                 AND ORDINAL_POSITION > 0
                                                               ORDER BY ORDINAL_POSITION", target.Schema, head.Key);

    /// <summary>O corpo é só do package: uma procedure ou uma função pode ter o nome de um que tem corpo, e o código dela é outro.</summary>
    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => target.Kind != RoutineKind.Package || head.Details[0] is null or "0"
            ? [ShowCreate(target.Kind.ToUpperInvariant(), target, head)]
            : [ShowCreate("PACKAGE", target, head), ShowCreate("PACKAGE BODY", target, head)];

    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
        => Info(target, head, parameters, string.Join("\n\n", sources.SelectMany(rows => rows).Select(row => row[DefinitionColumn]).Where(text => !string.IsNullOrWhiteSpace(text))));

    private static RoutineQuery ShowCreate(string type, RoutineTarget target, RoutineHead head)
        => new($"SHOW CREATE {type} {Quoted(target.Schema)}.{Quoted(head.Key)}");

    private static string Quoted(string name)
        => $"`{name.Replace("`", "``", StringComparison.Ordinal)}`";
}
