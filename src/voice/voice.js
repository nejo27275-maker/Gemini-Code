// src/voice/voice.js — a voz: falar, ouvir e a conversa por voz. No celular, pelo Termux:API (o app e o pacote termux-api);
// v0.107.0: no computador, com o que o Windows, o Mac e o Linux já têm (src/pc/voz.js), e a fala vira texto em src/ditado.js.
// Tudo assíncrono: enquanto a voz fala ou ouve, o Ctrl+C e o "Parar" continuam funcionando.
'use strict';

const V = require('../pc/voz');
const T = require('./ouvirNoTermux');

let guardado = null;
const contexto = () => (guardado ||= require('../computador').preparado());
const config = () => { try { return require('../config').loadConfig(); } catch { return {}; } };

const semCelular = () => process.env.GEMINI_CODE_FORCE_NO_TERMUX_API === '1'; // para os testes: ninguém define no uso normal
const SEM_TERMUX = 'Termux:API não encontrado: rode "pkg install termux-api" e instale o app Termux:API (da mesma loja do Termux).';

/** Dá para ouvir aqui? { ok, onde: 'celular' | 'computador', para: 'celular' | 'aqui' | 'gemini' } ou { ok: false, falta }. */
function podeOuvir({ c = contexto(), cfg = config(), env = process.env } = {}) {
  if (!semCelular() && T.programaDoTermux()) return { ok: true, onde: 'celular', para: 'celular' };
  if (c.sistema === 'termux') return { ok: false, onde: 'celular', falta: SEM_TERMUX };
  const mic = V.podeOuvir(c);
  if (!mic.ok) return { ok: false, onde: 'computador', falta: V.erroDoMicrofone(c, 'falta-programa').message };
  const q = require('../ditado').quem({ cfg, env });
  return q.motivo ? { ok: false, onde: 'computador', falta: q.motivo } : { ok: true, onde: 'computador', para: q.onde };
}

const erro = (mensagem, extra = {}) => Object.assign(new Error(mensagem), extra);
/**
 * O microfone para uma ou várias falas: `ouvir()` devolve { texto }, { silencio: true } ou { parado: true }; `fechar()`.
 * `aoAbrir`: já pode falar; `aoComecar`: a pessoa começou; `aoEntender`: ela parou, e a fala está virando texto.
 */
function criarOuvinte({ c = contexto(), cfg = null, ...detector } = {}) {
  const pode = podeOuvir({ c, ...(cfg ? { cfg } : {}) });
  if (!pode.ok) throw erro(pode.falta, { paraPessoa: pode.falta });
  if (pode.onde === 'celular') {
    return {
      ...pode,
      async ouvir({ signal, aoAbrir } = {}) {
        if (aoAbrir) aoAbrir();
        try { const texto = (await T.ouvirCom(T.programaDoTermux(), { signal })).trim(); return texto ? { texto } : { silencio: true }; } catch (e) { if (e.cancelado) return { parado: true }; throw e; }
      },
      fechar() { /* cada escuta abre e fecha a sua */ },
    };
  }
  const mic = V.criarMicrofone(c);
  return {
    ...pode,
    async ouvir({ signal, aoAbrir, aoComecar, aoEntender } = {}) {
      let r;
      try { r = await mic.ouvirFala({ ...detector, signal, aoAbrir, aoComecar }); } catch (e) { throw erro(e.message, { codigo: e.codigo, paraPessoa: V.erroDoMicrofone(c, e.codigo || 'demorou').message }); }
      if (!r.som) return r;
      if (aoEntender) aoEntender();
      const t = await require('../ditado').escrever(r.som, { signal, ...(cfg ? { cfg } : {}) });
      if (t.parado) return { parado: true };
      if (t.motivo) throw erro(t.motivo, { paraPessoa: t.motivo, texto: true });
      return t.texto ? { texto: t.texto } : { silencio: true };
    },
    fechar: () => mic.fechar(),
  };
}

/** Escuta uma vez e devolve o texto ('' quando ninguém falou). Lança com o que falta. `signal`: parar. */
async function listen(o = {}) {
  const ouvinte = criarOuvinte();
  try {
    const r = await ouvinte.ouvir(o);
    if (r.parado) throw erro('cancelado', { cancelado: true });
    return r.texto || '';
  } finally { ouvinte.fechar(); }
}

/** Dá para falar aqui? { ok } ou { ok: false, falta }. */
function podeFalar(c = contexto()) {
  if (semCelular() && c.sistema === 'termux') return { ok: false, falta: 'pkg install termux-api' };
  return V.podeFalar(c);
}
let avisouDoIdioma = false;
/** Fala, com a voz e a velocidade que a pessoa escolheu ("gemini-code voice usar"). { voz, parado?, aviso? }. Lança quando não dá. */
async function falar(texto, { signal, c = contexto(), cfg = config(), voz = cfg.vozDoComputador, velocidade = cfg.velocidadeDaVoz } = {}) {
  const r = await V.falar(c, texto, { signal, voz, velocidade });
  if (r.portugues || avisouDoIdioma) return r;
  avisouDoIdioma = true;
  return { ...r, aviso: V.SEM_PORTUGUES[c.sistema] };
}

/** Fala; sem voz neste aparelho, escreve o que diria e o que falta. Nunca lança. */
async function speak(texto, o = {}) {
  const pode = podeFalar();
  try {
    if (pode.ok) {
      const r = await falar(texto, o);
      if (r.aviso) console.error(`[voz] ${r.aviso}`);
      return { falou: !r.parado };
    }
  } catch (e) { pode.falta = e.message; }
  console.log(`[voz] não consegui falar. ${/ /.test(pode.falta) && !/^(sudo|brew|pkg|winget) /.test(pode.falta) ? pode.falta : `Instale com: ${pode.falta}`}`);
  console.log(`[voz] (diria): ${texto}`);
  return { falou: false };
}

module.exports = { podeOuvir, podeFalar, criarOuvinte, listen, falar, speak, vozes: () => V.vozes(contexto()), contexto, SEM_TERMUX };
