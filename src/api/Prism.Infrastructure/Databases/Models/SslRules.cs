using Prism.Core.Extensions;
using System.Resources;

namespace Prism.Infrastructure.Databases.Models;

/// <summary>
/// RN-REDE-009: o que cada banco aceita na aba SSL. Um modo ou um certificado que o driver não tem como cumprir é recusado, com o que fazer
/// no lugar: ignorado, a pessoa acreditaria numa ligação cifrada que não existe. Vale no formulário, na importação de conexões e ao
/// conectar, que é onde a conexão gravada antes destas regras chega.
/// </summary>
public static class SslRules
{
    /// <summary>Os textos, no idioma do pedido: `SslRules.resx` (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(SslRules));

    /// <param name="throughTunnel">A conexão vai por um túnel SSH ou por um proxy: o driver liga em `127.0.0.1`, e não no host do banco.</param>
    public static string? Refusal(EDatabaseEngine engine, ConnectionSslSettings? ssl, string? host, string? database, bool throughTunnel)
        => ssl is null
            ? null
            : engine switch
            {
                EDatabaseEngine.Sqlite or EDatabaseEngine.DuckDb or EDatabaseEngine.BigQuery or EDatabaseEngine.Databricks => Texts.Get("Unsupported"),
                EDatabaseEngine.Oracle => OracleRefusal(ssl, host, database, throughTunnel),
                EDatabaseEngine.Firebird => FirebirdRefusal(ssl),
                _ => null
            };

    /// <summary>O modo como ele é comparado; vazio é "Padrão do driver", a aba ligada sem modo.</summary>
    public static string ModeOf(ConnectionSslSettings ssl)
        => ssl.SslMode?.Trim().ToLowerInvariant() ?? string.Empty;

    /// <summary>
    /// No Oracle, TCP e TCPS são portas diferentes, sem negociação. O `?` no banco emendaria opções na ligação, inclusive a que desliga a
    /// conferência do nome do servidor.
    /// </summary>
    private static string? OracleRefusal(ConnectionSslSettings ssl, string? host, string? database, bool throughTunnel)
        => ModeOf(ssl) switch
        {
            "disable" => null,
            "allow" or "prefer" => Texts.Get("OracleDoesNotNegotiate"),
            _ when $"{host}{database}".Contains('?') => Texts.Get("OracleQuestionMark"),
            _ when string.IsNullOrWhiteSpace(ssl.ClientCertificatePath) != string.IsNullOrWhiteSpace(ssl.ClientKeyPath) => Texts.Get("OracleCertificateAndKey"),
            "" or "verify-full" when throughTunnel => Texts.Get("OracleNameThroughTunnel"),
            _ => null
        };

    /// <summary>O Firebird não tem TLS nem certificado: tem o WireCrypt, que cifra a ligação sem conferir quem é o servidor.</summary>
    private static string? FirebirdRefusal(ConnectionSslSettings ssl)
        => ModeOf(ssl) is "verify-ca" or "verify-full" || !string.IsNullOrWhiteSpace(ssl.CaCertificatePath) || !string.IsNullOrWhiteSpace(ssl.ClientCertificatePath) || !string.IsNullOrWhiteSpace(ssl.ClientKeyPath)
            ? Texts.Get("FirebirdWithoutCertificates")
            : null;
}
