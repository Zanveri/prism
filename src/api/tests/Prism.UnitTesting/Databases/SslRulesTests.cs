using Prism.Infrastructure.Databases.Models;

namespace Prism.UnitTesting.Databases;

/// <summary>RN-REDE-009: o que cada banco aceita na aba SSL; o que o driver não cumpre é recusado, nunca ignorado.</summary>
public sealed class SslRulesTests
{
    private const string Unsupported = "Este banco não usa a aba SSL do Prism. Tire o SSL desta conexão.";
    private const string DoesNotNegotiate = "O Oracle não negocia SSL: a porta é só TCP ou só TCPS. Escolha disable, require, verify-ca ou verify-full.";
    private const string QuestionMark = "Com SSL, o host e o banco do Oracle não podem ter \"?\".";
    private const string CertificateAndKey = "Informe o certificado de cliente e a chave privada dele, os dois.";
    private const string NameThroughTunnel = "Pelo túnel ou pelo proxy, o driver do Oracle não consegue conferir o nome do servidor no certificado. Escolha verify-ca ou conecte direto.";
    private const string WithoutCertificates = "O Firebird não usa SSL nem certificados: ele cifra a ligação com o WireCrypt, sem conferir o servidor. Escolha require e deixe os certificados em branco.";

    private static string? Refusal(EDatabaseEngine engine, ConnectionSslSettings? ssl, string host = "db.exemplo.local", string database = "estoque", bool throughTunnel = false)
        => SslRules.Refusal(engine, ssl, host, database, throughTunnel);

    [Trait("SslRules", "Refusal")]
    [Fact(DisplayName = "OK sem a aba SSL nenhum banco recusa")]
    public void Refusal_ShouldBeOK_WithoutSsl()
        => Assert.All(Enum.GetValues<EDatabaseEngine>(), engine => Assert.Null(Refusal(engine, null)));

    [Trait("SslRules", "Refusal")]
    [Theory(DisplayName = "Erro o banco sem SSL no Prism")]
    [InlineData(EDatabaseEngine.Sqlite)]
    [InlineData(EDatabaseEngine.DuckDb)]
    [InlineData(EDatabaseEngine.BigQuery)]
    [InlineData(EDatabaseEngine.Databricks)]
    public void Refusal_ShouldBeError_Unsupported(EDatabaseEngine engine)
        => Assert.Equal(Unsupported, Refusal(engine, new ConnectionSslSettings()));

    [Trait("SslRules", "Refusal")]
    [Theory(DisplayName = "OK os outros bancos aceitam todos os modos")]
    [InlineData(EDatabaseEngine.PostgreSql)]
    [InlineData(EDatabaseEngine.Db2)]
    [InlineData(EDatabaseEngine.Informix)]
    [InlineData(EDatabaseEngine.MySql)]
    [InlineData(EDatabaseEngine.MariaDb)]
    [InlineData(EDatabaseEngine.SqlServer)]
    [InlineData(EDatabaseEngine.ClickHouse)]
    public void Refusal_ShouldBeOK_EveryMode(EDatabaseEngine engine)
        => Assert.All(new[] { null, "disable", "allow", "prefer", "require", "verify-ca", "verify-full" }, mode => Assert.Null(Refusal(engine, new ConnectionSslSettings("/ca.pem", "/cli.pem", "/cli.key", mode), throughTunnel: true)));

    [Trait("SslRules", "Refusal")]
    [Theory(DisplayName = "O Oracle: sem negociação, sem \"?\", com o par do certificado e sem conferir o nome pelo túnel")]
    [InlineData(null, false, null)]
    [InlineData("disable", false, null)]
    [InlineData("disable", true, null)]
    [InlineData("require", false, null)]
    [InlineData("require", true, null)]
    [InlineData("verify-ca", true, null)]
    [InlineData("VERIFY-FULL ", false, null)]
    [InlineData("allow", false, DoesNotNegotiate)]
    [InlineData("Prefer", false, DoesNotNegotiate)]
    [InlineData(null, true, NameThroughTunnel)]
    [InlineData("verify-full", true, NameThroughTunnel)]
    public void Refusal_Oracle(string? mode, bool throughTunnel, string? expected)
        => Assert.Equal(expected, Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings("/ca.pem", "/cli.pem", "/cli.key", mode), throughTunnel: throughTunnel));

    [Trait("SslRules", "Refusal")]
    [Fact(DisplayName = "Erro no Oracle o \"?\" no host ou no banco e o certificado sem a chave")]
    public void Refusal_ShouldBeError_Oracle()
    {
        Assert.Equal(QuestionMark, Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings(SslMode: "verify-full"), database: "estoque?ssl_server_dn_match=false"));
        Assert.Equal(QuestionMark, Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings(SslMode: "require"), host: "db?x"));
        Assert.Null(Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings(SslMode: "disable"), database: "estoque?x"));
        Assert.Equal(CertificateAndKey, Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings(ClientCertificatePath: "/cli.pem", SslMode: "require")));
        Assert.Equal(CertificateAndKey, Refusal(EDatabaseEngine.Oracle, new ConnectionSslSettings(ClientKeyPath: "/cli.key", SslMode: "require")));
    }

    [Trait("SslRules", "Refusal")]
    [Theory(DisplayName = "O Firebird cifra sem conferir o servidor: sem verify-* e sem certificados")]
    [InlineData(null, null, null, null, null)]
    [InlineData("disable", null, null, null, null)]
    [InlineData("allow", null, null, null, null)]
    [InlineData("prefer", null, null, null, null)]
    [InlineData("require", null, null, null, null)]
    [InlineData("verify-ca", null, null, null, WithoutCertificates)]
    [InlineData("verify-full", null, null, null, WithoutCertificates)]
    [InlineData("require", "/ca.pem", null, null, WithoutCertificates)]
    [InlineData("require", null, "/cli.pem", null, WithoutCertificates)]
    [InlineData("require", null, null, "/cli.key", WithoutCertificates)]
    public void Refusal_Firebird(string? mode, string? authority, string? certificate, string? key, string? expected)
        => Assert.Equal(expected, Refusal(EDatabaseEngine.Firebird, new ConnectionSslSettings(authority, certificate, key, mode), throughTunnel: true));
}
