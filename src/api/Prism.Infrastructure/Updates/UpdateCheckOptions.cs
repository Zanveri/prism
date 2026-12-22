namespace Prism.Infrastructure.Updates;

/// <summary>
/// Configuração da verificação periódica de atualizações em segundo plano (GitLab Releases API, com suporte
/// também à API do GitHub quando configurada). O intervalo padrão é de 1 minuto.
/// </summary>
public sealed class UpdateCheckOptions
{
    public const string SectionName = "UpdateCheck";

    /// <summary>Habilita o trabalho em segundo plano. Desligar em hosts de teste que não devem acessar a rede.</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>URL base da instância GitLab (ex.: https://gitlab.com) ou da API de releases.</summary>
    public string? GitLabBaseUrl { get; set; }

    /// <summary>ID numérico ou caminho completo do projeto no GitLab (ex.: grupo/prism).</summary>
    public string? GitLabProject { get; set; }

    /// <summary>Token opcional (PRIVATE-TOKEN) para projetos privados no GitLab.</summary>
    public string? GitLabToken { get; set; }

    /// <summary>Fallback opcional para API do GitHub (ex.: https://api.github.com + Zanveri/prism).</summary>
    public string? GitHubApiUrl { get; set; }

    /// <summary>Repositório no formato dono/repositorio quando usando GitHub.</summary>
    public string? GitHubRepository { get; set; }

    /// <summary>Intervalo entre consultas do job em segundos (padrão: 60s = 1 minuto).</summary>
    public int PollIntervalSeconds { get; set; } = 60;

    /// <summary>Timeout de cada requisição HTTP em segundos.</summary>
    public int TimeoutSeconds { get; set; } = 15;

    public TimeSpan PollInterval => TimeSpan.FromSeconds(Math.Clamp(PollIntervalSeconds, 10, 3600));

    public TimeSpan Timeout => TimeSpan.FromSeconds(Math.Clamp(TimeoutSeconds, 3, 60));

    /// <summary>Resolve a URL final de listagem de releases (GitLab tem prioridade quando configurado).</summary>
    public (Uri? Endpoint, bool IsGitLab) ResolveEndpoint()
    {
        if (!string.IsNullOrWhiteSpace(GitLabBaseUrl) && !string.IsNullOrWhiteSpace(GitLabProject))
        {
            var baseUrl = GitLabBaseUrl.Trim().TrimEnd('/');
            var project = Uri.EscapeDataString(GitLabProject.Trim());
            var path = baseUrl.EndsWith("/api/v4", StringComparison.OrdinalIgnoreCase)
                ? $"{baseUrl}/projects/{project}/releases?per_page=100"
                : $"{baseUrl}/api/v4/projects/{project}/releases?per_page=100";

            return Uri.TryCreate(path, UriKind.Absolute, out var gitLabUri) && IsAllowedScheme(gitLabUri)
                ? (gitLabUri, true)
                : (null, true);
        }

        if (!string.IsNullOrWhiteSpace(GitHubApiUrl) && !string.IsNullOrWhiteSpace(GitHubRepository))
        {
            var baseUrl = GitHubApiUrl.Trim().TrimEnd('/');
            var repo = GitHubRepository.Trim().Trim('/');
            var path = $"{baseUrl}/repos/{repo}/releases?per_page=100";

            return Uri.TryCreate(path, UriKind.Absolute, out var gitHubUri) && IsAllowedScheme(gitHubUri)
                ? (gitHubUri, false)
                : (null, false);
        }

        return (null, false);
    }

    private static bool IsAllowedScheme(Uri uri)
        => uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
           || (uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) && uri.IsLoopback);

    /// <summary>Preenche campos ausentes ou vazios a partir das variáveis de ambiente do processo.</summary>
    public void ApplyEnvironment(Func<string, string?> getEnv)
    {
        if (string.IsNullOrWhiteSpace(GitLabBaseUrl))
            GitLabBaseUrl = FirstNonEmpty(getEnv("PRISM_UPDATE_GITLAB_URL"), getEnv("PRISM_GITLAB_URL"));
        if (string.IsNullOrWhiteSpace(GitLabProject))
            GitLabProject = FirstNonEmpty(getEnv("PRISM_UPDATE_GITLAB_PROJECT"), getEnv("PRISM_GITLAB_PROJECT"));
        if (string.IsNullOrWhiteSpace(GitLabToken))
            GitLabToken = FirstNonEmpty(getEnv("PRISM_UPDATE_GITLAB_TOKEN"), getEnv("PRISM_GITLAB_TOKEN"));
        if (string.IsNullOrWhiteSpace(GitHubApiUrl))
            GitHubApiUrl = FirstNonEmpty(getEnv("PRISM_UPDATE_API"));
        if (string.IsNullOrWhiteSpace(GitHubRepository))
            GitHubRepository = FirstNonEmpty(getEnv("PRISM_UPDATE_REPOSITORY"));
    }

    private static string? FirstNonEmpty(params string?[] values)
        => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();
}
