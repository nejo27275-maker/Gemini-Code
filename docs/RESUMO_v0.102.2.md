# Gemini Code v0.102.2

## As três ressalvas de segurança corrigidas

1. **Login web:** a senha é verificada com scrypt e salt aleatório por instalação. O hash fica em arquivo privado, protegido das ferramentas do agente. Um registro SHA-256 legado é atualizado para scrypt após o primeiro login correto. A tela, o limite de tentativas e o bloqueio permanecem iguais.
2. **HTTPS na Vercel:** foi adicionado o cabeçalho `Strict-Transport-Security: max-age=31536000; includeSubDomains`. Os demais cabeçalhos existentes foram preservados.
3. **Validação de imagens:** além da extensão e do limite de 15 MiB, o conteúdo é conferido pela assinatura real dos bytes usando o leitor já existente em `src/png.js`. PNG, JPEG, WebP e GIF são aceitos quando a assinatura corresponde; conteúdo incompatível recebe uma mensagem simples em português.

## Verificações executadas pelo GitHub Actions

- Testes de login correto/incorreto, armazenamento do hash e migração SHA-256.
- Teste de HSTS único e preservação dos cabeçalhos existentes.
- Teste de JPEG com assinatura real e rejeição de texto renomeado para PNG.
- A suíte completa e o lint são executados pelo GitHub Actions. Consulte o PR #25 para os resultados finais.

Nenhuma senha, chave de API ou token é gravado em logs. Não foram feitas refatorações fora destas três ressalvas.
