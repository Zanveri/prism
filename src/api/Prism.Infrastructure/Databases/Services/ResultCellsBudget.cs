using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Services;

/// <summary>
/// Orçamento global de bytes em memória compartilhado entre todas as sessões abertas, para impedir que várias abas
/// com CLOBs/TEXTs grandes somem gigabytes no processo da API ao mesmo tempo.
/// </summary>
internal sealed class ResultCellsBudget(long capacity = QueryPaging.MaxGlobalFullValueBytes)
{
    private long _used;

    public long Used => Volatile.Read(ref _used);

    public bool TryReserve(long bytes)
    {
        if (bytes <= 0)
            return true;

        while (true)
        {
            var current = Volatile.Read(ref _used);
            if (current + bytes > capacity)
                return false;

            if (Interlocked.CompareExchange(ref _used, current + bytes, current) == current)
                return true;
        }
    }

    public void Release(long bytes)
    {
        if (bytes <= 0)
            return;

        while (true)
        {
            var current = Volatile.Read(ref _used);
            var next = Math.Max(0L, current - bytes);
            if (Interlocked.CompareExchange(ref _used, next, current) == current)
                return;
        }
    }
}
