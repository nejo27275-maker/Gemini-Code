# Clonagem de voz com consentimento — Gemini Code v0.56.0

O Gemini Code oferece a ferramenta voice_clone para gerar fala sintética usando uma gravação de referência local. O motor é Qwen3-TTS Base. Ele usa a gravação e sua transcrição para condicionar a voz gerada; o WAV final vem acompanhado de um arquivo .metadata.json que identifica a saída como áudio sintético.

## Regras de consentimento

A ferramenta só executa depois de uma confirmação interativa em cada geração. Essa confirmação é uma declaração do operador: o programa não autentica a identidade da pessoa nem verifica automaticamente documentos de autorização.

- Selecione 'minha_voz' quando a gravação contém sua própria voz.
- Selecione 'permissao_documentada' somente quando o titular da voz deu autorização explícita, informada e documentada para a clonagem e para o uso específico.
- Não clone voz sem autorização. Não use a ferramenta para se passar por alguém, fabricar declarações atribuídas a outra pessoa, enganar terceiros, cometer fraude ou contornar autenticação por voz.
- Rotinas agendadas não conseguem responder à confirmação e, portanto, não podem autorizar uma clonagem.
- A ferramenta não guarda embeddings nem perfis permanentes: a gravação de referência é processada em um temporário local e apagada após a geração.

## Requisitos

O caminho oficialmente documentado pelo projeto Qwen recomenda ambiente Python 3.12 isolado e o pacote qwen-tts. O Gemini Code também precisa de FFmpeg para padronizar a referência em WAV mono de 24 kHz.

Exemplo em Linux/macOS com Python 3.12:

    python3.12 -m venv "$HOME/.venvs/gemini-code-voice"
    source "$HOME/.venvs/gemini-code-voice/bin/activate"
    python -m pip install --upgrade pip
    python -m pip install -U qwen-tts soundfile

Configure o interpretador do ambiente virtual:

    export GEMINI_CODE_PYTHON="$HOME/.venvs/gemini-code-voice/bin/python"

O ambiente precisa ter PyTorch compatível com o hardware. GPU é recomendada; o script escolhe CUDA quando disponível e CPU como alternativa, que pode ser muito lenta e exigir bastante memória. O projeto não declara suporte validado a PyTorch/Qwen3-TTS dentro do Termux/Android. Não há download automático de pesos pelo instalador do Gemini Code; na primeira geração, o Qwen pode baixar o checkpoint oficial selecionado.

## Modelo e idiomas

Por padrão é usado Qwen/Qwen3-TTS-12Hz-0.6B-Base para reduzir o consumo. O modelo maior Qwen/Qwen3-TTS-12Hz-1.7B-Base pode ser escolhido quando houver memória suficiente. Os dois modelos Base oficiais oferecem a tarefa de clonagem de voz e listam português entre os dez idiomas suportados. Consulte o [repositório oficial Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) e a seção [Voice Clone](https://github.com/QwenLM/Qwen3-TTS#voice-clone) para detalhes do modelo e da API.

Idiomas: Portuguese, English, Spanish, French, German, Italian, Russian, Chinese, Japanese e Korean.

Para selecionar o modelo por ambiente:

    export GEMINI_CODE_VOICE_CLONE_MODEL="Qwen/Qwen3-TTS-12Hz-0.6B-Base"
    # ou:
    export GEMINI_CODE_VOICE_CLONE_MODEL="Qwen/Qwen3-TTS-12Hz-1.7B-Base"

## Preparar a gravação

Use uma gravação limpa, com apenas uma pessoa falando, sem música ou outras vozes. O sistema aceita áudio local WAV, MP3, M4A, FLAC, OGG, OPUS, AAC, WEBM ou MP4. FFmpeg converte apenas o primeiro canal de áudio para WAV mono de 24 kHz e limita a referência aos primeiros 30 segundos. O script exige de 3 a 30 segundos e a transcrição exata do trecho usado.

A gravação não é enviada a uma API remota. Os pesos do modelo podem ser baixados do repositório do modelo quando ainda não estiverem no cache local.

## Ativar e usar

Ative a ferramenta para o agente:

    gemini-code config ferramentas-extras voice_clone

Exemplo pelo CLI:

    gemini-code voice clone \
      --referencia minha-voz.m4a \
      --transcricao "Olá, esta é uma amostra da minha voz." \
      --texto "Esta é uma nova fala gerada com a minha voz autorizada." \
      --idioma Portuguese \
      --autorizacao minha_voz \
      --saida fala-gerada.wav

Ou peça no chat algo como: “Use minha gravação local voz.wav e gere o texto X; a transcrição exata da gravação é Y”. O agente pedirá confirmação antes de usar o áudio.

## Saída e privacidade

A geração produz fala-gerada.wav e fala-gerada.metadata.json. O JSON contém apenas a marcação de áudio sintético, nome do modelo, idioma, data e base de consentimento declarada; não guarda a transcrição nem o caminho do áudio original. Arquivos existentes nunca são sobrescritos. O WAV e o arquivo de metadados são registrados como artefatos locais do Gemini Code.

## Limites

A clonagem é geração zero-shot a partir de áudio de referência; não é treinamento de um modelo pessoal persistente. O resultado pode variar conforme qualidade, duração e ruído da gravação. A função precisa de recursos de memória/CPU/GPU do host. A aprovação dos testes automatizados não substitui a execução com um checkpoint real em um computador compatível.
