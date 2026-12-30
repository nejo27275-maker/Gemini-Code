// src/pesquisa/responder.js (v0.112.0) — a ferramenta "pesquisar" do começo ao fim, a mesma no aparelho
// (src/tools/pesquisaTools.js) e na versão web (src/web/publico/web-servicos.js). Quem chama entrega a rede, a pesquisa do
// Google com a chave da pessoa (ou nada), quem procura uma chave dentro do texto e quem pergunta antes, quando é o caso.
//
// Quem responde: os números, o tempo, a hora, a versão de um programa e um CEP saem direto da fonte certa (exatos e sem
// custo). O resto vai ao Google, se houver; sem ele, às fontes abertas.
'use strict';

const P = require('../pesquisa');

const MAX_POR_PEDIDO = 6;

// ---------------------------------------------------------------------------
// as fontes deste pedido: a ferramenta anota aqui, e quem mostra a resposta (o terminal, o site) põe embaixo dela
// ---------------------------------------------------------------------------
/** Uma por pedido da pessoa. `pai`: a de quem chamou este subagente (o que ele achar conta também para o pedido de lá). */
const novaColeta = (pai = null) => ({ fontes: [], consultas: [], buscas: 0, feitas: new Map(), pai });
const raizDe = (coleta) => { let c = coleta; while (c && c.pai) c = c.pai; return c; };
/** @returns {number[]} o número de cada fonte na lista do pedido (a que a pessoa vê embaixo da resposta) */
function anotar(coleta, { fontes = [], consultas = [] }) {
  let numeros = fontes.map((_, i) => i + 1);
  for (let c = coleta; c; c = c.pai) {
    for (const f of fontes) if (c.fontes.length < P.LIMITES.fontesDaResposta && !c.fontes.some((x) => x.uri === f.uri)) c.fontes.push(f);
    for (const q of consultas) if (c.consultas.length < 6 && !c.consultas.includes(q)) c.consultas.push(q);
    numeros = fontes.map((f) => c.fontes.findIndex((x) => x.uri === f.uri) + 1);
  }
  return numeros;
}

const PAROU = 'A busca parou a pedido da pessoa.';
/**
 * Uma busca inteira. @returns {Promise<string>} o que a IA lê (o resultado, ou por que não deu)
 * @param {object} args o que a IA mandou (consulta, ingles, tipo)
 * @param {object} com
 * @param {Function} com.buscar (url, { prazoMs, maximo }) -> o texto da resposta de um dos endereços fixos
 * @param {Function} [com.google] (consulta) -> { json } (a resposta do Gemini com a pesquisa) ou { motivo }; sem ela, só as abertas
 * @param {Function} com.temSegredo (texto) -> há uma chave ou senha dentro?
 * @param {Function} [com.autorizar] (consulta) -> '' quando pode, ou o que dizer à IA
 */
async function responder(args, { coleta = null, buscar, google = null, temSegredo, autorizar = null, agora = Date.now(), parado = () => false }) {
  const pedido = P.lerPedido(args);
  if (pedido.erro) return pedido.erro;
  const { consulta, ingles, tipo } = pedido;
  if (temSegredo(`${consulta}\n${ingles}`)) return 'Erro: a busca tem uma chave ou senha dentro, e ela não sai do aparelho. Refaça a busca sem ela.';
  const raiz = raizDe(coleta);
  const igual = `${tipo}\n${consulta.toLowerCase()}`;
  if (raiz && raiz.feitas.has(igual)) return raiz.feitas.get(igual);
  if (raiz && raiz.buscas >= MAX_POR_PEDIDO) return `Limite de ${MAX_POR_PEDIDO} buscas neste pedido: responda com o que já achou e diga o que faltou.`;
  const nao = autorizar ? await autorizar(consulta) : '';
  if (nao) return nao;
  if (raiz) raiz.buscas++;
  const guardar = (texto) => { if (raiz) raiz.feitas.set(igual, texto); return texto; };
  // uma notícia antiga não está nas fontes abertas: a IA precisa saber para não dizer que nada aconteceu
  let nota = tipo === 'noticias' ? '(As fontes abertas só trazem as notícias dos últimos dias.)' : '';
  let r = P.vaiDireto(pedido) ? await P.pesquisarAberto(pedido, { buscar, agora }) : null;
  if (!(r && r.certa) && google && !parado()) {
    const g = await google(consulta);
    if (parado()) return PAROU;
    // o número de cada fonte vem depois das que o pedido já tem (nada espera entre contar e anotar: há buscas em paralelo)
    const depoisDe = raiz ? raiz.fontes.length : 0;
    const lido = g.json ? P.lerGoogle(g.json, { depoisDe }) : g;
    if (lido.texto) {
      const consultas = lido.consultas.length ? lido.consultas : [consulta];
      anotar(coleta, { fontes: lido.fontes.map((f) => ({ ...f, google: true })), consultas });
      return guardar(P.textoDoGoogle({ consulta, texto: lido.texto, fontes: lido.fontes, consultas, agora, depoisDe }));
    }
    if (lido.motivo) nota = `(Procurei nas fontes abertas: ${lido.motivo}.)${nota ? ` ${nota}` : ''}`;
  }
  if (parado()) return PAROU;
  if (!r) r = await P.pesquisarAberto(pedido, { buscar, agora });
  if (parado()) return PAROU;
  const texto = P.paraTexto({ consulta, itens: r.itens, falhas: r.falhas, agora, nota, numeros: anotar(coleta, { fontes: P.fontesDe(r.itens) }) });
  return r.itens.length ? guardar(texto) : texto;
}

/** O que a busca achou está neste texto? (senão, é por que ela não deu) */
const achou = (texto) => typeof texto === 'string' && texto.startsWith(P.ABERTURA);

module.exports = { MAX_POR_PEDIDO, novaColeta, raizDe, anotar, responder, achou };
