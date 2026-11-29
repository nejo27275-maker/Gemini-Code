# Executar o Gemini Code pela web (GitHub Codespaces)

Este repositório é um agente de terminal Node.js. O Codespaces permite abrir o projeto e usar o terminal no navegador; ele não transforma o CLI em um site independente.

## Abrir

1. Entre em https://github.com/nejo27275-maker/Gemini-Code.
2. Toque em **Code** → **Codespaces** → **Create codespace on main**.
3. Aguarde a preparação inicial do ambiente. O arquivo `.devcontainer/devcontainer.json` instala as dependências npm e o FFmpeg.
4. No terminal integrado, execute:

```bash
node bin/gemini-code.js doctor
node bin/gemini-code.js chat
```

Não use `npm start`: o `package.json` atual não define esse script.

## O que já fica preparado

- Node.js 20.
- Dependências do projeto instaladas com `npm ci`.
- FFmpeg instalado no ambiente.
- Porta 8787 configurada para encaminhamento quando o serviço de rotinas for iniciado.

## IA e custos

O Codespaces fornece o ambiente de execução, não um modelo de IA. Para conversar com um modelo remoto, configure o provedor e a credencial correspondente no próprio ambiente. Nunca coloque chaves em arquivos do repositório, commits, capturas de tela ou mensagens.

A conta pessoal GitHub Free inclui uma cota mensal limitada de Codespaces. O tempo e o armazenamento são contabilizados; pare o Codespace quando terminar e confira **Settings → Billing** para acompanhar o uso. A API/modelo de IA pode ter limites e custos próprios.

## Sobre edição de vídeo

O FFmpeg permite processar arquivos de vídeo, mas sua instalação não cria por si só um editor de IA. A análise inteligente, a seleção de cenas e a montagem automática ainda precisam ser implementadas e conectadas aos modelos adequados. Este preparo serve para executar e desenvolver o Gemini Code pela web.
