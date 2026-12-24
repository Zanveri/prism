import type { spawn as nodeSpawn } from "node:child_process";
import { accessSync, constants, realpathSync, rmSync, statSync } from "node:fs";
import { chmod, copyFile, open, rename, rm, stat } from "node:fs/promises";
import { basename, dirname, join, sep } from "node:path";

import { sha256OfFile } from "./download";
import { withoutInheritedFiles } from "./inherited-files";
import type { InstallFormat } from "./packages";

/** O pacote que o atualizador baixou e conferiu contra as duas somas. */
export type VerifiedPackage = { path: string; sha256: string };

/** Tudo pronto e nada mudado: `apply` instala (e falha com a causa), `discard` desiste e limpa. Um ou outro, uma vez só. */
export type PreparedInstall = { status: "ready"; apply(): Promise<void>; discard(): Promise<void> };

/**
 * O que preparar a instalação deu. `denied`: a pessoa não deu a permissão. `changed`: o arquivo não é mais o que foi conferido.
 * `unavailable`: o sistema não consegue pedir a permissão, e o jeito é entregar o pacote (`detail` é só para o log).
 */
export type InstallOutcome = PreparedInstall | { status: "denied" } | { status: "changed" } | { status: "unavailable"; detail: string };

/**
 * A instalação que o Prism faz sozinho no Linux (RN-ATUALIZA-006), em duas etapas, para a API só parar depois de a pessoa ter dado
 * a permissão. `reopen` manda abrir o Prism de novo assim que este processo terminar.
 */
export type SelfInstall = { prepare(pack: VerifiedPackage): Promise<InstallOutcome>; reopen(): void };

export type LinuxInstallDeps = {
  /** O formato da instalação em uso (`formatOf`). */
  format: InstallFormat | null;
  /** O arquivo do AppImage em uso (`runningAppImage`). */
  appImage: string | null;
  /** O caminho do `pkexec`, se o sistema o tem. */
  pkexec: string | null;
  execPath: string;
  /** Os argumentos com que este Prism foi aberto: o que se abre depois leva os mesmos (sem o `--no-sandbox` de quem precisa dele, o novo não abriria). */
  args: readonly string[];
  pid: number | undefined;
  env: NodeJS.ProcessEnv;
  spawn: typeof nodeSpawn;
};

/**
 * O arquivo do AppImage de onde ESTE processo roda. `APPIMAGE` sozinha não prova isso: quem abre o Prism instalado a partir de um
 * terminal que é um AppImage passa a ele a variável do terminal, e a atualização gravaria por cima do programa errado. O executável
 * tem de estar dentro da pasta em que aquele AppImage foi montado (`APPDIR`).
 */
export function runningAppImage({ APPIMAGE, APPDIR }: NodeJS.ProcessEnv, execPath: string): string | null {
  if (!APPIMAGE || !APPDIR) return null;

  let mounted = APPDIR;
  try {
    mounted = realpathSync(APPDIR);
  } catch {
    // A pasta que não se resolve é comparada como veio.
  }
  return execPath.startsWith(mounted + sep) ? APPIMAGE : null;
}

/**
 * Espera o processo `$1` terminar (o Prism tem trava de instância única: aberto antes, o novo só mostraria a janela do antigo) e abre
 * o resto da linha. Trinta segundos, no máximo: se o antigo não saiu, a janela dele volta para a frente, em vez de nada acontecer.
 */
const reopenScript = 'pid=$1; shift; tries=0; while kill -0 "$pid" 2>/dev/null && [ "$tries" -lt 150 ]; do sleep 0.2; tries=$((tries + 1)); done; exec "$@"';

/**
 * As variáveis do Prism que reabre. O AppImage põe os caminhos da pasta em que está montado (`APPDIR`) na frente do `PATH`, do
 * `LD_LIBRARY_PATH` e de outras; a pasta do antigo deixa de existir, e, como fica em `/tmp`, outra pessoa da máquina poderia criá-la e pôr
 * ali uma biblioteca: esses caminhos saem. Aberto sem FUSE (`--appimage-extract-and-run`), o AppImage não repassa a opção, e sem ela o
 * novo não abriria: vai pela variável que diz o mesmo.
 */
function reopenEnv({ appImage, env }: LinuxInstallDeps): NodeJS.ProcessEnv {
  const folder = env.APPDIR;
  if (appImage === null || !folder) return env;

  const next: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    const paths = (value ?? "").split(":");
    const kept = paths.filter((path) => path !== folder && !path.startsWith(`${folder}${sep}`));
    if (kept.length === paths.length) next[name] = value;
    // O vazio que sobra na lista valeria como a pasta corrente.
    else if (kept.some((path) => path !== "")) next[name] = kept.filter((path) => path !== "").join(":");
  }
  if (basename(folder).startsWith("appimage_extracted_")) next.APPIMAGE_EXTRACT_AND_RUN = "1";
  return next;
}

function reopener(deps: LinuxInstallDeps, command: string) {
  const { spawn, pid, args } = deps;
  return () => {
    // `cwd` e os arquivos herdados: a pasta de agora, e o que o Chromium tem aberto, podem estar dentro do AppImage antigo, que não seria desmontado.
    const child = withoutInheritedFiles((stdio) => spawn("/bin/sh", ["-c", reopenScript, "prism-reabrir", String(pid), command, ...args], { detached: true, stdio, shell: false, cwd: "/", env: reopenEnv(deps) }));
    child.once("error", () => undefined);
    child.unref();
  };
}

/**
 * O AppImage é um arquivo só, da pessoa: a versão nova é copiada para a mesma pasta, com a permissão de execução do atual, conferida
 * ali e posta no lugar por `rename`, que ou troca o arquivo inteiro ou não troca nada. O nome fica o mesmo (ainda que traga a versão
 * antiga): é o caminho que os atalhos conhecem. O Prism aberto continua lendo o arquivo antigo até sair.
 */
function appImageInstall(target: string, deps: LinuxInstallDeps): SelfInstall {
  const copy = join(dirname(target), `.${basename(target)}.novo`);
  const discard = () => rm(copy, { force: true });
  // O que sobrou de uma instalação interrompida (o Prism fechado no meio dela): um arquivo oculto do tamanho do pacote.
  try {
    rmSync(copy, { force: true });
  } catch {
    // Não conseguir apagar a sobra não impede esta instalação: ela começa apagando-a de novo.
  }

  return {
    async prepare({ path, sha256 }) {
      try {
        // `COPYFILE_EXCL` depois de apagar: um link posto com esse nome não leva a gravação para outro arquivo.
        await discard();
        await copyFile(path, copy, constants.COPYFILE_EXCL);
        await chmod(copy, ((await stat(target)).mode & 0o777) | 0o100);
        // No disco de verdade antes de tomar o lugar do atual: uma queda de energia não deixa um AppImage vazio.
        const handle = await open(copy, "r+");
        await handle.sync().finally(() => handle.close());
        if ((await sha256OfFile(copy)) !== sha256) {
          await discard();
          return { status: "changed" };
        }
      } catch (error) {
        await discard().catch(() => undefined);
        throw error;
      }

      return {
        status: "ready",
        discard,
        async apply() {
          try {
            await rename(copy, target);
          } catch (error) {
            await discard().catch(() => undefined);
            throw error;
          }
        },
      };
    },
    reopen: reopener(deps, target),
  };
}

const readyLine = "pronto";
const goLine = "instalar";
const changedStatus = 65;

/**
 * O que roda como administrador, numa vez só, para a senha ser pedida uma vez. Recebe o caminho do pacote, a soma e o formato.
 *
 * 1. Copia o pacote para uma pasta que só o administrador abre (o `mktemp -d` a cria assim; o `umask` fica no de sempre, porque o
 *    gerenciador o herda, e com um fechado o `dnf` deixaria os arquivos dele ilegíveis para os outros usuários) e confere a soma NA CÓPIA: o arquivo da pasta de dados é da pessoa, e
 *    qualquer programa dela poderia trocá-lo entre a conferência e a instalação. É a cópia que se instala.
 * 2. Diz que está pronto e espera a ordem, que o Prism dá depois de parar a API. Se o Prism sumir, a entrada fecha, e nada é instalado.
 * 3. Instala com o gerenciador do sistema, e só escreve o que ele disse se ele falhar.
 *
 * `deb`: o `apt-get` resolve uma dependência nova; `--no-remove` recusa uma instalação que tiraria outro pacote; o prazo da trava é
 * para o gerenciador de atualizações do sistema, que pode estar com ela. `rpm`: sem exigir a assinatura do pacote, que o projeto não
 * tem (RN-ATUALIZA-009; a garantia são as somas); com uma dependência nova, que o `rpm` não busca, quem instala é o do sistema.
 */
const packageScript = `
umask 022
dir=$(mktemp -d /var/tmp/prism-update.XXXXXXXX) || exit 1
trap 'rm -rf "$dir"' EXIT
trap 'exit 1' HUP INT TERM
pkg="$dir/prism.$3"
cp -- "$1" "$pkg" || exit 1
sum=$(sha256sum < "$pkg") || exit 1
[ "\${sum%% *}" = "$2" ] || exit ${changedStatus}
echo ${readyLine}
IFS= read -r order && [ "$order" = ${goLine} ] || exit 0
has() { command -v "$1" >/dev/null 2>&1; }
install_package() {
  case $3 in
    deb)
      if has apt-get; then DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove -o DPkg::Lock::Timeout=60 "$pkg"
      else dpkg -i "$pkg"; fi ;;
    rpm)
      if rpm -U --nosignature --test "$pkg"; then rpm -U --nosignature "$pkg"
      elif has dnf; then dnf install -y --nogpgcheck "$pkg"
      elif has zypper; then zypper --non-interactive --no-gpg-checks install --allow-unsigned-rpm "$pkg"
      else return 1; fi ;;
    *) return 1 ;;
  esac
}
install_package "$@" </dev/null >"$dir/log" 2>&1
status=$?
[ "$status" -eq 0 ] || tail -c 4000 "$dir/log"
exit "$status"
`;

/** A causa que vai à tela: a primeira linha de erro do gerenciador (com o detalhe que vem recuado abaixo dela), sem o caminho da cópia. */
export function packageCause(output: string, code: number | null): string {
  const lines = output.split("\n").filter((line) => line.trim() !== "");
  const at = lines.findIndex((line) => /^(E:|error:|dpkg: error|erro:)/i.test(line));
  const detail = at >= 0 && /^\s/.test(lines[at + 1] ?? "") ? ` ${lines[at + 1].trim()}` : "";
  const cause = at >= 0 ? `${lines[at].trim()}${detail}` : (lines.at(-1)?.trim() ?? String(code));

  return cause.replaceAll(/\/var\/tmp\/prism-update\.\w+\//g, "").slice(0, 300);
}

/** O gerenciador de pacotes do sistema, com a senha de administrador pedida pelo próprio sistema (`pkexec`, do polkit). */
function packageInstall(format: "deb" | "rpm", pkexec: string, deps: LinuxInstallDeps): SelfInstall {
  let refusedBefore = false;
  /**
   * Terminou sem o "pronto". O `pkexec` sai com 126 quando a pessoa fecha a janela da senha, e com 127 e "Not authorized" quando ela erra a
   * senha até o fim (há janelas que só dão três chances) ou quando uma regra do sistema nunca a deixa instalar, o que ele não distingue. Na
   * primeira vez é a permissão não dada, e ela tenta de novo; na segunda, o sistema não deixa. O resto (não há quem mostre a janela, o
   * `pkexec` que não iniciou, o disco cheio na cópia) é o sistema não conseguindo.
   */
  const outcomeOf = (code: number | null, output: string): InstallOutcome => {
    if (code === 126) return { status: "denied" };
    if (code === changedStatus) return { status: "changed" };
    if (code === 127 && output.includes("Not authorized") && !refusedBefore) {
      refusedBefore = true;
      return { status: "denied" };
    }
    return { status: "unavailable", detail: `código ${code}: ${output.trim()}` };
  };

  return {
    prepare: ({ path, sha256 }) =>
      new Promise((resolve) => {
        // Desanexado: a instalação que começou termina mesmo se o Prism for fechado, e, sem terminal, o `pkexec` não fica esperando a
        // senha num que ninguém está vendo. `SHELL`: o `pkexec` se recusa a rodar com um que não esteja em `/etc/shells`.
        const child = deps.spawn(pkexec, ["/bin/sh", "-c", packageScript, "prism-update", path, sha256, format], { detached: true, stdio: "pipe", shell: false, env: { ...deps.env, SHELL: "/bin/sh" } });
        let output = "";
        const keep = (chunk: Buffer) => {
          output = (output + chunk.toString("utf8")).slice(-8000);
        };
        const closed = new Promise<number | null>((done) => {
          child.once("close", done);
          child.once("error", (error) => {
            keep(Buffer.from(error.message));
            done(null);
          });
        });
        // O roteiro que já terminou fecha a entrada: a falha de escrever nela não diz nada que o código de saída não diga.
        child.stdin.on("error", () => undefined);
        child.stderr.on("data", keep);
        child.stdout.on("data", (chunk: Buffer) => {
          keep(chunk);
          if (!output.split("\n").includes(readyLine)) return;

          resolve({
            status: "ready",
            async apply() {
              output = "";
              child.stdin.end(`${goLine}\n`);
              const code = await closed;
              if (code !== 0) throw new Error(packageCause(output, code));
            },
            async discard() {
              child.stdin.end();
              await closed;
            },
          });
        });

        // Depois do "pronto" a promessa já está resolvida, e isto não muda nada.
        void closed.then((code) => resolve(outcomeOf(code, output)));
      }),
    reopen: reopener(deps, deps.execPath),
  };
}

/** O arquivo existe e dá para trocá-lo: quem manda nisso é a permissão da pasta. */
function replaceable(file: string): string | null {
  try {
    const target = realpathSync(file);
    accessSync(dirname(target), constants.W_OK);
    return statSync(target).isFile() ? target : null;
  } catch {
    return null;
  }
}

/** Como o Prism instala a si mesmo nesta máquina, ou `null`, e aí o pacote vai para a pasta de downloads (RN-ATUALIZA-006). */
export function createLinuxInstall(deps: LinuxInstallDeps): SelfInstall | null {
  const { format, appImage, pkexec } = deps;
  if (format === "AppImage") {
    const target = appImage === null ? null : replaceable(appImage);
    return target === null ? null : appImageInstall(target, deps);
  }
  return (format === "deb" || format === "rpm") && pkexec !== null ? packageInstall(format, pkexec, deps) : null;
}
