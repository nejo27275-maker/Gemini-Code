# O servidor da versão web (a Central)

A versão web funciona inteira no navegador, sem servidor nenhum. A **Central** (`/central`) é a única página que usa um: as
funções da Vercel em `api/gc-backend`. Ela serve para o que precisa durar mais do que uma aba aberta:

- **A ligação com o Google que não cai.** Em "Meu dia", o acesso ao Google vale uma hora. Pela Central, ele é renovado pelo
  servidor: agenda de hoje e de amanhã, tarefas e quantos e-mails não lidos (só leitura; nada é enviado, mudado ou apagado).
- **As ideias de automação.** Você anota aqui; "Montar" leva a ideia para a página Automações, onde a IA desenha os passos e
  a automação roda de verdade. O servidor só guarda: ele não executa automações.
- **O estado das integrações**, sem botão de ligar o que ainda não existe no servidor.
- **Apagar tudo** o que é seu do servidor, com um botão.

## Configurar (quem publica o site, uma vez)

Sem isto, a página mostra os nomes que faltam e diz onde fazer cada coisa sem servidor.

1. **Um banco pequeno:** na Vercel, *Storage › Upstash for Redis* (o plano grátis serve). A integração cria `KV_REST_API_URL` e
   `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`: os dois nomes servem).
2. **Dois segredos**, gerados no seu aparelho (nunca no chat nem no Git) e postos em *Settings › Environment Variables*:

   ```sh
   openssl rand -hex 32      # GC_SESSION_SECRET
   openssl rand -base64 32   # GC_TOKEN_ENCRYPTION_KEY
   ```

3. **O Google (opcional):** no Google Cloud Console, crie um cliente OAuth do tipo *Aplicativo da Web*, ponha
   `https://SEU-DOMINIO/api/gc-backend/google` em *URIs de redirecionamento autorizados* e guarde `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` (esse mesmo endereço). Os escopos são só de leitura: agenda, tarefas e Gmail.
4. Publique de novo (*Deployments › Redeploy*).

## Como ele protege os seus dados

- **A sessão** é um número sorteado, assinado pelo servidor, num cookie que a página não lê (`HttpOnly; Secure; SameSite=Lax`). Não
  há conta nem senha: os dados ficam ligados a este navegador, e outro aparelho não os vê.
- **O acesso ao Google** fica cifrado (AES-256-GCM) no banco; a chave só existe na Vercel. A entrada usa `state` e PKCE: a volta do
  Google só vale no navegador que saiu daqui, uma vez.
- **"Desconectar"** apaga o acesso no servidor e também no Google. **Sem uso por 40 dias**, tudo some sozinho.
- **Cada pedido que muda algo** precisa vir da própria página, e cada endereço de internet tem um limite de 90 pedidos por minuto (o
  endereço fica guardado só como um resumo, por dois minutos).
- **Nenhum erro** mostra texto do Google, do banco ou do código: só as frases do gemini-code. Todo pedido para fora tem prazo de 8 s.
- **A sua chave do Gemini** (e a das outras IAs) nunca passa por este servidor.

## O que ainda não existe

- Executar ou agendar automações no servidor (elas rodam com a página Automações aberta, ou no gemini-code do aparelho).
- Conta para usar os mesmos dados em dois aparelhos.
- Conferido só com um banco e um Google de mentira (`tests/central.test.js`, `tests/centralNavegador.test.js`): a entrada no Google
  de verdade depende do cliente OAuth de quem publica.
