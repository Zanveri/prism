using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// RN-REDE-009: a carteira do Oracle feita com os certificados da aba SSL. O formato foi conferido com o driver e um Oracle de verdade; aqui o
/// arquivo é lido de volta como o driver o lê.
/// </summary>
public sealed class OracleWalletTests : IDisposable
{
    private static readonly byte[] PasswordVector = [192, 52, 216, 49, 28, 2, 206, 248, 81, 240, 20, 75, 129, 237, 75, 242];

    private readonly string _directory = Directory.CreateTempSubdirectory("prism-testes-").FullName;

    public void Dispose()
        => Directory.Delete(_directory, recursive: true);

    private string Save(string name, string content)
    {
        var path = Path.Combine(_directory, name);
        File.WriteAllText(path, content);

        return path;
    }

    private static X509Certificate2 NewCertificate(string name)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest($"CN={name}", key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);

        return request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
    }

    private static string KeyOf(X509Certificate2 certificate)
        => certificate.GetRSAPrivateKey()!.ExportPkcs8PrivateKeyPem();

    /// <summary>O que o driver faz com o arquivo: a chave AES do cabeçalho decifra a senha, e a senha abre o PKCS#12.</summary>
    private static X509Certificate2Collection Open(string location)
    {
        var bytes = File.ReadAllBytes(Path.Combine(location, "cwallet.sso"));
        Assert.Equal([161, 248, 78, 54, 0, 0, 0, 6, 0, 0, 0, 33, 6], bytes[..13]);

        using var aes = Aes.Create();
        aes.Key = bytes[13..29];
        var password = Encoding.ASCII.GetString(aes.DecryptCbc(bytes[29..45], PasswordVector, PaddingMode.None));

        return X509CertificateLoader.LoadPkcs12Collection(bytes[45..], password, X509KeyStorageFlags.EphemeralKeySet);
    }

    [Trait("OracleWallet", "Create")]
    [Fact(DisplayName = "OK sem certificado nenhum não há carteira: valem as autoridades do sistema")]
    public void Create_ShouldBeOK_WithoutCertificates()
        => Assert.Null(OracleWallet.Create(new ConnectionSslSettings(SslMode: "verify-full")));

    [Trait("OracleWallet", "Create")]
    [Fact(DisplayName = "OK as autoridades do arquivo e o certificado de cliente com a chave vão na carteira, e a pasta some no fim")]
    public void Create_ShouldBeOK()
    {
        //Arrange
        using var root = NewCertificate("raiz");
        using var intermediate = NewCertificate("intermediaria");
        using var client = NewCertificate("cliente");
        var ssl = new ConnectionSslSettings(Save("ca.pem", root.ExportCertificatePem() + "\n" + intermediate.ExportCertificatePem()), Save("cli.pem", client.ExportCertificatePem()), Save("cli.key", KeyOf(client)), "verify-full");
        string location;

        //Act
        using (var wallet = OracleWallet.Create(ssl)!)
        {
            location = wallet.Location;
            var certificates = Open(location);

            //Assert
            Assert.Equal(["CN=cliente", "CN=intermediaria", "CN=raiz"], certificates.Select(certificate => certificate.Subject).Order());
            Assert.Equal("CN=cliente", Assert.Single(certificates, certificate => certificate.HasPrivateKey).Subject);
            if (!OperatingSystem.IsWindows())
                Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute, File.GetUnixFileMode(location));
        }

        Assert.False(Directory.Exists(location));
    }

    /// <summary>O driver guarda a carteira pelo caminho da pasta: a mesma pasta serviria os certificados antigos.</summary>
    [Trait("OracleWallet", "Create")]
    [Fact(DisplayName = "OK a autoridade em DER também vale, e cada abertura tem a própria pasta")]
    public void Create_ShouldBeOK_DerAuthority()
    {
        //Arrange
        using var root = NewCertificate("raiz");
        var path = Path.Combine(_directory, "ca.der");
        File.WriteAllBytes(path, root.Export(X509ContentType.Cert));
        var ssl = new ConnectionSslSettings(path);

        //Act
        using var first = OracleWallet.Create(ssl)!;
        using var second = OracleWallet.Create(ssl)!;

        //Assert
        Assert.NotEqual(first.Location, second.Location);
        Assert.Equal("CN=raiz", Assert.Single(Open(first.Location)).Subject);
    }

    [Trait("OracleWallet", "Create")]
    [Theory(DisplayName = "Erro o arquivo que não serve, com o caminho e o motivo")]
    [InlineData("ca-que-nao-existe", "Não foi possível ler o arquivo {0}ca.pem, da aba SSL. Confira o caminho e a permissão.")]
    [InlineData("ca-que-e-texto", "O arquivo {0}ca.pem, da aba SSL, não é um certificado que o Prism saiba ler. Use um arquivo PEM.")]
    [InlineData("ca-que-e-chave", "O arquivo {0}ca.pem, da aba SSL, não é um certificado que o Prism saiba ler. Use um arquivo PEM.")]
    [InlineData("cliente-que-e-chave", "O arquivo {0}cli.pem, da aba SSL, não é um certificado que o Prism saiba ler. Use um arquivo PEM.")]
    [InlineData("chave-cifrada", "A chave privada {0}cli.key é cifrada com uma frase secreta, e no Oracle o Prism só usa a chave sem cifra.")]
    [InlineData("chave-de-outro", "A chave privada {0}cli.key não se lê ou não é a do certificado {0}cli.pem.")]
    [InlineData("chave-que-e-texto", "A chave privada {0}cli.key não se lê ou não é a do certificado {0}cli.pem.")]
    public void Create_ShouldBeError(string change, string message)
    {
        //Arrange
        using var root = NewCertificate("raiz");
        using var client = NewCertificate("cliente");
        using var other = NewCertificate("outro");
        var authority = Save("ca.pem", change switch { "ca-que-e-texto" => "não é um certificado", "ca-que-e-chave" => KeyOf(root), _ => root.ExportCertificatePem() });
        var certificate = Save("cli.pem", change == "cliente-que-e-chave" ? KeyOf(client) : client.ExportCertificatePem());
        var key = Save("cli.key", change switch
        {
            "chave-cifrada" => client.GetRSAPrivateKey()!.ExportEncryptedPkcs8PrivateKeyPem("frase", new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 1000)),
            "chave-de-outro" => KeyOf(other),
            "chave-que-e-texto" => "não é uma chave",
            _ => KeyOf(client)
        });
        if (change == "ca-que-nao-existe")
            File.Delete(authority);

        //Act
        var exception = Assert.Throws<SslFailureException>(() => OracleWallet.Create(new ConnectionSslSettings(authority, certificate, key, "verify-full")));

        //Assert
        Assert.Equal(string.Format(message, _directory + Path.DirectorySeparatorChar), exception.Message);
    }
}
