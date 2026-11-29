# O cofre de segredos — as chaves dos seus projetos, cifradas (v0.75.0; v0.77.0: a IA pede todas)

O cofre guarda as chaves que os **seus projetos** usam: a string de conexão do MongoDB, as chaves de APIs (Stripe,
OpenAI, GitHub...), as senhas de banco de dados. Elas ficam **cifradas neste aparelho**, e a IA usa sem nunca ver o
valor.

É diferente da chave do Gemini (essa é do próprio gemini-code e fica em `gemini-code config set-key` ou na página
Chaves) e da senha do app da versão web (que tranca a versão web no navegador).

## 1. O que fica protegido, e como

- **Tudo cifrado, nem os nomes ficam à vista.** O arquivo `~/.gemini-code/segredos/cofre.json` é um bloco só, cifrado
  com AES-256-GCM. Quem abrir o arquivo vê só letras sem sentido: nem `MONGODB_URI` aparece.
  - Mexer em um byte do arquivo faz ele não abrir. O gemini-code avisa e **não grava por cima**, para você não perder
    as outras chaves.
- **A chave que abre o cofre:**
  - **com a sua chave de segurança** (`gemini-code config set-passphrase`): a mesma senha protege a chave do Gemini e
    o cofre. Ela passa pelo scrypt, e sem ela o cofre não abre, nem pelo próprio gemini-code. A de convidado nunca abre
    o cofre;
  - **sem a chave de segurança:** o cofre usa uma chave guardada neste aparelho (`segredos/chave-local`, que só o
    Termux lê). Isso protege o arquivo copiado sozinho (um backup, um envio por engano), mas não o celular destravado.
    Para proteger de verdade, ligue a chave de segurança.
- **A IA não chega lá:** a pasta inteira é protegida e secreta. As ferramentas de arquivo da IA não leem nem gravam
  ali, e a sandbox esconde a `~/.gemini-code` inteira.
- **Depois de guardado, o valor não aparece mais**, nem para você: a lista mostra o nome, o tipo, os endereços (do
  MongoDB, o cluster) e uma "impressão" de 8 letras, que só diz se duas chaves são iguais.

## 2. Guardar uma chave

**No terminal** (o valor é pedido sem aparecer na tela, e não fica no histórico do terminal):

```bash
gemini-code segredos guardar MONGODB_URI
gemini-code segredos guardar STRIPE_SECRET_KEY --descricao "a loja"
gemini-code segredos guardar CHAVE_PEM --arquivo chave.pem     # uma chave de várias linhas
gemini-code segredos importar .env                             # o .env inteiro (e ele oferece apagar o arquivo)
gemini-code segredos                                           # a lista: só os nomes, nunca os valores
gemini-code segredos apagar STRIPE_SECRET_KEY
```

**No site:** a página **Chaves** (o ☰ do chat → Chaves, ou `gemini-code chaves`) tem o cartão **Outras chaves
(MongoDB, APIs, bancos)**: cole o valor, e o nome aparece sozinho pelo tipo (a string do MongoDB vira `MONGODB_URI`).

**O nome** é o da variável de ambiente que o seu código lê (`process.env.MONGODB_URI`): letras maiúsculas, números e
`_`. Os nomes do sistema (como `PATH`, `NODE_OPTIONS`, `LD_PRELOAD`, `GIT_...`) são recusados: um "segredo" com esse
nome mudaria como os programas rodam.

## 3. A chave colada no chat

Se você colar a string do MongoDB (ou um token, ou um `.env`) numa conversa, o gemini-code pergunta antes de mandar:

- **"Guardar no cofre e mandar só o nome"** (o padrão): a chave vai para o cofre, e a IA recebe só `$MONGODB_URI`.
  Na tela, a sua mensagem também fica com o nome no lugar da chave;
- **"Mandar com a chave"**: vai como você escreveu (a chave vai para a IA e fica guardada na conversa);
- **"Cancelar"**: nada vai, e o texto volta para a caixa.

Isso vale no chat do site, no chat do terminal (`[g]` guardar, `[m]` mandar, `[c]` cancelar) e na versão web. A
versão web não tem o cofre: lá a escolha é **"Tirar a chave e mandar"**. O criador de site da versão web avisa quando o
código do site tem uma chave dentro: um site de uma página é público, e quem abrir vê tudo.

O reconhecimento cobre o caso comum: um endereço com senha (`mongodb+srv://usuario:senha@...`, `postgres://...`), os
tokens com prefixo conhecido (Stripe, OpenAI, Anthropic, GitHub, GitLab, Google, AWS, Slack, SendGrid, Telegram, JWT,
chave privada) e as linhas `NOME=valor` de um `.env`. Não é uma garantia: uma senha solta no meio de uma frase não é
reconhecida.

## 3.1 A IA pede as chaves quando precisa — uma, várias ou todas de uma vez (v0.76.0 e v0.77.0)

No meio de uma tarefa, se faltar uma chave (a string do MongoDB, a chave de uma API), a IA **pede** em vez de mandar
você colar no chat. Ela pode pedir:

- **uma chave:** o nome e para que serve;
- **várias, num cartão só:** uma pergunta para tudo, com um campo por chave;
- **todas as que o projeto usa e ainda faltam** (v0.77.0): o gemini-code procura sozinho no `.env.example` (e
  parecidos) e no código que lê as chaves (`process.env.X`, `import.meta.env.X`, `os.environ`, `os.getenv`, `ENV[]`,
  `getenv`, `env::var`, `System.getenv`, o `${X}` do docker compose...). Ele ignora `node_modules`, `dist`, o ambiente
  virtual do Python e as pastas com ponto, e só olha os NOMES: o valor de um `.env` nunca sai do arquivo.
  - A IA usa isso antes de rodar ou entregar um projeto. E, quando ela escreve um código que lê uma chave que não está
    no cofre, o gemini-code avisa na hora para ela pedir.

**Como você responde:**

- **No site:** um cartão com um campo de senha por chave, o motivo e onde o projeto lê cada uma. Deixe vazio o que
  você não tiver agora. "Guardar no cofre" manda direto para o cofre (os campos esvaziam na hora); "Agora não" diz à IA
  que você não deu. Na página de voz, o mesmo pedido aparece no meio da tela.
- **No terminal:** uma pergunta por chave, e o que você digita não aparece na tela nem volta com a seta para cima.
  Enter vazio pula aquela chave.
- **A IA nunca vê os valores:** ela recebe só "guardada no cofre: MONGODB_URI (MongoDB)" e depois usa o nome.

**O gemini-code confere antes de guardar** (e o cartão continua aberto para você trocar):

- **O `<db_password>` do Atlas:** a string que o MongoDB Atlas mostra vem com `<db_password>` no lugar da senha. O
  gemini-code recusa e explica: troque pela senha do usuário do banco (a do Database Access, não a da sua conta).
- **A senha sozinha no lugar da string inteira:** `MONGODB_URI` precisa de `mongodb+srv://usuario:senha@cluster...`.
  O mesmo vale para o endereço de outro banco (um `postgresql://` onde o nome pede o do MongoDB).
- **O campo errado:** uma chave do Stripe (`sk_...`) colada onde o nome pede a do SendGrid (`SG....`).
- **Um texto de exemplo** (`COLE_AQUI`, `your_api_key`) e uma chave privada de várias linhas (essa vai pelo
  terminal: `gemini-code segredos guardar NOME --arquivo chave.pem`).
- **Colou a linha inteira do `.env`** (`MONGODB_URI=mongodb+srv://...`) ou com aspas e espaços? Ele guarda só o valor.
- **Enquanto você cola,** o cartão mostra o que o valor parece ("Parece: MongoDB (cluster0.ab1cd.mongodb.net) · 92
  caracteres") sem mostrar o valor.

**O `.env` que já tem as chaves** (v0.77.0): quando a IA pede todas e o projeto já tem algumas com valor num `.env`,
o gemini-code pergunta se leva essas para o cofre. O valor vai do arquivo direto para o cofre, sem passar pela IA. O
`.env` continua como está: para tirar as chaves em texto, apague o arquivo e rode o projeto com
`gemini-code segredos rodar -- npm start`.

**As chaves que vão para o navegador** (v0.77.0): um nome com `VITE_`, `NEXT_PUBLIC_`, `REACT_APP_`, `EXPO_PUBLIC_`
(e parecidos) entra no JavaScript que qualquer pessoa que abre o site baixa. O gemini-code não pede essas e avisa a IA
quando uma delas tem cara de segredo (`VITE_OPENAI_API_KEY`): a chave secreta precisa ficar num servidor (uma função).

**Seguro:**

- **Leia o motivo antes:** o cartão lembra que ali vão só chaves de projeto. Nunca dê a senha do seu banco, do e-mail
  ou de redes sociais, mesmo que a IA peça (um texto de fora pode tentar enganar a IA).
- **Nunca numa rotina** (ninguém para digitar) nem para um convidado. Uma chave que já está no cofre não é pedida de
  novo, a não ser que a IA peça para **trocar** uma que não funcionou (o cartão diz "troca a que está no cofre").
- **No máximo 8 por cartão;** o resto vem num próximo.
- **Prazo:** 10 minutos para você ir buscar as chaves (no MongoDB Atlas, no painel da API); depois disso, vale
  "agora não".

## 3.2 As chaves do projeto num lugar só (v0.78.0)

Sem precisar da IA, você vê todas as chaves que o projeto usa e guarda as que faltam de uma vez:

- **Na página Chaves** (o cartão "As chaves deste projeto"): a lista das chaves que o código lê, cada uma com "✓ no
  cofre", "falta" ou "em texto no .env", e onde o projeto lê (`src/app.js:1`). As que faltam ganham um campo de senha,
  com a mesma dica e a mesma conferência do pedido da IA, e um botão "Guardar no cofre" para todas. O botão "Levar do
  .env para o cofre" leva as que já estão num `.env` (o arquivo continua como está).
- **No terminal:**

  ```bash
  gemini-code segredos projeto           # a lista: o que está no cofre e o que falta
  gemini-code segredos projeto --pedir   # pergunta as que faltam, sem mostrar na tela (Enter vazio pula)
  gemini-code segredos projeto --env     # leva as que têm valor no .env para o cofre (pergunta antes)
  ```

- **Só os nomes:** a página e o terminal nunca mostram um valor, nem do `.env`.
- **A mesma conferência em todo lugar:** o cartão "Outras chaves" e o `gemini-code segredos guardar` também recusam o
  `<db_password>` do Atlas, a senha sozinha no lugar da string de conexão e a chave no campo errado, e tiram o `NOME=`,
  as aspas e os espaços.

## 4. A IA usando a chave, sem ver

- **O código lê do ambiente:** a IA sabe os nomes do cofre (nunca os valores) e escreve o código com
  `process.env.MONGODB_URI`. Ela não escreve a chave em nenhum arquivo.
- **Rodar um comando com a chave:** o `run_shell` tem o campo `segredos` (ex.: `["MONGODB_URI"]`). O comando recebe a
  chave como variável de ambiente.
  - **Sempre pergunta**, mesmo com a confirmação desligada ou uma regra "permitir", e mostra quais chaves vão.
  - Nunca roda numa rotina agendada (ninguém para aprovar) nem numa sessão de convidado.
  - A saída volta com `«segredo MONGODB_URI»` no lugar do valor, também em segundo plano (o log não guarda o valor).
- **Em toda saída de ferramenta** (um arquivo lido, o erro de um servidor MCP, um `env`), qualquer valor do cofre vira
  `«segredo NOME»` antes de a IA, o log de ações ou um hook verem. Isso vale também para as formas do valor (codificado
  num endereço, escapado num JSON, e a senha do URI sozinha, que é o que o erro de um driver costuma mostrar). A chave
  do Gemini do próprio gemini-code também sai das saídas.

- **Quando o comando falha por falta de chave** (v0.78.0): se o projeto falhar dizendo que uma chave não existe
  (`MONGODB_URI is not defined`, `KeyError: 'DATABASE_URL'`, o "uri undefined" do Mongoose), a IA fica sabendo qual
  é: se ela não está no cofre, a IA pede; se está no cofre mas o comando não recebeu, a IA roda de novo com ela em
  `segredos` (você confirma). Isso só vale quando o comando falhou de verdade, nunca numa rotina.

**Rodar o seu projeto com as chaves, sem `.env`:**

```bash
gemini-code segredos rodar -- npm start
gemini-code segredos rodar --so MONGODB_URI -- node servidor.js
```

O comando recebe as chaves no ambiente, e a saída dele também sai com `«segredo NOME»` (`--sem-mascara` mostra como
veio). Com o cofre, o `.env` com as chaves em texto não precisa mais existir.

## 5. O MongoDB no chat, passo a passo

1. **A string de conexão:** no [MongoDB Atlas](https://www.mongodb.com/docs/atlas/), no seu cluster, toque em
   **Connect**, escolha **Drivers** e copie a string (`mongodb+srv://usuario:<db_password>@cluster0...`). Troque
   `<db_password>` pela senha do usuário do banco.
2. **Liberar o celular:** em **Network Access**, adicione o endereço de onde o gemini-code vai conectar (sem isso, a
   conexão não passa).
3. **Guardar:** `gemini-code segredos guardar MONGODB_URI` e cole a string (ela não aparece na tela).
4. **Ligar o servidor MCP oficial do MongoDB:** `gemini-code mcp add mongodb`.
   - No `mcp.json` fica só a referência `${segredo:MONGODB_URI}`; o valor sai do cofre na hora de ligar o servidor.
   - Ele **só lê** (`--readOnly`): ver as coleções, buscar, contar e agregar. Para gravar:
     `gemini-code mcp add mongodb --escrita --forcar`, e cada ferramenta que grava, apaga ou cria pergunta antes.
   - A telemetria do servidor vem desligada (`MDB_MCP_TELEMETRY=disabled`).
   - As opções seguem a [documentação do servidor MCP do MongoDB](https://www.mongodb.com/docs/mcp-server/).
5. **No chat:** "quantos pedidos a loja teve esta semana?". A IA consulta pelo servidor MCP e nunca vê a string.

Um `mcp.json` antigo com chaves escritas em texto: `gemini-code segredos mcp` leva as chaves para o cofre e deixa no
arquivo só as referências. A cópia de segurança (`mcp.json.bak`) também fica sem elas. Num servidor remoto, um segredo
com endereços (o do cluster, ou os que você deu com `--hosts`) só vai no cabeçalho para esses endereços.

## 6. Colocar a chave na hospedagem

Um site de uma página (o do criador de sites, ou o do GitHub Pages) é público: **nenhuma chave pode ir para o código
dele**. Um projeto com banco de dados precisa de um servidor (por exemplo, uma função da hospedagem), e a chave vai nas
**variáveis de ambiente da hospedagem**, que cada serviço tem no próprio painel. O cofre não manda chaves para
nenhuma hospedagem sozinho.

## 7. Limites

- **Não foi testado contra um MongoDB de verdade nem no celular:** a rede deste ambiente não chega lá. O servidor MCP
  do MongoDB baixa um pacote do npm na primeira vez e não foi testado no Termux.
- **O comando aprovado pode usar a chave como quiser**, inclusive mandar para fora: a máscara impede a IA de ver o
  valor, não impede um comando de usar. Por isso todo comando com segredo pergunta antes, e mostra quais chaves vão.
- **A máscara procura os valores com 6 caracteres ou mais** (um valor menor trocaria pedaços comuns de texto). O
  gemini-code avisa quando você guarda um valor curto.
- **Sem a chave de segurança**, a chave do aparelho protege o arquivo copiado, não o celular destravado.
- **O reconhecimento da chave colada** é uma rede de segurança, não uma garantia.
