# Gemini Code para Android (o lançador)

Oito ícones abrem áreas do Gemini Code pelo Termux; o nono é a câmera nativa do Android:

- **Gemini Code:** a conversa, com voz, foto e vídeo.
- **Gemini Design:** o criador de design, como o Figma.
- **Gemini Xadrez:** jogar e aprender.
- **Gemini Bíblia:** ler, ouvir e o plano de leitura.
- **Gemini Automações:** os nós que rodam sozinhos, agora ou depois.
- **Gemini Treino:** o modo treino (academia, futebol e por tempo).
- **Gemini Música:** o estúdio de música (criar, copiar um instrumento e ver uma música).
- **Gemini Meu dia:** a agenda de hoje e de amanhã, as tarefas e os e-mails não lidos do Google.
- **Gemini Câmera:** abre a câmera traseira nativa do Android (Camera2), tira fotos, grava vídeos silenciosos MP4/H.264, alterna entre câmera frontal/traseira e detecta mudanças de movimento localmente e pode enviar notificações nativas quando você liga os alertas. A ferramenta de câmera do Termux pode chamar o APK nativo para uma captura única; Termux:API permanece como fallback se o APK não estiver instalado.

**Atalhos e widget (v0.105.0):**

- **Segurar o ícone "Gemini Code"** mostra quatro atalhos: **Conversas** (abre a lista das conversas guardadas),
  **Voz** (o modo voz), **Medicina** e **Cyber** (o chat já nesse modo). Dá para arrastar cada um para a tela inicial.
- **O widget "Gemini Code"** (segure a tela inicial › Widgets): uma linha com **Nova** (conversa nova), **Voz**,
  **Conversas**, **Meu dia** e **Câmera**.
- Cada atalho e cada botão só abre uma tela deste app, que manda ao Termux um comando fixo
  (`gemini-code site --abrir --conversas`, `gemini-code site --voz --abrir`, `gemini-code site --abrir --modo medicina`,
  `gemini-code site --abrir --modo cyber`); o widget não lê nada, não usa a internet e não guarda nada.

As oito áreas do Gemini Code continuam rodando no Termux. O lançador não tem internet. A atividade Gemini Câmera usa Camera2 diretamente, somente após confirmação e permissão do Android; as fotos ficam no armazenamento específico do app.

## Como ter o APK

- **Pelo GitHub**: na aba *Actions* do repositório, o workflow **APK do Android** constrói o APK a cada mudança nesta
  pasta (ou rode na mão em *Run workflow*). Baixe o artefato **gemini-code-android**.
- **No computador com o Android SDK**: `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh`
  (o APK sai em `app/android/gemini-code.apk`). Para atualizar sem desinstalar, assine sempre com a mesma chave:
  `GEMINI_APK_CHAVE=minha.jks GEMINI_APK_APELIDO=eu GEMINI_APK_SENHA=... bash app/android/construir.sh`.

## Como usar

1. Instale o **Termux** (F-Droid ou GitHub) e, nele, o gemini-code. Instale o Termux **antes** deste app.
2. No Termux, uma vez: `gemini-code app android preparar` (liga o `allow-external-apps`, perguntando antes) e
   `termux-reload-settings`.
3. Instale o APK e toque no ícone. Na primeira vez ele pede a permissão **Executar comandos no Termux**: permita.
4. O Termux abre, o site sobe e o navegador abre a página. Tocar de novo com o site aberto só abre a página.

Sem o APK dá para ter o mesmo de outros dois jeitos: no Chrome, menu ⋮ › **Instalar app** com o site aberto; ou
`gemini-code app atalho` com o app Termux:Widget.

## O que ele faz, exatamente

O ícone manda o intent `com.termux.RUN_COMMAND` para `com.termux.app.RunCommandService` com o comando fixo
`bash -lc "gemini-code site --abrir"` (ou `gemini-code design`, `gemini-code xadrez`, `gemini-code biblia`,
`gemini-code automacao`, `gemini-code treino`, `gemini-code musica`), numa sessão do terminal na frente. Nenhum texto de fora entra no comando.


A câmera nativa pede a permissão Android CAMERA quando aberta. As fotos são salvas em Pictures/GeminiCode. Para analisar uma foto Camera2 com IA, use no Termux `gemini-code camera detectar`; a opção `--offline` usa llama.cpp se você configurou um projetor multimodal GGUF. As câmeras IP RTSP/ONVIF são gerenciadas pelo agente no Termux, não por esta tela nativa. Veja [docs/CAMERA_ANDROID.md](../../docs/CAMERA_ANDROID.md) e [docs/CAMERA_RUNTIME.md](../../docs/CAMERA_RUNTIME.md).


A versão Android deste lançador é 0.105.0 (versionCode 105). O monitoramento em segundo plano tem a opção "Com IA" (Android 10+): uma foto por movimento vai ao gemini-code no Termux e é apagada em até 2 minutos. Veja [docs/CAMERA_ANDROID.md](../../docs/CAMERA_ANDROID.md) para limites e testes pendentes.
