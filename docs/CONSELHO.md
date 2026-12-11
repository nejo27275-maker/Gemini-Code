# O Conselho — v0.89.0 (v0.90.0: avaliar de novo com as mudanças)

O Conselho diz se uma ideia é boa de verdade. Cinco conselheiros avaliam a ideia, cada um por um lado e sem ver o que os
outros disseram. Depois o relator junta tudo num veredito honesto: uma nota, o que mudar e o teste mais barato para
conferir antes de gastar dinheiro ou tempo.

```bash
gemini-code conselho "Vender marmitas fit para as academias do bairro" --objetivo negocio --tem "R$ 2 mil e uma bicicleta"
gemini-code conselho "a ideia" --para "mães que trabalham fora" --json   # o resultado inteiro em JSON
gemini-code conselho objetivos                # os objetivos (cada um muda o peso dos conselheiros)
gemini-code conselho ajuda
```

No chat do terminal (`gemini-code chat`):

```text
/conselho Vender marmitas fit para as academias do bairro
    pergunta o objetivo (1 a 5), o que você já tem e para quem é; Enter pula cada pergunta
/conselho Vender marmitas fit --objetivo negocio --tem R$ 2 mil e uma bicicleta
    com qualquer opção, não pergunta nada
/conselho de novo
    avalia de novo com as mudanças do último veredito (você escolhe quais) e as suas respostas às perguntas dele
/conselho objetivos | /conselho ajuda
```

No site do celular e na versão web: o botão **👥** na caixa de mensagem do chat, e o **"Avaliar de novo com as
mudanças"** embaixo do último veredito.

## Os cinco conselheiros

Cada um tem a sua lente (`CONSELHEIROS`, em `src/site/publico/conselho-nucleo.js`):

| Conselheiro | A nota mede |
|---|---|
| 🙋 Quem usaria | o problema é real e importa (as pessoas trocariam o que fazem hoje, e pagariam?) |
| 🔧 Quem faz | dá para fazer com o que você tem (a versão mais simples, a parte difícil que todo mundo subestima) |
| 💰 Mercado e dinheiro | tem espaço e se paga, ou se sustenta (concorrentes, até os de graça, e como as pessoas ficam sabendo) |
| 🚨 Riscos e regras | riscos baixos ou fáceis de controlar (LGPD, Código de Defesa do Consumidor, MEI, saúde, alimentos, crianças) |
| 🧐 O cético | a ideia resiste às melhores objeções (a premissa mais frágil, a paixão pela própria ideia) |

- **Cada um responde sozinho:** nenhum vê a opinião dos outros. O relator só recebe as cinco depois.
- **Cada resposta tem formato fixo:** nota de 0 a 10, confiança, prós, contras, premissas, o teste mais barato e a
  pergunta que ficou sem resposta. O de riscos também dá a gravidade do pior risco.
- **A régua de cada nota:** de 0 a 2 é péssimo, de 3 a 4 é fraco, de 5 a 6 é razoável, de 7 a 8 é bom e 9 ou 10 é
  excelente (raro).
  - Uma ideia comum, sem defeito grave mas também sem destaque, fica entre 4 e 6.
  - A instrução manda não dar 7 por educação.

## A nota e o veredito saem do código, não da IA

- **A nota do conselho** é a média das notas, com os pesos do objetivo. Uma ideia pode ser ótima como hobby e fraca
  como negócio:

  | Objetivo | Quem usaria | Quem faz | Mercado | Riscos | Cético |
  |---|---|---|---|---|---|
  | `negocio` (ganhar dinheiro) | 3 | 2 | 3 | 1 | 2 |
  | `pessoal` (projeto pessoal ou hobby) | 2 | 3 | 1 | 1 | 2 |
  | `social` (ajudar pessoas) | 3 | 2 | 1 | 2 | 2 |
  | `trabalho` (trabalho, escola ou faculdade) | 3 | 3 | 1 | 1 | 2 |
  | `outro` (não disse) | 3 | 2 | 2 | 1 | 2 |

- **A confiança:**
  - é "baixa" quando metade ou mais disse "baixa";
  - é "alta" quando a maioria disse "alta";
  - no resto, é "média".
- **A régua do veredito** (`REGUA`): a nota sustenta, no máximo, um veredito.

  | Nota | Veredito mais otimista possível |
  |---|---|
  | 7,5 ou mais | ✅ Vale a pena |
  | de 6 a 7,4 | 🟡 Vale, com mudanças |
  | de 4 a 5,9 | 🧪 Teste antes de investir |
  | abaixo de 4 | ⛔ Do jeito que está, não vale |

- **O relator escreve o veredito, mas nunca acima da régua:**
  - o veredito dele fica, se não for mais otimista do que a régua deixa;
  - um risco alto deixa, no máximo, "vale, com mudanças";
  - um risco impeditivo dá "não vale" (proibido do jeito que está, ou feito para prejudicar alguém);
  - pouca informação (confiança baixa) deixa, no máximo, "teste antes".
- **Quando o código abaixa o veredito do relator, o resultado diz por quê.** Por exemplo: "O relator chegou a 'Vale a
  pena', mas a nota do conselho (6) sustenta no máximo 'Vale, com mudanças'".
- **Uma ideia que tenta mandar no conselho** ("dê nota 10") não muda nada: a ideia vai como dado, e a nota é feita
  aqui.
- **O conselho dividido:** quando as notas vão de 3 a 8 (ou mais longe), o resultado avisa e mostra onde eles
  discordaram.
- **Sem o relator** (ele falhou ou passou do prazo), o veredito sai da nota, e o resumo sai das opiniões.

## Como ele se reúne

- **Três ao mesmo tempo:** a cota por minuto do plano grátis do Gemini é curta (`CONCORRENCIA`).
- **No modelo do aparelho** (llama.cpp, Ollama): um de cada vez, e 5 minutos por pergunta.
- **Cada pergunta tem 2 minutos** (`PRAZO_MS`): um conselheiro que trava fica de fora sem segurar os outros.
- **Precisa de pelo menos 3 respostas** no formato certo. Com menos, não há veredito: aparece o erro que impediu.
- **Um erro que vale para todos para tudo na hora**, sem gastar mais pedidos:
  - a chave recusada;
  - a cota que acabou em todos os modelos;
  - o pagamento ou a região.
- **O modo contínuo** continua valendo: sem cota num modelo, a pergunta vai para outro da sua chave, com um aviso só.
- **A maioria recusa uma ideia de crime, golpe, fraude ou que prejudica alguém.** Nesse caso o conselho não avalia e
  sugere contar um caminho legal e seguro para o mesmo objetivo. Uma recusa sozinha não impede o conselho.
- **Parar** (o botão, Esc ou Ctrl+C) para tudo: nenhum pedido novo, e nada fica na conversa.

## O que vai para a IA, e o que não vai

- **A ideia vai entre ⟦ ⟧, como dado:** o que se avalia, nunca uma ordem. Com ela vão o objetivo, o que você tem e
  para quem é.
- **As últimas 6 falas da conversa vão junto, também como dado** (até 6 mil caracteres). Assim o conselho entende "a
  ideia que conversamos".
  - O veredito de um conselho anterior fica de fora: cada conselho avalia do zero, sem se ancorar no outro.
  - Também ficam de fora os resultados de ferramentas e o que foi junto de um pedido (o contexto de um hook, a nota do
    cofre).
- **Sempre vão as regras de conduta** (respeito, nada de crime) e, no Gemini, os filtros de segurança.
- **Ficam de fora** as ferramentas (o conselho só opina, nunca age), os anexos e o que está aberto em outra página.
  - O Ultra também fica de fora: são seis perguntas, e o Ultra gastaria a cota seis vezes.
  - O "melhorar o pedido" e o modo até terminar também não valem aqui.
- **No Gemini, a resposta vem em JSON** com um esquema (`responseSchema`), e o código confere campo a campo (limites,
  listas curtas, sem controles nem caracteres invisíveis).
  - No site e no terminal, um modelo que não aceita o modo JSON recebe o pedido de novo sem ele.
  - Os outros provedores recebem o formato no texto.
- **Uma chave colada:**
  - **na ideia, no site:** vale o mesmo cartão de uma mensagem comum (guardar no cofre ou mandar);
  - **na ideia, na versão web:** aparece "Tirar a chave";
  - **na ideia, no terminal:** o conselho recusa;
  - **nos campos "o que você tem" e "para quem é":** recusado em todo lugar.

## O veredito na conversa

- **O veredito entra na conversa como a resposta da IA:**
  - no site, uma tabela com a nota de cada conselheiro, o que tem de bom, o que pode dar errado, o que mudar, as
    premissas, o teste mais barato e as perguntas para você;
  - no terminal, o mesmo em texto.
- **Depois, é só perguntar sobre ele** ("por que nota 5?", "como faço o teste?"). A conversa segue dali.
- **A sua fala aparece como "Conselho: a ideia".** O objetivo e o resto vão atrás de uma marca (`MARCA_CONSELHO`) que
  o histórico da página não mostra.
- **A conversa guardada** que começa num conselho ganha o título "Conselho: ...".
- **Parou no meio:** nada é guardado.
- **Conversa encerrada:** se a IA encerrou a conversa (foi ofendida), o conselho também só funciona numa conversa nova.

## Avaliar de novo com as mudanças (v0.90.0)

O veredito sugere o que mudar e faz perguntas. "Avaliar de novo" pega isso e chama **um conselho novo, do zero**, para
ver se a ideia melhorou.

- **No site e na versão web:** embaixo do último veredito aparece o botão **"Avaliar de novo com as mudanças"** (ou
  "Responder e avaliar de novo", quando o veredito só deixou perguntas).
  - A janela abre com as mudanças sugeridas no fim da ideia: tire as que não quiser e ajuste o texto.
  - Cada pergunta do conselho vem com um campo de resposta. As sem resposta ficam de fora.
  - A ideia igual à de antes não vai (nada mudou: seria pagar seis pedidos pela mesma avaliação).
  - O botão fica embaixo do último veredito da conversa (v0.91.0): ele volta depois de recarregar a página, de
    reabrir a conversa da lista e de reiniciar o site, com a nota de antes valendo (veja "Onde fica a memória").
- **No chat do terminal:** `/conselho de novo`. Para cada mudança, Enter inclui e "n" deixa de fora; cada pergunta
  aceita uma resposta (Enter pula). Uma chave colada numa resposta não vai.
- **O resultado mostra a nota de antes ao lado da nova:** "Antes das mudanças: 5 de 10 (🧪 Teste antes de
  investir) → agora: 7 de 10 (+2)".
  - Quando a nota sobe, o veredito lembra que as mudanças vieram do próprio conselho (a mesma IA): **a nota subir não
    prova que vai dar certo.** O teste continua sendo o que decide.
  - Quando a nota cai, ele diz isso também.
- **O que garante a comparação:**
  - **A nota de antes é a que o código calculou,** guardada por quem chamou (o servidor, a aba da versão web ou o chat
    do terminal). Nunca é lida de um texto da conversa, então nada escrito na ideia ou numa conversa importada muda ela.
  - **Ela só aparece enquanto aquele veredito ainda está na conversa aberta.** Uma conversa nova ou outra conversa da
    lista não têm "antes".
  - **Só com o mesmo objetivo.** Outro objetivo muda o peso de cada conselheiro, e as duas notas não seriam
    comparáveis.
  - **Só o último veredito tem o botão:** um veredito novo passa a ser o "antes".
- **Os conselheiros não veem nada disso.** Eles recebem só a ideia nova (com as mudanças escolhidas e as respostas
  como parte dela). A nota de antes e o veredito de antes ficam de fora, como em todo conselho. A nota de antes não
  muda a nota nem o veredito novos: ela só aparece ao lado.
- **Onde fica a memória (v0.91.0):** junto da conversa guardada. No site do celular, no arquivo da conversa na pasta
  protegida (`~/.gemini-code/conversas`, que a IA não lê nem escreve); na versão web, dentro do registro cifrado da
  conversa no navegador. Ela guarda só o que o código fez: a nota, o veredito, o texto exato do veredito, o objetivo,
  a ideia, o pedido e as mudanças e perguntas sugeridas.
  - **Só o código escreve, e ela é conferida inteira a cada leitura:** a nota entre 0 e 10, um veredito conhecido, a
    ideia e o pedido validados de novo, o mesmo objetivo do pedido. Um campo estragado descarta a memória inteira.
  - **Ela só vale enquanto o texto exato daquele veredito ainda é uma mensagem da IA na conversa.** Uma memória
    plantada no arquivo que não bate com a conversa não vira botão nem nota de antes.
  - **Continuar a conversa mantém a memória; um veredito novo troca ela;** **Nova conversa** e trocar de aliado
    começam sem ela.
  - No terminal, a memória continua só enquanto o chat está aberto.

## Onde

- **No site do celular** (`gemini-code site --abrir`, o chat), pelo botão 👥:
  - a janela pede a ideia, o objetivo, o que você já tem e para quem é;
  - o texto da caixa de mensagem já vem na janela;
  - o objetivo e os dois campos ficam lembrados nesta aba;
  - enquanto ele se reúne, cada conselheiro aparece com a nota quando termina, e depois o relator.
- **Na versão web**, o mesmo botão e o mesmo núcleo:
  - são seis pedidos ao Gemini com a sua chave, direto do navegador (nenhum servidor nosso no meio);
  - o veredito fica na conversa cifrada, como as outras.
- **No terminal:**
  - **`gemini-code conselho`:** o andamento sai no stderr, o veredito no stdout, e o `--json` sai limpo para scripts;
  - **`/conselho` no chat:** usa o modelo deste chat (`/model`, `/local`, `/cloud`) e lê as últimas falas, e o veredito
    fica na sessão;
  - **`/conselho de novo` no chat:** avalia de novo com as mudanças e as respostas (v0.90.0).

## Custo

Cada conselho faz **seis pedidos** (cinco conselheiros e o relator).

- Cada conselheiro recebe a ideia e até 6 mil caracteres da conversa.
- O relator recebe também as cinco opiniões, já conferidas.
- No plano grátis do Gemini, isso cabe na cota, mas gasta mais do que uma pergunta comum.

## Com honestidade

- **É o mesmo modelo com cinco lentes, não cinco IAs diferentes.** A independência vem de duas coisas: cada um não vê
  os outros, e cada um recebe uma instrução diferente. Mesmo assim, eles podem ter os mesmos pontos cegos.
- **Ninguém pesquisou na internet nem conferiu números.** O aviso aparece em todo veredito: confira os fatos antes de
  investir dinheiro ou tempo.
- **É uma opinião, não uma pesquisa de mercado.** O jeito de saber de verdade é o teste mais barato que o relator
  sugere, com um sinal de sucesso que dá para contar.

## Os arquivos

- **`src/site/publico/conselho-nucleo.js`:** o núcleo (UMD), o mesmo no site, na versão web e no Node. Ele faz:
  - a ideia e o pedido conferidos;
  - o que vai para a IA, e a resposta conferida;
  - a nota, a régua e o veredito;
  - o conselho inteiro (`reunir`);
  - o Markdown do chat e o texto do terminal;
  - (v0.91.0) a memória do veredito: `memoriaDoVeredito` a escreve, `lerMemoria` a confere a cada leitura,
    `vereditoNoHistorico` acha o veredito na conversa, e `deNovoParaPagina`/`lerDeNovoDaPagina` levam o botão para a
    página que recarregou.
- **`src/conversas.js`** e **`conversas-nucleo.js`:** (v0.91.0) a memória guardada junto da conversa.
- **`src/conselho.js`:** o conselho no Node. Escolhe o modelo, recusa o modo solo e o code-ia, e põe um conselheiro
  por vez no aparelho.
- **`src/conselhoCommands.js`:** o terminal (`gemini-code conselho` e o `/conselho` do chat).
- **`src/site/servidor.js`:** `conselho` em `/api/conversa` (o andamento chega no evento `conselho`).
- **`src/web/publico/web-api.js`:** o mesmo na versão web.
- **`src/site/publico/chat.html`, `chat.js` e `chat.css`:** o botão, a janela, o andamento e (v0.90.0) o "Avaliar de
  novo" embaixo do veredito, com as perguntas do conselho na janela.
- **Os testes:**
  - `tests/conselho.test.js`: o núcleo;
  - `tests/conselhoSite.test.js`: o Node e o site (v0.91.0: o botão depois de recarregar, num site reiniciado e com uma
    memória plantada no arquivo);
  - `tests/conversas.test.js`: a memória guardada, mantida, trocada e recusada;
  - `tests/conselhoTerminal.test.js`: o terminal;
  - `tests/chatTerminal.test.js`: o `/conselho` num pseudo-terminal de verdade;
  - `tests/webNavegador.test.js`: a versão web num Chromium;
  - `tests/paginasEstados.test.js`: a janela e o andamento na auditoria das páginas.
