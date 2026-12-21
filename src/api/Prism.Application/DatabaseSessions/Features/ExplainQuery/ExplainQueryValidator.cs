using FluentValidation;
using FluentValidation.Results;
using Prism.Application.DatabaseSessions.Features.ExecuteQuery;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Clients;
using System.Resources;

namespace Prism.Application.DatabaseSessions.Features.ExplainQuery;

public sealed class ExplainQueryValidator : AbstractValidator<ExplainQueryCommand>
{
    private static readonly ResourceManager ExecuteTexts = new(typeof(ExecuteQueryValidator));

    public ExplainQueryValidator()
    {
        RuleFor(request => request.Sql)
            .Must((request, sql) => !string.IsNullOrWhiteSpace(sql) || !string.IsNullOrWhiteSpace(request.RawPlan))
            .WithMessage(_ => ExecuteTexts.Get("SqlRequired"))
            .WithErrorCode("QUERY_INVALID");

        RuleFor(request => request.Params).Custom((parameters, context) =>
        {
            foreach (var (field, message) in QueryParameterRules.Refusals(parameters, "params"))
                context.AddFailure(new ValidationFailure(field, message) { ErrorCode = "QUERY_INVALID" });
        });
    }
}
