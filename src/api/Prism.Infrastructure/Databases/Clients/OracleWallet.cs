using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Resources;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-REDE-009: os certificados da aba SSL no único formato que o driver do Oracle lê, a carteira de abertura automática (`cwallet.sso`).
/// Cada abertura tem a própria pasta, só do usuário, apagada logo depois: o driver guarda a carteira pelo caminho da pasta enquanto o
/// processo vive, e uma pasta repetida continuaria valendo com os certificados antigos.
/// </summary>
internal sealed class OracleWallet : IDisposable
{
    private const string FileName = "cwallet.sso";

    /// <summary>O vetor de inicialização com que o driver decifra a senha da carteira. É fixo no código dele e não protege nada.</summary>
    private static readonly byte[] PasswordVector = [192, 52, 216, 49, 28, 2, 206, 248, 81, 240, 20, 75, 129, 237, 75, 242];

    private static readonly ResourceManager Texts = new(typeof(OracleWallet));

    private OracleWallet(string directory)
        => Location = directory;

    /// <summary>A pasta da carteira, o `Wallet_Location` da string de conexão.</summary>
    public string Location { get; }

    /// <summary>A carteira com os certificados informados, ou `null` sem nenhum: aí valem as autoridades em que o sistema confia.</summary>
    /// <exception cref="SslFailureException">Um arquivo que não se lê, com o caminho e o motivo.</exception>
    public static OracleWallet? Create(ConnectionSslSettings ssl)
    {
        var certificates = new X509Certificate2Collection();

        if (!string.IsNullOrWhiteSpace(ssl.ClientCertificatePath) && !string.IsNullOrWhiteSpace(ssl.ClientKeyPath))
            certificates.Add(ClientCertificateOf(ssl.ClientCertificatePath, ssl.ClientKeyPath));

        if (!string.IsNullOrWhiteSpace(ssl.CaCertificatePath))
            certificates.AddRange(AuthoritiesOf(ssl.CaCertificatePath));

        if (certificates.Count == 0)
            return null;

        // 16 letras: o driver decifra um bloco inteiro e não tira enchimento.
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(8));
        var content = Write(certificates.Export(X509ContentType.Pkcs12, password)!, password);

        foreach (var certificate in certificates)
            certificate.Dispose();

        // A pasta temporária nasce só do usuário (0700 no Linux e no macOS; no Windows ela fica dentro do perfil).
        var wallet = new OracleWallet(Directory.CreateTempSubdirectory("prism-oracle-").FullName);
        File.WriteAllBytes(Path.Combine(wallet.Location, FileName), content);

        return wallet;
    }

    /// <summary>A pasta que o sistema não deixa apagar agora (um antivírus lendo) não derruba a conexão que acabou de abrir.</summary>
    public void Dispose()
    {
        try
        {
            Directory.Delete(Location, recursive: true);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
        }
    }

    /// <summary>As autoridades do arquivo: PEM com uma ou várias (a raiz e as intermediárias), ou um certificado em DER.</summary>
    private static X509Certificate2Collection AuthoritiesOf(string path)
    {
        var bytes = Read(path);
        var text = Encoding.ASCII.GetString(bytes);
        var authorities = new X509Certificate2Collection();

        try
        {
            if (text.Contains("-----BEGIN", StringComparison.Ordinal))
                authorities.ImportFromPem(text);
            else
                authorities.Add(X509CertificateLoader.LoadCertificate(bytes));
        }
        catch (CryptographicException)
        {
            throw new SslFailureException(Texts.Get("NotACertificate", path));
        }

        return authorities.Count > 0 ? authorities : throw new SslFailureException(Texts.Get("NotACertificate", path));
    }

    private static X509Certificate2 ClientCertificateOf(string certificatePath, string keyPath)
    {
        var certificate = Encoding.ASCII.GetString(Read(certificatePath));
        var key = Encoding.ASCII.GetString(Read(keyPath));

        if (!certificate.Contains("-----BEGIN CERTIFICATE-----", StringComparison.Ordinal))
            throw new SslFailureException(Texts.Get("NotACertificate", certificatePath));

        // "BEGIN ENCRYPTED PRIVATE KEY" no PKCS#8 e "Proc-Type: 4,ENCRYPTED" no formato antigo. A aba não tem campo para a frase secreta.
        if (key.Contains("ENCRYPTED", StringComparison.Ordinal))
            throw new SslFailureException(Texts.Get("EncryptedKey", keyPath));

        try
        {
            return X509Certificate2.CreateFromPem(certificate, key);
        }
        catch (Exception exception) when (exception is CryptographicException or ArgumentException)
        {
            throw new SslFailureException(Texts.Get("KeyDoesNotMatch", keyPath, certificatePath));
        }
    }

    private static byte[] Read(string path)
    {
        try
        {
            return File.ReadAllBytes(path);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            throw new SslFailureException(Texts.Get("Unreadable", path));
        }
    }

    /// <summary>
    /// A versão 6 do arquivo: a marca, a versão, o tamanho do cabeçalho, o tipo da chave, a chave AES, a senha cifrada com ela e, no resto, o
    /// PKCS#12 com essa senha. É por desenho que a chave vai junto: a carteira abre sem perguntar nada, e quem a protege é a pasta.
    /// </summary>
    private static byte[] Write(byte[] pkcs12, string password)
    {
        using var aes = Aes.Create();
        aes.Key = RandomNumberGenerator.GetBytes(16);

        return [161, 248, 78, 54, 0, 0, 0, 6, 0, 0, 0, 33, 6, .. aes.Key, .. aes.EncryptCbc(Encoding.ASCII.GetBytes(password), PasswordVector, PaddingMode.None), .. pkcs12];
    }
}
