using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Serilog.Core;
using System.Reflection;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-EDIT-003: a consulta do catálogo da edição vai fora da sessão que leu o resultado, e o esquema em que o nome se procura vai como valor, no lugar da função
/// que diria o da conexão que consulta. Sem ele, a função fica. As do Informix e do Db2, cujo driver não vem com estes testes, estão nos de integração.
/// </summary>
public sealed class EditCatalogPlaceTests
{
    [Trait("AdoDatabaseConnection", "EditRelationQuery")]
    [Theory(DisplayName = "OK o esquema da sessão vai como valor na busca da tabela e do sinônimo, com um marcador para cada valor")]
    [InlineData(EDatabaseEngine.MySql, "DATABASE()")]
    [InlineData(EDatabaseEngine.MariaDb, "DATABASE()")]
    [InlineData(EDatabaseEngine.SqlServer, "SCHEMA_NAME()")]
    [InlineData(EDatabaseEngine.Oracle, "SYS_CONTEXT")]
    [InlineData(EDatabaseEngine.ClickHouse, "currentDatabase()")]
    public void Queries_ShouldTakeTheSchemaOfTheSession_AsAValue(EDatabaseEngine engine, string function)
    {
        //Arrange
        var dialect = ReadOnlySql.DialectOf(engine);
        var here = new EditTableName(null, "pedido", "pedido");

        //Act
        var ofTheConnection = QueriesOf(engine, here);
        var ofTheSession = QueriesOf(engine, here with { CurrentSchema = "loja" });
        var written = QueriesOf(engine, here with { Schema = "vendas", CurrentSchema = "loja" });

        //Assert
        Assert.All(ofTheConnection, query => Assert.Contains(function, query.Sql, StringComparison.Ordinal));
        Assert.All(ofTheSession, query => Assert.DoesNotContain(function, query.Sql, StringComparison.Ordinal));
        Assert.All(ofTheSession, query => Assert.Contains("loja", query.Parameters));
        Assert.All(written, query => Assert.Contains("vendas", query.Parameters));
        Assert.All([.. ofTheConnection, .. ofTheSession, .. written], query => Assert.Equal(ParameterMarkers.Find(query.Sql, dialect).Count, query.Parameters.Count));
    }

    /// <summary>A busca da tabela e, no banco que tem sinônimos, a do sinônimo.</summary>
    private static List<(string Sql, IReadOnlyList<object> Parameters)> QueriesOf(EDatabaseEngine engine, EditTableName table)
    {
        var type = typeof(ManagedEngineDatabaseConnection);
        var connection = new ManagedEngineDatabaseConnection(engine, new ConnectionSettings(engine, "db.exemplo.local", 1, "estoque", "analista", "segredo"), Logger.None);
        object? Ask(string method)
            => type.GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(connection, [table]);

        return [(ValueTuple<string, IReadOnlyList<object>>)Ask("EditRelationQuery")!, .. Ask("SynonymQuery") is ValueTuple<string, IReadOnlyList<object>> synonym ? [synonym] : Array.Empty<(string, IReadOnlyList<object>)>()];
    }
}
