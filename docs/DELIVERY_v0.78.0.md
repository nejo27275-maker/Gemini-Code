# Entrega v0.78.0 — as chaves do projeto num lugar só, e a IA percebe a chave que faltou

Guia para a pessoa: `docs/SEGREDOS.md` (as partes 3.2 e 4).

## As chaves deste projeto, na página Chaves

- **O cartão:**
  - mostra o que o código da pasta do site lê (`src/chavesDoProjeto.js`), cada chave com "✓ no cofre", "falta" ou "em
    texto no .env" e onde é lida;
  - cada uma que falta ganha um campo de senha, com a dica do núcleo (`G.dicaDoValor`, sem mostrar o valor);
  - um valor errado segura o envio e fica no campo;
  - um botão guarda todas, e outro leva as do `.env` (o `confirm` da página é o "sim");
  - avisa as públicas e o vazamento; tudo montado com `textContent`.
- **As rotas** (`rotaChavesDoProjeto` em `src/site/servidor.js`):
  - **`POST /api/chaves/projeto`:** só nomes, a situação, onde é lida e os `.env` com chaves que faltam no cofre. Nenhum
    valor, nem do `.env`. A procura tem um prazo menor no site (2,5 s).
  - **`POST /api/chaves/projeto/guardar`:** `{ valores }`, até 30. Confere TODAS antes de guardar qualquer uma: o nome
    do sistema, o tamanho e `conferirValor`. Com problema, 400 com o motivo de cada chave e nada guardado. Depois, o
    resultado de cada chave; uma que já existe vira um erro só dela.
  - **`POST /api/chaves/projeto/levar-env`:** `levarDoEnv` (dentro do projeto, sem link, nunca protegido). O arquivo
    não é mexido; com o cofre fechado, os motivos voltam e nada é levado.
  - **Uma resposta em andamento:** guardar e levar dão 409.
- **O cartão "Outras chaves":** a rota `/api/chaves/segredos/guardar` passou a usar `normalizarValor` e
  `problemaNoValor` (400 com o motivo), e a página mostra a mesma dica no campo do valor.

## No terminal (`src/segredosCommands.js`)

- **`gemini-code segredos projeto`:** a lista (no cofre, falta, em texto no `.env`, onde é lida), os vazamentos, as
  públicas e o que fazer depois.
- **`--pedir`:** pergunta, sem mostrar na tela, cada chave que falta (as do `.env` ficam para o `--env`), todas numa
  chamada só de `perguntarSegredos`, para um cano não perder linhas. Cada valor passa pela conferência: um com
  problema diz o motivo e não é guardado; Enter vazio deixa para depois.
- **`--env`:** leva as do `.env` para o cofre depois do "s" (ou `--sim`).
- **`segredos guardar`:** a mesma conferência. O valor digitado perde o `NOME=`, as aspas e os espaços; o de um
  `--arquivo` não é mexido.

## A IA percebe a chave que faltou (`notaDeFalta` em `src/tools/index.js`)

- **Só quando o comando falhou:** "Erro ao executar (" no `run_shell`, "(falhou: " no `run_checks`.
- **Como acha a chave:** uma linha com cara de erro de chave ("is not defined", "missing", "is required", `KeyError`,
  "não definida"...) e um nome com cara de segredo nela.
  - **Falta no cofre:** a IA fica sabendo para pedir com `pedir_segredo`.
  - **Está no cofre, mas o comando não recebeu:** a IA fica sabendo para rodar de novo com `"segredos": [...]` (a
    pessoa confirma).
  - **O Mongoose** ("the `uri` parameter to `openUri()` must be a string, got undefined") ganha um aviso próprio,
    mesmo sem o nome.
- **Não contam:** os nomes que o comando recebeu (em `segredos` ou mascarados como `«segredo NOME»`), os públicos e os
  que não têm cara de segredo (`PORT`).
- **Nunca** numa rotina, para um convidado ou com o cofre fechado. Cada aviso sai uma vez por nome no processo.

## Testes

- **`tests/chavesProjeto.test.js` (4):**
  - **a página Chaves:**
    - só nomes, a situação de cada chave, as públicas, o vazamento e o `.env`;
    - o 400 com nada guardado, o nome do sistema, o vazio e o 409 com uma resposta em andamento;
    - guardar sem o `NOME=` e com a que já existe;
    - levar o `.env` (o arquivo intacto) e de novo; nenhum valor no log; o cofre fechado;
  - **`segredos projeto`:** a lista, `--pedir` numa chamada só (o `<db_password>` recusado, a vazia para depois, as
    aspas tiradas) e `--env` com "n" e com "s";
  - **`segredos guardar`:** a mesma conferência;
  - **o aviso da chave que faltou:**
    - a que falta no cofre, a que não foi passada, uma vez por nome, a recebida e a mascarada;
    - o comando que deu certo, o `run_checks`, o Mongoose, a porta e o nome público;
    - a rotina e o convidado.
- **`tests/cofreNavegador.test.js` (+1, num Chromium):** o cartão da página Chaves.
  - A lista, a dica, o `<db_password>` que segura o envio, guardar, o `.env` com um toque e a contagem depois de cada
    passo.
  - O "Outras chaves" com a dica e o envio segurado.
  - Nenhum valor na página, nem o do `.env`.
- **Ajustados:**
  - `tests/cofre.test.js`: o 409 de "já existe" agora usa uma string de conexão válida, e o 400 novo é conferido;
  - `tests/design.test.js`: a versão do APK.
- **As suítes inteiras:** 1672 testes no Node 22, no Node 24 e no fuso de São Paulo: 1671 passam, 1 pulado (o da pasta
  sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.
- **Prints conferidos** da página Chaves no celular (claro e escuro), sem erro no console e sem nenhum valor na página:
  a lista com o erro do `<db_password>`, e depois de guardar.

## O que os testes e os prints acharam durante o trabalho

- **Um teste antigo** guardava `MONGODB_URI` com o valor `outro-123` para testar o "já existe". A conferência nova
  barra isso antes, e é o certo: o teste passou a usar uma string válida e a conferir o 400.
- **O texto de exemplo do campo** ("Cole JWT_SECRET (ou use o botão do .env)") cortava no celular. Ficou só "Cole
  JWT_SECRET".

## Limites

- **O aviso da chave que faltou** reconhece as mensagens comuns ("is not defined", "missing", `KeyError`, o
  Mongoose). Um programa que falha com uma mensagem sem o nome da chave (um `TypeError` qualquer) não gera o aviso.
- **A procura no site** tem 2,5 segundos: num projeto enorme, a lista avisa que pode faltar alguma.
- **O celular de verdade e o Gemini de verdade** não foram testados (a rede deste ambiente não chega lá).
- **O Node 20** não estava disponível neste ambiente, e o CI do GitHub não roda (cobrança da conta).
