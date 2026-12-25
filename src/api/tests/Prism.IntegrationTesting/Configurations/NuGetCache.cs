using Microsoft.AspNetCore.Http;
using System.Globalization;

namespace Prism.IntegrationTesting.Configurations;

/// <summary>
/// Os pacotes que o restore da solução deixou no cache do NuGet desta máquina, no lugar do nuget.org: o mesmo endereço
/// (`/&lt;id&gt;/&lt;versão&gt;/&lt;id&gt;.&lt;versão&gt;.nupkg`) devolve o mesmo arquivo, sem rede de fora. Os que nenhum projeto referencia entram
/// no cache pelos `PackageDownload` do `Prism.IntegrationTesting.csproj`.
/// </summary>
internal static class NuGetCache
{
    private static string Root
        => Environment.GetEnvironmentVariable("NUGET_PACKAGES") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".nuget", "packages");

    public static async Task ServeAsync(HttpContext context)
    {
        // O endereço é o que a API montou do catálogo; o que não estiver no cache é 404, e a instalação diz isso no teste.
        var file = new FileInfo(Path.Combine([Root, .. context.Request.Path.Value!.Split('/', StringSplitOptions.RemoveEmptyEntries)]));
        if (!file.Exists)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;

            return;
        }

        context.Response.ContentType = "application/octet-stream";
        context.Response.ContentLength = file.Length;
        await context.Response.SendFileAsync(file.FullName, context.RequestAborted);
    }

    /// <summary>
    /// Uma pasta de drivers que o processo pode continuar usando depois do teste: o assembly carregado dela fica preso até ele acabar (no
    /// Windows). As de execuções que já acabaram saem antes.
    /// </summary>
    public static string CreateDriversDirectory()
    {
        const string prefix = "prism-tests-drivers-reais-";
        var running = System.Diagnostics.Process.GetProcesses().Select(process => process.Id).ToHashSet();

        foreach (var folder in Directory.GetDirectories(Path.GetTempPath(), prefix + "*"))
            if (int.TryParse(Path.GetFileName(folder)[prefix.Length..], NumberStyles.None, CultureInfo.InvariantCulture, out var processID) && (processID == Environment.ProcessId || !running.Contains(processID)))
                Directory.Delete(folder, recursive: true);

        return Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), prefix + Environment.ProcessId.ToString(CultureInfo.InvariantCulture))).FullName;
    }
}
