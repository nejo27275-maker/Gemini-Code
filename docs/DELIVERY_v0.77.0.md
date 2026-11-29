# Entrega v0.77.0 — a IA pede todas as chaves de uma vez, e olha o próprio print

Guias para a pessoa: `docs/SEGREDOS.md` (a parte 3.1) e `docs/PRINT.md`.

## As chaves do projeto (`src/chavesDoProjeto.js`)

- **Só nomes:**
  - **onde procura:** os arquivos de exemplo (`.env.example`, `.env.sample`, `.env.template`, `.env.dist`...), o
    código e o `${X}` do docker compose;
  - **o código:** `process.env.X` (também `?.` e `['X']`), a desestruturação de `process.env`, `import.meta.env`,
    `Bun.env`, `Deno.env.get`, `os.environ`, `os.getenv`, `os.Getenv`, `ENV[]`, `$_ENV`, `env()`, `config()`,
    `env::var`, `env!`, `System.getenv`, `Environment.GetEnvironmentVariable`, `Platform.environment` e
    `System.get_env`;
  - **de um `.env` de verdade,** só o nome e se tem valor: nenhum valor sai da procura.
- **O que é segredo vem do nome:**
  - a palavra no fim (KEY, TOKEN, SECRET, PASSWORD, CREDENTIALS...), com um pedaço curto depois no máximo
    (`API_KEY_V2`, `SECRET_KEY_BASE`);
  - não contam os pedaços que só descrevem a chave (`TOKEN_TTL`, `KEY_PREFIX`, `SALT_ROUNDS`, `PRIVATE_KEY_PATH`);
  - contam os endereços de banco (`MONGODB_URI`, `DATABASE_URL`, `REDIS_URL`, `*_CONNECTION_STRING`).
- **As públicas** (`VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`, `EXPO_PUBLIC_`, `NUXT_PUBLIC_`, `PUBLIC_`, `GATSBY_`,
  `VUE_APP_` e as publicáveis) ficam marcadas. Uma delas com cara de segredo de verdade (`VITE_OPENAI_API_KEY`) é um
  vazamento.
- **O que fica de fora:**
  - os links e as pastas com ponto;
  - `node_modules`, `dist`, `build`, `vendor` e os ambientes virtuais do Python (pelo `pyvenv.cfg`, não pelo nome);
  - os arquivos minificados, binários ou com mais de 512 KB, e o que é protegido ou secreto do gemini-code (pelo
    caminho e pelo inode);
  - além disso, a procura para nos limites: 5000 arquivos, 40 MB e 6 segundos.

## O valor colado (`segredos-nucleo.js`, no servidor, no terminal e na página)

- **`normalizarValor`:** tira os espaços das pontas, a linha inteira do `.env` (`NOME=`, `export NOME=`) e as aspas
  em volta.
- **`problemaNoValor`** recusa com o motivo:
  - o `<db_password>` do Atlas (com a explicação do Database Access) e qualquer outro `<...>`;
  - o texto de exemplo (`COLE_AQUI`, `your_api_key`);
  - a chave privada sem as quebras de linha;
  - a senha sozinha onde o nome pede a string de conexão, e o endereço de outro banco;
  - uma chave de um serviço conhecido onde o nome pede a de outro (a do Stripe no campo do SendGrid).
- **Só avisa** a senha de exemplo dentro de um endereço (um banco local pode ter mesmo a senha `password`).
- **O que a mensagem nunca repete:** um pedaço do valor. Ela só cita os marcadores conhecidos (`<db_password>`,
  `<password>`...); para o resto, diz "o trecho entre < >".

## `pedir_segredo`

- **Uma, várias ou todas:** `nome` e `motivo`, `chaves` (até 30 na chamada, 8 por cartão; o resto volta como
  "faltam ainda") ou `todas: true`.
- **O que fica de fora do pedido:**
  - o que já está no cofre (a não ser com `trocar: true`, que substitui e avisa no cartão);
  - os nomes do sistema;
  - as públicas (com `todas`) e os vazamentos (a IA é avisada);
  - as chaves com valor num `.env`: uma pergunta só leva essas para o cofre (`levarDoEnv`: dentro do projeto, sem link,
    nunca protegido), e o `.env` não é apagado.
- **O contrato com quem pergunta** (o site e o terminal): o pedido leva `conferir` e `guardar`. O valor vai da pessoa
  direto para `guardar`, e a ferramenta recebe só `{ guardadas, naoDeu, erros }`. Um pedidor antigo, que devolvia o
  valor, ainda funciona.
- **A resposta para a IA:** as guardadas (nome, tipo e endereços), as que a pessoa não deu (não insistir), as que já
  estavam no cofre, as levadas do `.env`, as recusadas, as públicas, o vazamento e como usar (`run_shell` com
  `segredos`). Nunca um valor.

## No site, no terminal e depois de gravar código

- **A rota `/api/segredo`:**
  - recebe `{ id, valores }` (ou o `valor` de antes, para uma chave);
  - confere TODOS antes de guardar qualquer um: com problema, 400 com o motivo de cada chave e nada guardado;
  - depois guarda e devolve o resultado de cada chave, sem nenhum valor;
  - os pedidos abertos aparecem no `/api/historico` com as chaves, e o "Parar" conta como "agora não".
- **As páginas:**
  - o cartão do chat e o painel da página de voz montam um campo por chave (`textContent`);
  - o motivo comum aparece uma vez só, e cada chave mostra onde o projeto a lê;
  - a dica enquanto a pessoa cola usa o mesmo núcleo, sem mostrar o valor;
  - um valor errado segura o envio e fica no campo, e o resultado diz o que foi e o que ficou para depois.
- **O terminal:** uma pergunta escondida por chave na mesma interface do chat. Um valor com problema ganha uma segunda
  chance, o Enter vazio pula e o Ctrl+C cancela as que faltam.
- **Depois de gravar código (`notaDeChaves`):**
  - só quando a gravação aconteceu ("Arquivo salvo:" / "Editado:");
  - o texto NOVO é lido, e a IA fica sabendo das chaves que faltam no cofre (cada nome uma vez por processo) e dos
    vazamentos;
  - nunca numa rotina, para um convidado ou com o cofre fechado.
- **O prompt do agente:** antes de rodar ou entregar um projeto que lê chaves, `pedir_segredo` com `todas: true`.

## A IA olha o print (`print_site`, `conferir`)

- **O primeiro print vai para o modelo** (`imagem.descrever`) com uma pergunta fixa de revisão: texto cortado,
  sobreposição, rolagem para o lado, contraste, imagem quebrada, botão pequeno, o que não carregou.
- **Com prazo e cortável:** 90 segundos (`PRAZO_CONFERIR_MS`), e o "Parar" e o Ctrl+C cortam pelo sinal
  (`acompanharTarefa`). O `imagem.descrever` agora repassa o sinal ao pedido.
- **A resposta** vem limpa (sem controles nem invisíveis, as linhas ficam) e marcada como conteúdo da página. Uma
  falha vira uma linha ("não deu para olhar o print agora") e nunca derruba a ferramenta.
- **`conferir: false`** só tira o print.

## Testes

- **`tests/todasAsChaves.test.js` (9):**
  - **os nomes:** a tabela do que é segredo, do que é público e do que vaza;
  - **a procura:**
    - o código em várias linguagens (JavaScript, Python, Go, Rust, Java, Ruby, PHP, Deno e Bun), a desestruturação,
      o compose e as linhas;
    - no `.env`, só o nome;
    - um projeto com todas as armadilhas (`node_modules`, venv, `.github`, minificado, grande, binário, link para
      fora), e o limite;
  - **o valor colado:** a tabela inteira, e um pedaço da chave entre `< >` que nunca volta na mensagem;
  - **`chaves`:** um cartão, o que já está no cofre, o nome do sistema, o vazamento, o `trocar`, o motivo, o convidado
    e a rotina;
  - **`todas`:** o "n" e o "s" do `.env`, as públicas, o vazamento, o limite de 8 e o projeto sem chaves;
  - **o site:**
    - o 400 por chave com nada guardado, o resultado por chave e o "Parar";
    - nenhum valor nos eventos, no log ou no histórico;
    - o mesmo limite no servidor e na ferramenta;
  - **depois de gravar:** uma vez por nome, `edit_files`, o vazamento, sem gravar, na rotina, para o convidado, e pela
    ferramenta de verdade.
- **`tests/pedirSegredoPrint.test.js` (8, era 7):**
  - os textos novos, e o pedidor antigo ainda funcionando;
  - o print do Chromium de verdade revisado por um modelo de mentira (o primeiro, o do celular, 780 px);
  - a revisão limpa, o `conferir: false`, o erro e o "Parar";
  - o sinal no `imagem.descrever`.
- **`tests/chatTerminal.test.js` (+1, num pseudo-terminal):** duas chaves, o `<db_password>` recusado e pedido de novo,
  o Enter vazio que pula, nada na tela.
- **`tests/cofreNavegador.test.js` (+2, num Chromium):**
  - o cartão de duas chaves no chat: a dica, o `<db_password>` que segura o envio, a string certa ("Parece: MongoDB
    (cluster0...)") e uma para depois;
  - o painel da página de voz.
- **Ajustado:** `tests/design.test.js` (a versão do APK).
- **As suítes inteiras:** 1667 testes no Node 22, no Node 24 e no fuso de São Paulo: 1666 passam, 1 pulado (o da pasta
  sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.
- **Prints conferidos no celular** (claro e escuro), sem erro no console e sem nenhum valor na página:
  - o cartão de três chaves com o erro do `<db_password>`, a string certa e o resultado;
  - o painel da página de voz.

## O que os testes e os prints acharam durante o trabalho

- **A chave colada no campo errado** (a do Stripe no campo do SendGrid, porque as chaves vêm em ordem alfabética)
  passava só com um aviso. Agora segura o envio.
- **O mesmo motivo se repetia em cada chave** do cartão: agora aparece uma vez só. Na página de voz, uma chave só
  mostrava o nome duas vezes.
- **A mensagem do `<...>` repetia o trecho colado;** no terminal, ela podia voltar para a IA. Agora só repete os
  marcadores conhecidos.
- **A limpeza da revisão** tira o ESC; o resto da sequência (`[2J`) vira texto sem efeito. O teste esperava outra coisa
  e foi corrigido.

## Limites

- **A procura das chaves** acha os jeitos comuns de ler o ambiente, não todos: um nome montado em tempo de execução
  (`process.env['DB_' + x]`) não aparece. O nome diz o que é segredo: um nome fora do padrão (`MINHA_CONEXAO`) não entra
  no "todas", mas a IA pode pedir pelo nome.
- **A revisão do print** é do modelo e olha só o primeiro print. Não foi testada com o Gemini de verdade (a rede deste
  ambiente não chega lá): nos testes, um modelo de mentira recebe o print de verdade.
- **O Chromium no Termux e o celular de verdade** não foram testados; o MongoDB de verdade também não.
- **O Node 20** não estava disponível neste ambiente, e o CI do GitHub não roda (cobrança da conta).
