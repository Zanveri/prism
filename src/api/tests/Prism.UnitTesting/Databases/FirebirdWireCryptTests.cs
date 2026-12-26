using Prism.Infrastructure.Databases.Clients;
using System.Net;
using System.Net.Sockets;

namespace Prism.UnitTesting.Databases;

/// <summary>RN-REDE-009: o "exigir cifra" do Firebird, perguntado ao servidor antes de a senha sair e conferido na ligação aberta.</summary>
public sealed class FirebirdWireCryptTests
{
    /// <summary>A mensagem que o Firebird 2.5 recusa e o 3.0 e o 5.0 aceitam, conferida nos três servidores.</summary>
    [Trait("FirebirdWireCrypt", "ConnectMessage")]
    [Fact(DisplayName = "OK a pergunta leva só os protocolos que cifram, sem a senha")]
    public void ConnectMessage_ShouldBeOK()
    {
        //Act
        var message = Convert.ToHexString(FirebirdWireCrypt.ConnectMessage("prova.fdb"));

        //Assert
        Assert.Equal("000000010000001300000003000000010000000970726F76612E6664620000000000000300000022090653595344424108065372703235360A0A5372703235362C5372700B04020000000000FFFF800D00000001000000000000000500000000FFFF800F00000001000000000000000500000001FFFF801000000001000000000000000500000002", message);
    }

    [Trait("FirebirdWireCrypt", "SpeaksAnEncryptingProtocolAsync")]
    [Theory(DisplayName = "OK só a recusa do servidor (4) quer dizer que ele não cifra; o resto fica com o driver")]
    [InlineData("00000004", false)]
    [InlineData("0000005E", true)]
    [InlineData("00000062", true)]
    [InlineData("00000009", true)]
    [InlineData("", true)]
    public async Task SpeaksAnEncryptingProtocol_ShouldBeOK(string answer, bool expected)
    {
        //Arrange
        using var server = new TcpListener(IPAddress.Loopback, 0);
        server.Start();
        var port = ((IPEndPoint)server.LocalEndpoint).Port;
        var question = FirebirdWireCrypt.ConnectMessage("prova.fdb");
        var received = new byte[question.Length];
        var answering = Task.Run(async () =>
        {
            using var client = await server.AcceptTcpClientAsync();
            await client.GetStream().ReadExactlyAsync(received);
            await client.GetStream().WriteAsync(Convert.FromHexString(answer));
        });

        //Act
        var speaks = await FirebirdWireCrypt.SpeaksAnEncryptingProtocolAsync("127.0.0.1", port, "prova.fdb", CancellationToken.None);
        await answering;

        //Assert
        Assert.Equal(expected, speaks);
        Assert.Equal(question, received);
    }

    [Trait("FirebirdWireCrypt", "IsEncrypted")]
    [Theory(DisplayName = "OK a versão do servidor diz se a ligação está cifrada")]
    [InlineData("LI-V5.0.4.1812 Firebird 5.0/tcp (24055216af34)/P16:C", true)]
    [InlineData("LI-V5.0.4.1812 Firebird 5.0/tcp (24055216af34)/P16:CZ", true)]
    [InlineData("LI-V3.0.14.33856 Firebird 3.0/tcp (1c14f7dc59ba)/P15:C", true)]
    [InlineData("LI-V5.0.4.1812 Firebird 5.0/tcp (39d25201047c)/P16", false)]
    [InlineData("LI-V5.0.4.1812 Firebird 5.0/tcp (39d25201047c)/P16:Z", false)]
    [InlineData("LI-V2.5.9.27139 Firebird 2.5/tcp (fb8c2c7ab4c7)/P12", false)]
    [InlineData("LI-V2.5.9.27139 Firebird 2.5/tcp (host:C)/P12", false)]
    [InlineData("", false)]
    public void IsEncrypted_ShouldBeOK(string serverVersion, bool expected)
        => Assert.Equal(expected, FirebirdWireCrypt.IsEncrypted(serverVersion));
}
