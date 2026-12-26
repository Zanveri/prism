import type { SplashStep } from "./splash";

/**
 * A ordem da abertura (RN-MARCA-002 a 004 e 011), sem depender do Electron: o splash aparece primeiro, a API começa a subir, e a janela
 * principal é criada em seguida, escondida, para carregar enquanto a API sobe. Ela só se mostra quando as duas terminaram, e o splash fecha.
 * Não há espera artificial: a abertura dura o que durar a mais lenta das duas.
 *
 * A API começa antes de a janela ser criada porque a tela pergunta por ela assim que carrega, e quem responde precisa já conhecer a partida.
 *
 * Se a API não subir, o caminho é o mesmo: a janela principal abre e é a tela de abertura dela
 * (`ApiGate`) que mostra o erro, com "Reiniciar" (seção 7 da especificação).
 */
export async function startUp(deps: {
  /** `onClosed` é chamado sempre que o splash fecha, por quem quer que seja. */
  showSplash(onClosed: () => void): { setStep(step: SplashStep): void; close(): void };
  startApi(): Promise<unknown>;
  createMainWindow(): { whenReadyToShow(): Promise<void>; show(): void };
  quit(): void;
  isQuitting(): boolean;
}): Promise<void> {
  let opening = true;
  // Quem fecha o splash desiste de abrir o app. A janela principal já existe, escondida, e sem isto o app ficaria aberto sem janela nenhuma.
  const splash = deps.showSplash(() => {
    if (opening) deps.quit();
  });

  try {
    splash.setStep("api");
    // A falha não é tratada aqui: quem iniciou a API a registra, e a tela mostra o motivo.
    const api = deps.startApi().catch(() => undefined);
    const mainWindow = deps.createMainWindow();

    await api;
    splash.setStep("ui");
    await mainWindow.whenReadyToShow();
    if (!deps.isQuitting()) mainWindow.show();
  } finally {
    // Aconteça o que acontecer na abertura, o splash não fica para trás.
    opening = false;
    splash.close();
  }
}
