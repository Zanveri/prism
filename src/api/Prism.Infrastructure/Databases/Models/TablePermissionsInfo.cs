namespace Prism.Infrastructure.Databases.Models;

/// <summary>Um privilégio concedido a uma role em uma tabela (PostgreSQL).</summary>
public sealed record TablePrivilegeGrantInfo(string Privilege, bool WithGrantOption, string? Grantor = null);

/// <summary>Uma role do servidor e os privilégios que ela possui na tabela.</summary>
public sealed record TableRolePermissionsInfo(string Role, bool IsOwner, bool IsSuperuser, bool CanLogin, IReadOnlyList<TablePrivilegeGrantInfo> Privileges);

/// <summary>As permissões de uma tabela: se o banco suporta a consulta, o dono, os privilégios disponíveis e as roles com seus privilégios.</summary>
public sealed record TablePermissionsInfo(bool Supported, string? Owner, IReadOnlyList<string> AvailablePrivileges, IReadOnlyList<TableRolePermissionsInfo> Roles)
{
    public static readonly TablePermissionsInfo Unsupported = new(false, null, [], []);
}

/// <summary>Ação de alteração de um privilégio de tabela.</summary>
public enum ETablePermissionAction
{
    Grant,
    GrantWithOption,
    RevokeGrantOption,
    Revoke
}

/// <summary>Uma alteração pendente de permissão em uma tabela (conceder ou revogar um privilégio para uma role).</summary>
public sealed record TablePermissionChange(string Role, string Privilege, ETablePermissionAction Action);

/// <summary>Os comandos SQL (GRANT / REVOKE) gerados para as alterações de permissões.</summary>
public sealed record TablePermissionsPreview(IReadOnlyList<string> Statements);
