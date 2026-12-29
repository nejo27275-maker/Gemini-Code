# Backend da versão web — Gemini Code

A central web usa funções serverless em `/api/gc-backend`. Ela não usa a chave Gemini do navegador para autenticar o backend e não guarda tokens OAuth no JavaScript.

## Recursos nesta primeira etapa

- Sessão anônima por navegador, assinada no servidor e entregue em cookie `HttpOnly; Secure; SameSite=Lax`.
- Armazenamento por usuário usando Upstash Redis/Vercel KV.
- Automações: criar, listar, ativar, pausar e excluir. **A execução agendada ainda não está implementada**; o endpoint informa isso e não finge executar.
- Plugins: catálogo e preferências por usuário. Gemini aparece como disponível; Google exige OAuth. OpenAI, Claude e MCP ainda precisam de adaptadores próprios e credenciais.
- Meu dia: leitura da agenda, tarefas e quantidade de e-mails não lidos, após OAuth Google. Nenhum e-mail é enviado, alterado ou apagado.

## Variáveis de ambiente na Vercel

Configure em Project → Settings → Environment Variables (Production e Preview, conforme necessário):

- `GC_SESSION_SECRET`: segredo aleatório longo usado para assinar sessões.
- `GC_TOKEN_ENCRYPTION_KEY`: chave AES-256 em Base64, com exatamente 32 bytes antes da codificação.
- `KV_REST_API_URL` e `KV_REST_API_TOKEN`: credenciais de uma instância Upstash Redis/Vercel KV.
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: credenciais OAuth do Google.
- `GOOGLE_REDIRECT_URI`: URL exata `https://SEU-DOMINIO/api/gc-backend/google`.

Exemplo para gerar segredos localmente (não cole os resultados no chat nem no Git):
```sh
openssl rand -hex 32
openssl rand -base64 32
```
Use o primeiro como `GC_SESSION_SECRET` e o segundo como `GC_TOKEN_ENCRYPTION_KEY`.

No Google Cloud Console, crie um cliente OAuth do tipo Web, adicione a URL de callback acima em Authorized redirect URIs e configure a tela de consentimento. Os escopos solicitados são somente leitura: Calendar events, Tasks e Gmail.

## Limites conhecidos

- Sem as variáveis acima, as rotas respondem com erro de configuração e a página mostra a causa; não há fallback inseguro.
- A autorização Google só funciona depois de configurar o cliente OAuth e a URL de callback.
- As automações são persistidas, mas ainda não possuem executor nem agendador. Não ative uma automação esperando que ela rode sozinha nesta versão.
- Plugins externos só serão marcados como funcionais depois que cada adaptador tiver implementação, credenciais e testes.
- O backend usa sessões anônimas por navegador nesta etapa; não há recuperação de conta entre dispositivos.
