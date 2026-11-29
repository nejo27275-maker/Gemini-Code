# Entrega v0.64.0 — o serviço de rotinas confiável, as APIs nas automações e a previsão do tempo

## O serviço de rotinas (`src/servicoRotinas.js`)

- **A trava** (`SERVICO_ROTINAS_PATH`, `~/.gemini-code/rotinas-servico.json`, 0600, em `PROTECTED_PATHS`):
  - `travar({ porta })` grava `{ pid, desde, porta }` com `wx` e devolve `liberar()`, que só apaga se a trava ainda
    for deste processo;
  - com outro serviço vivo, lança `JA_RODANDO`;
  - a trava velha (pid morto, ou o pid agora é de outro programa) é trocada;
  - `aindaDono()`: o serviço confere a cada passada do agendador e para se outro assumiu.
- **`ehServico(pid)`:** vivo, e a linha de comando (`/proc/PID/cmdline`) é `gemini-code[.js] routines
  service|servico|worker`. Sem `/proc`, basta estar vivo.
- **`estado()`**, **`parar()`** (SIGTERM) e **`ligarEmSegundoPlano()`** (o argv fixo, `detached`, `stdio: 'ignore'`;
  já rodando, só diz).
- **`acordar()`:** no Termux, `termux-wake-lock` pelo `termuxApi.rodar`. `soltar()` é assíncrono, e `soltarSync()`
  serve para o `exit` (o `termux-wake-unlock` achado na hora de acordar); cada um solta uma vez só.
- **O Termux:Boot:**
  - `instalarBoot`/`removerBoot`/`bootInstalado`/`textoBoot`;
  - o script fixo com `MARCA_BOOT`, 0700 e a saída para `/dev/null`;
  - nunca por cima de um arquivo sem a marca, nem por uma pasta que é link.

## O comando (`bin/gemini-code.js`)

- **`routines service`:**
  - a trava antes do agendador: o segundo serviço diz "já está rodando" e sai com 0;
  - a API com a porta ocupada só avisa, e o agendador continua;
  - o `termux-wake-lock`, com `--sem-acordar` para ligar sem ele;
  - tira os tratadores gerais de SIGINT/SIGTERM (o `encerrarComLimpeza` saía antes de soltar a trava) e para com
    calma; um `exit` solta a trava e o wake lock em qualquer outra saída.
- **`routines parar`**, **`routines boot [remover]`** (pergunta; fora do Termux, explica) e o **`routines status`** com
  o serviço e o boot.
- **`src/routineApi.js`:** o token novo só aparece com `stdout` num terminal.

## As automações

- **`src/automacoes/nos.js`:**
  - `VARIAVEL` e `pegarCaminho`: `{{no.campo.sub.0}}`, até 8 partes, só propriedades próprias, e listas pela posição;
  - `lerJson`: a resposta pelo tipo, ou pelo jeito do texto;
  - o nó `http` devolve `json`, e o resumo diz "(JSON)";
  - `NUMERO`: só um número decimal é número (o vazio não é mais 0);
  - o resumo do "Se" virou frase (`OPERADOR_FRASE`);
  - `TEM_DADOS_DE_NO` vale também para os caminhos.
- **`src/automacoes/motor.js`:** `httpPadrao` devolve o `tipo`, e lê também `application/*+json`.
- **`src/automacoes/fluxos.js`:**
  - `CIDADES` (as 27 capitais), `cidade`, `urlDoTempo` (latitude e longitude com 2 casas; `timezone=auto`; 2 dias) e
    `ehDoTempo`;
  - os modelos `chuva` e `tempo-manha`;
  - `modelo(id, { cidade | lat, lon })`;
  - os nós dos modelos mais espaçados.
- **`src/automacoesCommands.js`:** `--cidade`, `--lat`, `--lon`, e a ajuda com o `routines boot`.
- **`src/tools/automacaoTools.js`:** a saída `json` do `http` no texto dos tipos.
- **O site (`src/site/servidor.js`):**
  - `servicoDeRotinasPadrao` olha a trava primeiro;
  - `/api/automacoes/servico` (`acao: 'ligar'`, no máximo um a cada 10 s; sem ação, o estado);
  - o "desligado" vale só 2 s no cache;
  - os `modelos` com as `cidades`.
- **A página (`automacoes.{html,css,js}`):**
  - o botão "Ligar agora" na faixa;
  - o botão ⋯ com histórico, duplicar, exportar (Blob e `download`) e importar (o arquivo vira rascunho);
  - a cidade no topo do painel do nó do tempo, com desfazer;
  - `{{no.json}}` nas variáveis;
  - o cartão do site sem os parâmetros, e a organização automática mais espaçada.

## Testes

- **`tests/servicoRotinas.test.js`** (6), com processos de verdade: a trava, a linha de comando, parar e ligar, o wake
  lock, o Termux:Boot e o serviço inteiro (dois ao mesmo tempo, `status`, `parar`, Ctrl+C, morto à força, o token
  fora do log).
- **`tests/automacoes.test.js`** (+6): os caminhos no JSON, o "Se" sem o vazio virar 0, uma API num servidor local
  (inclusive `application/vnd.api+json`), os modelos do tempo, o motor com a previsão, o site ("Ligar agora", as
  capitais) e o comando.
- **`tests/automacoesNavegador.test.js`** (+1, num Chromium de verdade): a cidade, rodar com o JSON, "Ligar agora",
  histórico, exportar, duplicar e importar.
- **`tests/protectedPaths.test.js`:** a trava na lista.
