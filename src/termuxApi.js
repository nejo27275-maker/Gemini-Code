// src/termuxApi.js (v0.55.0) — os comandos do Termux:API (termux-contact-list, termux-telephony-call...) num lugar só.
//  - O programa só vale se estiver fora das pastas em que o agente grava (como o bwrap e o termux-speech-to-text):
//    um "termux-telephony-call" plantado no projeto não roda.
//  - Sempre com prazo: sem o app Termux:API instalado (só o pacote), o comando fica esperando para sempre.
//  - Sem a permissão do Android, o Termux:API escreve o pedido no lugar do resultado ("Please grant...").
'use strict';

const { rodarComPrazo } = require('./processoComPrazo');

const NOME_OK = /^termux-[a-z0-9-]{2,40}$/;
const PEDIU_PERMISSAO = /Please grant the following permissions? to use this command/i;

/** O caminho de um comando do Termux:API, ou null (não instalado, desligado, ou num lugar em que o modelo grava). */
function acharComando(nome) {
  if (!NOME_OK.test(String(nome)) || process.platform === 'win32' || process.env.GEMINI_CODE_FORCE_NO_TERMUX_API === '1') return null;
  try {
    const sb = require('./sandbox');
    let extras = [];
    try { extras = require('./config').loadConfig().pastasGravaveis || []; } catch { /* sem config: só as áreas de sempre */ }
    return sb.acharProgramaConfiavel(nome, { proibidas: sb.areasDoModelo({ extras }) });
  } catch { return null; }
}

/**
 * Roda um comando do Termux:API.
 * @returns {Promise<{ ok: true, saida: string } | { ok: false, motivo: 'sem-comando'|'prazo'|'permissao'|'falhou', detalhe?: string }>}
 */
async function rodar(nome, args = [], { prazoMs = 10000, entrada, achar = acharComando, spawnFn, signal } = {}) {
  const programa = achar(nome);
  if (!programa) return { ok: false, motivo: 'sem-comando' };
  const r = await rodarComPrazo(programa, args.map(String), { prazoMs, entrada, spawnFn, signal });
  if (r.prazo) return { ok: false, motivo: 'prazo' };
  const tudo = `${r.saida}\n${r.erro}`;
  if (PEDIU_PERMISSAO.test(tudo)) return { ok: false, motivo: 'permissao' };
  if (!r.abriu || r.codigo !== 0) return { ok: false, motivo: 'falhou', detalhe: String(r.erro || r.saida || '').trim().split('\n')[0].slice(0, 200) };
  return { ok: true, saida: r.saida };
}

/** O que dizer à pessoa quando o Termux:API não fez (o caminho para resolver, sem detalhe do sistema). */
function explicar(motivo, { oQue = 'isso', permissao = '' } = {}) {
  if (motivo === 'sem-comando') return `Para ${oQue} pelo celular, falta o Termux:API: rode "pkg install termux-api" e instale o app Termux:API (da mesma loja de onde veio o Termux).`;
  if (motivo === 'prazo') return `O Termux:API não respondeu ao ${oQue}: confira se o app Termux:API está instalado (o pacote sozinho não basta) e abra-o uma vez.`;
  if (motivo === 'permissao') return `O Termux:API pediu a permissão${permissao ? ` de ${permissao}` : ''}: toque em "Permitir" na janela que abriu e tente de novo (ou: Configurações do Android › Apps › Termux:API › Permissões).`;
  return `O Termux:API não conseguiu ${oQue}. Confira o app Termux:API e as permissões dele (Configurações do Android › Apps › Termux:API › Permissões).`;
}

module.exports = { acharComando, rodar, explicar, PEDIU_PERMISSAO };
