# Entrega v0.85.0 — efeitos sonoros e música por descrição, sem IA

Pedido: "Melhora ainda mais e continua da aonde parou".

- **Continuar:** o CI da v0.84.0 terminou todo verde no commit `9d5f3fe` (Node 22, 24 e 26, o lint, as varreduras e
  os dois apps Android).
- **Melhorar:** os dois comandos que ainda diziam "não implementado", o `media sound` e o `media music`, agora fazem
  o som de verdade, no aparelho; a IA ganhou a ação `efeito`; e o cowork recusa abrir com um `ws` que tem a falha
  corrigida na v0.84.0.

## Efeitos sonoros (`src/musica/efeitos.js`)

- **Sem IA, sem crédito e sem internet:** cada efeito é sintetizado aqui, num WAV estéreo de 44,1 kHz:
  - **ruído:** branco, rosa (filtro de Kellet) e marrom (integrador com perda), passado por filtros (os biquads do
    RBJ) para a chuva, o vento, o mar, a fogueira e os aplausos;
  - **tons:** o bip, o alarme, a sirene, o laser, o pulo e a moeda, com a onda quadrada sem serrilhado (polyBLEP);
  - **parciais:** o sino, a campainha e a notificação (as parciais de um sino), e o tique do relógio e o clique (as de
    um pedaço de madeira).
- **A lista (24):** chuva, trovão, vento, mar, fogueira, sino, campainha, notificação, bip, alarme, sirene, laser,
  moeda, pulo, explosão, aplausos, relógio, coração, pássaros, clique, whoosh, batida na porta, gota e ruído (branco,
  rosa ou marrom). "Tempestade", "temporal" e "storm" juntam a chuva forte, o vento e o trovão.
- **A descrição só escolhe dessa lista:**
  - a força perto de cada efeito ("chuva forte com trovão leve"): "muito forte" e "muito leve" vão mais longe, e
    "muita chuva" vale como forte;
  - as vezes: "3 bips", "toc toc toc", "trovão 2 vezes" (1 a 20, com aviso fora disso);
  - grave ou agudo (meia ou dobro da altura);
  - o bpm do coração ("acelerado" 120, "calmo" 55, o normal 70) e do relógio (40 a 200, com aviso);
  - a duração: "20 segundos", "meio minuto", "1 minuto", de 0,1 a 60 s (com aviso fora disso). Sem ela, o tamanho
    natural de cada efeito (o bip, 0,35 s; a chuva, 10 s);
  - até 4 juntos (com aviso: "usei os 4 primeiros").
- **A mistura:** cada efeito é feito à parte, com as suas rampas, e entra pelo seu trecho mais alto de 50 ms (não pelo
  pico de uma amostra): um tique de relógio não some debaixo da chuva. Junto de um som de ambiente, o pontual entra
  um pouco depois do começo.
- **O acabamento:** sem nível DC (passa-alta em 10 Hz), o começo e o fim no zero, um limitador com 5 ms de antecipação
  (só o 0,1% de amostras mais alto, no máximo 6 dB: um pingo ou uma palma não decide o volume de tudo) e o pico em
  -1 dBFS. Um valor inválido ou um som mudo é erro, nunca um arquivo estranho.
- **A mesma descrição dá o mesmo som:** a semente vem do texto normalizado.
- **O texto da pessoa:** o que ele entendeu vem escrito ("chuva forte + trovão, 20 s"). O que não está na lista fica
  de fora. Sem nenhum efeito da lista, o erro sugere o nome mais perto (distância de edição) e mostra a lista, sem
  repetir o texto da pessoa. O plano que vem de fora (`sintetizarEfeito` é exportado) é conferido de novo
  (`conferirEfeito`).

## Música por descrição (`src/musica/descricao.js`)

- **O estilo:** pop, rock, funk, lo-fi, sertanejo, eletrônica, bossa nova ou calma. Um estilo que não existe aqui usa
  o mais perto ("samba" vira bossa nova), com aviso; sem estilo, pop, com aviso e a lista.
- **O tom e a escala:** "em lá menor", "fá sustenido", "tom de ré", "Am", "F#m", "E maior", "key of C". "sol" e "do"
  soltos no meio da frase não viram tom. Sem escala, o clima escolhe: "triste" é menor, "alegre" é maior.
- **O andamento:** "140 bpm", ou o do estilo: mais rápido com "rápida" ou "agitada" (x1,25), mais lento com "lenta" ou
  "devagar" (x0,8).
- **O tamanho:** a duração vira compassos inteiros (de 1 a 64, com aviso fora disso).
- **Sai:** a música composta pelo mesmo compositor do estúdio (v0.67.0), validada, em .wav, .mid e .musica.json. Ela
  é original: nenhuma melodia ou letra de música conhecida.

## Onde os arquivos vão

- **`gemini-code media sound|music "descrição" [pasta]`** (`src/tools/mediaTools.js`): na pasta escolhida, ou em
  `./saida-media`.
  - **A pasta** (`pastaDeSaida` em `src/musica/arquivos.js`): nunca a da configuração do gemini-code nem o que é
    protegido ou secreto, conferido no caminho escrito e no real, antes e depois de criar (um link no meio do caminho
    também conta).
  - **Uma descrição que não serve** dá erro antes de criar a pasta.
- **A ação `efeito` da ferramenta `musica`:** só em `<projeto>/musicas` (a mesma regra da v0.67.0: nunca um link nem
  uma pasta protegida). O WAV é anunciado (`midiaGerada`), e o site mostra o áudio no chat.
- **Sempre arquivos novos** (`gravarNovos`): com o nome ocupado em qualquer uma das extensões, `-2`, `-3`... (os três
  arquivos da música com o mesmo número). Grava com `wx`, então um link com o nome do arquivo não é seguido.
- **O convidado do cowork** não grava: a ferramenta diz o que faria ("Entendi: sino, 4,5 s.") e para.

## Sem a senha e no modo solo

Os comandos locais do `media` (`MEDIA_LOCAL` em `bin/gemini-code.js`: `music`, `sound`, `local-edit`, `hologram-2d` e
`hologram-pyramid`) não pedem a senha da chave e funcionam no modo solo, porque não usam nenhuma IA. O `video`, o
`edit-video` e o `edit-last` (Gemini Omni Flash) continuam pedindo a senha e continuam bloqueados no modo solo. O
convidado do cowork não grava música nem som pelo terminal.

## O cowork e o `ws` (`src/cowork/transporte.js`)

- **O problema:** a v0.84.0 trocou o `ws` 8.21.3 pelo 8.23.1 por causa da falha GHSA-37g9-w4hg-h9qr (alta: quem
  manda ping e não lê as respostas enche a memória, e o servidor do cowork aceita o WebSocket antes da autenticação).
  Mas o `gemini-code atualizar` e o `git pull` trazem só o código: o `node_modules` fica como estava até um
  `npm install`. Uma instalação antiga seguia abrindo o cowork com o `ws` com a falha.
- **As versões afetadas** (o aviso do registro do npm, consultado daqui): o 8 de 8.0.0 até antes do 8.23.0, o 7 antes
  do 7.5.14, o 6 antes do 6.2.7 e o 5 antes do 5.2.8.
- **A trava:** o servidor e o cliente carregam o `ws` só por `carregarWs`. Abaixo do 8.23.0 (um pré-lançamento do
  8.23.0 também conta como abaixo, e um `ws` 7 também fica de fora, porque o cowork é feito para o 8), eles se recusam a
  abrir, antes de criar o token ou a configuração, e dizem o comando:
  `cd <pasta do gemini-code> && npm install --omit=dev` (a pasta entre aspas quando tem espaço).
- **O terminal:** o erro sai como "Erro: ...", com saída 1, sem a pilha do "Erro fatal".
- **O `gemini-code doctor`:** mostra a versão do `ws` e se ela serve (`cowork: { ws, versao, seguro, dica }`).
- **A conferência de segurança** (o fluxo do `skills/security-auditor`):
  - **o que se protege:** o agente do PC (arquivos e comandos) atrás do cowork;
  - **a entrada:** o WebSocket na rede local, antes da autenticação;
  - **os controles:** o piso no `package.json` (`^8.23.1`), o `package-lock.json` (8.23.1) e agora a trava na hora de
    abrir;
  - **conferido:** o `npm audit` dá 0 falhas; os testes de segurança passam (214); o `security:scan` e o
    `security:audit` dão 0 achados. O auditor defensivo marca como "execução de processo" os `.exec(` das expressões
    regulares dos arquivos novos e os `spawnSync` dos testes (o CLI do próprio gemini-code, com argumentos em lista):
    falsos positivos, revisados.

## Medido

Nos próprios arquivos de áudio (`tests/efeitosSonoros.test.js`):

- **As notas:** o bip em 1000 Hz (grave 500, agudo 2000); o sino em Dó 5 (523 Hz), com a parcial grave em 262 Hz; a
  campainha Mi 5 (659 Hz) e depois Dó 5; a notificação Sol 5 (784 Hz) e depois Dó 6 (1047 Hz); a moeda Dó 6, Mi 6 e
  Sol 6.
- **A altura que anda:** o laser desce; o pulo e a gota sobem; a sirene sobe e desce, de 650 a 1350 Hz.
- **O ritmo:** o relógio, um tique por segundo (meio segundo a 120 bpm); o coração, tum-tá a 70 bpm (120 quando
  acelerado); o alarme, 4 bips por ciclo; a porta, 3 batidas a 0,2 s.
- **A cor do ruído:** a energia de cada oitava sobe 3 dB no branco, fica igual no rosa e cai no marrom.
- **O estéreo:** o whoosh passa da esquerda para a direita; a chuva é larga (os dois lados diferentes); o bip fica no
  meio.
- **Todo efeito:** estéreo de 44,1 kHz, no tamanho dele, sem valor inválido nem DC, começando e terminando no zero,
  com o pico em -1 dBFS.
- **A mistura:** cada parte aparece no som (o sino na chuva, o trovão na tempestade, o coração no relógio).
- **O limitador:** os picos raros (palmas, pingos) não decidem o volume; um tom não muda.
- **O tempo, aqui (4 núcleos):** uma tempestade de 60 s em 1,5 s; 4 efeitos juntos por 60 s em 3,4 s (o maior caso).
  O teste aceita até 20 s, para um runner lento.
- **Mutações:** os testes dos efeitos pegaram as 6 mutações tentadas no motor. Nos testes novos desta entrega, as
  mutações tentadas também foram pegas: o convidado gravando, o WAV sem o anúncio para o chat, o cowork carregando o
  `ws` sem a trava e o pré-lançamento contando como corrigido.

## Os testes

- **Novos:**
  - `tests/efeitosSonoros.test.js` (20): as medidas acima, a leitura da descrição (números, minutos, "meio minuto",
    por extenso, o tom, a força, as vezes), os limites com aviso, os erros que não repetem o texto, e os comandos
    `media sound` e `media music` de verdade (arquivos novos, o link no lugar do arquivo, a pasta da configuração, o
    uso errado sem criar nada e o modo solo);
  - `tests/musica.test.js`: a ação `efeito` (o WAV, o anúncio para o chat, o `-2`, o nome escolhido, os limites, o
    convidado);
  - `tests/coworkTransporte.test.js` (3): as versões que servem, os erros com o comando, o `doctor`, e o
    `cowork server` e o `cowork connect` de verdade com um `ws` 8.21.3 de mentira (o token não é criado).
- **As suítes:**
  - **no Node 22, a suíte inteira:** 1941 testes (24 novos). Passam 1940, nenhum falha e 1 é pulado (o da pasta sem
    permissão, que só vale fora do root);
  - **no Node 24, as suítes tocadas** (os efeitos, a música, o cowork, o `doctor`, a mídia, o CLI e os plugins): 141 de
    141;
  - **a segurança:** o `test:security` (214 de 214), o `security:scan` e o `security:audit` (0 achados), o `npm audit`
    (0 falhas), a varredura de nomes repetidos (0) e o ESLint (sem aviso).

## Limites

- **Ninguém ouviu os efeitos daqui.** Eles foram conferidos por medidas no áudio. São sons de sintetizador, não
  gravações: a chuva soa como a chuva de um sintetizador.
- **O celular de verdade não foi testado.** Os tempos acima são deste contêiner; num celular, demora mais.
- **O som é feito de uma vez:** enquanto ele é feito (até uns 4 s aqui, no maior caso), o gemini-code espera. No site,
  é o mesmo que já acontecia com o WAV da música (v0.67.0).
- **Só os efeitos da lista existem.** A descrição é lida em português, com poucas palavras em inglês ("storm",
  "seconds", "key of").
- **O OSV-Scanner não está instalado aqui.** Aqui rodou o `npm audit`, com 0 falhas; o OSV confere no CI.
