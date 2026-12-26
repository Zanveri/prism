using System.Data.Common;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// RN-REDE-009: a conexão não abre porque a proteção pedida na aba SSL não se cumpre (o certificado que não se lê, o servidor que não
/// cifra). É uma recusa com a frase para a tela, e não um defeito: por isso um <see cref="DbException"/>, como a recusa do banco.
/// </summary>
internal sealed class SslFailureException(string message) : DbException(message);
