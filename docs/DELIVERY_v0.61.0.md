# Entrega v0.61.0 — xadrez que joga e ensina

## O motor (`src/site/publico/xadrez-motor.js`)

- **Um arquivo só (UMD):** `window.XadrezMotor` na página, o mesmo arquivo num Web Worker (`onmessage` →
  `responder`), e `require` no Node.
- **As regras:**
  - casas de 0 (a8) a 63 (h1); um lance é um inteiro (de, para, promoção, marcas);
  - `fazer`/`desfazer` com hash Zobrist incremental;
  - roque (sem passar por casa atacada), en passant, promoção;
  - `situacao`: mate, afogamento, 50 lances, repetição tripla, material insuficiente.
  - Conferido pelo `perft` em seis posições de referência.
- **A notação:**
  - `san` em português (R D T B C) e em inglês, com a desambiguação e o +/#; `uci`;
  - `lerLance` aceita SAN nos dois idiomas, UCI, "e2-e4", roque com zero, a letra da peça em minúscula e a captura de
    peão sem o "x". `preferir: 'en'` vale para o PGN.
  - `paraPgn`/`dePgn` (comentários, variantes e NAGs ignorados; a tag FEN respeitada).
- **A busca:** `buscar` faz aprofundamento iterativo com alfa-beta (negamax), quiescência, tabela de transposição
  (com limite), lances matadores, histórico, extensão de xeque e corte por tempo.
  - `lanceDaMaquina` tem 8 níveis (`NIVEIS`), e os baixos erram com ruído e sorteio.
- **O professor:**
  - `explicar` diz o que o lance faz (`deQuem: 'adversario'`: o que a máquina deixou sem defesa vira uma chance);
  - `avaliarLance` dá a classe e o melhor, junto com a armadilha conhecida;
  - também há `dica` (três passos), `analisar` (as melhores linhas) e `notaEmPalavras`.
- **O conteúdo:** `ABERTURAS`, `ARMADILHAS` (cada uma com a linha da refutação), `LICOES` e `PROBLEMAS`.
- **`responder`:** o pedido de cálculo. É o mesmo no Worker, na página sem Worker e no servidor.
  - O FEN passa por `deFen`, e os números são limitados.
  - O histórico só vale se terminar na posição.

## A página (`src/site/publico/xadrez.{html,css,js}`)

- **O tabuleiro:**
  - 64 botões (com rótulo para leitor de tela) e o mesmo desenho de peça para as duas cores, pintado pelo CSS;
    `U+FE0E` evita o emoji;
  - as peças crescem com o tabuleiro (`cqw`);
  - setas em SVG por `createElementNS`.
- **O jogo:** tocar e arrastar (pointer events com captura) ou o teclado; a promoção por `<dialog>`; dois Web Workers
  (a máquina e o professor); uma "geração" descarta a resposta atrasada; a partida fica no `localStorage`.
- **A IA:**
  - manda `xadrez: { fenInicial, lances (UCI), modo, cor, nivel, vista?, problema? }`;
  - os eventos `xadrez` passam por `mostrarDaIA` (UCI, casas e título conferidos) antes de virar setas.
- **No chat:** o botão "Xadrez". `sw.js` guarda as páginas do xadrez (joga sem o servidor), e o manifesto tem o
  atalho "Xadrez".

## O servidor e a ferramenta

- **`src/site/servidor.js`:**
  - as rotas `/xadrez`, `/xadrez.js`, `/xadrez.css` e `/xadrez-motor.js`;
  - `contextoDoXadrez` refaz a partida pelo motor e escreve o contexto (os últimos 120 lances numerados, a abertura,
    o tabuleiro em letras); `MARCA_XADREZ` some do `/api/historico`;
  - `ligarFerramenta('xadrez')`; o evento `xadrez` só enquanto a página de xadrez pergunta;
  - `endereco('/xadrez')`.
- **`src/xadrez/calcular.js`:**
  - a busca num worker_thread (o próprio arquivo) com `resourceLimits`, prazo e `signal`;
  - registrada em `src/emAndamento.js`, que ganhou `acompanharTarefa`: o Ctrl+C e o "Parar" cortam.
- **`src/xadrez/eventos.js`:** `mostrar`/`observar`.
- **`src/tools/xadrezTools.js`:** a ferramenta `xadrez` (sob demanda). Ações: `analisar`, `avaliar_lance`, `dica`,
  `explicar`, `legais`, `jogar`, `lance_da_maquina`, `abertura`, `pgn`, `problemas`, `problema`, `conferir`,
  `licoes`, `licao` e `mostrar`.
- **`src/tools/index.js`:** `xadrez` em `SOB_DEMANDA` e em `LIGAVEIS_NA_SESSAO`.
  - `src/personalAgents.js` ganhou o preset `xadrez` (`xadrez`, `web_fetch`).
  - `src/permissions.js` usa o texto `"<acao> <lance|id>"`.

## O terminal

- **`src/xadrezCommands.js`:**
  - `jogar`: o tabuleiro com cor de fundo (256 cores; sem cor, letras), professor, dica, voltar, analisar, virar e
    PGN; para depois de três respostas vazias;
  - também `analisar`, `problemas`/`problema` (os resolvidos em `~/.gemini-code/xadrez-resolvidos.json`),
    `licoes`/`licao` e `aliado`.
- **`bin/gemini-code.js`:**
  - `xadrez`/`chess` sem subcomando abrem a página;
  - os subcomandos não pedem a chave de segurança (`xadrezUsaModelo`).
- **`src/terminalColors.js`:** `ativo`.
- **`src/siteComando.js`:** a página `/xadrez`.

## Testes

- `tests/xadrez.test.js` (21) e `tests/xadrezNavegador.test.js` (2, num Chromium de verdade).
- `tests/siteMidia.test.js`: a lista `LIGAVEIS_NA_SESSAO` agora tem `xadrez`.
