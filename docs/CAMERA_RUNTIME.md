# Sistema de câmeras — Gemini Code

## Recursos ligados nesta branch

- Câmera Android nativa Camera2 para prévia, fotos e gravação de vídeo MP4/H.264 silencioso.
- Detecção estruturada por modelo multimodal configurado: Gemini na nuvem ou llama.cpp local com arquivo projetor `--mmproj`.
- Captura RTSP contínua por FFmpeg com análise padrão de 0,2 FPS por câmera, processamento serial, limite de tamanho do quadro e reconexão limitada com backoff exponencial.
- Descoberta ONVIF por WS-Discovery multicast e filtro de endpoints IPv4 privados.
- Cadastro e gerenciamento de até 8 fluxos por instância; o agente inicia com limite padrão de 2.
- Consentimento explícito ao iniciar uma câmera IP. A ferramenta não inicia câmeras ao cadastrá-las.
- Contagem de detecções dentro de polígonos configurados no cadastro.
- Contagem de cruzamentos de linhas nos dois sentidos, com associação geométrica temporária em memória; nenhuma trilha é persistida.
- Eventos com retenção configurável, limite de quantidade e exclusão do histórico.
- Notificações opcionais via `termux-notification` quando Termux:API está instalado.
- Notificações nativas Android para movimento local, ativadas manualmente na tela Camera2.
- Serviço Android em primeiro plano com tipo `camera`, iniciado por ação explícita enquanto a tela está visível; continua a detecção local de movimento ao sair da tela e mantém notificação persistente com ação de parar. O serviço não grava nem transmite quadros.
- Filtro FFmpeg para desfoque de região manual, sem OCR/leitura de placas.

## Uso pelo agente

Ligue o plugin **Câmera**. A ferramenta `camera_ip` aceita estas ações:

- `descobrir`: procurar dispositivos ONVIF na rede local.
- `perfis`: consultar perfis de mídia e URI RTSP usando o endpoint descoberto. Para ONVIF autenticado, informe `usuario_cofre` e `senha_cofre` com os nomes dos segredos previamente guardados no cofre; a consulta usa WS-Security UsernameToken PasswordDigest.
- `cadastrar`: cadastrar `id` e URL RTSP local, opcionalmente com polígonos `zonas` e linhas `linhas` para cruzamentos.
- `iniciar`: pede confirmação e inicia análise Gemini contínua.
- `parar`: encerra a captura.
- `listar`: mostra estado das fontes.
- `eventos`: consulta o histórico.
- `apagar_historico`: pede confirmação antes de apagar.

Exemplo de cadastro:

```json
{"acao":"cadastrar","id":"portao","url":"rtsp://192.168.1.50:554/stream1","zonas":[{"id":"entrada","poligono":[{"x":0,"y":0},{"x":500,"y":0},{"x":500,"y":1000},{"x":0,"y":1000}]}]}
```

Para usar a câmera Camera2 do Android e analisar a foto no agente: `gemini-code camera detectar`. Use `--offline` depois de configurar `llamaCppMmprojPath` com um projetor multimodal compatível; sem `--offline`, o modo automático usa a visão local se configurada e, caso contrário, a nuvem. O histórico do agente fica em `~/.gemini-code/camera-events.json`. A captura RTSP exige FFmpeg instalado. A detecção em nuvem exige modelo multimodal, internet e cota. Para análise offline, configure `llamaCppMmprojPath` no config ou `LLAMA_MMPROJ_PATH` no ambiente e use um modelo GGUF compatível com visão; o Gemini Code passa a enviar os quadros ao llama.cpp local. Cada câmera ativa pode gerar chamadas à API; o padrão de 0,2 FPS reduz o consumo, mas não o elimina.

## Limitações ainda abertas

- RTSP aceita apenas IPv4 privado e ainda não inicia fluxos autenticados. Não inserir usuário/senha na URL. As credenciais são protegidas pelo cofre, mas não são passadas ao FFmpeg enquanto não houver um transporte que não as exponha nos argumentos do processo.
- ONVIF aceita autenticação WS-Security UsernameToken PasswordDigest usando dois segredos nomeados no cofre (`usuario_cofre` e `senha_cofre`). As credenciais não são retornadas à IA nem incluídas nos resultados. Credenciais embutidas na URI RTSP recebida da câmera são removidas; a indicação `autenticacaoNecessaria` permanece para deixar claro que o fluxo RTSP ainda exige autenticação.
- Sem implementação de câmera IP via HTTPS genérico; apenas RTSP.
- O Gemini Code não baixa nem inclui um modelo de visão local. É necessário obter separadamente um GGUF multimodal e seu projetor compatível; o desempenho depende da RAM, do modelo e do dispositivo.
- O Android Camera2 grava vídeo local e pode emitir notificações nativas de movimento após ativação manual. O serviço `CameraMonitorService` mantém a detecção simples de movimento em segundo plano com notificação permanente; não faz análise semântica por IA. O comando `gemini-code camera detectar` usa a captura Camera2 e encaminha uma foto ao modelo configurado (Gemini na nuvem ou llama.cpp multimodal local). A análise semântica contínua dos quadros da Camera2 ainda não está conectada.
- A contagem por zona é por quadro e pode contar a mesma pessoa/objeto em quadros diferentes. O cruzamento de linha usa rastreamento geométrico temporário e pode falhar se a câmera perder quadros ou o objeto se deslocar demais entre análises.
- O desfoque de placa é somente por região manual. Não há detecção automática de placas e não há OCR.
- A reconexão RTSP é limitada a cinco tentativas por fluxo; depois disso o fluxo termina e precisa ser iniciado novamente.
- O histórico registra eventos e contagens, não grava o vídeo bruto. Alertas Termux dependem de Termux:API; os alertas de movimento da câmera nativa são notificações Android.
- Não foram comprovados testes com câmera RTSP física, câmera ONVIF real, modelo local, celular físico ou chamadas reais Gemini nesta branch.
