# Núcleo de câmeras — Gemini Code

Este módulo é a base executável para fontes RTSP locais. Ele não substitui a validação de hardware do APK.

## O que está implementado neste ramo

- `src/cameras/runtime.js`: cadastro de fontes RTSP em IPv4 privado, bloqueio de credenciais na URL, limite de streams, consentimento explícito, fila limitada de quadros, contagem por polígonos e histórico com retenção.
- `src/cameras/rtsp.js`: captura contínua por FFmpeg em TCP, extração de JPEG, limite de tamanho por quadro e processamento serial (não acumula chamadas de IA).
- `src/cameras/index.js`: composição do serviço RTSP com gerenciador e histórico.
- Filtro FFmpeg para desfocar uma região selecionada manualmente. Não executa OCR nem lê placas.
- Testes automatizados com processos simulados para o ciclo de vida, parser de quadros, limites e retenção.

## Uso como biblioteca

O chamador precisa fornecer um detector de quadros e um caminho privado para o histórico:

```js
const { criarSistemaCameras } = require('./src/cameras');

const cameras = criarSistemaCameras({
  arquivoHistorico: '/caminho/privado/camera-events.json',
  maxStreams: 2,
  retencaoDias: 7,
  aoQuadro: async ({ cameraId, frame }) => {
    // frame é um Buffer JPEG. Conecte aqui o detector Gemini ou um detector local.
    return { deteccoes: [], zonas: [] };
  },
});

cameras.cadastrar({ id: 'portao', url: 'rtsp://192.168.1.50:554/stream1' });
await cameras.iniciar('portao', { consentimento: true });
```

O exemplo não deve ser executado sem uma câmera RTSP autorizada na rede local. A captura usa FFmpeg instalado no sistema.

## Limitações conhecidas — não declarar pronto

- Esta etapa aceita apenas RTSP/RTSPS sem autenticação. URLs com usuário, senha, query ou fragmento são recusadas. O cofre seguro para credenciais ainda não foi integrado.
- O serviço é uma biblioteca Node.js; ainda não há comandos de agente/UI para cadastrar, iniciar, parar, listar ou consultar eventos.
- ONVIF WS-Discovery ainda não foi implementado.
- O callback `aoQuadro` ainda precisa ser conectado ao detector Gemini/local do produto. O módulo não faz inferência sozinho.
- Contagem por zona conta caixas dentro do polígono em cada quadro; não é contagem única de pessoas ao longo do tempo.
- O desfoque de região é manual. Detecção automática de regiões de placas e aplicação em exportação/gravação ainda precisam de integração.
- Notificações do Android, alertas anti-spam e painel de histórico ainda não estão ligados.
- A PR precisa de CI verde, teste com câmera RTSP real, teste físico Android e medições de recursos antes de ser considerada pronta.
