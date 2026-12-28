using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no PostgreSQL (do 11 em diante, que é de onde vem o `prokind`). O código é o do `pg_get_functiondef`, que escreve o `CREATE` inteiro, também
/// o da função em C (com o símbolo da biblioteca). Ele recusa a função de agregação: o `CREATE AGGREGATE` dela sai das partes de `pg_aggregate`.
/// </summary>
internal sealed class PostgresRoutines : RoutineCatalog
{
    /// <summary>Os tipos dos parâmetros de entrada: é por eles, com o nome e o esquema, que o PostgreSQL separa as sobrecargas.</summary>
    public const string Signature = "'(' || pg_catalog.oidvectortypes(pg_proc.proargtypes) || ')'";

    private const string Aggregate = "a";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT pg_proc.oid::text AS key,
                                                                    pg_proc.oid::text AS identifier,
                                                                    {Signature} AS signature,
                                                                    pg_language.lanname AS language,
                                                                    pg_catalog.pg_get_function_result(pg_proc.oid) AS returns,
                                                                    pg_catalog.obj_description(pg_proc.oid, 'pg_proc') AS comment,
                                                                    NULL::text AS missing,
                                                                    pg_proc.prokind::text AS prokind
                                                               FROM pg_catalog.pg_proc
                                                               JOIN pg_catalog.pg_namespace ON pg_namespace.oid = pg_proc.pronamespace
                                                               JOIN pg_catalog.pg_language ON pg_language.oid = pg_proc.prolang
                                                              WHERE pg_namespace.nspname = $1
                                                                AND pg_proc.proname = $2
                                                                AND pg_proc.prokind {(target.Kind == RoutineKind.Procedure ? "=" : "<>")} 'p'
                                                              ORDER BY pg_proc.oid", target.Schema, target.Name);

    /// <summary>`proallargtypes` só existe na rotina com parâmetro que não é de entrada; `proargmodes` também.</summary>
    public override RoutineQuery Parameters(RoutineTarget target, RoutineHead head)
        => new(@"SELECT NULLIF(pg_proc.proargnames[arguments.position], '') AS name,
                        pg_catalog.format_type(arguments.type, NULL) AS type,
                        CASE COALESCE(pg_proc.proargmodes[arguments.position], 'i') WHEN 'i' THEN 'in' WHEN 'o' THEN 'out' WHEN 'b' THEN 'inout' WHEN 'v' THEN 'variadic' ELSE 'return' END AS mode,
                        pg_catalog.pg_get_function_arg_default(pg_proc.oid, arguments.position::integer) AS default_value
                   FROM pg_catalog.pg_proc
                  CROSS JOIN LATERAL unnest(COALESCE(pg_proc.proallargtypes, pg_proc.proargtypes::oid[])) WITH ORDINALITY AS arguments(type, position)
                  WHERE pg_proc.oid = $1::text::oid
                  ORDER BY arguments.position", head.Key);

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [new(head.Details[0] == Aggregate ? AggregateSql : "SELECT pg_catalog.pg_get_functiondef($1::text::oid)", head.Key)];

    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var routine = base.Build(target, head, parameters, sources);

        return head.Details[0] == Aggregate ? routine with { DefinitionNote = RoutineDefinitionNote.Assembled } : routine;
    }

    /// <summary>
    /// O `CREATE AGGREGATE` como o `pg_dump` o escreve: só as opções que não são o padrão. O padrão de `FINALFUNC_MODIFY` é outro na agregação sobre conjunto ordenado
    /// (`aggkind` diferente de `n`), e a dela põe o `ORDER BY` entre os parâmetros, que o `pg_get_function_arguments` já escreve.
    /// </summary>
    private const string AggregateSql = @"SELECT 'CREATE AGGREGATE ' || pg_catalog.quote_ident(pg_namespace.nspname) || '.' || pg_catalog.quote_ident(pg_proc.proname)
                                                 || '(' || COALESCE(NULLIF(pg_catalog.pg_get_function_arguments(pg_proc.oid), ''), '*') || E') (\n    ' || concat_ws(E',\n    ',
                                                 'SFUNC = ' || pg_aggregate.aggtransfn::pg_catalog.regproc,
                                                 'STYPE = ' || pg_catalog.format_type(pg_aggregate.aggtranstype, NULL),
                                                 'SSPACE = ' || NULLIF(pg_aggregate.aggtransspace, 0),
                                                 'FINALFUNC = ' || NULLIF(pg_aggregate.aggfinalfn::oid, 0)::pg_catalog.regproc,
                                                 CASE WHEN pg_aggregate.aggfinalextra THEN 'FINALFUNC_EXTRA' END,
                                                 CASE WHEN pg_aggregate.aggfinalfn <> 0 AND pg_aggregate.aggfinalmodify <> CASE pg_aggregate.aggkind WHEN 'n' THEN 'r' ELSE 'w' END
                                                      THEN 'FINALFUNC_MODIFY = ' || CASE pg_aggregate.aggfinalmodify WHEN 'r' THEN 'READ_ONLY' WHEN 's' THEN 'SHAREABLE' ELSE 'READ_WRITE' END END,
                                                 'COMBINEFUNC = ' || NULLIF(pg_aggregate.aggcombinefn::oid, 0)::pg_catalog.regproc,
                                                 'SERIALFUNC = ' || NULLIF(pg_aggregate.aggserialfn::oid, 0)::pg_catalog.regproc,
                                                 'DESERIALFUNC = ' || NULLIF(pg_aggregate.aggdeserialfn::oid, 0)::pg_catalog.regproc,
                                                 'INITCOND = ' || pg_catalog.quote_literal(pg_aggregate.agginitval),
                                                 'MSFUNC = ' || NULLIF(pg_aggregate.aggmtransfn::oid, 0)::pg_catalog.regproc,
                                                 'MINVFUNC = ' || NULLIF(pg_aggregate.aggminvtransfn::oid, 0)::pg_catalog.regproc,
                                                 'MSTYPE = ' || pg_catalog.format_type(NULLIF(pg_aggregate.aggmtranstype, 0), NULL),
                                                 'MSSPACE = ' || NULLIF(pg_aggregate.aggmtransspace, 0),
                                                 'MFINALFUNC = ' || NULLIF(pg_aggregate.aggmfinalfn::oid, 0)::pg_catalog.regproc,
                                                 CASE WHEN pg_aggregate.aggmfinalextra THEN 'MFINALFUNC_EXTRA' END,
                                                 CASE WHEN pg_aggregate.aggmfinalfn <> 0 AND pg_aggregate.aggmfinalmodify <> CASE pg_aggregate.aggkind WHEN 'n' THEN 'r' ELSE 'w' END
                                                      THEN 'MFINALFUNC_MODIFY = ' || CASE pg_aggregate.aggmfinalmodify WHEN 'r' THEN 'READ_ONLY' WHEN 's' THEN 'SHAREABLE' ELSE 'READ_WRITE' END END,
                                                 'MINITCOND = ' || pg_catalog.quote_literal(pg_aggregate.aggminitval),
                                                 (SELECT 'SORTOP = OPERATOR(' || pg_catalog.quote_ident(schemas.nspname) || '.' || pg_operator.oprname || ')'
                                                    FROM pg_catalog.pg_operator
                                                    JOIN pg_catalog.pg_namespace AS schemas ON schemas.oid = pg_operator.oprnamespace
                                                   WHERE pg_operator.oid = pg_aggregate.aggsortop),
                                                 CASE pg_proc.proparallel WHEN 's' THEN 'PARALLEL = SAFE' WHEN 'r' THEN 'PARALLEL = RESTRICTED' END,
                                                 CASE pg_aggregate.aggkind WHEN 'h' THEN 'HYPOTHETICAL' END) || E'\n)' AS definition
                                            FROM pg_catalog.pg_proc
                                            JOIN pg_catalog.pg_namespace ON pg_namespace.oid = pg_proc.pronamespace
                                            JOIN pg_catalog.pg_aggregate ON pg_aggregate.aggfnoid = pg_proc.oid
                                           WHERE pg_proc.oid = $1::text::oid";
}
