# O Gemini Code como app no celular — v0.59.0

O app é o site do gemini-code (a conversa com voz, foto e vídeo, os aliados e o criador de design). O gemini-code
roda no Termux; o app é a janela. Há quatro jeitos de ter o ícone na tela, do mais simples ao mais completo.

## 1. Instalar o site (Android, no Chrome)

```bash
gemini-code site --abrir
```

No Chrome: menu ⋮ › **Instalar app** (ou "Adicionar à tela inicial").

- O site abre em tela cheia, com ícone próprio e atalhos (Design, Conversa, Voz) ao segurar o ícone.
- O manifesto, os ícones e o service worker vêm do próprio gemini-code.
- **Com o gemini-code desligado,** o app ainda abre (as páginas ficam guardadas) e mostra como ligar: o botão
  **Abrir o Termux** e o comando.
- **A chave da execução** fica guardada só neste endereço, para o app instalado conversar enquanto o mesmo
  gemini-code estiver rodando. Quando o gemini-code abre de novo, a chave muda: abra pelo Termux ou pelo atalho.

## 2. Atalho na tela inicial (Termux:Widget)

```bash
gemini-code app atalho
```

- **O que ele cria:** três atalhos em `~/.shortcuts` (Gemini Code, Gemini Design e Gemini Voz), cada um com o ícone
  da esfera.
- **Para usar:** instale o app **Termux:Widget** (da mesma loja do Termux), segure o dedo na tela inicial › Widgets ›
  Termux:Widget.
- **O toque** abre o Termux e o site; se o site já estiver aberto, só abre a página nele.
- **Seus atalhos:** um atalho seu com o mesmo nome não é apagado.

## 3. O APK do Gemini Code (Android)

Dois ícones de app de verdade, **Gemini Code** e **Gemini Design**, que pedem ao Termux para abrir o site. O código
está em `app/android/` (Java, sem bibliotecas).

- **O que o app pode:** não tem internet, não lê nada do aparelho e só pede a permissão "Executar comandos no
  Termux".
- **O comando é fixo:** `gemini-code site --abrir` ou `gemini-code design`. Nenhum texto de fora entra nele.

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

**Ainda não construído nem testado num celular:** este ambiente não tem o Android SDK. Os testes compilam o código
Java contra a API do Android (stubs), conferem o manifesto, o script e os ícones. O APK de verdade sai do workflow do
GitHub.

## 4. iPhone e iPad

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
