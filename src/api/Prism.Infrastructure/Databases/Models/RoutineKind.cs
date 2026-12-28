namespace Prism.Infrastructure.Databases.Models;

/// <summary>RN-ROTINA-001: os tipos de rotina, como a resposta os escreve. As consultas de catálogo devolvem estes textos.</summary>
public static class RoutineKind
{
    public const string Procedure = "procedure";

    public const string Function = "function";

    /// <summary>O package do Oracle, do Firebird e do MariaDB: a especificação e o corpo num código só.</summary>
    public const string Package = "package";

    public static IReadOnlyList<string> All { get; } = [Procedure, Function, Package];
}
