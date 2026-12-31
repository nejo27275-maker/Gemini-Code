# O Gemini Code como app no celular e no computador — v0.111.0

No celular há quatro jeitos de ter o Gemini Code na tela inicial. No **APK do Android** (3), o app funciona sozinho e tem o widget
que pergunta e responde. No site instalado (1) e nos atalhos (2), o gemini-code roda no Termux e o app é a janela dele.
No **computador** (6), um ícone abre a janela dele, sem terminal.

## 1. Instalar o site (Android, no Chrome)

```bash
gemini-code site --abrir
```

No Chrome: menu ⋮ › **Instalar app** (ou "Adicionar à tela inicial").

- O site abre em tela cheia, com ícone próprio. Segurando o ícone aparecem os atalhos: Design, Xadrez, Modo treino,
  Estúdio de música, Bíblia, Automações, Conversa e Voz. Os do xadrez, do treino, da música, da Bíblia e das
  automações têm o desenho deles.
- O manifesto, os ícones e o service worker vêm do próprio gemini-code.
- **Com o gemini-code desligado,** o app ainda abre (as páginas ficam guardadas) e mostra como ligar: o botão
  **Abrir o Termux** e o comando. Desde a v0.82.0 o aviso está em todas as páginas que falam com o gemini-code, com o
  comando daquela página (o xadrez e a música funcionam sem ele). Se o gemini-code foi aberto de novo, o aviso diz que
  a página é de antes e qual comando abre o endereço novo.
- **A chave da execução** fica guardada só neste endereço, para o app instalado conversar enquanto o mesmo
  gemini-code estiver rodando. Quando o gemini-code abre de novo, a chave muda: abra pelo Termux ou pelo atalho.

## 2. Atalho na tela inicial (Termux:Widget)

```bash
gemini-code app atalho
```

- **O que ele cria:** nove atalhos em `~/.shortcuts`, cada um com o seu ícone:
  - Gemini Code, Gemini Design e Gemini Voz, com a esfera;
  - Gemini Xadrez (o tabuleiro), Gemini Bíblia (o livro com a cruz) e Gemini Automações (os nós);
  - Gemini Treino (o cronômetro), Gemini Música (as duas colcheias) e Gemini Meu dia (a folha do calendário).
- **Quem já tinha os atalhos:** rode `gemini-code app atalho` de novo para ganhar os novos.
- **Para usar:** instale o app **Termux:Widget** (da mesma loja do Termux), segure o dedo na tela inicial › Widgets ›
  Termux:Widget.
- **O toque** abre o Termux e o site; se o site já estiver aberto, só abre a página nele.
- **Seus atalhos:** um atalho seu com o mesmo nome não é apagado.

## 3. O APK do Gemini Code (Android), com o widget que responde

Desde a v0.107.0 é um app de verdade: o chat com as conversas guardadas, os modos (Normal, Medicina e Cyber) e as outras
páginas estão **dentro dele**, e o **widget pergunta e responde na tela inicial**. Não precisa do Termux: com a sua chave
do Gemini, funciona sozinho. O código está em `app/android/` (Java, sem bibliotecas); o guia completo, com as permissões
uma a uma, em [app/android/LEIA-ME.md](../app/android/LEIA-ME.md).

**O widget "Gemini Code"** (segure a tela inicial › Widgets, ou, no app, *Funções › App e widget*):

- toque em "Pergunte ao Gemini Code…", escreva ou fale: a resposta aparece ali mesmo;
- a próxima pergunta continua a conversa; o **+** começa outra e a **seta** abre a mesma conversa no app;
- sem chave, ele mostra **Colar a chave**; depois de colar, a pergunta que ficou esperando é respondida sozinha;
- sem internet ou com um erro, ele diz o que houve e oferece **Tentar de novo**.

O outro widget, **"Gemini Code: botões"**, abre direto uma conversa nova, a voz, as conversas, o Meu dia ou a câmera.
Segurar o ícone do app mostra atalhos para Conversas, Voz, Medicina, Cyber e Nova conversa.

**De onde vem a resposta:** da IA escolhida no chat, com a sua chave. Em *App e widget* dá para trocar para o gemini-code
do Termux: aí o app mostra o site que roda no Termux, com as ferramentas do aparelho, e o widget responde por ele. Para
isso, uma vez no Termux:

```bash
gemini-code app android preparar   # liga allow-external-apps (pergunta antes)
termux-reload-settings
```

Os comandos que o app manda ao Termux são fixos (`gemini-code widget`, `widget --nova`, `widget --ver`, `site --app` e
`site --endereco`), e a pergunta vai pela entrada padrão, nunca dentro do comando.

Como ter o APK:

- **GitHub Actions:** o workflow **APK do Android** (`.github/workflows/apk.yml`) constrói quando o app ou uma página
  muda, ou em *Run workflow*. O artefato é o `gemini-code-android`, assinado com uma chave de teste nova a cada vez.
- **Com o Android SDK:** `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh`. Usa o aapt2, o d8, o zipalign e
  o apksigner, sem Gradle e sem baixar nada. Assinando sempre com a mesma chave (`GEMINI_APK_CHAVE`,
  `GEMINI_APK_APELIDO` e `GEMINI_APK_SENHA` no ambiente), o APK novo entra por cima sem perder as conversas.

**Compartilhar (v0.115.0):** em outro app, Compartilhar › **Gemini Code** (ou um texto selecionado › Gemini Code) traz o texto, a foto, o áudio, o
vídeo ou o documento para a caixa de mensagem; e uma resposta, uma imagem ou um áudio daqui vai para o app que você escolher. Nada vai para a IA sozinho.

**O tema (v0.115.0):** claro, automático ou escuro, em ☰ › Ajustes; as telas do app acompanham. O widget segue o do Android.

**A câmera (v0.115.0):** foto, vídeo, virar entre a da frente e a de trás, vigiar e "Perguntar à IA": [CAMERA_ANDROID.md](CAMERA_ANDROID.md). **No chat (v0.116.0),** clipe ›
Câmera tira a foto sem sair da conversa; clipe › Fotos e vídeos abre a galeria do Android (do 13 em diante), e o app só vê as fotos que você marcar.

**Documentos (v0.116.0):** PDF, Word, planilha, slides, livro e texto, pelo clipe ou pelo Compartilhar: [DOCUMENTOS.md](DOCUMENTOS.md).

**Onde foi testado:** num Android 13 emulado, com um Gemini de mentira: instalar, colar a chave, conversar, os widgets, os temas claro e escuro, compartilhar
e receber, documentos, a galeria, a voz ao vivo, a câmera (virando entre duas webcams de mentira), sem internet e com a chave recusada. Num celular de verdade,
ainda não.

**O que não dá por dentro do app:** o login do Google (Meu dia), que o Google bloqueia em apps assim, e compartilhar a
tela na voz ao vivo. Use a versão web no Chrome ou o gemini-code do Termux.

## 4. Criar outros aplicativos Android em APK

Para iniciar um projeto Android nativo que o agente pode personalizar:

```bash
gemini-code criar apk meu-app --titulo "Meu App"
cd meu-app
gradle --no-daemon :app:assembleDebug
```

O projeto gerado usa Java, Android Gradle Plugin 8.7.3, Gradle 8.9+, JDK 17 e Android SDK Platform 35. O APK de teste fica em `app/build/outputs/apk/debug/app-debug.apk`. O ambiente precisa ter a toolchain Android; se ela não existir, o Gemini Code entrega o projeto-fonte, mas não finge que compilou o APK.

Para compilar um projeto que já esteja dentro de um repositório GitHub, use o workflow **Construir APK de um projeto Android** (`.github/workflows/android-project-apk.yml`) em *Actions → Run workflow* e informe o caminho da pasta que contém `settings.gradle` (por exemplo, `projetos/meu-app`). Ele valida que a pasta está dentro do repositório, compila o `app:assembleDebug`, confere a estrutura do APK e publica o artefato por 14 dias. O projeto precisa estar commitado no repositório antes de executar o workflow.

**Limite atual:** isso ainda é uma compilação iniciada pelo GitHub Actions; a versão web ainda não envia projetos ao GitHub nem dispara esse workflow automaticamente.

**Importante:** o APK principal em `app/android/` é o Gemini Code; ele conversa sem o Termux, que só faz falta para as ferramentas do aparelho e o terminal. O projeto gerado por `criar apk` é um aplicativo Android nativo independente, que pode ser personalizado para outros usos.

## 5. iPhone e iPad

```bash
gemini-code app iphone ./gemini-design     # o mesmo que: gemini-code design app ./gemini-design
```

O criador de design sozinho, um app da web instalável:

- os designs ficam no aparelho;
- a IA usa a sua chave do Gemini;
- abre sem internet.

Publique a pasta num endereço https (GitHub Pages, Netlify Drop, Cloudflare Pages), abra no Safari e toque em
Compartilhar › **Adicionar à Tela de Início**.

**Não é da App Store:** um app nativo de iPhone precisa de um Mac com o Xcode e de uma conta de desenvolvedor da Apple.
O gemini-code inteiro (o agente) não roda no iPhone, porque o iOS não tem um Termux.

## 6. No computador (Windows, Mac e Linux)

```bash
gemini-code app atalho                      # os ícones no menu de programas e na área de trabalho
gemini-code app atalho --todos              # um para cada página: Design, Voz, Estudo, Xadrez...
gemini-code app atalho --pasta ~/Projetos   # a pasta em que ele trabalha (sem isso, GeminiCode, na sua pasta)
gemini-code app atalho remover              # tira só os que ele criou
```

- **O toque no ícone** abre a janela do Gemini Code, sem terminal nenhum. Se ele já está ligado, só abre a janela. No Mac, o ícone é um
  aplicativo: aparece no Launchpad e no Spotlight, e tocar de novo abre outra janela.
- **Ele se desliga sozinho** depois de uma hora sem nenhuma página aberta. `gemini-code app desligar` desliga na hora.
- **Nenhuma senha de administrador,** e nada seu é trocado: cada arquivo leva a marca do gemini-code, e um com o mesmo nome e sem ela
  fica como está.
- **Só você abre:** o ícone usa um endereço que vale uma vez, por três minutos. Se um navegador abre mas não chega à página, ele tenta o
  seguinte.
- **Os mesmos programas do terminal:** ele anota as pastas de programas do terminal em que os ícones foram criados. Instalou algo novo e o
  ícone não acha? Rode `gemini-code app atalho` de novo.

Para os lembretes e as automações ligarem junto com o computador, veja `docs/AUTOMACOES.md`.

### Tirar tudo (v0.115.0)

```bash
gemini-code desinstalar          # mostra o que sai e o que fica, e pergunta antes
gemini-code desinstalar --tudo   # apaga também as conversas, as chaves e os ajustes
```

- **Sai:** o que está ligado (a janela do ícone, os lembretes, o modelo do aparelho), os ícones, o ligar junto, o comando, a linha dele no
  PATH, o Node que o instalador baixou só para ele e a pasta do programa. Vale no Windows, no Mac, no Linux e no Termux.
- **Fica:** o que você criou (a pasta `GeminiCode` e os seus projetos), os programas do sistema (o Node, o Git, o FFmpeg) e, sem o `--tudo`,
  a pasta `.gemini-code`, com as conversas, as chaves e os ajustes: se instalar de novo, tudo volta.
- **A pasta do programa só sai se não há nada seu nela.** Com um arquivo seu, uma mudança sua ou uma gravação do git que não está no GitHub,
  ela fica inteira, e a mensagem diz o que achou.
- **As chaves continuam valendo** nos sites que as deram, mesmo apagadas daqui: cancele lá, se quiser.

**Conferido** em Windows, Mac e Linux de verdade, nas máquinas do GitHub: criar, abrir pelo ícone, a página chegar e tirar.
