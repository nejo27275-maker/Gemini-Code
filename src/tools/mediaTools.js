// src/tools/mediaTools.js
// Geração/edição de vídeo via Gemini Omni Flash e edição local via FFmpeg.
// Nenhum teste automatizado deste módulo consome créditos da API: a cobertura
// do provedor usa fetch mockado; FFmpeg é exercitado com vídeos sintéticos.
// v0.84.0 (junção dos ramos): este é o módulo do ramo cyber-external-benchmarks. O anterior chamava o Veo 3.1
// Preview, que o Google desligou em 22/10/2026 (a documentação manda passar para o Gemini Omni Flash). As edições
// locais seguem as regras de mídia do projeto: entrada só de arquivo local ("file:" com -protocol_whitelist file),
// nunca sobrescrevem (-n e um nome novo, "-2", se a saída já existe), nunca leem um segredo nem gravam numa área
// protegida, e o formato da pirâmide é o do src/holograma.js (as quatro vistas em cruz, conferidas no teste).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { loadConfig } = require('../config');
const { mascararSegredos } = require('../securityScan');

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// v0.94.0: o Omni 1.2 (o Google manda o 1.1 para ele desde 03/12/2026, mais barato); a tabela é src/modelosDeMidia.js
const DEFAULT_VIDEO_MODEL = require('../modelosDeMidia').VIDEO.modelo;
const LOGS_DO_AI_STUDIO = 'https://aistudio.google.com/logs';
const MAX_VIDEO_UPLOAD_BYTES = 90 * 1024 * 1024;
const MAX_VIDEO_OUTPUT_BYTES = 256 * 1024 * 1024;
// v0.95.0: a revisão da Interactions API dos exemplos oficiais (a mesma da Lyria)
const REVISAO_DA_API = require('../modelosDeMidia').REVISAO_DA_API;
// o número do pedido de vídeo (a interação, "v1_...") e o nome de um arquivo do Google ("files/NOME")
const ID_DA_INTERACAO = /^v1_[A-Za-z0-9_-]{6,200}$/;
const NOME_DE_ARQUIVO = /^[A-Za-z0-9_-]{1,200}$/;
const HOST_DA_API = 'generativelanguage.googleapis.com';
// o vídeo dentro do JSON vem em base64 (4 bytes para cada 3), mais o resto da resposta
const MAX_INTERACAO_BYTES = Math.ceil(MAX_VIDEO_OUTPUT_BYTES / 3) * 4 + 1024 * 1024;
const PRAZO_PROCESSAMENTO_MS = 10 * 60 * 1000; // o arquivo do vídeo ficar pronto (ACTIVE)
const PRAZO_SEM_DADOS_MS = 90 * 1000; // uma resposta parada, sem chegar nenhum byte
const PRAZO_DOWNLOAD_MS = 60 * 60 * 1000; // o download inteiro (uma conexão lenta no celular)
const PRAZO_CONSULTA_MS = 30 * 1000; // uma consulta pequena (o estado do arquivo)
const MAX_REDIRECIONAMENTOS = 3;
// baixar um vídeo já feito não é cobrado: numa falha de rede, tenta de novo (pedir o vídeo, nunca)
const MAX_TENTATIVAS_DOWNLOAD = 3;
const VIDEO_MIME_TYPES = Object.freeze({
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.3gp': 'video/3gpp',
  '.flv': 'video/x-flv',
  '.wmv': 'video/x-ms-wmv'
});
const FILTER_HOLOGRAM = [
  'eq=contrast=1.18:saturation=0.45:brightness=0.025',
  'colorbalance=rs=-0.12:gs=0.04:bs=0.24',
  'drawgrid=w=iw:h=6:t=1:c=cyan@0.18',
  'format=yuv420p'
].join(',');

function validarTexto(valor, nome = 'descrição') {
  if (typeof valor !== 'string' || !valor.trim()) {
    throw new Error('Informe uma ' + nome + ' não vazia.');
  }
  if (valor.length > 20000) throw new Error('A ' + nome + ' passou do limite de 20.000 caracteres.');
  return valor.trim();
}

function validarModelo(model) {
  if (typeof model !== 'string' || !/^[a-zA-Z0-9._-]{3,120}$/.test(model)) {
    throw new Error('Nome de modelo inválido.');
  }
  return model;
}

function validarFormatoVideo(resolution, aspectRatio) {
  if (!['360p', '720p', '1080p', '4k'].includes(resolution)) {
    throw new Error('Resolução inválida. Use 360p, 720p, 1080p ou 4k.');
  }
  if (!['16:9', '9:16'].includes(aspectRatio)) {
    throw new Error('Proporção inválida. Use 16:9 ou 9:16.');
  }
}

function validarBytesMP4(bytes) {
  if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes);
  if (bytes.length < 16 || bytes.length > MAX_VIDEO_OUTPUT_BYTES) {
    throw new Error('O vídeo devolvido está vazio, incompleto ou excede 256 MiB.');
  }
  if (bytes.toString('ascii', 4, 8) !== 'ftyp') {
    throw new Error('A resposta da API não contém um contêiner MP4 válido.');
  }
  return bytes;
}

function validarRespostaMP4(data) {
  if (typeof data !== 'string' || !data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new Error('A API não devolveu dados Base64 de vídeo válidos.');
  }
  return validarBytesMP4(Buffer.from(data, 'base64'));
}

/** O vídeo de um bloco de conteúdo ({ type: 'video', data | uri }), só MP4: o base64, { uri } ou null. */
function videoDoBloco(item) {
  if (!item || typeof item !== 'object' || item.type !== 'video') return null;
  if (item.mime_type && item.mime_type !== 'video/mp4') return null;
  if (item.mimeType && item.mimeType !== 'video/mp4') return null;
  if (typeof item.data === 'string' && item.data) return item.data;
  if (typeof item.uri === 'string' && item.uri) return { uri: item.uri };
  return null;
}

function extrairVideoDaInteracao(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const direto = data.output_video || data.outputVideo;
  if (direto && typeof direto === 'object') {
    if (typeof direto.data === 'string' && direto.data) return direto.data;
    if (typeof direto.uri === 'string' && direto.uri) return { uri: direto.uri };
  }

  for (const step of Array.isArray(data.steps) ? data.steps.slice(0, 500) : []) {
    if (!step || typeof step !== 'object' || (step.type !== 'model_output' && step.type !== 'output')) continue;
    for (const item of Array.isArray(step.content) ? step.content.slice(0, 500) : []) {
      const video = videoDoBloco(item);
      if (video) return video;
    }
  }
  // v0.95.0: a forma anterior da Interactions API ("outputs", a lista de blocos), lida também na Lyria
  for (const item of Array.isArray(data.outputs) ? data.outputs.slice(0, 500) : []) {
    const video = videoDoBloco(item);
    if (video) return video;
  }

  // Compatibilidade de leitura com uma resposta antiga do pipeline Veo.
  const legacy = data.response?.generateVideoResponse?.generatedSamples?.[0]?.video;
  if (legacy && typeof legacy === 'object') {
    if (typeof legacy.encodedVideo === 'string' && legacy.encodedVideo) return legacy.encodedVideo;
    if (typeof legacy.uri === 'string' && legacy.uri) return { uri: legacy.uri };
  }
  return null;
}

/**
 * v0.95.0: o nome do arquivo ("files/ID") de um vídeo pronto, só do serviço oficial. A documentação do Omni devolve
 * `https://generativelanguage.googleapis.com/v1beta/files/ID:download?alt=media`, que a 0.94.0 recusava (o vídeo era
 * feito e cobrado, mas não era salvo); valem também `.../v1beta/files/ID` e `files/ID`. Outro host, porta, usuário,
 * senha, "#" ou outra consulta: null. O endereço do download é montado aqui (nunca o da resposta), e a chave só vai
 * para o host oficial.
 */
function arquivoDoVideo(uri) {
  if (typeof uri !== 'string' || !uri || uri.length > 2048) return null;
  const nu = uri.match(/^files\/([A-Za-z0-9_-]{1,200})$/);
  if (nu) return `files/${nu[1]}`;
  let u;
  try { u = new URL(uri); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== HOST_DA_API || u.port || u.username || u.password || u.hash) return null;
  const m = u.pathname.match(/^\/v1beta\/files\/([A-Za-z0-9_-]{1,200})(:download)?$/);
  if (!m || !NOME_DE_ARQUIVO.test(m[1])) return null;
  if (m[2] ? !['', '?alt=media'].includes(u.search) : u.search !== '') return null;
  return `files/${m[1]}`;
}

/**
 * Para onde o Google mandou baixar (um redirecionamento): só https em hosts do Google (*.googleapis.com,
 * *.googleusercontent.com), sem porta nem usuário. @returns {URL|null}
 */
function destinoDoGoogle(location, base) {
  if (typeof location !== 'string' || !location || location.length > 8192) return null;
  let u;
  try { u = new URL(location, base); } catch { return null; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
  if (!/(?:^|\.)(?:googleapis|googleusercontent)\.com$/.test(u.hostname)) return null;
  u.hash = '';
  return u;
}

const textoDoErro = (e) => (e && typeof e.message === 'string' ? e.message : 'erro de rede');

/** Espera ms (o "Parar" corta). */
function esperar(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) { reject(new Error('parado')); return; }
    const aoParar = () => { clearTimeout(relogio); reject(new Error('parado')); };
    const relogio = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', aoParar);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', aoParar, { once: true });
  });
}

/** O sinal de um pedido: o prazo, quem lê o corpo (controle) e o "Parar" de quem chama. */
function sinalDoPedido(prazoMs, controle, signal) {
  const sinais = [AbortSignal.timeout(prazoMs), controle.signal];
  if (signal) sinais.push(signal);
  return AbortSignal.any(sinais);
}

/**
 * v0.95.0: o corpo da resposta, contando os bytes. Passou do limite: corta a conexão e devolve null. Parado mais
 * que prazoSemDadosMs sem chegar nada: corta e lança um erro com semDados. (A 0.94.0 lia tudo de uma vez, sem
 * limite, e desistia do download em 3 minutos mesmo com os bytes chegando.)
 */
async function lerCorpo(resposta, { limite, controle, prazoSemDadosMs = 0 }) {
  const cab = resposta && resposta.headers && typeof resposta.headers.get === 'function' ? resposta.headers.get('content-length') : null;
  const declarado = cab === null || cab === undefined || cab === '' ? NaN : Number(cab);
  if (Number.isFinite(declarado) && declarado > limite) { controle.abort(); return null; }
  const corpo = resposta ? resposta.body : null;
  if (!corpo || typeof corpo.getReader !== 'function') {
    let b = Buffer.alloc(0);
    if (resposta && typeof resposta.arrayBuffer === 'function') b = Buffer.from(await resposta.arrayBuffer());
    else if (resposta && typeof resposta.text === 'function') b = Buffer.from(await resposta.text());
    return b.length > limite ? null : b;
  }
  const leitor = corpo.getReader();
  const partes = [];
  let total = 0;
  let relogio = null;
  let parado = false;
  const armar = () => {
    if (!prazoSemDadosMs) return;
    clearTimeout(relogio);
    relogio = setTimeout(() => { parado = true; controle.abort(); }, prazoSemDadosMs);
  };
  try {
    armar();
    for (;;) {
      let r;
      try {
        r = await leitor.read();
      } catch (e) {
        if (parado) throw Object.assign(new Error(`a resposta parou (${Math.round(prazoSemDadosMs / 1000)} s sem chegar nada)`), { semDados: true, cause: e });
        throw e;
      }
      if (r.done) break;
      armar();
      total += r.value.byteLength;
      if (total > limite) {
        try { await leitor.cancel(); } catch { /* a conexão já caiu */ }
        controle.abort();
        return null;
      }
      partes.push(Buffer.from(r.value.buffer, r.value.byteOffset, r.value.byteLength));
    }
  } finally {
    clearTimeout(relogio);
  }
  return Buffer.concat(partes, total);
}

/**
 * O JSON da resposta lido com limite: { dados, grande }. dados é undefined quando não é JSON. As respostas falsas
 * dos testes que só têm json() continuam valendo.
 */
async function lerJson(resposta, opcoes) {
  if (resposta && !resposta.body && typeof resposta.json === 'function'
    && typeof resposta.text !== 'function' && typeof resposta.arrayBuffer !== 'function') {
    try { return { dados: await resposta.json(), grande: false }; } catch { return { dados: undefined, grande: false }; }
  }
  const b = await lerCorpo(resposta, opcoes);
  if (!b) return { dados: undefined, grande: true };
  try { return { dados: JSON.parse(b.toString('utf8')), grande: false }; } catch { return { dados: undefined, grande: false }; }
}

/**
 * v0.94.0: a conexão caiu esperando a resposta. O fetch do Node espera no máximo 5 minutos pelos cabeçalhos (o padrão
 * do undici); um vídeo longo em 4K pode passar disso. O pedido já tinha chegado ao Google, que pode terminar (e cobrar)
 * o vídeo mesmo assim: por isso nada é repetido sozinho.
 */
function conexaoEsgotada(error) {
  const causa = error && typeof error === 'object' ? error.cause : null;
  const codigo = (causa && causa.code) || (error && error.code);
  return codigo === 'UND_ERR_HEADERS_TIMEOUT' || codigo === 'UND_ERR_BODY_TIMEOUT'
    || Boolean(causa && (causa.name === 'HeadersTimeoutError' || causa.name === 'BodyTimeoutError'));
}

const TALVEZ_COBRADO = `O pedido já tinha chegado ao Google, que pode ter feito (e cobrado) o vídeo mesmo assim: antes de pedir de novo, ` +
  `confira na página de registros do Google AI Studio (${LOGS_DO_AI_STUDIO}).`;

async function callInteraction(body, { timeoutMs = 15 * 60 * 1000, fetchImpl = global.fetch, signal } = {}) {
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Configure a API key primeiro: gemini-code config set-key SUA_CHAVE');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');
  if (signal && signal.aborted) throw new Error('Parado antes de pedir o vídeo ao Google; nada foi cobrado.');

  // v0.94.0: o "Parar" do site e o Ctrl+C cortam a espera (o signal de quem chama), além do prazo. v0.95.0: a
  // revisão da API no cabeçalho e a resposta lida com limite (o vídeo pode vir dentro do JSON)
  const controle = new AbortController();
  let response;
  let lido;
  try {
    response = await fetchImpl(`${API_BASE}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Revision': REVISAO_DA_API,
        'x-goog-api-key': cfg.apiKey
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: sinalDoPedido(timeoutMs, controle, signal)
    });
    lido = await lerJson(response, { limite: MAX_INTERACAO_BYTES, controle, prazoSemDadosMs: PRAZO_SEM_DADOS_MS });
  } catch (error) {
    if (signal && signal.aborted) {
      throw new Error(`Parado por você. ${TALVEZ_COBRADO}`, { cause: error });
    }
    if (error?.semDados) {
      throw new Error(`O Google respondeu, mas a resposta parou no meio (${Math.round(PRAZO_SEM_DADOS_MS / 1000)} s sem chegar nada). ${TALVEZ_COBRADO}`, { cause: error });
    }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error(`A geração/edição de vídeo passou de ${Math.round(timeoutMs / 60000)} minutos e a espera parou. ${TALVEZ_COBRADO}`, { cause: error });
    }
    if (conexaoEsgotada(error)) {
      throw new Error(`O Google demorou demais para responder e a conexão caiu antes de o vídeo chegar. ${TALVEZ_COBRADO} ` +
        'Para não acontecer de novo, peça menos segundos ou 720p.', { cause: error });
    }
    if (response) {
      // os cabeçalhos chegaram (o Google já tinha respondido) e a conexão caiu no meio da resposta
      throw new Error(`O Google respondeu, mas a conexão caiu no meio da resposta (${mascararSegredos(textoDoErro(error))}). ${TALVEZ_COBRADO}`, { cause: error });
    }
    throw new Error('Não foi possível conectar à API de vídeo: ' + mascararSegredos(textoDoErro(error)), { cause: error });
  }

  if (lido.grande) {
    throw new Error(`A resposta do vídeo passou de ${Math.round(MAX_INTERACAO_BYTES / 1048576)} MB e foi cortada; nada foi gravado. ${TALVEZ_COBRADO}`);
  }
  const data = lido.dados;
  if (data === undefined) throw new Error('A API de vídeo devolveu uma resposta que não é JSON.');

  if (!response.ok) throw erroHttpDoVideo(response.status, data, typeof body?.model === 'string' ? body.model : DEFAULT_VIDEO_MODEL);

  if (data?.status && !['completed', 'succeeded'].includes(String(data.status).toLowerCase())) {
    throw new Error('A interação terminou com status ' + String(data.status).replace(/[^A-Za-z0-9_ -]/g, '').slice(0, 40) + '; o vídeo não foi gravado.');
  }
  return data;
}

/** O erro de uma resposta HTTP de vídeo pelo leitor único dos erros do Gemini (o "limit: 0" é o plano grátis). */
function erroHttpDoVideo(status, data, modelo) {
  const detail = data?.error?.message || data?.message || 'sem detalhe fornecido';
  const GE = require('../site/publico/gemini-erros-nucleo');
  const lido = GE.lerErro({ status, corpo: data });
  const disponivel = `Confira se o modelo ${modelo} está disponível para sua chave e região.`;
  const explicacao = lido.tipo === 'sem-cota'
    ? `O vídeo com IA (${modelo}) só funciona no plano pago do Gemini, com o faturamento ativo no projeto da chave.`
    : lido.tipo === 'outro' ? disponivel : `${GE.textoParaPessoa(lido, { comOriginal: false })} ${disponivel}`;
  // a frase do Google sem chave, sem IP, sem controles nem bidi, numa linha (a regra do leitor único)
  const erro = new Error(
    `A API Gemini respondeu HTTP ${status}. ` +
    `${mascararSegredos(GE.limpar(GE.semChaves(typeof detail === 'string' ? detail : 'sem detalhe fornecido'), 600))} ` +
    explicacao
  );
  erro.status = status;
  erro.motivoGoogle = lido.tipo;
  return erro;
}

/**
 * v0.95.0: o pedido de vídeo guardado no Google (GET /interactions/ID), com a chave só no cabeçalho. Ler não é
 * cobrado. Devolve o JSON; o vídeo vem dentro dele (base64) ou num arquivo que ele aponta.
 */
async function lerInteracao(id, { signal, fetchImpl = global.fetch } = {}) {
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Configure a API key primeiro: gemini-code config set-key SUA_CHAVE');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');
  if (typeof id !== 'string' || !ID_DA_INTERACAO.test(id)) throw new Error('Número de pedido de vídeo inválido (começa com v1_).');
  if (signal && signal.aborted) throw new Error('Parado por você.');
  const controle = new AbortController();
  let resposta;
  let lido;
  try {
    resposta = await fetchImpl(`${API_BASE}/interactions/${encodeURIComponent(id)}`, {
      headers: { 'Api-Revision': REVISAO_DA_API, 'x-goog-api-key': cfg.apiKey },
      redirect: 'error',
      signal: sinalDoPedido(PRAZO_DOWNLOAD_MS, controle, signal)
    });
    lido = await lerJson(resposta, { limite: MAX_INTERACAO_BYTES, controle, prazoSemDadosMs: PRAZO_SEM_DADOS_MS });
  } catch (error) {
    if (signal && signal.aborted) throw new Error('Parado por você.', { cause: error });
    throw new Error('Não foi possível consultar o pedido do vídeo no Google: ' + mascararSegredos(textoDoErro(error)), { cause: error });
  }
  if (lido.grande) throw new Error(`O pedido do vídeo passou de ${Math.round(MAX_INTERACAO_BYTES / 1048576)} MB e foi cortado.`);
  if (resposta.status === 404) {
    throw new Error('O Google não achou esse pedido de vídeo: confira o número (começa com v1_). O pedido fica guardado por um tempo e depois some.');
  }
  if (!resposta.ok) throw erroHttpDoVideo(resposta.status, lido.dados, DEFAULT_VIDEO_MODEL);
  if (!lido.dados || typeof lido.dados !== 'object' || Array.isArray(lido.dados)) {
    throw new Error('A API de vídeo devolveu uma resposta que não é JSON.');
  }
  return lido.dados;
}

async function uploadVideoFile(filePath, { fetchImpl = global.fetch, timeoutMs = 3 * 60 * 1000 } = {}) {
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Configure a API key primeiro: gemini-code config set-key SUA_CHAVE');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');

  const absolute = path.resolve(filePath);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new Error('Arquivo de vídeo não encontrado: ' + filePath);
  }
  const stat = fs.statSync(absolute);
  if (stat.size <= 0) throw new Error('O arquivo de vídeo está vazio.');
  if (stat.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new Error('O vídeo excede 90 MiB. Reduza o arquivo antes de enviar para a API.');
  }

  const extension = path.extname(absolute).toLowerCase();
  const mimeType = VIDEO_MIME_TYPES[extension];
  if (!mimeType) {
    throw new Error('Formato de vídeo não suportado. Use MP4, MOV, WebM, MPEG, 3GP, FLV ou WMV.');
  }
  const bytes = fs.readFileSync(absolute);
  if (mimeType === 'video/mp4' && bytes.toString('ascii', 4, 8) !== 'ftyp') {
    throw new Error('O arquivo não parece ser um MP4 válido.');
  }

  const start = await fetchImpl(`${API_BASE.replace('/v1beta', '')}/upload/v1beta/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': cfg.apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.length),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ file: { display_name: path.basename(absolute) } }),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!start.ok) {
    const errorData = await start.json().catch(() => ({}));
    throw new Error(`Falha ao iniciar upload de vídeo (HTTP ${start.status}): ${mascararSegredos(errorData?.error?.message || 'sem detalhes')}`);
  }

  const uploadUrlHeader = start.headers?.get?.('x-goog-upload-url');
  if (!uploadUrlHeader) throw new Error('A API não devolveu a URL da sessão de upload.');
  let uploadUrl;
  try { uploadUrl = new URL(uploadUrlHeader); } catch { throw new Error('A URL de upload devolvida pela API é inválida.'); }
  if (uploadUrl.protocol !== 'https:' || uploadUrl.hostname !== 'generativelanguage.googleapis.com'
    || uploadUrl.port || uploadUrl.username || uploadUrl.password
    || !uploadUrl.pathname.startsWith('/upload/') || uploadUrl.hash) {
    throw new Error('A API devolveu um destino de upload fora do domínio oficial; envio bloqueado.');
  }

  const finalized = await fetchImpl(uploadUrl.toString(), {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
      'Content-Type': mimeType
    },
    body: bytes,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs)
  });
  let uploadData;
  try { uploadData = await finalized.json(); } catch { throw new Error('A API não confirmou o upload do vídeo em JSON.'); }
  if (!finalized.ok) {
    throw new Error(`Falha ao enviar vídeo (HTTP ${finalized.status}): ${mascararSegredos(uploadData?.error?.message || 'sem detalhes')}`);
  }

  let file = uploadData.file || uploadData;
  if (!file?.uri || typeof file.uri !== 'string') throw new Error('A API não devolveu um URI de arquivo depois do upload.');
  let fileUri;
  try { fileUri = new URL(file.uri); } catch { throw new Error('A API devolveu um URI de vídeo inválido.'); }
  if (fileUri.protocol !== 'https:' || fileUri.hostname !== 'generativelanguage.googleapis.com'
    || fileUri.port || fileUri.username || fileUri.password
    || !/^\/v1beta\/files\/[A-Za-z0-9_-]+$/.test(fileUri.pathname) || fileUri.hash) {
    throw new Error('O URI do vídeo não pertence ao serviço oficial do Gemini; uso bloqueado.');
  }

  if (file.state !== 'ACTIVE') {
    if (typeof file.name !== 'string' || !/^files\/[A-Za-z0-9_-]+$/.test(file.name)) {
      throw new Error('A API ainda está processando o vídeo, mas não devolveu um nome de arquivo válido para consultar o estado.');
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const stateResponse = await fetchImpl(`${API_BASE}/${file.name}`, {
        headers: { 'x-goog-api-key': cfg.apiKey },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      });
      const stateData = await stateResponse.json().catch(() => ({}));
      if (!stateResponse.ok) {
        throw new Error(`Falha ao consultar processamento do vídeo (HTTP ${stateResponse.status}).`);
      }
      file = stateData.file || stateData;
      if (file.state === 'ACTIVE') break;
      if (file.state === 'FAILED') throw new Error('O Google falhou ao processar o vídeo enviado.');
    }
  }
  if (file.state !== 'ACTIVE') throw new Error('O vídeo enviado não ficou pronto dentro do tempo limite.');
  return { uri: file.uri, mimeType, name: file.name || null };
}

/**
 * Grava o MP4 num arquivo NOVO. v0.94.0: o rename trocava o vídeo anterior de mesmo nome (o segundo "video gerar"
 * apagava o primeiro video.mp4). Agora: temporário com "wx", publicado com link (falha se o nome já existe; então
 * "-2", "-3"...) ou, onde não há link (o armazenamento do Android), uma cópia com COPYFILE_EXCL; nunca numa área
 * protegida.
 */
function salvarBytesVideo(bytes, outDir, fileName = 'video.mp4') {
  bytes = validarBytesMP4(bytes);
  const safeName = path.basename(fileName);
  if (!safeName.toLowerCase().endsWith('.mp4')) throw new Error('O arquivo de saída deve usar a extensão .mp4.');
  const { isProtected, isSecret } = require('./protectedPaths');
  const pasta = path.resolve(outDir);
  if (isProtected(pasta) || isSecret(pasta) || isProtected(path.join(pasta, safeName))) {
    throw new Error('Essa pasta é protegida do gemini-code; escolha outro lugar para o vídeo.');
  }
  fs.mkdirSync(pasta, { recursive: true });
  const raiz = safeName.slice(0, -4);
  const tempPath = path.join(pasta, `.${safeName}.${process.pid}.${require('node:crypto').randomBytes(8).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tempPath, bytes, { flag: 'wx' });
    for (let i = 1; i <= 1000; i++) {
      const outPath = path.join(pasta, i === 1 ? safeName : `${raiz}-${i}.mp4`);
      try {
        try {
          fs.linkSync(tempPath, outPath);
        } catch (e) {
          if (!['EXDEV', 'EPERM', 'ENOTSUP', 'ENOSYS', 'EOPNOTSUPP'].includes(e.code)) throw e;
          fs.copyFileSync(tempPath, outPath, fs.constants.COPYFILE_EXCL);
        }
        return outPath;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
    }
    throw new Error('há vídeos demais com esse nome nessa pasta.');
  } catch (error) {
    throw new Error('Não foi possível salvar o MP4: ' + error.message, { cause: error });
  } finally {
    try { fs.rmSync(tempPath, { force: true }); } catch { /* limpeza best-effort */ }
  }
}

function salvarVideo(data, outDir, fileName = 'video.mp4') {
  return salvarBytesVideo(validarRespostaMP4(data), outDir, fileName);
}

const erroParado = (cause) => Object.assign(new Error('Parado por você antes de o vídeo terminar de baixar.', cause ? { cause } : undefined), { parado: true });

/** Espera o arquivo do vídeo ficar pronto (ACTIVE). Consultar não custa nada: uma falha de rede consulta de novo. */
async function esperarArquivoPronto(fileName, { chave, fetchImpl, signal, prazoMs, esperaMs }) {
  const limite = Date.now() + prazoMs;
  for (;;) {
    if (signal && signal.aborted) throw erroParado();
    const controle = new AbortController();
    let resposta;
    let lido;
    try {
      resposta = await fetchImpl(`${API_BASE}/${fileName}`, {
        headers: chave,
        redirect: 'error',
        signal: sinalDoPedido(PRAZO_CONSULTA_MS, controle, signal)
      });
      lido = await lerJson(resposta, { limite: 1024 * 1024, controle });
    } catch (error) {
      if (signal && signal.aborted) throw erroParado(error);
      if (Date.now() >= limite) {
        throw new Error('Não foi possível consultar o processamento do vídeo: ' + mascararSegredos(textoDoErro(error)), { cause: error });
      }
      try { await esperar(esperaMs, signal); } catch (e) { throw erroParado(e); }
      continue;
    }
    if (resposta.ok) {
      const dados = lido.dados && typeof lido.dados === 'object' ? lido.dados : {};
      const file = dados.file && typeof dados.file === 'object' ? dados.file : dados;
      if (file.name && file.name !== fileName) throw new Error('A API devolveu um identificador de arquivo diferente do solicitado.');
      const estado = (typeof file.state === 'string' ? file.state : '').toUpperCase().replace(/^STATE_/, '');
      if (estado === 'ACTIVE' || !estado) return; // sem estado: o download diz se dá
      if (estado === 'FAILED') throw new Error('O Google falhou ao processar o vídeo gerado.');
    } else if (resposta.status !== 429 && resposta.status < 500) {
      return; // 4xx: o arquivo não se consulta assim; o download diz se dá
    }
    if (Date.now() >= limite) throw new Error(`O vídeo gerado não ficou pronto em ${Math.round(prazoMs / 60000)} minutos.`);
    try { await esperar(esperaMs, signal); } catch (e) { throw erroParado(e); }
  }
}

/**
 * Um download (com os redirecionamentos do Google): a chave só vai para o host oficial; um redirecionamento só para
 * https em hosts do Google, no máximo MAX_REDIRECIONAMENTOS, e sem a chave quando sai do host oficial.
 */
async function baixarUmaVez(url, { chave, fetchImpl, signal, prazoSemDadosMs }) {
  const controle = new AbortController();
  const sinal = sinalDoPedido(PRAZO_DOWNLOAD_MS, controle, signal);
  let comChave = true;
  for (let saltos = 0; ; saltos++) {
    let resposta;
    try {
      resposta = await fetchImpl(url, { headers: comChave ? chave : {}, redirect: 'manual', signal: sinal });
    } catch (error) {
      if (signal && signal.aborted) throw erroParado(error);
      throw Object.assign(new Error('Não foi possível baixar o vídeo gerado: ' + mascararSegredos(textoDoErro(error)), { cause: error }), { repetir: true });
    }
    if ([301, 302, 303, 307, 308].includes(resposta.status)) {
      const location = resposta.headers && typeof resposta.headers.get === 'function' ? resposta.headers.get('location') : null;
      try { if (resposta.body && typeof resposta.body.cancel === 'function') await resposta.body.cancel(); } catch { /* já fechou */ }
      const destino = destinoDoGoogle(location, url);
      if (!destino || saltos >= MAX_REDIRECIONAMENTOS) {
        throw new Error('O Google mandou baixar o vídeo de um endereço que não é dele (ou redirecionou demais); download bloqueado.');
      }
      comChave = comChave && destino.hostname === HOST_DA_API;
      url = destino.toString();
      continue;
    }
    if (!resposta.ok) {
      throw Object.assign(new Error(`Falha ao baixar o vídeo gerado (HTTP ${resposta.status}).`), { repetir: resposta.status === 429 || resposta.status >= 500 });
    }
    let bytes;
    try {
      bytes = await lerCorpo(resposta, { limite: MAX_VIDEO_OUTPUT_BYTES, controle, prazoSemDadosMs });
    } catch (error) {
      if (signal && signal.aborted) throw erroParado(error);
      const como = error && error.semDados ? error.message : `a conexão caiu (${mascararSegredos(textoDoErro(error))})`;
      throw Object.assign(new Error(`O download do vídeo não terminou: ${como}.`, { cause: error }), { repetir: true });
    }
    if (!bytes) throw new Error(`O vídeo passou de ${MAX_VIDEO_OUTPUT_BYTES / 1048576} MiB; nada foi gravado.`);
    return validarBytesMP4(bytes);
  }
}

/**
 * A entrega por URI evita respostas JSON enormes para vídeos grandes. v0.95.0: aceita o endereço como a
 * documentação devolve (`.../files/ID:download?alt=media`); o "Parar" corta a espera e o download; o download não
 * tem mais prazo total de 3 minutos (só para quando fica parado, sem chegar nada, ou passa de uma hora) e é lido com
 * limite de tamanho; numa falha de rede, baixa de novo (baixar não é cobrado).
 */
async function baixarVideoPorUri(uri, {
  fetchImpl = global.fetch,
  signal,
  prazoProcessamentoMs = PRAZO_PROCESSAMENTO_MS,
  prazoSemDadosMs = PRAZO_SEM_DADOS_MS,
  esperaMs = 2000
} = {}) {
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Configure a API key primeiro: gemini-code config set-key SUA_CHAVE');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');
  const fileName = arquivoDoVideo(uri);
  if (!fileName) {
    throw Object.assign(new Error('O URI do vídeo não pertence ao serviço oficial do Gemini; download bloqueado.'), { foraDoOficial: true });
  }
  const chave = { 'x-goog-api-key': cfg.apiKey };
  await esperarArquivoPronto(fileName, { chave, fetchImpl, signal, prazoMs: prazoProcessamentoMs, esperaMs });
  for (let tentativa = 1; ; tentativa++) {
    if (signal && signal.aborted) throw erroParado();
    try {
      return await baixarUmaVez(`${API_BASE}/${fileName}:download?alt=media`, { chave, fetchImpl, signal, prazoSemDadosMs });
    } catch (error) {
      if (!error || !error.repetir || tentativa >= MAX_TENTATIVAS_DOWNLOAD) throw error;
      try { await esperar(esperaMs * tentativa, signal); } catch (e) { throw erroParado(e); }
    }
  }
}

/**
 * O vídeo da resposta gravado num arquivo NOVO. v0.95.0: se o download pelo URI falhar, a segunda via é o próprio
 * pedido guardado no Google (GET /interactions/ID), que traz o vídeo dentro do JSON: nada é gerado de novo.
 */
async function salvarSaidaVideo(video, outDir, fileName = 'video.mp4', { signal, fetchImpl = global.fetch, interactionId = null, ...tempos } = {}) {
  if (typeof video === 'string') return salvarVideo(video, outDir, fileName);
  if (!video || typeof video.uri !== 'string') throw new Error('A API não devolveu dados nem URI de vídeo válidos.');
  let bytes;
  try {
    bytes = await baixarVideoPorUri(video.uri, { signal, fetchImpl, ...tempos });
  } catch (erro) {
    // um endereço fora do serviço oficial nunca é baixado (nem buscado de outro jeito); o "Parar" para tudo
    if (erro.foraDoOficial || erro.parado || (signal && signal.aborted) || typeof interactionId !== 'string' || !ID_DA_INTERACAO.test(interactionId)) throw erro;
    let outro = null;
    try { outro = extrairVideoDaInteracao(await lerInteracao(interactionId, { signal, fetchImpl })); } catch { /* fica o primeiro erro */ }
    if (typeof outro !== 'string') throw erro;
    bytes = validarRespostaMP4(outro);
  }
  return salvarBytesVideo(bytes, outDir, fileName);
}

/**
 * v0.95.0: um vídeo feito (e cobrado) que não chegou ao arquivo: a mensagem diz o número do pedido e como baixar sem
 * pagar de novo.
 */
function comoRecuperar(erro, id) {
  if (erro && erro.foraDoOficial) return erro;
  const msg = textoDoErro(erro).replace(/\s+$/, '');
  const como = typeof id === 'string' && ID_DA_INTERACAO.test(id)
    ? ` O vídeo já foi feito (e cobrado) e o pedido fica guardado no Google por um tempo: para baixar sem pagar de novo, use "gemini-code video recuperar ${id}" (ou peça para recuperar o vídeo ${id}).`
    : ` O vídeo pode ter sido feito (e cobrado): antes de pedir de novo, confira na página de registros do Google AI Studio (${LOGS_DO_AI_STUDIO}).`;
  const novo = new Error(msg + como, { cause: erro });
  if (typeof id === 'string' && ID_DA_INTERACAO.test(id)) novo.interactionId = id;
  return novo;
}

const idDaResposta = (data) => (data && typeof data.id === 'string' && ID_DA_INTERACAO.test(data.id) ? data.id : null);

/**
 * Vídeo com IA (Omni). v0.94.0: `segundos` (3 a 15; o Google faz 10 sem ele) vai em response_format.duration e vale
 * mais que uma duração escrita no prompt; `signal` corta a espera ("Parar", Ctrl+C). v0.95.0: o `signal` corta também
 * o download, e uma falha depois de o vídeo ficar pronto diz como recuperá-lo.
 */
async function makeVideo(prompt, outDir, {
  model = DEFAULT_VIDEO_MODEL,
  resolution = '720p',
  aspectRatio = '16:9',
  segundos,
  timeoutMs,
  signal
} = {}) {
  prompt = validarTexto(prompt);
  model = validarModelo(model);
  validarFormatoVideo(resolution, aspectRatio);
  const plano = require('../modelosDeMidia').planoDoVideo({ resolucao: resolution, segundos });
  const formato = { type: 'video', delivery: 'uri', resolution, aspect_ratio: aspectRatio };
  if (segundos !== undefined && segundos !== null && segundos !== '') formato.duration = `${plano.segundos}s`;

  const opcoes = { ...(timeoutMs ? { timeoutMs } : {}), ...(signal ? { signal } : {}) };
  const data = await callInteraction({ model, input: prompt, response_format: formato }, opcoes);
  const id = idDaResposta(data);
  const video = extrairVideoDaInteracao(data);
  if (!video) {
    throw new Error('A interação terminou sem um vídeo incorporado. Verifique o acesso ao modelo e a resposta da API.');
  }
  let outPath;
  try {
    outPath = await salvarSaidaVideo(video, outDir, 'video.mp4', { signal, interactionId: id });
  } catch (erro) {
    throw comoRecuperar(erro, id);
  }
  return {
    outPath,
    model,
    interactionId: data.id || null,
    resolution,
    aspectRatio,
    segundos: plano.segundos,
    preco: plano.preco
  };
}

/**
 * v0.95.0: baixa de novo um vídeo que o Google já fez (e cobrou), pelo número do pedido ("v1_..."), sem gerar nada:
 * lê o pedido guardado, pega o vídeo de dentro dele ou do arquivo que ele aponta e grava um arquivo NOVO
 * (video-recuperado.mp4, -2, -3...). Ler e baixar não são cobrados.
 */
async function recuperarVideo(interactionId, outDir, { signal, fetchImpl = global.fetch, fileName = 'video-recuperado.mp4', ...tempos } = {}) {
  const id = typeof interactionId === 'string' ? interactionId.trim() : '';
  if (!ID_DA_INTERACAO.test(id)) {
    throw new Error('Diga o número do pedido do vídeo (começa com v1_): é o que a mensagem de erro do vídeo mostrou.');
  }
  const dados = await lerInteracao(id, { signal, fetchImpl });
  const status = typeof dados.status === 'string' ? dados.status.toLowerCase().replace(/[^a-z_]/g, '').slice(0, 30) : '';
  if (['in_progress', 'queued', 'pending', 'processing', 'running', 'requires_action'].includes(status)) {
    throw new Error('O Google ainda está fazendo esse vídeo: tente de novo daqui a alguns minutos.');
  }
  if (status && !['completed', 'succeeded'].includes(status)) {
    throw new Error(`O Google não terminou esse vídeo (status "${status}"): não há o que baixar.`);
  }
  const video = extrairVideoDaInteracao(dados);
  if (!video) throw new Error('Esse pedido não tem um vídeo (não é um pedido de vídeo, ou o Google já apagou o arquivo).');
  const bytes = typeof video === 'string' ? validarRespostaMP4(video) : await baixarVideoPorUri(video.uri, { signal, fetchImpl, ...tempos });
  const modelo = typeof dados.model === 'string' && /^[A-Za-z0-9._/-]{1,120}$/.test(dados.model) ? dados.model.replace(/^models\//, '') : null;
  return { outPath: salvarBytesVideo(bytes, outDir, fileName), interactionId: id, model: modelo };
}

async function editGeneratedVideo(interactionId, prompt, outDir, {
  model = DEFAULT_VIDEO_MODEL,
  resolution = '720p',
  aspectRatio = '16:9',
  timeoutMs,
  signal
} = {}) {
  if (typeof interactionId !== 'string' || !ID_DA_INTERACAO.test(interactionId)) {
    throw new Error('ID da interação de vídeo inválido.');
  }
  prompt = validarTexto(prompt, 'instrução de edição');
  model = validarModelo(model);
  validarFormatoVideo(resolution, aspectRatio);
  const data = await callInteraction({
    model,
    previous_interaction_id: interactionId,
    generation_config: { video_config: { task: 'edit' } },
    input: prompt,
    response_format: { type: 'video', delivery: 'uri', resolution, aspect_ratio: aspectRatio }
  }, { ...(timeoutMs ? { timeoutMs } : {}), ...(signal ? { signal } : {}) });
  const id = idDaResposta(data);
  const video = extrairVideoDaInteracao(data);
  if (!video) throw new Error('A API não devolveu o vídeo editado.');
  let outPath;
  try {
    outPath = await salvarSaidaVideo(video, outDir, 'video-editado.mp4', { signal, interactionId: id });
  } catch (erro) {
    throw comoRecuperar(erro, id);
  }
  return { outPath, model, interactionId: data.id || null };
}

async function editVideoFile(inputPath, prompt, outDir, {
  model = DEFAULT_VIDEO_MODEL,
  resolution = '720p',
  aspectRatio = '16:9',
  timeoutMs,
  signal
} = {}) {
  prompt = validarTexto(prompt, 'instrução de edição');
  model = validarModelo(model);
  validarFormatoVideo(resolution, aspectRatio);
  const file = await uploadVideoFile(inputPath, timeoutMs ? { timeoutMs } : {});
  const data = await callInteraction({
    model,
    input: [
      // v0.94.0: o vídeo enviado é um bloco "video" (a referência da Interactions API e o exemplo do Omni); ia como
      // "document", o bloco dos PDFs
      { type: 'video', uri: file.uri },
      { type: 'text', text: prompt }
    ],
    generation_config: { video_config: { task: 'edit' } },
    response_format: { type: 'video', delivery: 'uri', resolution, aspect_ratio: aspectRatio }
  }, { ...(timeoutMs ? { timeoutMs } : {}), ...(signal ? { signal } : {}) });
  const id = idDaResposta(data);
  const video = extrairVideoDaInteracao(data);
  if (!video) throw new Error('A API não devolveu o vídeo editado.');
  let outPath;
  try {
    // v0.94.0: a resposta pedida é por URI (delivery "uri"); salvarVideo só sabia ler o vídeo dentro do JSON
    outPath = await salvarSaidaVideo(video, outDir, 'video-editado.mp4', { signal, interactionId: id });
  } catch (erro) {
    throw comoRecuperar(erro, id);
  }
  return { outPath, model, interactionId: data.id || null, uploadedFileName: file.name };
}

function localizarExecutavel(name) {
  const isWindows = process.platform === 'win32';
  const pathValue = process.env.PATH || process.env.Path || '';
  const extensions = isWindows ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  const candidates = path.isAbsolute(name)
    ? [name]
    : pathValue.split(path.delimiter).filter(Boolean).flatMap((dir) =>
        extensions.map((extension) => path.join(dir, isWindows && !path.extname(name) ? name + extension : name))
      );
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) {
        if (!isWindows) fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch { /* tenta o próximo PATH */ }
  }
  return null;
}

// Disponibilidade real dos dois binários usados para transcodificação e inspeção.
function ffmpegAvailable() {
  return Boolean(localizarExecutavel('ffmpeg') && localizarExecutavel('ffprobe'));
}

function executarBinario(bin, args, { timeoutMs = 10 * 60 * 1000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  const executable = localizarExecutavel(bin);
  if (!executable) throw new Error(`${bin} não encontrado. Instale o FFmpeg para editar vídeos localmente.`);
  const result = spawnSync(executable, args, {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer,
    windowsHide: true,
    shell: false
  });
  // v0.84.0: um binário que nem abre (biblioteca faltando depois de um "pkg upgrade" pela metade) ganha a dica
  const dica = (texto) => require('../bibliotecaQuebrada').dicaDeBiblioteca(String(texto || ''), { programa: 'o ' + bin });
  if (result.error) throw new Error(`${bin}: ${result.error.message}${dica(result.error.message)}`);
  if (result.status !== 0) {
    throw new Error(`${bin} falhou (código ${result.status ?? 'desconhecido'}): ${mascararSegredos(result.stderr || result.stdout || 'sem detalhes')}${dica(result.stderr)}`);
  }
  return result;
}

function probeVideo(filePath) {
  const absolute = path.resolve(filePath);
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    throw new Error('Arquivo de vídeo não encontrado: ' + filePath);
  }
  const result = executarBinario('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration,size,format_name:stream=codec_type,codec_name,width,height,r_frame_rate',
    '-of', 'json',
    '-protocol_whitelist', 'file',
    'file:' + absolute
  ], { timeoutMs: 30000, maxBuffer: 2 * 1024 * 1024 });
  let data;
  try { data = JSON.parse(result.stdout); } catch { throw new Error('ffprobe devolveu metadados inválidos.'); }
  const video = (data.streams || []).find((stream) => stream.codec_type === 'video');
  if (!video) throw new Error('O arquivo não contém uma trilha de vídeo reconhecível.');
  return {
    durationSeconds: Number(data.format?.duration || 0),
    sizeBytes: Number(data.format?.size || fs.statSync(absolute).size),
    format: data.format?.format_name || 'desconhecido',
    videoCodec: video.codec_name || 'desconhecido',
    width: Number(video.width || 0),
    height: Number(video.height || 0),
    frameRate: video.r_frame_rate || 'desconhecido'
  };
}

function validarEdicao(inputPath, outputPath, options, { requireTransform = true } = {}) {
  const { isSecret } = require('./protectedPaths');
  // v0.92.0: sem o vídeo ou a saída, a frase diz o que falta (era o erro cru do Node: 'The "paths[0]" argument must be
  // of type string. Received undefined')
  if (typeof inputPath !== 'string' || !inputPath.trim()) throw new Error('Diga o vídeo de entrada (ex.: entrada.mp4).');
  if (typeof outputPath !== 'string' || !outputPath.trim()) throw new Error('Diga o arquivo de saída, terminado em .mp4 (ex.: saida.mp4).');
  const input = path.resolve(inputPath);
  let output = path.resolve(outputPath);
  if (isSecret(input)) throw new Error('Esse arquivo é protegido do gemini-code.');
  if (!fs.existsSync(input) || !fs.statSync(input).isFile()) throw new Error('Arquivo de vídeo não encontrado: ' + inputPath);
  const inputInfo = fs.statSync(input);
  if (input === output) throw new Error('O arquivo de saída deve ser diferente do original para preservar o vídeo de origem.');
  // Comparar a identidade do arquivo também bloqueia hardlinks e symlinks que apontem
  // para o original; comparar apenas os caminhos permitiria sobrescrever a fonte.
  if (fs.existsSync(output)) {
    const outputInfo = fs.statSync(output);
    if (inputInfo.dev === outputInfo.dev && inputInfo.ino === outputInfo.ino) {
      throw new Error('O arquivo de saída deve ser diferente do original para preservar o vídeo de origem.');
    }
  }
  if (path.extname(output).toLowerCase() !== '.mp4') throw new Error('A saída local deve usar a extensão .mp4.');
  // v0.84.0: nunca sobrescreve (um nome novo, "-2", se já existe) nem grava numa área protegida
  output = require('../video').destinoVideo({ saida: output, base: input, sufixo: '' });
  const start = options.start === undefined ? null : Number(options.start);
  const duration = options.duration === undefined ? null : Number(options.duration);
  const width = options.width === undefined ? null : Number(options.width);
  const height = options.height === undefined ? null : Number(options.height);
  if (start !== null && (!Number.isFinite(start) || start < 0 || start > 3600)) throw new Error('O início deve ficar entre 0 e 3600 segundos.');
  if (duration !== null && (!Number.isFinite(duration) || duration <= 0 || duration > 3600)) throw new Error('A duração deve ficar entre 0 e 3600 segundos.');
  for (const [label, value, max] of [['largura', width, 3840], ['altura', height, 2160]]) {
    if (value !== null && (!Number.isInteger(value) || value < 64 || value > max || value % 2 !== 0)) {
      throw new Error(`A ${label} deve ser um número par entre 64 e ${max}.`);
    }
  }
  if (requireTransform && width === null && height === null && start === null && duration === null) {
    throw new Error('Informe pelo menos uma edição: início, duração, largura ou altura.');
  }
  return { input, output, start, duration, width, height };
}

function editVideoLocal(inputPath, outputPath, options = {}) {
  const edit = validarEdicao(inputPath, outputPath, options);
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n'];
  if (edit.start !== null) args.push('-ss', String(edit.start));
  args.push('-protocol_whitelist', 'file', '-i', 'file:' + edit.input);
  if (edit.duration !== null) args.push('-t', String(edit.duration));
  if (edit.width !== null && edit.height !== null) {
    const w = String(edit.width);
    const h = String(edit.height);
    args.push('-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`);
  } else if (edit.width !== null) {
    args.push('-vf', `scale=${edit.width}:-2`);
  } else if (edit.height !== null) {
    args.push('-vf', `scale=-2:${edit.height}`);
  }
  args.push(
    '-map', '0:v:0',
    '-map', '0:a?',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-movflags', '+faststart',
    'file:' + edit.output
  );
  fs.mkdirSync(path.dirname(edit.output), { recursive: true });
  try {
    executarBinario('ffmpeg', args);
    if (!fs.existsSync(edit.output) || fs.statSync(edit.output).size < 16) throw new Error('FFmpeg não produziu um MP4 válido.');
    probeVideo(edit.output);
  } catch (error) {
    try { fs.rmSync(edit.output, { force: true }); } catch { /* limpeza best-effort */ }
    throw error;
  }
  return { outPath: edit.output, metadata: probeVideo(edit.output) };
}

function makeHologramVideo(inputPath, outputPath) {
  const edit = validarEdicao(inputPath, outputPath, {}, { requireTransform: false });
  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
    '-protocol_whitelist', 'file', '-i', 'file:' + edit.input,
    '-map', '0:v:0',
    '-map', '0:a?',
    '-vf', FILTER_HOLOGRAM,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '21',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    'file:' + edit.output
  ];
  fs.mkdirSync(path.dirname(edit.output), { recursive: true });
  try {
    executarBinario('ffmpeg', args);
    if (!fs.existsSync(edit.output) || fs.statSync(edit.output).size < 16) throw new Error('FFmpeg não produziu um MP4 válido.');
    return { outPath: edit.output, metadata: probeVideo(edit.output), effect: 'hologram-style-2d' };
  } catch (error) {
    try { fs.rmSync(edit.output, { force: true }); } catch { /* limpeza best-effort */ }
    throw error;
  }
}

/**
 * O vídeo para a pirâmide refletiva de 4 lados. v0.84.0: usa o src/holograma.js, o mesmo do "gemini-code
 * holograma": as quatro vistas em cruz em volta do centro (norte, sul, leste e oeste), cada uma virada para a sua
 * face, como o teste do holograma confere com um observador simulado. A grade 2x2 do ramo punha cada cópia num
 * canto, embaixo de duas faces ao mesmo tempo.
 */
async function makePyramidHologramVideo(inputPath, outputPath) {
  const edit = validarEdicao(inputPath, outputPath, {}, { requireTransform: false });
  const r = await require('../holograma').criar(edit.input, {}, { saida: edit.output });
  return { outPath: r.arquivo, metadata: probeVideo(r.arquivo), effect: 'pyramid-reflection-4-view', lado: r.lado, vista: r.vista };
}

/**
 * v0.85.0: "gemini-code media music": a música é feita no aparelho, sem IA e sem crédito. A descrição vira estilo,
 * tom, escala, andamento e tamanho (src/site/publico/descricao-nucleo.js) para o compositor do estúdio, e a música sai como
 * .musica.json, .mid e .wav novos na pasta escolhida. Era um aviso de "ainda não implementado" (a Lyria do Google
 * toca em tempo real por outro protocolo e não devolve um arquivo).
 */
async function makeMusic(prompt, outDir = './saida-media') {
  const N = require('../site/publico/musica-nucleo');
  const D = require('../site/publico/descricao-nucleo');
  const arquivos = require('../musica/arquivos');
  const { opcoes, avisos } = D.entenderMusica(prompt, N); // um erro na descrição antes de criar qualquer pasta
  const pasta = arquivos.pastaDeSaida(outDir);
  const m = N.compor(opcoes);
  const r = arquivos.salvar(m, { pasta });
  return { outPath: r.arquivos.find((f) => f.endsWith('.wav')), arquivos: r.arquivos, segundos: r.segundos, entendido: D.textoDoEntendido(m, opcoes.estilo, N, opcoes.instrumento), avisos, local: true };
}

/**
 * v0.85.0: "gemini-code media sound": o efeito sonoro é sintetizado no aparelho (src/site/publico/efeitos-nucleo.js: chuva,
 * trovão, sino, alarme...), sem IA e sem crédito, e sai como um .wav novo na pasta escolhida.
 */
async function makeSound(prompt, outDir = './saida-media', { segundos } = {}) {
  const efeitos = require('../site/publico/efeitos-nucleo');
  const arquivos = require('../musica/arquivos');
  const { avisos } = efeitos.entenderEfeito(prompt, { segundos }); // idem: o erro vem antes da pasta
  const pasta = arquivos.pastaDeSaida(outDir);
  const r = efeitos.wavDoEfeito(prompt, { segundos });
  const outPath = arquivos.salvarEfeito(r, { pasta });
  return { outPath, arquivos: [outPath], segundos: r.segundos, entendido: r.entendido, avisos, local: true };
}

module.exports = {
  API_BASE,
  DEFAULT_VIDEO_MODEL,
  MAX_VIDEO_UPLOAD_BYTES,
  VIDEO_MIME_TYPES,
  validarFormatoVideo,
  uploadVideoFile,
  FILTER_HOLOGRAM,
  makeVideo,
  editGeneratedVideo,
  editVideoFile,
  editVideoLocal,
  makeHologramVideo,
  makePyramidHologramVideo,
  makeMusic,
  makeSound,
  callInteraction,
  conexaoEsgotada,
  extrairVideoDaInteracao,
  validarRespostaMP4,
  // v0.95.0: o endereço do vídeo pronto, o download e o vídeo recuperado pelo número do pedido
  ID_DA_INTERACAO,
  arquivoDoVideo,
  destinoDoGoogle,
  baixarVideoPorUri,
  salvarSaidaVideo,
  lerInteracao,
  recuperarVideo,
  localizarExecutavel,
  ffmpegAvailable,
  executarBinario,
  probeVideo
};
