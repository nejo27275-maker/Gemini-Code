# Security Auditor e defesa cibernetica

O Gemini Code possui Skills separadas e complementares:

- `security-auditor`: auditoria de codigo, modelagem de ameacas, validacao de vulnerabilidades e correcoes AppSec com testes de regressao.
- `cyber-defense`: defesa Blue Team de ativos autorizados, hardening, monitoramento, deteccao, investigacao, resposta a incidentes e recuperacao.

O carregador `src/skills/loader.js` descobre Skills automaticamente em subpastas de `skills/` que contenham `SKILL.md`. Use `gemini-code skills list` para conferir as Skills reconhecidas na instalacao.

## Fluxo de seguranca de aplicacoes (AppSec)

O processo de auditoria segue quatro ideias:

1. **Contexto do sistema**: antes de apontar uma falha, mapear ativos, identidades, entradas, fronteiras de confianca e fluxos sensiveis.
2. **Analise em camadas**: raciocinio contextual + SAST + deteccao de segredos + auditoria de dependencias + testes de regressao.
3. **Validacao independente**: uma segunda passada tenta refutar cada achado; somente evidencia reproduzivel permite classificar como confirmado.
4. **Correcao revisavel**: patch pequeno, teste que reproduz a falha, suite de seguranca e revisao humana antes de merge/deploy.

## Comandos locais

- `npm ci`
- `npm run test:security`
- `npm run security:fuzz`
- `npm run security:audit`
- `npm test`
- `npm run lint`
- `npm run security:scan`

`test:security` executa testes focados em criptografia/sessao, scanner de segredos, auditoria estatica, descoberta da Skill Cyber Defense, protecao de caminhos, confianca do projeto e allowlists. A suite completa continua sendo obrigatoria para mudancas relevantes.

`security:fuzz` executa fuzzing deterministico e nao destrutivo do auditor: gera 160 configuracoes sinteticas variadas de `package.json`, workflows e Dockerfiles, inclui manifestos malformados e valores secretos ficticios, repete cada auditoria para verificar determinismo e exige que segredos nao aparecam no relatorio. Nenhum script dos fixtures e executado e nenhuma chamada de rede e realizada. Esse teste mede a robustez do proprio auditor; nao substitui fuzzing especifico das entradas de cada aplicacao auditada.

`security:audit` executa `gemini-code security audit .`. A auditoria e somente leitura e verifica padroes de segredos, lockfiles de Node, scripts de ciclo de instalacao, referencias SHA de GitHub Actions, permissoes do GITHUB_TOKEN, uso de `pull_request_target`, declaracao de usuario no Dockerfile e compatibilidade entre `engines.node` e imagens Node do Dockerfile. Saida `0` significa nenhum achado detectado com cobertura completa; `2` significa achados para revisao; `3` indica verificacao incompleta; `1` indica erro. Os alertas sao heuristicas e nao substituem SAST, analise manual ou avaliacao de infraestrutura.

O scanner de segredos agora informa `complete` e `warnings`: links simbolicos, arquivos acima de 2 MiB, falhas de leitura e limites de cobertura nao sao tratados como resultado limpo. Nesses casos, o comando retorna codigo `3` (cobertura incompleta). Pastas conhecidas como `node_modules`, `.git`, `dist`, `build`, `coverage`, `vendor` e `.gemini-code` sao exclusoes intencionais; o scanner nao afirma analisar esses conteudos. A leitura abre arquivos sem seguir links simbolicos finais quando a plataforma oferece `O_NOFOLLOW`, confere que o caminho resolvido permanece dentro da raiz e limita bytes lidos por arquivo.

As respostas de `run_checks`, `run_shell` e `shell_status` mascaram padrões conhecidos de credenciais antes de enviar a saída ao modelo. O `run_shell` também remove do ambiente herdado nomes de variáveis que indicam tokens, chaves, segredos, senhas, credenciais, cookies e opções comuns de inicialização/injeção (`NODE_OPTIONS`, `BASH_ENV`, `LD_PRELOAD`, entre outras). Variáveis comuns de ferramenta, como `PATH` e `JAVA_HOME`, continuam disponíveis. Isso reduz exposição acidental, mas não é um filtro perfeito para todos os formatos de segredo; não imprima credenciais em comandos, stdout, stderr ou logs. Os arquivos de log em segundo plano continuam sendo armazenados localmente; a saída apresentada por `shell_status` é mascarada.

**O terminal não é uma sandbox:** comandos continuam executando como o usuário, com acesso aos arquivos e à rede permitidos àquela conta. A confirmação é ligada por padrão, mas `confirmShell: false` desativa essa barreira de interação e deve ser reservado a ambientes descartáveis ou explicitamente confiados. A filtragem do ambiente não bloqueia acesso a arquivos locais nem chamadas de rede.

## GitHub Actions

`.github/workflows/security.yml` executa:
- **Security regression tests**: testes defensivos do proprio projeto e scanner heuristico interno.
- **Deterministic adversarial fuzz tests**: robustez, determinismo, ordenacao, limites e redacao de dados sinteticos.
- **Semgrep**: `p/ci` como gate de alta precisao e `p/security-audit` + `p/owasp-top-ten` como relatorio mais amplo sujeito a triagem.
- **Gitleaks**: procura segredos no conteudo e historico Git. Se uma credencial real for exposta, remova-a do uso e faca rotacao/revogacao; apagar o arquivo do ultimo commit nao invalida copias no historico.
  As excecoes ficam so em `.gitleaks.toml`: todas as regras padrao valem, e cada excecao e uma `[[rules.allowlists]]` com `condition = "AND"` (UM arquivo de teste E os valores exatos, inventados ou de documentacao publica). Um valor que so existe no historico leva `histórico: <commit>` na linha. Nunca um `[allowlist]` global: ate a 8.24 ele ignora o `condition` e vira OU (o arquivo inteiro passaria, e o valor passaria em qualquer arquivo). `tests/gitleaksConfig.test.js` confere essa forma.
- **OSV-Scanner**: compara dependencias/lockfiles com avisos conhecidos.

O fluxo roda em pull requests para main, pushes em main, agendamento semanal e acionamento manual. O token do GitHub tem permissoes minimas por job; o job do Gitleaks recebe permissao limitada para comentar em PRs.

## Execução de verificações de projeto

O `run_checks` executa somente comandos de verificação predefinidos (executável + argumentos separados), sem interpolar o texto de `package.json` numa linha de shell no Linux/macOS. No Windows, o tratamento de `.cmd` usa apenas esses argumentos internos fixos. O processo filho recebe um ambiente mínimo, sem herdar tokens GitHub/cloud, chaves de provedores, `NODE_OPTIONS` ou agente SSH; também recebe um `HOME` temporário removido após a execução. Isso reduz injeção na camada de lançamento e exposição acidental de credenciais.

**Compatibilidade do host:** o Bubblewrap depende de permissões de namespaces do kernel e da política de segurança do Linux. Em Ubuntu 24.04, a política AppArmor para user namespaces não privilegiados pode bloquear a configuração da rede do namespace com `RTM_NEWADDR: Operation not permitted`. O projeto não desativa AppArmor nem altera sysctls do host; quando o Bubblewrap não inicializa, a execução é bloqueada antes do comando do projeto.

**Sandbox opcional em Linux:** passe `sandbox: true` à ferramenta `run_checks` para exigir Bubblewrap (`bwrap`). Nesse modo, o host é montado como somente leitura, o workspace é a única pasta montada para escrita, HOME/ROOT/RUN do host são ocultos, o ambiente é reconstruído por allowlist e a rede não é compartilhada. Se Bubblewrap não estiver instalado, se o executável estiver dentro do HOME oculto ou se a plataforma não for Linux, a execução falha fechada: o comando não é iniciado. Testes que usam loopback/rede local podem falhar no namespace de rede isolado. O modo não impõe limites de memória/CPU por cgroups e não torna o host invisível para leitura em todos os caminhos do sistema; para código altamente hostil, prefira VM/contêiner descartável com limites próprios.

Sem `sandbox: true`, `run_checks` usa ambiente mínimo e HOME temporário, mas **não** é sandbox de sistema operacional. Em qualquer modo, mantenha a confirmação ativa e não execute código desconhecido no host sem isolamento apropriado.

## Defesa cibernetica (Blue Team)

A Skill `cyber-defense` complementa o scanner de codigo com um ciclo defensivo:

- **Prevenir**: hardening de SO, rede, endpoints, nuvem, identidades, CI/CD, backups e dependencias.
- **Detectar**: analisar logs e telemetria autorizada, correlacionar eventos e identificar anomalias sem confundir alerta com incidente confirmado.
- **Investigar**: preservar evidencias, montar linha do tempo, testar hipoteses e considerar explicacoes benignas.
- **Responder**: propor triagem, contencao, erradicacao e recuperacao; mudancas em firewall, contas, dispositivos e producao exigem autorizacao.
- **Corrigir**: identificar causa-raiz, aplicar patch revisavel e provar a regressao com testes.

A Skill nao instala um EDR/SIEM, nao monitora a maquina continuamente e nao muda firewall ou configuracoes de rede por conta propria. Ela so pode analisar dados, logs e ferramentas que estejam disponiveis e autorizados. Verificacoes ativas precisam de escopo explicito; sistemas de terceiros estao fora do escopo.

## Falhas ainda nao documentadas

O agente pode encontrar defeitos que nao estejam descritos em issues, que scanners conhecidos nao detectem ou que sejam novos naquele projeto. Para classificar um achado como real, ele precisa rastrear o caminho tecnico, tentar refutar a hipotese, reproduzir com seguranca e demonstrar impacto. A correcao deve incluir teste de regressao e revisao independente.

Isso nao significa que o agente consiga resolver qualquer problema desconhecido pela humanidade, provar que descobriu um zero-day global ou garantir que encontrou todas as falhas. Uma descoberta nova exige evidencia, contexto, ferramentas adequadas e validacao. Nunca se inventa CVE, CVSS ou prova de explorabilidade.

## O que ainda nao e automatico

- Codex Security, Claude Code Security e os modelos Gemini nao sao integrados automaticamente como servicos/API nesta esteira. Isso exigiria credenciais, politica de dados, configuracao de faturamento e aprovacao do responsavel.
- CodeQL pode ser adicionado quando a configuracao/licenca do GitHub permitir e a linguagem estiver coberta.
- A revisao de IA nao substitui os scanners deterministas, testes, revisao humana ou avaliacao de infraestrutura.
- O pacote de auditoria Semgrep e nao bloqueante inicialmente para que a equipe possa triar alertas existentes. O conjunto `p/ci` e bloqueante.
- A pipeline pode revelar findings existentes; isso nao significa que o scanner esteja errado. Cada finding precisa de triagem antes de dispensar ou corrigir.
- A Skill de defesa depende de telemetria, ferramentas e permissoes fornecidas pelo ambiente; sem elas, o resultado e uma avaliacao limitada, nao monitoramento real.

## Triagem contextual de alertas SAST

- `src/tools/shellTools.js` usa shell porque `run_shell` e, por definicao, um terminal generico. A confirmacao fica ligada por padrao; regras de permissao automatica so dispensam confirmacao para comandos simples sem metacaracteres de shell. Configurar `confirmShell: false` e uma decisao explicita que remove uma protecao importante e nao deve ser usada para repositorios/codigos nao confiaveis. O Semgrep amplo ainda pode sinalizar esse terminal; nao o marque como falso positivo sem considerar essa opcao de configuracao.
- `mobile/MinhaIA/app/src/main/AndroidManifest.xml` declara `.MainActivity` como `exported=true` porque ela e a Activity `MAIN/LAUNCHER`, necessaria para o Android iniciar o aplicativo pelo launcher. O alerta nao prova uma vulnerabilidade sozinho. Reavalie se forem adicionados intent-filters, deep links ou operacoes privilegiadas acionaveis por intents externos.
- O executor de avaliacoes `evals/run.js` nao deve voltar a interpolar `{prompt}` em linha de shell: usa executavel/argv com `shell:false`, deixando metacaracteres do enunciado como texto literal. A regressao correspondente precisa continuar na suite.

O Semgrep amplo permanece report-only enquanto esses usos forem revisados; nao desative regras nem declare o scan sem alertas por meio de supressoes cosmeticas.

## Protecoes de confianca e subprocessos (0.43.5)

- O padrao de confianca para instrucoes, comandos e subagentes do repositorio e **negar ate confianca explicita**. Em execucao nao interativa (CLI `run`, cowork ou CI), ausencia de resposta nao significa confiar. Para liberar uma pasta, o responsavel deve revisar o conteudo e executar `gemini-code confianca confiar`; para todos os projetos, `confiancaProjeto: "sempre"` e uma opcao deliberada e mais abrangente.
- Servidores MCP por stdio recebem somente um ambiente basico allowlisted. Tokens de GitHub/cloud, credenciais de outros servicos e `NODE_OPTIONS` nao sao herdados; variaveis adicionais devem ser configuradas no campo `env` do servidor correspondente em `mcp.json`.
- `run_checks` nao executa automaticamente scripts de um projeto desconhecido quando `confirmShell=false`. A aprovacao e lembrada por pasta, nao compartilhada globalmente.
- O runtime minimo suportado e Node.js 22 ou superior. CI testa as linhas LTS 22, 24 e 26.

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
