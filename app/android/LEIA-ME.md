# Gemini Code para Android

Um app de verdade (v0.107.0): o chat com as conversas guardadas, os modos e as outras páginas **dentro dele**, e um
**widget que pergunta e responde na tela inicial**. Não precisa do Termux: com a sua chave do Gemini, funciona sozinho.
Até a v0.106.0 este app só abria o site do gemini-code que roda no Termux; isso continua existindo, como opção.

## O que tem

- **O widget "Gemini Code"** (segure a tela inicial › Widgets, ou, no app, *Funções › App e widget*): toque em "Pergunte
  ao Gemini Code…", escreva ou fale, e a resposta aparece ali mesmo. A próxima pergunta continua a conversa; o **+**
  começa outra e a **seta** abre a mesma conversa no app. O que você pergunta pelo widget fica na lista de conversas.
- **O widget "Gemini Code: botões"**: uma linha com **Nova**, **Voz**, **Conversas**, **Meu dia** e **Câmera**.
- **O chat**: as conversas (procurar, fixar, renomear, apagar), os modos **Normal**, **Medicina** e **Cyber**, o Ultra, o
  conselho, o modo de estudo, a câmera, fotos, vídeos, documentos e áudios pelo clipe, ditar e ouvir a resposta.
- **As outras páginas**: voz, voz ao vivo (a IA vê a câmera, a da frente ou a de trás), estudo, xadrez, música, treino, design,
  Bíblia, Meu dia, automações, editor de vídeo, VTuber, criador de sites, chaves e ajustes.
- **Compartilhar** (v0.115.0): mande uma resposta, uma imagem ou um áudio daqui para o WhatsApp e outros apps; e, em qualquer app,
  **Compartilhar › Gemini Code** (ou um texto selecionado › **Gemini Code**) traz o texto, a foto, o áudio, o vídeo ou o documento para a caixa de
  mensagem. Nada vai para a IA sozinho: você confere e manda.
- **Tema claro, escuro ou automático**, no menu ☰ do chat: vale nas páginas e nas telas do app. O widget segue o do Android.
- **Segurar o ícone** mostra atalhos: **Conversas**, **Voz**, **Medicina**, **Cyber** e **Nova conversa**.
- **Outros ícones**: Design, Xadrez, Bíblia, Treino, Música, Meu dia, Automações e **Gemini Câmera** (foto, vídeo, virar a câmera,
  alerta de movimento e "Perguntar à IA"; veja [docs/CAMERA_ANDROID.md](../../docs/CAMERA_ANDROID.md)).

## Instalar

1. Baixe o `gemini-code.apk` no celular e toque nele. O Android avisa que o app não veio da loja: permita "instalar deste
   app" para o navegador ou o gerenciador de arquivos que você usou.
2. Já tinha o app antigo? Um APK assinado com outra chave pede para desinstalar o anterior (as conversas do site do
   Termux não se perdem: elas ficam no Termux).
3. Abra o app, cole a sua chave do Gemini (é grátis em <https://aistudio.google.com/apikey>) e converse. As chaves das
   outras IAs (Claude, GPT…) ficam em *Chaves*; a escolhida no chat é a que responde o widget.
4. Ponha o widget na tela inicial.

Precisa do Android 7 ou mais novo e do "Android System WebView" atualizado (ele vem do aparelho, pela Play Store).

## Construir o APK

- **Pelo GitHub**: o workflow **APK do Android** (aba *Actions*) constrói o APK quando o app ou uma página muda, ou na mão
  em *Run workflow*. Baixe o artefato **gemini-code-android**. Sem mais nada, ele é assinado com uma chave de teste, nova a
  cada vez: para trocar por outro, desinstale antes. Para sair sempre com a **sua** assinatura, crie dois segredos no
  repositório (*Settings › Secrets and variables › Actions*): `GEMINI_APK_CHAVE_B64` (o arquivo `.jks` em base64:
  `base64 -w0 gemini-code.jks`) e `GEMINI_APK_SENHA`. O apelido da chave precisa ser `gemini-code`.
- **No computador com o Android SDK**: `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh` (o APK sai em
  `app/android/gemini-code.apk`). Para atualizar **sem desinstalar e sem perder as conversas**, assine sempre com a mesma
  chave: `GEMINI_APK_CHAVE=minha.jks GEMINI_APK_APELIDO=eu GEMINI_APK_SENHA=... bash app/android/construir.sh`.
  A senha vai só pelo ambiente. Guarde a chave e a senha: sem elas, não há como atualizar o app instalado.

## As permissões, uma a uma

| Permissão | Para quê |
|---|---|
| `INTERNET` | falar com a IA que você escolheu |
| `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` | ditar, o modo voz, gravar no estúdio de música e o som do vídeo da Gemini Câmera (só com "Com som"); o Android pergunta no primeiro uso |
| `CAMERA` | a câmera do chat, a voz ao vivo, o VTuber e a Gemini Câmera; o Android pergunta no primeiro uso |
| `VIBRATE` | o aviso de fim de série e de foco |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_CAMERA`, `POST_NOTIFICATIONS` | o alerta de movimento da Gemini Câmera, só se você ligar |
| `RUN_COMMAND` (do Termux) | só para quem escolhe usar o gemini-code completo do Termux |

## O que fica onde

- A chave, as conversas, as fotos e os ajustes ficam **no aparelho**, cifrados pelo próprio app (o mesmo cofre da versão
  web). Não há servidor nosso: o que sai é o que você manda para a IA. Não vão para o backup do Google
  (`allowBackup="false"`): **desinstalar o app apaga tudo**; para guardar uma conversa, exporte.
- Com a **senha do app** ligada, o widget também tranca: ele não mostra a conversa nem responde até você abrir o app.
- O login do Google (Meu dia) não funciona por dentro do app: o Google bloqueia. Use a versão web no Chrome ou o
  gemini-code do Termux.

## O gemini-code do Termux (opcional)

Em *Funções › App e widget*, escolha **Gemini Code do Termux**: o app passa a mostrar o site que roda no Termux (com as
ferramentas do aparelho, os arquivos e o terminal), e o widget responde por ele. Antes, no Termux:
`gemini-code app android preparar` (liga o `allow-external-apps`, perguntando) e `termux-reload-settings`.

O app só manda ao Termux comandos fixos: `gemini-code widget`, `widget --nova`, `widget --ver`, `site --app` e
`site --endereco`. A pergunta vai pela entrada padrão, nunca dentro do comando; a página só abre em `127.0.0.1`.

Sem o APK, dá para ter um ícone de outros dois jeitos: no Chrome, menu ⋮ › **Instalar app** com o site aberto; ou
`gemini-code app atalho` com o app Termux:Widget.

## Por dentro

- As páginas são as da versão web (`src/appWeb.js` junta tudo em `assets/web`), servidas pelo próprio app em
  `https://appassets.androidplatform.net` com a política de segurança de cada uma. Um link de fora abre no navegador.
- A voz, o microfone, salvar um arquivo e o "voltar" passam por `app-ponte.js`, um canal de mensagens que o Android
  entrega só à página principal (nunca um objeto Java dentro da página: a prévia do criador de sites roda código da IA).
- O widget abre `widget.html` escondida, espera a resposta e guarda. O texto vem de `widget-nucleo.js`; o Java só lê.
- Os testes: `tests/apk.test.js`, `tests/widget.test.js` e os do Android em `tests/design.test.js`.
