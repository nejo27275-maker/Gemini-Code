# Estúdio de música — v0.67.0

```bash
gemini-code musica                              # abre o estúdio no navegador (ou: o ☰ do chat › Música)
gemini-code musica compor --estilo lofi --tom Am --escala menor --titulo "Chuva"   # grava .musica.json, .mid e .wav
gemini-code musica analisar gravacao.mp3        # volume, andamento, tom e melodia de um áudio (ou de um MIDI)
gemini-code musica teoria G maior               # a escala, os acordes do tom e as progressões
gemini-code musica acorde Am7                   # as notas de um acorde
gemini-code musica exportar chuva.musica.json   # uma música (.musica.json ou .mid) vira .mid e .wav
```

O estúdio tem três abas: **Criar**, **Copiar instrumento** e **Ver música**. Tudo roda no navegador do aparelho:
tocar, gravar e medir funcionam até com o gemini-code desligado (o app instalado guarda a página). Só a IA precisa do
gemini-code rodando.

## Criar

- **A música:** o nome, o andamento (bpm), quantos compassos, os tempos por compasso, o tom e a escala. As linhas das
  notas do tom ficam mais claras no quadriculado.
- **As faixas:** até 8. Cada uma tem um instrumento, o volume e o botão de mudo (M).
  - **Os instrumentos:** piano, piano elétrico, sintetizador, baixo, cordas (pad), violão, sino, bateria e o
    instrumento copiado de uma gravação.
  - **O som:** todos são sintetizados pelo próprio gemini-code. É o mesmo som na página, no WAV exportado e no
    terminal.
- **O quadriculado:** o teclado do piano em pé e o tempo deitado; na bateria, as peças (bumbo, caixa, aro, palmas,
  chimbal fechado e aberto, tom e prato).
  - Toque num quadrado para pôr a nota (e ouvir); toque de novo para tirar.
  - A duração da nota nova é escolhida em "Nota de" (1 passo a 4 tempos).
  - ▲ e ▼ mudam as oitavas; ‹ e › mudam os compassos.
  - **Repetir →** copia as notas da faixa nos compassos mostrados para os próximos (a música cresce, se precisar).
  - **↶ e ↷** desfazem e refazem (também Ctrl+Z e Ctrl+Shift+Z), até 40 passos, inclusive trocar a música inteira.
- **Tocar:** o botão do topo (ou a barra de espaço). O passo que toca fica marcado, e as barras mostram as
  frequências. Mudar uma nota tocando faz a música recomeçar do mesmo ponto. "Repetir" toca em loop.
- **Compor um começo…:** bateria, baixo, acordes e uma melodia no estilo escolhido: pop, rock, funk, lo-fi,
  sertanejo, eletrônica, bossa nova ou calma. Depois é só mudar as notas do seu jeito.
- **Abrir:** uma música salva (.json) ou um arquivo MIDI (.mid).
- **Exportar:**
  - **WAV:** o áudio, para ouvir e mandar;
  - **MIDI:** para outro programa de música, com os instrumentos do General MIDI e a bateria no canal 10;
  - **.musica.json:** para abrir aqui de novo.
- **A música aberta** fica guardada no navegador.

## Copiar instrumento

- **Grave 3 segundos** de uma nota do seu instrumento (violão, teclado, flauta, um copo, a sua voz cantando "aaa"),
  ou escolha um áudio.
- **A página acha a nota** em que o som está, por exemplo "Lá 2 (+2 cents)". Teste no teclado de duas oitavas e toque
  em **Usar na música**: o som vira uma faixa que toca qualquer nota, mais aguda ou mais grave.
- **Percussão:** um som sem nota definida (uma palma, um tambor) toca como foi gravado.
- **A gravação fica só neste aparelho:** na música salva no navegador e nos arquivos que você exportar.
- **Isto copia o timbre de UMA nota:** não fala palavras novas e não serve para imitar a voz de ninguém. Use o seu
  instrumento, a sua voz ou um som que você pode usar.

## Ver música

- **Abra um áudio** (MP3, WAV, OGG, M4A...). A página mostra:
  - a onda e o espectrograma (as frequências ao longo do tempo);
  - a duração, o volume médio e o pico;
  - o andamento, com a alternativa: "≈ 100 bpm (ou 200)";
  - o tom, com o relativo: "≈ Dó maior (ou Lá menor)".
- **A melodia:** de uma voz ou de um instrumento sozinho, a página tira as notas, e **Levar a melodia para o editor**
  cria uma faixa com elas, no andamento medido.
- **Cantar uma melodia (até 15 s):** cante, assobie ou toque. Toque no botão de novo para parar antes. As notas vão
  para o editor do mesmo jeito.
- **Um arquivo MIDI** abre direto no editor.

## A IA

Na página, o botão **IA** abre a conversa. A IA vê a música aberta (o som de um instrumento copiado não vai: só a nota
dele).

- **"Componha uma música…":** ela usa a ferramenta `musica`.
  - **compor:** o estilo, o tom, os acordes ("C G Am F") e a melodia em texto ("E5:4 D5:2 C5:2 -:4");
  - **propor:** a música inteira, nota por nota.
- **A música que ela fizer** aparece com **Ouvir** e **Usar esta música**. Trocar a aberta pergunta antes, e o ↶
  desfaz.
- **Acordes e escalas:** a ferramenta dá a conta certa (a ação "teoria"), sem inventar.
- **Músicas originais:** a IA não copia a melodia nem a letra de uma música conhecida.
- **Fora do estúdio:** a ferramenta é sob demanda. Ligue o plugin **Estúdio de música** para usar no chat comum.

## Medido

A análise foi conferida em sons gerados pelo próprio estúdio, com a resposta conhecida (`tests/musica.test.js`):

- **Altura (YIN):** de 80 a 900 Hz, com erro menor que 5 cents. O instrumento copiado de um violão em Lá 2 achou
  "Lá 2 (+2 cents)".
- **Andamento:** 85, 100, 120 e 140 bpm, com erro de até 2 bpm (ou na alternativa, o dobro ou a metade).
- **Tom:** os tons maiores das músicas de teste, certos. Numa progressão que serve aos dois (Lá menor e Dó maior usam
  as mesmas notas), o outro aparece como alternativa.
- **Melodia:** a mesma frase tocada no sintetizador, no piano e no violão volta nota por nota, inclusive notas
  repetidas. Uma voz cantarolando com vibrato também.
- **MIDI:** de ida e volta, as mesmas notas. 3 mil arquivos MIDI estragados nunca travam o leitor.

## Limites

- **Música inteira com banda:** a melodia sai em pedaços (normalmente pega o baixo ou a voz mais forte). O andamento e
  o tom são estimativas.
- **Instrumentos sem nota clara** (um sino de verdade, um gongo) podem ser lidos uma oitava abaixo ou acima.
- **O instrumento copiado** toca a gravação mais rápida ou mais lenta. Muito longe da nota gravada (mais de uma
  oitava), o som fica diferente, como num sampler simples.
- **A gravação pela página** usa o MediaRecorder do navegador. Sem ele, grave com o gravador do celular e abra o
  arquivo.
- **No celular,** o som só toca depois de um toque na tela (regra dos navegadores).
- **Não foi testado num celular de verdade:** os testes rodam no Chromium e no Node, com sons gerados.
