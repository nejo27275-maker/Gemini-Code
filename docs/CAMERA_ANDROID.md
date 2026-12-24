# Gemini Câmera — Android Camera2 (primeira etapa)

## Implementado no APK principal

- Atividade `CameraNativa` em Java, compilada pelo fluxo existente de Android SDK, aapt2, javac e d8.
- Acesso direto à câmera traseira com Android Camera2; não chama Termux:API nem abre outro aplicativo.
- Confirmação explícita antes de ativar a câmera e permissão CAMERA do Android em tempo de execução.
- Prévia ao vivo, alternância entre câmeras frontal/traseira, captura manual de fotos e gravação manual de vídeo MP4/H.264 sem áudio.
- Comparação local de amostras de luminância (32 × 18) para sinalizar alterações entre quadros.
- `ImageReader` limitado a duas imagens; a análise usa `acquireLatestImage` e fecha cada quadro.
- Tentativa limitada de reconexão automática após desconexão/erro da câmera, com até cinco tentativas e atraso progressivo.
- Vídeos armazenados no diretório específico do app; sem envio automático: o código da câmera não tem nada de rede (o app só tem a permissão INTERNET porque, desde a v0.107.0, o chat está dentro dele). Fotos de captura pelo lançador são salvas em `Pictures/GeminiCode` via MediaStore; no fluxo CLI de captura única, o arquivo é copiado para o projeto e a cópia compartilhada temporária é removida quando o Android permite.
- Nenhuma identificação biométrica, facial ou rastreamento individual.

## Ainda não implementado

Câmeras IP (RTSP/ONVIF); múltiplas fontes simultâneas; detecção semântica de pessoas, veículos e objetos; contagem semântica; OCR/ocultação de placas; alertas persistentes; histórico e relatórios; integração de ferramentas do agente Node.js com o estado da câmera. A análise de movimento é uma heurística de mudança de brilho e pode gerar falsos positivos com mudanças de iluminação.

## Uso

1. Compile o APK com `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh` ou baixe o artefato do workflow **APK do Android**.
2. Instale e abra **Gemini Câmera** no lançador.
3. Toque em **Iniciar câmera** e confirme o aviso.
4. Conceda a permissão CAMERA quando o Android solicitar.
5. Use **Tirar foto** para capturar. O arquivo fica no diretório específico do aplicativo.
6. Use **Usar frontal/Usar traseira** para alternar o sensor (se o aparelho tiver ambos).
7. Use **Gravar vídeo** e depois **Parar vídeo** para salvar MP4/H.264 sem áudio no diretório privado do app. Durante a gravação, pare o vídeo antes de tirar uma foto.
8. Use **Movimento: ligado/desligado** para controlar a comparação local. Fechar a tela encerra a sessão.

## Testes e evidências

- Adicionado teste Node.js de inspeção estática do manifesto, Camera2, gravação de vídeo silenciosa, reconexão limitada e atualização de interface na thread correta.
- Adicionado teste Java puro do detector de movimento, executado automaticamente quando `javac` e `java` estão disponíveis.
- Não foi executado nesta sessão: build completo do APK, workflow Actions, emulador Android, captura física, teste de rotação/compatibilidade de sensores, RAM/CPU ou estabilidade térmica.
- O conector GitHub não fornece Android SDK, emulador ou acesso à câmera do aparelho. Portanto, o funcionamento físico ainda precisa ser comprovado no dispositivo.


O backlog completo com critérios de aceite está em [CAMERA_BACKLOG.md](CAMERA_BACKLOG.md).


## Detecção visual com IA (Gemini)

A ferramenta `camera` agora aceita `modo="detectar"`. Depois de consentimento explícito, captura uma imagem e envia ao modelo multimodal Gemini configurado. A resposta estruturada contém categorias genéricas, contagens, confiança e caixas delimitadoras normalizadas (0–1000). Categorias previstas incluem pessoa, veículo, carro, moto, bicicleta, ônibus, caminhão, animal, objeto e outro.

Exemplo de chamada do agente: `camera({ "modo": "detectar", "camera": 0, "guardar": false })`.

Isso é detecção visual por modelo multimodal, não um detector dedicado de tempo real: depende de chave, modelo com visão, internet e cota Gemini. Pode errar ou omitir objetos; confiança é estimativa do modelo e não precisão calibrada. A foto temporária é apagada ao terminar. O modo de detecção não reconhece identidade, não lê placas e não acompanha indivíduos entre quadros. O teste automatizado valida parser, caixas, contagens e fluxo com detector simulado; a chamada real à API e a precisão em cenas reais ainda precisam de avaliação.

### Teste manual da API de visão real

Com a chave Gemini já configurada e uma foto de teste no projeto:

```bash
npm run vision:test -- ./foto-teste.jpg
npm run vision:test -- ./foto-com-pessoa-e-carro.jpg pessoa,carro
```

O segundo formato verifica se as categorias esperadas aparecem no resultado. Use imagens próprias/autorizadas, com pessoas informadas quando apropriado. O comando não mostra nem imprime a chave. Ele consome uma chamada da API Gemini e pode usar a cota do modelo configurado; por isso não roda automaticamente no CI.

## v0.103.0 (app 0.89.0)

- **Segundo plano com IA (Android 10+):** ao ligar o monitoramento, "Com IA" (ao lado de "Só local") faz o serviço,
  a cada movimento (no máximo um por minuto), guardar uma foto pequena em `Pictures/GeminiCode/gemini-code-evento-<ms>.jpg`
  e pedir ao Termux (permissão "Executar comandos no Termux") `gemini-code camera evento-android <nome>`, com o nome
  como argumento e nunca dentro do texto do comando. O gemini-code copia, analisa com o modelo configurado, registra
  no histórico das câmeras (câmera "android") e notifica. O app apaga a foto em até 2 minutos e todas as pendentes ao parar.
  Precisa de `termux-setup-storage` no Termux para ler `Pictures`.
- **Foto em pé:** `JPEG_ORIENTATION` pelo sensor e pela rotação da tela (a frontal ao contrário).
- **Rotação:** a prévia é transformada (sem esticar) e o "sim" da sessão continua depois de girar a tela.
- **Apagar foto:** o pedido de apagar (do `gemini-code camera foto`) só apaga uma foto que o próprio app tirou a pedido do Termux.
- **Android 7 a 9:** a foto do `gemini-code camera foto` vai pelo Termux:API (o app guarda no espaço privado nessas versões).
- **Não testado em aparelho físico:** o código Java é compilado pelo CI (workflow "APK do Android"); prévia, rotação,
  serviço com IA e permissões precisam de teste no celular.
