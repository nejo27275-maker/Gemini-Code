# Entrega v0.94.0 — foto, vídeo, instrumental e 3D com a melhor qualidade que dá de verdade

Pedido: "quero que você faça o vídeo ele ficar tão bom [...] que parece o mesmo ai 6.0. A modelagem fica tão perfeita
[...] que parece uma X7, 8K [...] que a foto fosse tão boa [...] que parece o Nano Banana 2.0 Pro. E também eu quero
que o instrumental seja tão bom [...] que parece o Suno aí no nível máximo de música."

- **De onde partiu:** o commit `171ea1d` (a 0.93.0). O CI do GitHub continua parado pela cobrança da conta (os
  trabalhos nem começam: "recent account payments have failed or your spending limit needs to be increased"). Tudo
  abaixo foi rodado aqui.
- **O que dá e o que não dá:**
  - **a foto e o vídeo:** usam os modelos mais novos do Google que a sua chave tiver;
  - **o instrumental:** ganhou a Lyria 3.5 do Google, e o sintetizador do aparelho ganhou mixagem;
  - **o 3D:** foi refeito;
  - **o que não dá para prometer:** "AI 6.0" e "X7 8K" não são modelos que o gemini-code possa chamar, e o Suno é de
    outra empresa: para música com IA, o gemini-code usa só a API oficial do Google. O que foi feito é o melhor que as
    APIs oficiais do Google e o código no aparelho entregam, com o que foi medido escrito abaixo.

## Foto com IA (`src/modelosDeMidia.js`, `src/imagem.js`, `src/gemini.js`, `src/tools/imagemTools.js`)

- **O melhor Nano Banana da chave:** o automático (o novo padrão) escolhe, nesta ordem, o Nano Banana 3, o Pro, o
  2.1, o 2, o 2 Lite e, por último, o antigo 2.5 Flash Image. A lista de modelos da chave é lida no máximo uma vez por
  dia.
  - `gemini-code config set-image-model auto|NOME` fixa um.
  - O antigo padrão gravado (`gemini-2.5-flash-image`, que sai do ar em 15/03/2027) vira o automático, com aviso. Um
    modelo que a pessoa escolheu fica.
- **O tamanho:** `--tamanho 512|1K|2K|4K|8K|max`. O padrão é 2K, e o 8K só existe no Nano Banana 3.
- **A qualidade:** `--qualidade rapida|normal|maxima` (na máxima, o modelo pensa mais na composição).
- **O fundo transparente:** `--fundo transparente`, só no Nano Banana 3.
- **Formatos novos:** `cinema` (21:9), `faixa` (4:1) e as proporções compridas 1:4, 4:1, 1:8 e 8:1, nos modelos que
  as aceitam.
- **Aumentar com IA (novo):** `gemini-code imagem aumentar FOTO --tamanho 2K|4K|8K` faz a mesma foto em mais
  resolução, com a mesma composição (a ampliação do Nano Banana 3).
- **Cada modelo recebe só o que aceita.** Um campo que o modelo não aceita seria um erro 400 e nenhuma foto, então o
  plano (`planoDaImagem`) troca o que ele não faz pelo mais perto e avisa. O nome do modelo só entra no endereço
  depois de conferido (`MODELO_DE_IMAGEM_OK`).
- **O dinheiro:**
  - a pergunta mostra o modelo, o tamanho e o preço estimado de cada foto (plano pago, em dólar);
  - quando o modelo não pode (cota, ocupado), o automático tenta outro que faça o mesmo tamanho, a mesma proporção e
    o mesmo fundo sem custar mais que o aprovado, no máximo 3 modelos por foto, e avisa;
  - um pedido que chegou ao Google e ficou sem resposta (5 minutos, conexão caída, "Parar") não é repetido, porque
    pode ter sido feito e cobrado. A mensagem aponta os registros do Google AI Studio.
- **A foto salva é a final,** nunca o rascunho do pensamento do modelo.

## Vídeo com IA: o Gemini Omni 1.2 Flash (`src/video.js`, `src/tools/mediaTools.js`)

- **O modelo:** o Google passou o Omni 1.1 para o 1.2 em 03/12/2026.
- **O vídeo:**
  - de 3 a 15 segundos (`--segundos`);
  - em 360p, 720p (o padrão), 1080p ou 4K (`--resolucao`). O 1080p e o 4K são ampliados pelo Google;
  - deitado ou em pé (`--formato reels`);
  - com o som que o Omni gera.
- **Antes de gastar:** a pergunta mostra o modelo, a resolução, a duração e o preço (720p com 10 s: cerca de
  US$ 0,70).
- **Parar e cair:** o "Parar" e o Ctrl+C cortam a espera. Uma conexão que cai esperando o Google avisa que ele pode
  ter cobrado, e o pedido não é repetido.
- **Nada por cima:** um vídeo novo nunca grava por cima de outro.

## Instrumental com IA: a Lyria 3.5 (`src/musica/lyria.js`, `src/tools/musicaTools.js`, `bin/gemini-code.js`)

- **No chat:** a ação `instrumental` da ferramenta `musica` pergunta antes, com o modelo e o preço.
- **No terminal:** `gemini-code media music "descrição" --ia` faz a música inteira (cerca de 2 minutos, ~US$ 0,08).
  - `--trecho`: 30 s com a Lyria 3 Clip (~US$ 0,04), para testar a ideia;
  - `--wav`: grava WAV (só na Lyria 3.5). O padrão é MP3.
- **Só instrumental:** o pedido sempre termina com "Instrumental only, no vocals." Pedir voz ou letra vira um aviso.
  Nunca a voz de ninguém.
- **Conferido:** o áudio é conferido pelos bytes (MP3 ou WAV de verdade), com a duração medida no arquivo. Ele vira
  um arquivo novo em `musicas/` e aparece no site.
- **A chave** vai só no cabeçalho, para o endereço fixo do Google.
- **Sem gastar à toa:** sem chave, ou com a pasta `musicas` trocada por um link, nenhum pedido sai e nenhuma pasta é
  criada.
- **O convidado não usa:** a ferramenta recusa, e o terminal também. Nesta entrega, a mensagem do terminal passou a
  dizer o motivo certo ("instrumental com IA (custa cota da API do dono)"), com um teste que destranca como convidado
  e confere que nada sai.
- **O local continua local:** o `media music` sem `--ia` não pede a senha e funciona no modo solo.

## A música do aparelho com mixagem (`src/site/publico/musica-nucleo.js`)

- **Uma sala (reverb):** dá espaço ao som. O baixo e o bumbo ficam secos, porque grave com eco embola a mistura.
- **Um limitador:** segura os picos em vez de baixar a música inteira por causa de um pico só. Nada passa de cerca de
  -1 dBFS (o teto 0,89).
- **O analisador** ("analisar áudio") ficou firme com o eco:
  - o grave da troca de duas notas não vira nota falsa;
  - o eco fraco não dá altura a um tambor;
  - o andamento não muda com o volume do arquivo.

## 3D refeito (`src/model3d.js`, `src/model3dPrevia.js`, `src/model3dTrabalho.js`, `src/tools/model3dTools.js`)

- **Formas novas:** `capsule`, `rounded_box`, `lathe` (um perfil girado: vasos, garrafas) e `extrude` (um contorno
  com espessura), e `lados` no cilindro e no cone.
- **Materiais PBR:** 16 predefinições (madeira, vidro, cromo, ouro, cerâmica, luz...) ou metal, rugosidade, emissão e
  opacidade à mão. A cor `#RRGGBB` agora vai para o glTF e o MTL convertida para a cor linear que eles pedem; antes ia
  crua e o modelo abria desbotado.
- **`detalhe`** (baixo, medio, alto, ultra) e **`suavizar`** (o "auto smooth" dos editores).
- **A prévia (nova):** um PNG com 4 vistas (perspectiva, frente, lado e de cima), desenhado no aparelho. Com
  `conferir` (o padrão), a IA olha a prévia e diz o que está errado (peça solta, proporção estranha) para corrigir.
- **Sem travar o site:** a cena e a prévia são montadas num worker com prazo, e o "Parar" corta.
- **Nunca por cima:** pedir OBJ com o nome `mesa.glb` grava `mesa.obj` (antes, `mesa.glb.obj`), e nada é gravado por
  cima de um arquivo.
- **O vidro:** a prévia o desenhava leitoso. A causa: as faces de trás eram desenhadas com o reflexo do ambiente. Agora
  o vidro fechado desenha só as faces da frente (como no GLB), o brilho da luz não vira "estrelas" e a opacidade
  padrão do vidro é 0,2. Um teste confere a cor de um pixel atrás do vidro.

## Medido

- **O validador oficial do glTF** (Khronos 2.0.0-dev.3.10) acusava 3 erros numa cena de 6 peças do gerador antigo
  (dois de normais dos polos da esfera, um do mínimo dos índices). O novo dá 0 erros, 0 avisos, 0 informações e
  0 dicas nessa cena, num robô de 13 peças e numa cena com vidro.
- **Tempo do 3D** (neste contêiner; num celular é mais lento):
  - 20 peças: 88 ms no `medio` (10.800 triângulos), 217 ms no `alto` (41.520) e 504 ms no `ultra` (162.864);
  - o robô de 13 peças no `alto`: cerca de 0,7 s com a prévia, 18.002 triângulos, 9.514 vértices, GLB de 347 KB.
- **A mixagem** (`tests/musica.test.js`): o eco some depois da nota, o som abre dos lados (correlação dos lados abaixo
  de 0,7), o baixo e o bumbo ficam secos, nada passa do teto, e o ganho muda suave.
- **Os modelos de mídia** (`tests/modelosDeMidia.test.js`): todas as combinações de modelo, tamanho, proporção e fundo
  dão um pedido que o modelo aceita.

## O que foi consertado na suíte durante a entrega

A suíte cheia rodou com 3 falhas, e as 3 foram consertadas na causa:

- **A lista de ações da ferramenta `imagem`:** o teste esperava a lista antiga. A ação nova `aumentar` entrou de
  propósito, e o teste agora espera a lista nova.
- **O chat no terminal** (`tests/chatTerminal.test.js`): a limpeza apagava a pasta do usuário de teste antes de matar
  o chat, que ainda gravava nela (`ENOTEMPTY`). Os `t.after` rodam na ordem em que foram registrados. Agora a limpeza
  mata o chat, espera ele sair e só então apaga.
- **A auditoria dos estados das páginas** (`tests/paginasEstados.test.js`): o servidor é um só para todos os estados, e
  a página traz de volta o veredito do estado anterior com o "Avaliar de novo" dele (v0.91.0). A espera "existe um
  botão habilitado" achava esse botão velho no instante entre "chamar" e a página ficar ocupada. O clique caía nele já
  desabilitado, e o diálogo nunca abria. Sozinho o teste passava; na suíte cheia, com a máquina carregada, falhou.
  Agora cada rodada do conselho tem uma ideia única, e a espera é pelo que vem depois da mensagem dessa rodada, com a
  página livre. O produto estava certo; o teste é que dependia do tempo.

## Os testes

- **Novos:**
  - 11 em `tests/modelosDeMidia.test.js`;
  - 15 em `tests/lyria.test.js` (com o do convidado no terminal);
  - 11 em `tests/model3d.test.js` (eram 5, agora 16);
  - 7 em `tests/criarImagem.test.js`, 6 em `tests/mediaTools.test.js` e 3 em `tests/musica.test.js`.
- **A suíte inteira, no Node 22** (`npm test`): 2182 testes (53 novos; eram 2129 na 0.93.0). Passaram 2181 e 1 foi
  pulado (o da pasta sem permissão, que só vale fora do root); nenhum falhou. O teste dos estados das páginas passou
  sozinho depois do conserto (1 de 1) e de novo na suíte cheia, com a máquina carregada.

## As checagens

- **a segurança:**
  - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
  - o `security:scan` e o `security:audit`: 0 achados;
  - o `npm audit`: 0 vulnerabilidades;
  - o Gitleaks no que foi para o commit: nada;
  - o auditor defensivo: 655 avisos médios (0 altos), os 652 da 0.93.0 mais 3 em `tests/lyria.test.js`: o teste roda o
    próprio terminal do gemini-code com argumentos fixos. Em `src/` e `bin/`, os mesmos avisos da 0.93.0 (conferido
    lado a lado, sem contar o número da linha);
  - a varredura de nomes repetidos: 0;
  - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam; nenhum caractere invisível nos arquivos
    mudados.

## Limites

- **Não é o Suno nem um "X7 8K":** o instrumental é a Lyria do Google, e o 3D é um modelador por peças, sem
  escultura, textura pintada, UVs, rigging ou animação.
- **Plano pago:** foto, vídeo e música com IA só funcionam no plano pago da API do Gemini. No plano grátis o Google
  não libera esses modelos ("limit: 0"), e a mensagem explica.
- **Os preços** vêm da tabela oficial de dezembro de 2026; a conta de verdade é a do Google.
- **Marca d'água:** as fotos, os vídeos e as músicas do Google saem com a marca d'água invisível dele (SynthID).
- **Não testado no Google de verdade:** os pedidos e as respostas seguem a documentação oficial e foram testados com
  respostas simuladas, porque não há uma chave paga neste ambiente. A primeira foto, o primeiro vídeo e a primeira
  música de verdade ficam para quem tem a chave paga.
- **O 3D** foi medido aqui (Linux, Node 22); num celular demora mais.
