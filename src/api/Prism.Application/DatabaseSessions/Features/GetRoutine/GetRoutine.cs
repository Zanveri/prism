using CSharpFunctionalExtensions;
using Prism.Application.DatabaseSessions.Models;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;

namespace Prism.Application.DatabaseSessions.Features.GetRoutine;

/// <summary>RN-ROTINA-002: uma rotina do esquema, com o código e os parâmetros. O esquema, o nome e o identificador seguem como parâmetros até a consulta de catálogo.</summary>
/// <param name="Kind">`procedure`, `function` ou `package` (o validator recusa outro valor).</param>
/// <param name="Identifier">O `identifier` da lista de rotinas, que escolhe entre as sobrecargas; nulo no banco que não o dá.</param>
public sealed record GetRoutineCommand(Guid SessionID, string Schema, string Routine, string Kind, string? Identifier) : IRequest<Result<RoutineInfo, ApiErrorDto>>;

internal sealed class GetRoutineHandler(IDatabaseSessionService databaseSessionService) : IRequestHandler<GetRoutineCommand, Result<RoutineInfo, ApiErrorDto>>
{
    public async Task<Result<RoutineInfo, ApiErrorDto>> Handle(GetRoutineCommand request, CancellationToken cancellationToken)
        => (await databaseSessionService.GetRoutineAsync(request.SessionID, request.Schema, request.Routine, request.Kind, request.Identifier, cancellationToken)).MapError(DatabaseSessionErrors.From);
}
