using CSharpFunctionalExtensions;
using Prism.Application.DatabaseSessions.Models;
using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Journal.Services;

namespace Prism.Application.DatabaseSessions.Features.FetchNextPage;

/// <summary>RN-SQL-005 e 016: as próximas linhas do mesmo cursor, no tamanho de página com que ele foi aberto, sem executar de novo.</summary>
public sealed record FetchNextPageCommand(Guid SessionID) : IRequest<Result<QueryResultDto, ApiErrorDto>>;

internal sealed class FetchNextPageHandler(IDatabaseSessionService databaseSessionService, IJournalRecorder? journalRecorder = null) : IRequestHandler<FetchNextPageCommand, Result<QueryResultDto, ApiErrorDto>>
{
    public async Task<Result<QueryResultDto, ApiErrorDto>> Handle(FetchNextPageCommand request, CancellationToken cancellationToken)
    {
        var outcome = await databaseSessionService.FetchNextAsync(request.SessionID, cancellationToken);
        if (outcome.IsSuccess)
        {
            var page = outcome.Value;
            if (ActiveQueryJournal.TryGet(request.SessionID, out var entryId))
            {
                if (page.Rows.Count > 0)
                    journalRecorder?.AddRows(entryId, page.Rows.Count);

                if (!page.HasMore)
                    ActiveQueryJournal.Clear(request.SessionID);
            }
        }
        else
        {
            ActiveQueryJournal.Clear(request.SessionID);
        }

        return outcome.Map(page => page.ToDto() with { Transaction = databaseSessionService.TransactionOf(request.SessionID)?.ToDto() }).MapError(DatabaseSessionErrors.From);
    }
}
