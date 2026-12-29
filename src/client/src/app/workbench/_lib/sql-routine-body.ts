import type { SqlToken } from "./sql-statements";

/*
 * Os corpos com `;` dentro (RN-SQL-001): onde a rotina, o gatilho e o bloco de cada banco começam e acabam. É o par de `SqlRoutineBody.cs`, na API, que tem de contar
 * igual: os dois leem a mesma fixture (`src/test-fixtures/statements/routines.json`), e mudar um é mudar o outro.
 */

/**
 * O corpo de um comando que pode ter `;` dentro, um novo a cada comando. `next` recebe os pedaços do comando, `;` inclusive.
 *
 * Na dúvida, separa: o corpo que chega ao fim do comando sem se fechar (`unfinished`) devolve todos os `;` que segurou, porque um `DROP` tomado por corpo passaria sem a
 * confirmação de irreversível, e um comando a mais só é recusado.
 */
export type Body = {
  next: (token: SqlToken) => void;
  /** Um `;` agora ainda é do corpo, e não separa? A linha em branco também não (RN-SQL-018). */
  open: () => boolean;
  /** O corpo começou e o fim dele não apareceu até aqui? */
  unfinished: () => boolean;
  /** O `;` que acabou de fechar o comando faz parte dele e vai ao banco (Oracle)? */
  keepsSemicolon: () => boolean;
};

const never = () => false;

export const isRoutine = (kind: string | undefined) => kind === "procedure" || kind === "function";

/**
 * O texto cujas primeiras palavras são as de `opening` é um comando só até o fim, e não há fim a procurar: no SQL Server o resto do lote é o corpo; no Db2 o driver da
 * IBM manda inteiro o que começa assim, e o banco recusa, sem executar nada, o que vier depois do fim do bloco. No Db2 também a rotina acrescentada a um módulo
 * (`ALTER MODULE ... ADD` ou `PUBLISH PROCEDURE` ou `FUNCTION`).
 */
export function endlessBody(opening: RegExp, modules: boolean): () => Body {
  return () => {
    const words: string[] = [];
    let previous = "";
    let module = false;
    let block = false;

    return {
      next({ text }) {
        if (block || text === ";") return;
        if (words.length < 4) {
          words.push(text);
          block = opening.test(words.join(" "));
          module = modules && words[0] === "alter" && words[1] === "module";
        }
        if (module && isRoutine(text) && (previous === "add" || previous === "publish")) block = true;
        previous = text;
      },
      open: () => block,
      unfinished: never,
      keepsSemicolon: never,
    };
  };
}

/** O que fica entre `CREATE` e o tipo do objeto do Informix, e não conta como palavra do começo do comando. */
const beforeInformixKind = new Set([";", "or", "replace", "dba"]);

/**
 * Informix: `CREATE [OR REPLACE] [DBA] PROCEDURE|FUNCTION` vai até o `END PROCEDURE` ou o `END FUNCTION`, e depois dele o `;` volta a separar. A rotina externa
 * (`EXTERNAL NAME '...'` antes do primeiro `;`) não tem corpo nem fim, e nela todo `;` separa. O gatilho do Informix não tem `;` no corpo, e o `BEGIN` não abre bloco.
 */
export function informixBody(): Body {
  const words: string[] = [];
  let routine = false;
  let header = true;
  let previous = "";
  let before = "";

  return {
    next({ text }) {
      if (words.length < 2 && !beforeInformixKind.has(text)) {
        words.push(text);
        routine = words.length === 2 && words[0] === "create" && isRoutine(words[1]);
      } else if (previous === "end" && isRoutine(text)) routine = false;
      else if (header && text === "'" && previous === "name" && before === "external") routine = false;

      if (text === ";" && words.length > 0) header = false;
      before = previous;
      previous = text;
    },
    open: () => routine,
    unfinished: () => routine,
    keepsSemicolon: never,
  };
}

/** O começo do comando que tem `BEGIN ... END` no corpo: a rotina no padrão SQL, no PostgreSQL, e o gatilho, no SQLite. */
export const standardRoutine = /^create (?:or replace )?(?:function|procedure)$/;
export const triggerOnly = /^create (?:or replace |temp |temporary )?trigger$/;

/**
 * O corpo de um `BEGIN ... END` só, em que o outro `END` é o do `CASE`, pela regra do `psql`: dentro do comando que `opening` reconhece, o `BEGIN` soma um à
 * profundidade, o `CASE` soma um quando ela já passa de zero e o `END` tira um; o `;` só separa com a profundidade em zero. São a rotina com `BEGIN ATOMIC ... END` do
 * PostgreSQL e o gatilho do SQLite. O que está entre aspas não conta, nem o que está entre parênteses: `begin` é palavra não reservada e serve de nome de parâmetro
 * (`f(begin int)`). O `)` sem `(` antes não leva a conta abaixo de zero.
 */
export function standardBody(opening: RegExp): () => Body {
  return () => {
    const words: string[] = [];
    let routine = false;
    let depth = 0;
    let parentheses = 0;

    return {
      next({ text, word }) {
        if (!word) {
          if (text === "(") parentheses++;
          else if (text === ")" && parentheses > 0) parentheses--;
          return;
        }
        if (words.length < 4 && !routine) {
          words.push(text);
          routine = opening.test(words.join(" "));
        }

        if (!routine || parentheses > 0) return;
        if (text === "begin") depth++;
        else if (text === "case" && depth > 0) depth++;
        else if (text === "end" && depth > 0) depth--;
      },
      open: () => depth > 0,
      unfinished: () => depth > 0,
      keepsSemicolon: never,
    };
  };
}

/**
 * Um bloco aberto. `declarations` vai do `AS` (ou do `DECLARE`) até o `BEGIN`, que o torna um `begin`; `package` é o corpo de um package ou de um tipo, em que o `BEGIN`
 * que não é de uma rotina dele só o inicia, sem `END` próprio; `compound` é o gatilho composto do Oracle. O `case` é o comando, que acaba no `END CASE`, e o `value`, a
 * expressão, que acaba no `END`.
 */
type Block = "declarations" | "package" | "compound" | "begin" | "value" | "if" | "case" | "loop" | "repeat" | "while" | "for";

/** Os blocos que repetem o próprio nome depois do `END` (`END IF`). */
const namedEnds: ReadonlySet<string> = new Set<Block>(["if", "case", "loop", "repeat", "while", "for"]);

/** O que pode vir entre o `CREATE` e o tipo do objeto no MySQL e no MariaDB, além do nome de quem cria. */
const mysqlModifiers = new Set(["or", "replace", "aggregate", "definer", "=", "@", ".", "(", ")", "current_user", "current_role"]);

/**
 * As palavras que começam o corpo de uma rotina do MySQL: ali o cabeçalho acaba. Sem uma delas aqui, o `IF` de `DROP TABLE IF EXISTS` seria tomado pelo primeiro comando.
 */
const mysqlCommands = new Set([
  ...["begin", "if", "case", "loop", "while", "repeat", "for", "return"],
  ...["select", "insert", "replace", "update", "delete", "with", "values", "call", "do", "set", "create", "alter", "drop", "truncate", "rename"],
  ...["prepare", "execute", "deallocate", "signal", "resignal", "get", "open", "fetch", "close", "leave", "iterate"],
  ...["start", "commit", "rollback", "savepoint", "release", "xa", "lock", "unlock", "grant", "revoke", "show", "explain", "describe", "desc"],
  ...["analyze", "check", "checksum", "optimize", "repair", "flush", "reset", "kill", "handler", "cache", "load", "install", "uninstall", "purge", "change", "stop"],
]);

/**
 * MySQL e MariaDB: `CREATE [DEFINER=...] PROCEDURE|FUNCTION|TRIGGER|EVENT ...`, com uma pilha dos blocos abertos até o `END` do primeiro. A palavra que abre um bloco só
 * abre onde um comando pode começar (`starts`): depois do cabeçalho, do `BEGIN`, do `;`, do `THEN`, do `ELSE` e do `DO` de um bloco, de um rótulo e das condições de um
 * `HANDLER`. No resto ela é outra coisa: a função `IF(…)`, o `IF EXISTS`, o `CASE` de uma expressão, uma coluna chamada `end`. O corpo que é um comando só, sem bloco,
 * acaba no primeiro `;`.
 *
 * No `sql_mode=ORACLE` do MariaDB há declarações com `;` entre o `AS` (ou o `IS`) e o `BEGIN`, o `WHILE` e o `FOR` acabam no `END LOOP`, e o package vai do `AS` dele
 * até o `END`.
 */
export function mysqlBody(): Body {
  let phase: "start" | "create" | "name" | "header" | "command" | "done" = "start";
  let kind = "";
  const blocks: Block[] = [];
  // Um comando pode começar no próximo pedaço.
  let starts = false;
  // O pedaço de antes pode ser um rótulo (`l:`); `angled`, o do `sql_mode=ORACLE` (`<<l>>`).
  let label = false;
  let angled = false;
  // O bloco que o `END` de antes fechou.
  let ended: Block | null = null;
  // Nas condições de um `HANDLER FOR`: esperando uma, ou depois de uma.
  let condition: "expected" | "read" | null = null;
  // Depois do `UNTIL` de um `REPEAT`, em que o `END` vem sem `;` antes.
  let until = false;
  // No cabeçalho de uma rotina de dentro do package.
  let unit = false;
  // A função tem `RETURNS`; a do `sql_mode=ORACLE` escreve `RETURN`.
  let returns = false;
  // Um `END` que não fecha o que estava aberto: a leitura se perdeu.
  let lost = false;
  let parentheses = 0;
  let previous = "";

  const begins = () => {
    phase = "command";
    starts = true;
  };

  /** No cabeçalho, até onde o primeiro comando do corpo começa. */
  function readHeader(text: string) {
    if (parentheses > 0 || text === ")" || text === "." || previous === ".") return;

    if (kind === "event") {
      if (text === "do") begins();
    } else if (kind === "trigger") {
      if (text === "row" && previous === "each") begins();
    } else if (kind === "package") {
      if (text === "as" || text === "is") {
        blocks.push("package");
        begins();
      }
    } else if (text === "returns") returns = true;
    else if (previous === "returns") return;
    else if ((text === "as" || text === "is") && !returns) {
      blocks.push("declarations");
      begins();
    } else if (text === ":") begins();
    else if (mysqlCommands.has(text) && !(text === "return" && !returns) && !(text === "set" && (previous === "character" || previous === "char"))) {
      begins();
      readCommand(text);
    }
  }

  /** A primeira palavra de um comando. */
  function readCommand(text: string) {
    const top = blocks.at(-1);
    starts = text === "begin" || text === "loop" || text === "repeat";

    if (text === "begin") {
      if (top === "declarations" || top === "package") blocks[blocks.length - 1] = "begin";
      else blocks.push("begin");
    } else if (text === "if" || text === "case" || text === "loop" || text === "repeat" || text === "while" || text === "for") blocks.push(text);
    else if (text === "declare" && top === undefined) blocks.push("declarations");
    else if (text === "until") until = true;
    else if (top === "package" && isRoutine(text)) unit = true;
    else if (text === "<") angled = true;
    else label = true;

    // O corpo é um comando só, a não ser que isto seja o rótulo dele.
    if (blocks.length === 0) phase = "done";
  }

  /** Dentro do corpo. */
  function readBody(text: string) {
    const top = blocks.at(-1);

    if (condition === "expected") {
      // `SQLSTATE [VALUE] '...'` e `NOT FOUND` são mais de um pedaço.
      if (text !== "sqlstate" && text !== "not" && !(text === "value" && previous === "sqlstate")) condition = "read";
      return;
    }
    if (condition === "read") {
      condition = text === "," ? "expected" : null;
      if (condition !== null) return;
      starts = true;
    }

    if (text === "end" && previous !== "." && (starts || until || top === "value")) {
      ended = blocks.pop() ?? null;
      lost ||= ended === "declarations";
      starts = false;
      // O `CASE` da condição do `UNTIL` acaba antes dela.
      if (ended !== "value") until = false;
      if (blocks.length === 0) phase = "done";
    } else if (text === ";") {
      starts = true;
      unit = angled = until = false;
    } else if (text === "then" || text === "else") starts = top !== "value";
    else if (starts) {
      // `FOR EACH ROW FOLLOWS outro`: o corpo vem depois do nome.
      if (blocks.length === 0 && previous === "row" && (text === "follows" || text === "precedes")) return;
      if (blocks.length === 0 && (previous === "follows" || previous === "precedes")) return;
      readCommand(text);
    } else if (text === "case") blocks.push("value");
    else if (text === "do" && (top === "while" || top === "for")) starts = true;
    else if (text === "loop" && (top === "while" || top === "for")) {
      blocks[blocks.length - 1] = "loop";
      starts = true;
    } else if (text === "for" && previous === "handler") condition = "expected";
    else if (angled && text === ">" && previous === ">") {
      angled = false;
      starts = true;
    } else if (unit && parentheses === 0 && (text === "as" || text === "is")) {
      unit = false;
      blocks.push("declarations");
      starts = true;
    }
  }

  function read(text: string) {
    const labeled = label;
    label = false;

    if (ended !== null) {
      const closed = ended;
      ended = null;
      if (namedEnds.has(closed)) {
        lost ||= text !== closed;
        return;
      }
    }
    if (labeled && text === ":") {
      begins();
      return;
    }

    switch (phase) {
      case "start":
        if (text !== ";") phase = text === "create" ? "create" : "done";
        return;
      case "create":
        if (previous === "=" || previous === "@" || previous === "." || mysqlModifiers.has(text)) return;
        kind = isRoutine(text) || text === "trigger" || text === "event" || text === "package" ? text : "";
        phase = kind === "" ? "done" : "name";
        return;
      case "name":
        if (text !== "if" && text !== "not" && text !== "exists" && !(text === "body" && kind === "package")) phase = text === ";" ? "done" : "header";
        return;
      case "header":
        if (text === ";" && parentheses === 0) phase = "done";
        else readHeader(text);
        return;
      case "command":
        readBody(text);
        return;
      case "done":
        // Outra rotina sem o `;` antes: o corpo dela também não se divide.
        if (text !== "create" || kind === "") return;
        phase = "create";
        returns = false;
        return;
    }
  }

  return {
    next({ text }) {
      if (text === "(") parentheses++;
      else if (text === ")" && parentheses > 0) parentheses--;
      read(text);
      previous = text;
    },
    open: () => blocks.length > 0 || lost,
    unfinished: () => blocks.length > 0 || lost,
    keepsSemicolon: never,
  };
}

/** O que vem depois do `AS` (ou do `IS`) da rotina do Oracle que não tem corpo: a que chama código em Java, em C ou em JavaScript. A palavra sozinha é uma variável. */
const callSpecifications: Readonly<Record<string, ReadonlySet<string>>> = {
  language: new Set(["java", "c", "javascript"]),
  external: new Set(["name", "library", "language", "parameters", "with", "agent"]),
  mle: new Set(["module", "language", "signature"]),
};

/** Depois destes, a palavra é um nome (`:end`, `t.end`), e não abre nem fecha nada. O `$` é o da compilação condicional do Oracle (`$IF ... $END`). */
const beforeNames = new Set([":", "@", "$"]);

/**
 * Oracle e Firebird: a rotina, o gatilho, o package e o bloco solto, com uma pilha dos blocos abertos até o `END` do primeiro. Ali as palavras que abrem um bloco são
 * reservadas, e abrem onde estiverem: `BEGIN` e `CASE` e, no Oracle, `IF`, `LOOP` e o `DECLARE` de um bloco de dentro. No Firebird o `IF`, o `WHILE` e o `FOR` não têm
 * `END` próprio. Entre o `AS` (ou o `IS`) e o `BEGIN` há declarações com `;`, também com outras rotinas dentro.
 *
 * O comando só acaba no `;` depois do `END`: até ele a linha em branco não separa, nem no cabeçalho. A rotina sem corpo (a chamada de outra linguagem, o gatilho que é
 * um `CALL`, o `EXTERNAL NAME` do Firebird) acaba no primeiro `;`.
 */
export function blockBody(bank: "oracle" | "firebird"): () => Body {
  return () => {
    const oracle = bank === "oracle";
    let phase: "start" | "create" | "header" | "body" | "done" = "start";
    let first = "";
    let kind = "";
    const blocks: Block[] = [];
    // O comando é uma rotina ou um bloco, e o `;` que o acaba ainda não veio; `closed`, veio.
    let routine = false;
    let closed = false;
    // O corpo chegou a abrir: o gatilho sem isto é um `CALL`.
    let opened = false;
    // O JavaScript escrito na própria função: só o banco sabe onde ele acaba.
    let endless = false;
    // No cabeçalho de uma rotina de dentro de outra, de um package, de um tipo ou de um gatilho composto.
    let unit = false;
    // Logo depois do `AS` de uma rotina, e a palavra que pode fazer dele uma chamada de outra linguagem.
    let afterAs = false;
    let language = "";
    let ended: Block | null = null;
    let lost = false;
    let parentheses = 0;
    let previous = "";
    let before = "";

    function open(block: Block) {
      blocks.push(block);
      phase = "body";
      opened = true;
    }

    /** O `AS` ou o `IS` de uma rotina. */
    function declares() {
      open("declarations");
      unit = false;
      afterAs = true;
    }

    /** As primeiras palavras do comando, até o tipo do objeto. */
    function readStart(text: string) {
      if (phase === "start") {
        // O rótulo do bloco, `<<nome>>`.
        if (oracle && (text === "<" || text === ">" || previous === "<")) return;
        first = text;
        if (text === "begin") open("begin");
        else if (oracle && text === "declare") open("declarations");
        else phase = text === "create" || (!oracle && (text === "recreate" || text === "alter" || text === "execute")) ? "create" : "done";
        routine = blocks.length > 0;
        return;
      }

      if (oracle ? ["or", "replace", "editionable", "noneditionable", "type"].includes(text) : first === "create" && (text === "or" || text === "alter")) return;
      if (previous === "type" ? text === "body" : first === "execute" ? text === "block" : isRoutine(text) || text === "trigger" || text === "package") kind = text;
      phase = kind === "" ? "done" : "header";
      // O `ALTER TRIGGER` do Firebird costuma só ligar e desligar o gatilho: só é rotina com o `AS`.
      routine = kind !== "" && !(first === "alter" && kind === "trigger");
    }

    /** No cabeçalho, até onde o corpo começa. */
    function readHeader(text: string) {
      if (parentheses > 0) return;
      const declaring = text === "as" || (oracle && text === "is");

      if (!oracle) {
        if (text === "external") phase = "done";
        else if (declaring) declares();
      } else if (kind === "trigger") {
        if (text === "begin") open("begin");
        else if (text === "declare") open("declarations");
        else if (text === "trigger" && previous === "compound") open("compound");
        else if (text === "call") phase = "done";
      } else if (declaring) {
        if (isRoutine(kind)) declares();
        else open("package");
      }
      routine ||= blocks.length > 0;
    }

    function close() {
      ended = blocks.pop() ?? null;
      lost ||= ended === "declarations";
      if (blocks.length === 0) phase = "done";
    }

    function readBody(text: string) {
      const top = blocks.at(-1);

      if (language !== "") {
        if (callSpecifications[language].has(text)) {
          endless = language === "mle" && text === "language";
          blocks.pop();
          if (blocks.length === 0) phase = "done";
        }
        language = "";
        return;
      }
      if (afterAs) {
        afterAs = false;
        if (oracle && Object.hasOwn(callSpecifications, text)) {
          language = text;
          return;
        }
      }
      if (beforeNames.has(previous) || (previous === "." && before !== ".") || (previous === "<" && before === "<")) return;

      const declaring = top === "declarations" || top === "package" || top === "compound";
      if (text === "end") close();
      else if (text === "begin") {
        if (top === "declarations" || top === "package") blocks[blocks.length - 1] = "begin";
        else blocks.push("begin");
      } else if (text === "case") blocks.push("value");
      else if (oracle && (text === "if" || text === "loop")) blocks.push(text);
      else if (oracle && text === "declare") blocks.push("declarations");
      else if (text === ";") unit = false;
      else if (declaring && isRoutine(text)) unit = true;
      else if (unit && parentheses === 0 && previous !== "self" && (text === "as" || (oracle && text === "is"))) declares();
    }

    function read(text: string) {
      if (ended !== null) {
        const last = ended;
        ended = null;
        // `END CASE` é o fim do comando, e `END`, o da expressão: a pilha não os distingue antes dele. O `LOOP` depois de um `CASE` é o de um `WHILE`.
        if (oracle && (text === "if" || text === "loop" || text === "case") && !(last === "value" && text === "loop")) {
          lost ||= text !== (last === "value" ? "case" : last);
          return;
        }
        lost ||= last === "if" || last === "loop";
      }

      if (phase === "start" || phase === "create") readStart(text);
      else if (phase === "header") readHeader(text);
      else if (phase === "body") readBody(text);
      else if (routine && !endless && (text === "create" || (oracle ? text === "begin" || text === "declare" : text === "recreate" || text === "alter"))) {
        // Outra rotina sem o `;` antes: o corpo dela também não se divide.
        phase = "start";
        kind = "";
        readStart(text);
        routine = true;
      }
    }

    return {
      next({ text }) {
        if (text === "(") parentheses++;
        else if (text === ")" && parentheses > 0) parentheses--;

        if (text === ";" && blocks.length === 0 && !lost && !endless) closed = true;
        else read(text);
        before = previous;
        previous = text;
      },
      open: () => routine && !closed,
      unfinished: () => !endless && (blocks.length > 0 || lost),
      // No bloco do Oracle o `;` do fim é dele: sem ele o banco recusa o bloco solto e grava a rotina inválida. Com ele, grava inválido o gatilho que é um `CALL`.
      keepsSemicolon: () => oracle && routine && (opened || kind !== "trigger"),
    };
  };
}
