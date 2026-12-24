# O que o DBeaver faz e o Prism ainda não

Mapeamento de 24/12/2026, com o código do Prism na `develop` (`3d840b5`) e o DBeaver pela [wiki oficial](https://github.com/dbeaver/dbeaver/wiki) e pelo código aberto dele. São **578 lacunas**: 415 que faltam por inteiro e 163 que o Prism faz em parte. Outras 126 funções do DBeaver o Prism já tem e não estão aqui.

Esta lista não é especificação. Cada item vira regra em `docs/superpowers/specs/` antes de ser implementado; ao entrar na `develop`, marque a caixa.

| Área | Alto | Médio | Baixo | Total |
| --- | ---: | ---: | ---: | ---: |
| Editor SQL, scripts e execução | 26 | 62 | 58 | 146 |
| Resultado, edição e transferência de dados | 39 | 68 | 67 | 174 |
| Navegador, objetos do banco e diagrama | 30 | 55 | 66 | 151 |
| Conexão, drivers e o aplicativo | 18 | 48 | 41 | 107 |
| **Total** | **113** | **233** | **232** | **578** |

## Como ler

- **Valor**: o quanto pesa no dia a dia de quem desenvolve ou dá suporte com Informix, Db2 e PostgreSQL. É uma opinião do mapeamento, não uma medida de uso.
- **Esforço**: P (pequeno), M (médio), G (grande) e GG (um projeto à parte). É estimativa pela leitura do código.
- **Só nas edições pagas**: o DBeaver Community não tem. São 61 itens; os outros 517 estão na edição gratuita.
- **Conferido**: a ausência foi procurada duas vezes no código do Prism, por buscas diferentes. São 118 itens, entre eles todos os de valor alto. Os outros 460 passaram por uma busca só: confira antes de começar um deles.
- **Leva**: a posição na ordem sugerida abaixo.

## Consertar antes

O mapeamento esbarrou em defeitos do próprio Prism. Nenhum foi testado contra um servidor de banco; cada um diz como foi visto.

- [ ] **O filtro da grade não funciona no MySQL e no MariaDB.** O "Filtrar por valor" e o "Personalizado" escrevem o nome da coluna entre aspas duplas (`"nome" = 'ana'`), que no MySQL padrão é um texto, e não a coluna: a consulta roda, sem erro, com o resultado errado. *Visto rodando a função do filtro.* Em `grid-export/value-filter.ts` e `navigator-menu.ts`, o `quoteIdentifier` é chamado sem o banco.
- [ ] **Cinco drivers do catálogo não abrem: SQL Server, DuckDB, ClickHouse, BigQuery e Databricks** (`conn-078`). *Visto baixando os pacotes do catálogo e carregando cada um com o código da API, no Linux.* No SQL Server o catálogo baixa o arquivo que só responde "plataforma não suportada", e é o mesmo no Windows e no macOS; no DuckDB e no BigQuery faltam as dependências; no ClickHouse e no Databricks o código procura outro nome de biblioteca. MySQL, MariaDB, Oracle e Firebird carregam e tentam a rede.
- [ ] **O Construir oferece bancos para os quais não gera o DDL certo** (`nav-055`, `nav-056`). Para MySQL, SQLite e SQL Server sai sintaxe de PostgreSQL. *Visto rodando o gerador; o SQLite recusou o resultado.* No curto prazo, basta oferecer só PostgreSQL, Db2 e Informix.
- [ ] **A aba SSL não tem efeito no Oracle e no Firebird** (`conn-040`). A pessoa liga o SSL e a conexão ignora a escolha, sem aviso. *Visto lendo o código:* o `ApplySsl` só trata MySQL, MariaDB, SQL Server e ClickHouse.
- [ ] **A conexão somente leitura usa as regras do Db2 nos bancos sem regra própria** (SQLite, SQL Server, Oracle, Firebird, DuckDB, ClickHouse, BigQuery e Databricks). *Visto lendo o `ReadOnlySql.DialectOf`;* falta conferir se algum comando de gravação escapa ou se alguma leitura é recusada à toa.

## Ordem sugerida

Levas pequenas, cada uma útil sozinha. A ordem é sugestão: qualquer item pode passar à frente.

### Leva 1: Uso diário, tudo pequeno

Cada item é curto e ninguém depende de outro. É por aqui que eu começaria.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `sql-011` | Abrir um arquivo .sql do disco no editor | P |
| `sql-012` | Salvar o texto do editor num arquivo .sql | P |
| `nav-037` | Ver o código da visão | P |
| `nav-046` | Padrão, identidade e coluna gerada na lista de colunas | P |
| `sql-155` | Achar o nome pelo meio | P |
| `conn-118` | Lembrar o tamanho e a posição da janela | P |
| `conn-107` | Aviso do sistema quando o comando demorado termina | P |
| `conn-122` | Andar entre as abas pelo teclado como no DBeaver | P |

### Leva 2: Ler o resultado

A grade ganha o que mais se usa do DBeaver para achar e resumir dados.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `data-031` | Localizar na grade | M |
| `data-032` | Mostrar só as linhas que casam com a busca | P |
| `data-018` | Ir para uma coluna pelo nome | P |
| `data-020` | Carregar todas as linhas | P |
| `data-001` | Visão de registro (uma linha na vertical) | M |
| `data-038` | Ocultar e mostrar colunas | M |
| `data-039` | Ocultar as colunas vazias | P |
| `data-136` | Painel de cálculo | P |

### Leva 3: Rotinas e gatilhos

Ver e executar o que está guardado no banco. É o ponto mais forte para Informix e Db2.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `nav-038` | Ver o código de procedures e functions | M |
| `nav-019` | Parâmetros das rotinas e sobrecargas | M |
| `nav-033` | Gerar a chamada da rotina | P |
| `sql-005` | Executar procedure ou função com diálogo de parâmetros | M |
| `nav-041` | Gatilhos da tabela e o código deles | M |
| `sql-095` | Saída do servidor (Output) | M |
| `sql-216` | Gerar INSERT, UPDATE, DELETE e MERGE pela árvore | P |

### Leva 4: Produção com menos risco

Cada conexão passa a ter o próprio modo de transação e a mostrar o que está em aberto.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `conn-024` | Modo de transação e isolamento por conexão | P |
| `conn-021` | Comportamento que vem do tipo de conexão | M |
| `conn-022` | Cor do ambiente na aba e no editor | P |
| `sql-196` | Ver os comandos da transação aberta | P |
| `sql-192` | Commit inteligente (Smart commit) | M |
| `sql-065` | Atualizar o navegador e o autocompletar depois de DDL | M |

### Leva 5: Escrever SQL mais rápido

| Item | O que entra | Esforço |
| --- | --- | --- |
| `sql-151` | Colunas das tabelas do comando sem escrever o alias | M |
| `sql-152` | Trocar o * pela lista de colunas | P |
| `sql-175` | Modelos com abreviação e gerenciador | M |
| `sql-136` | Dica com os dados do objeto sob o ponteiro | M |
| `sql-106` | Escolher o esquema ativo da aba (Ctrl+0) | M |
| `conn-025` | Esquema padrão da conexão | M |
| `sql-185` | Pedir valores de :nome, ? e ${nome} | M |
| `sql-047` | Transformar a lista selecionada em lista de IN | P |
| `sql-032` | Executar numa aba de resultado nova (Ctrl+\) | M |

### Leva 6: Achar objetos

A nav-024 entra antes: a árvore só com o que o banco tem é a base dos tipos novos.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `nav-024` | Mostrar só as pastas que o banco tem | M |
| `nav-020` | Abrir objeto do banco pelo nome (Ctrl+Shift+D) | M |
| `nav-129` | Buscar coluna, rotina, índice e outros objetos pelo nome | M |
| `nav-012` | Selecionar vários objetos na árvore | M |
| `nav-156` | Favoritos de tabelas e outros objetos | M |
| `nav-001` | Filtro de objetos por pasta (incluir e excluir com curinga) | M |
| `nav-007` | Descrição do objeto ao lado do nome na árvore | P |
| `nav-017` | Arrastar tabela ou coluna da árvore para o editor SQL | P |
| `nav-093` | Aliases de tabela | P |
| `nav-108` | Sinônimos | P |
| `data-221` | Buscar e filtrar nas listas da Estrutura | P |
| `sql-017` | Buscar texto dentro de todos os scripts | M |

### Leva 7: Filtrar e editar na grade

| Item | O que entra | Esforço |
| --- | --- | --- |
| `data-055` | Menu de filtro da coluna (F11) | P |
| `data-057` | Filtrar por valores distintos lidos do banco | M |
| `data-059` | Filtro salvo por tabela | M |
| `data-060` | Histórico de filtros | P |
| `data-090` | Gravar a chave virtual entre sessões | P |
| `data-102` | Colar um bloco em várias células | M |
| `data-104` | Abrir o resultado no Excel ou no navegador | P |
| `data-122` | Colorir a linha inteira pelo valor | P |
| `data-040` | Fixar colunas à esquerda | M |
| `data-043` | Lembrar largura, ordem e visibilidade das colunas por tabela | M |
| `data-085` | Escolher o valor da chave estrangeira na tabela referenciada | M |
| `data-094` | Mostrar os valores que o banco gerou depois do INSERT | M |
| `data-128` | Descrição da chave estrangeira ao lado do código | M |
| `data-137` | Painel de agrupamento | M |
| `data-028` | Ir às linhas que referenciam esta | M |
| `data-140` | Painel de referências | M |

### Leva 8: Conexão e rede

| Item | O que entra | Esforço |
| --- | --- | --- |
| `conn-002` | Propriedades do driver por conexão | M |
| `conn-023` | Comandos de inicialização da sessão | M |
| `conn-114` | Trazer do DBeaver o que ainda fica de fora | M |
| `conn-033` | Servidores de salto no SSH | M |
| `conn-045` | Perfis de rede reutilizáveis | M |
| `conn-057` | Um login para várias conexões | M |
| `conn-044` | Proxy do próprio aplicativo | M |
| `conn-071` | Instalar driver de um arquivo, sem internet | M |
| `conn-060` | Entrar com o cofre de senhas do sistema | M |
| `conn-110` | Abrir um arquivo .sql pelo sistema | M |

### Leva 9: Criar e alterar objetos

| Item | O que entra | Esforço |
| --- | --- | --- |
| `nav-053` | Criar tabela pela árvore | M |
| `nav-054` | Alterar a tabela a partir da Estrutura | M |
| `data-223` | Criar, alterar e excluir colunas, chaves e índices pela Estrutura | M |
| `nav-055` | Construir com o DDL certo no MySQL e no MariaDB | G |
| `nav-061` | Criar e alterar visão | P |
| `nav-062` | Criar e alterar procedure e function | M |
| `nav-067` | Excluir objetos pela árvore, com prévia | M |
| `nav-045` | DDL completo da tabela, como o banco o tem | M |
| `nav-043` | Dependências do objeto | M |
| `nav-142` | Chaves estrangeiras lógicas (virtuais) | M |
| `nav-130` | Buscar dentro do código e das descrições | M |

### Leva 10: Dados em volume

A conn-102 (tarefas salvas) é a base do que se repete ou se agenda.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `data-161` | Exportar só as linhas escolhidas | P |
| `data-160` | Exportar várias tabelas de uma vez | M |
| `data-183` | Criar a tabela de destino na importação | M |
| `data-184` | O que fazer com chave repetida | M |
| `data-185` | Pular as linhas com erro e listar quais foram | M |
| `data-197` | Copiar várias tabelas de uma vez | M |
| `data-198` | Criar a tabela de destino na cópia | M |
| `conn-102` | Tarefas salvas | G |
| `sql-230` | Tarefa de scripts em várias conexões | G |

### Leva 11: Projetos grandes

Cada um pede uma especificação própria.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `sql-206` | Plano de execução no Db2 | M |
| `nav-163` | Ver as sessões abertas no servidor | M |
| `nav-166` | Ver quem está bloqueando quem | M |
| `sql-131` | Conferir nomes de tabelas e colunas enquanto se digita | G |
| `nav-133` | Buscar um texto nos dados de várias tabelas | G |
| `nav-152` | Comparar a estrutura de dois objetos ou esquemas | G |
| `nav-153` | Gerar o script que iguala dois esquemas | G |
| `data-201` | Comparar os dados de duas tabelas | G |
| `data-202` | Comparar dois resultados abertos | M |
| `data-208` | Backup do PostgreSQL | G |
| `data-209` | Restaurar backup do PostgreSQL | M |
| `data-211` | Dump do MySQL e do MariaDB | M |
| `data-212` | Restaurar dump do MySQL e do MariaDB | P |

### Leva 12: Inteligência artificial

Só depois da sua decisão, porque manda nomes ou dados do banco para fora.

| Item | O que entra | Esforço |
| --- | --- | --- |
| `sql-240` | Configurar provedores de IA por perfil | M |
| `sql-243` | Escolher o que a IA vê de cada conexão | M |
| `sql-247` | Desligar a IA, pedir consentimento e ver o que foi enviado | P |
| `sql-241` | Chat de IA sobre a conexão | G |
| `sql-249` | Explicar e corrigir o erro com IA | P |

## Precisam da sua decisão

Estes contrariam uma regra atual ou mudam uma escolha do produto, então não começam sem um sim:

- `conn-008`, reconectar sozinho: a RN-SESSAO-004 diz o contrário.
- `conn-071` e `conn-072`, driver por arquivo e por outro repositório: a RN-DRIVER-008 fixa a origem dos drivers.
- `conn-060`, entrar com o cofre de senhas do sistema: hoje só a senha da pessoa abre o cofre.
- `sql-240` a `sql-259`, inteligência artificial: manda nomes, e talvez dados, do banco para um serviço de fora.

## Lista completa

Dentro de cada grupo, do maior valor para o menor e do menor esforço para o maior.

### Editor SQL, scripts e execução

#### Abrir scripts

- [ ] **Executar procedure ou função com diálogo de parâmetros** (`sql-005`, **valor alto**, esforço M, todos com rotinas (PostgreSQL, Db2, Informix, MySQL, MariaDB, SQL Server, Oracle, Firebird), leva 3, conferido). "Execute stored procedure", no menu da rotina, pede os valores dos parâmetros, monta a chamada certa para o banco (CALL, SELECT, EXEC…) num console e a executa. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Seletor de scripts da conexão (F3)** (`sql-001`, valor médio, esforço P). F3 ou Ctrl+[ abre a lista "Choose SQL Script" com os scripts da conexão ativa: nome, data, prévia do texto, pasta, filtro por nome, "New Script" e "Show scripts for all connections". *Falta no Prism:* Filtrar pelos scripts da conexão da aba (com a opção de ver todos), mostrar data, pasta e as primeiras linhas do texto, e criar um script já ligado à conexão dali. [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Abrir o script recente da conexão** (`sql-002`, valor médio, esforço P). Ctrl+Enter numa conexão do navegador ("Recent SQL script") abre o último script usado nela, ou cria um se não houver. Depende de `sql-001`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Ler os objetos selecionados num console, já executando** (`sql-004`, valor médio, esforço P). "Read data in SQL console", no menu dos objetos selecionados, abre um console com o SELECT de cada um e já o executa. *Falta no Prism:* Executar ao abrir e aceitar várias tabelas selecionadas, com um comando por tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Executar arquivos de script sem abrir no editor** (`sql-006`, valor médio, esforço M). "Execute SQL script…", nos scripts selecionados do Project Explorer, roda cada um na conexão dele sem abrir o editor. *Falta no Prism:* Executar sem o diálogo de valores e escolher vários scripts de uma vez, na ordem. Depende de `sql-230`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Escolher o que o botão SQL abre por padrão** (`sql-003`, valor baixo, esforço P). O botão SQL da barra lembra a ação padrão (abrir script, script recente, novo script ou console) e a executa no clique simples. Depende de `sql-002`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).

#### Arquivos de script

- [ ] **Abrir um arquivo .sql do disco no editor** (`sql-011`, **valor alto**, esforço P, leva 1, conferido). "Import SQL script" (Ctrl+Alt+Shift+O) carrega um arquivo do disco no editor; File > Open File e o arrastar também abrem o .sql. [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Salvar o texto do editor num arquivo .sql** (`sql-012`, **valor alto**, esforço P, leva 1, conferido). "Export SQL script" grava o texto do editor num arquivo escolhido no disco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Buscar texto dentro de todos os scripts** (`sql-017`, **valor alto**, esforço M, leva 6, conferido). Search > File (Ctrl+H) procura um texto ou expressão regular nos scripts do projeto, com maiúsculas, palavra inteira, prévia dos trechos e substituição em lote. [wiki](https://github.com/dbeaver/dbeaver/wiki/File-Search).
- [ ] **Reverter o script ao que está salvo** (`sql-016`, valor médio, esforço P). File > Revert descarta o que mudou e volta ao texto salvo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Salvar o script sozinho** (`sql-022`, valor médio, esforço P). Preferências de auto-save: ao alterar, ao executar e ao fechar, sem perguntar. *Falta no Prism:* Gravar no próprio script salvo ao executar, ao fechar ou depois de um tempo parado; hoje só o Ctrl+S e a pergunta ao fechar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Uma pasta de scripts por conexão** (`sql-025`, valor médio, esforço P). Cada conexão ganha a pasta dela, e os scripts novos caem lá ("Create script folder for each connection"). [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Exportar e importar scripts em lote** (`sql-013`, valor médio, esforço M). File > Export > DBeaver > Scripts grava os scripts escolhidos num zip, e File > Import > Scripts traz os arquivos de uma pasta, ligando-os a uma conexão. Depende de `sql-011`, `sql-012`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Modelo de texto para script novo** (`sql-019`, valor baixo, esforço P). Um modelo com ${datasource}, ${date} e ${time} preenche o começo de cada script novo (SQL Editor > Scripts). [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Padrão do nome dos scripts novos** (`sql-020`, valor baixo, esforço P). O título da aba e o nome do arquivo seguem um padrão com variáveis (conexão, data, número). [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Vínculo com a conexão escrito no arquivo** (`sql-024`, valor baixo, esforço P). A conexão do script pode ser gravada no cabeçalho do .sql (por nome, id, URL ou parâmetros), para abrir na conexão certa em outra máquina. Depende de `sql-011`, `sql-012`.
- [ ] **Escolher quando o editor conecta** (`sql-027`, valor baixo, esforço P). Preferências "Connect on editor activation" e "Connect on query execute".
- [ ] **Marcar as linhas alteradas desde o último salvamento** (`sql-015`, valor baixo, esforço M). A régua do editor colore as linhas novas, alteradas e apagadas em relação ao arquivo salvo (Toggle Quick Diff, Ctrl+Shift+Q). [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Management).
- [ ] **Abrir scripts muito grandes** (`sql-018`, valor baixo, esforço M). Num arquivo grande o editor pergunta se abre mesmo assim ou no programa do sistema, e "Disable SQL syntax parser" desliga a análise para não travar. Depende de `sql-011`.

#### Execução

- [ ] **Transformar a lista selecionada em lista de IN** (`sql-047`, **valor alto**, esforço P, leva 5, conferido). "Morph to delimited list" junta as linhas selecionadas com separador e aspas (uma coluna do Excel vira 'a','b','c'). [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Executar numa aba de resultado nova (Ctrl+\)** (`sql-032`, **valor alto**, esforço M, leva 5, conferido). Ctrl+\ roda o comando e põe o resultado numa aba nova, mantendo os anteriores vivos ao lado. *Falta no Prism:* Um atalho que executa e abre a aba nova sozinho, sem fixar antes; a aba guardada pelo menos com "Executar de novo", porque a fixada é uma cópia parada. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Executar o script do cursor em diante (Alt+P)** (`sql-033`, valor médio, esforço P). Alt+P roda os comandos da posição do cursor até o fim. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Contar as linhas de uma consulta sem trazê-la** (`sql-036`, valor médio, esforço P). Ctrl+Alt+Shift+C roda SELECT COUNT(*) em volta do comando do cursor e mostra só o número. *Falta no Prism:* Contar direto do editor, sem executar a consulta antes, com atalho e item no menu do editor. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Trazer todas as linhas, sem o limite da página** (`sql-037`, valor médio, esforço P). Ctrl+Alt+Shift+A executa o comando e busca todas as linhas, ignorando o tamanho da página. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Avaliar a expressão selecionada (Ctrl+Alt+')** (`sql-038`, valor médio, esforço P). Ctrl+Alt+' calcula o trecho selecionado (por exemplo now() - interval '1 day') num SELECT montado pelo banco e mostra o valor. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Exportar o resultado de uma consulta sem mostrá-lo** (`sql-039`, valor médio, esforço P). "Export from query", no menu do editor, abre o assistente de exportação com o comando do cursor como origem, sem executá-lo na grade. *Falta no Prism:* Abrir o assistente a partir do editor, com o comando do cursor ou cada comando da seleção. Junta `data-175`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Ir ao comando anterior ou seguinte (Alt+setas)** (`sql-041`, valor médio, esforço P). Alt+↓ e Alt+↑ levam o cursor ao comando seguinte ou anterior do script e o selecionam. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Copiar o comando do cursor** (`sql-042`, valor médio, esforço P). "Copy active query" copia o comando onde está o cursor, sem selecioná-lo.
- [ ] **Copiar o SQL como código-fonte** (`sql-043`, valor médio, esforço P). "Copy as source code" copia o comando já como texto de Java, C++, Delphi, Python, HTML ou numa linha só. Depende de `sql-042`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Extrair o SQL de um código colado** (`sql-044`, valor médio, esforço P). Ao colar um trecho de Java ou C#, o editor tira aspas, concatenação e escapes e deixa só o SQL (opção em Code Editor). [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Abrir o objeto sob o cursor (F4)** (`sql-046`, valor médio, esforço P). F4, ou Ctrl+clique, abre a tabela, visão, rotina ou esquema citado no SQL. *Falta no Prism:* A tecla F4 e o item no menu do editor, e rotinas, sequências e colunas. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Vários resultados de um mesmo comando** (`sql-048`, valor médio, esforço M, Db2, SQL Server, MySQL, MariaDB, Informix, Oracle). Uma procedure ou bloco que devolve mais de um conjunto de linhas mostra uma aba para cada um. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Incluir outro script no script (@include)** (`sql-049`, valor médio, esforço M). @include nome.sql executa outro arquivo no meio do script; no MySQL o comando source faz o mesmo. Depende de `sql-011`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Client-Side-Scripting).
- [ ] **Buscar o texto selecionado na internet** (`sql-045`, valor baixo, esforço P). Abre o buscador do sistema com o texto selecionado no editor.
- [ ] **Executar os comandos em paralelo, cada um na sua aba** (`sql-034`, valor baixo, esforço G). Ctrl+Alt+Shift+X roda cada comando do script numa aba de resultado própria, com as execuções em paralelo. *Falta no Prism:* Rodar em paralelo e manter o cursor de cada resultado aberto (carregar mais, filtrar) em todas as abas. Depende de `sql-032`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).

#### Regras de execução

- [ ] **Atualizar o navegador e o autocompletar depois de DDL** (`sql-065`, **valor alto**, esforço M, leva 4, conferido). Depois de CREATE, ALTER ou DROP bem-sucedido, o DBeaver avisa e recarrega os objetos afetados (Ask, Always, Never), e espera o commit no modo manual. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Escolher de antemão o que fazer no erro do script** (`sql-062`, valor médio, esforço P). Preferência "Error handling": parar com rollback, parar com commit ou ignorar e seguir. *Falta no Prism:* Guardar a escolha para não perguntar, e as opções de parar desfazendo ou confirmando a transação. Depende de `sql-061`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Trocar o delimitador dos comandos** (`sql-068`, valor médio, esforço P, MySQL, MariaDB, SQL Server (GO), Oracle (/), Db2 (@)). O delimitador é configurável, muda no meio do script com @delimiter ou DELIMITER, e há opções para ignorar o do banco e para mandá-lo ou não junto do comando. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Linha em branco como separador, com modo inteligente** (`sql-069`, valor médio, esforço P). "Blank line is statement delimiter": sempre, nunca ou inteligente (só separa quando o que vem depois começa um comando). *Falta no Prism:* O modo inteligente, que não parte uma consulta com linha em branco no meio. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Commit do script: no fim, a cada N ou nenhum** (`sql-061`, valor médio, esforço M). Preferência "Commit type": ao fim do script, a cada comando, a cada N comandos ou sem commit, com Auto-commit fora do caminho enquanto roda. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Confirmar scripts com muitos comandos** (`sql-060`, valor baixo, esforço P). Antes de um script com mais de 100 comandos, o editor pergunta se é para executar. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Rodar script sem buscar os resultados** (`sql-063`, valor baixo, esforço P). "Fetch query results" desligado executa os SELECT do script sem ler nem mostrar as linhas. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Opções da área de resultado ao executar** (`sql-070`, valor baixo, esforço P). Preferências: substituir a aba ativa na consulta única, fechar a aba de resultado no erro, maximizar o editor ao rodar script, fechar as abas dos scripts incluídos. Depende de `sql-032`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Aba de estatísticas também na consulta única** (`sql-071`, valor baixo, esforço P). A aba Statistics mostra linhas, tempos de execução e de leitura, início e fim e o texto de cada consulta; pode aparecer sempre, nunca ou só nos comandos sem linhas. *Falta no Prism:* As estatísticas do comando único, com o tempo do banco separado do tempo de leitura das linhas. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Limite de abas de resultado configurável** (`sql-072`, valor baixo, esforço P). Acima de um número configurável de resultados o editor avisa e pergunta se abre todos. *Falta no Prism:* Escolher o limite. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).

#### Abas de resultado

- [ ] **Nome da aba pela tabela consultada** (`sql-080`, valor médio, esforço P). A aba do resultado leva o nome da tabela principal, com (+) quando há mais de uma. *Falta no Prism:* Usar o nome da tabela nas abas do script e no resultado vivo. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Título do resultado por comentário (-- title:)** (`sql-081`, valor médio, esforço P). Um comentário -- title: Nome antes do comando dá o nome à aba do resultado. Depende de `sql-080`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Renomear a aba do resultado** (`sql-082`, valor médio, esforço P). "Set tab name" no menu da aba troca o título. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Fechar abas de resultado em grupo** (`sql-085`, valor médio, esforço P). O menu da aba fecha esta (Ctrl+Shift+\), todas, as outras, as da mesma consulta, as da esquerda ou da direita, e desafixa todas. *Falta no Prism:* Fechar uma aba do script, todas, as outras e as de um lado, e desafixar todas de uma vez. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Editor e resultado lado a lado** (`sql-087`, valor médio, esforço P). "Toggle results layout" troca a divisão entre horizontal e vertical; a preferência define o padrão. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Vários resultados empilhados numa aba** (`sql-086`, valor médio, esforço M). "Multiple results per tab" mostra os resultados do script um abaixo do outro na mesma aba, cada um recolhível. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Recolher e maximizar a área de resultado** (`sql-088`, valor baixo, esforço P). Ctrl+6 ou Ctrl+T escondem o painel; Ctrl+Shift+T ou o duplo clique na aba o maximizam. *Falta no Prism:* Atalho para maximizar e o duplo clique na aba do resultado. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Reordenar as abas de resultado arrastando** (`sql-090`, valor baixo, esforço P). As abas de resultado se arrastam para outra posição, e as fixadas ficam à esquerda. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).

#### Painéis do editor

- [ ] **Saída do servidor (Output)** (`sql-095`, **valor alto**, esforço M, todos (PostgreSQL NOTICE, Db2 DBMS_OUTPUT e avisos, SQL Server PRINT, Oracle DBMS_OUTPUT, MySQL SHOW WARNINGS), leva 3, conferido). Ctrl+Shift+O abre o painel Output com o que o banco manda fora do resultado: RAISE NOTICE, avisos, PRINT e DBMS_OUTPUT, com filtro, limpar e abrir sozinho quando chega mensagem. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Editar variáveis pelo painel** (`sql-097`, valor médio, esforço P). O painel Variables adiciona, altera, apaga e procura variáveis, e mostra também os parâmetros. *Falta no Prism:* Alterar o valor no painel, adicionar, apagar e buscar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Variables-panel).
- [ ] **Registro da execução da aba** (`sql-096`, valor baixo, esforço P). Painel "Execution log" lista o que esta aba executou, com hora, duração, linhas e erro. *Falta no Prism:* Filtrar pela aba ou pelo script atual. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Estrutura do comando (Outline)** (`sql-098`, valor baixo, esforço M). A vista Outline mostra a árvore da consulta (subconsultas, junções, tabelas e colunas), ligada ao cursor nos dois sentidos. Depende de `sql-131`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Lugar dos painéis auxiliares** (`sql-099`, valor baixo, esforço M). Output, log, variáveis e estrutura podem ficar à direita do editor ou junto dos resultados. Depende de `sql-095`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).

#### Conexão e esquema da aba

- [ ] **Escolher o esquema ativo da aba (Ctrl+0)** (`sql-106`, **valor alto**, esforço M, PostgreSQL, Db2, MySQL, MariaDB, SQL Server, Oracle, Databricks, leva 5, conferido). O botão do esquema na barra do editor (Ctrl+0) lista bancos e esquemas e troca o ativo da sessão; o editor guarda e devolve o último, e o autocompletar dá preferência a ele. *Falta no Prism:* Trocar o esquema (search_path, SET SCHEMA, USE), mostrar o ativo na barra e na barra de status, guardá-lo com a aba e o script, e usá-lo no autocompletar. Junta `nav-021`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Usar na aba a conexão selecionada na árvore** (`sql-107`, valor baixo, esforço P). Ctrl+Shift+. liga o editor à conexão selecionada no navegador; a versão automática acompanha a seleção. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Recarregar os nomes do autocompletar pelo editor** (`sql-108`, valor baixo, esforço P). "Refresh current schema" e "Refresh all schemas", no menu do editor, relêem o catálogo usado pelo autocompletar. *Falta no Prism:* Um item no editor que releia o índice de nomes do banco da aba. Depende de `sql-065`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).

#### Editor de código

- [ ] **Dica com os dados do objeto sob o ponteiro** (`sql-136`, **valor alto**, esforço M, leva 5, conferido). Parar o ponteiro sobre uma tabela ou coluna (ou F2) mostra tipo, comentário e colunas, e na lista do autocompletar o painel ao lado mostra o mesmo. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Conferir nomes de tabelas e colunas enquanto se digita** (`sql-131`, **valor alto**, esforço G, leva 11, conferido). A análise semântica lê o SQL com o catálogo: colore tabela, coluna e alias pelo que são, sublinha o que não existe, valida funções e acompanha variáveis declaradas entre comandos. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Marcar as outras ocorrências do nome sob o cursor** (`sql-121`, valor médio, esforço P). "Mark occurrences" realça todas as vezes em que a palavra sob o cursor aparece, sem selecioná-la, e marca as posições na barra de rolagem. *Falta no Prism:* Valer para a palavra sob o cursor, sem seleção. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Marcas de erro na régua e lista de problemas** (`sql-122`, valor médio, esforço P). O erro aparece como ícone à esquerda da linha, com a dica, sublinhado no texto e uma lista com todos os erros do script. *Falta no Prism:* O ícone na régua, a dica com a mensagem ao passar o ponteiro, e as marcas de todos os comandos que falharam no script. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Quebra de linha visual do editor** (`sql-129`, valor médio, esforço P). Ctrl+Alt+Shift+W liga a quebra, e a escolha fica guardada. *Falta no Prism:* Uma preferência que guarde a escolha, e o item no menu do editor. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Passar a seleção a maiúsculas ou minúsculas** (`sql-130`, valor médio, esforço P). Ctrl+Shift+X e Ctrl+Shift+Y trocam a caixa do texto selecionado (ou da palavra do cursor). [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Caixa das palavras-chave ao digitar** (`sql-124`, valor baixo, esforço P). "Convert keyword case" escreve as palavras-chave em maiúsculas, minúsculas ou como na preferência do formatador. *Falta no Prism:* A opção de minúsculas. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Verificar a ortografia** (`sql-125`, valor baixo, esforço P, só nas edições pagas). Sublinha palavras erradas em comentários e textos, com dicionário configurável. [wiki](https://github.com/dbeaver/dbeaver/wiki/Spelling).
- [ ] **Completar BEGIN … END e recuar o bloco** (`sql-126`, valor baixo, esforço P). Enter depois de BEGIN escreve o END e recua o corpo; o mesmo com CASE … END e LOOP … END LOOP. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Selecionar até o parêntese par** (`sql-127`, valor baixo, esforço P). Ctrl+Shift+[ vai ao par e Ctrl+Shift+] seleciona tudo até ele. *Falta no Prism:* A seleção até o par. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Aparar espaços** (`sql-132`, valor baixo, esforço P). Tira os espaços do começo, do fim ou dos dois lados das linhas selecionadas.
- [ ] **Juntar linhas (Ctrl+Alt+J)** (`sql-133`, valor baixo, esforço P). Ctrl+Alt+J une as linhas selecionadas numa só. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Zoom do texto do editor por atalho** (`sql-135`, valor baixo, esforço P). Ctrl++ e Ctrl+- aumentam e diminuem a letra só do editor. *Falta no Prism:* Um atalho, ou Ctrl+roda, que mude só a letra do editor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Voltar ao último lugar editado** (`sql-139`, valor baixo, esforço P). Ctrl+Q leva ao ponto da última edição, mesmo noutro editor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Imprimir o script** (`sql-141`, valor baixo, esforço P). Ctrl+P imprime o texto do editor, com as cores. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Inserir um UUID no texto** (`sql-142`, valor baixo, esforço P). Ctrl+Alt+Shift+U escreve um UUID novo no cursor do editor ou da célula. *Falta no Prism:* Um comando que escreva o UUID no texto e na célula em edição. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Andar pelas partes de um nome** (`sql-144`, valor baixo, esforço P). "Smart caret positioning": Ctrl+seta para nas partes de NOME_COMPOSTO e nomeComposto. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Code-Editor).
- [ ] **Palavras e funções do dialeto configuráveis** (`sql-145`, valor baixo, esforço M). A página SQL Dialects mostra e deixa mudar palavras-chave, tipos, funções e delimitadores de cada banco.

#### Autocompletar

- [ ] **Trocar o * pela lista de colunas** (`sql-152`, **valor alto**, esforço P, leva 5, conferido). Ctrl+Espaço no * do SELECT escreve todas as colunas da tabela, com o alias. Depende de `sql-151`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Achar o nome pelo meio** (`sql-155`, **valor alto**, esforço P, leva 1, conferido). "Search inside names" sugere também os nomes que contêm o que foi digitado, e não só os que começam por ele. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Colunas das tabelas do comando sem escrever o alias** (`sql-151`, **valor alto**, esforço M, leva 5, conferido). Em SELECT, WHERE, GROUP BY e ORDER BY a lista já traz as colunas das tabelas do FROM, com o alias na frente se a opção pedir. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Alias automático ao completar a tabela** (`sql-159`, valor médio, esforço P). Ao escolher a tabela no FROM, o editor escreve também um alias curto (opção Insert table aliases). *Falta no Prism:* O alias também no FROM, com a preferência de ligar. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Chamar a lista com o automático desligado** (`sql-160`, valor médio, esforço P). Com a ativação automática desligada, Ctrl+Espaço continua abrindo a lista. *Falta no Prism:* Desligar só a abertura ao digitar, mantendo o Ctrl+Espaço. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Funções, procedures e sequências do banco** (`sql-153`, valor médio, esforço M). A lista inclui as rotinas do esquema e as funções nativas, com os parâmetros. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Mostrar os parâmetros da função** (`sql-154`, valor médio, esforço M). Ctrl+Shift+Espaço mostra a assinatura da função onde está o cursor, com o parâmetro atual em destaque. Depende de `sql-005`, `sql-153`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Sugerir os valores da coluna** (`sql-156`, valor médio, esforço M). Depois de coluna = a lista traz os valores que existem nela ("Show values"). Depende de `sql-151`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Completar com as palavras do próprio texto** (`sql-157`, valor baixo, esforço P). O motor "hippie" sugere palavras que já estão no script. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Ajustes finos do autocompletar** (`sql-158`, valor baixo, esforço P). Preferências: atraso, tecla que aceita (Enter, Tab, as duas), inserir sozinho a proposta única, trocar a palavra toda, espaço depois, ordem alfabética, caixa do que se insere e esconder nomes repetidos de outros esquemas. *Falta no Prism:* Ao menos a tecla que aceita, o atraso e a proposta única; os outros se houver pedido. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).
- [ ] **Tópicos de ajuda do servidor** (`sql-161`, valor baixo, esforço P, MySQL, MariaDB). "Show server help topics" sugere e mostra a ajuda dos comandos que o próprio servidor guarda. Depende de `sql-136`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Assist-and-Auto-Complete).

#### Formatação

- [ ] **Formatar só o comando do cursor** (`sql-166`, valor médio, esforço P). "Format active query only": sem seleção, Ctrl+Shift+F formata o comando do cursor e não o script todo. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Formatting).
- [ ] **Minúsculas, tabulação e linhas entre comandos** (`sql-168`, valor baixo, esforço P). Opções: palavras-chave em minúsculas ou como estão, recuo com tabulação ou espaços, recuar subconsultas, separar comandos com linha vazia. *Falta no Prism:* Minúsculas e recuo com tabulação. Depende de `sql-124`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Formatting).
- [ ] **Formatar ao salvar** (`sql-169`, valor baixo, esforço P). Preferência que formata o script a cada salvamento. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Editor).
- [ ] **Usar um formatador externo** (`sql-167`, valor baixo, esforço M). O texto passa por um programa de linha de comando (com ${file} ou entrada padrão), com tempo limite. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Formatting).

#### Modelos de SQL

- [ ] **Modelos com abreviação e gerenciador** (`sql-175`, **valor alto**, esforço M, leva 5, conferido). Digitar a abreviação e Tab (ou Ctrl+Alt+Espaço) escreve o modelo: scount, swhere, scgb, sob e sf vêm prontos, e a página Templates cria, edita e apaga. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Templates).
- [ ] **Variáveis de contexto nos modelos** (`sql-176`, valor médio, esforço P). ${table} e ${column} abrem a lista do catálogo no lugar, ${word_selection} e ${line_selection} usam a seleção, e ${cursor}, ${date}, ${user}, ${schema} completam o resto. Depende de `sql-175`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Templates).

#### Comandos do script

- [ ] **Exportar de dentro do script (@export)** (`sql-181`, valor médio, esforço M). @export {"type": "csv", …} antes de um SELECT grava o resultado em arquivo durante o script, com as opções da exportação em JSON. Junta `data-174`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Export-Command).
- [ ] **@set, @unset e @echo** (`sql-180`, valor baixo, esforço P). Comandos do próprio DBeaver no meio do script: @set nome = valor, @unset nome e @echo texto, que escreve no painel Output. *Falta no Prism:* Um jeito de escrever uma mensagem no meio do script (o @echo), e ler @set e @unset de scripts vindos do DBeaver. Depende de `sql-095`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Client-Side-Scripting).
- [ ] **Pausar e perguntar no meio do script (@pause, @accept)** (`sql-182`, valor baixo, esforço P, só nas edições pagas). @pause espera a pessoa continuar, e @accept pede um valor naquele ponto; no Oracle valem também o PAUSE e o ACCEPT do SQL*Plus. *Falta no Prism:* A pausa e a pergunta no meio, depois de ver o resultado dos comandos anteriores. Depende de `sql-180`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Client-Side-Scripting).

#### Variáveis e parâmetros

- [ ] **Pedir valores de :nome, ? e ${nome}** (`sql-185`, **valor alto**, esforço M, leva 5, conferido). Ao executar um SQL com :nome, ? ou ${nome}, o diálogo "Bind parameters" pede o valor de cada um, lembra o último e pode esconder os já definidos; o prefixo e o uso em DDL e blocos são configuráveis. *Falta no Prism:* Reconhecer :nome, ? e ${nome} no texto, sem declaração, e perguntar os valores; opção para desligar. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Execution).
- [ ] **Criar variável com um valor do resultado** (`sql-187`, valor médio, esforço P). "Assign variable" no menu da grade guarda os valores da linha em variáveis do script.
- [ ] **Variáveis prontas da conexão** (`sql-186`, valor baixo, esforço P). ${host}, ${port}, ${database}, ${user}, ${datasource}, ${connection.type}, ${date}, ${time} e outras valem no SQL sem declarar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Pre-configured-Variables).

#### Transações

- [ ] **Ver os comandos da transação aberta** (`sql-196`, **valor alto**, esforço P, leva 4, conferido). A janela Transaction Log lista o que foi executado na transação, com hora, tempo, linhas e estado, e a dica do indicador mostra o resumo por tipo. *Falta no Prism:* A lista dos comandos sem commit, a um clique do contador. [wiki](https://github.com/dbeaver/dbeaver/wiki/Transaction-Log).
- [ ] **Commit inteligente (Smart commit)** (`sql-192`, **valor alto**, esforço M, leva 4, conferido). Em Auto-commit, o primeiro INSERT, UPDATE ou DELETE passa sozinho a commit manual; depois do Commit ou Rollback volta ao Auto-commit, se a opção pedir. Depende de `conn-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Auto-and-Manual-Commit-Modes).
- [ ] **Transações pendentes de todas as conexões** (`sql-197`, valor médio, esforço P). A janela Pending Transactions junta as transações abertas de todas as conexões, com Commit e Rollback de cada uma. [wiki](https://github.com/dbeaver/dbeaver/wiki/Pending-Transactions).
- [ ] **Atalhos de Commit e Rollback** (`sql-198`, valor médio, esforço P). Ctrl+Alt+Shift+K confirma e Ctrl+Alt+Shift+R desfaz a transação da aba. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).

#### Histórico

- [ ] **Executar de novo direto do Histórico** (`sql-202`, valor baixo, esforço P). O menu da linha no Query Manager reexecuta o comando. *Falta no Prism:* Executar ao abrir, com a mesma confirmação dos comandos perigosos. Depende de `sql-004`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Manager).
- [ ] **Gravar o histórico em arquivos de log** (`sql-203`, valor baixo, esforço P). O Query Manager grava os comandos em arquivos, um por dia, e apaga os antigos depois de N dias. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Manager).
- [ ] **Ver também as consultas internas do programa** (`sql-201`, valor baixo, esforço M). O Query Manager mostra, por tipo, as consultas de catálogo, de sessão e de transação que o DBeaver faz sozinho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Manager).

#### Plano de execução

- [ ] **Plano de execução no Db2** (`sql-206`, **valor alto**, esforço M, Db2, leva 11, conferido). EXPLAIN PLAN no Db2 LUW, lendo as tabelas EXPLAIN_*, com a oferta de criá-las quando faltam. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Execution-Plan).
- [ ] **Abrir um plano salvo em arquivo** (`sql-208`, valor médio, esforço P). "Load execution plan" abre no painel um plano gravado antes ou recebido de outra pessoa. *Falta no Prism:* Abrir ou colar o plano dos outros bancos: o JSON do PostgreSQL e o que o próprio Prism salvou. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Execution-Plan).
- [ ] **Plano de execução no SQL Server, Oracle e Firebird** (`sql-207`, valor médio, esforço M, SQL Server, Oracle, Firebird). Plano estimado e real nesses bancos (o do SQL Server só na versão paga). Depende de `sql-206`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Execution-Plan).
- [ ] **Plano em grafo** (`sql-209`, valor médio, esforço M, só nas edições pagas, todos os que têm plano). A vista em grafo desenha as operações como nós ligados, com a rota mais pesada destacada, zoom e salvar como imagem. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Execution-Plan).

#### Gerar SQL

- [ ] **Gerar INSERT, UPDATE, DELETE e MERGE pela árvore** (`sql-216`, **valor alto**, esforço P, leva 3, conferido). Generate SQL no menu da tabela monta SELECT com todas as colunas, INSERT, UPDATE, DELETE, MERGE e DDL, com marcadores no lugar dos valores. *Falta no Prism:* SELECT com a lista de colunas, INSERT, UPDATE, DELETE e MERGE a partir da árvore e da estrutura. Junta `nav-030`, `nav-031`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Generation).
- [ ] **CREATE TABLE a partir do resultado** (`sql-219`, valor médio, esforço P). "Generate DDL by result set" monta o CREATE TABLE com as colunas e os tipos do resultado da consulta.

#### Terminal e cliente nativo

- [ ] **Rodar o script no cliente do banco** (`sql-226`, valor médio, esforço G, PostgreSQL, MySQL, MariaDB, Oracle; no Prism caberiam db2 e dbaccess). Alt+N, ou Tools > Execute script, manda o arquivo ao psql, mysql ou SQL*Plus instalado, com o log na tela e a opção de guardar como tarefa. Depende de `sql-011`; junta `data-213`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Execute-Script-with-Local-Client).
- [ ] **Resultado em texto, como num terminal** (`sql-225`, valor baixo, esforço M). A vista SQL Terminal mostra a consulta, as linhas em texto alinhado, os erros, as mensagens do servidor e as estatísticas em sequência, com copiar, localizar, quebrar linha e limpar. Depende de `sql-095`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Terminal).

#### Tarefas

- [ ] **Tarefa de scripts em várias conexões** (`sql-230`, **valor alto**, esforço G, leva 10, conferido). A tarefa SQL Script guarda uma lista de scripts e de conexões, a ordem, ignorar erros, commit automático, variáveis e gravar os resultados no log, e roda tudo de uma vez. Depende de `sql-062`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Script-Task).

#### Notebook

- [ ] **Notebook de SQL (.ipynb)** (`sql-235`, valor baixo, esforço GG). Editor de arquivos Jupyter com células de SQL e Markdown, resultado guardado embaixo de cada célula, parâmetros, mover e apagar células, na pasta Notebooks. Depende de `sql-086`.

#### Depurador

- [ ] **Depurar funções PL/pgSQL** (`sql-236`, valor baixo, esforço GG, PostgreSQL). Pontos de parada, passo a passo, variáveis e pilha de uma função do PostgreSQL, com a extensão pldbgapi no servidor. Depende de `sql-005`; [wiki](https://github.com/dbeaver/dbeaver/wiki/PGDebugger).

#### IA

- [ ] **Desligar a IA, pedir consentimento e ver o que foi enviado** (`sql-247`, **valor alto**, esforço P, leva 12, conferido). A IA se desliga nas preferências ou de vez na instalação (DBEAVER_AI_DISABLED); a primeira vez em cada conexão pede consentimento, e o pedido enviado pode ir ao log. Depende de `sql-240`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Disable-AI-assistance).
- [ ] **Explicar e corrigir o erro com IA** (`sql-249`, **valor alto**, esforço P, só nas edições pagas, leva 12, conferido). Ao falhar, o painel do erro tem Explain error e Fix: a IA explica a mensagem e sugere o comando corrigido, também pelo Ctrl+1 na marca do erro. Depende de `sql-240`, `sql-243`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-error-explanation).
- [ ] **Configurar provedores de IA por perfil** (`sql-240`, **valor alto**, esforço M, leva 12, conferido). A página Model configurations guarda perfis com nome, provedor (OpenAI ou endereço compatível, GitHub Copilot, Ollama local), chave ou variável de ambiente, modelo, temperatura e janela de contexto. [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-Assistance-settings).
- [ ] **Escolher o que a IA vê de cada conexão** (`sql-243`, **valor alto**, esforço M, leva 12, conferido). O escopo por conexão limita a esquema atual, banco, conexão ou tabelas escolhidas; opções para mandar tipos e descrições (as chaves, só na versão paga), e para permitir ou não a leitura de linhas. Depende de `sql-240`; junta `nav-188`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-Assistance-settings).
- [ ] **Chat de IA sobre a conexão** (`sql-241`, **valor alto**, esforço G, leva 12, conferido). Uma vista de conversa ao lado do editor (Ctrl+Shift+I): pergunta em linguagem natural, resposta em SQL com Execute, Editor e Copy, várias conversas, parar e recomeçar o contexto. Depende de `sql-240`, `sql-243`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-chat).
- [ ] **Confirmar o SQL que a IA quer executar** (`sql-244`, valor médio, esforço P). Regras separadas para consulta, alteração, mudança de estrutura e outros: executar, perguntar mostrando o SQL, ou sair do auto-commit antes. Depende de `sql-240`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-command).
- [ ] **Instruções próprias para a IA** (`sql-245`, valor médio, esforço P). A página Prompts deixa escrever orientações que vão com cada pedido (padrão de nomes, regras do sistema), além do idioma da resposta. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-Assistance-settings).
- [ ] **Explicar a consulta com IA** (`sql-250`, valor médio, esforço P, só nas edições pagas). Explain, no menu do editor, descreve em texto o que o comando do cursor faz. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-query-explanation).
- [ ] **Explicar o plano de execução com IA** (`sql-253`, valor médio, esforço P, só nas edições pagas, todos os que têm plano). Ask AI, no plano, explica as operações e sugere índices. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Execution-Plan).
- [ ] **Pedir SQL à IA no próprio editor (@ai)** (`sql-242`, valor médio, esforço M). Uma linha @ai mostre os clientes com nota no último mês, executada como comando, vira SQL e roda, com confirmação conforme o tipo. Depende de `sql-240`, `sql-243`, `sql-244`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-command).
- [ ] **Sugestão da IA enquanto se digita** (`sql-251`, valor médio, esforço M, só nas edições pagas). AI Auto Complete mostra o resto do comando em cinza no cursor; Tab aceita e Ctrl+Alt+→ aceita por partes. Depende de `sql-240`, `sql-243`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-query-suggestion).
- [ ] **A IA lê o catálogo e consulta o banco sozinha** (`sql-256`, valor médio, esforço M, só nas edições pagas). O modelo chama funções: listar esquemas e tabelas, ver detalhes, ler amostras e executar consulta, alteração ou DDL, cada uma com permissão. Depende de `sql-241`, `sql-244`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-Tools-and-MCP).
- [ ] **Outros provedores de IA** (`sql-259`, valor médio, esforço M, só nas edições pagas). Amazon Bedrock, Anthropic Claude, Azure OpenAI, DeepSeek, Google Gemini e Grok. Depende de `sql-240`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-integration-with-Anthropic-Claude).
- [ ] **Expor o Prism como servidor MCP** (`sql-258`, valor médio, esforço G, só nas edições pagas). O DBeaver abre um servidor MCP local (porta 8976), com ferramentas para ler o catálogo e executar SQL nas conexões liberadas, para o Claude Code, o Cursor e outros. Depende de `sql-243`, `sql-244`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Model-Context-Protocol-Server).
- [ ] **Tokens e estatísticas da conversa** (`sql-248`, valor baixo, esforço P). Cada resposta mostra tempo, modelo e tokens usados. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-chat).
- [ ] **A IA usa os scripts salvos** (`sql-254`, valor baixo, esforço P, só nas edições pagas). As Script actions deixam a conversa listar os scripts, ler um pelo nome e ler o que está no editor. Depende de `sql-241`, `sql-256`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Script-Actions).
- [ ] **Perguntas de esclarecimento** (`sql-255`, valor baixo, esforço P, só nas edições pagas). Quando o pedido é ambíguo, o chat pergunta e oferece opções antes de gerar o SQL. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-chat).
- [ ] **Anexar arquivos, imagens e objetos à conversa** (`sql-246`, valor baixo, esforço M). Dá para soltar no chat tabelas da árvore, SQL, resultados, arquivos e imagens. Depende de `sql-241`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-chat).
- [ ] **Escrever a descrição das tabelas e colunas com IA** (`sql-252`, valor baixo, esforço M, só nas edições pagas). Describe with AI propõe o comentário de tabelas e colunas, para revisar e gravar no banco. Depende de `sql-240`, `sql-243`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-smart-metadata-description).
- [ ] **Ligar servidores MCP externos** (`sql-257`, valor baixo, esforço G, só nas edições pagas). Tools & MCP aceita servidores MCP de terceiros, e as ferramentas deles aparecem no chat. Depende de `sql-256`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AI-Tools-and-MCP).

#### Trabalho em equipe

- [ ] **Scripts versionados com Git** (`sql-265`, valor médio, esforço G, só nas edições pagas). O projeto vai a um repositório: compartilhar, clonar, confirmar (Ctrl+Shift+K), atualizar (Ctrl+Shift+U), histórico e comparação de versões. Na Community, por extensão. Depende de `nav-159`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Project-team-work).
- [ ] **Procurar nos commits** (`sql-266`, valor baixo, esforço M, só nas edições pagas). Git Search acha commits por mensagem, autor ou código. Depende de `sql-265`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Git-Search).

#### Outros

- [ ] **Montador visual de consultas** (`sql-270`, valor médio, esforço GG, só nas edições pagas). Ctrl+B abre a consulta como diagrama: arrastar tabelas, ligar colunas, escolher colunas, filtros, ordem e agrupamento, com o SQL ao lado. Depende de `sql-131`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Visual-Query-Builder).
- [ ] **Dados do trabalho no BigQuery** (`sql-278`, valor baixo, esforço P, BigQuery). O painel Result details mostra, depois do SELECT, bytes processados e cobrados, uso do cache, slot ms e o id do job. Depende de `sql-071`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Result-Details-Panel).
- [ ] **Personalizar as barras de ferramentas** (`sql-274`, valor baixo, esforço M). Mostrar, esconder e escolher os botões da barra principal, do editor e da grade. [wiki](https://github.com/dbeaver/dbeaver/wiki/Toolbar-Customization).
- [ ] **Integração com o Tableau** (`sql-272`, valor baixo, esforço G, só nas edições pagas). Abre as consultas e as conexões de um servidor Tableau, para editar e devolver o SQL. [wiki](https://github.com/dbeaver/dbeaver/wiki/Tableau-integration-in-DBeaver).

### Resultado, edição e transferência de dados

#### Visões da grade

- [ ] **Visão de registro (uma linha na vertical)** (`data-001`, **valor alto**, esforço M, leva 2, conferido). Tab alterna entre grade e registro: a linha atual vira uma lista campo/valor, editável, com botões de linha anterior e próxima. Com várias linhas escolhidas, elas viram colunas lado a lado (transposta). [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Passar sozinho para a visão de registro com uma linha** (`data-002`, valor médio, esforço P). Preferência que troca para o modo registro quando o resultado traz uma única linha. Depende de `data-001`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Maximizar o painel** (`data-007`, valor médio, esforço P). Comando que faz o painel do valor (ou outro painel) ocupar toda a área do resultado e volta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Panels).
- [ ] **Destacar a linha inteira da célula atual** (`data-015`, valor médio, esforço P). Preferência que pinta de leve a linha toda em que o cursor está. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Resultado como texto puro** (`data-003`, valor baixo, esforço P). Ctrl+` troca a grade por uma tabela em texto monoespaçado (plain text), com opções de largura máxima, nulos e delimitadores. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Painel ao lado ou embaixo do resultado** (`data-006`, valor baixo, esforço P). F7 mostra ou esconde os painéis; um comando troca o painel entre o lado direito e a parte de baixo. *Falta no Prism:* Pôr o painel embaixo da grade e lembrar a posição. [wiki](https://github.com/dbeaver/dbeaver/wiki/Panels).
- [ ] **Foco entre a grade e o painel pelo teclado** (`data-008`, valor baixo, esforço P). Ctrl+Shift+7 leva o foco ao painel; Ctrl+Alt+F2 a F6 abre cada painel direto. *Falta no Prism:* Atalho que leva o foco para dentro do painel e atalho por painel, que só faz sentido com mais de um. [wiki](https://github.com/dbeaver/dbeaver/wiki/Panels).
- [ ] **Trocar o visualizador do conteúdo pelo teclado** (`data-009`, valor baixo, esforço P). Comando que alterna o visualizador do valor (texto, hexadecimal, JSON, XML) sem abrir a lista. [wiki](https://github.com/dbeaver/dbeaver/wiki/Value-Panel).
- [ ] **Esconder o campo de filtro do resultado** (`data-014`, valor baixo, esforço P). Item do menu Layout que mostra ou esconde a barra de filtro do resultado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Resultado como documento JSON ou XML** (`data-004`, valor baixo, esforço M, só nas edições pagas). Abas JSON e XML no lado do editor de dados mostram o documento inteiro para editar, nos bancos de documentos e em alguns relacionais. [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-XML-and-JSON).

#### Navegação e leitura das linhas

- [ ] **Ir para uma coluna pelo nome** (`data-018`, **valor alto**, esforço P, leva 2, conferido). Ctrl+Shift+G abre uma busca pelos nomes das colunas e leva a grade até a escolhida. [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Carregar todas as linhas** (`data-020`, **valor alto**, esforço P, leva 2, conferido). Ctrl+Shift+= busca o resultado inteiro, com aviso quando ele é grande. *Falta no Prism:* Botão e atalho Carregar tudo no resultado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Ir às linhas que referenciam esta** (`data-028`, **valor alto**, esforço M, leva 7, conferido). Ctrl+Shift+1 lista as tabelas que apontam para a linha atual e abre a escolhida já filtrada. [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Ir para a linha de número N** (`data-017`, valor médio, esforço P). Ctrl+G pede o número e leva o cursor à linha, carregando o que falta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Seguir chave estrangeira composta** (`data-027`, valor médio, esforço P). O link da célula abre a tabela referenciada filtrada por todas as colunas da chave. *Falta no Prism:* Filtrar por todas as colunas da chave composta, e não só pela coluna da célula. [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Voltar e avançar nos dados do mesmo resultado** (`data-025`, valor médio, esforço M). As setas da barra voltam à consulta, ao filtro e à tabela anteriores dentro do mesmo editor de dados, por exemplo depois de seguir uma chave estrangeira. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor).
- [ ] **Primeira, anterior, próxima e última linha** (`data-016`, valor baixo, esforço P). Botões na barra e Ctrl+Alt+setas andam de linha em linha; também servem no modo registro. *Falta no Prism:* Botões de primeira, anterior, próxima e última linha (úteis com a visão de registro). Depende de `data-001`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Navigation).
- [ ] **Contar o total sozinho ao abrir** (`data-022`, valor baixo, esforço P). Preferência que roda a contagem de linhas junto com a consulta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Atualização automática** (`data-024`, valor baixo, esforço P). Atualiza a cada N segundos, com intervalo próprio, e a opção Stop on error liga ou desliga a parada no erro. *Falta no Prism:* Escolher continuar depois de um erro (hoje sempre para). [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Refresh).
- [ ] **Refazer a leitura ao pedir a próxima página** (`data-029`, valor baixo, esforço M). Opção Refresh data on next page reading: em vez de seguir no cursor aberto, lê de novo com OFFSET.

#### Busca na grade

- [ ] **Mostrar só as linhas que casam com a busca** (`data-032`, **valor alto**, esforço P, leva 2, conferido). Na busca da grade, Ctrl+Enter ou Show matching only esconde as linhas que não têm o texto. Depende de `data-031`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Search).
- [ ] **Localizar na grade** (`data-031`, **valor alto**, esforço M, leva 2, conferido). Ctrl+F busca nas células carregadas, com maiúsculas, palavra inteira, expressão regular, só na seleção, e próximo e anterior. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Search).
- [ ] **Substituir na grade** (`data-033`, valor médio, esforço M). Ctrl+R troca o texto achado nas células, uma ou todas, como alterações pendentes. Depende de `data-031`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Search).

#### Colunas

- [ ] **Ocultar as colunas vazias** (`data-039`, **valor alto**, esforço P, leva 2, conferido). Esconde de uma vez as colunas em que todas as linhas carregadas são nulas. Depende de `data-038`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Ocultar e mostrar colunas** (`data-038`, **valor alto**, esforço M, leva 2, conferido). O menu da coluna oculta as escolhidas e mostra de novo as ocultas; os Settings do filtro têm a lista inteira com caixas de marcar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Fixar colunas à esquerda** (`data-040`, **valor alto**, esforço M, leva 7, conferido). Pin column prende as colunas escolhidas enquanto o resto rola de lado; há uma ação que solta todas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Lembrar largura, ordem e visibilidade das colunas por tabela** (`data-043`, **valor alto**, esforço M, leva 7, conferido). Save filters guarda por tabela a posição, a visibilidade e a largura das colunas; ao reabrir, a grade volta igual. Depende de `data-038`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Ajustar todas as colunas ao conteúdo** (`data-036`, valor médio, esforço P). Layout > Fit columns to values redimensiona todas as colunas pelo valor mais comprido. *Falta no Prism:* Um comando que ajusta todas as colunas de uma vez. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Marcar linhas ímpares e pares** (`data-047`, valor médio, esforço P). Fundo alternado, de uma em uma linha ou em blocos de N. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Descrição da coluna no cabeçalho** (`data-048`, valor médio, esforço P). Mostra o comentário da coluna como segunda linha do cabeçalho, por preferência. *Falta no Prism:* Mostrar a descrição fixa no cabeçalho, e não só na dica. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Seleção em várias áreas** (`data-045`, valor médio, esforço M). Ctrl+clique e Ctrl+arrastar somam blocos separados à seleção; copiar e editar valem para todos. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Caber todas as colunas na tela** (`data-037`, valor baixo, esforço P). Layout > Fit columns to screen divide a largura visível entre as colunas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Reordenar colunas** (`data-041`, valor baixo, esforço P). Arrastar o cabeçalho ou usar os comandos mover para a esquerda e para a direita. *Falta no Prism:* Mover a coluna pelo teclado ou pelo menu. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Ordenar as colunas pelo nome** (`data-042`, valor baixo, esforço P). Ação do menu que põe as colunas em ordem alfabética sem mudar a consulta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Menu da coluna pelo teclado** (`data-044`, valor baixo, esforço P). Shift+F11 abre o menu da coluna do cursor.
- [ ] **Arrastar células para fora da grade** (`data-046`, valor baixo, esforço P). Arrastar uma seleção a solta como texto noutra janela ou no editor SQL.
- [ ] **Largura máxima da coluna nas preferências** (`data-049`, valor baixo, esforço P). Define o limite da largura automática da coluna e o do conteúdo comprido. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Nome e tipo da conexão na barra do resultado** (`data-050`, valor baixo, esforço P). Preferência que mostra o nome da conexão ao lado do estado do resultado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Ícone do tipo de dado no cabeçalho** (`data-051`, valor baixo, esforço P). Um ícone por tipo (texto, número, data, binário, chave) no lugar de ler o nome do tipo. *Falta no Prism:* Ícone por tipo como alternativa ao texto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Alinhar datas à direita** (`data-052`, valor baixo, esforço P). Preferência que alinha data e hora à direita, como os números. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).

#### Filtro e ordem

- [ ] **Menu de filtro da coluna (F11)** (`data-055`, **valor alto**, esforço P, leva 7, conferido). F11 abre o menu com todos os operadores (=, <>, >, >=, <, <=, LIKE, NOT LIKE, IN, IS NULL, IS NOT NULL), pelo valor da célula, digitado ou vindo da área de transferência. *Falta no Prism:* Operadores >=, <=, NOT LIKE e NOT IN; IN com lista digitada; e usar como valor o que está na área de transferência. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Histórico de filtros** (`data-060`, **valor alto**, esforço P, leva 7, conferido). A seta do campo mostra os filtros já usados naquela tabela, e Manage filters edita e apaga a lista. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Filtrar por valores distintos lidos do banco** (`data-057`, **valor alto**, esforço M, leva 7, conferido). Ctrl+F11 lê do banco os valores distintos da coluna, com a quantidade de linhas de cada um e busca, e filtra pelos marcados. *Falta no Prism:* Ler os valores e as quantidades do banco, e não só das linhas carregadas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Filtro salvo por tabela** (`data-059`, **valor alto**, esforço M, leva 7, conferido). Save filters guarda o filtro e a ordem da tabela, que voltam ao abri-la; Reset saved filters apaga. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Tirar só o filtro desta coluna** (`data-056`, valor médio, esforço P). O menu da coluna tem Remove filter for este atributo e mantém os outros. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Ordenar por várias colunas** (`data-061`, valor médio, esforço P). Ctrl+2 alterna a ordem da coluna; clicar em mais de uma soma à ordem, com o número da prioridade no cabeçalho. *Falta no Prism:* Somar colunas à ordem pelo cabeçalho, mostrar a prioridade e um atalho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Ordem padrão pela chave primária** (`data-063`, valor médio, esforço P). Preferência que abre a tabela ordenada pela chave primária, crescente ou decrescente. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Diálogo de filtro e ordem do resultado** (`data-058`, valor médio, esforço M). Settings do filtro abre uma lista de todas as colunas com visível, fixada, ordem (várias, com prioridade) e critério, mais WHERE e ORDER BY próprios. Depende de `data-038`, `data-040`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Filters).
- [ ] **Ordenar o que já está carregado, sem reler** (`data-062`, valor médio, esforço M). O modo de ordenação escolhe entre automático, sempre no cliente e sempre no servidor. *Falta no Prism:* Ordenar no próprio Prism as linhas já carregadas, sem refazer a consulta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Sempre filtrar com subconsulta** (`data-064`, valor baixo, esforço P). Preferência que põe a consulta original dentro de SELECT * FROM (...) ao filtrar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).

#### Edição de dados

- [ ] **Gravar a chave virtual entre sessões** (`data-090`, **valor alto**, esforço P, leva 7, conferido). A chave escolhida para uma tabela sem chave fica salva no projeto e vale ao reabrir. *Falta no Prism:* Guardar a chave no cofre e ter onde ver e apagar as chaves salvas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Virtual-Keys).
- [ ] **Escolher o valor da chave estrangeira na tabela referenciada** (`data-085`, **valor alto**, esforço M, leva 7, conferido). No painel do valor e na célula, a coluna com chave estrangeira mostra as linhas da tabela referenciada com a descrição, busca, e grava o código escolhido. [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Dictionary-Data).
- [ ] **Mostrar os valores que o banco gerou depois do INSERT** (`data-094`, **valor alto**, esforço M, leva 7, conferido). Depois de salvar, a linha nova é relida e mostra o identificador, os padrões e o que os gatilhos mudaram. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Salvar e confirmar a transação de uma vez** (`data-075`, valor médio, esforço P). No modo manual, o botão de salvar tem a opção que grava e já dá commit. *Falta no Prism:* Uma ação única Salvar e confirmar no modo de transação manual. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Copiar o valor da linha de cima ou de baixo** (`data-077`, valor médio, esforço P). Ctrl+D preenche a célula com o valor da linha anterior; Ctrl+Alt+D, com o da seguinte. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Pôr o valor padrão da coluna** (`data-078`, valor médio, esforço P). Ctrl+Backspace volta a célula ao DEFAULT da coluna. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Refazer na grade (Ctrl+Y)** (`data-079`, valor médio, esforço P, conferido). Desfaz e refaz cada alteração de célula ou de linha, na ordem em que foi feita. *Falta no Prism:* O refazer; o Ctrl+Z da grade já existe. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Gerar UUID na célula** (`data-080`, valor médio, esforço P). Ctrl+Shift+Alt+U põe um UUID novo na célula escolhida. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Escolher data e hora num calendário** (`data-083`, valor médio, esforço P). A célula de data abre um seletor com calendário e hora, ou o texto, por preferência. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Escolher a coluna de descrição da tabela referenciada** (`data-086`, valor médio, esforço P). Define Description diz qual coluna da tabela serve de descrição na lista de valores. [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Dictionary-Data).
- [ ] **Mostrar o relatório ao salvar e poder desligá-lo** (`data-092`, valor médio, esforço P). Um diálogo resume quantas linhas serão inseridas, alteradas e excluídas, com o SQL; toggleConfirmSave liga ou desliga. *Falta no Prism:* Separar inserções, alterações e exclusões no aviso, mostrar o SQL nele e poder ligá-lo sem exigir a proteção de todos os comandos. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Marcar as ocorrências do mesmo valor** (`data-097`, valor médio, esforço P). Ao escolher uma célula, realça na grade as outras com o mesmo valor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Mostrar espaços e quebras de linha na célula** (`data-098`, valor médio, esforço P). Preferência que desenha os espaços, tabulações e quebras dentro da célula. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Ir para a célula de baixo depois de editar** (`data-099`, valor médio, esforço P). Ao confirmar com Enter, o cursor passa à linha seguinte; Shift+Enter, à coluna seguinte. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Lista de valores para colunas enum e com CHECK** (`data-084`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, DuckDB, ClickHouse). A célula de um enum mostra a lista dos valores possíveis para escolher. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Abrir o cursor devolvido na célula** (`data-089`, valor médio, esforço M, PostgreSQL, Oracle). Coluna do tipo REF CURSOR abre um diálogo com as linhas do cursor.
- [ ] **Excluir em cascata pelas chaves estrangeiras** (`data-093`, valor médio, esforço M). No diálogo de salvar, Delete cascade gera os DELETE das linhas que apontam para a excluída, em um ou em todos os níveis. Depende de `data-092`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Inserir linha acima ou logo abaixo da atual** (`data-076`, valor baixo, esforço P). Alt+Insert cria a linha depois da atual e Shift+Alt+Insert antes; o mesmo vale para duplicar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Editor de célula em diálogo** (`data-081`, valor baixo, esforço P). Shift+Enter abre o valor num diálogo ou aba própria, com o editor do tipo. *Falta no Prism:* Abrir o valor num diálogo ou janela própria, com atalho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Editar tabela sem chave usando todas as colunas** (`data-091`, valor baixo, esforço P). Preferência que usa todas as colunas como chave sem perguntar, ou bloqueia a edição. *Falta no Prism:* Preferência global: perguntar, usar todas as colunas ou não editar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Editar LONG e texto antigo como conteúdo grande** (`data-095`, valor baixo, esforço P, Oracle, Db2). Preferência Edit LONG columns as LOBs abre o valor no editor de conteúdo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Escolher o que o duplo clique faz** (`data-096`, valor baixo, esforço P). Preferência: nada, editor, editor na célula, copiar o valor ou pôr o valor no editor SQL. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Editor de listas (array)** (`data-087`, valor baixo, esforço M, PostgreSQL, DuckDB, ClickHouse, BigQuery, Databricks). A célula de um array abre um editor com um item por linha, para somar, tirar e mudar a ordem. [wiki](https://github.com/dbeaver/dbeaver/wiki/PostgreSQL-Arrays).
- [ ] **Editor de tipos compostos (struct, ROW)** (`data-088`, valor baixo, esforço M, PostgreSQL, Informix, Oracle, DuckDB, BigQuery, Databricks). Mostra os campos do valor composto em árvore e edita cada um. Depende de `data-087`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).

#### Cópia e colagem

- [ ] **Abrir o resultado no Excel ou no navegador** (`data-104`, **valor alto**, esforço P, leva 7, conferido). Open With gera um arquivo temporário e abre no programa do sistema: planilha, navegador (HTML) ou editor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor).
- [ ] **Colar um bloco em várias células** (`data-102`, **valor alto**, esforço M, leva 7, conferido). Ctrl+V divide o texto por tabulação e linha e preenche a partir da célula atual. *Falta no Prism:* Ctrl+V na grade e o bloco dividido em linhas e colunas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Copiar com formatação para o Excel** (`data-105`, valor médio, esforço P). A cópia avançada com Copy as HTML põe a tabela formatada na área de transferência, com o texto puro junto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Colagem avançada** (`data-103`, valor médio, esforço M). Ctrl+Shift+V deixa escolher os separadores, criar linhas novas com o que sobra e tratar um texto como nulo. Depende de `data-102`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).
- [ ] **Gerar MERGE das linhas escolhidas** (`data-107`, valor médio, esforço M). O menu Generate SQL tem também o MERGE (ou o INSERT com ON CONFLICT) das linhas. [wiki](https://github.com/dbeaver/dbeaver/wiki/SQL-Generation).
- [ ] **Separadores, aspas e número da linha na cópia** (`data-108`, valor baixo, esforço P). A cópia avançada escolhe o separador de coluna e de linha, as aspas e se leva o número da linha. *Falta no Prism:* Levar o número da linha no texto e escolher o separador na cópia simples. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Viewing-and-Editing).

#### Formato do valor

- [ ] **Formato de data, número e hora com padrão próprio** (`data-109`, valor médio, esforço P). Padrões do tipo dd/MM/yyyy HH:mm, separadores, casas e idioma, com prévia. *Falta no Prism:* Padrão digitado, idioma e casas decimais. [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Data-Formats).
- [ ] **Alternar entre valor formatado, editável e nativo** (`data-111`, valor médio, esforço P). Value display format na barra troca como todas as células aparecem: Display, Editable ou Native. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Transformar a coluna: data em segundos (epoch)** (`data-112`, valor médio, esforço P). Mostra um inteiro de segundos, milissegundos ou nanossegundos como data e hora. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Transformar a coluna: binário como UUID ou texto** (`data-114`, valor médio, esforço P). Mostra BINARY(16) como UUID, na ordem padrão ou do SQL Server, ou os bytes como texto. Depende de `data-112`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Transformar a coluna: link com padrão de URL** (`data-115`, valor médio, esforço P). Monta um endereço com o valor da coluna (https://site/pedido/${value}) e abre no navegador. Depende de `data-112`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Transformar a coluna: formato de número e booleano próprio** (`data-116`, valor médio, esforço P). Numeric e Boolean mudam o formato só daquela coluna. Depende de `data-112`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Fuso horário da sessão e das datas** (`data-119`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, Oracle, SQL Server, Databricks). Escolhe o fuso em que as datas com fuso aparecem, geral ou por conexão. [wiki](https://github.com/dbeaver/dbeaver/wiki/JDBC-Time-Zones).
- [ ] **Transformar a coluna: base do número** (`data-113`, valor baixo, esforço P). Mostra o número em binário, octal, hexadecimal ou outra base, com prefixo e bits. Depende de `data-112`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Escolher a codificação do binário mostrado como texto** (`data-120`, valor baixo, esforço P). String encoding diz com que codificação os bytes viram texto (UTF-8, Latin-1, EBCDIC e outras). [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Perfis de formato e formato por conexão** (`data-110`, valor baixo, esforço M). Perfis com nome guardam um conjunto de formatos, e cada conexão pode usar o seu. Depende de `data-109`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Data-Formats).
- [ ] **Abrir a estrutura de colunas complexas na grade** (`data-117`, valor baixo, esforço G, BigQuery, Databricks, DuckDB, ClickHouse, PostgreSQL). Colunas de struct, mapa ou documento viram várias subcolunas, com expandir e recolher. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).

#### Cores

- [ ] **Colorir a linha inteira pelo valor** (`data-122`, **valor alto**, esforço P, leva 7, conferido). O menu da célula cria a regra: linhas em que a coluna tem este valor ganham a cor de fundo escolhida. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Listrar por grupo de valor** (`data-125`, valor médio, esforço P). Muda o fundo a cada vez que o valor da coluna muda, separando os grupos. Depende de `data-047`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Regras de cor por tabela e coluna** (`data-123`, valor médio, esforço M). Row colors guarda as regras na tabela, com operadores (>, <, entre, expressão regular) e a opção só esta coluna. Depende de `data-122`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Escala de cor pelo valor (gradiente)** (`data-124`, valor baixo, esforço P). A cor da célula varia entre dois extremos conforme o número. Depende de `data-123`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).

#### Dicas na grade

- [ ] **Descrição da chave estrangeira ao lado do código** (`data-128`, **valor alto**, esforço M, só nas edições pagas, leva 7, conferido). A célula mostra, em cinza, a descrição da linha referenciada: 12 (Curitiba). Depende de `data-086`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Marcas de chave e estado no cabeçalho** (`data-126`, valor médio, esforço P). As dicas do cabeçalho marcam chave primária, estrangeira, obrigatória e somente leitura. *Falta no Prism:* Marcar chave primária, estrangeira e coluna obrigatória no cabeçalho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Tamanho do binário e da lista na célula** (`data-127`, valor baixo, esforço P). Mostra ao lado do valor quantos bytes tem o binário e quantos itens tem o array. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).
- [ ] **Fuso na dica da data** (`data-129`, valor baixo, esforço P). Mostra o fuso da data com fuso ao lado do valor. Depende de `data-119`; [wiki](https://github.com/dbeaver/dbeaver/wiki/JDBC-Time-Zones).
- [ ] **Ligar e desligar as dicas por conexão ou tabela** (`data-130`, valor baixo, esforço P). Menu Hints liga cada tipo de dica para todos, para a conexão ou para a tabela. Depende de `data-128`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-View-and-Format).

#### Painéis

- [ ] **Painel de cálculo** (`data-136`, **valor alto**, esforço P, leva 2, conferido). Mostra soma, média, mínimo, máximo, mediana, moda, contagem, distintos e nulos das células escolhidas, com agrupamento por coluna. [wiki](https://github.com/dbeaver/dbeaver/wiki/Calc-Panel).
- [ ] **Painel de agrupamento** (`data-137`, **valor alto**, esforço M, leva 7, conferido). Arrastar colunas monta um GROUP BY com COUNT e outras funções, com ordem, totais e opção de esconder os únicos, sem mexer no SQL. [wiki](https://github.com/dbeaver/dbeaver/wiki/Grouping-Panel).
- [ ] **Painel de referências** (`data-140`, **valor alto**, esforço M, leva 7, conferido). Ao lado da linha atual, mostra as linhas das tabelas que ela referencia e das que apontam para ela, com troca pela lista de chaves. Depende de `data-028`; [wiki](https://github.com/dbeaver/dbeaver/wiki/References-Panel).
- [ ] **Ver imagem na célula** (`data-132`, valor médio, esforço P). O painel do valor mostra imagem (PNG, JPEG, GIF, BMP) guardada em coluna binária. [wiki](https://github.com/dbeaver/dbeaver/wiki/Value-Panel).
- [ ] **Ligar o agrupamento ao filtro** (`data-138`, valor médio, esforço P). Duplo clique numa linha do agrupamento filtra o resultado principal por aquele valor. Depende de `data-137`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Grouping-Panel).
- [ ] **Painel dos metadados do resultado** (`data-139`, valor médio, esforço P). Lista as colunas do resultado com tipo, tamanho, tabela de origem, chave e se aceita nulo, com cópia. [wiki](https://github.com/dbeaver/dbeaver/wiki/Metadata-Panel).
- [ ] **Recolher partes do JSON e do XML no painel** (`data-143`, valor médio, esforço P, só nas edições pagas). Objetos e listas grandes vêm recolhidos, com limite de itens e de níveis, e abrem no clique. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Editor-preferences).
- [ ] **Aplicar o valor sozinho ao sair** (`data-134`, valor baixo, esforço P). Auto-apply no painel grava a alteração na grade ao mudar de célula. [wiki](https://github.com/dbeaver/dbeaver/wiki/Value-Panel).
- [ ] **Detalhes da execução do BigQuery** (`data-141`, valor baixo, esforço P, só nas edições pagas, BigQuery). Result Details mostra o job, os bytes lidos e cobrados, o cache e o custo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Result-Details-Panel).
- [ ] **Ver HTML e endereço já desenhados** (`data-133`, valor baixo, esforço M). O painel mostra a página HTML renderizada e a prévia de um endereço. [wiki](https://github.com/dbeaver/dbeaver/wiki/Value-Panel).
- [ ] **Editor hexadecimal completo** (`data-135`, valor baixo, esforço M). Editor de bytes com inserir, apagar, buscar e ir para o endereço. *Falta no Prism:* Editar os bytes na tabela, buscar, e passar de 64 KB. [wiki](https://github.com/dbeaver/dbeaver/wiki/Value-Panel).
- [ ] **Rastro da consulta (Cassandra)** (`data-144`, valor baixo, esforço GG, Cassandra, YugabyteDB (CQL)). O painel Query trace mostra os passos, o tempo e os nós da consulta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Query-Trace-Panel).

#### Gráficos

- [ ] **Gráfico do agrupamento** (`data-147`, valor médio, esforço P, só nas edições pagas). O painel de agrupamento desenha o próprio resultado como gráfico. Depende de `data-137`, `data-145`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Charts).
- [ ] **Gráfico do resultado (barras, linhas, pizza)** (`data-145`, valor médio, esforço G, só nas edições pagas). Botão Chart ou aba desenha as linhas do resultado, com escolha dos eixos e das séries. [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Charts).
- [ ] **Salvar, copiar e imprimir o gráfico** (`data-148`, valor baixo, esforço P, só nas edições pagas). Salva em PNG, copia a imagem, imprime e aproxima. Depende de `data-145`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Charts).
- [ ] **Opções do gráfico e agregação** (`data-146`, valor baixo, esforço M, só nas edições pagas). Define título, eixos, rótulos, amostra, número de linhas e a função (soma, média, contagem, mínimo, máximo) por série. Depende de `data-145`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Charts).

#### Dados geográficos

- [ ] **Mapas de fundo configuráveis** (`data-150`, valor baixo, esforço P). Escolhe o mapa de fundo (OpenStreetMap e outros), cria os próprios e desliga os que não usa. Depende de `data-149`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Spatial-GIS-data).
- [ ] **Rótulos, copiar, salvar e abrir o mapa no navegador** (`data-152`, valor baixo, esforço P). O mapa mostra as outras colunas no clique e pode ser salvo como imagem, impresso ou aberto no navegador. Depende de `data-149`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Spatial-GIS-data).
- [ ] **Escolher o SRID e o sistema de coordenadas** (`data-151`, valor baixo, esforço M). Diálogo que busca o CRS pelo código ou nome e reprojeta a geometria mostrada. Depende de `data-149`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Spatial-GIS-data).
- [ ] **Formato da geometria e dica do SRID na célula** (`data-153`, valor baixo, esforço M, PostgreSQL (PostGIS), MySQL, MariaDB, SQL Server, Oracle, BigQuery, DuckDB). Troca o texto da geometria entre WKT, WKB, GeoJSON e KML e mostra o SRID ao lado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Spatial-GIS-data).
- [ ] **Ver geometria no mapa** (`data-149`, valor baixo, esforço G, PostgreSQL (PostGIS), MySQL, MariaDB, SQL Server, Oracle, BigQuery, DuckDB). O painel Spatial e o visualizador do valor desenham pontos, linhas e polígonos num mapa Leaflet, um valor ou a coluna inteira. [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Spatial-GIS-data).

#### Exportar dados

- [ ] **Exportar só as linhas escolhidas** (`data-161`, **valor alto**, esforço P, leva 10, conferido). No assistente, Fetched rows only, Selected rows only e Selected columns only recortam o que vai ao arquivo. *Falta no Prism:* O recorte por linhas; por colunas inteiras já existe. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar várias tabelas de uma vez** (`data-160`, **valor alto**, esforço M, leva 10, conferido). Escolher várias tabelas no navegador ou no assistente e exportar todas, uma por arquivo ou num arquivo só. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar em outras codificações** (`data-163`, valor médio, esforço P). Lista de codificações (Windows-1252, ISO-8859-1 e outras) para o arquivo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Opções do XLSX** (`data-169`, valor médio, esforço P). Número da linha, bordas, fonte do cabeçalho, formato da data, aba com o SQL, nome da aba, dividir por linhas ou por valor, juntar a um arquivo que já existe. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar binários para arquivos** (`data-166`, valor médio, esforço M). Save binary content as files grava cada BLOB num arquivo e põe o caminho na coluna; há também embutir em base64 ou no formato nativo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar SQL que atualiza se já existe** (`data-171`, valor médio, esforço M). No formato SQL, Upsert keyword e On conflict geram MERGE, REPLACE ou ON CONFLICT; também há data nativa e caixa das palavras. Depende de `data-107`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Dividir a exportação em vários arquivos** (`data-162`, valor baixo, esforço P). Split output file abre um arquivo novo ao passar do tamanho definido. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Rodar um programa depois da exportação** (`data-165`, valor baixo, esforço P). Execute process chama um comando com o caminho do arquivo pronto. Depende de `conn-102`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Opções completas do CSV e do TXT** (`data-168`, valor baixo, esforço P). Separador de linha, cabeçalho em cima, embaixo ou nos dois, nome ou descrição, caixa, escape, aspas por tipo, fórmulas e listas. *Falta no Prism:* Cabeçalho embaixo ou nos dois, usar a descrição da coluna no cabeçalho, trocar a caixa, escape alternativo e proteger fórmula. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Opções de JSON, HTML e Markdown** (`data-170`, valor baixo, esforço P). JSON com nome da tabela e datas em ISO, HTML com imagens e links, Markdown no formato do Confluence. *Falta no Prism:* Imagens dentro do HTML e tabela no formato do Confluence. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar como código em outras linguagens** (`data-172`, valor baixo, esforço P). Gera a lista de dados em código-fonte, com escolha da linguagem. *Falta no Prism:* Outras linguagens além do PHP. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar para o SQL de criação junto com os dados** (`data-176`, valor baixo, esforço P). O XLSX e o SQL podem levar o texto da consulta ou o DDL da tabela no arquivo. Depende de `data-169`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar com várias conexões ao mesmo tempo** (`data-167`, valor baixo, esforço M). Maximum threads e Open new connection leem as tabelas em paralelo, com tamanho de leitura e segmentos. Depende de `data-160`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Exportar em Parquet** (`data-173`, valor baixo, esforço M, só nas edições pagas). Grava o resultado em Parquet, para ferramentas de dados. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-export).
- [ ] **Mandar o arquivo por e-mail ou Slack** (`data-177`, valor baixo, esforço M, só nas edições pagas). Depois da exportação, envia o arquivo por e-mail (perfil SMTP) ou para um canal do Slack. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-transfer-email).
- [ ] **Exportar para armazenamento na nuvem** (`data-178`, valor baixo, esforço G, só nas edições pagas). Grava direto num bucket (S3, Azure Blob, Google Cloud Storage) e lê de lá na importação. [wiki](https://github.com/dbeaver/dbeaver/wiki/Cloud-Storage).

#### Importar dados

- [ ] **Criar a tabela de destino na importação** (`data-183`, **valor alto**, esforço M, leva 10, conferido). Mapeamento create ou recreate: a tabela nasce com nome, tipos e tamanhos sugeridos pelo arquivo, e o DDL aparece antes. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **O que fazer com chave repetida** (`data-184`, **valor alto**, esforço M, leva 10, conferido). On duplicate key: ignorar, substituir ou atualizar a linha que já existe, conforme o banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Import-and-Replace).
- [ ] **Pular as linhas com erro e listar quais foram** (`data-185`, **valor alto**, esforço M, leva 10, conferido). Segue a carga quando uma linha falha e mostra as recusadas ao fim. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Opções de leitura do CSV** (`data-189`, valor médio, esforço P). Escape diferente das aspas, caractere de aspas à escolha, linha do cabeçalho, pular linhas e formato da data livre. *Falta no Prism:* Aspas simples, escape por barra, pular as primeiras N linhas e outros formatos de data. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Transformar o valor na importação** (`data-186`, valor médio, esforço M). Por coluna: pôr nulo, uma constante ou uma expressão que usa as outras colunas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Importar vários arquivos ou planilhas de uma vez** (`data-187`, valor médio, esforço M). Escolhe vários arquivos, ou várias planilhas do mesmo arquivo, cada um com sua tabela de destino. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Desligar as chaves estrangeiras durante a carga** (`data-190`, valor médio, esforço M). Disable referential integrity suspende a conferência das chaves estrangeiras e a religa no fim. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Levar os valores das colunas de identidade** (`data-193`, valor médio, esforço M). Transfer auto-generated columns grava o código do arquivo na coluna gerada pelo banco e acerta a sequência depois. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Carga em massa pelo caminho rápido do banco** (`data-192`, valor médio, esforço G). Bulk load usa o COPY no PostgreSQL e o equivalente em outros bancos; também INSERT de várias linhas. *Falta no Prism:* COPY, bulk copy e LOAD DATA no lugar do INSERT em lotes. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Importar XML** (`data-188`, valor baixo, esforço P, só nas edições pagas). Lê XML no formato da exportação e mapeia para a tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Esvaziar a tabela com TRUNCATE antes da carga** (`data-191`, valor baixo, esforço P). Truncate target table(s) before load usa o TRUNCATE do banco. *Falta no Prism:* Usar TRUNCATE em vez de DELETE. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).
- [ ] **Mostrar os INSERT da carga e abrir a tabela no fim** (`data-195`, valor baixo, esforço P). Preferências que registram os comandos da carga e abrem a tabela quando termina. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-import).

#### Copiar entre bancos

- [ ] **Copiar várias tabelas de uma vez** (`data-197`, **valor alto**, esforço M, leva 10, conferido). Escolhe várias tabelas da origem e o esquema de destino; o DBeaver casa os nomes e copia todas. Depende de `data-160`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-migration).
- [ ] **Criar a tabela de destino na cópia** (`data-198`, **valor alto**, esforço M, leva 10, conferido). A tabela que não existe no destino é criada com os tipos traduzidos para o outro banco, com o DDL à vista. Depende de `data-183`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-migration).
- [ ] **Prévia dos dados na cópia entre bancos** (`data-200`, valor médio, esforço P). Mostra as primeiras linhas como vão ficar no destino antes de copiar. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-migration).
- [ ] **Levar chaves e restrições junto na cópia** (`data-199`, valor médio, esforço M, só nas edições pagas). Migra chave primária, únicas, estrangeiras e índices das tabelas copiadas. Depende de `data-198`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-migration).

#### Comparar dados

- [ ] **Comparar dois resultados abertos** (`data-202`, **valor alto**, esforço M, só nas edições pagas, leva 11, conferido). Data compare to compara o resultado atual com outro aberto, com os dados já carregados ou lendo de novo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-compare).
- [ ] **Comparar os dados de duas tabelas** (`data-201`, **valor alto**, esforço G, só nas edições pagas, leva 11, conferido). Tools > Compare data casa as colunas e a chave, lê os dois lados e lista as linhas iguais, diferentes, só de um lado e só do outro. [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-compare).
- [ ] **Gerar o SQL que iguala as duas tabelas** (`data-203`, valor médio, esforço P, só nas edições pagas). Exporta as diferenças como INSERT, UPDATE e DELETE, ou como relatório HTML. Depende de `data-201`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-compare).
- [ ] **Comparar várias tabelas de uma vez e salvar como tarefa** (`data-204`, valor baixo, esforço M, só nas edições pagas). Compara listas de tabelas dos dois lados, com limite de linhas, e guarda como tarefa. Depende de `conn-102`, `data-201`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-compare).

#### Dados fictícios

- [ ] **Gerar dados fictícios numa tabela** (`data-205`, valor médio, esforço M, só nas edições pagas). Tools > Generate Mock Data enche a tabela com N linhas, com um gerador por coluna, e pode apagar as antigas. *Falta no Prism:* Assistente por tabela, com quantidade de linhas, gerador por coluna e gravação em lote. [wiki](https://github.com/dbeaver/dbeaver/wiki/Mock-Data-Generation).
- [ ] **Geradores realistas** (`data-206`, valor médio, esforço M, só nas edições pagas). Nome, e-mail, endereço, cidade, telefone, cartão, texto por expressão regular e valores ponderados. Depende de `data-205`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Mock-Data-Generation).
- [ ] **Respeitar chave estrangeira, únicos e percentual de nulos** (`data-207`, valor médio, esforço M, só nas edições pagas). Sorteia os valores que existem na tabela referenciada, não repete os únicos, define quantos nulos e fixa a semente. Depende de `data-205`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Mock-Data-Generation).

#### Backup e restauração

- [ ] **Restaurar dump do MySQL e do MariaDB** (`data-212`, **valor alto**, esforço P, MySQL, MariaDB, leva 11, conferido). Tools > Restore database passa o arquivo .sql ao cliente mysql. Depende de `data-211`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Restaurar backup do PostgreSQL** (`data-209`, **valor alto**, esforço M, PostgreSQL, leva 11, conferido). Tools > Restore chama o pg_restore com o arquivo, com limpar antes, criar o banco e sem dono. Depende de `data-208`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Dump do MySQL e do MariaDB** (`data-211`, **valor alto**, esforço M, MySQL, MariaDB, leva 11, conferido). Tools > Dump database chama o mysqldump, com modo de execução, procedures, eventos, gatilhos, comentários e DROP. Depende de `data-208`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Backup do PostgreSQL** (`data-208`, **valor alto**, esforço G, PostgreSQL, leva 11, conferido). Tools > Backup chama o pg_dump para os esquemas e tabelas escolhidos, com formato (custom, tar, plain, diretório), compressão, só estrutura, sem dono, e mostra o andamento. [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Achar e configurar o cliente nativo** (`data-214`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, Oracle). Local client: detecta as instalações na máquina, deixa apontar a pasta e escolher a versão por conexão. Junta `conn-076`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Backup global do PostgreSQL** (`data-210`, valor baixo, esforço P, PostgreSQL). Backup global usa o pg_dumpall para todos os bancos, papéis e tablespaces. Depende de `data-208`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).
- [ ] **Argumentos extras e backup como tarefa** (`data-215`, valor baixo, esforço P, PostgreSQL, MySQL, MariaDB). Extra command args soma opções à linha de comando, e Save task guarda o backup para rodar de novo. Depende de `conn-102`, `data-208`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Backup-Restore).

#### Chaves e colunas virtuais

- [ ] **Ver e editar a estrutura virtual da tabela** (`data-218`, valor médio, esforço P). Aba Virtual (Logical structure) lista as chaves, ligações e colunas virtuais da tabela para criar, mudar e apagar. Depende de `data-090`, `nav-142`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Virtual-Keys).
- [ ] **Coluna virtual calculada** (`data-217`, valor médio, esforço M). Soma à grade uma coluna calculada por expressão sobre as outras (preco * quantidade, texto, JSON), sem mudar o banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Virtual-column-expressions).

#### Inteligência artificial nos dados

- [ ] **Ação de IA na exportação e no mapeamento** (`data-220`, valor baixo, esforço M, só nas edições pagas). Uma etapa da transferência passa os dados por um modelo, ou sugere o mapeamento das colunas. Depende de `data-219`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Transfer-Actions).
- [ ] **Perguntar à IA sobre as linhas ou células** (`data-219`, valor baixo, esforço G, só nas edições pagas). Ações no editor de dados mandam a seleção a um modelo com um pedido pronto (explicar, resumir, achar anomalia). [wiki](https://github.com/dbeaver/dbeaver/wiki/View-and-Editor-Actions).

#### Estrutura da tabela (cruza com a área de objetos)

- [ ] **Buscar e filtrar nas listas da Estrutura** (`data-221`, **valor alto**, esforço P, leva 6, conferido). A barra das listas (colunas, índices, chaves) tem um campo de busca e um filtro. [wiki](https://github.com/dbeaver/dbeaver/wiki/Properties-Editor).
- [ ] **Criar, alterar e excluir colunas, chaves e índices pela Estrutura** (`data-223`, **valor alto**, esforço M, leva 9, conferido). A barra da lista cria e apaga itens; Save abre Persist Changes com o SQL e executa. *Falta no Prism:* Editar direto na Estrutura e executar o SQL dali, sem montar um modelo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Properties-Editor).
- [ ] **Escolher as colunas das listas da Estrutura** (`data-222`, valor baixo, esforço P). Configure columns escolhe quais atributos (tipo, tamanho, nulo, padrão, comentário) a lista mostra. [wiki](https://github.com/dbeaver/dbeaver/wiki/Properties-Editor).

### Navegador, objetos do banco e diagrama

#### Navegador

- [ ] **Descrição do objeto ao lado do nome na árvore** (`nav-007`, **valor alto**, esforço P, leva 6, conferido). A preferência "Show objects description" mostra o comentário da tabela, da coluna e dos demais objetos logo depois do nome. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Arrastar tabela ou coluna da árvore para o editor SQL** (`nav-017`, **valor alto**, esforço P, leva 6, conferido). Um objeto arrastado de Connections para o editor SQL insere o nome dele no ponto em que foi solto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Filtro de objetos por pasta (incluir e excluir com curinga)** (`nav-001`, **valor alto**, esforço M, leva 6, conferido). Em cada pasta da árvore (bancos, esquemas, tabelas), "Filter > Configure filter" abre um diálogo com listas de nomes a incluir e a excluir, com % e _ como curinga; o filtro fica gravado na conexão e o ícone da pasta mostra que há filtro. [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Filters).
- [ ] **Selecionar vários objetos na árvore** (`nav-012`, **valor alto**, esforço M, leva 6, conferido). Ctrl e Shift escolhem várias tabelas ou outros objetos, e os menus (gerar SQL, exportar, comparar, ferramentas, apagar, copiar nomes) valem para todos. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Parâmetros das rotinas e sobrecargas** (`nav-019`, **valor alto**, esforço M, leva 3, conferido). Procedures e functions aparecem com a assinatura no nome e a lista de parâmetros (nome, tipo, entrada ou saída) embaixo, e cada sobrecarga é um item próprio. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Abrir objeto do banco pelo nome (Ctrl+Shift+D)** (`nav-020`, **valor alto**, esforço M, leva 6, conferido). "Open Database Object" abre uma caixa em que se digita parte do nome de tabela, visão ou rotina do banco ativo e Enter abre o objeto. *Falta no Prism:* Trazer para o Abrir rápido todas as tabelas, visões e rotinas dos bancos conectados. Depende de `nav-129`.
- [ ] **Ocultar ou mostrar só os objetos selecionados** (`nav-002`, valor médio, esforço P). Com um ou mais objetos escolhidos na árvore, "Filter > Hide" os tira da vista, "Show only" deixa só eles, e "Toggle filter" e "Clear filter" desligam e limpam. Depende de `nav-001`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Filter-Database-Objects).
- [ ] **Esconder esquemas de sistema na árvore** (`nav-005`, valor médio, esforço P). A vista simples e a opção "Show system objects" tiram da árvore os esquemas e as tabelas de sistema. *Falta no Prism:* Levar a mesma escolha para a árvore, por conexão. [wiki](https://github.com/dbeaver/dbeaver/wiki/Simple-and-Advanced-View).
- [ ] **Cor da conexão em todos os nós abaixo dela** (`nav-011`, valor médio, esforço P). "Set connection color for all elements" pinta com a cor do tipo de conexão todos os objetos dela na árvore, e não só o nó da conexão. *Falta no Prism:* Levar uma marca do ambiente às linhas de banco, esquema e tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Colunas da visão na árvore** (`nav-018`, valor médio, esforço P). A visão abre na árvore como a tabela, com a pasta Columns (e Triggers, Dependencies, conforme o banco). *Falta no Prism:* Dar à visão o nível Colunas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Views).
- [ ] **Vista simples, avançada ou personalizada por conexão** (`nav-004`, valor médio, esforço M). "Customize view" na conexão escolhe entre Simple (só tabelas e esquemas principais), Advanced (a árvore inteira) e Custom, com opções como mostrar objetos de sistema, objetos utilitários, só as tabelas e esconder as pastas. *Falta no Prism:* Escolher por conexão o quanto a árvore mostra: a vista avançada com os tipos a mais, e a opção de listar as tabelas direto no esquema, sem pastas. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Simple-and-Advanced-View).
- [ ] **Vincular a árvore com a aba ativa** (`nav-006`, valor médio, esforço M). O botão "Link with editor" (Ctrl+Shift+,) faz a árvore ir sozinha ao objeto ou à conexão da aba em que a pessoa está. *Falta no Prism:* Ir até o esquema e a tabela da aba, e a chave que mantém isso ligado a cada troca de aba. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Tamanho das tabelas na árvore** (`nav-008`, valor médio, esforço M, PostgreSQL, Db2, Informix, MySQL). Com "Show statistics info", a árvore mostra à direita de cada tabela, esquema e banco o espaço que ocupa, com uma barra proporcional. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Reabrir os bancos e esquemas que estavam abertos** (`nav-016`, valor médio, esforço M). "Restore Connections state up to depth" devolve a árvore aberta como estava, até a profundidade escolhida, e "Expand on connect" abre os nós ao conectar. *Falta no Prism:* Ao conectar, reabrir os bancos, esquemas e grupos abertos da última vez. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Mostrar só as pastas que o banco tem** (`nav-024`, valor médio, esforço M, leva 6, conferido). Cada banco declara a própria árvore: a pasta de um tipo que o servidor não tem (sequências no MySQL, rotinas no SQLite) não aparece, e tipos próprios têm pasta própria.
- [ ] **Filtros com nome e filtro global** (`nav-003`, valor baixo, esforço P). No diálogo do filtro dá para gravar o conjunto com um nome e reutilizá-lo noutra conexão, ou marcar um filtro global para todos os objetos do mesmo tipo. Depende de `nav-001`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Filters).
- [ ] **Endereço do servidor ao lado do nome da conexão** (`nav-010`, valor baixo, esforço P). "Show connection host name" escreve o host (ou o do túnel) depois do nome da conexão, sem precisar de dica. *Falta no Prism:* Mostrar o endereço na própria linha, por preferência. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Cópia avançada do nome dos objetos** (`nav-013`, valor baixo, esforço P). "Copy Advanced Info" (Ctrl+Shift+C) copia o nome qualificado de um ou vários objetos, de qualquer tipo, com as opções de qualificar e pôr aspas; Ctrl+Shift+Alt+C repete a última escolha. *Falta no Prism:* Valer para rotina, sequência, coluna, índice e chave, e para vários objetos juntos; e usar a crase no MySQL e no MariaDB, onde a cópia de hoje falha com o sql_mode padrão. Depende de `nav-012`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Escolher o que o duplo clique abre** (`nav-014`, valor baixo, esforço P). As preferências dizem o que o duplo clique faz no objeto (abrir ou expandir) e na conexão (conectar, abrir o editor SQL, abrir as propriedades), e em que página a tabela abre: Properties, Data, Diagram ou a última usada. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Escolher o que o campo da árvore filtra** (`nav-022`, valor baixo, esforço P). O botão "Filter mode" alterna o campo de filtro entre conexões, bancos e esquemas, ou objetos. *Falta no Prism:* Restringir a busca a um nível. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Preferências finas da árvore** (`nav-023`, valor baixo, esforço P). Ordem alfabética opcional e sem maiúsculas, esconder o tipo da coluna, dica com o conteúdo do script, linhas de grade nas listas e quantos itens ler por vez. *Falta no Prism:* As demais escolhas, se alguém pedir. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Abrir um nó da árvore em painel próprio** (`nav-015`, valor baixo, esforço M). "Browse from here" / "Open folder" abre uma nova árvore só com aquele nó como raiz, em outra vista ao lado. *Falta no Prism:* Abrir uma pasta de conexões ou um grupo como árvore separada. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).

#### Gerar SQL pela árvore

- [ ] **Gerar a chamada da rotina** (`nav-033`, **valor alto**, esforço P, leva 3, conferido). "Generate SQL > CALL" numa procedure ou function escreve a chamada com cada parâmetro no lugar, no jeito do banco (CALL, EXECUTE PROCEDURE, SELECT). Depende de `nav-019`.
- [ ] **Gerar JOIN das tabelas selecionadas** (`nav-032`, valor médio, esforço P). Com duas ou mais tabelas escolhidas, "Generate SQL" escreve o SELECT com JOIN ligado pelas chaves estrangeiras. *Falta no Prism:* Partir da seleção de tabelas na árvore. Depende de `nav-012`; junta `sql-218`.
- [ ] **DDL de vários objetos num script só** (`nav-034`, valor médio, esforço M). "Generate SQL > DDL" numa seleção, num esquema ou numa pasta junta o DDL de todos os objetos num script, com opções de incluir chaves, comentários e permissões. *Falta no Prism:* Gerar pela árvore o DDL de várias tabelas, das visões e das rotinas. Depende de `nav-012`, `nav-045`; junta `sql-217`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Modelos próprios do PostgreSQL** (`nav-035`, valor baixo, esforço P, PostgreSQL, Firebird). Para o PostgreSQL há INSERT ON CONFLICT, UPDATE FROM, DELETE USING e ALTER TYPE ADD VALUE no menu "Generate SQL"; o Firebird tem UPDATE OR INSERT e EXECUTE BLOCK. Depende de `sql-216`.

#### Editor de objeto

- [ ] **Ver o código da visão** (`nav-037`, **valor alto**, esforço P, leva 1, conferido). A visão tem a aba Source/Definition com o SELECT que a define, com realce de sintaxe e botão de copiar. *Falta no Prism:* A tela: chamar a rota e mostrar o texto na seção DDL da visão. [wiki](https://github.com/dbeaver/dbeaver/wiki/Views).
- [ ] **Padrão, identidade e coluna gerada na lista de colunas** (`nav-046`, **valor alto**, esforço P, leva 1, conferido). A aba Columns mostra o valor padrão, se a coluna é identidade ou auto incremento, a expressão da coluna gerada, a collation e o comentário. *Falta no Prism:* As colunas Padrão e Gerada na tabela; expressão e collation pedem campo novo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Creating-columns).
- [ ] **Ver o código de procedures e functions** (`nav-038`, **valor alto**, esforço M, leva 3, conferido). Duplo clique numa procedure, function ou package abre o código-fonte com realce, mais a aba de parâmetros e dependências.
- [ ] **Gatilhos da tabela e o código deles** (`nav-041`, **valor alto**, esforço M, PostgreSQL, Db2, Informix, MySQL, MariaDB, SQLite, SQL Server, Oracle, Firebird, leva 3, conferido). A tabela (e o esquema) tem a pasta Triggers com o evento, o momento, se está ligado, e o código-fonte de cada gatilho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Incorporating-Triggers).
- [ ] **Dependências do objeto** (`nav-043`, **valor alto**, esforço M, PostgreSQL, Db2, Oracle, Firebird, leva 9, conferido). A aba Dependencies lista os objetos que usam este (visões, funções, tabelas) e os que ele usa, e abre cada um. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **DDL completo da tabela, como o banco o tem** (`nav-045`, **valor alto**, esforço M, leva 9, conferido). A aba DDL traz o texto do próprio servidor quando ele o dá (SHOW CREATE TABLE no MySQL, DBMS_METADATA no Oracle, sqlite_master no SQLite, db2look no Db2) e, nos outros, o monta com partições, tablespace, comentários e gatilhos. *Falta no Prism:* O texto do servidor onde existe, e nos outros: ação das chaves, comentários, armazenamento, partições, gatilhos e permissões.
- [ ] **Seção de restrições (chave primária, únicas e checks)** (`nav-039`, valor médio, esforço P). A tabela tem a aba Constraints com o nome, o tipo, as colunas e a expressão de cada restrição. *Falta no Prism:* A lista com nome da chave primária, restrições únicas e checks. [wiki](https://github.com/dbeaver/dbeaver/wiki/Implementing-Constraints).
- [ ] **Seção "Referenciada por"** (`nav-040`, valor médio, esforço P). A aba References lista as chaves de outras tabelas que apontam para esta, e dali se abre cada uma. *Falta no Prism:* A lista na Estrutura, com o clique que abre a tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/Utilizing-Foreign-Keys).
- [ ] **Ação das chaves e detalhes dos índices** (`nav-047`, valor médio, esforço P). Foreign Keys mostra ON DELETE, ON UPDATE e se é adiável; Indexes mostra o método, a ordem das colunas, a condição, as colunas incluídas e o tamanho. *Falta no Prism:* Mostrar as ações e o método, e ler ordem, condição e colunas incluídas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Utilizing-Foreign-Keys).
- [ ] **Propriedades da sequência** (`nav-048`, valor médio, esforço P, PostgreSQL, Db2, Informix, MariaDB, SQL Server, Oracle, Firebird, DuckDB). A sequência abre com valor atual, incremento, mínimo, máximo, cache e ciclo.
- [ ] **Ordenar, escolher colunas e agir em lote nas listas de objetos** (`nav-050`, valor médio, esforço P). Nas listas do editor, clicar no cabeçalho ordena, dá para escolher as colunas, buscar na lista, selecionar várias linhas e copiar ou agir sobre elas. *Falta no Prism:* Ordenar por linhas ou nome, selecionar várias linhas e copiar a lista. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Object-Editor).
- [ ] **Partições e tabelas filhas** (`nav-042`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, Db2, Oracle). A tabela particionada mostra a pasta Partitions com o intervalo, as subpartições e o tamanho, e no PostgreSQL também as tabelas herdadas. [wiki](https://github.com/dbeaver/dbeaver/wiki/How-to-work-with-database-Partitions).
- [ ] **Propriedades e estatísticas da tabela** (`nav-044`, valor médio, esforço M). O topo do editor mostra dono, tablespace, engine, charset, auto incremento, data de criação, contagem de linhas e espaço em disco, conforme o banco. *Falta no Prism:* Dono, tablespace ou engine, tamanho em disco, data da última estatística e auto incremento da tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Object-Editor).
- [ ] **Sequências na aba do esquema** (`nav-049`, valor baixo, esforço P, PostgreSQL, Db2, Informix, MariaDB, SQL Server, Oracle, Firebird). O editor do esquema tem uma aba para cada tipo de objeto dele, inclusive Sequences. *Falta no Prism:* A quarta lista. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Object-Editor).
- [ ] **Caminho clicável do objeto** (`nav-051`, valor baixo, esforço P). O topo do editor mostra conexão, banco, esquema e tabela, e cada parte abre o objeto dela. *Falta no Prism:* Tornar o banco e o esquema links para a aba deles. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Object-Editor).

#### Criar, alterar e apagar objetos

- [ ] **Criar e alterar visão** (`nav-061`, **valor alto**, esforço P, leva 9, conferido). "Create New View" abre um modelo de CREATE VIEW, e editar o código da visão existente e salvar executa o CREATE OR REPLACE com prévia. Depende de `nav-037`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Views).
- [ ] **Criar tabela pela árvore** (`nav-053`, **valor alto**, esforço M, PostgreSQL, Db2 e Informix, leva 9, conferido). "Create New Table" (Alt+Insert) na pasta Tables abre o editor com nome, colunas, restrições, chaves e índices, e salvar mostra o CREATE TABLE antes de executar. *Falta no Prism:* Entrar por "Nova tabela" na árvore, com a conexão e o esquema já escolhidos, e sem ter de nomear um modelo antes. [wiki](https://github.com/dbeaver/dbeaver/wiki/New-Table-Creation).
- [ ] **Alterar a tabela a partir da Estrutura** (`nav-054`, **valor alto**, esforço M, PostgreSQL, Db2 e Informix, leva 9, conferido). No editor da tabela dá para acrescentar, mudar e excluir coluna, restrição, chave e índice, criar índice ou restrição a partir das colunas escolhidas, e ver o ALTER na prévia antes de salvar (Ctrl+S). *Falta no Prism:* Um "Alterar tabela" na Estrutura e na árvore que abra aquela tabela já lida, e devolva o script. Depende de `nav-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Creating-columns).
- [ ] **Criar e alterar procedure e function** (`nav-062`, **valor alto**, esforço M, PostgreSQL, Db2, Informix, MySQL, MariaDB, SQL Server, Oracle, leva 9, conferido). "Create New Procedure/Function" pergunta nome, tipo e linguagem e abre o modelo; editar o código e salvar recria a rotina, e o erro de compilação aponta a linha. Depende de `nav-038`.
- [ ] **Excluir objetos pela árvore, com prévia** (`nav-067`, **valor alto**, esforço M, leva 9, conferido). Delete num ou vários objetos lista o que vai ser apagado, oferece "Cascade" e "Keep contents" quando cabe, mostra o script e executa. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Construir com o DDL certo no MySQL e no MariaDB** (`nav-055`, **valor alto**, esforço G, MySQL, MariaDB, leva 9, conferido). O DBeaver cria e altera tabela, coluna, restrição, chave, índice e partição no MySQL, com engine, charset, AUTO_INCREMENT, comentário e posição da coluna. *Falta no Prism:* AUTO_INCREMENT, crase nos nomes, COMMENT = na tabela e na coluna, MODIFY COLUMN no ALTER, engine e charset, e as fixtures de ouro; até lá, esconder ou avisar. [wiki](https://github.com/dbeaver/dbeaver/wiki/New-Table-Creation).
- [ ] **Criar, alterar e apagar gatilho** (`nav-063`, valor médio, esforço P, PostgreSQL, Db2, MySQL, MariaDB, SQLite, SQL Server, Oracle). "Create New Trigger" na tabela abre o modelo com evento e momento; dá para editar o código, salvar e apagar. Depende de `nav-041`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Incorporating-Triggers).
- [ ] **Criar e alterar sequência** (`nav-064`, valor médio, esforço P, PostgreSQL, Db2, MariaDB, SQL Server, Oracle, DuckDB). Um diálogo pede nome, início, incremento e limites, e a sequência existente se altera nas propriedades, inclusive o próximo valor. Depende de `nav-048`.
- [ ] **Criar, renomear e excluir banco de dados** (`nav-066`, valor médio, esforço P, PostgreSQL, MySQL, MariaDB, SQL Server). "Create New Database" pede nome, dono, modelo, codificação e tablespace (PostgreSQL) ou charset e collation (MySQL); o banco também se renomeia e se exclui.
- [ ] **Renomear tabela, coluna e outros objetos (F2)** (`nav-068`, valor médio, esforço P). F2 sobre a tabela, a coluna, a visão ou o índice abre um campo com o nome novo e executa o RENAME do banco. *Falta no Prism:* F2 direto no objeto da árvore, e o MySQL e os demais bancos. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **Editar a descrição de tabela e coluna no lugar** (`nav-069`, valor médio, esforço P, PostgreSQL, Db2, MySQL, MariaDB, Oracle, SQL Server). O comentário da tabela e de cada coluna se edita no próprio editor do objeto e vira COMMENT ON (ou ALTER no MySQL) na prévia. *Falta no Prism:* Editar da própria Estrutura, inclusive no MySQL, e o Construir ler o comentário que a API já devolve. [wiki](https://github.com/dbeaver/dbeaver/wiki/Creating-columns).
- [ ] **Aplicar a mudança de estrutura com um clique** (`nav-057`, valor médio, esforço M, PostgreSQL, Db2 e Informix). O botão Save abre a prévia do script e "Persist" o executa ali mesmo, mostrando o erro do banco na tela do objeto. *Falta no Prism:* Executar da prévia e reler a estrutura em seguida; a especificação diz que não de propósito. Depende de `nav-054`; [wiki](https://github.com/dbeaver/dbeaver/wiki/New-Table-Creation).
- [ ] **Construir com o DDL certo nos demais bancos** (`nav-056`, valor médio, esforço GG, SQLite, SQL Server, Oracle, Firebird, DuckDB, ClickHouse, BigQuery, Databricks, conferido). SQLite, SQL Server, Oracle, Firebird, DuckDB e ClickHouse também têm o editor visual de tabela, com o que cada um aceita. *Falta no Prism:* A sintaxe de cada banco (IDENTITY(1,1) e colchetes no SQL Server, INTEGER PRIMARY KEY no SQLite, ENGINE no ClickHouse) e as fixtures; até lá, esconder ou avisar. Depende de `nav-055`.
- [ ] **Mudar a posição das colunas** (`nav-060`, valor baixo, esforço P, MySQL, MariaDB). "Move up", "Move down", "Move to top" e "Move to bottom" mudam a ordem das colunas da tabela nos bancos que aceitam (MySQL com AFTER e FIRST). Depende de `nav-055`.
- [ ] **Criar, renomear e excluir esquema** (`nav-065`, valor baixo, esforço P, PostgreSQL, Db2, SQL Server, Oracle). "Create New Schema" pergunta nome e dono; o esquema também se renomeia e se exclui, com a opção de cascata. *Falta no Prism:* A ação na árvore, com renomear e excluir.
- [ ] **Trocar a chave primária e a identidade de tabela existente** (`nav-058`, valor baixo, esforço M, PostgreSQL, Db2 e Informix). Em tabela que já existe, dá para criar, trocar ou remover a chave primária e ligar a identidade de uma coluna. [wiki](https://github.com/dbeaver/dbeaver/wiki/Implementing-Constraints).
- [ ] **Opções avançadas de índice e chave no editor** (`nav-059`, valor baixo, esforço M, PostgreSQL, Db2 e Informix). O diálogo de índice escolhe o método, a ordem de cada coluna, a condição e a expressão; o de chave, se é adiável e o nome gerado. *Falta no Prism:* Método, ordem DESC, condição, expressão, colunas incluídas e DEFERRABLE. [wiki](https://github.com/dbeaver/dbeaver/wiki/Creating-Indexes).

#### Tipos de objeto: PostgreSQL

- [ ] **Pasta de visões materializadas, com índices** (`nav-075`, valor médio, esforço P, PostgreSQL). As visões materializadas têm pasta própria, com colunas, índices e dependências de cada uma. *Falta no Prism:* Marcar ou separar as materializadas e mostrar os índices delas. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Extensões: ver, instalar e remover** (`nav-078`, valor médio, esforço P, PostgreSQL). A pasta Extensions mostra as instaladas com a versão; "Create New Extension" lista as disponíveis e o esquema, e "Uninstall" remove, com cascata. [wiki](https://github.com/dbeaver/dbeaver/wiki/PostgreSQL-Extensions).
- [ ] **Tipos de dados: enum, domínio e composto** (`nav-077`, valor médio, esforço M, PostgreSQL). A pasta Data types lista os tipos do esquema; o enum mostra os valores, o composto os atributos, e dá para criar, renomear e excluir. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Pasta de tabelas estrangeiras** (`nav-076`, valor baixo, esforço P, PostgreSQL). As tabelas de outro servidor (FDW) têm pasta própria, com o servidor e as opções. *Falta no Prism:* Marcar a tabela estrangeira e dizer de que servidor ela vem. Depende de `nav-075`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Regras da tabela (rules)** (`nav-079`, valor baixo, esforço P, PostgreSQL). A tabela e a visão mostram a pasta Rules com o código de cada regra. Depende de `nav-041`.
- [ ] **Políticas de acesso por linha** (`nav-080`, valor baixo, esforço P, PostgreSQL). A pasta Policies lista as políticas de row level security da tabela, com criar, alterar e excluir. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Gatilhos de evento** (`nav-081`, valor baixo, esforço P, PostgreSQL). A pasta Event Triggers do banco mostra o evento, a função e o estado, com criar, renomear e excluir. Depende de `nav-041`.
- [ ] **Tablespaces** (`nav-083`, valor baixo, esforço P, PostgreSQL). Storage > Tablespaces lista cada um com o dono, o caminho e o tamanho, com criar e excluir.
- [ ] **Servidores estrangeiros, wrappers e mapeamentos de usuário** (`nav-084`, valor baixo, esforço P, PostgreSQL). System Info mostra os foreign data wrappers, os foreign servers com as opções e os user mappings. Depende de `nav-076`.
- [ ] **Parâmetros do servidor** (`nav-086`, valor baixo, esforço P, PostgreSQL). System Info > Settings lista o pg_settings com valor, unidade, origem e descrição.
- [ ] **Métodos de acesso, codificações, collations e linguagens** (`nav-088`, valor baixo, esforço P, PostgreSQL). System Info mostra access methods com as classes de operador, encodings, collations e as linguagens instaladas.
- [ ] **Publicações e assinaturas de replicação** (`nav-082`, valor baixo, esforço M, PostgreSQL). As pastas Publications e Subscriptions listam a replicação lógica, com criar, excluir e atualizar a assinatura. Depende de `nav-024`.
- [ ] **Assistente de foreign data wrappers** (`nav-085`, valor baixo, esforço G, PostgreSQL). "Foreign data wrappers configurator" cria, a partir de conexões do DBeaver, o servidor, o mapeamento e as tabelas estrangeiras. Depende de `nav-084`.
- [ ] **Tarefas do pgAgent** (`nav-087`, valor baixo, esforço G, PostgreSQL). Administer > Jobs lista as tarefas do pgAgent, com os passos e um editor de agenda.

#### Tipos de objeto: Db2

- [ ] **Aliases de tabela** (`nav-093`, **valor alto**, esforço P, Db2, leva 6, conferido). A pasta Aliases do esquema lista cada alias com o objeto para o qual aponta, e abre os dados e a estrutura dele. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Pasta de tabelas materializadas (MQT)** (`nav-094`, valor baixo, esforço P, Db2). As materialized query tables têm pasta própria, com colunas, índices e dependências. *Falta no Prism:* Marcar as materializadas e mostrar os índices. Depende de `nav-075`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Pasta de nicknames** (`nav-095`, valor baixo, esforço P, Db2). Os nicknames (tabelas de outro servidor pela federação) têm pasta própria. *Falta no Prism:* Marcar o nickname e dizer o servidor remoto. Depende de `nav-094`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Tipos definidos pelo usuário e variáveis globais** (`nav-098`, valor baixo, esforço P, Db2). As pastas User Defined Types e Variables do esquema, e Types em Global metadata, listam os tipos e as variáveis com o tipo base e o valor padrão. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **XML Schemas e XML Strings** (`nav-099`, valor baixo, esforço P, Db2). O esquema lista os XML Schemas registrados e as dependências deles, e Global metadata lista os XML Strings. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Períodos (tabelas temporais) e máscaras de coluna** (`nav-100`, valor baixo, esforço P, Db2). A tabela mostra Periods (system time e business time, com a tabela de histórico) e Column Masks com a regra de cada máscara. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Federação: wrappers, servidores remotos e mapeamentos** (`nav-101`, valor baixo, esforço P, Db2). A pasta Federation mostra os wrappers e os servidores remotos com as opções, e os user mappings. Depende de `nav-095`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Bufferpools, tablespaces, containers e storage groups** (`nav-102`, valor baixo, esforço P, Db2). Storage lista os bufferpools, os tablespaces com o estado, o uso e os containers, e os storage groups. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Parâmetros do banco e da instância** (`nav-103`, valor baixo, esforço P, Db2). As pastas Database Parameters e Database Manager Parameters listam a configuração (DB CFG e DBM CFG) com valor e valor adiado. Depende de `nav-086`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Módulos, com as rotinas, os tipos e as variáveis deles** (`nav-096`, valor baixo, esforço M, Db2). Application Objects > Modules abre cada módulo com condições, functions, procedures, types e variables. Depende de `nav-019`, `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Packages com os comandos e as dependências** (`nav-097`, valor baixo, esforço M, Db2). Packages lista os pacotes do bind, com os comandos SQL de cada um e os objetos de que dependem. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).

#### Tipos de objeto: Informix

- [ ] **Sinônimos** (`nav-108`, **valor alto**, esforço P, Informix, leva 6, conferido). No GBase 8s, que é derivado do Informix, a pasta Synonyms lista cada sinônimo com a tabela de destino; no driver do Informix puro o DBeaver não declara a pasta. Depende de `nav-024`.
- [ ] **Tipos de dados do Informix** (`nav-109`, valor baixo, esforço P, Informix). A pasta Data Types lista os tipos que o servidor informa. Depende de `nav-024`.

#### Tipos de objeto: MySQL e MariaDB

- [ ] **Eventos agendados** (`nav-114`, valor médio, esforço P, MySQL, MariaDB). A pasta Events lista os eventos do banco com a agenda, o estado e o código, e dá para criar, alterar e excluir. Depende de `nav-024`, `nav-038`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-MySQL).
- [ ] **Packages do MariaDB** (`nav-115`, valor baixo, esforço P, MariaDB). A pasta Packages mostra os pacotes do modo Oracle, com a declaração e o corpo. Depende de `nav-038`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-MariaDB).
- [ ] **Variáveis e status da sessão e do servidor** (`nav-116`, valor baixo, esforço P, MySQL, MariaDB). System Info mostra Session Status, Global Status, Session Variables e Global Variables, com filtro. Depende de `nav-086`.
- [ ] **Engines, charsets, privilégios e plugins** (`nav-117`, valor baixo, esforço P, MySQL, MariaDB). System Info também lista os storage engines, os charsets com as collations, os privilégios existentes e os plugins.

#### Tipos de objeto: outros bancos

- [ ] **SQLite: o que falta na árvore** (`nav-127`, valor médio, esforço P, SQLite). O DBeaver mostra também os gatilhos, a sequência do autoincremento e o DDL original de cada tabela. *Falta no Prism:* Gatilhos, sqlite_sequence, o DDL do sqlite_master, os bancos anexados por ATTACH e as chaves que chegam. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-SQLite).
- [ ] **Chaves estrangeiras e diagrama no SQL Server, Oracle, Firebird e DuckDB** (`nav-119`, valor médio, esforço M, SQL Server, Oracle, Firebird, DuckDB). O DBeaver lê chaves, referências e diagrama em todos os bancos que têm integridade referencial. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **SQL Server: o que falta na árvore** (`nav-120`, valor médio, esforço M, SQL Server). O DBeaver mostra também tabelas externas, sinônimos, tipos (inclusive de tabela), gatilhos do banco, propriedades estendidas e logins. *Falta no Prism:* Sinônimos, tipos, gatilhos do banco, propriedades estendidas (de onde sai a descrição), tabelas externas e logins. Depende de `nav-024`.
- [ ] **Oracle: o que falta na árvore** (`nav-121`, valor médio, esforço G, Oracle). O DBeaver mostra também visões materializadas, packages com as rotinas de dentro, tipos, sinônimos, filas, database links, Java, jobs e scheduler, lixeira, tablespaces, usuários, papéis e perfis. *Falta no Prism:* Packages, sinônimos e visões materializadas primeiro; depois tipos, database links, scheduler e lixeira. Depende de `nav-024`, `nav-038`.
- [ ] **Pasta de índices do esquema** (`nav-118`, valor baixo, esforço P, PostgreSQL, Db2, Informix, MySQL, SQL Server, Oracle). Além dos índices de cada tabela, o esquema tem uma pasta Indexes com todos, e a tabela de cada um. Depende de `nav-024`.
- [ ] **DuckDB: o que falta na árvore** (`nav-123`, valor baixo, esforço P, DuckDB). O DBeaver mostra as sequências do DuckDB, com criar e excluir, os índices, as chaves e as funções. *Falta no Prism:* Sequências, índices, chaves, macros e linhas estimadas.
- [ ] **ClickHouse: o que falta na árvore** (`nav-124`, valor baixo, esforço P, ClickHouse). O DBeaver mostra o engine de cada tabela, a chave de ordenação, o tamanho e o DDL do servidor, e deixa criar, alterar e excluir tabela e visão. *Falta no Prism:* Engine, chaves de partição e de ordenação, tamanho, DDL do servidor e dicionários. [wiki](https://github.com/dbeaver/dbeaver/wiki/Clickhouse).
- [ ] **Firebird: o que falta na árvore** (`nav-122`, valor baixo, esforço M, Firebird). O DBeaver mostra também exceções, domínios, packages, gatilhos do banco, charsets, collations, tabelas de sistema, papéis e dependências. *Falta no Prism:* Domínios, exceções, packages, papéis e dependências. Depende de `nav-024`.
- [ ] **BigQuery: o que falta na árvore** (`nav-125`, valor baixo, esforço M, BigQuery). O DBeaver mostra projetos e conjuntos de dados, tabelas, visões e rotinas pela API do driver, com os tipos estruturados. *Falta no Prism:* Projetos, rotinas, tabelas particionadas e o tamanho. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-BigQuery).
- [ ] **Databricks: o que falta na árvore** (`nav-126`, valor baixo, esforço M, Databricks). O DBeaver mostra catálogos, esquemas, tabelas e visões com o DDL do servidor, e os tipos struct, map e array abertos nos campos. *Falta no Prism:* Catálogos do Unity Catalog, DDL por SHOW CREATE TABLE e funções. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-Databricks).

#### Busca

- [ ] **Buscar coluna, rotina, índice e outros objetos pelo nome** (`nav-129`, **valor alto**, esforço M, leva 6, conferido). "Search > DB Metadata" acha qualquer tipo de objeto (coluna, procedure, índice, chave, gatilho) por parte do nome, nos bancos e esquemas marcados. *Falta no Prism:* Colunas, rotinas, sequências, índices e chaves no índice, com o tipo no resultado. [wiki](https://github.com/dbeaver/dbeaver/wiki/DB-Metadata-Search).
- [ ] **Buscar dentro do código e das descrições** (`nav-130`, **valor alto**, esforço M, PostgreSQL, Db2, Informix, MySQL, SQL Server, Oracle, leva 9, conferido). A busca de metadados tem as opções "Search in comments" e "Search in definitions", que procuram no texto de procedures, visões e gatilhos e nos comentários. Depende de `nav-038`, `nav-129`; [wiki](https://github.com/dbeaver/dbeaver/wiki/DB-Metadata-Search).
- [ ] **Buscar um texto nos dados de várias tabelas** (`nav-133`, **valor alto**, esforço G, leva 11, conferido). "Search > DB Full-Text" procura um valor em todas as colunas das tabelas escolhidas, com máximo de linhas por tabela, maiúsculas, só colunas indexadas, e números e LOBs opcionais; os achados abrem em grade por tabela. [wiki](https://github.com/dbeaver/dbeaver/wiki/DB-Full-Text-Search).
- [ ] **Buscar em bancos do servidor que ninguém abriu** (`nav-132`, valor médio, esforço M, Informix, PostgreSQL, SQL Server). Na busca marcam-se quaisquer bancos, esquemas ou conexões da árvore, abertos ou não, e o DBeaver os abre para procurar. *Falta no Prism:* Os bancos do servidor que não foram abertos, e a busca no servidor acima de 50 mil nomes. [wiki](https://github.com/dbeaver/dbeaver/wiki/DB-Metadata-Search).
- [ ] **Resultados da busca em aba, com histórico e fixar** (`nav-134`, valor médio, esforço M). A busca abre numa vista própria com os achados em árvore; as buscas anteriores ficam numa lista, e dá para fixar uma e rodar outra ao lado. Depende de `nav-129`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Search-Tool).
- [ ] **Opções da busca de metadados** (`nav-131`, valor baixo, esforço P). Escolhe-se casar pelo começo, conter ou LIKE, diferenciar maiúsculas, os tipos de objeto e o máximo de resultados. *Falta no Prism:* Filtro por tipo e curinga. Depende de `nav-129`; [wiki](https://github.com/dbeaver/dbeaver/wiki/DB-Metadata-Search).

#### Diagrama

- [ ] **Chaves estrangeiras lógicas (virtuais)** (`nav-142`, **valor alto**, esforço M, leva 9, conferido). Liga-se uma coluna a outra que não tem chave no banco, e a ligação passa a valer no diagrama, no clique que segue a chave e na lista de valores. Junta `data-216`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Custom-Diagrams).
- [ ] **Escolher o que cada caixa mostra** (`nav-143`, valor médio, esforço P). As opções do diagrama mostram todas as colunas, só as chaves, só a primária ou nenhuma, e ligam ícones, tipos, nulos, comentários, nome qualificado e ordem alfabética. *Falta no Prism:* Nenhuma coluna (só os nomes), mostrar a descrição e esconder os tipos. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Exportar o diagrama em SVG e outros formatos** (`nav-148`, valor médio, esforço P). "Save diagram as" grava PNG, GIF, BMP e GraphML; o SVG é das edições pagas. *Falta no Prism:* SVG, que dá para editar e ampliar, e GraphML para outras ferramentas. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Guardar a posição das tabelas no diagrama** (`nav-141`, valor médio, esforço M). As tabelas se arrastam no diagrama e "Keep layout" guarda a posição, que volta ao reabrir. *Falta no Prism:* Arrastar e lembrar a posição nos diagramas de esquema e de banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Editar o banco pelo diagrama** (`nav-151`, valor médio, esforço M, só nas edições pagas, PostgreSQL, Db2, Informix). Nas edições pagas, o "Edit mode" cria tabelas, colunas e chaves arrastando no diagrama do esquema, e gera o script. *Falta no Prism:* Entrar por "Construir a partir deste esquema" no diagrama da Área de trabalho, e os outros bancos. Depende de `nav-053`; junta `data-224`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Diagrama próprio com tabelas escolhidas, inclusive de conexões diferentes** (`nav-140`, valor médio, esforço G). "Create New ER Diagram" cria um diagrama gravado no projeto, para onde se arrastam as tabelas desejadas, de qualquer esquema ou conexão. *Falta no Prism:* Um diagrama só de leitura com tabelas escolhidas, em qualquer banco, gravado e aberto pela árvore. [wiki](https://github.com/dbeaver/dbeaver/wiki/Custom-Diagrams).
- [ ] **Visões e partições no diagrama** (`nav-144`, valor baixo, esforço P). Opções do diagrama incluem ou escondem visões e partições. Depende de `nav-042`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Notação IDEF1X ou pé de galinha** (`nav-146`, valor baixo, esforço P). A notação das ligações se escolhe entre IDEF1X e Crow's Foot; a Bachman é só das edições pagas. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Imprimir o diagrama** (`nav-149`, valor baixo, esforço P). Ctrl+P imprime o diagrama, em uma ou mais páginas. Depende de `nav-148`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Grade e encaixe ao mover as caixas** (`nav-150`, valor baixo, esforço P). O diagrama mostra uma grade e encaixa as caixas nela. Depende de `nav-141`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Notas e cores nas caixas do diagrama** (`nav-145`, valor baixo, esforço M). A paleta tem a nota de texto, e o menu da caixa muda a cor de fundo, da borda e do texto, a fonte e a ordem na frente ou atrás. Depende de `nav-140`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).
- [ ] **Linhas em ângulo reto** (`nav-147`, valor baixo, esforço M, só nas edições pagas). O roteamento ortogonal desvia as ligações das caixas, em vez da linha direta. [wiki](https://github.com/dbeaver/dbeaver/wiki/ER-Diagrams).

#### Comparação de estrutura

- [ ] **Comparar a estrutura de dois objetos ou esquemas** (`nav-152`, **valor alto**, esforço G, leva 11, conferido). Com dois ou mais objetos do mesmo tipo escolhidos, "Compare" lê as propriedades e os filhos e monta um relatório das diferenças na tela ou em HTML, entre conexões diferentes. [wiki](https://github.com/dbeaver/dbeaver/wiki/Simple-Structure-Compare).
- [ ] **Gerar o script que iguala dois esquemas** (`nav-153`, **valor alto**, esforço G, só nas edições pagas, PostgreSQL, Db2, Informix, leva 11, conferido). O Schema Compare compara dois esquemas, mostra o que se cria, muda e apaga, deixa marcar cada item e gera o script SQL, ou o aplica. *Falta no Prism:* Tomar como destino outro banco ou esquema, e não a leitura anterior do mesmo. Depende de `nav-152`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Schema-compare).
- [ ] **Abrir arquivos SQL como se fossem um banco** (`nav-155`, valor baixo, esforço M, só nas edições pagas, PostgreSQL, Db2, Informix). O driver DDL lê arquivos .sql e .ddl e mostra as tabelas deles na árvore e no diagrama, sem banco nenhum. *Falta no Prism:* Navegar como conexão, juntar vários arquivos de uma pasta e os outros bancos. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-DDL).
- [ ] **Changelog do Liquibase** (`nav-154`, valor baixo, esforço G, só nas edições pagas). A comparação paga também gera o resultado como changelog do Liquibase (XML, YAML ou JSON) e o aplica. Depende de `nav-153`; junta `sql-271`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Schema-compare).

#### Projetos e favoritos

- [ ] **Favoritos de tabelas e outros objetos** (`nav-156`, **valor alto**, esforço M, leva 6, conferido). "Add Bookmark" (Ctrl+Alt+Shift+D) põe a tabela, o esquema ou outro objeto numa pasta Bookmarks, com subpastas, e o duplo clique abre o objeto, conectando se for preciso. [wiki](https://github.com/dbeaver/dbeaver/wiki/Bookmarks).
- [ ] **Exportar o projeto inteiro** (`nav-160`, valor médio, esforço M). "Export > Project" grava num arquivo .dbp as conexões, os scripts, os diagramas e os favoritos, e a importação os devolve noutra máquina. *Falta no Prism:* Scripts, pastas de scripts, variáveis e modelos do Construir no mesmo arquivo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Projects).
- [ ] **Ligar um arquivo ou uma pasta do disco** (`nav-159`, valor médio, esforço G). "Link File" e "Link Folder" mostram no projeto um arquivo ou uma pasta do computador, por exemplo um repositório Git de scripts, sem copiar. Junta `sql-014`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Project-Explorer).
- [ ] **Vários projetos no mesmo programa** (`nav-157`, valor baixo, esforço G). Um projeto junta conexões, scripts, diagramas, favoritos e tarefas; dá para criar vários e trocar o ativo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Projects).
- [ ] **Projetos compartilhados com a equipe** (`nav-162`, valor baixo, esforço GG). Um projeto vai para o DataDam, a nuvem do DBeaver, e as conexões e os scripts dele ficam sincronizados entre as pessoas, com papéis de acesso. Depende de `nav-159`; junta `sql-267`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Shared-Projects).

#### Sessões e travas

- [ ] **Ver as sessões abertas no servidor** (`nav-163`, **valor alto**, esforço M, PostgreSQL, MySQL, MariaDB, Db2, SQL Server, Oracle, leva 11, conferido). "Session Manager" lista as sessões com usuário, máquina, programa, estado, tempo e o comando em execução, com filtro das ativas e das internas, e mostra o SQL inteiro da escolhida. [wiki](https://github.com/dbeaver/dbeaver/wiki/Session-Manager-Guide).
- [ ] **Ver quem está bloqueando quem** (`nav-166`, **valor alto**, esforço M, PostgreSQL, Oracle, Db2, MySQL, SQL Server, leva 11, conferido). "Lock Manager" mostra as sessões em espera e as que seguram a trava, com o objeto, o tempo e um gráfico da cadeia, e deixa encerrar a que bloqueia. Depende de `nav-163`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Lock-Manager).
- [ ] **Cancelar o comando ou encerrar a sessão** (`nav-164`, valor médio, esforço P, PostgreSQL, MySQL, MariaDB, Db2, SQL Server, Oracle). Na lista de sessões, os botões cancelam só o comando (KILL QUERY, pg_cancel_backend) ou derrubam a conexão (KILL, pg_terminate_backend, FORCE APPLICATION). Depende de `nav-163`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Session-Manager-Guide).
- [ ] **Atualizar a lista sozinha** (`nav-165`, valor médio, esforço P, PostgreSQL, MySQL, MariaDB, Db2, SQL Server, Oracle). Sessões, travas e painéis têm "Auto-refresh" com intervalo escolhido. Depende de `nav-163`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Session-Manager-Guide).

#### Painéis

- [ ] **Destacar o gráfico, exportar PNG e embutir página** (`nav-169`, valor baixo, esforço P). O gráfico abre em janela própria, grava PNG, e um painel pode mostrar uma página da web, como o Grafana. Depende de `nav-167`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Dashboards).
- [ ] **Gráficos próprios a partir de SQL** (`nav-168`, valor baixo, esforço M). "Create chart" define o gráfico com uma consulta, o intervalo, o tipo e as séries, e o catálogo de gráficos o guarda. Depende de `nav-167`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Dashboards).
- [ ] **Painel com gráficos prontos do servidor** (`nav-167`, valor baixo, esforço G, PostgreSQL, MySQL, Oracle, BigQuery). "Dashboard" (Ctrl+Alt+Shift+B) mostra gráficos que se atualizam sozinhos: sessões, transações por segundo e E/S no PostgreSQL; tráfego, consultas e InnoDB no MySQL. Depende de `nav-165`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Dashboards).

#### Segurança do banco

- [ ] **Permissões da tabela fora do PostgreSQL** (`nav-171`, valor médio, esforço M, Db2, MySQL, MariaDB, Oracle, Informix). Db2, Oracle e MySQL também mostram quem pode o quê em cada tabela, e o MySQL edita os privilégios por esquema e por tabela. *Falta no Prism:* Ler e mudar os privilégios no MySQL, no Db2, no Informix e no Oracle.
- [ ] **Permissões de outros objetos e por papel** (`nav-172`, valor médio, esforço M, PostgreSQL). No PostgreSQL a aba Permissions existe também para esquema, sequência, função e coluna, e o papel tem a visão inversa: tudo o que ele pode, em todos os objetos. *Falta no Prism:* Esquema (o USAGE que sempre falta), sequência, função, e a visão por papel. Depende de `nav-171`.
- [ ] **Trocar a senha do usuário do banco** (`nav-173`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, Oracle, SQL Server). "Change user password", no menu da conexão, pede a senha atual e a nova, executa o comando do banco e atualiza a conexão gravada. Junta `conn-013`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Change-current-user-password).
- [ ] **Avisar e trocar a senha expirada ao conectar** (`nav-174`, valor médio, esforço M, Db2, MySQL, Oracle). Quando o banco recusa a conexão porque a senha venceu, o DBeaver abre o diálogo de senha nova e conecta com ela. Depende de `nav-173`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Change-current-user-password).
- [ ] **Usuários, papéis e grupos do banco** (`nav-170`, valor baixo, esforço G, PostgreSQL, MySQL, MariaDB, Db2, Oracle, SQL Server). A árvore lista os usuários e papéis (PostgreSQL, MySQL, Oracle, Db2) e os logins (SQL Server), com os membros e as opções, e deixa criar, alterar, bloquear e excluir. Depende de `nav-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).

#### Manutenção por banco

- [ ] **Esvaziar a tabela pelo menu** (`nav-175`, valor médio, esforço P, PostgreSQL, Db2, MySQL, MariaDB, Oracle, Informix). "Tools > Truncate" numa ou várias tabelas mostra o TRUNCATE com as opções do banco (cascata, reiniciar identidade, só a tabela, REUSE STORAGE) e o executa. Depende de `nav-067`.
- [ ] **PostgreSQL: VACUUM e ANALYZE** (`nav-176`, valor médio, esforço P, PostgreSQL). Ferramentas da tabela e do banco rodam VACUUM (FULL, FREEZE, ANALYZE, pular travadas) e ANALYZE, e mostram a saída e o andamento. Depende de `nav-182`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-PostgreSQL).
- [ ] **Atualizar visão materializada** (`nav-177`, valor médio, esforço P, PostgreSQL, Oracle, Db2). "Refresh Materialized View" roda o comando com ou sem CONCURRENTLY (PostgreSQL) ou pelo método escolhido (Oracle). Depende de `nav-075`.
- [ ] **Ligar e desligar gatilhos** (`nav-178`, valor médio, esforço P, PostgreSQL, Oracle, SQL Server, Informix). "Enable trigger" e "Disable trigger" valem para um ou vários gatilhos, por exemplo durante uma carga. Depende de `nav-041`.
- [ ] **Db2: RUNSTATS, REORG e REORGCHK** (`nav-180`, valor médio, esforço P, Db2). Ferramentas da tabela rodam RUNSTATS com as opções de colunas e índices, REORG da tabela e dos índices, e REORG CHECK com a recomendação. Depende de `nav-182`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).
- [ ] **Db2: explicar um código de erro** (`nav-181`, valor médio, esforço P, Db2). "Retrieve SQL Error Message" recebe um SQLCODE e devolve a mensagem completa do servidor, com a explicação.
- [ ] **Menu Ferramentas da tabela e do banco** (`nav-182`, valor médio, esforço M, PostgreSQL, Db2, MySQL, Oracle, SQL Server). O menu "Tools" do objeto junta as ferramentas do banco, abre um diálogo com as opções e a prévia do SQL, roda em vários objetos e mostra o andamento; dá para guardar como tarefa. Depende de `nav-012`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-Navigator).
- [ ] **MySQL: CHECK, ANALYZE, OPTIMIZE e REPAIR** (`nav-179`, valor baixo, esforço P, MySQL, MariaDB). Ferramentas da tabela rodam os quatro comandos com as opções de cada um e mostram o resultado por tabela. Depende de `nav-182`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-MySQL).
- [ ] **SQL Server: reconstruir índices** (`nav-184`, valor baixo, esforço P, SQL Server). "Rebuild indexes" roda ALTER INDEX REBUILD nos índices da tabela. Depende de `nav-182`.
- [ ] **SQLite: carregar extensões** (`nav-186`, valor baixo, esforço P, só nas edições pagas, SQLite). Nas edições pagas a conexão tem a aba Extensions com os arquivos a carregar; na Community se usa load_extension no comando inicial. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-SQLite).
- [ ] **Oracle: estatísticas, validação e compilação** (`nav-183`, valor baixo, esforço M, Oracle). Ferramentas do Oracle coletam estatísticas de tabela e de índice, validam a estrutura e compilam procedure, package, visão e tipo, com os erros na linha. Depende de `nav-062`, `nav-182`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Oracle).
- [ ] **SQLite: abrir banco remoto e sincronizar** (`nav-185`, valor baixo, esforço M, SQLite). Um arquivo SQLite num servidor SSH é copiado para a máquina, e "Synchronize" manda as mudanças de volta ou traz as do servidor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-SQLite).
- [ ] **Conectar ao Cloud SQL do Google sem abrir rede** (`nav-187`, valor baixo, esforço G, só nas edições pagas, MySQL, PostgreSQL). Os drivers "on Google Cloud" de MySQL e PostgreSQL entram com a conta do Google e a instância, sem IP nem senha do banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-MySQL-on-Google-Cloud).

### Conexão, drivers e o aplicativo

#### Conexão

- [ ] **Propriedades do driver por conexão** (`conn-002`, **valor alto**, esforço M, leva 8, conferido). Aba "Driver properties" da conexão: lista as propriedades que o driver aceita, com valor padrão e descrição, e deixa acrescentar outras (por exemplo currentSchema no Db2, DELIMIDENT no Informix, options no PostgreSQL). [wiki](https://github.com/dbeaver/dbeaver/wiki/Edit-Connection).
- [ ] **Criar conexão pela URL** (`conn-001`, valor médio, esforço P). "New Connection from JDBC URL" cria a conexão a partir de uma URL colada, e o formulário de cada banco tem "Connect by: Host / URL". A URL preenche host, porta e banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Create-Connection).
- [ ] **Descrição da conexão** (`conn-003`, valor médio, esforço P). Campo "Description" no cadastro da conexão, que pode aparecer ao lado do nome na árvore (Preferences › Navigator › Show object description). [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Sources-Json-Reference).
- [ ] **Testar conexão com versão do servidor e do driver** (`conn-005`, valor médio, esforço P). "Test Connection…" mostra a versão do servidor, a versão do driver e o tempo de resposta, com o texto pronto para copiar. *Falta no Prism:* Dizer no teste a versão do servidor, a do driver e o tempo que levou; a sessão já sabe a versão do servidor (src/api/Prism.Application/DatabaseSessions/Models/Dtos/DatabaseSessionDto.cs:12). [wiki](https://github.com/dbeaver/dbeaver/wiki/Create-Connection).
- [ ] **Perguntar para reconectar depois de editar** (`conn-006`, valor médio, esforço P). Ao salvar a edição de uma conexão ativa, o DBeaver pergunta se reconecta para valer a mudança. Depende de `conn-007`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Edit-Connection).
- [ ] **Reconectar num comando só** (`conn-007`, valor médio, esforço P). "Invalidate/Reconnect" no menu da conexão, na barra e no menu Database: derruba e reabre todas as sessões da conexão. *Falta no Prism:* Um "Reconectar" no menu, na barra e no aviso de "Não respondeu", que reabre a sessão da árvore e a das abas sem perder o texto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Invalidate-and-Reconnect-to-Database).
- [ ] **Reconectar depois que o computador dorme** (`conn-009`, valor médio, esforço P). Preferences › Connections › "Close connection on sleep": ao acordar a máquina, as conexões são refeitas para não ficarem presas numa rede morta. Depende de `conn-007`.
- [ ] **Desconectar todas, as outras ou as de uma pasta** (`conn-010`, valor médio, esforço P). Menu Database › Disconnect All e Disconnect Others, e "Disconnect" no menu da pasta e do projeto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Disconnect-from-Database).
- [ ] **Recuperar sozinho uma conexão que caiu** (`conn-008`, valor médio, esforço M). Preferences › Connections › Errors and timeouts: "Recover on connection errors" tenta reconectar e repetir quando o erro é de conexão, com o número de tentativas. *Falta no Prism:* Reabrir também a sessão da árvore, repetir a leitura que falhou por queda de rede e deixar escolher quantas tentativas. A especificação decidiu que nada reconecta sozinho (RN-SESSAO-004): precisa da decisão do dono. Depende de `conn-007`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Agir sobre várias conexões de uma vez** (`conn-011`, valor médio, esforço M). Com várias conexões escolhidas na árvore dá para conectar, desconectar, excluir, mover para uma pasta e trocar o driver de todas ("Change Connection(s) Driver"). [wiki](https://github.com/dbeaver/dbeaver/wiki/Manage-Connections).
- [ ] **Conexões entregues por arquivo de configuração** (`conn-014`, valor médio, esforço M). O administrador põe um data-sources*.json na instalação ou no workspace e as conexões, pastas e tipos aparecem prontos para cada usuário, sem senha. *Falta no Prism:* Ler sozinho um arquivo de conexões da instalação ou de uma pasta compartilhada, sem importação manual, e avisar quando ele muda. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Connections).
- [ ] **Preferências próprias por conexão** (`conn-019`, valor médio, esforço M). O diálogo da conexão tem as páginas SQL Editor, Data Editor, Metadata, Errors and Timeouts e Transactions, que trocam a preferência geral só naquela conexão. *Falta no Prism:* Linhas por página, modo de transação, isolamento, autocompletar com esquema e formatação por conexão, com "usar o padrão do Prism". Depende de `conn-024`; junta `sql-146`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Nome da conexão gerado por modelo** (`conn-004`, valor baixo, esforço P). O nome da conexão pode sair de um modelo com variáveis (${host}, ${port}, ${database}, ${user}, ${connection.type}, ${driver_name}…), com padrão geral em Preferences › Connections › Default connection name pattern. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Comandos do sistema antes e depois de conectar** (`conn-015`, valor baixo, esforço M). Connection settings › Shell Commands: um programa antes de conectar, depois, antes de desconectar e depois, com espera, pausa e fim junto da conexão. Junta `sql-273`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Working-with-Shell-Commands-in-DBeaver).
- [ ] **Variáveis nos campos da conexão** (`conn-016`, valor baixo, esforço M). Host, usuário, URL, senha, SSH e caminhos aceitam ${variavel} do ambiente, do sistema e de um arquivo passado com -vars. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Variables).

#### Ambiente e tipo de conexão

- [ ] **Cor do ambiente na aba e no editor** (`conn-022`, **valor alto**, esforço P, leva 4, conferido). A cor do tipo de conexão pinta a aba do editor e o fundo do editor SQL, para se ver de longe em qual ambiente se está. *Falta no Prism:* A cor no sublinhado da aba ativa e no editor SQL. [wiki](https://github.com/dbeaver/dbeaver/wiki/Connection-Types).
- [ ] **Comportamento que vem do tipo de conexão** (`conn-021`, **valor alto**, esforço M, leva 4, conferido). Preferences › Connections › Connection Types: cada tipo (Development, Test, Production ou um criado pela pessoa) define cor, auto-commit, confirmar SQL, confirmar mudança de dados, smart commit, fim da transação ociosa e fechamento da conexão ociosa, e toda conexão do tipo herda. *Falta no Prism:* O ambiente levar as proteções, o modo de transação e os tempos: marcar "Produção" já ligaria Commit manual e confirmação. Depende de `conn-024`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Connection-Types).

#### Início da sessão

- [ ] **Modo de transação e isolamento por conexão** (`conn-024`, **valor alto**, esforço P, leva 4, conferido). Connection settings › Initialization: auto-commit ligado ou não e o nível de isolamento de cada conexão. *Falta no Prism:* Escolher o modo e o nível na própria conexão (ou na pasta e no ambiente), vencendo o padrão geral. Junta `sql-191`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Connection-Initialization-Settings).
- [ ] **Comandos de inicialização da sessão** (`conn-023`, **valor alto**, esforço M, leva 8, conferido). Connection settings › Initialization › Bootstrap queries: comandos que rodam a cada conexão aberta, com "Ignore errors". [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Connection-Initialization-Settings).
- [ ] **Esquema padrão da conexão** (`conn-025`, **valor alto**, esforço M, PostgreSQL, Db2, Oracle, SQL Server, leva 5, conferido). Connection settings › Initialization: "Default database" e "Default schema" ativos assim que conecta. *Falta no Prism:* Um campo de esquema na conexão, aplicado ao abrir cada sessão e respeitado pelo autocompletar e pela árvore. Depende de `conn-023`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Connection-Initialization-Settings).
- [ ] **Nome do programa na sessão do banco** (`conn-030`, valor médio, esforço P, PostgreSQL, Db2, SQL Server, Oracle, MySQL). O DBeaver se identifica no servidor ("DBeaver 26 - SQLEditor <script>") e deixa trocar ou desligar o nome em Preferences › Connections › Client Identification. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Fechar a conexão ociosa** (`conn-027`, valor médio, esforço M). Fecha sozinho a conexão depois de um tempo sem uso, por conexão ou pelo tipo dela ("Close idle connections after"). Junta `sql-194`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Connection-Initialization-Settings).
- [ ] **Encerrar a transação esquecida** (`conn-028`, valor médio, esforço M). "End idle transactions after": no modo manual, desfaz a transação parada há tantos segundos, por conexão ou tipo. Depende de `conn-024`; junta `sql-193`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Connection-Types).

#### Rede

- [ ] **Servidores de salto no SSH** (`conn-033`, **valor alto**, esforço M, todos em rede, leva 8, conferido). Grupo "Jump servers" na aba SSH: um ou mais servidores intermediários, cada um com o seu login, antes do servidor do túnel. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **Proxy do próprio aplicativo** (`conn-044`, **valor alto**, esforço M, leva 8, conferido). Preferences › General › Network Connections: direto, manual (HTTP, HTTPS e SOCKS, com usuário e exceções) ou o do sistema, usado em atualizações e downloads; o download de drivers tem ainda o seu próprio proxy. *Falta no Prism:* Uma tela para informar o proxy com usuário e senha, usada no download de drivers, na consulta de versão da API e nos plugins, e um teste. [wiki](https://github.com/dbeaver/dbeaver/wiki/Proxy-configuration).
- [ ] **Perfis de rede reutilizáveis** (`conn-045`, **valor alto**, esforço M, todos em rede, leva 8, conferido). Preferences › Connections › Network Profiles: um perfil guarda SSH, proxy e SSL, e as conexões só escolhem o perfil; mudar o perfil vale para todas. Há perfis globais e do projeto. [wiki](https://github.com/dbeaver/dbeaver/wiki/Network-profiles).
- [ ] **Testar só o túnel** (`conn-034`, valor médio, esforço P, todos em rede). Botão "Test tunnel configuration" na aba SSH, que diz se o login no servidor SSH funciona e a versão dele, sem tocar no banco. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **Procurar o arquivo da chave e dos certificados** (`conn-037`, valor médio, esforço P, todos em rede). Os campos de chave privada, certificado do servidor, do cliente e chave têm um botão que abre o seletor de arquivo. *Falta no Prism:* O "Procurar…" nos quatro caminhos: chave SSH, certificado da autoridade, certificado do cliente e chave do cliente. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **MySQL sem SSL: aceitar a chave pública do servidor** (`conn-041`, valor médio, esforço P, MySQL). "Allow public key retrieval", nas opções avançadas da aba SSL do MySQL, deixa o login caching_sha2_password funcionar quando a conexão não usa TLS.
- [ ] **Entrar no SSH pelo agente de chaves** (`conn-032`, valor médio, esforço M, todos em rede). Authentication method "Agent" no SSH: usa as chaves já carregadas no ssh-agent ou no Pageant, sem caminho nem frase secreta. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **Um túnel para várias conexões** (`conn-035`, valor médio, esforço M, todos em rede). "Share tunnel": conexões com o mesmo servidor SSH usam uma sessão só, em vez de um login por conexão. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **Certificado e chave guardados na conexão** (`conn-038`, valor médio, esforço M, PostgreSQL, MySQL, MariaDB, Db2, Informix). O conteúdo do certificado, da chave e do keystore pode ficar dentro da conexão (ssl.ca.cert.value e afins), sem depender de arquivo no disco. [wiki](https://github.com/dbeaver/dbeaver/wiki/Network-Handlers-Reference).
- [ ] **SSL no Oracle e no Firebird** (`conn-040`, valor médio, esforço M, Oracle, Firebird, conferido). Oracle conecta por TCPS com certificado ou wallet, na aba SSL e nas propriedades do driver. [wiki](https://github.com/dbeaver/dbeaver/wiki/SSL-Configuration-Oracle).
- [ ] **Ver os túneis abertos** (`conn-036`, valor baixo, esforço P, todos em rede). Janela "SSH tunnel explorer": destino, quem usa e as portas encaminhadas de cada túnel ativo. Depende de `conn-035`; [wiki](https://github.com/dbeaver/dbeaver/wiki/SSH-Configuration).
- [ ] **Ajustes finos do SSL** (`conn-042`, valor baixo, esforço P, MySQL, MariaDB, PostgreSQL, SQL Server, ClickHouse). Nome esperado no certificado, conjunto de cifras, forçar TLS 1.2, aceitar autoassinado e "SSL factory", conforme o banco. Depende de `conn-002`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Network-Handlers-Reference).
- [ ] **Preferir IPv4 ou IPv6** (`conn-047`, valor baixo, esforço P, todos em rede). Preferences › Connections › Network › Expert Settings: pilha de IP e endereços preferidos, e registro da negociação SSL no log.
- [ ] **Túnel pelo Kubernetes e pelo AWS SSM** (`conn-046`, valor baixo, esforço M, só nas edições pagas, todos em rede). Abas Kubernetes (contexto, namespace, pod ou serviço e porta) e AWS SSM (instância e região) encaminham a porta sem SSH. [wiki](https://github.com/dbeaver/dbeaver/wiki/Kubernetes-configuration).

#### Autenticação

- [ ] **Um login para várias conexões** (`conn-057`, **valor alto**, esforço M, só nas edições pagas, todos em rede, leva 8, conferido). Autenticação "DBeaver Profile": o usuário e a senha ficam num perfil com nome, e várias conexões o usam; trocar a senha no perfil vale para todas. [wiki](https://github.com/dbeaver/dbeaver/wiki/Authentication-DBeaver-profile).
- [ ] **Não guardar a senha e perguntar ao conectar** (`conn-049`, valor médio, esforço P, todos em rede). "Save credentials locally" é opcional: desmarcado, o DBeaver pede usuário e senha a cada conexão. *Falta no Prism:* A mesma caixa para a senha do banco, com a pergunta ao conectar. Hoje a conexão sem senha abre o "Editar conexão" (src/client/src/app/workbench/_lib/credentials-missing.ts:14). [wiki](https://github.com/dbeaver/dbeaver/wiki/Authentication-Database-Native).
- [ ] **SQL Server com a conta do Windows** (`conn-052`, valor médio, esforço P, SQL Server). Authentication "Windows Authentication" e "NTLM" no SQL Server: entra com o usuário da máquina ou com domínio, usuário e senha. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-Microsoft-SQL-Server).
- [ ] **Senha vinda de um comando** (`conn-050`, valor médio, esforço M, todos em rede). Authentication "Password from shell command": roda um comando (cofre de senhas, 1Password, aws…) e usa a saída como senha, com tempo limite de 60 s. Vem desligado e se liga em Preferences › Connections. Depende de `conn-049`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Password-from-Shell-Command).
- [ ] **Escolher o tipo de autenticação** (`conn-053`, valor médio, esforço M, todos em rede). O campo "Authentication" do cadastro troca os campos conforme o tipo (nativa, PgPass, Windows, comando, nuvem…). [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-authentication-models).
- [ ] **Oracle por TNS, SID, papel e conta do sistema** (`conn-055`, valor médio, esforço M, Oracle). Oracle conecta por Basic (Service name ou SID), TNS (tnsnames.ora e apelido) ou Custom; papel Normal, SYSDBA ou SYSOPER; e autenticação do sistema ou wallet. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Connecting-to-Oracle-databases).
- [ ] **PgPass do PostgreSQL** (`conn-051`, valor baixo, esforço P, PostgreSQL). Authentication "PostgreSQL PgPass": lê a senha do ~/.pgpass (ou %APPDATA%\postgresql\pgpass.conf), com "Override host" para túnel. Depende de `conn-049`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Authentication-PostgreSQL-Pgpass).
- [ ] **SQL Server e Azure SQL com o Microsoft Entra ID** (`conn-054`, valor baixo, esforço M, SQL Server, Azure SQL). SQL Server com "Active Directory - Password", "MSI", "MFA" e "Integrated"; no PRO, Entra ID também em PostgreSQL, MySQL, Db2 e outros. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Authentication-Microsoft-Entra-ID).
- [ ] **Kerberos e SSPI** (`conn-056`, valor baixo, esforço G, só nas edições pagas, PostgreSQL, Db2, MySQL, Oracle, SQL Server). Kerberos com principal, senha ou keytab (Db2, PostgreSQL, MySQL, Oracle, SQL Server, Hive e outros) e SSPI no PostgreSQL. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Kerberos-Authentication).
- [ ] **Autenticações por provedor** (`conn-058`, valor baixo, esforço GG, só nas edições pagas, bancos em nuvem). Um tipo por serviço: AWS IAM e SSO, Google Cloud IAM e SSO, Databricks (OAuth e token), Snowflake (senha, chave, SSO), ClickHouse Cloud SSO e OpenID, MotherDuck e LibSQL por token, Cloudflare D1, Salesforce, Google Sheets, MongoDB, LDAP (Teradata, Trino), MySQL em duas etapas. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/AWS-Credentials).

#### Segurança e segredos

- [ ] **Entrar com o cofre de senhas do sistema** (`conn-060`, **valor alto**, esforço M, leva 8, conferido). "Integrated security": a chave do armazenamento fica no Credential Manager do Windows, no Keychain do macOS ou no cofre do Linux, e o DBeaver abre sem pedir senha. [wiki](https://github.com/dbeaver/dbeaver/wiki/Integrated-Security).
- [ ] **Restrições separadas por tipo de ação** (`conn-065`, valor médio, esforço M). Edit connection › Edit permissions: além do somente leitura, barra em separado editar dados, editar estrutura, executar script e importar dados. *Falta no Prism:* Barrar só a mudança de estrutura, só a edição na grade ou só a importação, com herança da pasta. [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-security-restrictions-for-database-connection).
- [ ] **Dica da senha mestra** (`conn-061`, valor baixo, esforço P, só nas edições pagas). Ao criar a senha mestra dá para gravar uma dica e perguntas de recuperação, que ajudam a recuperar a senha esquecida. [wiki](https://github.com/dbeaver/dbeaver/wiki/Managing-Master-Password).
- [ ] **Ligar e desligar o somente leitura pela barra** (`conn-066`, valor baixo, esforço P). Botão "Read-only" na barra de ferramentas troca o modo da conexão ativa. *Falta no Prism:* Um atalho no menu da conexão ou no cadeado para abrir direto essa troca. [wiki](https://github.com/dbeaver/dbeaver/wiki/Application-Window-Overview).
- [ ] **Travar a configuração de uma conexão** (`conn-067`, valor baixo, esforço P). O administrador põe lockPassword na conexão do data-sources.json, e editar pede essa senha. Depende de `conn-014`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Connections).
- [ ] **Autoridades certificadoras da empresa** (`conn-063`, valor baixo, esforço M, todos em rede). Lê certificados de {DBeaverData}/secure/custom-certs sozinho e pode usar o repositório do Windows ("Use Windows trust store"); no PRO, escolhe o repositório (Java, Windows, Keychain ou arquivo). *Falta no Prism:* Uma pasta ou lista de certificados que vale para todas as conexões e downloads, útil onde o Db2 e o Informix não leem o repositório do sistema. [wiki](https://github.com/dbeaver/dbeaver/wiki/Import-SSL-Certificates).
- [ ] **Restrições definidas pelo administrador** (`conn-068`, valor baixo, esforço M). Pelo dbeaver.ini ou pelo registro do Windows, desliga exportar, importar, copiar e editar dados, executar SQL, instalar extensões, atualizar e guardar senha. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Preference-Restrictions).
- [ ] **Segredos em provedores externos** (`conn-062`, valor baixo, esforço G, só nas edições pagas, todos em rede). Secret Providers: a senha da conexão vem do AWS Secrets Manager, SSM Parameter Store, Azure Key Vault, HashiCorp Vault, CyberArk ou Google Secret Manager. Depende de `conn-053`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Secret-Providers).

#### Drivers

- [ ] **Instalar driver de um arquivo, sem internet** (`conn-071`, **valor alto**, esforço M, leva 8, conferido). Driver Manager › Libraries: Add File e Add Folder, e a pasta local de drivers em Preferences › Drivers, para máquina sem acesso à internet. [wiki](https://github.com/dbeaver/dbeaver/wiki/Driver-Manager).
- [ ] **Origem dos drivers configurável** (`conn-072`, valor médio, esforço P). Preferences › Drivers › Maven: repositórios próprios, com ordem, usuário e senha, para o espelho da empresa. Depende de `conn-044`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Driver-Manager).
- [ ] **Escolher a versão do driver** (`conn-070`, valor médio, esforço M). Driver Manager › Libraries: lista as versões do artefato, deixa trocar e avisa quando há uma nova ("Check for new driver versions"). [wiki](https://github.com/dbeaver/dbeaver/wiki/Driver-Manager).
- [ ] **Conectar por ODBC** (`conn-074`, valor médio, esforço M, só nas edições pagas, qualquer banco com driver ODBC). Conexão ODBC por um DSN do sistema ou manual (driver e propriedades), e a troca de uma conexão existente para o driver ODBC; no Community, o driver ODBC legado. Depende de `conn-002`; [wiki](https://github.com/dbeaver/dbeaver/wiki/ODBC-JDBC-Driver).
- [ ] **Cadastrar um driver próprio ou genérico** (`conn-073`, valor médio, esforço GG, qualquer banco com driver .NET ou ODBC). Driver Manager › New: nome, tipo (Generic ou de um banco), classe, modelo de URL, porta, bibliotecas (arquivo, pasta ou Maven), propriedades padrão e consulta de verificação. É como se conecta em qualquer banco com JDBC; há também a loja CData. Depende de `conn-002`, `conn-071`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Driver-Manager).
- [ ] **Registro detalhado do driver** (`conn-075`, valor baixo, esforço P). "Trace" do Db2 (pasta, arquivo, quais chamadas gravar) na conexão, e o rastreamento JDBC para mandar ao suporte. Depende de `conn-108`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-IBM-Db2).

#### Bancos

- [ ] **DuckDB como banco de arquivo** (`conn-077`, valor médio, esforço P, DuckDB). DuckDB pede só o caminho do arquivo (ou :memory:), com "Browse" e "Create". *Falta no Prism:* O formulário de arquivo no DuckDB, em vez de host, porta, usuário e senha obrigatórios, com o "Procurar…" e o banco em memória. Depende de `conn-078`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Conferir os bancos do catálogo que talvez não abram** (`conn-078`, valor médio, esforço M, ClickHouse, BigQuery, Databricks, DuckDB, SQL Server, Oracle, Firebird, conferido). ClickHouse, BigQuery, Databricks, DuckDB, Oracle, SQL Server e Firebird têm driver próprio, com o login de cada um. *Falta no Prism:* Provar cada um contra um servidor de verdade, baixar as dependências e usar o driver que o catálogo instala, com o login próprio (conta de serviço no BigQuery, token no Databricks). Lido no código, não executado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-BigQuery).
- [ ] **Arquivos como banco (CSV, XLSX, JSON, XML, Parquet)** (`conn-086`, valor médio, esforço M, só nas edições pagas, arquivos). Uma pasta de CSV, XLSX, JSON, XML ou Parquet vira um banco: cada arquivo é uma tabela, com SQL completo e JOIN entre arquivos. No Community, só o CSV básico e o DBF. Depende de `conn-077`; junta `sql-260`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Database-driver-CSV).
- [ ] **Família do PostgreSQL** (`conn-079`, valor médio, esforço G, PostgreSQL e derivados). Drivers próprios, com catálogo ajustado, para Greenplum, Cloudberry, Greengage, TimescaleDB, EDB, CockroachDB, YugabyteDB, Redshift, CrateDB, Materialize, RisingWave, Yellowbrick, Google Cloud SQL, Babelfish, Kingbase, GaussDB; no PRO, AlloyDB, Aurora DSQL e Fujitsu. *Falta no Prism:* Reconhecer o fornecedor, desviar das consultas de catálogo que ele não tem e mostrar o que é dele (hypertables, distribuição, partições). [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Db2 for z/OS e Db2 for i** (`conn-080`, valor médio, esforço G, Db2 z/OS, Db2 for i). Drivers "Db2 for z/OS" e "Db2 for IBM i", com o catálogo de cada plataforma (SYSIBM e QSYS2). [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Consulta que junta bancos diferentes** (`conn-087`, valor médio, esforço GG, só nas edições pagas). "Multi Source Database": escolhe esquemas e tabelas de várias conexões e consulta tudo num SELECT só (Apache Calcite), somente leitura. Depende de `conn-077`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Multi-Source-Database-Driver).
- [ ] **Família do MySQL** (`conn-081`, valor baixo, esforço M, MySQL e derivados). Drivers para TiDB, TiDB Cloud Lake, Apache Doris, StarRocks, OceanBase, PolarDB-X, NDB Cluster, MySQL 5 legado; no PRO, SingleStore, Aurora e VeloDB. *Falta no Prism:* Reconhecer o fornecedor e ajustar catálogo, plano de execução e edição na grade. [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Bancos que faltam: embutidos e locais** (`conn-083`, valor baixo, esforço G, H2, HSQLDB, Derby, Access, MotherDuck). H2, H2GIS, HSQLDB, Apache Derby, Firebird Embedded, MotherDuck, MS Access (UCanAccess) e SQLite cifrado (PRO), por arquivo ou servidor. Depende de `conn-074`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Bancos que faltam: relacionais e analíticos** (`conn-082`, valor baixo, esforço GG, outros). Community: Snowflake, Teradata, Vertica, Trino, Presto, SAP HANA, SAP ASE (Sybase), MaxDB, Exasol, Netezza, Athena, Google Spanner, Cloudflare D1, LibSQL, Dremio, Denodo, MonetDB, CUBRID, Altibase, Dameng, Databend, GBase 8s, YashanDB, Mimer, Ingres, InterSystems IRIS e Caché, OpenEdge, Pervasive, NuoDB, Ocient, OmniSci, SQream, Teiid, Virtuoso, Calcite, Drill, Hive, Impala, Kylin, Kyuubi, Phoenix, Spark, Ignite, Jennifer, GizmoSQL, Timeplus, Salesforce. PRO: Microsoft Fabric, NetSuite, Raima. Depende de `conn-073`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Community-Edition).
- [ ] **Bancos que faltam: NoSQL, documentos e busca** (`conn-084`, valor baixo, esforço GG, só nas edições pagas, NoSQL). PRO, com editor próprio: MongoDB, Redis, Cassandra, Couchbase, CouchDB, DynamoDB, DocumentDB, Keyspaces, Cosmos DB, Firestore, Bigtable, Neo4j, Neptune, etcd, ScyllaDB, Valkey, LDAP, Kafka. Community, pelo driver genérico: MongoDB, Redis, Cassandra, Couchbase, Neo4j, OrientDB, Elasticsearch, OpenSearch, Open Distro, Solr, Manticore. [wiki](https://github.com/dbeaver/dbeaver/wiki/MongoDB).
- [ ] **Bancos que faltam: séries temporais** (`conn-085`, valor baixo, esforço GG, séries temporais). Community: IoTDB, TimechoDB, TDengine, DolphinDB, GreptimeDB, Machbase. PRO: InfluxDB 1, 2 e 3 e Amazon Timestream com editor. Depende de `conn-073`; [wiki](https://github.com/dbeaver/dbeaver/wiki/InfluxDB).

#### Nuvem

- [ ] **Navegar pelos bancos da nuvem** (`conn-088`, valor baixo, esforço GG, só nas edições pagas, bancos gerenciados). Cloud Explorer: entra na conta da AWS, do Google Cloud ou do Azure, lista os bancos por região e projeto, e arrasta para a árvore já configurados. Depende de `conn-058`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Cloud-Explorer).

#### Configurações

- [ ] **Exportar e importar as preferências** (`conn-089`, valor médio, esforço P). File › Export/Import › General › Preferences grava as preferências num arquivo .epf e as aplica em outra máquina. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Voltar as configurações ao padrão** (`conn-090`, valor baixo, esforço P). "Restore Defaults" em cada página de preferências e Help › Reset Settings…, que limpa layout, tema e preferências e reinicia. *Falta no Prism:* "Restaurar padrão" nas demais seções (editor, resultados, transações, aparência) e um geral. [wiki](https://github.com/dbeaver/dbeaver/wiki/Reset-UI-settings).
- [ ] **Procurar dentro das configurações** (`conn-091`, valor baixo, esforço P). A janela Preferences tem o campo de filtro da plataforma Eclipse, e as páginas do DBeaver declaram palavras-chave para ele. [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Escolher quais confirmações aparecem** (`conn-092`, valor baixo, esforço P). Preferences › User Interface › Confirmations lista todas as perguntas (sair, fechar consulta em execução, salvar script, fechar abas de resultado, comando perigoso…), e cada diálogo tem "não perguntar de novo". *Falta no Prism:* Uma lista das demais perguntas do app com liga e desliga, e o "não perguntar de novo" nas que não envolvem perda de dados. [wiki](https://github.com/dbeaver/dbeaver/wiki/Configure-Confirmations).
- [ ] **Assistente da primeira abertura** (`conn-093`, valor baixo, esforço P). Product Configuration: na primeira vez, escolhe idioma, tema, quanto a árvore mostra e os recursos opcionais; volta em Help › Product Configuration. *Falta no Prism:* Oferecer idioma, tema e os drivers a baixar antes da primeira conexão. [wiki](https://github.com/dbeaver/dbeaver/wiki/Product-Configuration).

#### Atalhos e acessibilidade

- [ ] **Lista completa dos atalhos** (`conn-095`, valor médio, esforço P). Ctrl+Shift+L (Show Key Assist) abre a lista dos atalhos do momento, e a página Keys mostra todos. *Falta no Prism:* Uma janela com todos, por área, com busca, aberta por atalho em qualquer tela. Junta `sql-276`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Achar qualquer comando pelo nome** (`conn-096`, valor médio, esforço M). Ctrl+3 (Find Actions) procura e executa qualquer comando, view, editor ou preferência. *Falta no Prism:* Pôr no Ctrl+R as ações do app: exportar, importar, trocar tema, abrir cada seção das configurações, desconectar, commit e rollback. Depende de `conn-095`; junta `sql-277`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Trocar os atalhos de teclado** (`conn-094`, valor médio, esforço G). Preferences › User Interface › Keys: lista todos os comandos, troca a combinação e aceita esquemas prontos. Depende de `conn-095`; junta `sql-275`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Uso com leitor de tela** (`conn-097`, valor baixo, esforço M). Preferences › User Interface › Accessibility escolhe o leitor (NVDA, JAWS, Narrator) e quanto da célula ele lê. *Falta no Prism:* Conferir com NVDA e Narrator de verdade e escolher o que a grade fala (coluna, posição, valor). Não achei preferência nem teste com leitor. [wiki](https://github.com/dbeaver/dbeaver/wiki/Accessibility-Guide).

#### Temas e idioma

- [ ] **Alto contraste do sistema** (`conn-099`, valor baixo, esforço P). O DBeaver acompanha o modo de alto contraste do Windows e as cores escolhidas pela pessoa. [wiki](https://github.com/dbeaver/dbeaver/wiki/User-Interface-Themes).
- [ ] **Cores e fontes por elemento** (`conn-100`, valor baixo, esforço P). Preferences › User Interface › Appearance › Colors and Fonts: troca a cor da sintaxe SQL, da grade, dos tipos de conexão e a fonte de cada área (editor, grade, árvore). *Falta no Prism:* Fonte própria da grade e do navegador, e trocar as cores da sintaxe SQL. [wiki](https://github.com/dbeaver/dbeaver/wiki/User-Interface-Themes).
- [ ] **Mais idiomas** (`conn-101`, valor baixo, esforço M). Quinze idiomas na interface, trocados em Preferences › User Interface › Language. *Falta no Prism:* Os demais idiomas (alemão, francês, italiano, chinês, japonês, coreano, russo, ucraniano, polonês, turco…). [wiki](https://github.com/dbeaver/dbeaver/wiki/UI-Language).

#### Tarefas e agendamento

- [ ] **Aviso do sistema quando o comando demorado termina** (`conn-107`, **valor alto**, esforço P, leva 1, conferido). Preferences › User Interface › Notifications: aviso do sistema, com som se a pessoa quiser, ao fim de uma operação que passou do tempo escolhido, e avisos por tipo de evento. Junta `sql-064`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Tarefas salvas** (`conn-102`, **valor alto**, esforço G, leva 10, conferido). Database › Tasks: salva uma exportação, importação ou execução de script com nome, roda com um clique, edita, copia, agrupa em pastas e tem tempo máximo. O painel Database Tasks lista todas. Junta `data-164`, `data-194`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Task-Management).
- [ ] **Agendar tarefas** (`conn-104`, valor médio, esforço GG, só nas edições pagas). Agenda uma tarefa (uma vez, de hora em hora, por dia, semana, mês ou expressão cron) no agendador do sistema, e ela roda com o DBeaver fechado. Depende de `conn-060`, `conn-102`, `conn-111`; junta `sql-231`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Task-Scheduler).
- [ ] **Histórico de execuções da tarefa** (`conn-103`, valor baixo, esforço P). No painel de tarefas, cada execução mostra quando começou, quanto levou e se deu erro, com o log de cada uma; Help › Clear History… apaga esse histórico. Depende de `conn-102`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Task-Management).
- [ ] **Tarefa que encadeia outras** (`conn-105`, valor baixo, esforço P, só nas edições pagas). "Composite task" roda várias tarefas em ordem, com parar no erro ou seguir. Depende de `conn-102`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Composite-Tasks).
- [ ] **Painel de tudo que está rodando** (`conn-106`, valor baixo, esforço P). "Background Tasks" mostra consultas, buscas, leituras da árvore e transferências em andamento, com cancelar e limpar as terminadas. *Falta no Prism:* Juntar no mesmo lugar os comandos rodando em outras abas e as leituras longas da árvore. [wiki](https://github.com/dbeaver/dbeaver/wiki/Background-Tasks).

#### Diagnóstico

- [ ] **Ver o log dentro do app** (`conn-108`, valor médio, esforço P). A view Error Log lista os erros com o detalhe, e Preferences › User Interface › Error Logs liga o log detalhado e escolhe a pasta, o tamanho e quantos arquivos ficam. [wiki](https://github.com/dbeaver/dbeaver/wiki/Log-files).
- [ ] **Pacote de diagnóstico para o suporte** (`conn-109`, valor médio, esforço P). Help › Collect Diagnostic Info junta logs, versão, sistema e configuração num zip, com "Sanitize logs" para tirar senhas, servidores e caminhos. Depende de `conn-108`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Log-files).

#### Linha de comando

- [ ] **Abrir um arquivo .sql pelo sistema** (`conn-110`, **valor alto**, esforço M, leva 8, conferido). dbeaver -f script.sql (ou só o caminho) abre o arquivo, na janela que já está aberta ou numa nova. [wiki](https://github.com/dbeaver/dbeaver/wiki/Command-Line).
- [ ] **Conectar e rodar pela linha de comando** (`conn-111`, valor médio, esforço M). dbeaver -con "driver=…|host=…|database=…" abre a conexão; há -closeTabs, -disconnectAll, -stop, -bringToFront, -vars, -v e subcomandos (database-driver-list, completion, tradutor de SQL). Depende de `conn-110`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Command-Line).
- [ ] **Rodar uma tarefa salva sem abrir a janela** (`conn-112`, valor baixo, esforço G, só nas edições pagas). dbeaver-cli -runTask "nome" -var chave=valor roda a tarefa e devolve um código de saída, para scripts e agendadores. Depende de `conn-060`, `conn-102`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Command-Line).

#### Importação de outros programas

- [ ] **Trazer do DBeaver o que ainda fica de fora** (`conn-114`, **valor alto**, esforço M, leva 8, conferido). A conexão do DBeaver carrega também SSL, propriedades do driver, comandos de inicialização, descrição, filtros, tipo de conexão, perfil de rede e os bancos além dos quatro principais. *Falta no Prism:* SSL, propriedades, comandos de inicialização, autenticação por outro modelo e as conexões de MariaDB, SQL Server, Oracle, SQLite, Firebird, DuckDB e ClickHouse, que o Prism já conecta e a importação recusa. Depende de `conn-002`, `conn-023`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Data-Sources-Json-Reference).
- [ ] **Importar conexões de um CSV ou XML** (`conn-116`, valor médio, esforço P). "Custom" na importação: lê um CSV ou XML com colunas de nome, host, porta, banco, URL e usuário, e pergunta o driver. [wiki](https://github.com/dbeaver/dbeaver/wiki/How-to-import-Connections-from-External-Tools).
- [ ] **Importar de outros clientes de banco** (`conn-115`, valor médio, esforço M). File › Import › Third Party Configuration: DataGrip e JetBrains, DbVisualizer, MySQL Workbench, Navicat, pgAdmin 4, Oracle SQL Developer, SQuirreL e Toad, sem as senhas. [wiki](https://github.com/dbeaver/dbeaver/wiki/How-to-import-Connections-from-External-Tools).

#### Janela e aplicativo

- [ ] **Lembrar o tamanho e a posição da janela** (`conn-118`, **valor alto**, esforço P, leva 1, conferido). O DBeaver guarda a disposição das janelas no workspace e reabre no mesmo tamanho e lugar. *Falta no Prism:* A janela principal reabrir no tamanho, no monitor e no estado (maximizada) em que foi fechada. [wiki](https://github.com/dbeaver/dbeaver/wiki/Reset-UI-settings).
- [ ] **Andar entre as abas pelo teclado como no DBeaver** (`conn-122`, **valor alto**, esforço P, leva 1, conferido). Ctrl+PageUp e Ctrl+PageDown trocam de aba, Ctrl+F6 vai à última usada e Ctrl+E abre a lista de editores. *Falta no Prism:* Ctrl+Tab pela ordem de uso e Ctrl+PageUp e PageDown. [wiki](https://github.com/dbeaver/dbeaver/wiki/Shortcuts).
- [ ] **Dois editores lado a lado** (`conn-120`, valor médio, esforço G). Arrastar a aba para um lado da área divide a tela, e Window › Editor › Toggle Split Editor mostra o mesmo editor em dois pedaços. *Falta no Prism:* Dividir a mesma janela em duas áreas de abas, lado a lado ou uma sobre a outra. Junta `sql-137`; [wiki](https://github.com/dbeaver/dbeaver/wiki/Application-Window-Overview).
- [ ] **O que o duplo clique na conexão faz** (`conn-123`, valor baixo, esforço P). Preferences › Connections › Navigator: duplo clique expande, conecta, edita, ou abre o editor SQL (o último ou um novo). [wiki](https://github.com/dbeaver/dbeaver/wiki/Admin-Manage-Preferences).
- [ ] **Banco de exemplo para experimentar** (`conn-124`, valor baixo, esforço P, SQLite). Help › Create Sample Database cria um SQLite pronto (loja de música) já conectado. [wiki](https://github.com/dbeaver/dbeaver/wiki/Sample-Database).
- [ ] **Dica do dia** (`conn-125`, valor baixo, esforço P). Help › Tip of the Day mostra uma dica por abertura.
- [ ] **Mover e encaixar painéis** (`conn-121`, valor baixo, esforço M). Qualquer view (navegador, propriedades, log, histórico) se arrasta, encaixa, minimiza ou flutua, e a disposição fica salva. *Falta no Prism:* Pôr o navegador à direita e o resultado ao lado do editor. O encaixe livre do Eclipse não vale o custo. [wiki](https://github.com/dbeaver/dbeaver/wiki/Application-Window-Overview).

#### Instalação e atualização

- [ ] **Lojas e gerenciadores de pacotes** (`conn-129`, valor baixo, esforço M). O DBeaver está no Snap e na Microsoft Store, com a atualização pela loja, e também se instala como plugin do Eclipse. [wiki](https://github.com/dbeaver/dbeaver/wiki/Installation).
