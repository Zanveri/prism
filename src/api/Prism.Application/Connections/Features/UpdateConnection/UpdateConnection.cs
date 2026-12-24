using CSharpFunctionalExtensions;
using Prism.Application.Common.Protections;
using Prism.Application.Common.Vault;
using Prism.Application.Connections.Domain;
using Prism.Application.Connections.Models;
using Prism.Application.Connections.Models.Dtos;
using Prism.Application.Connections.Queries;
using Prism.Application.Connections.Repositories;
using Prism.Application.Journal;
using Prism.Core.Api.Models.Dtos;
using Prism.Core.Mediator;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Databases.Services;
using Prism.Infrastructure.Journal.Models;
using Prism.Infrastructure.Journal.Services;
using Prism.Infrastructure.Vault.Models;
using Prism.Infrastructure.Vault.Services;

namespace Prism.Application.Connections.Features.UpdateConnection;

/// <summary>
/// O `PATCH` grava todos os campos: `FolderID` nulo move a conexão para a raiz, e quem não muda a pasta manda a que ela
/// já tem. A senha é a exceção (RN-CONN-004): `Password` ausente ou nula mantém a gravada, e enviada troca. Sem ela, host e porta não
/// podem mudar (422 `CONNECTION_INVALID`, decidido pelo repository dentro da gravação): a senha gravada só vai ao servidor para o qual foi gravada.
///
/// As proteções (RN-PROT-001 e 002) e a verificação (RN-VERIF-001) também são gravadas por inteiro, como o ambiente: o ausente volta ao padrão.
/// `UserPassword` é a senha do usuário do Prism, que só a mudança do somente leitura pede (RN-PROT-003: marcar, desmarcar, ou tirar a conexão de uma
/// pasta somente leitura); quem decide se ela é pedida é a gravação, contra o documento mais recente.
/// </summary>
public sealed record UpdateConnectionCommand : IRequest<Result<ConnectionDto, ApiErrorDto>>
{
    public Guid ID { get; init; }
    public Guid? FolderID { get; init; }
    public string Name { get; init; } = string.Empty;
    public EDatabaseEngine Engine { get; init; }
    public string Host { get; init; } = string.Empty;
    public int Port { get; init; }
    public string Database { get; init; } = string.Empty;
    public string UserName { get; init; } = string.Empty;
    public string? Password { get; init; }
    public string? EnvironmentName { get; init; }
    public string? EnvironmentColor { get; init; }

    /// <summary>RN-PROT-001: `none`, `irreversible` ou `all`; ausente, nulo ou vazio é `none`.</summary>
    public string? ConfirmCommands { get; init; }

    /// <summary>RN-PROT-002: ausente é falso.</summary>
    public bool ReadOnly { get; init; }

    /// <summary>RN-VERIF-001: ausente ou nulo, ligada, a cada 30 segundos, com a consulta do banco.</summary>
    public bool? VerificationEnabled { get; init; }
    public int? VerificationInterval { get; init; }
    public string? VerificationQuery { get; init; }

    public bool? UseInternalDescriptions { get; init; }
    public ConnectionSshInputDto? Ssh { get; init; }
    public ConnectionSslSettings? Ssl { get; init; }
    public ConnectionProxyInputDto? Proxy { get; init; }
    public int? ConnectTimeoutSeconds { get; init; }
    public int? CommandTimeoutSeconds { get; init; }

    /// <summary>RN-PROT-003: a senha do usuário do Prism, e não a do banco.</summary>
    public string? UserPassword { get; init; }

    /// <summary>RN-LOG-001: o `ToString()` gerado de um record imprime todas as propriedades, e esta pode ser a senha nova do banco (e o host e o usuário vão junto), e a do usuário.</summary>
    public override string ToString() => nameof(UpdateConnectionCommand);
}

internal sealed class UpdateConnectionHandler(IConnectionQueries connectionQueries, IConnectionRepository connectionRepository, TimeProvider timeProvider, IVaultService? vaultService = null, IJournalRecorder? journal = null, IUnsavedSecretsService? unsavedSecrets = null) : IRequestHandler<UpdateConnectionCommand, Result<ConnectionDto, ApiErrorDto>>
{
    public async Task<Result<ConnectionDto, ApiErrorDto>> Handle(UpdateConnectionCommand request, CancellationToken cancellationToken)
    {
        var startedAt = timeProvider.GetUtcNow();
        var read = await connectionQueries.GetRecordByID(request.ID, cancellationToken);
        if (read.IsFailure)
            return Result.Failure<ConnectionDto, ApiErrorDto>(VaultErrors.From(read.Error));

        if (read.Value is not { } record)
            return Result.Failure<ConnectionDto, ApiErrorDto>(ConnectionErrors.NotFound(request.ID));

        var previousReadOnly = record.ReadOnly == true;
        var previousConfirm = ProtectionRules.NormalizeConfirmation(record.ConfirmCommands);
        var previousFolderID = record.FolderID;

        // RN-REDE-001 (a RN-CONN-004 no túnel e no proxy): o segredo gravado não vai a outro servidor.
        if (!ConnectionRules.SshSecretStaysOnItsServer(request.Ssh, record.Ssh))
            return Result.Failure<ConnectionDto, ApiErrorDto>(ConnectionErrors.SshSecretRequiredForOtherServer());

        if (!ConnectionRules.ProxyPasswordStaysOnItsServer(request.Proxy, record.Proxy))
            return Result.Failure<ConnectionDto, ApiErrorDto>(ConnectionErrors.ProxyPasswordRequiredForOtherServer());

        if (ChangesWhatSslDependsOn(request, record) && ConnectionRules.SslRefusal(request.Ssl, request.Engine, request.Host, request.Database, request.Ssh is not null || request.Proxy is not null) is { } sslRefusal)
            return Result.Failure<ConnectionDto, ApiErrorDto>(ConnectionErrors.SslRefused(sslRefusal));

        var connection = ConnectionRecords.ToDomain(record);
        var safeguards = ConnectionSafeguards.From(
            request.ConfirmCommands,
            request.ReadOnly,
            request.VerificationEnabled,
            request.VerificationInterval,
            request.VerificationQuery,
            request.UseInternalDescriptions,
            ConnectionRules.NormalizeSsh(request.Ssh, record.Ssh),
            ConnectionRules.NormalizeSsl(request.Ssl),
            ConnectionRules.NormalizeProxy(request.Proxy, record.Proxy),
            request.ConnectTimeoutSeconds,
            request.CommandTimeoutSeconds);
        connection.Update(request.FolderID, request.Name, request.Engine, request.Host, request.Port, request.Database, request.UserName, request.Password, request.EnvironmentName, request.EnvironmentColor, safeguards, startedAt.UtcDateTime);

        var updated = await connectionRepository.Update(connection, request.Password, request.UserPassword, cancellationToken);
        var endedAt = timeProvider.GetUtcNow();
        var durationMs = Math.Max(0L, (long)(endedAt - startedAt).TotalMilliseconds);
        if (updated.IsFailure)
        {
            if (updated.Error.Type == "INVALID_PASSWORD")
            {
                var (errSnapshot, errProtections) = JournalSnapshots.FromRecord(vaultService, record);
                journal?.Record(
                    new JournalEntryStart(startedAt, EJournalKind.Security, "Senha errada numa conferência", EJournalLevel.Warning, "Senha errada ao mudar o somente leitura da conexão.", Connection: errSnapshot, Protections: errProtections),
                    new JournalEntryEnd(endedAt, durationMs, EJournalOutcome.Error, ErrorCode: "INVALID_PASSWORD"));
            }

            return Result.Failure<ConnectionDto, ApiErrorDto>(updated.Error);
        }

        var (snapshot, _) = JournalSnapshots.FromRecord(vaultService, ConnectionRecords.ToRecord(connection));
        // RN-REDE-002: sem "Salvar credenciais" o segredo digitado agora, ou o que estava gravado no mesmo servidor (quem desmarca não perde a conexão nesta execução), fica na
        // memória para conectar até o cofre fechar; o campo vazio não apaga o que já estava lá.
        unsavedSecrets?.Remember(record.ID, ConnectionRules.NormalizeSsh(request.Ssh, record.Ssh, forTest: true), ConnectionRules.NormalizeProxy(request.Proxy, record.Proxy, forTest: true));

        var (action, level, reason) = ClassifyChange(previousReadOnly, connection.ReadOnly, previousConfirm, ProtectionRules.NormalizeConfirmation(connection.ConfirmCommands), previousFolderID, connection.FolderID);
        journal?.Record(
            new JournalEntryStart(startedAt, EJournalKind.Connections, action, level, reason, Connection: snapshot, Protections: JournalSnapshots.ProtectionsText(updated.Value)),
            new JournalEntryEnd(endedAt, durationMs, EJournalOutcome.Ok));

        return Result.Success<ConnectionDto, ApiErrorDto>(connection.ToDto(updated.Value));
    }

    /// <summary>
    /// RN-REDE-009: o "Renomear" e o "Mover" mandam a conexão inteira, e a que foi gravada antes da regra não fica presa: a recusa dela vem ao
    /// conectar. O SSL só é conferido de novo quando muda ele ou algo de que ele depende.
    /// </summary>
    private static bool ChangesWhatSslDependsOn(UpdateConnectionCommand request, VaultConnectionRecord record)
        => request.Engine != record.Engine
            || ConnectionRules.NormalizeSsl(request.Ssl) != record.Ssl
            || request.Host.Trim() != record.Host
            || request.Database.Trim() != record.Database
            || (request.Ssh is not null || request.Proxy is not null) != (record.Ssh is not null || record.Proxy is not null);

    private static (string Action, EJournalLevel Level, string Reason) ClassifyChange(bool previousReadOnly, bool currentReadOnly, string? previousConfirm, string? currentConfirm, Guid? previousFolderID, Guid? currentFolderID)
    {
        if (previousReadOnly && !currentReadOnly)
            return ("Somente leitura desligado", EJournalLevel.High, "Somente leitura desligado na conexão.");

        if (!previousReadOnly && currentReadOnly)
            return ("Somente leitura ligado", EJournalLevel.Info, "Somente leitura ligado na conexão.");

        var previousRank = ConfirmationRank(previousConfirm);
        var currentRank = ConfirmationRank(currentConfirm);
        if (currentRank < previousRank)
            return ("Confirmação afrouxada", EJournalLevel.High, "Confirmação de comandos afrouxada na conexão.");

        if (currentRank > previousRank)
            return ("Confirmação ligada", EJournalLevel.Info, "Confirmação de comandos reforçada na conexão.");

        if (previousFolderID != currentFolderID)
            return ("Conexão movida", EJournalLevel.Info, "Conexão movida.");

        return ("Conexão editada", EJournalLevel.Info, "Conexão editada.");
    }

    private static int ConfirmationRank(string? confirm)
        => confirm switch
        {
            ProtectionRules.ConfirmAll => 2,
            ProtectionRules.ConfirmIrreversible => 1,
            _ => 0
        };
}
