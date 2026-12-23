// src/live/live.js
// "Live": conversa contínua por voz, tipo uma ligação — você fala, o
// gemini-code ouve, pensa, responde falando, e volta a ouvir. Sem precisar
// digitar nada. Usa Termux:API (termux-speech-to-text / termux-tts-speak).
//
// Fluxo de cada "turno":
//   1. ouve o microfone até você parar de falar (termux-speech-to-text)
//   2. manda o texto pro agente (com histórico da conversa)
//   3. fala a resposta em voz alta
//   4. volta pro passo 1
//
// Palavras de saída: "parar", "sair", "encerrar" (ditas por voz) ou Ctrl+C.
'use strict';

const chalk = require('../terminalColors');
const voice = require('../voice/voice');
const { runOnce } = require('../agent');
const { paraTerminal } = require('../ui/textoSeguro');

const PALAVRAS_DE_SAIDA = ['parar', 'sair', 'encerrar', 'tchau', 'stop'];

function pareceComandoDeSaida(texto) {
  const t = texto.trim().toLowerCase();
  return PALAVRAS_DE_SAIDA.some((p) => t === p || t === `${p}.` || t.endsWith(` ${p}`));
}

/**
 * Corta a resposta em pedaços menores pra falar mais rápido (a primeira
 * frase já começa a tocar enquanto o resto ainda seria gerado num cenário
 * de streaming real; aqui falamos em blocos por frase para não ficar um
 * bloco gigante de silêncio antes da fala começar).
 */
function dividirEmFrases(texto, tamanhoMax = 220) {
  const frases = texto.split(/(?<=[.!?])\s+/).filter(Boolean);
  const blocos = [];
  let atual = '';
  for (const frase of frases) {
    if ((atual + ' ' + frase).trim().length > tamanhoMax && atual) {
      blocos.push(atual.trim());
      atual = frase;
    } else {
      atual = (atual + ' ' + frase).trim();
    }
  }
  if (atual) blocos.push(atual);
  return blocos.length ? blocos : [texto];
}

/**
 * `deps`, se passado, sobrescreve `voice` (isTermuxApiAvailable/listen/speak)
 * e `runOnce` — existe só para testar o loop de conversa sem precisar do
 * Termux:API de verdade nem chamar a API do Gemini (ver
 * tests/live.test.js). Em uso normal (CLI) ninguém passa `deps`.
 */
async function runLive({ modelName, vozAtiva = true, deps = {} } = {}) {
  const voiceApi = deps.voice || voice;
  const runOnceFn = deps.runOnce || runOnce;

  if (!(await voiceApi.isTermuxApiAvailable())) {
    throw new Error(
      'O modo live precisa do Termux:API. Instale o app "Termux:API" e rode: pkg install termux-api'
    );
  }

  console.log(chalk.bold('\n🔴 gemini-code live — conversa por voz.'));
  console.log(chalk.dim('Fale normalmente. Diga "parar" ou "sair" (ou Ctrl+C) para encerrar.\n'));

  let history = [];
  let rodando = true;

  while (rodando) {
    console.log(chalk.cyan('🎤 ouvindo...'));
    let falaDoUsuario;
    try {
      falaDoUsuario = await voiceApi.listen();
    } catch (err) {
      console.error(chalk.red(`Erro ao ouvir o microfone: ${err.message}`));
      break;
    }

    if (!falaDoUsuario || !falaDoUsuario.trim()) {
      console.log(chalk.dim('(não entendi nada, tentando de novo)'));
      continue;
    }

    console.log(chalk.cyan(`você disse: `) + falaDoUsuario);

    if (pareceComandoDeSaida(falaDoUsuario)) {
      const despedida = 'Até mais!';
      console.log(chalk.green('gemini-code: ') + despedida);
      if (vozAtiva) await voiceApi.speak(despedida);
      break;
    }

    let resposta;
    try {
      const r = await runOnceFn(falaDoUsuario, { history, modelName, ...(await require('../aprender').usarNotas(falaDoUsuario, { conversa: 'live' })) });
      resposta = r.text;
      history = r.history;
    } catch (err) {
      resposta = `Deu um erro aqui: ${err.message}`;
    }

    console.log(chalk.green('gemini-code: ') + paraTerminal(resposta) + '\n');

    if (vozAtiva) {
      for (const bloco of dividirEmFrases(resposta)) {
        await voiceApi.speak(bloco);
      }
    }
  }
}

module.exports = { runLive, pareceComandoDeSaida, dividirEmFrases };
