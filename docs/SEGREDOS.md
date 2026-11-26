# O cofre de segredos — as chaves dos seus projetos, cifradas (v0.75.0)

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

## 3.1 A IA pede a chave quando precisa (v0.76.0)

No meio de uma tarefa, se faltar uma chave (a string do MongoDB, a chave de uma API), a IA **pede** em vez de mandar
você colar no chat:

- **No site:** aparece um cartão "A IA pede uma chave para o projeto: MONGODB_URI", com o motivo e um campo de senha.
  "Guardar no cofre" manda a chave direto para o cofre (o campo esvazia na hora); "Agora não" diz à IA que você não deu.
  Na página de voz, o mesmo pedido aparece no meio da tela.
- **No terminal:** a mesma pergunta, e o que você digita não aparece na tela nem volta com a seta para cima.
- **A IA nunca vê o valor:** ela recebe só "guardado no cofre: MONGODB_URI (MongoDB)" e depois usa o nome.
- **Leia o motivo antes:** o cartão lembra que ali vão só chaves de projeto. Nunca dê a senha do seu banco, do e-mail
  ou de redes sociais, mesmo que a IA peça (um texto de fora pode tentar enganar a IA).
- **Nunca numa rotina** (ninguém para digitar) nem para um convidado. Uma chave que já está no cofre não é pedida de
  novo.
- **Prazo:** 10 minutos para você ir buscar a chave (no MongoDB Atlas, no painel da API); depois disso, vale "agora
  não".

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
