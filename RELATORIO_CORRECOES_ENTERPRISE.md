# Relatório de correções — integração Enterprise

Branch: `integracao/todos-branches-2026-11-29`
Commit de integração anterior: `f69823ccb943da428ed0ef3ee6ecb9ca679d6485`

## Problemas encontrados e correções realizadas

1. A documentação inicial dizia `npm run start:web`, mas o script não existia no `package.json`.
2. Havia dois caminhos web diferentes. O Modo Site completo do produto é `gemini-code site --abrir`, implementado em `src/siteComando.js` e `src/site/servidor.js`. O caminho `web/server.js` é uma interface alternativa, reduzida e somente leitura.
3. O workflow de segurança chamava scripts npm ausentes: `test:security`, `security:fuzz` e `security:audit`.
4. Lint e auditoria estática percorriam snapshots históricos em `_branch_archive/`, misturando código arquivado com o código ativo.
5. O Semgrep também percorria o arquivo histórico junto ao código ativo.

## Alterações no branch

- `npm start` e `npm run start:web` agora iniciam o **Modo Site completo** por meio de `node bin/gemini-code.js site --abrir`.
- A documentação descreve corretamente o servidor local completo, a porta padrão 8765, o token temporário e as proteções.
- `web/server.js` permanece preservado como alternativa reduzida, sem shell, escrita ou MCP.
- Adicionado teste de contrato para os dois scripts npm; `tests/siteUnico.test.js` já cobre o comando real `bin/gemini-code.js site --porta 0`, servidor, token, aliados e resposta do site.
- Adicionados os scripts npm chamados pelo workflow de segurança.
- `_branch_archive/` foi excluído do lint e da auditoria estática do código ativo, mas seus arquivos continuam preservados.
- Os comandos Semgrep excluem snapshots arquivados.
- Criado um relatório de validação com as pendências reais do ambiente.

## Validação do GitHub Actions

Foram iniciados os workflows CI, Security, Android APK, APK do Android, Build Nítido GPU v2.26 e Build Nitido GPU APK na PR #21.

Os jobs falharam antes de executar qualquer etapa: os registros retornaram `runner_id = 0`, `runner_name` vazio e zero steps. Os logs não foram gerados/disponibilizados (resposta BlobNotFound). A segunda tentativa dos jobs produziu o mesmo resultado. O mesmo padrão já aparece em execuções anteriores do repositório em 27/11/2026.

Conclusão: **não há aprovação de CI, testes ou scanners**. O GitHub Actions não chegou a alocar um runner. A causa administrativa exata (limite de uso, faturamento, política ou disponibilidade de runner) ainda precisa ser confirmada nas configurações do repositório/conta; não é correto atribuir a falha ao código sem logs de execução.

## Pendências obrigatórias antes de aprovar

- Reativar ou liberar a execução dos runners hospedados do GitHub para este repositório/conta e repetir os workflows.
- Executar `npm ci`, a suíte completa, lint, testes de segurança, Semgrep, Gitleaks e OSV Scanner.
- Validar o Modo Site em Windows/VS Code com configuração local do provedor.
- Validar builds Android e Nítido/GPU nos runners e toolchains próprios.
- Testar serviços externos, chaves, Android/ADB, mídia, GPU e hardware nos respectivos ambientes.
- Analisar os conflitos de código entre os snapshots dos branches antes de considerar cada módulo divergente integrado à raiz.

## Limite de integração

Os 23 branches originais e suas versões completas continuam preservados. O branch unificado contém a base ativa e os caminhos não conflitantes adicionados à raiz; as versões divergentes de caminhos iguais permanecem nos snapshots `_branch_archive/`. Um snapshot preservado não significa que todos os seus comportamentos foram fundidos e testados na aplicação ativa. Essa integração funcional continua sujeita a análise e testes de regressão.
