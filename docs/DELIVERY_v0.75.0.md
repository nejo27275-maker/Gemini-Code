# Entrega v0.75.0 — o cofre de segredos: as chaves dos projetos cifradas, e a IA usa sem ver

Guia para a pessoa: `docs/SEGREDOS.md`.

## O cofre (`src/cofre.js`)

- **Um bloco só:**
  - tudo o que o cofre guarda (os nomes, os tipos, os endereços e os valores) é cifrado com AES-256-GCM por uma chave
    dos dados sorteada; nem os nomes ficam à vista no arquivo;
  - a etiqueta do GCM e o AAD fixo recusam um bloco mexido ou trocado.
- **A chave dos dados** fica embrulhada:
  - **pela chave de segurança da pessoa:** scrypt N=2^15, r=8, p=3 (32 MiB; da lista da OWASP de configurações
    equivalentes ao mínimo N=2^17, p=1), sal de 16 bytes;
  - **ou, sem ela, pela chave deste aparelho** (`segredos/chave-local`, 0600).
- **A pasta** `~/.gemini-code/segredos`:
  - está em `PROTECTED_DIRS` e `SECRET_DIRS`;
  - é criada 0700; a gravação é atômica (um temporário `O_EXCL | O_NOFOLLOW`, fsync, rename);
  - uma pasta que é link é recusada;
  - um arquivo danificado ou mexido nunca é gravado por cima.
- **A mesma senha de sempre:** `security.lock` protege o cofre junto, `unlock` (só o do dono) abre o cofre junto, e
  `removePassphrase` volta o cofre à chave do aparelho. Ele continua cifrado. A de convidado nunca abre o cofre.
- **Outro processo:** um cofre trocado (outra chave dos dados) faz esquecer a chave aberta e abrir de novo; uma troca da
  proteção (a mesma chave dos dados, embrulhada de outro jeito) continua aberta.
- **Só sai por `usar()`.** A lista tem o nome, o tipo, os endereços, as datas e a impressão (um HMAC com a chave dos
  dados, que só diz se dois valores são iguais).

## O núcleo (`src/site/publico/segredos-nucleo.js`, Node e navegador)

- **`tipoDoValor` e `partesDoUri`:** MongoDB, PostgreSQL, MySQL, Redis e RabbitMQ (pelo esquema), mais Stripe, OpenAI,
  Anthropic, GitHub, GitLab, Google, AWS, Slack, SendGrid, Telegram, JWT e chave privada (pelo prefixo).
  - A senha com `@` ou `/` sem codificar é lida pelo último `@` antes da consulta, que tem endereços de verdade depois.
- **`acharSegredos`:** um URI com senha de verdade (nunca `<db_password>` ou `senha`), os tokens com prefixo e as linhas
  `NOME=valor` cujo nome diz que é segredo.
  - Não conta os exemplos (`COLE_AQUI`, `${VAR}`, `process.env`), o código (`req.body.senha`) nem um endereço sem
    senha.
- **Os nomes:**
  - `problemaNoNome` aceita só `NOME_OK` e recusa os do sistema (`PATH`, `NODE_OPTIONS`, `LD_*`, `GIT_*`, os proxies,
    `GEMINI_CODE_*`...);
  - `nomeLivre` dá `_2`, `_3`.
- **A máscara:**
  - `criarMascara` troca o valor e as formas dele por `«segredo NOME»`: codificado, escapado num JSON, e a senha do URI
    sozinha (crua e decodificada);
  - `criarMascaradorDeFluxo` faz o mesmo num fluxo, segurando o fim que pode ser o começo de um valor.

## O comando (`src/segredosCommands.js`)

- **Os subcomandos:** `guardar NOME` (o valor por `perguntarSegredos` ou `--arquivo`), a lista, `importar .env`,
  `apagar`, `rodar -- COMANDO`, `mcp` e `proteger`.
- **Nada sai com um valor:** o nome é conferido antes de pedir o valor, e o que foi dito aparece antes de cada pergunta
  (`mostrar`).
- **`lerDotenv`:** `export`, aspas simples, duplas (com os escapes) e crases, várias linhas entre aspas e o comentário
  depois de um valor sem aspas.
- **`rodar`:** o comando recebe os segredos no ambiente, e a saída passa pelo mascarador (`--sem-mascara` desliga). O
  Ctrl+C vai para o comando, e o código de saída é o dele (127 se não existe).

## O agente

- **`run_shell` `segredos`:**
  - sempre pergunta (nem o `confirmShell` desligado nem uma regra "permitir" dispensam), e a pergunta mostra quais
    chaves vão, com o tipo e o endereço;
  - nunca numa rotina nem na sessão de convidado; o nome inexistente devolve os nomes que existem;
  - a saída é mascarada, também o log em segundo plano (os fluxos passam pelo mascarador antes do arquivo);
  - na sandbox no modo "sempre", os segredos entram no ambiente aprovado.
- **A máscara em tudo:** `agent.js` passa o resultado e o erro de toda ferramenta por `cofre.mascararSaida` antes do
  modelo, do log de ações e dos hooks. Ela leva os valores do cofre e as chaves do próprio gemini-code. A linha "usando
  ferramenta" e o comando na confirmação também passam por ela.
- **O prompt:** só os nomes do cofre (nunca numa sessão de convidado) e a regra de ler chaves do ambiente, nunca pedir
  para colar nem escrever uma chave no código.

## O MCP

- **`${segredo:NOME}`:** no `env` (servidor local) ou nos `headers` (servidor remoto), resolvido na hora de ligar
  (`comSegredos`). Num cabeçalho, um segredo com endereços só vai para eles.
- **O preset `mongodb`** (o servidor oficial `mongodb-mcp-server`):
  - `--readOnly`, `MDB_MCP_TELEMETRY=disabled` e `DO_NOT_TRACK=1`, e a string vem do cofre;
  - com `--escrita`, o `confirmar` cobre gravar, apagar, criar e renomear.
- **`mcp check`:** avisa da referência a um segredo que não está no cofre.
- **`segredos mcp`:** leva as chaves escritas no `mcp.json` para o cofre e reescreve também o `.bak`.

## A chave colada no chat

- **No site:**
  - `/api/conversa` responde 409 `segredo` com as posições e os nomes sugeridos (nunca o valor) até a página mandar
    `segredos`;
  - `guardar` guarda (o mesmo valor reaproveita o nome), troca por `$NOME` e junta a nota para a IA (`MARCA_COFRE`, que
    o `/api/historico` esconde);
  - `mandar` vai como está, mas o log e o título da conversa passam por `tirarDoTexto`.
- **A página do chat:** a pergunta (`dlg-segredo`, por `G.abrirDialogo`); "Cancelar" devolve o texto para a caixa; a
  fala mostra o nome e o aviso 🔒.
- **O chat do terminal:** `[g]` guardar, `[m]` mandar, `[c]` cancelar; o rótulo do snapshot e o `/rewind` levam a linha
  sem a chave.
- **A versão web:** "Tirar a chave e mandar", "Mandar com a chave" ou "Cancelar"; a descrição do site só vai sem a
  chave; o site gerado com uma chave dentro mostra o aviso e pergunta antes de baixar ou copiar; a regra nova do
  criador.

## A página Chaves e o testar

- **O cartão "Outras chaves (MongoDB, APIs, bancos)":** o campo do valor é de senha e esvazia na hora; o nome vem do
  tipo; a lista mostra só o nome, o tipo, os endereços e a data; "Apagar" pede o "sim"; e o cartão diz quando o cofre
  está fechado.
- **As rotas** `/api/chaves/segredos/lista|guardar|apagar`: 409 no repetido, 400 no nome do sistema ou no valor vazio,
  423 no cofre fechado; nunca devolvem um valor.
- **O testar:** "Cofre de segredos" é ok quando protegido pela chave de segurança, um aviso com o conserto quando usa a
  chave do aparelho, e não aparece sem cofre.
- **A varredura de segredos** (`security scan`) ganhou a string de conexão com senha e a chave do Stripe, sem acusar os
  exemplos (`<db_password>`, `senha`).

## Testes

- **`tests/cofre.test.js` (17):**
  - **o núcleo:** achar, trocar, tirar, tipos, endereços, nomes e a máscara cortada em todos os pontos;
  - **o cofre:**
    - nada à vista, as permissões, usar, trocar e apagar;
    - a chave de segurança e outro processo, mexido, JSON estragado, tirar a senha e o link;
    - a pasta protegida e secreta para o `read_file`;
  - **o comando:** o `.env`, guardar, a lista, importar, apagar, e o `rodar` com um Node de verdade;
  - **o MCP:** um servidor local de verdade recebe o valor; o cabeçalho só para o endereço; o preset; levar o
    `mcp.json` para o cofre;
  - **o `run_shell`:** pergunta, recusa na rotina, saída e log mascarados;
  - **o agente:** a saída de qualquer ferramenta e o erro, o log de ações e o prompt;
  - **o site:** a chave colada (409, guardar, o mesmo nome, mandar) e as rotas da página Chaves;
  - **o testar.**
- **`tests/cofreNavegador.test.js` (2, num Chromium):**
  - o chat do site: cancelar, guardar e recarregar;
  - a página Chaves: o nome pelo tipo, o campo vazio, o nome do sistema e apagar;
  - a versão web: tirar a chave, o site com uma chave dentro, e a descrição com uma chave.
- **`tests/chatTerminal.test.js` (+1, num pseudo-terminal):** "c" não manda nada; "g" guarda, e o modelo recebe só o
  nome.
- **Ajustado:** `tests/design.test.js` (a versão do APK).
- **As suítes inteiras:** 1645 testes no Node 22, no Node 24 e no fuso de São Paulo: 1644 passam, 1 pulado (o da pasta
  sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código (nenhum caractere invisível de direção).
- **Prints no celular** (claro e escuro): a pergunta do chat, a fala com o nome e o aviso 🔒, o cartão da página Chaves
  e o aviso da versão web, sem erro no console e sem nenhum valor na página.

## O que os testes acharam durante o trabalho

- **A pergunta de confirmação** mostrava o comando com a senha escrita dentro. Agora o que aparece passa pela máscara.
- **A senha com `@` e `/` sem codificar** era lida errado: a parte depois do primeiro `@` virava o endereço.
- **No `.env`,** o `\"` dentro das aspas duplas fechava o valor antes da hora.
- **A checagem das pastas protegidas** casa um trecho do caminho: `~/.gemini-code/cofre` batia com o `cofre.txt` de um
  teste da sandbox. A pasta virou `segredos`.
- **A ferramenta de arquivo** troca um `\u` digitado pelo caractere de verdade: os escapes das expressões novas foram
  conferidos (o teste de higiene do código passa).

## Limites

- **O MongoDB de verdade e o celular:** não foram testados (a rede deste ambiente não chega lá). O servidor MCP do
  MongoDB baixa um pacote do npm na primeira vez e não rodou no Termux.
- **O comando aprovado** pode usar a chave como quiser, inclusive mandar para fora: a máscara impede a IA de ver, não o
  comando de usar. Por isso ele sempre pergunta.
- **A máscara** procura valores com 6 caracteres ou mais.
- **A chave do aparelho** protege o arquivo copiado, não o celular destravado: para isso, a chave de segurança.
- **O reconhecimento da chave colada** é uma rede de segurança, não uma garantia.
