using CSharpFunctionalExtensions;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Resources;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// Monta os comandos SQL (<c>GRANT</c> / <c>REVOKE</c>) para alterar permissões de uma tabela no PostgreSQL.
/// Valida todos os privilégios contra a lista fixa suportada e cita os identificadores com aspas duplas (exceto <c>PUBLIC</c>).
/// </summary>
internal static class TablePermissionsPlanner
{
    private static readonly ResourceManager Texts = new(typeof(TablePermissionsPlanner));

    public static readonly IReadOnlyList<string> PostgresTablePrivileges =
    [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER"
    ];

    private static readonly HashSet<string> AllowedPrivileges = new(
        [.. PostgresTablePrivileges, "MAINTAIN"],
        StringComparer.OrdinalIgnoreCase);

    public static Result<IReadOnlyList<string>, DatabaseFailure> BuildPostgres(string schema, string table, IReadOnlyList<TablePermissionChange> changes)
    {
        if (changes.Count == 0)
            return new DatabaseFailure(EDatabaseFailure.EditInvalid, Texts.Get("ChangesRequired"));

        var normalized = new List<(string Role, string Privilege, ETablePermissionAction Action)>(changes.Count);
        for (var index = 0; index < changes.Count; index++)
        {
            var change = changes[index];
            var role = change.Role?.Trim();
            if (string.IsNullOrEmpty(role))
                return new DatabaseFailure(EDatabaseFailure.EditInvalid, Texts.Get("RoleRequired"), Change: index);

            var privilege = change.Privilege?.Trim().ToUpperInvariant();
            if (string.IsNullOrEmpty(privilege) || !AllowedPrivileges.Contains(privilege))
                return new DatabaseFailure(EDatabaseFailure.EditInvalid, Texts.Get("PrivilegeInvalid", change.Privilege ?? string.Empty), Change: index);

            normalized.Add((role, privilege, change.Action));
        }

        var target = $"{EditPlanner.Quote(schema, ESqlDialect.PostgreSql)}.{EditPlanner.Quote(table, ESqlDialect.PostgreSql)}";
        var statements = new List<string>();

        // Agrupa alterações consecutivas da mesma role e mesma ação em um único comando GRANT/REVOKE limpo.
        var grouped = normalized
            .GroupBy(item => (Role: item.Role, Action: item.Action), RoleActionComparer.Instance);

        foreach (var group in grouped)
        {
            var privileges = group.Select(item => item.Privilege).Distinct(StringComparer.Ordinal).ToList();
            if (privileges.Count == 0)
                continue;

            var privList = string.Join(", ", privileges);
            var grantee = FormatGrantee(group.Key.Role);

            var sql = group.Key.Action switch
            {
                ETablePermissionAction.Grant => $"GRANT {privList} ON TABLE {target} TO {grantee}",
                ETablePermissionAction.GrantWithOption => $"GRANT {privList} ON TABLE {target} TO {grantee} WITH GRANT OPTION",
                ETablePermissionAction.RevokeGrantOption => $"REVOKE GRANT OPTION FOR {privList} ON TABLE {target} FROM {grantee}",
                ETablePermissionAction.Revoke => $"REVOKE {privList} ON TABLE {target} FROM {grantee}",
                _ => throw new ArgumentOutOfRangeException(nameof(changes))
            };

            statements.Add(sql);
        }

        return statements;
    }

    private static string FormatGrantee(string role)
        => string.Equals(role, "PUBLIC", StringComparison.OrdinalIgnoreCase)
            ? "PUBLIC"
            : EditPlanner.Quote(role, ESqlDialect.PostgreSql);

    private sealed class RoleActionComparer : IEqualityComparer<(string Role, ETablePermissionAction Action)>
    {
        public static readonly RoleActionComparer Instance = new();

        public bool Equals((string Role, ETablePermissionAction Action) x, (string Role, ETablePermissionAction Action) y)
            => x.Action == y.Action && string.Equals(x.Role, y.Role, StringComparison.Ordinal);

        public int GetHashCode((string Role, ETablePermissionAction Action) obj)
            => HashCode.Combine(StringComparer.Ordinal.GetHashCode(obj.Role), obj.Action);
    }
}
