using CSharpFunctionalExtensions;
using FluentValidation;
using Prism.Application.Connections.Queries;
using Prism.Application.DatabaseSessions.Models;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Application.Journal;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Journal.Models;
using Prism.Infrastructure.Journal.Services;
using Prism.Infrastructure.Vault.Services;
using System.Text.Json.Serialization;

namespace Prism.Application.DatabaseSessions.Features.ApplyTablePermissions;

/// <summary>Aplica as alterações de permissões (GRANT / REVOKE) na tabela, respeitando a proteção de somente leitura e registrando na auditoria.</summary>
public sealed record ApplyTablePermissionsCommand : IRequest<Result<TablePermissionsAppliedDto, ApiErrorDto>>
{
    [JsonIgnore]
    public Guid SessionID { get; init; }
    [JsonIgnore]
    public string Schema { get; init; } = string.Empty;
    [JsonIgnore]
    public string Table { get; init; } = string.Empty;
    public IReadOnlyList<TablePermissionChangeDto>? Changes { get; init; }
}

internal sealed class ApplyTablePermissionsValidator : AbstractValidator<ApplyTablePermissionsCommand>
{
    public ApplyTablePermissionsValidator()
    {
        RuleFor(command => command.Changes).MustBePermissionChanges();
    }
}

internal sealed class ApplyTablePermissionsHandler(IConnectionQueries connectionQueries, IDatabaseSessionService databaseSessionService, IVaultService? vaultService = null, IJournalRecorder? journalRecorder = null) : IRequestHandler<ApplyTablePermissionsCommand, Result<TablePermissionsAppliedDto, ApiErrorDto>>
{
    public async Task<Result<TablePermissionsAppliedDto, ApiErrorDto>> Handle(ApplyTablePermissionsCommand request, CancellationToken cancellationToken)
    {
        var readOnly = await connectionQueries.IsReadOnly(databaseSessionService, request.SessionID, cancellationToken);
        if (readOnly.IsFailure)
            return Result.Failure<TablePermissionsAppliedDto, ApiErrorDto>(readOnly.Error);

        var changes = request.Changes.ToChanges();
        var preview = databaseSessionService.PreviewTablePermissions(request.SessionID, request.Schema, request.Table, changes);
        var sqlText = preview.IsSuccess ? string.Join(";\n", preview.Value.Statements) : $"GRANT/REVOKE em {request.Schema}.{request.Table}";

        var entryId = -1L;
        if (journalRecorder is not null)
        {
            var sessionInfo = databaseSessionService.InfoOf(request.SessionID);
            var (snapshot, protections) = JournalSnapshots.FromVault(vaultService, sessionInfo?.ConnectionID, sessionInfo, readOnly.Value);

            entryId = journalRecorder.Begin(new JournalEntryStart(
                Kind: EJournalKind.Edit,
                Action: "Alterar permissões da tabela",
                Level: EJournalLevel.Warning,
                Reason: $"Permissões de {request.Schema}.{request.Table}.",
                Origin: "other",
                Sql: sqlText,
                Confirmed: false,
                SessionId: request.SessionID,
                Connection: snapshot,
                Protections: protections));
        }

        if (readOnly.Value)
        {
            var refusal = SessionProtections.EditsRefusal();
            if (entryId > 0)
                journalRecorder!.Complete(entryId, new JournalEntryEnd(EJournalOutcome.Refused, null, refusal.Type, null, refusal.Detail));

            return Result.Failure<TablePermissionsAppliedDto, ApiErrorDto>(refusal);
        }

        var applied = await databaseSessionService.ApplyTablePermissionsAsync(request.SessionID, request.Schema, request.Table, changes, cancellationToken);
        if (entryId > 0)
        {
            if (applied.IsSuccess)
                journalRecorder!.Complete(entryId, new JournalEntryEnd(EJournalOutcome.Ok, applied.Value));
            else
            {
                var errorDto = DatabaseSessionErrors.From(applied.Error);
                var journalOutcome = applied.Error.Outcome == ECancelOutcome.Canceled
                    ? EJournalOutcome.Cancelled
                    : applied.Error.Kind is EDatabaseFailure.ConnectionReadOnly or EDatabaseFailure.EditInvalid or EDatabaseFailure.TransactionFailed
                        ? EJournalOutcome.Refused
                        : EJournalOutcome.Error;
                var sqlState = journalOutcome == EJournalOutcome.Error ? applied.Error.SqlState : null;
                journalRecorder!.Complete(entryId, new JournalEntryEnd(journalOutcome, null, errorDto.Type, sqlState, errorDto.Detail));
            }
        }

        return applied.Map(count => new TablePermissionsAppliedDto(count)).MapError(DatabaseSessionErrors.From);
    }
}
