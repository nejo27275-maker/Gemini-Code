# Entrega v0.90.0 — tudo conferido de verdade, desfazer a nota e o conselho de novo

Pedido: "melhora ainda mais ok deixa perfreito ve todas as funcoes e add mais ok".

- **De onde partiu:** o commit `542c99f` (a entrega da 0.89.0). O CI do GitHub continua parado pela cobrança da conta
  (explicado no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - **tudo conferido:** cada comando, cada `/comando` do chat, as rotas do site e as ferramentas da IA, com entradas
    erradas de propósito. O que quebrou foi consertado e ficou nos testes;
  - **o modo de estudo:** desfazer a última nota, e as três notas com datas diferentes num cartão novo;
  - **o Conselho:** "Avaliar de novo com as mudanças", com a nota de antes ao lado da nova.

## A varredura

- **O terminal:** a ajuda de cada comando do `gemini-code` e de cada apelido, cada `/comando` do chat e os subcomandos,
  numa pasta de usuário vazia.
- **O site do celular:** 77 mil pedidos às rotas, com corpos estranhos (listas, números, textos enormes, campos
  trocados).
- **As ferramentas da IA:** cerca de 96 mil chamadas com argumentos errados (tipos trocados, campos faltando, valores
  absurdos). Metade com a pessoa respondendo "não", metade como rotina sem ninguém.
- **O resultado:** nada travou nem derrubou o processo. O que apareceu foi mensagem confusa e comando que fazia a coisa
  errada; está tudo abaixo.

## O que foi consertado no terminal (`bin/gemini-code.js` e os comandos)

- **`COMANDO --help`** (ou `-h`, ou `gemini-code help COMANDO`) mostra a ajuda daquele comando e não faz mais nada:
  - não pede a senha nem prepara um modelo (`SO_AJUDA`);
  - antes, `sub --help` e `ciencia --help` mandavam "--help" para a IA, `chat --help` abria o chat, `backups --help`
    procurava um arquivo "--help" e `genait --help` criava um checkpoint;
  - os apelidos levam ao comando certo (`APELIDOS`: `council` é `conselho`, `music` é `musica`, `keys` é `chaves`...).
- **Um comando que não existe:**
  - sai com o código 1, para um script perceber;
  - sugere o mais parecido (`comandoParecido`): "Você quis dizer: gemini-code conselho?".
- **No chat, um `/comando` que não existe** não vai mais para a IA (gastava uma chamada):
  - aparece "Comando desconhecido" com o mais parecido (`comandoDoChatParecido`);
  - um caminho como `/etc/hosts o que é isto?` continua indo;
  - `/ajuda` é o `/help`, e `/imagem` sozinho mostra como usar.
- **Os seus comandos em `.gemini-code/commands`** com o nome de um comando do chat (de `/nova` a `/conselho`) não
  aparecem mais na lista: nunca rodariam (`RESERVADOS`).
- **Outros:**
  - `media music` e `media sound` com uma opção (`--segundos 2`) explicam que a duração vai na descrição. Antes criavam
    uma pasta chamada "--segundos";
  - `reversa info arquivo` diz que "info" não é uma ação e como pedir o resumo;
  - `automacao lista` e `aliados lista` funcionam;
  - o `/custo` diz "Chamadas à IA na nuvem" (também vale para o provedor compatível com a OpenAI).

## O que foi consertado nas ferramentas da IA (`src/tools/index.js`, `adbTools.js`, `godotTools.js`, `imagemTools.js`, `securityTools.js`)

- **Um campo com o tipo errado não roda a ferramenta** (`campoComTipoErrado`):
  - vale para um campo de texto ou de número que chega como objeto ou true/false, e para uma lista num número;
  - a IA lê qual campo e o tipo certo, em vez de "ação desconhecida: [object Object]" ou do erro cru do Node
    (`ERR_INVALID_ARG_TYPE`);
  - um campo `..._json` que chega como objeto vira o JSON dele;
  - a conferência lê as declarações das próprias ferramentas, então vale para todas.
- **Um comando com o caractere nulo** é recusado com uma mensagem clara, como o caminho já era.
- **No `adb`**, o que falta ou não serve é dito ANTES da confirmação (`erroAntesDePerguntar`): o código de pareamento,
  o endereço, o app, a tecla, as coordenadas. Antes ela chegava a perguntar "parear com undefined?".
- **Caminhos que chegavam como lista ou número** (o `projeto` do Godot, a `saida` da imagem, a `pasta` da varredura de
  segurança) dizem que esperam um caminho em texto.

## Modo de estudo (`estudo-nucleo.js`, `estudo.js`, `estudo.html`)

- **Desfazer a última nota** (o botão ou Ctrl+Z fora dos campos):
  - volta uma nota por vez, até o começo da revisão, também depois do fim dela;
  - o cartão volta para a agenda de antes (`agendaDoCartao`, `voltarAgenda`), com o texto de agora;
  - a conta do dia perde só o que a nota somou, nunca abaixo de zero (`tirarDoDia`);
  - um cartão que tinha voltado para o fim da fila (porque errou) sai dela, e o cartão aparece de novo para outra nota.
- **As três notas com datas diferentes:**
  - num cartão novo, "Acertei" vai direto para a caixa de 2 dias, então as notas dão hoje, amanhã e 2 dias;
  - cada botão mostra quando o cartão volta com aquela nota, pela mesma conta da nota (`diasDeCadaNota`).

## O Conselho: "Avaliar de novo com as mudanças"

- **Onde:** embaixo do último veredito, no site do celular e na versão web; no terminal, `/conselho de novo`.
- **A janela** (`chat.js`, `chat.html`, `chat.css`):
  - abre com as mudanças sugeridas no fim da ideia (tire as que não quiser) e as perguntas do conselho, cada uma com
    um campo (até 300 caracteres);
  - as perguntas sem resposta ficam de fora; a mesma mudança não entra duas vezes (`ideiaComMudancas`);
  - a ideia igual à de antes não é avaliada de novo: a janela diz isso e nada é enviado;
  - só o último veredito tem o botão.
- **Um conselho novo avalia do zero:** os conselheiros veem só a ideia nova, nunca o veredito nem a nota de antes.
- **A nota de antes ao lado** (`comAnterior`): "5 de 10 → agora: 7 de 10 (+2)".
  - É a nota que o código calculou, guardada pelo próprio programa: o servidor, a aba da versão web ou o chat do
    terminal. Nunca é lida da conversa.
  - Só aparece com o mesmo objetivo (outros pesos não se comparam) e enquanto aquele veredito ainda está na conversa.
  - Ela não muda a nota nova nem o veredito.
- **Com honestidade:** quando a nota sobe, o veredito lembra que as mudanças vieram do próprio conselho (a mesma IA) e
  que a nota subir não prova que vai dar certo. O teste continua sendo o que decide.
- **No terminal** (`perguntarDeNovo`):
  - pergunta mudança por mudança (S/n) e cada pergunta (Enter pula);
  - uma resposta que parece uma chave, ou com mais de 300 caracteres, não vai: a pergunta volta uma vez e, se vier de
    novo assim, fica de fora;
  - Ctrl+C cancela sem mandar nada.
- **Um defeito achado pelo teste do navegador e consertado antes da entrega:** fechar a janela e abrir de novo bem
  rápido terminava a vez anterior depois de a nova abrir, e ela apagava as perguntas da nova (as respostas não iam).
  Agora só a vez mais recente limpa esse estado.

## Medido

- **O terminal:**
  - `tests/cli.test.js`: o `--help` de todos os comandos da ajuda geral e de todos os apelidos sai com 0, fala do
    comando certo e não cria nada na pasta (nem checkpoint, nem o arquivo "--help"); o comando errado sugere o
    parecido e sai com 1;
  - `tests/chatTerminal.test.js`, num pseudo-terminal de verdade: o `/comando` desconhecido não chega à IA, `/`,
    `/imagem` sozinho e `/ajuda` ajudam, e um caminho vai.
- **As ferramentas:**
  - `tests/argumentos.test.js`: o campo com o tipo errado, o `..._json` como objeto e o caractere nulo;
  - `tests/adbTools.test.js`: o erro antes da confirmação.
- **O modo de estudo:**
  - `tests/estudo.test.js`: as três datas diferentes, a mesma conta da nota, e o desfazer que devolve a agenda e
    tira do dia só o que a nota somou;
  - `tests/estudoNavegador.test.js`, num Chromium: o botão e o Ctrl+Z, uma nota por vez, também depois do fim, com a
    agenda guardada conferida a cada passo.
- **O Conselho:**
  - `tests/conselho.test.js`: o que o veredito deixa para avaliar de novo, a ideia montada e a nota de antes (subiu,
    caiu, igual) sem mudar a nova;
  - `tests/conselhoSite.test.js`: no servidor, a nota de antes é a calculada, só com o veredito na conversa e o mesmo
    objetivo;
  - `tests/conselhoTerminal.test.js`: o `/conselho de novo` inteiro;
  - `tests/webNavegador.test.js`, num Chromium: a janela, Cancelar com o foco de volta, a ideia igual recusada, a
    ideia montada que chega aos conselheiros como dado, a nota de antes, outro objetivo sem ela e a conversa nova sem
    o botão;
  - `tests/paginasEstados.test.js`: a janela do "de novo" na auditoria das páginas (celular e computador, claro e
    escuro).

## Os testes

- **Novos:** 15 testes, e 2 ganharam mais conferências com um nome novo (o da revisão espaçada e o do comando
  desconhecido). Mais 1 estado na auditoria das páginas e 1 caso no teste do comando `reversa`.
- **As suítes, no Node 22:**
  - **a suíte inteira, primeira rodada** (commit `fac577f`): 2079 testes. Passaram 2077, 1 foi pulado (o da pasta sem
    permissão, que só vale fora do root) e 1 falhou:
    - a mensagem nova da `reversa` dizia que "lib.so" não era uma ação em `reversa lib.so app.apk` (dois arquivos),
      em vez de "informe um arquivo só";
    - corrigido no `f559b32`: a mensagem só vale quando a palavra também não é um arquivo, e o teste ganhou o caso
      "info lib.so", que faltava;
  - **a suíte inteira, de novo no código final** (commit `f559b32`): 2079 testes. Passaram 2078 e 1 foi pulado (o
    mesmo); nenhum falhou;
  - **a segurança:**
    - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 647 avisos médios (eram 645). Os 2 novos estão nos testes: o `execFile` do teste do
      `--help` e um `.exec(` de expressão regular;
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam.

## Limites

- **Nenhum modelo de verdade rodou nos testes:** os conselheiros e o tutor foram simulados. O que foi medido é o
  código (a ideia montada, a nota de antes, a agenda do cartão), não a qualidade das respostas.
- **A varredura não é infinita:** os 77 mil pedidos e as 96 mil chamadas cobrem as formas erradas que eu gerei, não
  todas as combinações possíveis.
- **O botão "Avaliar de novo" só vale para o veredito que acabou de chegar:** depois de recarregar a página, reabrir a
  conversa da lista ou reiniciar o site, ele não volta. Chame o conselho de novo pelo 👥 (a nota de antes não aparece
  nesse caso).
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px e 320 px,
  toque).
