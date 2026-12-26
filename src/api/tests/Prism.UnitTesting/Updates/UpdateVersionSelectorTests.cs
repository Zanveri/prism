using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Prism.Infrastructure.Updates;
using Serilog;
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

    [Fact]
    public void SelectBestRelease_WhenInstalledIsBeta1AndBeta2Ships_ReturnsBeta2WhenBetaEnabledAndNullWhenDisabled()
    {
        var releases = new List<DiscoveredRelease>
        {
            new("0.8.1-beta.2", true, "https://github.com/Zanveri/prism/releases/tag/v0.8.1-beta.2", null),
            new("0.8.1-beta.1", true, "https://github.com/Zanveri/prism/releases/tag/v0.8.1-beta.1", null),
            new("0.8.0", false, "https://github.com/Zanveri/prism/releases/tag/v0.8.0", null),
        };

        var withBeta = UpdateVersionSelector.SelectBestRelease(releases, "0.8.1-beta.1", receiveBeta: true);
        var withoutBeta = UpdateVersionSelector.SelectBestRelease(releases, "0.8.1-beta.1", receiveBeta: false);

        Assert.NotNull(withBeta);
        Assert.Equal("0.8.1-beta.2", withBeta.Version);
        Assert.True(withBeta.IsPrerelease);
        Assert.Null(withoutBeta);
    }

    [Fact]
    public void UpdateCheckOptions_ApplyEnvironment_ReplacesEmptyConfigStringsAndResolvesGitHubEndpoint()
    {
        var options = new UpdateCheckOptions
        {
            GitLabBaseUrl = "",
            GitLabProject = "",
            GitHubApiUrl = "   ",
            GitHubRepository = "",
        };

        options.ApplyEnvironment(name => name switch
        {
            "PRISM_UPDATE_API" => "https://api.github.com",
            "PRISM_UPDATE_REPOSITORY" => "Zanveri/prism",
            _ => null,
        });

        var (endpoint, isGitLab) = options.ResolveEndpoint();

        Assert.False(isGitLab);
        Assert.Equal(new Uri("https://api.github.com/repos/Zanveri/prism/releases?per_page=100"), endpoint);
    }

    [Fact]
    public async Task UpdateReleasesClient_UsesGitHubHeadersAndConditionalETagCacheOnNotModified()
    {
        var calls = 0;
        var seenIfNoneMatch = new List<string?>();
        var seenAccept = new List<string>();
        var seenApiVersion = new List<string?>();

        const string initialPayload = """
        [
          {
            "tag_name": "v0.8.1-beta.1",
            "draft": false,
            "prerelease": true,
            "html_url": "https://github.com/Zanveri/prism/releases/tag/v0.8.1-beta.1",
            "published_at": "2026-12-22T14:38:57Z"
          }
        ]
        """;

        const string updatedPayload = """
        [
          {
            "tag_name": "v0.8.1-beta.2",
            "draft": false,
            "prerelease": true,
            "html_url": "https://github.com/Zanveri/prism/releases/tag/v0.8.1-beta.2",
            "published_at": "2026-12-22T15:31:14Z"
          },
          {
            "tag_name": "v0.8.1-beta.1",
            "draft": false,
            "prerelease": true,
            "html_url": "https://github.com/Zanveri/prism/releases/tag/v0.8.1-beta.1",
            "published_at": "2026-12-22T14:38:57Z"
          }
        ]
        """;

        using var handler = new StubHttpMessageHandler(request =>
        {
            calls++;
            seenIfNoneMatch.Add(request.Headers.IfNoneMatch.FirstOrDefault()?.ToString());
            seenAccept.Add(request.Headers.Accept.ToString());
            seenApiVersion.Add(request.Headers.TryGetValues("X-GitHub-Api-Version", out var values) ? values.FirstOrDefault() : null);

            if (calls == 1)
            {
                var response = new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(initialPayload, Encoding.UTF8, "application/json"),
                };
                response.Headers.ETag = new EntityTagHeaderValue("\"etag-1\"", isWeak: true);
                return response;
            }

            if (calls == 2)
            {
                return new HttpResponseMessage(HttpStatusCode.NotModified);
            }

            var updated = new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(updatedPayload, Encoding.UTF8, "application/json"),
            };
            updated.Headers.ETag = new EntityTagHeaderValue("\"etag-2\"", isWeak: true);
            return updated;
        });

        using var http = new HttpClient(handler);
        var options = new UpdateCheckOptions
        {
            GitHubApiUrl = "https://api.github.com",
            GitHubRepository = "Zanveri/prism",
        };
        using var client = new UpdateReleasesClient(http, ownsHttp: false, options, Serilog.Core.Logger.None);

        var first = await client.FetchReleasesAsync(CancellationToken.None);
        var second = await client.FetchReleasesAsync(CancellationToken.None);
        var third = await client.FetchReleasesAsync(CancellationToken.None);

        Assert.NotNull(first);
        Assert.Single(first);
        Assert.Equal("0.8.1-beta.1", first[0].Version);

        Assert.NotNull(second);
        Assert.Single(second);
        Assert.Equal("0.8.1-beta.1", second[0].Version);

        Assert.NotNull(third);
        Assert.Equal(2, third.Count);
        Assert.Equal("0.8.1-beta.2", third[0].Version);

        Assert.Equal([null, "W/\"etag-1\"", "W/\"etag-1\""], seenIfNoneMatch);
        Assert.All(seenAccept, accept => Assert.Contains("application/vnd.github+json", accept));
        Assert.All(seenApiVersion, version => Assert.Equal("2022-11-28", version));
    }

    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }
}
