using Prism.Application.DatabaseSessions.Models.Dtos;
using Prism.Infrastructure.Databases.Clients;
using Prism.Infrastructure.Databases.Models;

namespace Prism.UnitTesting.Databases;

/// <summary>
/// Cobertura do plano de execução (<c>EXPLAIN</c>) em PostgreSQL, MySQL/MariaDB e SQLite,
/// e propagação de descrição/comentário de coluna no catálogo e no alvo de edição.
/// </summary>
public sealed class ExecutionPlanAndCommentsTests
{
    [Trait("ExecutionPlan", "Build")]
    [Fact(DisplayName = "OK PostgreSQL monta EXPLAIN JSON com todas as opções e omite TIMING/WAL sem ANALYZE")]
    public void Build_Postgres_ShouldRespectOptionsAndDependencies()
    {
        var withoutAnalyze = ExecutionPlanBuilder.Build(
            EDatabaseEngine.PostgreSql,
            "SELECT * FROM public.pedidos;",
            new ExplainOptions(Analyze: false, Verbose: true, Costs: true, Settings: true, Buffers: true, Wal: true, Timing: true));

        var withAnalyze = ExecutionPlanBuilder.Build(
            EDatabaseEngine.PostgreSql,
            "SELECT * FROM public.pedidos",
            new ExplainOptions(Analyze: true, Verbose: true, Costs: true, Settings: true, Buffers: true, Wal: true, Timing: true));

        Assert.True(withoutAnalyze.IsSuccess);
        Assert.Equal("json", withoutAnalyze.Value.Format);
        Assert.Equal("EXPLAIN (FORMAT JSON, ANALYZE false, VERBOSE true, COSTS true, SETTINGS true, BUFFERS true) SELECT * FROM public.pedidos", withoutAnalyze.Value.Sql);

        Assert.True(withAnalyze.IsSuccess);
        Assert.Equal("EXPLAIN (FORMAT JSON, ANALYZE true, VERBOSE true, COSTS true, SETTINGS true, BUFFERS true, WAL true, TIMING true) SELECT * FROM public.pedidos", withAnalyze.Value.Sql);
    }

    [Trait("ExecutionPlan", "Build")]
    [Fact(DisplayName = "OK MySQL usa FORMAT=JSON ou EXPLAIN ANALYZE e SQLite usa EXPLAIN QUERY PLAN")]
    public void Build_MySqlAndSqlite_ShouldUseNativeExplainSyntax()
    {
        var mysqlJson = ExecutionPlanBuilder.Build(EDatabaseEngine.MySql, "SELECT * FROM `pedidos`;", new ExplainOptions(Analyze: false));
        var mysqlAnalyze = ExecutionPlanBuilder.Build(EDatabaseEngine.MySql, "SELECT * FROM `pedidos`", new ExplainOptions(Analyze: true));
        var sqlite = ExecutionPlanBuilder.Build(EDatabaseEngine.Sqlite, "SELECT * FROM pedidos", new ExplainOptions());
        var informix = ExecutionPlanBuilder.Build(EDatabaseEngine.Informix, "SELECT * FROM pedidos", new ExplainOptions());
        var db2 = ExecutionPlanBuilder.Build(EDatabaseEngine.Db2, "SELECT * FROM pedidos", new ExplainOptions());

        Assert.True(mysqlJson.IsSuccess);
        Assert.Equal(("EXPLAIN FORMAT=JSON SELECT * FROM `pedidos`", "mysql-json"), mysqlJson.Value);
        Assert.True(mysqlAnalyze.IsSuccess);
        Assert.Equal(("EXPLAIN ANALYZE SELECT * FROM `pedidos`", "mysql-tree"), mysqlAnalyze.Value);
        Assert.True(sqlite.IsSuccess);
        Assert.Equal(("EXPLAIN QUERY PLAN SELECT * FROM pedidos", "sqlite"), sqlite.Value);
        Assert.True(informix.IsSuccess);
        Assert.Equal(("SELECT * FROM pedidos", "informix"), informix.Value);
        Assert.True(db2.IsFailure);
    }

    [Trait("ExecutionPlan", "Parse")]
    [Fact(DisplayName = "OK parser do PostgreSQL extrai árvore, tempo próprio, buffers e dicas de otimização")]
    public void Parse_PostgresJson_ShouldExtractTreeMetricsAndInsights()
    {
        const string json = """
            [
              {
                "Plan": {
                  "Node Type": "Bitmap Heap Scan",
                  "Relation Name": "cdaida",
                  "Schema": "public",
                  "Alias": "cdaida",
                  "Startup Cost": 296.82,
                  "Total Cost": 14985.83,
                  "Plan Rows": 3706,
                  "Plan Width": 48,
                  "Actual Startup Time": 140.1,
                  "Actual Total Time": 233.264,
                  "Actual Rows": 5,
                  "Actual Loops": 1,
                  "Filter": "(empcod = 74)",
                  "Rows Removed by Filter": 1178,
                  "Shared Hit Blocks": 100,
                  "Shared Read Blocks": 25,
                  "Temp Written Blocks": 12,
                  "Plans": [
                    {
                      "Node Type": "Bitmap Index Scan",
                      "Parent Relationship": "Outer",
                      "Index Name": "gx_cdaida",
                      "Startup Cost": 0.00,
                      "Total Cost": 296.81,
                      "Plan Rows": 3706,
                      "Actual Startup Time": 135.4,
                      "Actual Total Time": 135.447,
                      "Actual Rows": 1183,
                      "Actual Loops": 1,
                      "Index Cond": "(ida_codproini = '42500002')",
                      "Shared Hit Blocks": 4,
                      "Shared Read Blocks": 131
                    }
                  ]
                },
                "Planning Time": 1.25,
                "Execution Time": 235.5
              }
            ]
            """;

        var parsed = ExecutionPlanBuilder.Parse(EDatabaseEngine.PostgreSql, "json", "EXPLAIN ...", 240, [[json]]);

        Assert.Equal(1.25, parsed.Summary.PlanningTimeMs);
        Assert.Equal(235.5, parsed.Summary.ExecutionTimeMs);
        Assert.Equal(14985.83, parsed.Summary.TotalCost);
        Assert.Equal(104, parsed.Summary.SharedHitBlocks);
        Assert.Equal(156, parsed.Summary.SharedReadBlocks);
        Assert.Equal(12, parsed.Summary.TempWrittenBlocks);

        var root = Assert.Single(parsed.Nodes);
        Assert.Equal("Bitmap Heap Scan", root.NodeType);
        Assert.Equal("public.cdaida", root.Entity);
        Assert.Equal("(empcod = 74)", root.Condition);
        Assert.Equal(97.817, root.SelfTimeMs);

        var child = Assert.Single(root.Children);
        Assert.Equal("Bitmap Index Scan", child.NodeType);
        Assert.Equal("gx_cdaida", child.Entity);
        Assert.Contains(child.Details, d => d.Name == "Shared-Read-Blocks" && d.Value == "131");

        Assert.Contains(parsed.Insights, i => i.Code == "ROW_ESTIMATE_MISMATCH");
        Assert.Contains(parsed.Insights, i => i.Code == "TEMP_SPILL");
        Assert.Contains(parsed.Insights, i => i.Code == "HIGH_FILTER_DISCARD");
    }

    [Trait("ExecutionPlan", "Parse")]
    [Fact(DisplayName = "OK parser do MySQL JSON e SQLite EXPLAIN QUERY PLAN montam árvore e detectam full scan")]
    public void Parse_MySqlJsonAndSqlite_ShouldBuildTree()
    {
        const string mysqlJson = """
            {
              "query_block": {
                "select_id": 1,
                "cost_info": { "query_cost": "450.25" },
                "table": {
                  "table_name": "pedidos",
                  "access_type": "ALL",
                  "rows_examined_per_scan": 5000,
                  "attached_condition": "(`pedidos`.`status` = 'A')"
                }
              }
            }
            """;

        var mysql = ExecutionPlanBuilder.Parse(EDatabaseEngine.MySql, "mysql-json", "EXPLAIN FORMAT=JSON ...", 12, [[mysqlJson]]);
        var mysqlRoot = Assert.Single(mysql.Nodes);
        var mysqlChild = Assert.Single(mysqlRoot.Children);
        Assert.Equal("Full Table Scan (ALL)", mysqlChild.NodeType);
        Assert.Equal("pedidos", mysqlChild.Entity);
        Assert.Contains(mysql.Insights, i => i.Code == "SEQ_SCAN");

        var sqlite = ExecutionPlanBuilder.Parse(
            EDatabaseEngine.Sqlite,
            "sqlite",
            "EXPLAIN QUERY PLAN ...",
            4,
            [
                ["2", "0", "0", "SCAN clientes"],
                ["5", "0", "0", "USE TEMP B-TREE FOR ORDER BY"]
            ]);
        Assert.Equal(2, sqlite.Nodes.Count);
        Assert.Equal("SCAN", sqlite.Nodes[0].NodeType);
        Assert.Equal("clientes", sqlite.Nodes[0].Entity);
        Assert.Contains(sqlite.Insights, i => i.Code == "SEQ_SCAN");
        Assert.Contains(sqlite.Insights, i => i.Code == "TEMP_SPILL");
    }

    [Trait("ColumnComment", "EditTarget")]
    [Fact(DisplayName = "OK EditTargetResolver e ToDto propagam a descrição/comentário da coluna do catálogo")]
    public void EditTarget_ShouldCarryColumnComment()
    {
        var source = EditableSql.Read("SELECT id, not_nront FROM public.cdanot", ESqlDialect.PostgreSql);
        var catalog = new EditCatalogTable(
            "public",
            "cdanot",
            EditTableKind.Table,
            100,
            OneAtATime: false,
            [
                new ColumnInfo("id", "uuid", false, true, 1, null, null, "Identificador único"),
                new ColumnInfo("not_nront", "bigint", false, false, 2, null, null, "Número da nota fiscal")
            ],
            [new EditKey("pk_cdanot", true, ["id"])]);

        var resolved = EditTargetResolver.Resolve(
            ESqlDialect.PostgreSql,
            source,
            [
                new QueryColumn("id", "uuid", "text", new ColumnOrigin(100, 1)),
                new QueryColumn("not_nront", "bigint", "number", new ColumnOrigin(100, 2))
            ],
            [catalog]);

        Assert.True(resolved.IsSuccess);
        var dto = resolved.Value.ToDto();
        Assert.Equal("Identificador único", dto.Columns[0].Comment);
        Assert.Equal("Número da nota fiscal", dto.Columns[1].Comment);
    }

    [Trait("ExecutionPlan", "Informix")]
    [Fact(DisplayName = "OK Informix: ParseInformixExplain isola o último bloco QUERY, monta árvore de junções, mescla Query statistics e gera insights")]
    public void ParseInformixExplain_ShouldParseSqexplainOutWithStatsAndInsights()
    {
        const string sqexplain = """
            QUERY: (OPTIMIZATION TIMESTAMP: 12-21-2026 14:00:00)
            ------
            SELECT 1 FROM systables

            Estimated Cost: 1
            Estimated # of Rows Returned: 1

              1) informix.systables: INDEX PATH

            QUERY: (OPTIMIZATION TIMESTAMP: 12-21-2026 15:30:12)
            ------
            SELECT p.id, c.nome
              FROM pedidos p
              JOIN clientes c ON c.id = p.cliente_id
             WHERE p.status = 'ABERTO'
             ORDER BY p.criado_em DESC

            Estimated Cost: 1248
            Estimated # of Rows Returned: 420
            Temporary Files Required For: Order By

              1) informix.pedidos: SEQUENTIAL SCAN

                    Filters: informix.pedidos.status = 'ABERTO'

              2) informix.clientes: AUTOINDEX PATH

                (1) Index Name: (Autoindex)
                    Index Keys: id   (Key-Only)  (Serial, fragments: ALL)
                    Lower Index Filter: informix.clientes.id = informix.pedidos.cliente_id
            NESTED LOOP JOIN

            Query statistics:
            -----------------

              Table map :
              ----------------------------
              Internal name     Table name
              ----------------------------
              t1                pedidos
              t2                clientes

              type     table  rows_prod  est_rows  rows_scan  time       est_cost
              -------------------------------------------------------------------
              scan     t1     1850       420       95000      00:00.41   1200

              type     table  rows_prod  est_rows  rows_scan  time       est_cost
              -------------------------------------------------------------------
              scan     t2     1850       1         1850       00:00.04   48

              type     rows_prod  est_rows  time       est_cost
              -------------------------------------------------
              nljoin   1850       420       00:00.46   1248
            """;

        var built = ExecutionPlanBuilder.Build(EDatabaseEngine.Informix, "SELECT * FROM pedidos", new ExplainOptions());
        Assert.True(built.IsSuccess);
        Assert.Equal("informix", built.Value.Format);

        var parsed = ExecutionPlanBuilder.ParseInformixExplain(sqexplain, "SET EXPLAIN ON; SELECT ...", 512);

        Assert.Equal(EDatabaseEngine.Informix, parsed.Engine);
        Assert.Equal(1248, parsed.Summary.TotalCost);
        Assert.Equal(420, parsed.Summary.PlanRows);
        Assert.Equal(1850, parsed.Summary.ActualRows);
        Assert.NotNull(parsed.Summary.ExecutionTimeMs);
        Assert.DoesNotContain("SELECT 1 FROM systables", parsed.RawPlan);

        var root = Assert.Single(parsed.Nodes);
        Assert.Contains("Order By", root.NodeType);
        var join = Assert.Single(root.Children);
        Assert.Equal("Nested Loop Join", join.NodeType);
        Assert.Equal(2, join.Children.Count);

        var pedidos = join.Children[0];
        Assert.Equal("Sequential Scan", pedidos.NodeType);
        Assert.Equal("informix.pedidos", pedidos.Entity);
        Assert.Equal(1850, pedidos.ActualRows);
        Assert.Equal(410, pedidos.ActualTotalTimeMs);
        Assert.Contains("status = 'ABERTO'", pedidos.Condition);

        var clientes = join.Children[1];
        Assert.Equal("Autoindex Path", clientes.NodeType);

        Assert.Contains(parsed.Insights, i => i.Code == "SEQ_SCAN");
        Assert.Contains(parsed.Insights, i => i.Code == "INFORMIX_AUTOINDEX");
        Assert.Contains(parsed.Insights, i => i.Code == "TEMP_SPILL");
        Assert.Contains(parsed.Insights, i => i.Code == "HIGH_FILTER_DISCARD");
    }

    [Trait("ExecutionPlan", "Informix")]
    [Fact(DisplayName = "OK Informix: ParseInformixSysSqExplain constrói árvore SMI, taxa de cache e dicas quando FILETOCLOB não está disponível")]
    public void ParseInformixSysSqExplain_ShouldBuildMetricsAndInsights()
    {
        var row = new ExecutionPlanBuilder.InformixSysSqExplainRow(
            EstimatedCost: 980,
            EstimatedRows: 3500,
            SequentialScans: 2,
            IndexScans: 1,
            AutoIndexScans: 1,
            KeyOnlyScans: 1,
            SortScans: 0,
            MergeJoins: 0,
            DynamicHashJoins: 1,
            TempFiles: 1,
            TempViews: 0,
            RemoteSql: 0,
            SecondaryThreads: 2,
            Executions: 1,
            CumulativeTimeSeconds: 0.75,
            BufferReads: 1000,
            PageReads: 120,
            BufferWrites: 0,
            PageWrites: 0,
            TotalSorts: 1,
            DiskSorts: 1,
            MaxSortSpace: 4096,
            StatementFlag: "SELECT",
            SqlStatement: "SELECT * FROM pedidos");

        var parsed = ExecutionPlanBuilder.ParseInformixSysSqExplain(row, "SET EXPLAIN ON; SELECT * FROM pedidos", 780);

        Assert.Equal("informix-smi", parsed.Format);
        Assert.Equal(980, parsed.Summary.TotalCost);
        Assert.Equal(750, parsed.Summary.ExecutionTimeMs);
        Assert.Equal(880, parsed.Summary.SharedHitBlocks);
        Assert.Equal(120, parsed.Summary.SharedReadBlocks);
        Assert.Equal(1, parsed.Summary.TempWrittenBlocks);

        var root = Assert.Single(parsed.Nodes);
        Assert.Contains(root.Children, c => c.NodeType == "Sequential Scan");
        Assert.Contains(root.Children, c => c.NodeType == "Autoindex Path");
        Assert.Contains(root.Children, c => c.NodeType == "Disk Sort");
        Assert.Contains(parsed.Insights, i => i.Code == "SEQ_SCAN");
        Assert.Contains(parsed.Insights, i => i.Code == "INFORMIX_AUTOINDEX");
        Assert.Contains(parsed.Insights, i => i.Code == "TEMP_SPILL");
    }
}
