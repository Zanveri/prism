namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// Pela porta DRDA (<c>IBM.Data.Db2</c>), o Informix descreve subconsultas escalares sobre colunas <c>NOT NULL</c>
/// (como chaves primárias) como não anuláveis e envia o padrão binário interno de nulo do próprio tipo quando a
/// subconsulta não encontra linha: <c>-32768</c> (<c>SMALLINT</c>), <c>-2147483648</c> (<c>INTEGER</c>/<c>SERIAL</c>),
/// <c>-9223372036854775808</c> (<c>BIGINT</c>/<c>INT8</c>) e <c>NaN</c> (<c>SMALLFLOAT</c>/<c>FLOAT</c>).
///
/// No Informix, esses valores extremos são reservados exclusivamente para representar <c>NULL</c> e nunca podem ser
/// armazenados nos respectivos tipos numéricos (cujos limites válidos começam em <c>-(2^(n-1) - 1)</c>).
/// </summary>
internal static class InformixNullSentinels
{
    public static object Normalize(object value)
        => value switch
        {
            short.MinValue => DBNull.Value,
            int.MinValue => DBNull.Value,
            long.MinValue => DBNull.Value,
            float single when float.IsNaN(single) => DBNull.Value,
            double number when double.IsNaN(number) => DBNull.Value,
            _ => value
        };
}
