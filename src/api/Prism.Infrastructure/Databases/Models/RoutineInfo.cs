namespace Prism.Infrastructure.Databases.Models;

/// <summary>
/// RN-ROTINA-002: uma procedure, uma função ou um package, com o código que o banco guarda dela. O que o banco não informa vem nulo.
/// </summary>
/// <param name="Kind">Um de <see cref="RoutineKind"/>.</param>
/// <param name="Identifier">O que separa as sobrecargas no banco (o oid no PostgreSQL, o nome específico no Db2, o `procid` no Informix); nulo onde o nome já basta.</param>
/// <param name="Signature">Os tipos dos parâmetros, entre parênteses, só nos bancos com sobrecarga, com o mesmo texto da lista.</param>
/// <param name="Language">A linguagem em que ela foi escrita, com o nome que o banco dá.</param>
/// <param name="Returns">O tipo do retorno de uma função; nulo na procedure e no package.</param>
/// <param name="Definition">O código inteiro, como se escreve para criar a rotina; nulo quando o banco não o entrega.</param>
/// <param name="DefinitionMissing">Por que não há código, um de <see cref="RoutineDefinitionMissing"/>; nulo quando há.</param>
/// <param name="Parameters">Na ordem da declaração, com as colunas do retorno (`return`) depois.</param>
public sealed record RoutineInfo(string Name, string Kind, string? Identifier, string? Signature, string? Language, string? Returns, string? Comment, string? Definition, string? DefinitionMissing, IReadOnlyList<RoutineParameterInfo> Parameters)
{
    /// <summary>O que se deve saber do código, um de <see cref="RoutineDefinitionNote"/>; nulo quando ele é o texto que o banco guarda, ou quando não há.</summary>
    public string? DefinitionNote { get; init; }
}
