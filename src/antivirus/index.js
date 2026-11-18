// src/antivirus/index.js (v0.60.0) — o antivírus do gemini-code: varre um arquivo, uma pasta ou os Downloads, junta os
// motores (EICAR, ClamAV quando instalado, a lista de malware da Team Cymru e o VirusTotal com a chave da pessoa) e os
// sinais (src/antivirus/heuristica.js), isola na quarentena e vigia a pasta de downloads.
//  - Nada é executado. O arquivo é aberto pelo leitor seguro da engenharia reversa (src/reversa/arquivo.js): sem os
//    segredos do gemini-code, sem /proc, /sys e /dev; numa pasta, links não são seguidos.
//  - Para fora só vai o SHA-256 (DNS da Team Cymru; VirusTotal, se a pessoa pôs a chave). Nunca o arquivo.
//  - Honesto: um motor que detecta é fato ("detectado por..."); um sinal é sinal; nada encontrado NÃO é "seguro".
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const comum = require('./comum');
const motores = require('./motores');
const heur = require('./heuristica');

const MIB = 1024 * 1024;
const MAX_HASH = 1024 * MIB; // acima disso, sem hash (e sem consulta)
const MAX_ARQUIVOS = 20000;
const MAX_CYMRU = 300;
const MAX_VT_PADRAO = 4; // a conta grátis do VirusTotal: 4 por minuto
const TIPOS_DE_RISCO = new Set(['pe', 'mz', 'elf', 'macho', 'dex', 'apk', 'script', 'zip', 'ole', 'pdf', 'class', 'jar', 'html']);
const IGNORAR_PASTAS = new Set(['.git', 'node_modules', '.cache']);

// ---------------------------------------------------------------------------
// Um arquivo
// ---------------------------------------------------------------------------
function calcularHashes(arq) {
  const md5 = crypto.createHash('md5');
  const sha1 = crypto.createHash('sha1');
  const sha256 = crypto.createHash('sha256');
  for (let pos = 0; pos < arq.tamanho;) {
    const b = arq.ler(pos, 4 * MIB);
    if (!b.length) break;
    md5.update(b); sha1.update(b); sha256.update(b);
    pos += b.length;
  }
  return { md5: md5.digest('hex'), sha1: sha1.digest('hex'), sha256: sha256.digest('hex') };
}

/** O tipo pelos bytes, com o que interessa ao antivírus (APK, documento do Office antigo, PDF, HTML). */
function tipoDoArquivo(arq, cab, nome) {
  const { identificarBytes } = require('../reversa/arquivo');
  const id = identificarBytes(cab, (pos, n) => arq.ler(pos, n));
  let tipo = id.tipo;
  if (cab.length >= 8 && cab.readUInt32BE(0) === 0xd0cf11e0 && cab.readUInt32BE(4) === 0xa1b11ae1) tipo = 'ole';
  else if (cab.subarray(0, 5).toString('latin1') === '%PDF-') tipo = 'pdf';
  else if (tipo === 'texto' && (/\.(html?|xhtml|svg)$/i.test(nome) || /^\s*(<!doctype html|<html|<svg)/i.test(cab.toString('utf8', 0, 512)))) tipo = 'html';
  else if (tipo === 'texto' && heur.SCRIPTS.test(nome)) tipo = 'script';
  return { tipo, descricao: id.descricao };
}

/**
 * Os motores locais e os sinais de UM arquivo (sem ClamAV nem consulta: esses vêm em lote, em `varrer`).
 * @returns {{ caminho, nome, tamanho, tipo, descricao, hashes?, nivel, achados: {motor, nivel, texto}[], notas: string[] }}
 */
function examinar(caminho, { cwd = process.cwd() } = {}) {
  const { abrir } = require('../reversa/arquivo');
  const arq = abrir(caminho, { cwd });
  try {
    const nome = path.basename(arq.caminho);
    const cab = arq.ler(0, 64 * 1024);
    const { tipo: t0, descricao } = tipoDoArquivo(arq, cab, nome);
    let tipo = t0;
    const r = { caminho: arq.caminho, nome, tamanho: arq.tamanho, tipo, descricao, nivel: 'ok', achados: [], notas: [] };
    const achar = (motor, nivel, texto) => { r.achados.push({ motor, nivel, texto }); r.nivel = comum.pior(r.nivel, nivel); };
    if (arq.tamanho <= MAX_HASH) r.hashes = calcularHashes(arq);
    else r.notas.push(`grande demais para o hash (${Math.round(arq.tamanho / MIB)} MB): sem consulta às listas`);

    if (motores.ehEicar(cab, arq.tamanho)) achar('assinatura', 'perigo', 'EICAR-Test-File: o arquivo de TESTE dos antivírus (inofensivo, feito para conferir se o antivírus funciona).');

    // ZIP: APK, documento do Office novo ou ZIP comum
    if (tipo === 'zip') {
      const { lerZip } = require('../reversa/zip');
      let zip = null;
      try { zip = lerZip(arq); } catch (e) { r.notas.push(`não li o ZIP: ${comum.limpar(e.message)}`); }
      if (zip) {
        const nomes = new Set(zip.entradas.map((e) => e.nome));
        if (nomes.has('AndroidManifest.xml') && [...nomes].some((n) => /^classes\d*\.dex$/.test(n) || n === 'resources.arsc')) {
          tipo = 'apk';
          r.tipo = 'apk';
          r.descricao = 'app Android (APK)';
          try {
            const apk = require('../reversa/android').lerApk(arq);
            r.pacote = apk.manifesto && apk.manifesto.pacote ? comum.limpar(apk.manifesto.pacote, 120) : '';
            for (const s of heur.avaliarApk(apk, nome)) achar('sinal', s.nivel, s.texto);
          } catch (e) { r.notas.push(`não li o APK: ${comum.limpar(e.message)}`); }
        } else {
          if (/\.jar$/i.test(nome) || nomes.has('META-INF/MANIFEST.MF')) { tipo = 'jar'; r.tipo = 'jar'; r.descricao = 'programa Java (JAR)'; }
          for (const s of heur.avaliarZip(zip, nome)) achar('sinal', s.nivel, s.texto);
        }
      }
    }
    for (const s of heur.disfarce(nome, tipo)) achar('sinal', s.nivel, s.texto);
    if (tipo === 'script' || tipo === 'html' || (tipo === 'texto' && heur.SCRIPTS.test(nome))) {
      const texto = arq.ler(0, heur.MAX_TEXTO).toString('utf8');
      for (const s of heur.avaliarTexto(texto, { ehHtml: tipo === 'html', ehSvg: /\.svg$/i.test(nome) || /<svg/i.test(texto.slice(0, 512)) })) achar('sinal', s.nivel, s.texto);
    }
    if (tipo === 'ole') for (const s of heur.avaliarOle(arq.ler(0, heur.MAX_BINARIO))) achar('sinal', s.nivel, s.texto);
    if (tipo === 'pdf') for (const s of heur.avaliarPdf(arq.ler(0, heur.MAX_BINARIO))) achar('sinal', s.nivel, s.texto);
    if (['pe', 'elf', 'macho'].includes(tipo)) {
      for (const s of heur.avaliarBinario(arq.ler(0, heur.MAX_BINARIO))) achar('sinal', s.nivel, s.texto);
      if (tipo === 'pe') {
        try { for (const s of heur.avaliarPe(require('../reversa/pe').lerPe(arq))) achar('sinal', s.nivel, s.texto); } catch { /* PE estragado: os outros sinais valem */ }
      }
    }
    return r;
  } finally { arq.fechar(); }
}

// ---------------------------------------------------------------------------
// Pastas
// ---------------------------------------------------------------------------
/** Os arquivos de uma pasta (sem seguir links, sem as pastas do gemini-code e da quarentena). */
// a pasta onde o próprio gemini-code está instalado: os testes dele têm exemplos de comandos perigosos (de propósito)
const PASTA_DO_GEMINI_CODE = path.resolve(__dirname, '..', '..');

function listarArquivos(raiz, { max = MAX_ARQUIVOS, pularGeminiCode = true } = {}) {
  const { HOME_DIR } = require('../config');
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const proibidas = [real(HOME_DIR), ...(pularGeminiCode ? [real(PASTA_DO_GEMINI_CODE)] : [])];
  const fora = ['/proc', '/sys', '/dev'];
  const out = [];
  const ignorados = { links: 0, especiais: 0, pastas: 0, limite: false, geminiCode: false };
  const pilha = [real(raiz)];
  while (pilha.length) {
    const atual = pilha.pop();
    if (proibidas.some((p) => atual === p || atual.startsWith(p + path.sep)) || fora.some((p) => atual === p || atual.startsWith(`${p}/`))) {
      ignorados.pastas++;
      if (pularGeminiCode && (atual === real(PASTA_DO_GEMINI_CODE) || atual.startsWith(real(PASTA_DO_GEMINI_CODE) + path.sep))) ignorados.geminiCode = true;
      continue;
    }
    let itens;
    try { itens = fs.readdirSync(atual, { withFileTypes: true }); } catch { ignorados.pastas++; continue; }
    for (const i of itens) {
      const p = path.join(atual, i.name);
      if (i.isSymbolicLink()) { ignorados.links++; continue; }
      if (i.isDirectory()) { if (!IGNORAR_PASTAS.has(i.name)) pilha.push(p); else ignorados.pastas++; continue; }
      if (!i.isFile()) { ignorados.especiais++; continue; }
      out.push(p);
      if (out.length >= max) { ignorados.limite = true; return { arquivos: out, ignorados }; }
    }
  }
  return { arquivos: out, ignorados };
}

/** A pasta de downloads do aparelho (Termux: ~/storage/downloads ou /sdcard/Download; PC: ~/Downloads). */
function pastaDownloads({ home = os.homedir(), existe = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } } } = {}) {
  const candidatos = [
    path.join(home, 'storage', 'downloads'), '/storage/emulated/0/Download', '/sdcard/Download',
    path.join(home, 'Downloads'), path.join(home, 'Transferências'), path.join(home, 'Download'),
  ];
  return candidatos.find(existe) || null;
}

/**
 * Varre um arquivo ou uma pasta.
 * @param {string} alvo
 * @param {{ consultar?: boolean, clamav?: boolean, maxVirusTotal?: number, chaveVirusTotal?: string, deps?: object, aoProgresso?: Function }} o
 */
async function varrer(alvo, o = {}) {
  const deps = { clamav: motores.clamav, cymru: motores.consultarCymru, virusTotal: motores.consultarVirusTotal, chave: motores.lerChaveVirusTotal, ...(o.deps || {}) };
  const consultar = o.consultar !== false;
  const inicio = Date.now();
  let st;
  const abs = path.resolve(o.cwd || process.cwd(), String(alvo || ''));
  try { st = fs.statSync(abs); } catch { throw new Error(`não encontrei ${alvo}.`); }
  const lista = st.isDirectory() ? listarArquivos(abs) : { arquivos: [abs], ignorados: { links: 0, especiais: 0, pastas: 0, limite: false } };
  const resultados = [];
  const erros = [];
  for (const [i, c] of lista.arquivos.entries()) {
    try { resultados.push(examinar(c)); } catch (e) { erros.push({ caminho: c, erro: comum.limpar(e.message) }); }
    if (o.aoProgresso && i % 50 === 49) o.aoProgresso(i + 1, lista.arquivos.length);
  }
  const motoresUsados = { assinatura: true, clamav: null, cymru: null, virusTotal: null };

  // ClamAV (uma vez só, para todos)
  if (o.clamav !== false && resultados.length) {
    const c = await deps.clamav(resultados.map((r) => r.caminho));
    motoresUsados.clamav = c.disponivel ? (c.erro ? `erro: ${c.erro}` : 'sim') : 'não instalado';
    if (c.achados) {
      for (const r of resultados) {
        const nome = c.achados.get(r.caminho);
        if (nome) { r.achados.unshift({ motor: 'clamav', nivel: 'perigo', texto: `detectado pelo ClamAV: ${comum.limpar(nome, 120)}` }); r.nivel = 'perigo'; }
      }
    }
  }

  // listas online (só o hash): primeiro o que mais importa
  if (consultar) {
    const peso = (r) => comum.PESO[r.nivel] * 10 + (TIPOS_DE_RISCO.has(r.tipo) ? 5 : 0);
    const candidatos = resultados.filter((r) => r.hashes && (TIPOS_DE_RISCO.has(r.tipo) || r.nivel !== 'ok')).sort((a, b) => peso(b) - peso(a));
    // Team Cymru, por DNS (8 de cada vez)
    const paraCymru = candidatos.slice(0, MAX_CYMRU);
    let falhasCymru = 0;
    for (let i = 0; i < paraCymru.length && falhasCymru < 3; i += 8) {
      await Promise.all(paraCymru.slice(i, i + 8).map(async (r) => {
        try {
          const c = await deps.cymru(r.hashes.sha256);
          if (c.conhecido) {
            r.achados.unshift({ motor: 'cymru', nivel: 'perigo', texto: `na lista de malware da Team Cymru${c.porcentagem != null ? ` (detectado por ${c.porcentagem}% dos antivírus deles)` : ''}.` });
            r.nivel = 'perigo';
          }
        } catch { falhasCymru++; }
      }));
    }
    motoresUsados.cymru = paraCymru.length ? (falhasCymru >= 3 ? 'sem resposta (sem internet?)' : `${paraCymru.length} consultado(s)`) : 'nada a consultar';
    // VirusTotal, com a chave da pessoa (poucos: a conta grátis permite 4 por minuto)
    const chave = o.chaveVirusTotal !== undefined ? o.chaveVirusTotal : deps.chave();
    if (chave) {
      const max = Math.max(0, Math.min(Number.isFinite(o.maxVirusTotal) ? o.maxVirusTotal : MAX_VT_PADRAO, 500));
      let feitos = 0;
      for (const r of candidatos.slice(0, max)) {
        try {
          const v = await deps.virusTotal(r.hashes.sha256, { chave });
          feitos++;
          if (!v.conhecido) { r.notas.push('o VirusTotal nunca viu este arquivo (arquivo novo ou raro: não quer dizer que é bom)'); continue; }
          const nomeV = v.nome ? `: ${comum.limpar(v.nome, 120)}` : '';
          if (v.maliciosos >= 3) { r.achados.unshift({ motor: 'virustotal', nivel: 'perigo', texto: `detectado por ${v.maliciosos} de ${v.total} antivírus no VirusTotal${nomeV}.` }); r.nivel = 'perigo'; } else if (v.maliciosos + v.suspeitos > 0) {
            r.achados.unshift({ motor: 'virustotal', nivel: 'atencao', texto: `${v.maliciosos + v.suspeitos} de ${v.total} antivírus no VirusTotal acusam${nomeV} (poucos: pode ser engano deles).` });
            r.nivel = comum.pior(r.nivel, 'atencao');
          } else r.notas.push(`nenhum dos ${v.total} antivírus do VirusTotal acusou`);
        } catch (e) {
          motoresUsados.virusTotal = `parou: ${e.message}`;
          break;
        }
      }
      if (!motoresUsados.virusTotal) motoresUsados.virusTotal = `${feitos} consultado(s)${candidatos.length > max ? ` (os ${max} mais importantes; --vt N para mais)` : ''}`;
    } else motoresUsados.virusTotal = 'sem chave (gemini-code antivirus chave)';
  } else {
    motoresUsados.cymru = 'desligado (--sem-internet)';
    motoresUsados.virusTotal = 'desligado (--sem-internet)';
  }

  const ordem = (r) => -comum.PESO[r.nivel];
  resultados.sort((a, b) => ordem(a) - ordem(b) || a.caminho.localeCompare(b.caminho));
  const contagem = { perigo: 0, atencao: 0, info: 0, ok: 0 };
  for (const r of resultados) contagem[r.nivel]++;
  return { alvo: abs, pasta: st.isDirectory(), resultados, erros, ignorados: lista.ignorados, motores: motoresUsados, contagem, ms: Date.now() - inicio };
}

// ---------------------------------------------------------------------------
// O relatório
// ---------------------------------------------------------------------------
const tamanhoLegivel = (n) => require('../reversa').tamanhoLegivel(n);

/** As linhas do relatório: { nivel: 'erro'|'aviso'|'ok'|'texto'|'dim', texto }. */
function linhasDoRelatorio(v, { todos = false } = {}) {
  const L = (nivel, texto) => ({ nivel, texto });
  const out = [];
  const total = v.resultados.length;
  const { perigo, atencao } = v.contagem;
  out.push(L(perigo ? 'erro' : atencao ? 'aviso' : 'ok',
    `${v.pasta ? `Varri ${total} arquivo(s) em ${comum.limpar(v.alvo, 300)}` : `Arquivo ${comum.limpar(v.alvo, 300)}`}: ${perigo} perigo, ${atencao} atenção.`));
  const mostrar = v.resultados.filter((r) => todos || r.nivel === 'perigo' || r.nivel === 'atencao' || !v.pasta);
  for (const r of mostrar.slice(0, 200)) {
    const cab = `${comum.ROTULO[r.nivel]}  ${comum.limpar(v.pasta ? path.relative(v.alvo, r.caminho) || r.nome : r.nome, 200)}  (${r.descricao || r.tipo}, ${tamanhoLegivel(r.tamanho)})`;
    out.push(L(r.nivel === 'perigo' ? 'erro' : r.nivel === 'atencao' ? 'aviso' : 'texto', cab));
    for (const a of r.achados.slice(0, 8)) out.push(L('texto', `   - ${a.texto}`));
    if (!v.pasta || r.nivel !== 'ok') {
      if (r.hashes) out.push(L('dim', `   SHA-256 ${r.hashes.sha256}`));
      for (const n of r.notas.slice(0, 3)) out.push(L('dim', `   (${n})`));
    }
    if (r.nivel === 'perigo') out.push(L('dim', `   Isolar: gemini-code antivirus isolar "${comum.limpar(r.caminho, 300)}"`));
  }
  if (mostrar.length > 200) out.push(L('dim', `… e mais ${mostrar.length - 200}.`));
  if (v.pasta && !todos && v.contagem.ok + v.contagem.info) out.push(L('dim', `${v.contagem.ok + v.contagem.info} arquivo(s) sem nada encontrado (--todos para listar).`));
  for (const e of v.erros.slice(0, 10)) out.push(L('dim', `Não li ${comum.limpar(e.caminho, 200)}: ${e.erro}`));
  const ig = v.ignorados || {};
  if (ig.links || ig.limite) out.push(L('dim', `${ig.links ? `${ig.links} link(s) não seguido(s). ` : ''}${ig.limite ? `Parei em ${MAX_ARQUIVOS} arquivos.` : ''}`.trim()));
  if (ig.geminiCode) out.push(L('dim', 'A pasta do próprio gemini-code ficou de fora (os testes dele têm exemplos de comandos perigosos, de propósito). Para olhar um arquivo dela, verifique o arquivo direto.'));
  const m = v.motores;
  out.push(L('dim', `Motores: assinaturas locais; ClamAV: ${m.clamav || 'não usado'}; Team Cymru: ${m.cymru}; VirusTotal: ${m.virusTotal}. Só o SHA-256 sai do aparelho.`));
  out.push(L('dim', comum.NAO_E_GARANTIA));
  return out;
}

// ---------------------------------------------------------------------------
// Vigiar os downloads
// ---------------------------------------------------------------------------
/**
 * Vigia uma pasta: cada arquivo novo (depois que para de crescer) é varrido. PERIGO detectado por um MOTOR (ou por
 * disfarce) com `agir` vai para a quarentena; o resto vira aviso. Para com `signal`.
 */
async function vigiar({ pasta, intervaloMs = 15000, agir = false, signal, notificar = require('../routineRunner').notificarSistema, aoEvento = () => {}, varrerFn = varrer, isolarFn = (c, o) => require('./quarentena').isolar(c, o), dormir } = {}) {
  const espera = dormir || ((ms) => new Promise((r) => { const t = setTimeout(r, ms); if (signal) signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }));
  const vistos = new Map();
  const assinatura = (st) => `${st.size}:${st.mtimeMs}`;
  // a linha de base: o que já estava lá não é varrido de novo
  for (const c of listarArquivos(pasta).arquivos) { try { vistos.set(c, assinatura(fs.statSync(c))); } catch { /* sumiu */ } }
  aoEvento({ tipo: 'inicio', arquivos: vistos.size });
  const pendentes = new Map(); // caminho -> assinatura da última volta (espera parar de crescer)
  while (!(signal && signal.aborted)) {
    await espera(intervaloMs);
    if (signal && signal.aborted) break;
    for (const c of listarArquivos(pasta).arquivos) {
      let st;
      try { st = fs.statSync(c); } catch { continue; }
      const a = assinatura(st);
      if (vistos.get(c) === a) continue;
      if (pendentes.get(c) !== a) { pendentes.set(c, a); continue; } // ainda baixando: confere na próxima volta
      pendentes.delete(c);
      vistos.set(c, a);
      let v;
      try { v = await varrerFn(c, {}); } catch (e) { aoEvento({ tipo: 'erro', caminho: c, erro: e.message }); continue; }
      const r = v.resultados[0];
      if (!r) continue;
      aoEvento({ tipo: 'varrido', caminho: c, nivel: r.nivel });
      if (r.nivel === 'perigo') {
        const porMotor = r.achados.some((x) => x.nivel === 'perigo' && (x.motor !== 'sinal' || /disfarçad|extensão dupla|invertem a direção/.test(x.texto)));
        if (agir && porMotor) {
          try {
            const it = isolarFn(c, { motivo: r.achados[0].texto });
            aoEvento({ tipo: 'isolado', caminho: c, id: it.id });
            await notificar(`Antivírus: ${comum.limpar(r.nome, 60)} isolado`, `${r.achados[0].texto} Foi para a quarentena. Para devolver: gemini-code antivirus restaurar ${it.id}`);
          } catch (e) {
            await notificar(`Antivírus: PERIGO em ${comum.limpar(r.nome, 60)}`, `${r.achados[0].texto} Não consegui isolar (${comum.limpar(e.message, 120)}): não abra nem instale.`);
          }
        } else await notificar(`Antivírus: PERIGO em ${comum.limpar(r.nome, 60)}`, `${r.achados[0].texto} Não abra nem instale. Isolar: gemini-code antivirus isolar "${comum.limpar(c, 200)}"`);
      } else if (r.nivel === 'atencao') {
        await notificar(`Antivírus: atenção em ${comum.limpar(r.nome, 60)}`, `${r.achados[0] ? r.achados[0].texto : ''} Veja: gemini-code antivirus verificar "${comum.limpar(c, 200)}"`);
      }
    }
  }
  aoEvento({ tipo: 'fim' });
}

module.exports = { PASTA_DO_GEMINI_CODE, examinar, varrer, listarArquivos, pastaDownloads, linhasDoRelatorio, vigiar, calcularHashes, tipoDoArquivo, MAX_ARQUIVOS, MAX_HASH, TIPOS_DE_RISCO };
