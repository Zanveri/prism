using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Models;
using ILogger = Serilog.ILogger;

namespace Prism.Infrastructure.Databases.Clients;

internal sealed class MySqlClient(ILogger logger) : IDatabaseClient
{
    public EDatabaseEngine Engine => EDatabaseEngine.MySql;

    public Task<Result<IDatabaseConnection, DatabaseFailure>> OpenAsync(ConnectionSettings settings, CancellationToken cancellationToken)
        => new MySqlDatabaseConnection(settings, logger).OpenAsync(cancellationToken);
}
