using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Serilog;

namespace Prism.Infrastructure.Updates;

public interface IUpdateReleasesClient
{
    Task<IReadOnlyList<DiscoveredRelease>?> FetchReleasesAsync(CancellationToken cancellationToken);
}

/// <summary>
/// Cliente HTTP de leitura de releases no GitLab (GET /api/v4/projects/:id/releases)
/// e, opcionalmente, no GitHub (GET /repos/:owner/:repo/releases) como fallback.
/// </summary>
internal sealed class UpdateReleasesClient : IUpdateReleasesClient, IDisposable
{
    private readonly HttpClient _http;
    private readonly bool _ownsHttp;
    private readonly UpdateCheckOptions _options;
    private readonly ILogger _logger;

    public UpdateReleasesClient(IOptions<UpdateCheckOptions> options, ILogger logger)
        : this(
            new HttpClient(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(2) }),
            ownsHttp: true,
            options.Value,
            logger)
    {
    }

    internal UpdateReleasesClient(HttpClient httpClient, bool ownsHttp, UpdateCheckOptions options, ILogger logger)
    {
        _http = httpClient;
        _ownsHttp = ownsHttp;
        _options = options;
        _logger = logger;
    }

    public async Task<IReadOnlyList<DiscoveredRelease>?> FetchReleasesAsync(CancellationToken cancellationToken)
    {
        var (endpoint, isGitLab) = _options.ResolveEndpoint();
        if (endpoint is null)
            return null;

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            request.Headers.UserAgent.ParseAdd("Prism-UpdateChecker/1.0");

            if (isGitLab && !string.IsNullOrWhiteSpace(_options.GitLabToken))
                request.Headers.TryAddWithoutValidation("PRIVATE-TOKEN", _options.GitLabToken.Trim());

            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeoutCts.CancelAfter(_options.Timeout);

            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeoutCts.Token);
            if (!response.IsSuccessStatusCode)
            {
                _logger.Warning("Consulta de atualizações respondeu HTTP {StatusCode}.", (int)response.StatusCode);
                return null;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
            return await ParseReleasesJsonAsync(stream, isGitLab, timeoutCts.Token);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            _logger.Warning(exception, "Falha ao consultar releases para verificação de atualização.");
            return null;
        }
    }

    internal static async Task<IReadOnlyList<DiscoveredRelease>> ParseReleasesJsonAsync(
        Stream jsonStream,
        bool isGitLab,
        CancellationToken cancellationToken)
    {
        using var document = await JsonDocument.ParseAsync(jsonStream, cancellationToken: cancellationToken);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
            return [];

        var list = new List<DiscoveredRelease>();

        foreach (var item in document.RootElement.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object)
                continue;

            if (!item.TryGetProperty("tag_name", out var tagProp) || tagProp.ValueKind != JsonValueKind.String)
                continue;

            // Ignora rascunhos (GitHub: draft=true; GitLab: upcoming_release=true).
            if (item.TryGetProperty("draft", out var draftProp) && draftProp.ValueKind == JsonValueKind.True)
                continue;
            if (isGitLab && item.TryGetProperty("upcoming_release", out var upcomingProp) && upcomingProp.ValueKind == JsonValueKind.True)
                continue;

            var parsedTag = UpdateVersionSelector.ParseReleaseTag(tagProp.GetString());
            if (parsedTag is null)
                continue;

            var isPrerelease = parsedTag.Value.IsPrerelease;
            if (!isGitLab && item.TryGetProperty("prerelease", out var preProp) && preProp.ValueKind is JsonValueKind.True or JsonValueKind.False)
            {
                var flag = preProp.GetBoolean();
                if (flag != isPrerelease)
                    continue;
            }

            string? releaseUrl = null;
            if (isGitLab && item.TryGetProperty("_links", out var linksProp) && linksProp.ValueKind == JsonValueKind.Object
                && linksProp.TryGetProperty("self", out var selfProp) && selfProp.ValueKind == JsonValueKind.String)
            {
                releaseUrl = selfProp.GetString();
            }
            else if (item.TryGetProperty("html_url", out var htmlUrlProp) && htmlUrlProp.ValueKind == JsonValueKind.String)
            {
                releaseUrl = htmlUrlProp.GetString();
            }

            DateTimeOffset? releasedAt = null;
            var dateField = isGitLab ? "released_at" : "published_at";
            if (item.TryGetProperty(dateField, out var dateProp) && dateProp.ValueKind == JsonValueKind.String
                && DateTimeOffset.TryParse(dateProp.GetString(), out var parsedDate))
            {
                releasedAt = parsedDate;
            }

            list.Add(new DiscoveredRelease(parsedTag.Value.Version, isPrerelease, releaseUrl, releasedAt));
        }

        return list;
    }

    public void Dispose()
    {
        if (_ownsHttp)
            _http.Dispose();
    }
}
