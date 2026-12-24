namespace Prism.UnitTesting.Vault;

/// <summary>
/// Os testes que medem a memória gerenciada rodam sozinhos: a medida é do processo inteiro, e outro teste em paralelo a falsearia.
/// </summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class ManagedMemoryCollection
{
    public const string Name = "Memória gerenciada";
}
