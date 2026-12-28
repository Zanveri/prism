namespace Prism.Infrastructure.Databases.Models;

/// <summary>RN-ROTINA-004: por que uma rotina vem sem código, como a resposta o escreve. A frase é da tela, no idioma dela.</summary>
public static class RoutineDefinitionMissing
{
    /// <summary>Ela foi escrita fora do banco (C, Java, .NET, uma biblioteca), e o catálogo só tem o endereço.</summary>
    public const string External = "external";

    /// <summary>Quem a criou cifrou o código (`WITH ENCRYPTION`, `WRAPPED`).</summary>
    public const string Encrypted = "encrypted";

    /// <summary>O banco não entrega o código a esta conta.</summary>
    public const string NoPermission = "noPermission";

    /// <summary>O banco não guarda o código desta rotina.</summary>
    public const string NotStored = "notStored";
}
