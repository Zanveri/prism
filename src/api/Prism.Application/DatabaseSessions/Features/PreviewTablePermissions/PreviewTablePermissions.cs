using CSharpFunctionalExtensions;
using FluentValidation;
using Prism.Application.Connections.Queries;
using Prism.Application.DatabaseSessions.Models;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using System.Text.Json.Serialization;

namespace Prism.Application.DatabaseSessions.Features.PreviewTablePermissions;

/// <summary>Pré-visualiza os comandos SQL (GRANT / REVOKE) das alterações de permissões da tabela.</summary>
public sealed record PreviewTablePermissionsCommand : IRequest<Result<TablePermissionsPreview, ApiErrorDto>>
{
    [JsonIgnore]
    public Guid SessionID { get; init; }
    [JsonIgnore]
    public string Schema { get; init; } = string.Empty;
    [JsonIgnore]
    public string Table { get; init; } = string.Empty;
    public IReadOnlyList<TablePermissionChangeDto>? Changes { get; init; }
}

internal sealed class PreviewTablePermissionsValidator : AbstractValidator<PreviewTablePermissionsCommand>
{
    public PreviewTablePermissionsValidator()
    {
        RuleFor(command => command.Changes).MustBePermissionChanges();
    }
}

internal sealed class PreviewTablePermissionsHandler(IConnectionQueries connectionQueries, IDatabaseSessionService databaseSessionService) : IRequestHandler<PreviewTablePermissionsCommand, Result<TablePermissionsPreview, ApiErrorDto>>
{
    public async Task<Result<TablePermissionsPreview, ApiErrorDto>> Handle(PreviewTablePermissionsCommand request, CancellationToken cancellationToken)
    {
        var readOnly = await connectionQueries.IsReadOnly(databaseSessionService, request.SessionID, cancellationToken);
        if (readOnly.IsFailure)
            return Result.Failure<TablePermissionsPreview, ApiErrorDto>(readOnly.Error);

        if (readOnly.Value)
            return Result.Failure<TablePermissionsPreview, ApiErrorDto>(SessionProtections.EditsRefusal());

        return databaseSessionService
            .PreviewTablePermissions(request.SessionID, request.Schema, request.Table, request.Changes.ToChanges())
            .MapError(DatabaseSessionErrors.From);
    }
}
