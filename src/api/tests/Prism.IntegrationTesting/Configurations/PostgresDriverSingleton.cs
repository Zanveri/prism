using Microsoft.Extensions.DependencyInjection;
using Prism.Infrastructure;
using Prism.Infrastructure.Drivers.Models;
using Prism.Infrastructure.Drivers.Services;
using Prism.IntegrationTesting.Api.Support;
using Prism.TestingCore.Extensions;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.Loader;

namespace Prism.IntegrationTesting.Configurations;

/// <summary>
/// O driver do PostgreSQL para testes de integração: instalado sob demanda a partir do pacote Npgsql no cache do NuGet,
/// usando o próprio gerenciador de drivers da API.
/// </summary>
internal static class PostgresDriverSingleton
{
    private const string DriverID = "postgresql";
    private const string PackageID = "npgsql";
    private const string Version = "10.0.3";
    private const string FolderPrefix = "prism-tests-pg-driver-";

    private static readonly Lock CreationLock = new();
    private static Task<string>? _directory;

    public static Task<string> GetDirectoryAsync()
    {
        lock (CreationLock)
            return _directory ??= InstallAsync();
    }

    /// <summary>Garante que o assembly <c>Npgsql.dll</c> já está carregado no contexto padrão (útil para testes que montam um catálogo falso apontando para PostgreSQL).</summary>
    public static async Task EnsureAssemblyLoadedAsync()
    {
        var directory = await GetDirectoryAsync();
        if (AssemblyLoadContext.Default.Assemblies.Any(assembly => string.Equals(assembly.GetName().Name, "Npgsql", StringComparison.OrdinalIgnoreCase)))
            return;

        AssemblyLoadContext.Default.LoadFromAssemblyPath(Path.Combine(directory, DriverID, Version, "Npgsql.dll"));
    }

    private static async Task<string> InstallAsync()
    {
        DeleteFoldersOfFinishedRuns();

        var directory = Path.Combine(Path.GetTempPath(), $"{FolderPrefix}{Environment.ProcessId.ToString(CultureInfo.InvariantCulture)}");
        if (Directory.Exists(directory))
            Directory.Delete(directory, recursive: true);

        var package = await File.ReadAllBytesAsync(CachedPackagePath());
        await using var server = await PackageServer.StartAsync(PackageServer.Serve(package));

        await using var provider = new ServiceCollection().AddInfrastructure(Path.Combine(Path.GetTempPath(), "prism-tests-sem-cofre")).UseDriverSource(server.Address, directory: directory).BuildServiceProvider();
        var drivers = provider.GetRequiredService<IDriverService>();

        var started = drivers.Install(DriverID, acceptedLicense: true);
        if (started.IsFailure)
            throw new InvalidOperationException($"O gerenciador de drivers recusou a instalação do driver do PostgreSQL: {started.Error}.");

        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(2));
        while (drivers.Find(DriverID)!.State == EDriverState.Installing)
            await Task.Delay(50, timeout.Token);

        var driver = drivers.Find(DriverID)!;
        if (driver.State != EDriverState.Installed)
            throw new InvalidOperationException($"O driver do PostgreSQL não foi instalado ({driver.State}): {driver.Error?.Detail}");

        return directory;
    }

    private static string CachedPackagePath()
    {
        var path = Path.Combine(Environment.GetEnvironmentVariable("NUGET_PACKAGES") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".nuget", "packages"), PackageID, Version, $"{PackageID}.{Version}.nupkg");

        return File.Exists(path) ? path : throw new InvalidOperationException($"O pacote {PackageID} {Version} não está no cache do NuGet desta máquina; rode o restore da solução.");
    }

    private static void DeleteFoldersOfFinishedRuns()
    {
        var running = Process.GetProcesses().Select(process => process.Id).ToHashSet();

        foreach (var folder in Directory.GetDirectories(Path.GetTempPath(), FolderPrefix + "*"))
            if (int.TryParse(Path.GetFileName(folder)[FolderPrefix.Length..], NumberStyles.None, CultureInfo.InvariantCulture, out var processID) && !running.Contains(processID))
                Directory.Delete(folder, recursive: true);
    }
}
