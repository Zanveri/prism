import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sqlFileOpenReplySchema, sqlFileSaveReplySchema } from "./sql-file-messages";
import { createSqlFiles, decodeSqlText, type SqlFilesDeps } from "./sql-files";
import { maxSavedSqlBytes } from "./workspace-messages";

/** O que acontece antes de cada `chmod`: um teste olha o arquivo de antes dele, ou o recusa, como faz um pendrive ou uma pasta de rede. */
const disk = vi.hoisted(() => ({ beforeChmod: null as ((path: string) => void) | null }));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    async chmod(path: string, mode: number) {
      disk.beforeChmod?.(path);
      return actual.chmod(path, mode);
    },
  };
});

type Dialog = { windowId: number; title: string; defaultPath: string; filters: { name: string; extensions: string[] }[] };

let root: string;
let downloads: string;
let folder: string;
let dataDir: string;
let opens: Dialog[];
let saves: Dialog[];
let picked: string[];
let target: string | null;
let logs: string[];

function sqlFiles(overrides: Partial<SqlFilesDeps> = {}) {
  let counter = 0;
  return createSqlFiles({
    dataDir,
    downloadsDir: () => downloads,
    platform: "linux",
    async showOpenDialog(windowId, options) {
      opens.push({ windowId, ...options });
      return picked;
    },
    async showSaveDialog(windowId, options) {
      saves.push({ windowId, ...options });
      return target;
    },
    log: (message) => logs.push(message),
    randomId: () => `id${++counter}`,
    ...overrides,
  });
}

/** Um arquivo na pasta da pessoa, com os bytes dados. */
function file(name: string, content: string | Uint8Array): string {
  const path = join(folder, name);
  writeFileSync(path, content);
  return path;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "prism-sql-"));
  [downloads, folder, dataDir] = ["Downloads", "consultas", "dados"].map((name) => join(root, name));
  for (const dir of [downloads, folder, dataDir]) mkdirSync(dir);
  opens = [];
  saves = [];
  picked = [];
  target = null;
  logs = [];
  disk.beforeChmod = null;
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const accented = "select 'ação, maçã, é' as \"descrição\"";
const utf16le = (text: string) => Buffer.from(text, "utf16le");
const utf16be = (text: string) => Buffer.from(text, "utf16le").swap16();

describe("a codificação do arquivo aberto (RN-ARQUIVO-003)", () => {
  it("UTF-8 sem marca", () => expect(decodeSqlText(Buffer.from(accented, "utf8"))).toBe(accented));

  it("UTF-8 com a marca: ela não entra no texto", () => expect(decodeSqlText(Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from(accented, "utf8")]))).toBe(accented));

  it("UTF-16 com a marca, nas duas ordens de bytes, também com um caractere de dois pares", () => {
    const text = `${accented} -- 😀`;
    expect(decodeSqlText(Buffer.from([0xff, 0xfe, ...utf16le(text)]))).toBe(text);
    expect(decodeSqlText(Buffer.from([0xfe, 0xff, ...utf16be(text)]))).toBe(text);
  });

  it("sem marca e sem ser UTF-8 válido: Windows-1252, com os acentos, o travessão, as aspas curvas e o euro", () => {
    expect(decodeSqlText(Buffer.from(accented, "latin1"))).toBe(accented);
    expect(decodeSqlText(Uint8Array.from([0xe7, 0x20, 0x96, 0x20, 0x93, 0x61, 0x94, 0x20, 0x80]))).toBe("ç – “a” €");
  });

  it("só a primeira marca sai: a que vem depois é do texto", () => {
    expect(decodeSqlText(Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf, 0x61]))).toBe("\ufeffa");
  });

  it("o arquivo vazio, e o que só tem a marca, é um texto vazio", () => {
    for (const bytes of [[], [0xef, 0xbb, 0xbf], [0xff, 0xfe], [0xfe, 0xff]]) expect(decodeSqlText(Uint8Array.from(bytes))).toBe("");
  });

  it("não é texto: o que tem caractere nulo, em qualquer codificação, e o que tem a marca e não segue a codificação dela", () => {
    const pngHeader = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d];
    expect(decodeSqlText(Buffer.from("select 1\0", "utf8"))).toBeNull();
    expect(decodeSqlText(Uint8Array.from(pngHeader))).toBeNull();
    expect(decodeSqlText(Buffer.from([0xff, 0xfe, ...utf16le("a\0b")]))).toBeNull();
    // Um UTF-16 sem marca é cheio de bytes nulos: nada diz a ordem, e ele não é aberto como se fosse outra coisa.
    expect(decodeSqlText(utf16le("select 1"))).toBeNull();
    expect(decodeSqlText(Buffer.from([0xef, 0xbb, 0xbf, 0xe7, 0x20]))).toBeNull();
    for (const mark of [[0xff, 0xfe], [0xfe, 0xff]]) expect(decodeSqlText(Uint8Array.from([...mark, 0x61]))).toBeNull();
  });
});

describe("abrir arquivos .sql (RN-ARQUIVO-001 a 004)", () => {
  it("o diálogo, sobre a janela que pediu: o título, os dois filtros e a pasta de Downloads; depois, a última pasta de onde se abriu", async () => {
    const files = sqlFiles();
    picked = [file("clientes.sql", "select 1")];

    await files.open(7);
    await files.open(7);

    expect(opens[0]).toEqual({
      windowId: 7,
      title: "Abrir arquivo .sql",
      defaultPath: downloads,
      filters: [
        { name: "SQL (*.sql)", extensions: ["sql"] },
        { name: "Todos os arquivos", extensions: ["*"] },
      ],
    });
    expect(opens[1].defaultPath).toBe(folder);
  });

  it("cada arquivo vem com o nome sem a pasta e sem a extensão, e o texto; nenhum caminho vai na resposta", async () => {
    picked = [file("clientes ativos.sql", accented), file("fechamento.v2.SQL", Buffer.from([0xff, 0xfe, ...utf16le(accented)])), file("LEIAME", "nota")];

    const reply = await sqlFiles().open(1);

    expect(reply).toEqual({
      status: "opened",
      files: [
        { status: "read", name: "clientes ativos", sql: accented },
        { status: "read", name: "fechamento.v2", sql: accented },
        { status: "read", name: "LEIAME", sql: "nota" },
      ],
    });
    expect(sqlFileOpenReplySchema.parse(reply)).toEqual(reply);
    expect(JSON.stringify(reply)).not.toContain(root);
  });

  it("desistir do diálogo não abre nada, e a pasta lembrada continua a mesma", async () => {
    const files = sqlFiles();
    expect(await files.open(1)).toEqual({ status: "canceled" });

    await files.open(1);
    expect(opens[1].defaultPath).toBe(downloads);
  });

  it("o arquivo que passa de 1 MB é recusado com o nome dele, e o que tem 1 MB certo abre", async () => {
    const big = file("grande.sql", "");
    // Só o tamanho: um arquivo enorme é recusado sem ser lido.
    truncateSync(big, 5 * 1024 ** 3);
    picked = [file("justo.sql", "a".repeat(maxSavedSqlBytes)), file("passou.sql", "a".repeat(maxSavedSqlBytes + 1)), big];

    const reply = await sqlFiles().open(1);

    expect(reply.status === "opened" && reply.files.map((read) => (read.status === "read" ? [read.name, read.sql.length] : read))).toEqual([
      ["justo", maxSavedSqlBytes],
      { status: "tooLarge", name: "passou.sql" },
      { status: "tooLarge", name: "grande.sql" },
    ]);
  });

  it("o limite conta o texto em UTF-8, como o cofre: o UTF-16 de quase 2 MB que cabe abre, e o Windows-1252 cheio de acentos que não cabe, não", async () => {
    picked = [
      file("utf16.sql", Buffer.concat([Buffer.from([0xff, 0xfe]), utf16le("a".repeat(maxSavedSqlBytes))])),
      file("acentos.sql", Buffer.alloc(maxSavedSqlBytes - 10, 0xe7)),
    ];

    const reply = await sqlFiles().open(1);

    expect(reply.status === "opened" && reply.files.map((read) => read.status)).toEqual(["read", "tooLarge"]);
  });

  it("o que não se lê e o que não é texto viram recusa com o nome, e os outros abrem mesmo assim, na ordem da escolha", async () => {
    picked = [file("a.sql", "select 1"), join(folder, "sumiu.sql"), file("foto.sql", Uint8Array.from([0x89, 0x50, 0x00])), folder, file("b.sql", "select 2")];

    const reply = await sqlFiles().open(1);

    expect(reply).toEqual({
      status: "opened",
      files: [
        { status: "read", name: "a", sql: "select 1" },
        { status: "unreadable", name: "sumiu.sql", message: "o arquivo não existe mais" },
        { status: "notText", name: "foto.sql" },
        { status: "unreadable", name: "consultas", message: "não é um arquivo comum" },
        { status: "read", name: "b", sql: "select 2" },
      ],
    });
  });

  it("o log diz só quantos: nem nome, nem pasta, nem texto (RN-LOG-001)", async () => {
    picked = [file("clientes.sql", "select segredo"), join(folder, "sumiu.sql")];

    await sqlFiles().open(1);

    expect(logs).toEqual(["arquivo .sql: 1 aberto(s), 1 recusado(s)"]);
  });

  it("as frases saem no idioma da abertura", async () => {
    picked = [folder];

    const reply = await sqlFiles({ locale: "en" }).open(1);
    await sqlFiles({ locale: "es" }).open(1);

    expect(opens.map((dialog) => dialog.title)).toEqual(["Open .sql file", "Abrir archivo .sql"]);
    expect(reply).toMatchObject({ files: [{ message: "it is not a regular file" }] });
  });
});

describe("salvar num arquivo .sql (RN-ARQUIVO-005 e 006)", () => {
  it("o diálogo, com o nome da aba limpo e um `.sql` só, na pasta de Downloads ou na última usada", async () => {
    const files = sqlFiles();
    for (const name of ["consulta-1.sql", "Fechamento 10/2026", "Mensal.SQL", "con"]) await files.save(3, { name, sql: "select 1" });

    expect(saves.map((dialog) => dialog.defaultPath)).toEqual(["consulta-1.sql", "Fechamento 10_2026.sql", "Mensal.sql", "_con.sql"].map((name) => join(downloads, name)));
    expect(saves[0]).toMatchObject({
      windowId: 3,
      title: "Salvar em arquivo",
      filters: [
        { name: "SQL (*.sql)", extensions: ["sql"] },
        { name: "Todos os arquivos", extensions: ["*"] },
      ],
    });

    target = join(folder, "a.sql");
    await files.save(3, { name: "a", sql: "" });
    await files.save(3, { name: "b", sql: "" });
    expect(saves.at(-1)?.defaultPath).toBe(join(folder, "b.sql"));
  });

  it("grava o texto inteiro em UTF-8 sem marca, com as quebras de linha como vieram, e responde só com o nome", async () => {
    target = join(folder, "saida.sql");
    const sql = `${accented};\n\r\nselect '😀';\n`;

    const reply = await sqlFiles().save(1, { name: "x", sql });

    expect(reply).toEqual({ status: "saved", fileName: "saida.sql" });
    expect(sqlFileSaveReplySchema.parse(reply)).toEqual(reply);
    expect(readFileSync(target)).toEqual(Buffer.from(sql, "utf8"));
    expect(readdirSync(folder)).toEqual(["saida.sql"]);
    expect(logs).toEqual([`arquivo .sql: gravado, ${Buffer.byteLength(sql)} bytes`]);
  });

  it("o que foi salvo abre igual", async () => {
    target = join(folder, "ida e volta.sql");
    const files = sqlFiles();
    await files.save(1, { name: "x", sql: accented });
    picked = [target];

    expect(await files.open(1)).toEqual({ status: "opened", files: [{ status: "read", name: "ida e volta", sql: accented }] });
  });

  it("desistir do diálogo não grava nada", async () => {
    expect(await sqlFiles().save(1, { name: "x", sql: "select 1" })).toEqual({ status: "canceled" });
    expect(readdirSync(downloads)).toEqual([]);
  });

  it("substitui o arquivo que a pessoa confirmou, com as permissões que ele tinha, e pelo atalho grava no arquivo de verdade", async () => {
    const real = file("real.sql", "antigo, e bem mais comprido");
    chmodSync(real, 0o640);
    target = join(folder, "atalho.sql");
    symlinkSync(real, target);

    expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "saved", fileName: "atalho.sql" });

    expect(readFileSync(real, "utf8")).toBe("novo");
    expect(statSync(real).mode & 0o777).toBe(0o640);
    expect(readdirSync(folder).sort()).toEqual(["atalho.sql", "real.sql"]);
  });

  it.skipIf(process.platform === "win32")("o arquivo ao lado de um que só a pessoa lê nunca fica aberto aos outros, nem enquanto é gravado", async () => {
    target = file("fechado.sql", "antigo");
    chmodSync(target, 0o600);
    const beside: { mode: number; text: string }[] = [];
    disk.beforeChmod = (path) => beside.push({ mode: statSync(path).mode & 0o777, text: readFileSync(path, "utf8") });

    expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "saved", fileName: "fechado.sql" });

    expect(beside).toEqual([{ mode: 0o600, text: "novo" }]);
    expect(statSync(target).mode & 0o777).toBe(0o600);
  });

  it.skipIf(process.platform === "win32")("onde a permissão não se muda (um pendrive, uma pasta de rede), salva do mesmo jeito, sem ficar mais aberto do que era", async () => {
    target = file("fechado.sql", "antigo");
    chmodSync(target, 0o600);
    disk.beforeChmod = () => {
      throw Object.assign(new Error("recusado"), { code: "EPERM" });
    };

    expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "saved", fileName: "fechado.sql" });

    expect(readFileSync(target, "utf8")).toBe("novo");
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(logs).toEqual(["arquivo .sql: a permissão do arquivo substituído não foi copiada: EPERM", "arquivo .sql: gravado, 4 bytes"]);
  });

  it.skipIf(process.platform === "win32")("o arquivo novo nasce com a permissão de qualquer arquivo novo da pasta", async () => {
    target = join(folder, "novo.sql");

    await sqlFiles().save(1, { name: "x", sql: "novo" });

    expect(statSync(target).mode & 0o777).toBe(statSync(file("outro.sql", "")).mode & 0o777);
  });

  it("o atalho para um arquivo que não existe mais o cria no lugar dele, e continua um atalho", async () => {
    mkdirSync(join(root, "disco"));
    symlinkSync(join("..", "disco", "destino.sql"), join(folder, "meio.sql"));
    target = join(folder, "atalho.sql");
    symlinkSync(join(folder, "meio.sql"), target);

    expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "saved", fileName: "atalho.sql" });

    expect(readFileSync(join(root, "disco", "destino.sql"), "utf8")).toBe("novo");
    for (const link of ["atalho.sql", "meio.sql"]) expect(lstatSync(join(folder, link)).isSymbolicLink()).toBe(true);
    expect(readdirSync(folder).sort()).toEqual(["atalho.sql", "meio.sql"]);
  });

  it("o atalho sem para onde gravar (a pasta sumiu, os dados do Prism, um círculo) fica como estava, e a tela sabe por quê", async () => {
    for (const [name, destination, message] of [
      ["sumiu.sql", join(root, "desmontado", "x.sql"), "a pasta escolhida não existe mais"],
      ["cofre.sql", join(dataDir, "ana.vault"), "sem permissão para gravar na pasta escolhida"],
      ["circulo.sql", join(folder, "circulo.sql"), "o sistema recusou a gravação (ELOOP)"],
    ]) {
      target = join(folder, name);
      symlinkSync(destination, target);

      expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "failed", message });
      expect(lstatSync(target).isSymbolicLink()).toBe(true);
    }
    expect(readdirSync(dataDir)).toEqual([]);
    expect(readdirSync(folder).sort()).toEqual(["circulo.sql", "cofre.sql", "sumiu.sql"]);
  });

  it("o nome escolhido sem extensão ganha `.sql`; se já existe um com esse nome, que ninguém confirmou, grava ao lado, sem substituir", async () => {
    target = join(folder, "nota");
    const files = sqlFiles();

    expect(await files.save(1, { name: "x", sql: "1" })).toEqual({ status: "saved", fileName: "nota.sql" });
    expect(await files.save(1, { name: "x", sql: "2" })).toEqual({ status: "saved", fileName: "nota (2).sql" });
    expect(await files.save(1, { name: "x", sql: "3" })).toEqual({ status: "saved", fileName: "nota (3).sql" });
    expect(readFileSync(join(folder, "nota.sql"), "utf8")).toBe("1");
  });

  it("a gravação que falha diz o motivo, não deixa nada pela metade e não toca no arquivo que já estava lá", async () => {
    target = file("cheio.sql", "antigo");
    const failing = (code: string) =>
      sqlFiles({
        async write(path, bytes) {
          writeFileSync(path, bytes.subarray(0, 2));
          throw Object.assign(new Error("falhou"), { code });
        },
      });

    expect(await failing("ENOSPC").save(1, { name: "x", sql: "novo" })).toEqual({ status: "failed", message: "não há espaço no disco de destino" });
    expect(await failing("EACCES").save(1, { name: "x", sql: "novo" })).toEqual({ status: "failed", message: "sem permissão para gravar na pasta escolhida" });
    expect(readFileSync(target, "utf8")).toBe("antigo");
    expect(readdirSync(folder)).toEqual(["cheio.sql"]);

    target = join(folder, "nao-existe", "x.sql");
    expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "failed", message: "a pasta escolhida não existe mais" });
    expect(logs.join("\n")).not.toContain("cheio");
  });

  it("dentro da pasta de dados do Prism (os cofres) não grava, também por um atalho", async () => {
    const link = join(folder, "dados do prism");
    symlinkSync(dataDir, link);
    for (const inside of [join(dataDir, "ana.vault"), join(link, "x.sql")]) {
      target = inside;
      expect(await sqlFiles().save(1, { name: "x", sql: "novo" })).toEqual({ status: "failed", message: "sem permissão para gravar na pasta escolhida" });
    }
    expect(existsSync(join(dataDir, "ana.vault"))).toBe(false);
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it("um pedido fora da forma, ou com um caminho a mais, não abre o diálogo", async () => {
    for (const request of [undefined, {}, { name: "x" }, { name: "x", sql: 1 }, { name: "x", sql: "", path: "/etc/passwd" }]) await expect(sqlFiles().save(1, request)).rejects.toThrow();
    expect(saves).toEqual([]);
  });
});
