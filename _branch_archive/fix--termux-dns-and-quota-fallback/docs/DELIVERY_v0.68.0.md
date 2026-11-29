# Entrega v0.68.0 — o Google (Gmail, Agenda e Tarefas) e abrir os apps pelo nome

## O Google (`src/google/`, `src/tools/googleTools.js`, `src/googleCommands.js`)

- **`conta.js`:**
  - `lerCliente` aceita só o JSON do cliente "App para computador" (`installed`). O de "Aplicativo da Web" é recusado
    com a explicação. `validarCliente` confere o ID (`...apps.googleusercontent.com`) e a chave secreta.
  - `entrar`: o fluxo dos apps instalados.
    - `esperarRetorno` sobe um servidor em `127.0.0.1:0` que aceita só GET na raiz (`/`), com o `Host` exato e o
      `state` sorteado, uma vez só, por até 5 minutos. As páginas são fixas, com CSP `default-src 'none'`,
      `no-referrer` e `no-store`.
    - O código é trocado com o verificador do PKCE (S256).
    - Os escopos são só de leitura: `gmail.readonly`, `calendar.readonly` e `tasks.readonly`. O que a pessoa não marcou
      sai em `faltaram`.
  - `acesso` renova perto de vencer. Um `invalid_grant` (os 7 dias do modo de teste, a senha trocada) apaga os tokens,
    e o status passa a dizer "não conectado".
  - `sair` revoga no Google (a renovação vai no corpo do POST) e apaga daqui, mesmo sem rede.
  - O arquivo é `GOOGLE_PATH` (0600, numa pasta 0700), em `GOOGLE_DIR`, que está em `PROTECTED_DIRS` e `SECRET_DIRS`.
  - Os erros do Google viram textos fixos (`erroDoGoogle`): o corpo da resposta nunca aparece.
- **`servicos.js`:**
  - `criarApi` usa só os hosts fixos, por https, com a chave no cabeçalho, `redirect: 'error'`, prazo e limite de
    tamanho (também pelo `content-length`). Um 401 renova uma vez.
  - Gmail:
    - `buscarEmails`: a busca do Gmail, até 25, os cabeçalhos 5 de cada vez, na ordem da busca. Os ids passam por
      `ID_OK`.
    - `lerEmail`: o texto simples primeiro; sem ele, o HTML limpo (sem script nem style). O charset é respeitado. Os
      anexos aparecem só pelo nome e o tamanho.
    - `naoLidos`, `perfil` e `linkDoEmail`.
  - Agenda:
    - `periodo`: hoje, amanhã, semana, mês, ou de/até pelo `lerDataHora`.
    - `eventos`: a agenda principal, os cancelados ficam de fora.
    - `linkNovoEvento`: o link do Google Agenda preenchido, com as horas em UTC. O dia todo tem o fim exclusivo.
    - `temHora` lê a hora como o `lerDataHora` ("25/11 às 15" é 15:00; "25/11" é o dia todo).
  - Tarefas: `tarefas`, as pendentes de cada lista, pelo prazo.
  - Todo texto de fora passa por `linha`/`texto` (sem controles, sem largura zero, sem bidi, com limite) e sai entre as
    marcas `AVISO_*`.
- **A ferramenta `google`** (sob demanda e sensível):
  - as ações são `status`, `emails`, `email`, `nao_lidos`, `agenda`, `evento` e `tarefas`;
  - cada leitura pergunta antes ("s", "n" ou "sempre"), a não ser que uma regra "permitir" cubra. O `alvos` de
    `src/permissions.js` dá o texto, por exemplo `agenda` ou `emails from:banco`;
  - nunca numa rotina nem para um convidado. Não está em `LIGAVEIS_NA_SESSAO`;
  - o `evento` vira um botão no site (`oferecer`). No terminal, ele pergunta e abre. O texto diz sempre que o evento
    NÃO foi criado ainda;
  - um erro nunca mostra o `Bearer`.
- **O comando `gemini-code google`:**
  - os subcomandos são `configurar` (o JSON, ou o ID e a chave secreta digitados escondidos), `entrar [--so ...]`,
    `status`, `sair`, `emails`, `email`, `agenda`, `tarefas` e `evento`;
  - no terminal, as marcas do modelo saem (`paraPessoa`).
- **O plugin "Google"** é sensível. **O preset `secretaria`** tem o telefone, o Google e o `web_fetch`, e a aliada
  usa esse preset. Uma secretaria antiga recebe a dica de como incluir o Google, sem mudar nada sozinha.

## Abrir os apps pelo nome (`src/appsAndroid.js`, `src/tools/adbTools.js`)

- **`CONHECIDOS`:** 67 apps, com os jeitos de falar (sem acento e sem espaço) e os pacotes em ordem: o do
  celular antes do da TV, o do Google antes do da Samsung.
- **`resolver`:**
  1. procura um conhecido instalado;
  2. depois, o nome do pacote: um pedaço igual, um pedaço que começa com o nome, o nome dentro. Os temas, provedores
     e serviços ficam de fora;
  3. com mais de um possível, devolve a lista;
  4. sem nenhum, um conhecido instalado com o nome parecido vira sugestão (distância de edição).
- **Na ferramenta:**
  - `abrir_app`/`fechar_app` com um nome leem `pm list packages` e escolhem o pacote ANTES da confirmação;
  - a pergunta mostra "Nome (pacote)";
  - o `negada` é conferido de novo com o pacote, e o `permitido` também vale para ele;
  - só o pacote conferido vai para o `monkey`/`am`.
- **`apps`** mostra "WhatsApp (com.whatsapp)". O comando em texto aceita nomes com espaço (`adb abrir mercado pago`).
- **O que não muda:** `desinstalar` e `limpar` continuam só com o pacote, e as rotinas guardam o pacote. Na rotina, o
  erro de um nome já diz o pacote.

## Testes

- `tests/google.test.js` (28):
  - o retorno no 127.0.0.1: o Host, o método, o caminho, o `state` errado (que não estraga a espera), a página com CSP,
    o uso único, o "não autorizei", o código estranho, o prazo e o cancelar;
  - o fluxo inteiro, com um "Google" falso que confere o S256 do verificador e o `redirect_uri`;
  - o arquivo 0600 na pasta 0700, a pasta protegida e secreta;
  - a renovação e o `invalid_grant` que desconecta;
  - o sair com e sem rede, e a troca de cliente;
  - as APIs: os hosts, o cabeçalho, o 401, o 403, o 429, o tamanho e o JSON estragado;
  - o Gmail: a busca, os ids estranhos, a ordem, a limpeza, o HTML, o latin1 e os anexos;
  - a agenda: os períodos, os eventos e o link;
  - as tarefas;
  - a ferramenta: o convidado, a rotina, o "n", o "s", o "sempre", as regras, o status sem token e o evento;
  - o plugin e o preset;
  - o comando, de ponta a ponta.
- `tests/appsAndroid.test.js` (12):
  - os nomes e os apelidos;
  - o celular e a TV;
  - o nome do pacote, os possíveis e o ruído;
  - a sugestão de um nome errado;
  - a lista sem chave repetida;
  - na ferramenta (adb falso): a pergunta, o "não", os vários, o nenhum, a "injeção" no nome, as regras "permitir" e
    "negar", o `apps`, o comando em texto, o desinstalar e a rotina.
- Ajustados: `tests/adbTools.test.js` (o `apps` com os nomes), `tests/telefone.test.js` (a secretaria com o Google) e
  `tests/fixtures/adbFalso.js` (`ADB_PM_LIST`).

## Limites

- **O Google não foi testado contra o Google de verdade:** a rede deste ambiente não chega lá. O fluxo segue a
  documentação dos apps instalados (o retorno no 127.0.0.1 com PKCE).
- **No modo de teste do Google,** a entrada vale 7 dias.
- **Abrir pelo nome não foi testado num aparelho de verdade:** só no adb falso, com listas de exemplo de um
  celular e de uma TV.
