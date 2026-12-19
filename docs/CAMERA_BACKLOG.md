# Backlog verificado — sistema de câmeras Gemini Code

Atualizado em 2026-12-19. Este arquivo separa implementação no código de validação em dispositivo.

## Já presente no ramo da PR #28

- Atividade Android Camera2 no APK principal, sem chamar outro aplicativo para abrir a câmera.
- Consentimento explícito antes de ativar a câmera e permissão Android CAMERA.
- Prévia, alternância frontal/traseira, foto e vídeo MP4/H.264 sem áudio.
- Foto por MediaStore, com escrita pendente até concluir; o fluxo de captura única do CLI tenta apagar a entrada temporária pela API MediaStore.
- Ponte Termux: ferramenta `camera` tenta primeiro o APK Gemini Code instalado; Termux:API é fallback.
- Comparação local de luminância para sinalizar mudanças, com fila ImageReader curta.
- Reconexão Camera2 limitada a cinco tentativas e liberação de recursos em falhas.
- Testes estáticos Android, teste da integração Node e teste Java puro do detector.

## P0 — validação real antes de declarar pronto

- [ ] Compilação APK do commit final da PR #28.
- [ ] Executar CI completo do commit final e corrigir falhas.
- [ ] Instalar no Samsung Android e verificar permissão, prévia, troca frontal/traseira, foto e MP4.
- [ ] Confirmar a integração Termux: permitir o RUN_COMMAND existente, executar `termux-setup-storage`, chamar a ferramenta `camera`, confirmar e verificar cópia/análise/remoção MediaStore.
- [ ] Testar negação de permissão, câmera ocupada, rotação, pausa/retorno e desconexão.
- [ ] Medir memória, CPU, temperatura e duração de bateria durante captura e vídeo.
- [ ] Testar aparelhos/emuladores com combinações de streams diferentes; alguns sensores podem rejeitar preview + YUV + JPEG/MediaRecorder.

## P1 — câmeras IP

- [x] Captura RTSP/RTSPS contínua via FFmpeg para IPv4 privado sem autenticação, com parser JPEG limitado e processamento serial. [x] Cadastro/limite de fluxos e consentimento explícito. [ ] Cofre seguro para autenticação RTSP. [ ] ONVIF WS-Discovery.
- [ ] Permitir apenas endereços de rede local autorizados; rejeitar hosts públicos e redirecionamentos inesperados.
- [ ] Nunca gravar credenciais em logs, histórico, argumentos de processo ou saída de ferramenta.
- [ ] Armazenar credenciais em cofre protegido e pedir consentimento para cada câmera.
- [x] Reconexão RTSP limitada a cinco tentativas com backoff exponencial e estado final refletido no gerenciador; [ ] timeout de conexão e cancelamento de análise Gemini em andamento.
- [ ] Testar com uma câmera RTSP real e credenciais inválidas/expiradas.

## P2 — várias fontes e processamento

- [ ] Gerenciador de fontes com identificador, tipo, estado, última captura e erro resumido.
- [x] Limite configurável de streams (até 8) e processamento de quadro serial com descarte de quadros pendentes. [ ] Teste real com várias câmeras físicas.
- [ ] Limites de memória, tamanho máximo de frame, frequência por câmera e cancelamento imediato.
- [ ] Backpressure, métricas por stream e recuperação após falha sem travar o agente.
- [ ] Testes simultâneos com múltiplos arquivos de vídeo de teste e depois múltiplas câmeras reais.

## P3 — visão computacional

- [ ] Integrar modelo de detecção de objetos executável localmente, com versão/licença e hash do modelo documentados.
- [ ] Detecção de pessoas/veículos/objetos sem identificar indivíduos.
- [x] Contagem por quadro dentro de polígonos, sem identificadores persistentes. [ ] Contagem de cruzamento de linha/fluxo com validação em vídeo.
- [ ] Comparação de cenas com calibração contra iluminação, sombras e ruído.
- [x] Filtro para desfocar uma região selecionada manualmente, sem OCR. [ ] Detecção automática de regiões prováveis e aplicação automática antes de salvar/exportar.
- [ ] Testar precisão, falsos positivos/negativos, FPS e RAM em aparelhos suportados.

## P4 — eventos, histórico e alertas

- [x] Esquema local de eventos com timestamp, câmera, tipo, confiança e contagem. [ ] Referências a mídia e alertas integrados.
- [x] Histórico local com retenção de 1–90 dias, limite máximo e exclusão total. [ ] Exclusão seletiva por câmera/período.
- [ ] Alertas locais/notificações configuráveis com limites anti-spam.
- [ ] Relatórios por período e exportação com regiões sensíveis ocultadas.
- [ ] Painel para consultar e apagar eventos/gravações; trilha de auditoria sem credenciais.

## P5 — ferramentas do agente

- [ ] `cameras_listar`: fontes cadastradas e estado.
- [ ] `camera_status`: estado e última falha sem expor URLs/credenciais.
- [ ] `camera_iniciar` / `camera_parar`: somente fontes autorizadas e com confirmação.
- [ ] `camera_analisar`: análise de quadro autorizado com política de retenção explícita.
- [ ] `camera_eventos` e `camera_relatorio`: consultar eventos agregados.
- [ ] `camera_notificacoes_configurar`: configurar preferências sem habilitar alertas ocultos.
- [ ] Recusar uso em rotinas sem consentimento vigente; revogar autorização deve parar captura.

## Critério de conclusão

Nenhum item P0/P1/P2/P3/P4/P5 é considerado pronto só por existir código. Cada item precisa de teste automatizado apropriado; recursos de hardware precisam de teste em emulador/aparelho, e câmeras IP precisam de teste com dispositivo real. A PR #28 permanece aberta e não deve ser mesclada como entrega completa enquanto os P0 não passarem.
