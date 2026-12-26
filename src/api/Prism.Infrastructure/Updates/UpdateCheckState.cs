using System.Text.Json;

namespace Prism.Infrastructure.Updates;

public interface IUpdateCheckState
{
    void RecordReleases(IReadOnlyList<DiscoveredRelease> releases, DateTimeOffset checkedAt);

    UpdateAvailabilityStatus Evaluate(string? currentVersion, bool? receiveBetaOverride = null);
}

/// <summary>
/// Guarda em memória as releases mais recentes consultadas pelo job em segundo plano e responde
/// se existe atualização disponível para a versão instalada e preferência de canal beta.
/// </summary>
internal sealed class UpdateCheckState(string dataDirectory) : IUpdateCheckState
{
    private readonly Lock _gate = new();
    private IReadOnlyList<DiscoveredRelease> _releases = [];
    private DateTimeOffset? _checkedAt;

    public void RecordReleases(IReadOnlyList<DiscoveredRelease> releases, DateTimeOffset checkedAt)
    {
        lock (_gate)
        {
            _releases = releases;
            _checkedAt = checkedAt;
        }
    }

    public UpdateAvailabilityStatus Evaluate(string? currentVersion, bool? receiveBetaOverride = null)
    {
        IReadOnlyList<DiscoveredRelease> snapshot;
        DateTimeOffset? checkedAt;
        lock (_gate)
        {
            snapshot = _releases;
            checkedAt = _checkedAt;
        }

        var receiveBeta = receiveBetaOverride ?? ReadReceiveBetaPreference(dataDirectory);
        var best = UpdateVersionSelector.SelectBestRelease(snapshot, currentVersion, receiveBeta);

        return best is null
            ? new UpdateAvailabilityStatus(false, null, false, null, checkedAt)
            : new UpdateAvailabilityStatus(true, best.Version, best.IsPrerelease, best.ReleaseUrl, checkedAt);
    }

    /// <summary>Lê <c>receiveBeta</c> do arquivo de preferências do atualizador na pasta de dados (<c>update-preferences.json</c>).</summary>
    internal static bool ReadReceiveBetaPreference(string dataDirectory)
    {
        try
        {
            var path = Path.Combine(dataDirectory, "update-preferences.json");
            if (!File.Exists(path))
                return false;

            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            return doc.RootElement.ValueKind == JsonValueKind.Object
                   && doc.RootElement.TryGetProperty("receiveBeta", out var prop)
                   && prop.ValueKind == JsonValueKind.True;
        }
        catch
        {
            return false;
        }
    }
}
