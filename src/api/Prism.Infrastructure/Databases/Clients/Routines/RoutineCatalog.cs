using Prism.Infrastructure.Databases.Models;

namespace Prism.Infrastructure.Databases.Clients.Routines;

/// <summary>Uma consulta de catálogo com os valores dela: o nome que veio de fora vai sempre aqui, e nunca no texto.</summary>
internal sealed record RoutineQuery(string Sql, params IReadOnlyList<object> Parameters);

/// <summary>A rotina pedida: o esquema, o nome e o tipo (<see cref="RoutineKind"/>), como a lista do esquema os mostra.</summary>
internal sealed record RoutineTarget(string Schema, string Name, string Kind);

/// <summary>Uma das rotinas do catálogo com o nome e o tipo pedidos.</summary>
/// <param name="Key">O que as consultas do código e dos parâmetros recebem para achar esta rotina, e nenhuma outra.</param>
/// <param name="Identifier">O que a resposta diz para separar as sobrecargas; nulo no banco em que o nome já basta.</param>
/// <param name="Missing">Por que não há código, se ele não vier (<see cref="RoutineDefinitionMissing"/>).</param>
/// <param name="Details">As colunas a mais que o banco precisa para montar a resposta, na ordem da consulta.</param>
internal sealed record RoutineHead(string Key, string? Identifier, string? Signature, string? Language, string? Returns, string? Comment, string? Missing, IReadOnlyList<string?> Details);

/// <summary>
/// RN-ROTINA-002 a 004: como um banco conta as rotinas dele no catálogo. As consultas só leem; a resposta se monta do que elas devolvem, sem banco, e por
/// isso a montagem se prova sozinha. Quem manda as consultas é a conexão (<see cref="AdoDatabaseConnection.GetRoutineAsync"/>).
/// </summary>
internal abstract class RoutineCatalog
{
    /// <summary>
    /// As rotinas com o nome e o tipo pedidos: uma, ou uma por sobrecarga. Colunas: a chave, o identificador, a assinatura, a linguagem, o retorno, o
    /// comentário e o motivo de não haver código (se ele não vier), e depois as de <see cref="RoutineHead.Details"/>. Nula quando o banco não tem o tipo.
    /// </summary>
    public abstract RoutineQuery? Heads(RoutineTarget target);

    /// <summary>
    /// Os parâmetros, na ordem da declaração, e depois as colunas do retorno. Colunas: nome, tipo, direção (<see cref="RoutineParameterMode"/>) e padrão, salvo no
    /// banco que as monta de outras (<see cref="ReadParameters"/>). Nula quando não há consulta para eles.
    /// </summary>
    public abstract RoutineQuery? Parameters(RoutineTarget target, RoutineHead head);

    /// <summary>As consultas de que o código sai. Por padrão, na primeira coluna da primeira, em pedaços e na ordem.</summary>
    public abstract IReadOnlyList<RoutineQuery> Sources(RoutineTarget target, RoutineHead head);

    public virtual IReadOnlyList<RoutineParameterInfo> ReadParameters(RoutineHead head, IReadOnlyList<IReadOnlyList<string?>> rows)
        => Numbered(rows.Select(row => (Blank(row[0]), Blank(row[1]), row[2]!, Blank(row[3]))));

    /// <summary>A resposta, a partir das linhas de <see cref="Sources"/>, uma lista por consulta.</summary>
    public virtual RoutineInfo Build(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, IReadOnlyList<IReadOnlyList<IReadOnlyList<string?>>> sources)
        => Info(target, head, parameters, sources.Count == 0 ? null : string.Concat(sources[0].Select(row => row[0])));

    /// <summary>O código em branco é nulo, com o motivo: há banco que responde com um texto vazio à conta que não pode lê-lo.</summary>
    protected static RoutineInfo Info(RoutineTarget target, RoutineHead head, IReadOnlyList<RoutineParameterInfo> parameters, string? definition)
    {
        var missing = string.IsNullOrWhiteSpace(definition);

        return new RoutineInfo(target.Name, target.Kind, head.Identifier, head.Signature, head.Language, head.Returns, head.Comment, missing ? null : definition, missing ? head.Missing ?? RoutineDefinitionMissing.NotStored : null, parameters);
    }

    /// <summary>A posição conta a partir de 1, em separado nos parâmetros e nas colunas do retorno: há banco que põe as do retorno antes, e banco que recomeça a conta.</summary>
    protected static IReadOnlyList<RoutineParameterInfo> Numbered(IEnumerable<(string? Name, string? Type, string Mode, string? DefaultValue)> parameters)
    {
        var declared = 0;
        var returned = 0;

        return [.. parameters.Select(parameter => new RoutineParameterInfo(parameter.Mode == RoutineParameterMode.Return ? ++returned : ++declared, parameter.Name, parameter.Type, parameter.Mode, parameter.DefaultValue))];
    }

    protected static string? Blank(string? text)
        => string.IsNullOrWhiteSpace(text) ? null : text;
}
