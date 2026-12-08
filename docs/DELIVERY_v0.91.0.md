# Entrega v0.91.0 — procurar nos cartões, treinar os que mais erra e o conselho que volta

Pedido: "Melhora ainda mais e deixa perfeito ok".

- **De onde partiu:** o commit `41d8d87` (a entrega da 0.90.0). O CI do GitHub continua parado pela cobrança da conta
  (explicado no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - **tudo passado a limpo:** todas as páginas do site do celular e da versão web foram usadas num Chromium de verdade
    com cliques, toques, teclas e textos aleatórios, também com os dados do navegador estragados de propósito. E o
    "servidor" da versão web recebeu milhares de pedidos estranhos. O que apareceu foi consertado e ficou nos testes;
  - **o modo de estudo:** procurar nos cartões e "Treinar os que mais erro";
  - **o Conselho:** o "Avaliar de novo com as mudanças" volta depois de recarregar a página, de reabrir a conversa e
    de reiniciar o site.

## A varredura

- **As páginas** (o roteiro está fora do repositório, no rascunho da sessão; o que ele achou virou teste fixo):
  - 18.240 ações aleatórias em 4 rodadas completas (as sementes 11, 22, 33 e 44), 120 por página e por fase: 152
    passagens de página, num Chromium no tamanho de celular (390 px, toque);
  - as páginas: as 12 do site do celular (o chat, a voz, Meu dia, Chaves, Design, Xadrez, Treino, Música, Estudo,
    Bíblia, Automações e Plugins) e as 7 da versão web (o chat, Estudo, Xadrez, Música, Treino, Design e o app);
  - cada página duas vezes: começando limpa e com lixo no `localStorage` (textos que não são JSON, listas no lugar de
    objetos, `__proto__`, campos com o tipo trocado, 20 mil caracteres);
  - as ações: tocar em botões, abas, campos e links, escolher nas listas, arrastar, escrever textos estranhos (vazios,
    enormes, números e datas que não existem, HTML, caracteres de direção invisíveis, emoji, `__proto__`, caminhos) e
    mandar, teclas soltas e com Ctrl, recarregar, responder às permissões;
  - conferido a cada passo: nenhuma exceção, nenhum erro no console, nenhuma violação da CSP, nenhuma resposta 5xx
    do servidor e nenhuma página que trava ou sai do site.
- **O "servidor" da versão web** (`web-api.js`): 20 mil pedidos às rotas, com corpos estranhos (listas, números,
  textos enormes, campos trocados, ids que não são texto).
- **O resultado:** nas páginas, o único aviso foi o tempo do "Meu dia" (502), que precisa da internet e aqui não tem:
  é a resposta certa. No "servidor" da versão web e na revisão do código novo apareceram os quatro defeitos abaixo.
  - Um falso alarme era do próprio roteiro: ele não aceitava o aviso "sair da página?" das Automações (que existe de
    propósito, para não perder uma automação sem salvar) e achava que a página seguinte tinha saído do site. Com o
    roteiro consertado, a parte da versão web das rodadas 11 e 33 foi rodada de novo, sem achados.

## O que foi consertado

- **Na versão web, um "id" que não é texto dava erro interno:** apagar, abrir, renomear, fixar ou exportar uma
  conversa com um `id` que era uma lista ou um objeto dava 500. Agora `idDe` só aceita texto, e o pedido é recusado
  com uma mensagem clara (400). O teste manda 5 ids estranhos a cada uma das 5 rotas (`tests/webNavegador.test.js`).
- **Um acento escrito à parte ficava fora da marca da busca:** "e" seguido do acento como outro caractere (a forma
  NFD) ficava com a letra marcada e o acento fora. Agora a marca junta cada acento à letra dele (`MARCA_DE_LETRA`).
- **Na memória do conselho, um pedido estragado virava o pedido padrão:** agora a memória inteira é recusada
  (`lerMemoria`), e a página faz o mesmo com o que o histórico manda (`lerDeNovoDaPagina`).
- **A busca e a marca discordavam no sigma do fim da palavra, no grego ("ς"):** passar o texto inteiro para
  minúsculas escolhe a forma final, e uma letra sozinha não. A busca achava o cartão, mas o trecho não ficava
  marcado. Agora as duas usam a mesma regra (`dobrar`).

## Modo de estudo (`estudo-nucleo.js`, `estudo.js`, `estudo.html`, `estudo.css`)

- **Procurar nos cartões** (no baralho aberto, com 2 cartões ou mais):
  - filtra a lista enquanto você escreve (`buscarCartoes`): sem ligar para acento, maiúscula nem caracteres
    invisíveis (`paraComparar`), na pergunta e na resposta, e com várias palavras só os cartões que têm todas;
  - o trecho achado fica marcado com as letras do próprio cartão (`trechosDaBusca`). Cada pedaço é montado com
    `textContent`, então o texto de um cartão nunca vira HTML (um `<b>` escrito no cartão continua texto);
  - a linha de baixo diz quantos têm o que você procurou ("2 cartões têm “reacao” (de 5).") ou que nenhum tem;
  - abrir outro baralho começa sem busca; um cartão que você escreve ou cola aparece em cima mesmo com uma busca
    aberta (ela se limpa sozinha); editar um cartão mantém a busca;
  - as teclas no campo escrevem (não viram atalho).
- **Treinar os que mais erro (N)** (`filaDosDificeis`):
  - junta até 20 cartões que você já errou, os mais difíceis primeiro: mais erros e menos acertos (a mesma conta que
    diz ao tutor quais você mais erra, `dificeis`);
  - é sempre treino: a caixa, a data, os acertos e os erros de cada cartão não mudam. A revisão diz "os que mais erro
    (só treino)" e o fim dela diz que a agenda não mudou;
  - o botão só aparece quando há cartão errado.

## O Conselho: o "Avaliar de novo" volta

- **Antes:** o botão "Avaliar de novo com as mudanças" valia só para o veredito que acabou de chegar. Ao recarregar a
  página, reabrir a conversa da lista ou reiniciar o site, ele sumia.
- **Agora a memória do veredito fica junto da conversa guardada:**
  - no celular, no arquivo da conversa, na pasta protegida das conversas (`CONVERSAS_DIR`, que as ferramentas da IA
    não leem nem escrevem); na versão web, dentro do registro cifrado da conversa;
  - só o código escreve nela (`memoriaDoVeredito`): a nota calculada, o veredito, o texto exato do veredito, o
    objetivo, a ideia, o pedido e as mudanças e perguntas sugeridas;
  - cada leitura confere tudo de novo (`lerMemoria`): a nota de 0 a 10, um veredito conhecido, a ideia e o pedido
    validados, o mesmo objetivo. Um campo estragado descarta a memória inteira;
  - ela só vale enquanto aquele veredito ainda está na conversa, como uma mensagem da IA com o texto exato
    (`vereditoNoHistorico`). Uma memória plantada no arquivo, que não bate com a conversa, não vira botão nem nota de
    antes.
- **O que volta:** o botão embaixo do último veredito (`deNovoParaPagina` manda o índice dele entre as mensagens
  mostradas, e a página confere de novo com `lerDeNovoDaPagina`) e a nota de antes ao lado da nova.
- **Uma conversa nova começa sem a memória** (também pelo "Limpar" e, no celular, ao trocar de aliado). A conversa de
  antes continua com a dela: reabrir pela lista traz o botão de volta. Apagar a conversa apaga a memória junto.

## Medido

- **O modo de estudo:**
  - `tests/estudo.test.js`: a busca (acento, maiúscula, invisíveis, todas as palavras, frente ou verso), a marca nas
    letras do original (também com o acento separado) e a fila dos difíceis (até 20, os mais difíceis primeiro, sem
    os que nunca errou);
  - `tests/estudoNavegador.test.js`, num Chromium: a busca sem acento, a marca, a conta, o texto que não vira HTML,
    as teclas no campo, o cartão novo e o colado com a busca aberta, a edição que mantém a busca, outro baralho sem
    busca, e o treino dos difíceis com a agenda de cada cartão igual no fim.
- **O Conselho:**
  - `tests/conselho.test.js`: a memória (o que é guardado, o que é recusado), o veredito achado só pelo texto exato e
    o índice, e o que a página confere;
  - `tests/conversas.test.js`: a memória guardada com a conversa, conferida, e que fica ao continuar, renomear e
    fixar;
  - `tests/conselhoSite.test.js`: o botão volta depois de recarregar e num servidor novo ao reabrir a conversa; limpar
    e trocar de aliado tiram; uma memória plantada não vale;
  - `tests/webNavegador.test.js`, num Chromium: na versão web, o botão volta depois de recarregar a aba, com a nota de
    antes, e o registro guardado é o cifrado.
- **A auditoria das páginas:** `tests/paginasEstados.test.js` ganhou o baralho com a busca aberta e o botão dos
  difíceis (celular e computador, claro e escuro).

## Os testes

- **Novos:** 9 testes, e mais conferências em 3 que já existiam (dois da versão web no navegador e o dos estados da
  auditoria das páginas).
- **As suítes, no Node 22:**
  - **a suíte inteira** (commit `63951a6`): 2088 testes. Passaram 2087 e 1 foi pulado (o da pasta sem permissão, que
    só vale fora do root); nenhum falhou;
  - **a segurança:**
    - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 647 avisos médios (os mesmos da 0.90.0);
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam.

## Limites

- **Nenhum modelo de verdade rodou nos testes:** os conselheiros e o tutor foram simulados. O que foi medido é o
  código (a busca, a agenda dos cartões, a memória do conselho), não a qualidade das respostas.
- **A varredura não é infinita:** ela cobre os cliques, os textos e os dados estragados que foram gerados, não todas as
  combinações possíveis.
- **Uma conversa guardada antes da 0.91.0 não tem a memória:** nela, o botão "Avaliar de novo" não volta. Chame o
  conselho pelo 👥 (a nota de antes não aparece nesse caso).
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px e 320 px,
  toque).
