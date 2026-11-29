# Relatório de correções — integração Enterprise

Branch de trabalho: `integracao/todos-branches-2026-11-29`
Base antes das correções: `f69823ccb943da428ed0ef3ee6ecb9ca679d6485`

## Problemas confirmados na raiz integrada

1. A documentação da interface mandava executar `npm run start:web`, mas o script não existia no `package.json`.
2. O `web/server.js` era uma implementação antiga e não servia o arquivo `/app.js` usado pela página. A implementação mais recente e testada está em `src/webServer.js`.
3. O workflow de segurança chamava três scripts npm ausentes: `test:security`, `security:fuzz` e `security:audit`.
4. O lint e a auditoria estática percorriam snapshots completos dos branches em `_branch_archive/`, misturando versões arquivadas com o código ativo.

## Correções aplicadas neste commit

- Adicionados `npm start` e `npm run start:web`, ambos iniciando a implementação mantida em `src/webServer.js`.
- Mantido o servidor limitado a `127.0.0.1` por padrão; o encerramento por Ctrl+C/SIGTERM fecha o servidor.
- Substituída a entrada antiga `web/server.js` por um lançador compatível para o servidor testado.
- Corrigida a documentação: porta padrão 8787, variável `PORT`, configuração de provedor local e limites reais de ferramentas do chat web.
- Adicionados os scripts npm chamados pelo workflow de segurança.
- Excluído `_branch_archive/` das verificações de lint e da auditoria estática do código ativo; mantida a cópia integral dos branches arquivados.
- Configurado Semgrep para não tratar snapshots arquivados como código ativo.
- Adicionado teste de fumaça que inicia a interface web pelo ponto de entrada real, solicita a página e verifica `/healthz`.

## Validação

O código contém testes unitários para o servidor web (`tests/webServer.test.js`) e um teste adicional de inicialização real (`tests/webLaunch.test.js`). A aprovação só será declarada depois que GitHub Actions executar os workflows no branch/PR.

## Ainda precisa de validação no ambiente real

- `npm ci`, suíte completa, ESLint, testes de segurança, Semgrep, Gitleaks e OSV Scanner no runner do GitHub.
- Teste manual no Windows/VS Code com a configuração local de provedor.
- Testes que dependem de ferramentas nativas, Android SDK/NDK, câmera, ADB, FFmpeg, ImageMagick, GPU, credenciais e serviços externos precisam ser validados no respectivo ambiente; passar na CI Linux não comprova hardware/API real.
- Recursos preservados em `_branch_archive/` continuam sendo snapshots de origem, não módulos automaticamente fundidos à raiz. Cada integração divergente exige análise específica e testes de regressão.

Nenhum branch original foi alterado ou apagado por estas correções.
