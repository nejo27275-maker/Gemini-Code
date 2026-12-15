# O bichinho companheiro — o Tuim (v0.99.0)

Um companheiro que fica com você enquanto trabalha: um passarinho desenhado aqui mesmo, com o nome que você escolher,
que muda de jeito conforme o assunto da conversa, atende quando você chama pelo nome e **nunca morre**.

```bash
gemini-code bichinho                 # abre a página /bichinho no navegador
gemini-code tuim                     # o mesmo (apelidos: tuim, companheiro)
gemini-code bichinho --porta 9000    # noutra porta
gemini-code bichinho --sem-abrir     # só mostra o endereço
```

Na versão web (no navegador, sem o gemini-code rodando) é a página `/bichinho`.

## O que é

- **Dois nomes, escolhidos por você:**
  - o **nome da IA** que te acompanha — o padrão é "Mestre Supremo";
  - o **nome do bichinho** (o aparelho) — o padrão é "Tuim".
  - Os dois entram na conversa como **dado**, entre aspas, nunca como ordem.
- **Ele nunca morre e nunca adoece.** Sem você por perto ele fica com fome, com sono ou com saudade (e o desenho
  mostra), mas sempre volta quando você aparece. Não existe no código nenhum caminho que o mate: o piso de cada medida
  (`PISO`) garante que o pior caso é ele ficar triste.
- **As animações variam muito, mas não são infinitas:** o desenho é montado por partes — 14 corpos, 12 olhos, 8 bicos,
  23 efeitos, 8 enfeites, 8 cores, 3 velocidades e 6 paletas. São **556 416 combinações** (`totalDeCombinacoes()`), o
  que dá para ficar muito tempo sem repetir, e é esse o número: não prometemos infinito.
- **Ele muda com o assunto:** o que você escreve vira um dos 22 temas (música, futebol, estudo, código, comida, chuva,
  dinheiro, viagem…), e o Tuim responde com a pose, o efeito e a paleta daquele assunto.
- **Ele continua de onde parou:** o estado fica só no seu navegador (`localStorage`, a chave `gemini-code-bichinho`) e o
  tempo passa pelo relógio do aparelho (`Date.now`), então fechar a página ou recarregar não reinicia nada.
- **Levar para outro aparelho:** "Levar para outro aparelho" dá um código `tuim1.…` (o estado em base64url); no outro
  navegador, "Trazer de outro aparelho" cola o código e o bichinho continua igualzinho. Nada passa por servidor nenhum,
  e um código estragado é recusado (nunca entra um estado inventado).

## Chamar pelo nome

Marque **"Chamar pelo nome"** na página (só aparece quando o navegador tem reconhecimento de voz):

- ele fica ouvindo e **só responde quando a frase começa com o nome da IA** — "Mestre Supremo, que horas são?";
- vale "ei", "ô", "oi", "bom dia"… antes do nome (até 3 palavras), sem acento, sem maiúscula e com **um** erro de letra
  por palavra de 5 letras ou mais (o reconhecedor erra: "mestri supremo" vale);
- o nome no meio da frase não conta ("eu gosto do mestre supremo" não chama);
- **só o nome, sem pergunta:** ele pia, mostra "Oi! Pode falar." e espera a próxima frase;
- o resto do que o microfone ouve (a conversa da sala, a TV) **não vai para lugar nenhum**.

**O que isso não é:** não é uma palavra de ativação do sistema. A página precisa estar aberta e a tela ligada, e quem
ouve é o reconhecimento de voz do próprio Chrome, que usa o serviço online do Google — **a voz não fica no aparelho**.

## Conversar com ele

A página conversa pelo mesmo caminho das outras (`/api/conversa` no celular, o "servidor no navegador" na versão web),
com a mesma chave e a mesma conversa guardada. O que vai junto (`bichinho: { nomeDaIA, nomeDoAparelho, humor, tema, cor,
nivel, voz }`) é conferido pelo núcleo antes de chegar ao modelo (`validarContexto`; um campo estranho é um 400 antes de
o modelo ver qualquer coisa), e a instrução do companheiro (`instrucaoDoBichinho`) vai como `instrucaoExtra` — uma
instrução de sistema daquele pedido, que não entra na conversa guardada nem no `/api/historico`.

A IA responde como o companheiro: curto, na primeira pessoa, sem inventar sentimento que o estado não diz, e com as
regras de conduta de sempre (`seguranca-nucleo.js`).

## As figurinhas (no chat e no modo voz)

As 20 figurinhas são o próprio Tuim em 20 poses, desenhadas pelo mesmo núcleo e pintadas pelo mesmo CSS
(`src/site/publico/tuim.css`) — **nada do WhatsApp nem de ninguém**.

- **A IA manda uma** escrevendo `[figurinha:parabens]`. A página troca a marca pelo desenho; um id fora da tabela fica
  escrito como veio, e dentro de ``` ``` ``` ou `<code>` nada vira desenho.
- **Você manda** pelo botão do balão sorrindo, ao lado da caixa de mensagem: a grade abre, você escolhe e a marca entra
  na caixa (você manda quando quiser). Sozinha na mensagem, ela aparece grande, sem balão.
- **Reagir a uma resposta:** o botão "Reagir" põe uma das 8 reações embaixo dela. Ela fica **só neste navegador**
  (`localStorage`, a chave `gemini-code-reacoes`), por conversa e pela ordem da resposta, e volta quando você reabre a
  conversa; tocar nela tira.
- **Quem não enxerga:** cada figurinha tem um nome ("Parabéns!"), que é o `aria-label` do desenho, o que o "Ouvir" fala
  e o que vira o título da conversa (nunca a marca escrita).

## Onde está cada coisa

| arquivo | o que faz |
| --- | --- |
| `src/site/publico/bichinho-nucleo.js` | o núcleo (UMD: a página, o servidor e o Node): estado, tempo, humor, temas, formas, figurinhas, chamar pelo nome, código de levar |
| `src/site/publico/bichinho.js` | a página: desenho, animações, voz, conversa e os diálogos |
| `src/site/publico/bichinho.html` / `bichinho.css` | a página e o estilo dela |
| `src/site/publico/tuim.css` | o desenho (cores, paletas, animações) — a página **e** as figurinhas |
| `src/site/publico/comum.js` | `figurinha`, `porFigurinhas`, `textoComFigurinhas`: a marca vira desenho depois do Markdown |
| `src/site/servidor.js` | `/bichinho`, `/tuim.css`, o contexto e a instrução das figurinhas |
| `src/web/publico/web-api.js` | o mesmo, no navegador |
| `bin/gemini-code.js` | `gemini-code bichinho` |

## Regras para quem for mexer

- **Tudo que vem de fora passa pelo núcleo:** o estado guardado (`lerGuardado`/`validarEstado`), o código de outro
  aparelho (`deCodigo`), o contexto da página (`validarContexto`) e a figurinha (`figurinhaValida`). Tabelas sem
  protótipo e busca com `hasOwnProperty`: `__proto__` nunca é uma cor, um tema, uma figurinha ou uma reação.
- **O desenho sai só do núcleo:** `construir` cria apenas as tags e os atributos das listas (`TAGS`, `ATRIBUTOS`), sem
  `fill`, `stroke` ou `style` — a cor vem sempre das classes do `tuim.css`. A página nunca usa `innerHTML` para isso.
- **Nada do bichinho vai para servidor nenhum:** o estado, o código de levar e as reações ficam no navegador. O que sai
  é só a conversa, como em qualquer outra página.
- **Ele não pode morrer:** não acrescente nenhuma medida que chegue a zero e termine o jogo, nem doença, nem morte.
  `tests/bichinho.test.js` passa meses de ausência e confere que ele continua vivo.
- **Com "reduzir movimento" no aparelho, nada fica se mexendo** (`tuim.css`), e a vibração só depois de a pessoa ter
  tocado na página (`navigator.userActivation`).

## Os testes

- `tests/bichinho.test.js` — o núcleo: tempo, humor, temas, as combinações, as formas, as figurinhas, chamar pelo nome,
  o código de levar, o guardado estragado e valores hostis.
- `tests/bichinhoSite.test.js` — o servidor: a rota, o contexto conferido e a instrução fora do histórico.
- `tests/bichinhoNavegador.test.js` — a página num Chromium de verdade: as animações, a voz (com um reconhecedor
  falso), levar e trazer, e o que fica guardado.
- `tests/conversasNavegador.test.js` e `tests/webNavegador.test.js` — as figurinhas e as reações no chat, no celular e
  no navegador.
- `tests/paginasAuditoria.test.js`, `tests/paginasEstados.test.js` e `tests/paginasTeclado.test.js` — a página e os
  diálogos novos no claro e no escuro, no celular e no computador, e o caminho do teclado.
