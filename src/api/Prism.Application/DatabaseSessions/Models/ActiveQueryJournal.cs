using System.Collections.Concurrent;

namespace Prism.Application.DatabaseSessions.Models;

/// <summary>
/// Associa cada sessão com cursor aberto ao identificador do registro da consulta no diário, para que
/// as páginas seguintes (<c>FetchNextPage</c>) somem as novas linhas lidas ao <c>row_count</c> da mesma entrada.
/// </summary>
internal static class ActiveQueryJournal
{
    private static readonly ConcurrentDictionary<Guid, long> Entries = new();

    public static void Track(Guid sessionId, long entryId)
    {
        if (entryId > 0)
            Entries[sessionId] = entryId;
        else
            Entries.TryRemove(sessionId, out _);
    }

    public static bool TryGet(Guid sessionId, out long entryId)
        => Entries.TryGetValue(sessionId, out entryId);

    public static void Clear(Guid sessionId)
        => Entries.TryRemove(sessionId, out _);
}
