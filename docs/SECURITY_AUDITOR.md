# Security Auditor e pipeline de AppSec

O Gemini Code passa a ter uma Skill de auditoria defensiva e uma esteira automatizada complementar. A arquitetura segue quatro ideias:

1. **Contexto do sistema**: antes de apontar uma falha, mapear ativos, identidades, entradas, fronteiras de confianca e fluxos sensiveis.
2. **Analise em camadas**: raciocinio contextual + SAST + deteccao de segredos + auditoria de dependencias + testes de regressao.
3. **Validacao independente**: uma segunda passada tenta refutar cada achado; somente evidencia reproduzivel permite classificar como confirmado.
4. **Correcao revisavel**: patch pequeno, teste que reproduz a falha, suite de seguranca e revisao humana antes de merge/deploy.

## Comandos locais

- npm ci
- npm run test:security
- npm test
- npm run lint
- npm run security:scan

test:security executa os testes focados em criptografia/sessao, scanner de segredos, mascaramento de logs, protecao de caminhos e allowlists. A suite completa continua sendo obrigatoria para mudancas relevantes.

## GitHub Actions

.github/workflows/security.yml executa:
- **Security regression tests**: testes defensivos do proprio projeto e scanner heuristico interno.
- **Semgrep**: p/ci como gate de alta precisao e p/security-audit + p/owasp-top-ten como relatorio mais amplo sujeito a triagem.
- **Gitleaks**: procura segredos no conteudo e historico Git. Se uma credencial real for exposta, remova-a do uso e faca rotacao/revogacao; apagar o arquivo do ultimo commit nao invalida copias no historico.
- **OSV-Scanner**: compara dependencias/lockfiles com avisos conhecidos.

O fluxo roda em pull requests para main, pushes em main, agendamento semanal e acionamento manual. O token do GitHub tem permissoes minimas por job; o job do Gitleaks recebe permissao limitada para comentar em PRs.

## O que ainda nao e automatico

- Codex Security, Claude Code Security e os modelos Gemini nao sao integrados automaticamente como servicos/API nesta esteira. Isso exigiria credenciais, politica de dados, configuracao de faturamento e aprovacao do responsavel.
- CodeQL pode ser adicionado quando a configuracao/licenca do GitHub permitir e a linguagem estiver coberta.
- A revisao de IA nao substitui os scanners deterministas, testes, revisao humana ou avaliacao de infraestrutura.
- O pacote de auditoria Semgrep e nao bloqueante inicialmente para que a equipe possa triar alertas existentes. O conjunto p/ci e bloqueante.
- A pipeline pode revelar findings existentes; isso nao significa que o scanner esteja errado. Cada finding precisa de triagem antes de dispensar ou corrigir.


## Protecoes de confiança e subprocessos (0.43.5)

- O padrão de confiança para instruções, comandos e subagentes do repositório é **negar até confiança explícita**. Em execução não interativa (CLI `run`, cowork ou CI), ausência de resposta não significa confiar. Para liberar uma pasta, o responsável deve revisar o conteúdo e executar `gemini-code confianca confiar`; para todos os projetos, `confiancaProjeto: "sempre"` é uma opção deliberada e mais abrangente.
- Servidores MCP por stdio recebem somente um ambiente básico allowlisted. Tokens de GitHub/cloud, credenciais de outros serviços e `NODE_OPTIONS` não são herdados; variáveis adicionais devem ser configuradas no campo `env` do servidor correspondente em `mcp.json`.
- `run_checks` não executa automaticamente scripts de um projeto desconhecido quando `confirmShell=false`. A aprovação é lembrada por pasta, não compartilhada globalmente.
- O runtime mínimo suportado é Node.js 22 ou superior. CI testa as linhas LTS 22, 24 e 26.

## Referencias de desenho

- OpenAI Codex Security: https://openai.com/index/codex-security-now-in-research-preview/
- Documentacao Codex Security: https://help.openai.com/en/articles/20001107-codex-security
- Google Gemini CLI Security Extension: https://github.com/gemini-cli-extensions/security
- Anthropic Claude Code Security: https://www.anthropic.com/news/claude-code-security
- Claude Code security-review: https://support.anthropic.com/en/articles/11932705-automated-security-reviews-in-claude-code/
- Semgrep rulesets e CI: https://github.com/semgrep/skills
- Gitleaks Action: https://github.com/gitleaks/gitleaks-action
- OSV-Scanner Action: https://github.com/google/osv-scanner-action

Essas ferramentas sao referencias e integracoes abertas/externas; o Gemini Code so deve declarar uma verificacao quando o comando correspondente realmente terminar e o resultado estiver disponivel.
