using Prism.Infrastructure.Databases.Clients;

namespace Prism.UnitTesting.Databases;

/// <summary>RN-TX-004: o que o controle de transação digitado faz no Commit manual, na forma de cada banco, e o que o PostgreSQL só roda fora de transação.</summary>
public sealed class SqlTextTransactionControlTests
{
    [Trait("SqlText", "TransactionControlOf")]
    [Fact(DisplayName = "OK COMMIT e ROLLBACK, com WORK, TRANSACTION e AND NO CHAIN, são os botões")]
    public void TransactionControlOf_ShouldReadCommitAndRollback()
    {
        //Arrange
        var commits = new[] { "COMMIT", "commit work", "COMMIT TRANSACTION;", "END", "COMMIT AND NO CHAIN", "-- confirma\nCOMMIT WORK AND NO CHAIN" };
        var rollbacks = new[] { "ROLLBACK", "rollback work", "ROLLBACK TRANSACTION", "ABORT", ";ROLLBACK;" };

        //Act
        var readCommits = commits.Select(sql => SqlText.TransactionControlOf(sql, ESqlDialect.PostgreSql)).Distinct().ToArray();
        var readRollbacks = rollbacks.Select(sql => SqlText.TransactionControlOf(sql, ESqlDialect.PostgreSql)).Distinct().ToArray();

        //Assert
        Assert.Equal([ETransactionControl.Commit], readCommits);
        Assert.Equal([ETransactionControl.Rollback], readRollbacks);
    }

    [Trait("SqlText", "TransactionControlOf")]
    [Fact(DisplayName = "OK os pontos de salvamento de cada banco vão ao banco, e o BEGIN e as formas que nunca valem não")]
    public void TransactionControlOf_ShouldReadSavepointsBeginAndTheFormsThatNeverGo()
    {
        //Act
        var read = new[]
        {
            SqlText.TransactionControlOf("SAVEPOINT a", ESqlDialect.PostgreSql),
            SqlText.TransactionControlOf("RELEASE SAVEPOINT a", ESqlDialect.Db2),
            SqlText.TransactionControlOf("SAVEPOINT a ON ROLLBACK RETAIN CURSORS", ESqlDialect.Db2),
            SqlText.TransactionControlOf("ROLLBACK TO SAVEPOINT a", ESqlDialect.Db2),
            SqlText.TransactionControlOf("{ volta } ROLLBACK WORK TO SAVEPOINT a", ESqlDialect.Informix),
            SqlText.TransactionControlOf("BEGIN WORK", ESqlDialect.Informix),
            SqlText.TransactionControlOf("START TRANSACTION", ESqlDialect.PostgreSql),
            SqlText.TransactionControlOf("COMMIT AND CHAIN", ESqlDialect.PostgreSql),
            SqlText.TransactionControlOf("COMMIT PREPARED 'lote'", ESqlDialect.PostgreSql),
            SqlText.TransactionControlOf("PREPARE TRANSACTION 'lote'", ESqlDialect.PostgreSql),
            SqlText.TransactionControlOf("BEGIN ATOMIC UPDATE t SET a = 1; END", ESqlDialect.Db2),
            SqlText.TransactionControlOf("SELECT 'COMMIT'", ESqlDialect.PostgreSql)
        };

        //Assert
        Assert.Equal(
        [
            ETransactionControl.Savepoint, ETransactionControl.Savepoint, ETransactionControl.Savepoint, ETransactionControl.RollbackToSavepoint, ETransactionControl.RollbackToSavepoint,
            ETransactionControl.Begin, ETransactionControl.Begin, ETransactionControl.Never, ETransactionControl.Never, ETransactionControl.Never,
            ETransactionControl.None, ETransactionControl.None
        ], read);
    }

    /// <summary>RN-SQL-003: o `BEGIN` que engolisse o que vem depois responderia "ok" sem o executar.</summary>
    [Trait("SqlText", "TransactionControlOf")]
    [Theory(DisplayName = "Erro o BEGIN com outro comando depois, sem ponto e vírgula, não vale como BEGIN")]
    [InlineData("PostgreSql", "BEGIN INSERT INTO t VALUES (1)")]
    [InlineData("PostgreSql", "BEGIN TRANSACTION\nUPDATE t SET a = 1")]
    [InlineData("PostgreSql", "START TRANSACTION READ WRITE DELETE FROM t")]
    [InlineData("MySql", "START TRANSACTION INSERT INTO t VALUES (1)")]
    [InlineData("MySql", "BEGIN WORK SELECT 1")]
    [InlineData("Sqlite", "BEGIN INSERT INTO t VALUES (1)")]
    [InlineData("Sqlite", "BEGIN IMMEDIATE TRANSACTION DELETE FROM t")]
    [InlineData("DuckDb", "BEGIN TRANSACTION\nINSERT INTO t VALUES (1)")]
    [InlineData("Informix", "BEGIN WORK INSERT INTO t VALUES (1)")]
    [InlineData("Db2", "BEGIN WORK DELETE FROM t")]
    public void TransactionControlOf_ShouldNotSwallowWhatComesAfterBegin(string dialect, string sql)
        => Assert.Equal(ETransactionControl.Never, SqlText.TransactionControlOf(sql, Enum.Parse<ESqlDialect>(dialect)));

    [Trait("SqlText", "TransactionControlOf")]
    [Theory(DisplayName = "OK o BEGIN com as opções dele, ou com o ponto e vírgula depois, continua sendo o BEGIN")]
    [InlineData("PostgreSql", "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY, NOT DEFERRABLE")]
    [InlineData("PostgreSql", "BEGIN; INSERT INTO t VALUES (1)")]
    [InlineData("PostgreSql", ";; begin /* DELETE */ transaction -- INSERT")]
    [InlineData("MySql", "START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY")]
    [InlineData("Sqlite", "BEGIN EXCLUSIVE TRANSACTION")]
    [InlineData("DuckDb", "BEGIN TRANSACTION READ ONLY")]
    [InlineData("Informix", "BEGIN WORK WITHOUT REPLICATION")]
    [InlineData("SqlServer", "BEGIN TRAN")]
    [InlineData("SqlServer", "BEGIN TRANSACTION;")]
    [InlineData("SqlServer", "begin tran carga")]
    [InlineData("SqlServer", "BEGIN TRAN [minha carga]")]
    [InlineData("SqlServer", "BEGIN TRAN @nome")]
    [InlineData("SqlServer", "BEGIN TRAN carga WITH MARK 'antes da carga'")]
    [InlineData("SqlServer", "BEGIN DISTRIBUTED TRAN")]
    [InlineData("SqlServer", ";BEGIN TRAN carga;;")]
    public void TransactionControlOf_ShouldKeepTheOptionsOfBegin(string dialect, string sql)
        => Assert.Equal(ETransactionControl.Begin, SqlText.TransactionControlOf(sql, Enum.Parse<ESqlDialect>(dialect)));

    /// <summary>O lote do SQL Server não pede `;` entre os comandos, e vai inteiro ao banco, com `;` ou sem.</summary>
    [Trait("SqlText", "IsTransactionControl")]
    [Theory(DisplayName = "OK no SQL Server o lote que começa por BEGIN TRAN e continua não é controle de transação")]
    [InlineData("BEGIN TRAN INSERT INTO t VALUES (1) ROLLBACK")]
    [InlineData("BEGIN TRANSACTION\nUPDATE t SET a = 1\nCOMMIT")]
    [InlineData("BEGIN TRAN carga\nDELETE FROM t\nCOMMIT TRAN carga")]
    [InlineData("BEGIN TRAN @nome DELETE FROM t")]
    [InlineData("BEGIN TRAN carga WITH MARK DELETE FROM t")]
    [InlineData("BEGIN TRAN carga WITH x AS (SELECT 1 AS a) INSERT INTO t SELECT a FROM x")]
    [InlineData("BEGIN DISTRIBUTED TRAN UPDATE t SET a = 1")]
    [InlineData("BEGIN TRAN CHECKPOINT")]
    [InlineData("BEGIN TRAN; INSERT INTO t VALUES (1)")]
    [InlineData("BEGIN TRANSACTION; INSERT INTO t VALUES (2); COMMIT")]
    [InlineData("BEGIN TRANSACTION; COMMIT")]
    [InlineData("BEGIN TRAN carga; DELETE FROM t; COMMIT")]
    [InlineData("BEGIN TRY SELECT 1 END TRY BEGIN CATCH SELECT 2 END CATCH")]
    public void IsTransactionControl_ShouldLetTheSqlServerBatchGo(string sql)
        => Assert.False(SqlText.IsTransactionControl(sql, ESqlDialect.SqlServer));

    [Trait("SqlText", "RunsOnlyOutsideTransaction")]
    [Fact(DisplayName = "OK os comandos que o PostgreSQL não aceita dentro de transação são reconhecidos, e os parecidos não")]
    public void RunsOnlyOutsideTransaction_ShouldRecognizeTheListOfTheRule()
    {
        //Arrange
        var outside = new[] { "VACUUM", "vacuum analyze loja.pedido", "CREATE DATABASE outro", "DROP DATABASE outro", "CREATE TABLESPACE t LOCATION '/x'", "ALTER SYSTEM SET work_mem = '8MB'", "CREATE INDEX CONCURRENTLY i ON t (a)", "CREATE UNIQUE INDEX CONCURRENTLY i ON t (a)", "DROP INDEX CONCURRENTLY i", "REINDEX TABLE CONCURRENTLY t", "REINDEX DATABASE loja" };
        var inside = new[] { "CREATE INDEX i ON t (a)", "DROP INDEX i", "REINDEX TABLE t", "ALTER TABLE t ADD c INT", "SELECT 'VACUUM'", "CREATE TABLE database (a INT)" };

        //Act
        var recognized = outside.Where(SqlText.RunsOnlyOutsideTransaction).ToArray();
        var wrong = inside.Where(SqlText.RunsOnlyOutsideTransaction).ToArray();

        //Assert
        Assert.Equal(outside, recognized);
        Assert.Empty(wrong);
    }
}
