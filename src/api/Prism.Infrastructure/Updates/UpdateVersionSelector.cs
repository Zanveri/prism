using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Updates;

/// <summary>Uma release descoberta no GitLab (ou GitHub) pronta para comparação SemVer.</summary>
public sealed record DiscoveredRelease(string Version, bool IsPrerelease, string? ReleaseUrl, DateTimeOffset? ReleasedAt);

/// <summary>Resultado da avaliação de disponibilidade de atualização para uma versão instalada e canal.</summary>
public sealed record UpdateAvailabilityStatus(
    bool Available,
    string? Version,
    bool IsBeta,
    string? ReleaseUrl,
    DateTimeOffset? CheckedAt);

/// <summary>
/// Regras puras de comparação SemVer e escolha da atualização:
/// - Com <c>receiveBeta = false</c>: considera apenas versões estáveis mais novas que a instalada.
/// - Com <c>receiveBeta = true</c>: considera estáveis e betas mais novas; versões estáveis mais novas
///   sempre ganham das versões beta (ex.: 1.0.0 ganha de 1.0.0-beta.5 e de 0.9.9-beta.1).
/// </summary>
public static partial class UpdateVersionSelector
{
    private readonly record struct SemVer(int Major, int Minor, int Patch, string[] Prerelease) : IComparable<SemVer>
    {
        public bool IsPrerelease => Prerelease.Length > 0;

        public int CompareTo(SemVer other)
        {
            var major = Major.CompareTo(other.Major);
            if (major != 0) return major;

            var minor = Minor.CompareTo(other.Minor);
            if (minor != 0) return minor;

            var patch = Patch.CompareTo(other.Patch);
            if (patch != 0) return patch;

            // SemVer 2.0.0: versão estável (sem sufixo) sempre vem DEPOIS de qualquer pré-lançamento do mesmo X.Y.Z.
            if (!IsPrerelease && !other.IsPrerelease) return 0;
            if (!IsPrerelease) return 1;
            if (!other.IsPrerelease) return -1;

            var count = Math.Min(Prerelease.Length, other.Prerelease.Length);
            for (var i = 0; i < count; i++)
            {
                var left = Prerelease[i];
                var right = other.Prerelease[i];
                if (left == right) continue;

                var leftNum = int.TryParse(left, out var ln);
                var rightNum = int.TryParse(right, out var rn);
                if (leftNum && rightNum) return ln.CompareTo(rn);
                if (leftNum) return -1;
                if (rightNum) return 1;

                return string.CompareOrdinal(left, right);
            }

            return Prerelease.Length.CompareTo(other.Prerelease.Length);
        }
    }

    [GeneratedRegex(@"^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-(beta|rc)\.(0|[1-9]\d{0,8}))?$", RegexOptions.CultureInvariant)]
    private static partial Regex ReleaseTagPattern();

    [GeneratedRegex(@"^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex InstalledVersionPattern();

    /// <summary>Extrai versão normalizada (sem o prefixo <c>v</c>) e se é pré-lançamento de uma tag de release.</summary>
    public static (string Version, bool IsPrerelease)? ParseReleaseTag(string? tag)
    {
        if (string.IsNullOrWhiteSpace(tag))
            return null;

        var trimmed = tag.Trim();
        var match = ReleaseTagPattern().Match(trimmed);
        if (!match.Success)
            return null;

        var normalized = trimmed.StartsWith('v') ? trimmed[1..] : trimmed;
        var isPrerelease = match.Groups[4].Success;
        return (normalized, isPrerelease);
    }

    private static SemVer? TryParseInstalled(string? version)
    {
        if (string.IsNullOrWhiteSpace(version))
            return null;

        var match = InstalledVersionPattern().Match(version.Trim());
        if (!match.Success)
            return null;

        var pre = match.Groups[4].Success
            ? match.Groups[4].Value.Split('.', StringSplitOptions.RemoveEmptyEntries)
            : [];

        return new SemVer(
            int.Parse(match.Groups[1].Value),
            int.Parse(match.Groups[2].Value),
            int.Parse(match.Groups[3].Value),
            pre);
    }

    public static DiscoveredRelease? SelectBestRelease(
        IReadOnlyList<DiscoveredRelease> releases,
        string? currentVersion,
        bool receiveBeta)
    {
        if (releases.Count == 0)
            return null;

        var installed = TryParseInstalled(currentVersion);
        if (installed is null)
            return null;

        DiscoveredRelease? bestStable = null;
        SemVer bestStableVer = default;

        DiscoveredRelease? bestBeta = null;
        SemVer bestBetaVer = default;

        foreach (var release in releases)
        {
            var parsedTag = ParseReleaseTag(release.Version);
            if (parsedTag is null)
                continue;

            var candidateVer = TryParseInstalled(parsedTag.Value.Version);
            if (candidateVer is null || candidateVer.Value.CompareTo(installed.Value) <= 0)
                continue;

            var isPrerelease = release.IsPrerelease || parsedTag.Value.IsPrerelease;
            if (!isPrerelease)
            {
                if (bestStable is null || candidateVer.Value.CompareTo(bestStableVer) > 0)
                {
                    bestStable = release with { Version = parsedTag.Value.Version, IsPrerelease = false };
                    bestStableVer = candidateVer.Value;
                }
            }
            else if (receiveBeta)
            {
                if (bestBeta is null || candidateVer.Value.CompareTo(bestBetaVer) > 0)
                {
                    bestBeta = release with { Version = parsedTag.Value.Version, IsPrerelease = true };
                    bestBetaVer = candidateVer.Value;
                }
            }
        }

        if (!receiveBeta)
            return bestStable;

        // Versões stable mais novas sempre ganham das versões beta.
        if (bestStable is not null)
            return bestStable;

        return bestBeta;
    }
}
