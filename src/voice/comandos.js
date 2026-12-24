// src/voice/comandos.js (v0.107.0) — "gemini-code voice ...": falar um texto, ouvir e responder, escolher a voz e testar o
// microfone, no celular (Termux:API) e no computador (Windows, Mac e Linux).
'use strict';

const { paraTerminal } = require('../ui/textoSeguro');
const V = require('../pc/voz');
const voice = require('./voice');

const AJUDA = [
  'A voz do gemini-code (no celular, pelo Termux:API; no computador, com o que ele já tem):',
  '  gemini-code voice say "texto"          fala o texto (sem texto, lê o que vier: gemini-code run "..." | gemini-code voice say)',
  '        [--voz NOME] [--velocidade 1.2] [--salvar fala.wav]',
  '  gemini-code voice listen               ouve até você parar de falar e responde falando  [--so-texto]: só escreve o que ouviu',
  '  gemini-code voice vozes [BUSCA]        as vozes deste computador (ex.: vozes pt)',
  '  gemini-code voice usar NOME|auto       escolhe a voz (auto: a melhor em português)',
  '  gemini-code voice velocidade 0.5..2    mais devagar ou mais rápido (1: normal)',
  '  gemini-code voice testar               fala uma frase e ouve você: diz se a voz e o microfone funcionam',
  'A conversa inteira por voz: gemini-code live',
  'O que você fala vira texto no próprio computador se houver o Whisper (whisper-cli e um modelo em GEMINI_CODE_WHISPER_MODEL);',
  'senão, o som vai para o Gemini, na sua chave, e não fica gravado. No celular, quem ouve é o reconhecimento do Android.',
];
const L = (nivel, texto) => ({ nivel, texto });
const falha = (...textos) => ({ codigo: 1, linhas: textos.map((t) => L('erro', t)) });
const numero = (v) => String(v).replace('.', ',');

/** Tira "--nome valor" da lista; '' quando não veio. */
function opcao(args, nome) {
  const i = args.indexOf(`--${nome}`);
  if (i < 0) return '';
  const [, v = ''] = args.splice(i, 2);
  return v;
}
const lerEntrada = () => new Promise((resolve) => {
  if (process.stdin.isTTY) { resolve(''); return; }
  let t = '';
  process.stdin.setEncoding('utf8').on('data', (d) => { if (t.length < V.MAX_FALAR) t += d; }).on('end', () => resolve(t)).on('error', () => resolve(t));
});

async function dizer(args) {
  const velocidade = opcao(args, 'velocidade');
  const voz = opcao(args, 'voz');
  const salvar = opcao(args, 'salvar');
  const texto = (args.join(' ') || await lerEntrada()).trim();
  if (!texto) return falha('Uso: gemini-code voice say "texto" [--voz NOME] [--velocidade 1.2] [--salvar fala.wav]');
  const cfg = require('../config').loadConfig();
  const o = { voz: voz || cfg.vozDoComputador, velocidade: velocidade || cfg.velocidadeDaVoz };
  if (salvar) { const r = await require('../audio').gerarFala({ texto, saida: salvar, voz: o.voz, velocidade: Math.round(165 * V.lerVelocidade(o.velocidade)) }); return { linhas: [L('ok', `Fala salva: ${r.arquivo} (${paraTerminal(r.mecanismo)})`)] }; }
  const r = await voice.speak(texto, o);
  return { linhas: [], ...(r.falou ? {} : { codigo: 1 }) };
}

/** Ouve uma vez, dizendo na tela o que está acontecendo. */
async function ouvir({ tela = process.stderr } = {}) {
  const pode = voice.podeOuvir();
  const paraOnde = require('../ditado').PARA_ONDE[pode.para];
  if (paraOnde) tela.write(`${paraOnde}\n`);
  return voice.listen({ aoAbrir: () => tela.write('🎤 ouvindo... fale\n'), aoEntender: () => tela.write('(entendendo...)\n') });
}

async function testar() {
  const c = voice.contexto();
  const linhas = [];
  let ruim = false;
  const fala = voice.podeFalar(c);
  if (!fala.ok) { ruim = true; linhas.push(L('erro', `Falar: falta um sintetizador. Instale com: ${fala.falta}`)); } else {
    try {
      const r = await voice.falar('Olá! Esta é a voz do gemini-code. Agora fale alguma coisa.');
      linhas.push(L('ok', `Falar: funciona${r.voz ? ` (voz: ${paraTerminal(r.voz)})` : ''}. Você ouviu? Se não, confira o volume e a saída de som.`));
      if (r.aviso) linhas.push(L('aviso', r.aviso));
    } catch (e) { ruim = true; linhas.push(L('erro', `Falar: ${paraTerminal(e.message)}`)); }
  }
  try {
    const t = await ouvir();
    if (t) linhas.push(L('ok', `Ouvir: funciona. Entendi: "${paraTerminal(t)}"`)); else { ruim = true; linhas.push(L('aviso', 'Ouvir: o microfone abriu, mas não ouvi ninguém falar. Chegue mais perto e tente de novo.')); }
  } catch (e) { ruim = true; linhas.push(L('erro', `Ouvir: ${paraTerminal(e.message)}`)); }
  return { linhas, ...(ruim ? { codigo: 1 } : {}) };
}

/**
 * @param {string[]} rest
 * @param {{ responder?: (fala: string) => Promise<string> }} o `responder`: manda a fala para o agente, mostra a resposta e a devolve
 * @returns {Promise<{ linhas: Array<{ nivel: string, texto: string }>, codigo?: number }>}
 */
async function executar(rest = [], { responder } = {}) {
  const [sub = '', ...args] = rest;
  if (['', 'ajuda', 'help'].includes(sub)) return { linhas: AJUDA.map((t) => L('info', t)) };
  if (['say', 'dizer', 'falar'].includes(sub)) return dizer(args);
  if (['testar', 'teste'].includes(sub)) return testar();
  if (['listen', 'ouvir'].includes(sub)) {
    const texto = await ouvir();
    if (!texto) return falha('Não ouvi ninguém falar.');
    if (args.includes('--so-texto') || !responder) { console.log(texto); return { linhas: [] }; }
    console.log(`Você disse: ${paraTerminal(texto)}`);
    // a fala sai sem os sinais do Markdown e termina numa frase inteira (o resto está na tela)
    const fala = require('../site/publico/markdown-nucleo').paraFala(await responder(texto));
    const corte = fala.length > 900 ? fala.slice(0, 900).replace(/([.!?])[^.!?]*$/, '$1') : fala;
    await voice.speak(corte === fala ? fala : `${corte} O resto está na tela.`);
    return { linhas: [] };
  }
  if (sub === 'vozes') {
    const { semAcento } = require('../pc/comum');
    const busca = semAcento(args.join(' '));
    const todas = await voice.vozes();
    if (!todas.length) return { linhas: [L('info', voice.contexto().sistema === 'termux' ? 'No celular, a voz é a do Android: Configurações › Acessibilidade › Conversão de texto em voz.' : 'Este computador não disse quais vozes tem.')] };
    const l = todas.filter((v) => !busca || semAcento(`${v.nome} ${v.idioma}`).includes(busca));
    const cfg = require('../config').loadConfig();
    const atual = V.escolherVoz(todas, cfg.vozDoComputador);
    const nome = (v) => `${v === atual ? '→ ' : '  '}${paraTerminal(v.nome)}${v.nome === v.idioma ? '' : ` (${paraTerminal(v.idioma)})`}`;
    return { linhas: [...l.slice(0, 200).map((v) => L(v === atual ? 'ok' : 'info', nome(v))), L('info', `${l.length} voz(es)${busca ? ` com "${args.join(' ')}"` : ''}. Para escolher: gemini-code voice usar NOME`)] };
  }
  if (sub === 'usar') {
    const nome = args.join(' ').trim();
    if (!nome) return falha('Uso: gemini-code voice usar NOME|auto');
    const { saveConfig } = require('../config');
    if (/^(auto|automatico|automático|padrao|padrão)$/i.test(nome)) { saveConfig({ vozDoComputador: '' }); return { linhas: [L('ok', 'Voz: automática (a melhor em português deste computador).')] }; }
    const { semAcento } = require('../pc/comum');
    const lista = await voice.vozes();
    const achada = lista.find((v) => semAcento(v.nome) === semAcento(nome)) || lista.find((v) => semAcento(v.nome).includes(semAcento(nome)));
    if (!achada) return falha(`não achei a voz "${paraTerminal(nome)}". Veja as que existem: gemini-code voice vozes`);
    saveConfig({ vozDoComputador: achada.nome });
    return { linhas: [L('ok', `Voz: ${paraTerminal(achada.nome)}. Para ouvir: gemini-code voice say "Olá!"`)] };
  }
  if (['velocidade', 'ritmo'].includes(sub)) {
    const v = Number(String(args[0] || '').replace(',', '.'));
    if (!(v >= 0.5 && v <= 2)) return falha('Uso: gemini-code voice velocidade 0.5..2   (1: normal; 1.3: mais rápido)');
    require('../config').saveConfig({ velocidadeDaVoz: v });
    return { linhas: [L('ok', `Velocidade da voz: ${numero(v)}.`)] };
  }
  return falha(`não conheço "voice ${paraTerminal(sub)}". Veja: gemini-code voice ajuda`);
}

module.exports = { executar, AJUDA };
