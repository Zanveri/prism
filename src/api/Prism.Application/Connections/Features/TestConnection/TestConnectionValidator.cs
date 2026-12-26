using Prism.Core.Extensions;
using System.Resources;
using FluentValidation;
using FluentValidation.Results;
using Prism.Application.Common.Texts;
using Prism.Application.Connections.Models;

namespace Prism.Application.Connections.Features.TestConnection;

public sealed class TestConnectionValidator : AbstractValidator<TestConnectionCommand>
{
    /// <summary>Os textos, no idioma do pedido: <c>TestConnectionValidator.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(TestConnectionValidator));

    public TestConnectionValidator()
    {
        // RN-CONN-010: os mesmos campos e limites do `CreateConnectionValidator` (as regras do `ConnectionRules`, com os tetos e sem caractere de controle nem
        // de direção do texto), menos o que só serve para gravar (nome, pasta, ambiente). O usuário em branco continua sendo recusado aqui (RN-TRANSF-016).
        RuleFor(request => request.Engine).IsInEnum().WithMessage(_ => Texts.Get("EngineRequired")).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Host).Custom((host, context) =>
        {
            if (ConnectionRules.HostRefusal(host, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.Host), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Port).Custom((port, context) =>
        {
            if (ConnectionRules.PortRefusal(port, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.Port), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Database).Custom((database, context) =>
        {
            if (ConnectionRules.DatabaseRefusal(database, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.Database), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.UserName).Custom((userName, context) =>
        {
            if (ConnectionRules.UserNameRefusal(userName, required: !ConnectionRules.IsFileBased(context.InstanceToValidate.Engine)) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.UserName), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        // RN-CONN-013: sem `id` não há senha guardada, e ela é obrigatória nos bancos em rede (opcional no SQLite). Com `id`, ausente usa a do cofre; enviada é a que a pessoa digitou e tem de ter conteúdo.
        RuleFor(request => request.Password)
            .Must((request, password) => ConnectionRules.IsFileBased(request.Engine) || (request.ID is null ? !string.IsNullOrEmpty(password) : password is null || password.Length > 0))
            .WithMessage(_ => Texts.Get("PasswordRequired"))
            .WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Password).MustPass(ConnectionRules.PasswordRefusal).WithErrorCode("CONNECTION_INVALID");

        // RN-CONN-013 e RN-VERIF-001: a consulta de verificação do formulário tem as regras da gravação, no banco escolhido, e a recusa vem antes de conectar.
        RuleFor(request => request.VerificationQuery).Custom((query, context) =>
        {
            if (ConnectionRules.VerificationQueryRefusal(query, context.InstanceToValidate.Engine) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.VerificationQuery), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });

        RuleFor(request => request.Ssh).MustPass(ConnectionRules.SshRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.Ssl).Custom((ssl, context) =>
        {
            var request = context.InstanceToValidate;
            if (ConnectionRules.SslRefusal(ssl, request.Engine, request.Host, request.Database, request.Ssh is not null || request.Proxy is not null) is { } refusal)
                context.AddFailure(new ValidationFailure(nameof(TestConnectionCommand.Ssl), refusal) { ErrorCode = "CONNECTION_INVALID" });
        });
        RuleFor(request => request.Proxy).MustPass(ConnectionRules.ProxyRefusal).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.ConnectTimeoutSeconds).Must(ConnectionRules.ConnectTimeoutIsValid).WithMessage(_ => ConnectionRules.ConnectTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
        RuleFor(request => request.CommandTimeoutSeconds).Must(ConnectionRules.CommandTimeoutIsValid).WithMessage(_ => ConnectionRules.CommandTimeoutMessage).WithErrorCode("CONNECTION_INVALID");
    }
}
