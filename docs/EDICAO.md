# Editar como um profissional: código, vídeo e foto (v0.50.0)

O gemini-code edita **código**, **vídeo** e **foto** do jeito de um profissional. Tudo roda no aparelho:

- código, com as ferramentas de arquivo;
- vídeo, com o ffmpeg;
- foto, com o ImageMagick.

Nada disso usa IA nem gasta a cota da sua chave.

## Código

| O que o agente faz | Por quê |
| --- | --- |
| **Lê antes de sobrescrever.** O `write_file` recusa sobrescrever um arquivo que o agente não leu nesta sessão, ou que mudou no disco depois da leitura. | Ele nunca apaga, sem ver, uma mudança que você fez no editor (ou que um comando fez). |
| **Mostra o que mudou.** Cada edição volta com o diff e os números de linha. | O agente confere o resultado sem ler o arquivo de novo, e você vê exatamente o que mudou. |
| **Confere a sintaxe** de `.js`, `.json`, `.py` e `.sh` depois de editar. | Se a edição quebrou o arquivo (e antes estava certo), ele fica sabendo na hora e corrige. |
| **Mantém o estilo do arquivo:** o fim de linha (CRLF do Windows) e o BOM. | Uma edição pequena não vira um arquivo inteiro "mudado" no git. |
| **Acha o trecho mesmo com espaço sobrando no fim da linha.** Quando não acha, mostra o trecho mais parecido, com os números de linha. | Menos tentativas erradas. |
| **Edita vários arquivos de uma vez** (`edit_files`). Ou tudo dá certo, ou nada é gravado. | Uma refatoração nunca fica pela metade. |
| **Roda os testes antes de dizer "pronto"** (v0.112.0). Se mudou código e não testou depois, o gemini-code roda as verificações do projeto. | Passou: a resposta diz o que foi conferido, sem gastar outro pedido. Falhou: o agente vê a saída e corrige, no máximo duas vezes. |
| **Revê o que mudou, quando você limita** (v0.112.0). Com "não mexa em mais nada", "só ali" ou "deixe o resto como está", ele vê no fim todas as linhas que mudou e desfaz o que você não pediu. | Trocar um número não troca também o mesmo número num comentário. |
| **Confere cada regra do pedido** (v0.112.0). Num projeto sem testes, com um pedido de várias exigências, ele roda casos diferentes do exemplo que você deu: o vazio, os limites, uma entrada errada. | Testar só o exemplo e dizer "pronto" foi a causa de três das quatro falhas da primeira medição (`docs/EVALS.md`). |
| **Acha os testes a partir de uma subpasta** (v0.112.0). Pedir para conferir `src` roda os testes do projeto dela, e a resposta diz qual pasta foi. | Antes, voltava "nenhum teste", como se o projeto não tivesse. |
| **Sabe quando não viu o arquivo inteiro** (v0.112.0). Um arquivo grande volta com o começo, o mapa das funções com as linhas e o aviso do que falta. | Antes, um arquivo grande chegava cortado sem dizer, e podia ser regravado sem o fim. |

Detalhes:

- **Conferir a sintaxe só analisa.** O código não roda:
  - JavaScript: `node --check`;
  - Python: `ast.parse`;
  - shell: `bash -n`.
- **Conferidores confiáveis:** o `python3` e o `bash` vêm das pastas do sistema, nunca de uma pasta onde o agente grava.
- **Desligar a conferência da sintaxe:** `gemini-code config set-conferir-sintaxe off`.
- **Os testes antes de encerrar:**
  - rodam com as mesmas permissões, a mesma sandbox e a mesma pergunta de sempre (uma vez por pasta);
  - os tipos de projeto reconhecidos: Node (npm, pnpm, yarn, bun e `node --test`), Python (pytest e unittest), Go, Rust, Java e Kotlin
    (Maven e Gradle), PHP, Ruby, .NET, Deno, Dart e Flutter, Swift, Elixir e um `make test`. Os testes de verdade daqui rodaram com
    Node, Python, Go, Rust, Maven e make; os outros são só reconhecidos pelos arquivos;
  - com "não rode os testes" no pedido, não rodam;
  - `gemini-code config set-conferir off` desliga os testes e a revisão do que mudou.
- **Desfazer:** `/rewind` no chat volta o último turno; `gemini-code backups ARQUIVO` lista as cópias de antes.
- **Aprovar cada edição:** com `/passo` ligado no chat, antes de gravar o agente mostra o diff de verdade, com números de
  linha, e pergunta. Num arquivo de segredo do gemini-code, a prévia nunca mostra o conteúdo.

## Vídeo: `gemini-code video editar`

A receita inteira é aplicada numa passada só:

```bash
gemini-code video editar viagem.mp4 \
  --cortar 0:05-0:35 --formato reels --cor quente \
  --texto "Fim de semana na praia" --posicao-texto topo --fundo \
  --legenda falas.srt --musica fundo.mp3 --marca logo.png --fade 0.5
```

| Opção | O que faz |
| --- | --- |
| `--cortar 0:05-0:35` | Mantém só esse trecho (também `5-35` ou `0:05 até 0:35`). |
| `--formato reels\|feed\|quadrado\|youtube` | Reels/TikTok/Shorts/Stories em 9:16 (1080x1920), feed do Instagram em 4:5, quadrado em 1:1, YouTube em 16:9. |
| `--enquadrar fundo-desfocado\|preencher\|barras` | Como caber no formato. O padrão põe o próprio vídeo, desfocado, no fundo. |
| `--cor natural\|vivo\|quente\|frio\|cinema\|pb\|vintage\|dramatico` | Cor pronta. Para ajuste fino: `--brilho -1..1`, `--contraste 0..3`, `--saturacao 0..3`. |
| `--texto "…"` (pode repetir) | Texto na tela, quebrado em linhas e centralizado. `--posicao-texto topo\|centro\|baixo`; `--fundo` põe uma faixa escura atrás. |
| `--legenda falas.srt` | Queima a legenda no vídeo (`.srt`, `.vtt` ou `.ass`). Os tempos são os do vídeo **original**: o corte e a velocidade são aplicados na legenda também. |
| `--musica fundo.mp3` | Música de fundo. Quando alguém fala, ela abaixa sozinha. Volume: `--volume-musica 0.25`. |
| `--marca logo.png` | Marca d'água num canto (`--posicao-marca`). |
| `--velocidade 1.25` | De 0,25x a 4x, com o áudio no tom certo. |
| `--fade 0.5` | Entra e sai suave, na imagem e no som. |
| `--estabilizar`, `--melhorar` | Tira a tremedeira; menos ruído e mais nitidez. |
| `--qualidade alta\|normal\|leve` | `leve` é para o WhatsApp (até 720p). |
| `--sem-normalizar` | Por padrão, o áudio sai no volume que as redes usam (-14 LUFS). Isto desliga. |

Vídeo **HDR** (iPhone e celular top de linha gravam assim) sai convertido para cores normais (SDR). Sem a conversão, ele
ficaria desbotado no Instagram e no WhatsApp. Vale também no `juntar` e na `capa`, e o `info` mostra quando o vídeo é
HDR. A conversão precisa do filtro `zscale` no ffmpeg; sem ele, o resultado avisa. Vídeo gravado com o celular em pé
sai em pé.

Outros comandos:

```bash
gemini-code video juntar abertura.mp4 meio.mp4 fim.mp4 --transicao suave --formato reels
gemini-code video capa viagem.mp4                 # a melhor imagem do começo, em .jpg
gemini-code video capa viagem.mp4 --tempo 0:12    # a imagem desse instante
gemini-code video audio viagem.mp4                # só o som, em .mp3
gemini-code video info viagem.mp4                 # duração, tamanho, áudio
```

Sempre sai um arquivo novo. Para escolher o nome, use `--saida novo.mp4`; se o nome já existir, vira `novo-2.mp4`.

## Foto: `gemini-code imagem ajustar`

```bash
gemini-code imagem ajustar loja.jpg --formato feed --cor vivo --melhorar \
  --texto "50% OFF só hoje" --posicao-texto topo --fundo --marca logo.png
gemini-code imagem ajustar *.jpg --formato quadrado --cor quente   # várias de uma vez
gemini-code imagem ajustar foto.jpg --qualidade leve                # menor, para o WhatsApp
```

- **Formatos:**
  - `feed`: 4:5, 1080x1350;
  - `quadrado`: 1080x1080;
  - `stories`: 9:16, 1080x1920;
  - `youtube`: capa, 1280x720.
- **Enquadrar:** como no vídeo.
- **Ajustes:** as mesmas cores do vídeo, mais `--nitidez 0..3` e `--melhorar`, que corrige luz, cor e nitidez sozinho.
  Desde a v0.67.0, o `--melhorar` mede a foto antes: clareia a escura, tira o granulado, o véu e o contraluz
  (`--intensidade leve|normal|forte`; veja [CLAREAR.md](CLAREAR.md)).
- **Localização:** por padrão, a foto sai **sem a localização e sem os dados da câmera** (EXIF), depois de ser endireitada. Para manter, use `--manter-localizacao`.
- **Marca d'água no canto:** o texto daquele lado sobe para não ficar em cima dela.

**Criar uma imagem do zero** (v0.52.0) não é edição: usa a IA do Gemini e gasta a cota da sua chave.

```bash
gemini-code imagem gerar "um café aconchegante, luz da manhã" --formato feed
```

- **Formatos:** `feed` (4:5), `quadrado` (1:1), `stories`/`reels` (9:16), `youtube`/`capa` (16:9), `cinema` (21:9),
  `faixa` (4:1), ou a proporção direto: 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9 e, nos modelos que aceitam,
  as compridas 1:4, 4:1, 1:8 e 8:1.
- **O modelo (v0.94.0; v0.96.0: o Nano Banana 3 é o padrão):** o Nano Banana 3. Quando a lista de modelos da sua chave
  não o tem, vai o melhor que ela tem (Pro, 2.1, 2, 2 Lite e o antigo 2.5 Flash Image, nessa ordem), e a pergunta avisa
  qual vai no lugar.
  - **Fixar um** (v0.96.0, também pelo apelido): `gemini-code config set-image-model nb3` (ou `"nano banana 3"`, `pro`,
    `2.1`, `2`, `lite`, ou o nome do Google, como `gemini-3-pro-image`). `auto` volta ao padrão.
  - **Um fixo que não é o Nano Banana 3:** a pergunta de cada foto lembra o comando para voltar ao padrão.
  - **Recusados na hora:** um modelo de texto (`gemini-3.6-flash`) ou de outra empresa (`gpt-image-1`, `dall-e-3`):
    o pedido vai ao Google, e só daria erro depois de perguntar.
  - **A lista da chave** (v0.96.0): lida em páginas (até 5 de 1000 modelos), uma vez por dia. Antes só a primeira
    página, de 200, era lida.
- **Na versão web** (v0.96.0): o chat também cria imagem com o Nano Banana 3, perguntando antes do mesmo jeito (veja
  `docs/WEB.md`, "Criar imagem no chat").
- **Tamanho e qualidade (v0.94.0):**
  - `--tamanho 512|1K|2K|4K|8K|max` (o padrão é 2K; o 8K só no Nano Banana 3);
  - `--fundo transparente` (só o Nano Banana 3);
  - `--qualidade rapida|normal|maxima` (quanto o modelo pensa antes de desenhar).
  - O que o modelo não aceita vira o mais próximo, com um aviso: o pedido nunca leva um campo que daria erro.
- **Mais resolução (v0.94.0):** `gemini-code imagem aumentar FOTO --tamanho 4K` refaz a mesma foto maior (com IA, só no
  Nano Banana 3).
- **O preço antes:** a pergunta mostra o modelo, o tamanho e o preço estimado no plano pago. No plano grátis o Google
  não libera os modelos de imagem.
- **Pelo agente:** a ferramenta `imagem` pergunta antes de cada criação. Responda "sempre" para não perguntar de novo
  nesta execução.
- **Sem cota para imagens:** quando o Google responde `limit: 0` para o modelo de imagem, o erro explica: a chave não
  tem cota para esse modelo, e repetir não adianta. Ative o faturamento no Google AI Studio ou troque o modelo de imagem
  (`gemini-code config set-image-model NOME_DO_MODELO`).
- **A troca de modelo** (no automático, com o modo contínuo ligado): quando o modelo não pode agora, vai um reserva no mesmo tamanho, na mesma
  proporção e no mesmo fundo, sem custar mais. O aviso sai depois da foto e diz o motivo em palavras (v0.96.0): "O Nano
  Banana 3 não pôde agora (a cota do dia acabou): usei o Nano Banana 2.1, no mesmo tamanho e sem custar mais."
- **Sem repetir sozinho:** um pedido que chegou ao Google e ficou sem resposta (tempo esgotado, conexão caída, "Parar")
  não é repetido, porque pode ter sido feito e cobrado; a mensagem aponta os registros do AI Studio.

## Holograma (v0.56.0)

`gemini-code holograma FOTO_OU_VIDEO` transforma a foto ou o vídeo nas quatro vistas do holograma de pirâmide, e
`gemini-code holograma molde` dá as medidas da pirâmide. O guia completo está em `docs/HOLOGRAMA.md`.

## Pedindo para o agente

No chat, é só pedir. Exemplos:

- "corta o vídeo.mp4 do 0:05 ao 0:35, deixa no formato do Reels com a legenda falas.srt e a música fundo.mp3"
- "junta esses três vídeos com transição suave"
- "deixa essa foto no formato do feed, com cor viva e o texto 'Promoção de sábado' em cima"

Duas ferramentas fazem esse trabalho:

- **`imagem`, ação "ajustar":** já vem ligada.
- **`video`:** é sob demanda. No chat comum, ligue com `gemini-code config ferramentas-extras video`. Num aliado, ela vem com o preset "midia".
  No modo site, ela liga sozinha quando você manda um vídeo pela página (v0.51.0).

**Pelo navegador (v0.51.0):** `gemini-code site --chat --abrir`, toque no clipe e mande a foto ou o vídeo. O resultado
aparece na conversa, com o botão Baixar. Veja [MODO_SITE.md](MODO_SITE.md).

## Cores e volume certos (v0.51.0)

- **Foto de iPhone (Display P3):**
  - **Antes:** tirar a localização (o padrão) tirava também o perfil de cor da foto. O app passava a ler a foto como
    sRGB, e as cores desbotavam.
  - **Agora:** a foto é convertida para sRGB antes, como um editor faz ao exportar para a internet. O vídeo de fotos
    (`slideshow`) também converte: o ffmpeg ignora o perfil de cor.
  - **Sem o lcms no ImageMagick:** a localização sai e o perfil de cor fica. O perfil sRGB é montado pelo próprio
    gemini-code (`src/perfilCor.js`), porque nem todo aparelho tem um arquivo `.icc`.
- **Vídeo HDR no "melhorar":** como o `editar` já fazia, converte para cores normais (SDR BT.709).
- **Volume das redes em duas passadas:** depois de exportar, mede o volume de verdade.
  - **Por quê:** numa passada só, um vídeo curto com som de mar parava em -15/-16 LUFS dizendo -14.
  - **Como corrige:** se passou de 1 LU da meta, refaz só o áudio (ganho e limitador de pico). O vídeo é copiado, sem
    perder qualidade.
- **GIF animado:** vira uma foto só (o primeiro quadro). Antes, as medidas saíam erradas e o resultado virava vários
  arquivos.

## Segurança

- **Texto no vídeo:** vai por arquivo para o ffmpeg, nunca dentro do filtro. Um `%{...}` aparece como texto e não vira comando.
- **Texto na foto:** é escapado para o ImageMagick. Um `@` no começo não lê arquivo, e `%w` não vira a largura.
- **Entradas e saídas:**
  - as entradas passam pelas mesmas travas de sempre: nada dos arquivos protegidos do gemini-code;
  - no vídeo, só arquivo local (`-protocol_whitelist file`);
  - a saída é sempre um arquivo novo, fora das áreas protegidas.
- **Sessão de convidado (cowork):** só usa arquivos de dentro do projeto.
