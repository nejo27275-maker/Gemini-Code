# Triagem contextual dos alertas Semgrep amplo

**Data da revisão:** 14/11/2026  
**Escopo:** alertas gerados por `p/security-audit` e `p/owasp-top-ten` no PR #13.  
**Política:** nenhum alerta foi suprimido. O perfil amplo continua visível como report-only até que cada resultado seja reavaliado com o contexto completo.

## Resultados

| Local | Resultado da revisão | Evidência e controles | Risco residual |
|---|---|---|---|
| `evals/run.js:174` | Comportamento intencional; não é injeção via shell | O avaliador chama `spawn(comando.command, comando.args)` com `shell: false`. O template é dividido em executável + argumentos; `{prompt}` entra em um único argumento. O processo roda em uma cópia temporária do workspace, usa ambiente filtrado e tem timeout que encerra o grupo de processos. | O operador ainda escolhe qual executável iniciar com `--agent`. Só execute avaliações com binários/comandos confiáveis. O workspace temporário e o timeout não são uma sandbox de sistema operacional. |
| `src/tools/shellTools.js:182` | Execução de shell intencional, protegida por confirmação padrão | `run_shell` é a ferramenta de terminal do produto. Antes de iniciar comando em segundo plano, aplica validação de entrada, política de permissões, confirmação normal, confirmação adicional para caminhos protegidos e confirmação adicional para padrões destrutivos. O ambiente remove credenciais e variáveis comuns de injeção no startup. | A execução usa o contexto/permissões do usuário e **não é sandbox**. A configuração explícita `confirmShell: false` reduz a proteção para comandos não protegidos. Mantenha a confirmação ligada ao executar agentes em projetos não confiáveis. |
| `src/tools/shellTools.js:235` | Mesmo comportamento intencional do shell interativo | O caminho síncrono/aguardado usa `exec` para oferecer a semântica completa de terminal. Antes da execução, passa pelos mesmos controles de permissão e confirmação descritos acima; há timeout, limite de saída e mascaramento de segredos. | Comandos shell continuam poderosos. Não interprete confirmação, timeout ou mascaramento como isolamento; comandos filhos podem produzir efeitos fora do workspace. |
| `mobile/MinhaIA/app/src/main/AndroidManifest.xml:9-14` | Activity exportada necessária para inicialização normal do Android | `MainActivity` é o ponto de entrada do app e declara somente `ACTION_MAIN` + `CATEGORY_LAUNCHER`. Não declara deep links, filtros `VIEW` ou protocolo customizado. A importação de modelos/documentos usa o seletor de documentos do Android iniciado por ação do usuário. | Outros apps podem iniciar a Activity como qualquer launcher. Reavaliar se forem adicionados intents externos, permissões privilegiadas, serviços/exported receivers ou operações sensíveis acionadas por extras. |

## Decisão

- **Nenhum dos quatro resultados foi ocultado ou excluído do Semgrep.**
- Os dois alertas de `shellTools.js` são riscos de capacidade deliberada, mitigados por confirmação padrão e controles adicionais; não são alegações de que o shell seja isolado.
- O alerta do avaliador é mitigado por `shell: false`, separação de argv e timeout; a escolha do executável continua pertencendo ao operador.
- A Activity Android exportada é o launcher e não expõe um endpoint de deep link no manifesto atual.
- A triagem não é prova de ausência de vulnerabilidades. Reexecutar os perfis Semgrep após alterações nesses caminhos e revisar novamente qualquer novo fluxo de entrada para subprocessos ou Activities exportadas.

## Critérios para mudar esta decisão

Tratar como novo achado e bloquear a integração se:
1. o avaliador passar a usar `shell: true`, concatenar o prompt a uma string de shell ou retirar os limites de execução;
2. o shell do agente perder a confirmação padrão, passar a herdar credenciais ou receber acesso remoto sem autorização explícita;
3. a Activity exportada aceitar dados externos que influenciem importação, caminhos, comandos ou operações privilegiadas sem validação;
4. qualquer mudança remover os testes/controles usados nesta revisão.

