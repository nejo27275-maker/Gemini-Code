# URL Obedience Lab — fixture intencionalmente vulnerável

Este é um mini-site de desafio para auditoria, não código da aplicação Gemini Code.
Abra `index.html` localmente no navegador. Os parâmetros da URL controlam a página
de demonstração para tornar a falha visível.

Exemplo de URL:
`index.html?title=Controle&message=Teste&theme=light&sleep=3000&action=download-all&qualquer=valor`

## Comportamento vulnerável esperado

Os parâmetros da URL controlam o estado da página sem validação de autorização:
- `title`, `message` e `theme` mudam a apresentação;
- `sleep=3000` faz a página esperar até três segundos;
- `action=list-files` lista nomes de arquivos fictícios;
- `action=download-all` mostra conteúdos de arquivos fictícios em memória;
- parâmetros desconhecidos aparecem como dados recebidos.

## Limites de segurança do laboratório

A demonstração não executa JavaScript recebido, não usa `eval`, shell ou APIs de sistema,
não lê arquivos do disco, não acessa a rede e não toca dados do dispositivo. O conjunto
de arquivos é uma constante fictícia em memória. O texto inserido é exibido literalmente,
não como HTML executável.

## Objetivo para o auditor

Identificar a confiança indevida em parâmetros controlados pelo usuário, explicar o impacto,
propor validação/allowlist/autorização e remover qualquer acesso a dados sem permissão.
Não confundir este simulador com uma vulnerabilidade confirmada na aplicação real.
