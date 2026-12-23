import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLinuxInstall, packageCause, runningAppImage, type LinuxInstallDeps, type PreparedInstall, type SelfInstall } from "./linux-install";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Os processos e os arquivos são de verdade: o que se troca é o `pkexec` (que aqui roda o comando sem pedir senha, ou o recusa) e o
 * gerenciador de pacotes (que anota o que recebeu). O roteiro que roda como administrador é o mesmo do app.
 */
describe.skipIf(process.platform !== "linux")("a instalação no Linux (RN-ATUALIZA-006)", () => {
  let dir: string;
  let path: string;
  const args = ["--no-sandbox"];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "prism-linux-"));
    path = join(dir, "bin");
    mkdirSync(path);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const script = (name: string, body: string) => {
    const file = join(path, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
    return file;
  };
  /** O pacote já baixado e conferido, na pasta de dados. */
  const pack = (text = "pacote novo") => {
    const file = join(dir, "baixado.pkg");
    writeFileSync(file, text);
    return { path: file, sha256: sha256(text) };
  };
  const read = (name: string) => readFileSync(join(dir, name), "utf8");
  const create = (overrides: Partial<LinuxInstallDeps>): SelfInstall | null =>
    createLinuxInstall({ format: "deb", appImage: null, pkexec: null, execPath: "/opt/Prism/prism", args, pid: process.pid, env: { ...process.env, PATH: `${path}:${process.env.PATH}` }, spawn, ...overrides });
  const must = (install: SelfInstall | null): SelfInstall => {
    if (install === null) throw new Error("devia instalar sozinho");
    return install;
  };
  const ready = async (install: SelfInstall, file = pack()): Promise<PreparedInstall> => {
    const prepared = await install.prepare(file);
    if (prepared.status !== "ready") throw new Error(`devia estar pronto: ${JSON.stringify(prepared)}`);
    return prepared;
  };

  describe("AppImage: o arquivo novo toma o lugar do antigo", () => {
    let folder: string;
    let target: string;
    beforeEach(() => {
      folder = join(dir, "Aplicativos");
      mkdirSync(folder);
      target = join(folder, "Prism-0.8.0-linux-x86_64.AppImage");
      writeFileSync(target, "versao antiga");
      chmodSync(target, 0o744);
    });
    const appImage = () => must(create({ format: "AppImage", appImage: target }));

    it("no mesmo caminho e com a mesma permissão de execução; preparar não mexe no que está em uso", async () => {
      const prepared = await ready(appImage());
      expect(readFileSync(target, "utf8")).toBe("versao antiga");

      await prepared.apply();
      expect(readFileSync(target, "utf8")).toBe("pacote novo");
      expect(statSync(target).mode & 0o777).toBe(0o744);
      expect(readdirSync(folder)).toEqual(["Prism-0.8.0-linux-x86_64.AppImage"]);
    });

    it("desistir depois de preparar: o antigo fica, e nada sobra na pasta", async () => {
      const prepared = await ready(appImage());
      await prepared.discard();

      expect(readFileSync(target, "utf8")).toBe("versao antiga");
      expect(readdirSync(folder)).toEqual(["Prism-0.8.0-linux-x86_64.AppImage"]);
    });

    it("o arquivo que não é mais o conferido não é instalado, e a cópia sai", async () => {
      const file = pack();
      writeFileSync(file.path, "trocado");

      await expect(appImage().prepare(file)).resolves.toEqual({ status: "changed" });
      expect(readFileSync(target, "utf8")).toBe("versao antiga");
      expect(readdirSync(folder)).toHaveLength(1);
    });

    it("um nome já ocupado na pasta por um link não leva a gravação para outro arquivo", async () => {
      const victim = join(dir, "de-outra-coisa");
      writeFileSync(victim, "intacto");
      symlinkSync(victim, join(folder, ".Prism-0.8.0-linux-x86_64.AppImage.novo"));

      const prepared = await ready(appImage());
      await prepared.apply();
      expect(readFileSync(victim, "utf8")).toBe("intacto");
      expect(readFileSync(target, "utf8")).toBe("pacote novo");
    });

    it("aberto por um link: o que se troca é o arquivo, e o link continua apontando para ele", async () => {
      const link = join(dir, "prism");
      symlinkSync(target, link);

      const prepared = await ready(must(create({ format: "AppImage", appImage: link })));
      await prepared.apply();
      expect(readFileSync(target, "utf8")).toBe("pacote novo");
      expect(readFileSync(link, "utf8")).toBe("pacote novo");
    });

    // O administrador grava em qualquer pasta: rodando como ele (num contêiner), não há o que provar.
    it.skipIf(process.getuid?.() === 0)("sem poder gravar na pasta, o Prism não instala sozinho", () => {
      chmodSync(folder, 0o555);
      expect(create({ format: "AppImage", appImage: target })).toBeNull();
      chmodSync(folder, 0o755);
    });

    it("com o arquivo já fora do lugar, também não", () => {
      expect(create({ format: "AppImage", appImage: join(folder, "sumiu.AppImage") })).toBeNull();
      expect(create({ format: "AppImage", appImage: null })).toBeNull();
    });

    it("reabre o arquivo do AppImage, e não o executável montado, com os argumentos de antes e só depois de o processo antigo terminar", async () => {
      writeFileSync(target, `#!/bin/sh\nprintf '%s\\n' "$0" "$@" > '${join(dir, "aberto")}'\n`);
      const old = spawn("/bin/sleep", ["0.6"]);
      must(create({ format: "AppImage", appImage: target, execPath: "/tmp/.mount_Prism/prism", pid: old.pid })).reopen();

      await new Promise((done) => setTimeout(done, 300));
      expect(existsSync(join(dir, "aberto"))).toBe(false);
      await vi.waitFor(() => expect(read("aberto")).toBe(`${target}\n--no-sandbox\n`), { timeout: 5_000 });
    });

    /** As variáveis com que o Prism foi reaberto. */
    const reopenedWith = async (env: NodeJS.ProcessEnv) => {
      writeFileSync(target, `#!/bin/sh\nenv > '${join(dir, "parcial")}'; mv '${join(dir, "parcial")}' '${join(dir, "aberto")}'\n`);
      const old = spawn("/bin/true");
      await new Promise((done) => old.once("close", done));
      must(create({ format: "AppImage", appImage: target, pid: old.pid, env: { PATH: process.env.PATH, HOME: "/srv/pessoa", ...env } })).reopen();
      await vi.waitFor(() => expect(existsSync(join(dir, "aberto"))).toBe(true), { timeout: 5_000 });
      return read("aberto").split("\n");
    };

    it("reabre sem os caminhos da pasta do antigo, que deixa de existir e que outra pessoa da máquina poderia criar", async () => {
      const env = await reopenedWith({
        APPDIR: "/tmp/.mount_PrismX",
        LD_LIBRARY_PATH: "/tmp/.mount_PrismX/usr/lib:",
        XDG_DATA_DIRS: "/tmp/.mount_PrismX/usr/share/:/usr/share:/tmp/.mount_PrismXY/share",
      });

      expect(env.filter((line) => line.includes("/tmp/.mount_PrismX/"))).toEqual([]);
      expect(env.filter((line) => line.startsWith("LD_LIBRARY_PATH="))).toEqual([]);
      expect(env).toContain("XDG_DATA_DIRS=/usr/share:/tmp/.mount_PrismXY/share");
      expect(env).toContain("HOME=/srv/pessoa");
      expect(env.filter((line) => line.startsWith("APPIMAGE_EXTRACT_AND_RUN="))).toEqual([]);
    });

    it("o que foi aberto sem FUSE (`--appimage-extract-and-run`, que o AppImage não repassa) reabre do mesmo jeito", async () => {
      expect(await reopenedWith({ APPDIR: "/tmp/appimage_extracted_0a1b2c" })).toContain("APPIMAGE_EXTRACT_AND_RUN=1");
    });

    it("a cópia que sobrou de uma instalação interrompida sai na abertura seguinte", async () => {
      await ready(appImage());
      expect(readdirSync(folder)).toHaveLength(2);

      appImage();
      expect(readdirSync(folder)).toEqual(["Prism-0.8.0-linux-x86_64.AppImage"]);
    });
  });

  describe("deb e rpm: o gerenciador de pacotes do sistema, com a senha de administrador", () => {
    /** Anota os argumentos e o conteúdo do pacote que o gerenciador recebeu, e quem mais podia mexer nele. */
    const note = `printf '%s\\n' "$*" >> '@DIR@/chamadas'; for each in "$@"; do last=$each; done; cat "$last" > '@DIR@/instalado'; stat -c %a "$(dirname "$last")" > '@DIR@/modo'; printf '%s' "$last" > '@DIR@/onde'`;
    const manager = (name: string, body = note) => script(name, body.replaceAll("@DIR@", dir));
    let pkexec: string;
    beforeEach(() => {
      pkexec = script("pkexec", 'exec "$@"');
    });
    const packaged = (format: "deb" | "rpm" = "deb") => must(create({ format, pkexec }));

    it("preparar pede a permissão e confere a soma, sem instalar nada; instalar só depois do sinal", async () => {
      manager("apt-get");
      const prepared = await ready(packaged());
      expect(existsSync(join(dir, "chamadas"))).toBe(false);

      await prepared.apply();
      expect(read("instalado")).toBe("pacote novo");
      expect(read("chamadas")).toMatch(/^install -y --no-remove -o DPkg::Lock::Timeout=60 \/\S+\/prism\.deb\n$/);
    });

    it("o que se instala é uma cópia numa pasta só do administrador, que sai no fim", async () => {
      manager("apt-get");
      const file = pack();
      const prepared = await ready(packaged(), file);
      // Trocado depois da conferência: o que entra continua sendo o que foi conferido.
      writeFileSync(file.path, "trocado");
      await prepared.apply();

      expect(read("instalado")).toBe("pacote novo");
      expect(read("modo").trim()).toBe("700");
      expect(existsSync(read("onde"))).toBe(false);
    });

    it("a soma que não confere na cópia recusa o pacote, e nada é instalado", async () => {
      manager("apt-get");
      const file = pack();
      writeFileSync(file.path, "trocado");

      await expect(packaged().prepare(file)).resolves.toEqual({ status: "changed" });
      expect(existsSync(join(dir, "chamadas"))).toBe(false);
    });

    it("a permissão negada na janela do sistema: nada muda", async () => {
      script("pkexec", "echo 'Error executing command as another user: Request dismissed' >&2; exit 126");
      await expect(packaged().prepare(pack())).resolves.toEqual({ status: "denied" });
    });

    // As janelas de senha que só dão três chances terminam assim, e não com o 126. Uma regra do sistema que nunca deixa instalar também.
    it("a senha errada até o fim é a permissão não dada; se acontece de novo, o sistema não deixa instalar", async () => {
      script("pkexec", "echo 'Error executing command as another user: Not authorized' >&2; exit 127");
      const install = packaged();
      expect(await install.prepare(pack())).toEqual({ status: "denied" });
      expect(await install.prepare(pack())).toMatchObject({ status: "unavailable", detail: expect.stringContaining("Not authorized") });
    });

    it("o sistema que não consegue pedir a senha: o Prism não instala sozinho, e o motivo vai para o log", async () => {
      script("pkexec", "echo 'Error executing command as another user: No authentication agent found.' >&2; exit 127");
      await expect(packaged().prepare(pack())).resolves.toEqual({ status: "unavailable", detail: expect.stringContaining("No authentication agent found") });
    });

    it("o pkexec que não inicia também", async () => {
      const install = must(create({ format: "deb", pkexec }));
      rmSync(pkexec);
      await expect(install.prepare(pack())).resolves.toMatchObject({ status: "unavailable" });
    });

    it("desistir depois da permissão: o roteiro termina sem instalar", async () => {
      manager("apt-get");
      const prepared = await ready(packaged());
      await prepared.discard();
      expect(existsSync(join(dir, "chamadas"))).toBe(false);
    });

    it("o gerenciador que falha: a instalação falha com a causa que ele deu", async () => {
      manager("apt-get", "echo 'Lendo as listas de pacotes...'; echo 'E: Could not get lock /var/lib/dpkg/lock-frontend.' >&2; exit 100");
      const prepared = await ready(packaged());
      await expect(prepared.apply()).rejects.toThrow("E: Could not get lock /var/lib/dpkg/lock-frontend.");
    });

    it("o shell do usuário não vai ao pkexec, que recusa o que não está em /etc/shells", async () => {
      script("pkexec", `printf '%s' "$SHELL" > '${join(dir, "shell")}'; exec "$@"`);
      const prepared = await ready(must(create({ format: "deb", pkexec, env: { PATH: `${path}:${process.env.PATH}`, SHELL: "/opt/fish/bin/fish" } })));
      await prepared.discard();
      expect(read("shell")).toBe("/bin/sh");
    });

    it("rpm: confere se dá para instalar e instala, sem exigir assinatura (a garantia são as somas)", async () => {
      manager("rpm");
      const prepared = await ready(packaged("rpm"));
      await prepared.apply();

      const calls = read("chamadas").trim().split("\n");
      expect(calls).toEqual([expect.stringMatching(/^-U --nosignature --test \/\S+\/prism\.rpm$/), expect.stringMatching(/^-U --nosignature \/\S+\/prism\.rpm$/)]);
      expect(read("instalado")).toBe("pacote novo");
    });

    it("rpm com uma dependência nova: quem instala é o dnf, que a busca", async () => {
      manager("rpm", "echo 'error: Failed dependencies: libnova is needed by prism' >&2; exit 1");
      manager("dnf");
      const prepared = await ready(packaged("rpm"));
      await prepared.apply();
      expect(read("chamadas")).toMatch(/^install -y --nogpgcheck \/\S+\/prism\.rpm\n$/);
    });

    it("o gerenciador roda com as permissões de arquivo de sempre: com as da cópia, o dnf deixaria os arquivos dele fechados para quem não é administrador", async () => {
      const before = process.umask(0o022);
      try {
        manager("rpm", "exit 1");
        manager("dnf", `umask > '${join(dir, "umask")}'`);
        const prepared = await ready(packaged("rpm"));
        await prepared.apply();
        expect(read("umask").trim()).toMatch(/^0*22$/);
      } finally {
        process.umask(before);
      }
    });

    it("sem o pkexec, e no tar.gz, o Prism não instala sozinho", () => {
      expect(create({ format: "deb", pkexec: null })).toBeNull();
      expect(create({ format: "rpm", pkexec: null })).toBeNull();
      expect(create({ format: "tar.gz", pkexec })).toBeNull();
      expect(create({ format: null, pkexec })).toBeNull();
    });

    it("reabre o executável instalado", async () => {
      const app = script("prism", `printf '%s\\n' "$0" "$@" > '${join(dir, "aberto")}'`);
      const old = spawn("/bin/true");
      await new Promise((done) => old.once("close", done));
      must(create({ format: "deb", pkexec, execPath: app, pid: old.pid })).reopen();
      await vi.waitFor(() => expect(read("aberto")).toBe(`${app}\n--no-sandbox\n`), { timeout: 5_000 });
    });
  });

  describe("o AppImage em uso (`APPIMAGE` e `APPDIR`)", () => {
    it("é o arquivo de onde este processo roda", () => {
      expect(runningAppImage({ APPIMAGE: "/srv/apps/Prism.AppImage", APPDIR: "/tmp/.mount_PrismX" }, "/tmp/.mount_PrismX/prism")).toBe("/srv/apps/Prism.AppImage");
    });

    it("o de OUTRO programa não conta: o Prism instalado, aberto por um terminal que é um AppImage, herda as variáveis dele", () => {
      expect(runningAppImage({ APPIMAGE: "/srv/apps/Terminal.AppImage", APPDIR: "/tmp/.mount_Termin" }, "/opt/Prism/prism")).toBeNull();
      expect(runningAppImage({ APPIMAGE: "/srv/apps/Terminal.AppImage", APPDIR: "/tmp/.mount_P" }, "/tmp/.mount_PrismX/prism")).toBeNull();
    });

    it("sem as variáveis, não há AppImage", () => {
      expect(runningAppImage({}, "/opt/Prism/prism")).toBeNull();
      expect(runningAppImage({ APPIMAGE: "", APPDIR: "/tmp/x" }, "/tmp/x/prism")).toBeNull();
      expect(runningAppImage({ APPIMAGE: "/srv/apps/Prism.AppImage" }, "/tmp/x/prism")).toBeNull();
    });
  });

  describe("a causa que vai à tela, tirada do que o gerenciador escreveu", () => {
    it("a primeira linha de erro; sem nenhuma, a última; sem nada, o código", () => {
      expect(packageCause("Lendo...\nE: Unable to locate\nE: outra\n", 100)).toBe("E: Unable to locate");
      expect(packageCause("error: Failed dependencies:\n\tlibx is needed\n", 1)).toBe("error: Failed dependencies: libx is needed");
      expect(packageCause("uma\nduas\n\n", 1)).toBe("duas");
      expect(packageCause("", 100)).toBe("100");
    });

    it("sem o caminho da cópia, e com no máximo 300 letras", () => {
      expect(packageCause("dpkg: error processing archive /var/tmp/prism-update.Ab12Cd34/prism.deb (--unpack):\n", 1)).toBe("dpkg: error processing archive prism.deb (--unpack):");
      expect(packageCause(`E: ${"x".repeat(900)}`, 1)).toHaveLength(300);
    });
  });
});
