namespace Prism.Infrastructure.Databases.Models;

/// <summary>
/// RN-REPL-001 e 002: os replicates da replicação (Enterprise Replication) do servidor do Informix, lidos do catálogo. Os códigos vêm como o
/// banco os guarda (`A`, `T`, `I`...); quem os escreve por extenso é a tela.
/// </summary>
/// <param name="Configured">Se o servidor usa replicação. Sem ela não há o que ler, e isso não é erro.</param>
/// <param name="DatabaseLogged">RN-REPL-004: se o banco da sessão tem log. Sem log ele não participa de replicação, e o servidor recusa a leitura a partir dele.</param>
/// <param name="Running">RN-REPL-001: se a replicação está no ar. Parada, o que se lê é a definição, e nada é enviado; nulo quando o banco não o diz a esta conta.</param>
/// <param name="Server">O grupo com que este servidor participa da replicação; nulo quando o banco não o diz a esta conta.</param>
/// <param name="Replicates">Os do servidor inteiro, pelo nome; os que o próprio Informix cria para si (`_ifx_`) não entram.</param>
public sealed record ReplicatesInfo(bool Configured, bool DatabaseLogged, bool? Running, string? Server, IReadOnlyList<ReplicateInfo> Replicates)
{
    public static readonly ReplicatesInfo NotConfigured = new(false, true, null, null, []);
}

/// <param name="State">Como o banco o escreve (`Active`, `Inactive`, `Suspend`...).</param>
/// <param name="ShadowOf">Num replicate sombra, o nome do que ele acompanha.</param>
/// <param name="ConflictRule">`A` sempre aplica, `T` pela data e hora, `I` ignora, `D` a exclusão vence, `S` pela rotina de <paramref name="StoredProcedure"/>.</param>
/// <param name="SecondaryConflictRule">A segunda regra, nos mesmos códigos.</param>
/// <param name="Scope">`T` a transação inteira, `R` linha a linha.</param>
/// <param name="Ats">Se a transação recusada fica gravada em arquivo.</param>
/// <param name="Ris">Se a linha recusada fica gravada em arquivo.</param>
/// <param name="CreatedAt">`aaaa-mm-dd hh:mm:ss`, no relógio do servidor; nulo quando o banco não o diz (RN-REPL-003), como <paramref name="ModifiedAt"/>.</param>
/// <param name="Sets">Os conjuntos de que ele faz parte; nulo quando o banco não os diz a esta conta, e vazio quando não está em nenhum.</param>
public sealed record ReplicateInfo(int ID, string Name, string? State, bool Master, string? ShadowOf, string? ConflictRule, string? SecondaryConflictRule, string? StoredProcedure, ReplicateFrequencyInfo Frequency, string? Scope, bool Ats, bool Ris, bool FireTriggers, bool FullRow, string? CreatedAt, string? ModifiedAt, IReadOnlyList<string>? Sets, IReadOnlyList<ReplicateParticipantInfo> Participants);

/// <summary>
/// De quanto em quanto tempo o replicate envia. Em `C` (na hora) não há números; em `I` são o intervalo; em `T`, a hora do dia; em `W`, o dia da
/// semana (1 é segunda-feira) e a hora; em `M`, o dia do mês e a hora.
/// </summary>
public sealed record ReplicateFrequencyInfo(string? Type, int? Days, int? Hours, int? Minutes);

/// <summary>Uma tabela de um servidor no replicate.</summary>
/// <param name="Mode">`P` envia e recebe, `R` só recebe, `S` só envia.</param>
/// <param name="AsTableOwner">Se o que chega é aplicado com a permissão do dono da tabela, e não com a do usuário `informix`.</param>
/// <param name="Select">O `SELECT` que diz as colunas e as linhas que ele replica; nulo quando o banco não o diz (RN-REPL-003).</param>
public sealed record ReplicateParticipantInfo(string Server, string? State, string? Mode, bool AsTableOwner, string? Database, string? Owner, string? Table, string? Select);
