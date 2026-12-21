using Prism.Core.Extensions;
using System.Resources;
using FluentValidation;
using FluentValidation.Results;
using Prism.Application.Common.Environments;
using Prism.Application.Common.Protections;
using Prism.Application.Common.Texts;
using Prism.Application.Connections.Features.CreateConnection;
using Prism.Application.Connections.Models;

namespace Prism.Application.Connections.Features.UpdateConnection;

public sealed class UpdateConnectionValidator : AbstractValidator<UpdateConnectionCommand>
{
    /// <summary>Os textos, no idioma do pedido: <c>UpdateConnectionValidator.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(UpdateConnectionValidator));

    public UpdateConnectionValidator()
    {
        // RN-CONN-010: os mesmos campos e limites do `CreateConnectionValidator` (as regras do `ConnectionRules`). O ID e a pasta que não existem são 404 do
        // handler e da gravação, e não regra daqui.
        RuleFor(request => request.Name).MustPass(ConnectionRules.NameRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Engine).IsInEnum().WithMessage(_ => Texts.Get("EngineRequired")).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Host).Custom((host, context) =>
        {
            if (ConnectionRules.HostRefusal(host, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(UpdateConnectionCommand.Host), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Port).Custom((port, context) =>
        {
            if (ConnectionRules.PortRefusal(port, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(UpdateConnectionCommand.Port), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Database).Custom((database, context) =>
        {
            if (ConnectionRules.DatabaseRefusal(database, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(UpdateConnectionCommand.Database), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        // RN-TRANSF-015: o usuário vazio passa aqui só para chegar à gravação, que o aceita na conexão gravada já sem usuário (o "Renomear" e o "Mover" de
        // uma conexão importada sem ele mandam o que ela tem) e o recusa, com a mesma frase no campo, na que tem um. O que vem preenchido segue as regras de sempre.
        RuleFor(request => request.UserName).MustPass(userName => ConnectionRules.UserNameRefusal(userName, required: false)).WithErrorCode("CONNECTION_INVALID");

        // RN-CONN-004: nula mantém a senha gravada. Enviada, é uma senha nova e tem de ter conteúdo nos bancos em rede (no SQLite, vazio remove/omite a senha opcional).
        RuleFor(request => request.Password).Custom((password, context) =>
        {
            var refusal = !ConnectionRules.IsFileBased(context.InstanceToValidate.Engine) && password is { Length: 0 }
                ? Texts.Get("NewPasswordRequired")
                : ConnectionRules.PasswordRefusal(password);
            if (refusal is not null)
                context.AddFailure(new ValidationFailure(nameof(UpdateConnectionCommand.Password), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.EnvironmentName).MustBeAnEnvironmentName().WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.EnvironmentColor).MustBeAnEnvironmentColor().WithErrorCode("CONNECTION_INVALID");

        // RN-PROT-001 e RN-VERIF-001: as regras do `CreateConnectionValidator`. A senha do usuário (RN-PROT-003) não é regra daqui: quem diz se ela é
        // pedida, e a confere, é a gravação.
        RuleFor(request => request.ConfirmCommands).MustBeAConfirmation().WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.VerificationInterval).Must(ConnectionRules.VerificationIntervalIsValid).WithMessage(_ => CreateConnectionValidator.VerificationIntervalMessage).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.VerificationQuery).Custom((query, context) =>
        {
            if (ConnectionRules.VerificationQueryRefusal(query, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(UpdateConnectionCommand.VerificationQuery), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        RuleFor(request => request.Ssh).MustPass(ConnectionRules.SshRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Ssl).MustPass(ConnectionRules.SslRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Proxy).MustPass(ConnectionRules.ProxyRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.ConnectTimeoutSeconds).Must(ConnectionRules.ConnectTimeoutIsValid).WithMessage(_ => ConnectionRules.ConnectTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.CommandTimeoutSeconds).Must(ConnectionRules.CommandTimeoutIsValid).WithMessage(_ => ConnectionRules.CommandTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
    }
}
