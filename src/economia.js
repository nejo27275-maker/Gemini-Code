// src/economia.js (v0.59.0) — o gemini-code gastando menos crédito do Gemini, sem fazer pior.
// Onde vai o dinheiro num agente: a cada passo (cada ferramenta) a conversa INTEIRA é reenviada, e o "pensamento" do
// modelo é cobrado como texto de saída (o mais caro). O que este módulo faz:
//  - leituras repetidas: a mesma leitura (read_file, list_dir, search_files...) com o mesmo resultado, no mesmo
//    pedido, não vai de novo — vai um aviso curto apontando o passo em que ela já está. O modelo continua vendo tudo
//    (o resultado anterior segue no histórico); se o arquivo mudou, o resultado é outro e vai inteiro;
//  - pensamento por modo (config set-pensamento): "auto" (o padrão) pensa na medida do pedido (um pedido simples pensa
//    pouco antes da primeira palavra; o resto fica com o modelo — src/site/publico/resposta-nucleo.js);
//    "economico" pensa no máximo no primeiro passo de cada pedido e pouco nos passos de ferramenta; "baixo" e "alto"
//    fixam. O campo certo para cada família (Gemini 3: thinkingLevel; 2.5: thinkingBudget); se a API recusar, o
//    pedido volta sem ele e o modelo fica anotado para não receber mais (nesta execução);
//  - o cache do próprio Gemini (implícito, 90% mais barato nos tokens repetidos) só funciona se o começo do pedido
//    for igual de um passo para o outro: o prompt do sistema e as ferramentas não mudam dentro de um pedido, e o
//    histórico só cresce no fim. src/usage.js mostra quanto veio do cache.
'use strict';

const crypto = require('crypto');
const R = require('./site/publico/resposta-nucleo');

const MODOS_PENSAMENTO = Object.freeze(['auto', 'economico', 'baixo', 'alto']);
const semPensamento = new Set();

// v0.104.0: o "auto" adaptativo. Uma conversa curta e simples ("oi", "valeu", "qual a capital da França?") não precisa
// do pensamento máximo: com ele, o Gemini 3 pensa vários segundos antes da primeira palavra. Esse pedido vai com
// pensamento baixo (a resposta começa bem mais cedo); qualquer sinal de trabalho de verdade (código, conta, arquivo,
// explicação, plano, texto longo) continua com o modelo decidindo, no máximo. Só no 1º passo do pedido: os passos de
// ferramenta seguem o modo. Desliga com: gemini-code config set-pensamento-adaptativo off.
// v0.107.0: a regra (uma só: src/site/publico/resposta-nucleo.js) também conhece saúde, lei e dinheiro: "tô com dor no
// peito" é curto, mas não é uma conversa simples.
const { conversaSimples: pedidoSimples, MAX_SIMPLES } = require('./site/publico/melhorar-nucleo');
const nivelDoPedido = (pedido) => (typeof pedido === 'string' && pedido.trim() ? R.avaliar(pedido).nivel : '');

/**
 * 'nivel' (Gemini 3 em diante: thinkingLevel), 'orcamento' (2.5: thinkingBudget), 'gemma' (Gemma 4 em diante: só o nível
 * alto, que o Google documenta para eles) ou null (não mexe).
 */
function familia(modelo) {
  const m = String(modelo || '').toLowerCase().replace(/^models\//, '');
  if (/^gemini-([3-9]|[1-9]\d)(\.\d+)?-/.test(m)) return 'nivel';
  if (/^gemini-2\.5-/.test(m)) return 'orcamento';
  if (/^gemma-([4-9]|[1-9]\d)(\.\d+)?-/.test(m)) return 'gemma';
  return null;
}

/**
 * O thinkingConfig deste passo, ou null (o modelo decide). Nos modos fixos, só "low" e "high": são os dois níveis que
 * todos os modelos Gemini 3 aceitam (minimal e medium não valem em todos). No "auto", o começo de um pedido simples
 * pensa pouco; se ele precisou de uma ferramenta, dali em diante o modelo decide. `nivel`: o que o pedido precisa, de quem
 * tem o texto da pessoa sem as notas e os contextos; sem ele, vale o `pedido` (o texto); `adaptativo: false` desliga.
 */
function configDoPensamento({ modelo, passo = 0, modo = 'auto', nivel = '', pedido, adaptativo = true } = {}) {
  if (!MODOS_PENSAMENTO.includes(modo)) return null;
  const f = familia(modelo);
  if (!f || semPensamento.has(String(modelo))) return null;
  if (modo === 'auto') return adaptativo && !(Number(passo) > 0) ? R.pensamento(modelo, nivel || nivelDoPedido(pedido)) : null;
  const fixo = modo === 'alto' ? 'high' : modo === 'baixo' ? 'low' : (passo > 0 ? 'low' : null);
  if (!fixo) return null;
  if (f === 'gemma') return fixo === 'high' ? { thinkingLevel: 'high' } : null;
  if (f === 'nivel') return { thinkingLevel: fixo };
  // 2.5: -1 = dinâmico (o padrão); 1024 cabe no mínimo e no máximo de todos (Pro, Flash e Flash-Lite)
  return { thinkingBudget: fixo === 'high' ? -1 : 1024 };
}

/** A API recusou o thinkingConfig? Anota o modelo (não manda mais nesta execução) e diz se vale tentar sem. */
function recusouPensamento(erro, modelo) {
  const msg = String((erro && erro.message) || erro || '');
  if (!/HTTP 400/.test(msg) || !/thinking/i.test(msg)) return false;
  semPensamento.add(String(modelo));
  return true;
}

// ---------------------------------------------------------------------------
// Leituras repetidas
// ---------------------------------------------------------------------------
const LEITURAS = new Set(['read_file', 'list_dir', 'search_files', 'glob_files', 'read_skill']);
const MIN_REPETIDO = 600; // menor que isso, o aviso custaria quase o mesmo

function ordenado(v) {
  if (Array.isArray(v)) return v.map(ordenado);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado(v[k])]));
  return v;
}
const chaveDe = (nome, args) => `${nome}:${JSON.stringify(ordenado(args || {}))}`;

/**
 * A memória de um pedido: quem leu o quê, com que resultado. `esquecer` quando o histórico enviado foi enxugado (o
 * resultado antigo pode ter virado resumo: aí a leitura repetida tem de ir inteira).
 */
function criarMemoriaDeLeituras() {
  const vistos = new Map();
  let economizados = 0;
  return {
    /** @returns {string|null} o aviso curto no lugar do resultado, ou null (vai o resultado inteiro) */
    conferir(nome, args, resultado, passo) {
      if (!LEITURAS.has(nome) || typeof resultado !== 'string' || resultado.length < MIN_REPETIDO) return null;
      const k = chaveDe(nome, args);
      const hash = crypto.createHash('sha1').update(resultado).digest('hex');
      const antes = vistos.get(k);
      if (antes && antes.hash === hash) {
        economizados += resultado.length;
        return `[mesmo resultado da chamada igual no passo ${antes.passo + 1} (nada mudou desde então): use aquele. ${resultado.length.toLocaleString('pt-BR')} caracteres não reenviados, para gastar menos.]`;
      }
      vistos.set(k, { hash, passo });
      return null;
    },
    esquecer() { vistos.clear(); },
    get economizados() { return economizados; },
  };
}

module.exports = { MODOS_PENSAMENTO, LEITURAS, pedidoSimples, MAX_SIMPLES, nivelDoPedido, MIN_REPETIDO, familia, configDoPensamento, recusouPensamento, criarMemoriaDeLeituras, chaveDe, _semPensamento: semPensamento };
