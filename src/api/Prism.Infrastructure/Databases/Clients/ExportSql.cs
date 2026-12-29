using CSharpFunctionalExtensions;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Resources;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>RN-EXPORT-016: por que o comando da exportação é recusado antes de o trabalho começar, sem ir ao banco.</summary>
public enum EExportSqlRefusal
{
    /// <summary>422 `MULTIPLE_STATEMENTS_NOT_SUPPORTED`: o texto tem mais de um comando.</summary>
    MultipleStatements,

    /// <summary>422 `FILTER_INVALID`: o filtro do resultado não se junta ao comando com segurança (RN-GRADE-011).</summary>
    FilterInvalid,

    /// <summary>422 `EXPORT_SOURCE_NOT_READ`: o comando montado não é uma leitura pela regra do somente leitura (RN-PROT-005).</summary>
    NotRead
}

/// <summary>
/// RN-EXPORT-002 e 016: o comando que a exportação executa, montado e conferido antes do 202, pelo dialeto do banco da conexão e sem ir ao banco. É público,
/// como o `ReadOnlySql`, porque quem começa a exportação é a Application.
/// </summary>
public static class ExportSql
{
    /// <summary>Os textos, no idioma do pedido: <c>ExportSql.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(ExportSql));

    private static string SeveralStatementsMessage => Texts.Get(nameof(SeveralStatementsMessage));

    /// <summary>
    /// Os Registros e o resultado: o comando como foi executado, com o filtro do resultado junto como no `queries` (RN-GRADE-011). Mais de um comando,
    /// o filtro que não se junta e o comando montado que não é uma leitura são recusados, nessa ordem. `hasParameters` (RN-VAR-032): com `params`, o filtro não tem
    /// marcador de parâmetro (`FILTER_INVALID`, a mesma frase do `queries`), porque os marcadores e os valores ficam na ordem do comando.
    /// </summary>
    public static Result<string, ExportSqlRefusal> Query(string sql, string? filter, EDatabaseEngine engine, bool hasParameters = false)
    {
        var dialect = ReadOnlySql.DialectOf(engine);
        sql = SqlText.RewriteDoubleQuotedLiterals(sql, dialect);

        if (ReadOnlySql.HasSeveralStatements(sql, engine))
            return new ExportSqlRefusal(EExportSqlRefusal.MultipleStatements, SeveralStatementsMessage);

        var sent = sql;
        if (!string.IsNullOrWhiteSpace(filter))
        {
            if (hasParameters && QueryParameterRules.FilterHasMarker(filter, engine))
                return new ExportSqlRefusal(EExportSqlRefusal.FilterInvalid, QueryParameterRules.FilterMarker);

            var filtered = SqlFilter.Apply(sql, filter, dialect);
            if (filtered.IsFailure)
                return new ExportSqlRefusal(filtered.Error.Kind == EDatabaseFailure.FilterInvalid ? EExportSqlRefusal.FilterInvalid : EExportSqlRefusal.MultipleStatements, filtered.Error.Message);

            sent = filtered.Value.Sql;
        }

        // Na dúvida não é leitura: a coluna `update` sem aspas também não se exporta.
        return ReadOnlySql.ExportRefusal(sent, engine) is { } reason ? new ExportSqlRefusal(EExportSqlRefusal.NotRead, reason) : sent;
    }

    /// <summary>
    /// A tabela ou a visão pelo navegador: todas as linhas, só das colunas marcadas, na ordem dada, com os nomes escritos como cada banco os lê, os mesmos dos
    /// Registros (RN-TABELA-002): `SELECT "id", "cliente" FROM "estoque"."pedido"`, sem filtro nem ordem.
    /// </summary>
    public static string Table(string schema, string table, IEnumerable<string> columns, EDatabaseEngine engine)
    {
        var dialect = ReadOnlySql.DialectOf(engine);

        return $"SELECT {string.Join(", ", columns.Select(column => EditPlanner.Quote(column, dialect)))} FROM {EditPlanner.TableName(schema, table, dialect)}";
    }
}

/// <summary>A recusa do comando da exportação: o tipo e o motivo, que vai para o detalhe (no `NotRead`, o motivo da RN-PROT-005, "um DELETE não é leitura").</summary>
public sealed record ExportSqlRefusal(EExportSqlRefusal Kind, string Reason);
