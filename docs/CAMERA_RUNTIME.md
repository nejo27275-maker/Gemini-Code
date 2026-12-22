# Sistema de câmeras — Gemini Code (v0.103.0)

Três partes que funcionam juntas e gravam no mesmo histórico (`~/.gemini-code/cameras/eventos.json`):

1. **Câmeras IP (RTSP/ONVIF)** — `src/cameras/`, o painel `gemini-code cameras`, o comando `gemini-code camera ip` e a
   ferramenta `camera_ip` do agente (plugin **Câmera**).
2. **Câmera do celular (Camera2)** — o app Android (`app/android`, veja `docs/CAMERA_ANDROID.md`).
3. **IA** — a detecção estruturada (`src/deteccaoVisual.js`, `src/imagem.js` `detectar`) pelo modelo multimodal
   configurado: Gemini na nuvem ou llama.cpp local com projetor `--mmproj`.

## Instalar

- No Termux: `pkg install ffmpeg termux-api` (FFmpeg captura o vídeo; Termux:API manda as notificações).
- No PC: FFmpeg no PATH. Node.js 22 ou mais novo.
- Visão offline (opcional): um GGUF multimodal e o projetor dele; `gemini-code config set llamaCppMmprojPath /caminho/mmproj.gguf`
  (ou `LLAMA_MMPROJ_PATH`). Sem isso, a análise usa a nuvem.

## Usar pelo painel

`gemini-code cameras` abre a página no navegador (só neste aparelho, com a chave da página):

- **Adicionar**: nome, IP privado da câmera, porta, caminho RTSP, usuário e senha. A senha vai direto para o cofre
  (`CAMERA_<ID>_USUARIO` e `CAMERA_<ID>_SENHA`, presos ao IP da câmera) e o campo esvazia; ela nunca volta à página.
- **Procurar na rede**: descoberta ONVIF; "Ver perfis" pergunta os caminhos de vídeo (WS-Security PasswordDigest, com
  o relógio da câmera) e preenche o formulário.
- **Testar**: pega UMA imagem e mostra; diz por que falhou (senha recusada, caminho errado, porta fechada, sem imagem).
- **Ligar**: pede o seu "sim" a cada vez, dizendo se as imagens vão à IA. Mostra a imagem atualizada a cada 2 s, o
  estado (ligada, reconectando, desconectada, falhou), o último erro e a última análise.
- **Análise**: "quando houver movimento" (padrão; a IA só vê o quadro depois de um movimento local), "a cada
  intervalo", "só movimento, sem IA" ou "só imagem". Intervalo mínimo, sensibilidade e modelo (automático, local, nuvem).
- **Alertas**: quais tipos notificam (movimento, pessoa, veículo, animal, objeto, cruzamento, zona, falha), mínimo de
  detecções e espera entre alertas. Todo evento vai para o histórico; o alerta é a notificação.
- **Eventos**: os últimos, por câmera, com a frase da IA; "Apagar histórico" confirma antes.

## Usar pelo terminal

```
gemini-code segredos guardar CAMERA_PORTAO_USUARIO --hosts 192.168.1.50
gemini-code segredos guardar CAMERA_PORTAO_SENHA --hosts 192.168.1.50
gemini-code camera ip adicionar --id portao --nome "Portão" --host 192.168.1.50 --caminho /stream1 \
  --usuario-cofre CAMERA_PORTAO_USUARIO --senha-cofre CAMERA_PORTAO_SENHA --modo movimento
gemini-code camera ip testar portao
gemini-code camera ip ligar portao        # até Ctrl+C, mostrando os eventos
gemini-code camera ip eventos portao
```

`gemini-code camera ip ajuda` lista tudo (descobrir, perfis, configurar, remover).

## Pelo agente

A ferramenta `camera_ip` (plugin Câmera) faz o mesmo: `descobrir`, `perfis`, `cadastrar`, `configurar`, `testar`,
`iniciar`, `parar`, `listar`, `analisar`, `eventos`, `remover`, `apagar_historico`. Credenciais só pelos NOMES dos
segredos do cofre. `iniciar`, `remover`, `apagar_historico` e cadastrar com segredos perguntam à pessoa e não rodam em
rotina.

## Como a senha chega à câmera sem aparecer

O FFmpeg nunca recebe a senha. Quando a câmera tem segredos, o gemini-code abre um **relé RTSP** em `127.0.0.1`
(`src/cameras/rtspAuth.js`) com um caminho aleatório desta execução; o FFmpeg lê `rtsp://127.0.0.1:PORTA/<ficha>/caminho`.
O relé conecta à câmera, responde ao desafio 401 com Digest (MD5 ou SHA-256; Basic só se a câmera aceitar apenas
isso), troca os endereços e repassa o vídeo intercalado. A senha fica só na memória do processo, lida do cofre. Não
vai em URL, argumento de processo, ambiente, arquivo, log nem mensagem de erro. O relé só aceita uma conexão local por
vez e recusa pedidos sem a ficha.

Um segredo só vai para uma câmera se estiver preso ao IP dela ou tiver nome de câmera (`CAMERA_…`/`CAM_…`): um
cadastro não consegue mandar a chave de uma API para outro aparelho da rede.

## Reconexão e câmeras desconectadas

- O FFmpeg que cai é reaberto até 5 vezes com espera crescente (1 s a 16 s).
- Um vigia derruba o FFmpeg se nenhum byte chegar por 20 s (ou 4 quadros), o que cobre câmera desligada e rede caída.
- Acabadas as tentativas rápidas, a câmera fica **desconectada** (evento `falha` e alerta) e o gemini-code tenta de
  novo em 30 s, 1 min, 2 min e depois a cada 5 min, enquanto o "sim" valer. Na volta, evento `reconexao`.
- Senha recusada não é tentada de novo: a câmera fica em **falhou** com o motivo.

## Privacidade

- Nada liga sozinho: o cadastro guardado começa parado em cada execução; ligar pede o "sim" a cada vez.
- Nada é gravado além dos eventos (tipo, quantidade, hora, zona/linha e a frase curta da IA). A última imagem fica só
  na memória enquanto a câmera está ligada e some ao parar.
- `~/.gemini-code/cameras` (cadastro e histórico) é protegida e secreta: as ferramentas de arquivo da IA não leem nem gravam ali.
- A IA não identifica pessoas, não lê placas e não rastreia indivíduos (instrução fixa e categorias genéricas). O
  rastreamento das linhas é geométrico, só na memória.
- Falhas da IA viram mensagens fixas (cota, sem chave, modelo sem imagem, sem rede, demorou): nada do texto do provedor.

## Limitações

- Só IPv4 privado (10/8, 172.16/12, 192.168/16, 169.254/16). Sem câmeras na internet.
- RTSPS confere o certificado: a câmera com certificado próprio (autoassinado) é recusada.
- ONVIF autentica por WS-Security; câmeras que só aceitam HTTP Digest no ONVIF não mostram os perfis (cadastre pelo IP e caminho).
- O FFmpeg decodifica o fluxo inteiro: no celular, prefira o substream (resolução menor) da câmera. Padrão de 2 câmeras ao mesmo tempo (`camerasMaxSimultaneas`, até 8).
- A visão local depende de um GGUF multimodal e do projetor; no modo automático, se o local falhar, a nuvem tenta uma vez.
- A contagem por zona é por análise (pode contar a mesma pessoa duas vezes).

## O que foi testado e o que depende de hardware

Testado automaticamente (CI e local): o relé com o FFmpeg de verdade lendo uma câmera RTSP de teste que exige Digest
(MD5 e SHA-256), senha errada, queda e volta da câmera, vigia, várias câmeras, modo movimento, falha da IA, o painel
pela API, o evento do app Android e o comando do terminal.

**Não testado nesta entrega:** câmera IP física, câmera ONVIF real, celular físico (Camera2, serviço em segundo plano,
rotação), chamadas reais ao Gemini com imagens e modelo local com projetor.
