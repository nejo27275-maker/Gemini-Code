'use strict';

// Saída estruturada de visão computacional via modelo multimodal Gemini.
// Não faz reconhecimento facial, OCR de placas nem identificação/rastreamento de indivíduos.
const CATEGORIAS = new Set(['pessoa','veiculo','carro','moto','bicicleta','onibus','caminhao','animal','objeto','outro']);

function interpretarDeteccao(resposta) {
  let bruto = String(resposta || '').trim();
  bruto = bruto.replace(/^\u0060\u0060\u0060(?:json)?\s*/i, '').replace(/\s*\u0060\u0060\u0060$/i, '');
  const inicio = bruto.indexOf('{');
  const fim = bruto.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) throw new Error('A IA não retornou JSON de detecção válido.');
  let dados;
  try { dados = JSON.parse(bruto.slice(inicio, fim + 1)); }
  catch { throw new Error('A IA retornou JSON inválido para detecção visual.'); }
  if (!Array.isArray(dados.deteccoes)) throw new Error('Resposta visual sem a lista deteccoes.');
  const deteccoes = dados.deteccoes.slice(0, 100).map((d) => {
    const categoria = String(d?.categoria || 'outro').toLowerCase().slice(0, 30);
    const caixa = d?.caixa;
    if (!caixa || !['x','y','largura','altura'].every((k) => Number.isFinite(Number(caixa[k])))) return null;
    const x = Math.max(0, Math.min(1000, Number(caixa.x)));
    const y = Math.max(0, Math.min(1000, Number(caixa.y)));
    const largura = Math.max(0, Math.min(1000 - x, Number(caixa.largura)));
    const altura = Math.max(0, Math.min(1000 - y, Number(caixa.altura)));
    if (!largura || !altura) return null;
    const confianca = Math.max(0, Math.min(1, Number(d.confianca) || 0));
    return {
      categoria: CATEGORIAS.has(categoria) ? categoria : 'outro',
      rotulo: String(d.rotulo || categoria).slice(0, 80),
      confianca: Number(confianca.toFixed(3)),
      caixa: { x: Math.round(x), y: Math.round(y), largura: Math.round(largura), altura: Math.round(altura) },
    };
  }).filter(Boolean);
  const contagens = {};
  for (const d of deteccoes) contagens[d.categoria] = (contagens[d.categoria] || 0) + 1;
  return {
    deteccoes,
    contagens,
    resumo: String(dados.resumo || '').slice(0, 500),
    aviso: 'Detecção visual estimada por IA; confirme visualmente antes de agir. Não identifica indivíduos.',
  };
}

function promptDeteccao() {
  return [
    'Analise a imagem e detecte objetos visíveis. Responda SOMENTE JSON válido, sem markdown.',
    'Formato: {"resumo":"descrição curta","deteccoes":[{"categoria":"pessoa|veiculo|carro|moto|bicicleta|onibus|caminhao|animal|objeto|outro","rotulo":"descrição genérica","confianca":0.0,"caixa":{"x":0,"y":0,"largura":0,"altura":0}}]}.',
    'Coordenadas da caixa delimitadora normalizadas de 0 a 1000, origem no canto superior esquerdo.',
    'Inclua apenas objetos realmente visíveis; se não houver, use deteccoes: [].',
    'Não identifique pessoas, não estime identidade, idade ou características sensíveis, não faça reconhecimento facial.',
    'Não leia nem transcreva placas. Não rastreie indivíduos entre imagens. Se houver dúvida, reduza a confiança.',
  ].join(' ');
}

module.exports = { interpretarDeteccao, promptDeteccao };
