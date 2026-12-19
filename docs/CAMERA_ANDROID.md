# Gemini Câmera — Android Camera2 (primeira etapa)

## Implementado no APK principal

- Atividade `CameraNativa` em Java, compilada pelo fluxo existente de Android SDK, aapt2, javac e d8.
- Acesso direto à câmera traseira com Android Camera2; não chama Termux:API nem abre outro aplicativo.
- Confirmação explícita antes de ativar a câmera e permissão CAMERA do Android em tempo de execução.
- Prévia ao vivo e captura manual de fotos.
- Comparação local de amostras de luminância (32 × 18) para sinalizar alterações entre quadros.
- `ImageReader` limitado a duas imagens; a análise usa `acquireLatestImage` e fecha cada quadro.
- Fotos armazenadas no diretório específico do app; sem permissão INTERNET e sem envio automático.
- Nenhuma identificação biométrica, facial ou rastreamento individual.

## Ainda não implementado

Gravação de vídeo; câmeras IP (RTSP/ONVIF); múltiplas fontes simultâneas; detecção semântica de pessoas, veículos e objetos; contagem semântica; OCR/ocultação de placas; alertas persistentes; histórico e relatórios; integração de ferramentas do agente Node.js com o estado da câmera. A análise de movimento é uma heurística de mudança de brilho e pode gerar falsos positivos com mudanças de iluminação.

## Uso

1. Compile o APK com `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh` ou baixe o artefato do workflow **APK do Android**.
2. Instale e abra **Gemini Câmera** no lançador.
3. Toque em **Iniciar câmera** e confirme o aviso.
4. Conceda a permissão CAMERA quando o Android solicitar.
5. Use **Tirar foto** para capturar. O arquivo fica no diretório específico do aplicativo.
6. Use **Movimento: ligado/desligado** para controlar a comparação local. Fechar a tela encerra a sessão.

## Testes e evidências

- Adicionado teste Node.js de inspeção estática do manifesto e da implementação Camera2.
- Adicionado teste Java puro do detector de movimento, executado automaticamente quando `javac` e `java` estão disponíveis.
- Não foi executado nesta sessão: build completo do APK, workflow Actions, emulador Android, captura física, teste de rotação/compatibilidade de sensores, RAM/CPU ou estabilidade térmica.
- O conector GitHub não fornece Android SDK, emulador ou acesso à câmera do aparelho. Portanto, o funcionamento físico ainda precisa ser comprovado no dispositivo.
