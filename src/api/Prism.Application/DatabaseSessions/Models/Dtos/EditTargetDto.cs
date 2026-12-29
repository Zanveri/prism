using System.Text.Json.Serialization;

namespace Prism.Application.DatabaseSessions.Models.Dtos;

/// <summary>A resposta do `edit-target` (seção 22): o que se edita no resultado, sem o tipo de catálogo de cada coluna, que só a API usa.</summary>
public sealed record EditTargetDto(IReadOnlyList<EditTableDto> Tables, IReadOnlyList<EditColumnDto> Columns, bool RowOperations, bool OneAtATime, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Database = null);

/// <summary>Chave primária virtual escolhida pelo usuário para uma tabela sem chave real no resultado.</summary>
public sealed record VirtualTableKeyDto(int Table, IReadOnlyList<int> Columns);

/// <param name="Key">As colunas da chave, pela posição no resultado.</param>
/// <param name="Kind">RN-GRADE-020: `table`, `view`, `materializedView`, `foreign`, `other` ou `elsewhere`.</param>
/// <param name="KeyColumns">RN-GRADE-020: os nomes, na tabela, das colunas da chave da edição, ou da primeira candidata; vazia sem chave ou fora de uma tabela.</param>
/// <param name="VirtualKey">Verdadeiro quando a chave atual é uma chave primária virtual escolhida pelo usuário.</param>
/// <param name="VirtualKeyCandidates">As colunas desta tabela no resultado que podem compor uma chave primária virtual.</param>
/// <param name="Database">RN-EDIT-024: só no Informix, o banco que o comando escreveu na frente da tabela, já como se escreve num comando (`outro` ou `outro@servidor`); fora do JSON quando a tabela é do banco da sessão.</param>
public sealed record EditTableDto(
    string Schema,
    string Name,
    IReadOnlyList<int> Key,
    bool Editable,
    string? Reason,
    string Kind,
    IReadOnlyList<string> KeyColumns,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool VirtualKey = false,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<int>? VirtualKeyCandidates = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Database = null);

/// <param name="Table">A posição da tabela em `tables`; nulo na coluna calculada.</param>
public sealed record EditColumnDto(
    int? Table,
    string? BaseColumn,
    bool Editable,
    string? Reason,
    bool Nullable,
    string? Generated,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Comment = null);

/// <summary>A resposta do "Salvar": quantas alterações foram gravadas, e a transação da sessão depois dele (no Commit manual, ficaram pendentes nela).</summary>
public sealed record EditsAppliedDto(int Applied, TransactionDto? Transaction = null);

/// <summary>RN-EDIT-019 e 023: quantas linhas o comando do resultado devolve agora, que a pergunta da coluna inteira mostra e o "Salvar" leva em `rows`.</summary>
public sealed record WholeColumnCountDto(long Rows, TransactionDto? Transaction = null);
