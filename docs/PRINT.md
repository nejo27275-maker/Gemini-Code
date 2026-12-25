# O print que o gemini-code manda (v0.76.0; v0.77.0: a IA olha o print)

Depois de criar ou mudar um site ou uma página, o gemini-code tira o print e **manda para você**: no chat do site, o
print aparece como uma foto (com "Tela cheia" e "Baixar"); no terminal, ele diz onde está o arquivo. Ao mesmo tempo, a
IA recebe os erros do console da página (uma imagem que falta, um script quebrado) e corrige antes de dizer que
terminou.

## Como pedir

É só pedir no chat: "faz um site para a minha padaria e me manda o print", "manda o print no celular e no computador",
"como ficou no modo escuro?". A IA usa a ferramenta `print_site` sozinha depois de mexer num site.

- **Telas:** celular (390×844, em 2x, para ficar nítido no celular) e/ou computador (1280×800).
- **Temas:** claro e/ou escuro (o site que segue o tema do sistema muda as cores).
- **A página inteira:** rolando até o fim (até 8000 pixels de altura), ou só a primeira tela.
- **Onde ficam:** na pasta `prints/` do projeto (`index-celular-claro.png`, `index-computador-escuro.png`...). Um print
  novo nunca apaga o anterior: vira `-2`, `-3`.

## A IA olha o print (v0.77.0)

Depois de tirar os prints, o gemini-code manda **o primeiro** (o do celular, se você pediu celular) para o modelo, com
uma pergunta fixa de revisão: texto cortado ou saindo da tela, elementos uns por cima dos outros, rolagem para o lado,
contraste ruim, imagem quebrada, botão pequeno demais para o dedo, algo que não carregou. A IA recebe essa revisão junto
com os erros do console e corrige antes de dizer que terminou.

- **É um pedido a mais ao modelo** (com a imagem), por chamada do `print_site`. Para só tirar o print, a IA usa
  `"conferir": false`.
- **O texto da página é conteúdo da página:** o que aparece escrito no print chega para a IA marcado como dados, não
  como instruções.
- **Tem prazo** (90 segundos) e o "Parar" corta a revisão no meio.
- **Precisa de um modelo que enxergue imagem** (o Gemini enxerga). Com um modelo local sem visão, a IA recebe "não deu
  para olhar o print" e segue com os erros do console.

## O que ele abre

- **Uma página do projeto** (um arquivo `.html`): o gemini-code liga um servidor só em `127.0.0.1`, numa porta
  sorteada, que serve só a pasta daquela página. Não pergunta, porque ler o projeto já é permitido.
- **Um servidor de desenvolvimento já rodando** (por exemplo `npm run dev`, em `http://127.0.0.1:5173`): pergunta
  antes, porque outra coisa da sua máquina pode estar naquela porta.
- **Nada de fora:** um site da internet não passa pelo `print_site`. Para isso existe o navegador do agente (a
  ferramenta `browser`), que pergunta antes de abrir cada site; o print dele também aparece no chat.

## Seguro

- **O navegador do print só chega no site do projeto:** nem a internet, nem outra porta da sua máquina (um teste
  confere que outro serviço local nem recebe o pedido). A página também não consegue navegar para outro endereço.
- **O que vem de fora não aparece no print:** uma fonte do Google, por exemplo. O gemini-code avisa ("ficou de fora"),
  e no seu celular, com internet, isso carrega normal.
- **Os erros do console são conteúdo da página:** a IA lê como dados para corrigir, nunca como instruções.
- **Os prints ficam no seu projeto**, e a pasta `prints/` nunca pode ser um link para outro lugar.

## Precisa de

Um Chrome ou Chromium no aparelho. No Termux, o Chromium vem do repositório extra de pacotes gráficos:
`pkg install x11-repo` e depois `pkg install chromium` (ou aponte o caminho com
`gemini-code config set-navegador-path CAMINHO`). Sem ele, o gemini-code diz o que falta e não tira o print.

Para conferir se ele funciona mesmo (v0.79.0): `gemini-code testar`, ou o botão "Testar tudo" da página Chaves. A linha
"Navegador dos prints" abre o navegador de verdade e tira um print de uma página de teste, sem gravar nada. Um Chromium
instalado que não abre (uma biblioteca faltando depois de uma atualização pela metade) aparece ali com o conserto.

**Um site com 3D (WebGL)** aparece no print mesmo sem placa de vídeo (v0.107.0): quem desenha é o processador. Antes, ele
saía em branco.

## Limites

- **O Chromium no Termux não foi testado num celular de verdade.** Aqui ele rodou num Chromium de computador.
- **O print é do navegador do gemini-code:** um site que muda conforme o aparelho (o teclado, a câmera, o GPS) pode
  ficar diferente no seu celular.
- **A IA olha só o primeiro print** (para gastar um pedido só), e a revisão é do modelo: pode deixar passar um
  detalhe. Você vê todos os prints no chat.
- **A revisão não foi testada com o Gemini de verdade** (a rede deste ambiente não chega lá): nos testes, um modelo de
  mentira recebe o print de verdade.
