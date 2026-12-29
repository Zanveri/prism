namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-REPL-001 a 004: as consultas dos replicates, sem parâmetro. As três primeiras são a resposta; as outras são um acréscimo, e o que o banco
/// recusar delas vem nulo.
/// </summary>
/// <param name="Status">Uma linha: se o banco da sessão tem log e se o servidor usa replicação (0 ou 1).</param>
/// <param name="Replicates">
/// Pelo nome: identificador, nome, estado, se é mestre, de quem é sombra, regra de conflito, segunda regra, rotina, tipo da frequência, dias, horas,
/// minutos, escopo, se grava a transação recusada, se grava a linha recusada, se dispara os gatilhos e se envia a linha inteira.
/// </param>
/// <param name="Participants">Da definição, que existe também com a replicação parada: nome do replicate, servidor, estado, modo, se aplica como o dono da tabela, banco, dono e tabela, pelo servidor.</param>
/// <param name="Servers">Os grupos: o nome, se é o deste servidor e se a replicação o tem no ar (0 ou 1). Parada, só vem o deste, pela definição, ou nenhum.</param>
/// <param name="Dates">Identificador do replicate, criação e alteração, como texto.</param>
/// <param name="Selects">Identificador do replicate, servidor e um pedaço do `SELECT` do participante, na ordem dos pedaços.</param>
/// <param name="Sets">Nome do replicate e nome do conjunto, pelo conjunto.</param>
internal sealed record ReplicationSql(string Status, string Replicates, string Participants, string Servers, string Dates, string Selects, string Sets);
