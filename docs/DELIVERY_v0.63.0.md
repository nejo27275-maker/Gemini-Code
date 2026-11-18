# Entrega v0.63.0 — automações por nós e o APK com Xadrez, Bíblia e Automações

## O núcleo (`src/automacoes/`)

- **`nos.js`:** os tipos de nó (`TIPOS`).
  - Cada um tem `nome`, `descricao`, `campos`, `validar(config)` (só os campos conhecidos, números limitados, textos
    sem controles nem bidi) e `executar(config, { saidas, deps, signal, fluxo, no })`, que devolve
    `{ saida, resumo, resultado? }`.
  - Os tipos: `notificar` (falha se a notificação não sai), `esperar` (1 a 3600 s, cortado pelo `signal`), `http`
    (GET/HEAD, prazo de 1 a 30 s, sem usuário e senha na URL), `condicao` (`OPERADORES`, o resumo em frase: `"503"
    é igual a "200" → não`), `agente` e `adb` (validados como as rotinas `agente` e `adb`), `biblia`, `antivirus` (os
    nomes de arquivo limpos, no máximo três) e `registrar`.
  - `preencher(modelo, saidas, { delimitar })` troca `{{no.campo}}`; só propriedades próprias (nada de `__proto__`).
    No pedido do agente, cada valor vindo de outro nó vai entre ⟦ ⟧ (os dois sinais saem do valor) e o pedido começa
    com `AVISO_DADOS`.
  - `comparar`: números com vírgula ou ponto; texto sem acento e sem diferença de maiúscula.
- **`fluxos.js`:**
  - `validarGatilho`: `manual`, `uma_vez` (e `exigirFuturo` ao ativar), `diario` (`HH:MM` e os dias) e `intervalo`
    (5 a 10080 min). `gatilhoDaRotina` gera o `cron`, o `interval` ou o `once` da rotina; `textoDoGatilho`.
  - `validarFluxo`:
    - o nome e o id (`ID_OK`), e os nós (`NO_OK`, no máximo 40, ids sem repetir);
    - os tipos conhecidos e as ligações para nós que existem (a condição usa `sim`/`nao`, os outros `proximo`);
    - o `inicio`, e os laços achados por busca em profundidade (a mensagem mostra o caminho);
    - os erros dizem o nó: `nó 1 (site, Abrir um site): ...`.
  - `MODELOS` (seis) e `modelo(id, opções)`. `resumoDoFluxo`.
  - `criarStore({ pasta, rotinas, timezone, agora })`:
    - `listar`, `obter`, e `salvar` (id pelo nome sem repetir; com `versao` velha, 409 `conflito`; mudar o gatilho de
      uma ativa agenda de novo);
    - `ativar` (cria a rotina `fluxo`; a manual e a de data passada são recusadas antes de tirar a agenda que
      existe, e se a rotina nova falhar a automação fica parada, nunca "ativa" sem rotina), `pausar` e `remover`
      (tira a rotina);
    - `terminouUmaVez`, `registrarExecucao` (as últimas 300) e `execucoes`;
    - os arquivos são JSON 0600, gravados por temporário e troca de nome, em `AUTOMACOES_DIR`.
- **`motor.js`:**
  - `executar(fluxo, { deps, signal, aoPasso, origem })` valida de novo e começa no `inicio`.
  - `saidas.agora` traz a data e a hora.
  - A execução corre dentro de `suspenderPerguntas` e `acompanharTarefa`, com no máximo `MAX_PASSOS` (100).
  - Um nó que falha para tudo: `{ ok: false, erro: "Nome (id): motivo" }`. Quando é o "Parar", vem também
    `parado: true`.
  - `depsPadrao()` e `httpPadrao`:
    - pelo `fetchComDnsFixado`; só texto (até 64 KB), e imagem não vira texto;
    - prazo; um erro de rede vira status 0;
    - um endereço da rede de casa sem permissão faz o nó falhar.
- **`eventos.js`:** `mostrar`/`observar` (a proposta da IA até a página).

## Rotinas, ferramenta e comando

- **`src/routines.js`:** a ação `{ type: 'fluxo', id }` (`validarAcaoFluxo`).
- **`src/routineRunner.js`:**
  - `executeFluxo`: lê a automação pelo id, roda uma vez e registra (origem `agendador`);
  - a de "uma vez" deixa de ficar ativa depois;
  - uma falha vira o erro da rotina, com os passos.
- **`src/tools/automacaoTools.js`:**
  - a ferramenta `automacao`: `tipos`, `modelos`, `listar`, `ver`, `validar` e `propor` (só mostra o rascunho na
    página);
  - nenhuma ação salva, ativa ou roda.
  - O registro: `src/tools/index.js` (em `SOB_DEMANDA` e em `LIGAVEIS_NA_SESSAO`) e `src/permissions.js`
    (`"<acao> <id>"`).
- **`src/automacoesCommands.js`:**
  - `listar`, `modelos`, `criar MODELO` (`--nome`, `--hora`, `--minutos`, `--url`, `--quando` por `lerDataHora`,
    `--ativar`), `ver`, `rodar`, `ativar`, `pausar`;
  - `remover` (pergunta), `historico`, `importar` (`--ativar`) e `exportar` (`--saida`, nunca por cima).
- **`bin/gemini-code.js`:**
  - `automacao`/`automacoes`/`nodes`/`fluxos` sem subcomando abre o editor;
  - só a página e o `rodar` pedem a chave de segurança, e Ctrl+C para o `rodar`.

## O site

- **`src/site/servidor.js`:**
  - **As rotas:** `/automacoes`, `/automacoes.js` e `/automacoes.css`.
  - **A API `/api/automacoes/*`:** `tipos`, `modelos`, `lista` (com a última execução e, se há ativa, `servico`),
    `abrir`, `salvar`, `ativar`, `pausar`, `remover`, `execucoes`, `rodar` (uma por vez) e `parar`.
  - **A conversa:**
    - `/api/conversa` espera enquanto uma automação roda;
    - com `automacao: { fluxo }`, o rascunho conferido vai como contexto (`contextoDaAutomacao`, com o id da
      automação salva para a IA propor uma mudança nela; o motivo de um rascunho inválido vai limpo), e
      `MARCA_AUTOMACAO` fica fora do histórico;
    - `ligarFerramenta('automacao')`, e o evento `automacao` com a proposta.
  - **`servicoDeRotinasPadrao`:** só o `/health` do serviço de rotinas, em `127.0.0.1`, com prazo de 800 ms e no
    máximo uma conferência a cada 15 s.
  - **Os ícones:** `/icone-xadrez-192.png`, `/icone-biblia-192.png` e `/icone-automacoes-192.png`.
- **`src/site/publico/automacoes.{html,css,js}`** (o editor):
  - **O quadro:** os cartões dos nós, as ligações em curva (com "sim"/"não" e o caminho que passou), arrastar os nós e
    o fundo, zoom por Ctrl+roda, por pinça e pelos botões, e "ver tudo".
  - **O painel do nó:** os campos de cada tipo, as ligações (sem oferecer o que faria laço), as variáveis dos nós de
    antes, "Começar por este nó" e "Apagar este nó".
  - **Editar:** desfazer (↶ e Ctrl+Z: uma cópia por mudança, uma por campo) e o teclado (Enter, Delete, Ctrl+S).
  - **O gatilho:** um `<dialog>` que confere a data passada, os dias e o intervalo.
  - **Salvar e rodar:** salvar com a versão (o erro abre o nó culpado), rodar agora (cada nó ✓/✗), ativar/pausar e
    apagar (pergunta).
  - **Avisos:** a faixa do serviço de rotinas desligado.
  - **A IA:** a proposta como rascunho, com "Desfazer".
  - **No celular:** um painel de cada vez.
- **Também:**
  - `chat.html`/`chat.js` (o botão "Automações");
  - `sw.js` (as páginas e os ícones novos no cache);
  - `manifest.webmanifest` (o atalho, e os ícones próprios dos atalhos do xadrez, da Bíblia e das automações).

## O app

- **`src/site/icones.js`:**
  - `desenharSimbolo`/`iconeDe` desenham os símbolos por formas com distância com sinal (borda lisa com uma conta por
    pixel), sobre o mesmo fundo azul-noite: o xadrez (tabuleiro 4 × 4 e um peão), a Bíblia (o livro e a cruz) e as
    automações (três nós ligados, com o "play");
  - `iconeDe('esfera', ...)` é o ícone de sempre.
- **`app/android/`:**
  - `AbrirXadrez`, `AbrirBiblia` e `AbrirAutomacoes`: comandos fixos `gemini-code xadrez|biblia|automacao`;
  - o manifesto com os ícones próprios (`@mipmap/ic_xadrez`, `ic_biblia`, `ic_automacoes`, comum e adaptável), os
    rótulos e a versão 0.63.0 (63);
  - o `gerar-icones.js` gera todos.
- **`src/appCommands.js`:** `app atalho` cria também Gemini Xadrez, Gemini Bíblia e Gemini Automações, cada um com o
  seu ícone.

## Corrigido

- **`src/redeSegura.js`:** `fetchComDnsFixado` recusa um IP privado escrito na URL. O Node não chama o `lookup` para
  IP, então antes só os chamadores conferiam.

## Testes

- **`tests/automacoes.test.js`** (15).
- **`tests/automacoesNavegador.test.js`** (1, num Chromium de verdade, com o motor de verdade e o mundo de fora falso).
- **`tests/ssrfIpv6.test.js`:** o IP escrito na URL.
- **`tests/design.test.js`:**
  - o manifesto com cinco ícones, cada comando um `case` do bin, cada `@mipmap` gerado e cada `@string` existente;
  - os ícones novos, os atalhos do Termux:Widget, e tudo o que o service worker guarda é servido.
- **`tests/routines.test.js` e `tests/siteMidia.test.js`:** as listas novas.
