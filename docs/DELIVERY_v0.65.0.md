# Entrega v0.65.0 — as conversas guardadas, como no ChatGPT, e os plugins

## As conversas (`src/conversas.js`)

- **`criarStore({ pasta, agora, maxConversas })`:**
  - `CONVERSAS_DIR`, em `PROTECTED_DIRS` e `SECRET_DIRS`;
  - `<id>.json` (o histórico do modelo e os turnos com mídia) e `indice.json` (a lista);
  - gravação por temporário e troca de nome, 0600; pasta que é link recusada.
- **As funções:**
  - `listar({ busca })`: as fixadas primeiro, depois a mais recente; a busca vale para o título e para o que a pessoa
    escreveu, sem acento;
  - `abrir(id)` (`ID_OK`; 400/404) e `salvar(id|null, { historico, turnos, aliado, titulo })`;
  - `renomear`, `fixar`, `apagar`.
- **O índice:** estragado ou apagado, é refeito dos arquivos (um arquivo ruim fica de fora).
- **Os limites:**
  - `encurtar`: acima de `MAX_BYTES`, o começo sai por mensagens inteiras (o novo começo é sempre uma fala da pessoa),
    com `AVISO_CORTE`;
  - acima de `maxConversas`, as mais antigas não fixadas saem.
- **`tituloDe` e `paraMarkdown`:** o título vem da primeira mensagem, cortado numa palavra, numa linha só, sem
  controles C0/C1 nem bidi; `paraMarkdown` monta a exportação.

## O site (`src/site/servidor.js`)

- **Guardar:** `guardarConversa` roda no fim de cada resposta e manda o evento `conversa` (id e título). Os turnos com
  mídia guardam o caminho dos arquivos (`turnosParaGuardar`). Um erro só vai para o log.
- **As rotas `/api/conversas/*`:**
  - `lista` (com `busca`; e `atual`);
  - `abrir`: nunca no meio de uma resposta (409); troca para o aliado da conversa, ou avisa se ele sumiu; sem a troca
    de aliado, 409 com o caminho; as mídias que ainda existem são registradas de novo por `registrarMidia`;
  - `renomear`, `fixar`, `exportar` (o Markdown pelo `paraExibicao`) e `apagar` (a aberta vira nova).
- **O que começa uma conversa nova:** `/api/limpar`, `/api/aliado` e apagar a aberta (a de antes fica guardada).
  `/api/historico` traz `conversa`.
- **`/api/plugins/lista` e `/api/plugins/ligar`:** ligar nunca no meio de uma resposta, o sensível só com `confirmado`,
  e o id passa por `^[a-z_]{2,30}$`.
- **A página `/plugins`** está no `ARQUIVOS`, no `endereco()`, no `PAGINAS` do `siteComando` e no cache do service
  worker.

## A página do chat

- **`chat.html`:**
  - a lista do lado (`#lateral`): "Nova conversa", a busca, a lista e, no fim, as páginas e os Plugins;
  - o ☰ no topo e o `<dialog>` de cada conversa (renomear, fixar, exportar, apagar);
  - a coluna da conversa virou `.principal`.
- **`chat.css`:**
  - a lista de 272 px no computador (o ☰ esconde, lembrado no `localStorage`);
  - no celular, a lista desliza por cima, com o fundo escuro; os grupos e o item aberto marcado.
- **`chat.js`:**
  - `carregarConversas` (com o pedido mais novo ganhando) e os grupos por dia (`grupoDe`);
  - `abrirConversa`, `menuDaConversa` e o exportar por Blob;
  - o título da aba, e o evento `conversa`;
  - a busca com espera de 250 ms;
  - Esc e o fundo fecham a lista.
- **A página de voz:** o "Limpar" virou "Nova conversa".

## Os plugins (`src/plugins.js`)

- **`CATALOGO`:** 18 plugins com nome, descrição, as ferramentas, `sensivel` e o `aviso` do que muda. O teste confere
  que ele cobre cada ferramenta sob demanda uma vez.
- **As funções:**
  - `lista()`: ligado, em parte, desligado;
  - `ligar(id, ligado, { confirmado })`: só mexe nas ferramentas daquele plugin no `ferramentasExtras`;
  - `conectores()`: o nome, o tipo e se está ligado, nada do comando, das variáveis ou do endereço;
  - `skills()`.
- **A página (`plugins.{html,css,js}`):**
  - interruptores com `role="switch"`;
  - o `<dialog>` do sensível;
  - "Conversar" com um aliado, que volta ao chat com ele;
  - tudo por `textContent`.

## Os comandos

- **`src/conversasCommands.js`:** `gemini-code conversas` (listar, `--buscar`, ver, exportar com `wx`, renomear, fixar,
  soltar, apagar), com o nome passando pelo `paraExibir` na pergunta.
- **`src/pluginsCommands.js`:** `gemini-code plugins` (a lista, ligar e desligar; o sensível mostra o aviso e
  pergunta).
- **Os dois** estão no bin, sem pedir a chave de segurança.

## As janelinhas (`<dialog>`) com toques rápidos

- **O problema:** o Chrome dispara o `close` de um `<dialog>` numa tarefa depois do clique. As páginas punham um
  `close` com `{ once: true }` a cada vez que abriam. Se o diálogo abria de novo antes de o `close` chegar, o `close`
  atrasado:
  - respondia a pergunta nova (com `returnValue` vazio), e o "sim" da pessoa se perdia;
  - com a nova já respondida, dava à antiga o valor da nova (um "Cancelar" virava "Ligar").
  - No menu da conversa, o nome digitado se perdia.
- **A correção: `abrirDialogo(dlg, { antes, ler })`** em `comum.js`. Cada vez termina uma vez só:
  - um `close` que chega com o diálogo aberto de novo não conta;
  - abrir de novo com uma vez pendente termina essa antes, com o `returnValue` e os campos dela (`ler` roda antes de
    `antes` arrumar os campos da vez nova).
  - Devolve `{ valor, dados }`.
- **Onde:** plugins, menu da conversa do chat, Bíblia (confirmar), xadrez (promoção e nova partida) e automações
  (confirmar, tipo do nó, "Nova" e "Mais").
- **O teste do navegador** reproduz os casos (o pedido conta cada `/api/plugins/ligar`) e falha com o código antigo.

## O zoom das automações

O "Mais" (0.64.0) e o "+" do zoom tinham o mesmo id (`btn-mais`). O "+" ficava sem ação, e o "Mais" aproximava a tela.
O "Mais" agora é `btn-opcoes`. O teste confere que o "+" aproxima e que o "Mais" não mexe no zoom.

## Testes

- **`tests/conversas.test.js`** (17): o armazenamento, o site (guardar, nova, abrir com o aliado e as fotos,
  renomear, fixar, buscar, exportar, apagar, nunca no meio, o erro ao guardar), os plugins e os dois comandos.
- **`tests/conversasNavegador.test.js`** (2, num Chromium de verdade): a lista no computador e no celular, a página de
  plugins e os toques rápidos nas janelinhas.
