// src/live/live.js — "Live": uma conversa por voz no terminal, como uma ligação. A pessoa fala, o gemini-code ouve, responde
// falando e volta a ouvir. No celular pelo Termux:API; v0.107.0: no computador, com o microfone e a voz dele (src/voice/voice.js).
//  - A fala da resposta começa na primeira frase pronta, enquanto o resto ainda está chegando.
//  - Enter corta a fala. Escrever e apertar Enter vale como ter falado.
//  - O microfone só vale quando aparece "ouvindo": o que ele pega enquanto a IA fala é jogado fora.
//  - Uma permissão (rodar um comando, apagar um arquivo) é respondida no teclado, nunca pela voz: a TV também diz "sim".
//  - Para sair: "parar", "sair", "encerrar" ou Ctrl+C. Depois de 10 minutos sem ninguém falar, ela termina sozinha.
'use strict';

const chalk = require('../terminalColors');
const { paraTerminal } = require('../ui/textoSeguro');

const PALAVRAS_DE_SAIDA = ['parar', 'sair', 'encerrar', 'tchau', 'stop'];
const CALADO_MAX_MS = 10 * 60 * 1000;
const PAUSA_MS = 1000; // quanto silêncio diz que a pessoa terminou

function pareceComandoDeSaida(texto) {
  const t = texto.trim().toLowerCase().replace(/[.!…]+$/, '');
  return PALAVRAS_DE_SAIDA.some((p) => t === p || t.endsWith(` ${p}`));
}

/** O que a pessoa escreve durante a conversa: `quando(fn)` recebe cada linha (fora das perguntas do agente). */
function abrirTeclado() {
  if (!process.stdin.isTTY) return { quando() {}, fechar() {} };
  const prompt = require('../ui/prompt');
  const rl = prompt.getShared();
  let quem = null;
  const linha = (t) => { if (quem) quem(t.trim()); };
  const sair = () => process.kill(process.pid, 'SIGINT'); // no meio de uma linha, a readline ficaria com o Ctrl+C
  rl.on('line', linha);
  rl.on('SIGINT', sair);
  return { quando(fn) { quem = fn; }, fechar() { rl.removeListener('line', linha); rl.removeListener('SIGINT', sair); prompt.closeShared(); } };
}

/**
 * `deps` troca a voz, o agente, o teclado e a tela nos testes: { voz: { criarOuvinte, falar }, runOnce, teclado, tela }.
 * Lança, antes de começar, com o que falta para ouvir.
 */
async function runLive({ modelName, vozAtiva = true, deps = {}, caladoMaxMs = CALADO_MAX_MS } = {}) {
  const voz = deps.voz || require('../voice/voice');
  const responder = deps.runOnce || require('../agent').runOnce;
  const R = require('../site/publico/resposta-nucleo');
  const { paraFala } = require('../site/publico/markdown-nucleo');
  const ouvinte = voz.criarOuvinte({ pausaMs: PAUSA_MS });
  const teclado = deps.teclado || abrirTeclado();
  const tela = deps.tela || process.stdout;

  tela.write(`${chalk.bold('\n🔴 gemini-code live — conversa por voz.')}\n`);
  tela.write(`${chalk.dim('Fale normalmente (ou escreva e aperte Enter). Enter corta a fala. Diga "parar" ou "sair", ou Ctrl+C, para encerrar.')}\n`);
  const paraOnde = require('../ditado').PARA_ONDE[ouvinte.para];
  tela.write(paraOnde ? `${chalk.dim(`${paraOnde} O microfone fica aberto durante a conversa.`)}\n\n` : '\n');

  let falante = vozAtiva ? require('../pc/voz').criarFalante(async (frase, o) => { const r = await voz.falar(frase, o); if (r && r.aviso) escrever(chalk.yellow(`(${r.aviso})\n`)); }) : null;
  let naLinha = false; // há um estado ("ouvindo...") na linha de agora
  const estado = (t) => { if (tela.isTTY) { tela.write(`${naLinha ? '\r\u001b[K' : ''}${t}`); naLinha = true; } else if (t) tela.write(`${t}\n`); };
  const escrever = (t) => { if (naLinha) { tela.write('\r\u001b[K'); naLinha = false; } tela.write(t); };

  let historico = [];
  let falouEm = Date.now();
  let mostrouOuvindo = false;

  async function escutar() {
    const ctrl = new AbortController();
    let escrito = '';
    teclado.quando((t) => { if (t) { escrito = t; naLinha = false; ctrl.abort(); } });
    try {
      const r = await ouvinte.ouvir({
        signal: ctrl.signal,
        aoAbrir() { if (!mostrouOuvindo) { mostrouOuvindo = true; estado(chalk.cyan('🎤 ouvindo...')); } },
        aoComecar() { require('../conexao').esquentar({ modelName }); },
        aoEntender() { estado(chalk.dim('(entendendo...)')); mostrouOuvindo = false; },
      });
      return escrito ? { texto: escrito, escrito: true } : r;
    } finally { teclado.quando(null); }
  }
  /** Espera a fala acabar; sem voz neste computador, a conversa segue por escrito. */
  async function terminarDeFalar() {
    if (!falante) return;
    try { await falante.esperar(); } catch (e) { escrever(chalk.yellow(`(não consegui falar, sigo por escrito: ${paraTerminal(e.message)})\n`)); falante = null; }
  }
  const dizer = (t) => { const limpo = paraFala(t); if (falante && limpo.trim()) falante.dizer(limpo); };

  async function responderFalando(fala) {
    const frases = R.criarFrases();
    const seguranca = require('../seguranca');
    const filtro = seguranca.filtroDaConfig(require('../config').loadConfig());
    const nome = 'gemini-code: ';
    const desenho = require('../ui/respostaTerminal').para(tela, { cor: chalk.ativo, coluna: nome.length });
    let veio = false;
    let calado = false;
    const mostrar = (t) => { if (!t) return; if (!veio) { veio = true; escrever(chalk.green(nome)); } tela.write(desenho.empurrar(paraTerminal(t))); if (!calado) frases.empurrar(t).forEach(dizer); };
    const fechar = () => { mostrar(filtro.fim()); if (veio) tela.write(desenho.fim()); if (!calado) frases.fim().forEach(dizer); };
    teclado.quando((t) => { if (!t && falante && !calado) { calado = true; falante.calar(); tela.write(chalk.dim('(parei de falar)\n')); } });
    // quem pergunta é o terminal; a voz só avisa para a pessoa olhar
    const prompt = require('../ui/prompt');
    let desligar = () => {};
    const perguntar = async (p) => {
      desligar();
      if (!calado) dizer('Preciso da sua permissão: olhe a tela e responda no teclado.');
      try { return await prompt.ask(p); } finally { desligar = prompt.definirPerguntador(perguntar); }
    };
    if (vozAtiva) desligar = prompt.definirPerguntador(perguntar);
    try {
      const r = await responder(fala, {
        history: historico, modelName, voz: vozAtiva, nivel: R.avaliar(fala).nivel, ...(await require('../aprender').usarNotas(fala, { conversa: 'live' })),
        onText: (t) => mostrar(filtro.empurrar(t)), antesDeEscrever: () => { if (veio) fechar(); veio = false; }, onAviso: (t) => escrever(chalk.yellow(`${paraTerminal(t)}\n`)),
      });
      if (!veio && r.text) mostrar(seguranca.filtroLigado(require('../config').loadConfig()) ? seguranca.filtrarPalavroes(r.text) : r.text);
      fechar();
      historico = r.history;
      return r;
    } catch (e) {
      // o que já foi feito não se perde: "continue" segue dali
      if (Array.isArray(e.historicoParcial) && e.historicoParcial.length > historico.length) historico = e.historicoParcial;
      const t = `Deu um erro aqui: ${e.message}`;
      escrever(`${chalk.green(nome)}${paraTerminal(t)}`);
      dizer(t);
      return null;
    } finally {
      desligar();
      tela.write('\n');
      await terminarDeFalar();
      tela.write('\n');
      teclado.quando(null);
    }
  }

  try {
    for (;;) {
      let r;
      try { r = await escutar(); } catch (e) {
        escrever(chalk.red(`Não consegui ouvir: ${paraTerminal(e.message)}\n`));
        if (!e.texto) break; // o microfone não abre; quando só a transcrição falhou, dá para tentar de novo
        continue;
      }
      if (r.parado) break;
      const fala = (r.texto || '').trim();
      if (!fala) {
        if (Date.now() - falouEm < caladoMaxMs) continue;
        escrever('Ninguém falou nos últimos minutos: encerrei a conversa e fechei o microfone.\n');
        break;
      }
      if (!r.escrito) escrever(`${chalk.cyan('você disse: ')}${paraTerminal(fala)}\n`);
      if (pareceComandoDeSaida(fala)) {
        escrever(`${chalk.green('gemini-code: ')}Até mais!\n`);
        dizer('Até mais!');
        await terminarDeFalar();
        break;
      }
      const resposta = await responderFalando(fala);
      if (resposta && resposta.encerrada) { escrever(`${chalk.yellow(require('../seguranca').AVISO_ENCERRADA)}\n`); break; }
      falouEm = Date.now();
      mostrouOuvindo = false;
    }
  } finally {
    if (falante) falante.calar();
    ouvinte.fechar();
    teclado.fechar();
  }
}

module.exports = { runLive, pareceComandoDeSaida };
