namespace Prism.Infrastructure.Databases.Models;

/// <param name="DefaultValue">
/// RN-CAT-001: a expressão padrão como o banco a descreve, em texto (`'abc'`, `42`, `CURRENT TIMESTAMP`), ou nulo. Na coluna calculada,
/// a expressão que o banco calcula, quando ele a guarda.
/// </param>
/// <param name="Generated">RN-CAT-001: <see cref="ColumnGeneration.Always"/>, <see cref="ColumnGeneration.ByDefault"/> ou nulo.</param>
/// <param name="Comment">Descrição/comentário da coluna no catálogo do banco, quando suportado e preenchido.</param>
/// <param name="Identity">RN-CAT-012: o banco numera a coluna (a identidade, o `SERIAL` do Informix, o `AUTO_INCREMENT` do MySQL). <paramref name="Generated"/> diz se ele aceita outro valor.</param>
/// <param name="Collation">RN-CAT-013: a collation da coluna, só quando ela não é a que a coluna teria sem dizer nenhuma; nula no resto.</param>
public sealed record ColumnInfo(string Name, string Type, bool IsNullable, bool IsPrimaryKey, int Position, string? DefaultValue, string? Generated, string? Comment = null, bool Identity = false, string? Collation = null);
