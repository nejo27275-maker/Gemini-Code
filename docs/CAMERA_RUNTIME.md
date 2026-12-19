# Sistema de câmeras — Gemini Code

## Recursos ligados nesta branch

- Câmera Android nativa Camera2 para captura de foto (o gravador de vídeo nativo ainda não está ligado).
- Detecção estruturada por Gemini multimodal para fotos e para quadros JPEG recebidos pelo serviço RTSP.
- Captura RTSP contínua por FFmpeg com análise padrão de 0,2 FPS por câmera, processamento serial, limite de tamanho do quadro e reconexão limitada com backoff exponencial.
- Descoberta ONVIF por WS-Discovery multicast e filtro de endpoints IPv4 privados.
- Cadastro e gerenciamento de até 8 fluxos por instância; o agente inicia com limite padrão de 2.
- Consentimento explícito ao iniciar uma câmera IP. A ferramenta não inicia câmeras ao cadastrá-las.
- Contagem de detecções dentro de polígonos configurados no cadastro.
- Eventos com retenção configurável, limite de quantidade e exclusão do histórico.
- Notificações opcionais via `termux-notification` quando Termux:API está instalado.
- Filtro FFmpeg para desfoque de região manual, sem OCR/leitura de placas.

## Uso pelo agente

Ligue o plugin **Câmera**. A ferramenta `camera_ip` aceita estas ações:

- `descobrir`: procurar dispositivos ONVIF na rede local.
- `cadastrar`: cadastrar `id` e URL RTSP local, opcionalmente com polígonos `zonas`.
- `iniciar`: pede confirmação e inicia análise Gemini contínua.
- `parar`: encerra a captura.
- `listar`: mostra estado das fontes.
- `eventos`: consulta o histórico.
- `apagar_historico`: pede confirmação antes de apagar.

Exemplo de cadastro:

```json
{"acao":"cadastrar","id":"portao","url":"rtsp://192.168.1.50:554/stream1","zonas":[{"id":"entrada","poligono":[{"x":0,"y":0},{"x":500,"y":0},{"x":500,"y":1000},{"x":0,"y":1000}]}]}
```

O histórico do agente fica em `~/.gemini-code/camera-events.json`. A captura RTSP exige FFmpeg instalado. A detecção Gemini exige modelo multimodal selecionado, internet e cota disponível. Cada câmera ativa pode gerar chamadas à API; o padrão de 0,2 FPS reduz o consumo, mas não o elimina.

## Limitações ainda abertas

- RTSP aceita apenas IPv4 privado sem autenticação. Não inserir usuário/senha na URL; cofre de credenciais ainda não foi implementado.
- ONVIF faz descoberta de dispositivos, mas ainda não consulta perfis/media services nem obtém automaticamente a URI RTSP.
- Sem implementação de câmera IP via HTTPS genérico; apenas RTSP.
- A alternativa de detecção local/offline ainda não vem incluída. A API aceita injeção de detector local, mas o produto não fornece modelo local.
- O Android Camera2 implementa foto; gravação de vídeo nativa, execução em segundo plano e notificações nativas do APK ainda não estão conectadas.
- A contagem por zona é por quadro e pode contar a mesma pessoa/objeto em quadros diferentes; não é contagem única nem contagem de cruzamento de linha.
- O desfoque de placa é somente por região manual. Não há detecção automática de placas e não há OCR.
- A reconexão RTSP é limitada a cinco tentativas por fluxo; depois disso o fluxo termina e precisa ser iniciado novamente.
- O histórico registra eventos e contagens, não grava o vídeo bruto. Alertas Android dependem de Termux:API; no APK nativo não há notificação.
- Não foram comprovados testes com câmera RTSP física, câmera ONVIF real, modelo local, celular físico ou chamadas reais Gemini nesta branch.
