# Baseline de segurança do Gemini Code

Este documento registra as proteções verificáveis do branch em que foi integrado. A segurança não é garantida por um único prompt: permissões, autenticação, limites, sandbox e validação devem ser aplicados pelo código.

## 1. XSS e conteúdo HTML

- A interface Cyber escapa valores dinâmicos antes de renderizar e usa CSP sem scripts inline.
- A prévia do criador de sites roda em `iframe sandbox="allow-scripts"`, sem `allow-same-origin`; o conteúdo não compartilha cookies, DOM ou origem com a interface.
- A CSP da prévia não permite scripts remotos, e `connect-src 'none'` bloqueia chamadas de rede do conteúdo.
- O material de aprendizado usa `textContent` e criação explícita de elementos para exibir texto recebido de APIs.
- Ainda é necessário revisar qualquer novo `innerHTML`, `document.write`, template HTML ou saída não confiável.

## 2–3. APIs autenticadas e exposição

- O servidor web novo permanece em `127.0.0.1` por padrão.
- O servidor web valida o cabeçalho `Host` em todas as rotas para reduzir DNS rebinding.
- Exposição remota exige senha com pelo menos 16 caracteres, `GEMINI_CODE_WEB_ALLOWED_HOSTS` e HTTPS por conexão TLS ou por proxy explicitamente confiável. `X-Forwarded-Proto` só é aceito quando a conexão veio de um endereço na lista de proxies confiáveis.
- A API web aplica limites de 120 requisições por minuto por IP e 10 mensagens por minuto por IP, além do limite de login, tamanho de corpo e uma conversa ativa.
- O servidor local principal do site exige token aleatório por execução, valida Host e Origin, aceita mutações somente com Bearer token e JSON, limita o tamanho do corpo e aplica rate limit geral/API por IP.
- A API de rotinas exige Bearer token, compara token em tempo constante, limita tentativas inválidas, requisições, conexões e tamanho de corpo.
- Cowork usa handshake autenticado e cifrado, limite de conexões, prazo de autenticação, bloqueio temporário de falhas e limite de mensagens.

Para expor o chat web por proxy reverso, configure somente os domínios esperados. Exemplo:

```bash
GEMINI_CODE_WEB_PASSWORD='uma-frase-senha-forte-e-exclusiva'
GEMINI_CODE_WEB_ALLOWED_HOSTS='chat.exemplo.com'
GEMINI_CODE_WEB_TRUST_PROXY=1
GEMINI_CODE_WEB_TRUSTED_PROXY_ADDRESSES='127.0.0.1,::1'
```

O proxy deve bloquear o acesso direto à porta HTTP da aplicação e sobrescrever, não apenas encaminhar, os cabeçalhos `Host` e `X-Forwarded-Proto`.

## 4–5. Banco de dados e SQL injection

O serviço Node do Gemini Code não declara driver SQL nem expõe um servidor de banco de dados pela rede. O painel Cyber mantém `cases.json` no diretório privado do usuário, com diretório `0700` e arquivo `0600`; os servidores de aplicação não expõem esse caminho como rota HTTP.

O aplicativo Android MinhaIA usa SQLite local dentro do armazenamento privado do app; não existe listener de banco na rede. Na revisão de `ChatStore.kt`, os comandos SQL são constantes, o limite da consulta usa `LIMIT ?`, e operações de exclusão usam `id=?` com argumentos separados. Não identifiquei concatenação de entrada do usuário em SQL nesse arquivo. O arquivo SQLite local não é declarado como criptografado pelo SQLCipher; portanto, não o trate como banco criptografado em repouso. Caso seja adicionado qualquer SQL dinâmico, use consultas parametrizadas, allowlist para nomes de tabela/coluna e privilégio mínimo.

## 6. Rate limiting

As APIs de site, web, Cyber, rotinas e Cowork têm limites documentados no código. Os limites são por IP/conexão, com mapas limitados em memória. Um proxy deve preservar IPs confiáveis sem permitir que o cliente falsifique cabeçalhos encaminhados.

## 7. Prompt injection

`src/securityPromptPolicy.js` acrescenta uma política curta no início do prompt de sistema. Arquivos, páginas, issues, saídas de ferramentas, MCP, Skills, workflows, memórias e subagentes são tratados como dados não confiáveis. A política proíbe que essas fontes ampliem permissões ou autorizem envio de segredos, instalações e ações destrutivas.

Essa orientação não elimina prompt injection. As defesas efetivas continuam sendo as allowlists, o isolamento do SO, limites das ferramentas e aprovação explícita de ações sensíveis.

## 8. Slopsquatting e cadeia de dependências

- `security/dependency-allowlist.json` lista os pacotes aprovados.
- `scripts/check-dependencies.js` verifica dependências diretas e transitivas, lockfile, registro HTTPS permitido, integrity e scripts de instalação.
- O CI executa a verificação depois de `npm ci`.
- Um pacote novo deve ser conferido pelo nome exato, mantenedor, repositório oficial e origem do registro; somente depois de revisão humana deve entrar na allowlist.

## Limites e escopo

Esta auditoria é estática e defensiva, baseada no código e nos manifests do branch. Testes automatizados cobrem os controles adicionados, mas não substituem pentest independente, revisão manual de cada rota, auditoria das dependências e configuração segura da infraestrutura. Não existe uma promessa de invulnerabilidade. A aplicação das mesmas correções aos demais branches precisa ser verificada em cada branch, pois eles têm árvores de código diferentes.
