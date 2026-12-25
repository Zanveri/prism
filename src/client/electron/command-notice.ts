import { commandNoticeCopy } from "./command-notice.copy";
import { commandNoticeSchema, type CommandNoticeRequest } from "./command-notice-messages";
import { defaultLocale, type Locale } from "./locale";

/** O nome da conexão no aviso: uma linha só, e não mais que isto (o sistema corta o que passa, e a duração vem depois dele). */
const maxNameLength = 80;

const nameText = (name: string) => {
  const line = name.replace(/\s+/g, " ").trim();
  return line.length > maxNameLength ? `${line.slice(0, maxNameLength - 1)}…` : line;
};

/** A duração em segundos inteiros, na unidade que se lê de relance, como a da tela (`formatElapsed`): `42 s`, `1 min 10 s`, `2 h 5 min`. */
function durationText(elapsedMs: number): string {
  const seconds = Math.round(elapsedMs / 1000);
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;

  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** O texto do aviso (RN-NOTIF-002): se terminou bem ou com erro, e em seguida a conexão, a duração e as linhas, o que houver. */
export function commandNoticeText({ outcome, connectionName, elapsedMs, rows }: CommandNoticeRequest, locale: Locale = defaultLocale): { title: string; body: string } {
  const copy = commandNoticeCopy(locale);
  const count = rows === null ? null : (rows.more ? copy.firstRows : copy.rows)(rows.count, rows.count.toLocaleString(locale));
  const body = [connectionName === null ? null : nameText(connectionName), durationText(elapsedMs), count];
  return { title: outcome === "done" ? copy.done : copy.error, body: body.filter((part) => part !== null && part !== "").join(" · ") };
}

export type CommandNoticesDeps = {
  locale: Locale;
  /** O sistema mostra avisos? (`Notification.isSupported()`) */
  supported(): boolean;
  /** Alguma janela do app, também a do resultado, está com o foco? A tela já mostra o fim do comando. */
  appFocused(): boolean;
  show(text: { title: string; body: string }, onClick: () => void): void;
  /** A pessoa clicou: a janela que pediu o aviso vem à frente, com a aba do comando ativa. */
  open(windowId: number, tabId: string | null): void;
};

/**
 * O aviso do sistema de que um comando demorado terminou (RN-NOTIF-001 a 003), sem depender do Electron. A tela conta que ele terminou e já passou do tempo
 * escolhido; o foco se vê aqui, na hora, porque só o processo principal sabe das outras janelas. O pedido fora do schema é recusado inteiro.
 */
export function createCommandNotices(deps: CommandNoticesDeps) {
  return {
    tell(windowId: number, raw: unknown): void {
      const request = commandNoticeSchema.parse(raw);
      if (!deps.supported() || deps.appFocused()) return;
      deps.show(commandNoticeText(request, deps.locale), () => deps.open(windowId, request.tabId));
    },
  };
}
