// src/documentosNoDisco.js (v0.116.0) — os documentos que estão no disco (PDF, Word, planilha, slides, livro) lidos como texto: para o
// read_file e o search_files do agente, o chat do site do aparelho e a base dos aliados. Quem lê os bytes é o src/documentos.js, num worker
// com prazo (documentosTrabalho.js). O texto das últimas leituras fica só na memória, para o arquivo não ser lido de novo a cada trecho, e
// a senha de um PDF nem isso: só abre.
'use strict';

const fs = require('fs');
const path = require('path');
const N = require('./site/publico/documento-nucleo');

const MAX_LETRAS_GUARDADAS = 12000000;
const lidos = new Map(); // "tamanho|hora|caminho" → { r, blocos }: a última leitura no fim
const chaveDe = (real, st) => `${st.size}|${st.mtimeMs}|${real}`;
/** Uma chave de API ou senha que esteja escrita no documento não vai para a IA: o texto sai sem ela, com `tirou` dizendo quantas. */
const semChaves = (r) => ({ ...r, ...require('./site/publico/segredos-nucleo').tirarDeDocumento(r.texto) });

// o que o agente lê e edita como arquivo comum (código, texto, página) continua sendo um arquivo comum, com o que quer que esteja escrito nele
const DE_TEXTO = new Set(['texto', 'html']);
const COMECOS = ['PK\u0003\u0004', '\u00d0\u00cf\u0011\u00e0', '{\\rtf', '%PDF-'];
const NOME_COM_ARTIGO = Object.freeze({ pdf: 'um PDF', docx: 'um Word', xlsx: 'um Excel', pptx: 'um PowerPoint', epub: 'um livro EPUB', rtf: 'um RTF' });

/** Que documento é este, pelo conteúdo ('' = não é: um texto comum, um programa, uma foto). Um que não leio também diz qual é. */
function tipoDe(bytes, nome) {
  if (DE_TEXTO.has(N.tipoDoNome(nome))) return '';
  const inicio = bytes.toString('latin1', 0, 1024);
  if (!COMECOS.some((c) => inicio.startsWith(c)) && !/[\r\n]\s*%PDF-\d/.test(inicio)) return '';
  let t;
  try { t = require('./documentos').tipoDoDocumento(bytes, nome); } catch (e) { return e && e.codigo ? 'fechado' : ''; }
  return t && !DE_TEXTO.has(t) ? t : '';
}
/** "um PDF", "um documento do LibreOffice" */
const comArtigo = (tipo) => NOME_COM_ARTIGO[tipo] || (/^od/.test(tipo) ? 'um documento do LibreOffice' : 'um documento do Office');

function guardar(real, st, r) {
  const k = chaveDe(real, st);
  const x = { r, blocos: null };
  lidos.delete(k);
  lidos.set(k, x);
  let letras = 0;
  for (const [outra, y] of [...lidos].reverse()) { letras += y.r.texto.length; if (letras > MAX_LETRAS_GUARDADAS && outra !== k) lidos.delete(outra); }
  return x;
}

/**
 * Lê um documento do disco (ou da memória, se é o mesmo de antes).
 * @param {string} real o caminho de verdade @param {{ bytes?: Buffer, st?: fs.Stats, nome?: string, senha?: string, signal?: AbortSignal }} [o]
 * @returns {Promise<{ r: object, blocos: object[]|null }>} o que o lerDocumento deu. Os erros vêm com `codigo` (src/documentos.js)
 */
async function ler(real, { bytes = null, st = null, nome = path.basename(real), senha = '', signal } = {}) {
  const estado = st || fs.statSync(real);
  const antes = lidos.get(chaveDe(real, estado));
  if (antes) return guardar(real, estado, antes.r);
  const r = await require('./documentosTrabalho').lerNoWorker(bytes || fs.readFileSync(real), { nome, senha, signal });
  return guardar(real, estado, semChaves(r));
}
/** As partes dele (as páginas, os slides...), feitas uma vez. */
function partesDe(x) {
  if (!x.blocos) x.blocos = require('./documentos/trechos').blocos(x.r.texto);
  return x.blocos;
}

/** O erro de uma leitura, para o agente contar à pessoa. */
function motivo(nome, e) {
  if (e && e.codigo === 'senha') return `"${nome}" tem senha. Peça para a pessoa mandar o arquivo pelo chat do site (gemini-code site, no clipe): ele pergunta a senha a ela, só para abrir. Nunca peça a senha na conversa.`;
  return `não consegui ler "${nome}": ${e && e.codigo ? e.message : 'o arquivo está estragado'}.`;
}

/** Como o agente vê o que o texto não tem. */
const comoVer = (r) => (r.trancado ? 'Ele só abre com a senha da pessoa, e a IA não vê as páginas: peça uma cópia sem a senha, ou as fotos das que interessam'
  : 'Para ver as páginas, use a ferramenta imagem, ação "descrever", neste arquivo');
/** Não há nada para ler nele? (com uma legenda ou um carimbo por página, o pouco texto vai, com o aviso do que falta) */
const semNada = (r) => r.semTexto && r.texto.length < 60 * Math.max(1, r.total);
/** Um documento sem texto: um PDF escaneado, um Word só de imagens. */
const avisoSemTexto = (nome, r) => `"${nome}" é ${comArtigo(r.tipo)}${r.contagem ? ` (${r.contagem})` : ''}, mas ${r.tipo === 'pdf'
  ? `as páginas são imagens (escaneado), sem texto que dê para ler. ${comoVer(r)}` : 'não tem texto dentro'}.`;
/** O que dizer depois do texto de um documento: a parte que não foi lida, as páginas que são imagens. */
const oQueFalta = (r) => [
  r.cortado ? 'o documento é grande demais: uma parte dele não foi lida' : '',
  r.imagens ? `${r.imagens} das ${r.total} páginas ${r.imagens === 1 ? 'é imagem' : 'são imagens'}. ${comoVer(r)}` : '',
  r.formulas ? `tem fórmulas, e no texto elas saem numa linha só (uma fração perde a barra). ${comoVer(r)}` : '',
].filter(Boolean).map((t) => `\n[${t}]`).join('');

/** Só para os testes. */
const _esquecer = () => lidos.clear();

module.exports = { tipoDe, comArtigo, semChaves, ler, guardar, partesDe, motivo, semNada, avisoSemTexto, oQueFalta, _esquecer };
