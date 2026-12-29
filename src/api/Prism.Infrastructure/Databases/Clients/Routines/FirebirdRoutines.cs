using Prism.Infrastructure.Databases.Models;
using System.Collections.Frozen;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>
/// RN-ROTINA-001 a 004 no Firebird: `RDB$PROCEDURES`, `RDB$FUNCTIONS` e, do 3 em diante, `RDB$PACKAGES`. O banco guarda só o corpo (o que vem depois do `AS`): o
/// `CREATE OR ALTER` é montado aqui, com os parâmetros e os tipos do catálogo. O 2.5 não tem package nem função escrita no banco, e as colunas deles não existem lá:
/// a consulta é a da versão do servidor.
/// </summary>
internal sealed partial class FirebirdRoutines(string serverVersion) : RoutineCatalog
{
    private const int FirstWithPackages = 3;
    private const int FirstWithSqlSecurity = 4;

    /// <summary>Os códigos de `RDB$FIELD_TYPE` dos tipos que têm conjunto de caracteres.</summary>
    private const int Character = 14;
    private const int CharacterVarying = 37;
    private const int Blob = 261;

    /// <summary>A versão do que o driver diz: `LI-V3.0.14.33856 Firebird 3.0/tcp (...)`. A que não se reconhece é tratada como a 2.5, que tem só o que todas têm.</summary>
    private readonly int _major = Version().Match(serverVersion) is { Success: true } match ? int.Parse(match.Groups[1].ValueSpan, CultureInfo.InvariantCulture) : 2;

    private bool HasPackages => _major >= FirstWithPackages;

    private const string User = "COALESCE(RDB$SYSTEM_FLAG, 0) = 0";

    /// <summary>A rotina de dentro de um package é dele, e não aparece sozinha.</summary>
    private string Standalone => HasPackages ? $"{User} AND RDB$PACKAGE_NAME IS NULL" : User;

    public string CountSql => $"(SELECT COUNT(*) FROM RDB$PROCEDURES WHERE {Standalone}) + (SELECT COUNT(*) FROM RDB$FUNCTIONS WHERE {Standalone})"
                              + (HasPackages ? $" + (SELECT COUNT(*) FROM RDB$PACKAGES WHERE {User})" : string.Empty);

    /// <summary>Um marcador só, com a consulta de dentro: o driver do Firebird liga os valores pela posição, e a lista manda um.</summary>
    public string ObjectsSql => $@"SELECT object_name, object_kind, estimated_rows, object_comment
                                     FROM ({ListOf("PROCEDURE", RoutineKind.Procedure)}
                                            UNION ALL
                                           {ListOf("FUNCTION", RoutineKind.Function)}{(HasPackages ? $"\n UNION ALL\n {ListOf("PACKAGE", RoutineKind.Package)}" : string.Empty)}) AS routines
                                    WHERE 'PUBLIC' = ?
                                    ORDER BY object_name, object_kind";

    private string ListOf(string type, string kind)
        => $@"SELECT TRIM(RDB${type}_NAME) AS object_name,
                     CAST('{kind}' AS VARCHAR(10)) AS object_kind,
                     CAST(NULL AS BIGINT) AS estimated_rows,
                     RDB$DESCRIPTION AS object_comment
                FROM RDB${type}S
               WHERE {(kind == RoutineKind.Package ? User : Standalone)}";

    /// <summary>No Firebird toda conta lê o texto das rotinas: a que não o tem é a que alguém apagou do catálogo para o esconder, e não falta de permissão.</summary>
    public override RoutineQuery? Heads(RoutineTarget target)
        => target.Kind switch
        {
            RoutineKind.Package when !HasPackages => null,
            RoutineKind.Package => new($@"SELECT TRIM(RDB$PACKAGE_NAME), NULL, NULL, 'PSQL', NULL, RDB$DESCRIPTION, '{RoutineDefinitionMissing.NotStored}',
                                                 {SqlSecurity}
                                            FROM RDB$PACKAGES
                                           WHERE 'PUBLIC' = ? AND RDB$PACKAGE_NAME = ? AND {User}", target.Schema, target.Name),
            RoutineKind.Procedure => new($@"SELECT TRIM(RDB$PROCEDURE_NAME), NULL, NULL, {(HasPackages ? "COALESCE(TRIM(RDB$ENGINE_NAME), 'PSQL')" : "'PSQL'")}, NULL, RDB$DESCRIPTION, '{RoutineDefinitionMissing.NotStored}',
                                                   {SqlSecurity}, {(HasPackages ? "TRIM(RDB$ENTRYPOINT), TRIM(RDB$ENGINE_NAME)" : "NULL, NULL")}, 0
                                              FROM RDB$PROCEDURES
                                             WHERE 'PUBLIC' = ? AND RDB$PROCEDURE_NAME = ? AND {Standalone}", target.Schema, target.Name),
            _ when HasPackages => new($@"SELECT TRIM(RDB$FUNCTION_NAME), NULL, NULL, CASE WHEN RDB$LEGACY_FLAG = 1 THEN 'UDF' ELSE COALESCE(TRIM(RDB$ENGINE_NAME), 'PSQL') END, NULL, RDB$DESCRIPTION,
                                                TRIM(CASE WHEN RDB$LEGACY_FLAG = 1 THEN '{RoutineDefinitionMissing.External}' ELSE '{RoutineDefinitionMissing.NotStored}' END),
                                                {SqlSecurity}, TRIM(RDB$ENTRYPOINT), TRIM(RDB$ENGINE_NAME), COALESCE(RDB$DETERMINISTIC_FLAG, 0)
                                           FROM RDB$FUNCTIONS
                                          WHERE 'PUBLIC' = ? AND RDB$FUNCTION_NAME = ? AND {Standalone}", target.Schema, target.Name),
            _ => new($@"SELECT TRIM(RDB$FUNCTION_NAME), NULL, NULL, 'UDF', NULL, RDB$DESCRIPTION, '{RoutineDefinitionMissing.External}', NULL, NULL, NULL, 0
                          FROM RDB$FUNCTIONS
                         WHERE 'PUBLIC' = ? AND RDB$FUNCTION_NAME = ? AND {Standalone}", target.Schema, target.Name)
        };

    private string SqlSecurity => _major >= FirstWithSqlSecurity ? "CASE RDB$SQL_SECURITY WHEN TRUE THEN 'DEFINER' WHEN FALSE THEN 'INVOKER' END" : "NULL";

    /// <summary>
    /// As partes de que o tipo de um parâmetro se monta: o nome, a direção, o domínio (`RDB$FIELD_SOURCE`), se ele é `TYPE OF`, a coluna de `TYPE OF COLUMN`, o
    /// padrão, o `NOT NULL`, os números do tipo, o conjunto de caracteres (só o que não é o do banco) e a collation (só a que não é a do conjunto). O
    /// 2.5 guarda o padrão no domínio que cria para o tipo escrito no lugar, e não no parâmetro.
    /// </summary>
    public override RoutineQuery? Parameters(RoutineTarget target, RoutineHead head)
        => target.Kind switch
        {
            RoutineKind.Package => null,
            RoutineKind.Procedure => new($@"SELECT TRIM(p.RDB$PARAMETER_NAME),
                                                   CASE p.RDB$PARAMETER_TYPE WHEN 0 THEN 'in' ELSE 'return' END,
                                                   TRIM(p.RDB$FIELD_SOURCE), p.RDB$PARAMETER_MECHANISM, TRIM(p.RDB$RELATION_NAME), TRIM(p.RDB$FIELD_NAME), COALESCE(p.RDB$DEFAULT_SOURCE, CASE WHEN f.RDB$FIELD_NAME STARTING WITH 'RDB$' THEN f.RDB$DEFAULT_SOURCE END), p.RDB$NULL_FLAG,
                                                   f.RDB$FIELD_TYPE, f.RDB$FIELD_SUB_TYPE, f.RDB$FIELD_LENGTH, f.RDB$FIELD_PRECISION, f.RDB$FIELD_SCALE, f.RDB$CHARACTER_LENGTH,
                                                   {CharacterSet("f.RDB$CHARACTER_SET_ID")},
                                                   {Collation("COALESCE(p.RDB$COLLATION_ID, f.RDB$COLLATION_ID)", "f.RDB$CHARACTER_SET_ID")}
                                              FROM RDB$PROCEDURE_PARAMETERS p
                                              LEFT JOIN RDB$FIELDS f ON f.RDB$FIELD_NAME = p.RDB$FIELD_SOURCE
                                             WHERE p.RDB$PROCEDURE_NAME = ?{(HasPackages ? " AND p.RDB$PACKAGE_NAME IS NULL" : string.Empty)}
                                             ORDER BY p.RDB$PARAMETER_TYPE, p.RDB$PARAMETER_NUMBER", head.Key),
            _ when HasPackages => new($@"SELECT TRIM(a.RDB$ARGUMENT_NAME),
                                                CASE WHEN a.RDB$ARGUMENT_POSITION = r.RDB$RETURN_ARGUMENT THEN 'return' ELSE 'in' END,
                                                TRIM(a.RDB$FIELD_SOURCE), a.RDB$ARGUMENT_MECHANISM, TRIM(a.RDB$RELATION_NAME), TRIM(a.RDB$FIELD_NAME), a.RDB$DEFAULT_SOURCE, a.RDB$NULL_FLAG,
                                                COALESCE(f.RDB$FIELD_TYPE, a.RDB$FIELD_TYPE), COALESCE(f.RDB$FIELD_SUB_TYPE, a.RDB$FIELD_SUB_TYPE), COALESCE(f.RDB$FIELD_LENGTH, a.RDB$FIELD_LENGTH),
                                                COALESCE(f.RDB$FIELD_PRECISION, a.RDB$FIELD_PRECISION), COALESCE(f.RDB$FIELD_SCALE, a.RDB$FIELD_SCALE), COALESCE(f.RDB$CHARACTER_LENGTH, a.RDB$CHARACTER_LENGTH),
                                                {CharacterSet("COALESCE(f.RDB$CHARACTER_SET_ID, a.RDB$CHARACTER_SET_ID)")},
                                                {Collation("COALESCE(a.RDB$COLLATION_ID, f.RDB$COLLATION_ID)", "f.RDB$CHARACTER_SET_ID")}
                                           FROM RDB$FUNCTION_ARGUMENTS a
                                           JOIN RDB$FUNCTIONS r ON r.RDB$FUNCTION_NAME = a.RDB$FUNCTION_NAME AND r.RDB$PACKAGE_NAME IS NULL
                                           LEFT JOIN RDB$FIELDS f ON f.RDB$FIELD_NAME = a.RDB$FIELD_SOURCE
                                          WHERE a.RDB$FUNCTION_NAME = ? AND a.RDB$PACKAGE_NAME IS NULL
                                          ORDER BY a.RDB$ARGUMENT_POSITION", head.Key),
            _ => new($@"SELECT NULL,
                               CASE WHEN a.RDB$ARGUMENT_POSITION = r.RDB$RETURN_ARGUMENT THEN 'return' ELSE 'in' END,
                               NULL, NULL, NULL, NULL, NULL, NULL,
                               a.RDB$FIELD_TYPE, a.RDB$FIELD_SUB_TYPE, a.RDB$FIELD_LENGTH, a.RDB$FIELD_PRECISION, a.RDB$FIELD_SCALE, a.RDB$CHARACTER_LENGTH,
                               {CharacterSet("a.RDB$CHARACTER_SET_ID")}, NULL
                          FROM RDB$FUNCTION_ARGUMENTS a
                          JOIN RDB$FUNCTIONS r ON r.RDB$FUNCTION_NAME = a.RDB$FUNCTION_NAME
                         WHERE a.RDB$FUNCTION_NAME = ?
                         ORDER BY a.RDB$ARGUMENT_POSITION", head.Key)
        };

    private static string CharacterSet(string id)
        => $"(SELECT TRIM(c.RDB$CHARACTER_SET_NAME) FROM RDB$CHARACTER_SETS c CROSS JOIN RDB$DATABASE d WHERE c.RDB$CHARACTER_SET_ID = {id} AND c.RDB$CHARACTER_SET_NAME <> COALESCE(d.RDB$CHARACTER_SET_NAME, 'NONE'))";

    private static string Collation(string id, string characterSet)
        => $"(SELECT TRIM(o.RDB$COLLATION_NAME) FROM RDB$COLLATIONS o WHERE o.RDB$COLLATION_ID = {id} AND o.RDB$CHARACTER_SET_ID = {characterSet} AND o.RDB$COLLATION_ID <> 0)";

    public override IReadOnlyList<RoutineParameterInfo> ReadParameters(RoutineHead head, IReadOnlyList<IReadOnlyList<string?>> rows)
        => Numbered(rows.Select(row => (Blank(row[0]), (string?)Type(row), row[1]!.Trim(), DefaultOf(row[6]))));

    public override IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head)
        => target.Kind switch
        {
            RoutineKind.Package => [new("SELECT RDB$PACKAGE_HEADER_SOURCE, RDB$PACKAGE_BODY_SOURCE FROM RDB$PACKAGES WHERE RDB$PACKAGE_NAME = ?", head.Key)],
            RoutineKind.Procedure => [new($"SELECT RDB$PROCEDURE_SOURCE FROM RDB$PROCEDURES WHERE RDB$PROCEDURE_NAME = ? AND {Standalone}", head.Key)],
            _ => HasPackages ? [new($"SELECT RDB$FUNCTION_SOURCE FROM RDB$FUNCTIONS WHERE RDB$FUNCTION_NAME = ? AND {Standalone}", head.Key)] : []
        };

    public override RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
    {
        var row = sources is [[{ } first, ..], ..] ? first : null;
        var security = head.Details[0] is { } known ? $"\nSQL SECURITY {known}" : string.Empty;
        if (target.Kind == RoutineKind.Package)
            return Assembled(target, head, [], PackageText(target.Name, security, Blank(row?[0]), Blank(row?[1])));

        // O retorno de uma função é um só, e sem nome: é o tipo dela, e não uma coluna do que ela devolve.
        var isFunction = target.Kind == RoutineKind.Function;
        var returned = parameters.Where(parameter => parameter.Mode == RoutineParameterMode.Return).ToList();
        IReadOnlyList<RoutineParameterInfo> declared = isFunction ? [.. parameters.Except(returned)] : parameters;
        head = isFunction ? head with { Returns = returned.FirstOrDefault()?.Type } : head;

        var body = Blank(row?[0]);
        var (entryPoint, engine) = (Blank(head.Details[1]), Blank(head.Details[2]));
        if (body is null && engine is null)
            return Info(target, head, declared, null);

        var text = $"CREATE OR ALTER {target.Kind.ToUpperInvariant()} {Quoted(target.Name)}{Declared([.. declared.Where(parameter => parameter.Mode != RoutineParameterMode.Return)])}"
                   + (isFunction ? $"\nRETURNS {head.Returns}{(head.Details[3] == "1" ? " DETERMINISTIC" : string.Empty)}" : returned.Count > 0 ? $"\nRETURNS{Declared(returned)}" : string.Empty)
                   + security
                   + (engine is null ? string.Empty : $"\nEXTERNAL NAME '{entryPoint?.Replace("'", "''", StringComparison.Ordinal)}'\nENGINE {engine}")
                   + (body is null ? string.Empty : $"\nAS\n{body}");

        return Assembled(target, head, declared, text);
    }

    private static RoutineInfo Assembled(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, string? definition)
        => Info(target, head, parameters, definition) with { DefinitionNote = definition is null ? null : RoutineDefinitionNote.Assembled };

    private static string? PackageText(string name, string security, string? header, string? body)
        => header is null ? null : $"CREATE OR ALTER PACKAGE {Quoted(name)}{security}\nAS\n{header}" + (body is null ? string.Empty : $"\n\nRECREATE PACKAGE BODY {Quoted(name)}\nAS\n{body}");

    private static string Declared(IReadOnlyList<RoutineParameterInfo> parameters)
        => parameters.Count == 0 ? string.Empty : $" (\n    {string.Join(",\n    ", parameters.Select(parameter => $"{Quoted(parameter.Name ?? string.Empty)} {parameter.Type}{(parameter.DefaultValue is { } value ? $" = {value}" : string.Empty)}"))})";

    /// <summary>O padrão vem com o que o introduz (`= 1.5` ou `DEFAULT 'x'`), nas letras em que foi escrito.</summary>
    private static string? DefaultOf(string? source)
        => Blank(source) is { } text ? DefaultPrefix().Replace(text.Trim(), string.Empty, 1) : null;

    private static string Type(IReadOnlyList<string?> row)
    {
        var notNull = row[7] == "1" ? " NOT NULL" : string.Empty;
        var collation = Blank(row[15]) is { } name ? $" COLLATE {Quoted(name)}" : string.Empty;
        var typeOf = row[3] == "1";
        if (typeOf && Blank(row[4]) is { } relation)
            return $"TYPE OF COLUMN {Quoted(relation)}.{Quoted(row[5] ?? string.Empty)}{notNull}";

        // O domínio que o usuário criou; o `RDB$` com um número é o que o banco cria para o tipo escrito no lugar.
        if (Blank(row[2]) is { } domain && !domain.StartsWith("RDB$", StringComparison.Ordinal))
            return $"{(typeOf ? "TYPE OF " : string.Empty)}{Quoted(domain)}{notNull}";

        var characterSet = Blank(row[14]) is { } set && Integer(row[8]) is Character or CharacterVarying or Blob ? $" CHARACTER SET {set}" : string.Empty;

        return $"{BaseType(row)}{characterSet}{notNull}{collation}";
    }

    private static string BaseType(IReadOnlyList<string?> row)
    {
        var (type, subType, length, precision, scale) = (Integer(row[8]), Integer(row[9]), Integer(row[10]), Integer(row[11]), Integer(row[12]));
        var characters = Integer(row[13]) is > 0 and var declared ? declared : length;

        string Exact(string name, int digits)
            => scale < 0 || subType is 1 or 2 ? $"{(subType == 2 ? "DECIMAL" : "NUMERIC")}({(precision > 0 ? precision : digits)},{-(scale ?? 0)})" : name;

        return type switch
        {
            7 => Exact("SMALLINT", 4),
            8 => Exact("INTEGER", 9),
            16 => Exact("BIGINT", 18),
            26 => Exact("INT128", 38),
            27 => scale < 0 ? Exact("DOUBLE PRECISION", 15) : "DOUBLE PRECISION",
            10 => "FLOAT",
            12 => "DATE",
            13 => "TIME",
            28 => "TIME WITH TIME ZONE",
            35 => "TIMESTAMP",
            29 => "TIMESTAMP WITH TIME ZONE",
            23 => "BOOLEAN",
            24 => "DECFLOAT(16)",
            25 => "DECFLOAT(34)",
            Character => $"CHAR({characters})",
            CharacterVarying => $"VARCHAR({characters})",
            40 => $"CSTRING({characters})",
            Blob => subType switch { null or 0 => "BLOB", 1 => "BLOB SUB_TYPE TEXT", _ => $"BLOB SUB_TYPE {subType}" },
            _ => $"TYPE {type}"
        };
    }

    private static int? Integer(string? text)
        => int.TryParse(text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var number) ? number : null;

    /// <summary>O nome só vai entre aspas quando precisa: com minúscula, acento, espaço ou uma palavra reservada.</summary>
    private static string Quoted(string name)
        => Plain().IsMatch(name) && !Reserved.Contains(name) ? name : $"\"{name.Replace("\"", "\"\"", StringComparison.Ordinal)}\"";

    [GeneratedRegex(@"Firebird (\d+)", RegexOptions.CultureInvariant)]
    private static partial Regex Version();

    [GeneratedRegex(@"\A(?:=|DEFAULT\s)\s*", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex DefaultPrefix();

    [GeneratedRegex(@"\A[A-Z][A-Z0-9_$]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex Plain();

    /// <summary>As palavras reservadas do Firebird 5 (`RDB$KEYWORDS`), que têm as dos anteriores: a que uma versão antiga não reserva só ganha umas aspas a mais.</summary>
    private static readonly FrozenSet<string> Reserved = ("ADD ADMIN ALL ALTER AND ANY AS AT AVG BEGIN BETWEEN BIGINT BINARY BIT_LENGTH BLOB BOOLEAN BOTH BY CASE CAST CHAR CHARACTER CHARACTER_LENGTH CHAR_LENGTH "
        + "CHECK CLOSE COLLATE COLUMN COMMENT COMMIT CONNECT CONSTRAINT CORR COUNT COVAR_POP COVAR_SAMP CREATE CROSS CURRENT CURRENT_CONNECTION CURRENT_DATE CURRENT_ROLE CURRENT_TIME CURRENT_TIMESTAMP "
        + "CURRENT_TRANSACTION CURRENT_USER CURSOR DATE DAY DEC DECFLOAT DECIMAL DECLARE DEFAULT DELETE DELETING DETERMINISTIC DISCONNECT DISTINCT DOUBLE DROP ELSE END ESCAPE EXECUTE EXISTS EXTERNAL EXTRACT "
        + "FALSE FETCH FILTER FLOAT FOR FOREIGN FROM FULL FUNCTION GDSCODE GLOBAL GRANT GROUP HAVING HOUR IN INDEX INNER INSENSITIVE INSERT INSERTING INT INT128 INTEGER INTO IS JOIN LATERAL LEADING LEFT LIKE "
        + "LOCAL LOCALTIME LOCALTIMESTAMP LONG LOWER MAX MERGE MIN MINUTE MONTH NATIONAL NATURAL NCHAR NO NOT NULL NUMERIC OCTET_LENGTH OF OFFSET ON ONLY OPEN OR ORDER OUTER OVER PARAMETER PLAN POSITION "
        + "POST_EVENT PRECISION PRIMARY PROCEDURE PUBLICATION REAL RECORD_VERSION RECREATE RECURSIVE REFERENCES REGR_AVGX REGR_AVGY REGR_COUNT REGR_INTERCEPT REGR_R2 REGR_SLOPE REGR_SXX REGR_SXY REGR_SYY "
        + "RELEASE RESETTING RETURN RETURNING_VALUES RETURNS REVOKE RIGHT ROLLBACK ROW ROWS ROW_COUNT SAVEPOINT SCHEMA SCROLL SECOND SELECT SENSITIVE SET SIMILAR SMALLINT SOME SQLCODE SQLSTATE START STDDEV_POP "
        + "STDDEV_SAMP SUM TABLE THEN TIME TIMESTAMP TIMEZONE_HOUR TIMEZONE_MINUTE TO TRAILING TRIGGER TRIM TRUE UNBOUNDED UNION UNIQUE UNKNOWN UPDATE UPDATING UPPER USER USING VALUE VALUES VARBINARY VARCHAR "
        + "VARIABLE VARYING VAR_POP VAR_SAMP VIEW WHEN WHERE WHILE WINDOW WITH WITHOUT YEAR").Split(' ').ToFrozenSet(StringComparer.Ordinal);
}
