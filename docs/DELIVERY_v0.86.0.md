# Entrega v0.86.0 — a aba Efeitos do estúdio, mais seis sons e o instrumento da melodia

Pedido: "Melhora ainda mais".

- **De onde partiu:** o CI da v0.85.0 terminou todo verde no commit `fa46f69` (12 de 12).
- **O que melhorou:**
  - os efeitos sonoros chegaram ao estúdio de música do site, numa aba nova;
  - a IA parou de travar o site enquanto faz um som;
  - vieram seis efeitos novos;
  - a música por descrição escolhe o instrumento da melodia.

## A aba Efeitos (`src/site/publico/musica.html`, `musica.js`)

- **A página:**
  - o campo do som (até 300 caracteres) e os segundos, opcionais (de 0,1 a 60, conferidos pelo próprio navegador);
  - "Fazer o som" e 12 ideias para tocar;
  - o cartão do resultado, com o nome do que foi entendido, os avisos, o áudio e "Baixar o .wav".
- **Como funciona:**
  1. A página lê o texto com os mesmos núcleos do Node (`entenderEfeito`).
  2. O som é sintetizado num Web Worker (`/efeitos-nucleo.js`). Entra só `{ id, plano }`, e saem os dois canais
     (transferidos, sem cópia).
  3. O WAV sai pelo `wav()` do estúdio e toca por um endereço `blob:`.
  4. Nenhum pedido vai ao servidor, e não há IA.
- **Sem internet:** os dois núcleos são arquivos do site (`src/site/servidor.js`) e estão na lista do service worker
  (`ARQUIVOS`, cache `gemini-code-0.86.0`). Com o app instalado, a aba faz o som com o gemini-code desligado.
- **O cuidado de sempre:**
  - tudo é montado com `textContent`;
  - o erro ("Não deu: ...") nunca repete o texto da pessoa;
  - o áudio para ao sair da aba;
  - sem o núcleo carregado, a aba nem aparece.
- **O mesmo som do terminal:** o .wav da página é igual, byte a byte, ao do `gemini-code media sound` (o teste
  compara o SHA-256).

## Os núcleos na página

- **Mudaram de lugar** (`git mv`, o histórico fica):
  - `src/musica/efeitos.js` virou `src/site/publico/efeitos-nucleo.js`;
  - `src/musica/descricao.js` virou `src/site/publico/descricao-nucleo.js`.
- **São UMD,** como o `musica-nucleo.js`:
  - na página, `window.EfeitosNucleo` e `window.DescricaoNucleo`;
  - no Node, `module.exports`;
  - as peças de fora são pedidas só na hora: o `module.require` no Node e os globais da página no navegador;
  - num Web Worker, só a síntese roda.
- **Quem chamava foi atualizado:** `src/tools/mediaTools.js`, `src/tools/musicaTools.js`, `src/musica/arquivos.js` e
  os testes.

## A IA não trava o site (`src/musica/contas.js`)

- **`fazer(pedido, { prazoMs, signal })`:** o efeito (`{ plano }`), o WAV de uma música (`{ musica }`) e a análise
  de um áudio (`{ amostras, taxa }`) num worker_thread.
- **Os cortes:**
  - "Parar" e o Ctrl+C cortam, pelo `acompanharTarefa` de `src/emAndamento.js`;
  - o sinal de quem chamou corta também;
  - passar do prazo (2 min) dá "o som passou de 2 min e foi cortado".
- **Sem cópia:** as amostras vão para o worker transferidas, e os bytes do WAV voltam do mesmo jeito.
- **Na ferramenta `musica`:** o `efeito`, o WAV do `compor`/`propor` e o `analisar` usam o worker.
  - Parado no meio, nada é gravado, e a resposta é "Parado a pedido: o som não foi feito e nada foi gravado."
- **Antes:** a síntese rodava na linha principal do servidor do site. Um efeito de 60 s ou a análise de um áudio
  longo deixavam o site parado, e o "Parar" só chegava depois.
- **O terminal** (`media sound|music`) continua fazendo na hora: ali nada mais roda junto.

## Seis efeitos novos (agora são 30)

- **grilos:** de 2 a 5 grilos, conforme a força. Cada um tem:
  - um tom agudo (3,8 a 5,2 kHz);
  - pulsos de 16 ms a cada 32 ms, 3 ou 4 por chilreio, de 1,6 a 3 chilreios por segundo;
  - o seu lugar no estéreo.
- **passos:** o calcanhar (um baque grave) e, 45 ms depois, a sola raspando.
  - Um pé de cada lado.
  - 110 bpm; "correndo" 170, "devagar" 80, ou o bpm escrito.
- **digitação:** palavras de 2 a 8 teclas e o espaço (maior e mais grave), com uma pausa de vez em quando.
  - A tecla é o estalo do plástico mais o "toc" dela descendo.
  - umas 7 teclas por segundo dentro de uma palavra; "rápido" 11, "devagar" 4.
- **telefone:** o martelinho batendo em dois sinos (1250 e 1610 Hz), 20 vezes por segundo, por 1 s ("trrrim").
  - Os toques começam a cada 3 s, 2 por padrão ("telefone tocando 3 vezes" dá 3).
- **rio:** um chiado médio que oscila e bolhas pequenas.
  - "riacho", "córrego" e "leve": menos chiado e mais bolhas.
  - "cachoeira", "cascata" e "correnteza": mais chiado e mais grave, e as bolhas somem no meio.
- **buzina:** duas cornetas numa terça maior (415 e 519 Hz), uma onda quadrada um pouco abafada.
  - "buzina 2 vezes" repete; "buzina, 2 segundos" segura.
- **Os nomes** ficam na mesma lista fixa dos outros (com poucos em inglês: "crickets", "footsteps", "typing",
  "phone", "river", "horn").

## O instrumento e o "calma" (`descricao-nucleo.js`, `musica-nucleo.js`)

- **O instrumento da melodia:**
  - "no piano", "no piano elétrico" ("rhodes"), "no sintetizador" ("synth"), "nas cordas" ("orquestra"), "no violão"
    ou "no sino" ("caixinha de música", "xilofone");
  - o que o estúdio não tem vira o mais perto, com aviso:
    - "guitarra", "ukulele" e "cavaquinho" vão no violão;
    - "violino", "violoncelo" e "harpa", nas cordas;
    - "flauta", "saxofone", "trompete", "gaita", "sanfona" e "órgão", no sintetizador;
  - o `compor()` só aceita um instrumento de melodia da lista (nunca a bateria, o instrumento copiado nem uma chave
    herdada como `__proto__`);
  - o baixo, os acordes e a bateria continuam os do estilo;
  - o texto do que foi entendido diz o instrumento: "Bossa nova com a melodia no violão, Dó maior, 120 bpm, 8
    compassos (16 s)".
- **"Calma" num gênero:**
  - um gênero escrito ganha do "calma": "bossa nova calma" é bossa nova, agora um pouco mais lenta (x0,85: 102 bpm).
    Antes, ficava em 120;
  - "pop calmo" é pop a 85 bpm;
  - só "música calma" é o estilo Calma (70 bpm).

## Medido

Nos próprios arquivos de áudio (`tests/efeitosSonoros.test.js`):

- **Os grilos:**
  - o pico entre 3,7 e 5,3 kHz;
  - o volume volta a cada 32 ms (±2);
  - trechos claramente à esquerda e outros à direita (pelo menos 5 de cada), e os dois lados diferentes.
- **O telefone:**
  - o pico em 1250 ou 1610 Hz;
  - o volume volta a cada 50 ms (20 batidas por segundo);
  - silêncio entre os toques, o segundo toque igual ao primeiro, e "3 vezes" com o terceiro toque.
- **Os passos** (110, 170 correndo, 80 devagar, 140 pedido):
  - o número de passos certo (±1) e o intervalo certo (±30 ms);
  - o passo par mais à esquerda e o ímpar mais à direita;
  - o som grave (centroide abaixo de 1,5 kHz).
- **A digitação:**
  - a normal tem de 4 a 9 teclas por segundo; a rápida, mais de 25% a mais; a devagar, mais de 25% a menos;
  - é aguda (centroide acima de 1,5 kHz) e feita de estalos (curtose alta).
- **O rio:**
  - sem buracos (nenhum trecho de 0,1 s abaixo de 35% da média);
  - mais grave que a chuva (centroide abaixo de 70% do dela), e a cachoeira mais grave que o riacho (1,5 vez mais
    energia abaixo de 400 Hz);
  - o riacho com mais bolhas.
- **A buzina:**
  - 415 Hz (±6) e a razão 1,25 (±0,02);
  - "3 vezes" dá 3 ataques, e "2 segundos" dura 2 s;
  - "grave" fica em 207,5 Hz (±4).
- **O worker** (`tests/musicaContas.test.js`):
  - o efeito, o WAV e a análise dão o mesmo resultado, byte a byte, da conta feita na hora;
  - o relógio de 5 ms da linha principal bate enquanto o som é feito (na conta feita na hora, nenhuma vez);
  - "Parar", o Ctrl+C e o sinal cortam em menos de 2 s, e o prazo corta;
  - um pedido errado é recusado (`__proto__` no plano, amostras que não são `Float32Array`);
  - a ferramenta parada no meio não grava nada.
- **O tempo, aqui (4 núcleos):**
  - 10 s de grilos em 81 ms, e 12 s de riacho em 535 ms;
  - 60 s de riacho com pássaros em 3,1 s;
  - a tempestade de 60 s em 2,0 s na hora e 2,2 s no worker. Enquanto isso, o relógio de 5 ms da linha principal
    bateu 434 vezes.
- **A página** (`tests/musicaNavegador.test.js`, num Chromium de verdade):
  - o Web Worker é o `/efeitos-nucleo.js`;
  - o .wav da página tem o mesmo SHA-256 do Node;
  - o download se chama `sino.wav`;
  - "Passos correndo" dá "Passos (170 bpm), 2 s";
  - o erro não repete o texto;
  - os segundos acima de 60 são barrados pelo navegador, e "bip, 90 segundos" escrito vira "Bip, 60 s" com o aviso;
  - nenhum erro na página.
- **Sem o servidor** (`tests/siteForaDoAr.test.js`): com o site parado e o app instalado, a ideia "Chuva forte com
  trovão" dá "Chuva forte + trovão, 10 s", sem a faixa e sem erro no console.
- **A auditoria das páginas** (`tests/paginasEstados.test.js`): o estado "um efeito feito" no tema claro e no escuro,
  em 390 e 1280 px. Também foi conferido em 320 px, por print.
- **Mutações** (cada uma tentada e desfeita; os testes pegaram todas):
  - o worker sem o `acompanharTarefa`;
  - os passos sem alternar o lado;
  - o telefone a 10 Hz e sem estéreo;
  - a buzina numa quinta (1,5);
  - o rio com quase nenhuma bolha;
  - o `/efeitos-nucleo.js` fora da lista do service worker.

## Os testes

- **Novos:**
  - `tests/musicaContas.test.js` (4):
    - o worker dá o mesmo resultado, byte a byte (o efeito, o WAV e a análise), com a linha principal livre;
    - "Parar", o Ctrl+C, o sinal e o prazo cortam (o prazo da análise diz que foi a análise);
    - os pedidos errados são recusados;
    - na ferramenta, o efeito parado no meio não grava nada, e a análise parada diz que foi a análise;
  - `tests/efeitosSonoros.test.js` (3 novos, agora 23): os seis efeitos novos medidos no áudio. O teste da música por
    descrição ganhou o instrumento e o "calma";
  - `tests/musicaNavegador.test.js` (1 novo): a aba Efeitos num Chromium de verdade;
  - `tests/paginasEstados.test.js`: o estado "um efeito feito";
  - `tests/siteForaDoAr.test.js`: o efeito com o site fora do ar;
  - `tests/musica.test.js`: a página com os dois núcleos novos (servidos com a CSP e na ordem certa).
- **As suítes:**
  - **no Node 22, a suíte inteira:** 1949 testes (8 novos). Passaram 1947 e 1 foi pulado (o da pasta sem permissão,
    que só vale fora do root);
  - **1 falhou nessa rodada:** o teste da página da música ainda esperava a lista de scripts antiga. O teste foi
    corrigido (os dois núcleos novos na ordem certa e servidos com a CSP);
  - **corrigido depois da rodada:** a análise parada ou cortada dizia "o som". Os arquivos da música rodaram de novo
    no Node 22: 50 de 50;
  - **no Node 24, as suítes tocadas** (os efeitos, a música, o worker, a música no navegador, os estados, a auditoria
    e o teclado das páginas, o site fora do ar, o site e a mídia): 97 de 97;
  - **a segurança:**
    - o `test:security`: 214 de 214;
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 falhas;
    - o auditor defensivo: 624 avisos médios, o mesmo número da v0.85.0 (os `.exec(` das expressões regulares e os
      `spawnSync` dos testes, falsos positivos já revisados);
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` passa;
    - o ESLint 10.1.0 (o mesmo do CI) no repositório inteiro: sem aviso.

## Limites

- **Ninguém ouviu os efeitos daqui.** Eles foram conferidos por medidas no áudio. São sons de sintetizador, não
  gravações:
  - o telefone é o de campainha antiga;
  - a buzina é de carro;
  - os passos são de sapato num chão duro.
- **O celular de verdade não foi testado.** Os tempos acima são deste contêiner; num celular, demora mais. O Web Worker
  e o service worker foram conferidos no Chromium daqui.
- **A aba não guarda o som:** recarregada a página, ele some. Baixe o .wav para ficar com ele.
- **O instrumento muda só a melodia.** O resto da banda é o do estilo.
- **O terminal espera:** o `gemini-code media sound|music` faz o som na hora e espera ficar pronto (até uns 3 s aqui,
  no maior caso).
- **Só os efeitos da lista existem.** A descrição é lida em português, com poucas palavras em inglês.
