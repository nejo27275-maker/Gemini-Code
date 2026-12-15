# Entrega v0.99.0 — o bichinho companheiro, as figurinhas e o modo voz no navegador

Pedido (nas suas palavras): "faça ele ter ifinitas animação ok animação ok varia digitando e etc e um modo voz com
animação chat no um modo tamagochi ok e na nuvem ok e faça possivel configurar no PC e no celular ok", "faça ele mudar
dependendo do assunto e faça ele nunca morre", "vc escolhe o nome ok do dispositivo do modolu e o nome da ia que vai
acompanhar a pessoa escolhe tipo mestre supremo ai quando fala o nome ele escuta e responde ao vivo", "bota figurinha no
texto igual a do WhatsApp", "bota todos os modos na web", "melhora ainda mais, deixa perfeito".

- **De onde partiu:** o commit `fa91850` (a 0.96.0 mais o seu ajuste do link do README). O CI do GitHub continua parado
  pela cobrança da conta (os trabalhos nem começam, falham em 2–4 s). Tudo abaixo foi rodado aqui.
- **Por que 0.99.0 e não 0.97.0:** enquanto eu trabalhava, o PR 7 foi mesclado e o `main` ganhou a 0.97.0, a 0.98.0 e a
  0.98.1 (o suporte ao Gemini 4 Hydrogen, de outra pessoa). Como nome de versão não se repete, esta entrega virou a
  0.99.0, e o `main` (0.98.1) está juntado aqui dentro — o Hydrogen e o bichinho vão na mesma versão.
- **O que ficou para a próxima versão:** as outras IAs (Claude, GPT, DeepSeek, OpenRouter) e o firmware do M5StickC Plus — este
  último eu não consigo testar daqui (não tenho o aparelho), então ele vai com esse aviso quando for feito.

## 1. O bichinho companheiro, o Tuim (`gemini-code bichinho`, a página `/bichinho`)

- **Um núcleo só** (`src/site/publico/bichinho-nucleo.js`, 828 linhas, UMD): o mesmo arquivo roda na página, no servidor
  do celular, na versão web e no Node. Tudo que vem de fora passa por ele.
- **Os dois nomes:** o da IA ("Mestre Supremo", o padrão) e o do bichinho ("Tuim", o padrão). Entram na conversa entre
  aspas, como dado, nunca como ordem; um nome com caractere de direção (bidi) sai limpo.
- **Nunca morre:** cada medida tem piso (`PISO` = 15). Passando meses de ausência no relógio, ele continua vivo, só
  triste. Não existe nenhum caminho de morte, doença ou "game over" no código — e o teste confere isso.
- **As animações:** o desenho é montado por partes — 14 corpos, 12 olhos, 8 bicos, 23 efeitos, 8 enfeites, 8 cores,
  3 velocidades e 6 paletas = **556 416 combinações** (`totalDeCombinacoes()`). Não é infinito: é esse número, e é o que
  eu digo na tela e na documentação.
- **Muda com o assunto:** 22 temas (música, futebol, estudo, código, comida, chuva, dinheiro, viagem...) saem do que
  você escreve (`temaDoTexto`/`temaDaConversa`) e mudam a pose, o efeito e a paleta.
- **Continua de onde parou:** o estado fica no `localStorage` (`gemini-code-bichinho`) e o tempo passa pelo relógio do
  aparelho (`Date.now`), nunca contando quadros: recarregar não reinicia nada. Um guardado estragado não derruba a
  página (ele começa de novo, avisando).
- **Levar para outro aparelho:** "Levar para outro aparelho" dá um código `tuim1.<base64url>`; o outro navegador cola em
  "Trazer de outro aparelho". Nada passa por servidor. Um código torto é recusado, e um com valores estranhos entra
  conferido (fome 1e9 vira 100, cor "constructor" vira verde).
- **Chamar pelo nome** (`ouviuONome`): a frase vale no começo, depois de até 3 palavras de chamada ("ei", "ô", "bom
  dia"), sem acento, sem maiúscula e com um erro de letra por palavra de 5 letras ou mais. O nome no meio da frase não
  chama. Só o nome: ele pia e espera a pergunta. Linear mesmo com 100 000 palavras antes do nome (teste de tempo).
- **A conversa:** `/api/conversa` recebe `bichinho: { nomeDaIA, nomeDoAparelho, humor, tema, cor, nivel, voz }`,
  conferido (`validarContexto`; campo estranho é 400 antes do modelo), e a instrução do companheiro vai como
  `instrucaoExtra` — instrução de sistema daquele pedido, fora da conversa guardada e do `/api/historico`.
- **No navegador também:** a mesma página está na versão web (`/bichinho`), com a chave no cofre cifrado dali.
- **O desenho:** `construir` só cria as tags e os atributos das listas (sem `fill`, `stroke` ou `style`): a cor vem toda
  das classes do `src/site/publico/tuim.css`. Com "reduzir movimento", nada fica se mexendo; a vibração só depois de um
  toque.

## 2. Figurinhas e reações no chat

- **Desenhos nossos:** as 20 figurinhas são o próprio Tuim em 20 poses, feitas pelo mesmo núcleo e pintadas pelo mesmo
  CSS. Nada do WhatsApp nem de ninguém.
- **A IA manda uma:** só nas páginas que sabem desenhar (o chat e o modo voz mandam `figurinhas: true`, que acrescenta
  `INSTRUCAO_FIGURINHAS`). `[figurinha:parabens]` vira desenho; um id fora da tabela (`[figurinha:naoexiste]`,
  `[figurinha:__proto__]`) fica escrito como veio; dentro de ``` ``` ``` nada vira desenho; no máximo 6 por texto.
- **Você manda:** o botão do balão sorrindo abre a grade; a escolhida entra na caixa de mensagem, onde o cursor estava.
  Sozinha na mensagem, aparece grande, sem balão.
- **Reagir:** o botão "Reagir" de cada resposta abre as 8 reações. Fica no `localStorage` (`gemini-code-reacoes`), por
  conversa e pela ordem da resposta (no máximo 200 por conversa, 60 conversas), volta ao reabrir a conversa, e tocar
  nela tira. Nada disso vai para o modelo nem para o servidor.
- **Quem não enxerga:** cada figurinha é um `role="img"` com `aria-label="Figurinha: Parabéns!"`, e é esse nome que o
  "Ouvir" fala (`paraFala`) e que vira o título da conversa (nunca a marca escrita).

## 3. O modo voz e o modo até terminar na versão web

- **`/voz`:** a esfera animada, o microfone, a fala, o holograma e o "Ouvir" agora rodam no navegador. `PAGINAS_DO_SITE`
  monta `voz.html` a partir do `index.html` do celular, e o botão "Modo voz" do chat calcula o endereço pelo modo
  (`G.modo`), então leva a `/` no celular e a `/voz` no navegador.
- **`Até terminar` na web:** o mesmo laço do celular, com os mesmos tetos (25 continuações; para quando a resposta se
  repete).
- **Um núcleo só** (`src/site/publico/ate-terminar-nucleo.js`, 97 linhas): as marcas, a instrução, a fala de continuar,
  os tetos, `marcaDoFim`, `seguir` e o filtro que tira as marcas do texto saíram do `src/agent.js` para o núcleo, usado
  pelos dois. O `src/agent.js` encolheu 40 linhas, e a versão web ganhou o filtro que segura uma marca partida no meio
  do streaming (antes só o celular tinha).

## 4. O que a auditoria das páginas achou (e foi corrigido)

| onde | o que estava errado |
| --- | --- |
| `/bichinho`, cabeçalho | o botão novo espremia os outros (`.botao.icone` sem `flex: none`) |
| `/bichinho`, título | o título da aba não começava com "Gemini Code" |
| versão web, `/voz` | `a.chave-link` ("Pegar a minha chave grátis") com 23 px de alvo, menos que os 24 px da regra |
| versão web | a lista de páginas do `vercel.json` e a do build não tinham o `/voz` |

Os estados novos (a grade das figurinhas aberta e uma reação numa resposta) entraram em
`tests/paginasEstados.test.js`, e passam nos dois temas, no celular e no computador.

## 5. Os testes

| arquivo | o que confere |
| --- | --- |
| `tests/bichinho.test.js` | o núcleo: tempo, humor, temas, as 556 416 combinações, as formas, as figurinhas (texto, nome, desenho), chamar pelo nome, o código de levar, o guardado estragado e valores hostis |
| `tests/bichinhoSite.test.js` | o servidor: a rota, o contexto conferido, a instrução fora do histórico |
| `tests/bichinhoNavegador.test.js` | a página num Chromium de verdade (com um reconhecedor de voz falso: `tests/vozFalsa.js`) |
| `tests/conversasNavegador.test.js` | as figurinhas e as reações no chat do celular, de ponta a ponta |
| `tests/webNavegador.test.js` | o mesmo na versão web, mais o `/voz` e o "até terminar" |
| `tests/paginasAuditoria.test.js`, `paginasEstados.test.js`, `paginasTeclado.test.js` | as páginas e os diálogos novos: contraste, alvo de 24 px, ARIA, teclado, 320/390/1280 px, claro e escuro |
| `tests/site.test.js`, `tests/web.test.js`, `tests/siteForaDoAr.test.js` | as rotas, o build da web e o cache do app (o `/tuim.css` incluído) |

## 6. Honestidade (o que eu não posso prometer)

- **As animações não são infinitas:** são 556 416 combinações. Muitas, mas contáveis.
- **A voz não fica no aparelho:** quem ouve é o reconhecimento do Chrome, que usa o serviço online do Google. "Chamar
  pelo nome" **não** é uma palavra de ativação do sistema: a página precisa estar aberta, com a tela ligada.
- **O M5StickC Plus:** ainda não foi feito, e quando for, eu não consigo testar daqui (não tenho o aparelho). O
  aparelho também só tem um buzzer: não espere som de verdade.
- **A mídia com IA** (foto, vídeo, música) continua não testada contra a API real do Google aqui: só contra um servidor
  falso, com os pedidos conferidos byte a byte.
- **O CI do GitHub** continua parado pela cobrança da conta. Tudo o que digo que passou, passou nesta máquina.
