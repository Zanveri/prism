using Prism.Core.Extensions;
using System.Resources;
using FluentValidation;
using FluentValidation.Results;
using Prism.Application.Common.Environments;
using Prism.Application.Common.Protections;
using Prism.Application.Common.Texts;
using Prism.Application.Connections.Models;

namespace Prism.Application.Connections.Features.CreateConnection;

public sealed class CreateConnectionValidator : AbstractValidator<CreateConnectionCommand>
{
    /// <summary>Os textos, no idioma do pedido: <c>CreateConnectionValidator.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(CreateConnectionValidator));

    public CreateConnectionValidator()
    {
        // RN-CONN-010. Os mesmos campos e limites do `UpdateConnectionValidator`, do teste e da importação (RN-TRANSF-014), pelas regras do `ConnectionRules`;
        // a pasta que não existe é 404 da gravação, e não regra daqui. Os textos são medidos depois de normalizados, que é o que o domínio grava, com os tetos
        // e sem caractere de controle nem de direção do texto. As regras aceitam nulo (um corpo sem o campo chega vazio, e o `null` explícito o MVC já recusa).
        RuleFor(request => request.Name).MustPass(ConnectionRules.NameRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Engine).IsInEnum().WithMessage(_ => Texts.Get("EngineRequired")).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Host).Custom((host, context) =>
        {
            if (ConnectionRules.HostRefusal(host, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.Host), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Port).Custom((port, context) =>
        {
            if (ConnectionRules.PortRefusal(port, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.Port), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Database).Custom((database, context) =>
        {
            if (ConnectionRules.DatabaseRefusal(database, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.Database), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        // RN-CONN-010 e RN-TRANSF-015: no formulário o usuário e a senha são obrigatórios (exceto em bancos de arquivo local como o SQLite).
        RuleFor(request => request.UserName).Custom((userName, context) =>
        {
            if (ConnectionRules.UserNameRefusal(userName, required: !ConnectionRules.IsFileBased(context.InstanceToValidate.Engine)) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.UserName), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        // Na criação a senha é obrigatória nos bancos em rede (opcional no SQLite), e não é aparada: espaço nas pontas faz parte dela. Só o teto (1.024, contada como veio).
        RuleFor(request => request.Password).Custom((password, context) =>
        {
            var refusal = !ConnectionRules.IsFileBased(context.InstanceToValidate.Engine) && string.IsNullOrEmpty(password)
                ? Texts.Get("PasswordRequired")
                : ConnectionRules.PasswordRefusal(password);
            if (refusal is not null)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.Password), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.EnvironmentName).MustBeAnEnvironmentName().WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.EnvironmentColor).MustBeAnEnvironmentColor().WithErrorCode("CONNECTION_INVALID");

        // RN-PROT-001 e RN-VERIF-001: as regras do `UpdateConnectionValidator`, no mesmo código. A consulta de verificação é uma leitura só no banco
        // escolhido (RN-PROT-005), com o motivo da recusa no campo.
        RuleFor(request => request.ConfirmCommands).MustBeAConfirmation().WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.VerificationInterval).Must(ConnectionRules.VerificationIntervalIsValid).WithMessage(_ => VerificationIntervalMessage).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.VerificationQuery).Custom((query, context) =>
        {
            if (ConnectionRules.VerificationQueryRefusal(query, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.VerificationQuery), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        RuleFor(request => request.Ssh).MustPass(ConnectionRules.SshRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Ssl).Custom((ssl, context) =>
        {
            var request = context.InstanceToValidate;
            if (ConnectionRules.SslRefusal(ssl, request.Engine, request.Host, request.Database, request.Ssh is not null || request.Proxy is not null) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(CreateConnectionCommand.Ssl), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Proxy).MustPass(ConnectionRules.ProxyRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.ConnectTimeoutSeconds).Must(ConnectionRules.ConnectTimeoutIsValid).WithMessage(_ => ConnectionRules.ConnectTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.CommandTimeoutSeconds).Must(ConnectionRules.CommandTimeoutIsValid).WithMessage(_ => ConnectionRules.CommandTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
    }

    /// <summary>RN-VERIF-001: a mensagem do intervalo fora da faixa, a mesma na criação, na alteração, no teste e na importação (`ConnectionRules`).</summary>
    internal static string VerificationIntervalMessage => ConnectionRules.VerificationIntervalMessage;
}
