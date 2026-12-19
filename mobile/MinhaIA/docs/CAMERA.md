# Câmera nativa — primeira entrega

## O que esta entrega implementa

- Uma câmera traseira local do próprio Android, com autorização em tempo de execução.
- Prévia ao vivo via CameraX.
- Captura manual de fotos e gravação manual de vídeo, salvas no diretório privado externo do app.
- Análise local de objetos com ML Kit: contagem genérica de objetos, pessoas e categorias de veículos quando o classificador fornece esses rótulos.
- Detector de movimento por diferença de luminância em uma grade reduzida.
- Backpressure `STRATEGY_KEEP_ONLY_LATEST`, executor dedicado e liberação de cada `ImageProxy`.
- Nenhum quadro é salvo automaticamente; nenhum reconhecimento facial, identificação de pessoa ou rastreamento entre quadros.

## Limites explícitos

Esta é a primeira fatia funcional, não o sistema multi-câmera completo. Ainda não implementa câmeras IP/RTSP/ONVIF, múltiplas câmeras simultâneas, alertas persistentes, relatórios, integração de ferramentas com o agente Node.js, ocultação de placas ou análise semântica de cenas. O app Android Minha IA é um aplicativo separado dentro do repositório Gemini-Code; esta entrega integra a câmera a esse APK, não ao site hospedado na Vercel.

O ML Kit classifica apenas os rótulos que o modelo devolver. A contagem é por quadro e não representa contagem de pessoas únicas. Não use a contagem como medição exata em cenas congestionadas.

## Instalação e uso

1. Abra `mobile/MinhaIA` no Android Studio e sincronize o Gradle.
2. Compile e instale o app.
3. No lançador do Android, abra **Câmera Gemini Code**.
4. Conceda a permissão de câmera quando solicitado.
5. Use **Foto** para capturar uma imagem ou **Gravar vídeo** / **Parar vídeo** para gravar.
6. Fotos e vídeos ficam no diretório específico do aplicativo; desinstalar o app pode removê-los. A remoção manual dentro da interface ainda será adicionada.

## Testes e evidências

- Testes unitários adicionados para o detector de movimento: quadro inicial, quadro idêntico, alteração significativa e reset.
- O detector ML Kit e a sessão CameraX são exercitados somente em aparelho/emulador Android; não há evidência de execução física nesta alteração.
- O conector GitHub permite editar o repositório, mas não oferece execução de Gradle, Android Emulator, câmera física ou perfilamento de memória. Portanto, compilação, teste instrumentado, teste de câmera física e estabilidade térmica/RAM permanecem **não verificados** até a execução do workflow Android ou teste em dispositivo.
