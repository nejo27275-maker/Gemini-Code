# Catálogo de funções do Gemini Code

Resumo dos recursos identificados na versão 0.57.0. Recursos que dependem de APIs externas, binários ou permissões continuam condicionados à configuração local.

## Agente de programação
- Chat e execução de tarefas com Gemini; leitura, busca, criação e edição de arquivos.
- Edições com diff, edição atômica em vários arquivos, checagem de sintaxe e execução de testes/lint.
- Terminal com confirmações, timeout, processos em segundo plano e sandbox Bubblewrap quando suportada.
- Modo plano, modo até terminar, subagentes, tarefas TODO, workflows, skills e servidores MCP.
- Backups por arquivo, rewind por turno e snapshots Git para recuperar mudanças.

## IA, design e mídia
- Gemini Design para documentos, slides e imagens; criação, edição, descrição e melhoria de imagens.
- Vídeo com IA via Veo quando a conta tem acesso; edição local via FFmpeg, cortes, formatos, cor, textos, fade, estabilização, redução de ruído, junção, capas, extração de áudio, slideshow e música de fundo a partir de arquivo.
- Transcrição local de áudio/vídeo e geração de legendas via Whisper.cpp, quando binário e modelo estão instalados.
- Fala sintética WAV via espeak-ng/espeak.
- Clonagem local e consentida via Qwen3-TTS Base 0.6B/1.7B, com gravação de referência + transcrição exata; exporta WAV e metadados de áudio sintético. Requer Python 3.12, FFmpeg e confirmação interativa. Não pode rodar aprovações de consentimento em rotinas agendadas.
- Modelos 3D procedurais em GLB, OBJ/MTL e STL com primitivas e malhas personalizadas.
- Lyria para geração de música não é garantido: depende de modelo/acesso compatível e pode estar indisponível.

## Desenvolvimento de jogos
- Ferramenta Godot headless: validar projeto, importar recursos, executar por frames e chamar runner de testes quando existe.
- Não é um editor visual Godot completo.

## Dispositivos, navegação e automação
- ADB para Android/TV pareados e autorizados; computador para mouse/teclado/tela quando o ambiente suporta.
- Pendrives USB: detectar unidades removíveis, listar arquivos, copiar arquivos em ambas as direções sem sobrescrever e ejetar quando o sistema oferece suporte. Cópias/ejeção pedem confirmação; não formata nem apaga discos. No Termux, depende das permissões e da montagem OTG do Android (ver docs/PENDRIVE_USB.md).
- Navegador Chromium com perfil temporário e controles de navegação.
- Gemini Cowork para encaminhar tarefas entre aparelhos na mesma rede local com token.
- Rotinas agendadas e notificações por Termux:API ou integração local disponível.
- Site local com chat, modo voz, anexos de foto/vídeo/áudio, aliados e controles de sessão.

## Redes e utilitários
- Publicação e leitura por APIs oficiais de Bluesky, Mastodon, Telegram, Discord, Facebook Pages, Instagram profissional, Threads e X, com limites e confirmação.
- Publicação de vídeo por APIs oficiais de TikTok e YouTube exige OAuth, escopos e configuração/aprovação dos aplicativos; TikTok pode restringir apps não auditados à privacidade privada.
- Ferramentas de saúde com registros pessoais e lembretes; compras/listas e orçamento; desafios; aliado treinador de futebol.

## Segurança e limites
- Scanner heurístico de segredos e ClamAV opcional. Um resultado limpo não garante ausência de malware.
- Câmera identifica mudanças/movimento e pode alertar; não determina que alguém é ladrão.
- Controle remoto limita-se a dispositivos próprios/autorizados e ações com confirmação.
- Sandbox Bubblewrap é específica de Linux suportado; Termux/Android e outros sistemas têm limitações.
- Funções com API externa precisam de chaves válidas, permissões e cotas; CI aprovado não substitui teste no dispositivo e na conta real.
