# Entrega v0.83.0 — cada recusa do Google com o motivo e o que fazer

Pedido: "melhora ainda mais". O último commit da pessoa (`879ca5f`) foi sobre a chave do Gemini na versão web. Por
isso, desta vez, o foco foi o que o gemini-code diz quando o Google recusa um pedido.

## O problema

Quatro lugares liam os erros do Google, cada um do seu jeito:

- o chat do terminal e o site (`src/gemini.js` `erroDaApi`);
- a versão web (`web-nucleo.js` `classificarErro`);
- o "Testar tudo" (`src/testeReal.js`);
- a conferência da chave na página Chaves, que só dizia "chave recusada".

Os erros que isso causava:

- **todo 403 era "chave recusada ou sem permissão".** A chave restrita a outras APIs, a sites ou a IPs, a API desligada
  no projeto e a conta suspensa pedem consertos diferentes;
- **a cota do dia:** o Google pede "tente em 33 s" também quando acaba a cota do dia. A versão web tentava de novo e
  dizia "a cota por minuto acabou", e o terminal mandava esperar os segundos. Ela só volta à meia-noite do horário do
  Pacífico;
- **o site mostrava a mensagem técnica do terminal inteira** ("[Gemini] Erro ao chamar o modelo (HTTP 403...)" e a
  "Mensagem original" em inglês);
- **a chave e o IP:** a frase do Google numa conta suspensa traz a chave ("api_key:AIza..."), e a da restrição de IP
  traz o endereço da pessoa. Iam para a tela, para a página e para os registros.

## O que mudou

- **`src/site/publico/gemini-erros-nucleo.js` (novo):** o mesmo arquivo roda no Node e no navegador. Funções:
  - **`lerErro({ status, corpo, retryAfter })`:** devolve `{ tipo, titulo, oQueFazer, repetir, esperaMs, trocarChave,
    original, detalhes }`. O motivo vem, nesta ordem:
    1. do `reason` dos detalhes (`google.rpc.ErrorInfo`);
    2. da cota que estourou (`google.rpc.QuotaFailure`: `PerDay`, `PerMinute`, valor 0);
    3. da frase do Google;
    4. do status HTTP.
  - **Os tipos:**
    - a chave: `chave-invalida`, `chave-vencida`, `chave-sem-esta-api`, `chave-so-em-sites`, `chave-so-em-ips`,
      `chave-so-em-apps`;
    - o projeto e a conta: `api-desligada`, `conta-suspensa`, `faturamento`, `sem-permissao`;
    - a região: `regiao`, `gratis-fora-do-pais`;
    - a cota: `sem-cota`, `cota-do-dia`, `cota-do-minuto` (também a de texto por minuto), `cota`;
    - o resto: `modelo-sumiu`, `grande-demais`, `ocupado`, `outro`.
  - **`semChaves`:** a frase do Google sem a chave do Google, o token OAuth, o "Bearer ..." e o IP (IPv4 e IPv6,
    também o comprimido). `limpar`: sem controles, sem caracteres invisíveis e sem bidi; uma linha, no máximo 300.
  - **`horaDaVolta`:** a hora daqui em que a cota do dia volta (a meia-noite em Los Angeles, pelo `Intl`, com o horário
    de verão de lá).
  - **`textoParaPessoa`:** a frase curta, com a dica de cada lugar (onde trocar a chave e o modelo).
  - **O link de ativação** que o Google manda para a API desligada só entra se for do console dele
    (`LINK_DO_CONSOLE`).
  - **Sem lookbehind** nas expressões: o Safari antigo não entenderia, e a versão web inteira pararia.
- **O terminal e o site (`src/gemini.js`):**
  - **`erroDaApi`** lê pelo núcleo e põe no erro `motivoGoogle`, `trocarChave` e `paraPessoa`.
  - **A mensagem do terminal** continua detalhada (o cabeçalho e a "Mensagem original", agora sem chave nem IP), com o
    motivo de verdade.
  - **A cota do dia** não marca espera (`retryAfterSeconds`), e a espera opcional do 429 (`esperarCotaSegundos`) não a
    repete.
- **O site (`servidor.js`):**
  - **O evento de erro** mostra `paraPessoa`, curto. O campo da chave volta por `trocarChave`: a cota não pede outra
    chave.
  - **A conferência da chave** (`/api/chave`) diz o motivo da recusa.
- **A versão web:**
  - **`classificarErro`** usa o núcleo, que entrou na lista de arquivos do app e no `index.html`.
  - **A cota do dia** não repete.
  - **O Ultra** cai para o flash também com a cota do dia do pro.
  - **"Parou. <a frase>"** aparece com a pontuação certa.
- **O "Testar tudo" (`testeReal.js`):** `erroDoGemini` usa o núcleo. O "--ultra" com a cota do dia do pro é um aviso
  com a hora da volta.
- **O Ultra no Node (`src/ultra.js`):** `rodarUltra` cai para o modelo de sempre também com `cotaDoDia`, e avisa.

## Os testes

- **`tests/geminiErros.test.js` (novo), com os corpos no formato que o Google devolve:**
  - cada `reason` vira o seu tipo;
  - sem os detalhes, a frase e o status;
  - a cota do dia (não repete, mesmo com o RetryInfo de 33 s) e a hora da volta: no fuso de São Paulo, 05:00 em
    dezembro e 04:00 em julho;
  - a do minuto (a espera dos detalhes, do cabeçalho em segundos ou em data e da frase) e a de texto;
  - o "limit: 0" vence as outras;
  - a chave e o IP fora da frase; os controles e o tamanho;
  - o link de ativação só do console do Google;
  - a frase para a pessoa;
  - entradas estranhas que não quebram.
- **`tests/geminiErrors.test.js`:**
  - a chave restrita (o motivo, a dica, `trocarChave`, `paraPessoa` sem o cabeçalho técnico);
  - a conta suspensa e a restrição de IP sem a chave e sem o IP;
  - a cota do dia sem espera;
  - a região, o plano grátis e a conversa grande.
- **`tests/geminiWait429.test.js`:** a espera opcional do 429 não repete a cota do dia.
- **O site:**
  - `tests/site.test.js`: o erro na página com a frase curta; a chave pedida de novo só quando é a chave;
  - `tests/siteChave.test.js`: a conferência da chave com o motivo, sem a chave.
- **`tests/testeReal.test.js` e `tests/ultraChaves.test.js`:**
  - o "Testar tudo" com cada motivo;
  - o Ultra com a cota do dia (uma tentativa só, sem esperar);
  - `rodarUltra` cai para o de sempre.
- **A versão web:**
  - `tests/web.test.js`: o formato novo do `classificarErro`, a cota do dia e a chave restrita;
  - `tests/webNavegador.test.js`, num Chromium de verdade: com a cota do dia do pro, cai para o flash sem esperar os
    33 s. A mensagem do "Parou." é a frase inteira.
- **As suítes inteiras:** 1699 testes no Node 22, no Node 24 e no fuso de São Paulo.
  - 1698 passam e nenhum falha.
  - 1 é pulado: o da pasta sem permissão, que só vale fora do root.
  - Os testes de navegador rodaram de verdade nas três, não foram pulados (os três da versão web, o do app sem o
    servidor e a auditoria das páginas).
  - **Pegou um erro meu:** na primeira rodada, o `tests/geminiFallback.test.js` acusou um 404 com "UNAVAILABLE" no
    corpo saindo como "o Gemini está ocupado". O núcleo dava prioridade ao nome do status do Google sobre o status
    HTTP. Corrigido (o status HTTP decide primeiro) e coberto no `geminiErros`. As três suítes rodaram de novo do zero.
  - O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.

## Limites

- **Nenhuma chave de verdade e nenhum erro de verdade do Google foram usados.** Os corpos de erro seguem o formato
  documentado da API (ErrorInfo, QuotaFailure, RetryInfo) e as frases conhecidas. Um erro novo, que o Google ainda não
  mandava, cai no tipo pela frase ou pelo status, ou em "o Gemini recusou o pedido", com a frase dele.
- **A hora da volta da cota do dia** segue a regra que o Google publica (meia-noite do horário do Pacífico). Se ele
  mudar a regra, a hora fica errada, mas o "não repetir" continua certo.
- **O celular de verdade não foi testado**, nem o Node 20, e o CI do GitHub não roda (cobrança da conta).
