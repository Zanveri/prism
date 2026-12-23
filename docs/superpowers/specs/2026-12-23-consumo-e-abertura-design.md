# Menos memória, menos CPU e abertura mais rápida: desenho

**Data:** 2026-12-23
**Estado:** rascunho, ainda não aprovado. Os trechos marcados "em medição" esperam a última bateria.
**Escopo:** a marca na barra superior e na tela inicial, a memória que a API usa para derivar a chave da senha, a ordem da
abertura do app e a tela minificada. A casca continua em Electron.

## 1. Intenção

O dono perguntou, em 2026-12-23, se valia trocar o Electron por Tauri, GPUI ou outra casca "pra consumir menos recursos". A
medição mostrou que quase todo o ganho está em desperdícios do próprio Prism, e o dono escolheu ficar no Electron e corrigi-los.

O critério do `PRODUCT.md` é ser mais rápido e mais leve que o DBeaver, e quem usa o Prism o deixa aberto o dia inteiro. O que
pesa é o que ele gasta **parado**.

## 2. O que foi medido

O pacote da 0.8.0 num Linux de 4 núcleos **sem GPU**, com PostgreSQL local. A memória é o PSS (o que se soma entre processos) de
todos os processos do app, a API inclusive; a CPU é a porcentagem de um núcleo, em 30 s sem ninguém tocar no app. Mediana de 3
rodadas (2 na tela inicial, 5 na abertura).

*(em medição: a tabela por conjunto de ajustes)*

Num computador com GPU a CPU deve ser menor nas duas colunas. Windows e macOS não foram medidos.

De onde vem:

- **A marca animada na barra.** Desde 02/12 ela se move sem parar em todas as telas, e cada quadro redesenha a janela. A
  RN-MARCA-009 e o `src/client/AGENTS.md` dizem que a barra fica parada: o código saiu da regra.
- **A memória da derivação.** Cada entrada, desbloqueio ou conferência de senha usa 64 MiB (RN-COFRE-002), e o .NET não os
  devolve ao sistema. A API sozinha fica com 166 MB depois de entrar e com 290 MB depois de cinco entradas; soltando a memória na
  hora, 101 e 126 MB.
- **A abertura em fila.** A janela principal só começa a carregar depois que a API anuncia a porta.

## 3. Objetivos, não-objetivos e anti-objetivos

**Objetivos**

- Com o app parado, nada se move na área de trabalho, na tela inicial nem nas Configurações.
- A memória da derivação volta ao sistema assim que a chave sai.
- A tela carrega enquanto a API sobe.

**Não-objetivos**

- Trocar a casca (seção 4) ou mudar o visual, a não ser o movimento da marca.
- Tirar a animação do login: ela é pedido do dono (RN-MARCA-009) e fica como está.
- Descarregar abas escondidas ou limitar as linhas carregadas numa aba: mudam o que a pessoa vê ao voltar para a aba, e pedem um
  desenho próprio.

**Anti-objetivos**

- Enfraquecer o Argon2id para gastar menos. Os parâmetros da RN-COFRE-002 não mudam.
- Mostrar a janela principal antes de a API responder, ou esconder a falha dela.

## 4. Abordagens

| Abordagem | O que dá | O que custa |
| --- | --- | --- |
| **Ficar no Electron e corrigir os desperdícios (escolhida)** | 1 janela com consulta: de 653 para 487 MB, com CPU parada de 37% para 5% | Mudanças pequenas; nenhuma tela refeita |
| Tauri | Com as mesmas correções, 449 MB com 1 janela e 576 MB com 2 (Electron: 580). O pacote comprimido cai de cerca de 135 para 43 MB | Portar uns 7 mil linhas da casca; refazer as janelas do resultado, o atualizador e a atualização de quem já instalou no Windows; conferir três motores de navegador |
| GPUI | A maior queda possível na memória da tela (não medida) | Reescrever em Rust cerca de 145 mil linhas de interface, sobre uma biblioteca ainda pré-1.0 |

Os números desta tabela são de um pacote que tinha também as opções da seção 8. O dono escolheu a primeira em 2026-12-23. A
decisão volta à mesa se o tamanho do instalador passar a ser o problema, ou se uma medição no Windows mostrar uma diferença bem
maior. No Windows o Tauri também usa Chromium (WebView2).

## 5. Regras

- **RN-MARCA-009** (não muda; o código volta a ela). Na barra superior a marca fica parada, em toda tela.
- **RN-MARCA-010** (nova). A tela inicial da área de trabalho mostra a marca com a abertura do login, uma vez, cada vez que ela
  aparece: o prisma acende, o raio atravessa e as faixas se abrem, em pouco mais de dois segundos. Depois fica parada, sem brilho
  que respira, ponto que pulsa, faixa que clareia nem partículas. Com "reduzir movimento" ligado, já aparece parada e inteira.
- **RN-COFRE-014** (nova). Toda derivação de chave a partir de senha devolve ao sistema a memória que usou, assim que a chave sai
  e antes de responder: ao entrar, desbloquear, conferir ou trocar a senha, exportar e importar conexões. Vale para a senha certa
  e para a errada, com o mesmo trabalho nos dois casos (RN-COFRE-006). O resultado da derivação e o formato do cofre não mudam.
- **RN-MARCA-011** (nova). A janela principal é criada e carrega, escondida, logo depois do splash, ao mesmo tempo que a API sobe.
  Ela só aparece quando as duas coisas terminaram: a API respondeu (ou falhou) e a tela está pronta. Os textos e a ordem dos
  passos do splash (RN-MARCA-003) não mudam: o passo 2 aparece quando a API responde, e some logo se a tela já está pronta. Se a
  API não sobe, vale a RN-MARCA-004.
- **RN-SHELL-003** (nova). O JavaScript da tela vai minificado no app construído. O do processo principal e o do preload não, para o log
  de erro continuar legível.

## 6. O que muda em cada parte

| Parte | Mudança |
| --- | --- |
| `top-bar.tsx` | `PrismMark` sem `animated`. O caso do `top-bar.test.ts` que hoje exige a marca animada passa a exigir a parada. |
| `prism-mark.tsx`, `globals.css`, `workbench-home.tsx` | O modo animado do `PrismMark` só serve à tela inicial e vira "a abertura, uma vez": as regras da abertura do `.prism-scene` sem as de repouso, e sem partículas. O login (`PrismMarkGroup`, com as partículas de `brand-panel.tsx`) não muda. |
| `VaultCrypto.DeriveKey` | Solta a memória no fim. É o ponto único: o `VaultService` e o `ConnectionFileService` recebem essa função pelo construtor. |
| `startup.ts` | A janela é criada sem esperar a API; `show()` espera as duas. Os testes da ordem mudam com a regra. |
| `electron.vite.config.ts` | `minify` só no `renderer`. |

**A memória da derivação.** Na sonda, uma coleta completa do .NET com compactação (`GC.Collect` no modo `Aggressive`), logo depois
da derivação, custou de 9 a 19 ms por entrada, para uma derivação de 140 a 430 ms. O objeto do Argon2 precisa já estar fora de
alcance quando a coleta roda. As derivações pequenas dos testes de unidade não têm o que soltar e não devem pagar a coleta.

**Onde fica escrito.** As regras novas entram na especificação da fatia 1: a RN-MARCA-010 e a 011 depois da 009, a RN-COFRE-014 e a
RN-SHELL-003 nas seções delas. O `src/client/AGENTS.md` ganha a tela inicial na nota da animação e a abertura em paralelo na do
processo principal; o `src/api/AGENTS.md`, a memória da derivação. O `CHANGELOG.md` ganha uma linha para cada ganho que a pessoa
percebe.

## 7. Testes e aceite

- A barra superior não tem animação nenhuma. A tela inicial não tem animação sem fim. O login continua com as dele.
- A abertura: a janela é criada antes de a API responder; não aparece antes disso, nem antes de estar pronta, em qualquer ordem de
  chegada; com a API falhando, aparece com o aviso; o splash fecha uma vez.
- A derivação devolve a mesma chave de antes (os vetores que já existem) e solta a memória com a senha certa e com a errada.
- O pacote construído, aberto de verdade: entrar, conectar, consultar, abrir uma segunda janela, bloquear e desbloquear, formatar
  um SQL, usar variáveis num script (o *worker*) e carregar um plugin. Os três últimos são os que a minificação poderia quebrar.

A mesma medição da seção 2, na mesma máquina, antes e depois. É aceito com:

*(em medição: os limites de aceite saem da tabela da seção 2)*

## 8. O que ficou de fora, e por quê

- **Compilar a API antes, no pacote (ReadyToRun).** *(em medição: o ganho na abertura e o peso no instalador)*
- **Trocar o modo do coletor de lixo do .NET.** No uso normal deu a mesma memória (189 MB nos dois modos).
- **Cache de código do V8 e desligar o corretor ortográfico.** A abertura não mudou além do ruído.
- **`--disable-gpu`.** Poupou 50 MB no processo de GPU desta máquina, mas passaria o desenho para a CPU em quem tem GPU.

## 9. Decisões minhas, para conferir

1. A tela inicial toca a abertura uma vez e para. O dono aprovou a barra parada; a tela inicial eu decidi assim porque ela tem o
   mesmo gasto (56% de um núcleo com ela aberta, na máquina da medição), e o destaque pedido em 02/12 continua lá.
2. A coleta roda antes da resposta, e não em segundo plano: custa até uns 20 ms na entrada e não deixa trabalho solto depois.
3. A tela minificada entra agora. Ela não estava entre os três ajustes que apresentei; os números que mostrei a incluíam.
