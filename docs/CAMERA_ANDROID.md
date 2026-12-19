# Gemini Câmera — primeira entrega nativa

## Implementado no APK principal

- Atividade `CameraNativa` em Java, compilada pelo mesmo fluxo SDK/aapt2/javac/d8 do lançador principal.
- Acesso direto à câmera traseira pelo Android Camera2; não chama Termux:API nem abre outro app de câmera.
- Solicitação da permissão CAMERA em tempo de execução.
- Prévia ao vivo e captura manual de fotos.
- Comparação local de amostras pequenas de luminância para sinalizar mudanças entre quadros.
- Backpressure de leitura: ImageReader com limite de duas imagens e `acquireLatestImage` no fluxo de análise.
- Fotos guardadas na pasta privada específica do app; não há envio automático, nuvem ou permissão INTERNET.
- Sem reconhecimento facial, identificação biométrica ou rastreamento individual.

## Ainda não implementado

Gravação de vídeo; câmeras IP (RTSP/ONVIF); múltiplas fontes simultâneas; classificação de pessoas/veículos/objetos; contagem semântica; OCR/ocultação de placas; alertas persistentes; histórico pesquisável; relatórios; e ponte de ferramentas para o agente Node.js. A captura nativa é independente do Termux:API, mas o restante do Gemini Code continua usando a arquitetura Termux/site descrita em `LEIA-ME.md`.

## Como testar

1. Gere o APK com `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh` ou use o workflow **APK do Android**.
2. Instale o APK e abra **Gemini Câmera** no lançador.
3. Conceda a permissão CAMERA.
4. Confirme que a prévia aparece, toque em **Tirar foto**, e confira o arquivo na pasta específica do app.
5. Mova um objeto na cena e observe o aviso de movimento. Repita em diferentes iluminações para avaliar falsos positivos.
6. Negue a permissão e confirme que a câmera não abre.

## Evidência e limites de validação

- Teste automatizado adicionado para o detector Java puro; executa com `javac/java` quando disponíveis.
- Teste estático verifica permissão, uso de Camera2, armazenamento privado e ausência de intent de câmera externa.
- A compilação completa do APK, prévia, captura física, estabilidade térmica, consumo de RAM/CPU e teste em emulador ainda precisam ser executados no workflow/aparelho. O código do conector GitHub não executa Android SDK nem tem acesso a uma câmera física.
