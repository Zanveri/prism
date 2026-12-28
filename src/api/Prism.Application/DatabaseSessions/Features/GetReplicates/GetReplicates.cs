using CSharpFunctionalExtensions;
using Prism.Application.DatabaseSessions.Models;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;

namespace Prism.Application.DatabaseSessions.Features.GetReplicates;

/// <summary>RN-REPL-001: os replicates do servidor do Informix, com os participantes de cada um; a tela escreve os códigos por extenso.</summary>
public sealed record GetReplicatesCommand(Guid SessionID) : IRequest<Result<ReplicatesInfo, ApiErrorDto>>;

internal sealed class GetReplicatesHandler(IDatabaseSessionService databaseSessionService) : IRequestHandler<GetReplicatesCommand, Result<ReplicatesInfo, ApiErrorDto>>
{
    public async Task<Result<ReplicatesInfo, ApiErrorDto>> Handle(GetReplicatesCommand request, CancellationToken cancellationToken)
        => (await databaseSessionService.GetReplicatesAsync(request.SessionID, cancellationToken)).MapError(DatabaseSessionErrors.From);
}
