using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Clients.Routines;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;
using System.Reflection;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-ROTINA-001 a 004: a montagem de uma rotina a partir do que o catálogo de cada banco devolve, sem banco. As linhas têm o formato das que o banco de verdade
/// devolveu (Firebird 2.5, 3 e 5, MySQL 8.4, MariaDB 11.8, SQL Server 2022, Oracle 21 e 23, ClickHouse 26 e DuckDB 1.5).
/// </summary>
public sealed class RoutineCatalogTests
{
    private static readonly RoutineTarget Procedure = new("PUBLIC", "SOMA", RoutineKind.Procedure);

    private static RoutineHead Head(string? missing = RoutineDefinitionMissing.NoPermission, params string?[] details)
        => new("SOMA", null, null, "SQL", null, null, missing, details);

    private static IReadOnlyList<IReadOnlyList<string?>> Rows(params string?[][] rows)
        => rows;

    private static RoutineInfo Build(RoutineCatalog catalog, RoutineTarget target, RoutineHead head, IReadOnlyList<IReadOnlyList<string?>> parameters, params IReadOnlyList<IReadOnlyList<string?>>[] sources)
        => catalog.Build(target, head, catalog.ReadParameters(head, parameters), sources);

    /// <summary>A linha de um parâmetro do Firebird: nome, direção, domínio, `TYPE OF`, tabela, coluna, padrão, nulo, tipo, subtipo, tamanho, precisão, escala, caracteres, conjunto, collation.</summary>
    private static string?[] Field(string? name, string mode, string? domain, string? typeOf, string? table, string? column, string? defaultSource, string? notNull, params string?[] type)
        => [name, mode, domain, typeOf, table, column, defaultSource, notNull, .. type];

    [Trait("FirebirdRoutines", "Build")]
    [Fact(DisplayName = "OK o Firebird guarda só o corpo, e o CREATE OR ALTER sai com os parâmetros, os domínios, os padrões e as colunas do retorno")]
    public void Firebird_ShouldAssembleTheProcedure()
    {
        //Act
        var routine = Build(new FirebirdRoutines("LI-V3.0.14.33856 Firebird 3.0/tcp (3bda17d98b00)/P15:C"), Procedure, Head(details: [null, null, null, "0"]), Rows(
            Field("A", "in    ", "RDB$14", "0", null, null, null, null, "8", "0", "4", "0", "0", null, null, null),
            Field("D", "in    ", "D_NOME", "1", null, null, null, null, "37", "0", "160", null, "0", "40", null, "UNICODE_CI"),
            Field("E", "in    ", "RDB$2", "1", "PEDIDO", "VALOR", null, null, "16", "1", "8", "12", "-2", null, null, null),
            Field("F", "in    ", "RDB$15", "0", null, null, null, "1", "37", "0", "80", null, "0", "20", "WIN1252", null),
            Field("Com Espaço", "in    ", "RDB$16", "0", null, null, null, null, "261", "1", "8", null, "0", null, null, null),
            Field("ORDER", "in    ", "RDB$17", "0", null, null, null, null, "16", "0", "8", "0", "0", null, null, null),
            Field("B", "in    ", "RDB$18", "0", null, null, "= 1.5", null, "16", "1", "8", "10", "-2", null, null, null),
            Field("C", "in    ", "D_NOME", "0", null, null, "DEFAULT 'olá'", null, "37", "0", "160", null, "0", "40", null, "UNICODE_CI"),
            Field("TOTAL", "return", "RDB$19", "0", null, null, null, null, "16", "2", "8", "18", "-2", null, null, null),
            Field("TEXTO", "return", "RDB$20", "0", null, null, null, null, "37", "0", "120", null, "0", "30", null, "UNICODE_CI")), Rows(["  DECLARE X INTEGER;   \nBEGIN\n  -- ação   \n  SUSPEND;\nEND"]));

        //Assert
        Assert.Equal("""
            CREATE OR ALTER PROCEDURE SOMA (
                A INTEGER,
                D TYPE OF D_NOME,
                E TYPE OF COLUMN PEDIDO.VALOR,
                F VARCHAR(20) CHARACTER SET WIN1252 NOT NULL,
                "Com Espaço" BLOB SUB_TYPE TEXT,
                "ORDER" BIGINT,
                B NUMERIC(10,2) = 1.5,
                C D_NOME = 'olá')
            RETURNS (
                TOTAL DECIMAL(18,2),
                TEXTO VARCHAR(30) COLLATE UNICODE_CI)
            AS
              DECLARE X INTEGER;   
            BEGIN
              -- ação   
              SUSPEND;
            END
            """.ReplaceLineEndings("\n"), routine.Definition);
        Assert.Equal((RoutineDefinitionNote.Assembled, null), (routine.DefinitionNote, routine.DefinitionMissing));
        Assert.Equal([(7, "B", "in", "1.5"), (8, "C", "in", "'olá'"), (1, "TOTAL", "return", null), (2, "TEXTO", "return", null)], routine.Parameters.Skip(6).Select(parameter => (parameter.Position, parameter.Name!, parameter.Mode, parameter.DefaultValue)));
    }

    [Trait("FirebirdRoutines", "Build")]
    [Fact(DisplayName = "OK a função do Firebird diz o tipo do retorno, a externa sai com o endereço, e a UDF antiga vem sem código, com o motivo")]
    public void Firebird_ShouldAssembleTheFunction()
    {
        //Arrange
        var catalog = new FirebirdRoutines("LI-V5.0.4.1812 Firebird 5.0/tcp (9f741857dd04)/P16:C");
        var target = Procedure with { Kind = RoutineKind.Function };
        var parameters = Rows(
            Field(null, "return", "RDB$21", "0", null, null, null, null, "16", "0", "8", "0", "0", null, null, null),
            Field("N", "in", "RDB$22", "0", null, null, "= 2", null, "8", "0", "4", "0", "0", null, null, null));

        //Act
        var written = Build(catalog, target, Head(details: ["DEFINER", null, null, "1"]), parameters, Rows(["BEGIN RETURN N * 2; END"]));
        var external = Build(catalog, target, Head(details: [null, "libx!f'x", "UDR", "0"]), parameters, Rows([(string?)null]));
        var legacy = Build(catalog, target, Head(RoutineDefinitionMissing.External, [null, "IB_UDF_abs", null, "0"]), Rows(
            Field(null, "return", null, null, null, null, null, null, "27", null, "8", null, "0", null, null, null),
            Field(null, "in", null, null, null, null, null, null, "40", null, "81", null, "0", "80", null, null)), Rows([(string?)null]));

        //Assert
        Assert.Equal("CREATE OR ALTER FUNCTION SOMA (\n    N INTEGER = 2)\nRETURNS BIGINT DETERMINISTIC\nSQL SECURITY DEFINER\nAS\nBEGIN RETURN N * 2; END", written.Definition);
        Assert.Equal(("BIGINT", 1), (written.Returns, written.Parameters.Count));
        Assert.Equal("CREATE OR ALTER FUNCTION SOMA (\n    N INTEGER = 2)\nRETURNS BIGINT\nEXTERNAL NAME 'libx!f''x'\nENGINE UDR", external.Definition);
        Assert.Equal((null, RoutineDefinitionMissing.External, null, "DOUBLE PRECISION"), (legacy.Definition, legacy.DefinitionMissing, legacy.DefinitionNote, legacy.Returns));
        Assert.Equal([new RoutineParameterInfo(1, null, "CSTRING(80)", "in", null)], legacy.Parameters);
    }

    [Trait("FirebirdRoutines", "Build")]
    [Fact(DisplayName = "OK o package do Firebird é a especificação e o corpo, e só a especificação quando não há corpo")]
    public void Firebird_ShouldAssembleThePackage()
    {
        //Arrange
        var catalog = new FirebirdRoutines("LI-V3.0.14.33856 Firebird 3.0/tcp");
        var target = Procedure with { Name = "Pct", Kind = RoutineKind.Package };

        //Act
        var whole = Build(catalog, target, Head(details: [(string?)null]), [], Rows(["BEGIN\n  PROCEDURE P;\nEND", "BEGIN\n  PROCEDURE P AS BEGIN END\nEND"]));
        var header = Build(catalog, target, Head(details: [(string?)null]), [], Rows(["BEGIN\n  PROCEDURE P;\nEND", null]));

        //Assert
        Assert.Equal("CREATE OR ALTER PACKAGE \"Pct\"\nAS\nBEGIN\n  PROCEDURE P;\nEND\n\nRECREATE PACKAGE BODY \"Pct\"\nAS\nBEGIN\n  PROCEDURE P AS BEGIN END\nEND", whole.Definition);
        Assert.Equal("CREATE OR ALTER PACKAGE \"Pct\"\nAS\nBEGIN\n  PROCEDURE P;\nEND", header.Definition);
    }

    /// <summary>A coluna que uma versão não tem derruba a consulta inteira, e a lista com ela.</summary>
    [Trait("FirebirdRoutines", "ObjectsSql")]
    [Theory(DisplayName = "OK as consultas do Firebird 2.5 não citam as colunas do 3, e as do 3 não citam as do 4")]
    [InlineData("LI-V2.5.9.27139 Firebird 2.5/tcp (5828362f3968)/P12", false, false)]
    [InlineData("LI-V3.0.14.33856 Firebird 3.0/tcp (3bda17d98b00)/P15:C", true, false)]
    [InlineData("LI-V5.0.4.1812 Firebird 5.0/tcp (9f741857dd04)/P16:C", true, true)]
    [InlineData("desconhecida", false, false)]
    public void Firebird_ShouldQueryOnlyWhatTheVersionHas(string version, bool packages, bool security)
    {
        //Arrange
        var catalog = new FirebirdRoutines(version);
        var targets = RoutineKind.All.Select(kind => Procedure with { Kind = kind }).ToList();

        //Act
        var sql = string.Join('\n', [catalog.CountSql, catalog.ObjectsSql, .. targets.SelectMany(target => new[] { catalog.Heads(target), catalog.Heads(target) is null ? null : catalog.Parameters(target, Head()) }.Concat(catalog.Heads(target) is null ? [] : catalog.Sources(target, Head()))).OfType<RoutineQuery>().Select(query => query.Sql)]);

        //Assert
        Assert.Equal(packages, sql.Contains("RDB$PACKAGE", StringComparison.Ordinal));
        Assert.Equal(packages, sql.Contains("RDB$ENGINE_NAME", StringComparison.Ordinal));
        Assert.Equal(packages, sql.Contains("RDB$FUNCTION_SOURCE", StringComparison.Ordinal));
        Assert.Equal(security, sql.Contains("RDB$SQL_SECURITY", StringComparison.Ordinal));
        Assert.Equal(packages, catalog.Heads(Procedure with { Kind = RoutineKind.Package }) is not null);
    }

    /// <summary>No Firebird toda conta lê o texto de uma rotina: o que falta foi apagado do catálogo, e a tela não pode mandar pedir permissão.</summary>
    [Trait("FirebirdRoutines", "Heads")]
    [Theory(DisplayName = "OK a rotina do Firebird sem texto diz que o banco não o guarda, e não que falta permissão")]
    [InlineData(RoutineKind.Procedure)]
    [InlineData(RoutineKind.Function)]
    [InlineData(RoutineKind.Package)]
    public void Firebird_ShouldSayTheSourceIsNotStored(string kind)
    {
        //Arrange
        var catalog = new FirebirdRoutines("LI-V5.0.4.1812 Firebird 5.0/tcp (9f741857dd04)/P16:C");

        //Act
        var sql = Assert.IsType<RoutineQuery>(catalog.Heads(Procedure with { Kind = kind })).Sql;

        //Assert
        Assert.Contains($"'{RoutineDefinitionMissing.NotStored}'", sql, StringComparison.Ordinal);
        Assert.DoesNotContain(RoutineDefinitionMissing.NoPermission, sql, StringComparison.Ordinal);
    }

    [Trait("OracleRoutines", "Build")]
    [Fact(DisplayName = "OK o Oracle junta as linhas com as quebras delas, e o package é a especificação e o corpo, com a barra entre os dois")]
    public void Oracle_ShouldJoinTheLines()
    {
        //Arrange
        var catalog = new OracleRoutines();
        var package = Procedure with { Kind = RoutineKind.Package };

        //Act
        var procedure = Build(catalog, Procedure, Head(), [], Rows(["PROCEDURE soma IS\n"], ["BEGIN\n"], ["  -- ação   \n"], ["\n"], ["END;"]));
        var whole = Build(catalog, package, Head(), [], Rows(["PACKAGE pct AS\n"], ["END;\n"]), Rows(["PACKAGE BODY pct AS\n"], ["END;"]));
        var specification = Build(catalog, package, Head(), [], Rows(["PACKAGE pct AS\n"], ["END;"]), []);
        var hidden = Build(catalog, Procedure, Head(), [], []);

        //Assert
        Assert.Equal("CREATE OR REPLACE PROCEDURE soma IS\nBEGIN\n  -- ação   \n\nEND;", procedure.Definition);
        Assert.Equal("CREATE OR REPLACE PACKAGE pct AS\nEND;\n/\n\nCREATE OR REPLACE PACKAGE BODY pct AS\nEND;", whole.Definition);
        Assert.Equal("CREATE OR REPLACE PACKAGE pct AS\nEND;", specification.Definition);
        Assert.Equal((null, RoutineDefinitionMissing.NoPermission), (hidden.Definition, hidden.DefinitionMissing));
        Assert.All([procedure, whole, specification], routine => Assert.Null(routine.DefinitionNote));
    }

    [Trait("OracleRoutines", "Build")]
    [Fact(DisplayName = "OK a rotina embrulhada do Oracle vem sem código, e o package com só o corpo embrulhado mostra os dois")]
    public void Oracle_ShouldSayWhenItIsWrapped()
    {
        //Arrange
        var catalog = new OracleRoutines();
        const string wrapped = " wrapped \na000000\n369\nabcd\nb\n2c 61\nMpfSSFNg6FOB\n";

        //Act
        var procedure = Build(catalog, Procedure, Head(), [], Rows([$"PROCEDURE cifrada{wrapped}"]));
        var quoted = Build(catalog, Procedure, Head(), [], Rows([$"PROCEDURE \"Com Espaço\"{wrapped}"]));
        var package = Build(catalog, Procedure with { Kind = RoutineKind.Package }, Head(), [], Rows(["PACKAGE pct AS END;"]), Rows([$"PACKAGE BODY pct{wrapped}"]));
        var comment = Build(catalog, Procedure, Head(), [], Rows(["PROCEDURE soma IS -- wrapped \nBEGIN NULL; END;"]));

        //Assert
        Assert.All([procedure, quoted], routine => Assert.Equal((null, RoutineDefinitionMissing.Encrypted), (routine.Definition, routine.DefinitionMissing)));
        Assert.Equal($"CREATE OR REPLACE PACKAGE pct AS END;\n/\n\nCREATE OR REPLACE PACKAGE BODY pct{wrapped.TrimEnd('\n')}", package.Definition);
        Assert.StartsWith("CREATE OR REPLACE PROCEDURE soma", comment.Definition, StringComparison.Ordinal);
    }

    [Trait("MySqlRoutines", "Sources")]
    [Fact(DisplayName = "OK o SHOW CREATE leva os nomes entre crases, com a crase dobrada, e o código é a terceira coluna dele")]
    public void MySql_ShouldQuoteTheNames()
    {
        //Arrange
        var catalog = new MySqlRoutines();
        var target = new RoutineTarget("lo`ja", "soma", RoutineKind.Procedure);
        var head = Head(details: "0") with { Key = "com `crase; DROP" };

        //Act
        var sources = catalog.Sources(target, head);
        var package = catalog.Sources(target with { Kind = RoutineKind.Package }, head with { Details = ["1"] });
        var routine = catalog.Build(target, head, [], [Rows(["soma", "STRICT_TRANS_TABLES", "CREATE PROCEDURE `soma`()\nSELECT 1"])]);
        var hidden = catalog.Build(target, head, [], [Rows(["soma", "", null])]);

        //Assert
        Assert.Equal(["SHOW CREATE PROCEDURE `lo``ja`.`com ``crase; DROP`"], sources.Select(source => source.Sql));
        Assert.Equal(["SHOW CREATE PACKAGE `lo``ja`.`com ``crase; DROP`", "SHOW CREATE PACKAGE BODY `lo``ja`.`com ``crase; DROP`"], package.Select(source => source.Sql));
        Assert.Equal("CREATE PROCEDURE `soma`()\nSELECT 1", routine.Definition);
        Assert.Equal((null, RoutineDefinitionMissing.NoPermission), (hidden.Definition, hidden.DefinitionMissing));
    }

    [Trait("MySqlRoutines", "Sources")]
    [Theory(DisplayName = "OK a procedure e a função com o nome de um package do MariaDB mostram o código delas, e não o dele")]
    [InlineData(RoutineKind.Procedure, "SHOW CREATE PROCEDURE `loja`.`igual`")]
    [InlineData(RoutineKind.Function, "SHOW CREATE FUNCTION `loja`.`igual`")]
    public void MySql_ShouldNotShowThePackageOfTheSameName(string kind, string expected)
    {
        //Act
        var sources = new MySqlRoutines().Sources(new RoutineTarget("loja", "igual", kind), Head(details: "1") with { Key = "igual" });

        //Assert
        Assert.Equal([expected], sources.Select(source => source.Sql));
    }

    [Trait("ClickHouseRoutines", "ObjectsSql")]
    [Theory(DisplayName = "OK o ClickHouse antigo não tem as colunas novas de system.functions, e a árvore e a lista não as pedem")]
    [InlineData("21.8.15.7", false, false)]
    [InlineData("21.11.1.1", true, false)]
    [InlineData("22.3.20.29", true, false)]
    [InlineData("22.8.21.38", true, false)]
    [InlineData("22.9.7.34", true, true)]
    [InlineData("26.1.2.11", true, true)]
    [InlineData("", true, true)]
    public void ClickHouse_ShouldAskOnlyTheColumnsOfTheVersion(string version, bool origin, bool description)
    {
        //Arrange
        var catalog = new ClickHouseRoutines(version);

        //Act
        var head = catalog.Heads(new RoutineTarget("default", "linha", RoutineKind.Function))!.Sql;

        //Assert
        Assert.All([catalog.CountSql, catalog.ObjectsSql, head], sql => Assert.Equal(origin, sql.Contains("origin", StringComparison.Ordinal)));
        Assert.All([catalog.ObjectsSql, head], sql => Assert.Equal(description, sql.Contains("description", StringComparison.Ordinal)));
        Assert.Equal(origin, head.Contains("create_query AS create_query", StringComparison.Ordinal));
        Assert.DoesNotContain("CASE origin", head, StringComparison.Ordinal);
    }

    [Trait("ClickHouseRoutines", "Build")]
    [Theory(DisplayName = "OK os nomes dos parâmetros do ClickHouse saem do código, antes da seta")]
    [InlineData("CREATE FUNCTION linha AS (x, k, b) -> ((k * x) + b)", "x|k|b")]
    [InlineData("CREATE FUNCTION um_so AS x -> concat(x, 'ção -> (a, b)')", "x")]
    [InlineData("CREATE FUNCTION sem_nada AS () -> 42", "")]
    [InlineData("CREATE FUNCTION `com espaço` AS (`um dois`, y) -> concat(`um dois`, y)", "um dois|y")]
    public void ClickHouse_ShouldReadTheParametersOfTheLambda(string definition, string names)
    {
        //Act
        var routine = Build(new ClickHouseRoutines("26.1.2.11"), new RoutineTarget("default", "linha", RoutineKind.Function), Head(RoutineDefinitionMissing.External, definition), []);

        //Assert
        Assert.Equal((definition, null), (routine.Definition, routine.DefinitionMissing));
        Assert.Equal(names, string.Join('|', routine.Parameters.Select(parameter => parameter.Name)));
        Assert.All(routine.Parameters, parameter => Assert.Equal((null, "in"), (parameter.Type, parameter.Mode)));
    }

    [Trait("ClickHouseRoutines", "Build")]
    [Fact(DisplayName = "OK a função executável do ClickHouse não tem código, com o motivo")]
    public void ClickHouse_ShouldSayWhenItIsExternal()
    {
        //Act
        var routine = Build(new ClickHouseRoutines("26.1.2.11"), new RoutineTarget("default", "linha", RoutineKind.Function), Head(RoutineDefinitionMissing.External, string.Empty), []);

        //Assert
        Assert.Equal((null, RoutineDefinitionMissing.External), (routine.Definition, routine.DefinitionMissing));
        Assert.Empty(routine.Parameters);
    }

    [Trait("DuckDbRoutines", "Build")]
    [Fact(DisplayName = "OK a macro do DuckDB é montada com todas as versões, sem OR REPLACE, e diz que o padrão dos parâmetros não vem")]
    public void DuckDb_ShouldAssembleTheMacro()
    {
        //Arrange
        var catalog = new DuckDbRoutines();
        var target = new RoutineTarget("main", "Com Espaço", RoutineKind.Function);

        //Act
        var overloaded = catalog.Build(target, Head(), [], [Rows(["a", "macro", "a", "", "1"], ["(a + b)", "macro", "a\u001fB b", "INTEGER\u001f", "2"])]);
        var table = catalog.Build(target with { Name = "tab" }, Head(), [], [Rows(["SELECT 1 AS um", "table_macro", "", "", "0"])]);

        //Assert
        Assert.Equal("CREATE MACRO main.\"Com Espaço\"(a) AS a,\n    (a INTEGER, \"B b\") AS (a + b)", overloaded.Definition);
        Assert.Equal([new RoutineParameterInfo(1, "a", "INTEGER", "in", null), new RoutineParameterInfo(2, "B b", null, "in", null)], overloaded.Parameters);
        Assert.Equal(("CREATE MACRO main.tab() AS TABLE SELECT 1 AS um", RoutineDefinitionNote.Assembled), (table.Definition, table.DefinitionNote));
        Assert.Equal(RoutineDefinitionNote.AssembledWithoutDefaults, overloaded.DefinitionNote);
    }

    public static TheoryData<EDatabaseEngine> Engines()
        => [EDatabaseEngine.Sqlite, EDatabaseEngine.MySql, EDatabaseEngine.MariaDb, EDatabaseEngine.SqlServer, EDatabaseEngine.Oracle, EDatabaseEngine.Firebird, EDatabaseEngine.DuckDb, EDatabaseEngine.ClickHouse, EDatabaseEngine.BigQuery, EDatabaseEngine.Databricks];

    /// <summary>A consulta da lista recebe só o esquema: um marcador a mais fica sem valor, e o driver do Firebird recusava a lista inteira por isso.</summary>
    [Trait("ManagedEngineDatabaseConnection", "GetObjectsAsync")]
    [Theory(DisplayName = "OK a lista de rotinas tem um marcador só, e cada consulta do detalhe, tantos quantos os valores")]
    [MemberData(nameof(Engines))]
    public void Queries_ShouldHaveAMarkerForEachValue(EDatabaseEngine engine)
    {
        //Arrange
        var connection = new ManagedEngineDatabaseConnection(engine, new ConnectionSettings(engine, "db.exemplo.local", 1, "estoque", "analista", "segredo"), Logger.None);
        var dialect = ReadOnlySql.DialectOf(engine);
        var list = (string)typeof(ManagedEngineDatabaseConnection).GetMethod("ObjectsSql", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(connection, ["routines"])!;
        var catalog = (RoutineCatalog?)typeof(ManagedEngineDatabaseConnection).GetProperty("Routines", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(connection);
        var targets = RoutineKind.All.Select(kind => new RoutineTarget("loja", "so'ma", kind));
        var head = Head(details: ["1", null, null, null]);

        //Act
        var queries = catalog is null ? [] : targets.Where(target => catalog.Heads(target) is not null).SelectMany(target => new[] { catalog.Heads(target), catalog.Parameters(target, head) }.Concat(catalog.Sources(target, head))).OfType<RoutineQuery>().ToList();

        //Assert
        Assert.Single(ParameterMarkers.Find(list, dialect));
        Assert.All(queries, query => Assert.Equal(query.Parameters.Count, ParameterMarkers.Find(query.Sql, dialect).Count));
        Assert.All(queries, query => Assert.DoesNotContain("so'ma", query.Sql, StringComparison.Ordinal));
    }
}
