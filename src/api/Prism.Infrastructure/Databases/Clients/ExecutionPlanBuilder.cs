using CSharpFunctionalExtensions;
using Prism.Infrastructure.Databases.Models;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// Monta o comando <c>EXPLAIN</c> para cada banco suportado e normaliza a saída (JSON do PostgreSQL,
/// JSON/árvore do MySQL/MariaDB, <c>EXPLAIN QUERY PLAN</c> do SQLite ou texto) numa árvore uniforme
/// com métricas e dicas de otimização.
/// </summary>
public static partial class ExecutionPlanBuilder
{
    public static Result<(string Sql, string Format), DatabaseFailure> Build(EDatabaseEngine engine, string sql, ExplainOptions options)
    {
        var dialect = ReadOnlySql.DialectOf(engine);
        var statement = SqlText.Statement(sql, dialect).Trim();
        if (string.IsNullOrWhiteSpace(statement))
            return Result.Failure<(string, string), DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.QueryInvalid, "Informe um comando SQL para gerar o plano de execução."));

        return engine switch
        {
            EDatabaseEngine.PostgreSql => Result.Success<(string, string), DatabaseFailure>((BuildPostgres(statement, options), "json")),
            EDatabaseEngine.MySql or EDatabaseEngine.MariaDb => options.Analyze
                ? Result.Success<(string, string), DatabaseFailure>(($"EXPLAIN ANALYZE {statement}", "mysql-tree"))
                : Result.Success<(string, string), DatabaseFailure>(($"EXPLAIN FORMAT=JSON {statement}", "mysql-json")),
            EDatabaseEngine.Sqlite => Result.Success<(string, string), DatabaseFailure>(($"EXPLAIN QUERY PLAN {statement}", "sqlite")),
            EDatabaseEngine.Informix => Result.Success<(string, string), DatabaseFailure>((statement, "informix")),
            EDatabaseEngine.DuckDb => Result.Success<(string, string), DatabaseFailure>(($"EXPLAIN {statement}", "text")),
            EDatabaseEngine.ClickHouse => Result.Success<(string, string), DatabaseFailure>(($"EXPLAIN PLAN indexes = 1, actions = 1 {statement}", "text")),
            _ => Result.Failure<(string, string), DatabaseFailure>(new DatabaseFailure(EDatabaseFailure.ExecutionFailed, "Plano de execução (EXPLAIN) ainda não está disponível para este banco."))
        };
    }

    private static string BuildPostgres(string statement, ExplainOptions options)
    {
        var flags = new List<string>
        {
            "FORMAT JSON",
            options.Analyze ? "ANALYZE true" : "ANALYZE false",
            options.Verbose ? "VERBOSE true" : "VERBOSE false",
            options.Costs ? "COSTS true" : "COSTS false"
        };

        if (options.Settings)
            flags.Add("SETTINGS true");

        if (options.Buffers)
            flags.Add("BUFFERS true");

        if (options.Analyze)
        {
            if (options.Wal)
                flags.Add("WAL true");

            flags.Add(options.Timing ? "TIMING true" : "TIMING false");
        }

        return $"EXPLAIN ({string.Join(", ", flags)}) {statement}";
    }

    public static ExecutionPlanResult Parse(EDatabaseEngine engine, string format, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        return format switch
        {
            "json" => ParsePostgresJson(engine, executedSql, elapsedMs, rows),
            "mysql-json" => ParseMySqlJson(engine, executedSql, elapsedMs, rows),
            "mysql-tree" => ParseMySqlTree(engine, executedSql, elapsedMs, rows),
            "sqlite" => ParseSqlite(engine, executedSql, elapsedMs, rows),
            "informix" => ParseInformixExplain(string.Join('\n', rows.Select(row => row.FirstOrDefault() ?? string.Empty)), executedSql, elapsedMs),
            _ => ParseText(engine, format, executedSql, elapsedMs, rows)
        };
    }

    private static ExecutionPlanResult ParsePostgresJson(EDatabaseEngine engine, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var raw = string.Join('\n', rows.Select(row => row.FirstOrDefault() ?? string.Empty)).Trim();
        if (string.IsNullOrWhiteSpace(raw))
            return Empty(engine, "json", executedSql, elapsedMs, raw);

        try
        {
            using var document = JsonDocument.Parse(raw);
            var pretty = JsonSerializer.Serialize(document.RootElement, new JsonSerializerOptions { WriteIndented = true });
            var rootObj = document.RootElement.ValueKind == JsonValueKind.Array && document.RootElement.GetArrayLength() > 0
                ? document.RootElement[0]
                : document.RootElement;

            var planningTime = DoubleProp(rootObj, "Planning Time");
            var executionTime = DoubleProp(rootObj, "Execution Time");
            var counter = 0;
            var nodes = new List<ExecutionPlanNode>();
            if (rootObj.TryGetProperty("Plan", out var planElement) && planElement.ValueKind == JsonValueKind.Object)
                nodes.Add(ReadPostgresNode(planElement, ref counter));

            var summary = BuildSummary(nodes, planningTime, executionTime);
            var insights = AnalyzeInsights(summary, nodes);
            return new ExecutionPlanResult(engine, "json", executedSql, elapsedMs, summary, nodes, insights, pretty);
        }
        catch (JsonException)
        {
            return ParseText(engine, "text", executedSql, elapsedMs, rows);
        }
    }

    private static ExecutionPlanNode ReadPostgresNode(JsonElement element, ref int counter)
    {
        var id = $"n{++counter}";
        var nodeType = StringProp(element, "Node Type") ?? "Node";
        var indexName = StringProp(element, "Index Name");
        var relationName = StringProp(element, "Relation Name");
        var schema = StringProp(element, "Schema");
        var alias = StringProp(element, "Alias");
        var entity = !string.IsNullOrEmpty(indexName)
            ? indexName
            : !string.IsNullOrEmpty(relationName)
                ? (!string.IsNullOrEmpty(schema) ? $"{schema}.{relationName}" : relationName) + (!string.IsNullOrEmpty(alias) && !string.Equals(alias, relationName, StringComparison.Ordinal) ? $" ({alias})" : string.Empty)
                : StringProp(element, "CTE Name") ?? StringProp(element, "Subplan Name");

        var startupCost = DoubleProp(element, "Startup Cost");
        var totalCost = DoubleProp(element, "Total Cost");
        var planRows = LongProp(element, "Plan Rows");
        var actualRows = LongProp(element, "Actual Rows");
        var actualLoops = LongProp(element, "Actual Loops");
        var actualStartupTime = DoubleProp(element, "Actual Startup Time");
        var actualTotalTime = DoubleProp(element, "Actual Total Time");

        var condition = FirstNonEmpty(
            StringProp(element, "Index Cond"),
            StringProp(element, "Filter"),
            StringProp(element, "Hash Cond"),
            StringProp(element, "Merge Cond"),
            StringProp(element, "Join Filter"),
            StringProp(element, "Recheck Cond"),
            StringProp(element, "One-Time Filter"),
            StringProp(element, "TID Cond"));

        var children = new List<ExecutionPlanNode>();
        if (element.TryGetProperty("Plans", out var plans) && plans.ValueKind == JsonValueKind.Array)
        {
            foreach (var child in plans.EnumerateArray())
            {
                if (child.ValueKind == JsonValueKind.Object)
                    children.Add(ReadPostgresNode(child, ref counter));
            }
        }

        double? selfTime = null;
        if (actualTotalTime is { } total)
        {
            var loops = actualLoops is > 0 ? actualLoops.Value : 1;
            var inclusive = total * loops;
            var childrenInclusive = children.Sum(child => (child.ActualTotalTimeMs ?? 0) * (child.ActualLoops is > 0 ? child.ActualLoops.Value : 1));
            selfTime = Math.Max(0, Math.Round(inclusive - childrenInclusive, 3));
        }

        var details = new List<ExecutionPlanProperty>();
        foreach (var property in element.EnumerateObject())
        {
            if (property.Name is "Plans" or "Node Type")
                continue;

            var value = FormatJsonValue(property.Value);
            if (value is not null)
                details.Add(new ExecutionPlanProperty(property.Name.Replace(' ', '-'), value));
        }

        return new ExecutionPlanNode(
            id,
            nodeType,
            entity,
            startupCost,
            totalCost,
            planRows,
            actualRows,
            actualLoops,
            actualStartupTime,
            actualTotalTime,
            selfTime,
            condition,
            details,
            children);
    }

    private static ExecutionPlanResult ParseMySqlJson(EDatabaseEngine engine, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var raw = string.Join('\n', rows.Select(row => row.FirstOrDefault() ?? string.Empty)).Trim();
        if (string.IsNullOrWhiteSpace(raw))
            return Empty(engine, "mysql-json", executedSql, elapsedMs, raw);

        try
        {
            using var document = JsonDocument.Parse(raw);
            var pretty = JsonSerializer.Serialize(document.RootElement, new JsonSerializerOptions { WriteIndented = true });
            var counter = 0;
            var nodes = new List<ExecutionPlanNode>();
            if (document.RootElement.TryGetProperty("query_block", out var block) && block.ValueKind == JsonValueKind.Object)
                nodes.Add(ReadMySqlBlock(block, ref counter));

            var summary = BuildSummary(nodes, null, null);
            var insights = AnalyzeInsights(summary, nodes);
            return new ExecutionPlanResult(engine, "json", executedSql, elapsedMs, summary, nodes, insights, pretty);
        }
        catch (JsonException)
        {
            return ParseText(engine, "text", executedSql, elapsedMs, rows);
        }
    }

    private static ExecutionPlanNode ReadMySqlBlock(JsonElement block, ref int counter)
    {
        var id = $"n{++counter}";
        var queryCost = block.TryGetProperty("cost_info", out var costInfo) && costInfo.ValueKind == JsonValueKind.Object
            ? DoubleProp(costInfo, "query_cost")
            : null;
        var children = new List<ExecutionPlanNode>();

        if (block.TryGetProperty("ordering_operation", out var ordering) && ordering.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlWrapper("Sort (ORDER BY)", ordering, ref counter));
        else if (block.TryGetProperty("grouping_operation", out var grouping) && grouping.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlWrapper("Group (GROUP BY)", grouping, ref counter));
        else if (block.TryGetProperty("duplicates_removal", out var distinct) && distinct.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlWrapper("Distinct", distinct, ref counter));
        else
            AppendMySqlChildren(block, children, ref counter);

        var details = new List<ExecutionPlanProperty>();
        if (block.TryGetProperty("select_id", out var selectId))
            details.Add(new ExecutionPlanProperty("Select-ID", FormatJsonValue(selectId) ?? string.Empty));
        if (queryCost is not null)
            details.Add(new ExecutionPlanProperty("Query-Cost", queryCost.Value.ToString("0.##", CultureInfo.InvariantCulture)));

        return new ExecutionPlanNode(id, "Query Block", null, null, queryCost, null, null, null, null, null, null, null, details, children);
    }

    private static ExecutionPlanNode ReadMySqlWrapper(string label, JsonElement element, ref int counter)
    {
        var id = $"n{++counter}";
        var children = new List<ExecutionPlanNode>();
        var details = new List<ExecutionPlanProperty>();
        var usingFilesort = BoolProp(element, "using_filesort");
        var usingTemp = BoolProp(element, "using_temporary_table");
        if (usingFilesort == true)
            details.Add(new ExecutionPlanProperty("Using-Filesort", "true"));
        if (usingTemp == true)
            details.Add(new ExecutionPlanProperty("Using-Temporary-Table", "true"));

        if (element.TryGetProperty("grouping_operation", out var grouping) && grouping.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlWrapper("Group (GROUP BY)", grouping, ref counter));
        else if (element.TryGetProperty("buffer_result", out var buffer) && buffer.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlWrapper("Buffer Result", buffer, ref counter));
        else
            AppendMySqlChildren(element, children, ref counter);

        var cost = element.TryGetProperty("cost_info", out var costInfo) && costInfo.ValueKind == JsonValueKind.Object
            ? DoubleProp(costInfo, "sort_cost") ?? DoubleProp(costInfo, "query_cost")
            : null;
        if (cost is not null)
            details.Add(new ExecutionPlanProperty("Cost", cost.Value.ToString("0.##", CultureInfo.InvariantCulture)));

        return new ExecutionPlanNode(id, label, null, null, cost, null, null, null, null, null, null, null, details, children);
    }

    private static void AppendMySqlChildren(JsonElement parent, List<ExecutionPlanNode> children, ref int counter)
    {
        if (parent.TryGetProperty("table", out var table) && table.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlTable(table, ref counter));

        if (parent.TryGetProperty("nested_loop", out var loop) && loop.ValueKind == JsonValueKind.Array)
        {
            foreach (var entry in loop.EnumerateArray())
            {
                if (entry.ValueKind == JsonValueKind.Object && entry.TryGetProperty("table", out var loopTable) && loopTable.ValueKind == JsonValueKind.Object)
                    children.Add(ReadMySqlTable(loopTable, ref counter));
            }
        }

        if (parent.TryGetProperty("union_result", out var union) && union.ValueKind == JsonValueKind.Object && union.TryGetProperty("query_specifications", out var specs) && specs.ValueKind == JsonValueKind.Array)
        {
            foreach (var spec in specs.EnumerateArray())
            {
                if (spec.ValueKind == JsonValueKind.Object && spec.TryGetProperty("query_block", out var sub) && sub.ValueKind == JsonValueKind.Object)
                    children.Add(ReadMySqlBlock(sub, ref counter));
            }
        }
    }

    private static ExecutionPlanNode ReadMySqlTable(JsonElement table, ref int counter)
    {
        var id = $"n{++counter}";
        var accessType = StringProp(table, "access_type") ?? "scan";
        var nodeType = accessType.ToUpperInvariant() switch
        {
            "ALL" => "Full Table Scan (ALL)",
            "INDEX" => "Full Index Scan (index)",
            "RANGE" => "Index Range Scan (range)",
            "REF" => "Index Lookup (ref)",
            "EQ_REF" => "Unique Index Lookup (eq_ref)",
            "CONST" => "Constant Lookup (const)",
            _ => $"Access ({accessType})"
        };
        var tableName = StringProp(table, "table_name");
        var key = StringProp(table, "key");
        var entity = !string.IsNullOrEmpty(key) && !string.IsNullOrEmpty(tableName)
            ? $"{tableName} [{key}]"
            : tableName ?? key;

        double? totalCost = null;
        if (table.TryGetProperty("cost_info", out var costInfo) && costInfo.ValueKind == JsonValueKind.Object)
        {
            var readCost = DoubleProp(costInfo, "read_cost") ?? 0;
            var evalCost = DoubleProp(costInfo, "eval_cost") ?? 0;
            totalCost = DoubleProp(costInfo, "prefix_cost") ?? (readCost + evalCost > 0 ? Math.Round(readCost + evalCost, 2) : null);
        }

        var planRows = LongProp(table, "rows_examined_per_scan") ?? LongProp(table, "rows_produced_per_join");
        var condition = StringProp(table, "attached_condition");
        var details = new List<ExecutionPlanProperty>();
        foreach (var property in table.EnumerateObject())
        {
            if (property.Name == "materialized_from_subquery")
                continue;

            var value = FormatJsonValue(property.Value);
            if (value is not null)
                details.Add(new ExecutionPlanProperty(property.Name.Replace('_', '-'), value));
        }

        var children = new List<ExecutionPlanNode>();
        if (table.TryGetProperty("materialized_from_subquery", out var mat) && mat.ValueKind == JsonValueKind.Object && mat.TryGetProperty("query_block", out var sub) && sub.ValueKind == JsonValueKind.Object)
            children.Add(ReadMySqlBlock(sub, ref counter));

        return new ExecutionPlanNode(id, nodeType, entity, null, totalCost, planRows, null, null, null, null, null, condition, details, children);
    }

    private static ExecutionPlanResult ParseMySqlTree(EDatabaseEngine engine, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var raw = string.Join('\n', rows.Select(row => row.FirstOrDefault() ?? string.Empty)).TrimEnd();
        if (string.IsNullOrWhiteSpace(raw))
            return Empty(engine, "tree", executedSql, elapsedMs, raw);

        var lines = raw.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        var counter = 0;
        var roots = new List<(int Indent, ExecutionPlanNode Node, List<ExecutionPlanNode> Children)>();
        var stack = new Stack<(int Indent, ExecutionPlanNode Node, List<ExecutionPlanNode> Children)>();

        foreach (var line in lines)
        {
            var indent = line.TakeWhile(char.IsWhiteSpace).Count();
            var trimmed = line.Trim();
            if (trimmed.StartsWith("->", StringComparison.Ordinal))
                trimmed = trimmed[2..].Trim();

            var costMatch = MySqlCostRegex().Match(trimmed);
            var actualMatch = MySqlActualRegex().Match(trimmed);
            var label = MySqlParenTailRegex().Replace(trimmed, string.Empty).Trim();

            var totalCost = costMatch.Success ? ParseDouble(costMatch.Groups["cost"].Value) : null;
            var planRows = costMatch.Success ? ParseLong(costMatch.Groups["rows"].Value) : null;
            var actualStart = actualMatch.Success ? ParseDouble(actualMatch.Groups["start"].Value) : null;
            var actualEnd = actualMatch.Success ? ParseDouble(actualMatch.Groups["end"].Value) : null;
            var actualRows = actualMatch.Success ? ParseLong(actualMatch.Groups["rows"].Value) : null;
            var actualLoops = actualMatch.Success ? ParseLong(actualMatch.Groups["loops"].Value) : null;

            var details = new List<ExecutionPlanProperty> { new("Expression", trimmed) };
            var childList = new List<ExecutionPlanNode>();
            var node = new ExecutionPlanNode($"n{++counter}", label, null, null, totalCost, planRows, actualRows, actualLoops, actualStart, actualEnd, null, null, details, childList);

            while (stack.Count > 0 && stack.Peek().Indent >= indent)
                stack.Pop();

            if (stack.Count == 0)
                roots.Add((indent, node, childList));
            else
                stack.Peek().Children.Add(node);

            stack.Push((indent, node, childList));
        }

        var nodes = roots.Select(r => r.Node).ToList();
        var summary = BuildSummary(nodes, null, nodes.FirstOrDefault()?.ActualTotalTimeMs);
        var insights = AnalyzeInsights(summary, nodes);
        return new ExecutionPlanResult(engine, "tree", executedSql, elapsedMs, summary, nodes, insights, raw);
    }

    private static ExecutionPlanResult ParseSqlite(EDatabaseEngine engine, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var rawLines = new List<string>();
        var childrenByParent = new Dictionary<string, List<ExecutionPlanNode>>();
        var nodeById = new Dictionary<string, (string Parent, ExecutionPlanNode Node)>();
        var order = new List<string>();

        foreach (var row in rows)
        {
            var id = row.Count > 0 ? row[0] ?? string.Empty : string.Empty;
            var parent = row.Count > 1 ? row[1] ?? "0" : "0";
            var detail = row.Count > 3 ? row[3] ?? string.Empty : (row.LastOrDefault() ?? string.Empty);
            rawLines.Add($"{id} | {parent} | {detail}");

            var (nodeType, entity, condition) = ClassifySqliteDetail(detail);
            var childList = new List<ExecutionPlanNode>();
            childrenByParent[id] = childList;
            var node = new ExecutionPlanNode(
                $"sq-{id}",
                nodeType,
                entity,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                condition,
                [new ExecutionPlanProperty("Detail", detail), new ExecutionPlanProperty("Node-ID", id), new ExecutionPlanProperty("Parent-ID", parent)],
                childList);

            nodeById[id] = (parent, node);
            order.Add(id);
        }

        var roots = new List<ExecutionPlanNode>();
        foreach (var id in order)
        {
            var (parent, node) = nodeById[id];
            if (childrenByParent.TryGetValue(parent, out var parentChildren) && parent != id)
                parentChildren.Add(node);
            else
                roots.Add(node);
        }

        var summary = BuildSummary(roots, null, null);
        var insights = AnalyzeInsights(summary, roots);
        return new ExecutionPlanResult(engine, "sqlite", executedSql, elapsedMs, summary, roots, insights, string.Join('\n', rawLines));
    }

    private static (string NodeType, string? Entity, string? Condition) ClassifySqliteDetail(string detail)
    {
        var trimmed = detail.Trim();
        if (trimmed.StartsWith("SCAN ", StringComparison.OrdinalIgnoreCase))
        {
            var rest = trimmed[5..].Trim();
            var space = rest.IndexOf(' ');
            var table = space > 0 ? rest[..space] : rest;
            var cond = space > 0 ? rest[(space + 1)..].Trim() : null;
            return ("SCAN", table, cond);
        }

        if (trimmed.StartsWith("SEARCH ", StringComparison.OrdinalIgnoreCase))
        {
            var rest = trimmed[7..].Trim();
            var space = rest.IndexOf(' ');
            var table = space > 0 ? rest[..space] : rest;
            var cond = space > 0 ? rest[(space + 1)..].Trim() : null;
            return ("SEARCH", table, cond);
        }

        if (trimmed.Contains("TEMP B-TREE", StringComparison.OrdinalIgnoreCase))
            return ("TEMP B-TREE", null, trimmed);

        return (trimmed, null, null);
    }

    private static ExecutionPlanResult ParseText(EDatabaseEngine engine, string format, string executedSql, long elapsedMs, IReadOnlyList<IReadOnlyList<string?>> rows)
    {
        var lines = rows.Select(row => string.Join(" | ", row.Select(cell => cell ?? string.Empty))).ToList();
        var raw = string.Join('\n', lines);
        var nodes = lines
            .Where(line => !string.IsNullOrWhiteSpace(line))
            .Select((line, index) => new ExecutionPlanNode($"t{index + 1}", line.Trim(), null, null, null, null, null, null, null, null, null, null, [new ExecutionPlanProperty("Line", line)], []))
            .ToList();
        var summary = BuildSummary(nodes, null, null);
        return new ExecutionPlanResult(engine, format, executedSql, elapsedMs, summary, nodes, [], raw);
    }

    private static ExecutionPlanResult Empty(EDatabaseEngine engine, string format, string executedSql, long elapsedMs, string raw)
        => new(engine, format, executedSql, elapsedMs, new ExecutionPlanSummary(null, null, null, null, null, null, null, null, null), [], [], raw);

    private static ExecutionPlanSummary BuildSummary(IReadOnlyList<ExecutionPlanNode> roots, double? planningTime, double? executionTime)
    {
        var root = roots.FirstOrDefault();
        long? hit = null;
        long? read = null;
        long? tempRead = null;
        long? tempWritten = null;

        void Walk(ExecutionPlanNode node)
        {
            foreach (var detail in node.Details)
            {
                if (!long.TryParse(detail.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var numeric))
                    continue;

                if (detail.Name.Equals("Shared-Hit-Blocks", StringComparison.OrdinalIgnoreCase))
                    hit = (hit ?? 0) + numeric;
                else if (detail.Name.Equals("Shared-Read-Blocks", StringComparison.OrdinalIgnoreCase))
                    read = (read ?? 0) + numeric;
                else if (detail.Name.Equals("Temp-Read-Blocks", StringComparison.OrdinalIgnoreCase))
                    tempRead = (tempRead ?? 0) + numeric;
                else if (detail.Name.Equals("Temp-Written-Blocks", StringComparison.OrdinalIgnoreCase))
                    tempWritten = (tempWritten ?? 0) + numeric;
            }

            foreach (var child in node.Children)
                Walk(child);
        }

        foreach (var node in roots)
            Walk(node);

        return new ExecutionPlanSummary(
            planningTime,
            executionTime ?? root?.ActualTotalTimeMs,
            root?.TotalCost,
            root?.PlanRows,
            root?.ActualRows,
            hit,
            read,
            tempRead,
            tempWritten);
    }

    private static IReadOnlyList<ExecutionPlanInsight> AnalyzeInsights(ExecutionPlanSummary summary, IReadOnlyList<ExecutionPlanNode> roots)
    {
        var insights = new List<ExecutionPlanInsight>();

        void Walk(ExecutionPlanNode node)
        {
            var isSeqScan = node.NodeType.Equals("Seq Scan", StringComparison.OrdinalIgnoreCase)
                || node.NodeType.Equals("Sequential Scan", StringComparison.OrdinalIgnoreCase)
                || node.NodeType.StartsWith("Full Table Scan", StringComparison.OrdinalIgnoreCase)
                || (node.NodeType.Equals("SCAN", StringComparison.OrdinalIgnoreCase) && (node.Condition is null || !node.Condition.Contains("INDEX", StringComparison.OrdinalIgnoreCase)));

            var rowsScanned = FindLongDetail(node, "Rows-Scanned");
            if (isSeqScan && ((rowsScanned ?? node.ActualRows ?? node.PlanRows ?? 0) >= 1000 || (node.TotalCost ?? 0) >= 100 || node.NodeType is "SCAN" or "Sequential Scan"))
            {
                var target = string.IsNullOrEmpty(node.Entity) ? "tabela" : node.Entity;
                insights.Add(new ExecutionPlanInsight(
                    "SEQ_SCAN",
                    (rowsScanned ?? node.ActualRows ?? node.PlanRows ?? 0) >= 10_000 ? "danger" : "warning",
                    $"Varredura completa em {target}",
                    $"O operador '{node.NodeType}' percorre toda a tabela. Considere criar um índice nas colunas usadas em WHERE ou JOIN.",
                    node.Id));
            }

            if (node.NodeType.Contains("Autoindex", StringComparison.OrdinalIgnoreCase))
            {
                var target = string.IsNullOrEmpty(node.Entity) ? "tabela" : node.Entity;
                insights.Add(new ExecutionPlanInsight(
                    "INFORMIX_AUTOINDEX",
                    "warning",
                    $"Autoindex temporário em {target}",
                    "O Informix montou um índice temporário durante a execução. Criar um índice permanente nas colunas de junção/filtro evita recriá-lo a cada consulta.",
                    node.Id));
            }

            if (node.PlanRows is > 0 && node.ActualRows is >= 0)
            {
                var max = Math.Max(node.PlanRows.Value, node.ActualRows.Value);
                var min = Math.Max(1L, Math.Min(node.PlanRows.Value, node.ActualRows.Value));
                var ratio = (double)max / min;
                if (max >= 100 && ratio >= 10)
                {
                    insights.Add(new ExecutionPlanInsight(
                        "ROW_ESTIMATE_MISMATCH",
                        "warning",
                        $"Estimativa divergente ({ratio:0.#}x) em {node.NodeType}",
                        $"Estimou {node.PlanRows.Value} linhas, mas retornou {node.ActualRows.Value}. Atualize as estatísticas (ANALYZE) para ajudar o planejador.",
                        node.Id));
                }
            }

            var tempWritten = FindLongDetail(node, "Temp-Written-Blocks");
            var diskSorts = FindLongDetail(node, "Disk-Sorts");
            var hasTempBTree = node.NodeType.Contains("TEMP B-TREE", StringComparison.OrdinalIgnoreCase)
                || node.NodeType.Contains("Temp File", StringComparison.OrdinalIgnoreCase)
                || node.NodeType.Contains("Disk Sort", StringComparison.OrdinalIgnoreCase)
                || node.Details.Any(d => d.Name.Equals("Using-Temporary-Table", StringComparison.OrdinalIgnoreCase) && d.Value == "true")
                || node.Details.Any(d => d.Name.Equals("Temporary-Files-Required-For", StringComparison.OrdinalIgnoreCase))
                || node.Details.Any(d => d.Name.Equals("Sort-Space-Type", StringComparison.OrdinalIgnoreCase) && d.Value.Contains("Disk", StringComparison.OrdinalIgnoreCase));
            if (tempWritten is > 0 || diskSorts is > 0 || hasTempBTree)
            {
                insights.Add(new ExecutionPlanInsight(
                    "TEMP_SPILL",
                    diskSorts is > 0 ? "danger" : "warning",
                    $"Uso de armazenamento temporário em {node.NodeType}",
                    "A ordenação ou agregação usou área temporária/disco. Um índice na ordem desejada ou ajuste de memória de ordenação pode reduzir o custo.",
                    node.Id));
            }

            var removed = FindLongDetail(node, "Rows-Removed-by-Filter");
            if (removed is null && rowsScanned is >= 1000 && node.ActualRows is >= 0 && rowsScanned.Value > node.ActualRows.Value)
                removed = rowsScanned.Value - node.ActualRows.Value;
            if (removed is >= 1000 && node.ActualRows is >= 0)
            {
                var totalScanned = removed.Value + node.ActualRows.Value;
                if (totalScanned > 0 && (double)removed.Value / totalScanned >= 0.8)
                {
                    var pct = Math.Round((double)removed.Value / totalScanned * 100);
                    insights.Add(new ExecutionPlanInsight(
                        "HIGH_FILTER_DISCARD",
                        "warning",
                        $"Filtro descartou {pct:0}% das linhas em {node.NodeType}",
                        $"{removed.Value} linhas lidas foram descartadas pelo filtro. Um índice composto cobrindo a condição reduz leituras desnecessárias.",
                        node.Id));
                }
            }

            if (summary.ExecutionTimeMs is > 10 && node.SelfTimeMs is > 10 && node.SelfTimeMs.Value / summary.ExecutionTimeMs.Value >= 0.5)
            {
                var pct = Math.Round(node.SelfTimeMs.Value / summary.ExecutionTimeMs.Value * 100);
                insights.Add(new ExecutionPlanInsight(
                    "BOTTLENECK_NODE",
                    "info",
                    $"Gargalo principal: {node.NodeType} ({pct:0}% do tempo)",
                    $"Este nó concentrou {node.SelfTimeMs.Value:0.###} ms de tempo próprio de um total de {summary.ExecutionTimeMs.Value:0.###} ms.",
                    node.Id));
            }

            foreach (var child in node.Children)
                Walk(child);
        }

        foreach (var node in roots)
            Walk(node);

        return insights.Take(8).ToList();
    }

    private static long? FindLongDetail(ExecutionPlanNode node, string name)
    {
        var item = node.Details.FirstOrDefault(d => d.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        return item is not null && long.TryParse(item.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed) ? parsed : null;
    }

    private static string? StringProp(JsonElement element, string name)
        => element.TryGetProperty(name, out var prop) && prop.ValueKind == JsonValueKind.String ? prop.GetString() : null;

    private static bool? BoolProp(JsonElement element, string name)
        => element.TryGetProperty(name, out var prop) && prop.ValueKind is JsonValueKind.True or JsonValueKind.False ? prop.GetBoolean() : null;

    private static double? DoubleProp(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var prop))
            return null;

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDouble(out var number))
            return number;

        if (prop.ValueKind == JsonValueKind.String && double.TryParse(prop.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed))
            return parsed;

        return null;
    }

    private static long? LongProp(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var prop))
            return null;

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt64(out var integer))
            return integer;

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDouble(out var number))
            return (long)Math.Round(number);

        if (prop.ValueKind == JsonValueKind.String && long.TryParse(prop.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
            return parsed;

        return null;
    }

    private static string? FormatJsonValue(JsonElement value)
        => value.ValueKind switch
        {
            JsonValueKind.String => value.GetString(),
            JsonValueKind.Number => value.GetRawText(),
            JsonValueKind.True => "true",
            JsonValueKind.False => "false",
            JsonValueKind.Array => string.Join(", ", value.EnumerateArray().Select(FormatJsonValue).Where(v => v is not null)),
            JsonValueKind.Object => value.GetRawText(),
            _ => null
        };

    private static string? FirstNonEmpty(params string?[] candidates)
        => candidates.FirstOrDefault(candidate => !string.IsNullOrWhiteSpace(candidate));

    private static double? ParseDouble(string text)
        => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) ? value : null;

    private static long? ParseLong(string text)
        => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) ? (long)Math.Round(value) : null;

    [GeneratedRegex(@"\(cost=(?<cost>[\d.]+)\s+rows=(?<rows>[\d.]+)\)", RegexOptions.IgnoreCase)]
    private static partial Regex MySqlCostRegex();

    [GeneratedRegex(@"\(actual time=(?<start>[\d.]+)\.\.(?<end>[\d.]+)\s+rows=(?<rows>[\d.]+)\s+loops=(?<loops>[\d.]+)\)", RegexOptions.IgnoreCase)]
    private static partial Regex MySqlActualRegex();

    [GeneratedRegex(@"\s*\((?:cost|actual time)=[^)]*\)", RegexOptions.IgnoreCase)]
    private static partial Regex MySqlParenTailRegex();

    [GeneratedRegex(@"^\s*(?<num>\d+)\)\s+(?<tableName>[^:]+):\s+(?<scanType>.+?)\s*$")]
    private static partial Regex InformixStepRegex();

    [GeneratedRegex(@"^\s*(?<join>NESTED LOOP JOIN|DYNAMIC HASH JOIN|MERGE JOIN|SEMI JOIN|ANTI-JOIN|OUTER JOIN)(?:\s*\((?<extra>[^)]*)\))?\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex InformixJoinRegex();

    [GeneratedRegex(@"^\s*Estimated Cost:\s*(?<value>[\d.]+)", RegexOptions.IgnoreCase)]
    private static partial Regex InformixCostRegex();

    [GeneratedRegex(@"^\s*Estimated # of Rows Returned:\s*(?<value>\d+)", RegexOptions.IgnoreCase)]
    private static partial Regex InformixRowsRegex();

    [GeneratedRegex(@"^\s*Temporary Files Required For:\s*(?<value>.+?)\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex InformixTempFilesRegex();

    [GeneratedRegex(@"^\s*Maximum Threads:\s*(?<value>\d+)", RegexOptions.IgnoreCase)]
    private static partial Regex InformixThreadsRegex();

    [GeneratedRegex(@"^\s*OPTIMIZATION TIMESTAMP:\s*(?<value>[^)]+)", RegexOptions.IgnoreCase)]
    private static partial Regex InformixTimestampRegex();

    /// <summary>Linha lida de <c>sysmaster:syssqexplain</c> para a sessão atual do Informix.</summary>
    public sealed record InformixSysSqExplainRow(
        double? EstimatedCost,
        long? EstimatedRows,
        int SequentialScans,
        int IndexScans,
        int AutoIndexScans,
        int KeyOnlyScans,
        int SortScans,
        int MergeJoins,
        int DynamicHashJoins,
        int TempFiles,
        int TempViews,
        int RemoteSql,
        int SecondaryThreads,
        long? Executions,
        double? CumulativeTimeSeconds,
        long? BufferReads,
        long? PageReads,
        long? BufferWrites,
        long? PageWrites,
        long? TotalSorts,
        long? DiskSorts,
        long? MaxSortSpace,
        string? StatementFlag,
        string? SqlStatement);

    /// <summary>
    /// Interpreta a saída textual nativa do <c>sqexplain.out</c> do Informix (capturada via <c>SET EXPLAIN FILE TO</c> +
    /// <c>FILETOCLOB</c>, via <c>sqx_sqlstatementplan</c> ou colada pelo usuário) em árvore estruturada, métricas e dicas.
    /// Quando o arquivo contém vários blocos <c>QUERY:</c> acumulados na sessão, isola automaticamente o último.
    /// </summary>
    public static ExecutionPlanResult ParseInformixExplain(string rawText, string executedSql, long elapsedMs, InformixSysSqExplainRow? sysRow = null)
    {
        var normalized = rawText.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n').Trim();
        if (string.IsNullOrWhiteSpace(normalized))
            return sysRow is not null
                ? ParseInformixSysSqExplain(sysRow, executedSql, elapsedMs)
                : Empty(EDatabaseEngine.Informix, "informix", executedSql, elapsedMs, string.Empty);

        var latestBlock = ExtractLastInformixQueryBlock(normalized);
        var lines = latestBlock.Split('\n');

        double? estimatedCost = sysRow?.EstimatedCost;
        long? estimatedRows = sysRow?.EstimatedRows;
        string? tempFilesFor = null;
        string? maxThreads = null;
        string? optTimestamp = null;

        var stepList = new List<InformixParsedStep>();
        var stack = new Stack<InformixTreeDraft>();
        InformixParsedStep? currentStep = null;
        InformixTreeDraft? lastJoin = null;
        var inQueryStats = false;
        var inTableMap = false;
        var tableMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var scanStats = new List<InformixScanStat>();
        var opStats = new List<InformixOpStat>();

        foreach (var rawLine in lines)
        {
            var trimmed = rawLine.Trim();
            if (trimmed.Length == 0)
                continue;

            if (trimmed.StartsWith("Query statistics:", StringComparison.OrdinalIgnoreCase))
            {
                inQueryStats = true;
                currentStep = null;
                continue;
            }

            if (inQueryStats)
            {
                if (trimmed.StartsWith("Table map", StringComparison.OrdinalIgnoreCase))
                {
                    inTableMap = true;
                    continue;
                }

                if (trimmed.StartsWith("type ", StringComparison.OrdinalIgnoreCase) || trimmed.StartsWith("type\t", StringComparison.OrdinalIgnoreCase))
                {
                    inTableMap = false;
                    continue;
                }

                if (trimmed.StartsWith("---", StringComparison.Ordinal) || trimmed.StartsWith("Internal name", StringComparison.OrdinalIgnoreCase))
                    continue;

                var parts = trimmed.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
                if (inTableMap && parts.Length >= 2)
                {
                    tableMap[parts[0]] = parts[1];
                    continue;
                }

                if (parts.Length >= 6 && parts[0].Equals("scan", StringComparison.OrdinalIgnoreCase))
                {
                    scanStats.Add(new InformixScanStat(
                        InternalName: parts[1],
                        RowsProduced: ParseLong(parts[2]),
                        EstimatedRows: ParseLong(parts[3]),
                        RowsScanned: ParseLong(parts[4]),
                        TimeMs: ParseInformixDurationMs(parts[5]),
                        EstimatedCost: parts.Length > 6 ? ParseDouble(parts[6]) : null));
                    continue;
                }

                if (parts.Length >= 4 && parts[0] is "nljoin" or "hjoin" or "mjoin" or "sort" or "group" or "aggr")
                {
                    var timeToken = parts.FirstOrDefault(p => p.Contains(':', StringComparison.Ordinal));
                    var timeIdx = timeToken is null ? -1 : Array.IndexOf(parts, timeToken);
                    opStats.Add(new InformixOpStat(
                        Type: parts[0],
                        RowsProduced: ParseLong(parts[1]),
                        EstimatedRows: ParseLong(parts[2]),
                        TimeMs: timeToken is null ? null : ParseInformixDurationMs(timeToken),
                        EstimatedCost: timeIdx >= 0 && timeIdx + 1 < parts.Length ? ParseDouble(parts[timeIdx + 1]) : null));
                }

                continue;
            }

            if (InformixTimestampRegex().Match(trimmed) is { Success: true } tsMatch)
            {
                optTimestamp = tsMatch.Groups["value"].Value.Trim();
                continue;
            }

            if (InformixCostRegex().Match(trimmed) is { Success: true } costMatch)
            {
                estimatedCost = ParseDouble(costMatch.Groups["value"].Value) ?? estimatedCost;
                continue;
            }

            if (InformixRowsRegex().Match(trimmed) is { Success: true } rowsMatch)
            {
                estimatedRows = ParseLong(rowsMatch.Groups["value"].Value) ?? estimatedRows;
                continue;
            }

            if (InformixTempFilesRegex().Match(trimmed) is { Success: true } tempMatch)
            {
                tempFilesFor = tempMatch.Groups["value"].Value.Trim();
                continue;
            }

            if (InformixThreadsRegex().Match(trimmed) is { Success: true } threadMatch)
            {
                maxThreads = threadMatch.Groups["value"].Value.Trim();
                continue;
            }

            if (InformixStepRegex().Match(rawLine) is { Success: true } stepMatch)
            {
                var tableName = stepMatch.Groups["tableName"].Value.Trim();
                var scanType = NormalizeInformixScanType(stepMatch.Groups["scanType"].Value.Trim());
                currentStep = new InformixParsedStep(tableName, scanType);
                stepList.Add(currentStep);
                stack.Push(new InformixTreeDraft(scanType, tableName, currentStep, []));
                lastJoin = null;
                continue;
            }

            if (InformixJoinRegex().Match(trimmed) is { Success: true } joinMatch)
            {
                currentStep = null;
                var joinName = NormalizeInformixJoinType(joinMatch.Groups["join"].Value.Trim());
                var extra = joinMatch.Groups["extra"].Value.Trim();
                var joinDetails = new List<ExecutionPlanProperty>();
                if (!string.IsNullOrEmpty(extra))
                    joinDetails.Add(new ExecutionPlanProperty("Join-Mode", extra));

                var children = new List<InformixTreeDraft>();
                if (stack.Count >= 2)
                {
                    var right = stack.Pop();
                    var left = stack.Pop();
                    children.Add(left);
                    children.Add(right);
                }
                else if (stack.Count == 1)
                {
                    children.Add(stack.Pop());
                }

                var joinDraft = new InformixTreeDraft(joinName, null, null, children) { ExtraDetails = joinDetails };
                stack.Push(joinDraft);
                lastJoin = joinDraft;
                continue;
            }

            if (lastJoin is not null && trimmed.StartsWith("Dynamic Hash Filters:", StringComparison.OrdinalIgnoreCase))
            {
                var cond = trimmed["Dynamic Hash Filters:".Length..].Trim();
                lastJoin.Condition = string.IsNullOrEmpty(lastJoin.Condition) ? cond : $"{lastJoin.Condition} AND {cond}";
                lastJoin.ExtraDetails.Add(new ExecutionPlanProperty("Dynamic-Hash-Filters", cond));
                continue;
            }

            if (currentStep is not null)
            {
                ParseInformixStepDetail(currentStep, trimmed);
            }
        }

        // Mescla Query statistics (quando SET EXPLAIN ON executou a consulta de verdade) nos nós de tabela correspondentes
        for (var i = 0; i < scanStats.Count; i++)
        {
            var stat = scanStats[i];
            InformixParsedStep? match = null;
            if (tableMap.TryGetValue(stat.InternalName, out var mappedTable))
            {
                match = stepList.FirstOrDefault(s =>
                    s.Stats is null && (s.TableName.Equals(mappedTable, StringComparison.OrdinalIgnoreCase)
                    || s.TableName.EndsWith("." + mappedTable, StringComparison.OrdinalIgnoreCase)));
            }

            match ??= i < stepList.Count && stepList[i].Stats is null ? stepList[i] : null;
            if (match is not null)
                match.Stats = stat;
        }

        var counter = 0;
        var rootDrafts = stack.Reverse().ToList();
        var rootNodes = new List<ExecutionPlanNode>();
        foreach (var draft in rootDrafts)
            rootNodes.Add(MaterializeInformixDraft(draft, ref counter));

        // Se havia ordenação/temp file ou múltiplos nós raiz, envolve num nó raiz de consulta com custo/linhas totais
        if (tempFilesFor is not null || rootNodes.Count != 1)
        {
            var rootDetails = new List<ExecutionPlanProperty>();
            if (optTimestamp is not null)
                rootDetails.Add(new ExecutionPlanProperty("Optimization-Timestamp", optTimestamp));
            if (tempFilesFor is not null)
                rootDetails.Add(new ExecutionPlanProperty("Temporary-Files-Required-For", tempFilesFor));
            if (maxThreads is not null)
                rootDetails.Add(new ExecutionPlanProperty("Maximum-Threads", maxThreads));
            AppendInformixSysRowDetails(rootDetails, sysRow);

            var sortStat = opStats.FirstOrDefault(o => o.Type == "sort");
            var finalStat = opStats.LastOrDefault();
            var rootType = tempFilesFor is not null ? $"Sort / Temp File ({tempFilesFor})" : "Query Plan";
            var rootActualRows = sortStat?.RowsProduced ?? finalStat?.RowsProduced ?? rootNodes.FirstOrDefault()?.ActualRows;
            var rootTimeMs = sortStat?.TimeMs ?? finalStat?.TimeMs ?? (sysRow?.CumulativeTimeSeconds is > 0 ? sysRow.CumulativeTimeSeconds.Value * 1000.0 : null);

            var wrapper = new ExecutionPlanNode(
                Id: $"n{++counter}",
                NodeType: rootType,
                Entity: null,
                StartupCost: null,
                TotalCost: estimatedCost ?? sortStat?.EstimatedCost ?? rootNodes.FirstOrDefault()?.TotalCost,
                PlanRows: estimatedRows ?? rootNodes.FirstOrDefault()?.PlanRows,
                ActualRows: rootActualRows,
                ActualLoops: null,
                ActualStartupTimeMs: null,
                ActualTotalTimeMs: rootTimeMs,
                SelfTimeMs: rootTimeMs,
                Condition: null,
                Details: rootDetails,
                Children: rootNodes);
            rootNodes = [wrapper];
        }
        else if (rootNodes.Count == 1)
        {
            var only = rootNodes[0];
            var details = new List<ExecutionPlanProperty>(only.Details);
            if (optTimestamp is not null)
                details.Add(new ExecutionPlanProperty("Optimization-Timestamp", optTimestamp));
            if (maxThreads is not null)
                details.Add(new ExecutionPlanProperty("Maximum-Threads", maxThreads));
            AppendInformixSysRowDetails(details, sysRow);

            var joinStat = opStats.LastOrDefault();
            var totalTimeMs = joinStat?.TimeMs ?? only.ActualTotalTimeMs ?? (sysRow?.CumulativeTimeSeconds is > 0 ? sysRow.CumulativeTimeSeconds.Value * 1000.0 : null);
            rootNodes[0] = only with
            {
                TotalCost = only.TotalCost ?? estimatedCost,
                PlanRows = only.PlanRows ?? estimatedRows,
                ActualRows = only.ActualRows ?? joinStat?.RowsProduced,
                ActualTotalTimeMs = totalTimeMs,
                SelfTimeMs = only.SelfTimeMs ?? totalTimeMs,
                Details = details
            };
        }

        var execTime = opStats.Count > 0
            ? opStats.Where(o => o.TimeMs.HasValue).Select(o => o.TimeMs!.Value).DefaultIfEmpty().Max()
            : (double?)null;
        if (execTime == 0)
            execTime = null;
        if (execTime is null && scanStats.Any(s => s.TimeMs.HasValue))
            execTime = scanStats.Where(s => s.TimeMs.HasValue).Sum(s => s.TimeMs!.Value);
        if (execTime is null && sysRow?.CumulativeTimeSeconds is > 0)
            execTime = sysRow.CumulativeTimeSeconds.Value * 1000.0;

        var summary = new ExecutionPlanSummary(
            PlanningTimeMs: null,
            ExecutionTimeMs: execTime,
            TotalCost: estimatedCost ?? rootNodes.FirstOrDefault()?.TotalCost,
            PlanRows: estimatedRows ?? rootNodes.FirstOrDefault()?.PlanRows,
            ActualRows: rootNodes.FirstOrDefault()?.ActualRows,
            SharedHitBlocks: sysRow?.BufferReads is { } br && sysRow.PageReads is { } pr ? Math.Max(0, br - pr) : sysRow?.BufferReads,
            SharedReadBlocks: sysRow?.PageReads,
            TempReadBlocks: null,
            TempWrittenBlocks: sysRow?.DiskSorts is > 0 ? sysRow.DiskSorts : null);

        var insights = AnalyzeInsights(summary, rootNodes);
        return new ExecutionPlanResult(EDatabaseEngine.Informix, "informix", executedSql, elapsedMs, summary, rootNodes, insights, latestBlock);
    }

    /// <summary>
    /// Monta um plano estruturado a partir da tabela SMI <c>sysmaster:syssqexplain</c> quando o servidor Informix
    /// não permite ler o arquivo <c>sqexplain.out</c> via <c>FILETOCLOB</c>.
    /// </summary>
    public static ExecutionPlanResult ParseInformixSysSqExplain(InformixSysSqExplainRow row, string executedSql, long elapsedMs, string? note = null)
    {
        var counter = 0;
        var children = new List<ExecutionPlanNode>();

        void AddOp(string name, int count, string detail)
        {
            if (count <= 0)
                return;

            children.Add(new ExecutionPlanNode(
                Id: $"n{++counter}",
                NodeType: name,
                Entity: count > 1 ? $"{count}x" : null,
                StartupCost: null,
                TotalCost: null,
                PlanRows: null,
                ActualRows: null,
                ActualLoops: count,
                ActualStartupTimeMs: null,
                ActualTotalTimeMs: null,
                SelfTimeMs: null,
                Condition: null,
                Details: [new ExecutionPlanProperty("Count", count.ToString(CultureInfo.InvariantCulture)), new ExecutionPlanProperty("Info", detail)],
                Children: []));
        }

        AddOp("Sequential Scan", row.SequentialScans, "Varredura sequencial em tabela (sqx_seqscan).");
        AddOp("Index Path", row.IndexScans, "Acesso por índice (sqx_index).");
        AddOp("Autoindex Path", row.AutoIndexScans, "Índice temporário criado em tempo de execução (sqx_autoindex).");
        AddOp("Key-Only Index Scan", row.KeyOnlyScans, "Leitura somente pelo índice sem acesso à página de dados (sqx_keyonly).");
        AddOp("Dynamic Hash Join", row.DynamicHashJoins, "Junção por hash dinâmico (sqx_dynhashjoin).");
        AddOp("Merge Join", row.MergeJoins, "Junção por sort-merge (sqx_mrgjoin).");
        AddOp("Sort Scan", row.SortScans, "Leitura ordenada / sort scan (sqx_srtscan).");
        AddOp("Temp File", row.TempFiles, "Uso de arquivo temporário (sqx_tempfile).");
        AddOp("Temp View", row.TempViews, "Tabela temporária materializada para view (sqx_tempview).");
        if (row.DiskSorts is > 0)
        {
            children.Add(new ExecutionPlanNode(
                Id: $"n{++counter}",
                NodeType: "Disk Sort",
                Entity: $"{row.DiskSorts.Value}x",
                StartupCost: null,
                TotalCost: null,
                PlanRows: null,
                ActualRows: null,
                ActualLoops: (int)Math.Min(int.MaxValue, row.DiskSorts.Value),
                ActualStartupTimeMs: null,
                ActualTotalTimeMs: null,
                SelfTimeMs: null,
                Condition: null,
                Details:
                [
                    new ExecutionPlanProperty("Disk-Sorts", row.DiskSorts.Value.ToString(CultureInfo.InvariantCulture)),
                    new ExecutionPlanProperty("Total-Sorts", (row.TotalSorts ?? row.DiskSorts.Value).ToString(CultureInfo.InvariantCulture))
                ],
                Children: []));
        }

        var rootDetails = new List<ExecutionPlanProperty>
        {
            new("Source", "sysmaster:syssqexplain")
        };
        if (!string.IsNullOrWhiteSpace(note))
            rootDetails.Add(new ExecutionPlanProperty("Note", note));
        AppendInformixSysRowDetails(rootDetails, row);

        var execMs = row.CumulativeTimeSeconds is > 0 ? row.CumulativeTimeSeconds.Value * 1000.0 : (double?)null;
        var root = new ExecutionPlanNode(
            Id: $"n{++counter}",
            NodeType: string.IsNullOrWhiteSpace(row.StatementFlag) ? "Informix Query (syssqexplain)" : $"Informix {row.StatementFlag.Trim()} (syssqexplain)",
            Entity: null,
            StartupCost: null,
            TotalCost: row.EstimatedCost,
            PlanRows: row.EstimatedRows,
            ActualRows: null,
            ActualLoops: row.Executions is > 0 ? (int)Math.Min(int.MaxValue, row.Executions.Value) : null,
            ActualStartupTimeMs: null,
            ActualTotalTimeMs: execMs,
            SelfTimeMs: execMs,
            Condition: null,
            Details: rootDetails,
            Children: children);

        var rawLines = new List<string>
        {
            "-- Informix Execution Plan (via sysmaster:syssqexplain)",
            $"Statement: {row.StatementFlag ?? "SQL"}",
            $"Estimated Cost: {row.EstimatedCost?.ToString(CultureInfo.InvariantCulture) ?? "N/A"}",
            $"Estimated Rows: {row.EstimatedRows?.ToString(CultureInfo.InvariantCulture) ?? "N/A"}",
            $"Sequential Scans: {row.SequentialScans} | Index Paths: {row.IndexScans} | Autoindex: {row.AutoIndexScans} | Key-Only: {row.KeyOnlyScans}",
            $"Dynamic Hash Joins: {row.DynamicHashJoins} | Merge Joins: {row.MergeJoins} | Sort Scans: {row.SortScans}",
            $"Temp Files: {row.TempFiles} | Temp Views: {row.TempViews} | Total Sorts: {row.TotalSorts ?? 0} | Disk Sorts: {row.DiskSorts ?? 0}",
            $"Buffer Reads: {row.BufferReads ?? 0} | Page Reads: {row.PageReads ?? 0} | Cumulative Time (s): {row.CumulativeTimeSeconds?.ToString("0.###", CultureInfo.InvariantCulture) ?? "0"}"
        };
        if (!string.IsNullOrWhiteSpace(note))
            rawLines.Add($"Note: {note}");
        if (!string.IsNullOrWhiteSpace(row.SqlStatement))
        {
            rawLines.Add(string.Empty);
            rawLines.Add(row.SqlStatement.Trim());
        }

        var summary = new ExecutionPlanSummary(
            PlanningTimeMs: null,
            ExecutionTimeMs: execMs,
            TotalCost: row.EstimatedCost,
            PlanRows: row.EstimatedRows,
            ActualRows: null,
            SharedHitBlocks: row.BufferReads is { } br && row.PageReads is { } pr ? Math.Max(0, br - pr) : row.BufferReads,
            SharedReadBlocks: row.PageReads,
            TempReadBlocks: null,
            TempWrittenBlocks: row.DiskSorts is > 0 ? row.DiskSorts : null);

        var nodes = new List<ExecutionPlanNode> { root };
        var insights = AnalyzeInsights(summary, nodes);
        return new ExecutionPlanResult(EDatabaseEngine.Informix, "informix-smi", executedSql, elapsedMs, summary, nodes, insights, string.Join('\n', rawLines));
    }

    private static string ExtractLastInformixQueryBlock(string text)
    {
        var marker = "\nQUERY:";
        var last = text.LastIndexOf(marker, StringComparison.OrdinalIgnoreCase);
        if (last >= 0)
            return text[(last + 1)..].Trim();

        return text;
    }

    private static string NormalizeInformixScanType(string raw)
        => raw.ToUpperInvariant() switch
        {
            "SEQUENTIAL SCAN" => "Sequential Scan",
            "INDEX PATH" => "Index Path",
            "AUTOINDEX PATH" => "Autoindex Path",
            "REMOTE PATH" => "Remote Path",
            _ => raw
        };

    private static string NormalizeInformixJoinType(string raw)
        => raw.ToUpperInvariant() switch
        {
            "NESTED LOOP JOIN" => "Nested Loop Join",
            "DYNAMIC HASH JOIN" => "Dynamic Hash Join",
            "MERGE JOIN" => "Merge Join",
            "SEMI JOIN" => "Semi Join",
            "ANTI-JOIN" => "Anti Join",
            "OUTER JOIN" => "Outer Join",
            _ => raw
        };

    private static void ParseInformixStepDetail(InformixParsedStep step, string line)
    {
        if (line.StartsWith("Filters:", StringComparison.OrdinalIgnoreCase))
        {
            var value = line["Filters:".Length..].Trim();
            step.Condition = string.IsNullOrEmpty(step.Condition) ? value : $"{step.Condition} AND {value}";
            step.Details.Add(new ExecutionPlanProperty("Filters", value));
            return;
        }

        if (line.Contains("Index Name:", StringComparison.OrdinalIgnoreCase))
        {
            var idx = line.IndexOf("Index Name:", StringComparison.OrdinalIgnoreCase);
            var value = line[(idx + "Index Name:".Length)..].Trim();
            step.IndexName = value;
            step.Details.Add(new ExecutionPlanProperty("Index-Name", value));
            return;
        }

        if (line.StartsWith("Index Keys:", StringComparison.OrdinalIgnoreCase))
        {
            var value = line["Index Keys:".Length..].Trim();
            step.Details.Add(new ExecutionPlanProperty("Index-Keys", value));
            if (value.Contains("Key-Only", StringComparison.OrdinalIgnoreCase))
                step.Details.Add(new ExecutionPlanProperty("Key-Only", "true"));
            return;
        }

        if (line.StartsWith("Lower Index Filter:", StringComparison.OrdinalIgnoreCase))
        {
            var value = line["Lower Index Filter:".Length..].Trim();
            step.Condition ??= value;
            step.Details.Add(new ExecutionPlanProperty("Lower-Index-Filter", value));
            return;
        }

        if (line.StartsWith("Upper Index Filter:", StringComparison.OrdinalIgnoreCase))
        {
            var value = line["Upper Index Filter:".Length..].Trim();
            step.Condition = string.IsNullOrEmpty(step.Condition) ? value : $"{step.Condition} AND {value}";
            step.Details.Add(new ExecutionPlanProperty("Upper-Index-Filter", value));
            return;
        }

        if (line.StartsWith("Index Filters:", StringComparison.OrdinalIgnoreCase))
        {
            var value = line["Index Filters:".Length..].Trim();
            step.Condition = string.IsNullOrEmpty(step.Condition) ? value : $"{step.Condition} AND {value}";
            step.Details.Add(new ExecutionPlanProperty("Index-Filters", value));
            return;
        }

        if (line.StartsWith("Fragments Eliminated:", StringComparison.OrdinalIgnoreCase))
        {
            step.Details.Add(new ExecutionPlanProperty("Fragments-Eliminated", line["Fragments Eliminated:".Length..].Trim()));
            return;
        }

        // Continuação de filtro ou metadado extra do passo
        if (step.Details.Count > 0 && !line.StartsWith("(", StringComparison.Ordinal))
        {
            var last = step.Details[^1];
            step.Details[^1] = last with { Value = $"{last.Value} {line}" };
            if (last.Name is "Filters" or "Lower-Index-Filter" or "Upper-Index-Filter" or "Index-Filters")
                step.Condition = step.Details[^1].Value;
        }
        else
        {
            step.Details.Add(new ExecutionPlanProperty("Note", line));
        }
    }

    private static ExecutionPlanNode MaterializeInformixDraft(InformixTreeDraft draft, ref int counter)
    {
        var id = $"n{++counter}";
        var children = new List<ExecutionPlanNode>(draft.Children.Count);
        foreach (var child in draft.Children)
            children.Add(MaterializeInformixDraft(child, ref counter));

        if (draft.Step is { } step)
        {
            var details = new List<ExecutionPlanProperty>(step.Details);
            var stat = step.Stats;
            if (stat?.RowsScanned is { } scanned)
                details.Add(new ExecutionPlanProperty("Rows-Scanned", scanned.ToString(CultureInfo.InvariantCulture)));

            var entity = !string.IsNullOrEmpty(step.IndexName)
                ? $"{step.TableName} ({step.IndexName})"
                : step.TableName;

            return new ExecutionPlanNode(
                Id: id,
                NodeType: step.ScanType,
                Entity: entity,
                StartupCost: null,
                TotalCost: stat?.EstimatedCost,
                PlanRows: stat?.EstimatedRows,
                ActualRows: stat?.RowsProduced,
                ActualLoops: null,
                ActualStartupTimeMs: null,
                ActualTotalTimeMs: stat?.TimeMs,
                SelfTimeMs: stat?.TimeMs,
                Condition: step.Condition,
                Details: details,
                Children: children);
        }

        return new ExecutionPlanNode(
            Id: id,
            NodeType: draft.NodeType,
            Entity: draft.Entity,
            StartupCost: null,
            TotalCost: null,
            PlanRows: null,
            ActualRows: null,
            ActualLoops: null,
            ActualStartupTimeMs: null,
            ActualTotalTimeMs: null,
            SelfTimeMs: null,
            Condition: draft.Condition,
            Details: draft.ExtraDetails,
            Children: children);
    }

    private static double? ParseInformixDurationMs(string token)
    {
        // Formatos comuns do Query statistics: "00:00.41" (mm:ss.ff) ou "01:02:03.45" (hh:mm:ss.ff)
        var parts = token.Split(':');
        if (parts.Length == 2
            && double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var mins)
            && double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var secs))
            return Math.Round((mins * 60.0 + secs) * 1000.0, 3);

        if (parts.Length == 3
            && double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var hrs)
            && double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var m)
            && double.TryParse(parts[2], NumberStyles.Float, CultureInfo.InvariantCulture, out var s))
            return Math.Round((hrs * 3600.0 + m * 60.0 + s) * 1000.0, 3);

        return ParseDouble(token);
    }

    private static void AppendInformixSysRowDetails(List<ExecutionPlanProperty> details, InformixSysSqExplainRow? row)
    {
        if (row is null)
            return;

        if (row.BufferReads is { } br)
            details.Add(new ExecutionPlanProperty("Buffer-Reads", br.ToString(CultureInfo.InvariantCulture)));
        if (row.PageReads is { } pr)
            details.Add(new ExecutionPlanProperty("Page-Reads", pr.ToString(CultureInfo.InvariantCulture)));
        if (row.BufferWrites is { } bw)
            details.Add(new ExecutionPlanProperty("Buffer-Writes", bw.ToString(CultureInfo.InvariantCulture)));
        if (row.PageWrites is { } pw)
            details.Add(new ExecutionPlanProperty("Page-Writes", pw.ToString(CultureInfo.InvariantCulture)));
        if (row.TotalSorts is { } ts)
            details.Add(new ExecutionPlanProperty("Total-Sorts", ts.ToString(CultureInfo.InvariantCulture)));
        if (row.DiskSorts is { } ds)
            details.Add(new ExecutionPlanProperty("Disk-Sorts", ds.ToString(CultureInfo.InvariantCulture)));
        if (row.MaxSortSpace is { } mss)
            details.Add(new ExecutionPlanProperty("Max-Sort-Space", mss.ToString(CultureInfo.InvariantCulture)));
        if (row.SecondaryThreads > 0)
            details.Add(new ExecutionPlanProperty("Secondary-Threads", row.SecondaryThreads.ToString(CultureInfo.InvariantCulture)));
    }

    private sealed class InformixParsedStep(string tableName, string scanType)
    {
        public string TableName { get; } = tableName;
        public string ScanType { get; } = scanType;
        public string? IndexName { get; set; }
        public string? Condition { get; set; }
        public List<ExecutionPlanProperty> Details { get; } = [];
        public InformixScanStat? Stats { get; set; }
    }

    private sealed class InformixTreeDraft(string nodeType, string? entity, InformixParsedStep? step, List<InformixTreeDraft> children)
    {
        public string NodeType { get; } = nodeType;
        public string? Entity { get; } = entity;
        public InformixParsedStep? Step { get; } = step;
        public List<InformixTreeDraft> Children { get; } = children;
        public string? Condition { get; set; }
        public List<ExecutionPlanProperty> ExtraDetails { get; set; } = [];
    }

    private sealed record InformixScanStat(string InternalName, long? RowsProduced, long? EstimatedRows, long? RowsScanned, double? TimeMs, double? EstimatedCost);

    private sealed record InformixOpStat(string Type, long? RowsProduced, long? EstimatedRows, double? TimeMs, double? EstimatedCost);
}
