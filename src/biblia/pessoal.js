// src/biblia/pessoal.js (v0.62.0) — o que é da pessoa: o plano de leitura (qual, desde quando, os dias lidos) e os
// versículos favoritos. Fica em ~/.gemini-code/biblia/pessoal (PROTECTED_DIRS e SECRET_DIRS: prática religiosa é
// dado sensível; o modelo só chega aqui pela ferramenta biblia_plano, sob demanda). Gravação atômica, 0600.
'use strict';

const fs = require('fs');
const path = require('path');

const { PLANOS, planoValido, POR_ID, leiturasDoPlano, textoDaLeitura, formatarReferencia, deCodigo, lerReferencia } = require('./livros');

const MAX_FAVORITOS = 1000;
const pasta = () => require('../config').BIBLIA_PESSOAL_DIR;

function lerArquivo(nome, padrao) {
  const p = path.join(pasta(), nome);
  try {
    const st = fs.lstatSync(p);
    if (!st.isFile() || st.size > 1024 * 1024) return padrao;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch { return padrao; }
}
function gravarArquivo(nome, valor) {
  fs.mkdirSync(pasta(), { recursive: true, mode: 0o700 });
  const p = path.join(pasta(), nome);
  const tmp = `${p}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(valor, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, p);
}

// ---------------------------------------------------------------------------
// Datas: o dia local, sem hora (o plano conta dias de calendário, do jeito que a pessoa vive)
// ---------------------------------------------------------------------------
const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function diasEntre(deTexto, ateTexto) {
  const [a1, m1, d1] = deTexto.split('-').map(Number);
  const [a2, m2, d2] = ateTexto.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
}
const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// O plano de leitura
// ---------------------------------------------------------------------------
function planoGuardado() {
  const p = lerArquivo('plano.json', null);
  if (!p || typeof p !== 'object' || !planoValido(p.id) || !DATA_OK.test(String(p.inicio)) || !Array.isArray(p.lidos)) return null;
  return { id: p.id, inicio: p.inicio, canon: p.canon === '73' ? '73' : '66', lidos: [...new Set(p.lidos.filter((n) => Number.isInteger(n) && n >= 1 && n <= 400))].sort((a, b) => a - b) };
}

/** Começa um plano (troca o que havia). `inicio`: 'AAAA-MM-DD' (padrão: hoje). */
function iniciarPlano(id, { inicio = diaLocal(), canon = '66' } = {}) {
  if (!planoValido(id)) throw new Error(`plano desconhecido (planos: ${Object.keys(PLANOS).join(', ')})`);
  if (!DATA_OK.test(String(inicio))) throw new Error('a data de início é AAAA-MM-DD');
  gravarArquivo('plano.json', { id, inicio, canon: canon === '73' ? '73' : '66', lidos: [] });
  return estadoDoPlano();
}

function pararPlano() {
  const p = path.join(pasta(), 'plano.json');
  const tinha = fs.existsSync(p);
  fs.rmSync(p, { force: true });
  return tinha;
}

/**
 * Onde a pessoa está no plano. @returns {null | { id, nome, dias, inicio, diaDeHoje, hoje: {dia, texto, capitulos}, lidos, atrasados, sequencia, porcentagem, terminou }}
 */
function estadoDoPlano({ hoje = diaLocal() } = {}) {
  const p = planoGuardado();
  if (!p) return null;
  const plano = PLANOS[p.id];
  const leituras = leiturasDoPlano(p.id, { canon: p.canon });
  const passados = diasEntre(p.inicio, hoje);
  const diaDeHoje = Math.max(1, Math.min(plano.dias, passados + 1));
  const lidos = new Set(p.lidos.filter((n) => n <= plano.dias));
  const atrasados = [];
  for (let d = 1; d < Math.min(diaDeHoje, plano.dias + 1); d++) if (!lidos.has(d)) atrasados.push(d);
  // a sequência: dias seguidos lidos até hoje (ou até ontem, se hoje ainda não leu)
  let sequencia = 0;
  for (let d = lidos.has(diaDeHoje) ? diaDeHoje : diaDeHoje - 1; d >= 1 && lidos.has(d); d--) sequencia++;
  const dia = (n) => ({ dia: n, texto: textoDaLeitura(leituras[n - 1]), capitulos: leituras[n - 1] });
  return {
    id: p.id, nome: plano.nome, dias: plano.dias, inicio: p.inicio, canon: p.canon,
    diaDeHoje, hoje: dia(diaDeHoje), lidoHoje: lidos.has(diaDeHoje),
    proximoNaoLido: (() => { for (let d = 1; d <= plano.dias; d++) if (!lidos.has(d)) return dia(d); return null; })(),
    lidos: [...lidos], atrasados, sequencia,
    porcentagem: Math.round((lidos.size / plano.dias) * 100),
    terminou: lidos.size >= plano.dias,
    antesDoInicio: passados < 0,
  };
}

/** Marca (ou desmarca) um dia do plano como lido. Sem dia: o de hoje. */
function marcar({ dia = null, lido = true, hoje = diaLocal() } = {}) {
  const p = planoGuardado();
  if (!p) throw new Error('não há plano de leitura (comece um: gemini-code biblia plano iniciar ano)');
  const e = estadoDoPlano({ hoje });
  const n = dia === null || dia === undefined ? e.diaDeHoje : Number(dia);
  if (!Number.isInteger(n) || n < 1 || n > PLANOS[p.id].dias) throw new Error(`o dia vai de 1 a ${PLANOS[p.id].dias}`);
  const lidos = new Set(p.lidos);
  if (lido) lidos.add(n); else lidos.delete(n);
  gravarArquivo('plano.json', { ...p, lidos: [...lidos].sort((a, b) => a - b) });
  return { dia: n, estado: estadoDoPlano({ hoje }) };
}

// ---------------------------------------------------------------------------
// Favoritos: "JHN 3:16-18" e quando
// ---------------------------------------------------------------------------
const codigoDe = (r) => `${r.livro} ${r.capitulo || 1}:${r.inicio || 1}${r.fim ? `-${r.fim}` : ''}`;
function favoritos() {
  const lista = lerArquivo('favoritos.json', []);
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (const f of lista.slice(0, MAX_FAVORITOS)) {
    try {
      const r = deCodigo(f && f.ref);
      out.push({ codigo: codigoDe(r), referencia: formatarReferencia(r), ref: r, em: typeof f.em === 'string' ? f.em.slice(0, 30) : null });
    } catch { /* entrada estranha: fica de fora */ }
  }
  return out;
}
/** `ref`: o texto ("Jo 3:16") ou o objeto de lerReferencia. Precisa do versículo. */
function favoritar(ref) {
  const r = typeof ref === 'string' ? lerReferencia(ref) : ref;
  if (!r || !POR_ID.has(r.livro) || !r.capitulo || !r.inicio) throw new Error('diga o versículo (ex.: João 3:16)');
  const atuais = lerArquivo('favoritos.json', []);
  const lista = Array.isArray(atuais) ? atuais.filter((f) => f && typeof f.ref === 'string') : [];
  const codigo = codigoDe(r);
  if (!lista.some((f) => f.ref === codigo)) {
    if (lista.length >= MAX_FAVORITOS) throw new Error(`no máximo ${MAX_FAVORITOS} favoritos`);
    lista.push({ ref: codigo, em: new Date().toISOString() });
    gravarArquivo('favoritos.json', lista);
  }
  return favoritos();
}
function desfavoritar(ref) {
  const r = typeof ref === 'string' ? lerReferencia(ref) : ref;
  if (!r || !POR_ID.has(r.livro)) throw new Error('referência inválida');
  const codigo = codigoDe({ ...r, capitulo: r.capitulo || 1, inicio: r.inicio || 1 });
  const atuais = lerArquivo('favoritos.json', []);
  const lista = (Array.isArray(atuais) ? atuais : []).filter((f) => f && f.ref !== codigo);
  gravarArquivo('favoritos.json', lista);
  return favoritos();
}

module.exports = { iniciarPlano, pararPlano, estadoDoPlano, marcar, favoritos, favoritar, desfavoritar, diaLocal, diasEntre };
