# Entrega v0.92.0 — responder antes de virar o cartão e tudo conferido com dados hostis

Pedido: "melhora ainda mais deixa perfeito ok".

- **De onde partiu:** o commit `7f14421` (a entrega da 0.91.0). O CI do GitHub continua parado pela cobrança da conta
  (explicado no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - **dados hostis em tudo:** as rotas do site do celular, as ferramentas da IA, os comandos do terminal e os núcleos
    que as páginas usam receberam valores estranhos de propósito. O que apareceu foi consertado e ficou nos testes;
  - **o modo de estudo:** responder antes de virar o cartão, escrevendo ou falando, com a página sugerindo a nota.

## A varredura

Os roteiros ficam fora do repositório, no rascunho da sessão; o que eles acharam virou teste fixo
(`tests/entradasHostis.test.js` e mais conferências em `tests/argumentos.test.js`).

- **Os valores mandados:**
  - objetos com `toString`/`valueOf` que não são funções (`{"toString":1}`): `String()`, `Number()` e um texto com
    `${...}` lançam o erro interno do V8 ("Cannot convert object to primitive value");
  - os nomes que todo objeto herda (`constructor`, `toString`, `__proto__`, `hasOwnProperty`);
  - listas no lugar de textos, textos no lugar de listas, objetos dentro de listas, números absurdos, `NaN`, textos
    de 20 mil caracteres.
- **Onde, e quanto:**
  - **as rotas do site do celular:** 11 mil pedidos (ids e textos do corpo, nomes de chaves, tipos de arquivo
    enviado);
  - **as ferramentas da IA:** 34.884 chamadas em 5 rodadas, com argumentos que trazem um objeto dentro de uma lista, um
    campo de item com o tipo trocado e nomes herdados;
  - **os núcleos:** 95.340 chamadas aos 13 que validam o que vem de fora (estudo, xadrez, música, efeitos, descrição,
    design, treino, conversas, segredos, conselho, contexto, melhorar e as automações), trocando cada campo do exemplo
    por cada valor hostil;
  - **os comandos do terminal:** 11.525 execuções, mais 208 com as opções dos presets do `mcp`.
- **Conferido a cada passo:** nenhum erro interno do V8, nenhum "[object Object]" ou "function Object()" no
  resultado, nenhuma resposta 500, nada gravado onde não devia.
- **O resultado:** a última rodada de cada uma não achou mais nada.

## O que foi consertado

- **Nomes herdados passavam como se fossem da tabela.** Agora cada consulta usa só o que é da própria tabela
  (`hasOwnProperty`, depois de conferir que é texto). Os casos que mais importavam:
  - **`mcp off __proto__`** dizia "desligado" e punha `desativado = true` no protótipo de TODO objeto do processo; e
    `mcp remove constructor` dizia "removido" sem remover nada;
  - **na proteção do celular**, um app instalado por um instalador chamado "constructor" contava como de loja. O
    `vigiar --agir` não age sozinho num app de loja, então ele escapava;
  - **no Google**, "constructor" virava um serviço pedido no login;
  - **`config toString x`** gravava `"undefined": "x"` no config.json;
  - **um plano da Bíblia** chamado "hasOwnProperty" era gravado, e a Bíblia ficava quebrada;
  - **na análise de APK**, um elemento `<constructor>` virava componente, e uma permissão terminada em ".toString"
    virava sensível;
  - **e ainda:** os modelos e os nós das automações, os apelidos do `adb`, os presets do `mcp`, as opções dos
    aliados, os tipos de subagente, as redes, as cores, formatos e posições da edição de foto e vídeo, os
    instrumentos da música, o tipo de um arquivo enviado ao site, o perfil de DNS e o tipo de arquivo do Drive.
- **Objetos onde vai texto ou número.** Antes, eles quebravam com o erro interno do V8, e no site isso era um 500.
  Agora:
  - cada núcleo e cada rota converte só por `comoTexto` (um texto, ou um número finito como texto, senão vazio) e
    `numeroDe` (um número, ou um texto não vazio por `Number`, senão `NaN`);
  - o que não serve vira vazio ou uma recusa em português (400/404).
- **Os argumentos das ferramentas, também por dentro.** O tipo agora é conferido também dentro de listas e objetos
  (`valorComTipoErrado`): um objeto como item de uma lista de textos, um campo de texto dentro de um item
  (`todos[0].content`) e um objeto onde vai uma lista. Antes, a IA lia "[object Object]" ou o erro cru do Node.
- **MCP:**
  - a lista de conectores da página Plugins olhava o campo `disabled`, e um servidor desligado com `mcp off`
    aparecia como ligado. Agora ela lê o mesmo `desativado` que o cliente MCP;
  - um `mcpServers` que é uma lista é recusado com o que arrumar, e nada é gravado. Antes, `mcp add` gravava nele e o
    servidor sumia do JSON em silêncio. O `loadMcpServers` trata a lista como "nenhum servidor";
  - as opções do `mcp add` ficam num objeto sem protótipo: `--__proto__ x` é uma opção desconhecida, não some calada.
- **Na página Chaves (as chaves do projeto),** um nome `__proto__` fazia o erro dele sumir, e as outras chaves eram
  guardadas mesmo com uma recusada. Agora os erros ficam num objeto sem protótipo, e nada é guardado.
- **As frases:**
  - `compras` sem preço diz "Informe o valor (ex.: 25,90)." (era 'Valor inválido: "undefined"');
  - o vídeo sem arquivo (`media hologram-2d`, `hologram-pyramid` e a ferramenta) diz o que falta (era o erro cru
    do Node sobre `paths[0]`);
  - a lista de tipos das automações não diz mais "Saída: undefined" e ganhou o "Meu dia";
  - o JSON de uma automação que não abre diz perto de qual caractere, em português (era o texto do V8, em inglês e com
    um pedaço do que veio);
  - os erros de arquivo das ferramentas (o nome longo demais, o arquivo que não existe) vêm em português.
- **Conversas guardadas:** um id que chega numa lista ou num objeto é recusado. Antes, o arquivo saía e a lista
  ficava apontando para ele.

## Modo de estudo: responder antes de virar (`estudo-nucleo.js`, `estudo.js`, `estudo.html`, `estudo.css`)

- **O campo:** embaixo da pergunta, **Responder antes de virar (se quiser)**. Escreva e aperte Enter, ou toque no
  microfone e fale. O cartão vira e a página compara a sua resposta com a do cartão (`conferirResposta`).
- **A comparação:**
  - **ignora:** acento, maiúscula, pontuação, o artigo do começo e espaço a mais;
  - **entende:**
    - vírgula ou ponto nos números ("3,14", ",5", "1.500", "2,3,5");
    - "H2O" e "H₂O";
    - os itens de uma lista em qualquer ordem ("Lisboa e Porto" é "Porto; Lisboa");
    - as alternativas de uma resposta curta, entre palavras ("Paris ou Roma");
    - a explicação entre parênteses ou depois de um travessão;
    - "c"/"e" e "v"/"f";
  - **não confunde:**
    - um item só de uma lista é "em parte";
    - "2 ou -2" e "x = 2 ou x = -2" pedem as duas soluções;
    - "1 / 2" é uma fração;
    - "1914 – 1918" é um intervalo;
    - um número diferente nunca é "quase" nem "em parte" (1998 não é 1999, 10² não é 102).
- **A nota é sempre da pessoa:**
  - **Certo** sugere Acertei, **Quase** (um erro de digitação) sugere Difícil e **Diferente** sugere Errei;
  - **Em parte** e a resposta longa ("compare você mesmo") não sugerem nada;
  - a sugerida ganha um anel e a palavra "sugerida" (nunca só a cor), e a agenda só muda quando a pessoa escolhe.
- **O teclado:** dentro do campo, "1", "2", "3" e o espaço são texto. Com o campo vazio, Enter vira como antes. Quem
  respondeu no campo continua nele no próximo cartão: no celular, o teclado não fecha a cada cartão.
- **A voz, só do navegador:**
  - o microfone é pedido (`pedirMicrofone`) e solto na hora; sem reconhecimento, o botão nem aparece;
  - o que é ouvido aparece no campo, e o cartão vira no fim da fala. Um erro ou o silêncio devolvem o campo como
    estava;
  - um cartão virado enquanto o microfone era pedido não começa a ouvir;
  - **Ouvir** lê a pergunta ou a resposta. Dar a nota ou sair da revisão para a fala;
  - a página não manda a voz a lugar nenhum. No Chrome, o reconhecimento do próprio navegador usa a internet (como
    no chat), e os docs dizem isso.
- **O tutor:** recebe o que a pessoa respondeu só com o cartão virado. `validarContexto` guarda a resposta só quando
  `revelado`, numa linha, até 300 letras. O resumo refaz a comparação no núcleo, sem confiar na da página. Antes de
  virar, ele só dá dicas.

## Medido

- **O núcleo** (`tests/estudo.test.js`, 6 testes novos): a comparação (acento, maiúscula, pontuação, artigo), os
  números (vírgula, milhar, ",5", "2,3,5", expoente e índice, um número diferente nunca "quase"), os erros de
  digitação, as partes e as alternativas (a lista, a ordem, o "ou" de uma frase longa e de uma conta, o travessão e o
  intervalo, "Pedro Segundo" e "Dom Pedro II"), "c"/"e" e "v"/"f", os valores hostis, e a resposta que só vai para o
  tutor com o cartão virado.
- **A página num Chromium** (`tests/estudoNavegador.test.js`), com um reconhecimento e uma voz de mentira que o
  teste comanda (`VOZ_FALSA`):
  - escrever e Enter: a comparação e a nota sugerida, com a agenda igual até a pessoa escolher;
  - a nota da pessoa vence a sugerida;
  - o campo com o foco no próximo cartão, e "1" e o espaço dentro dele como texto;
  - o microfone recusado e depois aceito, a fala que vira o cartão sozinha, e o cartão virado durante o pedido do
    microfone que não começa a ouvir;
  - o Ouvir que liga e desliga, e a nota que para a fala;
  - o desfazer que volta o cartão sem a comparação;
  - o tutor só com a resposta depois de virar.

  A conferência do `mesmoCartao` foi tirada de propósito para ver o teste falhar: ele falhou.
- **A auditoria das páginas** (`tests/paginasEstados.test.js`): dois estados novos, a resposta escrita antes de virar
  e a comparação com a nota sugerida (celular e computador, claro e escuro). Agora são 32 estados.

## Os testes

- **Novos:** 21 testes. São 13 em `tests/entradasHostis.test.js`, 6 em `tests/estudo.test.js`, 1 em
  `tests/argumentos.test.js` e 1 em `tests/estudoNavegador.test.js`, mais 2 estados na auditoria das páginas.
- **Ajustados:**
  - `tests/conversas.test.js`: o campo `desativado`, que é o que o cliente MCP respeita;
  - `tests/mcpPresets.test.js`: as opções lidas sem protótipo, de propósito.
- **As suítes, no Node 22:**
  - **a suíte inteira** (o `7f14421` com as mudanças desta entrega): 2109 testes. Passaram 2107 e 1 foi pulado (o da
    pasta sem permissão, que só vale fora do root). 1 falhou: o `mascarar e lerFlags`, que comparava o protótipo das
    opções dos presets do `mcp`. As opções agora vêm sem protótipo, de propósito; o teste foi ajustado e passa. Os
    arquivos mexidos enquanto a suíte rodava passaram de novo depois: 53 de 53 (argumentos, automações, entradas
    hostis e os presets do `mcp`) e o estudo no navegador, 8 de 8;
  - **a segurança:**
    - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 648 avisos médios. São os 647 da 0.91.0 mais 1 falso positivo: o teste novo que roda o
      próprio `gemini-code` com argumentos fixos;
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam.

## Limites

- **A comparação é de texto, não de sentido.** Ela não sabe que "Dom Pedro II" e "Pedro Segundo" são a mesma pessoa
  (diz "em parte" e não sugere nota), nem que uma resposta certa com outras palavras está certa. Por isso a nota é
  sempre da pessoa.
- **A voz depende do navegador:** no Chrome, o reconhecimento usa a internet (o serviço do próprio navegador, não do
  gemini-code); sem reconhecimento, o botão não aparece. Os testes usam uma voz de mentira: o microfone de verdade
  não foi testado aqui.
- **A varredura não é infinita:** ela cobre os valores que foram gerados, não todas as combinações possíveis.
- **Nenhum modelo de verdade rodou nos testes:** o tutor foi simulado.
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px e 320 px,
  toque).
