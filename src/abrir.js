// src/abrir.js (v0.46.0; v0.107.0: o mesmo caminho das funções do computador) — abre um arquivo, uma pasta ou um link no
// aplicativo padrão, e copia um texto para a área de transferência: no celular (Termux:API), no Linux, no Mac e no
// Windows. Sempre por argumento, nunca por uma linha de shell: o caminho ou o link não é interpretado.
'use strict';

const PRAZO_MS = 10000;

/** Os passos que abrem, na ordem de tentar. `solta`: quem abre pode ficar vivo junto com o app. */
function passosParaAbrir(alvo, sistema) {
  if (sistema === 'termux') return [...(/^[a-z][a-z0-9+.-]*:/i.test(alvo) ? [['termux-open-url', [alvo]]] : []), ['termux-open', [alvo]]].map(([arquivo, args]) => ({ arquivo, args }));
  if (sistema === 'mac') return [{ arquivo: 'open', args: [alvo], solta: true }];
  if (sistema === 'windows') return [{ arquivo: 'explorer.exe', args: [alvo], solta: true }];
  return [['xdg-open', [alvo]], ['gio', ['open', alvo]]].map(([arquivo, args]) => ({ arquivo, args, solta: true }));
}

/**
 * Abre no app padrão. true: o pedido foi feito (não garante que havia um app para abrir).
 * O xdg-open às vezes só termina quando a pessoa fecha o app, e o explorer.exe diz que deu errado até quando abre.
 */
async function abrir(alvo, { c, ...o } = {}) {
  const ctx = c || require('./pc/sistema').contexto(o);
  const t = String(alvo);
  // um caminho começando com "-" seria lido como opção
  for (const passo of passosParaAbrir(t.startsWith('-') ? `./${t}` : t, ctx.sistema)) {
    const r = await ctx.rodar(passo, { prazoMs: PRAZO_MS });
    if (r.ok || r.motivo === 'prazo' || (ctx.sistema === 'windows' && r.motivo === 'falhou' && Number.isInteger(r.codigo))) return true;
  }
  return false;
}

/** Copia o texto para a área de transferência. Devolve true se deu certo. */
async function copiar(texto, o = {}) {
  try { await require('./computador').preparado(o).fazer('copiar', String(texto)); return true; } catch { return false; }
}

module.exports = { abrir, copiar, passosParaAbrir };
