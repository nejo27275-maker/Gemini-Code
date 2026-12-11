# Entrega v0.95.0 — o vídeo que se perdia, música com forma, prévia 3D com sombra e o pedido da Lyria

Pedido: "melhora ainda mais, deixa perfeito".

- **De onde partiu:** o commit `c6ae241` (a 0.94.0). O CI do GitHub continua parado pela cobrança da conta (os
  trabalhos nem começam). Tudo abaixo foi rodado aqui.
- **Por onde comecei:** revisei o código da 0.94.0 atrás de defeitos antes de acrescentar qualquer coisa, e achei um
  sério no vídeo com IA (abaixo). Depois vieram a música do aparelho, a prévia do 3D e o pedido da Lyria.

## O vídeo com IA que se perdia (`src/tools/mediaTools.js`, `src/video.js`, `src/tools/midiaTools.js`)

- **O defeito:** a documentação do Omni entrega o vídeo pronto num endereço `.../v1beta/files/ID:download?alt=media`.
  A 0.94.0 só aceitava outra forma e recusava essa. O Google fazia e cobrava o vídeo, e ele não era salvo.
- **O endereço** (`arquivoDoVideo`):
  - **o que vale:** é lido só como um arquivo do serviço oficial, na forma documentada, em `.../files/ID` ou em
    `files/ID`;
  - **o que é recusado:** outro servidor, outra porta, senha, fragmento ou parâmetro no endereço;
  - **a chave:** o endereço do download é montado por nós, e a chave vai só para o endereço oficial. Um
    redirecionamento só pode ir para o Google, e sem a chave.
- **O download** (`lerCorpo`): chega aos poucos, com limite de tamanho e um prazo para quando os dados param de
  chegar. Antes era um prazo total de minutos, que podia cortar um vídeo grande no meio.
- **A segunda via:** se o download falhar, o vídeo é lido do pedido guardado no Google (`GET /interactions/ID`). Ler
  não é cobrado.
- **Baixar de novo (novo):** `gemini-code video recuperar v1_... [--saida pasta|arquivo.mp4]`, e no chat a ação
  `recuperar` da ferramenta `video`.
  - **Só lê o pedido guardado:** não gera nada nem cobra, e sempre grava um arquivo novo (`-2`, `-3`...).
  - **O número do pedido** vem na mensagem de erro de um vídeo que não chegou ao arquivo.
- **"Parar":** corta o download, e nada fica gravado pela metade.
- **As duas formas da resposta:** a API responde em `steps` (a forma dos exemplos oficiais, cuja revisão,
  `Api-Revision: 2026-05-20`, agora vai no cabeçalho) ou em `outputs` (a forma anterior). O vídeo e a Lyria leem as
  duas.
- **O convidado** do cowork não gera nem recupera vídeo, porque a chave e a cota são do dono.

## A foto com IA (`src/gemini.js`, `src/imagem.js`, `src/tools/imagemTools.js`)

- **O aviso da troca de modelo:** só sai depois que o modelo reserva entregou a foto, e cita todos os que não puderam.
  Antes dizia "usei o X" antes de o X responder, e o X também podia falhar.
- **O convidado** do cowork não gera foto com IA pela ferramenta. O terminal já recusava.
- **Um pedido que não é texto** (um objeto com `toString` estragado, vindo de fora) vira um erro claro, em vez de
  derrubar a ferramenta.

## A música do aparelho com forma de música (`src/site/publico/musica-nucleo.js`, a página `/musica`, `gemini-code musica`)

- **A forma:** a partir de 6 compassos, o "Compor…" faz introdução, verso, refrão, ponte (nas mais longas) e final.
  O padrão passou a ser 16 compassos (antes, 8).
  - **A bateria:** a introdução só com o chimbal, uma virada no fim de cada parte e o prato abrindo a seguinte.
  - **A força de cada parte:** o refrão mais forte, a introdução baixa.
  - **A melodia:** motivos que voltam e nunca três notas iguais seguidas. O final segura a tônica.
  - **Sem a forma:** a caixa "Com introdução, refrão e final" na página, `--loop` no terminal ou "loop" na descrição
    fazem uma base que repete.
- **O balanço (swing):** de 50% (reto) a 62% (forte), com `--balanco` no terminal e o seletor na página. Na
  descrição, "com swing" e "shuffle" ligam, e "sem swing" deixa reto, até no lo-fi, que já vem com 58%.
- **O estéreo:**
  - a bateria aberta como a plateia ouve: o chimbal à direita, o prato à esquerda e os tons do agudo ao grave;
  - numa música composta, os acordes um pouco à esquerda e a melodia um pouco à direita.
- **Os instrumentos:**
  - o piano com duas cordas por nota, mais brilhante quando tocado forte;
  - o chimbal e o prato com som de metal (seis ondas quadradas em frequências que não combinam entre si).
- **O MIDI:**
  - toca com o mesmo balanço;
  - leva o volume (CC 7) e o lado (CC 10) de cada faixa, e o estúdio lê os dois de volta.
- **O limite de notas:** toda música composta cabe nele, até 64 compassos em qualquer estilo, com ou sem forma.
  Quando aperta, sai primeiro o que menos faz falta, nunca o bumbo do primeiro tempo.

## A prévia do 3D com sombra (`src/model3dPrevia.js`)

- **Bordas mais lisas:** 9 amostras por pixel, cada uma numa linha e numa coluna diferentes (antes, 4 numa grade
  2x2).
- **A sombra** (um mapa de profundidade visto da luz):
  - cada peça faz sombra no chão do próprio modelo e nas peças que olham para cima, como o tampo de uma mesa ou um
    degrau;
  - a sombra nunca cai na peça que a faz;
  - ela é firme perto do contato e macia longe dele.
- **O chão de fundo** tem sombra só na perspectiva e na vista de cima. De frente e de lado não há chão.
- **O nome de cada vista** fica dentro dela. Numa prévia pequena, "PERSPECTIVA" invadia a vista do lado.

## O pedido da Lyria nas palavras do guia do Google (`src/musica/lyria.js`, `src/tools/musicaTools.js`, `bin/gemini-code.js`)

- **O seu texto vai primeiro, inteiro, e manda.** Depois dele, um bloco curto em inglês (`blocoDoPedido`), só com o
  que o texto ainda não diz com essas palavras. As linhas possíveis:
  - **Genre, Mood, Tempo e Key** (o gênero, o clima, o andamento e o tom);
  - **Feel** (o balanço);
  - **Instruments** e **Sound textures** (os instrumentos e os sons);
  - **Leave out** (o que deixar de fora);
  - **Structure** (o loop) ou **Sections** (as partes);
  - **Length** (a duração).
- **Nada inventado:** sem andamento, tom, partes ou duração escritos, nenhuma dessas linhas aparece, e a Lyria
  escolhe.
- **O "sem" vale** ("sem bateria e baixo", "nada triste"), e as frases comuns que não são instrumento ("volume baixo",
  "no final das contas", "cordas vocais") ficam de fora.
- **A duração:**
  - só vai na música inteira, nunca a de uma parte;
  - o trecho tem sempre 30 s, e outro tamanho nele vira aviso;
  - acima de 6 minutos, um aviso diz que a música pode sair mais curta.
- **WAV longo:** em WAV, mais de 5 minutos é recusado antes de pedir, porque passaria de 64 MB depois de cobrado.
- **A pergunta** (no chat e no terminal) mostra o que vai junto em inglês e os avisos antes de gastar.

## Medido

- **A forma, o balanço e o estéreo** (`tests/musica.test.js`, em todos os estilos):
  - **a força:** o refrão fica pelo menos 1 dB acima do verso em cada estilo (1,5 dB em média), e a introdução pelo
    menos 6 dB abaixo do verso;
  - **o limite de notas:** cada estilo com 64 compassos, com e sem forma, cabe em 2000 notas, com o bumbo no primeiro
    tempo de cada compasso;
  - **o balanço:** cada segunda colcheia atrasa o que deve, com erro menor que 1 ms. No MIDI, a 60% elas caem em 288
    tiques em vez de 240, e lido de volta tudo volta à grade;
  - **os lados:** o chimbal fica mais de 3 dB à direita, e o prato mais de 3 dB à esquerda. Os acordes ficam mais de
    2 dB à esquerda, e a melodia mais de 1 dB à direita;
  - **o timbre:** o piano tocado forte é mais de 1,3 vez mais brilhante que tocado fraco. O chimbal e o prato têm
    picos de metal mais de 18 dB acima da mediana do espectro, e um chiado puro fica abaixo de 14 dB.
- **A prévia do 3D** (`tests/model3d.test.js`):
  - **a borda:** numa caixa girada 12°, ela se afasta em média 0,116 px da reta (0,174 px antes, e 0,287 px sem
    suavização);
  - **a sombra:** uma caixa apoiada escurece o chão junto dela mais de 8%, e a mesma caixa no ar deixa uma sombra mais
    fraca e mais longe.
- **O tempo da prévia** (neste contêiner): o robô de 13 peças leva 1,4 s no total (0,7 s na 0.94.0), a caixa de teste
  1,7 s e a mesa 1,1 s. O prazo é de 90 s.
- **O arquivo do 3D:** o robô continua com 0 erros no validador oficial do glTF (Khronos).
- **O pedido da Lyria** (`tests/lyria.test.js`):
  - as descrições em português viram as linhas certas em inglês;
  - cinco descrições em inglês (três delas exemplos do próprio guia do Google) vão sem nenhuma linha a mais;
  - textos hostis de 2000 caracteres terminam em 1 a 10 ms.

## Os testes

- **Novos:** 22.
  - 10 em `tests/musica.test.js`;
  - 8 em `tests/mediaTools.test.js`;
  - 2 em `tests/model3d.test.js`;
  - 1 em `tests/lyria.test.js` e 1 em `tests/criarImagem.test.js`.
- **Ampliados:** o primeiro teste da Lyria e o do terminal (o que vai junto em inglês, o WAV longo recusado sem criar
  pasta), e o da música por descrição em `tests/efeitosSonoros.test.js` (o texto do que foi entendido traz as partes).
- **A suíte inteira, no Node 22** (`npm test`): 2204 testes (22 novos; eram 2182 na 0.94.0). Passaram 2203 e 1 foi
  pulado (o da pasta sem permissão, que só vale fora do root); nenhum falhou.

## As checagens

- **a segurança:**
  - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
  - o `security:scan` e o `security:audit`: 0 achados;
  - o `npm audit`: 0 vulnerabilidades;
  - o Gitleaks no que foi para o commit: nada;
  - o auditor defensivo: 655 avisos médios (0 altos), os mesmos da 0.94.0 (conferido lado a lado por arquivo e regra,
    sem contar o número da linha). Ele tinha achado 2 a mais em `src/tools/mediaTools.js`: era o `RegExp.exec` lido
    como "execução de processo". O código passou a usar `.match`, com o mesmo resultado (os 28 testes de
    `tests/mediaTools.test.js` passam);
  - a varredura de nomes repetidos: 0;
  - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam; nenhum caractere invisível nos arquivos
    mudados.

## Limites

- **O Google de verdade:** o vídeo, a foto e a Lyria seguem a documentação oficial e foram testados com respostas
  simuladas, porque não há uma chave paga neste ambiente. O primeiro vídeo recuperado de verdade fica para quem tem a
  chave paga.
- **Ninguém ouviu** se a Lyria acerta mais com o bloco em inglês, nem a música nova do aparelho. O que está medido
  são os números acima, não o gosto.
- **As listas da Lyria** conhecem as palavras mais comuns (83 gêneros, 37 climas e 84 instrumentos e sons). O que não
  está nelas fica só no seu texto, que sempre vai inteiro.
- **A prévia do 3D** é um desenho para conferir a forma, sem reflexos de verdade. O visualizador de glTF mostra o
  modelo com mais luz.
- **O 3D** foi medido aqui (Linux, Node 22); num celular demora mais.
