# Gemini Code

Um agente que conversa, programa, estuda, cria e cuida do aparelho com você. Roda no navegador, no celular (Termux) e no
computador (Windows, Mac e Linux), com a sua chave do Gemini, que é grátis.

**Versão atual: 0.116.0** · [o que mudou](CHANGELOG.md) · [abrir o site](https://gemini-code-omega-liard.vercel.app)

![O chat no computador: as conversas do lado, a resposta com lista, fração, fórmula, tabela e código](docs/img/chat-pc.png)

| Chat no celular | Conversas | Funções |
| --- | --- | --- |
| ![O chat no celular](docs/img/chat-celular.png) | ![As conversas no celular](docs/img/conversas-celular.png) | ![Todas as funções no celular](docs/img/funcoes-celular.png) |

## Instale em 1 minuto

**Sem instalar nada:** [abra o site](https://gemini-code-omega-liard.vercel.app) e cole a chave.

**Celular (Termux), Linux e Mac**, uma linha:

```bash
curl -fsSL https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.sh | bash
```

**Windows**, no PowerShell:

```powershell
irm https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.ps1 | iex
```

Depois:

```bash
gemini-code site --abrir
```

Na primeira vez a página pede a chave: pegue a sua, de graça, em <https://aistudio.google.com/apikey>.

- **O que o instalador faz:** baixa para a pasta `gemini-code` da sua conta e deixa o comando pronto. No PC, se faltar o
  Node 22 ou o Git, ele diz e pergunta antes de instalar. No Termux, ele também atualiza os pacotes, e aí o tempo
  depende da internet.
- **Se parar:** a mensagem diz o que houve e o que fazer. Pode rodar de novo, nada seu é apagado.
- **Atualizar:** `gemini-code atualizar`. Se a versão nova não abrir no seu aparelho, ele volta sozinho para a de antes.
- **Um ícone no computador:** `gemini-code app atalho`.
- **Tirar do aparelho:** `gemini-code desinstalar`. Ele mostra o que sai e o que fica, e pergunta antes. As suas conversas e chaves ficam,
  a não ser que você peça (`--tudo`).

## O que dá para fazer

| | |
| --- | --- |
| **Conversar e programar** | Chat com arquivos, código, comandos, busca na internet com as fontes e outras IAs (Claude, GPT, DeepSeek e mais) |
| **Ler** | PDF, Word, planilha, slides e livro: pergunte sobre eles no chat, no terminal ou a um aliado |
| **Estudar** | Cartões, quiz, plano até a prova e tutor do 6º ao 9º ano |
| **Criar** | Site, app, slides, documento, foto, vídeo, música e modelo 3D |
| **Falar** | Modo voz, voz ao vivo com câmera, a sua própria voz |
| **Organizar** | Aliados com memória, Meu dia, automações e o que ela aprendeu com você |
| **Proteger** | Antivírus, proteção contra golpe, cofre de chaves e criptografia |
| **Controlar** | O computador, o celular e a TV que são seus |
| **Relaxar** | Xadrez, Bíblia, treino e o bichinho |

**[Guia: cada função com um exemplo que funciona](docs/GUIA.md)**

Os primeiros comandos:

```bash
gemini-code chat                # o chat no terminal (Ctrl+C para a resposta; Ctrl+D sai)
gemini-code run "sua pergunta"  # uma pergunta só
gemini-code estudo              # o modo de estudo
gemini-code testar              # confere internet, chave, modelos e aparelho
```

## Seguro por padrão

- A chave do Gemini fica no seu aparelho e só vai para o Google. No navegador, ela é guardada cifrada.
- O que apaga, gasta, manda mensagem ou instala pergunta antes.
- O texto que ela lê num site ou num arquivo é dado, não ordem.

## Para quem mexe no código

```bash
git clone https://github.com/nejo27275-maker/Gemini-Code.git && cd Gemini-Code
npm install
npm test                 # a suíte inteira
npm run test:security    # só a de segurança
npm run lint
```

- [Arquitetura](docs/ARCHITECTURE.md) · [Regras para agentes](AGENTS.md) · [Versão web e como publicar](docs/WEB.md)
- [Tudo, versão por versão](docs/HISTORICO.md): o texto completo que ficava aqui, com cada função e os limites dela.
