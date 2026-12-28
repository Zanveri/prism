namespace Prism.Infrastructure.Databases.Models;

/// <summary>RN-ROTINA-003: a direção de um parâmetro de rotina, como a resposta a escreve. As consultas de catálogo devolvem estes textos.</summary>
public static class RoutineParameterMode
{
    public const string In = "in";

    public const string Out = "out";

    public const string InOut = "inout";

    /// <summary>O parâmetro que recebe todos os argumentos que sobram (`VARIADIC`, no PostgreSQL).</summary>
    public const string Variadic = "variadic";

    /// <summary>Uma coluna do que a rotina devolve: a da função de tabela e cada valor da rotina que devolve mais de um.</summary>
    public const string Return = "return";
}
