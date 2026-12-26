using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using System.Text.Json;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-PROT-005: a lista das leituras de cada banco, pela fixture escrita à mão (`src/test-fixtures/read-only/statements.json`): os comandos que gravam
/// escondidos num texto, num nome ou num comentário, os que cada banco emenda sem `;` e as leituras comuns, que têm de passar.
/// </summary>
public sealed class ReadOnlySqlFixtureTests
{
    public static TheoryData<EDatabaseEngine, string, bool> Fixture()
    {
        var data = new TheoryData<EDatabaseEngine, string, bool>();
        using var document = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "test-fixtures", "read-only", "statements.json")));
        foreach (var item in document.RootElement.GetProperty("cases").EnumerateArray())
            data.Add(Enum.Parse<EDatabaseEngine>(item.GetProperty("engine").GetString()!, ignoreCase: true), item.GetProperty("sql").GetString()!, item.GetProperty("read").GetBoolean());

        return data;
    }

    [Trait("ReadOnlySql", "Refusal")]
    [Theory(DisplayName = "OK cada comando da fixture passa ou é recusado como ela diz")]
    [MemberData(nameof(Fixture))]
    public void Refusal_ShouldFollowTheFixture(EDatabaseEngine engine, string sql, bool read)
    {
        //Act
        var refusal = ReadOnlySql.Refusal(sql, engine);

        //Assert
        Assert.True(read == refusal is null, $"{engine}: {sql}\nesperado: {(read ? "passa" : "recusa")}; motivo: {refusal ?? "(passou)"}");
    }

    [Trait("ReadOnlySql", "Refusal")]
    [Fact(DisplayName = "OK a fixture tem casos dos dois lados em todos os bancos")]
    public void Fixture_ShouldCoverEveryEngine()
    {
        //Act
        var sides = Fixture().Select(row => (Engine: (EDatabaseEngine)row[0]!, Read: (bool)row[2]!)).Distinct().ToHashSet();

        //Assert
        Assert.All(Enum.GetValues<EDatabaseEngine>(), engine => Assert.True(sides.Contains((engine, true)) && sides.Contains((engine, false)), $"{engine}"));
    }
}
