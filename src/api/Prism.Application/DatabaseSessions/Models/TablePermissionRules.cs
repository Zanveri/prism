using FluentValidation;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Core.Extensions;
using System.Resources;

namespace Prism.Application.DatabaseSessions.Models;

internal static class TablePermissionRules
{
    private static readonly ResourceManager Texts = new(typeof(TablePermissionRules));

    public const string ErrorCode = "EDIT_INVALID";

    private static readonly string[] Actions = ["grant", "grantWithOption", "revokeGrantOption", "revoke"];

    public static void MustBePermissionChanges<T>(this IRuleBuilder<T, IReadOnlyList<TablePermissionChangeDto>?> rule)
    {
        rule.Must(changes => changes is { Count: > 0 })
            .WithMessage(_ => Texts.Get("ChangesRequired"))
            .WithErrorCode(ErrorCode);

        rule.ForEach(change => change.ChildRules(item =>
        {
            item.RuleFor(dto => dto.Role)
                .Must(role => !string.IsNullOrWhiteSpace(role))
                .WithMessage(_ => Texts.Get("RoleRequired"))
                .WithErrorCode(ErrorCode);

            item.RuleFor(dto => dto.Privilege)
                .Must(privilege => !string.IsNullOrWhiteSpace(privilege))
                .WithMessage(_ => Texts.Get("PrivilegeRequired"))
                .WithErrorCode(ErrorCode);

            item.RuleFor(dto => dto.Action)
                .Must(action => Actions.Contains(action, StringComparer.Ordinal))
                .WithMessage(_ => Texts.Get("ActionInvalid"))
                .WithErrorCode(ErrorCode);
        }));
    }
}
