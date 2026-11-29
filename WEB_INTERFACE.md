# Interface web principal do Gemini Code

A interface recomendada é o **Modo Site completo**, o mesmo que a CLI oferece. Ele não é o servidor web simplificado de leitura: usa o servidor mantido em `src/site/servidor.js` e o inicializador `src/siteComando.js`.

## Iniciar no Windows com VS Code

Requisitos: Node.js 18 ou superior. Abra o terminal integrado do VS Code na pasta raiz do Gemini Code e execute:

```powershell
npm ci
npm run start:web
```

O navegador será aberto automaticamente. O terminal também mostrará o endereço completo do site, normalmente começando por:

```text
http://127.0.0.1:8765/chat#t=...
```

Se o navegador não abrir, copie o endereço completo mostrado no terminal. **Não compartilhe esse endereço completo**: o fragmento `#t=...` contém um token temporário de acesso, que muda a cada execução.

Atalhos equivalentes:

```powershell
npm start
```

Para usar outra porta:

```powershell
npm run start:web -- --porta 8766
```

Para deixar o sistema escolher uma porta livre:

```powershell
npm run start:web -- --porta 0
```

Encerre o servidor com Ctrl+C no terminal em que ele foi iniciado.

## O que essa interface oferece

O Modo Site completo reúne a conversa com o agente, modo voz, microfone e leitura das respostas, envio de foto/vídeo/áudio, aliados/agentes pessoais, conversas, criador de design, xadrez, Bíblia, automações por nós, plugins, modo treino, estúdio de música, Meu Dia e a página de chaves. A disponibilidade de cada integração depende de configuração, provedor, permissões e recursos do aparelho.

As ações que exigem aprovação mostram confirmações na página. A interface não transforma recursos externos em capacidades locais: operações como mídia, Google, Android/ADB e modelos dependem das ferramentas e integrações correspondentes.

## Segurança e credenciais

- O Modo Site escuta em `127.0.0.1` por padrão: fica acessível somente no próprio computador.
- Cada execução cria um token aleatório. Ele fica no fragmento da URL e é enviado pela página nos pedidos autenticados; não o publique nem o envie a terceiros.
- O servidor valida Host/Origin, aplica CSP e limites de tamanho, e não deve ser exposto diretamente à internet.
- A chave Gemini pode ser solicitada pela própria página quando ainda não está configurada. Ela deve permanecer na configuração privada do Gemini Code, nunca em arquivos do repositório, commits ou capturas públicas.
- O acesso remoto não faz parte desta configuração local. Não abra a porta no roteador nem desative as proteções.

## Interface web alternativa de leitura

O arquivo `web/server.js` continua disponível como servidor alternativo e reduzido (`node web/server.js`). Ele usa `src/webServer.js`, limita o chat a ferramentas sem acesso (`allowedTools: []`) e não expõe shell, edição de arquivos ou MCP. **Não é a interface principal** e não é o comando definido em `npm start` ou `npm run start:web`.

A cobertura automatizada da interface completa está em `tests/site.test.js` e `tests/siteUnico.test.js`; a interface alternativa é verificada por `tests/webServer.test.js` e `tests/webLaunch.test.js`.
