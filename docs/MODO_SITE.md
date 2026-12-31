# Modo site — tudo num site só: conversa, voz, foto e vídeo, aliados (v0.48.0; "Parar" na v0.48.1; chat na v0.49.0; foto e vídeo na v0.51.0; só com a chave do Gemini e "até terminar" na v0.52.0; um site só na v0.53.0)

`gemini-code site` abre o site do Gemini Code no seu navegador. Desde a v0.53.0, é **um site só**, com tudo junto.

```bash
gemini-code site --abrir                      # abre o site (só neste aparelho)
gemini-code site --aliado treinador --abrir   # já começa com um aliado (dá para trocar no topo)
gemini-code site --voz --abrir                # abre direto no modo voz (a esfera)
gemini-code site --porta 0                    # qualquer porta livre (padrão: 8765)
```

O terminal mostra um link só, `http://127.0.0.1:8765/chat#t=...`. A parte `#t=...` é uma **chave que muda a cada
vez**: abra o endereço completo e não compartilhe.

## Um site só (v0.53.0)

- **No topo:**
  - **com quem você conversa:** o agente geral ou um dos seus aliados (o treinador, o central...). Cada aliado tem as
    ferramentas, a memória e as instruções dele, e trocar começa uma conversa nova;
  - **quem responde** (v0.107.0, ao lado do aliado): o botão com o nome do modelo abre a lista de todos os modelos das suas
    chaves e deste aparelho, uma escolha para o Normal e outra para o Ultra. Trava durante uma resposta e com um aliado de
    modelo próprio. Veja `docs/IAS.md`;
  - **Modo voz:** abre a esfera, para conversar sem as mãos, com a mesma conversa. Na esfera, o botão **Chat** volta;
  - **Até terminar** e **Nova conversa**.
- **Na lista do lado** (as conversas guardadas), os atalhos das outras páginas: Meu dia, Chaves, Design, Xadrez, Estudo,
  **Bichinho** (v0.99.0: o Tuim, o companheiro que fica com você), Treino, Música, Bíblia, Automações e Plugins.
- **Na caixa de mensagem:**
  - o **microfone** dita a mensagem: fale, e quando você parar ela vai. Uma mensagem falada ganha a resposta falada;
  - o **clipe** abre a câmera ou manda fotos, vídeos, documentos e áudios;
  - **"/"** abre a lista dos comandos (v0.107.0), e eles funcionam na página: `/modelos`, `/ultra`, `/nova`, `/estudo`,
    `/conselho`, `/session`, `/aliado`, `/imagem`... Os que só existem no terminal aparecem marcados. Um desses, ou um
    escrito errado, vira um aviso: o texto continua na caixa e nada vai para a IA.
- **Em cada resposta:** **Ouvir** lê a resposta em voz alta. Tocar de novo para. Desde a v0.99.0, **Reagir** põe uma
  reação embaixo dela (fica só neste navegador, por conversa).
- **Figurinhas** (v0.99.0): o botão do balão sorrindo, ao lado da caixa, abre a grade com as 20 figurinhas do Tuim (os
  nossos desenhos). A IA também manda uma de vez em quando. Veja `docs/BICHINHO.md`.
- **O microfone e a fala:** usam o reconhecimento e a voz do próprio navegador (Chrome ou Edge). No celular, se o
  navegador não deixar usar o microfone, o site ouve pelo app **Termux:API** (v0.53.2, veja abaixo). Sem nenhum dos
  dois, o microfone não aparece.
- **Até a v0.52.0:** a voz e o chat eram duas páginas, e o aliado era fixo por execução. O `--chat` continua aceito,
  mas não precisa mais.

### Se o microfone não funcionar (v0.53.1, v0.53.2)

Ao tocar no microfone, o site faz o pedido padrão do navegador ("Permitir que 127.0.0.1 use o microfone?"). É esse
pedido que faz o Chrome perguntar, e que diz por que recusou. O aviso aparece na conversa com o motivo exato no fim
(`detalhe: ...`), e cada caso tem um caminho:

| O aviso | O que fazer (Chrome no Android) |
|---|---|
| **Microfone bloqueado** | Toque no ícone à esquerda do endereço › **Permissões › Microfone › Permitir**, e recarregue. Se lá disser que o site não tem permissões, o bloqueio é do Chrome inteiro: **Chrome › ⋮ › Configurações › Configurações do site › Microfone**, escolha "Os sites podem pedir para usar o microfone" (ou ligue "Perguntar primeiro") e tire `127.0.0.1:8765` dos bloqueados. |
| **O Android não deu o microfone ao Chrome** | **Configurações do Android › Apps › Chrome › Permissões › Microfone** › "Permitir só durante o uso do app", e recarregue. |
| **O pedido do microfone fechou** | O pedido sumiu sem resposta: toque no microfone de novo e escolha **Permitir**. |
| **O reconhecimento de voz recusou** | O site já tem o microfone; quem recusou foi o reconhecimento de voz do Android. Confira o app **Google** com a permissão do microfone (**Configurações do Android › Apps › Google › Permissões › Microfone**), se nenhum outro app está ouvindo (Assistente, teclado por voz, o Termux) e se o link está aberto no **Google Chrome**, e não em outro navegador. |
| **Reconhecimento de voz indisponível** | Não é o microfone. Abra o link no **Chrome** (não dentro de outro app que abre links) e confira se o app **Google** está instalado e ativo: o Chrome do Android usa a voz do Google para entender a fala. |
| **Sem acesso ao microfone** | Outro app está usando o microfone (gravador, ligação, o Termux gravando), ou o Chrome está sem a permissão do Android (veja acima). |
| **Sem conexão para entender a voz** | O reconhecimento do Chrome usa a internet. |

A porta é sempre a mesma (8765, a não ser que você use `--porta`), então a permissão dada uma vez vale nas próximas.

### Ouvir pelo Termux quando o navegador não deixa (v0.53.2)

Rodando o site no Termux, se o navegador recusar o microfone, o site passa a ouvir pelo app **Termux:API**, que tem
a sua própria permissão do microfone (o Chrome não entra). Na primeira vez aparece "agora eu ouço pelo Termux:API";
daí em diante, nesta aba, o microfone é o dele. Tocar de novo no microfone cancela.

- **Para funcionar:** instale o app **Termux:API** (da mesma loja de onde veio o Termux; o pacote sozinho não basta) e
  rode `pkg upgrade -y && pkg install -y termux-api` (o `pkg upgrade` antes evita uma atualização pela metade). Na primeira vez, o Termux:API pede a permissão do microfone: toque em **Permitir** e
  depois no microfone de novo.
- **Se o Termux não responder:** o aviso diz o caminho (o app instalado, a permissão em **Configurações do Android ›
  Apps › Termux:API › Permissões › Microfone**). Na próxima vez, o site tenta o navegador de novo.
- **Como é feito:** o servidor roda o `termux-speech-to-text` sem argumentos (nada da página entra no comando), só um
  por vez e nunca no meio de uma resposta, com prazo de 45 s. Fechar a página, tocar de novo ou "Parar" encerra o
  comando e o que ele abriu. Só o texto ouvido volta para a página, e ele não vai para o log. O programa só vale se
  estiver fora das pastas em que o agente grava (como o `bwrap`): um plantado no projeto não roda.

Sem o microfone, dá para digitar normalmente, e o "Ouvir" continua lendo as respostas.

### Analisar um arquivo pelo site (v0.57.0)

- **O aliado "analista":** `gemini-code reversa aliado` cria. Escolha no topo do site e peça: "esse APK é seguro? o
  arquivo está em ~/storage/downloads/app.apk".
- **O arquivo fica onde está:** diga o caminho. O clipe da página é para foto, vídeo, áudio e documento; um app ou um programa ele recusa.
- **No celular,** rode `termux-setup-storage` uma vez, para o Termux poder ler a pasta de downloads.
- **Guia:** `docs/ENGENHARIA_REVERSA.md`.

### O assistente em holograma (v0.56.0)

- **O botão "Holograma"** (no modo voz): a tela fica preta e a esfera aparece em quatro vistas, para a pirâmide
  transparente com o aparelho deitado. A tela não apaga enquanto o modo está ligado.
- **Para falar:** toque em qualquer lugar da tela. A resposta vem falada.
- **Para sair:** "Sair do holograma", no canto, ou o gesto de voltar.
- **O que some:** a caixa de texto, a resposta escrita e os outros botões (cada luz na tela vira reflexo). Ao sair,
  a conversa está toda lá. Um pedido de permissão aparece embaixo, fora do centro.
- **Foto e vídeo:** mande pelo clipe e peça "faz um holograma disso". O resultado aparece na conversa.
- **Tela cheia (v0.57.1):** toda foto e todo vídeo da conversa tem o botão "Tela cheia": fundo preto, tela inteira,
  tela acesa e o vídeo repetindo. Tocar na tela fecha.
- **Guia, com as medidas da pirâmide:** `docs/HOLOGRAMA.md`.

### Telefone e video game pelo site (v0.55.0)

- **Aliados prontos:** `gemini-code telefone aliado` cria a "secretaria" e `gemini-code jogo aliado` cria o "gamer".
  Escolha no topo do site e fale: "manda um WhatsApp para a minha mãe dizendo que chego às 8", "pausa o jogo".
- **O botão de abrir:** quando o agente deixa uma mensagem ou ligação pronta, aparece um botão na conversa ("Abrir o
  WhatsApp", "Abrir o discador"), com o destino e a mensagem embaixo. Você toca no botão e depois em enviar (ou em
  ligar). O botão de `https` mostra o domínio ao lado e abre em outra aba; só entram `https`, `tel:`, `sms:` e `mailto:`.
- **Vários contatos parecidos:** aparece a lista no cartão de pergunta. Digite o número no campo "Outra resposta".
- **Guias:** `docs/TELEFONE.md` e `docs/JOGO.md`.

### O site avisa o que está quebrado, e atualizar é um comando (v0.54.0)

- **Ao abrir:** o terminal avisa, com o conserto, quando o ffmpeg ou o ImageMagick está instalado mas não abre (uma
  atualização pela metade: `pkg upgrade`) e quando o pacote do Termux:API está sem o app. Instalado e funcionando, ou
  só não instalado, não gera aviso.
- **Atualizar:** `gemini-code atualizar` traz a versão nova e mostra o que mudou. Depois, feche o site (Ctrl+C) e abra
  de novo.
- **Instalar do zero ou consertar:** `pkg upgrade -y` sozinho, e depois `bash ~/gemini-code/install.sh` (veja o README).

## As chaves do projeto na página Chaves (v0.78.0)

- **O cartão "As chaves deste projeto":** a lista do que o código da pasta do site lê, com o que já está no cofre, o
  que falta e onde cada uma é lida; um campo de senha para cada uma que falta (a dica de sempre, sem mostrar o valor) e
  o botão "Levar do .env para o cofre".
- **As rotas** (`/api/chaves/projeto`, `/guardar`, `/levar-env`) devolvem só nomes. Guardar várias confere todas antes
  de guardar qualquer uma, e nada muda com uma resposta em andamento (409).
- **O cartão "Outras chaves"** ganhou a mesma conferência e a mesma dica.
- Guia: `docs/SEGREDOS.md` (a parte 3.2).

## A IA pede todas as chaves de uma vez e olha o print (v0.77.0)

- **Várias chaves num cartão só:** um campo de senha por chave, com o motivo e onde o projeto lê cada uma ("O projeto
  lê em: src/db.js:1"). Deixe vazio o que não tiver agora; o resultado diz o que foi para o cofre e o que ficou para
  depois.
- **A dica enquanto você cola:** "Parece: MongoDB (cluster0...) · 92 caracteres", ou o que está errado (o
  `<db_password>` do Atlas, a senha sozinha, o campo errado), sem mostrar o valor. Um valor errado segura o envio e
  fica no campo para você trocar.
- **A rota `/api/segredo`** recebe `valores` (um por chave) e confere tudo antes de guardar qualquer um: com algum
  problema, responde 400 com o motivo de cada chave e não guarda nada.
- **O print:** a IA recebe também uma revisão do visual do primeiro print (feita pelo modelo).
- Guias: `docs/SEGREDOS.md` (a parte 3.1) e `docs/PRINT.md`.

## A IA pede a chave e manda o print (v0.76.0)

- **O pedido da chave:** um cartão "A IA pede uma chave para o projeto", com o motivo e um campo de senha. A chave vai
  pela rota `/api/segredo` direto para o cofre; o campo esvazia na hora, e o valor não volta em nenhum evento, no
  histórico ou no log. Recarregar a página no meio mostra o pedido de novo. Na página de voz, o pedido aparece no meio da
  tela.
- **O print:** o que a ferramenta `print_site` (e o print do navegador do agente) tira aparece no chat como uma foto.
- Guias: `docs/SEGREDOS.md` (a parte 3.1) e `docs/PRINT.md`.

## O cofre de segredos pelo site (v0.75.0)

- **Uma chave colada no chat** (a string do MongoDB, um token, um `.env`): antes de mandar, a página pergunta:
  - **Guardar no cofre e mandar só o nome:** a chave vai para o cofre de segredos (cifrado), e a IA recebe só
    `$MONGODB_URI`. A sua mensagem também fica com o nome, e embaixo dela aparece o aviso 🔒;
  - **Mandar com a chave mesmo assim**, ou **Cancelar** (o texto volta para a caixa).
- **A página Chaves** ganhou o cartão **Outras chaves (MongoDB, APIs, bancos)**: cole o valor (o nome aparece sozinho
  pelo tipo), veja a lista (só os nomes, nunca os valores) e apague.
- O servidor confere de novo: sem a escolha da pessoa, uma mensagem com uma chave não vai para a IA (409), nem a chave
  fica na conversa guardada, no log ou no título.
- Guia: `docs/SEGREDOS.md`.

## Melhorar o pedido e a conversa encerrada (v0.74.0)

- **✨ Melhorar o pedido:** o botão ao lado da caixa (ligado por padrão; fica lembrado neste navegador). Antes de ir
  para a IA, o seu pedido fica mais claro e completo; o melhorado aparece embaixo da sua mensagem, fechado.
- **A conversa encerrada:** se a IA for ofendida de propósito e a ofensa continuar, ela encerra a conversa: a caixa
  trava e aparece o botão **Começar uma conversa nova**. Recarregar ou reabrir pela lista não destrava.
- Guia: `docs/WEB.md`.

## A página Chaves, o modo Ultra e o Continuar (v0.73.0)

- **A página Chaves** (`gemini-code chaves`, ou o link "Chaves" na lista do chat e no "Meu dia"): a chave do Gemini e
  o app do Google, só de escrita. Depois de salvas, não aparecem mais, nem para você.
  Desde a v0.100.0, também o cartão **Outras IAs**: a chave de cada uma (conferida antes de guardar; 47 desde a v0.107.0) e
  quem responde (`docs/IAS.md`).
- **Testar tudo:** o botão da página Chaves testa de verdade a internet, a chave, o modelo, o Google, o tempo, o
  Termux:API, a notificação, as rotinas, a mídia, (v0.79.0) o navegador dos prints e (v0.100.0) as chaves das outras
  IAs (sem gastar crédito), e mostra o conserto do que falhar (o mesmo do `gemini-code testar`).
- **Ultra:** o botão no topo do chat usa o modelo mais forte da sua chave, pensando no máximo. Ele fica lembrado na aba.
- **Continuar de onde parou:** quando o Gemini cai no meio de uma tarefa, o que já foi feito fica na conversa, e o
  botão segue dali.
- **Sem palavrão no que aparece:** as respostas passam pelo filtro (`gemini-code config set-palavroes`).
- Guia: `docs/WEB.md`.

## Só com a chave do Gemini (v0.52.0)

Para usar o site, basta a chave da API do Gemini. Não precisa de modelo local nem de configurar mais nada.

- **Sem chave:** a tela de começo do chat põe no alto o cartão "Falta só a chave da API do Gemini", com o link para pegar uma de
  graça no Google AI Studio (aistudio.google.com/apikey). Toque em **Colar** (v0.112.0) ou cole a chave no campo, e depois em
  **Salvar e começar**. Embaixo dele ficam só os atalhos que já funcionam sem a chave: estudar, design, música, xadrez, treino.
  - **Conferida antes de salvar:** o servidor confere a chave com o Google, numa chamada que não gasta cota (a lista de
    modelos). Uma chave recusada não é salva.
  - **Sem internet:** a chave é salva sem conferir, e a primeira conversa confere.
  - **Onde fica:** no mesmo lugar do `gemini-code config set-key`. Ela nunca volta para a página nem aparece no log.
  - **Chave errada ou recusada no meio da conversa:** o cartão aparece de novo.
- **Com a chave:** a conversa vai direto para a nuvem. O modo híbrido (o padrão) mandaria as perguntas simples para um
  modelo local, que talvez nem esteja instalado. Um aliado com modelo próprio continua usando o dele.
- **Com senha mestra** (`apiKeyLocked`): a página não troca a chave. Use o terminal.
- **Com um aliado** (`--aliado treinador`): as sugestões da tela inicial são as dele, como "Monta o treino de amanhã…".
- **Criar imagem pela conversa:** "crie uma imagem de um café aconchegante para o feed". A imagem sai no formato da rede
  (feed 4:5, stories 9:16, YouTube 16:9) e aparece na conversa com o botão **Baixar**.
  - **Antes de criar:** a permissão aparece na página, porque gasta a cota da sua chave. Responda "sempre" para não
    perguntar de novo nesta execução.

## Modo até terminar (v0.52.0)

O botão **Até terminar**, no topo do chat (e embaixo, na página de voz), faz o agente trabalhar sozinho até a tarefa
estar pronta. Sem ele, o agente às vezes para no meio para perguntar "posso continuar?".

- **Como funciona:**
  - o agente conta quando acabou;
  - se ele parar antes, o gemini-code manda ele continuar de onde parou;
  - no fim, a resposta ganha um selo: **✓ Tarefa concluída**, **⚑ Precisa de você** (ele diz exatamente o que falta) ou
    o motivo de ter parado.
- **Os limites:**
  - **Continuações:** até 25. Duas respostas iguais seguidas (ou vazias), sem ferramenta no meio, também encerram.
  - **Passos:** até 400 (ferramentas e respostas), em vez de 60.
  - **O que continua valendo:** o **Parar** e as **permissões**.
- **Página fechada no meio:** nesse modo, o agente **continua**. Abra a página de novo para ver o que ele já fez: o texto,
  as ferramentas e as mídias. Uma permissão espera você voltar por até 30 minutos; depois conta como "não". Fora desse
  modo, fechar a página para o agente, como antes.
- **Também no terminal:**
  - `/ate-terminar` no chat;
  - `gemini-code run --ate-terminar "tarefa"`;
  - para começar sempre ligado: `gemini-code config set-ate-terminar on`.

## O que eu aprendi (v0.107.0)

No menu do chat, **"O que eu aprendi"** mostra o que a IA anotou sozinha enquanto vocês conversavam, e deixa ensinar, pedir
um estudo, corrigir, desfazer, apagar e desligar. No chat, `/aprender` faz o mesmo por escrito. Guia: `docs/APRENDER.md`.

## A versão chat (v0.49.0)

Um chat comum, claro ou escuro conforme o seu sistema (ou a sua escolha em ☰ › Ajustes), sem esfera nem voz:

- **Respostas formatadas:** títulos, listas, tabelas, citações e blocos de código com o botão **Copiar**. Tudo é montado
  como texto: nada que o modelo escreve vira código na página.
- **Links:** só `http`/`https`. Um link com texto próprio mostra o domínio de verdade ao lado, como em
  "página da loja (loja.example)".
- **Resposta ao vivo:** ela aparece conforme chega, com as ferramentas que o agente usou, pelo nome comum ("Navegador", "Celular ou TV").
- **Código com cores:** as partes do código têm cada uma a sua, no claro e no escuro. O terminal também.
- **Permissões:** aparecem **no meio da conversa**, com "Permitir", "Não permitir" e, quando vale para a próxima vez, "Permitir sempre".
- **Parar:** enquanto ele responde, o botão de enviar vira **Parar** (ou aperte **Esc**).
- **Enter:** no PC, Enter envia e Shift+Enter quebra a linha. No celular, Enter quebra a linha e quem envia é o botão.
- **Nova conversa:** começa do zero.
- **Recarregar:** recarregar a página traz a conversa de volta.

## Foto, vídeo, áudio e documento pela página (v0.51.0; v0.116.0: a câmera e os documentos)

No chat, mande uma foto, um vídeo ou um áudio para o agente editar, e veja o resultado ali mesmo. Ou mande um documento e pergunte sobre ele: [Documentos na
conversa](DOCUMENTOS.md).

- **Mandar:** toque no **clipe** e escolha **Câmera**, **Fotos e vídeos**, **Documento** ou **Áudio**. No PC, também dá para **arrastar** o arquivo para a conversa ou
  **colar** uma foto (Ctrl+V) na caixa de mensagem.
- **A câmera** abre dentro da página, com os botões **Virar** (frente e trás, ou a próxima webcam), **Luz** (quando o celular tem) e **Usar e tirar mais**. Ela só liga com o
  seu toque, mostra "Câmera ligada" e desliga quando você usa a foto, fecha ou sai da página. Só a foto que você escolher usar entra na mensagem.
- **Subir:** o arquivo sobe na hora, com a barra de progresso, e aparece acima da caixa de mensagem. Escreva o que quer
  ("deixa pronta pro feed com o texto Promoção") e envie. Dá para mandar só o arquivo, sem texto.
- **Onde fica:** em `midia-recebida/`, na pasta do projeto, que já vem com um `.gitignore` para nada ir para o git. Um
  arquivo com o mesmo nome vira `-2` e nada é sobrescrito.
- **Limites:** até 1 GB por arquivo e 10 por mensagem.
- **Formatos:**
  - foto: jpg, png, webp, gif;
  - vídeo: mp4, mov, webm, mkv, 3gp;
  - áudio: mp3, m4a, aac, ogg, wav.
  - Foto HEIC ainda não: no iPhone, use Ajustes > Câmera > Formatos > "Mais Compatível".
- **O agente vê a foto,** como no `/imagem` do terminal: até uns 15 MB de fotos por mensagem. Ele também recebe o
  caminho de cada arquivo para editar.
- **Vídeo:** mandar um vídeo (ou um áudio, para a trilha) liga a ferramenta `video` nesta execução, porque ela é sob
  demanda. Num aliado, vale a lista de ferramentas dele.
- **Resultado:** a foto editada, o vídeo e a capa aparecem na resposta, com o botão **Baixar**. Um arquivo acima de
  150 MB só carrega a prévia quando você toca em "Mostrar".
- **Recarregar:** a conversa volta com as fotos e os vídeos no lugar.
- **Página de voz:** o que o agente criar também aparece embaixo da resposta.

## A página de voz

### Usar

- **Falar:** toque no microfone (ou aperte **espaço**). Fale; quando você para, ele envia.
- **Parar:** enquanto o agente trabalha, o botão do microfone vira **Parar** (um quadrado). Ele e o **Esc** param o
  agente de verdade: ele não chama o modelo de novo, não usa a próxima ferramenta e uma pergunta aberta conta como
  "não". Um comando de terminal em andamento é interrompido, como o Ctrl+C de um terminal (v0.49.1). Já uma ação como
  gravar um arquivo termina antes, para não ficar pela metade.
  Fechar a página no meio também para o agente. O espaço continua sendo só "falar".
- **Contínuo:** depois de responder, ele volta a ouvir sozinho — uma conversa sem as mãos.
- **Falar respostas:** liga/desliga a leitura em voz alta (o texto aparece sempre).
- **Conversa:** o histórico desta sessão; "Limpar" começa do zero.
- **Digitar:** o campo de baixo funciona igual (Enter envia).
- **Permissões:** quando uma ferramenta precisa de confirmação (clicar no computador, tocar no celular, publicar numa
  rede...), a pergunta aparece **na página** com "Sim, permitir" / "Não" (ou outra resposta, como "sempre"). Sem
  resposta em 2 minutos, conta como "não".

### Voz: o que precisa

- **Chrome** ou **Edge** (no PC ou no Android). O Firefox não tem reconhecimento de voz; o Safari funciona em parte.
- O reconhecimento de voz do Chrome usa a internet (serviço do próprio navegador). A leitura em voz alta usa as vozes
  do sistema (português do Brasil, quando houver).
- Permita o microfone quando o navegador perguntar. `127.0.0.1` conta como endereço seguro, então funciona sem HTTPS.
- No celular (Termux): rode `gemini-code site` no Termux e abra o endereço no Chrome do próprio celular.

## Segurança

O modo site roda o agente com as ferramentas dele, então o servidor é fechado:

- só atende em `127.0.0.1` (outros aparelhos da rede não alcançam);
- toda chamada precisa da chave da sessão, que vai no fragmento do endereço (`#t=`: não vai para log nem para outros
  sites) e sai da barra de endereço assim que a página abre;
- outro site aberto no seu navegador não consegue mandar ordens: a chave é exigida, o servidor nunca libera CORS e
  confere a origem e o `Host` (contra *DNS rebinding*);
- a página só carrega os próprios arquivos (CSP fechada), não abre dentro de outro site e mostra tudo como texto — uma
  resposta do modelo nunca vira código na página;
- uma conversa por vez; mensagens de até 100.000 caracteres (v0.105.0; antes 16.000);
- página fechada no meio = agente parado (ninguém olhando, nada de seguir usando ferramentas nem gastando cota). A
  exceção é o modo até terminar, que você ligou para isso (v0.52.0).
- **A chave pela página (v0.52.0):**
  - a rota exige a mesma chave da sessão e as mesmas travas de origem e de `Host`;
  - aceita só o formato de uma chave do Gemini;
  - limites: uma conferência por vez e até 10 tentativas a cada 10 minutos;
  - a chave nunca volta nas respostas nem vai para o log;
  - a conferência só fala com o endereço fixo do Google e não segue redirecionamento.
- **Troca de aliado (v0.53.0):** pela mesma chave da sessão. Só para um aliado que existe, nunca no meio de uma
  resposta, e a conversa começa do zero: o histórico de um aliado não vai para outro. As ferramentas são as do aliado,
  como no `--aliado`.
- **Envio de arquivo (v0.51.0):**
  - É a única rota que não é JSON. Exige a mesma chave e passa pelas mesmas travas de origem e de `Host`.
  - Só aceita os tipos de foto, vídeo e áudio da lista, e um tipo próprio para os documentos (v0.116.0). Os tipos que outro site consegue mandar sem pedir licença ao
    navegador (`text/plain`, formulário) são recusados, e o servidor confere o que chegou: uma página HTML chamada de foto não entra, e um documento só fica se o leitor
    conseguir abrir.
  - A senha de um PDF (v0.116.0) vai uma vez, do cartão para o leitor, e não fica no log, na conversa nem no arquivo.
  - O nome do arquivo é limpo: só o nome, nunca uma pasta; a extensão vem do tipo, não do nome. O arquivo é recebido num
    temporário: um envio cortado no meio não deixa nada pela metade.
  - Se `midia-recebida` for um link para outro lugar (num projeto baixado da internet, por exemplo), o envio é recusado.
- **Prévias:** a página só mostra arquivos que este servidor registrou, recebidos ou criados nesta conversa. Na hora de
  mostrar, ele confere de novo: um arquivo trocado por um link, ou dentro das pastas de segredos do gemini-code (saúde,
  redes), não sai. A prévia é um `blob:` local; nada carrega de fora.

## Limites honestos

- Testado com um Chromium de verdade (a página sobe, a esfera desenha, a conversa vai e volta, as permissões aparecem)
  e com a voz **simulada**: este ambiente não tem microfone nem alto-falante. A qualidade do reconhecimento depende do
  navegador e do microfone.
- O estilo da esfera é inspirado nos assistentes de filmes de ficção; o desenho é próprio.
- A versão chat foi testada num Chromium de verdade, de ponta a ponta: resposta formatada, ferramenta, permissão no
  meio, recarregar e parar. Também passou por prints no tema claro, no escuro e no celular. O Markdown é um subconjunto
  do dia a dia; um recurso raro (HTML, nota de rodapé, título sublinhado) aparece como texto.
- Foto e vídeo pela página (v0.51.0):
  - **Testado** num Chromium de verdade com a tela de um Pixel 7, de ponta a ponta: mandar a foto e o vídeo, editar com
    as ferramentas de verdade, ver o resultado, baixar e recarregar.
  - **Não testado:** o navegador de um celular de verdade (Chrome do Android, Safari do iPhone).
  - **Prévia na memória:** a prévia de um vídeo grande é carregada inteira na memória do navegador.
  - **Arquivos ficam:** "Nova conversa" tira as prévias da página; os arquivos continuam em `midia-recebida/`.
- A chave e o modo até terminar (v0.52.0):
  - **Testado:** num Chromium de verdade, com um Gemini **falso**, porque este ambiente não tem internet nem modelo de
    IA: o cartão da chave, salvar e conversar, o botão "Até terminar" e a página que volta no meio.
  - **Não testado:** uma chave de verdade conferida com o Google, e o modelo real seguindo as marcas de fim.
- Um site só (v0.53.0):
  - **Testado:** num Chromium de verdade, de ponta a ponta:
    - trocar de aliado no topo, e a mensagem ir para ele;
    - ditar pelo microfone, com a mensagem indo sozinha e a resposta falada;
    - o "Ouvir" e o parar;
    - ir para o modo voz e voltar com a mesma conversa.

    O comando `site` foi testado de verdade, com a lista de aliados do usuário.
  - **Simulados:** o reconhecimento e a síntese de voz, porque aqui não há microfone, alto-falante nem internet.
  - **Não testado:** o microfone de um celular de verdade.
- O microfone de verdade e o Termux (v0.53.2):
  - **Testado:** num Chromium de verdade, com o pedido do microfone **simulado** (cada recusa: o site, o Android, o
    pedido fechado, o reconhecedor) e com um Termux **falso** no servidor: o Chrome recusa, o site ouve pelo Termux, a
    mensagem vai sozinha, tocar de novo cancela e o servidor encerra o comando, no chat e na esfera. O
    `termux-speech-to-text` foi trocado por scripts de verdade: o último parcial, o pedido de permissão, o prazo e o
    cancelar, sem deixar processo órfão.
  - **Não testado:** o Chrome e o Termux:API de um celular de verdade. Em algumas versões do Android, o reconhecimento
    pelo Termux:API pode não ouvir com o Chrome na frente; nesse caso o aviso diz o que conferir.
