# Gemini Câmera — a câmera do app do Android

A tela da câmera dentro do APK (`app/android`), em Java puro com a Camera2: não abre outro aplicativo, não usa o Termux:API e não tem nada de
rede. As fotos e os vídeos vão para a galeria do aparelho, na pasta **GeminiCode**. (Refeita na v0.115.0.)

## O que ela faz

- **Três modos:** **Foto**, **Vídeo** e **Vigiar** (avisa quando algo se mexe). O botão grande, no meio, faz o que o modo diz; na foto e no vídeo, as teclas de volume também.
- **Virar a câmera:** o botão com o desenho de uma câmera, ou **dois toques na imagem**. Passa da de trás para a da frente e, se houver, para cada câmera USB.
  Só aparece com mais de uma câmera.
- **A luz** do aparelho, quando a câmera em uso tem uma.
- **Depois da foto ou do vídeo:** a miniatura no canto, **Ver** (abre na galeria) e **Perguntar à IA**: abre o chat com a foto na bandeja e ideias do
  que pedir. Nada vai para a IA até você mandar, e o "voltar" traz a câmera de novo.
- **Vídeo:** MP4 (H.264, 1280 × 720), já em pé. O **som** começa desligado: a opção "Com som" pede a permissão do microfone.
- **Vigiar:** compara a imagem com a de antes, no próprio aparelho. Pode continuar **em segundo plano**, com a tela apagada: o Android mostra um aviso fixo
  enquanto a câmera estiver ligada, e cada movimento toca um alerta. Com o Termux, "Com IA" descreve o que mudou (mais abaixo).
- **Quando não dá,** a tela diz o motivo e o que fazer: a permissão negada, nenhuma câmera, outro app usando, a imagem que não chegou. Uma câmera USB que
  solta volta sozinha quando é ligada de novo.
- **A câmera só liga com o seu toque** e solta ao sair da tela. Não reconhece nem acompanha pessoas.

## Usar

1. Instale o app ([app/android/LEIA-ME.md](../app/android/LEIA-ME.md)) e abra **Gemini Câmera** pelo ícone ou pelo widget de botões.
2. Toque em **Ligar a câmera** e deixe o Android usar a câmera.
3. Escolha o modo e toque no botão grande.

Pelo terminal, `gemini-code camera foto` abre a mesma tela para uma foto só: o gemini-code copia a imagem para o projeto, e a cópia da galeria sai quando o Android deixa.

## O que foi testado, e o que não foi

- **Num Android 13 emulado,** com webcams USB de mentira: foto, vídeo com e sem som, virar o aparelho, virar de uma câmera para a outra e voltar (v0.116.0), vigiar com a
  tela aberta e em segundo plano, a câmera que solta e volta, a permissão negada, perguntar à IA e voltar.
- **Num celular de verdade, ainda não:** virar entre a da frente e a de trás não foi provado lá. O som do vídeo só foi conferido como uma faixa muda (o emulador não tem
  microfone), e a memória e o serviço de vídeo dele precisaram de um conserto nosso.
- Os testes do projeto (`tests/cameraAndroid.test.js`) conferem as contas (a imagem em pé, o tamanho, o movimento) e o que a tela promete.

## O que ela não faz

Várias câmeras ao mesmo tempo, zoom, ler placas ou reconhecer alguém. O alerta de movimento compara o brilho da imagem: uma luz que acende também conta.
As câmeras de rede (RTSP e ONVIF) são outra parte: [CAMERA_RUNTIME.md](CAMERA_RUNTIME.md).

O backlog completo com critérios de aceite está em [CAMERA_BACKLOG.md](CAMERA_BACKLOG.md).


## Detecção visual com IA (Gemini)

A ferramenta `camera` agora aceita `modo="detectar"`. Depois de consentimento explícito, captura uma imagem e envia ao modelo multimodal Gemini configurado. A resposta estruturada contém categorias genéricas, contagens, confiança e caixas delimitadoras normalizadas (0–1000). Categorias previstas incluem pessoa, veículo, carro, moto, bicicleta, ônibus, caminhão, animal, objeto e outro.

Exemplo de chamada do agente: `camera({ "modo": "detectar", "camera": 0, "guardar": false })`.

Isso é detecção visual por modelo multimodal, não um detector dedicado de tempo real: depende de chave, modelo com visão, internet e cota Gemini. Pode errar ou omitir objetos; confiança é estimativa do modelo e não precisão calibrada. A foto temporária é apagada ao terminar. O modo de detecção não reconhece identidade, não lê placas e não acompanha indivíduos entre quadros. O teste automatizado valida parser, caixas, contagens e fluxo com detector simulado; a chamada real à API e a precisão em cenas reais ainda precisam de avaliação.

### Teste manual da API de visão real

Com a chave Gemini já configurada e uma foto de teste no projeto:

```bash
npm run vision:test -- ./foto-teste.jpg
npm run vision:test -- ./foto-com-pessoa-e-carro.jpg pessoa,carro
```

O segundo formato verifica se as categorias esperadas aparecem no resultado. Use imagens próprias/autorizadas, com pessoas informadas quando apropriado. O comando não mostra nem imprime a chave. Ele consome uma chamada da API Gemini e pode usar a cota do modelo configurado; por isso não roda automaticamente no CI.

## v0.103.0 (app 0.89.0)

- **Segundo plano com IA (Android 10+):** ao ligar o monitoramento, "Com IA" (ao lado de "Só local") faz o serviço,
  a cada movimento (no máximo um por minuto), guardar uma foto pequena em `Pictures/GeminiCode/gemini-code-evento-<ms>.jpg`
  e pedir ao Termux (permissão "Executar comandos no Termux") `gemini-code camera evento-android <nome>`, com o nome
  como argumento e nunca dentro do texto do comando. O gemini-code copia, analisa com o modelo configurado, registra
  no histórico das câmeras (câmera "android") e notifica. O app apaga a foto em até 2 minutos e todas as pendentes ao parar.
  Precisa de `termux-setup-storage` no Termux para ler `Pictures`.
- **Foto em pé:** `JPEG_ORIENTATION` pelo sensor e pela rotação da tela (a frontal ao contrário).
- **Rotação:** a prévia é transformada (sem esticar) e o "sim" da sessão continua depois de girar a tela.
- **Apagar foto:** o pedido de apagar (do `gemini-code camera foto`) só apaga uma foto que o próprio app tirou a pedido do Termux.
- **Android 7 a 9:** a foto do `gemini-code camera foto` vai pelo Termux:API (o app guarda no espaço privado nessas versões).
- **Não testado em aparelho físico:** o código Java é compilado pelo CI (workflow "APK do Android"); prévia, rotação,
  serviço com IA e permissões precisam de teste no celular.
