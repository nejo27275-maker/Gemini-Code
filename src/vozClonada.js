// src/vozClonada.js (v0.104.0) — "Minha voz": uma cópia da PRÓPRIA voz da pessoa, pela ElevenLabs (o Gemini não clona
// voz), com a chave dela. As regras, que valem em todo caminho:
//  - só a voz de quem está ali: a página grava na hora (nunca um arquivo enviado) a pessoa lendo uma frase de
//    autorização com um código que acabou de ser sorteado; o Gemini transcreve a gravação e o código e o "autorizo"
//    têm de estar lá, senão nada vai para a ElevenLabs. Uma gravação antiga de outra pessoa não tem o código;
//  - a voz fica guardada no aparelho (o id da ElevenLabs, a frase, a transcrição e a gravação da autorização, em
//    ~/.gemini-code/voz, pasta protegida) e "Apagar minha voz" apaga lá na ElevenLabs e aqui;
//  - todo áudio gerado sai marcado como sintético (etiqueta ID3 no MP3: "voz sintética gerada por IA"); a API da
//    ElevenLabs não tem marca d'água audível para ligar, e isso é dito à pessoa;
//  - não é uma ferramenta do agente: nem a IA, nem o modo zap, nem um convidado do cowork usam a voz. Só a pessoa, na
//    página "Minha voz" ou no comando "gemini-code minha-voz".
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const API = 'https://api.elevenlabs.io';
const HOST = 'api.elevenlabs.io';
const NOME_DA_CHAVE = 'ELEVENLABS_API_KEY';
const MODELO_TTS = 'eleven_multilingual_v2';
const PRAZO_MS = 60000;
const PRAZO_FRASE_MS = 10 * 60 * 1000;
const MAX_AUDIO = 6 * 1024 * 1024;
const MIN_AUDIO = 40 * 1024; // menos que isso não tem os ~25 s que a cópia precisa
const MAX_TEXTO = 1000;
const MAX_RESPOSTA = 20 * 1024 * 1024;
const TIPOS_AUDIO = Object.freeze({ 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' });
const UNIDADES = Object.freeze(['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove']);
const AVISO_MARCA = 'Cada áudio sai com a etiqueta "voz sintética gerada por IA" no arquivo. A ElevenLabs não oferece marca d\'água audível pela API.';
// o texto lido depois da frase: frases variadas para a cópia ficar boa (uns 30 segundos)
const LEITURA = Object.freeze([
  'Hoje o céu amanheceu limpo e o vento trouxe cheiro de chuva lá do sul.',
  'Quando eu era pequeno, gostava de montar castelos de areia e de correr na praia até cansar.',
  'Três pratos de trigo para três tigres tristes; o rato roeu a roupa do rei de Roma.',
  'Será que amanhã vai dar tempo de terminar tudo? Eu acho que sim, se começar cedo!',
]);

function pasta() { return require('./config').VOZ_DIR; }
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---------------------------------------------------------------------------
// A frase de autorização e a conferência
// ---------------------------------------------------------------------------
/** Um código de 4 algarismos sorteado agora (nunca o mesmo duas vezes seguidas de propósito). */
function sortearCodigo(bytes = crypto.randomBytes(4)) {
  return Array.from(bytes.subarray(0, 4), (b) => String(b % 10)).join('');
}

/** A frase que a pessoa lê em voz alta, com o código falado algarismo por algarismo. */
function fraseDeAutorizacao(nome, codigo) {
  const quem = String(nome || '').replace(/[^\p{L}\p{M}' -]/gu, '').trim().slice(0, 40);
  const falado = String(codigo).split('').map((d) => UNIDADES[Number(d)]).join(', ');
  return `Eu${quem ? `, ${quem},` : ''} autorizo o Gemini Code a criar uma cópia da minha própria voz. O meu código é ${falado}.`;
}

/** O texto em minúsculas, sem acento, com os números por extenso virando algarismos ("dois" -> "2"). */
function normalizar(t) {
  let s = String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const extenso = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9 };
  s = s.replace(/[a-z]+/g, (w) => (Object.prototype.hasOwnProperty.call(extenso, w) ? String(extenso[w]) : w));
  return s;
}

/**
 * A transcrição tem a autorização? O "autorizo", "minha voz" (ou "minha propria voz") e o código, com os 4 algarismos
 * em ordem (separados só por espaço, vírgula, ponto ou hífen).
 */
function conferirAutorizacao(transcricao, codigo) {
  const t = normalizar(transcricao);
  if (!/\bautoriz/.test(t)) return { ok: false, motivo: 'não ouvi o "autorizo" da frase' };
  if (!/\bminha (propria )?voz\b/.test(t)) return { ok: false, motivo: 'não ouvi o "minha própria voz" da frase' };
  const digitos = String(codigo).split('');
  const re = new RegExp(digitos.join('[\\s,.;-]*'));
  if (!/^\d{4}$/.test(String(codigo)) || !re.test(t)) return { ok: false, motivo: 'não ouvi o código certo na gravação' };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// A etiqueta de sintético (ID3v2.3) no MP3
// ---------------------------------------------------------------------------
function quadroId3(id, corpo) {
  const cab = Buffer.alloc(10);
  cab.write(id, 0, 4, 'latin1');
  cab.writeUInt32BE(corpo.length, 4);
  return Buffer.concat([cab, corpo]);
}
const textoUtf16 = (t) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, 'utf16le')]);
function tamanhoSincronizado(n) {
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

/** O MP3 com a etiqueta "voz sintética gerada por IA" (título, artista, comentário e um campo AI_GENERATED). */
function marcarSintetico(mp3, { quando = new Date() } = {}) {
  let audio = Buffer.from(mp3);
  // uma etiqueta ID3 que já viesse é trocada pela nossa (duas etiquetas confundem os tocadores)
  if (audio.length > 10 && audio.toString('latin1', 0, 3) === 'ID3') {
    const t = ((audio[6] & 0x7f) << 21) | ((audio[7] & 0x7f) << 14) | ((audio[8] & 0x7f) << 7) | (audio[9] & 0x7f);
    audio = audio.subarray(Math.min(audio.length, 10 + t));
  }
  const aviso = 'Voz sintética gerada por IA (Gemini Code + ElevenLabs). Não é uma gravação real.';
  const quadros = [
    quadroId3('TIT2', Buffer.concat([Buffer.from([1]), textoUtf16('Voz sintética (IA)')])),
    quadroId3('TPE1', Buffer.concat([Buffer.from([1]), textoUtf16('Voz sintética gerada por IA')])),
    quadroId3('COMM', Buffer.concat([Buffer.from([1]), Buffer.from('por', 'latin1'), textoUtf16(''), Buffer.from([0, 0]), textoUtf16(aviso)])),
    quadroId3('TXXX', Buffer.concat([Buffer.from([1]), textoUtf16('AI_GENERATED'), Buffer.from([0, 0]), textoUtf16(`true; ${quando.toISOString()}`)])),
  ];
  const corpo = Buffer.concat(quadros);
  const cab = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.from([3, 0, 0]), tamanhoSincronizado(corpo.length)]);
  return Buffer.concat([cab, corpo, audio]);
}

// ---------------------------------------------------------------------------
// A ElevenLabs e o Gemini
// ---------------------------------------------------------------------------
/** A chave da ElevenLabs: do ambiente ou do cofre (só para api.elevenlabs.io). Nunca vai para a IA nem para a página. */
function chaveDaElevenLabs({ cofre = () => require('./cofre').padrao() } = {}) {
  const amb = String(process.env[NOME_DA_CHAVE] || '').trim();
  if (amb) return amb;
  const c = cofre();
  let v;
  try { v = c.usar([NOME_DA_CHAVE])[NOME_DA_CHAVE]; } catch (e) {
    if (e && e.code === 'TRANCADO') throw Object.assign(new Error('o cofre está trancado: destranque com a senha (gemini-code segredos destrancar) e tente de novo'), { codigo: 'COFRE' });
    throw Object.assign(new Error(`falta a chave da ElevenLabs: guarde com "gemini-code segredos guardar ${NOME_DA_CHAVE} --hosts ${HOST}" (a clonagem precisa de um plano pago da ElevenLabs)`), { codigo: 'SEM_CHAVE' });
  }
  const hosts = typeof c.hostsDe === 'function' ? c.hostsDe(NOME_DA_CHAVE) : null;
  if (Array.isArray(hosts) && hosts.length && !hosts.includes(HOST)) throw Object.assign(new Error(`a chave ${NOME_DA_CHAVE} do cofre não está liberada para ${HOST}`), { codigo: 'HOST' });
  return v;
}

function erroDaElevenLabs(status, corpo) {
  const det = corpo && corpo.detail;
  const st = (det && typeof det === 'object' && String(det.status || '')) || '';
  const msg = (det && typeof det === 'object' && String(det.message || '')) || (typeof det === 'string' ? det : '');
  if (status === 401) return 'a ElevenLabs recusou a chave (confira se copiou inteira)';
  if (/instant_voice_cloning|can_not_use|subscription|upgrade/i.test(st + msg) || status === 402) return 'o seu plano da ElevenLabs não inclui clonar voz (precisa de um plano pago, a partir do Starter)';
  if (/quota|credits|character/i.test(st + msg) || status === 429) return 'acabaram os créditos ou o limite da ElevenLabs por agora';
  if (/voice_limit/i.test(st + msg)) return 'a sua conta da ElevenLabs chegou no limite de vozes: apague uma lá antes';
  return `a ElevenLabs respondeu com erro (HTTP ${status}${msg ? `: ${String(msg).slice(0, 120)}` : ''})`;
}

async function pedirElevenLabs(fetchFn, caminho, { chave, method = 'GET', body, headers = {}, binario = false }) {
  let r;
  try {
    r = await fetchFn(`${API}${caminho}`, { method, headers: { 'xi-api-key': chave, ...headers }, body, redirect: 'error', signal: AbortSignal.timeout(PRAZO_MS) });
  } catch (e) {
    throw new Error(`sem conexão com a ElevenLabs (${(e && e.cause && e.cause.code) || (e && e.name === 'TimeoutError' ? 'demorou demais' : 'falha de rede')})`, { cause: e });
  }
  const bruto = Buffer.from(await r.arrayBuffer());
  if (bruto.length > MAX_RESPOSTA) throw new Error('a resposta da ElevenLabs veio grande demais');
  if (!r.ok) {
    let json = {};
    try { json = JSON.parse(bruto.toString('utf8')); } catch { /* sem JSON */ }
    throw Object.assign(new Error(erroDaElevenLabs(r.status, json)), { status: r.status });
  }
  if (binario) return bruto;
  try { return JSON.parse(bruto.toString('utf8') || '{}'); } catch { return {}; }
}

/** O Gemini transcreve a gravação (para conferir a frase). Usa a chave do Gemini da pessoa. */
async function transcrever(audio, mime, { cfg = require('./config').loadConfig(), fetchFn = (...a) => fetch(...a) } = {}) {
  if (!cfg.apiKey) throw new Error('para conferir a frase de autorização, o Gemini precisa da sua chave (gemini-code config set-key)');
  const modelo = String(cfg.model || 'gemini-2.5-flash').replace(/^models\//, '');
  let r;
  try {
    r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(PRAZO_MS),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [
        { inlineData: { mimeType: mime, data: Buffer.from(audio).toString('base64') } },
        { text: 'Transcreva exatamente o que a pessoa fala neste áudio, em português, sem comentar nada. Escreva os números como algarismos.' },
      ] }] }),
    });
  } catch (e) { throw new Error('sem conexão com o Gemini para conferir a frase', { cause: e }); }
  let j = {};
  try { j = await r.json(); } catch { /* sem JSON */ }
  if (!r.ok) throw new Error(`o Gemini não conseguiu ouvir a gravação (HTTP ${r.status})`);
  const partes = (((j.candidates || [])[0] || {}).content || {}).parts || [];
  return partes.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join(' ').trim().slice(0, 4000);
}

// ---------------------------------------------------------------------------
// O armazém (no aparelho)
// ---------------------------------------------------------------------------
function criarArmazem(dir = pasta()) {
  const arq = path.join(dir, 'voz.json');
  const garantir = () => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('a pasta da voz não é uma pasta comum');
  };
  return {
    dir,
    ler() {
      try {
        const j = JSON.parse(fs.readFileSync(arq, 'utf8'));
        return j && typeof j.voiceId === 'string' && /^[A-Za-z0-9]{8,64}$/.test(j.voiceId) ? j : null;
      } catch { return null; }
    },
    gravar(dados, audio, ext) {
      garantir();
      if (audio) fs.writeFileSync(path.join(dir, `autorizacao.${ext}`), audio, { mode: 0o600 });
      const tmp = `${arq}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(dados, null, 2)}\n`, { mode: 0o600 });
      require('./trocarArquivo').trocarArquivo(tmp, arq);
    },
    apagar() { fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

// ---------------------------------------------------------------------------
// O serviço: frase, clonar, falar, apagar
// ---------------------------------------------------------------------------
function criarServico({ armazem = criarArmazem(), fetchFn = (...a) => fetch(...a), chave = () => chaveDaElevenLabs(), transcreverFn = transcrever, agora = () => Date.now(), sortear = () => sortearCodigo() } = {}) {
  let pendente = null; // { codigo, frase, ate }

  function estado() {
    const v = armazem.ler();
    let temChave = true;
    try { chave(); } catch { temChave = false; }
    return { clonada: Boolean(v), ...(v ? { nome: v.nome, criadaEm: v.criadaEm } : {}), temChave, aviso: AVISO_MARCA };
  }

  function novaFrase(nome) {
    const codigo = sortear();
    pendente = { codigo, frase: fraseDeAutorizacao(nome, codigo), ate: agora() + PRAZO_FRASE_MS, nome: String(nome || '').slice(0, 40) };
    return { frase: pendente.frase, leitura: LEITURA.slice(), validaAteMs: PRAZO_FRASE_MS };
  }

  /** A gravação feita agora na página (`audio`: Buffer, `mime`), com a frase sorteada há pouco. */
  async function clonar({ audio, mime }) {
    if (armazem.ler()) throw Object.assign(new Error('você já tem uma voz copiada: apague a de antes para fazer outra'), { status: 409 });
    if (!pendente || agora() > pendente.ate) throw Object.assign(new Error('a frase de autorização venceu: peça uma nova e grave de novo'), { status: 409 });
    const tipo = String(mime || '').split(';')[0].trim().toLowerCase();
    if (!TIPOS_AUDIO[tipo]) throw Object.assign(new Error('formato de gravação não aceito'), { status: 400 });
    if (!Buffer.isBuffer(audio) || audio.length < MIN_AUDIO) throw Object.assign(new Error('a gravação está curta demais: leia a frase e o texto todo (uns 30 segundos)'), { status: 400 });
    if (audio.length > MAX_AUDIO) throw Object.assign(new Error('a gravação passou de 6 MB'), { status: 413 });
    const k = chave();
    const frase = pendente;
    pendente = null; // uma frase vale para uma tentativa só
    const transcricao = await transcreverFn(audio, tipo);
    const conf = conferirAutorizacao(transcricao, frase.codigo);
    if (!conf.ok) throw Object.assign(new Error(`não copiei a voz: ${conf.motivo}. Peça uma frase nova e leia com calma.`), { status: 422, transcricao });
    const form = new FormData();
    form.append('name', `Minha voz (Gemini Code)${frase.nome ? ` - ${frase.nome}` : ''}`.slice(0, 80));
    form.append('description', 'Voz da própria pessoa, gravada com frase de autorização no Gemini Code.');
    form.append('remove_background_noise', 'true');
    form.append('files', new Blob([audio], { type: tipo }), `autorizacao.${TIPOS_AUDIO[tipo]}`);
    const r = await pedirElevenLabs(fetchFn, '/v1/voices/add', { chave: k, method: 'POST', body: form });
    const voiceId = String(r.voice_id || '');
    if (!/^[A-Za-z0-9]{8,64}$/.test(voiceId)) throw new Error('a ElevenLabs não devolveu a voz criada');
    const dados = {
      voiceId, nome: frase.nome || 'Minha voz', criadaEm: new Date(agora()).toISOString(), servico: 'ElevenLabs',
      autorizacao: { frase: frase.frase, codigo: frase.codigo, transcricao, audioSha256: sha256(audio), formato: tipo },
    };
    armazem.gravar(dados, audio, TIPOS_AUDIO[tipo]);
    return { ok: true, nome: dados.nome, criadaEm: dados.criadaEm };
  }

  /** Um MP3 com a voz copiada, marcado como sintético. */
  async function falar(texto) {
    const v = armazem.ler();
    if (!v) throw Object.assign(new Error('você ainda não copiou a sua voz'), { status: 409 });
    const t = String(texto || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim(); // eslint-disable-line no-control-regex
    if (!t) throw Object.assign(new Error('escreva o que a voz vai falar'), { status: 400 });
    if (t.length > MAX_TEXTO) throw Object.assign(new Error(`no máximo ${MAX_TEXTO} letras por vez`), { status: 400 });
    const mp3 = await pedirElevenLabs(fetchFn, `/v1/text-to-speech/${encodeURIComponent(v.voiceId)}?output_format=mp3_44100_128`, {
      chave: chave(), method: 'POST', headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: t, model_id: MODELO_TTS }), binario: true,
    });
    if (mp3.length < 100) throw new Error('a ElevenLabs devolveu um áudio vazio');
    return marcarSintetico(mp3, { quando: new Date(agora()) });
  }

  /** Apaga na ElevenLabs e aqui. Se lá a voz já não existe (404), apaga aqui do mesmo jeito. */
  async function apagar() {
    const v = armazem.ler();
    if (v) {
      try {
        await pedirElevenLabs(fetchFn, `/v1/voices/${encodeURIComponent(v.voiceId)}`, { chave: chave(), method: 'DELETE' });
      } catch (e) {
        if (e.status !== 404) throw Object.assign(new Error(`não consegui apagar lá na ElevenLabs (${e.message}); nada foi apagado aqui. Tente de novo.`), { status: 502 });
      }
    }
    armazem.apagar();
    pendente = null;
    return { ok: true, tinha: Boolean(v) };
  }

  return { estado, novaFrase, clonar, falar, apagar };
}

module.exports = {
  API, HOST, NOME_DA_CHAVE, MODELO_TTS, MAX_AUDIO, MIN_AUDIO, MAX_TEXTO, TIPOS_AUDIO, LEITURA, AVISO_MARCA, PRAZO_FRASE_MS,
  pasta, sortearCodigo, fraseDeAutorizacao, normalizar, conferirAutorizacao, marcarSintetico, chaveDaElevenLabs, erroDaElevenLabs,
  transcrever, criarArmazem, criarServico,
};
