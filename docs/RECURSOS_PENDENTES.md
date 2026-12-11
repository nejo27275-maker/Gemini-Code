# Recursos de mídia, Godot e segurança

Esta atualização acrescenta ferramentas locais e verificáveis ao Gemini-Code.

## Áudio falado em arquivo

A ferramenta `audio` gera um arquivo WAV com `espeak-ng` ou `espeak` instalado no aparelho. Exemplo de pedido ao agente: "gere um WAV falando Olá mundo, em português". A voz é sintética e vem do mecanismo instalado. Não há clonagem de voz: as regras do projeto não deixam clonar a voz de alguém nem imitar uma pessoa (v0.84.0).

## Legendas automáticas

A ferramenta `video` aceita `acao: "legendar"` para gerar um arquivo SRT ou `legenda: "auto"` junto com `acao: "editar"`. Requer `whisper-cli` (whisper.cpp) e um modelo local já instalado, informado pela variável `GEMINI_CODE_WHISPER_MODEL`. O Gemini-Code não baixa um modelo pesado sem autorização. A transcrição deve ser revisada antes de publicar.

## Godot

Ligue a ferramenta sob demanda com `gemini-code config ferramentas-extras godot`. Ela valida `project.godot`, importa recursos e executa o projeto em modo headless. A ação `testar` executa `tests/run_tests.gd`, `tests/test_runner.gd` ou `test_runner.gd` quando existir; sem runner, limita-se à importação e análise de scripts e informa essa limitação. Requer Godot 4 no PATH ou `GODOT_BIN`. A execução pede confirmação porque executa scripts do projeto. Não é um editor visual Godot completo.

## Publicação direta de vídeos

A ação `video` com `acao: "publicar"` envia MP4 para TikTok ou YouTube usando as APIs oficiais. Configure localmente `GEMINI_CODE_TIKTOK_ACCESS_TOKEN` com escopo `video.publish` e/ou `GEMINI_CODE_YOUTUBE_ACCESS_TOKEN` com escopo `https://www.googleapis.com/auth/youtube.upload`. Os tokens nunca devem ser gravados no repositório. O upload exige confirmação em cada envio, usa privacidade `SELF_ONLY`/`private` por padrão e aceita no máximo 96 MB por vídeo neste módulo. TikTok consulta primeiro as opções de privacidade da conta. Aplicativos TikTok ainda não auditados podem ficar limitados a publicações privadas; o Gemini-Code não tenta contornar essa restrição. Vídeos gerados por IA podem ser marcados com `ia_gerado: true` para declarar conteúdo sintético. O resultado no TikTok é assíncrono e precisa ser verificado na conta.

## Antivírus

A ferramenta `security_scan` e o comando `gemini-code security scan [pasta]` combinam a busca de padrões de segredos já existente com ClamAV, quando `clamscan` está instalado. Sem ClamAV, o relatório informa que o antivírus não foi executado. Um resultado limpo é limitado às áreas e assinaturas verificadas e não garante ausência de malware.

## Limites mantidos intencionalmente

- Não há clonagem de voz: a do outro ramo (com Qwen3-TTS) ficou de fora na v0.84.0, porque as regras do projeto não deixam clonar a voz de alguém nem imitar uma pessoa. A fala continua só com a voz sintética do eSpeak (`audio`).
- A câmera pode detectar mudanças/movimento e alertar, mas não identifica alguém como ladrão.
- O ADB só controla aparelhos pareados e autorizados pelo proprietário.
- O terminal continua sujeito às proteções, confirmações e limitações da sandbox.
- O envio direto para TikTok e YouTube está implementado por APIs oficiais, mas exige tokens OAuth válidos, escopos autorizados e aplicativo aprovado/configurado. Clientes TikTok não auditados podem ficar restritos a posts privados. O módulo usa privacidade privada por padrão e não tenta contornar essas regras.
- Instagram já usa a API oficial para contas profissionais, sujeita às permissões e limitações da Meta.


## Modelos 3D (v0.55.0; refeita na v0.94.0)

A ferramenta nativa model3d cria arquivos 3D reais em GLB 2.0, OBJ com MTL e STL. O agente compõe cenas com cubos, esferas, cilindros, cones, toros, planos, cápsulas, caixas arredondadas, perfis girados (lathe), contornos com espessura (extrude) e malhas definidas por vértices/faces, com materiais PBR e uma prévia em PNG de 4 vistas; valida limites, nunca sobrescreve um arquivo e respeita as proteções de caminho. Não executa scripts gerados pelo modelo. A geração é procedural por primitivas/malhas, não é um modelo neural de escultura: não oferece automaticamente rigging, animação, UV unwrap, texturas pintadas, retopologia ou CAD paramétrico. Consulte docs/MODELOS_3D.md.
