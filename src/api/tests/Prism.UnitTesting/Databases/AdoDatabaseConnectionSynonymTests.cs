using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Serilog;
using Serilog.Core;
using System.Data.Common;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-EDIT-024 e 026: na base, sobre o driver de mentira, o sinônimo seguido até a tabela dele e a tabela de outro banco. É a mesma classe do
/// `AdoDatabaseConnectionTests`, em outro arquivo, para dividir o driver de mentira.
/// </summary>
public sealed partial class AdoDatabaseConnectionTests
{
    private static readonly EditTableName Synonym = new(null, "sin", "\"sin\"");

    [Trait("AdoDatabaseConnection", "DescribeEditTablesAsync")]
    [Fact(DisplayName = "OK o sinônimo de um sinônimo vem com o nome dele e as colunas e as chaves da tabela, no banco em que ela está")]
    public async Task DescribeEditTables_ShouldFollowTheSynonyms_ToTheTable()
    {
        //Arrange
        _catalog["RELATION sin"] = [["loja", "sin", "other", 7L, false]];
        _catalog["COLUMNS"] = [];
        _catalog["EDIT KEYS"] = [];
        _catalog["SYNONYM sin"] = [["loja", "sin", "dona", "sin2", "outro", null]];
        _catalog["RELATION outro:dona.sin2"] = [];
        _catalog["SYNONYM outro:dona.sin2"] = [["dona", "sin2", "dona", "pedido", null, null]];
        _catalog["RELATION outro:dona.pedido"] = [["dona", "pedido", "table", 9L, false]];
        _catalog["COLUMNS IN outro"] = [["id", "INTEGER", false, true, 1, null, null]];
        _catalog["KEYS IN outro"] = [["pk_pedido", true, "id"]];

        //Act
        var described = await (await OpenSynonymsAsync()).DescribeEditTablesAsync(new EditTables([Synonym, Synonym], []), CancellationToken.None);

        //Assert
        var table = described.Value[0]!;
        Assert.Equal(("loja", "sin", EditTableKind.Other, true, null), (table.Schema, table.Name, table.Kind, table.Synonym, table.Id));
        Assert.Equal("id", Assert.Single(table.Columns).Name);
        Assert.Equal(["id"], Assert.Single(table.Keys).Columns);
        Assert.Same(table, described.Value[1]);
        Assert.Single(_sent, sql => sql == "SYNONYM sin");
    }

    [Trait("AdoDatabaseConnection", "DescribeEditTablesAsync")]
    [Fact(DisplayName = "OK o sinônimo que leva a ele mesmo para no limite e fica só com o nome")]
    public async Task DescribeEditTables_ShouldStop_WhenTheSynonymsGoRound()
    {
        //Arrange
        _catalog["RELATION sin"] = [["loja", "sin", "other", 7L, false]];
        _catalog["COLUMNS"] = [];
        _catalog["EDIT KEYS"] = [];
        _catalog["SYNONYM sin"] = [["loja", "sin", null, "sin", null, null]];

        //Act
        var described = await (await OpenSynonymsAsync()).DescribeEditTablesAsync(new EditTables([Synonym], []), CancellationToken.None);

        //Assert
        Assert.Equal(("sin", EditTableKind.Other, false, 0), (described.Value[0]!.Name, described.Value[0]!.Kind, described.Value[0]!.Synonym, described.Value[0]!.Columns.Count));
        Assert.Equal(8, _sent.Count(sql => sql == "SYNONYM sin"));
    }

    /// <summary>
    /// O link do Oracle: a tabela está em outro servidor, e a de mesmo nome que se acha neste (a de um sinônimo público, na segunda linha, ou a do esquema) é outra.
    /// </summary>
    [Trait("AdoDatabaseConnection", "DescribeEditTablesAsync")]
    [Fact(DisplayName = "OK o sinônimo que passa por um link não é seguido, nem o público de mesmo nome no lugar dele")]
    public async Task DescribeEditTables_ShouldNotFollowASynonymThroughALink()
    {
        //Arrange
        _catalog["RELATION sin"] = [];
        _catalog["COLUMNS"] = [["id", "INTEGER", false, true, 1, null, null]];
        _catalog["EDIT KEYS"] = [["pk_pedido", true, "id"]];
        _catalog["SYNONYM sin"] = [["loja", "sin", "dona", "pedido", null, "MATRIZ"], ["PUBLIC", "sin", "dona", "pedido", null, null]];
        _catalog["RELATION dona.pedido"] = [["dona", "pedido", "table", 9L, false]];

        //Act
        var described = await (await OpenSynonymsAsync()).DescribeEditTablesAsync(new EditTables([Synonym], []), CancellationToken.None);

        //Assert
        Assert.Null(Assert.Single(described.Value));
        Assert.DoesNotContain("RELATION dona.pedido", _sent);
    }

    /// <summary>O que o banco recusa ler atrás de um sinônimo, ou em outro banco, não derruba a leitura das outras tabelas; o que ele recusa no da sessão, sim.</summary>
    [Trait("AdoDatabaseConnection", "DescribeEditTablesAsync")]
    [Fact(DisplayName = "OK a recusa do banco atrás de um sinônimo e em outro banco não é a falha da leitura")]
    public async Task DescribeEditTables_ShouldSkip_WhatTheDatabaseRefusesElsewhere()
    {
        //Arrange
        _catalog["RELATION sin"] = [["loja", "sin", "other", 7L, false]];
        _catalog["RELATION pedido"] = [["loja", "pedido", "table", 8L, false]];
        _catalog["COLUMNS"] = [];
        _catalog["EDIT KEYS"] = [];
        _catalog["SYNONYM pedido"] = [];
        _commandFailure = sql => sql is "SYNONYM sin" or "RELATION fora:pedido" ? new FakeDatabaseException("recusa do banco") : null;
        var connection = await OpenSynonymsAsync();
        var elsewhere = new EditTableName(null, "pedido", "\"pedido\"", new EditDatabaseName("fora", null));

        //Act
        var described = await connection.DescribeEditTablesAsync(new EditTables([Synonym, elsewhere, new EditTableName(null, "pedido", "\"pedido\"")], []), CancellationToken.None);
        _commandFailure = sql => sql == "RELATION sin" ? new FakeDatabaseException("recusa do banco") : null;
        var refused = await connection.DescribeEditTablesAsync(new EditTables([Synonym], []), CancellationToken.None);

        //Assert
        Assert.Equal("sin", described.Value[0]!.Name);
        Assert.Null(described.Value[1]);
        Assert.Equal("table", described.Value[2]!.Kind);
        Assert.True(refused.IsFailure);
    }

    private async Task<AdoDatabaseConnection> OpenSynonymsAsync()
        => (AdoDatabaseConnection)(await new SynonymEngineConnection(_driver.Object, BeginProbe, () => _probeRoundTrip(), Logger.None).OpenAsync(CancellationToken.None)).Value;

    /// <summary>Um banco com sinônimos e que lê o catálogo de outro, como o Informix: cada consulta diz de que tabela é.</summary>
    private sealed class SynonymEngineConnection(DbConnection driver, Func<Exception?> beginProbe, Func<Exception?> probeRoundTrip, ILogger logger) : FakeEngineConnection(driver, beginProbe, probeRoundTrip, logger)
    {
        protected override (string Sql, IReadOnlyList<object> Parameters) EditRelationQuery(EditTableName table)
            => ($"RELATION {Of(table)}", []);

        protected override (string Sql, IReadOnlyList<object> Parameters)? SynonymQuery(EditTableName table)
            => ($"SYNONYM {Of(table)}", []);

        protected override (string Columns, string Keys) CatalogSql(EditDatabaseName? database)
            => database is null ? base.CatalogSql(database) : ($"COLUMNS IN {database.Written}", $"KEYS IN {database.Written}");

        private static string Of(EditTableName table)
            => $"{(table.Database is null ? string.Empty : $"{table.Database.Written}:")}{(table.Schema is null ? string.Empty : $"{table.Schema}.")}{table.Name}";
    }
}
