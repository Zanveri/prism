using CSharpFunctionalExtensions;
using Prism.Application.Connections.Queries;
using Prism.Application.DatabaseSessions.Models;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Prism.Application.DatabaseSessions.Features.ExplainQuery;

/// <summary>Gera o plano de execução (<c>EXPLAIN</c>) do comando enviado na sessão atual.</summary>
public sealed record ExplainQueryCommand : IRequest<Result<ExecutionPlanDto, ApiErrorDto>>
{
    [JsonIgnore]
    public Guid SessionID { get; init; }

    public string Sql { get; init; } = string.Empty;

    public bool Analyze { get; init; }

    public bool Verbose { get; init; }

    public bool Costs { get; init; } = true;

    public bool Settings { get; init; }

    public bool Buffers { get; init; }

    public bool Wal { get; init; }

    public bool Timing { get; init; }

    public string? RawPlan { get; init; }

    public JsonElement? Params { get; init; }

    /// <summary>RN-LOG-001: evita vazar o SQL do usuário nos logs automáticos.</summary>
    public override string ToString() => nameof(ExplainQueryCommand);
}

internal sealed class ExplainQueryHandler(IConnectionQueries connectionQueries, IDatabaseSessionService databaseSessionService)
    : IRequestHandler<ExplainQueryCommand, Result<ExecutionPlanDto, ApiErrorDto>>
{
    public async Task<Result<ExecutionPlanDto, ApiErrorDto>> Handle(ExplainQueryCommand request, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.RawPlan))
        {
            var parsed = ExecutionPlanBuilder.ParseInformixExplain(request.RawPlan, request.Sql, 0);
            return Result.Success<ExecutionPlanDto, ApiErrorDto>(parsed.ToDto());
        }

        var readOnly = await connectionQueries.IsReadOnly(databaseSessionService, request.SessionID, cancellationToken);
        if (readOnly.IsFailure)
            return Result.Failure<ExecutionPlanDto, ApiErrorDto>(readOnly.Error);

        var options = new ExplainOptions(
            Analyze: request.Analyze,
            Verbose: request.Verbose,
            Costs: request.Costs,
            Settings: request.Settings,
            Buffers: request.Buffers,
            Wal: request.Wal,
            Timing: request.Timing);
        var parameters = QueryParameterRules.Read(request.Params);

        var outcome = await databaseSessionService.ExplainAsync(request.SessionID, request.Sql, options, readOnly.Value, parameters, cancellationToken);
        return outcome.Map(plan => plan.ToDto()).MapError(DatabaseSessionErrors.From);
    }
}
