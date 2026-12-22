using System.Text.Json;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;

namespace Prism.UnitTesting.Databases;

public sealed class VirtualPrimaryKeyTests
{
    private const long TableID = 20001;

    private static readonly EditTableName Events = new("public", "events", "\"public\".\"events\"");

    private static readonly ColumnInfo[] NoPkColumns =
    [
        new("event_id", "bigint", true, false, 1, null, null),
        new("event_type", "text", true, false, 2, null, null),
        new("payload", "jsonb", true, false, 3, null, null),
        new("raw_bytes", "bytea", true, false, 4, null, null)
    ];

    private static readonly QueryColumn[] ResultColumns =
    [
        new("event_id", "bigint", "number", new ColumnOrigin(TableID, 1)),
        new("event_type", "text", "text", new ColumnOrigin(TableID, 2)),
        new("payload", "jsonb", "text", new ColumnOrigin(TableID, 3)),
        new("raw_bytes", "bytea", "binary", new ColumnOrigin(TableID, 4))
    ];

    private static readonly EditCatalogTable Catalog = new("public", "events", EditTableKind.Table, TableID, false, NoPkColumns, []);

    private static readonly ResultSource Source = new(null, [new FromTable(Events, null)], [new SelectItem.All()]);

    [Fact(DisplayName = "OK tabela sem PK informa candidatos elegíveis para chave virtual (sem colunas binárias) e continua somente leitura até o usuário escolher")]
    public void Resolve_WithoutVirtualKey_ExposesEligibleCandidates()
    {
        var resolved = EditTargetResolver.Resolve(ESqlDialect.PostgreSql, Source, ResultColumns, [Catalog]);

        Assert.True(resolved.IsSuccess);
        var table = Assert.Single(resolved.Value.Tables);
        Assert.False(table.Editable);
        Assert.False(table.VirtualKey);
        Assert.Equal([0, 1, 2], table.VirtualKeyCandidates);
        Assert.False(resolved.Value.RowOperations);
    }

    [Fact(DisplayName = "OK com chave primária virtual válida, tabela sem PK torna-se editável com VirtualKey = true")]
    public void Resolve_WithVirtualKey_MakesTableEditable()
    {
        var resolved = EditTargetResolver.Resolve(
            ESqlDialect.PostgreSql,
            Source,
            ResultColumns,
            [Catalog],
            [new VirtualTableKey(0, [0, 1, 2])]);

        Assert.True(resolved.IsSuccess);
        var table = Assert.Single(resolved.Value.Tables);
        Assert.True(table.Editable);
        Assert.True(table.VirtualKey);
        Assert.Equal([0, 1, 2], table.Key);
        Assert.Equal(["event_id", "event_type", "payload"], table.KeyColumns);
        Assert.Equal([0, 1, 2], table.VirtualKeyCandidates);
        Assert.True(resolved.Value.RowOperations);
    }

    [Fact(DisplayName = "OK chave virtual contendo coluna binária ou fora dos candidatos é ignorada e mantém somente leitura")]
    public void Resolve_WithInvalidVirtualKeyColumn_KeepsReadOnly()
    {
        var resolved = EditTargetResolver.Resolve(
            ESqlDialect.PostgreSql,
            Source,
            ResultColumns,
            [Catalog],
            [new VirtualTableKey(0, [0, 3])]);

        Assert.True(resolved.IsSuccess);
        var table = Assert.Single(resolved.Value.Tables);
        Assert.False(table.Editable);
        Assert.False(table.VirtualKey);
    }

    [Fact(DisplayName = "OK EditPlanner emite IS NULL no WHERE para colunas anuláveis da chave primária virtual")]
    public void Plan_WithNullableVirtualKey_UsesIsNullInWhere()
    {
        var resolved = EditTargetResolver.Resolve(
            ESqlDialect.PostgreSql,
            Source,
            ResultColumns,
            [Catalog],
            [new VirtualTableKey(0, [0, 1, 2])]);

        var changes = new EditChange[]
        {
            new(EEditKind.Update, 0, ["42", null, "{\"a\":1}"], [new EditValue(1, "created")]),
            new(EEditKind.Delete, 0, [null, "ping", null], [])
        };

        var planned = EditPlanner.Plan(ESqlDialect.PostgreSql, resolved.Value, ResultColumns, changes);

        Assert.True(planned.IsSuccess);
        Assert.Equal(
        [
            "DELETE FROM \"public\".\"events\" WHERE \"event_id\" IS NULL AND \"event_type\" = $1 AND \"payload\" IS NULL",
            "UPDATE \"public\".\"events\" SET \"event_type\" = $1 WHERE \"event_id\" = $2 AND \"event_type\" IS NULL AND \"payload\" = $3"
        ], planned.Value.Select(command => command.Sql));
        Assert.Equal([["ping"], ["created", "42", "{\"a\":1}"]], planned.Value.Select(command => command.Parameters.Select(parameter => (string?)parameter.Value).ToArray()));
    }

    [Fact(DisplayName = "OK EditTargetResolver.Same detecta mudança entre chave virtual e ausência dela ou colunas diferentes")]
    public void Same_ShouldDetectVirtualKeyChanges()
    {
        var first = EditTargetResolver.Resolve(ESqlDialect.PostgreSql, Source, ResultColumns, [Catalog], [new VirtualTableKey(0, [0])]).Value;
        var second = EditTargetResolver.Resolve(ESqlDialect.PostgreSql, Source, ResultColumns, [Catalog], [new VirtualTableKey(0, [0, 1])]).Value;

        Assert.True(EditTargetResolver.Same(first, first));
        Assert.False(EditTargetResolver.Same(first, second));
    }

    [Fact(DisplayName = "OK WholeColumnSql usa comparação segura para NULL quando a chave virtual é anulável")]
    public void WholeColumnSql_WithNullableVirtualKey_UsesNullSafeExists()
    {
        var target = EditTargetResolver.Resolve(
            ESqlDialect.PostgreSql,
            Source,
            ResultColumns,
            [Catalog],
            [new VirtualTableKey(0, [0])]).Value;

        var change = new EditChange(EEditKind.UpdateAll, 0, [], [new EditValue(1, "done")], Rows: 5);
        var preview = WholeColumnSql.Preview(ESqlDialect.PostgreSql, "SELECT * FROM public.events ORDER BY event_id LIMIT 5", read: true, target, ResultColumns, change, 0);

        Assert.True(preview.IsSuccess);
        Assert.Contains("EXISTS", preview.Value[1].Sql);
        Assert.Contains("IS NULL", preview.Value[1].Sql);
    }

    [Fact(DisplayName = "OK EditTargetDto omite virtualKey, virtualKeyCandidates e comment quando vazios ou padrão e os serializa quando presentes")]
    public void EditTargetDto_JsonOmitsDefaultVirtualKeyAndNullComment()
    {
        var webOptions = new JsonSerializerOptions(JsonSerializerDefaults.Web);

        var plain = new EditTarget(
            [new EditTable("public", "pedido", [0], true, null, EditTableKind.Table, ["id"], VirtualKey: false, VirtualKeyCandidates: [])],
            [new EditColumn(0, "id", true, null, false, null, "integer", Comment: null)],
            RowOperations: true,
            OneAtATime: false).ToDto();

        var plainJson = JsonSerializer.Serialize(plain, webOptions);
        Assert.DoesNotContain("virtualKey", plainJson);
        Assert.DoesNotContain("virtualKeyCandidates", plainJson);
        Assert.DoesNotContain("comment", plainJson);

        var withVirtual = new EditTarget(
            [new EditTable("public", "events", [0, 1], true, null, EditTableKind.Table, ["event_id", "event_type"], VirtualKey: true, VirtualKeyCandidates: [0, 1, 2])],
            [new EditColumn(0, "event_id", true, null, true, null, "bigint", Comment: "Identificador do evento")],
            RowOperations: true,
            OneAtATime: false).ToDto();

        var virtualJson = JsonSerializer.Serialize(withVirtual, webOptions);
        Assert.Contains("\"virtualKey\":true", virtualJson);
        Assert.Contains("\"virtualKeyCandidates\":[0,1,2]", virtualJson);
        Assert.Contains("\"comment\":\"Identificador do evento\"", virtualJson);
    }
}
