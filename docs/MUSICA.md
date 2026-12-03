# Estúdio de música — v0.67.0 (efeitos sonoros e música por descrição: v0.85.0)

```bash
gemini-code musica                              # abre o estúdio no navegador (ou: o ☰ do chat › Música)
gemini-code musica compor --estilo lofi --tom Am --escala menor --titulo "Chuva"   # grava .musica.json, .mid e .wav
gemini-code musica analisar gravacao.mp3        # volume, andamento, tom e melodia de um áudio (ou de um MIDI)
gemini-code musica teoria G maior               # a escala, os acordes do tom e as progressões
gemini-code musica acorde Am7                   # as notas de um acorde
gemini-code musica exportar chuva.musica.json   # uma música (.musica.json ou .mid) vira .mid e .wav
gemini-code media sound "chuva forte com trovão, 20 segundos" [pasta]      # um efeito sonoro, sem IA (v0.85.0)
gemini-code media music "bossa nova calma em lá menor, 30 segundos" [pasta]   # uma música por descrição, sem IA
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

## Efeitos sonoros (v0.85.0)

- **Feitos no aparelho, sem IA e sem crédito:** cada som é sintetizado pelo gemini-code (ruído filtrado, tons,
  parciais de sino e de madeira), num WAV estéreo de 44,1 kHz.
- **A lista:** chuva, trovão, vento, mar, fogueira, sino, campainha, notificação, bip, alarme, sirene, laser, moeda,
  pulo, explosão, aplausos, relógio, coração, pássaros, clique, whoosh, batida na porta, gota e ruído (branco, rosa
  ou marrom). "Tempestade" (ou "temporal") vira chuva forte, vento e trovão.
- **A descrição escolhe dessa lista:**
  - a força, perto de cada efeito: "chuva forte com trovão leve";
  - as vezes: "3 bips", "toc toc toc", "trovão 2 vezes" (1 a 20);
  - grave ou agudo, e o bpm do coração ("acelerado", "calmo") e do relógio;
  - a duração: "20 segundos", "meio minuto", "1 minuto" (0,1 a 60 s). Sem ela, cada efeito tem o seu tamanho;
  - até 4 efeitos juntos. Cada um entra na mistura pelo seu trecho mais alto, então um tique de relógio não some
    debaixo da chuva.
- **O que ele entendeu vem escrito:** "chuva forte + trovão, 20 s". O que não está na lista fica de fora ("chuva com
  cachorro latindo" faz só a chuva, e o texto mostra isso). Sem nenhum efeito da lista, é um erro com a sugestão mais
  perto ("quis dizer "trovão"?") e a lista do que ele sabe fazer. O erro nunca repete o seu texto.
- **A mesma descrição dá o mesmo som.**
- **Onde vai:**
  - `gemini-code media sound "..." [pasta]`: um .wav novo na pasta (sem ela, `./saida-media`);
  - a IA, pela ação `efeito` da ferramenta `musica`: um .wav novo em `musicas/` do projeto, que aparece no chat do
    site para ouvir. O convidado do cowork não grava: a ferramenta só diz o que faria.
- **Nunca sobrescreve:** o mesmo nome vira `-2`, `-3`... e um link com o nome do arquivo não é seguido. A pasta da
  configuração do gemini-code (e o que é protegido) é recusada, e uma descrição que não serve não cria a pasta.

## Música por descrição (v0.85.0)

- **`gemini-code media music "..." [pasta]`:** a descrição vira as opções do "Compor um começo":
  - **o estilo:** pop, rock, funk, lo-fi, sertanejo, eletrônica, bossa nova ou calma. Um estilo que não existe aqui
    ("samba") usa o mais perto, com aviso;
  - **o tom e a escala:** "em lá menor", "Am", "F#m", "tom de ré", "key of C"; sem tom, o clima escolhe a escala
    ("triste" é menor);
  - **o andamento:** "140 bpm", ou o do estilo: mais rápido com "rápida" ou "agitada", mais lento com "lenta" ou
    "devagar" ("alegre" e "animada" escolhem a escala maior, sem mudar o andamento);
  - **o tamanho:** a duração pedida vira compassos inteiros ("15 segundos" a 100 bpm são 6 compassos, 14 s).
- **Sai:** .wav, .mid e .musica.json novos (abra o .musica.json no estúdio para mudar as notas).
- **Exemplo:** "bossa nova calma em lá menor, 30 segundos" vira "Bossa nova, Lá menor, 120 bpm, 15 compassos (30 s)".

Os dois comandos não pedem a senha da chave e funcionam no modo solo: não usam nenhuma IA.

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
- **Efeitos sonoros (v0.85.0),** medidos no próprio áudio (`tests/efeitosSonoros.test.js`):
  - **as notas:** o bip em 1000 Hz (grave 500, agudo 2000); o sino em Dó 5; a campainha Mi 5 e depois Dó 5; a
    notificação Sol 5 e depois Dó 6; a moeda Dó 6, Mi 6 e Sol 6;
  - **a altura que anda:** o laser desce; o pulo e a gota sobem; a sirene sobe e desce (650 a 1350 Hz);
  - **o ritmo:** o relógio, um tique por segundo (meio segundo a 120 bpm); o coração, tum-tá a 70 bpm (120 quando
    acelerado); o alarme, 4 bips por ciclo; a porta, 3 batidas;
  - **a cor do ruído:** a energia de cada oitava sobe 3 dB no branco, fica igual no rosa e cai no marrom;
  - **o estéreo:** o whoosh passa da esquerda para a direita, a chuva é larga e o bip fica no meio;
  - **todo efeito:** sem valor inválido nem nível DC, começa e termina no zero, e o pico fica em -1 dBFS;
  - **o tempo:** aqui (4 núcleos), uma tempestade de 60 s fica pronta em 1,5 s, e 4 efeitos juntos por 60 s em 3,4 s.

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
- **Os efeitos (v0.85.0) são sintetizados, não gravados:** soam como os efeitos de um sintetizador, não como uma
  gravação de verdade. Eles foram conferidos por medidas no áudio (notas, ritmo, cor do ruído, estéreo); daqui
  ninguém ouviu. Só os efeitos da lista existem, e a descrição é lida em português (com poucas palavras em inglês,
  como "storm").
- **Enquanto o efeito é feito** (de menos de 1 s até uns 4 s num efeito longo de 60 s), o gemini-code espera. Num
  celular mais lento, demora mais.
