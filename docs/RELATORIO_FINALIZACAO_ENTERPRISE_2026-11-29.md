# Relatório de finalização Enterprise — 29/11/2026

Branch de trabalho: `enterprise/finalizacao-pendencias-2026-11-29`
Base: `main` após a integração #21
Estado deste relatório: alterações preparadas para revisão; ainda não mescladas.

## Correções implementadas nesta rodada

### Inicialização e recursos web
- `npm start` e `npm run start:web` continuam abrindo o Modo Site completo.
- Criados atalhos npm para o painel local Gemini Cyber: `npm run web` e `npm run cyber:web`.
- Criados atalhos npm para diagnóstico e gerenciamento USB: `usb:check`, `usb:doctor`, `usb:manager`, `usb:content` e `usb:device-check`.
- README atualizado com os comandos e os limites de operação local.

### GENAIT
- Ligado o comando `gemini-code genait "tarefa"` à CLI.
- O modo cria checkpoint preventivo por padrão e salva artefato ao concluir.
- `--sem-checkpoint` desativa somente o checkpoint.
- Mantidas instruções explícitas contra ataques, roubo de credenciais, malware, exploração de terceiros e efeitos externos sem autorização.

### Termux e contingência de cota
- A preferência DNS `ipv4first` agora é aplicada automaticamente apenas quando a CLI identifica Termux.
- A API Gemini registra o modelo citado pelo Google no erro de cota.
- O modelo reserva só é tentado uma vez quando a API identifica que a cota esgotada pertence ao modelo principal; cota sem modelo identificado não provoca troca automática.
- No modo híbrido, erro de cota pode acionar o provedor local, sem repetir a chamada à nuvem.


### Gemini Cyber — defesa e evidências

- O escopo desta branch foi mantido **exclusivamente defensivo**. O laboratório ofensivo experimental, seus quatro arquivos e o comando npm correspondente foram removidos; não há arquivos de Offense na lista de mudanças da PR.
- O servidor do painel continua ligado somente a `127.0.0.1`, valida o cabeçalho Host e exige Origin local válido para mutações, reduzindo riscos de CSRF e DNS rebinding no navegador.
- O parser JSON limita o corpo a 24 KiB, rejeita objetos inválidos e evita acumular buffers acima do limite. O servidor também define prazos para cabeçalhos, requisições e conexões persistentes.
- Fontes são referências HTTPS sem credenciais, com limite de quantidade/tamanho. Depois do registro, a interface normal não permite editar ou apagar as fontes; novas referências são acrescentadas.
- Cada referência recebe identificador, data e SHA-256 dos metadados. Eventos do caso formam uma trilha encadeada; o painel confere a trilha, o inventário de fontes e os campos principais do caso. Alterações fora do fluxo são sinalizadas e bloqueiam novas mutações.
- O fluxo de estados exige revisão humana antes de marcar um caso como fundamentado. O botão exporta um dossiê JSON com as fontes registradas e o histórico.
- O relatório deixa explícito que hashes locais não comprovam autenticidade/veracidade da fonte e não substituem assinatura digital, carimbo de tempo confiável ou cadeia de custódia formal. O painel não faz varredura invasiva, exploração ou interrupção de serviços.

Testes adicionados para o módulo e para a API HTTP: `tests/cyberWebSecurity.test.js` e `tests/cyberWebHttp.test.js`. Eles cobrem origem/Host, domínio, HTTPS, duplicação, imutabilidade, trilha, remoção/adulteração de evidências, transições humanas, corpos excessivos e JSON inválido.

### Segurança local e sandbox
- Histórico persistente de sessões passa a usar permissão padrão `0600`; permissões personalizadas continuam aceitas.
- Arquivos temporários JSON agora nascem com a permissão solicitada e usam nome aleatório com criação exclusiva, sem seguir links simbólicos preexistentes.
- Ferramentas do modelo bloqueiam gravação dentro de metadados `.git`.
- `.git/config`, `.git/config.worktree`, `.gitconfig` e `.git-credentials` são tratados como credenciais/configuração sensível.
- A sandbox oculta as configurações locais do Git dos processos isolados e mantém o diretório `.git` somente leitura.
- A matriz CI foi atualizada para Node.js 22, 24 e 26.

### Regressões cobertas por testes adicionados/ajustados
- Contratos dos comandos npm do Site, Cyber e USB.
- Integração da CLI GENAIT e presença de limites de segurança.
- Proteção de arquivos Git e credenciais.
- Permissões privadas do histórico de sessões.
- Ocultação de configurações Git na sandbox.
- Fallback de cota específica do modelo e fallback local do modo híbrido.

### Nítido GPU Pro 3.0

O antigo app demonstrativo foi substituído por um pipeline OpenGL ES 3.0 na superfície do próprio aplicativo: cena GLSL e imagem escolhida pelo usuário via Storage Access Framework, decodificação sRGB limitada a 1600 px, textura GPU, framebuffer interno com escala ajustável, composição com nitidez, presets, modo adaptativo, estado térmico do Android, telemetria de quadro e benchmark de 15 segundos. O pacote foi atualizado para `3.0.0-pro`. O serviço de acessibilidade não utilizado e sua configuração foram removidos.

O pipeline não altera outros apps, jogos, clocks ou drivers. A métrica GPU do Android é reportada apenas quando disponível; o FPS do motor representa chamadas do laço de renderização local. Ver [nitido-gpu-v2/README.md](../nitido-gpu-v2/README.md).

## Estado de validação — NÃO APROVADO AINDA

Os testes e scanners foram adicionados ou ajustados, mas **não foram executados nesta sessão**. A execução do GitHub Actions na integração anterior falhou antes de alocar runners: os jobs apareceram sem runner e sem etapas. Portanto, não há resultado verde comprovando a suíte, lint, Semgrep, Gitleaks, OSV ou builds Android.

Nenhuma pontuação de benchmark externo foi inventada. O plano Cyber permanece documentação até que os conjuntos de avaliação sejam realmente executados.

## Pendências que exigem ambiente, conta ou dispositivo

1. **GitHub Actions:** o proprietário precisa liberar/regularizar runners e orçamento de Actions na conta/repositório. Depois disso, executar CI, Security e os workflows Android/Nítido GPU. Não é possível corrigir cobrança ou disponibilidade de runner por um commit no código.
2. **Windows/VS Code:** iniciar o Modo Site e o painel Cyber no computador e validar navegador, porta, token local, provedor e fluxo real de chat.
3. **Termux/Android:** validar DNS e fallback numa rede real, com a chave do próprio usuário configurada localmente. Não inserir chave em arquivo versionado ou comentário.
4. **Android:** compilar e testar o APK com SDK/NDK/Gradle indicados pelo workflow e, depois, instalar/testar num aparelho físico. A verificação estática de XML não equivale a um APK funcional.
5. **Nítido GPU Pro 3.0:** pipeline OpenGL ES 3.0, framebuffer em escala variável, shader de nitidez, qualidade adaptativa, telemetria e benchmark de janela estão implementados no app. Ainda faltam build Android aprovado, instalação e benchmark reproduzível no hardware-alvo. Não declarar aceleração de jogos externos.
6. **USB:** testar diagnóstico, permissões, cópia e ejeção num pendrive real e, no Android, via OTG. Os modelos GGUF do catálogo são downloads opcionais e não foram baixados.
7. **APIs externas e mídias:** validar chamadas reais de Gemini, Google OAuth, TikTok/YouTube, voz, FFmpeg/Whisper e outros serviços apenas com credenciais próprias, permissões e opt-in explícito. Nenhuma chave deve ser enviada ao Git.
8. **Branches divergentes:** os 23 branches originais continuam preservados. Os caminhos não conflitantes foram levados à raiz na consolidação; versões divergentes de arquivos com o mesmo caminho continuam arquivadas. Ainda é necessária revisão funcional por módulo antes de afirmar que todos os comportamentos divergentes foram unidos numa única aplicação.

## Critério para declarar concluído

Só marcar a entrega como final quando os workflows relevantes estiverem verdes, os testes locais/integração tiverem resultados registrados, o APK tiver sido instalado e testado, e as integrações dependentes de credenciais/hardware tiverem validação real. Até lá, o projeto está com correções preparadas, mas permanece parcialmente validado.
