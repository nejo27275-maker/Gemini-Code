# Modelos 3D no Gemini Code (v0.94.0; a prévia com sombras: v0.95.0)

A ferramenta `model3d` cria arquivos 3D de verdade no próprio aparelho. Não instala bibliotecas e nunca roda código
escrito pela IA. Basta pedir no chat. Por exemplo: "Crie um modelo 3D de um robô simpático, com corpo azul, cabeça
redonda, braços e pernas, e exporte em GLB".

Ela é uma ferramenta sob demanda. Para ligar: `gemini-code plugins ligar model3d` (ou a página de plugins).

## Como funciona

A IA decompõe o pedido em peças. Cada peça é uma forma, com posição, rotação (graus), escala, cor e material. A
ferramenta junta as peças, confere a malha e grava o arquivo. Depois desenha uma **prévia em PNG com quatro vistas**,
com sombras (v0.95.0):

- perspectiva;
- frente;
- lado (pela direita);
- de cima.

No chat do site a pessoa vê a prévia na hora.

Com `conferir` (o padrão), a IA também recebe uma revisão do que dá para ver de errado na prévia: peça solta, proporção
estranha, peça atravessando outra. Assim ela pode corrigir e gerar de novo, como o `print_site` faz com o print de um
site. A revisão é um pedido a mais ao modelo da conversa (não gasta cota de imagem). Ela tem prazo de 90 s, e o "Parar"
a corta. `conferir: false` dispensa a revisão; `previa: false` dispensa a prévia.

O cálculo roda num worker com prazo (90 s), então o site não para enquanto o modelo é montado. O "Parar" e o Ctrl+C
cortam. Um modelo cortado não grava nada.

## Formatos

- **GLB 2.0** (o padrão): Blender, Godot e visualizadores glTF. Guarda a geometria, as normais e os materiais PBR.
- **OBJ + MTL**: malha aberta, com as normais (`vn`) e um arquivo de materiais (cor, brilho, metal, rugosidade, emissão
  e transparência).
- **STL**: só a forma, para impressão 3D (sem cores nem materiais).

Nunca grava por cima de um arquivo: cria "-2", "-3"... Pedir OBJ com o nome `mesa.glb` grava `mesa.obj`. Caminhos
protegidos e secretos continuam bloqueados. Um convidado só grava dentro do projeto. Fora do projeto, a ferramenta
pergunta antes.

## Unidades e eixos

As unidades são as do glTF: 1 = 1 metro, y para cima, e a frente olha para +z. Cada forma cabe num cubo de 1 antes da
escala. As peças devem se tocar ou entrar um pouco umas nas outras.

## Formas

| Forma | Para que serve | Campos próprios |
|---|---|---|
| `cube`, `sphere` | caixas e bolas | — |
| `cylinder`, `cone` | pernas, tubos, telhados | `lados` (3 a 128): 3 = prisma, 4 = pirâmide, 6 = sextavado |
| `torus` | anéis, pneus, argolas | `raio` = espessura do tubo (0,01 a 0,25) |
| `plane` | chão, folhas | — (aparece dos dois lados) |
| `capsule` | braços, pernas, pílulas | a escala é o tamanho de verdade (as pontas não esticam) |
| `rounded_box` | móveis, aparelhos, celulares | `raio` das quinas (até a metade da menor medida) |
| `lathe` | vasos, garrafas, copos, peões, rodas | `perfil` [[raio, altura], ...] girado em volta do eixo y (até 200 pontos) |
| `extrude` | placas, letras simples, logos, estrelas, engrenagens | `contorno` [[x, z], ...] visto de cima, sem cruzar (até 500 pontos), e `altura` (a espessura) |
| `mesh` | qualquer malha | `vertices` e `faces` à mão |

## Materiais

As predefinições são:

- `padrao`, `plastico`, `fosco`, `borracha`;
- `madeira`, `pedra`, `ceramica`, `tecido`;
- `vidro` (transparente, opacidade 0,2);
- `metal`, `cromo`, `aluminio`, `ouro`, `prata`, `cobre`;
- `luz` (brilha com a própria cor).

As cores dos metais vêm da refletância medida de cada metal.

Cada peça também aceita `metal` (0 a 1), `rugosidade` (0 = espelho, 1 = fosco), `emissao` (#RRGGBB) e `opacidade`
(0,05 a 1).

A cor #RRGGBB é a que a pessoa vê (sRGB). O GLB e o MTL guardam a cor linear, como o formato pede. Antes da v0.94.0 a
cor ia crua, e o modelo abria desbotado nos visualizadores.

## Detalhe e suavizar

- `detalhe` (da cena ou de cada peça): `baixo` (estilo low-poly), `medio` (o padrão), `alto` e `ultra`. É quantos lados
  as curvas ganham. No `ultra` a esfera, o toro, a cápsula, a caixa arredondada e o `lathe` ficam a menos de 1% do
  volume exato (medido nos testes).
- `suavizar` (graus, padrão 60): até esse ângulo entre duas faces a superfície fica lisa; acima, vira quina. É o "auto
  smooth" dos editores 3D. Com 0, tudo fica facetado.

## O que mudou na v0.94.0, medido

- **O arquivo passa no validador oficial do glTF.** O Khronos glTF Validator (2.0.0-dev.3.10) acusava 3 erros numa
  cena de 6 peças do gerador antigo: dois `ACCESSOR_VECTOR3_NON_UNIT` (as normais dos polos da esfera) e um
  `ACCESSOR_MIN_MISMATCH` (o mínimo dos índices). O gerador novo dá 0 erros, 0 avisos, 0 informações e 0 dicas nessa
  cena, no robô de 13 peças e na cena com vidro.
- **Normais certas.** Os vértices repetidos são soldados e cada aresta vira quina pelo ângulo entre as faces. Antes, a
  tampa e o lado do cilindro dividiam o vértice, e a borda saía "inchada". A malha escrita à mão saía sem normais
  próprias.
- **Faces para fora.** As faces vizinhas concordam, a malha da IA também, e uma peça fechada tem volume positivo.
- **A peça aberta** (o plano, um vaso sem tampa) aparece dos dois lados (`doubleSided`).
- **Tempo** (neste contêiner Linux com Node 22; num celular é mais lento):

  | Cena | Montar | Triângulos |
  |---|---|---|
  | 20 peças, `medio` | 88 ms | 10.800 |
  | 20 peças, `alto` | 217 ms | 41.520 |
  | 20 peças, `ultra` | 504 ms | 162.864 |

  A prévia leva cerca de 0,8 s. O robô de 13 peças no `alto` ficou em cerca de 0,7 s no total, com 18.002 triângulos,
  9.514 vértices e um GLB de 347 KB.

## O que mudou na v0.95.0, medido

A prévia ficou mais fiel (`tests/model3d.test.js`):

- **Bordas mais lisas:** são 9 amostras por pixel, cada uma numa linha e numa coluna diferentes (antes, 4 numa grade
  2x2). Numa caixa girada 12°, a borda se afasta em média 0,116 px da reta. Antes eram 0,174 px, e sem nenhuma
  suavização seriam 0,287 px.
- **A sombra no chão do próprio modelo e nas peças que olham para cima** (o tampo de uma mesa, o chão de uma cena):
  - **Como funciona:** uma luz de cima projeta a sombra de cada peça nas outras, nunca nela mesma. A sombra é firme
    perto do contato e macia longe dele.
  - **O teste:** uma caixa apoiada no chão escurece o chão junto dela mais de 8%. A mesma caixa no ar deixa uma sombra
    mais fraca e mais longe. O topo da caixa fica liso, e o lado da luz fica claro.
- **A sombra no chão de fundo** continua na perspectiva e na vista de cima. De frente e de lado não há chão, e o
  fundo fica igual dos dois lados.
- **O nome de cada vista** fica dentro dela, mesmo numa prévia pequena (128 px).
- **Tempo:** a prévia ficou mais cara, mas cabe com folga no prazo de 90 s. Aqui, o robô de 13 peças leva 1,4 s no
  total (0,7 s na v0.94.0), a caixa de teste 1,7 s e a mesa 1,1 s.
- **O arquivo não mudou:** o robô continua com 0 erros no validador oficial do glTF.

## Limites

- 80 peças por cena.
- 200.000 triângulos e 150.000 vértices no arquivo (com as quinas separadas).
- A malha à mão aceita até 20.000 vértices e 40.000 faces.

Passar disso é recusado com uma mensagem, sem travar.

É um modelador por peças. Não é o Blender, nem uma IA de escultura, nem um "X7 8K". Não cria:

- UVs nem texturas pintadas;
- rigging nem animação;
- topologia profissional, simulação física ou CAD com tolerâncias.

A prévia é um desenho de conferência, não uma renderização final. Num visualizador, o vidro sai como transparência
simples (sem refração). Revise qualquer peça num editor 3D antes de fabricar ou imprimir.

## Exemplos

- "Faça uma mesa de madeira com tampo arredondado e quatro pernas; exporte GLB."
- "Crie um vaso de cerâmica com perfil de ânfora e uma flor amarela."
- "Crie uma moeda dourada com uma estrela em relevo no centro, em OBJ."
- "Faça um suporte simples para celular e exporte STL."
- "Faça um personagem low-poly com corpo, cabeça, braços e pernas separados."
