// src/documentos.js (v0.116.0) — ler um documento: PDF, Word, Excel, PowerPoint, LibreOffice, EPUB, RTF, página salva e texto. Um leitor só
// para a ferramenta read_file, o chat do site do aparelho, a base dos aliados e a versão web (documentos-web.js). O tipo vem do que há
// DENTRO do arquivo, e não do nome. Só lê: macro, script, link e anexo do documento nunca rodam nem são buscados.
'use strict';

const MIB = 1024 * 1024;
const LIMITES = Object.freeze({ arquivo: 100 * MIB, letras: 2000000, fatiaMs: 40 });
const { TIPOS, quantos } = require('./site/publico/documento-nucleo'); // (os nomes, iguais em todo lugar)
const erro = (codigo, mensagem) => Object.assign(new Error(mensagem), { codigo });
const comoBuffer = (b) => (Buffer.isBuffer(b) ? b : Buffer.from(b.buffer, b.byteOffset, b.byteLength));

/** O texto de um arquivo de texto, na codificação dele; null quando não é texto. */
function textoPuro(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b[0] === 0xfe && b[1] === 0xff) { try { return new TextDecoder('utf-16be').decode(b.subarray(2)); } catch { return null; } }
  if (b.subarray(0, 8000).includes(0)) return null;
  const sem = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? b.subarray(3) : b;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(sem); } catch { /* um texto antigo do Windows */ }
  // com muito caractere de controle, é um programa ou uma imagem, e não texto
  const amostra = sem.subarray(0, 8000);
  let ruins = 0;
  for (const c of amostra) if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12 && c !== 27) ruins++;
  return ruins > amostra.length / 200 ? null : new TextDecoder('windows-1252').decode(sem);
}

/**
 * Que documento é este? Pelo conteúdo. @returns {string|null} um dos TIPOS, ou null (uma imagem, um programa, um ZIP qualquer).
 * Lança com `codigo` 'antigo' o Word, Excel e PowerPoint de antes de 2007, que não leio.
 */
function tipoDoDocumento(bytes, nome = '') {
  const b = comoBuffer(bytes);
  const inicio = b.toString('latin1', 0, 1024);
  if (inicio.startsWith('%PDF-')) return 'pdf';
  if (inicio.startsWith('PK\u0003\u0004')) { const O = require('./documentos/office'); try { return O.tipoDoZip(O.abrirZip(b)); } catch { return null; } }
  if (inicio.startsWith('\u00d0\u00cf\u0011\u00e0\u00a1\u00b1\u001a\u00e1')) {
    if (/\.(xls|xlt)$/i.test(nome)) throw erro('antigo', 'é um Excel antigo (.xls): abra e salve como .xlsx, ou em PDF, e mande de novo');
    if (/\.(ppt|pps)$/i.test(nome)) throw erro('antigo', 'é um PowerPoint antigo (.ppt): abra e salve como .pptx, ou em PDF, e mande de novo');
    if (/\.(docx|xlsx|pptx)$/i.test(nome)) throw erro('protegido', 'o documento tem senha: abra, tire a senha e mande de novo');
    if (/\.(doc|dot)$/i.test(nome)) throw erro('antigo', 'é um Word antigo (.doc): abra e salve como .docx, ou em PDF, e mande de novo');
    return null;
  }
  if (inicio.startsWith('{\\rtf')) return 'rtf';
  // um PDF com alguma coisa na frente (o cabeçalho de quem o baixou); um texto que só cita "%PDF-" não é um
  if (inicio.includes('%PDF-') && b.includes('endobj') && (/[\r\n]\s*%PDF-/.test(inicio) || textoPuro(b) === null)) return 'pdf';
  if (textoPuro(b) === null) return null;
  const s = inicio.replace(/^(?:\u00ef\u00bb\u00bf)?\s*(?:<\?xml[^>]*>\s*)?(?:<!--[^]*?-->\s*)?/, '').slice(0, 30).toLowerCase();
  if (s.startsWith('<!doctype html') || s.startsWith('<html')) return 'html';
  return 'texto';
}

/**
 * O texto do documento. @param {Uint8Array} bytes
 * @param {{ nome?: string, senha?: string, sinal?: AbortSignal, maxLetras?: number, aoAndar?: (fracao: number) => void }} [opcoes] `senha`: a de um PDF
 * (só para abrir: não fica em lugar nenhum); `aoAndar`: quanto já foi lido, de 0 a 1
 * @returns {Promise<{ tipo: string, rotulo: string, titulo: string, total: number, contagem: string, texto: string, cortado: boolean, semTexto: boolean, imagens: number, formulas: number, trancado: boolean }>}
 * `semTexto`: um PDF só de imagens (escaneado) ou com letras que não se deixam ler; `imagens`: em quantas páginas o que importa está numa
 * imagem; `formulas`: em quantas há contas (no texto, uma fração perde a barra); `trancado`: um PDF que só abre com a senha da pessoa. Os erros vêm com `codigo`: 'senha' (o PDF pede uma), 'senha-errada', 'protegido', 'estragado',
 * 'grande', 'antigo', 'nao-e'.
 */
async function lerDocumento(bytes, { sinal = null, aoAndar = null, ...opcoes } = {}) {
  const passo = passos(bytes, opcoes);
  for (;;) {
    const p = passo.next();
    if (p.done) return p.value;
    if (aoAndar) aoAndar(p.value);
    await new Promise((ok) => setImmediate(ok)); // (quem espera a leitura continua respondendo)
    if (sinal && sinal.aborted) throw erro('parado', 'parado');
  }
}
/** O mesmo, de uma vez só (um comando do terminal). */
function lerAgora(bytes, opcoes = {}) {
  const passo = passos(bytes, opcoes);
  for (;;) { const p = passo.next(); if (p.done) return p.value; }
}
// numa página com imagem, quantas letras ainda são só o número da página; a legenda de uma foto; o carimbo ou o nome num certificado; e
// quanto tem o carimbo que um tribunal repete em toda folha (mais que isso é a mesma folha em três vias: é o texto dela)
const [NUMERO, LEGENDA, CARIMBO, REPETIDO] = [20, 80, 300, 400];
const CONTAS = 12; // com tantas letras numa fonte de fórmulas, a página tem contas
/**
 * As folhas em que o que importa está na imagem: escaneadas, fotografadas, um certificado. A linha que se repete na maioria delas
 * ("Digitalizado com...", o carimbo do tribunal) não conta como texto da página. `soLegendas`: não há outra coisa no documento.
 */
function olharFolhas(folhas) {
  const comImagem = folhas.filter((p) => p.imagens > 0 && p.uteis < 3000);
  const vezes = new Map();
  for (const p of comImagem) {
    p.linhas = p.texto.split('\n').map((l) => [l.replace(/\d+/g, '0').replace(/\s+/g, ''), l.replace(/\s+/g, '').length]);
    for (const k of new Set(p.linhas.map((l) => l[0]))) vezes.set(k, (vezes.get(k) || 0) + 1);
  }
  const doCarimbo = (k) => comImagem.length > 2 && vezes.get(k) * 2 > comImagem.length;
  const nasImagens = new Set();
  let legendas = 0;
  for (const p of comImagem) {
    const escaneada = p.cobre > 0.25; // (um recibo com um logotipo pequeno é texto)
    const repetidas = escaneada ? p.linhas.reduce((s, [k, n]) => s + (doCarimbo(k) ? n : 0), 0) : 0;
    const letras = p.uteis - (repetidas <= REPETIDO ? repetidas : 0);
    const legenda = letras < NUMERO || (escaneada && letras < LEGENDA);
    if (legenda) legendas++;
    if (legenda || (letras < CARIMBO && p.cobre > 0.4)) nasImagens.add(p);
  }
  return { nasImagens, soLegendas: legendas > 0 && legendas === folhas.filter((p) => p.imagens > 0 || p.uteis > 0).length };
}

function* passos(bytes, { nome = '', senha = '', maxLetras = LIMITES.letras } = {}) {
  const b = comoBuffer(bytes);
  if (!b.length) throw erro('nao-e', 'o arquivo está vazio');
  if (b.length > LIMITES.arquivo) throw erro('grande', `o documento passa de ${LIMITES.arquivo / MIB} MB`);
  const tipo = tipoDoDocumento(b, nome);
  if (!tipo) throw erro('nao-e', 'não é um documento que eu leio (PDF, Word, Excel, PowerPoint, LibreOffice, EPUB, RTF, HTML ou texto)');
  const r = { tipo, rotulo: TIPOS[tipo][0], titulo: '', total: 0, contagem: '', texto: '', cortado: false, semTexto: false, imagens: 0, formulas: 0, trancado: false };
  if (tipo === 'pdf') {
    const pdf = require('./documentos/pdf').abrirPdf(b, { senha });
    r.titulo = /^(untitled|sem t[ií]tulo|\(anonymous\)|microsoft word - .*)$/i.test(pdf.titulo) ? '' : pdf.titulo;
    r.total = pdf.total;
    r.trancado = pdf.trancado;
    const folhas = [];
    let letras = 0;
    let uteis = 0;
    let mudas = 0;
    let ate = Date.now() + LIMITES.fatiaMs;
    for (let i = 1; i <= pdf.total; i++) {
      if (Date.now() > ate) { yield (i - 1) / pdf.total; ate = Date.now() + LIMITES.fatiaMs; }
      let p;
      try { p = pdf.pagina(i); } catch (e) { if (!uteis) throw e; r.cortado = true; break; } // o que já foi lido fica
      mudas += p.mudas;
      p.uteis = p.texto.replace(/\s+/g, '').length;
      uteis += p.uteis;
      folhas.push(p);
      letras += p.texto.length + 24;
      if (letras > maxLetras) { r.cortado = i < pdf.total; break; }
    }
    const { nasImagens, soLegendas } = olharFolhas(folhas);
    r.imagens = nasImagens.size;
    r.formulas = folhas.filter((p) => p.contas >= CONTAS).length;
    r.semTexto = !uteis || mudas > uteis || soLegendas;
    r.texto = folhas.map((p, i) => `— página ${i + 1} de ${pdf.total} —\n${p.texto}${nasImagens.has(p) ? (p.texto ? '\n(o resto da página é imagem)' : '(só imagem)') : p.texto ? '' : '(sem texto)'}`).join('\n\n');
  } else if (tipo === 'rtf') r.texto = require('./documentos/rtf').rtfParaTexto(b, maxLetras);
  else if (tipo === 'html') { const h = require('./documentos/marcacao').htmlParaTexto(textoPuro(b), maxLetras); r.texto = h.texto; r.titulo = h.titulo; } else if (tipo === 'texto') r.texto = textoPuro(b).replace(/\r\n?/g, '\n');
  else {
    const O = require('./documentos/office');
    yield 0.1;
    const x = O.lerOffice(O.abrirZip(b), tipo);
    Object.assign(r, { texto: x.texto, titulo: x.titulo || '', total: x.total || 0, cortado: Boolean(x.cortado) });
  }
  if (r.texto.length > maxLetras) { r.texto = r.texto.slice(0, maxLetras); r.cortado = true; }
  r.texto = require('./documentos/marcacao').semPilhaDeAcentos(r.texto);
  r.contagem = quantos(tipo, r.total);
  if (!r.texto.trim() && tipo !== 'pdf') r.semTexto = true;
  return r;
}

module.exports = { lerDocumento, lerAgora, tipoDoDocumento, textoPuro, TIPOS, LIMITES };
