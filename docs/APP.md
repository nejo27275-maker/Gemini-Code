# O Gemini Code como app no celular — v0.59.0 (v0.63.0: Xadrez, Bíblia e Automações; v0.66.0: Treino; v0.67.0: Música; v0.69.0: Meu dia)

O app é o site do gemini-code (a conversa com voz, foto e vídeo, os aliados e o criador de design). O gemini-code
roda no Termux; o app é a janela. Há quatro jeitos de ter o ícone na tela, do mais simples ao mais completo.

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

## 3. O APK do Gemini Code (Android)

Oito ícones de app de verdade, que pedem ao Termux para abrir o site, cada um numa página. O código está em
`app/android/` (Java, sem bibliotecas).

| Ícone | O comando (fixo) | Abre |
|---|---|---|
| Gemini Code | `gemini-code site --abrir` | a conversa (chat, voz, foto e vídeo) |
| Gemini Design | `gemini-code design` | o criador de design |
| Gemini Xadrez (v0.63.0) | `gemini-code xadrez` | o tabuleiro: a máquina, o professor e a IA |
| Gemini Bíblia (v0.63.0) | `gemini-code biblia` | ler, ouvir, o versículo do dia e o plano |
| Gemini Automações (v0.63.0) | `gemini-code automacao` | o editor de automações por nós |
| Gemini Treino (v0.66.0) | `gemini-code treino` | o modo treino: academia, futebol e por tempo |
| Gemini Música (v0.67.0) | `gemini-code musica` | o estúdio: criar, copiar um instrumento e ver uma música |
| Gemini Meu dia (v0.69.0) | `gemini-code dia` | a agenda de hoje e de amanhã, as tarefas e os e-mails do Google |

- **O que o app pode:** não tem internet, não lê nada do aparelho e só pede a permissão "Executar comandos no
  Termux".
- **O comando é fixo:** nenhum texto de fora entra nele.
- **Com o site já aberto,** o ícone só abre a página nele (não sobe outro).
- **Atualizar:** instale o APK novo por cima. Se ele foi assinado com outra chave (a de teste muda a cada
  construção), o Android pede para desinstalar o anterior antes. A permissão do Termux é pedida de novo.

Como ter o APK:

- **GitHub Actions:** o workflow **APK do Android** (`.github/workflows/apk.yml`) constrói a cada mudança em
  `app/android/` (ou em *Run workflow*). O APK sai como o artefato `gemini-code-android`.
- **Com o Android SDK:** `ANDROID_HOME=/caminho/do/sdk bash app/android/construir.sh`. Usa o aapt2, o d8, o zipalign e
  o apksigner, sem Gradle e sem baixar nada.

Antes de usar, no Termux, uma vez:

```bash
gemini-code app android preparar   # liga allow-external-apps (pergunta antes)
termux-reload-settings
```

Instale o Termux **antes** do APK. Na primeira vez, o app pede a permissão: toque em **Permitir**.

**Ainda não construído nem testado num celular:** este ambiente não tem o Android SDK.

- **O que os testes fazem:** compilam o código Java contra a API do Android (stubs) e conferem o manifesto, o script
  e os ícones. Cada ícone citado no manifesto é gerado, e cada rótulo existe.
- **O APK de verdade** sai do workflow do GitHub.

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

**Importante:** o APK principal em `app/android/` é o lançador do Gemini Code e depende do Termux para executar o agente. O projeto gerado por `criar apk` é um aplicativo Android nativo independente, que pode ser personalizado para outros usos.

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
