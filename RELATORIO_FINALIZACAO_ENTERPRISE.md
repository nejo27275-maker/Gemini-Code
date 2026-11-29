# Relatório de finalização Enterprise — 2026-11-29

Branch de trabalho: `enterprise/finalizacao-pendencias-2026-11-29`  
Base: `main` após a PR #21  
Escopo: corrigir inconsistências verificáveis, melhorar segurança, completar atalhos e alinhar workflows sem apagar os branches ou snapshots históricos.

## Correções e melhorias incluídas nesta rodada

### CLI, Cyber e USB
- Adicionados ao `package.json` os atalhos `web`, `cyber:web`, `usb:check`, `usb:doctor`, `usb:manager`, `usb:content` e `usb:device-check`.
- Os comandos apontam para os módulos presentes na raiz; os scripts de contrato conferem os caminhos.
- O painel Cyber continua limitado ao loopback (`127.0.0.1`) por padrão e à auditoria defensiva local.
- O Modo Site completo continua sendo o destino de `npm start` e `npm run start:web`; o servidor web reduzido permanece separado.


### Gemini Cyber — defesa e evidências

- O escopo desta branch foi mantido **exclusivamente defensivo**. O laboratório ofensivo experimental, seus quatro arquivos e o comando npm correspondente foram removidos; não há arquivos de Offense na lista de mudanças da PR.
- O servidor do painel continua ligado somente a `127.0.0.1`, valida o cabeçalho Host e exige Origin local válido para mutações, reduzindo riscos de CSRF e DNS rebinding no navegador.
- O parser JSON limita o corpo a 24 KiB, rejeita objetos inválidos e evita acumular buffers acima do limite. O servidor também define prazos para cabeçalhos, requisições e conexões persistentes.
- Fontes são referências HTTPS sem credenciais, com limite de quantidade/tamanho. Depois do registro, a interface normal não permite editar ou apagar as fontes; novas referências são acrescentadas.
- Cada referência recebe identificador, data e SHA-256 dos metadados. Eventos do caso formam uma trilha encadeada; o painel confere a trilha, o inventário de fontes e os campos principais do caso. Alterações fora do fluxo são sinalizadas e bloqueiam novas mutações.
- O fluxo de estados exige revisão humana antes de marcar um caso como fundamentado. O botão exporta um dossiê JSON com as fontes registradas e o histórico.
- O relatório deixa explícito que hashes locais não comprovam autenticidade/veracidade da fonte e não substituem assinatura digital, carimbo de tempo confiável ou cadeia de custódia formal. O painel não faz varredura invasiva, exploração ou interrupção de serviços.

Testes adicionados para o módulo e para a API HTTP: `tests/cyberWebSecurity.test.js` e `tests/cyberWebHttp.test.js`. Eles cobrem origem/Host, domínio, HTTPS, duplicação, imutabilidade, trilha, remoção/adulteração de evidências, transições humanas, corpos excessivos e JSON inválido.

### Proteção de credenciais e integridade
- Sessões persistentes passam a usar modo privado `0600` por padrão em sistemas que suportam permissões POSIX.
- Leitura de `.git/config`, `.git/config.worktree`, configurações de worktree e credenciais Git globais é bloqueada para as ferramentas do modelo.
- Metadados internos de `.git` continuam protegidos contra escrita; `.gitignore` comum permanece gravável.
- A busca recursiva aplica o mesmo filtro de credenciais Git, evitando revelar URLs remotas com tokens.
- Foram acrescentados testes para leitura, escrita, busca e worktrees Git.
- O armazenamento JSON já usava temporário exclusivo, imprevisível e escrita atômica na base desta rodada; esse mecanismo foi mantido.

### Workflows Android
- `.github/workflows/android.yml` permanece o pipeline automático canônico do projeto MinhaIA.
- `.github/workflows/minhaia-android.yml` foi reduzido a um workflow manual legado, evitando compilações duplicadas em cada PR.
- O workflow manual usa a ação Android Setup atual já fixada no repositório e instala explicitamente os pacotes SDK necessários.

### Nítido GPU Pro 3.0

O app agora possui um motor gráfico OpenGL ES 3.0 real, limitado à própria prévia do Nítido:

- Cena animada e imagens escolhidas pelo usuário, enviadas a uma textura GPU pelo seletor pontual do Android (sem permissão ampla de arquivos).
- Decodificação limitada a 1600 px no lado maior e normalizada para sRGB antes do upload.
- Framebuffer off-screen com escala interna de 55% a 100%.
- Shader de composição com nitidez ajustável.
- Presets Eco, Equilíbrio e Pro 100%, com persistência local.
- Modo de qualidade adaptativa baseado no tempo de quadro da janela.
- Proteção térmica usando o estado reportado pelo Android; escala reduzida em estado severo.
- FPS do laço OpenGL, métricas de quadro e GPU_DURATION quando o Android 12/API 31+ disponibiliza o valor.
- Benchmark de 15 segundos, p95 do tempo de quadro e média de GPU quando disponível.
- Atalho de configurações rápidas para abrir o painel Pro.
- Sem root, acessibilidade, overlay, captura de tela, rede ou permissões privilegiadas.
- Versão do app atualizada para `3.0.0-pro`; validador estático dedicado em `nitido-gpu-v2/tests/validate_pro.py`.
- Workflow principal agora compila o APK debug e executa Android Lint; o workflow legado permanece apenas manual para evitar build duplicado em PR.

**Limite declarado:** o pipeline processa somente a superfície gráfica do próprio Nítido. Um app Android comum não pode forçar clocks da GPU nem substituir o pipeline de outros jogos/aplicativos. O projeto não promete aumento de FPS em jogos externos.

A validação de source contract está implementada, mas o build Android e os benchmarks em aparelho físico ainda precisam terminar com sucesso em runners/hardware reais.

## Estado das validações

**Nenhum teste é declarado aprovado nesta sessão.** A conexão GitHub permite ler e alterar arquivos, branches, PRs e workflows, mas não oferece um terminal local para executar `npm ci`, Node, Gradle ou instalar APKs.

Foi verificada via árvore Git a existência dos caminhos listados por `test:security`, dos módulos Cyber/USB e do validador do Nítido. Isso é uma checagem estrutural, não execução de testes.

A PR #21 anterior teve workflows que falharam antes do primeiro passo, com `runner_id=0`, sem runner atribuído e sem steps. Isso já havia ocorrido em execuções anteriores. A causa administrativa (limites de Actions, faturamento, políticas ou disponibilidade de runners) não foi confirmada. A nova PR desta rodada precisa tentar novamente:
- `npm ci`, suíte completa, lint e avaliação;
- testes de segurança, fuzz, scanner de segredos, auditoria, Semgrep, Gitleaks e OSV;
- build e testes Android MinhaIA;
- build do APK Nítido GPU Pro 3.0.

Se os jobs voltarem a falhar com `runner_id=0` e zero steps, a conta/projeto precisa ter o serviço de GitHub Actions liberado; isso não pode ser corrigido por alteração de código.

## Pendências que exigem ambiente externo ou implementação funcional

1. **Execução automatizada:** ainda precisa de runners operacionais para executar e aprovar os pipelines.
2. **Windows/VS Code:** abrir o Modo Site em uma máquina Windows real, configurar um provedor local e testar navegador/token/encerramento.
3. **Android MinhaIA:** compilar o APK e validar instalação, permissões e funcionamento em dispositivo Android.
4. **Nítido GPU Pro:** o pipeline gráfico de prévia e controles Pro está implementado; faltam compilação Android aprovada e medições em aparelho físico. Não anunciar aceleração de jogos externos.
5. **Hardware e serviços:** validar ADB, USB físico, NDK/CMake, mídia, câmera, GPU, APIs e credenciais nos equipamentos/contas correspondentes.
6. **Versões divergentes dos branches:** os snapshots seguem preservados, mas funcionalidades conflitantes não são ativadas automaticamente na raiz. Cada conjunto exige análise de dependências e testes de regressão antes da incorporação.

## Preservação

- A `main` não foi alterada diretamente por esta rodada.
- Nenhum branch original foi apagado.
- Os snapshots em `_branch_archive/` continuam preservando as versões divergentes.
- As alterações desta rodada estão isoladas no branch indicado no cabeçalho e serão propostas por uma PR separada.

**Conclusão:** esta rodada corrige inconsistências concretas e prepara validações reais. O projeto ainda não pode ser chamado de 100% concluído ou testado enquanto os runners, builds em dispositivos, teste Windows e validação do Nítido GPU Pro em hardware permanecerem pendentes.
