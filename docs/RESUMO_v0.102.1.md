# Gemini Code v0.102.1

## Segurança local

- O servidor registra, sem rede, autenticações recusadas, o primeiro acesso aceito da sessão, recusas de acesso a rotas protegidas e bloqueios por excesso de tentativas.
- Cada linha guarda exclusivamente data/hora, tipo fixo e contagem. Não são armazenados IP, cabeçalhos, senhas, chaves, tokens, caminhos ou conteúdo enviado.
- Registro em .gemini-code/eventos-seguranca.jsonl, com arquivo privado e rotação limitada. As ferramentas do agente não podem ler nem alterar o registro.
- Consultar: gemini-code security events ou gemini-code seguranca eventos.
- Apagar: gemini-code security clear-events ou gemini-code seguranca apagar-eventos.

## Dependência WebSocket

ws continua em dependencies: src/cowork/transporte.js carrega o pacote dinamicamente para o cliente e o servidor Cowork. Ele é usado em runtime e não deve ser removido nem movido para devDependencies.
