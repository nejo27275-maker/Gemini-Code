# Entrega v0.67.0 — o estúdio de música e a foto clara

## O núcleo da música (`src/site/publico/musica-nucleo.js`, o mesmo na página, no Worker e no Node)

- **`validarMusica`** confere toda música de fora (a página, o `localStorage`, um .json ou .mid, a IA, a API):
  - só os campos conhecidos;
  - números com limite, textos sem controles nem bidi;
  - até 8 faixas e 2000 notas;
  - a nota fora da música sai, e a mesma nota no mesmo passo fica uma.
  - O som do instrumento copiado (`validarAmostra`) é PCM de 16 bits em base64 conferido, de até 3 s.
- **A teoria:**
  - `notaDoNome` e `nomeDaNota` (com bemol nos tons de bemol);
  - `acorde` (o nome como foi escrito: Bbmaj7 fica Bbmaj7);
  - `notasDaEscala`, `campoHarmonico` (com ou sem sétimas) e `PROGRESSOES`.
- **`compor`:** bateria, baixo (a fundamental do acorde), acordes e melodia em 8 estilos, com os acordes e a melodia
  em texto. A mesma semente dá a mesma música.
- **O som (`renderizar`):**
  - piano (harmônicos com inarmonicidade), piano elétrico e sino (FM), sintetizador, baixo e pad (dente de serra
    polyBLEP com filtro), violão (Karplus-Strong), bateria (8 peças sintetizadas) e a amostra (reamostrada pela nota
    base);
  - o ruído vem de um sorteio com semente;
  - o volume final desce junto se passar de 0,89.
- **WAV e MIDI:**
  - `wav`/`lerWav`: PCM 8, 16, 24 ou 32 bits, ou ponto flutuante;
  - `midi`/`deMidi`: o formato 1, os programas General MIDI e a bateria no canal 10.
  - `deMidi` lê arquivo de fora com cada leitura conferida, e limites de faixas, eventos e notas.
- **A análise:**
  - `yin` (a altura);
  - `andamento` (o fluxo do espectro em autocorrelação, com a alternativa do dobro ou da metade);
  - `tomDoCroma` (os perfis de Krumhansl-Kessler, nos picos do espectro, o grave pesando o dobro, e o segundo
    candidato);
  - `melodia`: a altura alisada, cortada no pulo de meio tom, no silêncio ou num ataque novo (a nota repetida). O
    ataque de um instrumento lido na oitava errada é juntado à nota vizinha.
  - `criarAmostra`: o começo do som, até 3 s, o fim suave e a nota pela mediana das alturas firmes.
- **`trabalhar`:** o Web Worker da página (renderizar, prévia, espectro, analisar e amostra).

## A página (`/musica`)

- **Criar:**
  - a música e as faixas (instrumento, nome, volume, mudo);
  - o quadriculado em botões (piano em pé, ou as peças da bateria), de dois em dois compassos, com as linhas do tom;
  - a prévia ao pôr a nota;
  - tocar (o buffer feito no Worker, o passo marcado, as barras de frequência, o loop, recomeçar do mesmo ponto
    depois de mudar);
  - "Repetir →", desfazer e refazer (40 passos);
  - compor, abrir e exportar.
- **Copiar instrumento:** gravar (MediaRecorder, 3 s; o microfone é solto no fim) ou abrir um áudio; a nota achada, a
  onda, o teclado de teste e "Usar na música".
- **Ver música:**
  - a onda e o espectrograma (64 faixas em escala logarítmica, normalizado pelo mais forte);
  - os números;
  - a melodia para o editor;
  - "Cantar uma melodia" (até 15 s; tocar de novo para antes);
  - o MIDI no editor.
- **A IA:**
  - a música aberta vai junto (o som do instrumento copiado não vai);
  - a composta aparece com "Ouvir" e "Usar esta música" (trocar pergunta, e o desfazer volta).

## O servidor, a ferramenta e o comando

- **O site:**
  - serve `/musica`, `/musica.js`, `/musica.css`, `/musica-nucleo.js` e `/icone-musica-192.png`;
  - `contextoDaMusica` e `MARCA_MUSICA` levam a música para a IA e a tiram do histórico;
  - liga a `musica` (`LIGAVEIS_NA_SESSAO`);
  - repassa o evento `musica` (`src/musica/eventos.js`), conferido.
- **A ferramenta `musica`** (nova, sob demanda, e o plugin "Estúdio de música"):
  - compor e propor (aparecem no estúdio; "salvar" grava em `musicas/`), teoria e analisar;
  - o convidado não grava e só analisa arquivos dentro do projeto.
- **`src/musica/arquivos.js`:**
  - a pasta `musicas` (sem link, fora do protegido);
  - os três arquivos novos com o mesmo número;
  - ler um áudio: WAV pelo núcleo, o resto pelo ffmpeg (entrada `file:`, saída temporária nova, `video.rodar`).
- **O comando** `gemini-code musica` (sem subcomando abre a página): compor, analisar, teoria, acorde e exportar.
- **Os atalhos:** o "Música" na lista do chat, o manifesto, o service worker (cache 0.67.0), o Termux:Widget e o APK
  (`AbrirMusica`, versão 67).

## A foto clara (`src/clarear.js`)

- **`medir`:** uma passada do ImageMagick, com o tamanho, a miniatura RGBA e o recorte do centro.
- **Os medidores:**
  - `medirMiniatura`: a luz, os extremos de 0,1%, a cor e a transparência;
  - `medirRuido`: o resto do plano por bloco de 8x8, o percentil 25;
  - `zonas`: as células escuras e claras.
- **`receita`:**
  - o granulado (`-selective-blur`, pelo granulado que vai aparecer);
  - a luz (`-level` com o branco no ponto mais claro da foto apagada, o véu e o gama pela mediana);
  - o contraluz (Multiply e Plus);
  - a cor (a saturação que o gama tira, simulada na miniatura);
  - a nitidez.
- **`resumo`:** o antes e o depois.
- **A ferramenta, o comando e o `ajustar --melhorar`:** a intensidade (leve, normal ou forte).

## Testes

- **`tests/musica.test.js`** (23):
  - a validação, a amostra, a teoria e o compositor;
  - o som (a nota certa de cada instrumento), o instrumento copiado, WAV e MIDI de ida e volta;
  - 3 mil MIDIs estragados;
  - a análise: a altura, o andamento, o tom, a melodia com notas repetidas e uma voz com vibrato;
  - o Worker e o resumo;
  - a ferramenta: a pasta como link, o convidado e o MP3 com o ffmpeg de verdade;
  - o comando e o site.
- **`tests/musicaNavegador.test.js`** (3, no Chromium):
  - notas, compor, tocar e exportar (o arquivo baixado conferido);
  - abrir MIDI, copiar instrumento, ver música e recarregar;
  - a IA e o celular;
  - desfazer, repetir e cantar com um microfone de mentira.
- **`tests/clarear.test.js`** (15):
  - as medidas e a receita;
  - o `-clamp` depois de cada conta e os canais;
  - o ImageMagick de verdade em cenas com a verdade conhecida: escura, boa, contraluz, névoa, PNG transparente,
    1 pixel e GIF.

## Fora desta entrega

- **Copiar rosto, corpo e voz de uma pessoa:** não foi feito, porque serve a golpes (o "falso parente" ou o vídeo
  falso). O instrumento copiado só pega o timbre de uma nota.
- **Avisos de blitz:** não foram feitos (veja a resposta na conversa).
