using Prism.Infrastructure.Journal.Models;

namespace Prism.Infrastructure.Journal.Services;

public interface IJournalRecorder
{
    long Begin(JournalEntryStart start);

    void Complete(long id, JournalEntryEnd end);

    void AddRows(long id, long addedRows);

    void Record(JournalEntryStart start, JournalEntryEnd end);
}
