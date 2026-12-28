using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-002 a 004 no SQL Server: `sys.objects`, `sys.sql_modules` e `sys.parameters`. O nome é único no esquema. O texto é o do `CREATE`, como foi escrito, e
/// é nulo na rotina cifrada (`WITH ENCRYPTION`), na escrita em .NET, que não tem texto, e para a conta sem `VIEW DEFINITION`.
/// </summary>
internal sealed class SqlServerRoutines : RoutineCatalog
{
    /// <summary>As letras de `sys.objects.type`: a procedure em T-SQL e em .NET, e a função escalar, de tabela e de agregação, também nas duas.</summary>
    public const string ProcedureTypes = "'P', 'PC'";
    public const string FunctionTypes = "'FN', 'IF', 'TF', 'FS', 'FT', 'AF'";
    private const string ClrTypes = "'PC', 'FS', 'FT', 'AF'";

    /// <summary>O tipo com o tamanho; o do usuário sai com o esquema. O tamanho de `nchar` e `nvarchar` está em bytes, e -1 é `max`.</summary>
    private const string Type = @"CASE WHEN t.is_user_defined = 1 THEN SCHEMA_NAME(t.schema_id) + '.' + t.name
                                       WHEN t.name IN ('varchar', 'char', 'varbinary', 'binary') THEN t.name + '(' + CASE WHEN p.max_length = -1 THEN 'max' ELSE CAST(p.max_length AS VARCHAR(10)) END + ')'
                                       WHEN t.name IN ('nvarchar', 'nchar') THEN t.name + '(' + CASE WHEN p.max_length = -1 THEN 'max' ELSE CAST(p.max_length / 2 AS VARCHAR(10)) END + ')'
                                       WHEN t.name IN ('decimal', 'numeric') THEN t.name + '(' + CAST(p.precision AS VARCHAR(10)) + ',' + CAST(p.scale AS VARCHAR(10)) + ')'
                                       WHEN t.name IN ('datetime2', 'datetimeoffset', 'time') AND p.scale <> 7 THEN t.name + '(' + CAST(p.scale AS VARCHAR(10)) + ')'
                                       WHEN t.name = 'float' AND p.precision <> 53 THEN t.name + '(' + CAST(p.precision AS VARCHAR(10)) + ')'
                                       ELSE t.name
                                   END";

    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind == RoutineKind.Package ? null : new($@"SELECT CAST(o.object_id AS VARCHAR(20)) AS routine_key,
                                                                     CAST(NULL AS VARCHAR(1)) AS identifier,
                                                                     CAST(NULL AS VARCHAR(1)) AS signature,
                                                                     CASE WHEN o.type IN ({ClrTypes}) THEN 'CLR' ELSE 'T-SQL' END AS language,
                                                                     CASE WHEN o.type IN ('IF', 'TF', 'FT') THEN 'TABLE'
                                                                          WHEN o.type IN ({FunctionTypes}) THEN (SELECT {Type} FROM sys.parameters AS p JOIN sys.types AS t ON t.user_type_id = p.user_type_id WHERE p.object_id = o.object_id AND p.parameter_id = 0)
                                                                      END AS returns,
                                                                     (SELECT CAST(ep.value AS NVARCHAR(4000)) FROM sys.extended_properties AS ep WHERE ep.major_id = o.object_id AND ep.minor_id = 0 AND ep.class = 1 AND ep.name = 'MS_Description') AS comment,
                                                                     CASE WHEN o.type IN ({ClrTypes}) THEN '{RoutineDefinitionMissing.External}'
                                                                          WHEN OBJECTPROPERTY(o.object_id, 'IsEncrypted') = 1 THEN '{RoutineDefinitionMissing.Encrypted}'
                                                                          ELSE '{RoutineDefinitionMissing.NoPermission}'
                                                                      END AS missing
                                                                FROM sys.objects AS o
                                                                JOIN sys.schemas AS s ON s.schema_id = o.schema_id
                                                               WHERE s.name = ?
                                                                 AND o.name = ?
                                                                 AND o.type IN ({(target.Kind == RoutineKind.Procedure ? ProcedureTypes : FunctionTypes)})", target.Schema, target.Name);

    /// <summary>
    /// O `OUTPUT` do T-SQL também recebe um valor, e o próprio banco o chama de entrada e saída. O padrão de um parâmetro só está no texto do T-SQL
    /// (`has_default_value` só vale na rotina em .NET). As colunas de uma função de tabela são as de `sys.columns`.
    /// </summary>
    public override RoutineQuery Parameters(RoutineTarget target, RoutineHead head)
        => new($@"SELECT NULLIF(p.name, '') AS name,
                         {Type} AS type,
                         CASE WHEN p.is_output = 1 THEN 'inout' ELSE 'in' END AS mode,
                         CASE WHEN p.has_default_value = 1 THEN CAST(p.default_value AS NVARCHAR(4000)) END AS default_value,
                         0 AS is_returned,
                         p.parameter_id AS position
                    FROM sys.parameters AS p
                    JOIN sys.types AS t ON t.user_type_id = p.user_type_id
                   WHERE p.object_id = CAST(? AS INT)
                     AND p.parameter_id > 0
                   UNION ALL
                  SELECT p.name, {Type}, 'return', NULL, 1, p.column_id
                    FROM sys.columns AS p
                    JOIN sys.types AS t ON t.user_type_id = p.user_type_id
                   WHERE p.object_id = CAST(? AS INT)
                   ORDER BY is_returned, position", head.Key, head.Key);

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => [new("SELECT definition FROM sys.sql_modules WHERE object_id = CAST(? AS INT)", head.Key)];
}
