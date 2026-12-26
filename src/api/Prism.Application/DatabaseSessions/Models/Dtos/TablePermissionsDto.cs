using Prism.Infrastructure.Databases.Models;

namespace Prism.Application.DatabaseSessions.Models.Dtos;

/// <summary>Uma alteração de permissão de tabela recebida da tela (`grant`, `grantWithOption`, `revokeGrantOption`, `revoke`).</summary>
public sealed record TablePermissionChangeDto
{
    public string Role { get; init; } = string.Empty;
    public string Privilege { get; init; } = string.Empty;
    public string Action { get; init; } = string.Empty;
}

/// <summary>A resposta da aplicação de permissões de tabela: quantos comandos SQL foram executados.</summary>
public sealed record TablePermissionsAppliedDto(int Applied);

internal static class TablePermissionMappings
{
    public static IReadOnlyList<TablePermissionChange> ToChanges(this IReadOnlyList<TablePermissionChangeDto>? source)
        => [.. (source ?? []).Select(change => new TablePermissionChange(
            change.Role,
            change.Privilege,
            change.Action switch
            {
                "grant" => ETablePermissionAction.Grant,
                "grantWithOption" => ETablePermissionAction.GrantWithOption,
                "revokeGrantOption" => ETablePermissionAction.RevokeGrantOption,
                _ => ETablePermissionAction.Revoke
            }))];
}
