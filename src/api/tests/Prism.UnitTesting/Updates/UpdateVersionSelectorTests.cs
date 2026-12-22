using System.Text;
using Prism.Infrastructure.Updates;
using Xunit;

namespace Prism.UnitTesting.Updates;

public sealed class UpdateVersionSelectorTests
{
    [Fact]
    public void SelectBestRelease_WhenReceiveBetaFalse_IgnoresBetasAndReturnsNewestStable()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.9.0-beta.2", true, "https://gitlab.example/releases/v0.9.0-beta.2", null),
            new("0.8.2", false, "https://gitlab.example/releases/v0.8.2", null),
            new("0.8.1", false, "https://gitlab.example/releases/v0.8.1", null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.0", receiveBeta: false);

        Assert.NotNull(result);
        Assert.Equal("0.8.2", result.Version);
        Assert.False(result.IsPrerelease);
    }

    [Fact]
    public void SelectBestRelease_WhenReceiveBetaFalseAndOnlyBetaIsNewer_ReturnsNull()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.8.1-beta.3", true, null, null),
            new("0.8.0", false, null, null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.0", receiveBeta: false);

        Assert.Null(result);
    }

    [Fact]
    public void SelectBestRelease_WhenReceiveBetaTrueAndOnlyBetaIsNewer_ReturnsNewestBeta()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.8.1-beta.2", true, null, null),
            new("0.8.1-beta.10", true, null, null),
            new("0.8.0", false, null, null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.0", receiveBeta: true);

        Assert.NotNull(result);
        Assert.Equal("0.8.1-beta.10", result.Version);
        Assert.True(result.IsPrerelease);
    }

    [Fact]
    public void SelectBestRelease_NewerStableAlwaysWinsOverBeta()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.9.0-beta.5", true, null, null),
            new("0.8.1", false, null, null),
            new("0.8.1-beta.9", true, null, null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.0", receiveBeta: true);

        Assert.NotNull(result);
        Assert.Equal("0.8.1", result.Version);
        Assert.False(result.IsPrerelease);
    }

    [Fact]
    public void SelectBestRelease_WhenInstalledIsBetaAndSameVersionStableShips_StableWins()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.8.1", false, null, null),
            new("0.8.1-beta.4", true, null, null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.1-beta.3", receiveBeta: true);

        Assert.NotNull(result);
        Assert.Equal("0.8.1", result.Version);
        Assert.False(result.IsPrerelease);
    }

    [Fact]
    public void SelectBestRelease_WhenAlreadyUpToDate_ReturnsNull()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.8.0", false, null, null),
            new("0.7.9", false, null, null),
        };

        var result = UpdateVersionSelector.SelectBestRelease(releases, "0.8.0", receiveBeta: true);

        Assert.Null(result);
    }

    [Fact]
    public async Task ParseReleasesJsonAsync_ParsesGitLabReleasesPayloadAndIgnoresUpcoming()
    {
        const string json = """
        [
          {
            "tag_name": "v0.9.0-beta.1",
            "upcoming_release": false,
            "released_at": "2026-12-20T12:00:00Z",
            "_links": { "self": "https://gitlab.example/grupo/prism/-/releases/v0.9.0-beta.1" }
          },
          {
            "tag_name": "v0.9.0",
            "upcoming_release": true,
            "released_at": "2026-12-25T12:00:00Z",
            "_links": { "self": "https://gitlab.example/grupo/prism/-/releases/v0.9.0" }
          },
          {
            "tag_name": "v0.8.1",
            "upcoming_release": false,
            "released_at": "2026-12-19T12:00:00Z",
            "_links": { "self": "https://gitlab.example/grupo/prism/-/releases/v0.8.1" }
          }
        ]
        """;

        await using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json));
        var parsed = await UpdateReleasesClient.ParseReleasesJsonAsync(stream, isGitLab: true, CancellationToken.None);

        Assert.Equal(2, parsed.Count);
        Assert.Equal("0.9.0-beta.1", parsed[0].Version);
        Assert.True(parsed[0].IsPrerelease);
        Assert.Equal("https://gitlab.example/grupo/prism/-/releases/v0.9.0-beta.1", parsed[0].ReleaseUrl);
        Assert.Equal("0.8.1", parsed[1].Version);
        Assert.False(parsed[1].IsPrerelease);
    }
}
