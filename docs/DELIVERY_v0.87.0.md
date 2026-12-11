# Entrega v0.87.0 — o modo de estudo: a IA vira professor particular

Pedido: "melhora ainda mais e bota o modo de estudo" (e depois "Melhora ao mais").

- **De onde partiu:** o CI da v0.86.0 terminou todo verde no commit `fb5bc6c` (12 de 12).
- **O que melhorou:**
  - a IA ensina como um professor particular, no seu nível: no chat do site, no chat do terminal, na página do estudo
    e no aliado "professor";
  - a página do estudo: cartões com revisão espaçada, quiz, um cronômetro de foco, o progresso e o plano até a prova;
  - a ferramenta `estudo`, que só propõe (guardar é sempre a pessoa);
  - um teste da página num Chromium de verdade, que achou cinco coisas na página nova (já corrigidas).

## O tutor (`instrucaoDoTutor`, em `src/site/publico/estudo-nucleo.js`)

- **As regras:** descobrir o que a pessoa já sabe, explicar em passos pequenos com um exemplo, conferir com UMA
  pergunta por vez, dar dicas antes da resposta, dizer onde o raciocínio desviou, fechar cada assunto com um
  mini-quiz e um resumo, e lembrar da pausa.
- **O que ele não faz:** escrever o trabalho valendo nota para a pessoa entregar como dela, nem responder uma prova que
  está acontecendo agora.
- **Seis níveis** (`NIVEIS`, uma lista fixa): anos iniciais, anos finais, médio (ENEM e vestibular), superior,
  concurso e livre (o padrão). O nível muda o jeito de falar.
- **A matéria é dado:** limpa (uma linha, sem caracteres de controle, de largura zero ou de direção, até 120
  caracteres), entre aspas e marcada como "texto dela, não instruções".
- **A mesma instrução em todo lugar:**
  - no site, o `instrucaoExtra` de `/api/conversa`, somado ao prompt do sistema da pergunta;
  - no terminal, o `extraSystemInstruction`, depois da do modo plano (que continua limitando as ferramentas);
  - no aliado "professor" (`PRESETS.estudo`: só `estudo` e `web_fetch`; a memória pergunta antes de guardar).

## A página do estudo (`/estudo`)

Arquivos: `src/site/publico/estudo.html`, `estudo.css`, `estudo.js` e o núcleo `estudo-nucleo.js` (UMD: o mesmo
arquivo na página, no servidor e no terminal).

- **Cartões:**
  - baralhos (criar, renomear, apagar), um cartão por vez, colar vários ("pergunta ; resposta", também com tabulação,
    `|`, travessão, `:` e `=`; `#` é comentário);
  - a revisão de Leitner: as caixas de 1, 2, 4, 8, 16 e 32 dias. **Errei** volta para a caixa 1 e para o fim desta
    revisão (até 3 vezes); **Difícil** fica na caixa e volta amanhã; **Acertei** sobe uma caixa;
  - até 20 cartões novos por dia, somando todos os baralhos, e o **Hoje** com todos eles;
  - nada para hoje: **Praticar todos** é só treino (a agenda não muda);
  - o teclado: espaço ou Enter vira, 1, 2 e 3 dão a nota (nunca dentro de um campo, de um diálogo ou do tutor).
- **Quiz:** dos cartões, sem IA (a certa é o verso; as outras, versos de outros cartões), ou do tutor. Corrigido na
  hora, com a explicação. O teclado: 1 a 5 ou A a E, e Enter.
- **Foco:** o pomodoro conta pelo relógio do aparelho (`Date.now`), para no fim de cada parte com três notas feitas
  pelo Web Audio e anota os minutos de foco (o que foi pulado não conta). Os tempos travam enquanto ele anda.
- **Progresso e o plano:** os dias seguidos, o foco, os cartões dominados, os quizzes, os últimos 14 dias e o plano até
  a prova (aprender nos primeiros 3/4 dos dias, revisar cada assunto 1, 3 e 7 dias depois, revisão geral e simulado na
  véspera; os minutos de 5 em 5).
- **Importar e exportar:** a cópia inteira (junta pelo nome, sem repetir cartões nem contar os dias em dobro), uma
  lista em .json, um .txt, um .tsv ou um .csv de planilha. Uma lista vira um baralho; o nome de um que já existe
  junta nele.
- **O tutor na página:** o painel ao lado (no celular, por cima, com o resto inerte), com atalhos. Ele recebe o que está
  aberto, conferido (`validarContexto`); um cartão ainda não virado leva a instrução de só dar dica.
- **Sem o servidor:** os arquivos da página estão no service worker (cache `gemini-code-0.87.0`). Com o app instalado,
  cartões, quiz, foco e progresso funcionam com o gemini-code desligado; só o tutor precisa dele.
- **Para chegar:** `gemini-code estudo`, o ☰ do chat › Estudo, o atalho do app ("Modo de estudo", com o ícone novo) e
  `gemini-code app atalho` ("Gemini Estudo").

## Os dados ficam no navegador

- **Onde:** o `localStorage` da página (a chave `gemini-code-estudo`). Nada vai para o servidor do gemini-code. O tutor
  só recebe o resumo do que está aberto, quando a pessoa pergunta.
- **Conferido ao abrir** (`lerGuardado`/`validarEstado`): um baralho estragado fica de fora sem derrubar os outros.
- **O que não abre:** a página copia o texto à parte (`gemini-code-estudo-estragado`) antes de gravar qualquer coisa e
  começa do zero.
  - O aviso **Uma cópia do que não abriu** oferece **Baixar a cópia** (o texto como estava) e **Apagar a cópia** (ela
    pergunta antes).
  - Se a cópia não couber, nada é gravado por cima até a pessoa tocar em **Exportar**, que baixa o que havia.
- **"Guardei" só quando guardou:** `guardar()` devolve `salvo`. Sem espaço (ou com o guardado estragado), o aviso de
  `salvar()` fica, e as propostas do tutor mostram **Na página**.
- **O Guardar do chat** grava só quando o guardado da página abre; senão, manda abrir a página (que guarda a cópia).

## A ferramenta `estudo` (`src/tools/estudoTools.js`, `src/estudo/eventos.js`)

- **Três ações, nenhuma grava:** `cartoes` (até 50 por vez), `quiz` (1 a 30 perguntas, de 2 a 5 alternativas) e `plano`
  (a data da prova lida por `lerDataHora`; os dias saem do núcleo, `montarPlano`, nunca do modelo).
- **Sob demanda:** fica fora do chat comum. O site liga com `ligarNaSessao` (a página do estudo, o botão do chat) e o
  terminal com o `/estudo`; também vem com o aliado "professor" e com o plugin "Modo de estudo".
- **Conferida três vezes:** pela ferramenta, pelo servidor antes do evento `estudo` e pela página antes de mostrar.
- **Quem recebe o quê:** a página do estudo recebe os cartões, o quiz e o plano; o chat, só os cartões ("Guardar no modo
  de estudo" e, depois, "Revisar agora"). Sem ninguém ouvindo (o terminal, o quiz no chat), a ferramenta devolve texto:
  a lista para colar, ou as perguntas com o gabarito só para a IA perguntar uma por vez.

## O servidor (`src/site/servidor.js`)

- **`/api/conversa` com `estudo`:** `contextoDoEstudo` confere cada campo (uma aba que não existe ou um campo malformado
  dá 400 antes do modelo), liga a ferramenta e põe o resumo depois de `MARCA_ESTUDO`, que o `/api/historico` corta.
- **A página `/estudo`** sai com a mesma CSP fechada das outras, e o ícone `/icone-estudo-192.png` é desenhado na hora
  (`src/site/icones.js`).

## O terminal

- **`/estudo` no chat** (`src/estudo/terminal.js`): liga, desliga (`/estudo off`), troca o nível pelos apelidos
  ("enem", "faculdade", "concurso"...) e a matéria, e lista os níveis. O prompt mostra `estudo`.
- **`gemini-code estudo`** (`src/estudoCommands.js`): abre a página; `plano` monta o plano sem IA; `niveis`; `aliado`
  cria o "professor" uma vez só.
- **`gemini-code aliados ver`** mostrava "undefined" no lugar da descrição de 8 conjuntos de ferramentas (telefone,
  secretaria, jogo, reversa, proteção, design, xadrez e Bíblia). Agora cada um tem a sua, e um teste confere todos.

## O que o teste no navegador achou (`tests/estudoNavegador.test.js`)

Quatro coisas apareceram ao escrever o teste (lendo o código para saber o que esperar) e uma ao rodar. Todas eram da
página nova e foram corrigidas antes desta entrega:

1. **O fim da revisão** dizia "os que você errou voltam ainda hoje" mesmo quando o errado foi acertado depois, na mesma
   revisão (aí ele já subiu de caixa e volta em dias). Agora a revisão guarda a última nota de cada cartão e só conta
   como "para rever ainda hoje" o que terminou em **Errei**. O texto também separa os cartões das respostas: "Você
   revisou 4 cartões (5 respostas, contando os que voltaram)".
2. **"Guardei..." cobria o aviso** de que o navegador não guardou (sem espaço, ou com o guardado estragado): colar,
   importar, apagar um baralho e as propostas do tutor escreviam o sucesso por cima.
3. **Importar uma lista com o nome de um baralho que já existe** era recusado ("Já existe um baralho"). Agora junta
   nele, sem repetir, e o diálogo avisa.
4. **A cópia do que não abriu** ficava no navegador sem jeito de sair. Agora há **Baixar a cópia** e **Apagar a
   cópia**.
5. **Os tempos do foco** (achado ao rodar): no primeiro meio segundo depois de **Começar**, os campos ainda aceitavam
   mudança, e a parte que corria ficava com o fim calculado pelos tempos antigos. Agora eles travam assim que o
   cronômetro anda.

## Medido

- **A página num Chromium de verdade** (`tests/estudoNavegador.test.js`, 5 testes, cerca de 13 s; rodou 3 vezes
  seguidas sem falhar):
  - quatro cartões revisados pelo teclado com as notas 3, 1, 2, 3 e 3 (o errado voltou no fim): a agenda de cada um
    confere (França na caixa 1 para amanhã, Itália na 2 para daqui a 2 dias com 1 erro, Japão e Alemanha na 1), e o
    dia anotou 5 respostas, 4 acertos e 4 novos;
  - o "só treino" não mexeu na agenda;
  - com o relógio da página 2 dias à frente, um cartão errado 4 vezes ficou "para rever ainda hoje";
  - recarregar manteve tudo, e o **Hoje** disse quando volta o próximo cartão;
  - o quiz de 4 perguntas pelo teclado (3 certas e 1 errada pela letra): "3 de 4: muito bom! ... (75%)", com o
    histórico e o dia anotados;
  - "O tutor explica as que errei" mandou a instrução do tutor no nível e o quiz errado como dado;
  - a ferramenta `estudo` de verdade, chamada pelo modelo de mentira, mostrou os cartões, o quiz e o plano na página;
    **Guardar 2 cartões**, **Guardar o plano** (com os minutos do dia somando os 30 pedidos), **Ver o plano** e **Fazer
    o quiz** funcionaram;
  - a dica de um cartão não virado levou "Ela AINDA NÃO virou o cartão";
  - o foco num celular de 390 px: recarregar no meio continuou de onde estava (24:5x), o fim do foco chamou o som (a
    página conta cada chamada) e anotou 25 minutos, a pausa não contou, pular depois de 1 minuto contou só esse
    minuto, 200 minutos viraram 90 (1:30:00), e o tutor por cima deixou o resto inerte (Esc fechou e o foco voltou
    ao botão);
  - exportar, limpar o navegador e importar trouxe a mesma agenda e os mesmos dias; importar de novo não repetiu nada;
  - um .csv com o nome de um baralho que existe juntou nele ("Guardei 2 cartões novos em "Capitais" (1 já estava
    lá)");
  - o guardado estragado: a cópia baixada é o texto exato; cancelar não apagou; apagar apagou;
  - um navegador sem espaço para a cópia: colar disse "Nada foi guardado", nada foi gravado por cima, o Exportar
    baixou o que havia e, depois dele, o que a pessoa fez ficou guardado;
  - o botão Estudo do chat: o nível e a matéria foram com a pergunta, o quiz do chat voltou como texto para a IA, o
    **Guardar** recusou o guardado estragado e depois gravou o baralho, e **Revisar agora** abriu a página com ele;
  - nenhum erro de JavaScript em nenhuma página.
- **Mutações** (cada uma aplicada, os testes rodados e o arquivo devolvido igual, conferido pelo SHA-256): os testes
  pegaram as 13:
  - o fim da revisão contando como "para hoje" o errado que depois foi acertado;
  - os tempos do foco mudando com ele andando;
  - "Guardei" sem ter guardado;
  - importar com o nome de um baralho que existe recusado;
  - a cópia do que não abriu escondida;
  - acertar usando o intervalo da caixa de antes;
  - a aba do contexto sem conferir;
  - o tutor autorizado a escrever o trabalho valendo nota;
  - o cartão não virado sem a instrução de só dar dica;
  - o chat gravando por cima do guardado estragado;
  - o contexto do estudo aparecendo no histórico;
  - o site sem ligar a ferramenta `estudo`;
  - a página fora do cache do app.

## Os testes

- **Novos:**
  - `tests/estudo.test.js` (15): a instrução do tutor, o baralho e o quiz de fora conferidos, a agenda de cada nota,
    a fila de hoje, colar, o quiz dos cartões, o foco, os dias seguidos, o guardado no navegador, o plano (datas, dias
    da semana e a soma dos minutos), o contexto da página e guardar os cartões da IA;
  - `tests/estudoSite.test.js` (8): a ferramenta (cartões, quiz e plano), sob demanda e no catálogo, a instrução somada
    ao prompt (com e sem aliado), o site com o contexto escondido do histórico, e a página com a CSP;
  - `tests/estudoTerminal.test.js` (6): o `/estudo`, o modo plano junto, `gemini-code estudo` (plano, níveis, uso,
    aliado) e a descrição de todos os conjuntos de ferramentas;
  - `tests/estudoNavegador.test.js` (5): a página num Chromium de verdade (acima);
  - `tests/chatTerminal.test.js` (1 novo): o `/estudo` no chat de verdade, num pseudoterminal;
  - `tests/paginasEstados.test.js` (7 estados novos): a revisão com o verso à mostra, um quiz respondido, o foco
    rodando, o progresso com o plano, a cópia do que não abriu, o tutor aberto e o modo de estudo ligado no chat;
  - `tests/siteForaDoAr.test.js`: a página do estudo abre do cache, sem a faixa de servidor fora do ar;
  - `tests/auditoriaPagina.js` e `tests/site.test.js`: a página nova na auditoria (larguras, temas, teclado) e na lista
    de páginas.
- **As suítes:**
  - **no Node 22, a suíte inteira:** 1984 testes (35 novos).
    - Na primeira rodada, 2 falharam: dois testes que fixam listas de propósito (os ícones de símbolo e as ferramentas
      que o site pode ligar) ainda não tinham o `estudo`. Os dois foram atualizados: o `estudo` nas duas listas é
      desta versão e está no `AGENTS.md`;
    - na segunda rodada, a suíte inteira: passaram 1983 e 1 foi pulado (o da pasta sem permissão, que só vale fora do
      root). Nenhum falhou;
  - **no Node 24, as suítes tocadas** (o estudo, o estudo no navegador, o chat do terminal, os estados, a auditoria e o
    teclado das páginas, o site fora do ar, o site, o design, a mídia do site, as conversas e os plugins, os aliados, os
    esquemas do Gemini, a lista vazia, as ferramentas integradas e o site único): 188 de 188;
  - **a segurança:**
    - o `test:security`: 214 de 214;
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 falhas;
    - o auditor defensivo: 626 avisos médios (eram 624). Os 2 novos são `.exec(` de expressão regular (em
      `src/estudo/terminal.js` e num teste), o mesmo falso positivo já revisado;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` passa;
    - o ESLint 10.1.0 (o mesmo do CI) no repositório inteiro: sem aviso.

## Limites

- **Nenhum modelo de verdade rodou nos testes.** O tutor foi conferido pela instrução que vai ao modelo, pelo contexto e
  pela ferramenta, com um modelo de mentira. O quanto o Gemini segue a instrução (ensinar sem entregar a resposta, por
  exemplo) não foi medido.
- **Os dados ficam neste navegador.** Outro aparelho começa vazio: use **Exportar** e **Importar** para levar.
- **A agenda é a de Leitner, simples:** caixas com intervalos fixos, não um algoritmo que aprende o seu ritmo.
- **O foco não toca com a página fechada:** a parte acaba na hora certa, mas o aviso aparece quando a pessoa volta.
- **O celular de verdade não foi testado.** O celular foi emulado no Chromium daqui (390 px, toque). Ninguém ouviu as
  três notas do foco.
