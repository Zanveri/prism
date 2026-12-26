using CSharpFunctionalExtensions;
using Prism.Application.DatabaseSessions.Models;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;

namespace Prism.Application.DatabaseSessions.Features.GetTablePermissions;

/// <summary>As permissões (roles e privilégios) da tabela.</summary>
public sealed record GetTablePermissionsCommand(Guid SessionID, string Schema, string Table) : IRequest<Result<TablePermissionsInfo, ApiErrorDto>>;

internal sealed class GetTablePermissionsHandler(IDatabaseSessionService databaseSessionService) : IRequestHandler<GetTablePermissionsCommand, Result<TablePermissionsInfo, ApiErrorDto>>
{
    public async Task<Result<TablePermissionsInfo, ApiErrorDto>> Handle(GetTablePermissionsCommand request, CancellationToken cancellationToken)
        => (await databaseSessionService.GetTablePermissionsAsync(request.SessionID, request.Schema, request.Table, cancellationToken)).MapError(DatabaseSessionErrors.From);
}
