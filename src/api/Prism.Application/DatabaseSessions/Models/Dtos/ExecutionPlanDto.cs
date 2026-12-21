using Prism.Infrastructure.Databases.Models;

namespace Prism.Application.DatabaseSessions.Models.Dtos;

public sealed record ExecutionPlanPropertyDto(string Name, string Value);

public sealed record ExecutionPlanInsightDto(string Code, string Severity, string Title, string Detail, string? NodeID);

public sealed record ExecutionPlanNodeDto(
    string ID,
    string NodeType,
    string? Entity,
    double? StartupCost,
    double? TotalCost,
    long? PlanRows,
    long? ActualRows,
    long? ActualLoops,
    double? ActualStartupTimeMs,
    double? ActualTotalTimeMs,
    double? SelfTimeMs,
    string? Condition,
    IReadOnlyList<ExecutionPlanPropertyDto> Details,
    IReadOnlyList<ExecutionPlanNodeDto> Children);

public sealed record ExecutionPlanSummaryDto(
    double? PlanningTimeMs,
    double? ExecutionTimeMs,
    double? TotalCost,
    long? PlanRows,
    long? ActualRows,
    long? SharedHitBlocks,
    long? SharedReadBlocks,
    long? TempReadBlocks,
    long? TempWrittenBlocks);

public sealed record ExecutionPlanDto(
    EDatabaseEngine Engine,
    string Format,
    string ExecutedSql,
    long ElapsedMs,
    ExecutionPlanSummaryDto Summary,
    IReadOnlyList<ExecutionPlanNodeDto> Nodes,
    IReadOnlyList<ExecutionPlanInsightDto> Insights,
    string RawPlan);

internal static class ExecutionPlanMappings
{
    public static ExecutionPlanDto ToDto(this ExecutionPlanResult source)
        => new(
            source.Engine,
            source.Format,
            source.ExecutedSql,
            source.ElapsedMs,
            new ExecutionPlanSummaryDto(
                source.Summary.PlanningTimeMs,
                source.Summary.ExecutionTimeMs,
                source.Summary.TotalCost,
                source.Summary.PlanRows,
                source.Summary.ActualRows,
                source.Summary.SharedHitBlocks,
                source.Summary.SharedReadBlocks,
                source.Summary.TempReadBlocks,
                source.Summary.TempWrittenBlocks),
            [.. source.Nodes.Select(ToDto)],
            [.. source.Insights.Select(insight => new ExecutionPlanInsightDto(insight.Code, insight.Severity, insight.Title, insight.Detail, insight.NodeId))],
            source.RawPlan);

    private static ExecutionPlanNodeDto ToDto(this ExecutionPlanNode node)
        => new(
            node.Id,
            node.NodeType,
            node.Entity,
            node.StartupCost,
            node.TotalCost,
            node.PlanRows,
            node.ActualRows,
            node.ActualLoops,
            node.ActualStartupTimeMs,
            node.ActualTotalTimeMs,
            node.SelfTimeMs,
            node.Condition,
            [.. node.Details.Select(detail => new ExecutionPlanPropertyDto(detail.Name, detail.Value))],
            [.. node.Children.Select(ToDto)]);
}
