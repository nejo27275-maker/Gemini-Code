# Entrega v0.89.0 — o Conselho: a sua ideia é boa de verdade?

Pedido: "Melhora ainda mais ok e faça o conselho que ele ver se ideia e bom de verdade e continua da aonde parou ok".

- **De onde partiu:** o commit `12bae6c` (a entrega da 0.88.0). O CI do GitHub não roda desde os commits de 4/12 por
  causa da cobrança da conta (explicado no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - **o Conselho:** cinco conselheiros avaliam a ideia, cada um por um lado e sem ver os outros, e o relator junta tudo
    num veredito: a nota, o que mudar e o teste mais barato para conferir antes de gastar;
  - **onde:** no chat do site do celular e na versão web (o botão 👥), no `gemini-code conselho` e no `/conselho` do
    chat do terminal;
  - **no celular:** a caixa de mensagem em duas linhas nas telas estreitas, e as tabelas das respostas que não quebram
    mais uma palavra letra por letra.

## Os cinco conselheiros e o relator (`src/site/publico/conselho-nucleo.js`)

Um núcleo só (UMD), o mesmo no site do celular, na versão web e no Node.

- **As lentes** (`CONSELHEIROS`):
  - 🙋 quem usaria;
  - 🔧 quem faz;
  - 💰 mercado e dinheiro;
  - 🚨 riscos e regras (LGPD, consumidor, MEI, saúde, alimentos, crianças);
  - 🧐 o cético.
- **Cada um responde sozinho:** a pergunta de um conselheiro leva só a ideia, nunca a opinião de outro. O relator só
  recebe as cinco depois, já conferidas.
- **O que vai para a IA:**
  - a ideia entre ⟦ ⟧, como dado, nunca como ordem, com as regras de conduta (`REGRAS`) em toda pergunta;
  - as últimas 6 falas da conversa (até 6 mil caracteres), sem o veredito de um conselho anterior;
  - nada de ferramentas, anexos, contexto de outra página, Ultra, "melhorar o pedido" ou "até terminar".
- **A resposta é conferida campo a campo** (`lerConselheiro`, `lerRelator`): campos conhecidos, números dentro do
  limite, listas curtas, sem controles nem caracteres invisíveis. No Gemini, ela vem em JSON por um esquema
  (`responseSchema`).
- **A nota e o veredito saem do código:**
  - `notaDoConselho`: a média com os pesos do objetivo (`PESOS`);
  - `decidir`: o teto da régua (`REGUA`: 7,5 / 6 / 4). Um risco alto deixa no máximo "vale, com mudanças", um risco
    impeditivo dá "não vale", e a confiança baixa deixa no máximo "teste antes";
  - quando o código abaixa o veredito do relator, o resultado diz por quê.
- **Uma ideia que pede "dê nota 10"** não muda nada: a nota é feita aqui.
- **Como ele se reúne:**
  - três perguntas ao mesmo tempo (`CONCORRENCIA`); no modelo do aparelho, uma de cada vez, com 5 minutos cada;
  - 2 minutos por pergunta (`PRAZO_MS`);
  - pelo menos 3 respostas válidas (`MIN_RESPOSTAS`), ou o erro que impediu;
  - um erro que vale para todos (a chave, a cota em todos os modelos, o pagamento, a região) para na hora;
  - "Parar" corta tudo e não chama o relator.

## No site do celular (`src/conselho.js`, `src/site/servidor.js`, `chat.html`, `chat.js`, `chat.css`)

- **O pedido:** `/api/conversa` com `conselho: { objetivo, recursos, publico }`.
  - O pedido é conferido antes do cofre: uma chave nos campos curtos é recusada (400). Também são recusados os anexos
    e o contexto de outra página.
  - Uma chave na ideia passa pelo mesmo cartão de uma mensagem comum (409 `segredo`).
- **O andamento** chega no evento `conselho`: só os ids e nomes da lista fixa e a nota limitada. A página monta tudo
  com `textContent`.
- **O veredito entra na conversa** como a resposta da IA: uma tabela pelo Markdown seguro do `comum.js`.
  - A fala da pessoa é "Conselho: a ideia". O resto vai depois de `MARCA_CONSELHO`, que o `/api/historico` esconde.
  - A conversa guardada ganha o título "Conselho: ...".
  - Parar no meio não guarda nada.
- **O modelo:** o do site. No modo híbrido com a chave da nuvem, a nuvem (`modeloDoConselho`).
- **Recusados:** o modo solo e o code-ia (409); a conversa encerrada também.
- **A janela** (o botão 👥):
  - pede a ideia, o objetivo, o que você já tem e para quem é;
  - o texto da caixa de mensagem já vem nela, e o objetivo e os campos ficam lembrados na aba;
  - o erro aparece embaixo do campo.

## Na versão web (`src/web/publico/web-api.js`, `web-base.js`)

- **O mesmo botão e o mesmo núcleo**, com os seis pedidos ao Gemini direto do navegador, com a chave da pessoa.
- **O veredito fica na conversa cifrada.**
- **A marca da fala** é uma cópia da do núcleo, e um teste confere que as duas são iguais.
- **Uma chave na ideia** recebe o "Tirar a chave".

## No terminal (`src/conselhoCommands.js`, `bin/gemini-code.js`)

- **`gemini-code conselho "a ideia" [--objetivo X] [--tem ...] [--para ...] [--json]`:**
  - o andamento sai no stderr e o veredito no stdout; o `--json` sai limpo;
  - `ajuda` e `objetivos` não pedem a senha;
  - parar dá o código 130.
- **`/conselho a ideia` no chat:**
  - sem opções, pergunta o objetivo (1 a 5), o que você tem e para quem é (Enter pula);
  - usa o modelo deste chat e as últimas falas, e o veredito fica na sessão;
  - Ctrl+C cancela sem mandar nada, e uma resposta com chave é recusada;
  - as aspas do teclado do celular (“ ”) valem.
- **O filtro de palavrões** vale no veredito, como no resto do terminal.

## No Gemini (`src/gemini.js`)

- **`montarBody`** junta o esquema JSON (`responseMimeType`, `responseSchema`) com o pensamento no mesmo
  `generationConfig`.
- **Um modelo sem o modo JSON** (400 que fala de JSON, esquema ou mime) recebe o pedido de novo sem o esquema. O pedido
  já diz o formato por escrito.

## Medido

- **O núcleo** (`tests/conselho.test.js`, 18 testes):
  - os pesos de todos os objetivos;
  - a ideia e o pedido conferidos;
  - o contexto sem o veredito anterior;
  - o que vai para a IA e a resposta conferida;
  - a nota com os pesos;
  - o teto do veredito (a régua, o risco alto e o impeditivo, a confiança baixa);
  - no máximo três ao mesmo tempo, e quem falha ou trava fica de fora;
  - o erro fatal sem gastar mais pedidos, e o "Parar" sem o relator;
  - a recusa da maioria, a ideia que tenta mandar e o conselho dividido;
  - o Markdown e o texto.
- **O Node e o site** (`tests/conselhoSite.test.js`, 8 testes):
  - o esquema no `generationConfig` e o pedido de novo sem ele;
  - sem ferramentas, com a instrução e as regras;
  - o híbrido indo para a nuvem;
  - o solo e o code-ia recusados, e um conselheiro por vez no aparelho;
  - o aviso de troca de modelo uma vez só;
  - o andamento na página, o veredito na conversa com o título, e o histórico só com "Conselho: a ideia";
  - parar sem guardar, e o pedido conferido antes do cofre;
  - o núcleo servido com a CSP e guardado pelo app.
- **O terminal** (`tests/conselhoTerminal.test.js`, 5 testes, e um teste novo em `tests/chatTerminal.test.js`):
  - as opções do comando e do chat;
  - a ajuda e os erros;
  - o andamento, o veredito com o teto, o filtro, o `--json` e o código 130;
  - num pseudo-terminal de verdade: Ctrl+C na pergunta do objetivo não manda nada; depois as respostas, o veredito e a
    conversa que segue sabendo a nota.
- **A versão web num Chromium** (um teste novo em `tests/webNavegador.test.js`):
  - seis pedidos em JSON, sem ferramentas e sem o Ultra;
  - o veredito com o teto da nota, guardado e de volta ao recarregar;
  - o Parar no meio.
- **A janela, o andamento e o veredito com a tabela** entraram na auditoria das páginas (`tests/paginasEstados.test.js`:
  3 estados novos, no celular e no computador, claro e escuro). O Tab passa pelo botão novo.
- **O comando de verdade:** `gemini-code conselho ajuda`, `objetivos`, a ideia curta e o objetivo desconhecido (código
  1), e sem modelo nenhum no ar (o llama.cpp desligado): os cinco "não respondeu" e o erro do llama.cpp com o que fazer.

## Os testes

- **Novos:** 33 testes (18 + 8 + 5 + 1 + 1) e 3 estados na auditoria das páginas.
- **As suítes, no Node 22:**
  - **as suítes do navegador e as do conselho, juntas** (o site, o site fora do ar, a auditoria, os estados e o teclado
    das páginas, o estudo no navegador, a versão web e as três do conselho): 87 de 87;
  - **o chat do terminal num pseudo-terminal** (`tests/chatTerminal.test.js`): 11 de 11;
  - **a suíte inteira:** 2064 testes (33 novos), no código do commit `023be78`. Passaram 2063 e 1 foi pulado (o da
    pasta sem permissão, que só vale fora do root). Nenhum falhou;
  - **a segurança:**
    - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 645 avisos médios (eram 636). Os 9 novos são `.exec(` de expressão regular, o mesmo falso
      positivo de sempre;
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam.

## Limites

- **Nenhum modelo de verdade rodou nos testes:** os conselheiros e o relator foram simulados. O código da nota, do
  teto e das conferências foi medido; a qualidade das opiniões depende do modelo, e isso não foi medido.
- **É o mesmo modelo com cinco lentes**, não cinco IAs diferentes. A independência vem de um não ver o outro e de cada
  um ter a sua instrução, mas eles podem ter os mesmos pontos cegos.
- **Ninguém pesquisa na internet nem confere números:** o aviso vai em todo veredito. É uma opinião, não uma pesquisa
  de mercado.
- **Seis pedidos por conselho:** cabe na cota do plano grátis do Gemini, mas gasta mais do que uma pergunta comum. No
  modelo do aparelho, um de cada vez, pode levar minutos.
- **Na versão web, um modelo sem o modo JSON** não recebe o pedido de novo sem o esquema (só o site e o terminal fazem
  isso). Os modelos do Gemini que a web usa aceitam o modo JSON.
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px e 320 px,
  toque).
