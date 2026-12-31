// src/abrirNaPagina.js (v0.55.0) — pede a quem está mostrando a conversa (o modo site) um BOTÃO para a pessoa abrir um
// app: a conversa do WhatsApp, o discador, o SMS, o e-mail, uma rede social.
//
// Por quê: no Android 10 em diante, um app em segundo plano não pode abrir outro app. Com o site aberto no Chrome, o
// Termux está em segundo plano: o "termux-open" roda, mas o Android não abre nada — e o gemini-code diria "abri". Na
// página, quem abre é o toque da pessoa, que sempre funciona (e que é também a confirmação dela).
//
// Sem ninguém ouvindo (o chat do terminal, onde o Termux está na frente), `oferecer` devolve false e quem chamou abre
// do jeito de sempre. O endereço vem das ferramentas, que o montam com o destino fixo — nunca do texto do modelo.
'use strict';

const ESQUEMAS = Object.freeze(['https://', 'tel:', 'sms:', 'mailto:']);
const MAX_URL = 4000;
const ouvintes = new Set();

/** Só os esquemas da lista, sem espaço nem controle (um endereço montado por nós já vem todo codificado). */
function aceito(url) {
  if (typeof url !== 'string' || !url || url.length > MAX_URL) return false;
  if (!ESQUEMAS.some((e) => url.startsWith(e))) return false;
  for (const c of url) { const cp = c.codePointAt(0); if (cp <= 0x20 || cp === 0x7f || c === '<' || c === '>' || c === '"' || c === '`') return false; }
  if (url.startsWith('https://')) { try { return new URL(url).protocol === 'https:'; } catch { return false; } }
  return true;
}

/**
 * @param {{ url: string, rotulo: string, detalhe?: string }} o `rotulo`: o texto do botão; `detalhe`: o que vai abrir
 * @returns {boolean} true se alguém vai mostrar o botão (nunca lança)
 */
function oferecer({ url, rotulo, detalhe = '' } = {}) {
  if (!aceito(url) || !ouvintes.size) return false;
  let mostrado = false;
  const pedido = { url, rotulo: String(rotulo || 'Abrir').slice(0, 60), detalhe: String(detalhe || '').slice(0, 600) };
  for (const fn of [...ouvintes]) {
    try { if (fn(pedido) === true) mostrado = true; } catch { /* um ouvinte com problema não derruba a ferramenta */ }
  }
  return mostrado;
}

/** Alguém está mostrando a conversa numa página (e não no terminal)? */
function ouvindo() { return ouvintes.size > 0; }

/** O ouvinte devolve true quando vai mostrar o botão. @returns {() => void} para de ouvir */
function observar(fn) {
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
}

module.exports = { oferecer, ouvindo, observar, aceito, ESQUEMAS };
