namespace Prism.Infrastructure.Databases.Models;

/// <param name="Kind">`table`, `view`, `procedure`, `function`, `package` ou `sequence`.</param>
/// <param name="EstimatedRows">
/// RN-CAT-009: a estimativa de linhas que o banco guarda nas estatísticas da tabela, sem contar nada; nula quando ele não tem
/// estatística para ela, e em tudo o que não é tabela.
/// </param>
/// <param name="Comment">RN-CAT-009: o comentário da tabela, da visão ou da sequência, ou nulo (também nas rotinas).</param>
/// <param name="Signature">RN-ROTINA-001: os tipos dos parâmetros de uma rotina, entre parênteses, só nos bancos em que duas podem ter o mesmo nome; nulo no resto.</param>
/// <param name="Identifier">RN-ROTINA-001: o que separa uma rotina das outras de mesmo nome no banco, para pedir o código dela; nulo onde o nome já basta.</param>
public sealed record DatabaseObjectInfo(string Name, string Kind, long? EstimatedRows, string? Comment, string? Signature = null, string? Identifier = null);
