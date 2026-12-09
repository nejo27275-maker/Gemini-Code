'use strict';
// src/musica/lyria.js (v0.94.0) — o instrumental com IA: a Lyria do Google (Interactions API). Quem chama pergunta
// antes, com o preço (a ferramenta "musica", ação "instrumental", e o "gemini-code media music --ia").
//  - Só instrumental: o pedido termina sempre com "Instrumental only, no vocals." Nada de voz cantada (nem a de
//    ninguém) e nada de letra.
//  - "completa" é a Lyria 3.5 (a música inteira, cerca de 2 minutos ou o que a descrição pedir); "trecho" é a Lyria 3
//    Clip (30 s, mais barata: boa para testar a ideia antes). MP3 é o padrão; WAV só na Lyria 3.5.
//  - A chave vai só no cabeçalho x-goog-api-key, para o endereço fixo da API, com redirect: 'error' e um prazo. Nunca
//    repete sozinho: um pedido que chegou ao Google pode ter sido feito (e cobrado) mesmo sem resposta.
//  - A pasta é conferida ANTES de pedir (um problema nela não joga fora uma música já paga), mas só depois da chave
//    (sem chave, nenhuma pasta nova). A resposta é lida com
//    limite de tamanho, o áudio é conferido pelos bytes (MP3 ou WAV de verdade; a duração é medida no arquivo) e vira
//    um arquivo NOVO em <projeto>/musicas (ou na pasta que a pessoa escolheu no terminal), anunciado ao site.
//  - O texto que a Lyria devolve junto (a estrutura da música) é de fora: limpo, curto e entregue como dados.
//  - Os erros do Google passam pelo leitor único (src/site/publico/gemini-erros-nucleo.js).

const MM = require('../modelosDeMidia');

const INSTRUMENTAL = 'Instrumental only, no vocals.';
// a revisão dos exemplos oficiais da Lyria (a resposta em "steps"); as outras formas também são lidas
const REVISAO_DA_API = '2026-05-20';
const MAX_DESCRICAO = 2000;
const MAX_AUDIO = 64 * 1024 * 1024; // um WAV de uns 6 minutos
const MAX_BASE64 = Math.ceil(MAX_AUDIO / 3) * 4;
const MAX_RESPOSTA = MAX_BASE64 + 512 * 1024; // o áudio em base64 e o resto do JSON
const MAX_ESTRUTURA = 1500;
const PRAZO_MS = 10 * 60 * 1000;
const LOGS_DO_AI_STUDIO = 'https://aistudio.google.com/logs';
const TALVEZ_COBRADO = 'O pedido já tinha chegado ao Google, que pode ter feito (e cobrado) a música mesmo assim: antes de pedir de novo, ' +
  `confira na página de registros do Google AI Studio (${LOGS_DO_AI_STUDIO}).`;

// controles C0/C1 (menos a quebra de linha e o tab), zero-width, bidi e o BOM
// eslint-disable-next-line no-control-regex
const INVISIVEIS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// pedidos de voz ou letra (a música aqui é só instrumental: vira um aviso)
const PEDE_VOZ = /\b(?:voz|vozes|vocal|vocais|vocals?|cantad[ao]s?|cantando|cant[ae]|cantor(?:a|es)?|letras?|lyrics?|singing|singer|rap|rapper)\b/i;
const SEM_VOZ = /\b(?:sem|no|without|nada de)\s+(?:voz|vozes|vocal|vocais|vocals?|letras?|lyrics?|canto)\b/gi;

const comoTexto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

function limparTexto(t, max) {
  let s = t.replace(/\r\n?/g, '\n').replace(INVISIVEIS, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const letras = Array.from(s);
  if (letras.length > max) s = letras.slice(0, max).join('').trim();
  return { texto: s, cortado: letras.length > max };
}

/**
 * A descrição (da pessoa ou da IA) pronta para a Lyria: limpa, no máximo MAX_DESCRICAO caracteres e sempre
 * terminando com "Instrumental only, no vocals.". @returns {{ prompt: string, avisos: string[] }}
 */
function promptInstrumental(descricao) {
  const { texto, cortado } = limparTexto(comoTexto(descricao), MAX_DESCRICAO);
  if (!texto) throw new Error('descreva a música (ex.: "lofi calmo com piano elétrico e chuva, 80 bpm, em ré menor").');
  const avisos = [];
  if (cortado) avisos.push(`a descrição passou de ${MAX_DESCRICAO} caracteres: mandei só o começo.`);
  if (PEDE_VOZ.test(texto.replace(SEM_VOZ, ' '))) avisos.push('aqui a música com IA é só instrumental: sai sem voz e sem letra.');
  const prompt = texto.toLowerCase().endsWith(INSTRUMENTAL.toLowerCase()) ? texto : `${texto}\n\n${INSTRUMENTAL}`;
  return { prompt, avisos };
}

/** O corpo do pedido: o modelo, o texto e, no WAV, o formato da resposta. */
function corpoDoPedido(prompt, plano) {
  const corpo = { model: plano.modelo, input: prompt };
  if (plano.formato === 'wav') corpo.response_format = { type: 'audio', mime_type: 'audio/wav' };
  return corpo;
}

/**
 * O áudio e o texto da resposta: os blocos de "steps" (model_output), o formato antigo ("outputs") e as
 * propriedades de conveniência ("output_audio", "output_text"). Vale o último bloco de áudio (como no exemplo
 * oficial). @returns {{ audio: string|null, texto: string }} o áudio em base64
 */
function extrairAudio(dados) {
  const audios = [];
  const textos = [];
  const blocos = (lista) => {
    if (!Array.isArray(lista)) return;
    for (const b of lista.slice(0, 500)) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'audio' && typeof b.data === 'string' && b.data) audios.push(b.data);
      else if (b.type === 'text' && typeof b.text === 'string') textos.push(b.text);
    }
  };
  if (dados && typeof dados === 'object' && !Array.isArray(dados)) {
    if (Array.isArray(dados.steps)) {
      for (const p of dados.steps.slice(0, 500)) if (p && typeof p === 'object' && p.type === 'model_output') blocos(p.content);
    }
    if (!audios.length) blocos(dados.outputs);
    const conv = dados.output_audio;
    if (!audios.length && conv && typeof conv === 'object' && typeof conv.data === 'string' && conv.data) audios.push(conv.data);
    if (!textos.length && typeof dados.output_text === 'string') textos.push(dados.output_text);
  }
  return { audio: audios.length ? audios[audios.length - 1] : null, texto: textos.join('\n\n') };
}

/** 'wav' | 'mp3' pelos primeiros bytes (RIFF....WAVE; ID3 ou o sincronismo de um quadro MPEG), ou null. */
function tipoDoAudio(b) {
  if (!b || b.length < 12) return null;
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'mp3';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0 && (b[2] & 0xf0) !== 0xf0) return 'mp3';
  return null;
}

/** A duração de um WAV pelo cabeçalho (bytes por segundo do "fmt " e o tamanho do "data"), ou null. */
function duracaoDoWav(b) {
  if (tipoDoAudio(b) !== 'wav') return null;
  let i = 12;
  let porSegundo = 0;
  let dados = -1;
  for (let voltas = 0; i + 8 <= b.length && voltas < 64; voltas++) {
    const id = b.toString('latin1', i, i + 4);
    const tam = b.readUInt32LE(i + 4);
    if (id === 'fmt ' && i + 20 <= b.length) porSegundo = b.readUInt32LE(i + 16);
    if (id === 'data') { dados = Math.min(tam, b.length - (i + 8)); break; }
    i += 8 + tam + (tam & 1);
  }
  return porSegundo > 0 && dados >= 0 ? dados / porSegundo : null;
}

// MPEG Layer III: kbps por índice (MPEG-1 e MPEG-2/2.5) e a taxa por versão (bits 11 = 1, 10 = 2, 00 = 2.5)
const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const TAXAS_MPEG = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** A duração de um MP3 contando os quadros (vale para taxa fixa e variável), ou null se não achar quadros. */
function duracaoDoMp3(b) {
  if (!b || b.length < 4) return null;
  let i = 0;
  if (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const tam = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    i = 10 + tam + ((b[5] & 0x10) ? 10 : 0);
  }
  const limiteDaBusca = i + 8192; // depois da etiqueta pode haver enchimento até o primeiro quadro
  let amostras = 0;
  let taxa = 0;
  let quadros = 0;
  while (i + 4 <= b.length && quadros < 500000) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) {
      if (quadros === 0 && i < limiteDaBusca) { i++; continue; }
      break;
    }
    const versao = (b[i + 1] >> 3) & 3;
    const camada = (b[i + 1] >> 1) & 3;
    const bi = (b[i + 2] >> 4) & 15;
    const ti = (b[i + 2] >> 2) & 3;
    if (versao === 1 || camada !== 1 || bi === 0 || bi === 15 || ti === 3) {
      if (quadros === 0 && i < limiteDaBusca) { i++; continue; }
      break;
    }
    const t = TAXAS_MPEG[versao][ti];
    const porQuadro = versao === 3 ? 1152 : 576;
    const kbps = (versao === 3 ? KBPS_V1 : KBPS_V2)[bi];
    amostras += porQuadro;
    taxa = t;
    quadros++;
    i += Math.floor(((porQuadro / 8) * kbps * 1000) / t) + ((b[i + 2] >> 1) & 1);
  }
  return quadros >= 2 && taxa ? amostras / taxa : null;
}

/** "2:05" */
function tempo(segundos) {
  const s = Math.round(segundos);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** O texto da Lyria (a estrutura da música): limpo e curto; é de fora, quem mostra marca como dados. */
function limparEstrutura(texto) {
  const { texto: t, cortado } = limparTexto(comoTexto(texto), MAX_ESTRUTURA);
  return cortado ? `${t} …` : t;
}

/** Lê o corpo contando os bytes; passou do limite, para e corta a conexão. @returns {Promise<Buffer|null>} */
async function lerComLimite(resposta, limite, controle) {
  const cab = resposta.headers && typeof resposta.headers.get === 'function' ? resposta.headers.get('content-length') : null;
  const declarado = cab === null || cab === undefined ? NaN : Number(cab);
  if (Number.isFinite(declarado) && declarado > limite) { controle.abort(); return null; }
  if (!resposta.body || typeof resposta.body.getReader !== 'function') {
    const t = await resposta.text();
    return Buffer.byteLength(t) > limite ? null : Buffer.from(t);
  }
  const leitor = resposta.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      try { await leitor.cancel(); } catch { /* a conexão já caiu */ }
      controle.abort();
      return null;
    }
    partes.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(partes, total);
}

function erroDeRede(e, { signal, prazoMs }) {
  if (signal && signal.aborted) return new Error(`Parado por você. ${TALVEZ_COBRADO}`, { cause: e });
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
    const prazo = prazoMs >= 60000 ? `${Math.round(prazoMs / 60000)} minutos` : `${Math.max(1, Math.round(prazoMs / 1000))} segundos`;
    return new Error(`A música passou de ${prazo} e a espera parou. ${TALVEZ_COBRADO}`, { cause: e });
  }
  if (require('../tools/mediaTools').conexaoEsgotada(e)) {
    return new Error(`O Google demorou demais para responder e a conexão caiu antes de a música chegar. ${TALVEZ_COBRADO} ` +
      'Para testar a ideia mais rápido, peça um trecho (30 s).', { cause: e });
  }
  const { mascararSegredos } = require('../securityScan');
  const msg = e && typeof e.message === 'string' ? e.message : 'erro de rede';
  const GE = require('../site/publico/gemini-erros-nucleo');
  return new Error(`Não foi possível conectar à API de música: ${mascararSegredos(GE.limpar(GE.semChaves(msg), 300))}`, { cause: e });
}

function erroHttp(status, dados, plano) {
  const GE = require('../site/publico/gemini-erros-nucleo');
  const { mascararSegredos } = require('../securityScan');
  const lido = GE.lerErro({ status, corpo: dados });
  const err = dados && typeof dados === 'object' ? dados.error : null;
  const detalhe = err && typeof err === 'object' && typeof err.message === 'string' ? err.message : 'sem detalhe fornecido';
  const disponivel = `Confira se o modelo ${plano.modelo} está disponível para sua chave e região.`;
  const filtro = 'Se a descrição citava um artista, uma música conhecida ou pedia voz, o filtro do Google barra: descreva o estilo com outras palavras.';
  const explicacao = lido.tipo === 'sem-cota'
    ? `A música com IA (${plano.nome}) só funciona no plano pago do Gemini, com o faturamento ativo no projeto da chave.`
    : lido.tipo === 'outro' ? `${disponivel} ${filtro}` : `${GE.textoParaPessoa(lido, { comOriginal: false })} ${disponivel}`;
  const erro = new Error(`A API Gemini respondeu HTTP ${status}. ${mascararSegredos(GE.limpar(GE.semChaves(detalhe), 600))} ${explicacao}`);
  erro.status = status;
  erro.motivoGoogle = lido.tipo;
  return erro;
}

/**
 * Pede o instrumental à Lyria e grava o arquivo NOVO. Não pergunta nada: quem chama já perguntou (com o preço).
 * @param {object} o
 * @param {string} o.descricao   o que tocar (gênero, instrumentos, andamento, tom, clima, estrutura)
 * @param {'completa'|'trecho'} [o.tipo]
 * @param {boolean} [o.wav]      WAV em vez de MP3 (só na Lyria 3.5)
 * @param {string} [o.nome]      o nome do arquivo (sem ele, a descrição)
 * @param {string} [o.saida]     a pasta que a pessoa escolheu no terminal (conferida e criada por pastaDeSaida, só
 *                               depois da chave); sem ela, <raiz>/musicas
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{ arquivo: string, formato: string, bytes: number, segundos: number|null, modelo: string,
 *   nome: string, preco: number, estrutura: string, avisos: string[] }>}
 */
async function gerar({ descricao, tipo, wav, nome, saida, raiz = process.cwd(), signal, fetchImpl = global.fetch, prazoMs = PRAZO_MS, chave } = {}) {
  const { prompt, avisos } = promptInstrumental(descricao);
  const plano = MM.planoDaMusica({ tipo, wav });
  avisos.push(...plano.avisos);
  const apiKey = chave !== undefined ? chave : require('../config').loadConfig().apiKey;
  if (!apiKey) throw new Error('Configure a chave do Gemini primeiro: gemini-code config set-key');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');
  if (signal && signal.aborted) throw new Error('Parado antes de pedir a música ao Google; nada foi cobrado.');
  const arquivos = require('./arquivos');
  const d = saida !== undefined ? arquivos.pastaDeSaida(saida) : arquivos.pastaDasMusicas(raiz);

  const controle = new AbortController();
  const sinais = [AbortSignal.timeout(prazoMs), controle.signal];
  if (signal) sinais.push(signal);
  let resposta;
  let corpo;
  try {
    resposta = await fetchImpl(`${require('../tools/mediaTools').API_BASE}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Api-Revision': REVISAO_DA_API, 'x-goog-api-key': apiKey },
      body: JSON.stringify(corpoDoPedido(prompt, plano)),
      redirect: 'error',
      signal: AbortSignal.any(sinais),
    });
    corpo = await lerComLimite(resposta, MAX_RESPOSTA, controle);
  } catch (e) {
    throw erroDeRede(e, { signal, prazoMs });
  }
  if (!corpo) throw new Error(`A resposta passou de ${Math.round(MAX_RESPOSTA / 1048576)} MB e foi cortada; nada foi gravado. ${TALVEZ_COBRADO}`);
  let dados;
  try { dados = JSON.parse(corpo.toString('utf8')); } catch { dados = null; }
  if (!resposta.ok) throw erroHttp(resposta.status, dados, plano);
  if (!dados || typeof dados !== 'object') throw new Error(`A API de música devolveu uma resposta que não é JSON; nada foi gravado. ${TALVEZ_COBRADO}`);
  const status = typeof dados.status === 'string' ? dados.status.toLowerCase().replace(/[^a-z_-]/g, '').slice(0, 30) : '';
  if (status && !['completed', 'succeeded'].includes(status)) throw new Error(`A Lyria terminou com o status "${status}"; nada foi gravado.`);

  const { audio, texto } = extrairAudio(dados);
  if (!audio) {
    throw new Error('A resposta veio sem áudio; nada foi gravado. Se a descrição citava um artista, uma música conhecida ou pedia voz, ' +
      'o filtro do Google pode ter barrado: descreva o estilo com outras palavras.');
  }
  if (audio.length > MAX_BASE64) throw new Error(`O áudio passou de ${MAX_AUDIO / 1048576} MB; nada foi gravado.`);
  const bytes = Buffer.from(audio, 'base64');
  const formato = tipoDoAudio(bytes);
  if (!formato) throw new Error('O que veio não é um MP3 nem um WAV; nada foi gravado.');
  if (formato !== plano.formato) avisos.push(`pedi ${plano.formato.toUpperCase()} e veio ${formato.toUpperCase()}: gravei como veio.`);
  const segundos = formato === 'wav' ? duracaoDoWav(bytes) : duracaoDoMp3(bytes);
  const [arquivo] = arquivos.gravarNovos(d, arquivos.nomeDeArquivo(comoTexto(nome) || comoTexto(descricao)), [[`.${formato}`, bytes]]);
  require('../midiaGerada').registrar([arquivo]);
  return { arquivo, formato, bytes: bytes.length, segundos, modelo: plano.modelo, nome: plano.nome, preco: plano.preco, estrutura: limparEstrutura(texto), avisos };
}

module.exports = {
  INSTRUMENTAL, REVISAO_DA_API, MAX_DESCRICAO, MAX_AUDIO, PRAZO_MS, TALVEZ_COBRADO,
  promptInstrumental, corpoDoPedido, extrairAudio, tipoDoAudio, duracaoDoWav, duracaoDoMp3, tempo, limparEstrutura, lerComLimite, gerar,
};
