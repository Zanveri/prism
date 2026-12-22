using System.Net;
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
/// e no GitHub (GET /repos/:owner/:repo/releases), com cache condicional via ETag (304 Not Modified)
/// e respeito à janela de espera quando a API sinaliza limite de requisições.
/// </summary>
internal sealed class UpdateReleasesClient : IUpdateReleasesClient, IDisposable
{
    private readonly HttpClient _http;
    private readonly bool _ownsHttp;
    private readonly UpdateCheckOptions _options;
    private readonly ILogger _logger;
    private readonly TimeProvider _timeProvider;
    private readonly Lock _cacheGate = new();
    private Uri? _cachedEndpoint;
    private EntityTagHeaderValue? _cachedETag;
    private IReadOnlyList<DiscoveredRelease>? _cachedReleases;
    private DateTimeOffset? _retryAfterUtc;

    public UpdateReleasesClient(IOptions<UpdateCheckOptions> options, ILogger logger, TimeProvider timeProvider)
        : this(
            new HttpClient(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.FromMinutes(2) }),
            ownsHttp: true,
            options.Value,
            logger,
            timeProvider)
    {
    }

    internal UpdateReleasesClient(
        HttpClient httpClient,
        bool ownsHttp,
        UpdateCheckOptions options,
        ILogger logger,
        TimeProvider? timeProvider = null)
    {
        _http = httpClient;
        _ownsHttp = ownsHttp;
        _options = options;
        _logger = logger;
        _timeProvider = timeProvider ?? TimeProvider.System;
    }

    public async Task<IReadOnlyList<DiscoveredRelease>?> FetchReleasesAsync(CancellationToken cancellationToken)
    {
        var (endpoint, isGitLab) = _options.ResolveEndpoint();
        if (endpoint is null)
            return null;

        EntityTagHeaderValue? etag;
        IReadOnlyList<DiscoveredRelease>? cached;
        lock (_cacheGate)
        {
            if (_retryAfterUtc is { } retryUntil && _timeProvider.GetUtcNow() < retryUntil)
                return _cachedReleases;

            var sameEndpoint = _cachedEndpoint == endpoint;
            etag = sameEndpoint ? _cachedETag : null;
            cached = sameEndpoint ? _cachedReleases : null;
        }

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
            request.Headers.UserAgent.ParseAdd("Prism-UpdateChecker/1.0");

            if (isGitLab)
            {
                request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
                if (!string.IsNullOrWhiteSpace(_options.GitLabToken))
                    request.Headers.TryAddWithoutValidation("PRIVATE-TOKEN", _options.GitLabToken.Trim());
            }
            else
            {
                request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
                request.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
            }

            if (etag is not null)
                request.Headers.IfNoneMatch.Add(etag);

            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeoutCts.CancelAfter(_options.Timeout);

            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeoutCts.Token);
            if (response.StatusCode == HttpStatusCode.NotModified && cached is not null)
            {
                lock (_cacheGate)
                {
                    if (response.Headers.ETag is not null)
                        _cachedETag = response.Headers.ETag;
                    _retryAfterUtc = null;
                }
                return cached;
            }

            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests)
            {
                var retryUntil = ResolveRetryAfterUtc(response, _timeProvider.GetUtcNow());
                lock (_cacheGate)
                {
                    _retryAfterUtc = retryUntil;
                }
                _logger.Warning("Consulta de atualizações limitada pela API remota (HTTP {StatusCode}).", (int)response.StatusCode);
                return cached;
            }

            if (!response.IsSuccessStatusCode)
            {
                _logger.Warning("Consulta de atualizações respondeu HTTP {StatusCode}.", (int)response.StatusCode);
                return null;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(timeoutCts.Token);
            var parsed = await ParseReleasesJsonAsync(stream, isGitLab, timeoutCts.Token);

            lock (_cacheGate)
            {
                _cachedEndpoint = endpoint;
                _cachedETag = response.Headers.ETag;
                _cachedReleases = parsed;
                _retryAfterUtc = null;
            }

            return parsed;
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

    private static DateTimeOffset? ResolveRetryAfterUtc(HttpResponseMessage response, DateTimeOffset now)
    {
        if (response.Headers.RetryAfter?.Delta is { } delta && delta > TimeSpan.Zero)
            return now + TimeSpan.FromSeconds(Math.Min(delta.TotalSeconds, 3600));

        if (response.Headers.RetryAfter?.Date is { } date && date > now)
            return date;

        if (response.Headers.TryGetValues("X-RateLimit-Reset", out var values))
        {
            foreach (var raw in values)
            {
                if (long.TryParse(raw, out var unixSeconds))
                {
                    var reset = DateTimeOffset.FromUnixTimeSeconds(unixSeconds);
                    if (reset > now)
                        return reset <= now.AddHours(1) ? reset : now.AddHours(1);
                }
            }
        }

        return null;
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
