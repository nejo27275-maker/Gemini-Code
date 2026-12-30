// src/antivirus/motores.js (v0.60.0) — os detectores de verdade: a assinatura EICAR (o teste de todo antivírus), o
// ClamAV (o antivírus livre, quando instalado), a lista de malware da Team Cymru (por DNS: só o hash sai) e o
// VirusTotal (com a chave da PRÓPRIA pessoa: só o hash sai, nunca o arquivo).
//  - O ClamAV só roda se for um programa confiável (fora das pastas que o modelo pode gravar), com argv, prazo e a
//    lista de arquivos num arquivo temporário: nada de nome de arquivo virando opção.
//  - A Team Cymru é consultada pelo resolvedor de DNS do sistema; o VirusTotal, só no endereço fixo da API, com a chave
//    no cabeçalho (nunca no endereço nem em mensagem de erro) e sem seguir redirecionamento.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { trocarArquivo } = require('../trocarArquivo');

const { EICAR } = require('./comum');

const HASH_OK = /^[0-9a-f]{64}$/;
const CHAVE_VT_OK = /^[0-9a-f]{64}$/i;
const PRAZO_CLAMAV_MS = 15 * 60 * 1000;

// ---------------------------------------------------------------------------
// EICAR
// ---------------------------------------------------------------------------
/** O arquivo de teste dos antivírus: começa com a frase EICAR e tem no máximo 128 bytes (o resto, só espaços). */
function ehEicar(cabeca, tamanho) {
  if (!Buffer.isBuffer(cabeca) || tamanho > 128 || cabeca.length < EICAR.length) return false;
  const s = cabeca.toString('latin1');
  // depois da frase, só espaços (e o Ctrl+Z, código 26, que editores antigos põem no fim)
  return s.startsWith(EICAR) && [...s.slice(EICAR.length)].every((c) => /\s/.test(c) || c.charCodeAt(0) === 26);
}

// ---------------------------------------------------------------------------
// ClamAV
// ---------------------------------------------------------------------------
/** O clamscan confiável (fora das pastas que o modelo pode gravar), ou null. v0.84.0: `env` (o PATH a olhar). */
function acharClamscan({ env = process.env } = {}) {
  try {
    const pastas = process.platform === 'win32' && env.ProgramFiles ? [path.join(env.ProgramFiles, 'ClamAV')] : []; // o instalador de lá não mexe no PATH
    return require('../pc/sistema').acharComando('clamscan', { env, pastas });
  } catch { return null; }
}

/**
 * Lê a saída do clamscan --no-summary --infected: "caminho: Nome.Da.Deteccao FOUND" por arquivo achado. O caminho pode
 * ter ": " no meio, então casa pelo começo com os caminhos que foram pedidos.
 * @returns {Map<string, string>} caminho -> nome da detecção
 */
function lerSaidaClamav(saida, caminhos) {
  const achados = new Map();
  const ordenados = [...caminhos].sort((a, b) => b.length - a.length); // o mais longo primeiro: "a: b" antes de "a"
  for (const linha of String(saida || '').split(/\r?\n/)) {
    if (!/ FOUND$/.test(linha)) continue;
    const c = ordenados.find((p) => linha.startsWith(`${p}: `));
    if (!c) continue;
    achados.set(c, linha.slice(c.length + 2, -' FOUND'.length).trim().slice(0, 200));
  }
  return achados;
}

/**
 * Roda o ClamAV numa lista de arquivos (uma vez só: ele demora para carregar a base).
 * @returns {Promise<{ disponivel: boolean, achados?: Map, erro?: string }>}
 */
function clamav(caminhos, { programa = acharClamscan(), prazoMs = PRAZO_CLAMAV_MS, execFileFn = require('child_process').execFile } = {}) {
  if (!programa) return Promise.resolve({ disponivel: false });
  if (!caminhos.length) return Promise.resolve({ disponivel: true, achados: new Map() });
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-clamav-'));
  const lista = path.join(pasta, 'arquivos.txt');
  fs.writeFileSync(lista, `${caminhos.join('\n')}\n`, { mode: 0o600 });
  return new Promise((resolve) => {
    execFileFn(programa, ['--no-summary', '--infected', '--stdout', `--file-list=${lista}`], { timeout: prazoMs, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8', windowsHide: true }, (erro, stdout, stderr) => {
      fs.rmSync(pasta, { recursive: true, force: true });
      const achados = lerSaidaClamav(stdout, caminhos);
      // código 1 = achou; 2 = erro (base de vírus faltando, por exemplo)
      if (erro && erro.code !== 1 && !achados.size) {
        const msg = String(stderr || erro.message || '');
        if (/No supported database files found|cli_loaddbdir|Can't open file or directory/i.test(msg)) resolve({ disponivel: true, erro: 'o ClamAV está instalado, mas sem a base de vírus: rode "freshclam" (baixa a base, uns 300 MB)' });
        else if (erro.killed) resolve({ disponivel: true, erro: 'o ClamAV demorou demais e foi parado' });
        else resolve({ disponivel: true, erro: 'o ClamAV falhou (rode "clamscan --version" para ver)' });
        return;
      }
      resolve({ disponivel: true, achados });
    });
  });
}

// ---------------------------------------------------------------------------
// Team Cymru (Malware Hash Registry, por DNS)
// ---------------------------------------------------------------------------
/** O nome de DNS da consulta: o SHA-256 em dois pedaços de 32 (o limite de um nome no DNS é 63). */
const nomeCymru = (sha256) => `${sha256.slice(0, 32)}.${sha256.slice(32)}.hash.cymru.com`;

/**
 * O hash está na lista de malware da Team Cymru? Responde "época porcentagem" (quando foi visto e quantos antivírus
 * detectam) ou não existe (NXDOMAIN = não é malware conhecido).
 * @returns {Promise<{ conhecido: boolean, porcentagem?: number|null, quando?: number|null }>}
 */
async function consultarCymru(sha256, { resolver } = {}) {
  if (!HASH_OK.test(String(sha256))) throw new Error('hash inválido');
  const r = resolver || new (require('dns').promises.Resolver)({ timeout: 4000, tries: 2 });
  let txt;
  try { txt = await r.resolveTxt(nomeCymru(sha256)); } catch (e) {
    if (e && (e.code === 'ENOTFOUND' || e.code === 'ENODATA' || e.code === 'NXDOMAIN')) return { conhecido: false };
    throw new Error(`a consulta à lista da Team Cymru falhou (${(e && e.code) || 'erro'})`, { cause: e });
  }
  const s = (txt || []).map((p) => (Array.isArray(p) ? p.join('') : String(p))).join(' ').trim();
  const m = /^(\d{6,12})\s+(\d{1,3}|NO_DATA)\b/.exec(s);
  if (!m) return { conhecido: true, porcentagem: null, quando: null };
  return { conhecido: true, quando: Number(m[1]) * 1000, porcentagem: m[2] === 'NO_DATA' ? null : Math.min(100, Number(m[2])) };
}

// ---------------------------------------------------------------------------
// VirusTotal (a chave é da pessoa; só o hash vai)
// ---------------------------------------------------------------------------
const ENDERECO_VT = 'https://www.virustotal.com/api/v3/files/';

/** A chave guardada (VIRUSTOTAL_PATH, 0600, protegida do modelo), ou ''. */
function lerChaveVirusTotal() {
  try {
    const p = require('../config').VIRUSTOTAL_PATH;
    const st = fs.lstatSync(p);
    if (!st.isFile() || st.size > 200) return '';
    const v = fs.readFileSync(p, 'utf8').trim();
    return CHAVE_VT_OK.test(v) ? v : '';
  } catch { return ''; }
}

/** Grava a chave do VirusTotal (só o terminal chama, com a chave digitada sem aparecer). */
function salvarChaveVirusTotal(chave) {
  const v = String(chave || '').trim();
  if (!CHAVE_VT_OK.test(v)) throw new Error('isso não parece uma chave do VirusTotal (são 64 letras e números: virustotal.com > seu perfil > API key)');
  const { VIRUSTOTAL_PATH } = require('../config');
  fs.mkdirSync(path.dirname(VIRUSTOTAL_PATH), { recursive: true, mode: 0o700 });
  const tmp = `${VIRUSTOTAL_PATH}.tmp`;
  fs.writeFileSync(tmp, `${v}\n`, { mode: 0o600 });
  trocarArquivo(tmp, VIRUSTOTAL_PATH);
}

/**
 * O relatório do VirusTotal para um SHA-256. Só o hash sai daqui: o arquivo nunca é enviado.
 * @returns {Promise<{ conhecido: boolean, maliciosos?: number, suspeitos?: number, total?: number, nome?: string, quando?: number|null }>}
 */
async function consultarVirusTotal(sha256, { chave, fetchFn = fetch, prazoMs = 15000 } = {}) {
  if (!HASH_OK.test(String(sha256))) throw new Error('hash inválido');
  if (!CHAVE_VT_OK.test(String(chave || ''))) throw Object.assign(new Error('sem a chave do VirusTotal (gemini-code antivirus chave)'), { chave: true });
  let res;
  try {
    res = await fetchFn(ENDERECO_VT + sha256, { headers: { 'x-apikey': chave, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(prazoMs) });
  } catch (e) { throw new Error('o VirusTotal não respondeu (sem internet?)', { cause: e }); }
  if (res.status === 404) return { conhecido: false };
  if (res.status === 401 || res.status === 403) throw Object.assign(new Error('o VirusTotal recusou a chave (troque com: gemini-code antivirus chave)'), { chave: true });
  if (res.status === 429) throw Object.assign(new Error('passou do limite do VirusTotal (a conta grátis: 4 consultas por minuto e 500 por dia)'), { limite: true });
  if (!res.ok) throw new Error(`o VirusTotal respondeu ${res.status}`);
  let j;
  try { j = await res.json(); } catch { throw new Error('o VirusTotal mandou uma resposta ilegível'); }
  const a = (j && j.data && j.data.attributes) || {};
  const st = a.last_analysis_stats || {};
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);
  const classe = a.popular_threat_classification && a.popular_threat_classification.suggested_threat_label;
  return {
    conhecido: true, maliciosos: n(st.malicious), suspeitos: n(st.suspicious),
    total: n(st.malicious) + n(st.suspicious) + n(st.undetected) + n(st.harmless),
    nome: typeof classe === 'string' ? classe.slice(0, 120) : '',
    quando: Number.isFinite(Number(a.last_analysis_date)) ? Number(a.last_analysis_date) * 1000 : null,
  };
}

module.exports = {
  ehEicar, acharClamscan, lerSaidaClamav, clamav, nomeCymru, consultarCymru,
  lerChaveVirusTotal, salvarChaveVirusTotal, consultarVirusTotal, ENDERECO_VT, HASH_OK, CHAVE_VT_OK,
};
