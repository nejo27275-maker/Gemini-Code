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

function extrairVideoDaInteracao(data) {
  const direto = data?.output_video || data?.outputVideo;
  if (typeof direto?.data === 'string' && direto.data) return direto.data;
  if (typeof direto?.uri === 'string' && direto.uri) return { uri: direto.uri };

  for (const step of Array.isArray(data?.steps) ? data.steps : []) {
    if (step?.type !== 'model_output' && step?.type !== 'output') continue;
    for (const item of Array.isArray(step.content) ? step.content : []) {
      if (item?.type !== 'video') continue;
      if (item.mime_type && item.mime_type !== 'video/mp4') continue;
      if (item.mimeType && item.mimeType !== 'video/mp4') continue;
      if (typeof item.data === 'string' && item.data) return item.data;
      if (typeof item.uri === 'string' && item.uri) return { uri: item.uri };
    }
  }

  // Compatibilidade de leitura com uma resposta antiga do pipeline Veo.
  const legacy = data?.response?.generateVideoResponse?.generatedSamples?.[0]?.video;
  if (legacy?.encodedVideo) return legacy.encodedVideo;
  if (legacy?.uri) return { uri: legacy.uri };
  return null;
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

  // v0.94.0: o "Parar" do site e o Ctrl+C cortam a espera (o signal de quem chama), além do prazo
  const prazo = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetchImpl(`${API_BASE}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cfg.apiKey
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: signal ? AbortSignal.any([prazo, signal]) : prazo
    });
  } catch (error) {
    if (signal && signal.aborted) {
      throw new Error(`Parado por você. ${TALVEZ_COBRADO}`, { cause: error });
    }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new Error(`A geração/edição de vídeo passou de ${Math.round(timeoutMs / 60000)} minutos e a espera parou. ${TALVEZ_COBRADO}`, { cause: error });
    }
    if (conexaoEsgotada(error)) {
      throw new Error(`O Google demorou demais para responder e a conexão caiu antes de o vídeo chegar. ${TALVEZ_COBRADO} ` +
        'Para não acontecer de novo, peça menos segundos ou 720p.', { cause: error });
    }
    throw new Error('Não foi possível conectar à API de vídeo: ' + mascararSegredos(error?.message || 'erro de rede'), { cause: error });
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('A API de vídeo devolveu uma resposta que não é JSON.');
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.message || 'sem detalhe fornecido';
    // v0.94.0: o motivo pelo leitor único dos erros do Gemini (o "limit: 0" é o plano grátis, que não faz vídeo)
    const GE = require('../site/publico/gemini-erros-nucleo');
    const lido = GE.lerErro({ status: response.status, corpo: data });
    const modelo = typeof body?.model === 'string' ? body.model : DEFAULT_VIDEO_MODEL;
    const disponivel = `Confira se o modelo ${modelo} está disponível para sua chave e região.`;
    const explicacao = lido.tipo === 'sem-cota'
      ? `O vídeo com IA (${modelo}) só funciona no plano pago do Gemini, com o faturamento ativo no projeto da chave.`
      : lido.tipo === 'outro' ? disponivel : `${GE.textoParaPessoa(lido, { comOriginal: false })} ${disponivel}`;
    // a frase do Google sem chave, sem IP, sem controles nem bidi, numa linha (a regra do leitor único)
    const erro = new Error(
      `A API Gemini respondeu HTTP ${response.status}. ` +
      `${mascararSegredos(GE.limpar(GE.semChaves(typeof detail === 'string' ? detail : 'sem detalhe fornecido'), 600))} ` +
      explicacao
    );
    erro.status = response.status;
    erro.motivoGoogle = lido.tipo;
    throw erro;
  }

  if (data?.status && !['completed', 'succeeded'].includes(String(data.status).toLowerCase())) {
    throw new Error('A interação terminou com status ' + String(data.status) + '; o vídeo não foi gravado.');
  }
  return data;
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

// A entrega por URI evita respostas JSON enormes para vídeos grandes.
// O ID é extraído de um URI HTTPS oficial; a chave nunca é enviada para URLs da resposta.
async function baixarVideoPorUri(uri, { fetchImpl = global.fetch, timeoutMs = 3 * 60 * 1000 } = {}) {
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Configure a API key primeiro: gemini-code config set-key SUA_CHAVE');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');

  let parsed;
  try { parsed = new URL(uri); } catch { throw new Error('A API devolveu um URI de vídeo inválido.'); }
  const match = parsed.pathname.match(/^\/v1beta\/files\/([A-Za-z0-9_-]+)$/);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'generativelanguage.googleapis.com'
    || parsed.port || parsed.username || parsed.password || parsed.hash || parsed.search || !match) {
    throw new Error('O URI do vídeo não pertence ao serviço oficial do Gemini; download bloqueado.');
  }

  const fileName = `files/${match[1]}`;
  const deadline = Date.now() + timeoutMs;
  let file;
  while (Date.now() < deadline) {
    const remaining = Math.max(1, deadline - Date.now());
    let response;
    try {
      response = await fetchImpl(`${API_BASE}/${fileName}`, {
        headers: { 'x-goog-api-key': cfg.apiKey },
        redirect: 'error',
        signal: AbortSignal.timeout(Math.min(remaining, 30_000))
      });
    } catch (error) {
      throw new Error('Não foi possível consultar o processamento do vídeo: ' + mascararSegredos(error?.message || 'erro de rede'), { cause: error });
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Falha ao consultar o vídeo (HTTP ${response.status}).`);
    file = data.file || data;
    if (file.name && file.name !== fileName) throw new Error('A API devolveu um identificador de arquivo diferente do solicitado.');
    const state = String(file.state || '').toUpperCase().replace(/^STATE_/, '');
    if (state === 'ACTIVE') break;
    if (state === 'FAILED') throw new Error('O Google falhou ao processar o vídeo gerado.');
    await new Promise((resolve) => setTimeout(resolve, Math.min(1500, Math.max(1, deadline - Date.now()))));
  }
  if (String(file?.state || '').toUpperCase().replace(/^STATE_/, '') !== 'ACTIVE') {
    throw new Error('O vídeo gerado não ficou pronto dentro do tempo limite.');
  }

  let download;
  try {
    download = await fetchImpl(`${API_BASE}/${fileName}:download?alt=media`, {
      headers: { 'x-goog-api-key': cfg.apiKey },
      redirect: 'error',
      signal: AbortSignal.timeout(Math.max(1, Math.min(timeoutMs, 3 * 60 * 1000)))
    });
  } catch (error) {
    throw new Error('Não foi possível baixar o vídeo gerado: ' + mascararSegredos(error?.message || 'erro de rede'), { cause: error });
  }
  if (!download.ok) throw new Error(`Falha ao baixar o vídeo gerado (HTTP ${download.status}).`);
  if (typeof download.arrayBuffer !== 'function') throw new Error('A API não devolveu um corpo binário de vídeo válido.');
  return validarBytesMP4(Buffer.from(await download.arrayBuffer()));
}

async function salvarSaidaVideo(video, outDir, fileName = 'video.mp4', options = {}) {
  if (typeof video === 'string') return salvarVideo(video, outDir, fileName);
  if (video && typeof video.uri === 'string') {
    return salvarBytesVideo(await baixarVideoPorUri(video.uri, options), outDir, fileName);
  }
  throw new Error('A API não devolveu dados nem URI de vídeo válidos.');
}

/**
 * Vídeo com IA (Omni). v0.94.0: `segundos` (3 a 15; o Google faz 10 sem ele) vai em response_format.duration e vale
 * mais que uma duração escrita no prompt; `signal` corta a espera ("Parar", Ctrl+C).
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
  const video = extrairVideoDaInteracao(data);
  if (!video) {
    throw new Error('A interação terminou sem um vídeo incorporado. Verifique o acesso ao modelo e a resposta da API.');
  }
  return {
    outPath: await salvarSaidaVideo(video, outDir, 'video.mp4', timeoutMs ? { timeoutMs } : {}),
    model,
    interactionId: data.id || null,
    resolution,
    aspectRatio,
    segundos: plano.segundos,
    preco: plano.preco
  };
}

async function editGeneratedVideo(interactionId, prompt, outDir, {
  model = DEFAULT_VIDEO_MODEL,
  resolution = '720p',
  aspectRatio = '16:9',
  timeoutMs
} = {}) {
  if (typeof interactionId !== 'string' || !/^v1_[A-Za-z0-9_-]{6,200}$/.test(interactionId)) {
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
  }, timeoutMs ? { timeoutMs } : {});
  const video = extrairVideoDaInteracao(data);
  if (!video) throw new Error('A API não devolveu o vídeo editado.');
  return {
    outPath: await salvarSaidaVideo(video, outDir, 'video-editado.mp4', timeoutMs ? { timeoutMs } : {}),
    model,
    interactionId: data.id || null
  };
}

async function editVideoFile(inputPath, prompt, outDir, {
  model = DEFAULT_VIDEO_MODEL,
  resolution = '720p',
  aspectRatio = '16:9',
  timeoutMs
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
  }, timeoutMs ? { timeoutMs } : {});
  const video = extrairVideoDaInteracao(data);
  if (!video) throw new Error('A API não devolveu o vídeo editado.');
  return {
    // v0.94.0: a resposta pedida é por URI (delivery "uri"); salvarVideo só sabia ler o vídeo dentro do JSON
    outPath: await salvarSaidaVideo(video, outDir, 'video-editado.mp4', timeoutMs ? { timeoutMs } : {}),
    model,
    interactionId: data.id || null,
    uploadedFileName: file.name
  };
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
  localizarExecutavel,
  ffmpegAvailable,
  executarBinario,
  probeVideo
};
