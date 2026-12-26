import type { StdioOptions } from "node:child_process";
import { closeSync, openSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** `O_CLOEXEC`, como o Linux o escreve em `/proc/self/fdinfo` (em octal): o arquivo que se fecha sozinho no processo filho. */
const closesOnExec = 0o2000000;

/** Os descritores deste processo que um filho herda, fora os três primeiros. */
function inherited(proc: string): number[] {
  return readdirSync(join(proc, "fd"))
    .map(Number)
    .filter((fd) => {
      if (fd < 3) return false;
      try {
        const flags = /^flags:\s*([0-7]+)/m.exec(readFileSync(join(proc, "fdinfo", String(fd)), "utf8"))?.[1];
        return flags !== undefined && (parseInt(flags, 8) & closesOnExec) === 0;
      } catch {
        // O da própria listagem, que já fechou.
        return false;
      }
    });
}

/**
 * Abre um processo que não herda os arquivos deste. O Chromium abre alguns (o `icudtl.dat`, os `.pak`, o `app.asar`) de um jeito que os
 * filhos herdam, e o Prism que reabre os seguraria até fechar: o AppImage antigo não seria desmontado, e os arquivos trocados pelo
 * `deb` e pelo `rpm` continuariam ocupando o disco. O Node não fecha um descritor no filho, mas o troca: cada um vira `/dev/null`.
 */
export function withoutInheritedFiles<T>(open: (stdio: StdioOptions) => T, proc = "/proc/self"): T {
  let files: number[];
  let nowhere: number;
  try {
    files = inherited(proc);
    nowhere = openSync("/dev/null", "r+");
  } catch {
    // Sem o `/proc`, o processo abre do mesmo jeito: só sobra o que ele herda.
    return open("ignore");
  }

  try {
    return open(Array.from({ length: Math.max(2, ...files) + 1 }, (_, fd) => (files.includes(fd) ? nowhere : "ignore")));
  } finally {
    closeSync(nowhere);
  }
}
