import { chmod, readFile, readlink, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";

import { exportFileName } from "./file-name";
import { fileTransferCopy } from "./file-transfer.copy";
import type { Locale } from "./locale";
import { sqlFileSaveRequestSchema, type OpenedSqlFile, type SqlFileOpenReply, type SqlFileSaveReply } from "./sql-file-messages";
import { insideDataDir, writeFailure } from "./transfer-desk";
import { unreadableReason, type OpenDialogFilter } from "./transfer-source";
import { fitsSavedSqlLimit, maxSavedSqlBytes } from "./workspace-messages";

/**
 * Abrir e salvar arquivos .sql (RN-ARQUIVO-001 a 006), sem depender do Electron: o `main.ts` liga isto aos diálogos do sistema, e os testes, a uma pasta
 * temporária. **O processo principal é o dono do caminho**: a tela recebe o nome do arquivo e o texto, e manda o título da aba e o texto.
 */

export type SqlFilesDeps = {
  /** A pasta de dados do Prism (`PRISM_DATA_DIR`): nada é gravado dentro dela. */
  dataDir: string;
  /** O idioma desta abertura do app: o dos diálogos e das frases que vão à tela. Sem ele, o português. */
  locale?: Locale;
  /** A pasta do primeiro diálogo desta abertura do app: a de Downloads do sistema (lida na hora: o Electron a dá depois de pronto). */
  downloadsDir: () => string;
  platform: NodeJS.Platform;
  /** O diálogo de abrir do sistema, com vários arquivos de uma vez, sobre a janela que pediu; vazio quando a pessoa desiste. */
  showOpenDialog(windowId: number, options: { title: string; defaultPath: string; filters: OpenDialogFilter[] }): Promise<string[]>;
  /** O diálogo de salvar do sistema, sobre a janela que pediu; `null` quando a pessoa desiste. */
  showSaveDialog(windowId: number, options: { title: string; defaultPath: string; filters: OpenDialogFilter[] }): Promise<string | null>;
  /** O log do processo principal: só quantidades e tamanhos, nunca o nome, o caminho nem o texto (RN-LOG-001). */
  log(message: string): void;
  randomId(): string;
  /** Cria o arquivo, com a permissão dada, e o leva ao disco antes de voltar. Os testes o trocam para simular o disco cheio. */
  write?: (path: string, bytes: Uint8Array, mode: number) => Promise<void>;
};

const codeOf = (error: unknown): string | undefined => (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" ? error.code : undefined);

/** O maior arquivo cujo texto ainda pode caber no limite da aba: o UTF-16 gasta dois bytes onde o UTF-8 gasta um, e mais os dois da marca. */
const maxFileBytes = 2 * maxSavedSqlBytes + 2;

/** Os bytes 0x80 a 0x9F do Windows-1252; os cinco sem uso ficam com o caractere de controle do mesmo número, como nos navegadores. Os outros bytes são os do Latin-1. */
const windows1252High = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

function decodeWindows1252(bytes: Buffer): string {
  return bytes.toString("latin1").replace(/[\x80-\x9f]/g, (char) => windows1252High[char.charCodeAt(0) - 0x80]);
}

/** O texto, ou `null` quando os bytes não seguem a codificação. A marca já saiu: o `ignoreBOM` deixa no texto a que vier depois. */
function decodeStrict(encoding: "utf-8" | "utf-16le", bytes: Uint8Array): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * RN-ARQUIVO-003: o texto de um arquivo. A marca de codificação (BOM) manda, e não entra no texto; sem ela, UTF-8 se os bytes forem UTF-8 válido, e senão
 * Windows-1252. `null` quando não é texto: a marca que os bytes não seguem, ou um caractere nulo (uma imagem, um banco, um UTF-16 sem marca).
 */
export function decodeSqlText(content: Uint8Array): string | null {
  const bytes = Buffer.from(content);
  const startsWith = (...mark: number[]) => mark.every((byte, index) => bytes[index] === byte);

  let text: string | null;
  if (startsWith(0xef, 0xbb, 0xbf)) text = decodeStrict("utf-8", bytes.subarray(3));
  else if (startsWith(0xff, 0xfe)) text = decodeStrict("utf-16le", bytes.subarray(2));
  // `swap16` só aceita um número par de bytes, e um UTF-16 com um número ímpar não é UTF-16.
  else if (startsWith(0xfe, 0xff)) text = bytes.length % 2 === 0 ? decodeStrict("utf-16le", Buffer.from(bytes.subarray(2)).swap16()) : null;
  else text = decodeStrict("utf-8", bytes) ?? decodeWindows1252(bytes);

  return text === null || text.includes("\0") ? null : text;
}

const defaultWrite = (path: string, bytes: Uint8Array, mode: number) => writeFile(path, bytes, { flag: "wx", flush: true, mode });

/** A permissão de um arquivo novo qualquer, de que o sistema ainda tira o que a pessoa não dá (`umask`), e a de um que só ela lê. */
const newFileMode = 0o666;
const privateFileMode = 0o600;

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/**
 * RN-ARQUIVO-006: o arquivo em que se grava. De um atalho, é o destino, e não o atalho, também quando o destino não existe (apagado, ou num disco que não está
 * montado): ele nasce no lugar para onde o atalho aponta, ou a gravação falha porque a pasta não está lá.
 */
async function fileToWrite(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    // Um círculo de atalhos não tem destino.
    if (codeOf(error) === "ELOOP") throw error;
    const folder = await realpath(dirname(path));
    const link = await readlink(path).catch(() => null);
    return link === null ? join(folder, basename(path)) : fileToWrite(resolve(folder, link));
  }
}

export function createSqlFiles(deps: SqlFilesDeps) {
  const text = fileTransferCopy(deps.locale);
  const write = deps.write ?? defaultWrite;
  const filters: OpenDialogFilter[] = [
    { name: `${text.desk.formats.sql} (*.sql)`, extensions: ["sql"] },
    { name: text.allFiles, extensions: ["*"] },
  ];
  /** A pasta do último arquivo aberto ou salvo nesta abertura do app; a primeira é a de Downloads. Não vai ao disco. */
  let lastFolder: string | null = null;

  async function read(path: string): Promise<OpenedSqlFile> {
    const name = basename(path);
    try {
      const stats = await stat(path);
      // Antes de abrir: a leitura de um FIFO ficaria esperando para sempre.
      if (!stats.isFile()) return { status: "unreadable", name, message: text.sqlFile.notAFile };
      if (stats.size > maxFileBytes) return { status: "tooLarge", name };

      const sql = decodeSqlText(await readFile(path));
      if (sql === null) return { status: "notText", name };
      return fitsSavedSqlLimit(sql) ? { status: "read", name: basename(name, extname(name)), sql } : { status: "tooLarge", name };
    } catch (error) {
      return { status: "unreadable", name, message: unreadableReason(codeOf(error), text) };
    }
  }

  /** `prism:sql-file-open`: o diálogo sobre a janela que pediu, e cada arquivo escolhido lido ou recusado por si. */
  async function open(windowId: number): Promise<SqlFileOpenReply> {
    const chosen = await deps.showOpenDialog(windowId, { title: text.sqlFile.openTitle, defaultPath: lastFolder ?? deps.downloadsDir(), filters });
    if (chosen.length === 0) return { status: "canceled" };
    lastFolder = dirname(chosen[0]);

    const files: OpenedSqlFile[] = [];
    for (const path of chosen) files.push(await read(path));
    const opened = files.filter((file) => file.status === "read").length;
    deps.log(`arquivo .sql: ${opened} aberto(s), ${files.length - opened} recusado(s)`);
    return { status: "opened", files };
  }

  /** O sistema só perguntou antes de substituir o nome que ele devolveu: com o `.sql` posto aqui, o arquivo que já existia não é substituído. */
  async function withExtension(chosen: string): Promise<string> {
    if (extname(chosen) !== "") return chosen;

    let path = `${chosen}.sql`;
    for (let number = 2; await exists(path); number++) path = `${chosen} (${number}).sql`;
    return path;
  }

  /** `prism:sql-file-save`: o diálogo, e o texto gravado num arquivo ao lado do destino que só no fim ganha o nome dele: uma falha no meio não o estraga. */
  async function save(windowId: number, raw: unknown): Promise<SqlFileSaveReply> {
    const { name, sql } = sqlFileSaveRequestSchema.parse(raw);
    const suggested = exportFileName(name.replace(/\.sql$/i, ""), "sql");
    const chosen = await deps.showSaveDialog(windowId, { title: text.sqlFile.saveTitle, defaultPath: join(lastFolder ?? deps.downloadsDir(), suggested), filters });
    if (chosen === null || chosen === "") return { status: "canceled" };

    let targetExists = false;
    try {
      const path = await withExtension(chosen);
      const target = await fileToWrite(path);
      if (await insideDataDir(dirname(target), deps)) return { status: "failed", message: text.desk.delivery.notWritable };
      lastFolder = dirname(path);

      const previous = await stat(target).catch(() => null);
      targetExists = previous !== null;
      const beside = join(dirname(target), `.prism-${deps.randomId()}.part`);
      const bytes = Buffer.from(sql, "utf8");
      try {
        // No lugar de outro, nasce fechado e só ganha a permissão dele já inteiro: ninguém que não lia o antigo lê o novo enquanto ele é gravado.
        await write(beside, bytes, previous === null ? newFileMode : privateFileMode);
        if (previous !== null && deps.platform !== "win32") {
          // Um pendrive ou uma pasta de rede pode não ter permissões a mudar: o texto é salvo mesmo assim, e o que pode sobrar é um arquivo mais fechado.
          await chmod(beside, previous.mode & 0o777).catch((error: unknown) => deps.log(`arquivo .sql: a permissão do arquivo substituído não foi copiada: ${codeOf(error) ?? "sem código"}`));
        }
        await rename(beside, target);
      } catch (error) {
        await unlink(beside).catch(() => undefined);
        throw error;
      }
      deps.log(`arquivo .sql: gravado, ${bytes.length} bytes`);
      return { status: "saved", fileName: basename(path) };
    } catch (error) {
      deps.log(`arquivo .sql: a gravação falhou: ${codeOf(error) ?? "sem código"}`);
      return { status: "failed", message: writeFailure(error, { targetExists, platform: deps.platform, text }).message };
    }
  }

  return { open, save };
}
