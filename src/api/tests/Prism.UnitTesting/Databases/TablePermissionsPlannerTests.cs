using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;

namespace Prism.UnitTesting.Databases;

public sealed class TablePermissionsPlannerTests
{
    [Fact(DisplayName = "OK agrupa GRANT, GRANT WITH GRANT OPTION, REVOKE GRANT OPTION e REVOKE por role")]
    public void BuildPostgres_ShouldGroupStatementsByRoleAndAction()
    {
        TablePermissionChange[] changes =
        [
            new("devs", "select", ETablePermissionAction.Grant),
            new("devs", "INSERT", ETablePermissionAction.Grant),
            new("cloudsqlsuperuser", "UPDATE", ETablePermissionAction.GrantWithOption),
            new("eximia", "DELETE", ETablePermissionAction.RevokeGrantOption),
            new("PUBLIC", "TRUNCATE", ETablePermissionAction.Revoke),
            new("PUBLIC", "REFERENCES", ETablePermissionAction.Revoke)
        ];

        var result = TablePermissionsPlanner.BuildPostgres("public", "product2", changes);

        Assert.True(result.IsSuccess);
        Assert.Equal(
        [
            "GRANT SELECT, INSERT ON TABLE \"public\".\"product2\" TO \"devs\"",
            "GRANT UPDATE ON TABLE \"public\".\"product2\" TO \"cloudsqlsuperuser\" WITH GRANT OPTION",
            "REVOKE GRANT OPTION FOR DELETE ON TABLE \"public\".\"product2\" FROM \"eximia\"",
            "REVOKE TRUNCATE, REFERENCES ON TABLE \"public\".\"product2\" FROM PUBLIC"
        ], result.Value);
    }

    [Fact(DisplayName = "OK escapa aspas duplas em nomes de esquema, tabela e role")]
    public void BuildPostgres_ShouldQuoteIdentifiersSafely()
    {
        TablePermissionChange[] changes =
        [
            new("role\"a", "SELECT", ETablePermissionAction.Grant)
        ];

        var result = TablePermissionsPlanner.BuildPostgres("my\"schema", "my\"table", changes);

        Assert.True(result.IsSuccess);
        var sql = Assert.Single(result.Value);
        Assert.Equal("GRANT SELECT ON TABLE \"my\"\"schema\".\"my\"\"table\" TO \"role\"\"a\"", sql);
    }

    [Fact(DisplayName = "NOK recusa privilégio fora da lista permitida")]
    public void BuildPostgres_ShouldRejectUnknownPrivilege()
    {
        TablePermissionChange[] changes =
        [
            new("devs", "DROP TABLE; --", ETablePermissionAction.Grant)
        ];

        var result = TablePermissionsPlanner.BuildPostgres("public", "product2", changes);

        Assert.True(result.IsFailure);
        Assert.Equal(EDatabaseFailure.EditInvalid, result.Error.Kind);
        Assert.Equal(0, result.Error.Change);
    }

    [Fact(DisplayName = "NOK recusa lista vazia e role em branco")]
    public void BuildPostgres_ShouldRejectEmptyChangesOrRole()
    {
        var empty = TablePermissionsPlanner.BuildPostgres("public", "product2", []);
        Assert.True(empty.IsFailure);
        Assert.Equal(EDatabaseFailure.EditInvalid, empty.Error.Kind);

        var blankRole = TablePermissionsPlanner.BuildPostgres("public", "product2", [new("   ", "SELECT", ETablePermissionAction.Grant)]);
        Assert.True(blankRole.IsFailure);
        Assert.Equal(EDatabaseFailure.EditInvalid, blankRole.Error.Kind);
    }
}
