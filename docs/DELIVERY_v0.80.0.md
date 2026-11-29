# Entrega v0.80.0 — a auditoria vai mais fundo: o teclado, a tela de 320 px, os títulos e as páginas em uso

Pedido: "continua de onde parou, melhora ainda mais, deixa perfeito". A auditoria da 0.79.0 olhava as páginas
recém-abertas. Agora ela também:

- abre os diálogos, escolhe, joga, toca e monta;
- anda pela página só com o Tab;
- testa a tela de 320 px (WCAG 1.4.10);
- confere os títulos e as regiões.

## O que ela achou e foi corrigido

- **Xadrez (`xadrez.css`):** a nota do lance ("Ótimo lance!", e as marcas "?!", "?", "??" na lista) tinha 2,9:1 no
  claro e 4,4:1 no escuro.
  - **No claro:** os tons escuros `#166534`, `#3f6212`, `#854d0e`, `#9a3412` e `#b91c1c`.
  - **No escuro:** os claros `#4ade80`, `#a3e635`, `#facc15`, `#fb923c` e `#f87171`.
  - Todos passam de 4,5:1 no fundo onde aparecem.
- **Automações:**
  - **o ícone de cada nó** (`automacoes.js`) escolhe texto branco ou quase preto com `G.textoSobre(cor)` (o "!" branco
    no âmbar tinha 2,15:1, e o "⇄" no azul-claro e o "◈" no verde também ficavam abaixo de 4,5:1);
  - **os botões de variável** (`{{agora.data}}`) com 28 px de altura (eram 22);
  - **no celular,** o título saía da vista com `display: none`, que o tirava também do leitor de tela. Agora fica só
    para o leitor.
- **Design:**
  - **a caixa "Com sombra"** (e as outras linhas do painel) com 32 px de altura (tinha 18);
  - **os botões de alinhar no quadro** de um símbolo só ("⤒") com 32 px de largura (tinham 23);
  - **o nome do design** mostra o foco do teclado com a borda da cor de destaque (antes, um cinza igual ao do mouse por
    cima);
  - **a página** ganhou um título principal (`h1`, só para o leitor de tela), e os grupos do painel viraram `h2`
    (eram `h3`, pulando um nível).
- **Voz (`index.html`, `app.css`):** a marca "Gemini Code, modo voz" virou o `h1` da página, com o mesmo visual. A
  caixa de mensagem mostra o foco do teclado (a borda ciano).
- **Música (`musica.css`):** o "Abrir…", o "Escolher um áudio…" e o "Abrir um áudio ou MIDI…" são campos de arquivo
  invisíveis por cima do botão. O Tab parava neles sem contorno nenhum; agora o botão mostra o contorno
  (`:focus-within`).
- **As respostas da IA (`comum.js` `montarMarkdown`):**
  - **O problema:** um "## Título" virava `h4` logo depois do `h1` da página, e o leitor de tela achava que faltavam
    níveis.
  - **Agora:** os níveis que o texto usa viram h2, h3... na ordem, sem buracos. O tamanho na tela vem da classe
    `md-t1`/`md-t2`/`md-t3`, não da tag. O chat, a voz, os painéis da IA das outras páginas e a versão web ficaram com o
    tamanho de antes.
- **Treino (`treino.js`):** a vibração só é pedida depois de a pessoa tocar na página
  (`navigator.userActivation.hasBeenActive`). Antes, o Chrome recusava e escrevia um erro no console.
- **A cor do texto sobre uma cor** foi para `comum.js` (`G.textoSobre`), usada pela Música e pelas Automações.

## Os testes

- **`tests/auditoriaPagina.js`** (não é um teste: o código comum):
  - `auditar()`, agora com a tela de 320 px, os títulos e as regiões (um `main`, um `h1`, os níveis sem pular);
  - a camada por cima do fundo (`::before`/`::after`) entra na conta do contraste;
  - `criarSessao(nav)` com o Tab: ele desliga as transições por uma folha de estilo do próprio navegador e compara cada
    parada com como ela estava sem o foco.
- **`tests/paginasAuditoria.test.js`:** as 11 páginas e as 4 abas da versão web, agora também na tela de 320 px, com
  as checagens novas.
- **`tests/paginasEstados.test.js` (novo):**
  - **os estados** (17 no total):
    - a conversa aberta na voz;
    - o menu de uma conversa e a chave colada no chat;
    - ligar um plugin sensível;
    - o "Testar tudo" com os quatro resultados;
    - um retângulo selecionado (desenhado com o mouse de verdade);
    - o xadrez depois de um lance e nas abas;
    - a música com notas e nas abas;
    - os modelos e um modelo aberto com um nó escolhido;
    - o treino montado, rodando e o de futebol;
  - **as combinações:** celular e computador, claro e escuro;
  - **dados limpos:** cada estado começa sem o que o anterior guardou.
- **`tests/paginasTeclado.test.js` (novo):** o Tab em todas as páginas e na versão web, no computador e no celular.
  - **Cada parada:** visível, na tela, fora de `aria-hidden` e de `inert`, e com um sinal de foco.
  - **Não é foco preso:** um campo de data, que passa por dia, mês e ano.
- **Conferido que pegam:**
  - com o verde antigo do xadrez, o teste dos estados falha com "contraste 2.89:1";
  - sem o foco da caixa da voz, o do teclado falha com "sem sinal de foco".
- **Ajustado:** `tests/design.test.js`, com a versão do APK.
- **As suítes inteiras:** 1678 testes no Node 22, no Node 24 e no fuso de São Paulo.
  - 1677 passam e nenhum falha.
  - 1 é pulado: o da pasta sem permissão, que só vale fora do root.
  - Os testes de navegador rodaram de verdade nas três, não foram pulados.
  - O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.
- **Os prints de antes e depois** no celular: a nota do lance, o ícone do nó "Avisar", os botões de variável e o foco
  na caixa da voz.

## Limites

- **A auditoria confere o que dá para medir** (contraste, tamanho, nomes, foco, títulos, erros), não se a tela está
  bonita.
- **Os estados são os 17 da lista.** Um menu ou diálogo fora dela só é conferido pelos prints.
- **O sinal de foco** é "algo mudou no elemento ou num pai". Não mede se o contorno tem contraste (WCAG 2.4.13, AAA).
- **O leitor de tela de verdade** (TalkBack no Android) não foi testado. A auditoria confere a estrutura que ele usa.
- **O celular de verdade** não foi testado, nem o Node 20, e o CI do GitHub não roda (cobrança da conta).
