# Holograma de pirâmide (v0.56.0)

O celular fica deitado, com a tela para cima, e uma pirâmide transparente fica em pé no centro da tela. Cada lado da
pirâmide reflete um pedaço da tela, e a imagem parece flutuar lá dentro. O gemini-code faz as três partes:

- **a imagem certa** a partir de uma foto ou de um vídeo seu (quatro vistas em volta do centro);
- **as medidas da pirâmide** para a sua tela, com um molde em tamanho real para imprimir;
- **o assistente em holograma**: no site, a esfera do modo voz aparece em quatro vistas e conversa com você.

Tudo roda no aparelho, sem IA e sem custo. Fotos usam o ImageMagick e vídeos usam o ffmpeg.

## Fazer o holograma

```bash
gemini-code holograma logo.png                 # a foto vira logo-holograma.png
gemini-code holograma logo.png --girar         # um vídeo com a foto girando (logo-holograma.mp4)
gemini-code holograma danca.mp4                # o vídeo vira danca-holograma.mp4 (com o som)
```

- **`--girar`** (só foto): a foto gira como um cartão, uma volta a cada 4 segundos. `--segundos` escolhe a duração do
  vídeo (de 2 a 60; o padrão é 8).
- **`--borda suave|reta`:** com `suave` (o padrão), a beirada da imagem some no preto, e ela deixa de parecer um
  quadrado solto no ar. `reta` mantém a imagem inteira.
- **`--lado`:** o tamanho do quadrado em pixels (de 360 a 2160; o padrão é 1080).
- **`--saida`:** o nome do arquivo novo. O gemini-code nunca sobrescreve: se o nome existir, ele cria `-2`, `-3`...
- **Fundo preto fica melhor.** No holograma, o preto não aparece: é "nada". Um logo com fundo transparente já sai
  sobre preto. Uma foto comum aparece como um retângulo flutuando.
- **A localização da foto sai** (EXIF/GPS), como nas outras edições.

## A pirâmide

```bash
gemini-code holograma molde --tela 6.5
```

`--tela` é o **lado menor** da tela, em centímetros (meça com uma régua; o padrão, 6,5 cm, serve para um celular
comum). O comando responde com as medidas e grava o molde:

```
Pirâmide para uma tela de 6,5 cm (o lado menor da tela):
  4 trapézios iguais de plástico transparente fino e liso (garrafa PET, tampa de embalagem, folha de acetato):
    lado menor 1,1 cm · lado maior 6,5 cm · altura entre os dois 3,8 cm (os lados inclinados medem 4,7 cm)
  Junte os quatro pelos lados inclinados com fita transparente. Montada, ela fica com 2,7 cm de altura.
```

- **O molde** (`molde-piramide.svg`): abra no navegador e imprima em 100%, sem "ajustar à página". A linha de
  conferência no topo mede 5 cm: confira com a régua.
  - **Até uns 10 cm de tela**, as quatro faces saem juntas, em leque: corte por fora, dobre nas linhas tracejadas e
    feche com fita.
  - **Até 27 cm** (tablets), sai uma face só: corte quatro iguais.
  - **Maior que isso** (uma TV deitada), não cabe numa folha: o comando dá só as medidas.
- **O material:** qualquer plástico transparente, fino e liso. Riscos e dobras aparecem no reflexo.
- **Sem impressora:** risque os quatro trapézios no plástico com a régua, pelas medidas.

## Ver

1. Deixe o ambiente escuro e o brilho da tela no máximo.
2. Abra o holograma em tela cheia e deite o aparelho, com a tela para cima.
3. Apoie a ponta **menor** da pirâmide no centro da tela (a boca maior fica para cima).
4. Olhe de lado, na altura da pirâmide, e não de cima. A imagem aparece flutuando lá dentro.

A foto parada pode apagar a tela depois de um tempo (é o descanso de tela do aparelho). O vídeo e o modo holograma do
site mantêm a tela acesa.

**Pelo site (v0.57.1):** cada foto e cada vídeo da conversa tem o botão **Tela cheia**. Ele abre a imagem num fundo
preto, na tela inteira, com a tela acesa; o vídeo fica repetindo, sem os controles por cima. É o jeito mais direto de
ver o holograma que o agente acabou de fazer: toque em "Tela cheia", deite o aparelho e ponha a pirâmide. Tocar na
tela (ou o gesto de voltar) fecha.

## O assistente em holograma (site)

```bash
gemini-code site --voz --abrir
```

No modo voz, toque em **Holograma**. A tela fica preta, a esfera aparece em quatro vistas e a tela não apaga. Ponha a
pirâmide no centro e **toque em qualquer lugar da tela para falar**. A esfera muda de cor e de ritmo enquanto ouve,
pensa e responde, e a resposta vem falada.

- **Sair:** o botão "Sair do holograma" no canto, ou o gesto de voltar do celular.
- **O que some da tela:** a caixa de texto, a resposta escrita e os outros botões. Cada luz a mais na tela vira um
  reflexo na pirâmide. A conversa continua guardada: ao sair, está tudo lá.
- **Quando o agente precisa de uma permissão,** o cartão aparece embaixo, fora do centro (que está coberto pela
  pirâmide).

## Pedindo para o agente

No chat ou no site, mande a foto ou o vídeo e peça: "faz um holograma dessa foto", "faz girando", "quais as medidas da
pirâmide para uma tela de 7 cm?". O agente usa a ação `holograma` da ferramenta `imagem` (foto) ou `video` (vídeo), e
o resultado aparece na conversa, com o botão Baixar.

## Por que cada vista está virada

A pirâmide tem os lados a 45°. O ponto da tela que está mais longe do centro aparece mais alto no reflexo. Por isso o
"lado de cima" de cada vista aponta para fora. E um espelho inverte a imagem. Por isso cada vista também está
espelhada. Assim um texto aparece legível de qualquer um dos quatro lados:

| Vista | Onde fica na tela | Como está virada |
|---|---|---|
| norte | em cima do centro | espelhada na horizontal |
| sul | embaixo | espelhada na vertical |
| oeste | à esquerda | transposta (trocam linhas e colunas) |
| leste | à direita | transposta pela outra diagonal |

Muitos vídeos prontos de holograma só giram cada vista. Neles um texto aparece espelhado.

Os testes conferem essa conta com um "observador" simulado: a tela deitada, os quatro lados a 45° e o reflexo de cada
ponto. Depois conferem, com o ImageMagick e o ffmpeg de verdade, que cada ponto da foto e do vídeo cai onde a conta
manda.

## Limites

- **Não testado num celular com uma pirâmide de verdade.** A conta do reflexo foi conferida por simulação, e os
  arquivos foram conferidos pelos pixels.
- **É um reflexo, não um holograma de laboratório.** Quem olha de cada lado vê a mesma imagem plana, de frente. Não dá
  para dar a volta e ver as costas do objeto.
- **"Girar"** precisa de um ffmpeg recente (o do Termux é). Num ffmpeg antigo ele falha com o erro do próprio ffmpeg.
- **A tela acesa no site** depende do navegador (o Chrome tem). Sem isso, a tela apaga no tempo normal do aparelho.
