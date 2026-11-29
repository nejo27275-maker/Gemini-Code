// src/fusoHorario.js (v0.69.0) — o fuso do aparelho. No Termux, o Node costuma ler o fuso do Android. Se um dia ele
// achar UTC (sem TZ e sem o fuso do sistema), tudo que tem hora sai errado: a agenda de São Paulo 3 horas adiantada,
// "25/11 15h" virando meio-dia, as rotinas e os lembretes na hora errada.
// Aqui, só no Android, só quando o Node acha UTC e ninguém escolheu um TZ: o fuso vem do próprio Android
// (getprop persist.sys.timezone, o programa do sistema, com prazo) e passa a valer se for um fuso de verdade.
'use strict';

// "America/Sao_Paulo", "Europe/Lisbon", "America/Argentina/Buenos_Aires"
const FUSO_OK = /^[A-Za-z]{1,30}(?:\/[A-Za-z0-9_+-]{1,40}){0,3}$/;
const GETPROP = '/system/bin/getprop';

/** O fuso que o Node está usando agora ('' se não der para saber). */
function fusoAtual() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}

/** UTC com qualquer nome ("UTC", "Etc/UTC", "GMT", "Etc/GMT+0", "Zulu"...). Vazio também conta. */
const ehUtc = (f) => !f || /^(?:Etc\/)?(?:UTC|UCT|GMT|Universal|Zulu|Greenwich)(?:[+-]0)?$/i.test(String(f));

/** Um nome de fuso que o próprio Node conhece. */
function fusoValido(f) {
  if (typeof f !== 'string' || !FUSO_OK.test(f)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: f }); return true; } catch { return false; }
}

/** O fuso que o Android diz (o programa do sistema, nunca um achado no PATH). */
function lerFusoDoAndroid() {
  const { execFileSync } = require('child_process');
  return execFileSync(GETPROP, ['persist.sys.timezone'], { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] });
}

/**
 * Corrige o fuso, se precisar. Devolve o fuso que passou a valer ('' quando nada mudou).
 * @param {{ plataforma?: string, env?: object, lerFuso?: () => string, atual?: () => string }} o trocáveis nos testes
 */
function ajustarFuso({ plataforma = process.platform, env = process.env, lerFuso = lerFusoDoAndroid, atual = fusoAtual } = {}) {
  if (plataforma !== 'android') return '';
  if (env.TZ) return ''; // alguém escolheu um fuso: vale o dele
  if (!ehUtc(atual())) return ''; // o Node já achou o fuso do aparelho
  let f;
  try { f = String(lerFuso() || '').trim(); } catch { return ''; }
  if (ehUtc(f) || !fusoValido(f)) return '';
  env.TZ = f; // o Node troca o fuso na hora em que o TZ muda
  return f;
}

module.exports = { ajustarFuso, fusoAtual, fusoValido, ehUtc, FUSO_OK, GETPROP };
