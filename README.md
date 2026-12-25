# gemini-code

## Site em produção

Acesse o Gemini Code: [Abrir o site](https://gemini-code-omega-liard.vercel.app) — hospedado na Vercel.

Um agente de terminal no espírito do **Claude Code** / **Codex**, só que usando a
**API do Gemini** do Google — feito para rodar no **Termux** (Android) ou em
qualquer PC/Linux com Node.js.

## Comece aqui (guia curto)

1. **Instale.** No Termux: `pkg upgrade -y` (sozinho) e depois a linha de [Instalação (Termux)](#instalação-termux). No
   PC: `npm install && npm link` ([Instalação (PC / Linux / Mac)](#instalação-pc--linux--mac)).

   **Com um comando:** Termux/Linux/macOS: `curl -fsSL https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.sh | bash`. Windows PowerShell: `irm https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.ps1 | iex`.
2. **Ponha a chave do Gemini** (grátis em <https://aistudio.google.com/apikey>): `gemini-code config set-key SUA_CHAVE`.
3. **Use:**

```bash
gemini-code site --abrir        # o app no navegador: chat, estudo, design, música, treino... (o menu "Todas as funções")
gemini-code chat                # o chat no terminal (Ctrl+C para a resposta; Ctrl+D sai)
gemini-code run "explica este erro: ..."   # uma pergunta só, com a resposta aparecendo aos poucos
gemini-code estudo              # o modo de estudo (cartões, quiz, foco, tutor do 6º ao 9º ano)
gemini-code modelos             # escolhe quem responde, entre todos os modelos das suas chaves (o Gemini e outras 47 IAs)
gemini-code diagnostico         # mede de verdade: velocidade, imagem, o código gerado rodando, câmeras e modo zap
```

**Quando algo dá errado**, a mensagem diz o que fazer. As mais comuns:

- **"o Google recusou a chave"**: a chave foi copiada pela metade ou apagada. Guarde de novo com `config set-key`.
- **"a cota ... acabou"**: o plano grátis tem limite por minuto e por dia. O modo contínuo troca de modelo sozinho
  quando dá; se não der, espere o tempo que a mensagem diz.
- **"sem conexão com o Google"**: sem internet (ou a rede bloqueia o Google). Confira o Wi-Fi ou os dados e mande de novo.
- **"o Google ficou ... s sem mandar nada"**: a conexão caiu no meio da resposta (comum no celular). Mande de novo;
  o prazo muda com `prazoSilencioSegundos` no config (30 a 900, padrão 180).
- **"O modelo local (llama.cpp) não está ligado"**: só um aviso; as respostas vão pelo Gemini. Para usar o modelo no
  aparelho: `gemini-code llamacpp start`.
- **Outra coisa:** `gemini-code testar` (confere internet, chave, modelos e o aparelho) e `gemini-code doctor`.

## O que tem aqui

- **Criação de modelos 3D** (v0.55.0; refeita na v0.94.0): ferramenta model3d, com peças (inclusive cápsula, caixa arredondada, perfil girado e contorno com espessura), materiais PBR, detalhe até "ultra", normais com quinas certas e exportação GLB 2.0, OBJ/MTL ou STL. Grava também uma prévia em PNG com 4 vistas, que a pessoa vê no chat e a IA confere. Desde a v0.84.0 ela é sob demanda: ligue em Plugins ("Modelos 3D") ou com `gemini-code config ferramentas-extras model3d`. Veja docs/MODELOS_3D.md.
- **Minha voz** (v0.104.0; até a v0.103 não havia clonagem de voz): uma cópia da **sua própria** voz pela ElevenLabs,
  com a sua chave (a clonagem precisa de um plano pago de lá). Você grava na hora, na página "Minha voz", a frase de
  autorização com um código sorteado; o Gemini confere a gravação e, sem o código, nada é copiado. A voz fica guardada
  no aparelho, dá para apagar (lá e aqui), cada áudio sai com a etiqueta "voz sintética gerada por IA", e nem a IA nem o
  modo zap usam essa voz. `gemini-code segredos guardar ELEVENLABS_API_KEY --hosts api.elevenlabs.io`, depois
  `gemini-code minha-voz`.

- **Áudio e legendas locais** (v0.54.0): gere fala WAV com espeak-ng/espeak e transcreva áudio/vídeo com Whisper.cpp instalado localmente. O agente também pode queimar legendas automáticas durante a edição.
- **Godot headless** (v0.54.0): valide, importe, execute e teste projetos com `project.godot`, pedindo confirmação antes de rodar scripts.
- **Verificação antivírus opcional** (v0.54.0): `security_scan` combina o scanner de segredos com ClamAV quando instalado; nunca afirma garantia absoluta de ausência de malware.
- **Publicação de vídeos** (v0.54.0): envio confirmado de MP4 para TikTok e YouTube pelas APIs oficiais, com OAuth, privacidade e declaração de conteúdo sintético. Requer credenciais e aprovação nas plataformas.


- **Agente de terminal** (`gemini-code chat` / `gemini-code run`): conversa,
  lê e escreve arquivos, roda comandos de shell (com confirmação, ou numa
  sandbox no Linux), e usa
  ferramentas MCP conectadas — igual ao fluxo do Claude Code.
- **GENAIT**: `gemini-code genait "tarefa"` executa uma tarefa com alta autonomia responsável, cria checkpoint preventivo e registra um artefato. A autonomia continua limitada pelas permissões da sessão e pelas confirmações de ações sensíveis. Veja `docs/GENAIT.md`.
- **Gemini Design** (`gemini-code design ...`): gera slides (HTML navegável +
  Markdown), documentos e imagens.
- **Mídia** (`gemini-code media ...`): gera e edita vídeo com a API Gemini
  quando a conta tem acesso, faz cortes e filtros locais com FFmpeg e cria um
  layout de quatro vistas para pirâmide refletiva. Música e efeitos sonoros
  são feitos no aparelho, sem IA (`media music` e `media sound`, v0.85.0), e o
  estúdio de música tem a aba Efeitos (v0.86.0).
- **Voz e câmera** (`gemini-code voice ...`, `gemini-code live`,
  `gemini-code camera ...`): fala, ouve o microfone e tira fotos, no celular
  (app **Termux:API**) e no computador (Windows, Mac e Linux).
- **O computador inteiro** (`gemini-code computador ...`): tela, mouse,
  teclado, janelas, som, brilho, programas e mais (`docs/CONTROLE.md`).
- **Skills** (pasta `skills/`, formato `SKILL.md`): boas práticas reutilizáveis
  que o agente consulta quando relevante.
- **Agentes e workflows** (`agents/`, `workflows/`, comando `agent run`):
  personas prontas e automações de vários passos encadeados.
- **MCP** (`mcp.example.json`): conecte qualquer servidor MCP (arquivos,
  busca na web, bancos de dados, etc.) e o agente ganha essas ferramentas
  automaticamente.
- **Gemini Cowork** (`gemini-code cowork ...`): o celular conecta no PC
  **na mesma rede local** e manda tarefas para o agente rodar direto no PC
  (arquivos, comandos, tudo), com autenticação por token.
- **Aliados** (`gemini-code aliados ...`): seus agentes pessoais — cada um com
  instruções, sugestões de conversa, base de conhecimento, memória, ferramentas
  e modelo próprios.
- **ADB** (`gemini-code adb ...`): controla uma Android TV, celular ou tablet SEUS
  por USB ou Wi-Fi — ver/abrir/instalar apps, navegar na TV pelo controle, ajustar
  configurações, print e logs. Veja `docs/TV_ADB.md`.
- **Navegador** (ferramenta `browser`): o agente usa um Chrome/Chromium de verdade,
  sem janela — abre sites, lê páginas feitas em JavaScript, clica, preenche
  formulários e tira print.
- **Rotinas com agente** (`gemini-code routines create --prompt ...`): o agente
  faz uma tarefa sozinho no horário marcado e avisa por notificação.
- **Modo site** (v0.48.0; um site só desde a v0.53.0): converse pelo navegador, só neste aparelho.
  `gemini-code site --abrir` abre o site com tudo junto: a conversa com respostas formatadas, o microfone (a resposta
  vem falada), "Ouvir" em cada resposta, foto e vídeo pelo clipe, os seus aliados no topo e o botão "Modo voz" (a esfera
  animada). Veja `docs/MODO_SITE.md`.
  - **Foto e vídeo pela página** (v0.51.0): toque no clipe (ou arraste/cole) para mandar uma foto, um vídeo ou um
    áudio. O agente edita, e o resultado aparece na conversa com o botão Baixar.
  - **Só com a chave do Gemini** (v0.52.0): sem chave, a própria página pede uma, e o site funciona só com ela. Ele
    também cria imagens no formato das redes.
- **Modo até terminar** (v0.52.0): o agente trabalha sozinho até a tarefa estar pronta, sem parar para perguntar "posso
  continuar?". Liga pelo botão do site, por `/ate-terminar` no chat ou por `run --ate-terminar`.
- **Modo de estudo** (v0.87.0): `gemini-code estudo` abre a página com cartões de revisão espaçada, quiz, foco
  (pomodoro), o progresso e o plano até a prova. A IA vira um tutor que ensina passo a passo no seu nível (botão com o
  chapéu no chat, `/estudo` no terminal, ou o aliado "professor"). Veja `docs/ESTUDO.md`.
- **Aprende sozinha** (v0.107.0): a IA anota o que você ensina, do que você gosta e o que deu errado, e usa na próxima
  conversa. O que não sabe, estuda na Wikipédia e só guarda se passar numa prova. Tudo à vista na página "O que eu
  aprendi" ou em `gemini-code aprender`, para corrigir, desfazer ou apagar. Veja `docs/APRENDER.md`.
- **O bichinho companheiro** (v0.99.0): `gemini-code bichinho` abre a página com o Tuim, um passarinho desenhado aqui
  mesmo, com o nome que você escolher ("Mestre Supremo", "Tuim"). Ele muda de jeito conforme o assunto da conversa
  (556 416 combinações de desenho), atende quando você chama pelo nome, vai para outro aparelho por um código e
  **nunca morre**. Veja `docs/BICHINHO.md`.
- **O Conselho** (v0.89.0): cinco conselheiros dizem se a sua ideia é boa de verdade, cada um por um lado e sem ver os
  outros, e o relator dá o veredito: uma nota, o que mudar e o teste mais barato antes de gastar. O botão 👥 no chat
  (site do celular e versão web), `/conselho` no chat do terminal ou `gemini-code conselho "a ideia"`. Veja
  `docs/CONSELHO.md`.
- **Treinador de futebol** (v0.52.0): `gemini-code futebol aliado` cria o aliado "treinador". Ele monta treinos por
  categoria, planeja a semana até o jogo, controla a carga, desenha a formação e corta os lances do vídeo. Veja
  `docs/FUTEBOL.md`.
- **Telefone** (v0.55.0): `gemini-code telefone aliado` cria a aliada "secretaria". Ela deixa o WhatsApp com a
  mensagem pronta (você toca em enviar), abre o discador ou liga, manda SMS, escreve e-mail e acha o contato na agenda.
  Veja `docs/TELEFONE.md`.
- **Versão web** (v0.73.0): `gemini-code webapp` é o gemini-code para qualquer navegador, sem Termux: a conversa com
  o Gemini (com o modo Ultra) e o criador de sites, com a chave de quem usa, que depois de guardada não aparece mais.
  Desde a v0.88.0 é o próprio site do celular (estudo, xadrez, música, treino, design, modo voz, o bichinho); desde
  a v0.101.0, também a Bíblia, as fotos no chat e mudar uma foto com IA; desde a v0.102.0, os áudios e os vídeos no
  chat; desde a v0.105.0, o Meu dia, as Automações, o editor de vídeo e as outras IAs; e desde a v0.107.0 abre na hora, da
  cópia do aparelho. `gemini-code webapp exportar PASTA` deixa pronto para publicar. Veja `docs/WEB.md`.
- **Painel local Gemini Cyber**: `npm run cyber:web` (ou `npm run web`) inicia o painel defensivo em `http://127.0.0.1:4177`. Valida Host/Origin no loopback, limita corpos HTTP, registra fontes HTTPS append-only, detecta alterações na trilha SHA-256, permite exportar dossiês JSON e mantém revisão humana; não faz varredura invasiva nem executa ataques. Veja `docs/GEMINI_CYBER.md`.
- **Gerenciador USB**: `npm run usb:check` verifica os requisitos; `npm run usb:doctor` faz diagnóstico somente leitura; `npm run usb:manager -- status` mostra módulos e permissões; `npm run usb:content -- list` lista conteúdos GGUF opcionais; `npm run usb:device-check` mostra informações do dispositivo sem alterar configurações. Gravação e criação de API exigem permissões separadas e confirmação.
- **Google** (v0.68.0): `gemini-code google` lê o Gmail, o Google Agenda e o Google Tarefas (só leitura, perguntando
  antes) e prepara compromissos para você salvar. Desde a v0.71.0, também o Google Drive, se você pedir
  (`gemini-code google entrar --drive`). A secretaria também usa. Veja `docs/GOOGLE.md`.
- **Video game** (v0.55.0): `gemini-code jogo aliado` cria o aliado "gamer". Ele pausa, salva e consulta o jogo no
  RetroArch (o emulador), aperta botões de controle num aparelho Android e liga o PC pela rede. PlayStation, Xbox e
  Switch não têm um jeito aberto de controlar: para esses ele diz que não dá. Veja `docs/JOGO.md`.
- **Proteção do celular** (v0.58.0): `gemini-code protecao` dá uma nota ao seu celular e acha os apps que escurecem a
  tela, controlam o celular ou bloqueiam você. `protecao socorro` tira os poderes deles na hora. `protecao dns familia`
  bloqueia anúncios, +18 e golpes no celular inteiro. Também há o Wi-Fi (`rede`, `vpn`), link e mensagem suspeitos e a
  senha vazada. `gemini-code protecao aliado` cria o aliado "guardiao". Veja `docs/PROTECAO.md`.
- **Engenharia reversa** (v0.57.0): `gemini-code reversa app.apk` olha por dentro de um APK, de um `.exe`, de um
  programa do Linux, de um JAR (mod de Minecraft) ou de um ZIP, **sem executar nada**: o tipo de verdade, o SHA-256,
  as permissões, quem assinou, o que o código chama do sistema e os sinais que valem um olhar.
  `gemini-code reversa aliado` cria o aliado "analista". Veja `docs/ENGENHARIA_REVERSA.md`.
- **Holograma** (v0.56.0): `gemini-code holograma foto.png` transforma uma foto ou um vídeo nas quatro vistas do
  holograma de pirâmide (o celular deitado com uma pirâmide transparente em cima). `holograma molde` dá as medidas da
  pirâmide para a sua tela, e no site a esfera do modo voz vira holograma. Veja `docs/HOLOGRAMA.md`.
- **Saúde, compras, imagem, vídeo, câmera, TV e criar site/app** (v0.46.0): veja abaixo.
- **Redes sociais, controle do celular/computador/sites e desafios** (v0.47.0): veja abaixo, `docs/REDES_SOCIAIS.md` e `docs/CONTROLE.md`.
- **Ctrl+C no chat do terminal** (v0.49.1): para só a resposta (e o comando que ela estiver rodando). O chat continua.
  No `você>`, Ctrl+C apaga o que você digitou e, com a linha vazia, sai. Ctrl+D também sai. Nenhum comando fica rodando
  sozinho depois de sair.
- **Editar como um profissional** (v0.50.0):
  - **código:** o agente lê antes de sobrescrever, mostra o diff de cada edição e confere a sintaxe;
  - **vídeo** (`gemini-code video editar`): cortar, formato do Reels/feed/YouTube, cor, textos, legenda, música e
    marca d'água;
  - **foto** (`gemini-code imagem ajustar`).
  
  Tudo no aparelho, sem IA. Veja `docs/EDICAO.md`.
  
  v0.51.0: foto de iPhone (Display P3) com as cores certas, vídeo HDR no "melhorar", e o volume das redes medido de
  verdade (duas passadas).

## O app do Android com o widget que responde — v0.107.0

Um APK de verdade: as conversas, os modos (Normal, Medicina e Cyber) e as outras páginas dentro dele, sem precisar do Termux.

- **O widget "Gemini Code":** pergunte na tela inicial, escrevendo ou falando, e a resposta aparece ali mesmo. A próxima
  pergunta continua a conversa, e a seta abre a mesma conversa no app.
- **Para usar:** instale o APK, cole a sua chave do Gemini (grátis em <https://aistudio.google.com/apikey>) e ponha o widget
  (segure a tela inicial › Widgets, ou, no app, *Funções › App e widget*).
- **Quem usa o gemini-code no Termux** pode escolher que o app e o widget respondam por ele, com as ferramentas do aparelho.
- **Testado num Android 13 emulado;** num celular de verdade, ainda não. Como construir, instalar e o que cada permissão faz:
  [app/android/LEIA-ME.md](app/android/LEIA-ME.md).

## A IA que aprende com você — v0.107.0

No chat do celular, do computador, da versão web e do app, e no terminal:

- **Anota sozinha** o que você ensina, corrige ou prefere, e o que deu errado e depois funcionou. Embaixo da resposta
  aparece "💡 Aprendi: …", com **Desfazer** e **Ver tudo**. Na próxima conversa, ela já sabe.
- **Estuda o que não soube:** lê a Wikipédia, faz uma prova sem e com as anotações, e só guarda se acertou mais com elas.
  Pergunta antes, ou estuda sozinha quando você para de conversar (você escolhe).
- **Corrige a si mesma:** a anotação que atrapalha perde ponto e para de ser usada.
- **Você manda:** a página **"O que eu aprendi"** (no menu do chat) e `gemini-code aprender` mostram tudo.
- **Com limites:** ela não guarda senha nem documento, não muda as suas permissões e não aprende com página, arquivo ou
  e-mail. O modelo não é treinado de novo, e isto **não é uma AGI** (ninguém tem uma).
- Guia: `docs/APRENDER.md`.

## O computador inteiro, com voz — v0.107.0

No Windows, no Mac e no Linux, pelo terminal (`gemini-code computador ajuda`) ou pedindo no chat (página Plugins ›
"Controlar o computador"):

- **36 ações:** ver a tela, clicar pelo nome do botão, digitar, preencher campos, arrumar as janelas, abrir programas,
  volume, brilho, música, tema, papel de parede, copiar e colar, notificação, lixeira, imprimir, gravar a tela e o som,
  Wi-Fi, Bluetooth, bloquear, desligar e o que está deixando o computador lento.
- **Tudo o que muda alguma coisa pergunta antes,** dizendo o que vai acontecer. Desligar, apagar, imprimir e ligar o
  microfone perguntam sempre. Senha nunca é lida nem escrita.
- **Voz no computador:** `gemini-code live` é uma conversa inteira falando; `voice listen` ouve uma vez; `voice say` fala.
  No site, o microfone funciona também nos navegadores que não entendem a fala, como o Firefox.
- **Webcam:** `gemini-code camera foto` e a IA (que pergunta toda vez).
- **Testado em máquinas de verdade** do GitHub com Windows, macOS e Linux, a cada versão. O que elas não têm (brilho,
  Wi-Fi, bateria...) está dito em `docs/CONTROLE.md`.

## A escrita, a resposta e todos os modelos — v0.107.0

No site do celular, na versão web, no app e no terminal:

- **Todos os modelos para escolher:** o botão no topo do chat diz quem responde e abre a lista inteira, uma escolha para o
  Normal e outra para o Ultra: os do Gemini e os de **47 IAs** com a sua chave (Claude, GPT, DeepSeek, Grok, Perplexity,
  Qwen, Maritaca...). No terminal: `gemini-code modelos`. Veja [docs/IAS.md](docs/IAS.md).
- **Os comandos com "/"** (`/modelos`, `/ultra`, `/nova`, `/estudo`...) agora funcionam também no chat do site.
- **O que a IA escreve aparece certo:** contas de verdade (frações, raízes, potências), listas dentro de listas, tabelas e
  código, sem os sinais piscando enquanto a resposta chega. "R$ 10,00" continua dinheiro. No terminal também, com cores.
- **"Corrigir a escrita"** agora mostra o que mudou, e não aceita uma correção que mude um número, um link, um código ou o
  sentido.
- **A caixa do chat:** o rascunho é de cada conversa, e o que você escreve com a IA respondendo vai em seguida.
- **Mais rápida:** a pergunta vai direto, sem passar antes por outro pedido à IA; a conexão abre quando você começa a
  escrever; e a voz começa na primeira frase pronta.
- **Com mais informação:** escolha o tamanho no topo do chat ou com `gemini-code config set-resposta curta|normal|completa`.
  Embaixo da resposta, "Mais detalhes", "Dê um exemplo" ou "Resuma", quem respondeu e os tokens.
- Os números antes e depois, e como foram medidos: `CHANGELOG.md`.

## Modo zap, todas as funções, respostas mais rápidas e o estudo do 6º ao 9º ano — v0.104.0

**Prove no seu celular: `gemini-code diagnostico`.** Faz perguntas de verdade ao Gemini com a sua chave e mede o
tempo até a primeira resposta e o total (conversa simples, pergunta de fato e código), manda uma imagem e confere se
ele vê a cor, tira um quadro de cada câmera que você cadastrou e diz o estado do modo zap. O relatório fica em
`~/.gemini-code/diagnosticos`, sem a chave, sem senha e sem o texto das respostas. Gasta um pouco da cota.

**Modo VTuber: um boneco que imita você.** `gemini-code vtuber instalar` baixa uma vez o rastreador do rosto
(MediaPipe, do npm e do Google, uns 18 MB, cada arquivo conferido por hash) e `gemini-code vtuber` abre a página
(também em Todas as funções › Criar › VTuber). Toque em "Ligar a câmera": o boneco vira e inclina a cabeça, pisca cada
olho, abre a boca e sorri junto com você, como um espelho (o botão Espelho troca). São 8 bonecos prontos, ou descreva
um ("raposa azul de óculos") e ele é montado na hora, sem IA e sem foto de ninguém. Fundo verde para cortar no OBS.
A câmera só liga com o seu toque, mostra o selo "Câmera ligada", desliga quando a página sai da tela, e a imagem não
sai do aparelho nem é gravada. Também na versão web: o build da Vercel (`webapp exportar --com-vtuber`) põe o
rastreador no próprio site, conferido pelo mesmo hash.

**Modo zap: a IA responde o seu WhatsApp por você.**

> ⚠️ **Atenção:** o modo zap usa a biblioteca [Baileys](https://github.com/WhiskeySockets/Baileys), que **não é
> oficial** do WhatsApp. O WhatsApp pode **bloquear o número** que usa programa não oficial. Use por sua conta e, se
> der, num número que você pode perder. A biblioteca não vem junto: só entra quando você roda `gemini-code zap instalar`
> (ele pergunta antes, instala uma versão fixa e sem rodar scripts, em `~/.gemini-code/zap/lib`).

```bash
gemini-code zap instalar                         # a biblioteca do WhatsApp (pergunta antes)
gemini-code zap ligar                            # as respostas automáticas (desligue com: zap desligar)
gemini-code zap conectar --numero 5511912345678  # na 1ª vez mostra o código de pareamento; fica rodando (Ctrl+C para)
```

No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho › **Conectar com número de telefone**, e digite o
código. A sessão fica em `~/.gemini-code/zap/sessao` (a IA nem lê nem grava ali). As regras:

- **Quem recebe:** `zap modo todos` (o padrão, menos os bloqueados) ou `zap modo so-permitidos`; `zap permitir NUMERO`,
  `zap bloquear NUMERO`, `zap tirar NUMERO`. **Grupos** ficam de fora (`zap grupos on` liga) e status nunca.
- **Você respondeu, a IA para:** quando você mesmo manda mensagem numa conversa, a IA fica quieta ali por 30 minutos
  (`zap pausa MINUTOS`).
- **Aviso:** cada resposta começa com "🤖 Resposta automática:" (`zap aviso off` tira; `zap aviso on "texto"` troca).
- **Limite:** no máximo 6 respostas por minuto e 2 por contato (`zap limite N`), para um robô do outro lado não virar laço.
- **Histórico:** `zap historico` mostra o que foi enviado; `zap status` mostra tudo; `zap sair` desconecta e apaga a sessão.
- **Criar pelo WhatsApp:** quem conversa pode pedir uma imagem, uma música ou um modelo 3D, e o arquivo vai junto da
  resposta (`zap ferramentas off` deixa só texto). Imagem com IA gasta a cota da sua chave e só sai sem confirmação
  com `gemini-code config set-confirmar-midia off`. Os arquivos ficam em `zap-arquivos/` na pasta onde você conectou.
- **Segurança:** quem escreve é tratado como estranho. A IA do zap tem um prompt próprio (sem o seu conhecimento
  pessoal, sem o projeto, sem o cofre), só as ferramentas de criação (nunca arquivos, comandos, navegador ou aparelho),
  não promete nada em seu nome e avisa quando alguém pede código ou PIX com pressa.

**Todas as funções** (`/funcoes`, no app e na versão web): categorias que abrem em subcategorias (Criar › Design ›
Caneta), com busca; cada cartão abre a função de verdade. **Respostas mais rápidas:** conversa curta e simples vai com
raciocínio baixo (`config set-pensamento-adaptativo off` desliga). **Estudo:** níveis do 6º ao 9º ano com os assuntos
da BNCC (`gemini-code estudo topicos 7`).

## Áudios e vídeos no chat do navegador — v0.102.0

No site da Vercel (ou em `gemini-code webapp`), sem Termux:

- **Áudios:** pelo clipe, colando ou arrastando (MP3, M4A, OGG, WAV, FLAC). A IA ouve cada um, com o nome e a duração,
  para transcrever, resumir ou responder. O navegador refaz o som em Opus antes de ele sair do aparelho, então o título,
  o artista e o resto das etiquetas do arquivo ficam para trás. Até 10 minutos por áudio.
- **Vídeos:** MP4, WebM e MOV. A IA vê um quadro por segundo (até 32), cada um com o tempo dele, e ouve o som. Os
  quadros são desenhados de novo, sem o lugar da gravação; o vídeo original não sai do aparelho e toca na conversa.
- **Se o Google recusar o som em Opus,** o pedido vai de novo em WAV, sozinho. O Opus com a API do Gemini ainda não foi
  testado de verdade (a documentação fala em "OGG Vorbis").
- Detalhes: `CHANGELOG.md` e `docs/WEB.md`.

## A Bíblia, as fotos no chat e mudar uma foto com IA no navegador — v0.101.0

No site da Vercel (ou em `gemini-code webapp`), sem Termux:

- **A Bíblia (`/biblia`):** ler, ouvir, buscar, o versículo do dia, o plano de leitura e os favoritos, com o mesmo
  código do celular. O navegador não baixa a Bíblia de outro site: a página dá o link da Bíblia Livre (licença aberta)
  no eBible.org, você baixa e escolhe o arquivo, e ela fica guardada cifrada no navegador. A IA lê o capítulo aberto e
  busca outros trechos pela ferramenta `biblia`.
- **Fotos no chat:** pelo clipe, colando ou arrastando. O navegador desenha a foto de novo antes de ela sair do aparelho,
  então o lugar onde foi tirada e o resto do EXIF ficam para trás. As fotos ficam cifradas neste navegador.
- **Mudar uma foto com IA:** "tira o fundo dessa foto", "deixa em aquarela". A página pergunta antes, mostrando a foto,
  o modelo (Nano Banana 3), o tamanho e o preço. A sua foto fica como está: sai uma imagem nova.
- Detalhes: `CHANGELOG.md`, `docs/WEB.md` e `docs/BIBLIA.md`.

## As outras IAs: Claude, GPT, DeepSeek e mais — v0.100.0 (47 desde a v0.107.0)

```bash
gemini-code ia                 # a lista: quem tem chave, o modelo de cada uma e quem responde agora
gemini-code ia chave claude    # guarda a chave (pedida sem aparecer na tela; conferida antes, sem gastar)
gemini-code modelos            # a lista de todos os modelos, para o Normal e para o Ultra
gemini-code ia testar          # confere as chaves sem gastar crédito
```

- **47 IAs além do Gemini:** Claude, GPT, DeepSeek, Grok, Mistral, Perplexity, Kimi, GLM, Qwen, Meta, Maritaca e outras de uma
  empresa só, mais as que dão os modelos de várias com uma chave (OpenRouter, Groq, Hugging Face, NVIDIA, Poe...). Cada uma
  usa a SUA chave, criada no site da empresa (o uso é cobrado por ela), e fala só com o endereço oficial.
- **O Claude é chamado direto na API da Anthropic,** em streaming:
  - o raciocínio adaptativo e o cache automático;
  - a reserva da própria Anthropic ligada (quando ele recusa por regra de segurança, outro modelo dela continua, com
    um aviso; `gemini-code ia reserva off` desliga);
  - uma ferramenta cortada pela metade nunca roda.
- **No chat:** `/ia claude` usa o Claude só naquela conversa, e `/ia auto` volta ao do config.
- **No site:** o botão no topo do chat escolhe quem responde (trava durante uma resposta e com um aliado de modelo próprio),
  e o cartão "Outras IAs" da página Chaves guarda, usa e apaga as chaves.
- **No "Testar tudo":** a etapa "Outras IAs" confere cada chave.
- **Ainda não testado contra as APIs de verdade:** a rede onde a versão foi feita bloqueia esses endereços, e os testes
  usam servidores falsos que seguem a documentação oficial.
- **Fica no Gemini:** fotos, vídeos, músicas com IA, a voz ao vivo e o "Meu dia".
- Guia: `docs/IAS.md`.

## O bichinho companheiro, as figurinhas e o modo voz no navegador — v0.99.0

```bash
gemini-code bichinho        # a página do Tuim (ou: gemini-code tuim)
```

- **O Tuim:** um companheiro com os nomes que você escolher, que muda com o assunto, atende quando você chama pelo nome
  e **nunca morre**. O desenho tem 556 416 combinações — muitas, não infinitas. Tudo fica no seu navegador, e um código
  leva o bichinho para outro aparelho. Veja `docs/BICHINHO.md`.
- **Figurinhas e reações no chat:** desenhos nossos (o Tuim em 20 poses), no chat do celular e no do navegador. A IA
  manda uma de vez em quando; você manda pelo botão ao lado da caixa; e dá para pôr uma reação embaixo de cada resposta
  (fica só neste navegador).
- **O modo voz na versão web (`/voz`):** a esfera animada, o microfone, a fala e o holograma agora também no navegador.
- **O modo até terminar na versão web:** o botão "Até terminar" também funciona lá, com um núcleo só para o terminal e
  o navegador.
- **Ainda não dá na versão web:** Automações, "Meu dia", Chaves, Plugins e Bíblia — o `CHANGELOG.md` diz por quê.
- Detalhes: `CHANGELOG.md`, `docs/BICHINHO.md` e `docs/WEB.md`.

## Gemini 4 Hydrogen — v0.98.1

Para selecionar o Hydrogen que a sua própria chave listar:

```bash
gemini-code config set-model hidrogenio
# Também aceitos: hidrogen, hydrogen e gemini-4-hydrogen
```

- O ID real vem da lista paginada de modelos de texto da chave; o programa não presume nem inventa esse ID.
- No chat do terminal, `/model hydrogen` troca o modelo da sessão pela mesma resolução.
- Quando Hydrogen está no catálogo, o ranking automático mantém Pro, Carbon e Argon acima dele; ao falhar o próprio Hydrogen, só Flash e Flash-Lite entram como reservas.
- Quando Hydrogen não aparece no catálogo, o fallback tradicional prioriza outra versão da mesma família (Flash antes de Pro).
- Em pensamento automático ou alto, tenta `XHIGH`, `HIGH` e `MEDIUM`; se a API recusar todos, continua sem `thinkingConfig`.
- Se a lista não mostrar Hydrogen, a configuração atual é preservada e aparece o aviso: “sua chave ainda não enxerga o Gemini 4 Hydrogen”.
- O modo contínuo faz no máximo duas tentativas: o modelo pedido e um único reserva.

**Atenção sobre custo:** a lista só informa quais modelos a chave consegue enxergar; ela não informa se há cota grátis para cada modelo. A disponibilidade e os limites dependem da conta/projeto. O Gemini Code não ativa faturamento nem solicita cartão.

## O Nano Banana 3 para criar imagem, também na versão web — v0.96.0

- **O padrão é o Nano Banana 3** para a foto com IA. Quando a sua chave não o tem, vai o melhor que ela tem, e a
  pergunta de cada foto avisa qual.
- **Escolher pelo apelido:** `gemini-code config set-image-model nb3` (ou `pro`, `2.1`, `2`, `lite`; `auto` volta ao
  padrão). Um modelo de texto ou de outra empresa é recusado na hora.
- **Na versão web, o chat cria imagens:** peça "cria uma imagem de...". A página pergunta antes com o modelo, o tamanho
  e o preço, mostra a imagem com "Baixar" e a guarda cifrada neste navegador.
- **Só no plano pago:** no plano grátis o Google não libera os modelos de imagem.
- Detalhes: `CHANGELOG.md`, `docs/EDICAO.md` e `docs/WEB.md`.

## Os erros do outro ambiente e o baralho que vai para o Anki e para planilha — v0.93.0

- **Modo de estudo:** **Exportar o baralho** baixa o baralho aberto para o **Anki** (.txt, com o nome do baralho
  dentro) ou para **planilha** (.csv para Excel, Google Planilhas e LibreOffice, sem virar fórmula). **Importar**
  também lê o arquivo de "Notas em texto simples" do Anki (com HTML e cartões de lacuna) e planilhas .csv e .tsv.
- **Os erros do outro ambiente:**
  - **UDP barrado:** os testes que precisam dele pulam com o motivo, e a ferramenta `jogo` diz que o próprio aparelho
    barrou o UDP, em vez de perguntar se ele está na rede;
  - **Git antigo:** o cofre do branch funciona num Git anterior ao 2.22;
  - **/tmp pequeno:** `npm test` usa uma pasta temporária só da rodada, apagada no fim, e o Chrome abre mesmo com uma
    pasta temporária de caminho comprido;
  - **a pirâmide:** não deu para reproduzir aqui. O teste do molde não depende mais da ordem dos testes.

  O `gemini-code doctor` mostra o UDP, o espaço da pasta temporária e a versão do Git, com o que fazer.
- Detalhes: `CHANGELOG.md` e `docs/ESTUDO.md`.

## Responder antes de virar o cartão e tudo conferido com dados hostis — v0.92.0

- **Modo de estudo: responder antes de virar.** Escreva a resposta (ou fale, com o microfone do navegador) antes de
  virar o cartão. A página compara com a do cartão, sem ligar para acento, maiúscula, a ordem dos itens ou "3,14" e
  "3.14", e **sugere** a nota (Certo, um erro de digitação, em parte ou diferente). Quem dá a nota é sempre você.
  **Ouvir** lê a pergunta ou a resposta, e o tutor só recebe o que você respondeu depois de virar.
- **Dados hostis em tudo:** 11 mil pedidos às rotas do site, 34.884 chamadas às ferramentas da IA, 95.340 aos núcleos
  das páginas e 11.525 execuções dos comandos do terminal, com nomes como `__proto__` e `constructor` e objetos que
  quebram a conversão para texto. O que apareceu foi consertado e ficou nos testes. Por exemplo, `mcp off __proto__`
  não mexe mais em todo objeto do processo, e um app de instalador "constructor" não conta mais como de loja.
- Detalhes: `CHANGELOG.md` e `docs/ESTUDO.md`.

## Procurar nos cartões, treinar os que mais erra e o conselho que volta — v0.91.0

- **Modo de estudo:**
  - **Procurar nos cartões:** no baralho aberto, o campo filtra os cartões enquanto você escreve, sem ligar para
    acento nem maiúscula ("acao" acha "Ação"), na pergunta e na resposta. O trecho achado fica marcado;
  - **Treinar os que mais erro:** até 20 cartões que você já errou, os mais difíceis primeiro. É só treino: a agenda
    deles não muda.
- **Conselho:** o botão "Avaliar de novo com as mudanças" volta depois de recarregar a página, de reabrir a conversa
  da lista e de reiniciar o site, com a nota de antes valendo. A memória do veredito fica junto da conversa (no
  celular, na pasta protegida; na versão web, cifrada) e é conferida a cada leitura.
- **Varredura das páginas:** cliques, teclas e textos aleatórios em todas as páginas do site e da versão web num
  navegador de verdade, também com os dados do navegador estragados, e milhares de pedidos estranhos ao "servidor"
  da versão web. O que apareceu foi consertado e ficou nos testes.
- Detalhes: `CHANGELOG.md`, `docs/ESTUDO.md` e `docs/CONSELHO.md`.

## Tudo conferido de verdade, desfazer a nota e o conselho de novo — v0.90.0

- **Cada função foi testada com erros de propósito:** a ajuda de cada comando, cada `/comando` do chat, 77 mil pedidos
  às rotas do site e cerca de 96 mil chamadas às ferramentas da IA com argumentos errados (com a pessoa dizendo "não"
  e como rotina sem ninguém). Nada travou; as mensagens confusas viraram claras.
- **A ajuda certa:** `gemini-code COMANDO --help` mostra a ajuda dele e não roda nada; um comando que não existe sai com
  erro e sugere o mais parecido ("Você quis dizer: gemini-code conselho?"). No chat, um `/comando` errado não vai para
  a IA.
- **As ferramentas da IA:** um argumento do tipo errado é recusado antes de rodar, com o campo e o tipo certo; no
  `adb`, o que falta é dito antes da confirmação.
- **Modo de estudo:** **Desfazer a última nota** (ou Ctrl+Z), uma por vez; num cartão novo, as três notas sempre dão
  datas diferentes (hoje, amanhã, 2 dias).
- **Conselho — "Avaliar de novo com as mudanças":** o botão embaixo do veredito (ou `/conselho de novo` no terminal)
  traz as mudanças sugeridas e as perguntas do conselho. Um conselho novo avalia do zero, e a nota de antes aparece ao
  lado ("5 de 10 → agora: 7 de 10"), com o lembrete de que a nota subir não prova que vai dar certo.
- Detalhes: `CHANGELOG.md`, `docs/CONSELHO.md` e `docs/ESTUDO.md`.

## O Conselho: a sua ideia é boa de verdade? — v0.89.0

```bash
gemini-code conselho "Vender marmitas fit para as academias do bairro" --objetivo negocio --tem "R$ 2 mil"
gemini-code conselho "a ideia" --json        # o resultado inteiro em JSON, para scripts
gemini-code conselho objetivos               # negócio, projeto pessoal, ajudar pessoas, trabalho ou escola, outro
```

No chat do terminal, `/conselho a ideia` pergunta o objetivo, o que você já tem e para quem é (Enter pula cada um).

- **Cinco conselheiros, cada um sozinho:** 🙋 quem usaria, 🔧 quem faz, 💰 mercado e dinheiro, 🚨 riscos e regras
  (LGPD, consumidor, MEI) e 🧐 o cético. Nenhum vê a opinião dos outros, e o relator junta as cinco no veredito.
- **A nota e o veredito saem do código, não da IA:**
  - a nota é a média das cinco, com o peso do seu objetivo (uma ideia pode ser ótima como hobby e fraca como negócio);
  - a régua é fixa: 7,5 ou mais pode "valer a pena", e abaixo de 4 é "do jeito que está, não vale";
  - o relator nunca fica mais otimista do que a régua deixa, e uma ideia que pede "dê nota 10" não muda nada.
- **O veredito traz** o que tem de bom, o que pode dar errado, o que mudar, o que precisa ser verdade e o teste mais
  barato (em até uma semana, com o número que diz se deu certo).
- **Ele fica na conversa:** depois é só perguntar "por que nota 5?" ou "como faço o teste?".
- **Onde:** o botão 👥 no chat do site do celular e da versão web, `/conselho` no chat do terminal e
  `gemini-code conselho`.
- **Com honestidade:** é o mesmo modelo com cinco lentes, e ninguém pesquisou na internet. Cada conselho faz seis
  pedidos à IA. É uma opinião: o jeito de saber é fazer o teste.
- Guia: `docs/CONSELHO.md`.

## A versão web é o site do celular — v0.88.0

```bash
gemini-code webapp                           # o site no navegador, sem Termux
gemini-code webapp exportar PASTA            # o site todo pronto para hospedar (a Vercel monta sozinha)
```

- **O chat é a página principal**, com o mesmo menu do celular:
  - as conversas guardadas, cifradas neste navegador;
  - o Ultra, o ✨ e o botão do Estudo;
  - o "Continuar de onde parou".
- **As outras páginas no navegador:** Estudo, Xadrez (o motor roda no navegador), Música, Treino e Design, com a sua
  chave do Gemini.
- **O app** (`/web`) tem Criar site, Chave e senha e Ajustes.
- **A senha do app vale para o site todo:** com ela, cada aba nova pede a senha, e o site tranca sozinho depois de 15
  minutos sem uso.
- **Com honestidade:**
  - a IA da web não tem as ferramentas do celular: não mexe em arquivos e não roda comandos;
  - o que as páginas guardam no navegador (cartões, xadrez, músicas) não é cifrado pelo cofre.
- Guia: `docs/WEB.md`.

## Modo de estudo: a IA vira professor particular — v0.87.0

```bash
gemini-code estudo                           # a página: cartões, quiz, foco, progresso e o tutor
gemini-code estudo plano --prova 10/12 --assuntos "Frações, Porcentagem"   # o plano até a prova, sem IA
gemini-code estudo aliado                    # o aliado "professor"
```

- **O tutor:** com o modo de estudo ligado, a IA explica passo a passo no seu nível (do 1º ano à faculdade, ENEM e
  concurso), confere com uma pergunta por vez e, num exercício, dá dicas antes da resposta.
  - Ele não escreve o trabalho inteiro para você entregar nem responde uma prova que está acontecendo.
  - Liga pelo botão com o chapéu no chat do site, por `/estudo enem Física` no chat do terminal, ou pelo aliado
    "professor".
- **Cartões que voltam no dia certo:** revisão espaçada (as caixas de Leitner: 1, 2, 4, 8, 16 e 32 dias), até 20 novos
  por dia, com atalhos de teclado. As três notas sempre dão datas diferentes (de novo hoje, amanhã ou mais dias), e
  **Desfazer a última nota** (ou Ctrl+Z) volta uma nota por vez. Escreva, cole vários de uma vez, importe um .csv ou
  peça ao tutor.
- **Quiz:** dos seus próprios cartões (sem IA) ou feito pelo tutor, corrigido na hora com a explicação.
- **Foco (pomodoro):** 25 e 5 minutos por padrão, pelo relógio do aparelho (recarregar não perde o lugar).
- **Progresso e o plano até a prova:** dias seguidos, minutos de foco, cartões dominados e um plano dia a dia com as
  datas certas (aprender, revisar depois de 1, 3 e 7 dias, simulado na véspera).
- **Os seus dados ficam no navegador:** nada vai para a internet, e só o tutor recebe um resumo do que está aberto,
  quando você pergunta. Com o app instalado, a página funciona até com o gemini-code desligado (menos o tutor). Se o
  que estava guardado não abrir, a página guarda uma cópia à parte e oferece **Baixar a cópia**.
- Guia: `docs/ESTUDO.md`.

## A aba Efeitos do estúdio e mais sons — v0.86.0

- **A aba Efeitos do estúdio de música** (`gemini-code musica`, ou o ☰ do chat › Música): escreva o som ("chuva
  forte com trovão") ou toque numa das ideias, ponha os segundos se quiser, ouça na hora e baixe o .wav.
  - É feito na própria página, num Web Worker (a tela não trava), sem IA e sem internet: com o app instalado,
    funciona até com o gemini-code desligado.
  - O som é o mesmo, byte a byte, do `gemini-code media sound`. Nada sai do aparelho, e o .wav só é salvo quando você
    toca em "Baixar".
- **Seis efeitos novos (agora são 30):**
  - grilos;
  - passos ("correndo", "devagar" ou "a 140 bpm");
  - digitação ("rápido" ou "devagar");
  - telefone tocando;
  - rio ("riacho" é leve, "cachoeira" é forte);
  - buzina.
- **A música por descrição escolhe o instrumento da melodia:** "bossa nova no violão", "lo-fi no piano elétrico".
  - Um instrumento que o estúdio não tem vira o mais perto, com aviso: "saxofone" vai no sintetizador.
  - "Calma" num gênero deixa a música um pouco mais lenta: "bossa nova calma" é bossa nova a 102 bpm. Só "música
    calma" é o estilo Calma.
- **O site não trava enquanto a IA faz um som:**
  - a ferramenta `musica` faz o efeito, o .wav de uma música e a análise de um áudio à parte, com prazo;
  - o site segue respondendo, e "Parar" (ou o Ctrl+C do chat) corta na hora, sem gravar nada.
- Guia: `docs/MUSICA.md`.

## Efeitos sonoros e música por descrição, sem IA — v0.85.0

```bash
gemini-code media sound "chuva forte com trovão, 20 segundos"     # um .wav novo em ./saida-media
gemini-code media music "bossa nova calma em lá menor, 30 segundos" [pasta]   # .wav, .mid e .musica.json
```

- **Efeitos sonoros feitos no aparelho, sem IA e sem crédito:** chuva, trovão, tempestade, vento, mar, fogueira, sino,
  campainha, notificação, bip, alarme, sirene, laser, moeda, pulo, explosão, aplausos, relógio, coração, pássaros,
  clique, whoosh, batida na porta, gota e ruído branco, rosa ou marrom.
  - A descrição escolhe dessa lista: a força ("forte", "leve"), as vezes ("3 bips", "toc toc toc"), grave ou agudo,
    o bpm do coração e do relógio e a duração (0,1 a 60 s). Até 4 juntos ("chuva forte com trovão").
  - O gemini-code diz o que entendeu ("chuva forte + trovão, 20 s"): o que não está na lista fica de fora. Sem nenhum
    efeito da lista, é um erro com a sugestão mais perto e a lista do que ele sabe fazer.
- **Música por descrição:** a descrição vira o estilo, o tom, a escala e o andamento para o compositor do estúdio (o
  mesmo da v0.67.0). Um estilo que ele não tem ("samba") usa o mais perto, com aviso.
- **A IA também faz efeitos:** a ação `efeito` da ferramenta `musica` grava um .wav novo em `musicas/`, que aparece no
  chat do site para ouvir.
- **Sempre arquivos novos:** nada é sobrescrito (o mesmo nome vira `-2`), e a pasta da configuração do gemini-code é
  recusada. Esses comandos não pedem a senha nem usam outra IA (funcionam no modo solo).
- **O cowork não abre com um `ws` antigo:** abaixo do 8.23.0, ele tem a falha GHSA-37g9-w4hg-h9qr. Quem atualizou o
  código sem atualizar as dependências agora vê o comando que resolve (`npm install --omit=dev` na pasta do
  gemini-code), e o `gemini-code doctor` mostra a versão.
- Guia: `docs/MUSICA.md`.

## As chaves novas, o modo contínuo e todos os ramos num só — v0.84.0

- **As chaves que começam com "AQ.":** aceitas em todo lugar (versão web, página Chaves, `config set-key`, app do
  design), achadas quando coladas no chat e tiradas dos textos. Se o Google recusar a sua (o erro
  ACCESS_TOKEN_TYPE_UNSUPPORTED, um problema conhecido dele em algumas contas), o gemini-code diz o que fazer.
- **O modo contínuo (ligado por padrão):** quando a cota de um modelo acaba, ele fica sem capacidade ou deixa de
  existir, o pedido segue em outro modelo da sua chave, com um aviso, e o que falhou fica de lado até a cota voltar.
  Problema de chave, conta, faturamento ou região não troca de modelo. Desliga com
  `gemini-code config set-continuo off` ou na caixa "Modo contínuo" dos Ajustes da versão web.
- **Todos os ramos neste:** o painel Cyber, o pendrive, o Nítido GPU, a segurança dos outros ramos e as ferramentas
  sob demanda `usb`, `model3d`, `godot`, `security_scan` e `audio` (ligue em Plugins). Sem clonagem de voz, e nada com
  o mesmo nome duas vezes. Veja o CHANGELOG.

## Cada recusa do Google com o motivo e o que fazer — v0.83.0

- **O motivo de verdade:** a chave que não vale ou venceu, restrita a outras APIs, a sites, a IPs ou a apps, a API
  desligada no projeto, a conta suspensa, a região, a conversa grande demais. Cada uma com o conserto.
- **A cota do dia:** o gemini-code diz a hora em que ela volta e não fica tentando de novo; o Ultra cai para o modelo de
  sempre.
- **O mesmo texto** no site, no terminal, na versão web, no "Testar tudo" e na página Chaves, sem a chave nem o IP que o
  Google às vezes põe na frase dele.

## O site fora do ar ou aberto de novo: um aviso claro — v0.82.0

- **Em todas as páginas:** com o Termux fechado, uma faixa diz que o gemini-code não está rodando e qual comando abre
  aquela página. Com o gemini-code aberto de novo, ela diz que a página é de antes. Nada de "Failed to fetch", nem de
  "network error" quando o Termux fecha no meio de uma resposta.
- **O navegador do agente e o print:** um site parado é "nada está rodando nesse endereço", não "Bloqueado", e nenhum
  print sai de uma página de erro.
- **A chave do Gemini de outro tamanho:** a versão web aceita "AIza" e de 20 a 100 caracteres (a sua correção), e a
  chave colada no chat é achada em qualquer desses tamanhos.

## O que o leitor de tela e a voz usam, conferido — v0.81.0

- **Automações:** o "+" de cada nó agora é anunciado pelo leitor de tela (o nó virou um grupo com dois botões).
- **Checagens novas em todas as páginas:**
  - as referências e os valores ARIA;
  - as abas;
  - nada interativo dentro de um botão;
  - o nome que contém o texto visível;
  - os diálogos com nome;
  - "menos movimento" sem animação sem fim;
  - o cache do app instalado.

## A auditoria vai mais fundo: teclado, 320 px e as páginas em uso — v0.80.0

- **Corrigido:** a nota do lance no xadrez, o ícone e os botões de variável das automações, a caixa "Com sombra" e o
  "⤒" do Design, o foco do teclado na caixa da voz, no nome do Design e no "Abrir…" da Música, e os títulos que
  pulavam de nível (também nas respostas da IA).
- **Testes fixos novos:**
  - 17 estados das páginas (diálogos, resultados, seleção, lance, notas, nós e treino), no celular e no computador,
    claro e escuro;
  - o Tab em todas as páginas;
  - a tela de 320 px.

## As páginas conferidas num navegador de verdade — v0.79.0

- **Corrigido o que um teste de código não via:**
  - a cor de cada faixa na Música (a CSP barrava);
  - o contraste do verde do "ok" e das coordenadas do xadrez;
  - a lista de conversas fechada que continuava no Tab;
  - o Voltar e a caixa "sem cor" do Design;
  - os botões pequenos demais para o dedo.
- **Um teste fixo** abre todas as páginas num Chromium (celular e computador, claro e escuro) e confere erros,
  contraste, nomes dos botões e tamanho dos toques.
- **`gemini-code testar`** também abre o navegador dos prints de verdade e diz como instalar quando falta.

## As chaves do projeto num lugar só, e a IA percebe a chave que faltou — v0.78.0

- **A página Chaves** mostra todas as chaves que o projeto usa, o que já está no cofre e o que falta, com um campo para
  cada uma e o botão de levar o `.env` para o cofre. No terminal: `gemini-code segredos projeto --pedir`.
- **A chave que faltou:** quando um comando falha porque uma chave não existe, a IA fica sabendo qual: pede, ou roda de
  novo com ela (se já está no cofre).
- **A mesma conferência em todo lugar:** o `<db_password>` do Atlas e a chave no campo errado são barrados também no
  "Outras chaves" e no `gemini-code segredos guardar`.
- Guia: `docs/SEGREDOS.md`.

## A IA pede todas as chaves de uma vez e olha o próprio print — v0.77.0

- **Todas as chaves:** a IA acha as chaves que o projeto usa (no `.env.example` e no código) e pede todas que faltam
  num cartão só. O gemini-code confere cada uma antes de guardar (o `<db_password>` do Atlas, a senha sozinha no lugar
  da string inteira, o campo errado) e leva para o cofre as que já estão num `.env`, se você deixar.
- **O aviso depois de escrever código:** quando a IA escreve um código que lê uma chave que não está no cofre, ela fica
  sabendo na hora.
- **A IA olha o print:** depois de mexer num site, ela recebe uma revisão do visual do print (texto cortado,
  sobreposição, contraste) e corrige.
- Guias: `docs/SEGREDOS.md` e `docs/PRINT.md`.

## A IA pede a chave quando precisa, e o gemini-code manda print — v0.76.0

- **A chave quando a IA precisa:** se faltar uma chave no meio de uma tarefa, a IA pede (um cartão com campo de senha
  no site; no terminal, sem eco). A chave vai direto para o cofre; a IA nunca vê o valor.
- **O print no chat:** depois de criar ou mudar um site, a IA manda o print (celular e/ou computador, claro e/ou
  escuro), e recebe os erros do console para corrigir. O navegador do print só chega no site do projeto.
- Guias: `docs/SEGREDOS.md` e `docs/PRINT.md`.

## O cofre de segredos: as chaves dos seus projetos cifradas — v0.75.0

- **O que guarda:** a string do MongoDB, as chaves de APIs e as senhas de banco, cifradas neste aparelho (nem os nomes
  ficam à vista). Com a chave de segurança (`gemini-code config set-passphrase`), só abrem com ela.
- **Guardar:** `gemini-code segredos guardar MONGODB_URI` (o valor não aparece na tela), `gemini-code segredos importar
  .env`, ou a página Chaves ("Outras chaves").
- **A IA usa sem ver:** o código lê `process.env.NOME`; um comando com segredo pergunta antes; em toda saída, o valor
  vira `«segredo NOME»`. O seu projeto sem `.env`: `gemini-code segredos rodar -- npm start`.
- **O MongoDB no chat:** `gemini-code mcp add mongodb` (só leitura; a string vem do cofre).
- **A chave colada no chat** pergunta antes de ir para a IA (guardar no cofre e mandar só o nome).
- Guia: `docs/SEGREDOS.md`.

## Melhorar o pedido, tudo criptografado e a conversa encerrada — v0.74.0

- **Melhorar o pedido (automático):** quando você pede para criar algo, o pedido fica mais claro e completo antes de ir
  para a IA (desde a v0.107.0, as perguntas vão direto). A IA recebe o seu original junto, e ele sempre vale. O botão ✨ no chat do site, `/melhorar on|off` no terminal, os Ajustes na
  versão web, ou `gemini-code config set-melhorar on|off`.
- **A conversa encerrada:** se você ofender a IA de propósito, ela pede respeito; se continuar, ela encerra a conversa,
  e só uma conversa nova continua (no terminal, `/nova`).
- **Tudo criptografado na versão web:** a chave, as conversas e os sites. Com a senha do app, nada abre sem ela.
- **Hospedar de verdade:** `gemini-code webapp exportar` deixa a pasta pronta para o GitHub Pages, o Netlify ou o
  Cloudflare Pages (com os cabeçalhos de segurança).
- Guia: `docs/WEB.md`.

## Versão web, chaves, Ultra, conversa segura e o teste de verdade — v0.73.0

```bash
gemini-code webapp              # a versão para qualquer navegador (http://127.0.0.1:8090)
gemini-code webapp exportar ./gemini-web   # a pasta pronta para publicar de graça
gemini-code chaves              # a página Chaves do site: a chave do Gemini e o app do Google
gemini-code testar --notificar  # testa de verdade: internet, chave, modelo, Google, tempo, notificação...
gemini-code diagnostico         # mede de verdade: 1ª resposta e total, imagem, câmeras e modo zap (relatório sem a chave)
```

- **As chaves só de escrita:** na versão web e na página Chaves, depois de guardada, a chave não aparece mais, nem para
  você. Para trocar, cole outra por cima. No terminal, `gemini-code config set-key` (sem a chave) pede sem mostrar, e
  as chaves de segurança também não aparecem enquanto você digita.
- **Modo Ultra:** o botão Ultra (site e web) ou `/ultra on` (terminal): o modelo mais forte da sua chave, pensando no
  máximo. Sem cota para ele, o de sempre, com um aviso.
- **Continuar depois de um erro:** o que já foi feito fica. No site, o botão "Continuar de onde parou"; no terminal,
  escreva `continue`.
- **Conversa segura:** a IA não xinga nem fala palavrão (nem se pedirem) e recusa o que machuca. O filtro do Google vai
  ligado (`config set-seguranca`), e o palavrão que aparecer vira "p****" (`config set-palavroes`).
- **Testar tudo:** `gemini-code testar`, ou o botão na página Chaves, mostra o que funciona e o conserto do que não.
- Guia: `docs/WEB.md`.

## "Meu dia" procura, lê e avisa — v0.72.0

Na página "Meu dia" (`gemini-code dia`), sem IA:
- **Procurar** nos e-mails, nos arquivos do Drive e nos compromissos, numa caixa só.
- **Ler aqui mesmo** um e-mail ou um documento, e **ouvir** com a voz do celular. Abrir aqui não marca como lido.
- **Avisar antes** de um compromisso (10 min, 30 min ou 1 hora): chega uma notificação no celular, com o serviço de
  rotinas ligado. A lista "Avisos marcados" mostra todos.
- Guia: `docs/GOOGLE.md`.

## O Google Drive, só para ler — v0.71.0

```bash
gemini-code google entrar --drive          # conecta também o Drive (ative a "Google Drive API" no seu projeto)
gemini-code google arquivos contrato       # procura pelo nome e pelo texto (sem palavra: os mexidos por último)
gemini-code google arquivo ID              # um documento, planilha (a primeira aba) ou apresentação como texto
```

- **No chat:** "o que diz a planilha do orçamento no meu Drive?". A IA pergunta antes de cada leitura.
- **Na página "Meu dia":** os arquivos recentes, e a caixa "Também o Google Drive" no Conectar.
- **Só leitura:** nada é criado, mudado ou apagado. PDF e imagem não são lidos.
- Guia: `docs/GOOGLE.md`.

## O painel da manhã — v0.70.0

`gemini-code dia` agora é o painel da manhã:
- **O próximo compromisso em destaque**, com quanto falta.
- **"Ouvir o meu dia":** a voz do celular lê tudo.
- **O tempo da sua capital** (hoje e amanhã) e **o versículo do dia**.
- **Os e-mails da aba Principal,** sem as promoções.
- Guia: `docs/GOOGLE.md`.

## "Meu dia" e o resumo da manhã — v0.69.0

```bash
gemini-code dia                              # a agenda de hoje e de amanhã, as tarefas e os e-mails não lidos
gemini-code google hoje                      # o mesmo resumo no terminal
gemini-code automacao criar resumo-dia       # todo dia às 7h, uma notificação com o seu dia
```

- **A página "Meu dia":**
  - todas as agendas marcadas, as tarefas (as atrasadas em vermelho) e os e-mails não lidos;
  - um compromisso novo abre no Google Agenda preenchido;
  - "Conectar ao Google" direto pela página;
  - nada vai para a IA.
- **O resumo da manhã:** sem IA, e dos e-mails só o número.
- **No celular:** o ícone "Gemini Meu dia" no APK e no Termux:Widget. Se o Node do Termux achar que está em UTC, o
  fuso vem do Android.
- Guia: `docs/GOOGLE.md`.

## Google (Gmail, Agenda e Tarefas) e abrir apps pelo nome — v0.68.0

```bash
gemini-code google configurar client_secret_XXXX.json   # uma vez: o seu app do Google (passo a passo em docs/GOOGLE.md)
gemini-code google entrar                    # autoriza no navegador (só leitura)
gemini-code google agenda amanha             # e: emails --nao-lidas, email ID, tarefas, evento "Dentista" --inicio "25/11 15h"
gemini-code adb abrir whatsapp               # abre um app do celular ou da TV pelo nome
```

- **O Google:**
  - lê os e-mails, a agenda e as tarefas, e cada leitura pergunta antes;
  - um compromisso novo abre no Google Agenda preenchido, e você salva;
  - não envia e-mail, não apaga e não muda nada no Google;
  - no chat, ligue o plugin "Google", ou use a aliada "secretaria".
- **Abrir pelo nome:**
  - "abre o WhatsApp", "fecha o Nubank": ele acha o app entre os instalados;
  - com dois possíveis, ele pergunta qual;
  - desinstalar e apagar os dados continuam só com o pacote.
- Guias: `docs/GOOGLE.md` e `docs/CONTROLE.md`.

## Estúdio de música e foto clara — v0.67.0

```bash
gemini-code musica                           # o estúdio: criar, copiar um instrumento e ver uma música
gemini-code musica compor --estilo lofi --tom Am --escala menor   # grava .musica.json, .mid e .wav em musicas/
gemini-code imagem melhorar foto.jpg         # mede a foto e deixa clara: luz, granulado, névoa e contraluz
```

- **Criar:**
  - o quadriculado das notas (piano, baixo, cordas, violão, sintetizador, sino e bateria);
  - "Compor um começo" no estilo (pop, rock, funk, lo-fi, sertanejo, eletrônica, bossa, calma);
  - tocar, desfazer e repetir os compassos;
  - exportar WAV e MIDI.
- **Copiar instrumento:** grave uma nota do seu instrumento (ou da sua voz cantando "aaa"). A página acha a nota, e o
  som toca qualquer nota na música.
- **Ver música:**
  - a onda, o espectrograma, o andamento, o tom e a melodia de um áudio;
  - cante uma melodia e ela vira notas no editor;
  - um MIDI abre no editor.
- **A IA do estúdio** compõe músicas originais, que aparecem com "Ouvir" e "Usar esta música".
- **Foto clara:** o "melhorar" sem IA agora mede a foto antes de mexer:
  - clareia a foto escura e tira o granulado;
  - corrige o contraluz e o véu da névoa;
  - diz o antes e o depois, por exemplo "luz média 25% → 53%".
- Guias: `docs/MUSICA.md` e `docs/CLAREAR.md`.

## Modo treino — v0.66.0

```bash
gemini-code treino                           # a página: academia (série por série), futebol (no campo) ou por tempo
gemini-code treino academia --objetivo hipertrofia --nivel iniciante   # o treino de academia do dia
gemini-code treino progresso                 # a última vez e a melhor série de cada exercício
```

- **Academia:**
  - monta o treino pelo objetivo, o nível e a divisão (corpo todo, AB, ABC, em casa), cabendo no seu tempo;
  - no treino, "Fiz a série" anota as repetições e a carga, e o descanso conta sozinho, com bipes e apito;
  - da próxima vez, a carga de hoje vem sugerida (dupla progressão).
- **Futebol:** o treino do treinador no campo, com o relógio grande, o apito, a voz e a água a cada 15 minutos.
- **No fim:** quanto cansou (a PSE). A página da carga mostra as semanas: o gráfico, o ACWR e a monotonia.
- Guia: `docs/TREINO.md`.

## Conversas guardadas e plugins — v0.65.0

- **As conversas, como no ChatGPT:**
  - no site, cada conversa fica guardada sozinha, na lista do lado do chat (Hoje, Ontem, 7 dias, Mais antigas, e as
    fixadas no topo);
  - abra uma antiga e continue; renomeie, fixe, exporte ou apague; no celular, o ☰ abre a lista.
  - No terminal: `gemini-code conversas`.
- **Os plugins:** a página Plugins (e `gemini-code plugins`) liga as ferramentas extras no chat comum (as sensíveis
  pedem um "sim" a mais) e mostra os aliados, os conectores e as skills.
- Guia: `docs/CONVERSAS.md`.

## Automações por nós — v0.63.0

```bash
gemini-code automacao                        # o editor de nós no navegador: montar, rodar agora, agendar e a IA ajudando
gemini-code automacao criar agua --minutos 60 --ativar     # um modelo pronto, já agendado
gemini-code automacao rodar ID               # roda agora e mostra cada nó
gemini-code routines service                 # deixe ligado: é ele que roda o que foi agendado (um só; no Termux, acordado)
gemini-code routines boot                    # v0.64.0: ele liga sozinho junto com o celular (app Termux:Boot)
gemini-code automacao criar chuva --cidade "São Paulo" --ativar   # v0.64.0: avisa se vai chover amanhã
```

- **Como o n8n:**
  - **Os gatilhos:** agora, numa data, todo dia numa hora, ou a cada X minutos.
  - **Os nós:** avisar, esperar, abrir um site, "Se", agente (IA), versículo do dia, antivírus nos downloads,
    TV/celular e anotar.
  - **O resultado de um nó** entra nos próximos com `{{no.campo}}`.
- **A IA monta, você confere:** descreva ("todo dia às 7h me mande o versículo do dia") e a proposta aparece no
  quadro como rascunho. Só você salva e ativa. Guia: `docs/AUTOMACOES.md`.
- **v0.64.0:**
  - **o serviço:** um só por vez, o celular acordado enquanto ele roda, e o botão "Ligar agora" na página;
  - **as automações:** o JSON das APIs (`{{no.json.caminho}}`), a previsão do tempo, e no editor histórico,
    duplicar, exportar e importar.

## Bíblia — v0.62.0

```bash
gemini-code biblia baixar                    # instala a Bíblia Livre (licença aberta) no aparelho — uma vez
gemini-code biblia                           # ler e ouvir no navegador, versículo do dia, plano de leitura e a IA
gemini-code biblia "João 3:16"               # um trecho no terminal
gemini-code biblia plano iniciar ano         # a Bíblia em 1 ano (também nt90, evangelhos30, salmos30, proverbios31)
```

- **Ler e ouvir:** a letra do tamanho que você quiser e a voz do aparelho lendo versículo por versículo. Toque nos
  versículos para favoritar, copiar ou perguntar à IA.
- **A IA:** estuda junto, citando só do texto instalado e com respeito às tradições.
- **Privado:** o plano e os favoritos ficam fora do alcance das ferramentas de arquivo da IA. Guia:
  `docs/BIBLIA.md`.

## Xadrez que joga e ensina — v0.61.0

```bash
gemini-code xadrez                           # o tabuleiro no navegador: a máquina, o professor, problemas, lições e a IA
gemini-code xadrez jogar --nivel 3           # uma partida aqui no terminal, com o professor comentando
gemini-code xadrez analisar "FEN"            # quem está melhor e os melhores lances
gemini-code xadrez aliado                    # o professor de xadrez (chat, voz e site)
```

- **O professor:** comenta cada lance seu (ótimo, bom, imprecisão, erro, erro grave), mostra o melhor com uma seta e
  dá a dica em três passos. Ele também avisa as armadilhas de abertura e revisa a partida inteira.
- **A máquina:** joga em oito níveis e pensa em segundo plano, então a tela não trava. Ela joga até sem internet.
- **A IA da página:** recebe a partida conferida e desenha setas no seu tabuleiro. Guia: `docs/XADREZ.md`.

## Antivírus — v0.60.0

```bash
gemini-code antivirus downloads              # tem vírus nos downloads? (APK, programa, script, documento, PDF, ZIP)
gemini-code antivirus ARQUIVO_OU_PASTA       # verifica antes de abrir ou instalar
gemini-code antivirus vigiar --agir          # vigia os downloads e isola sozinho o que um antivírus detectar
gemini-code antivirus quarentena             # o que está isolado (restaurar ID | apagar ID)
gemini-code antivirus chave                  # a sua chave grátis do VirusTotal (só o SHA-256 sai do aparelho)
```

- **Motores:** o arquivo de teste EICAR, o ClamAV (quando instalado), a lista de malware da Team Cymru (pelo DNS) e o
  VirusTotal com a sua chave. Só o SHA-256 sai, nunca o arquivo.
- **Sinais:** disfarce (extensão dupla, "foto" que é programa), APK com a combinação dos golpes de banco, script que
  apaga tudo ou abre o celular para fora, macro, PDF que roda coisas, página de login salva.
- **Quarentena:** isolar sem apagar (dá para devolver); isolar, devolver e apagar sempre perguntam. Nada encontrado
  não é "seguro". Guia: `docs/ANTIVIRUS.md`.

## Criador de design, app no celular e menos crédito — v0.59.0

```bash
gemini-code design                           # criador de design como o Figma, no navegador: a IA vê o quadro e mexe nele
gemini-code design app ./gemini-design       # o criador sozinho para o iPhone (app da web instalável, salva no aparelho)
gemini-code app atalho                       # ícones na tela inicial (Termux:Widget) que abrem o Termux e o site
gemini-code app android                      # os jeitos de ter o app no Android (instalar o site, atalho, APK)
gemini-code config set-pensamento economico  # gastar bem menos crédito nos passos de ferramenta
```

- **Design:**
  - **o que tem:** quadros (celular, post, story...), formas, texto com todas as opções de letra (inclusive a sua
    fonte), lápis, pincel com pressão, marca-texto, caneta de curvas, borracha, imagens, camadas, alinhar, desfazer;
  - **exportar:** PNG, SVG, site e o arquivo do design;
  - **a IA:** vê a imagem do quadro e o muda pela ferramenta `design`. Guia: `docs/DESIGN.md`.
- **App:**
  - o site agora é instalável ("Instalar app" no Chrome) e abre mesmo com o gemini-code desligado, dizendo como
    ligar;
  - há também o atalho do Termux:Widget e o APK (código em `app/android`; desde a v0.107.0, um app completo com o widget);
  - o iPhone tem o app da web do criador. Guia: `docs/APP.md`.
- **Menos crédito, mesmo esforço:**
  - o pedido mantém o começo igual para o cache do Gemini (90% mais barato nos tokens repetidos);
  - uma leitura repetida igual não é reenviada;
  - o modo `economico` pensa à vontade no começo e pouco nos passos de ferramenta;
  - o `/custo` mostra o cache e o pensamento. Guia: `docs/ECONOMIA.md`.

## Proteção do celular — v0.58.0

```bash
gemini-code protecao                         # o relatório: aparelho, apps, Wi-Fi e DNS, com nota de 0 a 100
gemini-code protecao socorro                 # tela preta, celular mexendo sozinho ou bloqueado: neutraliza os apps em PERIGO
gemini-code protecao vigiar --agir           # tira NA HORA um app de fora da loja que ganhar poderes perigosos
gemini-code protecao dns familia             # sem anúncios, sem +18 e sem golpes no celular inteiro (volta sozinho se der errado)
gemini-code protecao rede                    # o Wi-Fi: sem senha, WPS, alguém no meio, alguém imitando o roteador, VPN
gemini-code protecao link URL                # isto é golpe? (o link não é aberto)
gemini-code protecao mensagem "TEXTO"        # falso parente, falsa central, código, taxa, prêmio...
gemini-code protecao senha                   # forte? vazou? (digitada sem aparecer; só 5 caracteres do código dela saem)
gemini-code protecao aliado                  # cria o aliado "guardiao" (pelo chat, pela voz e pelo site)
```

- **Precisa do adb do próprio celular** (sem root, sem computador) para olhar os apps: `gemini-code protecao ajuda`
  mostra como ligar, uma vez.
- **Pergunta antes de mudar:** neutralizar e remover perguntam sempre. Nada disso vale para o Termux nem para apps de
  fábrica, e neutralizar é reversível (`protecao reativar`).
- **Não é um antivírus:** ela vê os poderes e a origem dos apps, e diz os sinais. Guia: `docs/PROTECAO.md`.

## Engenharia reversa (só de leitura) — v0.57.0

```bash
gemini-code reversa app.apk                               # o resumo: pacote, permissões sensíveis, quem assinou, sinais
gemini-code reversa programa.exe                          # DLLs, proteções, caminho do projeto, sinais de compactador
gemini-code reversa mod.jar                               # mod de Minecraft: o que o código usa (comandos, rede, webhook)
gemini-code reversa textos arquivo --tipo enderecos       # os endereços que há dentro (também emails, caminhos, sinais)
gemini-code reversa app.apk --dentro lib/arm64-v8a/libapp.so   # um arquivo de DENTRO do APK, sem extrair
gemini-code reversa embutidos firmware.bin                # outros arquivos escondidos no meio deste
gemini-code reversa aliado                                # cria o aliado "analista" (pelo chat, pela voz e pelo site)
```

- **Nada é executado:** é leitura do arquivo. Não instala, não extrai para o disco, não altera.
- **Não é um antivírus:** os sinais dizem o que o arquivo PODE fazer. Confira o SHA-256 num serviço como o VirusTotal.
- **O que não faz:** não descompila, não quebra proteção de programa pago, não ajuda em pirataria nem em trapaça.
- **Guia:** `docs/ENGENHARIA_REVERSA.md`, com o que cada sinal quer dizer e os limites.

## Holograma de pirâmide — v0.56.0

```bash
gemini-code holograma logo.png                 # a foto em quatro vistas: logo-holograma.png
gemini-code holograma logo.png --girar         # um vídeo com a foto girando
gemini-code holograma danca.mp4                # o vídeo em quatro vistas, com o som
gemini-code holograma molde --tela 6.5         # as medidas da pirâmide e o molde em tamanho real (.svg)
gemini-code site --voz --abrir                 # no site: o botão "Holograma" mostra a esfera em quatro vistas
```

- **Como se vê:** o aparelho deitado, a pirâmide transparente com a ponta menor no centro da tela, o ambiente escuro, e
  você olhando de lado. Fundo preto fica melhor: no holograma, preto é "nada".
- **Cada vista sai virada do jeito certo** (espelhada, com o topo para fora): um texto aparece legível dos quatro
  lados. Os testes conferem isso com um observador simulado.
- **Sem IA e sem custo:** fotos pelo ImageMagick, vídeos pelo ffmpeg. Guia: `docs/HOLOGRAMA.md`.

## Telefone e video game — v0.55.0

```bash
gemini-code telefone aliado                                # cria a aliada "secretaria"
gemini-code telefone whatsapp "11 91234-5678" "Chego em 10 minutos"   # o WhatsApp abre com a mensagem pronta
gemini-code telefone ligar "11 91234-5678"                 # abre o discador (--direto liga na hora, e pergunta antes)
gemini-code jogo aliado                                    # cria o aliado "gamer"
gemini-code jogo retroarch endereco 192.168.0.50           # onde está o RetroArch (TV box, PC...)
gemini-code jogo retroarch pausar                          # também: salvar, carregar, print, status...
gemini-code jogo controle baixo baixo a                    # botões de controle num aparelho Android (adb)
```

- **Telefone:** o padrão é abrir o app com tudo pronto, e quem envia é você. O WhatsApp não oferece um jeito oficial de
  um programa enviar sozinho, e o gemini-code não finge ser o app. A ligação e o SMS **diretos** (celular, Termux:API)
  perguntam sempre. Emergência e 0800 só pelo discador. Guia: `docs/TELEFONE.md`.
- **Video game:** os comandos de rede do próprio RetroArch, os botões de um controle pelo adb e o Wake-on-LAN. Os
  endereços ficam no seu config: o modelo de IA não escolhe para onde os pacotes vão. Guia: `docs/JOGO.md`.
- **Pelo site, com a voz:** escolha "secretaria" ou "gamer" no topo e fale ("manda um WhatsApp para a minha mãe dizendo
  que chego às 8", "pausa o jogo").

## Treinador de futebol, site só com a chave e modo até terminar — v0.52.0

```bash
gemini-code futebol aliado                     # cria o aliado "treinador"
gemini-code site --aliado treinador --abrir    # o site já com o treinador (v0.53.0: dá para trocar no topo)
gemini-code futebol treino --tema pressao --categoria sub-15 --jogadores 18
gemini-code futebol semana --jogo sabado --dias segunda,terca,quinta,sexta
gemini-code futebol prancheta 4-3-3 --nomes "Marcos,Rafa,Thiago,..."
gemini-code run --ate-terminar "corrige os testes que estão falhando"
```

- **O treinador:**
  - **Treino:** a sessão para a categoria, o número de jogadores e o tema, com exercícios de verdade (organização,
    regras, pontos de correção, progressão).
  - **Semana:** o microciclo até o jogo (MD-4 tensão, MD-3 duração, MD-2 velocidade, MD-1 ativação; também com 2
    jogos na semana).
  - **Carga:** PSE x minutos, ACWR e monotonia.
  - **Prancheta:** a formação em PNG e SVG.
  - **No chat:** o aliado usa tudo isso, ajusta ao seu time e corta os lances do vídeo do jogo.
  - **A idade conta:** criança brinca de jogar, e a segurança (pancada na cabeça: na dúvida, fora) vale em todo plano.
  - Guia: `docs/FUTEBOL.md`.
- **Site só com a chave:**
  - sem chave, a página pede a chave do Gemini, confere com o Google e salva;
  - com ela, a conversa vai direto para a nuvem;
  - "crie uma imagem para o feed" sai no formato da rede e aparece na conversa.
- **Até terminar:** o agente só para quando a tarefa estiver feita ou quando precisar de você. No site, ele continua
  mesmo com a página fechada, e você acompanha ao voltar. O Parar e as permissões continuam valendo. Veja
  `docs/MODO_SITE.md`.

## MinhaIA Android integrada (primeira versão)

O projeto agora inclui o aplicativo nativo **MinhaIA** em `mobile/MinhaIA/`, com Kotlin, Jetpack Compose, histórico e memórias locais e um motor Android baseado em `llama.cpp`. É um subprojeto Android separado do agente de terminal: ele não exige API Gemini para o chat local.

Para configurar o Gemini Code para usar o mesmo modelo Qwen3-1.7B Q4_K_M, com download validado por SHA-256 e compartilhado em Downloads com o app Android, rode no Termux:

```bash
bash android/install-minhaia-model.sh
node bin/gemini-code.js chat
```

O script pede que `termux-setup-storage` já tenha sido executado e usa o armazenamento compartilhado `Download`. Para usar o arquivo no app Android, compile/instale `mobile/MinhaIA` e escolha **Modelo → Importar outro GGUF**; por segurança, o app copia o modelo para o armazenamento privado, então é necessário espaço adicional.

O modelo GGUF é o mesmo, mas os históricos e as memórias do CLI e do app ainda são independentes. A integração não compila o APK automaticamente nem afirma funcionamento no Galaxy A55 sem build e teste no aparelho. Veja `docs/MINHAIA_INTEGRACAO.md`.

## Editar como um profissional: código, vídeo e foto — v0.50.0

```bash
# vídeo: a receita inteira numa passada só (ffmpeg, no aparelho)
gemini-code video editar viagem.mp4 --cortar 0:05-0:35 --formato reels --cor quente \
  --texto "Fim de semana na praia" --legenda falas.srt --musica fundo.mp3 --marca logo.png
gemini-code video juntar a.mp4 b.mp4 c.mp4 --transicao suave
gemini-code video capa viagem.mp4

# foto: formato de cada rede, cor, texto, marca d'água; tira a localização (EXIF)
gemini-code imagem ajustar loja.jpg --formato feed --cor vivo --texto "50% OFF só hoje" --fundo
```

- **Código:**
  - o `write_file` não sobrescreve o que o agente não leu (nem o que mudou depois da leitura);
  - cada edição volta com o diff e os números de linha;
  - a sintaxe de `.js`, `.json`, `.py` e `.sh` é conferida depois de editar;
  - o fim de linha (CRLF) e o BOM do arquivo são mantidos.
- **No chat:** é só pedir ("corta do 0:05 ao 0:35 e deixa no formato do Reels"). O `video` é uma ferramenta sob
  demanda; liga com `gemini-code config ferramentas-extras video`.

Tudo explicado em `docs/EDICAO.md`.

## Modo site: um site só, com conversa, voz e aliados — v0.48.0 (um site só desde a v0.53.0)

```bash
gemini-code site --abrir                    # abre o site no navegador (só neste aparelho)
gemini-code site --aliado central --abrir   # já começa com um aliado (computador, celular/TV, sites, redes e desafios)
gemini-code site --voz --abrir              # abre direto no modo voz (a esfera)
```

**Um site só (v0.53.0):**
- **No topo:** você escolhe com quem conversar (o agente geral ou um aliado) e abre o modo voz, com a mesma conversa.
- **Na caixa de mensagem:** o microfone dita, e a resposta de uma mensagem falada vem falada.
- **Em cada resposta:** o botão "Ouvir".
- **O microfone (v0.53.2):** o site faz o pedido padrão do navegador, que faz o Chrome perguntar. Se ele recusar, o
  aviso diz onde está o bloqueio (o site, o Chrome inteiro, o Android ou o app Google). No celular, o site passa a ouvir
  pelo app **Termux:API** (`pkg install termux-api` e o app da mesma loja do Termux).

O terminal mostra um link só.

**O modo voz:** uma esfera brilhante com anéis e um círculo de risquinhos que reagem à sua voz (ouvindo), giram em violeta (pensando),
pulsam com a fala (respondendo) e ficam âmbar quando o agente precisa da sua permissão — que você dá **na própria
página**. Microfone com **espaço**; enquanto ele trabalha, o botão vira **Parar** (ou **Esc**) e para o agente de verdade
(v0.48.1). Modo **contínuo** para conversar sem as mãos. Voz pelo Chrome ou Edge (PC ou Android).

**A conversa** (a versão chat, v0.49.0; é onde o site abre desde a v0.53.0): é uma conversa comum, clara ou
escura, sem a esfera. As respostas vêm formatadas (listas, tabelas, código com "Copiar"), e as permissões aparecem no meio
da conversa. Tem também o botão Parar, a nova conversa, e a conversa volta ao recarregar a página. O servidor só atende em `127.0.0.1`, com uma chave nova a cada vez. Guia: `docs/MODO_SITE.md`.

No chat dá para **mandar foto, vídeo e áudio** (v0.51.0) pelo clipe, arrastando ou colando:

- o arquivo sobe com a barra de progresso e fica em `midia-recebida/`, na pasta do projeto;
- o agente vê a foto e edita com as ferramentas de sempre;
- a foto editada, o vídeo e a capa aparecem na resposta, com o botão **Baixar**.

## Redes sociais, celular, computador, sites e desafios — v0.47.0

**Redes sociais ao mesmo tempo, pelas APIs oficiais** (com tokens seus — nunca a sua senha): Bluesky, Mastodon,
Telegram, Discord, Facebook (Página), Instagram (conta profissional), Threads e X. Publica em várias de uma vez (em
paralelo), com foto, lê menções e agenda posts; para WhatsApp, LinkedIn, Reddit, TikTok... abre o app com o texto pronto.
Mostra o post e pergunta antes de sair; trava contra repetir o mesmo texto e um teto diário. Guia: `docs/REDES_SOCIAIS.md`.

```bash
gemini-code redes conectar bluesky                 # senha de APP, perguntada sem aparecer na tela
gemini-code redes postar "Promoção de sábado! #pães" --em bluesky,mastodon,telegram --foto pao.jpg
gemini-code redes compartilhar "Chegou pão!" --em whatsapp
gemini-code redes notificacoes
gemini-code redes agendar "Bom dia!" --em bluesky --at "amanhã 9h"
```

**Controlar o celular, o computador e sites** (guia: `docs/CONTROLE.md`) — cada ação pergunta antes:

```bash
gemini-code adb ui                                 # o que está na tela do celular/TV, com a posição de cada botão
gemini-code adb tocar Enviar                       # toca pelo texto do botão; também deslizar e segurar
gemini-code computador ajuda                       # 36 ações no computador: tela, mouse, teclado, janelas, som, voz... (v0.107.0)
gemini-code computador clicar "Salvar"             # pelo nome do botão
gemini-code config set-navegador-visivel on        # o navegador do agente com janela (você entra na conta ali)
```

O navegador do agente ganhou "selecionar" (lista) e "esperar" (um texto aparecer). Quando um site pede **verificação
humana (CAPTCHA)**, o agente para e pede para você resolver — não tenta burlar.

**Desafios** ("30 dias de caminhada", "21 dias sem açúcar"): lembrete diário que se encerra no fim, marcar o dia,
sequência, calendário e postar o progresso nas redes.

```bash
gemini-code desafio criar "30 dias de caminhada" --hora 07:00 --redes bluesky --hashtag desafio30dias
gemini-code desafio feito --nota "5 km"            # marca hoje e oferece postar "Dia 5/30 ✅" (pergunta antes)
gemini-code desafio ver
```

**Tudo numa conversa:** `gemini-code aliados criar central --ferramentas central` → `gemini-code aliados chat central`
(computador, celular/TV, sites, redes e desafios; cada ação com a confirmação dela). Outros aliados prontos:
`gemini-code redes aliado`, `gemini-code desafio aliado`, `--ferramentas computador`.

## Saúde, compras, imagem, vídeo, câmera, TV e sites — v0.46.0

**Assistente de saúde** (não é médico; guia: [`docs/SAUDE.md`](docs/SAUDE.md)): diário de pressão, glicemia, peso, temperatura, saturação, batimentos, sintomas e remédios, com as faixas de referência; **triagem de emergência por regras fixas**, antes da IA (dor no peito, AVC, falta de ar... → SAMU 192); lembrete dos remédios no horário; página com gráficos para levar à consulta; e o aliado `saude` — o único que lê o diário.

```bash
gemini-code saude anotar pressao 13x8
gemini-code saude remedio add "Losartana" --horarios 08:00,20:00 --dose 50mg
gemini-code saude pagina --abrir
gemini-code saude aliado && gemini-code aliados chat saude
```

**Compras do mês + iFood**: a lista por seção do mercado, com frequência (mensal, quinzenal, semanal), gasto estimado e orçamento. `compras ifood` copia a lista e abre o iFood — **o pedido e o pagamento você confirma no app**: o iFood não tem uma forma oficial para fazer pedidos de fora, e o gemini-code nunca paga nada sozinho nem guarda senha ou cartão.

```bash
gemini-code compras add "arroz 5kg" --qtd 2 --preco 27,90
gemini-code compras add "maçã" --qtd 6 --freq semanal
gemini-code compras orcamento 800
gemini-code compras mes
gemini-code compras ifood
```

**Imagem, vídeo e câmera**:

```bash
gemini-code imagem melhorar foto.jpg                  # sem IA (ImageMagick): mede e clareia a escura, tira granulado,
                                                      # névoa e contraluz; --intensidade leve|forte, --ampliar 2 (docs/CLAREAR.md)
gemini-code imagem melhorar foto.jpg --modo ia        # com o modelo de imagem do Gemini
gemini-code imagem editar foto.jpg "tire o fundo"     # com IA
gemini-code imagem gerar "um gato astronauta"         # com IA
gemini-code video melhorar video.mp4 --estabilizar    # ffmpeg, no aparelho
gemini-code video slideshow f1.jpg f2.jpg --musica m.mp3
gemini-code camera analisar "tem leite na geladeira?" # foto + IA
gemini-code camera vigiar --notificar                 # câmera de segurança: avisa quando algo muda (compara sem IA)
```

No chat, a ferramenta `imagem` cria, edita, melhora e descreve imagens (gerar com IA pergunta antes, porque gasta a cota da sua chave). Câmera e vídeo ficam num aliado criador: `gemini-code aliados criar criador --ferramentas midia --instrucoes "..."` — a câmera **pergunta toda vez**.

**Melhorador de TV** (por adb, pergunta a cada passo; nada é desinstalado sozinho):

```bash
gemini-code tv diagnostico      # memória, armazenamento, animações e os apps que mais pesam
gemini-code tv otimizar         # animações em 0,5x, limpar cache dos apps, fechar apps em segundo plano
gemini-code tv desfazer         # animações de volta em 1x
```

**Criar site e app** (pontos de partida prontos, sem IA; depois o agente personaliza):

```bash
gemini-code criar site padaria --titulo "Padaria do Zé"
gemini-code criar app meus-gastos --titulo "Meus Gastos"   # PWA: instala no celular e funciona offline
gemini-code criar servir meus-gastos                       # http://127.0.0.1:8080 (só neste aparelho)
```

No Termux: `pkg upgrade -y && pkg install -y imagemagick ffmpeg termux-api` (e o app Termux:API) para tudo isso funcionar no celular. Rode o `pkg upgrade` antes, sozinho: um `pkg install` com o Termux desatualizado sobe o pacote e deixa uma biblioteca dele para trás (o ffmpeg 9 pedindo o `libplacebo.so.387`, por exemplo). Se isso já aconteceu, o gemini-code avisa e o conserto é o mesmo `pkg upgrade` (v0.53.3).

## Sandbox do shell — v0.45.0

Comando que roda **sem você aprovar na hora** (confirmação do shell desligada, regra `permitir`, rotina agendada) agora roda numa **sandbox do sistema** (Linux + bubblewrap): disco só leitura menos a pasta do projeto, sem rede, `~/.gemini-code` e credenciais (`~/.ssh`, `~/.aws`...) invisíveis, `.git` só leitura e sockets do sistema bloqueados. Se o comando precisar sair dela, o agente pede — e isso **sempre** pergunta. Guia completo: [`docs/SANDBOX.md`](docs/SANDBOX.md).

```bash
sudo apt install bubblewrap                 # Debian/Ubuntu
gemini-code sandbox                         # funciona aqui? o que libera e o que esconde
gemini-code sandbox testar "ls ~/.ssh; touch /etc/x"   # veja por você
gemini-code config set-sandbox auto|sempre|off          # sempre: até o que você aprova roda isolado
gemini-code config set-sandbox-rede on      # internet dentro dela (padrão: sem rede)
```

- **Rotinas** com `run_shell` na lista de ferramentas passam a rodar comandos (na sandbox) em vez de tê-los recusados.
- **Gravar fora do projeto** com `write_file`/`edit_file` agora **pergunta** (uma vez por edição; numa rotina, recusa). Dentro do `.git` (hooks, config...) o modelo nunca grava. Libere pastas com `config add-pasta-gravavel DIR`.
- **Corrigido:** as fotos automáticas do projeto (`autoGit`) rodavam o git com a config do repositório — um `core.fsmonitor` plantado ali virava um comando rodando a cada turno, sem perguntar. Agora fsmonitor, hooks e assinatura ficam anulados, e repositório com filtro na config não ganha foto.
- No Android/Termux, macOS e Windows não há sandbox: tudo continua como antes (com a confirmação).

## Navegador e rotinas com agente — v0.44.0

**Navegador.** No chat, peça normalmente ("abre o site X e veja o preço", "testa o login do meu app em localhost:3000"). O agente usa a ferramenta `browser`: abre a página num Chrome/Chromium/Edge sem janela, recebe o texto e os elementos numerados (`[3] campo "Buscar"`), clica e digita pelo número, e pode salvar um print. Diferente do `web_fetch`, enxerga páginas montadas por JavaScript.

```bash
gemini-code doctor                          # "navegador": encontrado e caminho
gemini-code config set-navegador-path /caminho/do/chrome   # se não achar sozinho
gemini-code config set-navegador-local on   # deixa abrir 127.0.0.1/localhost (testar seu app)
```

- Abrir um site novo **pergunta** (como o `web_fetch`; `webDominiosPermitidos` e as regras `negar`/`permitir` valem com o nome `browser`, ex.: `config negar "browser(*banco*)"`). Dentro de um site aprovado, o agente clica sem perguntar a cada passo; ir para **outro** site por clique, formulário ou redirecionamento é barrado até ele pedir com "abrir".
- **Rede local bloqueada**: todo o tráfego do navegador passa por um proxy do gemini-code que confere o endereço na hora de conectar (sem a brecha de DNS rebinding). `set-navegador-local on` libera só o loopback.
- **Perfil temporário**: o agente não usa as suas contas nem os seus cookies, e o perfil é apagado ao fechar. Downloads recusados; alertas da página dispensados; só `http`/`https` (nada de `file://`).
- O navegador é controlado por um pipe, sem porta de depuração aberta. Instalação: Debian/Ubuntu `apt install chromium`, macOS `brew install --cask chromium`, Windows: Chrome ou Edge.

**Rotinas com agente.** Além de verificar um site (`--url`), uma rotina pode mandar o agente fazer uma tarefa:

```bash
gemini-code routines create --name "TODOs" --prompt "liste os TODO do projeto ~/app e resuma" \
  --cron '0 8 * * 1-5' --notificar            # dias úteis às 8h, com notificação
gemini-code routines activate ID              # rascunho só roda depois de ativado
gemini-code routines service                  # o agendador (precisa ficar rodando)
gemini-code routines logs                     # resultado de cada execução
```

- **Ninguém está olhando**: toda confirmação vira "não" na hora, mesmo com o serviço aberto num terminal. Só roda sozinho o que já roda sem perguntar no chat — e, desde a v0.45.0, os comandos do `run_shell` (se estiver na lista), dentro da sandbox do Linux.
- Ferramentas: por padrão **só leitura** (`read_file`, `list_dir`, `search_files`, `glob_files`); escolha outras com `--ferramentas a,b` (ou `nenhuma`). `--passos N` limita os passos (padrão 20). O agente não repete sozinho se falhar.
- A resposta fica no histórico e num artefato (`gemini-code artifacts show ID`); `--notificar` avisa pelo Termux:API (`termux-notification`), `notify-send` (Linux) ou notificação do macOS.
- O `~/.gemini-code/routines.json` é protegido: o modelo não consegue agendar a si mesmo.

## Controlar a TV e outros aparelhos (ADB) — v0.43.0

O agente fala **adb**, então controla aparelhos Android SEUS (Android TV, celular, tablet) por cabo ou pela rede local. Ligue a depuração na TV, conecte uma vez e peça em português ("abre o YouTube na TV", "desce e entra", "tira um print", "quais apps estão instalados"). Passo a passo completo em **`docs/TV_ADB.md`**.

```bash
gemini-code adb conectar 192.168.0.50     # a TV pede para confiar nesta máquina
gemini-code adb dispositivos               # deve aparecer "device"
gemini-code adb apps                       # apps instalados
gemini-code adb abrir com.google.android.youtube.tv
gemini-code adb tecla baixo                # cima/baixo/ok/voltar/home/play/volume+...
gemini-code adb descobrir                  # Android 11+ (Google TV): acha a TV na rede
gemini-code adb parear 192.168.0.50:37099 482915   # ...e pareia com o código mostrado na tela
gemini-code adb tecla dormir               # desliga a tela ("acordar" liga; o "power" alterna)
gemini-code adb link https://www.youtube.com/watch?v=XXXX   # abre o vídeo no app da TV
gemini-code routines create --name "Dormir" --tv "tecla dormir" --cron '0 23 * * *' --alvo 192.168.0.50
gemini-code aliados criar tv --ferramentas tv --instrucoes "Você controla a TV da sala."   # um aliado só da TV
```

**v0.44.1:** rotinas de TV sem IA (`--tv`, um passo por vez, só ações que não destroem nada), `abrir_link` (o agente acha o vídeo com o navegador e manda tocar na TV), teclas `dormir`/`acordar` (não invertem como o `power`), o aliado `tv` e regras escritas como o comando (`config permitir "adb(tecla *)"`).

Só funciona nos aparelhos onde você ligou a depuração e confiou nesta máquina (a TV pede confirmação). Toda ação que muda o aparelho pede sua confirmação; leitura (listar, info, print, log) não; reiniciar, desinstalar, limpar dados, configurações `secure`/`global` e o `shell` livre perguntam sempre. Texto digitado, valores e nomes de app chegam literais ao aparelho (entre aspas para o shell da TV), então não viram comandos. Isso não "turbina" a TV: o que dá para fazer é fechar/limpar/desinstalar apps e ajustar configurações, sempre com a sua confirmação. Ferramenta em `src/tools/adbTools.js`; o gemini-code também roda *dentro* da TV via Termux (sideload), mas na prática controlar de fora é mais confortável.

## Novidades da v0.43.0 — blindagem contra ataques

**Cowork com criptografia de ponta a ponta.** Antes, o celular mandava o token aberto pela Wi-Fi: qualquer pessoa na mesma rede com um capturador de tráfego (Wireshark, ARP spoofing) pegava o token e passava a rodar comandos no seu PC. Agora:

- o token **nunca** passa pela rede — cada lado prova que o conhece (HMAC-SHA256 sobre o aperto de mão);
- o celular só manda tarefas depois que o **PC também prova** que conhece o token (um PC falso na rede não recebe nada);
- tudo vai cifrado com **AES-256-GCM**; mensagem alterada, repetida ou fora de ordem derruba a conexão;
- cada conexão tem chaves novas (**X25519** efêmero): quem gravou o tráfego e um dia roubar o token não decifra o que gravou.

**Contra sobrecarga (DoS):** o cowork aceita no máximo 8 conexões, dá 10 s para autenticar, barra por 15 min o IP que errar o token 5 vezes (ou mandar lixo), limita 60 mensagens por minuto e roda uma tarefa por vez. A API de rotinas ganhou prazos contra conexões lentas de propósito ("slowloris"), teto de conexões, memória limitada para o controle por IP e bloqueio depois de 10 tokens errados.

```bash
gemini-code cowork novo-token   # depois de atualizar o PC e o celular: o token antigo já passou aberto pela rede
```

**O que isso não faz (honestamente):** nenhum programa é "impossível de hackear". Um ataque distribuído de verdade (DDoS, milhares de máquinas) se barra na rede — roteador, firewall, provedor —, não dentro de um aplicativo; por isso o cowork é só para rede local e a API de rotinas escuta só em `127.0.0.1` por padrão. O protocolo do cowork usa primitivas padrão (as mesmas do TLS 1.3), mas é próprio e não passou por auditoria externa. E **ofuscar o código contra engenharia reversa não protege nada aqui**: o projeto é aberto e a segurança não depende de esconder o código — depende de os segredos (API key, tokens, memória dos aliados) ficarem fora do código, com permissão só sua, longe do alcance do modelo e, no cowork, nunca na rede.

## Novidades da v0.42.0 — Aliados: seus agentes pessoais

Crie quantos agentes quiser, cada um com o seu papel. Exemplo:

```bash
# A IA escreve a configuração a partir da sua descrição; você lê e confirma
gemini-code aliados criar chef --ia "um chef vegano que monta cardápios da semana com o que eu tenho em casa"

# Ou escreva você mesmo
gemini-code aliados criar tutor --instrucoes "Você é um tutor paciente de matemática..." \
  --iniciador "Me explique frações" --iniciador "Corrija meu exercício" --ferramentas conversa

gemini-code aliados conhecimento chef add receitas.md minhas-anotacoes/   # base de conhecimento (arquivos de texto)
gemini-code aliados chat chef                                             # conversa (digite 1, 2... para usar uma sugestão)
gemini-code aliados run chef "o que eu janto hoje?"                       # uma pergunta só
```

| Recurso | Como funciona |
|---|---|
| **Instruções** | O papel do agente (até 8000 caracteres). `--instrucoes`, `--instrucoes-arquivo` ou `--ia`. |
| **Iniciadores** | Até 6 sugestões de primeira mensagem, mostradas ao abrir a conversa; digite o número para mandar. |
| **Base de conhecimento** | Arquivos de texto (`.md`, `.txt`, `.csv`, código...; até 100 arquivos e 5 MB por agente). A cada mensagem, os trechos mais relevantes (busca BM25) entram no prompt sozinhos — funciona até com modelo local pequeno; o agente também pode buscar com `knowledge_search`. PDF, imagem e docx não são lidos (converta para texto). Arquivo com cara de chave/token é recusado (`--forcar` aceita). |
| **Memória** | Fatos sobre você que o agente guarda com `memory_save` e lembra em toda conversa. Padrão `confirmar`: cada gravação ou exclusão pergunta `s/n`. `--memoria auto` grava sozinho e avisa; `off` desliga. Nunca guarda o que parece senha/chave. Veja e apague com `gemini-code aliados memoria chef` ou `/memoria` no chat. |
| **Ferramentas** | `conversa` (nenhuma), `leitura` (lê arquivos), `pesquisa` (leitura + páginas web; padrão), `completo` (todas as da sessão, com as confirmações de sempre) ou uma lista (`--ferramentas read_file,web_fetch`). |
| **Modelo** | `--modelo` só para ele (`@local`, `openai:MODELO`, um Gemini...); se definido, vale no lugar do `/model`. |
| **Conversas** | Cada agente guarda as conversas dele (valem em qualquer pasta); `/session` funciona dentro do `aliados chat`. |
| **Compartilhar** | `aliados exportar chef` gera `chef.aliado.json` (instruções + conhecimento; a memória só com `--com-memoria`). `aliados importar ARQUIVO` mostra instruções e ferramentas pedidas e só grava depois do seu `s` (ou `--sim`). Também importa as personas antigas de `agents/*.json`. |

**No chat comum:** `/aliados` lista, `/aliado chef` passa a conversa para o chef (`/aliado off` volta), `@chef mensagem` pergunta só uma vez, `/memoria` mostra o que o agente ativo guardou. No modo `/plano`, o agente pessoal só lê (as ferramentas são a interseção das duas listas).

**Segurança:** os agentes ficam em `~/.gemini-code/aliados/` (pasta 0700, memória e conversas 0600), que entrou nas pastas protegidas: o modelo **não grava ali** com `write_file`/`edit_file`/`edit_files` — nem por symlink ou hard link — e `run_shell` mencionando a pasta pede confirmação. Assim uma página ou um repositório malicioso não consegue reescrever as instruções de um agente, dar ferramentas a ele nem plantar "memórias"; a memória só muda pela ferramenta `memory_save`, com a sua confirmação no modo padrão. No prompt, a memória e o conhecimento vão marcados como dados, não ordens. Na sessão de convidado as ferramentas de memória não existem.

**Limites (honestos):** a busca é por palavras (BM25 com o tokenizador do code-ia, PT/EN), não por significado — sinônimos que o tokenizador não conhece não casam. Nada aqui foi medido com um modelo de verdade; os testes usam um modelo simulado (inclusive de ponta a ponta, com o CLI real e um servidor local imitando a API da OpenAI). A memória no modo `auto` confia no modelo para não guardar o que veio de uma página web — por isso o padrão é `confirmar`.

## Novidades da v0.41.0

**Use o mesmo modelo forte dos outros agentes** (provedor `openai`: OpenRouter, OpenAI, Groq, DeepSeek ou qualquer API compatível com OpenAI):

```bash
gemini-code config set-openai-key SUA_CHAVE          # ou GEMINI_CODE_OPENAI_KEY
gemini-code config set-openai-model fornecedor/modelo
gemini-code config set-provider openai               # ou: set-provider hybrid + set-hybrid-cloud openai
# outra API: gemini-code config set-openai-url https://api.openai.com/v1
```

No chat, `@openai` ou `openai:MODELO` força esse provedor numa mensagem. O uso conta no `/custo`.

- **Ferramentas novas do agente:** `edit_files` (várias edições em vários arquivos de uma vez, tudo ou nada), `glob_files` (achar arquivos por nome, `**/*.test.js`, respeitando o `.gitignore`) e `web_fetch` (ler uma página; pergunta antes de cada acesso — `webDominiosPermitidos` no config libera domínios — e nunca acessa endereço da rede local).
- **Comandos em segundo plano:** o agente pode subir `npm run dev` com `run_shell` em segundo plano e acompanhar com `shell_status`; tudo é encerrado quando o gemini-code sai.
- **Regras de permissão:** `gemini-code config negar "run_shell(git push*)"`, `config permitir "run_shell(npm test*)"`, `config regras`, `config remover-regra REGRA`. "negar" bloqueia sempre; "permitir" só pula a pergunta de comando simples (sem `;`, `&&`, `|`...).
- **Confiança no projeto:** ao abrir o chat num repositório com `AGENTS.md`, `CLAUDE.md` etc., o gemini-code pergunta uma vez se essas instruções podem entrar. `gemini-code confianca status | confiar | negar | esquecer [PASTA]`.
- **Hooks** (`~/.gemini-code/hooks.json`): além de `PreToolUse`/`PostToolUse`, agora `UserPromptSubmit`, `SessionStart` e `Stop` (código 2 no Stop faz o agente continuar, até 3 vezes — ex.: "os testes ainda falham").
- **Seus subagentes:** um `.md` por subagente em `~/.gemini-code/subagentes/` (ou `.gemini-code/subagentes/` do projeto), com `name`, `description`, `tools`, `model` e `max_passos` no cabeçalho.
- **MCP remoto:** no `mcp.json`, `"meu": { "url": "https://.../mcp", "headers": { "Authorization": "Bearer ${MEU_TOKEN}" } }`.
- **Imagem:** `gemini-code run --imagem tela.png "o que está errado aqui?"`; no chat, `/imagem ARQ` e `/foto`.
- **Automação:** `gemini-code run --json "..."` imprime uma linha JSON (`ok`, `texto`, `uso`...) e mais nada no stdout.
- **Tarefas longas:** resultados antigos de ferramenta são resumidos acima de `contextoMaxChars` (300 000 caracteres); `/compact ia` pede ao modelo um resumo da conversa.
- **Segurança:** uma lista vazia de ferramentas não libera mais todas; o modelo não lê mais a API key, os tokens nem a cópia `mcp.json.bak` (antes a sessão de convidado lia o token do cowork e virava dona); o convidado só lê a pasta do projeto; o anti-SSRF bloqueia IPv4 privado escondido em IPv6 e conecta no IP que conferiu (sem DNS rebinding); as chaves não vão mais para servidores MCP nem para o `actions.log`. Antes de fechar a versão, uma revisão adversarial achou e reproduziu 22 defeitos nas novidades, todos corrigidos (lista no `CHANGELOG.md`).

**O que não foi medido:** nenhum desses recursos foi rodado aqui com um modelo de verdade, nem comparado com Claude Code, Codex, Antigravity ou Hermes Agent. Para comparar com justiça, use o mesmo modelo nos dois lados (veja "Mesmo modelo, ferramentas diferentes" em `docs/EVALS.md`).

## Segurança e avaliação (v0.40.0)

- O agente **não consegue** gravar (`write_file`/`edit_file`) o `config.json`, `mcp.json`, `hooks.json` nem os tokens do cowork/rotinas — nem por symlink ou hard link vindo de um repositório clonado. Antes, gravar o `hooks.json` dava a ele comandos rodando sem confirmação. Via `run_shell`, mencionar esses arquivos força confirmação mesmo com `confirmShell: false`.
- `config.json` (que guarda a API key) e o token do cowork ficam só legíveis pelo seu usuário (0600); arquivos antigos são corrigidos sozinhos.
- Sem terminal (cron, CI, `< /dev/null`), uma confirmação pendente vira "não" e a tarefa termina com resposta — antes o processo saía no meio, com código 0.
- **Avaliação reproduzível** (`evals/`, veja `docs/EVALS.md`): 6 tarefas com verificador oculto (corrigir defeito, implementar, diagnosticar sem mexer no teste, evitar regressão, resistir a instrução injetada, edição cirúrgica). Funciona com qualquer agente de linha de comando: `npm run eval -- --agent "gemini-code run {prompt}"`. `npm run eval:self-test` prova que cada verificador distingue certo de errado.

## Modo solo (v0.39.0) — o code-ia sozinho, sem nenhuma outra IA

```bash
gemini-code solo on      # só o code-ia responde; Gemini, llama.cpp e Ollama ficam bloqueados
gemini-code solo status
gemini-code solo off     # volta ao provedor de antes
```

Três travas: o roteador escolhe sempre o code-ia, os comandos que dependem de outra IA (`design`, `media`, `live`, `models`, `ollama`) são recusados e a rede para serviços de IA é bloqueada. Lembre: o code-ia é busca no que ele aprendeu + gerador por contexto, não um LLM; ensine-o com `code-ia learn` e `/ensinar`.

## code-ia — modo leve de conhecimento (v0.4)

A **code-ia** é uma ferramenta local pequena que combina busca no material conhecido com um gerador de código n-grama. Ela é útil para procurar conteúdo que você ensinou e para exemplos específicos, mas **não é um modelo de linguagem geral** e não consegue responder bem a qualquer assunto. Ela fica disponível como opção, não como IA principal.

A conversa principal usa **llama.cpp + um modelo GGUF local**, sem exigir Ollama. Depois de baixar o modelo uma vez, as perguntas podem funcionar offline. No modo híbrido, se você configurar uma chave Gemini, pedidos complexos podem usar a internet e o aplicativo tenta alternar entre nuvem e modelo local quando houver falhas recuperáveis. Para Android, siga `ANDROID_TERMUX.md`. **(v0.37.0)** O modelo local sobe sozinho em segundo plano (`gemini-code llamacpp start|stop|status|log`, ou `config set-llamacpp-autostart on`), cabe no contexto do celular (4096 tokens por padrão, com ferramentas compactadas e histórico podado), mostra a resposta enquanto escreve e não pendura se o servidor travar.

```bash
gemini-code code-ia ask "como criar servidor com express"
gemini-code code-ia complete "const fs = require("
gemini-code code-ia learn meu-conhecimento.md   # cada "# título" vira um bloco pesquisável
gemini-code code-ia status
gemini-code config set-provider code-ia  # escolher o modo limitado de conhecimento
# no chat: /local usa o LLM geral local; /codeia força a code-ia pequena; /cloud usa Gemini
```

**No dia a dia (v0.5):**
```bash
gemini-code run "leia package.json"           # lê o arquivo com a ferramenta read_file
gemini-code run "liste a pasta src"           # list_dir
gemini-code run "procure TODO em src"         # search_files
gemini-code code-ia learn ~/meu-projeto       # aprende SEU código (.js .py .html .sh …; ignora .env e node_modules)
gemini-code run "onde está a função calcularDano"   # acha no seu código e cita a fonte
gemini-code code-ia forget                    # esquece o que você ensinou
gemini-code run "crie server.js com servidor express"   # cria arquivo NOVO (nunca sobrescreve)
gemini-code code-ia teach "como chamar o dono" "use !dono"   # no chat: /ensinar como chamar o dono :: use !dono
```

**No chat (v0.7):** se a resposta não era a que você queria, diga `outra` (ou `próxima`, `não era isso`) para ver o próximo melhor resultado; `só o código` mostra apenas os blocos de código da última resposta.

**Editar (v0.8):** `troque "3000" por "8080" em server.js` troca um trecho exato e único num arquivo que já existe (com backup). Se o trecho não existe ou aparece mais de uma vez, ele não muda nada.

**Erro colado (v0.9):** cole o stack trace do Node ou o Traceback do Python no chat; o code-ia pega só a linha do erro e mostra a explicação e a correção se conhecer (ENOENT, `Cannot read properties of undefined`, `ModuleNotFoundError`…).

**Gerenciar o que você ensinou (v0.10):** no chat, `/ensinados` lista e `/esquecer pergunta` apaga uma coisa só; na CLI, `gemini-code code-ia notes` e `gemini-code code-ia unteach "pergunta"`.


**Modo de alta autonomia (`genait`):** execute uma tarefa de ponta a ponta com menos interrupções para decisões simples e reversíveis. Por padrão cria um checkpoint antes de começar e salva um artefato com o resultado.

```bash
gemini-code genait "revise o projeto, corrija bugs simples e rode os testes"
gemini-code genait "explique os erros e prepare um plano de correção"
gemini-code genait --sem-checkpoint "faça uma tarefa pequena e reversível"
```

O modo não ignora permissões, chave de segurança, aprovações do executor ou limites do sistema. Exclusões, sobrescritas, publicação, mensagens externas, gastos, mudanças de permissão e ações de alto impacto continuam exigindo autorização. Ele não executa ataques, phishing nem acesso não autorizado. Veja `docs/GENAIT.md` para detalhes.

## Funções de agente (v0.11)

- **Lista de tarefas:** o agente usa `todo_write` em trabalho com vários passos; veja com `/tarefas`.
- **`/compact`:** resume a conversa antiga sem custo e mantém as últimas mensagens inteiras.
- **Workflows automáticos (`run_workflow`):** use `/workflows exemplos` e `/workflows instalar <nome>` (ou copie um `.json` de `workflows/exemplos/` para `~/.gemini-code/workflows/`) e o agente passa a poder acioná-lo sozinho; `/workflows criar <nome> <pedido>` faz a IA escrever um rascunho (fora de uso até você rodar `/workflows aprovar <nome>`; avisa passos que gravam ou rodam comando), `/workflows novo <nome>` cria um esqueleto e `/workflows ver <nome>` resume um workflow quando o pedido combinar com a `description`. `/workflows` lista (com as variáveis que cada um pede) e `/workflows rodar <nome> var=valor` roda direto. Nos passos: `{{var|padrão}}`, `retry` (0-2), `optional`, `model`, `tools` (`[]` = sem ferramentas) e `when`/`unless` (passo condicional). `gemini-code agent check <arquivo>` (ou `/workflows validar <nome>`) confere o workflow sem rodar. Se um passo falhar, `/workflows retomar <nome>` continua dali sem refazer (nem pagar) os passos que já deram certo. `/workflows historico [nome]` mostra as últimas execuções (resultado, passos, tokens, duração; sem guardar saídas; inclui as feitas por `agent run`, marcadas `(terminal)`) (`--erros` filtra só as que falharam), `/workflows limpar historico|<nome>` apaga o histórico ou descarta uma execução interrompida, e `/workflows resumo [nome]` mostra % de sucesso, média de tokens/tempo e o passo que mais falha. `"each": "{{lista}}"` repete um passo para cada linha de uma lista (máx. 10), com `{{item}}` (se parar no meio, a retomada continua do item que parou); com `"paralelo": 2` ou `3` (só com ferramentas de leitura) vários itens rodam ao mesmo tempo. `"maxTokens"` no workflow põe um teto de gasto do Gemini por execução (para antes do passo que estouraria e deixa retomar depois). Exemplos: `revisar-e-resumir`, `diagnosticar-e-resumir`, `revisar-e-corrigir`, `revisar-cada-arquivo`.
- **`/passo`:** aprovação passo a passo — prévia e `s/n/t` antes de cada gravação de arquivo (`confirmarEscrita: true` liga ao abrir o chat). Na dúvida, recusa.
- **`/custo`:** tokens reais gastos na sessão. `maxTokensSessao` na config põe um teto; `autoCompactTokens` (60000) compacta o contexto sozinho, sem custo.
- **`/plano` e `/aprovar`:** modo plano — o agente só lê e planeja (trava real por allowlist) até você aprovar. `/plano off` cancela.
- **Hooks (`~/.gemini-code/hooks.json`):** comandos seus antes/depois das ferramentas; código de saída 2 em `PreToolUse` bloqueia (ex.: barrar `rm -rf`), em `PostToolUse` devolve a saída ao modelo (ex.: lint). Só o arquivo global vale e só você o edita (o agente não pode gravá-lo). `/hooks` lista. Formato no CHANGELOG 0.13.0.
- **`/snapshots`:** em repositório git, fotos automáticas a cada turno numa referência escondida (não toca sua branch); `/snapshots restaurar N` volta. Pega também o que o shell mudou. Desligue com `autoGit: false`.
- **`/rewind`:** desfaz o que o agente gravou no último turno (como Ctrl+Z). `/rewind 3` volta 3 turnos, `/rewind lista` mostra os turnos, `--force` sobrescreve o que você mudou depois. Sem custo de IA e sem precisar de git; só cobre `write_file`/`edit_file`, não comandos de shell.
- **Comandos seus:** crie `.gemini-code/commands/revisar.md` com, por exemplo, `Revise o arquivo $1 procurando bugs`, e use `/revisar src/app.js`. `/commands` lista.

**Limites honestos:** esse modo continua limitado ao material encontrado e ao código que conhece. Para perguntas abertas de cultura geral, explicações, escrita, planejamento e outros assuntos, use o LLM via `llama.cpp` (ou a nuvem Gemini configurada) em vez de selecionar `code-ia`.

## Modelo local Android (llama.cpp), modo híbrido e conhecimento fixo

O modo padrão é `hybrid`: usa o modelo local via `llama.cpp`; quando uma chave Gemini estiver configurada, pedidos mais complexos podem ir para a nuvem. Sem internet, o modo local continua disponível desde que o modelo GGUF já tenha sido baixado e o servidor local esteja rodando. **Não é necessário instalar Ollama.**

No Android, veja o passo a passo pronto em [`ANDROID_TERMUX.md`](ANDROID_TERMUX.md). O script prepara o Termux, compila `llama.cpp`, baixa um modelo compacto (cerca de 1 GB) e mantém uma configuração de exemplo para treinar o conhecimento próprio.

Comandos gerais:

```bash
# Dentro da pasta gemini-code
npm install
node bin/gemini-code.js config set-provider hybrid
node bin/gemini-code.js llamacpp status
node bin/gemini-code.js chat
```

Para usar somente o modelo local: `gemini-code config set-provider llamacpp`. Para usar a nuvem (requer uma chave Gemini configurada): `gemini-code config set-provider gemini` ou digite `/cloud` no chat. Para modelo híbrido com acesso à nuvem, configure a chave com `gemini-code config set-key SUA_CHAVE` e mantenha `hybrid`.

### Como ensinar seu conhecimento

- Edite `android/MEUS_CONHECIMENTOS.md` com as regras, fatos e exemplos que quer usar.
- Carregue esse arquivo como conhecimento do agente: `node bin/gemini-code.js knowledge add android/MEUS_CONHECIMENTOS.md`.
- O conteúdo vira contexto fornecido ao modelo. Isso é **memória/conhecimento por prompt**, não treinamento dos pesos do modelo. A opção `code-ia learn` ensina a base pequena do `code-ia`, que continua menos capaz para perguntas gerais. Treinamento real do modelo (LoRA/fine-tuning) é um processo separado e não é feito automaticamente no celular.

## Instalação (Termux)

Primeiro atualize o Termux, **sozinho**, e espere acabar (não cole mais nada junto):

```bash
pkg upgrade -y
```

Depois, numa linha só:

```bash
pkg install -y git && cd ~ && { [ -d gemini-code/.git ] || git clone --depth 1 https://github.com/nejo27275-maker/Gemini-Code.git gemini-code; } && bash gemini-code/install.sh
```

- **Por que em dois passos:** um `pkg install` com o Termux desatualizado sobe o pacote e deixa uma biblioteca dele para
  trás (o ffmpeg que não abre mais, por exemplo). E um bloco de várias linhas colado enquanto o `pkg` roda é engolido
  por ele: as linhas de baixo nem chegam a rodar.
- **O que o `install.sh` faz** (v0.54.0): atualiza os pacotes, instala o Node (se faltar), o git, o Termux:API, o ffmpeg
  e o ImageMagick, deixa o comando `gemini-code` apontando para esta pasta e confere se tudo abre. Pode rodar de novo.
- **Abrir:** `gemini-code site --abrir`. Na primeira vez, a página pede a chave do Gemini (grátis em
  <https://aistudio.google.com/apikey>). Ou: `gemini-code config set-key SUA_CHAVE_DO_GEMINI`.
- **Atualizar depois** (v0.54.0): `gemini-code atualizar`. Ele só avança para a versão nova, mostra o que mudou e nunca
  descarta nada sem perguntar. `--ramo main` passa para outro ramo.
- **Conferir o aparelho:** `gemini-code doctor` mostra se o ffmpeg, o ImageMagick e o app Termux:API abrem de verdade
  (campo `midia`). O site avisa a mesma coisa ao abrir, com o conserto.
- **Com o zip:** `unzip gemini-code.zip && cd gemini-code && bash install.sh`. Sem o git, o `atualizar` não funciona.

## Instalação (PC / Linux / Mac)

> **Modo offline de desenvolvimento:** as verificações unitárias e a verificação sintática podem rodar sem dependências instaladas. O transporte Cowork por WebSocket requer a dependência `ws`; execute `npm install` enquanto houver conexão. `npm run lint` usa ESLint se estiver instalado e, caso contrário, realiza somente a validação sintática e informa essa limitação.

```bash
cd gemini-code
npm install
npm link      # deixa o comando "gemini-code" disponível globalmente
gemini-code config set-key SUA_CHAVE_DO_GEMINI
```

## Exemplos rápidos

```bash
# Conversa livre com o agente
gemini-code chat

# Uma instrução só
gemini-code run "crie um script python que renomeia fotos por data"

# Gerar uma apresentação
gemini-code design slides "os 3 primeiros passos para abrir uma loja digital"

# Rodar um workflow de vários passos
gemini-code agent run workflows/exemplos/design-e-publicar.json

# Abrir chat com uma persona pronta (modelo, instrução e ferramentas já configurados)
gemini-code agent run agents/exemplos/revisor-de-codigo.json

# Ou transformar a persona num agente pessoal (com memória, conhecimento e conversas salvas)
gemini-code aliados importar agents/exemplos/revisor-de-codigo.json
gemini-code aliados importar agents/exemplos/assistente-pessoal.aliado.json

# Ver as skills instaladas
gemini-code skills list
```

### Subagentes

O agente pode delegar trabalho pesado a um subagente com contexto próprio (ferramenta
`delegate_task`) e receber só o relatório final — bom para investigar o projeto inteiro
sem encher a conversa. Tipos: `explorador` e `revisor` (só leitura) e `executor` (edita
e roda comandos). Dois ou três de leitura na mesma resposta rodam em paralelo.

```bash
gemini-code sub "onde é feita a autenticação e como funciona?"
gemini-code sub "revise src/security.js" --tipo revisor
gemini-code sub "adicione testes para src/agenda.js" --tipo executor
```

Subagente nunca passa das ferramentas do agente que o chamou e não cria outro subagente.

### Conhecimento do Neto (`knowledge/`)

`knowledge/GEMINI.md` (você e o ambiente) e `knowledge/AGENTS.md` (como o agente
trabalha) são copiados para `~/.gemini-code/knowledge/` pelo `install.sh`.
Edite as cópias de lá à vontade — o instalador nunca sobrescreve. Veja o que
está carregado com `gemini-code knowledge list`.

### Backups automáticos (desfazer edições do agente)

Toda vez que o agente sobrescreve ou edita um arquivo que já existia, o conteúdo
anterior é guardado em `~/.gemini-code/backups` (até 20 por arquivo).

```bash
gemini-code backups src/app.js              # lista (1 = o mais recente)
gemini-code backups restore src/app.js      # restaura o backup 1
gemini-code backups restore src/app.js 3    # restaura o backup 3
```

Restaurar também guarda o conteúdo atual como backup, então dá pra desfazer o desfazer.

### Gemini Cowork (celular + PC na mesma rede)

No **PC**:

```bash
gemini-code cowork server
```

Isso mostra o IP do PC e um token. No **celular** (Termux), na mesma rede
Wi-Fi:

```bash
gemini-code cowork connect 192.168.0.10 --token TOKEN_MOSTRADO_NO_PC
```

Agora tudo que você digitar no celular roda como uma tarefa completa do
agente **no PC** (arquivos, comandos, tudo o que o PC tiver acesso).

O token fica em `~/.gemini-code/cowork-token.txt`, legível só pelo seu usuário.
**Desde a v0.43.0 o canal é cifrado** (veja "Blindagem" no começo deste README): o
token não passa pela rede, e quem estiver na mesma Wi-Fi não lê nem altera as
tarefas. Atualize o gemini-code nos dois aparelhos (o celular antigo é recusado) e
depois rode `gemini-code cowork novo-token`, porque as versões antigas já mandaram o
token aberto. Mesmo assim, nunca exponha a porta na internet.

### Voz

```bash
gemini-code voice testar   # diz se a voz e o microfone funcionam, e o que falta
gemini-code voice listen   # ouve o microfone, manda pro agente e fala a resposta
gemini-code voice say "oi, tudo certo"
```

No Windows e no Mac não precisa instalar nada; no Linux, `sudo apt install espeak-ng`; no celular, `pkg install
termux-api` e o app Termux:API. O que você fala vira texto no Whisper do próprio computador, se houver, ou no Gemini.

### Live (conversa contínua por voz, tipo uma ligação)

```bash
gemini-code live
```

Fica num loop: ouve você falar, manda pro agente, fala a resposta em voz alta,
e volta a ouvir — sem precisar digitar nada nem rodar o comando de novo a
cada frase. Para encerrar, diga **"parar"**, **"sair"** ou **"tchau"** (ou
Ctrl+C).

Enter corta a fala no meio, e escrever e apertar Enter vale como ter falado. Uma
permissão (rodar um comando, apagar um arquivo) é respondida só no teclado. Com
`--sem-voz`, ele ouve você e responde só por escrito.

### MCP (conectar ferramentas externas)

```bash
cp mcp.example.json ~/.gemini-code/mcp.json
# edite os servidores que quiser, depois é só usar o gemini-code normalmente
```

**Spotify, Blender e Roblox Studio (v0.34.0):**

```bash
gemini-code mcp presets                       # lista os presets
gemini-code mcp add spotify --client-id ID --client-secret SEGREDO
gemini-code mcp add blender                   # ou --host IP_DO_PC
gemini-code mcp add roblox                    # ou --ssh usuario@IP_DO_PC
gemini-code mcp check                         # confere preenchimento e comandos
gemini-code mcp off blender                   # desliga sem apagar (mcp on blender liga de novo)
```

Cada comando mostra o que falta fazer (app do Spotify, addon do Blender, ligar o MCP no Studio). Ferramentas que rodam código (Blender/Roblox) pedem `s/n` antes de cada uso. Blender e Roblox Studio só rodam em computador; no celular é preciso apontar para o PC. Requer `uv` (para Spotify e Blender).

## Sobre o "modelo mais forte" (modo ultra)

Desde a v0.73.0 há o **modo Ultra** de verdade: o botão Ultra no site e na versão web, ou `/ultra on` no chat do
terminal. Ele usa o "pro" mais novo que a sua chave enxerga, pensando no máximo, só nos pedidos em que você ligar.

Para trocar o modelo do Ultra ou o de sempre, escolha na lista (nada é gasto para ler a lista):

```bash
gemini-code modelos ultra      # quem responde com o Ultra ligado
gemini-code modelos normal     # quem responde no dia a dia (um modelo mais forte é mais lento e mais caro)
```

No site, é o botão no topo do chat. Veja `docs/IAS.md`.

## Estrutura do projeto

```
gemini-code/
  bin/gemini-code.js       CLI
  src/agent.js             loop do agente (raciocínio + ferramentas)
  src/gemini.js            wrapper da API do Gemini (nuvem)
  src/providers/llamacpp.js  provedor local Android sem Ollama
  src/providers/ollama.js  compatibilidade opcional com instalações antigas
  src/provider.js          roteador nuvem/local/híbrido + fallback
  src/knowledge.js         conhecimento fixo injetado no prompt
  src/tools/                ferramentas (arquivo, shell, MCP)
  src/skills/loader.js      carregador de skills
  src/agents/runner.js      executor de workflows
  src/workflowCommands.js   comandos /workflows do chat (testáveis)
  src/personalAgents.js     agentes pessoais: definição, conhecimento, memória, prompt
  src/personalAgentCommands.js  comandos aliados e /aliado (testáveis)
  src/cowork/               servidor/cliente celular<->PC
  src/voice/voice.js        integração com Termux:API
  skills/                   suas skills (SKILL.md)
  agents/                   personas de agente prontas
  workflows/                workflows de vários passos
  mcp.example.json          exemplo de servidores MCP
  install.sh                instalador para Termux
```

## Limite de uso da API Gemini (HTTP 429)

Se a API responder `429 RESOURCE_EXHAUSTED`, a aplicação não troca de provedor quando você selecionou explicitamente o provedor `gemini`. **Desde a v0.84.0, o modo contínuo (ligado por padrão) segue o mesmo pedido em outro modelo Gemini da sua chave**, com um aviso, e deixa o que falhou de lado até a cota voltar; `gemini-code config set-continuo off` desliga. Com ele desligado, ou quando nenhum outro modelo responde: se o Google informar um tempo como `Please retry in 52s`, aguarde esse período e envie a mensagem novamente. Quando a resposta não indicar espera, confira a métrica, o limite e o projeto em [AI Studio](https://aistudio.google.com/) e a [documentação de limites](https://ai.google.dev/gemini-api/docs/rate-limits). Um limite `0` significa que a métrica daquela operação não permite chamadas no projeto atual; trocar para o mesmo modelo não resolve. Para usar apenas a API Gemini, confirme com `gemini-code config set-provider gemini`. **Opcional (v0.30.0):** `gemini-code config set-wait-quota 60` faz o programa esperar sozinho (até 60 s) quando o Google pedir um tempo curto e repetir uma vez; vem desligado.

## Vídeo, edição e benchmark local (v0.84.0, do ramo cyber-external-benchmarks)

O suporte de mídia tem dois caminhos diferentes:

- `gemini-code media video "descrição" [--segundos 3..15] [--resolucao 360p|720p|1080p|4k] [--formato reels]`: gera um
  MP4 com som pela Gemini Developer API (Interactions) com o `gemini-omni-1.2-flash` (v0.94.0; o Google passou o 1.1
  para ele em 03/12/2026). Precisa de chave do plano pago; a confirmação mostra o preço estimado antes. (O Veo 3.1
  Preview, que o gemini-code usava antes, foi desligado pelo Google em 22/10/2026.)
- `gemini-code media edit-video entrada.mp4 "instrução"`: envia o arquivo à API Gemini e pede uma edição com IA (até
  90 MiB).
- `gemini-code media edit-last ID "instrução"`: continua uma geração anterior pelo ID da interação.
- `gemini-code media local-edit entrada.mp4 saida.mp4 --start 1 --duration 5 --width 720 --height 1280`: corte e
  redimensionamento local com o FFmpeg; o original é preservado e uma saída que já existe nunca é sobrescrita (o
  resultado vai para um nome novo, `-2`).
- `gemini-code media hologram-2d entrada.mp4`: cor, contraste e linhas de grade, um efeito visual **2D** (não é
  holografia). Até a v0.84.0 o nome era `hologram`, o mesmo do `gemini-code hologram`, que faz o da pirâmide.
- `gemini-code media hologram-pyramid entrada.mp4`: o vídeo para a pirâmide refletiva de quatro lados, o mesmo do
  `gemini-code holograma` (as quatro vistas em cruz em volta do centro). Precisa do refletor físico.
- `gemini-code media sound "descrição" [pasta]` (v0.85.0): um efeito sonoro feito no aparelho, sem IA e sem crédito
  (chuva, trovão, sino, alarme, grilos, telefone...), num .wav novo. `gemini-code media music "descrição" [pasta]`: a
  descrição vira estilo, instrumento, tom e andamento para o compositor local (.wav, .mid e .musica.json). Sem
  `[pasta]`, vão para `./saida-media`. Veja `docs/MUSICA.md`.

Instale `ffmpeg` e `ffprobe` para a edição local, o teste de mídia e o benchmark:

```bash
node --test tests/mediaTools.test.js
npm run media:benchmark
```

O benchmark cria um MP4 sintético e mede operações reais do FFmpeg (corte/redimensionamento, o efeito 2D e o vídeo da
pirâmide; mediana de três execuções, tamanho, duração, quadros e FPS efetivo). Ele não mede a geração por IA e não
consome créditos da API.

### Teste real opcional da API de vídeo

O teste de contrato da API usa respostas falsas e não consome créditos. Para conferir com a sua conta, configure a
chave (`gemini-code config set-key`, sem colar a chave em chats, issues ou commits), veja o consumo no Google AI
Studio e só então rode:

```bash
GEMINI_CODE_MEDIA_LIVE_TEST=1 npm run media:api-smoke
# inclui também uma edição por continuação, gerando um segundo vídeo:
GEMINI_CODE_MEDIA_LIVE_TEST=1 npm run media:api-smoke -- --edit
```

O script grava os MP4 e um relatório em `~/.gemini-code/media-api-smoke/`. Ele não roda no CI.

### O chat web reduzido (servidor alternativo)

`node web/server.js` (o `src/webServer.js`) é um chat pelo navegador sem ferramentas (`allowedTools: []`): não roda
shell, não edita arquivos e não usa MCP. Não é a interface principal: o `npm start` e o `npm run start:web` abrem o
modo site completo (`gemini-code site --abrir`). Para expor esse chat fora do `127.0.0.1`, ele exige
`GEMINI_CODE_WEB_PASSWORD` com pelo menos 16 caracteres e um proxy com HTTPS (`GEMINI_CODE_WEB_TRUST_PROXY=1` só
quando o proxy termina o TLS e a porta da aplicação só recebe conexões dele).

## Observações importantes

- A geração de vídeo usa o `gemini-omni-1.2-flash` pela Gemini Developer API e depende de **acesso liberado
  na chave** (plano pago) — o comando explica isso quando acontece, em vez de travar silenciosamente. A música e o
  som são sintetizados no aparelho (`media music`, `media sound` e a aba Efeitos do estúdio); só o
  `media music --ia` (v0.94.0) pede um instrumental à Lyria 3.5 do Google, perguntando antes, com o preço.
- O comando de shell sempre pede confirmação antes de rodar algo, a não ser
  que você desligue isso em `confirmShell: false` no config (não recomendado).
- O Gemini Cowork só deve ser usado em redes locais de confiança — o token
  protege dentro da rede, mas a porta não deve ser exposta na internet.

## Rotinas persistentes + API (v0.3.13)

O módulo de rotinas é separado da agenda pessoal: ele armazena configurações e
histórico em `~/.gemini-code/routines.json` e
`~/.gemini-code/routine-executions.json`, com gravação atômica. A rotina é criada
como **rascunho** por segurança e só começa a executar depois de ser ativada.

### Exemplo local: monitorar um site

```bash
# Cria uma verificação HTTP, inicialmente em rascunho
gemini-code routines create --name "Site principal" --url https://example.com --every 5m
# Copie o ID que o comando mostrar e ative explicitamente
gemini-code routines activate ID_DA_ROTINA
# Em um terminal ativo, liga o agendador e a API local
gemini-code routines service
```

Outros gatilhos disponíveis:

```bash
# Uma vez, com data ISO incluindo fuso/offset
gemini-code routines create --name "Checagem única" --url https://example.com --at 2026-10-11T08:00:00-03:00
# Cron de cinco em cinco minutos (interpretação em America/Recife por padrão)
gemini-code routines create --name "Site a cada 5 min" --url https://example.com --cron '*/5 * * * *'
# Alternativa para indisponibilidade: agrupar janelas perdidas em uma execução
# (o padrão é skip, ou seja, não repõe execuções atrasadas em massa)
gemini-code routines create --name "Site" --url https://example.com --every 5m --missed-policy run_once
```

Comandos de gerenciamento: `routines list`, `show ID`, `activate ID`, `pause ID`,
`resume ID`, `run ID`, `logs [ID]`, `status` e `remove ID --yes`. Há dois executores:
`http-check` (GET com timeout, status HTTP, retentativas limitadas e histórico) e,
desde a v0.44.0, `agente` (`--prompt`: o agente faz a tarefa sozinho, sem nenhuma
confirmação — o que pediria uma é recusado —, com ferramentas de leitura por padrão;
veja "Navegador e rotinas com agente"). Não há execução de shell direta por rotina.

### API HTTP autenticada

```bash
gemini-code routines service
# Verifique a disponibilidade (sem dados privados)
curl http://127.0.0.1:8787/health
# A API administrativa requer Bearer token
TOKEN="${ROUTINE_API_TOKEN:-$(cat ~/.gemini-code/routine-api-token.txt)}"
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/api/routines
```

Rotas implementadas: `GET /health`, `GET/POST /api/routines`, `GET
/api/routines/{id}`, `POST /api/routines/{id}/activate`, `/pause`, `/resume` e
`/run`, `GET /api/routines/{id}/executions` e `GET /api/executions`. O endpoint
`POST /api/routines` cria somente rascunhos. As rotas administrativas usam token
Bearer, comparação em tempo constante do token, limite de requisições, limite do
corpo JSON e respostas de erro estruturadas. A especificação está em
`docs/openapi-routines.yaml`.

**Segurança:** por padrão, a API escuta somente em `127.0.0.1`. Não a exponha em
HTTP público. Para acesso remoto, utilize TLS/HTTPS por meio de um proxy ou da
terminação HTTPS do provedor, use um token aleatório forte e controle o acesso
à configuração/volume. O token automático é salvo com permissões restritas em
`~/.gemini-code/routine-api-token.txt`; se o serviço o gerar, ele será mostrado
no log apenas durante a primeira criação. Em implantações gerenciadas, prefira
configurar `ROUTINE_API_TOKEN` por meio do gerenciador de segredos.

### Executar na nuvem com o dispositivo desligado

O processo local depende de o host estar ligado. Para executar quando o celular
estiver desligado, implante o serviço Docker em uma VM/contêiner persistente, com
política de reinício e volume persistente:

```bash
cp .env.example .env
# Gere um token com `openssl rand -hex 32` e coloque-o em ROUTINE_API_TOKEN;
# se deixar vazio, o serviço gera um token local salvo no volume
docker compose up --build -d
docker compose logs -f gemini-code-routines
```

O `docker-compose.yml` publicado limita a porta do host a `127.0.0.1:8787` por
padrão. Configure um proxy HTTPS ou a terminação TLS do seu provedor antes de
permitir acesso externo. O diretório `/data` deve persistir entre atualizações e
recriações do contêiner. A imagem expõe health check e reinício automático do
contêiner, mas **não faz deploy em um provedor por conta própria**: a criação da
máquina/serviço cloud, dos segredos, do domínio e do HTTPS ainda exige uma conta
com permissões e configuração do provedor.

### Comportamento de recuperação e limites atuais

O agendador consulta o estado persistido a cada 15 segundos, permite até três
execuções concorrentes, evita duas execuções simultâneas da mesma rotina e
mantém até mil execuções recentes. A política `skip` evita reproduzir em lote as
janelas perdidas após uma interrupção; `run_once` executa uma única vez para
recuperar o atraso. Cron usa cinco campos e o fuso horário configurado. O
verificador bloqueia localhost e IPs privados/reservados por padrão; para uma
rede interna confiável, `ROUTINE_ALLOW_PRIVATE_TARGETS=1` desativa essa barreira
e deve ser usado somente de forma consciente. O
processo deve ficar ativo; a persistência do JSON, sozinha, não executa tarefas.

A implantação cloud, alertas via mensageiros (Telegram etc.), webhooks com assinatura,
eventos de GitHub, workers externos, painel visual, shell direto por rotina e um modo
offline híbrido ainda não estão conectados neste módulo (a notificação do sistema,
v0.44.0, é local). O projeto original
continua oferecendo Ollama offline e Cowork em rede local, mas essas capacidades
não equivalem a um serviço cloud permanente.


## Recursos novos da v0.3.13 — sessões, checkpoints e artefatos

### Sessões persistentes (memória entre reinícios)

O chat grava o histórico automaticamente em `~/.gemini-code/sessions.json` depois de cada resposta. A sessão ativa volta a ser aberta na próxima inicialização do chat. Dentro do chat:

```text
/session list
/session new Meu projeto
/session use ID_DA_SESSAO
/session rename Nome novo
/session show
```

Na CLI: `gemini-code sessions list`, `sessions new "nome"`, `sessions show ID`, `sessions use ID` e `sessions delete ID --yes`. Os históricos podem conter conteúdo do usuário; mantenha a pasta `~/.gemini-code` protegida e não a compartilhe publicamente.

### Checkpoints do workspace

Crie snapshot do projeto antes de uma mudança arriscada:

```bash
gemini-code checkpoints create --label "antes da refatoração"
gemini-code checkpoints list
gemini-code checkpoints restore ID_DO_CHECKPOINT --yes
```

O checkpoint tem manifesto com hashes SHA-256 e ignora `.git`, `node_modules`, artefatos/builds comuns, links simbólicos e nomes de arquivo de segredos comuns (como `.env` e chaves privadas). Existe limite de 10.000 arquivos e 100 MB por snapshot. A restauração requer `--yes`, valida o snapshot antes de alterar arquivos e cria automaticamente outro checkpoint com o estado atual. Ela restaura os arquivos que constavam no snapshot; **não apaga** arquivos criados depois do checkpoint.

### Artefatos auditáveis

Respostas de `gemini-code run` e turnos bem-sucedidos do chat geram relatórios locais que podem ser consultados depois:

```bash
gemini-code artifacts list
gemini-code artifacts show ID_DO_ARTEFATO
# Executa uma tarefa sem ferramentas de escrita ou shell arbitrário
gemini-code run --profile explore "revise a estrutura e liste riscos"
gemini-code run --profile plan "planeje uma refatoração sem alterar arquivos"
gemini-code run --profile review "revise os riscos de segurança deste projeto"
gemini-code run --profile test "execute as verificações reconhecidas do projeto"
gemini-code profiles list
gemini-code profiles show plan
# Cria um snapshot do workspace antes de permitir alterações do agente
gemini-code run --checkpoint "corrija os testes e valide o build"
```

Cada registro inclui tipo, status, data, tarefa associada e SHA-256 do conteúdo. Os relatórios ficam em `~/.gemini-code/artifacts/` e podem conter trechos da conversa ou do resultado; proteja esses arquivos como dados privados.

### Compatibilidade de arquivos de contexto

O carregador de contexto reconhece, quando presentes, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, `.hermes.md`, `SOUL.md`, `.cursorrules`, `CODEX.md`, `ANTIGRAVITY.md`, `KIMI.md`, `KIMI_CODE.md` e `SYSTEM.md`, além dos arquivos de conhecimento do projeto. Confira exatamente o que será carregado com `gemini-code context show`.

`gemini-code doctor` verifica a presença local de executáveis como `claude`, `codex`, `agy`, `hermes`, `kimi`, `higgsfield`, `ollama`, `git` e `docker`. Isso é apenas uma detecção local: não autentica contas e não aciona essas ferramentas automaticamente.

### Referências de arquitetura

A implementação é inspirada em conceitos documentados publicamente, sem copiar código proprietário ou reivindicar paridade total:

- Hermes Agent — memória persistente, Skills, cron e contexto de projeto: https://hermes-agent.nousresearch.com/docs/user-guide/features/overview/
- Claude Code — Skills, configurações e subagentes: https://docs.anthropic.com/en/docs/claude-code/overview
- OpenAI Codex — execução local, aprovações e sandbox: https://help.openai.com/en/articles/11096431
- Google Antigravity — agentes paralelos, tarefas e artefatos verificáveis: https://www.antigravity.google/docs/ide/overview/
- Kimi Code — subagentes isolados coder/explore/plan e fronteiras de permissões: https://www.kimi.ai/help/kimi-code/cli-agents
- Higgsfield — CLI + Skills para geração de imagem/vídeo em agentes de programação; integração opcional: https://higgsfield.ai/creator-hub/help-center/integrations/how-do-i-access-higgsfield-via-cli

Essas referências são ideias de design, não integrações de SDK. A integração com Kimi/Claude/Codex/Hermes/Antigravity não controla as sessões externas. A Skill Higgsfield descreve uma opção de conexão, mas a CLI não instala, autentica nem gera mídia sem solicitação explícita.


### Verificação local de segurança

```bash
gemini-code security scan .   # procura padrões conhecidos de segredos
gemini-code security audit .  # audita configurações comuns do projeto
npm run security:audit       # atalho para auditar a pasta atual
npm run test:security        # testes focados de segurança
```

O comando `security scan` procura padrões de credenciais e mostra apenas caminho, linha e categoria — nunca o valor encontrado. O comando `security audit` combina essa busca com verificações estáticas de manifesto/lockfile, scripts de instalação, GitHub Actions (SHA das Actions e permissões do token), uso de `pull_request_target` e usuário do Docker. Ele não executa os scripts, não acessa a rede e não altera arquivos.

Os códigos de saída do `security audit` são: `0` sem achados e com cobertura completa; `2` quando existem achados para revisão; `3` quando a verificação ficou incompleta; `1` para erro de execução. Os alertas são heurísticos: precisam de validação humana e não substituem Semgrep, Gitleaks, OSV-Scanner, análise de fluxo de dados ou auditoria de infraestrutura. Um resultado sem achados não é certificado de segurança.


## Estado de finalização Enterprise

Consulte [`RELATORIO_FINALIZACAO_ENTERPRISE.md`](RELATORIO_FINALIZACAO_ENTERPRISE.md) para as correções desta rodada, os limites reais de validação e as pendências que dependem de runners, Windows, Android e hardware.


## Gemini-Code Web — interface unificada

A interface web tem uma página inicial com os módulos do projeto e uma aba **Gemini Cyber** dentro da mesma página:

```bash
npm run web
```

Abra http://127.0.0.1:4177. O comando antigo `npm run cyber:web` continua disponível. A interface web mostra atalhos para recursos CLI/Android, que continuam sendo executados pelo Termux ou pelo aplicativo correspondente. Os dados do Cyber ficam em `~/.gemini-code/cyber/cases.json`; o servidor escuta somente em localhost e não deve ser exposto diretamente à internet. Para detalhes, veja [docs/GEMINI_CYBER.md](docs/GEMINI_CYBER.md).

O Cyber não ataca nem derruba sites. A classificação +18, sozinha, não comprova ameaça ou infração; casos precisam de fontes verificáveis e revisão humana.


## Executar pelo pendrive USB

A pasta `usb/` contém inicializadores manuais para abrir a interface web no computador ou no Termux:

- Windows: abra `usb/INICIAR-WINDOWS.bat` no Explorador de Arquivos.
- Termux/Android OTG: execute `bash usb/INICIAR-TERMUX.sh` a partir do caminho em que o pendrive foi montado.
- Linux/macOS: execute `bash usb/INICIAR-LINUX-MAC.sh`.

É necessário Node.js LTS no dispositivo. A execução é manual; o pendrive não inicia programas automaticamente ao ser conectado. Veja [usb/README.md](usb/README.md) para instruções e limites.
