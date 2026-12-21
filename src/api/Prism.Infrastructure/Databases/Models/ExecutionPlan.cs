namespace Prism.Infrastructure.Databases.Models;

/// <summary>Opções do EXPLAIN (no PostgreSQL: ANALYZE, VERBOSE, COSTS, SETTINGS, BUFFERS, WAL e TIMING; no MySQL: ANALYZE).</summary>
public sealed record ExplainOptions(
    bool Analyze = false,
    bool Verbose = false,
    bool Costs = true,
    bool Settings = false,
    bool Buffers = false,
    bool Wal = false,
    bool Timing = false);

/// <summary>Um par nome/valor exibido no inspetor de detalhes de um nó do plano de execução.</summary>
public sealed record ExecutionPlanProperty(string Name, string Value);

/// <summary>Dica de otimização derivada automaticamente das métricas do plano de execução.</summary>
public sealed record ExecutionPlanInsight(string Code, string Severity, string Title, string Detail, string? NodeId = null);

/// <summary>Um nó na árvore do plano de execução, normalizado para PostgreSQL, MySQL/MariaDB e SQLite.</summary>
public sealed record ExecutionPlanNode(
    string Id,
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
    IReadOnlyList<ExecutionPlanProperty> Details,
    IReadOnlyList<ExecutionPlanNode> Children);

/// <summary>Métricas agregadas do plano de execução para a barra de resumo.</summary>
public sealed record ExecutionPlanSummary(
    double? PlanningTimeMs,
    double? ExecutionTimeMs,
    double? TotalCost,
    long? PlanRows,
    long? ActualRows,
    long? SharedHitBlocks,
    long? SharedReadBlocks,
    long? TempReadBlocks,
    long? TempWrittenBlocks);

/// <summary>Resultado normalizado de um plano de execução (`EXPLAIN`).</summary>
public sealed record ExecutionPlanResult(
    EDatabaseEngine Engine,
    string Format,
    string ExecutedSql,
    long ElapsedMs,
    ExecutionPlanSummary Summary,
    IReadOnlyList<ExecutionPlanNode> Nodes,
    IReadOnlyList<ExecutionPlanInsight> Insights,
    string RawPlan);
