using Microsoft.Extensions.Options;
using Prism.Infrastructure.Updates;

namespace Prism.Api.Hosting;

/// <summary>
/// Job em segundo plano que consulta o GitLab (ou GitHub configurado) a cada 1 minuto
/// para verificar se há uma nova atualização disponível para o Prism.
/// </summary>
internal sealed class UpdateCheckBackgroundService(
    IUpdateReleasesClient releasesClient,
    IUpdateCheckState state,
    IOptions<UpdateCheckOptions> options,
    TimeProvider timeProvider) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var config = options.Value;
        if (!config.Enabled)
            return;

        var (endpoint, _) = config.ResolveEndpoint();
        if (endpoint is null)
            return;

        await CheckOnceAsync(stoppingToken);

        using var timer = new PeriodicTimer(config.PollInterval, timeProvider);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await CheckOnceAsync(stoppingToken);
        }
    }

    private async Task CheckOnceAsync(CancellationToken cancellationToken)
    {
        var releases = await releasesClient.FetchReleasesAsync(cancellationToken);
        if (releases is not null)
            state.RecordReleases(releases, timeProvider.GetUtcNow());
    }
}
