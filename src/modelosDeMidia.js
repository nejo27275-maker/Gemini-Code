'use strict';
// src/modelosDeMidia.js (v0.94.0) — os modelos de mídia do Google: o que cada um aceita e quanto custa.
// Fonte: a documentação oficial da API do Gemini (dezembro de 2026): geração de imagem, Omni (vídeo), Lyria (música)
// e a página de preços. Os preços são do plano PAGO em dólar (no plano grátis o Google não libera esses modelos) e
// servem para a pessoa saber antes de confirmar: a conta de verdade é a do Google.
//   Foto: o melhor Nano Banana que a chave enxerga (a lista do Google, lida no máximo uma vez por dia), o tamanho
//   (512 a 8K), a proporção (as 4 compridas só nos modelos que as aceitam), o fundo transparente (só o Nano Banana 3)
//   e o nível de pensamento. O pedido nunca leva um campo que o modelo não aceita (seria um 400 e nada de foto):
//   o que não dá vira o mais próximo, com um aviso. v0.96.0: o Nano Banana 3 é o padrão declarado (o primeiro da
//   tabela); quando a lista da chave não o tem, ou um modelo fixo na config manda em outro, a confirmação avisa.
//   Vídeo: o Omni 1.2 Flash (3 a 15 s, 360p a 4K, deitado ou em pé). Música: a Lyria 3.5 (a música inteira) ou a
//   Lyria 3 Clip (30 s), sempre instrumental.

// v0.96.0: a foto vem do núcleo comum (src/site/publico/imagem-nucleo.js, o mesmo da versão web): a tabela, o plano, as
// reservas e o resumo da confirmação. Este arquivo continua exportando os mesmos nomes.
const I = require('./site/publico/imagem-nucleo');

const { PROPORCOES_CLASSICAS, PROPORCOES_COMPRIDAS, TAMANHOS, QUALIDADES, FUNDOS, MODELOS_IMAGEM, comoTexto, infoDaImagem, lerTamanho,
  tamanhoParaModelo, proporcaoParaModelo, planoDaImagem, planoDeAumentar, ordemDaImagem, reservasDaImagem, dinheiro, resumoDaImagem } = I;
const DIA_MS = 24 * 60 * 60 * 1000;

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
    // v0.96.0: o Nano Banana 3 é o padrão; um modelo fixo na config continua valendo, e a confirmação diz como voltar
    const info = infoDaImagem(plano.modelo);
    if (!info || info.id !== I.NB3) plano.avisos.push(`modelo fixo na config (${plano.nome}); o padrão é o Nano Banana 3: gemini-code config set-image-model auto.`);
    return { ...plano, reservas: [], automatico: false };
  }
  let ordem;
  let lida = false; // a lista do Google foi lida (agora ou há menos de um dia)
  if (guardado && agora() - guardado.em < DIA_MS) { ordem = guardado.ordem; lida = true; }
  else {
    try {
      // uma lista sem nenhum modelo de imagem da tabela não fica guardada: tenta a tabela inteira (a mesma regra da
      // versão web: imagem-nucleo.js ordemDaChave)
      const r = I.ordemDaChave(await listar());
      ordem = r.ordem;
      if (r.lida) { guardado = { em: agora(), ordem }; lida = true; }
    } catch {
      ordem = ordemDaImagem([]); // sem a lista (rede, chave): tenta na ordem da tabela
    }
  }
  const plano = I.planoAutomatico(ordem, p);
  // v0.96.0: a chave não lista o Nano Banana 3 (o padrão): a confirmação diz qual vai no lugar
  const semNb3 = lida ? I.avisoSemNb3(ordem) : null;
  if (semNb3) plano.avisos.unshift(semNb3);
  return { ...plano, automatico: true };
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
