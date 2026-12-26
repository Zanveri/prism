using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Prism.Infrastructure.Updates;

namespace Prism.Api.Controllers;

/// <summary>
/// Consulta o estado da verificação periódica de atualizações feita pelo <c>UpdateCheckBackgroundService</c>.
/// Rota pública (<c>api/public/...</c>): protegida pelo token de lançamento, funciona com o cofre aberto ou fechado.
/// </summary>
[ApiController]
[Route("api/public/updates")]
public sealed class PublicUpdatesController(IUpdateCheckState state) : ControllerBase
{
    private static readonly string? AssemblyVersion =
        Assembly.GetEntryAssembly()?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;

    [HttpGet("available")]
    public IActionResult GetAvailable([FromQuery] string? currentVersion = null, [FromQuery] bool? receiveBeta = null)
    {
        var version = string.IsNullOrWhiteSpace(currentVersion) ? AssemblyVersion : currentVersion;
        var status = state.Evaluate(version, receiveBeta);

        return Ok(status);
    }
}
