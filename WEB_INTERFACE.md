# Interface web local do Gemini Code

A interface web é servida pelo próprio Node.js e usa a configuração local do Gemini Code. A chave do provedor permanece no computador: não é enviada para o navegador pela interface.

## Iniciar no Windows, macOS ou Linux

Requisitos: Node.js 18 ou superior e um provedor/modelo já configurado no Gemini Code.

Na pasta principal do projeto:

```bash
npm ci
npm run start:web
```

Também é possível iniciar com o comando padrão:

```bash
npm start
```

Abra no navegador:

```text
http://127.0.0.1:8787
```

O servidor usa a porta 8787 por padrão. Para escolher outra porta:

**PowerShell (Windows):**

```powershell
$env:PORT=4173
npm run start:web
```

**macOS/Linux:**

```bash
PORT=4173 npm run start:web
```

Encerre com Ctrl+C.

## Segurança e limites

- Por padrão, o servidor escuta somente em `127.0.0.1`; ele não fica exposto na rede local nem na internet.
- O chat web usa a configuração de provedor/modelo já salva pelo Gemini Code. Não cole sua chave em arquivos do projeto nem em mensagens.
- O servidor envia `allowedTools: []` e limita cada resposta a um passo: a interface web é um chat, não fornece shell, escrita de arquivos, ferramentas MCP ou acesso geral ao computador.
- As conversas usam o armazenamento local de sessões do Gemini Code; não são compartilhadas com um serviço de hospedagem.
- A versão web não substitui o agente completo da CLI. Para usar ferramentas de desenvolvimento, continue usando os comandos próprios da CLI no terminal.

A implementação de entrada em `web/server.js` encaminha para `src/webServer.js`, que contém o servidor coberto por `tests/webServer.test.js`.

## Acesso remoto

O modo remoto não é ativado por este guia. O servidor exige senha forte e HTTPS quando configurado para escutar fora do loopback. Não exponha a porta diretamente à internet nem desative essas proteções.
