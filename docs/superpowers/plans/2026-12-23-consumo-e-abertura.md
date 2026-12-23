# Menos memória, menos CPU e abertura mais rápida: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Com o Prism parado, gastar menos memória e quase nenhuma CPU, e chegar mais cedo à tela de login, sem trocar o Electron e sem mudar o visual além do movimento da marca.

**Architecture:** Cinco mudanças independentes: a marca para de se mover fora do login, `VaultCrypto.DeriveKey` devolve a memória do Argon2, `startUp` cria a janela enquanto a API sobe, o Vite minifica só o `renderer`, e o `dotnet publish` do pacote usa ReadyToRun. Uma sexta tarefa mede o pacote inteiro contra os limites do desenho.

**Tech Stack:** Electron 45, React 19, Vite 8 (electron-vite), Vitest; .NET 10, Konscious Argon2, xUnit (unidade) e NUnit com Testcontainers (integração).

**Spec:** `docs/superpowers/specs/2026-12-23-consumo-e-abertura-design.md` (aprovado pelo dono em 2026-12-23, com a API pré-compilada). Leia o desenho junto com este plano.

## Global Constraints

- Os parâmetros da RN-COFRE-002 (64 MiB, 3 passadas, paralelismo 4), o resultado da derivação e o formato do cofre não mudam.
- O login (`brand-panel.tsx`, `PrismMarkGroup`, `.prism-scene`) fica como está, inclusive as partículas.
- Os textos e a ordem dos passos do splash (RN-MARCA-003) não mudam. Nenhum texto novo na tela.
- A janela principal nunca aparece antes de a API responder ou falhar, e a falha da API continua à vista (RN-MARCA-004).
- `minify` só no `renderer`: o `main` e o `preload` ficam legíveis. Os avisos de licença das bibliotecas da tela ficam no pacote: os `@license` no JavaScript e a licença do Tailwind, cujo aviso mora no CSS, como arquivo.
- Nenhuma dependência nova, nem no `package.json` nem nos `.csproj`; nenhum `packages.lock.json` muda.
- Limites medidos no fim, na mesma máquina e sessão: uma janela com consulta até 530 MB e 10% de CPU; duas, até 640 MB e 10%; tela inicial até 480 MB e 5%; do clique ao login, pelo menos 30% menos que a 0.8.0.
- Textos, comentários e commits em português; identificadores em inglês. Leia o `AGENTS.md` da pasta e a skill zanveri da área antes da primeira edição (`front-end-*` em `src/client`; `back-end-coding`, `-security` e `-testing-best-practices` em `src/api`).
- Regras novas e alteradas na especificação da fatia 1 (`docs/superpowers/specs/2026-10-09-prism-fatia-1-design.md`) levam o texto da seção 5 do desenho e terminam com `*Acrescentada a pedido do dono em 2026-12-23.*` ou `*Alterada a pedido do dono em 2026-12-23: <o que mudou>.*`.
- Antes de cada commit: `bash scripts/ci/leak-guard.sh`. Commit por caminho (`git add -- <arquivos>`), com as linhas de atribuição da sessão no fim da mensagem.

## Review Focus

1. **Sair do app com o splash na tela** (Cmd+Q, encerrar a sessão do sistema): a janela principal não pode aparecer no meio do encerramento. Teste na Task 3, `se o app está saindo, a janela principal não aparece`.
2. **Cofre com parâmetros acima do padrão** (o cabeçalho aceita até 256 MiB): a memória também volta. Teste na Task 2, caso `262144` do `DeriveKey_ProductionMemory_IsReleasedBeforeReturning`.
3. **Temas claros com o CSS minificado**: as cores `light-dark()` precisam sobreviver ao minificador. Conferência na Task 4, passo 5, e nos dois temas na Task 6.
4. **Voltar à tela inicial** (fechar a última aba): a abertura toca de novo, uma vez, e para. Conferência na Task 6, passo 4.
5. **A janela principal não pode ser criada e a API também falha**: o splash fecha e nenhuma rejeição fica sem tratamento. Teste na Task 3, `se a janela não puder ser criada, o splash fecha`.

---

### Task 1: A marca parada na barra e a abertura única na tela inicial

**Files:**
- Modify: `src/client/src/components/layout/top-bar.tsx:78`, `src/client/src/components/layout/prism-mark.tsx:98-163`, `src/client/src/app/workbench/_components/workbench-home.tsx:101`, `src/client/src/styles/globals.css:1266-1350`
- Test: `src/client/src/components/layout/top-bar.test.ts:101`, `prism-mark.test.ts` (mesma pasta), `src/client/src/styles/globals.test.ts`
- Docs: especificação da fatia 1 (RN-MARCA-009, linha 2245; RN-MARCA-010 depois dela), `src/client/AGENTS.md:281-286`, `CHANGELOG.md`

**Interfaces:**
- Produces: `PrismMark` troca a propriedade `animated?: boolean` por `opening?: boolean`; classe CSS `prism-opening`. Ninguém mais consome.

- [ ] **Step 1: Escrever os testes que falham**

Em `top-bar.test.ts`, o caso da linha 101 passa a se chamar `a barra é compacta estilo VS Code (min-h-9), com a marca parada do Prism (RN-MARCA-009) e 'powered by Zanveri' lado a lado`, e as linhas 107 e 108 viram:

```ts
expect(attributes.class).toBe("flex-none");
expect(markup).not.toContain("data-light-particles");
```

Em `prism-mark.test.ts`:

```ts
describe("a abertura da tela inicial (RN-MARCA-010)", () => {
  it("com `opening`, é o mesmo desenho num grupo, com a classe da abertura e sem partículas", () => {
    const tree = parseSvg(markup({ height: 88, opening: true }));

    expect(tree.attributes.class).toBe("prism-opening flex-none");
    expect(tree.children.map((child) => child.name)).toEqual(["g"]);
    expect(tree.children[0].children).toHaveLength(parseSvg(markup()).children.length);
    expect(markup({ height: 88, opening: true })).not.toMatch(/<animate|data-light-particles/);
  });
});
```

Em `globals.test.ts` (`css` já é importado):

```ts
describe("a abertura da tela inicial toca uma vez (RN-MARCA-010)", () => {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = plain.lastIndexOf("@media (prefers-reduced-motion: no-preference) {", plain.indexOf(".prism-opening"));
  const end = plain.indexOf("\n}\n", start);
  const rules = [...plain.slice(start, end).matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector, body }));
  const opening = rules.filter(({ selector }) => selector.includes(".prism-opening"));
  const endless = rules.filter(({ body }) => body.includes("infinite"));

  it("tem as seis animações da abertura do login, e nenhuma sem fim", () => {
    const names = new Set(opening.flatMap(({ body }) => [...body.matchAll(/prism-[\w-]+/g)].map(([name]) => name)));

    expect([...names].sort()).toEqual(["prism-arrive", "prism-glass", "prism-glow-in", "prism-reveal", "prism-rim", "prism-spark"]);
    for (const { selector, body } of opening) expect(body, selector).not.toContain("infinite");
  });

  it("o repouso (três animações sem fim) continua só no login", () => {
    expect(endless).toHaveLength(3);
    for (const { selector } of endless) expect(selector).toContain(".prism-scene");
  });

  it("com 'reduzir movimento' não há animação: nenhuma regra da abertura fica fora do bloco", () => {
    expect(opening.length).toBeGreaterThan(0);
    expect(plain.slice(0, start) + plain.slice(end)).not.toContain(".prism-opening");
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd src/client && corepack pnpm exec vitest run src/components/layout src/styles/globals.test.ts`
Expected: FAIL nos casos novos (`prism-scene flex-none` na barra; nenhuma regra `.prism-opening`).

- [ ] **Step 3: Implementar**

- `top-bar.tsx`: `<PrismMark height={20} />`, e no comentário do componente (linha 32) "a marca animada do Prism" vira "a marca do Prism, parada (RN-MARCA-009),". `workbench-home.tsx`: `<PrismMark height={88} opening className="mx-auto" />`.
- `prism-mark.tsx`: com `opening`, `<svg class="prism-opening flex-none">` com um único `<g>` em volta dos filhos (as regras do CSS pegam `> g >`). Apagar as partículas, as constantes `animated*` e `pointDistance`; `lightPaths` fica, o login o usa. Corrigir o comentário do componente: a abertura é a do login, uma vez, e o splash nunca se animou.
- `globals.css`: cada regra da **abertura** passa a valer para as duas classes, `:is(.prism-scene, .prism-opening) > g > …`. A regra do elemento 2 é dividida em duas: a da abertura (`prism-glow-in 900ms ease-out 1800ms both`) para as duas classes e, depois dela, a de hoje, com o `prism-breathe`, só para `.prism-scene`. A dos elementos 17 e 18 (com o `prism-pulse`) e as dos `linearGradient` (`prism-shimmer`) ficam só em `.prism-scene`. Atualizar o comentário do bloco.

- [ ] **Step 4: Rodar e ver passar**

Run: o comando do passo 2. Expected: PASS. Depois, `corepack pnpm typecheck && corepack pnpm lint`, sem saída de erro.

- [ ] **Step 5: Documentar**

- RN-MARCA-009: trocar "e só existe no login: a barra, o bloqueio, o splash e o ícone ficam parados" por "e só existe completa no login: a tela inicial mostra só a abertura dela, uma vez (RN-MARCA-010), e a barra, o bloqueio, o splash e o ícone ficam parados". Acrescentar a RN-MARCA-010.
- `src/client/AGENTS.md`, nota "A animação do login": a última frase passa a dizer que a barra, o bloqueio e o splash não se animam e que a tela inicial usa `opening` (`.prism-opening`), a abertura sem o repouso e sem partículas, porque uma animação sem fim redesenha a janela a cada quadro (medido: 43% de um núcleo com o app parado).
- `CHANGELOG.md`, em `## Não lançado`, criar `### Alterado` com: `- **Menos CPU com o Prism parado:** o logotipo da barra superior fica parado, e o da tela inicial toca a abertura uma vez e para.`

- [ ] **Step 6: Commit**

`git commit -m "perf(marca): parar o logotipo da barra e tocar a abertura uma vez na tela inicial"`

---

### Task 2: Devolver a memória da derivação de chave

**Files:**
- Modify: `src/api/Prism.Infrastructure/Vault/Clients/VaultCrypto.cs:43-59`
- Create: `src/api/tests/Prism.UnitTesting/Vault/VaultCryptoMemoryTests.cs`, `src/api/tests/Prism.UnitTesting/Vault/ManagedMemoryCollection.cs`
- Test: `src/api/tests/Prism.IntegrationTesting/Api/TransfersTests.cs`
- Docs: especificação da fatia 1 (RN-COFRE-014, depois da RN-COFRE-013, linha 1635), `src/api/AGENTS.md:74`, `CHANGELOG.md`

**Interfaces:**
- Consumes: `VaultKdf(string Algorithm, int MemoryKiB, int Iterations, int Parallelism, byte[] Salt)`.
- Produces: `VaultCrypto.DeriveKey(string password, VaultKdf kdf)` com a mesma assinatura e o mesmo resultado; `internal const int ReleaseFromKiB = 16 * 1024`. É o ponto único: `VaultService` e `ConnectionFileService` a recebem pelo construtor (`DependencyInjection.cs:51` e `:57`), e ela não sabe se a senha está certa.

- [ ] **Step 1: Escrever o teste de unidade que falha**

`ManagedMemoryCollection`: `[CollectionDefinition(Name, DisableParallelization = true)]`, com `public const string Name = "Memória gerenciada"`. O teste mede a memória do processo inteiro, e outro teste em paralelo o falsearia.

```csharp
[Collection(ManagedMemoryCollection.Name)]
public sealed class VaultCryptoMemoryTests
{
    [Trait("VaultCrypto", "DeriveKey")]
    [Theory(DisplayName = "A memória da derivação já voltou quando a chave sai (RN-COFRE-014)")]
    [InlineData(65536, 3)]
    [InlineData(262144, 1)]
    public void DeriveKey_ProductionMemory_IsReleasedBeforeReturning(int memoryKiB, int iterations)
    {
        //Arrange
        var kdf = new VaultKdf("argon2id", memoryKiB, iterations, 4, RandomNumberGenerator.GetBytes(16));
        _ = VaultCrypto.DeriveKey("aquecimento", VaultFakers.CreateKdf());
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, blocking: true, compacting: true);
        var before = GC.GetTotalMemory(forceFullCollection: false);

        //Act
        _ = VaultCrypto.DeriveKey("senha", kdf);

        //Assert
        var kept = GC.GetTotalMemory(forceFullCollection: false) - before;
        Assert.True(kept < 16 * 1024 * 1024, $"Ficaram {kept / (1024 * 1024)} MiB.");
    }
}
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `dotnet test src/api/tests/Prism.UnitTesting/Prism.UnitTesting.csproj -c Release --filter "FullyQualifiedName~VaultCrypto"`
Expected: FAIL com "Ficaram 64 MiB." e "Ficaram 257 MiB."

- [ ] **Step 3: Implementar em `VaultCrypto`**

Mover a criação do `Argon2id` e o `GetBytes` para `private static byte[] Compute(byte[] passwordBytes, VaultKdf kdf)`, com `[MethodImpl(MethodImplOptions.NoInlining)]`: o objeto precisa estar fora de alcance quando a coleta roda, e dentro do mesmo quadro ele não estaria. Depois de `Compute`, com `kdf.MemoryKiB >= ReleaseFromKiB`:

```csharp
GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, blocking: true, compacting: true);
```

O limiar deixa de fora os 8 MiB dos testes (`VaultFakers.CreateKdf` e o `ApiHost`). O comentário diz por que se chama o coletor à mão: o .NET não devolve sozinho os 64 MiB ao sistema (a API ficava com 166 MB depois de entrar, e fica com 101).

- [ ] **Step 4: Rodar e ver passar**

Run: o comando do passo 2. Expected: PASS, inclusive `DeriveKey_ReferenceVector_ReturnsTheKnownKey` (a chave não mudou).

- [ ] **Step 5: Cobrir a exportação em andamento**

Em `TransfersTests.cs`, `Reveal_WithAnExportRunning_DoesNotInterruptIt`: subir o `ApiHost` com `services.Configure<VaultOptions>(…)` em 65536 KiB, 3 passadas e paralelismo 4; criar o usuário e a conexão; exportar em CSV `SELECT n, repeat('x', 200) AS texto FROM generate_series(1, 2000000) AS n` (`kind = "query"`); com o trabalho em `running`, chamar três vezes `POST /api/user/connections/{id}/password/reveal`, com 150 ms entre elas.

```csharp
Assert.That(revealed.StatusCode, Is.EqualTo(HttpStatusCode.OK));           // em cada chamada
Assert.That(state, Is.EqualTo("running"));                                 // logo depois de cada chamada
Assert.That(done.GetProperty("state").GetString(), Is.EqualTo("done"), done.ToString());
Assert.That(done.GetProperty("rows").GetInt64(), Is.EqualTo(2_000_000));
```

Escrever em `TestContext.Out` a maior de `GC.GetGCMemoryInfo(GCKind.FullBlocking).PauseDurations` a cada chamada: o `ApiHost` roda no processo do teste. O limite de 100 ms é conferido na Task 6, e não aqui, porque na CI outros testes disputam a CPU. No protótipo deste plano ela ficou entre 22 e 54 ms.

Run (precisa do Docker; o `DOTNET_RUNTIME_ID` só é preciso com o SDK do Ubuntu, cujo identificador o catálogo de drivers não conhece):

```bash
DOTNET_RUNTIME_ID=linux-x64 dotnet test src/api/tests/Prism.IntegrationTesting/Prism.IntegrationTesting.csproj -c Release --filter "Name~Reveal_WithAnExportRunning"
```

Expected: PASS.

- [ ] **Step 6: Documentar**

- Especificação: RN-COFRE-014 depois da RN-COFRE-013.
- `src/api/AGENTS.md`, ao lado da nota da linha 74: quem deriva chave de senha passa por `VaultCrypto.DeriveKey`, que devolve a memória; não chamar o `Argon2id` em outro lugar.
- `CHANGELOG.md`, em `### Alterado`: `- **Menos memória depois de entrar:** a memória usada para conferir a senha volta ao sistema na hora, em vez de ficar com o Prism.`

- [ ] **Step 7: Commit**

`git commit -m "perf(cofre): devolver a memória da derivação de chave"`

---

### Task 3: A janela principal carrega enquanto a API sobe

**Files:**
- Modify: `src/client/electron/startup.ts`, `src/client/electron/splash.ts:105-165`, `src/client/electron/main.ts:683` (`prism:update-notice`), `:1098` (`second-instance`), `:1130-1165` (a abertura)
- Create: `src/client/electron/splash-window.test.ts`
- Test: `src/client/electron/startup.test.ts`, `src/client/electron/channels.test.ts`
- Docs: especificação da fatia 1 (RN-MARCA-011, depois da RN-MARCA-010), `src/client/AGENTS.md:303-307`, `CHANGELOG.md`

**Interfaces:**
- Produces:

```ts
export async function startUp(deps: {
  /** `onClosed` é chamado sempre que o splash fecha, por quem quer que seja. */
  showSplash(onClosed: () => void): { setStep(step: SplashStep): void; close(): void };
  startApi(): Promise<unknown>;
  createMainWindow(): { whenReadyToShow(): Promise<void>; show(): void };
  quit(): void;
  isQuitting(): boolean;
}): Promise<void>;
```

  `createSplash(options)` ganha `onClosed: () => void` nas opções. Em `main.ts`, `let opening: Promise<void> = Promise.resolve()`, no topo do módulo, é a promessa da abertura inteira.

- [ ] **Step 1: Escrever os testes de `startUp` que falham**

Reescrever `setup()` com a API e a tela liberadas pelo teste (`answerApi`, `failApi`, `releaseReady`), `closeSplash` (chama o `onClosed` recebido), `beginQuit` (põe `isQuitting` em `true`) e a opção `createFails`. O `close()` do splash falso também chama `onClosed`, como o de verdade, e o `quit()` falso anota `app:quit` e põe `isQuitting` em `true`. Sai a anotação `main:wait`. Os casos:

```ts
it("a API começa a subir antes de a janela principal ser criada, e a janela não espera por ela", async () => {
  // startUp + settle, sem liberar nada:
  expect(calls).toEqual(["splash:show", "splash:api", "api:start", "main:create"]);
});

it.each([
  ["a API responde e a tela fica pronta", ["answerApi", "releaseReady"]],
  ["a tela fica pronta e a API responde", ["releaseReady", "answerApi"]],
  ["a API falha e a tela fica pronta", ["failApi", "releaseReady"]],
  ["a tela fica pronta e a API falha", ["releaseReady", "failApi"]],
] as const)("%s: a janela só aparece depois das duas", async (_case, [first, second]) => {
  // depois de first + settle (o passo 2 é da API que respondeu ou falhou, e não da tela, RN-MARCA-003):
  expect(calls.includes("splash:ui")).toBe(first !== "releaseReady");
  expect(calls).not.toContain("main:show");
  expect(calls).not.toContain("splash:close");
  // depois de second + await running:
  expect(calls.slice(4)).toEqual(["splash:ui", "main:show", "splash:close"]);
  expect(calls).not.toContain("app:quit");
});

it("fechar o splash antes de a janela aparecer encerra o app, uma vez, e a janela não aparece", async () => {
  // settle, closeSplash(), answerApi(), releaseReady(), await running:
  expect(calls.filter((call) => call === "app:quit")).toHaveLength(1);
  expect(calls).not.toContain("main:show");
});

it("se o app está saindo, a janela principal não aparece", async () => {
  // beginQuit(), answerApi(), releaseReady(), await running:
  expect(calls).not.toContain("main:show");
});

it("se a janela não puder ser criada, o splash fecha", async () => {
  // createFails, failApi():
  await expect(running).rejects.toThrow("sem janela");
  expect(calls.at(-1)).toBe("splash:close");
});
```

O último caso também prova que a falha da API não fica sem tratamento: o Vitest acusa a rejeição solta.

- [ ] **Step 2: Escrever os testes do splash e do `main.ts` que falham**

`splash-window.test.ts`, com `vi.mock("electron", …)` e um `BrowserWindow` falso (`loadURL` resolve; `insertCSS` é um `vi.fn`; `close()` dispara o `closed`). Três casos de `createSplash`:

```ts
// 1. insertCSS rejeita com "quebrou" e o splash está aberto:
expect(log).toHaveBeenCalledWith("[prism] splash: quebrou");
// 2. setStep("ui"), close(), e insertCSS rejeita com "Render frame was disposed before the request completed":
expect(log).not.toHaveBeenCalled();
// 3. a janela fecha:
expect(onClosed).toHaveBeenCalledTimes(1);
```

Em `channels.test.ts`, que já lê o `main.ts` como texto:

```ts
it("o aviso da atualização que não foi instalada espera a abertura terminar (RN-MARCA-011)", () => {
  expect(main).toMatch(/ipcMain\.handle\("prism:update-notice", async \(event\) => \{\s*const current = updates\(event\);\s*await opening;\s*return current\.takeNotice\(\);\s*\}\);/);
});

it("abrir o Prism de novo durante a abertura só leva à janela depois que ela apareceu (RN-MARCA-011)", () => {
  expect(main).toMatch(/app\.on\("second-instance", \(\) => \{\s*void opening\.then\(\(\) => \{/);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd src/client && corepack pnpm exec vitest run electron/startup.test.ts electron/splash-window.test.ts electron/channels.test.ts`
Expected: FAIL (a janela só é criada depois da API; o splash registra a falha; o `main.ts` não espera `opening`).

- [ ] **Step 4: Implementar**

- `startup.ts`: `setStep("api")`; iniciar a API com a falha tratada na mesma linha; criar a janela; esperar a API; `setStep("ui")`; esperar a tela; `show()` só com `!deps.isQuitting()`; no `finally`, fechar o splash. O `onClosed` chama `deps.quit()` só enquanto a abertura não terminou: o fechamento feito pelo próprio `startUp` não encerra o app. A API começa antes da janela porque `describeApi` responde "não está em execução" enquanto `api` for `null`. Reescrever o comentário do arquivo.
- `splash.ts`: uma marca `closed`, posta em `close()` e no evento `closed`; o `.catch` do `setStep` só registra sem ela. Não usar `isDestroyed()` ali: a promessa pode rejeitar antes de a janela constar como destruída.
- `main.ts`: `opening = app.whenReady().then(…).catch(…)`, no lugar do `void app.whenReady()…`; `showSplash: (onClosed) => createSplash({ …, onClosed })`, `quit: () => app.quit()` e `isQuitting: () => quitting !== "no"` no `startUp`; os dois tratadores do passo 2. `startUp` cria a janela na mesma volta em que é chamado, então `opening` já é a promessa certa quando a tela faz o primeiro pedido.

- [ ] **Step 5: Rodar e ver passar**

Run: o comando do passo 3, depois `corepack pnpm typecheck && corepack pnpm lint`. Expected: PASS, sem erro.

- [ ] **Step 6: Documentar**

- Especificação: RN-MARCA-011.
- `src/client/AGENTS.md`, nota "Abertura": a ordem nova; `opening` como a promessa que o aviso de atualização e o `second-instance` esperam; e por que fechar o splash chama `quit()` (com a janela escondida já criada, o `window-all-closed` não dispara).
- `CHANGELOG.md`, em `### Alterado`: `- **Abertura mais rápida:** a tela carrega enquanto o serviço local ainda está subindo.`

- [ ] **Step 7: Commit**

`git commit -m "perf(abertura): carregar a janela principal enquanto a API sobe"`

---

### Task 4: A tela minificada, com os avisos de licença

**Files:**
- Modify: `src/client/electron.vite.config.ts` (`renderer.build`), `src/client/scripts/licenses.mjs`, `src/client/electron-builder.yml:24-47` (`extraResources`), `src/client/scripts/dist.mjs` (a conferência dos avisos antes de empacotar)
- Create: `src/client/scripts/renderer-build.test.ts`
- Test: `src/client/scripts/builder-config.test.ts:26-33`
- Docs: especificação da fatia 1 (RN-SHELL-003, depois da RN-SHELL-002, linha 237), `src/client/AGENTS.md:32-35` e `:4201-4204`

**Interfaces:**
- Produces: `export const styleLicenses = ["node_modules/tailwindcss/LICENSE"]` em `licenses.mjs`, ao lado de `fontLicenses`.

- [ ] **Step 1: Escrever os testes que falham**

`renderer-build.test.ts` constrói, em memória e numa pasta temporária, uma entrada de cinco linhas com as opções do próprio `electron.vite.config.ts` (`config.renderer?.build`): `build({ configFile: false, logLevel: "silent", root: folder, build: { write: false, minify, rollupOptions: { input, output: rollupOptions?.output } } })`, do `vite`.

```ts
// A entrada: `/** @license Prova 1.0 */`, uma função exportada `soma(primeiroNumero, segundoNumero)` com `// comentário comum`, e `globalThis.soma = soma`.
expect(code).toContain("@license Prova 1.0");
expect(code).not.toContain("primeiroNumero");
expect(code).not.toContain("comentário comum");

// Outro caso, `o processo principal e o preload não são minificados`:
expect(config.main?.build?.minify).toBeUndefined();
expect(config.preload?.build?.minify).toBeUndefined();
```

`output.comments` só vale para o JavaScript: minificado, o CSS perde o `/*! tailwindcss … | MIT License */`, o único lugar do pacote com o aviso do Tailwind. A licença dele passa a ir como arquivo, como a das fontes. Em `builder-config.test.ts`:

```ts
// No caso que confere a origem de cada aviso, a lista passa a ser:
[...projectNotices, ...fontLicenses, ...styleLicenses, dotnetStaging]
// E no que confere o destino, entra na lista esperada:
"licenses/tailwindcss/LICENSE"
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd src/client && corepack pnpm exec vitest run scripts/renderer-build.test.ts scripts/builder-config.test.ts`
Expected: FAIL em `not.toContain("primeiroNumero")` e na licença do Tailwind.

- [ ] **Step 3: Implementar**

Em `renderer.build`, `minify: true` e `rollupOptions.output: { comments: { legal: true, annotation: false, jsdoc: false } }`, com um comentário: os avisos `@license` das bibliotecas só existem ali, e o minificador os apagaria.

Em `licenses.mjs`, `styleLicenses`; no `extraResources`, `node_modules/tailwindcss/LICENSE` para `licenses/tailwindcss/LICENSE`; no `dist.mjs`, a lista nova entra na conferência que já falha sem o `LICENSE`, o `NOTICE` ou o de uma fonte. Atualizar os comentários que listam os avisos nos dois primeiros.

- [ ] **Step 4: Rodar e ver passar**

Run: o comando do passo 2, depois `corepack pnpm typecheck && corepack pnpm lint`. Expected: PASS.

- [ ] **Step 5: Conferir a construção de verdade**

```bash
cd src/client && corepack pnpm build
```

```bash
cd src/client && cat out/renderer/assets/*.js | grep -o '@license' | wc -l && cat out/renderer/assets/*.css | grep -o 'light-dark(' | wc -l && cat out/renderer/assets/*.css | grep -c 'lightningcss-light' ; wc -l out/main/main.js
```

Expected: 27 avisos; 114 `light-dark(`; 0 `lightningcss-light` (o minificador não trocou as cores dos temas por um substituto); `main.js` com milhares de linhas. O aviso do Tailwind não está mais no CSS, e a Task 6 confere o arquivo no pacote. Se uma dependência tiver mudado desde 2026-12-23, compare as contagens com as de uma construção sem `minify`, descontados os comentários do CSS.

- [ ] **Step 6: Documentar e commit**

RN-SHELL-003 na especificação; no `src/client/AGENTS.md`, uma frase junto da nota do `electron.vite.config.ts` e a licença do Tailwind na lista de avisos da linha 4201. Sem linha no `CHANGELOG.md`: a pessoa não percebe esse ganho sozinho.

`git commit -m "perf(client): minificar a tela e manter os avisos de licença"`

---

### Task 5: A API do pacote pré-compilada

**Files:**
- Modify: `src/client/scripts/api-layout.mjs:48-50` (`publishArgs`), `src/api/tests/Prism.IntegrationTesting/Api/PublishTests.cs:62-78`
- Test: `src/client/scripts/api-layout.test.ts:38`, o mesmo `PublishTests.cs`
- Docs: especificação da fatia 1 (RN-API-006, depois da RN-API-005, linha 161), `src/client/AGENTS.md:4153-4156`, `CHANGELOG.md`

**Interfaces:**
- Produces: `publishArgs(options)` com `-p:PublishReadyToRun=true` na lista. A pipeline (`scripts/ci/publish-api.sh`) e o `pnpm build:api` já passam por ela.

- [ ] **Step 1: Escrever os testes que falham**

Em `api-layout.test.ts`, no `describe("publishArgs")`:

```ts
it("pré-compila a API em todas as plataformas (RN-API-006)", () => {
  for (const runtimeId of ["win-x64", "linux-x64", "osx-arm64", "osx-x64"]) expect(publishArgs({ ...options, runtimeId })).toContain("-p:PublishReadyToRun=true");
});
```

Em `PublishTests.cs`, dentro do teste que já existe, para `Prism.Api.dll` e `Prism.Infrastructure.dll` da pasta publicada: o cabeçalho nativo só existe num assembly pré-compilado.

```csharp
using var reader = new PEReader(File.OpenRead(Path.Combine(output, assembly)));
Assert.That(reader.PEHeaders.CorHeader!.ManagedNativeHeaderDirectory.Size, Is.GreaterThan(0), $"{assembly} não foi pré-compilado");
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd src/client && corepack pnpm exec vitest run scripts/api-layout.test.ts
```

```bash
dotnet test src/api/tests/Prism.IntegrationTesting/Prism.IntegrationTesting.csproj -c Release --filter "FullyQualifiedName~PublishTests&Name~linux-x64"
```

Expected: FAIL nos dois (falta a opção; `Prism.Api.dll não foi pré-compilado`).

- [ ] **Step 3: Implementar**

Acrescentar `-p:PublishReadyToRun=true` à lista do `publishArgs` e ao comando do `PublishTests`. Nos dois comentários, dizer que o segundo repete o primeiro para conferir o que a pipeline publica.

- [ ] **Step 4: Rodar e ver passar, nas quatro plataformas**

Run: os comandos do passo 2, o segundo com `--filter "FullyQualifiedName~PublishTests"`. Expected: PASS nas quatro, com `RestoreLockedMode` e sem mudança em `packages.lock.json` (`git status --short`).

- [ ] **Step 5: Documentar e commit**

RN-API-006 na especificação. O `src/client/AGENTS.md` transcreve o comando do `build:api`: acrescentar a opção, citando a regra. Em `CHANGELOG.md`, estender a linha da abertura: `- **Abertura mais rápida:** a tela carrega enquanto o serviço local ainda está subindo, e o serviço vai pré-compilado. O instalador cresce cerca de 6 MB.`

`git commit -m "perf(api): publicar a API do pacote pré-compilada"`

---

### Task 6: Medir o pacote e aceitar

**Files:**
- Modify: `docs/superpowers/specs/2026-12-23-consumo-e-abertura-design.md` (seção 7: os números medidos e o tempo da coleta)

**Interfaces:**
- Consumes: as Tasks 1 a 5, já commitadas.

- [ ] **Step 1: Rodar as verificações do repositório**

`bash scripts/ci/verify-client.sh`, `bash scripts/ci/verify-api.sh`, `bash scripts/ci/test-scripts.sh` e `DOTNET_RUNTIME_ID=linux-x64 bash scripts/ci/integration-api.sh`. Expected: todas com saída 0. Anotar a pausa que o `Reveal_WithAnExportRunning_DoesNotInterruptIt` escreve, com ele rodando sozinho: abaixo de 100 ms.

- [ ] **Step 2: Construir os dois pacotes**

A base é o commit `b17c112` (o código da 0.8.0) numa `git worktree` fora da árvore; a outra, o topo da branch. Em cada uma, em `src/client`: `corepack pnpm install --frozen-lockfile`, `corepack pnpm build:api`, `corepack pnpm dist:dir`. A saída é `release/linux-unpacked`. No da branch, conferir que `resources/licenses/tailwindcss/LICENSE` existe.

- [ ] **Step 3: Medir como na seção 2 do desenho**

Na mesma sessão, com `Xvfb`, um gerenciador de janelas e o PostgreSQL local, alternando base e branch, 3 rodadas de cada cenário (5 na abertura, com perfil novo):

- Memória: soma do `Pss` de `/proc/<pid>/smaps_rollup` do processo principal e de todos os descendentes, 60 s depois da última ação.
- CPU: diferença de `utime + stime` dos mesmos processos em 30 s, em porcentagem de um núcleo.
- Abertura: do início do processo até o campo do usuário visível no login.

Expected: os limites das Global Constraints. Se algum não passar, parar e investigar com superpowers:systematic-debugging; não mexer no limite.

- [ ] **Step 4: Usar o pacote da branch de verdade**

Entrar, conectar, consultar 500 linhas, abrir uma segunda janela, bloquear e desbloquear, formatar um SQL, rodar um script com variáveis e carregar um plugin, no tema escuro e no claro, com capturas. Na tela inicial, ao entrar e de novo depois de fechar a última aba: `document.getAnimations()` tem itens logo que ela aparece e nenhum em `running` 4 s depois, e não há `animateMotion` na página.

- [ ] **Step 5: Exercitar a abertura no pacote da branch**

Com `resources/api/Prism.Api` trocado por um script que espera 10 s e executa o original (renomeado para `Prism.Api.real`):

- Aberto normalmente: só o splash por 10 s, depois a janela com o login; nenhuma linha `[prism] splash:` no log.
- Aberto uma segunda vez durante a espera: nenhuma janela aparece antes da hora, e no fim há uma só.
- Splash fechado durante a espera: o app encerra, sem processo sobrando (`Prism.Api.real` inclusive).
- Com `update-attempt.json` igual a `{"from":"<versão do pacote>","to":"9.9.9","forAllUsers":false}` na pasta de dados: o aviso de que a atualização não foi instalada está na tela quando a janela aparece.

Com o script saindo com erro na hora: a janela aparece com o aviso da falha e "Reiniciar".

- [ ] **Step 6: Registrar e enviar**

Escrever na seção 7 do desenho a tabela medida ao lado dos limites e o tempo da coleta com a exportação em andamento, no lugar de "Este tempo ainda não foi medido". Remover a worktree da base e parar só o que esta tarefa iniciou.

`git commit -m "docs(spec): registrar a medição do consumo e da abertura"` e `git push -u origin claude/quirky-edison-qu7abz`.

- [ ] **Step 7: Entregar ao dono o que só ele confere**

O pacote do Windows numa máquina de verdade: abre, entra e consulta; se a janela principal aparece branca antes do fundo escuro (seção 8 do desenho); e o tempo de abertura contra a 0.8.0. Dizer isso na mensagem final como pendente, e não como feito.
