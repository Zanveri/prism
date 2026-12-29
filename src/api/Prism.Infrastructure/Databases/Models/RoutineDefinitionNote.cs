namespace Prism.Infrastructure.Databases.Models;

/// <summary>RN-ROTINA-002: o que se deve saber do código de uma rotina, como a resposta o escreve. A frase é da tela, no idioma dela.</summary>
public static class RoutineDefinitionNote
{
    /// <summary>O banco guarda só as partes (o corpo, os parâmetros), e o Prism as juntou num `CREATE`.</summary>
    public const string Assembled = "assembled";

    /// <summary>Como <see cref="Assembled"/>, e o banco não diz o valor padrão dos parâmetros: o código sai sem ele.</summary>
    public const string AssembledWithoutDefaults = "assembledWithoutDefaults";
}
