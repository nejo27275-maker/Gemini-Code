// src/economia.js (v0.59.0) — o gemini-code gastando menos crédito do Gemini, sem fazer pior.
// Onde vai o dinheiro num agente: a cada passo (cada ferramenta) a conversa INTEIRA é reenviada, e o "pensamento" do
// modelo é cobrado como texto de saída (o mais caro). O que este módulo faz:
//  - leituras repetidas: a mesma leitura (read_file, list_dir, search_files...) com o mesmo resultado, no mesmo
//    pedido, não vai de novo — vai um aviso curto apontando o passo em que ela já está. O modelo continua vendo tudo
//    (o resultado anterior segue no histórico); se o arquivo mudou, o resultado é outro e vai inteiro;
//  - pensamento por modo (config set-pensamento): "auto" (o padrão) deixa o modelo decidir — esforço máximo;
//    "economico" pensa no máximo no primeiro passo de cada pedido e pouco nos passos de ferramenta; "baixo" e "alto"
//    fixam. O campo certo para cada família (Gemini 3: thinkingLevel; 2.5: thinkingBudget); se a API recusar, o
//    pedido volta sem ele e o modelo fica anotado para não receber mais (nesta execução);
//  - o cache do próprio Gemini (implícito, 90% mais barato nos tokens repetidos) só funciona se o começo do pedido
//    for igual de um passo para o outro: o prompt do sistema e as ferramentas não mudam dentro de um pedido, e o
//    histórico só cresce no fim. src/usage.js mostra quanto veio do cache.
'use strict';

const crypto = require('crypto');

const MODOS_PENSAMENTO = Object.freeze(['auto', 'economico', 'baixo', 'alto']);
const semPensamento = new Set();

// v0.104.0: o "auto" adaptativo. Uma conversa curta e simples ("oi", "valeu", "qual a capital da França?") não precisa
// do pensamento máximo: com ele, o Gemini 3 pensa vários segundos antes da primeira palavra. Esse pedido vai com
// pensamento baixo (a resposta começa bem mais cedo); qualquer sinal de trabalho de verdade (código, conta, arquivo,
// explicação, plano, texto longo) continua com o modelo decidindo, no máximo. Só no 1º passo do pedido: os passos de
// ferramenta seguem o modo. Desliga com: gemini-code config set-pensamento-adaptativo off.
const MAX_SIMPLES = 160;
const PALAVRAS_DE_TRABALHO = [
  'c[óo]dig', 'code', 'program', 'script', 'fun[çc][ãa]o', 'function', 'class', 'bug', 'erro', 'error', 'debug', 'corrig',
  'consert', 'refator', 'implement', 'cri[ae]r?\\b', 'crie', 'fa[çz]a?\\b', 'escrev', 'ger[ae]', 'test', 'deploy', 'instal',
  'arquiv', 'pasta', 'commit', 'git', 'npm', 'node', 'python', 'java', 'kotlin', 'sql', 'html', 'css', 'api', 'calcul',
  'conta', 'resolv', 'equa[çc]', 'prov[ae]', 'demonstr', 'analis', 'compar', 'explic', 'ensin', 'passo a passo',
  'por ?qu[eê]', 'como (funciona|fa[çz]o|fazer)', 'plano', 'tradu', 'resum', 'reda[çc]', 'texto', 'lista', 'tabela',
  'rod[ae]r?\\b', 'execut', 'abr[aei]', 'leia', 'ler\\b', 'quiz', 'exerc', 'dever', 'prova', 'estud',
];
const SINAIS_DE_TRABALHO = new RegExp([
  '`', '[{}<>;=]', '\\d\\s*[-+*/^%x×÷]\\s*\\d', // código ou conta
  '[\\w-]+\\.(js|ts|py|kt|java|c|cpp|h|rs|go|rb|php|html|css|json|md|sh|sql|lua|ya?ml|txt|zip|apk)\\b', '/[\\w.-]+/', // arquivo
  `(^|[^\\p{L}])(${PALAVRAS_DE_TRABALHO.join('|')})`,
].join('|'), 'iu');

/** Um pedido curto e sem nenhum sinal de trabalho (código, conta, arquivo, explicação, plano...)? */
function pedidoSimples(texto) {
  if (typeof texto !== 'string') return false;
  const t = texto.trim();
  if (!t || t.length > MAX_SIMPLES || t.split('\n').length > 2) return false;
  return !SINAIS_DE_TRABALHO.test(t);
}

/** 'nivel' (Gemini 3 em diante: thinkingLevel), 'orcamento' (2.5: thinkingBudget) ou null (não mexe). */
function familia(modelo) {
  const m = String(modelo || '').toLowerCase().replace(/^models\//, '');
  if (/^gemini-([3-9]|[1-9]\d)(\.\d+)?-/.test(m)) return 'nivel';
  if (/^gemini-2\.5-/.test(m)) return 'orcamento';
  return null;
}

/**
 * O thinkingConfig deste passo, ou null (o modelo decide). Só "low" e "high": são os dois níveis que todos os
 * modelos Gemini 3 aceitam (minimal e medium não valem em todos).
 */
function configDoPensamento({ modelo, passo = 0, modo = 'auto', pedido, adaptativo = true } = {}) {
  if (!MODOS_PENSAMENTO.includes(modo)) return null;
  // "auto": o modelo decide, a não ser no 1º passo de um pedido simples (o adaptativo, acima)
  if (modo === 'auto' && !(adaptativo && Number(passo) === 0 && pedidoSimples(pedido))) return null;
  const f = familia(modelo);
  if (!f || semPensamento.has(String(modelo))) return null;
  const nivel = modo === 'auto' || modo === 'baixo' ? 'low' : modo === 'alto' ? 'high' : (passo > 0 ? 'low' : null);
  if (!nivel) return null;
  if (f === 'nivel') return { thinkingLevel: nivel };
  // 2.5: -1 = dinâmico (o padrão); 1024 cabe no mínimo e no máximo de todos (Pro, Flash e Flash-Lite)
  return { thinkingBudget: nivel === 'high' ? -1 : 1024 };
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

module.exports = { MODOS_PENSAMENTO, LEITURAS, pedidoSimples, MAX_SIMPLES, MIN_REPETIDO, familia, configDoPensamento, recusouPensamento, criarMemoriaDeLeituras, chaveDe, _semPensamento: semPensamento };
