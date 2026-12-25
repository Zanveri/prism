import { apiCopy } from "@/lib/api/api.copy";
import { openSqlFiles, saveSqlFile, sqlFilesAvailable } from "@/lib/api/bridge";
import { isMacPlatform } from "@/lib/utils/platform";

import { sqlFilesCopy } from "./sql-files.copy";

/**
 * Abrir e salvar arquivos .sql (RN-ARQUIVO-001 a 006), do lado da tela e sem React: os atalhos, o que se faz com cada arquivo que o processo principal leu
 * e os avisos. Os diálogos, a codificação e o disco são de `electron/sql-files.ts`.
 */

const copy = sqlFilesCopy;

type Toasts = { success(message: string): void; warning(message: string): void; error(message: string): void };

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** Ctrl+O (Cmd+O no macOS): "Abrir arquivo .sql…", com o foco em qualquer lugar da área de trabalho. */
export function openFileShortcut(event: KeyLike & Pick<KeyboardEvent, "defaultPrevented" | "isComposing">, { onScreen, modalOpen, locked }: { onScreen: boolean; modalOpen: boolean; locked: boolean }): boolean {
  if (!onScreen || modalOpen || locked || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) return false;
  return event.key.toLowerCase() === "o";
}

/**
 * Ctrl+Alt+S (Cmd+Option+S no macOS): "Salvar em arquivo…". O Ctrl+Shift+S é o "Salvar como" do script (RN-SCRIPT-001). No Windows o AltGr chega como Ctrl+Alt,
 * e por isso ali a tecla vale só pelo caractere: o AltGr+S que escreve uma letra (o `ś` do teclado polonês) continua escrevendo. No macOS vale pela posição,
 * porque o Option muda o caractere.
 */
export function saveToFileShortcut(event: KeyLike & { code?: string }, platform: string): boolean {
  if (!event.altKey || event.shiftKey) return false;
  return isMacPlatform(platform) ? event.metaKey && !event.ctrlKey && event.code === "KeyS" : event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "s";
}

/** Os atalhos como a plataforma os escreve, na dica e para o leitor de tela (`aria-keyshortcuts`). */
export function openFileShortcutLabel(platform: string): { label: string; aria: string } {
  return isMacPlatform(platform) ? { label: "Cmd+O", aria: "Meta+O" } : { label: "Ctrl+O", aria: "Control+O" };
}

export function saveToFileShortcutLabel(platform: string): { label: string; aria: string } {
  return isMacPlatform(platform) ? { label: "Cmd+Option+S", aria: "Meta+Alt+S" } : { label: "Ctrl+Alt+S", aria: "Control+Alt+S" };
}

/** Há um diálogo destes aberto nesta janela? No Linux ele pode não prender a janela, e o atalho repetido abriria outro por cima. */
let dialogOpen = false;

async function withDialog(toast: Toasts, work: () => Promise<void>): Promise<void> {
  if (dialogOpen) return;
  if (!sqlFilesAvailable()) return toast.warning(apiCopy.outsideElectron.sqlFile);

  dialogOpen = true;
  try {
    await work();
  } finally {
    dialogOpen = false;
  }
}

/** RN-ARQUIVO-001, 002 e 004: cada arquivo lido vai para uma aba (`openTab`, com o nome e o texto), e cada recusado tem o aviso dele. Nada é executado. */
export function openSqlFilesInTabs(openTab: (name: string, sql: string) => void, toast: Toasts): Promise<void> {
  return withDialog(toast, async () => {
    const reply = await openSqlFiles();
    if (reply.status === "error") return toast.error(copy.open.failed);
    if (reply.status === "canceled") return;

    for (const file of reply.files) {
      // O editor guarda só `\n`: o texto da aba nasce igual ao dele, e os lugares no texto contam igual nos dois.
      if (file.status === "read") openTab(file.name, file.sql.replace(/\r\n?/g, "\n"));
      else toast.warning(file.status === "unreadable" ? copy.open.unreadable(file.name, file.message) : copy.open[file.status](file.name));
    }
  });
}

/** RN-ARQUIVO-005 e 006: o texto do editor vai para o arquivo que a pessoa escolher. O script da aba não muda: a marca de mudança não salva continua. */
export function saveTextToFile({ title, sql }: { title: string; sql: string }, toast: Toasts): Promise<void> {
  return withDialog(toast, async () => {
    const reply = await saveSqlFile({ name: title, sql }, copy.save.unknownReason);
    if (reply.status === "saved") toast.success(copy.save.saved(reply.fileName));
    else if (reply.status === "failed") toast.error(copy.save.failed(reply.message));
  });
}
