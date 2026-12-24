# Arquitetura do gemini-code

Visão geral de como as peças do projeto se encaixam. Para o que cada
comando faz do ponto de vista do usuário, veja o `README.md`; este
documento é sobre como o código por trás disso está organizado.

## Ponto de entrada

- **`bin/gemini-code.js`** — CLI: interpreta os argumentos (`chat`, `run`,
  `agent run`, `design`, `media`, `voice`, `cowork`, `skills`, `config`,
  etc.) e chama as funções correspondentes no resto do projeto.

## Núcleo do agente

- **`src/agent.js`** — o loop agentivo em si: monta a instrução de sistema
  (incluindo as skills disponíveis), manda a conversa pro Gemini junto com
  a lista de ferramentas (`src/tools`), executa qualquer `tool_call` que o
  modelo pedir e repete até a resposta ser só texto. Também poda o
  histórico de conversas longas (`podarHistorico`) para não estourar o
  contexto do modelo.
- **`src/provider.js`** — roteador que o agente chama no lugar de falar com
  um modelo direto: por padrão usa `llama.cpp` (`src/providers/llamacpp.js`)
  para inferência GGUF local sem Ollama; também suporta Gemini, `hybrid`,
  compatibilidade opcional com Ollama e `code-ia` como modo limitado. Aceita
  `modelName` explícito (`@local`, `@cloud`, `llamacpp:X`, `ollama:X`) e, no
  modo híbrido, troca de lado em falhas recuperáveis (só se nada foi impresso).
  Os dois provedores devolvem o mesmo objeto (`text()`, `functionCalls()`,
  `rawParts()`), e o histórico é sempre guardado no formato Gemini — o
  provedor local converte na hora de enviar.
- **`src/gemini.js`** — cliente HTTP puro para a API do Gemini
  (`chatWithTools`).
- **`src/providers/llamacpp.js`** — cliente local compatível com a API OpenAI
  (`/v1/chat/completions`) do `llama-server`, sem Ollama.
- **`src/providers/ollama.js`** — cliente opcional de compatibilidade com Ollama
  (`/api/chat`, streaming NDJSON) para instalações antigas.
- **`src/navegador.js`** — navegador do agente (v0.44.0): Chrome/Chromium/Edge sem
  janela, comandado pelo protocolo DevTools por um pipe (sem porta aberta), perfil
  temporário e todo o tráfego por um proxy que confere o endereço na hora de conectar.
  A ferramenta que o modelo usa é `src/tools/browserTools.js` (`browser`).
- **`src/sandbox.js`** — sandbox do `run_shell` (v0.45.0, Linux): monta a chamada do
  bubblewrap (disco só leitura menos o projeto, `.git` só leitura, segredos e credenciais
  invisíveis, sem rede, `/tmp` descartável) e o filtro seccomp (BPF montado em JS) que nega
  socket `AF_UNIX`, io_uring e o chaveiro do kernel. `src/tools/shellTools.js` decide quando
  usar: o que roda sem uma pessoa aprovar na hora vai para a sandbox. Guia: `docs/SANDBOX.md`.
- **v0.46.0** — `src/saude.js` + `src/saudeCommands.js` (assistente de saúde: diário, faixas de
  referência, triagem de emergência por regras, remédios com lembrete, página para a consulta; guia
  `docs/SAUDE.md`), `src/compras.js` + `src/comprasCommands.js` (lista do mês e a ponte para o iFood),
  `src/imagem.js` (gerar/editar/melhorar/descrever e, desde a v0.94.0, aumentar; ImageMagick ou Gemini), `src/video.js` (ffmpeg; o vídeo com IA era o Veo e, desde a v0.84.0, é o Gemini Omni Flash, o 1.2 desde a v0.94.0),
  `src/camera.js` (Termux:API/webcam e vigia), `src/tvOtimizar.js` (diagnóstico e otimização da TV),
  `src/criador.js` (site/app PWA e o servidor local), `src/schemaGemini.js` (v0.45.1) e `src/abrir.js`
  (abrir arquivo/link e copiar). Ferramentas novas: `imagem` (sempre) e, sob demanda, `saude_*`,
  `camera`, `video` e `compras` (só quando a lista de ferramentas de um aliado as cita).
- **v0.47.0** — `src/redes.js` + `src/redesCommands.js` (redes sociais pelas APIs oficiais: contas em
  `~/.gemini-code/redes/`, plano → publicação em paralelo, menções, links de compartilhar; guia
  `docs/REDES_SOCIAIS.md`), `src/computador.js` (mouse, teclado, print e janelas por sistema; comandos montados
  por uma função pura), `src/desafios.js` + `src/desafiosCommands.js` (desafios com lembrete que se encerra),
  `src/datas.js` (data digitada por uma pessoa, sem adivinhar). Ferramentas sob demanda novas: `redes`,
  `computador`, `desafio`; o `adb` ganhou `ui`/`tocar`/`deslizar`/`segurar` e o `browser`, `selecionar`/`esperar`,
  janela visível e o aviso de verificação humana. Guia de controle: `docs/CONTROLE.md`.
- **v0.48.0** — `src/site/servidor.js` + `src/site/publico/` (modo site: servidor local com chave por execução,
  Host/Origin conferidos e CSP fechada; a página com a esfera animada em canvas, reconhecimento e síntese de voz do
  navegador e a conversa em eventos NDJSON; as confirmações das ferramentas chegam à página pelo
  `definirPerguntador` de `src/ui/prompt.js`). Guia: `docs/MODO_SITE.md`.
- **v0.48.1** — "Parar" de verdade: `runOnce({ signal })` (src/agent.js) para no próximo ponto seguro (não chama o
  modelo de novo, não roda a próxima ferramenta — que recebe a resposta "não rodou" — e não espera a resposta que
  está chegando); os provedores repassam o signal ao `fetch` e, depois dele, não repetem, não trocam de lado nem
  ligam o llama.cpp. O modo site usa por `/api/parar` (botão/Esc) e quando a página fecha no meio.
- **v0.49.0** — versão chat do modo site: `src/site/publico/chat.{html,js,css}` (conversa comum, por texto) e
  `src/site/publico/comum.js` (chave, API, eventos e o Markdown seguro, usado pelas duas páginas: análise pura em blocos
  e montagem elemento por elemento, sem HTML). `/api/historico` (`paraExibicao` em `src/site/servidor.js`) devolve a
  conversa para a página ao recarregar; `gemini-code site --chat`.
- **v0.49.1** — `src/emAndamento.js`: os comandos de terminal em primeiro plano (`run_shell`, `run_checks`, direto ou na
  sandbox) ficam registrados. O Ctrl+C e o "Parar" os interrompem como um terminal (SIGINT na árvore, SIGKILL em 2 s)
  e, ao sair, nenhum fica órfão. No chat do terminal, um ouvinte de `SIGINT` na readline compartilhada para a resposta
  (`runOnce({ signal })`) e cancela a confirmação aberta (`cancelarPerguntas` em `src/ui/prompt.js`).
- **v0.49.2** — `pastaDoUsuario()` (src/config.js): a pasta do usuário é sempre um caminho absoluto. Com `HOME` vazio, a
  config ia para a pasta atual e a sandbox escondia as credenciais erradas. Também usada no `localServer.js` e nos
  padrões da sandbox. No chat: Ctrl+C com texto só apaga a linha, e Ctrl+D sai pelo `encerrarComLimpeza`.
- **v0.49.3** — o resto do código também usa `pastaDoUsuario()`: `config add-pasta-gravavel`, `foraDaAreaDeTrabalho`
  (src/tools/protectedPaths.js), os checkpoints, o `computador`, o navegador, o `doctor` e o `sandbox status`. Não há
  mais `os.homedir()` fora de src/config.js.
- **v0.50.0** — editar como um profissional:
  - **Código:**
    - `src/tools/edicao.js` é o motor do `edit_file`/`edit_files`, que agora usam o mesmo núcleo
      (`multiEditTools.editar`). Ele mantém o fim de linha, tolera espaços no fim das linhas, sugere o trecho mais
      parecido e gera o diff com números de linha.
    - `src/tools/leituras.js` guarda o que o agente leu ou gravou: o `write_file` não sobrescreve o que não leu nem o
      que mudou depois.
    - `src/tools/sintaxe.js` confere a sintaxe depois da edição: só analisa, pela entrada padrão, com `python3`/`bash`
      achados por `acharProgramaConfiavel` (src/sandbox.js).
  - **Vídeo:** `src/videoEdicao.js` (ffmpeg) monta a receita num filtro só (`montarEdicao`) e tem `juntar`, `capa`,
    `extrairAudio` e `info`.
  - **Foto:** `src/imagemEdicao.js` (ImageMagick) faz o "ajustar", com o texto escapado por `textoMagick`.
- **v0.50.1** — o vídeo HDR (HLG/PQ) é convertido para SDR BT.709 (`cadeiaSdr`, `zscale` + `tonemap`) no editar,
  no juntar e na capa; a prévia do `/passo` (`src/stepApproval.js`) mostra o diff de verdade, sem nunca ler um segredo.
- **v0.51.0** — foto e vídeo pelo modo site, e cores e volume certos:
  - **Envio:** `src/site/servidor.js` ganhou `/api/enviar`, que recebe o arquivo cru (tipos da lista, conferidos pelos
    primeiros bytes) em `midia-recebida/` (`salvarCorpo`, `publicar`, `nomeDoEnvio`).
  - **Prévias:** `/api/midia` serve só o que o servidor registrou (`registrarMidia`). O evento `midia` vem de
    `src/midiaGerada.js`: as ferramentas `imagem`, `video` e `camera` avisam o arquivo que criaram.
  - **Páginas:** `comum.js` faz o envio com progresso (`enviarArquivo`) e o cartão de mídia (`cartaoMidia`); o chat
    tem a bandeja de envio e as prévias.
  - **Ferramenta de vídeo:** `src/tools/index.js` ganhou `ligarNaSessao` (só o `video`).
  - **Cor da foto:** `src/perfilCor.js` monta perfis ICC v4. O `imagem ajustar` e o slideshow convertem foto Display P3
    para sRGB.
  - **Vídeo:** `video melhorar` converte o HDR, e `afinarVolume` (src/videoEdicao.js) mede o volume e corrige em duas
    passadas.
- **v0.52.0** — o site só com a chave do Gemini, criar imagem, o modo até terminar e o treinador de futebol:
  - **Chave pela página:** `src/site/servidor.js` ganhou `/api/chave` (`chavesPadrao`: `estado`, `validar` pela lista de
    modelos do Google, `salvar`). O `/api/historico` diz se falta a chave (`precisa`).
    - **Na página:** `comum.js` monta o cartão (`cartaoChave`).
    - **O modelo:** `modeloDoSite` manda as conversas do site para `@cloud` quando há chave (o híbrido iria para o
      modelo local).
  - **Criar imagem:** `imagem.gerar` aceita o formato da rede (`proporcao` → `imageConfig.aspectRatio` em
    `gemini.generateImage`), e o erro `limit: 0` da imagem fala do modelo de imagem (`config set-image-model`).
  - **Modo até terminar:** `runOnce({ ateTerminar })` em `src/agent.js` (marcas de fim, `CONTINUAR_ATE_TERMINAR`,
    tetos, `filtrarMarcas` no streaming).
    - **Terminal:** `/ate-terminar`, `run --ate-terminar` e `config set-ate-terminar`.
    - **Site:** o botão, a página que volta no meio (`andamento`) e as perguntas que esperam até 30 minutos.
  - **Futebol:** `src/futebol.js` (biblioteca, treino, semana, carga, prancheta), a ferramenta sob demanda
    `src/tools/futebolTools.js`, o comando `src/futebolCommands.js` e o preset `futebol` dos aliados.
- **v0.53.0** — um site só:
  - **Servidor:** `criarServidorSite` ganhou a opção `aliados` (`listar`, `abrir`) e a rota `/api/aliado`. O
    `/api/historico` lista os aliados. O comando `site` liga a lista à pasta de aliados do usuário.
  - **Chat (`chat.js`):** o microfone dita (reconhecimento do navegador), cada resposta tem "Ouvir", o seletor de aliado
    fica no topo, e "Modo voz" leva à esfera com a mesma conversa.
  - **Voz compartilhada:** a fala está em `comum.js` (`paraFala`, `frases`, `falar`, `pararFala`); a página de voz
    (`app.js`) usa o mesmo texto para a fala.
  - **Abertura:** `gemini-code site --abrir` abre o chat completo, e `--voz` abre direto na esfera.
- **v0.53.2** — o microfone de verdade:
  - **Páginas:** `comum.js` `pedirMicrofone` faz o pedido padrão (`getUserMedia`) antes do reconhecimento e solta o
    microfone na hora. `codigoDoErroDeMicrofone` traduz o motivo (o site, o Android, o pedido fechado), e
    `mensagemDeErroDeVoz` dá o caminho de cada um, inclusive o do Chrome inteiro e o do reconhecedor do Android.
  - **Termux:** quando o navegador recusa, `ouvinteDoAparelho` chama `/api/ouvir`. No servidor, `ouvirPadrao` acha o
    `termux-speech-to-text` com `acharProgramaConfiavel` e `ouvirCom` roda-o com prazo, cancelamento e morte dos
    descendentes. `lerSaidaDoTermux` fica com o último parcial e reconhece o pedido de permissão do Termux:API.
  - **Proxy do navegador:** `criarProxy` cancela o pedido de saída quando a página desiste dele.
- **v0.53.3** — `src/bibliotecaQuebrada.js` (`dicaDeBiblioteca`): o ffmpeg ou o ImageMagick que nem abre por falta de
  uma biblioteca (o linker do Android, do Linux ou do macOS) ganha o conserto na mensagem (`pkg upgrade` no Termux).
  Vale em `video.rodar`, `imagem.rodar` e `videoEdicao.info`. A prancheta do treinador entrega o SVG com o motivo
  quando o PNG falha.
- **v0.54.0** — instalar, atualizar e conferir o aparelho:
  - **`src/atualizar.js`:** o comando `atualizar`. Busca só o ramo pedido (funciona num clone raso de um ramo só),
    avança com `merge --ff-only`, troca de ramo com `--ramo` e só descarta com `--forcar` depois da confirmação. O git
    roda sem hooks.
  - **`src/diagnosticoMidia.js`:** roda o ffmpeg e o ImageMagick com `-version` e o Termux:API com um comando sem
    permissão, tudo com prazo. Alimenta o `doctor` (campo `midia`), o aviso do `site` ao abrir e o `install.sh`.
  - **`install.sh`:** `pkg upgrade` antes de instalar, nenhum comando lê o teclado, e o comando aponta para a pasta.
- **v0.55.0** — telefone e video game:
  - **`src/telefone.js`** e **`src/tools/telefoneTools.js`:** os números (`lerNumero`), os links (`wa.me`, `tel:`,
    `sms:`, `mailto:`), a agenda pelo Termux:API e o modo direto (ligação e SMS). O comando é
    `src/telefoneCommands.js`.
  - **`src/jogo.js`** e **`src/tools/jogoTools.js`:** os comandos de rede do RetroArch (UDP), os botões de controle
    pelo adb e o Wake-on-LAN. O comando, com o cadastro dos endereços, é `src/jogoCommands.js`.
  - **`src/abrirNaPagina.js`:** as ferramentas pedem um botão de "abrir o app" e o modo site o mostra (evento
    `abrir`). No Android 10+, o Termux em segundo plano não pode abrir outro app: quem abre é o toque da pessoa.
  - **`src/termuxApi.js`:** acha e roda os comandos do Termux:API (programa confiável, prazo, pedido de permissão).
  - **`src/processoComPrazo.js`:** roda um programa com prazo e encerra o que ele abriu (usado também pelo
    diagnóstico de mídia).
  - **Presets de aliado:** `telefone`, `jogo`, e os dois entram no `central`.
- **v0.56.0** — holograma de pirâmide:
  - **`src/holograma.js`:** as quatro vistas (`grade`, `pontoNaVista`), a moldura em PNG (`moldura`, `pngCinzaAlfa`),
    a foto pelo ImageMagick (`argsFoto`), o vídeo e a foto que gira pelo ffmpeg (`filtroVideo`), e a pirâmide
    (`medidasDaPiramide`, `svgDoMolde`, `molde`). O comando é `src/hologramaCommands.js`.
  - **Ferramentas:** a ação `holograma` em `imagem` (foto; `molde_holograma` dá as medidas) e em `video`.
  - **Site:** o modo holograma da página de voz (`app.js`) desenha a esfera uma vez e a copia nas quatro vistas de
    `VISTAS_HOLOGRAMA` (`comum.js`), com a tela acesa e em tela cheia.
- **v0.57.0** — engenharia reversa só de leitura (`src/reversa/`):
  - **`arquivo.js`:** abrir com as travas (segredos, `/proc`, arquivo comum), as leituras sempre dentro do arquivo,
    o tipo pela assinatura, SHA-256/MD5/entropia, os textos (como o `strings`), hexdump, comparar, mapa de entropia,
    busca de bytes e arquivos embutidos.
  - **`elf.js`, `pe.js`:** os programas do Linux/Android e do Windows (cabeçalho, seções, o que importam e exportam,
    proteções, sinais).
  - **`zip.js`, `android.js`, `jar.js`:** o ZIP (lista, uma entrada para a memória com teto e CRC, o bloco de
    assinatura do APK), o manifesto binário e o DEX do Android, e o JAR (mods de Minecraft) e documentos do Office.
  - **`index.js`:** as ações em texto (`resumo`, `textos`, `simbolos`, `manifesto`, `codigo`, `embutidos`...), o
    `dentro` (um arquivo de dentro do ZIP) e o `desmontar` pelo `objdump`.
  - **`src/tools/reversaTools.js`** (sob demanda) e **`src/reversaCommands.js`** (`gemini-code reversa`, aliado
    "analista"). `src/crc32.js` é o CRC-32 do ZIP e do PNG.
- **v0.58.0** — a proteção do celular (`src/protecao/`):
  - **`comum.js`:** os níveis e a nota, os leitores das saídas do Android, `conectarAparelho` (o adb do próprio
    celular) e `lerScript` (scripts FIXOS com seções `@@`), `textoDeFora` (texto de terceiros limpo) e `textoDaAcao`
    (para as regras de permissão).
  - **`aparelho.js`:** getprop, settings, `dumpsys lock_settings` e o `su`, avaliados (atualização, bootloader, root,
    bloqueio, criptografia, depuração, Play Protect).
  - **`apps.js`:** os poderes de cada app (sobreposição, acessibilidade, administrador, notificações, teclado, SMS,
    VPN, instalar, gravar a tela), a origem e o ícone; `avaliarApp`, `planoNeutralizar` (a ordem que funciona contra
    um golpe que se defende), `desinstalar`, `abrirAdministradores` e `analisarApk` (pela `src/reversa`).
  - **`dns.js`:** o DNS privado (perfis AdGuard, Cloudflare, CleanBrowsing, Quad9), com o teste da porta 853, a
    validação do Android, o nome resolvido no aparelho e a volta automática.
  - **`rede.js`:** `cmd wifi`, `ip route/neigh/addr` ou o Termux:API; o portal (`generate_204`), a interceptação de
    TLS e o ARP.
  - **`golpes.js`** (link e mensagem), **`senha.js`** (força, HIBP por k-anonimato, gerar), **`index.js`** (o relatório,
    neutralizar/remover/reativar, os confiáveis em `protecao.json`, a vigilância) e **`guardiao.js`** (o aliado).
  - **`src/tools/protecaoTools.js`** (sob demanda) e **`src/protecaoCommands.js`** (`gemini-code protecao`).
- **v0.59.0** — o criador de design, o app no celular e a economia de crédito:
  - **`src/site/publico/design-nucleo.js`** (UMD: navegador e Node): a cena, o validador de tudo o que vem de fora, a
    geometria (caixas, toque, encaixe, alinhar, distribuir, redimensionar girado), os traços (lápis, pincel com
    pressão, marca-texto, caneta de curvas), o histórico e as exportações (`paraSVG`, `paraHTML`, `resumoParaIA`).
  - **`src/site/publico/design.{html,css,js}`**: o editor (ferramentas pelo ponteiro, painel de propriedades e
    camadas, fontes enviadas por `FontFace`, salvar com versão, exportar, a IA). No modo "sozinho" (o app do iPhone)
    salva no IndexedDB e fala direto com o Gemini.
  - **`src/design/arquivos.js`** (os designs em `designs/`: nomes, link recusado, gravação atômica com `.bak`,
    versão por hash) e **`src/design/eventos.js`** (a ferramenta avisa o site).
  - **`src/tools/criadorTools.js`**: a ferramenta `design` (sob demanda; ligável pelo site).
  - **`src/site/servidor.js`**: as rotas `/design`, `/manifest.webmanifest`, `/sw.js`, os ícones e `/api/design/*`;
    a conversa com `design` (a imagem do quadro na memória e o estado em texto) e o evento `design`.
  - **`src/site/icones.js`** + **`src/png.js`**: os ícones desenhados em código (a esfera) e o PNG/leitor de imagens.
  - **`src/siteComando.js`**: abrir o site (do `site`, do `design` e dos atalhos) e o registro do site aberto.
  - **`src/designCommands.js`** (`gemini-code design`: lista, exportar, app sozinho, aliado "designer") e
    **`src/appCommands.js`** (`gemini-code app`: atalho do Termux:Widget, `android preparar`, iPhone).
  - **`app/android/`**: o lançador nativo (Java, RUN_COMMAND do Termux), os ícones gerados, `construir.sh` (SDK sem
    Gradle) e `.github/workflows/apk.yml`.
  - **`src/economia.js`**: o pensamento por modo (`thinkingLevel`/`thinkingBudget`) e a memória das leituras
    repetidas; `src/usage.js` conta o cache e o pensamento; `src/gemini.js` e `src/agent.js` usam os dois.
- **v0.60.0** — o antivírus (`src/antivirus/`):
  - **`comum.js`** (níveis, o EICAR em base64, os textos honestos), **`motores.js`** (EICAR, ClamAV com `--file-list`,
    Team Cymru por DNS, VirusTotal com a chave da pessoa), **`heuristica.js`** (disfarce, APK, scripts, Office, PDF,
    ZIP, HTML/SVG, programas), **`quarentena.js`** (isolar, listar, restaurar, apagar; cópia conferida entre discos)
    e **`index.js`** (`examinar`, `varrer`, `pastaDownloads`, `linhasDoRelatorio`, `vigiar`).
  - **`src/tools/antivirusTools.js`** (sob demanda) e **`src/antivirusCommands.js`** (`gemini-code antivirus`).
- **v0.61.0** — o xadrez:
  - **`src/site/publico/xadrez-motor.js`** (UMD: página, Web Worker e Node): as regras (lances como inteiros, fazer e
    desfazer, Zobrist), FEN, SAN em português e em inglês, UCI, PGN, a busca (alfa-beta, quiescência, tabela de
    transposição, matadores), os níveis da máquina, o professor (`explicar`, `avaliarLance`, `dica`, `analisar`), as
    aberturas, as armadilhas, as lições, os problemas e `responder` (o pedido de cálculo, igual nos três lugares).
  - **`src/site/publico/xadrez.{html,css,js}`**: a página (tocar e arrastar, promoção, setas em SVG, o professor, a
    revisão, problemas e lições, PGN/FEN, a IA com o evento `xadrez`), com dois Web Workers (a máquina e o professor).
  - **`src/xadrez/calcular.js`** (a busca num worker_thread com prazo; o "Parar" corta) e **`src/xadrez/eventos.js`**
    (a ferramenta mostra no tabuleiro da página).
  - **`src/tools/xadrezTools.js`**: a ferramenta `xadrez` (sob demanda; ligável pelo site).
  - **`src/site/servidor.js`**: as rotas do xadrez e `contextoDoXadrez` (a partida refeita pelo motor).
  - **`src/xadrezCommands.js`**: `gemini-code xadrez` (jogar no terminal com o tabuleiro colorido, analisar,
    problemas, lições, o aliado "xadrez").
- **v0.62.0** — a Bíblia (`src/biblia/`):
  - **`livros.js`** (os 73 livros na ordem católica, `lerReferencia` em português, `formatarReferencia`, o versículo
    do dia e os planos por capítulos), **`formatos.js`** (USFM e VPL: só o texto dos versículos), **`textos.js`** (as
    traduções instaladas: importar, ler, vizinho, buscar, baixar a Bíblia Livre), **`pessoal.js`** (o plano e os
    favoritos, em `BIBLIA_PESSOAL_DIR`) e **`index.js`**.
  - **`src/tools/bibliaTools.js`**: `biblia` (o texto; ligável pelo site) e `biblia_plano` (pessoal).
  - **`src/site/publico/biblia.{html,css,js}`** e as rotas `/api/biblia/*` em `src/site/servidor.js`
    (`contextoDaBiblia` para a IA).
  - **`src/bibliaCommands.js`** (`gemini-code biblia`: ler, dia, buscar, baixar, importar, plano, favoritos,
    lembrete, aliado).
- **v0.63.0** — as automações por nós (`src/automacoes/`):
  - **`nos.js`** (os tipos de nó: os campos, `validar` e `executar`; `preencher` para `{{no.campo}}`, `comparar`
    para o "Se"), **`fluxos.js`** (o gatilho e a rotina dele, `validarFluxo` com ligações e laços, os modelos, e o
    armazenamento em `AUTOMACOES_DIR`: salvar com versão, ativar como rotina `fluxo`, histórico), **`motor.js`**
    (roda nó a nó como uma rotina: `suspenderPerguntas`, `acompanharTarefa`, `MAX_PASSOS`; o `httpPadrao` pelo
    `src/redeSegura.js`) e **`eventos.js`** (a proposta da IA até a página).
  - **`src/routineRunner.js`**: a ação `fluxo` (`executeFluxo`).
  - **`src/tools/automacaoTools.js`**: a ferramenta `automacao` (só propõe; sob demanda; ligável pelo site).
  - **`src/site/publico/automacoes.{html,css,js}`** (o editor de nós) e as rotas `/api/automacoes/*` em
    `src/site/servidor.js` (`contextoDaAutomacao` para a IA, `servicoDeRotinasPadrao` para o aviso).
  - **`src/automacoesCommands.js`** (`gemini-code automacao`: listar, modelos, criar, rodar, ativar, pausar,
    remover, histórico, importar, exportar).
- **v0.65.0** — **`src/conversas.js`** (as conversas do site guardadas em `CONVERSAS_DIR`: lista, busca, título,
  renomear, fixar, apagar, o corte do começo e o índice refeito), **`src/plugins.js`** (o catálogo das ferramentas
  extras, ligar no chat comum, os conectores sem segredo e as skills), `src/conversasCommands.js`,
  `src/pluginsCommands.js`, a lista do lado na página do chat e a página `/plugins`.
- **v0.66.0** — o modo treino:
  - **`src/site/publico/treino-nucleo.js`:** a sessão por tempo e a de academia, a validação, a linha do tempo, os
    passos da academia, a PSE e o resumo para a IA (o mesmo na página e no servidor);
  - **`src/academia.js`:** a biblioteca de exercícios, o montador e a carga sugerida;
  - **`src/treino/`:** o registro em `TREINOS_DIR` com as séries, a carga das semanas, o histórico de cada exercício e
    o treino do futebol no ao vivo; o evento `treino` em `eventos.js`;
  - **`src/tools/academiaTools.js`**, `src/treinoCommands.js` e a página `/treino` (academia, futebol, por tempo).
- **v0.64.0** — **`src/servicoRotinas.js`**: o serviço de rotinas um só por vez (a trava com o pid e a linha de
  comando), o `termux-wake-lock`, ligar em segundo plano (o botão da página), parar e o script do Termux:Boot. As
  automações ganham o JSON das APIs (`{{no.json.caminho}}`) e os modelos da previsão do tempo (Open-Meteo).
- **v0.94.0** — a qualidade da mídia:
  - **`src/modelosDeMidia.js`:** a tabela única dos modelos de mídia do Google (as fotos do Nano Banana, o vídeo Omni
    1.2 e a música Lyria), com o que cada um aceita (tamanhos, proporções compridas, fundo transparente, níveis de
    pensamento, ampliar) e o preço no plano pago. `planoDaImagem`, `planoDoVideo` e `planoDaMusica` trocam o que o
    modelo não aceita pelo mais perto, com aviso; os `resumo*` dão o modelo, o tamanho e o preço para a pergunta;
  - **`src/musica/lyria.js`:** o instrumental com IA (Lyria 3.5 ou Lyria 3 Clip), só instrumental, a chave só no
    cabeçalho, o áudio conferido pelos bytes e gravado num arquivo novo em `musicas/`;
  - **`src/model3dTrabalho.js`** e **`src/model3dPrevia.js`:** o worker com prazo que monta a cena 3D e desenha a
    prévia (z-buffer no aparelho, quatro vistas); `src/model3d.js` ganhou formas, materiais e níveis de detalhe;
  - a mixagem do sintetizador local (a sala e o limitador) em `src/site/publico/musica-nucleo.js`.
- **`src/routineRunner.js`** — executor das rotinas: `http-check` e, desde a v0.44.0,
  `agente` (o agente roda sozinho; `src/ui/prompt.js` responde "não" a toda confirmação); também `adb`, `lembrete`,
  `rede` e, desde a v0.63.0, `fluxo` (uma automação por nós).
- Os provedores `llamacpp`, `ollama` e `openai` pedem **sempre** em streaming; o
  `onText` só decide se os pedaços aparecem enquanto chegam. Assim o tempo limite de
  cada um vale para inatividade, e não para a resposta inteira, também no `run`, no
  cowork, nos subagentes e nos workflows (v0.43.4).
- **`src/knowledge.js`** — conhecimento fixo (`~/.gemini-code/knowledge`,
  `GEMINI.md`/`AGENTS.md` do projeto) injetado no prompt do sistema por
  `buildSystemInstruction`.
- **`src/config.js`** / **`config-manager.js`** — leitura/escrita da
  configuração do usuário (chave de API, modelo padrão, etc.), guardada em
  `~/.gemini-code/`.
- **Confiança no projeto** (`src/trust.js`) — instruções, comandos, conhecimento e subagentes
  do repositório só são carregados após confiança explícita; em modos não interativos, sem decisão,
  o padrão é ignorar esse conteúdo.

## Ferramentas (`src/tools/`)

Cada arquivo expõe um conjunto de "tools" que o modelo pode chamar durante
o loop do agente:

- `fileTools.js` — ler, escrever e editar arquivos.
- `adbTools.js` (v0.43.0) — controla aparelhos Android do usuário (TV, celular) por adb: execFile
  com lista de argumentos nesta máquina e, para o shell do aparelho (que recebe os argumentos do
  `adb shell` juntados sem escape), cada argumento entre aspas simples (`noAparelho`). Ações que
  mudam o aparelho pedem confirmação; as sensíveis (e o shell livre) sempre. Comando `gemini-code adb`
  e guia `docs/TV_ADB.md`.
- `../ui/textoSeguro.js` (v0.43.2) — `paraExibir`: todo texto de modelo/arquivo/servidor mostrado numa
  pergunta de confirmação passa por aqui (controles e direção bidirecional ficam visíveis).
- `shellTools.js` — rodar comandos de shell, com confirmação do usuário via
  a readline compartilhada (`src/ui/prompt.js`).
- `searchTools.js` — busca (web e/ou local, conforme configurado).
- `designTools.js` / `mediaTools.js` — geração de slides/documentos/imagem
  e o vídeo (Gemini Omni Flash desde a v0.84.0, o 1.2 desde a v0.94.0; antes, o Veo). O instrumental com a Lyria
  (v0.94.0) é a ação `instrumental` de `musicaTools.js`, com `src/musica/lyria.js`.
- `mcpClient.js` — conecta a servidores MCP externos (`mcp.example.json`) e
  expõe as ferramentas deles ao agente do mesmo jeito que as nativas. Processos MCP stdio
  recebem apenas uma allowlist de variáveis básicas (PATH/HOME/temporários/locale); tokens e
  variáveis extras só são passados quando configurados explicitamente em `mcp.json`.
- `index.js` — agrega tudo isso na lista de tools que `src/agent.js` passa
  pro Gemini.

## Interface e integrações

- **`src/ui/prompt.js`** — uma única `readline.Interface` por processo,
  compartilhada entre o chat e a confirmação de `run_shell`, para evitar
  duas interfaces competindo pelo mesmo stdin (ver comentário no arquivo).
- **`src/computador.js`** (v0.107.0) — o computador como a pessoa usa (Windows, Mac, Linux; no celular, o que o Termux:API
  deixa). Junta as ações de `src/pc/tela.js` (print, mouse, teclado, janelas, botões pelo nome) e `src/pc/controles.js`
  (som, brilho, energia, voz, lixeira...) com o lado de cada sistema: `src/pc/{linux,mac,windows,termux}.js`.
  `src/pc/sistema.js` acha e roda os programas (sempre por argumentos ou pela entrada, com prazo) e sabe o que instalar;
  `src/pc/powershell.js` mantém um PowerShell aberto (abrir um a cada clique custa segundos). Cada ação: `conferir` (o que
  está errado aparece antes da pergunta) → `preparar` (olha o computador, para a pergunta dizer o que vai acontecer) →
  `rodar`. Quem pergunta é `src/tools/computadorTools.js`; o terminal roda direto por `src/computadorCommands.js`.
- **`src/voice/voice.js`** — falar, ouvir e a conversa por voz: no celular, pelo Termux:API (`ouvirNoTermux.js`); no
  computador (v0.107.0), por `src/pc/voz.js` (o sintetizador e o microfone de cada sistema), com `src/pc/fala.js`
  (percebe quando a pessoa começou e parou) e `src/ditado.js` (a fala em texto: Whisper local ou Gemini).
  `src/voice/comandos.js` é o `gemini-code voice ...`.
- **`src/live/live.js`** — a conversa inteira por voz, no celular e no computador.
- **`src/pc/webcam.js`** (v0.107.0) — a webcam do computador; `src/camera.js` escolhe entre ela e a do celular.
- **`src/cowork/{client,server}.js`** — o par cliente/servidor do "Gemini
  Cowork": o celular manda instruções pro PC (mesma rede local) e o PC
  roda o agente. **`src/cowork/canalSeguro.js`** (v0.43.0) é o protocolo 2:
  X25519 efêmero + provas HMAC do token nos dois sentidos + AES-256-GCM com
  contador por direção (o token nunca passa pela rede). `criarConexao` (servidor)
  e `criarConexaoCliente` não dependem do WebSocket; `startServer`/`connect` só
  ligam os eventos do `ws` a elas. `admitir` decide antes do aperto de mão
  (IP bloqueado por tokens errados, teto de conexões).
- **`src/limitador.js`** (v0.43.0) — contador por chave numa janela de tempo,
  com memória limitada; usado pelo cowork e pela API de rotinas.

## Skills e automações

- **`src/skills/loader.js`** + pasta `skills/` — carrega arquivos
  `SKILL.md` que o agente consulta quando relevante (listados na instrução
  de sistema montada por `src/agent.js`).
- **`src/agents/runner.js`** — o comando `agent run <arquivo.json>`. Aceita
  dois formatos, decididos pela presença do array `steps`:
  - **Workflow** (`workflows/exemplos/`): lista de passos executados em
    sequência, cada um podendo usar `{{id}}` para reaproveitar a saída de
    um passo anterior, e opcionalmente `keepHistory` para encadear a
    conversa entre passos.
  - **Persona** (`agents/exemplos/`): configuração de um agente (modelo,
    instrução extra, ferramentas permitidas) que abre um chat interativo.
    `gemini-code aliados importar` transforma uma persona em agente pessoal.

## Agentes pessoais (v0.42.0)

- **`src/personalAgents.js`** — armazenamento em `~/.gemini-code/aliados/<nome>/` (`agente.json`,
  `conhecimento/`, `memoria.json`, `sessoes.json`), validação da definição, base de conhecimento
  (trechos de ~1200 caracteres indexados com BM25 e o tokenizador de `src/code-ia/tokenizer.js`,
  com cache por assinatura dos arquivos), memória e `prepararTurno`, que monta as opções de
  `runOnce` de cada mensagem (instrução com papel + memória + trechos relevantes, allowlist com as
  ferramentas do agente, modelo) e o contexto para `comAgente` (um `AsyncLocalStorage`).
- **`src/tools/personalTools.js`** — `memory_save`, `memory_forget` e `knowledge_search`. As
  declarações dependem do contexto: fora de uma conversa com agente pessoal a lista é vazia.
- **`src/personalAgentCommands.js`** — `gemini-code aliados ...` (`cli`) e `/aliados`, `/aliado`,
  `/memoria`, `@nome` no chat (`chat`, `mencao`), devolvendo linhas `{ nivel, texto }` como
  `src/workflowCommands.js`. O `chatLoop` do `bin/` recebe `{ agente }` para o `aliados chat`, que usa
  as sessões do próprio agente em vez das da pasta.
- A pasta `aliados/` está em `PROTECTED_DIRS` (`src/config.js`): `isProtected` em
  `src/tools/protectedPaths.js` recusa qualquer caminho real dentro dela e hard links para arquivos
  de lá.

## Testes

`tests/` usa o runner nativo do Node (`node --test`, sem dependência
extra). Cobertura atual:

| Arquivo testado | Teste |
|---|---|
| `src/agent.js` (`runOnce`, `podarHistorico`, `buildSystemInstruction`) | `agent.test.js` |
| `src/agents/runner.js` (`interpolate`) | `interpolate.test.js` |
| `src/agents/runner.js` (`runWorkflowData`) | `runner.test.js` |
| `src/ui/prompt.js` | `prompt.test.js` |
| `src/voice/voice.js` | `voice.test.js` |
| `src/live/live.js` (`pareceComandoDeSaida`, `runLive`) | `live.test.js` |
| voz no computador: o detector de fala, os programas de cada sistema, o microfone e a fala em texto (v0.107.0) | `vozNoComputador.test.js` |
| voz e webcam na máquina de verdade, com um cabo de som e uma câmera virtuais (v0.107.0; só com `GEMINI_CODE_EXIGIR_SOM`/`_CAMERA`) | `vozDeVerdade.test.js` |
| a webcam em cada sistema, com programas falsos (v0.107.0) | `webcam.test.js` |
| `src/cowork/server.js` (`localIps`, `getOrCreateToken`, `handleMessage`) | `cowork-server.test.js` |
| cowork com WebSocket real (servidor e cliente `ws`): cifra no fio, 4401, HTTP 429/503, mensagem grande, porta ocupada (v0.43.3; pula sem o pacote `ws`) | `coworkWebSocket.test.js` |
| canal cifrado do cowork, ataques simulados (homem no meio, PC falso, repetição, adulteração, token errado, inundação, prazo), `src/limitador.js` e limites da API de rotinas (v0.43.0) | `coworkCifrado.test.js` |
| `src/cowork/client.js` (`handleServerMessage`) | `cowork-client.test.js` |
| `src/routines.js` (armazenamento, cron, estados e recuperação) | `routines.test.js` |
| `src/routineRunner.js` (HTTP, retentativas, concorrência e destinos privados) | `routineRunner.test.js` |
| `src/routineApi.js` (autenticação e endpoints) | `routineApi.test.js` |
| `bin/gemini-code.js` (CLI completa, via processo filho) | `cli.test.js` |
| arquivos protegidos (`PROTECTED_PATHS`, symlink/hard link, hook plantado) | `protectedPaths.test.js` |
| permissões de `config.json` e do token do cowork | `secretFilePermissions.test.js` |
| `src/ui/prompt.js` sem terminal (stdin encerrado) | `promptHeadless.test.js` |
| `evals/run.js` (autoteste e controles negativos) | `evals.test.js` |
| ferramentas de arquivo/edição | `editFile.test.js`, `fileToolsAndSearch.test.js`, `touchesProtectedFile.test.js` |
| Markdown → HTML (slides) | `mdToHtml.test.js` |
| timeout de MCP | `mcpTimeout.test.js` |
| allowlist vazia = nenhuma ferramenta (v0.41.0) | `allowlistVazia.test.js` |
| `SECRET_PATHS`: o modelo não lê API key nem tokens | `leituraDeSegredos.test.js` |
| convidado só lê dentro do projeto | `convidadoNoProjeto.test.js` |
| `src/providers/openai.js` (servidor local imitando a API, streaming, loop do agente) | `openaiProvider.test.js` |
| navegador do agente: proxy bloqueando a rede local (IP, nome, IPv6), aprovação por site, regras, e com Chrome/Chromium real: página em JavaScript, clique, redirecionamento, formulário, lista, alerta, outro site barrado, print, perfil apagado (v0.44.0; a parte real pula sem navegador) | `navegador.test.js` |
| rotina de aparelho (TV) sem IA: só ações seguras, reconexão, passos sem perguntar, sem repetir, regras "negar", arquivo editado à mão recusado, CLI de ponta a ponta com o adb falso (v0.44.1) | `rotinaTv.test.js` |
| rotina de agente: validação, execução, sem repetir, perguntas viram "não" (run_shell de ponta a ponta não roda), routines.json protegido, notificação, CLI (v0.44.0) | `rotinaAgente.test.js` |
| resposta mais longa que o tempo limite de inatividade termina sem `onText`; Ollama calado ou que cai no meio (servidores HTTP reais, v0.43.4) | `llamacppV037.test.js`, `ollama.test.js`, `openaiProvider.test.js` |
| `src/compact.js` (`enxugarResultadosAntigos`, `/compact ia`) | `contextoLongo.test.js` |
| `src/permissions.js` (regras negar/permitir) | `permissoes.test.js` |
| chaves fora do env do MCP, do `actions.log` e da URL | `vazamentoSegredos.test.js` |
| `src/imagens.js` e `run --json` | `imagensEJson.test.js` |
| MCP remoto (`McpHttpConnection`) | `mcpHttp.test.js` |
| `src/trust.js` (confiança no projeto) | `confiancaProjeto.test.js` |
| sessão por projeto (`getActiveFor`) | `sessaoPorProjeto.test.js` |
| `run_shell` em segundo plano + `shell_status` | `segundoPlano.test.js` |
| sandbox do `run_shell`: filtro seccomp conferido num emulador de BPF, ambiente, pastas, montagem, onde achar o bwrap, decisão (auto/sempre/off, `fora_da_sandbox`, rotinas) com um bwrap falso, e com o bwrap real: gravar fora, segredos, rede, socket do sistema, `.git`, timeout e encerrar (v0.45.0; a parte real é obrigatória no CI) | `sandbox.test.js` |
| gravar fora do projeto pergunta; nada dentro do `.git` (v0.45.0) | `areaTrabalho.test.js` |
| autoGit não roda config plantada (fsmonitor, gpg, filtro) (v0.45.0) | `snapshots.test.js` |
| `search_files`: arquivo como path, `\r\n`, `file_glob` com glob, `.gitignore`, regex catastrófica interrompida no prazo, trecho centrado (v0.45.1) | `buscaV0451.test.js` |
| esquema JSON (zod/pydantic) → subconjunto do Gemini; nomes MCP dentro das regras e de volta ao servidor certo (v0.45.1) | `schemaGemini.test.js` |
| argumentos em texto JSON dos provedores: conserto e erro claro (v0.45.1) | `argumentos.test.js` |
| `read_skill` por pasta e por nome; SKILL.md ilegível (v0.45.1) | `skillsV0451.test.js` |
| saúde: leitura dos valores, faixas nos limites, triagem com e sem acento, diário 0600, página sem script, privacidade (read_file/search/imagem), ferramentas só no aliado, remédios com lembrete (v0.46.0) | `saude.test.js` |
| rotina lembrete (v0.46.0) | `lembrete.test.js` |
| imagem: argumentos do ImageMagick, melhorar de verdade, IA com foto de entrada, descrever, travas, ferramenta (v0.46.0) | `imagem.test.js` |
| câmera e vídeo: fotografar por sistema, vigia com ImageMagick de verdade, ffmpeg de verdade (melhorar, slideshow), ferramentas (v0.46.0) | `cameraVideo.test.js` |
| melhorador de TV com o adb falso: diagnóstico só lê, otimizar pergunta cada passo (v0.46.0) | `tvOtimizar.test.js` |
| criar site/app, servidor local (fuga de pasta, 400), compras e iFood, skill com descrição em bloco YAML (v0.46.0) | `criadorCompras.test.js` |
| redes sociais contra um servidor falso que imita cada API: formato dos pedidos, publicação em paralelo, foto, assinatura OAuth 1.0a do X (exemplo oficial), erros sem token, sem seguir redirecionamento, travas contra spam, menções marcadas, ferramenta que sempre pergunta, post agendado (v0.47.0) | `redes.test.js` |
| celular pela tela com o adb falso: ler (uiautomator), tocar pelo texto/posição, deslizar, segurar, regras (v0.47.0) | `adbTela.test.js` |
| computador: as ações, o que pergunta, a nossa janela, o terminal (v0.107.0) | `computador.test.js` |
| computador: o que cada sistema roda e como a resposta é lida, com programas falsos (v0.107.0) | `computadorPorSistema.test.js`, `pcSistema.test.js` |
| computador na máquina de verdade: janelas, cliques, teclado, cópia, print e gravação (v0.107.0; só com `GEMINI_CODE_EXIGIR_PC`) | `computadorDeVerdade.test.js` |
| desafios: progresso, sequência, calendário, lembrete que se encerra, postar o progresso, ferramenta (v0.47.0) | `desafios.test.js` |
| sandbox sem órfão no encerrar, marca única por execução, `--at` das rotinas sem adivinhar a data (v0.47.0) | `v047.test.js` |
| modo site: segurança do servidor (chave, Origin, Host/DNS rebinding, CORS, CSP, tamanhos), conversa em eventos, uma por vez, confirmações na página (expiram em "não"), aliado, e a página num Chromium de verdade (v0.48.0); "Parar" pela página, página fechada e o botão clicado no Chromium (v0.48.1) | `site.test.js` |
| chat do terminal num pseudo-terminal de verdade (`script`): Ctrl+C para a resposta e corta a conexão, numa confirmação vale "não", interrompe o comando rodando, duas vezes sai sem órfão; no `você>`, sai (v0.49.1) | `chatTerminal.test.js` |
| comandos em andamento: SIGINT como um terminal, SIGKILL em 2 s para quem ignora (com os filhos), nada órfão ao sair; `run_shell` (direto e na sandbox) e `run_checks` interrompidos (v0.49.1) | `emAndamento.test.js` |
| versão chat (v0.49.0): páginas e CSP, histórico para a página (`paraExibicao`, `/api/historico`), Markdown seguro (blocos, links só http/https, HTML vira texto, texto hostil/enorme não trava) e o chat de ponta a ponta num Chromium de verdade; contraste WCAG AA de todos os pares de cor, nos temas claro e escuro (v0.49.3) | `site.test.js` |
| foto e vídeo pelo modo site (v0.51.0): envio (chave antes de ler, origem/Host, só os tipos de mídia, primeiros bytes, tamanho declarado e no meio, nome saneado, nunca sobrescreve, `.gitignore`, pasta que é link recusada, um por vez, envio cortado sem sobra, sobra antiga limpa), `/api/midia` (só o registrado, some com link ou arquivo apagado), anexos na conversa (caminho e foto para o modelo, com limite), evento `midia` do que as ferramentas criam (segredo nunca), histórico com as mídias, `video` ligado só nesta execução, e a página num Chromium de verdade (mandar a foto pelo clipe, a prévia e a foto editada, recarregar; falha sem `blob:` na CSP) | `siteMidia.test.js` |
| perfis de cor ICC (v0.51.0): perfil sRGB v4 bem formado (cabeçalho, tags alinhadas, MD5), as contas batem com as matrizes de referência do sRGB e do Display P3, nome do perfil saneado | `perfilCor.test.js` |
| chave pela página (v0.52.0): falta da chave no histórico sem nunca mostrá-la, formato, recusada não salva, sem internet salva sem conferir, senha mestra, limite de tentativas, a conferência de verdade (cabeçalho, nunca na URL), o site direto na nuvem com chave, erro de chave reabre o cartão, as sugestões do aliado (limpas, no máximo 4); modo até terminar no site (eventos, selo, página fechada que não para, pergunta que espera, fora do modo continua parando, mensagem automática fora do histórico); e num Chromium de verdade | `siteChave.test.js` |
| um site só (v0.53.0; o erro do microfone na tela e no lugar certo, v0.53.1; o pedido de verdade do microfone, cada recusa com o seu caminho e ouvir pelo Termux pela rota `/api/ouvir` — o texto limpo, um por vez, cancelar e "Parar" encerram o comando, o prazo sem deixar processo órfão, o programa plantado que não roda —, v0.53.2): a troca de aliado (lista limpa, conversa nova, a mensagem vai para o novo, só um que existe, nunca no meio de uma resposta, aliado quebrado não troca, sem a chave nada), o comando `site` de verdade com os aliados do usuário, e num Chromium de verdade: o seletor no topo, ditar pelo microfone com a resposta falada, o "Ouvir" e o parar, e o vai e volta entre o chat e o modo voz com a mesma conversa | `siteUnico.test.js` |
| modo até terminar (v0.52.0): marcas tiradas do texto e do streaming (mesmo cortadas entre pedaços), continua sozinho, "preciso de você", tetos (resposta repetida, continuações, passos), o "Parar" vale, subagente não continua, e o chat do terminal de verdade num pseudo-terminal | `ateTerminar.test.js` |
| criar imagem (v0.52.0): o pedido de verdade (modelo de imagem, chave no cabeçalho, formato no `imageConfig`), formato desconhecido recusado antes de gastar cota, `limit: 0` com o comando certo, a ferramenta com "sempre" só nesta execução | `criarImagem.test.js` |
| treinador de futebol (v0.52.0): biblioteca coerente, treino que fecha o tempo em todas as combinações (sem repetir exercício), criança sem bloco analítico, organização do campo, semana (MD, 2 jogos, ordem do microciclo), carga conferida à mão (datas como a gente digita, nunca no futuro, o dia local), prancheta (posições, nomes escapados e cortados, PNG de verdade conferido pelos pixels, nunca sobrescreve), a ferramenta sob demanda, o aliado e o comando | `futebol.test.js` |
| programa que não abre por falta de biblioteca (v0.53.3): a dica certa para o linker do Android, do Linux e do macOS (e nada num erro comum), o ffmpeg e o ImageMagick com o "pkg upgrade", o `info` do vídeo que não finge um vídeo sem imagem, e a prancheta que entrega o SVG com o motivo | `bibliotecaQuebrada.test.js` |
| atualizar (v0.54.0), com repositórios git de verdade: já na versão nova, avançar e mostrar o que mudou (num clone raso de um ramo só), o hook plantado que não roda, o arquivo mexido à mão que não é descartado, a pasta à frente do GitHub, o ramo refeito (`--forcar` só depois do "sim"), a troca de ramo e o ramo que sumiu, nomes de ramo que virariam opção, sem git e sem rede; e o diagnóstico de mídia: funcionando, quebrado com o conserto, não instalado, o Termux:API que não responde (o prazo corta) | `atualizar.test.js` |
| `install.sh` de verdade num Termux de mentira (v0.54.0): o upgrade antes de tudo, nada colado é engolido, o Node de quem já tem fica, o comando aponta para a pasta, o conhecimento editado não é sobrescrito, a falta do ffmpeg/npm não para, a falha do upgrade para, fora do Termux não mexe em nada | `instalador.test.js` |
| telefone (v0.55.0): os números como a gente escreve (códigos `*#` e DDD que não existe recusados), os links exatos, a agenda (o igualzinho ganha, sem acento), o Termux:API com scripts de verdade (permissão, prazo, comando plantado), e a ferramenta: só abre com o "sim", nunca diz que enviou, com vários contatos a pessoa escolhe, o direto pergunta sempre (nem regra dispensa), emergência só pelo discador, o SMS pelo stdin, rotina e convidado recusados; o comando e a aliada "secretaria" | `telefone.test.js` |
| engenharia reversa (v0.57.0): arquivos montados pela especificação (ZIP, APK com manifesto binário e assinatura v1/v2/v3, DEX, PE, ELF de 32 bits big-endian) e conferidos por ferramentas de fora (readelf, objdump, zipfile do Python); um programa de verdade (o Node) igual ao readelf; um JAR compilado na hora pelo javac; os textos iguais aos do `strings`; mais de 25 mil arquivos cortados e adulterados sem erro interno; as travas (segredos, `/proc`, convidado, bomba de descompactação, nomes que enganam a tela); a ferramenta, o comando e o aliado | `reversa.test.js` |
| Bíblia (v0.62.0): os 73 livros e os capítulos (929 + 260); as referências em português (vírgula católica, "Jd 5", "Jó"/"Jo"); o versículo do dia; os planos (cada capítulo uma vez); USFM e VPL (notas, títulos e marcações fora, números limitados); importar ZIP, pasta e arquivo (id, link, nada pela metade); baixar com um eBible.org de mentira (redirecionamento, http, 404, não-ZIP, tamanho, parar); ler, vizinho e busca; o plano e os favoritos; a proteção das pastas; as duas ferramentas (convidado, rotina, perguntas); o site (rotas, API, baixar um por vez, o capítulo para a IA lido do disco) e o comando (ler, buscar, plano, lembrete, aliado, importar) | `biblia.test.js` |
| automações (v0.63.0): o gatilho e a rotina dele (cron, intervalo, uma vez no futuro; a agenda nunca pela metade); a validação (só os tipos seguros, os campos, ligações, laços pelo "sim" e pelo "não", 40 nós, textos limpos); `{{no.campo}}` e a comparação; o motor (o "Se", a notificação que não sai é erro, o agente só leitura com o texto de outros nós marcado como dado, o "Parar" e as perguntas suspensas); o "Abrir um site" num servidor local (status, HEAD, prazo, a rede de casa só com a permissão); o armazenamento (versão, ativar como rotina, histórico, pasta protegida); a rotina `fluxo` no agendador de verdade; a ferramenta (só propõe); o site (rotas, rodar um por vez, a conversa espera, o aviso do serviço, a proposta da IA, o histórico limpo); o `/health` do serviço; o comando | `automacoes.test.js` |
| o serviço de rotinas (v0.64.0): a trava (um só; velha por pid morto ou reusado), a linha de comando de um serviço, parar, ligar em segundo plano com o comando fixo, o wake lock (uma vez; o síncrono da saída), o Termux:Boot (só o nosso, nunca por um link) e o serviço de verdade como processo: dois ao mesmo tempo, `status`, `parar`, Ctrl+C, morto à força e o token fora do log | `servicoRotinas.test.js` |
| conversas e plugins (v0.65.0): o título, guardar e listar (fixadas, recentes), buscar sem acento, renomear, fixar, apagar, o índice refeito, o corte do começo por mensagens inteiras, o limite, a pasta protegida e secreta; o site (guardar a cada resposta, nova, abrir uma antiga com o aliado e as fotos, exportar, apagar a aberta, nunca no meio de uma resposta, o erro ao guardar); o catálogo cobrindo todas as ferramentas sob demanda, o sensível só com o "sim", os conectores sem segredo; os dois comandos | `conversas.test.js` |
| modo treino (v0.66.0): a validação (por tempo e academia), as séries que cabem no bloco, a linha do tempo, os passos da academia; todo treino de futebol de 20 a 150 minutos fecha a conta; toda combinação da academia cabe no nível e no tempo; a carga sugerida; o registro (protegido, sem links, o estragado guardado, as séries, o histórico); o site, a pergunta à IA, as ferramentas futebol e academia, o comando | `treino.test.js` |
| modo treino num Chromium de verdade (v0.66.0): o futebol ao vivo (apito, séries, bipes, água, +1 min, pausar, pular, recarregar) e a carga; por tempo, a IA e o celular; a academia série por série (Fiz a série, descanso, desfazer, recarregar) e a carga sugerida na volta | `treinoNavegador.test.js` |
| o código aparece como roda (v0.66.0): nenhum caractere bidi ou de largura zero nos arquivos do programa | `codigoLimpo.test.js` |
| conversas e plugins num Chromium de verdade (v0.65.0): a lista do lado por dia, nova, abrir e continuar uma antiga, renomear, fixar, exportar, buscar, apagar a aberta, o celular (a lista por cima, o topo que cabe); os plugins (ligar, o sensível cancelado e ligado, conversar com um aliado) | `conversasNavegador.test.js` |
| o editor de automações num Chromium de verdade (v0.63.0): os modelos, os nós e as ligações, o painel, desfazer, o erro que aponta o nó, um nó novo pela saída, rodar pelo motor de verdade, o gatilho, ativar e o aviso do serviço, o teclado, a pinça, a IA que só propõe e o celular | `automacoesNavegador.test.js` |
| a Bíblia num Chromium de verdade (v0.62.0): sem a Bíblia, o botão de baixar instala; ler e trocar de capítulo; marcar e favoritar; a IA com os marcados; o plano; a busca; a letra; e no celular | `bibliaNavegador.test.js` |
| xadrez (v0.61.0): o perft nas seis posições de referência; FEN (ida e volta, posições impossíveis recusadas); roque, en passant, promoção; mate, afogamento, material insuficiente, 50 lances, repetição; a notação em português e em inglês (o "Rf1"), UCI, PGN com comentários e variantes; a máquina em todos os níveis; os problemas conferidos pelo motor (e o enunciado sem a solução); as armadilhas com a refutação jogada; o professor; `responder` com números limitados; o cálculo no worker_thread (prazo e "Parar"); a ferramenta (todas as ações, erros claros, "mostrar" só com a página); o site (rotas e CSP, a partida conferida no pedido, o evento `xadrez`, o histórico limpo); o comando (analisar, jogar no terminal, problema, aliado) | `xadrez.test.js` |
| o xadrez num Chromium de verdade (v0.61.0): tocar e arrastar, a máquina pelo Worker, o professor, voltar, dica, análise com setas, promoção pela janela, um problema (errado volta, certo marca), a IA mostrando setas e casas, a partida de volta depois de recarregar, e no celular (o tabuleiro cabe, virar, o Esc do diálogo) | `xadrezNavegador.test.js` |
| antivírus (v0.60.0): o EICAR como no padrão; cada sinal com o nível certo (disfarce, APK de golpe, scripts, macro, PDF, ZIP, página de login); o próprio gemini-code sem acusação; o ClamAV de mentira (lista, detecção, base faltando), o DNS da Team Cymru e o VirusTotal de mentira (só o hash, a chave no cabeçalho, limites); a quarentena (sem execução, sem sobrescrever, entre discos); a vigilância (espera o download acabar, isola só o que um motor detectou); a ferramenta (pergunta sempre, rotina, convidado) e o comando | `antivirus.test.js` |
| criador de design (v0.59.0): nomes saneados, link recusado (pasta e arquivo), versão e conflito, `.bak`; um design hostil vira inofensivo (SVG e site sem script, CSS ou link de fora); limites da cena; a ferramenta `design` (relativo ao quadro, ids, imagem conferida pelos bytes, mover/apagar quadro com o que mora nele, exportar sem sobrescrever, /passo e regras); as rotas do site (CSP, ícones PNG, manifesto, API com chave, 64 KB fora do design, a IA vendo o quadro só na memória, o evento `design`); o site já aberto reaproveitado; o app sozinho; os atalhos; o `allow-external-apps`; o PNG e os ícones; o app de Android (manifesto, comandos fixos, Java compilado contra stubs da API) | `design.test.js` |
| o criador num Chromium de verdade (v0.59.0): desenhar com o mouse (retângulo, lápis, caneta), escrever, trocar a fonte (inclusive uma enviada), desfazer pelo teclado, exportar o PNG 2x, a IA mexendo pela ferramenta de verdade, o topo no celular e o app sozinho (salva no aparelho; a chave só no cabeçalho; o que a IA manda passa pelo validador) | `designNavegador.test.js` |
| economia de crédito (v0.59.0): o pensamento por modo e família, a API que recusa (de novo sem, e o modelo anotado), a leitura repetida trocada por um aviso, o começo do pedido igual de um passo para o outro, o cache e o pensamento no `/custo` | `economia.test.js` |
| proteção do celular (v0.58.0): os leitores com saídas de Android (device_policy com dono e perfil, cmd wifi, ip neigh, appops, lock_settings), a avaliação de cada app (golpe, gerenciador de senhas da loja, acesso remoto, de fábrica, confiável, Termux) e, num Android de mentira atrás do adb falso, os comandos exatos de neutralizar/remover/reativar (o "$" de um componente chega inteiro; um "pacote" com comando não chega), o socorro, o DNS (ligar, validar, voltar sozinho, nada gravado se a rede bloqueia), a rede (aberta, WPS, ARP, portal, interceptação, VPN), link e mensagem (a consulta só pelo endereço fixo, o link nunca aberto), a senha (5 caracteres do SHA-1, nunca na saída), a vigilância (age só no que mudou e veio de fora da loja), a ferramenta (perguntas, rotina, convidado), as regras e o aliado | `protecao.test.js` |
| holograma (v0.56.0): um observador simulado (a tela, os quatro lados a 45° e o reflexo) confere que cada vista aparece em pé e sem espelhar; com ImageMagick e ffmpeg de verdade, cada ponto da foto, do vídeo e da foto que gira cai onde a conta manda; a moldura (PNG próprio, CRC), o molde da pirâmide em milímetros, o comando, as ferramentas e o modo holograma num Chromium de verdade (as quatro vistas iguais ponto a ponto, a tela acesa, o toque que fala) | `holograma.test.js` |
| video game (v0.55.0): só IP da própria rede, um RetroArch de mentira por UDP de verdade (status, pausar que não despausa, mensagem limpa, sem resposta não finge), a ferramenta (o que perde progresso pergunta sempre, o modelo não escolhe o endereço, rotina e convidado recusados), os botões (apelidos, limite, o comando do adb exato, um adb de mentira de verdade), o pacote mágico byte a byte recebido por um socket, o cadastro pelo comando e o aliado "gamer" | `jogo.test.js` |
| `HOME` vazio (v0.49.3): a trava do `add-pasta-gravavel`, a pergunta antes de gravar `~/.bashrc` com o projeto na pasta do usuário e os checkpoints usam a pasta do usuário de verdade, não a pasta atual | `pastaDoUsuario.test.js` |
| edição profissional de código (v0.50.0): motor (espaço no fim da linha, CRLF, trecho mais parecido, diff), `write_file` que não sobrescreve o que não leu nem o que mudou, CRLF/BOM mantidos, sintaxe conferida (JS/ESM, JSON/JSONC, Python, shell) sem rodar o código e sem um `python3`/`bash` plantado | `edicaoProfissional.test.js` |
| edição profissional de vídeo (v0.50.0): tempos, corte, atempo, escape do filtergraph, receita, plano do ffmpeg, textos empilhados, legenda deslocada, info com rotação, argv seguro e, com o ffmpeg de verdade, editar (volume -14 LUFS medido), juntar, capa, áudio, ferramenta e terminal; v0.50.1: HDR (HLG/PQ) convertido para SDR, vídeo de celular em pé, caminhos com aspas/dois-pontos/colchetes; v0.51.0: HDR no "melhorar", volume em duas passadas (som de mar a -14 ± 1 LUFS, também no juntar), foto Display P3 convertida no vídeo de fotos | `videoEdicao.test.js` |
| edição profissional de foto (v0.50.0): escape do texto para o ImageMagick, receita, argumentos e, com o ImageMagick de verdade, formato, textos, marca d'água, lote, EXIF retirado e foto girada endireitada, ferramenta e terminal; v0.51.0: foto Display P3 sai em sRGB com as cores certas (também numa pasta temporária com caracteres especiais), sem o lcms o perfil fica, GIF animado vira uma foto só | `imagemEdicao.test.js` |
| "Parar": `runOnce` com signal (antes do modelo, durante a resposta, entre ferramentas; histórico consistente); provedores sem repetir, sem trocar de lado, sem reserva e sem ligar o llama.cpp depois do "Parar"; conexão cortada de verdade (v0.48.1) | `parar.test.js` |
| hooks `UserPromptSubmit`, `SessionStart`, `Stop` | `hooksEventos.test.js` |
| subagentes do usuário (`.md`) | `subagentesDoUsuario.test.js` |
| anti-SSRF com IPv6 (`privateAddress`) e DNS rebinding nas rotinas (`src/redeSegura.js`) | `ssrfIpv6.test.js` |
| `edit_files`, `glob_files`, `web_fetch` (inclusive DNS rebinding, `src/redeSegura.js`) | `multiEditTools.test.js`, `globTools.test.js`, `webTools.test.js` |
| integração das ferramentas novas (`/passo`, modos restritos, risco de workflow) | `ferramentasIntegradas.test.js` |
| agentes pessoais: definição, conhecimento, memória, prompt, ferramentas no loop, pasta protegida, comandos e CLI de ponta a ponta (v0.42.0) | `agentesPessoais.test.js` |
| ferramenta `adb` com um adb falso que junta os argumentos como o real e os roda num `sh` com comandos falsos do aparelho: injeção, confirmação, teclas, alvo, print, erros | `adbTools.test.js` |
| texto das confirmações (`run_shell`, `/passo`, MCP, adb) sem controles de terminal; texto guardado dos aliados (v0.43.2) | `textoSeguro.test.js` |

`runOnce` (agente), `runWorkflowData`/`runWorkflow`/`runAgentFile`
(runner) e `runLive` (live) aceitam um argumento opcional `deps` — ex.:
`runOnce(msg, { deps: { chatWithTools: minhaFuncaoFake, execute: ... } })`
— só para permitir testar cada loop sem chamar a API do Gemini, o disco
real, o Termux:API ou MCP de verdade. Em uso normal (CLI) ninguém passa
esse argumento e o comportamento é idêntico ao de antes.

`src/cowork/server.js` e `src/cowork/client.js` seguem um padrão parecido,
mas via extração em vez de `deps`: a lógica de decidir o que fazer com cada
mensagem (`handleMessage` no servidor, `handleServerMessage` no cliente)
foi separada da conexão WebSocket em si, recebendo um `send`/`actions` que
o teste substitui por coletores simples. Isso testa toda a lógica de
autenticação, validação e histórico sem precisar abrir uma porta de rede de
verdade.

`bin/gemini-code.js` é testado como processo filho de verdade
(`child_process.spawnSync`), com `HOME` isolado numa pasta temporária por
teste — é o jeito mais fiel de testar uma CLI, já que o arquivo roda
`main()` na própria carga do módulo. Os testes cobrem toda a árvore de
comandos e subcomandos (ajuda, versão, config, skills, os "usos" de
design/media/voice/agent/cowork sem argumento) e os caminhos de erro que
não dependem de rede (API key ausente, arquivo de agente inexistente,
Termux:API ausente).

## O que falta (próximos passos)

- O cowork por WebSocket real é testado automaticamente desde a v0.43.3
  (`tests/coworkWebSocket.test.js`) onde o pacote `ws` está instalado — no CI,
  sempre; sem ele os testes são pulados com o motivo.
- Comandos que geram conteúdo de verdade (`design`, `media`, `run` com uma
  instrução real) continuam sem teste automatizado, já que dependem da API
  do Gemini respondendo de verdade — ficam cobertos apenas na parte de
  validação de argumentos.
- Documentação de API para quem quiser integrar servidores MCP próprios.

## Rotinas persistentes e serviço HTTP (v0.3.13)

- **`src/routines.js`** — armazenamento JSON atômico de definições, estados,
  gatilhos, próximas execuções e histórico de execuções; valida os fusos e os
  campos cron; fornece criação, ativação, pausa, retomada, exclusão controlada,
  filtragem e recuperação de tarefas interrompidas.
- **`src/routineRunner.js`** — executor `http-check` com timeout, status esperado,
  retentativas limitadas e proteção contra destinos IP privados/reservados por
  padrão. O agendador consulta rotinas a cada 15 segundos, limita a concorrência
  e aplica a política `skip` ou `run_once` para não despejar tarefas atrasadas.
- **`src/routineApi.js`** — API HTTP com autenticação Bearer, comparação de token
  em tempo constante, limite de requisições, limite de corpo JSON e rotas de
  listagem, criação, execução, ativação, pausa e histórico. A API escuta em
  loopback por padrão.
- **`Dockerfile` / `docker-compose.yml`** — pacote executável para um host
  persistente. O volume `/data` contém a configuração de rotinas, execuções e
  token se ele for gerado automaticamente. Em cloud, configure segredo,
  armazenamento persistente, reinício automático e terminação HTTPS.
- **`docs/openapi-routines.yaml`** — contrato inicial da API.

A agenda em `src/agenda.js` continua sendo um calendário de compromissos e não
é o agendador. Rotinas só executam enquanto `routines service` estiver ativo;
para sobreviver ao desligamento do telefone, o serviço precisa estar implantado
em outro host/contêiner ativo. O executor atual é deliberadamente restrito a
verificações HTTP idempotentes: tarefas genéricas que alterem arquivos, rodem
shell, publiquem releases ou chamem o agente ainda exigem novos executores,
permissões por ação e testes adicionais.
