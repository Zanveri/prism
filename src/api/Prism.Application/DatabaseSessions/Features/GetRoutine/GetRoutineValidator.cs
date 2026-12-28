using FluentValidation;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using System.Resources;

namespace Prism.Application.DatabaseSessions.Features.GetRoutine;

public sealed class GetRoutineValidator : AbstractValidator<GetRoutineCommand>
{
    /// <summary>Os textos, no idioma do pedido: <c>GetRoutineValidator.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(GetRoutineValidator));

    public GetRoutineValidator()
    {
        // RN-ROTINA-002: o tipo escolhe a consulta de catálogo. O valor é o da query string, e a comparação é exata.
        RuleFor(request => request.Kind).Must(kind => RoutineKind.All.Contains(kind)).WithMessage(_ => Texts.Get("RoutineKindInvalid")).WithErrorCode("ROUTINE_KIND_INVALID");
    }
}
