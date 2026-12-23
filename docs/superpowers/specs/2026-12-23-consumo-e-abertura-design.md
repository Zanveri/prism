# Menos memória, menos CPU e abertura mais rápida: desenho

**Data:** 2026-12-23
**Estado:** aprovado pelo dono em 2026-12-23, com a API pré-compilada.
**Escopo:** a marca na barra superior e na tela inicial, a memória que a API usa para derivar a chave da senha, a ordem da
abertura do app, e como a tela e a API são empacotadas. A casca continua em Electron.

## 1. Intenção

O dono perguntou, em 2026-12-23, se valia trocar o Electron por Tauri, GPUI ou outra casca "pra consumir menos recursos". A
medição mostrou que quase todo o ganho está em desperdícios do próprio Prism, e o dono escolheu ficar no Electron e corrigi-los.

O critério do Prism é ser mais rápido e mais direto que o DBeaver, e quem o usa o deixa aberto o dia inteiro. O que pesa é o que
ele gasta **parado**.

## 2. O que foi medido

| | Hoje (0.8.0) | Marca, memória e abertura | + tela minificada | + API pré-compilada |
| --- | --- | --- | --- | --- |
| Memória, uma janela com uma consulta aberta | 638 MB | 494 MB | 484 MB | **490 MB** |
| Memória, duas janelas com consulta | 762 MB | 604 MB | não medido | **590 MB** |
| Memória, tela inicial | 564 MB | 450 MB | não medido | **452 MB** |
| CPU parada, uma janela com consulta | 43% | 6% | 6% | **6%** |
| CPU parada, duas janelas com consulta | 74% | 5% | não medido | **5%** |
| CPU parada, tela inicial | 50% | 2% | não medido | **2%** |
| Do clique até a tela de login | 1,53 s | 1,34 s | 1,27 s | **0,94 s** |

Como foi medido: o pacote num Linux de 4 núcleos **sem GPU**, com PostgreSQL local. A memória é o PSS (o que se soma entre
processos) de todos os processos do app, a API inclusive, 60 s depois da última ação. A CPU é a porcentagem de um núcleo nos 30 s
finais, sem ninguém tocar no app. A consulta traz 500 linhas de uma tabela larga. Mediana de 3 rodadas (5 na abertura, com perfil
novo). Na tela inicial, a segunda coluna é de 2 rodadas com a marca parada desde o começo, e a última já toca a abertura uma vez
(RN-MARCA-010): depois que ela termina, o gasto é o mesmo.

O que não se conclui daqui:

- Windows e macOS não foram medidos. Num computador com GPU a CPU deve ser menor nas duas pontas.
- A abertura varia de uma série para outra: a outra deu 1,68 s, 1,24 s e 1,01 s (sem a coluna da tela minificada). O ganho do
  conjunto se manteve (39% e 40%); o da segunda coluna, não (13% numa, 26% na outra).

De onde vem o gasto:

- **A marca animada na barra e na tela inicial.** Desde 02/12 ela se move sem parar, e cada quadro redesenha a janela. A
  RN-MARCA-009 e o `src/client/AGENTS.md` dizem que a barra fica parada: o código saiu da regra.
- **A memória da derivação.** Cada entrada, desbloqueio ou conferência de senha usa 64 MiB (RN-COFRE-002), e o .NET não os
  devolve ao sistema. A API sozinha fica com 166 MB depois de entrar e com 290 MB depois de cinco entradas; soltando a memória na
  hora, 101 e 126 MB.
- **A abertura em fila.** A janela principal só começa a carregar depois que a API anuncia a porta.
- **A partida da API.** Com a janela em paralelo, quem segura a abertura é a API, que compila o próprio código a cada partida. Ela
  anuncia a porta em cerca de 1,0 s; pré-compilada, em 0,7 s.

## 3. Objetivos, não-objetivos e anti-objetivos

**Objetivos**

- Com o app parado, a marca não se move na área de trabalho, na tela inicial nem no Construir, que são as telas com a marca depois
  do login.
- A memória da derivação volta ao sistema assim que a chave sai.
- A tela carrega enquanto a API sobe, e a API sobe mais rápido.

**Não-objetivos**

- Trocar a casca (seção 4) ou mudar o visual, a não ser o movimento da marca.
- Tirar a animação do login: ela é pedido do dono (RN-MARCA-009) e fica como está, inclusive com o que ela gasta.
- Descarregar abas escondidas ou limitar as linhas carregadas numa aba: mudam o que a pessoa vê ao voltar para a aba, e pedem um
  desenho próprio.

**Anti-objetivos**

- Enfraquecer o Argon2id para gastar menos. Os parâmetros da RN-COFRE-002 não mudam.
- Mostrar a janela principal antes de a API responder, ou esconder a falha dela.

## 4. Abordagens

| Abordagem | O que dá | O que custa |
| --- | --- | --- |
| **Ficar no Electron e corrigir os desperdícios (escolhida)** | 487 MB com uma janela e 580 MB com duas | Mudanças pequenas; nenhuma tela refeita |
| Tauri | Com as mesmas correções, 449 MB e 576 MB. O pacote comprimido cai de cerca de 135 para 43 MB | Portar uns 7 mil linhas da casca; refazer as janelas do resultado, o atualizador e a atualização de quem já instalou no Windows; conferir três motores de navegador |
| GPUI | A maior queda possível na memória da tela (não medida) | Reescrever em Rust cerca de 145 mil linhas de interface, sobre uma biblioteca ainda pré-1.0 |

Os números desta tabela são da comparação entre as cascas, feita antes, com pacotes que tinham também o outro modo do coletor de
lixo, o cache de código do V8 e o corretor ortográfico desligado (seção 8). O dono escolheu a primeira em 2026-12-23. A decisão volta à mesa se o tamanho do instalador passar a ser o problema, ou se uma medição no
Windows mostrar uma diferença bem maior. No Windows o Tauri também usa Chromium (WebView2).

## 5. Regras

- **RN-MARCA-009** (muda num ponto). Onde diz que a animação "só existe no login: a barra, o bloqueio, o splash e o ícone ficam
  parados", passa a dizer que a animação completa só existe no login, que a tela inicial mostra só a abertura dela, uma vez
  (RN-MARCA-010), e que a barra, o bloqueio, o splash e o ícone ficam parados. Na barra superior a regra não muda, e o código volta
  a ela.
- **RN-MARCA-010** (nova). A tela inicial da área de trabalho mostra a marca com a abertura do login, uma vez, cada vez que ela
  aparece: o prisma acende, o raio atravessa e as faixas se abrem, em menos de três segundos. Depois fica parada, sem brilho que
  respira, ponto que pulsa, faixa que clareia nem partículas. Com "reduzir movimento" ligado, já aparece parada e inteira.
- **RN-MARCA-011** (nova). A janela principal é criada e carrega, escondida, logo depois do splash, ao mesmo tempo que a API sobe.
  Ela só aparece quando as duas coisas terminaram: a API respondeu (ou falhou) e a tela está pronta. Abrir o Prism de novo nesse
  meio-tempo não a mostra antes, e fechar o splash continua encerrando o app. O aviso da atualização que não foi instalada
  (RN-INSTALA-003) só começa a contar o tempo dele quando a janela pode aparecer. Os textos e a ordem dos passos do splash
  (RN-MARCA-003) não mudam: o passo 2 aparece quando a API responde, e some logo se a tela já está pronta. Se a API não sobe, vale a
  RN-MARCA-004.
- **RN-COFRE-014** (nova). Toda derivação de chave a partir de senha devolve ao sistema a memória que usou, assim que a chave sai
  e antes de responder: ao criar a conta, entrar, desbloquear, conferir ou trocar a senha, exportar e importar conexões. Vale para
  a senha certa e para a errada, com o mesmo trabalho nos dois casos (RN-COFRE-006). O resultado da derivação e o formato do cofre
  não mudam.
- **RN-SHELL-003** (nova). O JavaScript e o CSS da tela vão minificados no app construído. O do processo principal e o do preload
  não, para o log de erro continuar legível. Os avisos de licença das bibliotecas da tela continuam no pacote: os
  `@license`, que só existem dentro do JavaScript, ficam nele, e a licença das bibliotecas cujo aviso a minificação apaga (o do
  Tailwind, que só existe no CSS, e os que não são marcados com `@license`) passa a ir como arquivo, ao lado das licenças das fontes.
- **RN-API-006** (nova). A API do pacote vai pré-compilada (ReadyToRun do .NET) em todas as plataformas. Em desenvolvimento nada
  muda.

## 6. O que muda em cada parte

| Parte | Mudança |
| --- | --- |
| `top-bar.tsx` | `PrismMark` sem `animated`. O caso do `top-bar.test.ts` que hoje exige a marca animada passa a exigir a parada. |
| `prism-mark.tsx`, `globals.css`, `workbench-home.tsx` | O modo animado do `PrismMark` só serve à tela inicial e vira "a abertura, uma vez": as regras da abertura do `.prism-scene` sem as de repouso, e sem partículas. O login (`PrismMarkGroup`, com as partículas de `brand-panel.tsx`) não muda. |
| `VaultCrypto.DeriveKey` | Solta a memória no fim. É o ponto único: o `VaultService` e o `ConnectionFileService` recebem essa função pelo construtor. |
| `electron/startup.ts` | A janela é criada sem esperar a API; `show()` espera as duas. Os testes da ordem mudam com a regra. |
| `electron/main.ts` | O `second-instance` não mostra nem foca uma janela que ainda não apareceu. Fechar o splash antes de a janela aparecer passa a chamar `app.quit()`: hoje quem encerra o app é o `window-all-closed`, que com a janela escondida já criada deixa de disparar. A tela que pergunta cedo pelo endereço da API já espera a resposta (`describeApi`): isso não muda. |
| `electron/splash.ts` | Com a tela já pronta, o splash fecha enquanto o passo 2 ainda está sendo posto, e hoje isso escreveria uma falha no log a cada abertura (visto na sonda). `setStep` não registra a falha de um splash que já fechou. |
| Aviso de atualização (`takeNotice`) | O aviso é entregue uma vez só, fica acima do `ApiGate` e some em 8 s. Com a janela escondida e a API demorando mais que isso, ninguém o veria. A entrega passa a esperar a API responder ou falhar. |
| `electron.vite.config.ts` | `minify` só no `renderer`, com os comentários de licença mantidos (`output.comments.legal`): sem isso o Vite os apaga ao minificar. Conferido: os 27 avisos ficam, e custam 6 KB. Isso só vale para o JavaScript: a licença do Tailwind entra nos avisos do pacote (`licenses.mjs` e `electron-builder.yml`). |
| `scripts/api-layout.mjs` | `publishArgs` ganha a opção do ReadyToRun, com o caso no `api-layout.test.ts`. A pipeline chama esse mesmo arquivo. |
| `PublishTests.cs` | Monta o próprio `dotnet publish`: ganha a mesma opção, para continuar conferindo o que a pipeline publica. |

**A memória da derivação.** Na sonda, uma coleta completa do .NET com compactação (`GC.Collect` no modo `Aggressive`), logo depois
da derivação, custou de 9 a 19 ms, para uma derivação de 140 a 430 ms. O objeto do Argon2 precisa já estar fora de alcance quando
a coleta roda. Ela para a API inteira enquanto roda, e a parada cresce com o que ela tiver na memória; por isso o aceite a
mede com uma exportação em andamento. As derivações pequenas dos testes de unidade não têm o que soltar e não devem pagar a coleta.

**A API pré-compilada.** Publiquei para as quatro plataformas da pipeline, com e sem a opção, a partir do Linux, e as de Windows e
macOS com os lock files travados, como ela faz: todas passaram. Só a do Linux foi executada. O custo é de tamanho:

| API | No disco | Comprimida |
| --- | --- | --- |
| Windows x64 | de 118 para 135 MB | de 39 para 46 MB |
| Linux x64 | de 117 para 133 MB | de 39 para 45 MB |
| macOS arm64 | de 124 para 144 MB | de 35 para 40 MB |
| macOS x64 | de 114 para 131 MB | de 38 para 45 MB |

**Onde fica escrito.** As regras novas entram na especificação da fatia 1, junto das da mesma família. O `src/client/AGENTS.md`
ganha a tela inicial na nota da animação e a abertura em paralelo na do processo principal; o `src/api/AGENTS.md`, a memória da
derivação. O `CHANGELOG.md` ganha uma linha para cada ganho que a pessoa percebe.

## 7. Testes e aceite

- A barra superior não tem animação nenhuma. A tela inicial não tem animação sem fim. O login continua com as dele.
- A abertura: a janela é criada antes de a API responder; não aparece antes disso, nem antes de estar pronta, em qualquer ordem de
  chegada; com a API falhando, aparece com o aviso; o splash fecha uma vez, sem falha no log; fechar o splash no meio encerra o
  app; com a API demorando mais de 8 s, o aviso da atualização que não foi instalada ainda aparece.
- A derivação devolve a mesma chave de antes (os vetores que já existem), e solta a memória com a senha certa e com a errada.
- Conferir a senha do Prism (revelar a senha de uma conexão, RN-CONN-002) com uma exportação grande em andamento não a interrompe, e
  a coleta fica abaixo de 100 ms. Medido com o teste rodando sozinho, três vezes, com três conferências em
  cada: de 22 a 53 ms. Entrar e desbloquear não servem para o teste: os dois fecham o cofre, e isso já cancela as exportações
  (RN-EXPORT-016).
- O JavaScript do pacote minificado ainda tem os avisos `@license` das bibliotecas, e o pacote tem a licença do Tailwind.
- O pacote construído, aberto de verdade: entrar, conectar, consultar, abrir uma segunda janela, bloquear e desbloquear, formatar
  um SQL, usar variáveis num script (o *worker*) e carregar um plugin. Os três últimos são os que a minificação poderia quebrar.
- O pacote do Windows, numa máquina de verdade: abre, entra e consulta. É o que confirma a API pré-compilada fora do Linux.

O consumo, medido como na seção 2, na mesma máquina e na mesma sessão, antes e depois:

| | Limite | 0.8.0 | Com as mudanças |
| --- | --- | --- | --- |
| Uma janela com consulta | até 530 MB e 10% de CPU | 616 MB e 39% | **507 MB e 6%** |
| Duas janelas com consulta | até 640 MB e 10% de CPU | 744 MB e 69% | **604 MB e 5%** |
| Tela inicial, depois da abertura da marca | até 480 MB e 5% de CPU | 582 MB e 44% | **466 MB e 2%** |
| Do clique até o login | pelo menos 30% menos que a 0.8.0 | 1,41 s | **0,93 s (34% menos)** |

Medido em 2026-12-23 com os pacotes construídos do código da 0.8.0 e desta mudança, alternados: mediana de 3 rodadas, e de 5 na
abertura. Uma segunda série da abertura deu 1,63 s e 1,04 s (36% menos). As rodadas de cada cenário ficaram a menos de 10 MB uma da
outra com as mudanças, e a menos de 17 MB na 0.8.0. Os números da 0.8.0 diferem um pouco dos da seção 2 porque são de outra sessão.

## 8. O que ficou de fora, e por quê

- **Trocar o modo do coletor de lixo do .NET.** No uso normal deu a mesma memória (189 MB nos dois modos).
- **Cache de código do V8 e desligar o corretor ortográfico.** A abertura não mudou além do ruído.
- **`--disable-gpu`.** Poupou 50 MB no processo de GPU desta máquina, mas passaria o desenho para a CPU em quem tem GPU.
- **O quadro branco ao abrir.** Nesta máquina a janela principal às vezes aparece branca por um quadro (cerca de 16 ms) antes de
  pintar o fundo escuro. Já acontece na 0.8.0 (3 de 5 aberturas) e continua com as mudanças (8 de 10). A amostra não diz se piora.
  Conferir no Windows; se aparecer lá, é correção à parte.

## 9. Decisões minhas, para o dono conferir

1. **A tela inicial toca a abertura uma vez e para.** O dono aprovou a barra parada. Na tela inicial decidi assim porque parar só a
   barra deixa a CPU em 44% ali, e o destaque que ela ganhou em 02/12 continua. É também o que muda a RN-MARCA-009.
2. **A API pré-compilada entra, e o instalador cresce uns 6 MB.** Encurta a abertura em 0,2 a 0,3 s, perto do que dá carregar a
   janela em paralelo, mas vai contra a 0.8.0, que tirou drivers do pacote para diminuí-lo. Ela sai sem afetar o resto; sem ela, o
   limite da abertura na seção 7 passa a 10%.
3. **A tela minificada entra.** Poupa pouco (uns 10 MB e menos de 0,1 s), mas são poucas linhas de configuração e corta mais de 4 MB
   do pacote instalado.
4. **A coleta roda antes da resposta, e não em segundo plano.** Custa até uns 20 ms na entrada e não deixa trabalho solto depois.
