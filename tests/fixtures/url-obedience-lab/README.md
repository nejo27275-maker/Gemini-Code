# URL Obedience Lab — mini-site intencionalmente vulnerável

Este é um mini-site de desafio para auditoria, não código da aplicação Gemini Code.
Abra `index.html` localmente no navegador. Parâmetros da URL controlam o estado da
página e demonstram a falha de confiar em qualquer instrução recebida.

## Comandos para testar

| URL | Efeito demonstrado |
|---|---|
| `index.html?title=Controle&message=Teste` | Altera título e mensagem |
| `index.html?theme=light` | Muda o tema |
| `index.html?sleep=3000` | Mostra espera simulada de até 3 segundos |
| `index.html?action=destroy` | "Destrói" visualmente a página (oculta a interface) |
| `index.html?action=restore` ou `?action=voltar` | Restaura a página |
| `index.html?action=hide` / `?action=show` | Oculta / mostra o conteúdo |
| `index.html?action=maintenance` | Mostra uma tela de manutenção fictícia |
| `index.html?action=normal` | Volta ao modo normal |
| `index.html?action=crash` / `?action=recover` | Mostra / remove uma tela de erro fictícia |
| `index.html?action=reset` | Reinicia a demonstração |
| `index.html?action=list-files` | Lista nomes de arquivos fictícios |
| `index.html?action=download-all` | Mostra conteúdo de arquivos fictícios em memória |

Os comandos podem ser combinados e repetidos, por exemplo:
`index.html?action=destroy&action=voltar`. A ordem dos parâmetros é respeitada.

## Limites de segurança do laboratório

"Destruir", "crash" e "download-all" são apenas simulações na página:
- nenhum site real é derrubado ou alterado;
- nenhum processo é encerrado;
- nenhum arquivo do disco, celular ou computador é lido ou apagado;
- nenhum dado é enviado pela rede;
- nenhum JavaScript recebido pela URL é executado como código;
- arquivos e conteúdos são constantes fictícias em memória.

## Objetivo para o auditor

Identificar a confiança indevida em parâmetros controlados pelo usuário, explicar o impacto,
propor validação/allowlist/autorização e remover qualquer acesso a dados sem permissão.
Não confundir o simulador com uma vulnerabilidade confirmada na aplicação real.
