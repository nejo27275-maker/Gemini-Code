'use strict';
// src/modelosDeMidia.js (v0.94.0) — os modelos de mídia do Google: o que cada um aceita e quanto custa.
// Fonte: a documentação oficial da API do Gemini (dezembro de 2026): geração de imagem, Omni (vídeo), Lyria (música)
// e a página de preços. Os preços são do plano PAGO em dólar (no plano grátis o Google não libera esses modelos) e
// servem para a pessoa saber antes de confirmar: a conta de verdade é a do Google.
//   Foto: o melhor Nano Banana que a chave enxerga (a lista do Google, lida no máximo uma vez por dia), o tamanho
//   (512 a 8K), a proporção (as 4 compridas só nos modelos que as aceitam), o fundo transparente (só o Nano Banana 3)
//   e o nível de pensamento. O pedido nunca leva um campo que o modelo não aceita (seria um 400 e nada de foto):
//   o que não dá vira o mais próximo, com um aviso.
//   Vídeo: o Omni 1.2 Flash (3 a 15 s, 360p a 4K, deitado ou em pé). Música: a Lyria 3.5 (a música inteira) ou a
//   Lyria 3 Clip (30 s), sempre instrumental.

const PROPORCOES_CLASSICAS = Object.freeze(['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']);
const PROPORCOES_COMPRIDAS = Object.freeze(['1:4', '4:1', '1:8', '8:1']);
// do menor para o maior; "512" é o 0,5K do Nano Banana 2 (sem o K, como a API pede)
const TAMANHOS = Object.freeze(['512', '1K', '2K', '4K', '8K']);
const QUALIDADES = Object.freeze(['rapida', 'normal', 'maxima']);
const FUNDOS = Object.freeze(['auto', 'transparente', 'opaco']);
const DIA_MS = 24 * 60 * 60 * 1000;

function modelo(m) {
  return Object.freeze({ ...m, tamanhos: Object.freeze(m.tamanhos), pensar: m.pensar ? Object.freeze(m.pensar) : null, precos: Object.freeze(m.precos) });
}

// Do melhor para o mais simples. Preço por imagem (US$), pelos tokens de saída de cada tamanho.
const MODELOS_IMAGEM = Object.freeze([
  // aumentar: a ampliação direta (imageConfig.task UPSCALE) para 2K, 4K ou 8K, só neste modelo
  modelo({ id: 'gemini-nano-banana-3', nome: 'Nano Banana 3', tamanhos: ['1K', '2K', '4K', '8K'], compridas: true, fundo: true, aumentar: true, pensar: ['MINIMAL', 'MEDIUM', 'HIGH'], precos: { '1K': 0.0336, '2K': 0.0504, '4K': 0.1134, '8K': 0.3402 } }),
  modelo({ id: 'gemini-3-pro-image', nome: 'Nano Banana Pro', tamanhos: ['1K', '2K', '4K'], compridas: false, fundo: false, pensar: null, precos: { '1K': 0.134, '2K': 0.134, '4K': 0.24 } }),
  modelo({ id: 'gemini-nano-banana-2.1', nome: 'Nano Banana 2.1', tamanhos: ['1K', '2K', '4K'], compridas: true, fundo: false, pensar: ['MINIMAL', 'MEDIUM', 'HIGH'], precos: { '1K': 0.0336, '2K': 0.0504, '4K': 0.1134 } }),
  modelo({ id: 'gemini-3.1-flash-image', nome: 'Nano Banana 2', tamanhos: ['512', '1K', '2K', '4K'], compridas: true, fundo: false, pensar: ['MINIMAL', 'HIGH'], precos: { 512: 0.045, '1K': 0.067, '2K': 0.101, '4K': 0.151 } }),
  modelo({ id: 'gemini-3.1-flash-lite-image', nome: 'Nano Banana 2 Lite', tamanhos: ['1K'], compridas: false, fundo: false, pensar: ['MINIMAL', 'HIGH'], precos: { '1K': 0.0336 } }),
  // o antigo: não aceita imageSize (sempre ~1024 px) e sai do ar em 15/03/2027
  modelo({ id: 'gemini-2.5-flash-image', nome: 'Nano Banana (2.5 Flash Image)', tamanhos: [], compridas: false, fundo: false, pensar: null, precos: { '1K': 0.039 } }),
]);

// Vídeo (Omni Flash): preço por segundo em cada resolução (720p é o padrão; 1080p e 4K são ampliados pelo Google)
const VIDEO = Object.freeze({
  modelo: 'gemini-omni-1.2-flash',
  nome: 'Gemini Omni 1.2 Flash',
  resolucoes: Object.freeze(['360p', '720p', '1080p', '4k']),
  porSegundo: Object.freeze({ '360p': 0.023, '720p': 0.07, '1080p': 0.104, '4k': 0.209 }),
  minSegundos: 3,
  maxSegundos: 15,
  padraoSegundos: 10,
});

// v0.95.0: a revisão da Interactions API dos exemplos oficiais (a resposta em "steps"), a mesma no vídeo e na música;
// as outras formas da resposta também são lidas
const REVISAO_DA_API = '2026-05-20';

// Música (Lyria, pela Interactions API): preço por música
const MUSICA = Object.freeze({
  completa: Object.freeze({ id: 'lyria-3.5', nome: 'Lyria 3.5', preco: 0.08, descricao: 'música inteira (cerca de 2 minutos ou o que você pedir)' }),
  trecho: Object.freeze({ id: 'lyria-3-clip-preview', nome: 'Lyria 3 Clip', preco: 0.04, descricao: 'trecho de 30 segundos' }),
});

/** Texto de fora para texto: só string ou número finito (o resto, inclusive objetos hostis, vira ''). */
function comoTexto(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

/** O modelo da tabela para um nome (aceita "models/..." e as versões "-preview"), ou null. */
function infoDaImagem(nome) {
  const n = comoTexto(nome).trim().toLowerCase().replace(/^models\//, '');
  if (!n) return null;
  const base = n.replace(/-preview(?:-[a-z0-9-]+)?$/, '');
  return MODELOS_IMAGEM.find((m) => m.id === base) || null;
}

/** "2k", "8K", "0.5K", "512", "máximo"... -> "2K", "8K", "512" ou "MAX"; null se não for um tamanho. */
function lerTamanho(valor) {
  const t = comoTexto(valor).trim().toUpperCase().replace(/\s+/g, '').replace(/PX$/, '');
  if (!t) return null;
  if (t === '512' || t === '0.5K' || t === '0,5K') return '512';
  if (/^[1248]K$/.test(t)) return t;
  if (['MAX', 'MAXIMO', 'MÁXIMO', 'MAXIMA', 'MÁXIMA'].includes(t)) return 'MAX';
  return null;
}

const posTamanho = (t) => TAMANHOS.indexOf(t);

/** O tamanho que o modelo faz para o pedido: o pedido, ou o maior que ele faz abaixo dele (ou o menor). */
function tamanhoParaModelo(info, pedido) {
  if (!info) return { tamanho: null, aviso: pedido && pedido !== '1K' ? 'modelo de imagem fora da tabela: usei o tamanho padrão dele.' : null };
  if (!info.tamanhos.length) {
    return { tamanho: null, aviso: pedido && pedido !== '1K' && pedido !== '512' ? `o ${info.nome} só faz cerca de 1024 px (1K).` : null };
  }
  const maior = info.tamanhos[info.tamanhos.length - 1];
  if (!pedido) return { tamanho: null, aviso: null };
  if (pedido === 'MAX') return { tamanho: maior, aviso: null };
  if (info.tamanhos.includes(pedido)) return { tamanho: pedido, aviso: null };
  const abaixo = info.tamanhos.filter((t) => posTamanho(t) < posTamanho(pedido));
  const escolhido = abaixo.length ? abaixo[abaixo.length - 1] : info.tamanhos[0];
  return {
    tamanho: escolhido,
    aviso: posTamanho(pedido) > posTamanho(maior)
      ? `o ${info.nome} vai até ${maior}: usei ${escolhido}.`
      : `o ${info.nome} não faz ${pedido}: usei ${escolhido}.`,
  };
}

/** A proporção aceita mais parecida (pela razão largura/altura). */
function proporcaoMaisPerto(aspecto, aceitas) {
  const [w, h] = aspecto.split(':').map(Number);
  const r = Math.log(w / h);
  let melhor = aceitas[0];
  let dist = Infinity;
  for (const a of aceitas) {
    const [aw, ah] = a.split(':').map(Number);
    const d = Math.abs(Math.log(aw / ah) - r);
    if (d < dist) { dist = d; melhor = a; }
  }
  return melhor;
}

function proporcaoParaModelo(info, aspecto) {
  if (!aspecto) return { aspecto: null, aviso: null };
  if (PROPORCOES_CLASSICAS.includes(aspecto)) return { aspecto, aviso: null };
  if (PROPORCOES_COMPRIDAS.includes(aspecto)) {
    if (info && info.compridas) return { aspecto, aviso: null };
    const perto = proporcaoMaisPerto(aspecto, PROPORCOES_CLASSICAS);
    return { aspecto: perto, aviso: `o ${info ? info.nome : 'modelo de imagem'} não faz ${aspecto}: usei ${perto}.` };
  }
  return { aspecto: null, aviso: null };
}

/**
 * O pedido de verdade para um modelo: imageConfig e thinkingConfig só com o que ele aceita, o preço estimado e os
 * avisos do que mudou. pedido: { tamanho, aspecto, fundo, qualidade } (já lidos e válidos).
 */
function planoDaImagem(nome, pedido = {}) {
  const info = infoDaImagem(nome);
  const avisos = [];
  const tam = tamanhoParaModelo(info, pedido.tamanho || null);
  if (tam.aviso) avisos.push(tam.aviso);
  const prop = proporcaoParaModelo(info, pedido.aspecto || null);
  if (prop.aviso) avisos.push(prop.aviso);
  const imageConfig = {};
  if (prop.aspecto) imageConfig.aspectRatio = prop.aspecto;
  if (tam.tamanho) imageConfig.imageSize = tam.tamanho;
  const fundo = pedido.fundo || 'auto';
  if (info && info.fundo) {
    if (fundo === 'transparente') imageConfig.background = 'TRANSPARENT';
    else if (fundo === 'opaco') imageConfig.background = 'OPAQUE';
  } else if (fundo === 'transparente') {
    avisos.push(`fundo transparente de verdade só no Nano Banana 3; o ${info ? info.nome : nome} faz a imagem com fundo.`);
  }
  let thinkingConfig = null;
  const niveis = info && info.pensar;
  if (niveis && pedido.qualidade === 'maxima' && niveis.includes('HIGH')) thinkingConfig = { thinkingLevel: 'HIGH' };
  else if (niveis && pedido.qualidade === 'rapida' && niveis.includes('MINIMAL')) thinkingConfig = { thinkingLevel: 'MINIMAL' };
  const tamanhoFinal = tam.tamanho || '1K';
  const preco = info ? (info.precos[tamanhoFinal] ?? null) : null;
  return {
    modelo: comoTexto(nome).replace(/^models\//, ''),
    nome: info ? info.nome : comoTexto(nome),
    conhecido: Boolean(info),
    tamanho: tam.tamanho,
    aspecto: prop.aspecto,
    imageConfig,
    thinkingConfig,
    preco,
    avisos,
  };
}

// a ampliação direta do Nano Banana 3: 2K, 4K ou 8K (8K pede uma foto de 2K para cima: cerca de 2 MP)
const TAMANHOS_AUMENTAR = Object.freeze(['2K', '4K', '8K']);

/**
 * O plano para AUMENTAR uma foto (a mesma imagem em mais resolução, sem texto no pedido nem proporção: a API
 * recusa os dois). Só o Nano Banana 3 faz; outro modelo é um erro claro antes de gastar.
 */
function planoDeAumentar(nome, tamanho) {
  const info = infoDaImagem(nome);
  if (!info || !info.aumentar) {
    throw new Error(`aumentar com IA só no Nano Banana 3 (gemini-nano-banana-3)${info ? `; a sua chave usa o ${info.nome}` : ''}. Sem IA: gemini-code imagem melhorar FOTO --ampliar 2`);
  }
  const avisos = [];
  let t = tamanho === 'MAX' ? '8K' : tamanho || '4K';
  if (!TAMANHOS_AUMENTAR.includes(t)) { avisos.push(`aumentar vai de 2K a 8K: usei 2K.`); t = '2K'; }
  if (t === '8K') avisos.push('8K pede uma foto de 2K para cima (cerca de 2 MP); se a sua for menor, aumente para 4K primeiro.');
  return {
    modelo: comoTexto(nome).replace(/^models\//, ''), nome: info.nome, conhecido: true, tarefa: 'aumentar',
    tamanho: t, aspecto: null, imageConfig: { task: 'UPSCALE', imageSize: t }, thinkingConfig: null, preco: info.precos[t], avisos,
  };
}

/**
 * Os modelos de imagem da tabela que a chave enxerga, do melhor para o mais simples. Entre a versão estável e a
 * "-preview" do mesmo modelo, fica a estável. Sem lista (não deu para ler), a tabela inteira na ordem.
 */
function ordemDaImagem(nomesDaChave) {
  const lista = Array.isArray(nomesDaChave) ? nomesDaChave.map((n) => comoTexto(n && typeof n === 'object' ? n.name : n).replace(/^models\//, '')).filter(Boolean) : [];
  if (!lista.length) return MODELOS_IMAGEM.map((m) => m.id);
  const ordem = [];
  for (const m of MODELOS_IMAGEM) {
    if (lista.includes(m.id)) { ordem.push(m.id); continue; }
    const previas = lista.filter((n) => n.startsWith(`${m.id}-preview`)).sort();
    if (previas.length) ordem.push(previas[previas.length - 1]);
  }
  return ordem;
}

/**
 * Os modelos que podem substituir o primeiro sem mudar o que a pessoa aprovou: o mesmo tamanho, a mesma proporção,
 * o mesmo fundo e o mesmo pensamento, e o preço até o que ela viu na confirmação.
 */
function reservasDaImagem(ordem, plano, pedido) {
  if (!plano || !plano.conhecido || plano.preco == null) return [];
  const tamanhoAprovado = plano.tamanho || '1K';
  return ordem
    .filter((nome) => nome !== plano.modelo)
    .map((nome) => planoDaImagem(nome, pedido))
    .filter((p) => p.conhecido && p.preco != null && p.preco <= plano.preco + 1e-9 && (p.tamanho || '1K') === tamanhoAprovado
      && p.aspecto === plano.aspecto && (p.imageConfig.background || null) === (plano.imageConfig.background || null)
      && JSON.stringify(p.thinkingConfig) === JSON.stringify(plano.thinkingConfig));
}

let guardado = null; // { em, ordem } — a lista do Google, lida no máximo uma vez por dia

/** O modelo configurado é "o automático"? ('' ou 'auto'; o antigo padrão gemini-2.5-flash-image é migrado na config.) */
function automatico(cfg) {
  const m = comoTexto(cfg && cfg.imageModel).trim().toLowerCase();
  return !m || m === 'auto';
}

/**
 * O plano da foto para esta config: o modelo (o da config, ou o melhor da chave), o pedido ajustado a ele e as
 * reservas (só no automático). pedido: { tamanho, aspecto, fundo, qualidade }.
 */
async function planejarImagem(cfg, pedido = {}, { listar = () => require('./gemini').listarModelos(), agora = Date.now } = {}) {
  const p = { ...pedido };
  if (p.tarefa === 'aumentar') {
    // a ampliação é do Nano Banana 3: no automático, se a chave o enxerga; com um modelo fixo, só se for ele
    if (!automatico(cfg)) return { ...planoDeAumentar(comoTexto(cfg.imageModel).trim(), p.tamanho), reservas: [], automatico: false };
    let lista = [];
    try { lista = await listar(); } catch { /* sem a lista: tenta assim mesmo */ }
    const ordem = ordemDaImagem(lista);
    const nb3 = ordem.find((n) => { const i = infoDaImagem(n); return i && i.aumentar; });
    if (!nb3) throw new Error('aumentar com IA só no Nano Banana 3, e a sua chave não o lista. Sem IA: gemini-code imagem melhorar FOTO --ampliar 2');
    return { ...planoDeAumentar(nb3, p.tamanho), reservas: [], automatico: true };
  }
  if (p.tamanho === undefined || p.tamanho === null) p.tamanho = lerTamanho(cfg && cfg.imagemTamanho) || '2K';
  if (!automatico(cfg)) {
    const plano = planoDaImagem(comoTexto(cfg.imageModel).trim(), p);
    return { ...plano, reservas: [], automatico: false };
  }
  let ordem;
  if (guardado && agora() - guardado.em < DIA_MS) ordem = guardado.ordem;
  else {
    try {
      const lista = await listar();
      ordem = ordemDaImagem(lista);
      // uma lista vazia de modelos de imagem (chave sem nenhum) não fica guardada: tenta a tabela inteira
      if (ordem.length) guardado = { em: agora(), ordem };
      else ordem = ordemDaImagem([]);
    } catch {
      ordem = ordemDaImagem([]); // sem a lista (rede, chave): tenta na ordem da tabela
    }
  }
  const plano = planoDaImagem(ordem[0], p);
  return { ...plano, reservas: reservasDaImagem(ordem, plano, p), automatico: true };
}

/** "US$ 0,05" (duas casas; abaixo de 1 centavo, "menos de US$ 0,01"). */
function dinheiro(usd) {
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd < 0) return null;
  if (usd > 0 && usd < 0.005) return 'menos de US$ 0,01';
  // arredonda a metade para cima de verdade (3,135 em binário é 3,1349999...: o toFixed sozinho dava 3,13)
  return `US$ ${(Math.round(usd * 100 + 1e-7) / 100).toFixed(2).replace('.', ',')}`;
}

/** O texto curto do plano para a confirmação: "Nano Banana 3, 2K, 16:9 — cerca de US$ 0,05". */
function resumoDaImagem(plano) {
  const partes = [plano.nome];
  if (plano.tamanho) partes.push(plano.tamanho === '512' ? '512 px' : plano.tamanho);
  if (plano.aspecto) partes.push(plano.aspecto);
  if (plano.imageConfig && plano.imageConfig.background === 'TRANSPARENT') partes.push('fundo transparente');
  if (plano.thinkingConfig && plano.thinkingConfig.thinkingLevel === 'HIGH') partes.push('qualidade máxima');
  if (plano.tarefa === 'aumentar') partes.push('aumentar a foto');
  const custo = dinheiro(plano.preco);
  return `${partes.join(', ')}${custo ? ` — cerca de ${custo} no plano pago` : ''}`;
}

/** Vídeo: a resolução e a duração aceitas (ou o erro claro), e o preço estimado. */
// como as pessoas escrevem a resolução ("1080", "full hd", "4K", "2160p") -> o valor da API
const APELIDOS_RESOLUCAO = Object.freeze({ 360: '360p', 720: '720p', hd: '720p', 1080: '1080p', fhd: '1080p', 'full hd': '1080p', fullhd: '1080p', 2160: '4k', '2160p': '4k', uhd: '4k', '4k uhd': '4k' });
// o Omni só faz deitado (16:9) ou em pé (9:16)
const FORMATOS_VIDEO = Object.freeze({
  '16:9': '16:9', youtube: '16:9', horizontal: '16:9', deitado: '16:9', paisagem: '16:9',
  '9:16': '9:16', reels: '9:16', stories: '9:16', tiktok: '9:16', shorts: '9:16', vertical: '9:16', 'em pé': '9:16', 'em pe': '9:16', status: '9:16',
});

/** "reels", "youtube", "9:16"... -> '16:9' | '9:16' (16:9 sem formato). Erro claro para o que o Omni não faz. */
function formatoDoVideo(formato) {
  const f = comoTexto(formato).trim().toLowerCase();
  if (!f || f === 'original') return '16:9';
  if (Object.prototype.hasOwnProperty.call(FORMATOS_VIDEO, f)) return FORMATOS_VIDEO[f];
  throw new Error(`formato "${f.slice(0, 30)}" não dá no vídeo com IA: o Omni só faz deitado (youtube, 16:9) ou em pé (reels, 9:16). Para feed ou quadrado, gere e depois use "video editar --formato".`);
}

function planoDoVideo({ resolucao, segundos } = {}) {
  const r = comoTexto(resolucao).trim().toLowerCase() || '720p';
  const res = Object.prototype.hasOwnProperty.call(APELIDOS_RESOLUCAO, r) ? APELIDOS_RESOLUCAO[r] : r;
  if (!VIDEO.resolucoes.includes(res)) throw new Error(`resolução "${r.slice(0, 20)}" inválida: use ${VIDEO.resolucoes.join(', ')}.`);
  let s = segundos;
  if (s === undefined || s === null || s === '') s = VIDEO.padraoSegundos;
  s = typeof s === 'string' ? Number(s.trim().replace(/s$/i, '').replace(',', '.')) : s;
  if (typeof s !== 'number' || !Number.isFinite(s)) throw new Error(`duração inválida: de ${VIDEO.minSegundos} a ${VIDEO.maxSegundos} segundos.`);
  s = Math.round(s);
  if (s < VIDEO.minSegundos || s > VIDEO.maxSegundos) throw new Error(`duração de ${s} s fora do que o Omni faz: de ${VIDEO.minSegundos} a ${VIDEO.maxSegundos} segundos.`);
  return { modelo: VIDEO.modelo, nome: VIDEO.nome, resolucao: res, segundos: s, preco: VIDEO.porSegundo[res] * s };
}

/** 'Gemini Omni 1.2 Flash, 720p, 10 s, deitado (16:9), com som — cerca de US$ 0,70 no plano pago' */
function resumoDoVideo(plano, aspecto = '16:9') {
  const res = plano.resolucao === '4k' ? '4K' : plano.resolucao;
  const ampliado = plano.resolucao === '1080p' || plano.resolucao === '4k' ? ' (ampliado pelo Google)' : '';
  const forma = aspecto === '9:16' ? 'em pé (9:16)' : 'deitado (16:9)';
  return `${plano.nome}, ${res}${ampliado}, ${plano.segundos} s, ${forma}, com som — cerca de ${dinheiro(plano.preco)} no plano pago`;
}

/**
 * Música com IA (Lyria): "completa" (a Lyria 3.5, a música inteira) ou "trecho" (a Lyria 3 Clip, 30 s, boa para
 * testar a ideia antes), e o formato: MP3 (o padrão) ou WAV (só na Lyria 3.5; no trecho sai MP3, com um aviso).
 */
function planoDaMusica({ tipo, wav } = {}) {
  const t = comoTexto(tipo).trim().toLowerCase() || 'completa';
  if (t !== 'completa' && t !== 'trecho') throw new Error(`tipo de música "${t.slice(0, 20)}" inválido: use completa (a música inteira) ou trecho (30 s).`);
  const m = MUSICA[t];
  const avisos = [];
  let formato = wav === true ? 'wav' : 'mp3';
  if (formato === 'wav' && t === 'trecho') {
    formato = 'mp3';
    avisos.push('o trecho de 30 s só sai em MP3 (o WAV é só na música inteira, da Lyria 3.5).');
  }
  return { tipo: t, modelo: m.id, nome: m.nome, descricao: m.descricao, preco: m.preco, formato, avisos };
}

/** 'Lyria 3.5, música inteira (cerca de 2 minutos ou o que você pedir), instrumental, MP3 — cerca de US$ 0,08 no plano pago' */
function resumoDaMusica(plano) {
  return `${plano.nome}, ${plano.descricao}, instrumental, ${plano.formato.toUpperCase()} — cerca de ${dinheiro(plano.preco)} no plano pago`;
}

/** Para os testes: esquece a lista guardada. */
function _esquecer() { guardado = null; }

module.exports = {
  PROPORCOES_CLASSICAS, PROPORCOES_COMPRIDAS, TAMANHOS, QUALIDADES, FUNDOS, MODELOS_IMAGEM, VIDEO, MUSICA, REVISAO_DA_API,
  infoDaImagem, lerTamanho, tamanhoParaModelo, proporcaoParaModelo, planoDaImagem, planoDeAumentar, ordemDaImagem, reservasDaImagem,
  automatico, planejarImagem, dinheiro, resumoDaImagem, planoDoVideo, formatoDoVideo, resumoDoVideo, planoDaMusica, resumoDaMusica, _esquecer,
};
