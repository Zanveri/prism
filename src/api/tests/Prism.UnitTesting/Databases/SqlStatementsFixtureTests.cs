using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using System.Diagnostics;
using System.Text.Json;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-SQL-001: em que comandos um texto se separa em cada banco, pela fixture escrita à mão (`src/test-fixtures/statements/routines.json`), que a tela lê também e em que
/// tem de contar igual: a rotina é um comando só até o fim do corpo, e o `DROP` que vem depois dela é outro.
/// </summary>
public sealed class SqlStatementsFixtureTests
{
    public static TheoryData<EDatabaseEngine, string, string[]> Fixture()
    {
        var data = new TheoryData<EDatabaseEngine, string, string[]>();
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "test-fixtures", "statements", "routines.json")));
        foreach (var item in document.RootElement.GetProperty("cases").EnumerateArray())
            data.Add(
                Enum.Parse<EDatabaseEngine>(item.GetProperty("engine").GetString()!, ignoreCase: true),
                item.GetProperty("sql").GetString()!,
                [.. item.GetProperty("statements").EnumerateArray().Select(statement => statement.GetString()!)]);

        return data;
    }

    [Trait("SqlText", "Statements")]
    [Theory(DisplayName = "OK o texto se separa nos comandos da fixture, e a API recusa o que tem mais de um")]
    [MemberData(nameof(Fixture))]
    public void Statements_ShouldFollowTheFixture(EDatabaseEngine engine, string sql, string[] expected)
    {
        //Arrange
        var dialect = ReadOnlySql.DialectOf(engine);

        //Act
        var statements = SqlText.Statements(sql, dialect).Select(statement => sql[statement.Start..statement.End].Trim());

        //Assert
        Assert.Equal(expected, statements);
        Assert.Equal(expected.Length > 1, SqlText.HasSeveralStatements(sql, dialect));
    }

    [Trait("SqlText", "Statements")]
    [Fact(DisplayName = "OK a fixture tem um DROP depois da rotina em todos os bancos que conectam")]
    public void Fixture_ShouldCoverEveryEngine()
    {
        //Act
        var engines = Fixture().Where(row => ((string)row[1]!).Contains("DROP TABLE", StringComparison.Ordinal)).Select(row => (EDatabaseEngine)row[0]!).ToHashSet();

        //Assert
        Assert.Equal(11, engines.Count);
    }

    [Trait("SqlText", "Statements")]
    [Theory(DisplayName = "OK o comando que vai ao Oracle leva o `;` do bloco, e não o do gatilho que é um CALL")]
    [InlineData("CREATE TRIGGER g BEFORE INSERT ON t FOR EACH ROW CALL chama(:new.id);", "CREATE TRIGGER g BEFORE INSERT ON t FOR EACH ROW CALL chama(:new.id)")]
    [InlineData("CREATE TRIGGER g BEFORE INSERT ON t FOR EACH ROW BEGIN chama(:new.id); END;\n/\n", "CREATE TRIGGER g BEFORE INSERT ON t FOR EACH ROW BEGIN chama(:new.id); END;")]
    [InlineData("DECLARE x NUMBER; BEGIN x := 1; END;", "DECLARE x NUMBER; BEGIN x := 1; END;")]
    [InlineData("CREATE FUNCTION j RETURN NUMBER AS LANGUAGE JAVA NAME 'A.b() return int';", "CREATE FUNCTION j RETURN NUMBER AS LANGUAGE JAVA NAME 'A.b() return int';")]
    [InlineData("SELECT 1 FROM dual;", "SELECT 1 FROM dual")]
    public void Statement_ShouldKeepTheSemicolonOfTheOracleBlock(string sql, string expected)
    {
        //Act
        var statement = SqlText.Statement(sql, ESqlDialect.Oracle);

        //Assert
        Assert.Equal(expected, statement);
    }

    [Trait("SqlText", "Statements")]
    [Fact(DisplayName = "OK o custo cresce com o tamanho do texto, e não com o quadrado dele")]
    public void Statements_ShouldBeLinear()
    {
        //Arrange
        // O bloco numa linha só, cheio de divisões: procurar o começo e o fim da linha a cada barra custava a linha inteira.
        static string Divisions(int count)
            => $"BEGIN x := 1{string.Concat(Enumerable.Repeat(" / 2 / 3 + aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", count))}; END;";

        static string Blocks(int count)
            => string.Concat(Enumerable.Repeat("CREATE OR REPLACE PROCEDURE p AS BEGIN NULL; END;\n/\n", count));

        //Act
        var divisions = Ratio(Divisions, 2_500);
        var blocks = Ratio(Blocks, 1_500);

        //Assert
        // O texto é 16 vezes maior: o custo linear fica perto de 16, e o quadrático, de 256. A folga é para a máquina ocupada.
        Assert.True(divisions < 80, $"divisões: {divisions:0.0} vezes");
        Assert.True(blocks < 80, $"blocos: {blocks:0.0} vezes");
    }

    /// <summary>Quantas vezes mais custa ler o texto 16 vezes maior, pelo menor de cinco tempos de cada um.</summary>
    private static double Ratio(Func<int, string> text, int count)
    {
        var small = text(count);
        var large = text(count * 16);
        Best(small);

        return Best(large) / Best(small);

        static double Best(string sql)
            => Enumerable.Range(0, 5).Min(run =>
            {
                var watch = Stopwatch.GetTimestamp();
                _ = SqlText.HasSeveralStatements(sql, ESqlDialect.Oracle);
                _ = SqlText.Statement(sql, ESqlDialect.Oracle);

                return Stopwatch.GetElapsedTime(watch).TotalMilliseconds;
            });
    }
}
