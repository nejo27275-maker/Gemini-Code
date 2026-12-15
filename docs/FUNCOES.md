# Catálogo de funções do Gemini Code

Resumo dos recursos identificados na versão 0.57.0. Recursos que dependem de APIs externas, binários ou permissões continuam condicionados à configuração local.

## Agente de programação
- Chat e execução de tarefas com Gemini; leitura, busca, criação e edição de arquivos.
- Edições com diff, edição atômica em vários arquivos, checagem de sintaxe e execução de testes/lint.
- Terminal com confirmações, timeout, processos em segundo plano e sandbox Bubblewrap quando suportada.
- Modo plano, modo até terminar, subagentes, tarefas TODO, workflows, skills e servidores MCP.
- Backups por arquivo, rewind por turno e snapshots Git para recuperar mudanças.

## IA, design e mídia
- Gemini Design para documentos, slides e imagens; criação, edição, descrição e melhoria de imagens. Desde a v0.94.0 a foto com IA usa o melhor Nano Banana que a chave tiver (até 8K e fundo transparente no Nano Banana 3), com o modelo, o tamanho e o preço mostrados antes, e `imagem aumentar` faz a mesma foto em mais resolução. Desde a v0.96.0 o padrão declarado é o Nano Banana 3 (a pergunta avisa quando vai outro), `config set-image-model` aceita apelidos (`nb3`, `pro`, `2.1`...) e o chat da versão web também cria imagens, perguntando antes.
- Vídeo com IA pelo Gemini Omni Flash (`gemini-omni-1.2-flash` desde a v0.94.0, de 3 a 15 s, de 360p a 4K, com som; o 1.1 entrou na v0.84.0, e o Veo 3.1 Preview foi desligado pelo Google em 22/10/2026) quando a conta tem acesso (plano pago); edição local via FFmpeg, cortes, formatos, cor, textos, fade, estabilização, redução de ruído, junção, capas, extração de áudio, slideshow e música de fundo a partir de arquivo.
- Transcrição local de áudio/vídeo e geração de legendas via Whisper.cpp, quando binário e modelo estão instalados.
- Fala sintética WAV via espeak-ng/espeak.
- Sem clonagem de voz (v0.84.0): as regras do projeto não deixam clonar a voz de alguém nem imitar uma pessoa.
- Modelos 3D por peças em GLB, OBJ/MTL e STL (v0.94.0: cápsula, caixa arredondada, perfil girado, contorno com espessura, materiais PBR, detalhe até "ultra" e uma prévia em PNG com 4 vistas que a IA confere). Sem UVs, texturas pintadas, rigging ou animação.
- Instrumental com IA pela Lyria 3.5 do Google (v0.94.0: a ação `instrumental` da ferramenta `musica` e `media music --ia`), só instrumental, perguntando antes com o preço; precisa do plano pago. A música sem IA (`media music`, o estúdio) é sintetizada no aparelho, com sala e limitador desde a v0.94.0.

## Desenvolvimento de jogos
- Ferramenta Godot headless: validar projeto, importar recursos, executar por frames e chamar runner de testes quando existe.
- Não é um editor visual Godot completo.

## Dispositivos, navegação e automação
- ADB para Android/TV pareados e autorizados; computador para mouse/teclado/tela quando o ambiente suporta.
- Pendrives USB: detectar unidades removíveis, listar arquivos, copiar arquivos em ambas as direções sem sobrescrever e ejetar quando o sistema oferece suporte. Cópias/ejeção pedem confirmação; não formata nem apaga discos. No Termux, depende das permissões e da montagem OTG do Android (ver docs/PENDRIVE_USB.md).
- Navegador Chromium com perfil temporário e controles de navegação.
- Gemini Cowork para encaminhar tarefas entre aparelhos na mesma rede local com token.
- Rotinas agendadas e notificações por Termux:API ou integração local disponível.
- Site local com chat, modo voz, anexos de foto/vídeo/áudio, aliados e controles de sessão. Desde a v0.99.0 o modo voz e o modo até terminar também rodam na versão web (no navegador), e há a página do bichinho companheiro (`gemini-code bichinho`): o Tuim, com os nomes que a pessoa escolhe, muda conforme o assunto, atende quando ela chama pelo nome, vai para outro aparelho por um código e nunca morre (ver docs/BICHINHO.md). O chat tem figurinhas e reações, desenhadas aqui mesmo.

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
