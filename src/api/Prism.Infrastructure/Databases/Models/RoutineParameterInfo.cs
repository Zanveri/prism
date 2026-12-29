namespace Prism.Infrastructure.Databases.Models;

/// <summary>RN-ROTINA-003: um parâmetro de uma rotina, ou uma coluna do que ela devolve.</summary>
/// <param name="Position">A posição, a partir de 1, contada em separado nas colunas do retorno.</param>
/// <param name="Name">Nulo no parâmetro declarado sem nome.</param>
/// <param name="Type">O tipo como se escreve na declaração; nulo onde o parâmetro não o tem (no ClickHouse, e no DuckDB quando a macro não o declara).</param>
/// <param name="Mode">Um de <see cref="RoutineParameterMode"/>.</param>
/// <param name="DefaultValue">O padrão como o catálogo o guarda; nulo quando não há ou quando o banco não o informa.</param>
public sealed record RoutineParameterInfo(int Position, string? Name, string? Type, string Mode, string? DefaultValue);
