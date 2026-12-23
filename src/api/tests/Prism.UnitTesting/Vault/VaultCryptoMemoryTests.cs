using Prism.Infrastructure.Vault.Clients;
using Prism.Infrastructure.Vault.Models;
using Prism.TestingCore.Fakers.Vault;
using System.Security.Cryptography;

namespace Prism.UnitTesting.Vault;

/// <summary>
/// RN-COFRE-014: a derivação com os parâmetros de produção usa 64 MiB, e o cabeçalho de um cofre aceita até 256 MiB (`VaultHeaderLimits`). Os dois têm
/// de voltar antes de a chave sair. O limite de 16 MiB dá folga ao que o próprio teste aloca.
/// </summary>
[Collection(ManagedMemoryCollection.Name)]
public sealed class VaultCryptoMemoryTests
{
    [Trait("VaultCrypto", "DeriveKey")]
    [Theory(DisplayName = "A memória da derivação já voltou quando a chave sai (RN-COFRE-014)")]
    [InlineData(65536, 3)]
    [InlineData(262144, 1)]
    public void DeriveKey_ProductionMemory_IsReleasedBeforeReturning(int memoryKiB, int iterations)
    {
        //Arrange
        var kdf = new VaultKdf("argon2id", memoryKiB, iterations, 4, RandomNumberGenerator.GetBytes(16));
        _ = VaultCrypto.DeriveKey("aquecimento", VaultFakers.CreateKdf());
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, blocking: true, compacting: true);
        var before = GC.GetTotalMemory(forceFullCollection: false);

        //Act
        _ = VaultCrypto.DeriveKey("senha", kdf);

        //Assert
        var kept = GC.GetTotalMemory(forceFullCollection: false) - before;
        Assert.True(kept < 16 * 1024 * 1024, $"Ficaram {kept / (1024 * 1024)} MiB.");
    }
}
