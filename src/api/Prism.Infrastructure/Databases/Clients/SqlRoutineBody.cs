namespace Prism.Infrastructure.Databases.Clients;

/// <summary>
/// O corpo de um comando que pode ter `;` dentro (RN-SQL-001): onde a rotina, o gatilho e o bloco de cada banco começam e acabam. Há um novo a cada comando, e ele
/// recebe os pedaços do comando, `;` inclusive, em maiúsculas (<see cref="SqlText"/>). É o par de `sql-routine-body.ts`, na tela, que tem de contar igual: os dois leem a
/// mesma fixture (`src/test-fixtures/statements/routines.json`), e mudar um é mudar o outro.
///
/// Na dúvida, separa: o corpo que chega ao fim do comando sem se fechar (<see cref="IsUnfinished"/>) devolve todos os `;` que segurou, porque um `DROP` tomado por corpo
/// passaria sem a confirmação de irreversível, e um comando a mais só é recusado.
/// </summary>
internal abstract class SqlRoutineBody
{
    /// <summary>Um `;` agora ainda é do corpo, e não separa?</summary>
    public abstract bool IsOpen { get; }

    /// <summary>O corpo começou e o fim dele não apareceu até aqui?</summary>
    public virtual bool IsUnfinished => IsOpen;

    /// <summary>O `;` que acabou de fechar o comando faz parte dele e vai ao banco (Oracle)?</summary>
    public virtual bool KeepsSemicolon => false;

    /// <summary>Lê o próximo pedaço do comando.</summary>
    public abstract void Next(string token);

    /// <summary>
    /// O corpo como cada banco o escreve. No DuckDB e no ClickHouse a função é uma expressão ou uma consulta, sem `;` dentro. O Db2 tem duas leituras
    /// (<see cref="SqlText.HasSeveralStatements"/>), e aqui fica a do banco.
    /// </summary>
    public static SqlRoutineBody Of(ESqlDialect dialect)
        => dialect switch
        {
            ESqlDialect.PostgreSql => new SqlStandardBody(triggers: false),
            ESqlDialect.Sqlite or ESqlDialect.DuckDb or ESqlDialect.ClickHouse => new SqlStandardBody(triggers: true),
            ESqlDialect.Informix => new SqlInformixBody(),
            ESqlDialect.MySql => new SqlMySqlBody(),
            ESqlDialect.Oracle or ESqlDialect.Firebird => new SqlBlockBody(dialect == ESqlDialect.Oracle),
            _ => new SqlEndlessBody(sqlServer: dialect == ESqlDialect.SqlServer)
        };

    protected static bool IsRoutine(string token)
        => token is "PROCEDURE" or "FUNCTION";

    /// <summary>
    /// Um bloco aberto. `Declarations` vai do `AS` (ou do `DECLARE`) até o `BEGIN`, que o torna um `Begin`; `Package` é o corpo de um package ou de um tipo, em que o
    /// `BEGIN` que não é de uma rotina dele só o inicia, sem `END` próprio; `Compound` é o gatilho composto do Oracle. O `Case` é o comando, que acaba no `END CASE`, e o
    /// `Value`, a expressão, que acaba no `END`.
    /// </summary>
    protected enum EBlock
    {
        None,
        Declarations,
        Package,
        Compound,
        Begin,
        Value,
        If,
        Case,
        Loop,
        Repeat,
        While,
        For
    }

    /// <summary>O bloco que a palavra abre, dos que repetem o próprio nome depois do `END` (`END IF`), ou nenhum.</summary>
    protected static EBlock NamedBlock(string token)
        => token switch
        {
            "IF" => EBlock.If,
            "CASE" => EBlock.Case,
            "LOOP" => EBlock.Loop,
            "REPEAT" => EBlock.Repeat,
            "WHILE" => EBlock.While,
            "FOR" => EBlock.For,
            _ => EBlock.None
        };

    /// <summary>Os blocos abertos, um dentro do outro.</summary>
    protected sealed class Blocks
    {
        private readonly List<EBlock> _open = [];

        public int Count => _open.Count;

        public EBlock Top
        {
            get => _open.Count == 0 ? EBlock.None : _open[^1];
            set => _open[^1] = value;
        }

        public void Push(EBlock block)
            => _open.Add(block);

        public EBlock Pop()
        {
            var top = Top;
            if (_open.Count > 0)
                _open.RemoveAt(_open.Count - 1);

            return top;
        }
    }
}

/// <summary>
/// O texto que começa por estas palavras é um comando só até o fim, e não há fim a procurar: no SQL Server o resto do lote é o corpo; no Db2 o driver da IBM manda inteiro
/// o que começa assim, e o banco recusa, sem executar nada, o que vier depois do fim do bloco. No Db2 também a rotina acrescentada a um módulo (`ALTER MODULE ... ADD` ou
/// `PUBLISH PROCEDURE` ou `FUNCTION`).
/// </summary>
internal sealed class SqlEndlessBody(bool sqlServer) : SqlRoutineBody
{
    private readonly List<string> _words = [];
    private string _previous = string.Empty;
    private bool _block;

    public override bool IsOpen => _block;

    public override bool IsUnfinished => false;

    public override void Next(string token)
    {
        if (_block || token == ";")
            return;

        if (_words.Count < 4)
        {
            _words.Add(token);
            _block = sqlServer
                ? _words is ["BEGIN"]
                    or ["CREATE" or "ALTER", "PROC" or "PROCEDURE" or "FUNCTION" or "TRIGGER"]
                    or ["CREATE", "OR", "ALTER", "PROC" or "PROCEDURE" or "FUNCTION" or "TRIGGER"]
                : _words is ["BEGIN"] or ["CREATE", "PROCEDURE" or "FUNCTION" or "TRIGGER"] or ["CREATE", "OR", "REPLACE", "PROCEDURE" or "FUNCTION" or "TRIGGER"];
        }

        _block |= !sqlServer && _words is ["ALTER", "MODULE", ..] && IsRoutine(token) && _previous is "ADD" or "PUBLISH";
        _previous = token;
    }
}

/// <summary>
/// Informix: `CREATE [OR REPLACE] [DBA] PROCEDURE|FUNCTION` vai até o `END PROCEDURE` ou o `END FUNCTION`, e depois dele o `;` volta a separar. A rotina externa
/// (`EXTERNAL NAME '...'` antes do primeiro `;`) não tem corpo nem fim, e nela todo `;` separa. O gatilho do Informix não tem `;` no corpo, e o `BEGIN` não abre bloco.
/// </summary>
internal sealed class SqlInformixBody : SqlRoutineBody
{
    private readonly List<string> _words = [];
    private bool _routine;
    private bool _header = true;
    private string _previous = string.Empty;
    private string _before = string.Empty;

    public override bool IsOpen => _routine;

    public override void Next(string token)
    {
        if (_words.Count < 2 && token is not (";" or "OR" or "REPLACE" or "DBA"))
        {
            _words.Add(token);
            _routine = _words is ["CREATE", "PROCEDURE" or "FUNCTION"];
        }
        else if ((_previous == "END" && IsRoutine(token)) || (_header && token == "'" && _previous == "NAME" && _before == "EXTERNAL"))
            _routine = false;

        if (token == ";" && _words.Count > 0)
            _header = false;

        _before = _previous;
        _previous = token;
    }
}

/// <summary>
/// O corpo de um `BEGIN ... END` só, em que o outro `END` é o do `CASE`, pela regra do `psql`: dentro do comando, o `BEGIN` soma um à profundidade, o `CASE` soma um quando
/// ela já passa de zero e o `END` tira um; o `;` só separa com a profundidade em zero. São a rotina com `BEGIN ATOMIC ... END` do PostgreSQL e o gatilho do SQLite. O que
/// está entre parênteses não conta: `begin` é palavra não reservada e serve de nome de parâmetro (`f(begin int)`).
/// </summary>
internal sealed class SqlStandardBody(bool triggers) : SqlRoutineBody
{
    private readonly List<string> _words = [];
    private bool _routine;
    private int _depth;
    private int _parentheses;

    public override bool IsOpen => _depth > 0;

    public override void Next(string token)
    {
        if (token == "(")
            _parentheses++;
        else if (token == ")")
            _parentheses = Math.Max(_parentheses - 1, 0);

        // Só as palavras: o que está entre aspas e os sinais não contam.
        if (!SqlText.IsWordCharacter(token[0]))
            return;

        if (_words.Count < 4 && !_routine)
        {
            _words.Add(token);
            _routine = triggers
                ? _words is ["CREATE", "TRIGGER"] or ["CREATE", "TEMP" or "TEMPORARY", "TRIGGER"] or ["CREATE", "OR", "REPLACE", "TRIGGER"]
                : _words is ["CREATE", "FUNCTION" or "PROCEDURE"] or ["CREATE", "OR", "REPLACE", "FUNCTION" or "PROCEDURE"];
        }

        if (!_routine || _parentheses > 0)
            return;

        if (token == "BEGIN" || (token == "CASE" && _depth > 0))
            _depth++;
        else if (token == "END" && _depth > 0)
            _depth--;
    }
}

/// <summary>
/// MySQL e MariaDB: `CREATE [DEFINER=...] PROCEDURE|FUNCTION|TRIGGER|EVENT ...`, com uma pilha dos blocos abertos até o `END` do primeiro. A palavra que abre um bloco só
/// abre onde um comando pode começar (<see cref="_starts"/>): depois do cabeçalho, do `BEGIN`, do `;`, do `THEN`, do `ELSE` e do `DO` de um bloco, de um rótulo e das
/// condições de um `HANDLER`. No resto ela é outra coisa: a função `IF(…)`, o `IF EXISTS`, o `CASE` de uma expressão, uma coluna chamada `end`. O corpo que é um comando só,
/// sem bloco, acaba no primeiro `;`.
///
/// No `sql_mode=ORACLE` do MariaDB há declarações com `;` entre o `AS` (ou o `IS`) e o `BEGIN`, o `WHILE` e o `FOR` acabam no `END LOOP`, e o package vai do `AS` dele até o
/// `END`.
/// </summary>
internal sealed class SqlMySqlBody : SqlRoutineBody
{
    private enum EPhase
    {
        Start,
        Create,
        Name,
        Header,
        Command,
        Done
    }

    private readonly Blocks _blocks = new();
    private EPhase _phase = EPhase.Start;
    private string _kind = string.Empty;

    /// <summary>Um comando pode começar no próximo pedaço.</summary>
    private bool _starts;

    /// <summary>O pedaço de antes pode ser um rótulo (`l:`).</summary>
    private bool _label;

    /// <summary>No rótulo do `sql_mode=ORACLE` (`&lt;&lt;l&gt;&gt;`).</summary>
    private bool _angled;

    /// <summary>O bloco que o `END` de antes fechou.</summary>
    private EBlock _ended;

    /// <summary>Nas condições de um `HANDLER FOR`: esperando uma.</summary>
    private bool _conditionExpected;

    /// <summary>Nas condições de um `HANDLER FOR`: depois de uma.</summary>
    private bool _conditionRead;

    /// <summary>Depois do `UNTIL` de um `REPEAT`, em que o `END` vem sem `;` antes.</summary>
    private bool _until;

    /// <summary>No cabeçalho de uma rotina de dentro do package.</summary>
    private bool _unit;

    /// <summary>A função tem `RETURNS`; a do `sql_mode=ORACLE` escreve `RETURN`.</summary>
    private bool _returns;

    /// <summary>Um `END` que não fecha o que estava aberto: a leitura se perdeu.</summary>
    private bool _lost;

    private int _parentheses;
    private string _previous = string.Empty;

    public override bool IsOpen => _blocks.Count > 0 || _lost;

    public override void Next(string token)
    {
        if (token == "(")
            _parentheses++;
        else if (token == ")")
            _parentheses = Math.Max(_parentheses - 1, 0);

        Read(token);
        _previous = token;
    }

    private void Read(string token)
    {
        var labeled = _label;
        _label = false;

        if (_ended != EBlock.None)
        {
            var ended = _ended;
            _ended = EBlock.None;
            if (ended is EBlock.If or EBlock.Case or EBlock.Loop or EBlock.Repeat or EBlock.While or EBlock.For)
            {
                _lost |= NamedBlock(token) != ended;
                return;
            }
        }

        if (labeled && token == ":")
        {
            Begins();
            return;
        }

        switch (_phase)
        {
            case EPhase.Start:
                if (token != ";")
                    _phase = token == "CREATE" ? EPhase.Create : EPhase.Done;
                break;
            case EPhase.Create:
                ReadKind(token);
                break;
            case EPhase.Name:
                if (token is not ("IF" or "NOT" or "EXISTS") && !(token == "BODY" && _kind == "PACKAGE"))
                    _phase = token == ";" ? EPhase.Done : EPhase.Header;
                break;
            case EPhase.Header:
                if (token == ";" && _parentheses == 0)
                    _phase = EPhase.Done;
                else
                    ReadHeader(token);
                break;
            case EPhase.Command:
                ReadBody(token);
                break;
            default:
                // Outra rotina sem o `;` antes: o corpo dela também não se divide.
                if (token != "CREATE" || _kind.Length == 0)
                    break;
                _phase = EPhase.Create;
                _returns = false;
                break;
        }
    }

    private void Begins()
    {
        _phase = EPhase.Command;
        _starts = true;
    }

    /// <summary>Entre o `CREATE` e o tipo do objeto só vêm modificadores e o nome de quem cria: a coluna `function` de uma visão não faz dela uma rotina.</summary>
    private void ReadKind(string token)
    {
        if (_previous is "=" or "@" or "." || token is "OR" or "REPLACE" or "AGGREGATE" or "DEFINER" or "=" or "@" or "." or "(" or ")" or "CURRENT_USER" or "CURRENT_ROLE")
            return;

        _kind = token is "PROCEDURE" or "FUNCTION" or "TRIGGER" or "EVENT" or "PACKAGE" ? token : string.Empty;
        _phase = _kind.Length == 0 ? EPhase.Done : EPhase.Name;
    }

    /// <summary>No cabeçalho, até onde o primeiro comando do corpo começa.</summary>
    private void ReadHeader(string token)
    {
        if (_parentheses > 0 || token is ")" or "." || _previous == ".")
            return;

        if (_kind == "EVENT")
        {
            if (token == "DO")
                Begins();
        }
        else if (_kind == "TRIGGER")
        {
            if (token == "ROW" && _previous == "EACH")
                Begins();
        }
        else if (_kind == "PACKAGE")
        {
            if (token is not ("AS" or "IS"))
                return;
            _blocks.Push(EBlock.Package);
            Begins();
        }
        else if (token == "RETURNS")
            _returns = true;
        else if (_previous == "RETURNS")
            return;
        else if (token is "AS" or "IS" && !_returns)
        {
            _blocks.Push(EBlock.Declarations);
            Begins();
        }
        else if (token == ":")
            Begins();
        else if (StartsACommand(token) && (token != "RETURN" || _returns) && (token != "SET" || _previous is not ("CHARACTER" or "CHAR")))
        {
            Begins();
            ReadCommand(token);
        }
    }

    /// <summary>
    /// As palavras que começam o corpo de uma rotina: ali o cabeçalho acaba. Sem uma delas aqui, o `IF` de `DROP TABLE IF EXISTS` seria tomado pelo primeiro comando.
    /// </summary>
    private static bool StartsACommand(string token)
        => token is "BEGIN" or "IF" or "CASE" or "LOOP" or "WHILE" or "REPEAT" or "FOR" or "RETURN"
            or "SELECT" or "INSERT" or "REPLACE" or "UPDATE" or "DELETE" or "WITH" or "VALUES" or "CALL" or "DO" or "SET" or "CREATE" or "ALTER" or "DROP" or "TRUNCATE" or "RENAME"
            or "PREPARE" or "EXECUTE" or "DEALLOCATE" or "SIGNAL" or "RESIGNAL" or "GET" or "OPEN" or "FETCH" or "CLOSE" or "LEAVE" or "ITERATE"
            or "START" or "COMMIT" or "ROLLBACK" or "SAVEPOINT" or "RELEASE" or "XA" or "LOCK" or "UNLOCK" or "GRANT" or "REVOKE" or "SHOW" or "EXPLAIN" or "DESCRIBE" or "DESC"
            or "ANALYZE" or "CHECK" or "CHECKSUM" or "OPTIMIZE" or "REPAIR" or "FLUSH" or "RESET" or "KILL" or "HANDLER" or "CACHE" or "LOAD" or "INSTALL" or "UNINSTALL" or "PURGE"
            or "CHANGE" or "STOP";

    /// <summary>A primeira palavra de um comando.</summary>
    private void ReadCommand(string token)
    {
        var top = _blocks.Top;
        _starts = token is "BEGIN" or "LOOP" or "REPEAT";

        if (token == "BEGIN")
        {
            if (top is EBlock.Declarations or EBlock.Package)
                _blocks.Top = EBlock.Begin;
            else
                _blocks.Push(EBlock.Begin);
        }
        else if (NamedBlock(token) is not EBlock.None and var block)
            _blocks.Push(block);
        else if (token == "DECLARE" && top == EBlock.None)
            _blocks.Push(EBlock.Declarations);
        else if (token == "UNTIL")
            _until = true;
        else if (top == EBlock.Package && IsRoutine(token))
            _unit = true;
        else if (token == "<")
            _angled = true;
        else
            _label = true;

        // O corpo é um comando só, a não ser que isto seja o rótulo dele.
        if (_blocks.Count == 0)
            _phase = EPhase.Done;
    }

    /// <summary>Dentro do corpo.</summary>
    private void ReadBody(string token)
    {
        var top = _blocks.Top;

        if (_conditionExpected)
        {
            // `SQLSTATE [VALUE] '...'` e `NOT FOUND` são mais de um pedaço.
            _conditionRead = token is not ("SQLSTATE" or "NOT") && !(token == "VALUE" && _previous == "SQLSTATE");
            _conditionExpected = !_conditionRead;
            return;
        }

        if (_conditionRead)
        {
            _conditionRead = false;
            _conditionExpected = token == ",";
            if (_conditionExpected)
                return;
            _starts = true;
        }

        if (token == "END" && _previous != "." && (_starts || _until || top == EBlock.Value))
        {
            _ended = _blocks.Pop();
            _lost |= _ended == EBlock.Declarations;
            _starts = false;

            // O `CASE` da condição do `UNTIL` acaba antes dela.
            _until &= _ended == EBlock.Value;
            if (_blocks.Count == 0)
                _phase = EPhase.Done;
        }
        else if (token == ";")
        {
            _starts = true;
            _unit = _angled = _until = false;
        }
        else if (token is "THEN" or "ELSE")
            _starts = top != EBlock.Value;
        else if (_starts)
        {
            // `FOR EACH ROW FOLLOWS outro`: o corpo vem depois do nome.
            if (_blocks.Count == 0 && ((_previous == "ROW" && token is "FOLLOWS" or "PRECEDES") || _previous is "FOLLOWS" or "PRECEDES"))
                return;
            ReadCommand(token);
        }
        else if (token == "CASE")
            _blocks.Push(EBlock.Value);
        else if (token == "DO" && top is EBlock.While or EBlock.For)
            _starts = true;
        else if (token == "LOOP" && top is EBlock.While or EBlock.For)
        {
            _blocks.Top = EBlock.Loop;
            _starts = true;
        }
        else if (token == "FOR" && _previous == "HANDLER")
            _conditionExpected = true;
        else if (_angled && token == ">" && _previous == ">")
        {
            _angled = false;
            _starts = true;
        }
        else if (_unit && _parentheses == 0 && token is "AS" or "IS")
        {
            _unit = false;
            _blocks.Push(EBlock.Declarations);
            _starts = true;
        }
    }
}

/// <summary>
/// Oracle e Firebird: a rotina, o gatilho, o package e o bloco solto, com uma pilha dos blocos abertos até o `END` do primeiro. Ali as palavras que abrem um bloco são
/// reservadas, e abrem onde estiverem: `BEGIN` e `CASE` e, no Oracle, `IF`, `LOOP` e o `DECLARE` de um bloco de dentro. No Firebird o `IF`, o `WHILE` e o `FOR` não têm
/// `END` próprio. Entre o `AS` (ou o `IS`) e o `BEGIN` há declarações com `;`, também com outras rotinas dentro.
///
/// O comando só acaba no `;` depois do `END`. A rotina sem corpo (a chamada de outra linguagem, o gatilho que é um `CALL`, o `EXTERNAL NAME` do Firebird) acaba no primeiro
/// `;`.
/// </summary>
internal sealed class SqlBlockBody(bool oracle) : SqlRoutineBody
{
    private enum EPhase
    {
        Start,
        Create,
        Header,
        Body,
        Done
    }

    private readonly Blocks _blocks = new();
    private EPhase _phase = EPhase.Start;
    private string _first = string.Empty;
    private string _kind = string.Empty;

    /// <summary>O comando é uma rotina ou um bloco.</summary>
    private bool _routine;

    /// <summary>O `;` que acaba o comando já veio.</summary>
    private bool _closed;

    /// <summary>O corpo chegou a abrir: o gatilho sem isto é um `CALL`.</summary>
    private bool _opened;

    /// <summary>O JavaScript escrito na própria função: só o banco sabe onde ele acaba.</summary>
    private bool _endless;

    /// <summary>No cabeçalho de uma rotina de dentro de outra, de um package, de um tipo ou de um gatilho composto.</summary>
    private bool _unit;

    /// <summary>Logo depois do `AS` de uma rotina.</summary>
    private bool _afterAs;

    /// <summary>A palavra depois do `AS` que pode fazer da rotina uma chamada de outra linguagem.</summary>
    private string _language = string.Empty;

    private EBlock _ended;
    private bool _lost;
    private int _parentheses;
    private string _previous = string.Empty;
    private string _before = string.Empty;

    public override bool IsOpen => _routine && !_closed;

    public override bool IsUnfinished => !_endless && (_blocks.Count > 0 || _lost);

    /// <summary>No bloco do Oracle o `;` do fim é dele: sem ele o banco recusa o bloco solto e grava a rotina inválida. Com ele, grava inválido o gatilho que é um `CALL`.</summary>
    public override bool KeepsSemicolon => oracle && _routine && (_opened || _kind != "TRIGGER");

    public override void Next(string token)
    {
        if (token == "(")
            _parentheses++;
        else if (token == ")")
            _parentheses = Math.Max(_parentheses - 1, 0);

        if (token == ";" && _blocks.Count == 0 && !_lost && !_endless)
            _closed = true;
        else
            Read(token);

        _before = _previous;
        _previous = token;
    }

    private void Read(string token)
    {
        if (_ended != EBlock.None)
        {
            var ended = _ended;
            _ended = EBlock.None;

            // `END CASE` é o fim do comando, e `END`, o da expressão: a pilha não os distingue antes dele. O `LOOP` depois de um `CASE` é o de um `WHILE`.
            if (oracle && token is "IF" or "LOOP" or "CASE" && !(ended == EBlock.Value && token == "LOOP"))
            {
                _lost |= NamedBlock(token) != (ended == EBlock.Value ? EBlock.Case : ended);
                return;
            }

            _lost |= ended is EBlock.If or EBlock.Loop;
        }

        switch (_phase)
        {
            case EPhase.Start:
                ReadStart(token);
                break;
            case EPhase.Create:
                ReadKind(token);
                break;
            case EPhase.Header:
                ReadHeader(token);
                break;
            case EPhase.Body:
                ReadBody(token);
                break;
            default:
                // Outra rotina sem o `;` antes: o corpo dela também não se divide.
                if (!_routine || _endless || !(token == "CREATE" || (oracle ? token is "BEGIN" or "DECLARE" : token is "RECREATE" or "ALTER")))
                    break;
                _kind = string.Empty;
                ReadStart(token);
                _routine = true;
                break;
        }
    }

    private void Open(EBlock block)
    {
        _blocks.Push(block);
        _phase = EPhase.Body;
        _routine = _opened = true;
    }

    /// <summary>O `AS` ou o `IS` de uma rotina.</summary>
    private void Declares()
    {
        Open(EBlock.Declarations);
        _unit = false;
        _afterAs = true;
    }

    private void ReadStart(string token)
    {
        // O rótulo do bloco, `<<nome>>`.
        if (oracle && (token is "<" or ">" || _previous == "<"))
            return;

        _first = token;
        if (token == "BEGIN")
            Open(EBlock.Begin);
        else if (oracle && token == "DECLARE")
            Open(EBlock.Declarations);
        else
            _phase = token == "CREATE" || (!oracle && token is "RECREATE" or "ALTER" or "EXECUTE") ? EPhase.Create : EPhase.Done;
    }

    /// <summary>Entre o `CREATE` e o tipo do objeto.</summary>
    private void ReadKind(string token)
    {
        if (oracle ? token is "OR" or "REPLACE" or "EDITIONABLE" or "NONEDITIONABLE" or "TYPE" : _first == "CREATE" && token is "OR" or "ALTER")
            return;

        if (_previous == "TYPE" ? token == "BODY" : _first == "EXECUTE" ? token == "BLOCK" : IsRoutine(token) || token is "TRIGGER" or "PACKAGE")
            _kind = token;

        _phase = _kind.Length == 0 ? EPhase.Done : EPhase.Header;

        // O `ALTER TRIGGER` do Firebird costuma só ligar e desligar o gatilho: só é rotina com o `AS`.
        _routine = _kind.Length > 0 && !(_first == "ALTER" && _kind == "TRIGGER");
    }

    /// <summary>No cabeçalho, até onde o corpo começa.</summary>
    private void ReadHeader(string token)
    {
        if (_parentheses > 0)
            return;

        var declares = token == "AS" || (oracle && token == "IS");
        if (!oracle)
        {
            if (token == "EXTERNAL")
                _phase = EPhase.Done;
            else if (declares)
                Declares();
        }
        else if (_kind == "TRIGGER")
        {
            if (token == "BEGIN")
                Open(EBlock.Begin);
            else if (token == "DECLARE")
                Open(EBlock.Declarations);
            else if (token == "TRIGGER" && _previous == "COMPOUND")
                Open(EBlock.Compound);
            else if (token == "CALL")
                _phase = EPhase.Done;
        }
        else if (declares && IsRoutine(_kind))
            Declares();
        else if (declares)
            Open(EBlock.Package);
    }

    private void ReadBody(string token)
    {
        var top = _blocks.Top;

        if (_language.Length > 0)
        {
            if (CallsAnotherLanguage(_language, token))
            {
                _endless = _language == "MLE" && token == "LANGUAGE";
                _blocks.Pop();
                if (_blocks.Count == 0)
                    _phase = EPhase.Done;
            }

            _language = string.Empty;
            return;
        }

        if (_afterAs)
        {
            _afterAs = false;
            if (oracle && token is "LANGUAGE" or "EXTERNAL" or "MLE")
            {
                _language = token;
                return;
            }
        }

        // Depois destes, a palavra é um nome (`:end`, `t.end`, `<<fim>>`), e não abre nem fecha nada. O `$` é o da compilação condicional do Oracle (`$IF ... $END`).
        if (_previous is ":" or "@" or "$" || (_previous == "." && _before != ".") || (_previous == "<" && _before == "<"))
            return;

        if (token == "END")
        {
            _ended = _blocks.Pop();
            _lost |= _ended == EBlock.Declarations;
            if (_blocks.Count == 0)
                _phase = EPhase.Done;
        }
        else if (token == "BEGIN")
        {
            if (top is EBlock.Declarations or EBlock.Package)
                _blocks.Top = EBlock.Begin;
            else
                _blocks.Push(EBlock.Begin);
        }
        else if (token == "CASE")
            _blocks.Push(EBlock.Value);
        else if (oracle && token is "IF" or "LOOP")
            _blocks.Push(NamedBlock(token));
        else if (oracle && token == "DECLARE")
            _blocks.Push(EBlock.Declarations);
        else if (token == ";")
            _unit = false;
        else if (top is EBlock.Declarations or EBlock.Package or EBlock.Compound && IsRoutine(token))
            _unit = true;
        else if (_unit && _parentheses == 0 && _previous != "SELF" && (token == "AS" || (oracle && token == "IS")))
            Declares();
    }

    /// <summary>O que vem depois do `AS` (ou do `IS`) da rotina do Oracle que não tem corpo: a que chama código em Java, em C ou em JavaScript. A primeira palavra sozinha é uma variável.</summary>
    private static bool CallsAnotherLanguage(string first, string second)
        => first switch
        {
            "LANGUAGE" => second is "JAVA" or "C" or "JAVASCRIPT",
            "EXTERNAL" => second is "NAME" or "LIBRARY" or "LANGUAGE" or "PARAMETERS" or "WITH" or "AGENT",
            _ => second is "MODULE" or "LANGUAGE" or "SIGNATURE"
        };
}
