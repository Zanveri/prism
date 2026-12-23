import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { withoutInheritedFiles } from "./inherited-files";

/**
 * O Node nunca abre um arquivo que um filho herde (quem abre é o Chromium), então a lista do que está aberto vem de uma pasta no formato
 * do `/proc/self`. O processo aberto é de verdade, e o que se olha é o que chegou a ele.
 */
describe.skipIf(process.platform !== "linux")("o processo que reabre o Prism não segura os arquivos do antigo (RN-ATUALIZA-006)", () => {
  let proc: string;
  beforeEach(() => {
    proc = mkdtempSync(join(tmpdir(), "prism-herda-"));
    mkdirSync(join(proc, "fd"));
    mkdirSync(join(proc, "fdinfo"));
  });
  afterEach(() => rmSync(proc, { recursive: true, force: true }));

  const holds = (fd: number, flags: string) => {
    writeFileSync(join(proc, "fd", String(fd)), "");
    writeFileSync(join(proc, "fdinfo", String(fd)), `pos:\t0\nflags:\t${flags}\nmnt_id:\t29\n`);
  };
  /** Os descritores do filho, fora os três primeiros: o número e o que ele abre. */
  const openInChild = () => {
    const { stdout } = withoutInheritedFiles((stdio) => {
      const all = Array.isArray(stdio) ? stdio : [stdio, stdio, stdio];
      return spawnSync("/bin/sh", ["-c", 'for each in /proc/$$/fd/*; do echo "${each##*/} $(readlink "$each")"; done'], { stdio: ["ignore", "pipe", ...all.slice(2)], encoding: "utf8" });
    }, proc);
    return stdout.trim().split("\n").filter((line) => Number(line.split(" ")[0]) > 2 && line.endsWith("/dev/null"));
  };

  it("cada arquivo que o filho herdaria vira /dev/null, no mesmo número", () => {
    holds(4, "0100000");
    holds(12, "0100002");

    expect(openInChild()).toEqual(["12 /dev/null", "4 /dev/null"]);
  });

  it("os três primeiros e o que já se fecha sozinho não contam", () => {
    for (const fd of [0, 1, 2]) holds(fd, "0100002");
    holds(5, "02100000");

    expect(openInChild()).toEqual([]);
  });

  it("um número alto não enche o filho de descritores: só os que estavam abertos são trocados", () => {
    holds(3, "0100000");
    holds(900, "0200000");

    expect(openInChild()).toEqual(["3 /dev/null", "900 /dev/null"]);
  });

  it("sem poder ler a lista, o processo abre do mesmo jeito", () => {
    expect(withoutInheritedFiles((stdio) => stdio, join(proc, "nao-existe"))).toBe("ignore");
  });
});
