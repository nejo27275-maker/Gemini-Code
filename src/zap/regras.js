// src/zap/regras.js (v0.104.0) — o modo zap: quem recebe resposta automática no WhatsApp, quando parar e quanto.
// Puro (sem rede, sem disco): o serviço (src/zap/servico.js) chama decidir() para cada mensagem que chega.
//  - ligado/desligado; grupos e status nunca, a não ser que a pessoa ligue os grupos;
//  - "todos" (menos os bloqueados) ou "so-permitidos" (só os da lista);
//  - pausa: quando a pessoa responde ela mesma numa conversa, a IA fica quieta ali por N minutos;
//  - limite: no máximo N respostas por minuto no total e 2 por contato (um robô do outro lado não vira um laço);
//  - o aviso no começo da resposta ("🤖 Resposta automática"), ligado por padrão.
'use strict';

const MODOS = Object.freeze(['todos', 'so-permitidos']);
const AVISO_PADRAO = '🤖 Resposta automática:';
const PADRAO = Object.freeze({
  ligado: false,
  modo: 'todos',
  grupos: false,
  permitidos: Object.freeze([]),
  bloqueados: Object.freeze([]),
  aviso: true,
  textoAviso: AVISO_PADRAO,
  pausaMinutos: 30,
  maxPorMinuto: 6,
  maxPorContatoPorMinuto: 2,
  ferramentas: true,
});
const LIMITES = Object.freeze({ pausaMinutos: [0, 1440], maxPorMinuto: [1, 30], maxPorContatoPorMinuto: [1, 10], lista: 500, textoAviso: 80, resposta: 3500, pedido: 4000 });
const MINUTO = 60 * 1000;

// eslint-disable-next-line no-control-regex
const CONTROLES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
const limpo = (t, max) => comoTexto(t).replace(CONTROLES, '').trim().slice(0, max);

/** "(11) 91234-5678", "+55 11 91234-5678" ou "5511912345678" -> "5511912345678"; o que não é número -> ''. */
function normalizarNumero(t) {
  const bruto = comoTexto(t).trim();
  const d = bruto.replace(/\D/g, '');
  if (d.length < 8 || d.length > 15) return '';
  // um número do Brasil escrito sem o 55 (DDD + 8 ou 9 dígitos); com "+" na frente, o código do país já está ali
  if (!bruto.startsWith('+') && (d.length === 10 || d.length === 11) && !d.startsWith('55')) return `55${d}`;
  return d;
}

/** O número de um JID do WhatsApp ("5511912345678:3@s.whatsapp.net" -> "5511912345678"); '' para grupo e outros. */
function numeroDoJid(jid) {
  const j = comoTexto(jid);
  const m = /^(\d{8,15})(?::\d+)?@s\.whatsapp\.net$/.exec(j);
  return m ? m[1] : '';
}
const ehGrupo = (jid) => /@g\.us$/.test(comoTexto(jid));
const ehStatus = (jid) => comoTexto(jid) === 'status@broadcast' || /@broadcast$/.test(comoTexto(jid)) || /@newsletter$/.test(comoTexto(jid));

/** O número inteiro de uma faixa, ou o padrão. */
function inteiro(v, [min, max], padrao) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : padrao;
}

function lista(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    const n = normalizarNumero(x);
    if (n && !out.includes(n)) out.push(n);
    if (out.length >= LIMITES.lista) break;
  }
  return out;
}

/** As regras guardadas (ou vindas de fora), conferidas campo a campo; o que não vale volta ao padrão. */
function validarConfig(c) {
  const o = c && typeof c === 'object' && !Array.isArray(c) ? c : {};
  const textoAviso = limpo(o.textoAviso, LIMITES.textoAviso).replace(/\s+/g, ' ');
  return {
    ligado: o.ligado === true,
    modo: typeof o.modo === 'string' && MODOS.includes(o.modo) ? o.modo : PADRAO.modo,
    grupos: o.grupos === true,
    permitidos: lista(o.permitidos),
    bloqueados: lista(o.bloqueados),
    aviso: o.aviso !== false,
    textoAviso: textoAviso || AVISO_PADRAO,
    pausaMinutos: inteiro(o.pausaMinutos, LIMITES.pausaMinutos, PADRAO.pausaMinutos),
    maxPorMinuto: inteiro(o.maxPorMinuto, LIMITES.maxPorMinuto, PADRAO.maxPorMinuto),
    maxPorContatoPorMinuto: inteiro(o.maxPorContatoPorMinuto, LIMITES.maxPorContatoPorMinuto, PADRAO.maxPorContatoPorMinuto),
    ferramentas: o.ferramentas !== false,
  };
}

/** O que o serviço lembra enquanto roda (nada disso vai para o disco). */
function criarEstado() {
  return { pausas: new Map(), envios: [], porContato: new Map() };
}

/** A pessoa respondeu ela mesma nesta conversa: a IA fica quieta ali pela pausa. */
function registrarMinha(estado, jid, agora, cfg) {
  const minutos = validarConfig(cfg).pausaMinutos;
  if (minutos > 0) estado.pausas.set(comoTexto(jid), agora + minutos * MINUTO);
}

/** Quanto falta da pausa numa conversa (ms), ou 0. */
function pausaRestante(estado, jid, agora) {
  const ate = estado.pausas.get(comoTexto(jid));
  if (!ate) return 0;
  if (ate <= agora) { estado.pausas.delete(comoTexto(jid)); return 0; }
  return ate - agora;
}

function recentes(lista, agora) {
  while (lista.length && lista[0] <= agora - MINUTO) lista.shift();
  return lista;
}

/**
 * Responder ou não esta mensagem? `msg`: { jid, numero?, deMim, texto }. Não registra nada (registrarEnvio faz isso quando a
 * resposta vai mesmo).
 * @returns {{ responder: boolean, motivo: string }}
 */
function decidir(msg, cfgBruta, estado, agora) {
  const cfg = validarConfig(cfgBruta);
  const jid = comoTexto(msg && msg.jid);
  if (!cfg.ligado) return { responder: false, motivo: 'desligado' };
  if (!jid) return { responder: false, motivo: 'sem conversa' };
  if (msg.deMim) return { responder: false, motivo: 'mensagem sua' };
  if (ehStatus(jid)) return { responder: false, motivo: 'status ou canal' };
  const grupo = ehGrupo(jid);
  if (grupo && !cfg.grupos) return { responder: false, motivo: 'grupo (desligado)' };
  // v7 do Baileys: o contato pode vir como "...@lid"; o número real vem junto (remoteJidAlt/senderPn) em msg.numero
  const numero = grupo ? '' : (numeroDoJid(msg.numero) || normalizarNumero(msg.numero) || numeroDoJid(jid));
  if (!grupo && !numero) return { responder: false, motivo: 'contato sem número' };
  if (numero && cfg.bloqueados.includes(numero)) return { responder: false, motivo: 'bloqueado' };
  if (cfg.modo === 'so-permitidos' && !(numero && cfg.permitidos.includes(numero))) return { responder: false, motivo: 'fora da lista de permitidos' };
  if (!limpo(msg.texto, LIMITES.pedido)) return { responder: false, motivo: 'sem texto' };
  if (pausaRestante(estado, jid, agora) > 0) return { responder: false, motivo: 'pausa: você respondeu nesta conversa' };
  if (recentes(estado.envios, agora).length >= cfg.maxPorMinuto) return { responder: false, motivo: 'limite por minuto' };
  const doContato = estado.porContato.get(jid) || [];
  if (recentes(doContato, agora).length >= cfg.maxPorContatoPorMinuto) return { responder: false, motivo: 'limite do contato por minuto' };
  return { responder: true, motivo: 'ok' };
}

/** Conta uma resposta enviada (para os limites por minuto). */
function registrarEnvio(estado, jid, agora) {
  estado.envios.push(agora);
  const j = comoTexto(jid);
  const l = estado.porContato.get(j) || [];
  l.push(agora);
  estado.porContato.set(j, l);
}

/** O texto que vai para o WhatsApp: limpo, curto e com o aviso na frente (se ligado). */
function textoDaResposta(texto, cfgBruta) {
  const cfg = validarConfig(cfgBruta);
  let t = comoTexto(texto).replace(CONTROLES, '').trim();
  if (t.length > LIMITES.resposta) t = `${t.slice(0, LIMITES.resposta - 1)}…`;
  if (!t) return '';
  return cfg.aviso ? `${cfg.textoAviso}\n${t}` : t;
}

/** O texto de uma mensagem do Baileys (texto, legenda de foto ou vídeo, resposta), ou ''. */
function textoDaMensagem(m) {
  const msg = m && typeof m === 'object' ? (m.message || {}) : {};
  const interna = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg;
  const t = interna.conversation || interna.extendedTextMessage?.text || interna.imageMessage?.caption
    || interna.videoMessage?.caption || interna.documentMessage?.caption || '';
  return limpo(t, LIMITES.pedido);
}

/** As regras em linhas, para o "zap status". */
function descrever(cfgBruta) {
  const c = validarConfig(cfgBruta);
  return [
    `Modo zap: ${c.ligado ? 'LIGADO' : 'desligado'}`,
    `Quem recebe resposta: ${c.modo === 'todos' ? 'todos os contatos, menos os bloqueados' : 'só os permitidos'}`,
    `Grupos: ${c.grupos ? 'responde' : 'não responde'}`,
    `Permitidos: ${c.permitidos.length ? c.permitidos.join(', ') : '(nenhum)'}`,
    `Bloqueados: ${c.bloqueados.length ? c.bloqueados.join(', ') : '(nenhum)'}`,
    `Aviso no começo: ${c.aviso ? `"${c.textoAviso}"` : 'desligado'}`,
    `Pausa quando você responde: ${c.pausaMinutos ? `${c.pausaMinutos} min` : 'sem pausa'}`,
    `Limite: ${c.maxPorMinuto} respostas por minuto, ${c.maxPorContatoPorMinuto} por contato`,
    `Ferramentas de criação (imagem, música, 3D): ${c.ferramentas ? 'ligadas' : 'desligadas'}`,
  ];
}

module.exports = {
  PADRAO, MODOS, LIMITES, AVISO_PADRAO, normalizarNumero, numeroDoJid, ehGrupo, ehStatus, validarConfig, criarEstado,
  registrarMinha, pausaRestante, decidir, registrarEnvio, textoDaResposta, textoDaMensagem, descrever,
};
