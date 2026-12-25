using System.Buffers.Binary;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-REDE-009: o "exigir cifra" do Firebird. O driver aceita `WireCrypt=Required`, mas com um servidor anterior ao 3.0, que não cifra, ele o
/// ignora e abre em claro, com a senha legível na rede. Por isso a pergunta vem antes, sem senha, e a resposta é conferida depois.
/// </summary>
internal static partial class FirebirdWireCrypt
{
    private const int OpConnect = 1;
    private const int OpReject = 4;
    private const int OpAttach = 19;

    /// <summary>Os protocolos que cifram, do Firebird 3.0 em diante, com a marca de protocolo novo que o servidor antigo não conhece.</summary>
    private static readonly int[] EncryptingProtocols = [0x800D, 0x800F, 0x8010];

    /// <summary>
    /// O servidor fala algum protocolo que cifra? A pergunta é a primeira mensagem da ligação, só com esses protocolos e sem usuário nem senha
    /// de verdade: o servidor antigo a rejeita. O que não for rejeição fica com o driver, que dá a mensagem dele.
    /// </summary>
    public static async Task<bool> SpeaksAnEncryptingProtocolAsync(string host, int port, string database, CancellationToken cancellationToken)
    {
        using var client = new TcpClient();
        await client.ConnectAsync(host, port, cancellationToken);
        await using var stream = client.GetStream();
        await stream.WriteAsync(ConnectMessage(database), cancellationToken);

        var answer = new byte[4];
        var read = await stream.ReadAtLeastAsync(answer, answer.Length, throwOnEndOfStream: false, cancellationToken);

        return read < answer.Length || BinaryPrimitives.ReadInt32BigEndian(answer) != OpReject;
    }

    /// <summary>
    /// A ligação aberta está cifrada? A versão do servidor termina no protocolo e nas marcas dele: `…/P16:C` é cifrada, `…/P16:CZ` é cifrada e
    /// comprimida, e `…/P12` e `…/P16` não são.
    /// </summary>
    public static bool IsEncrypted(string serverVersion)
        => EncryptedConnection().IsMatch(serverVersion);

    [GeneratedRegex(":[A-Z]*C[A-Z]*$", RegexOptions.CultureInvariant)]
    private static partial Regex EncryptedConnection();

    internal static byte[] ConnectMessage(string database)
    {
        // Os dados de identificação que o servidor novo espera (usuário, plugin, lista de plugins e o nível de cifra 2, "exigida").
        byte[] identity = [9, 6, .. "SYSDBA"u8, 8, 6, .. "Srp256"u8, 10, 10, .. "Srp256,Srp"u8, 11, 4, 2, 0, 0, 0];

        return
        [
            .. Number(OpConnect), .. Number(OpAttach), .. Number(3), .. Number(1),
            .. Padded(Encoding.UTF8.GetBytes(database)),
            .. Number(EncryptingProtocols.Length),
            .. Padded(identity),
            .. EncryptingProtocols.SelectMany((protocol, preference) => (byte[])[.. Number(unchecked((int)0xFFFF0000) | protocol), .. Number(1), .. Number(0), .. Number(5), .. Number(preference)])
        ];
    }

    private static byte[] Number(int value)
    {
        var bytes = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(bytes, value);

        return bytes;
    }

    /// <summary>O tamanho, os bytes e o enchimento até um múltiplo de quatro.</summary>
    private static byte[] Padded(byte[] value)
        => [.. Number(value.Length), .. value, .. new byte[(4 - value.Length % 4) % 4]];
}
