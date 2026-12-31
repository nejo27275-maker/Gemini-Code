// src/site/documentosDoSite.js (v0.116.0) — os documentos que a pessoa manda pelo chat do site do aparelho: abrir o que chegou (com a senha,
// se o PDF pedir) e o que vai de cada um no pedido à IA. O arquivo fica na pasta do projeto, como as fotos, e o agente lê o resto dele com o
// read_file. As regras são as da versão web (publico/documento-nucleo.js).
'use strict';

const fs = require('fs');
const N = require('./publico/documento-nucleo');
const D = require('../documentosNoDisco');

const MAX_DOCUMENTO = 100 * 1024 * 1024;
const MAX_DE_NOVO = 20000; // as partes de um documento de antes, para um aliado que não lê arquivos
const falha = (status, mensagem, mais) => Object.assign(new Error(mensagem), { status, ...mais });

/** A leitura (documentos.js) como a referência que o documento-nucleo.js conhece. */
const referencia = (r, mais) => ({ tipo: r.tipo, total: r.total, letras: r.texto.length, ver: r.semTexto, imagens: r.imagens, formulas: r.formulas, trancado: r.trancado, cortado: r.cortado, ...mais });

/**
 * Abre o arquivo que chegou (ainda no nome temporário); `ia`: quem responde agora, para o aviso. @returns {Promise<{ nome: string, sobre: string, aviso: string, r: object }>} `r`: o que o
 * leitor deu; o erro traz `status` e, num PDF com senha, `senha`: 'falta' ou 'errada'. Um texto com uma chave dentro é gravado de novo sem ela.
 */
async function abrirRecebido(tmp, { nome, senha = '', ia = 'gemini', signal }) {
  const bytes = await fs.promises.readFile(tmp);
  let r;
  try { r = await require('../documentosTrabalho').lerNoWorker(bytes, { nome, senha, signal }); } catch (e) {
    const codigo = e && e.codigo;
    if (codigo === 'senha' || codigo === 'senha-errada') throw falha(422, e.message, { senha: codigo === 'senha' ? 'falta' : 'errada' });
    throw falha(codigo === 'grande' ? 413 : codigo === 'parado' ? 499 : 415, codigo === 'nao-e' ? N.NAO_CONHECO : codigo ? e.message : 'não consegui abrir este documento');
  }
  if (r.semTexto && r.tipo !== 'pdf') throw falha(415, N.SEM_TEXTO);
  if (!r.semTexto && !r.texto.trim()) throw falha(415, 'este documento está vazio');
  const limpo = D.semChaves(r);
  if (limpo.tirou && ['texto', 'html'].includes(r.tipo)) await fs.promises.writeFile(tmp, limpo.texto);
  return {
    nome: N.nomeDoDocumento(nome || r.titulo, r.tipo), sobre: N.descrever(r), r: limpo,
    aviso: N.avisoDoEnvio(referencia(r), { tirou: limpo.tirou, ve: N.limitesDe(ia).pdf > 0 }),
  };
}

/** Cada documento lido: { x (a leitura, ou null), falta (por que não: mudou, sumiu, tem senha; ou a pessoa tocou em "Parar"), d (a referência), caminho }. */
async function lerTodos(docs, signal) {
  const lidos = [];
  for (const m of docs) {
    let x = null;
    let falta = 'sumiu';
    try { x = m.mudou ? null : await D.ler(m.caminho, { nome: m.nome, signal }); } catch (e) { if (e && e.codigo === 'parado') falta = 'coube'; }
    const r = x ? x.r : { tipo: N.tipoDoNome(m.nome) || 'texto', total: 0, texto: '', semTexto: false, imagens: 0, formulas: 0, trancado: false, cortado: false };
    lidos.push({ x, falta, caminho: m.caminho, d: referencia(r, { id: m.id, nome: m.nome, tamanho: m.tamanho }) });
  }
  return lidos;
}

/**
 * Os documentos no pedido. @param {{ id: string, caminho: string, nome: string, tamanho: number, mudou?: boolean }[]} docs os desta mensagem
 * @param {{ pedido: string, ia: string, relativo: (caminho: string) => string, leArquivos?: boolean, antigos?: object[] }} o `leArquivos`: quem
 *   responde tem o read_file (um aliado pode não ter: aí as partes que ele precisa vão de novo a cada pergunta); `antigos`: os documentos das
 *   mensagens de antes
 * @returns {Promise<{ texto: string, depois: string, pdfs: object[] }>} `texto`: vai depois da fala, fora do que a página mostra; `depois`: o que
 *   fica no lugar na conversa (um comprido que foi inteiro não vai de novo a cada mensagem); `pdfs`: os que a IA precisa ver
 */
async function noPedido(docs, { pedido, ia, relativo, leArquivos = true, antigos = [], signal }) {
  const T = require('../documentos/trechos');
  const limites = N.limitesDe(ia);
  const agora = [];
  const depois = [];
  const pdfs = [];
  const por = (texto, fica = texto) => { agora.push(texto); if (fica) depois.push(fica); };
  if (!leArquivos) {
    for (const { x, d } of await lerTodos(antigos, signal)) {
      const partes = x && d.letras > limites.inteiro ? T.relevantes(D.partesDe(x), pedido, Math.min(limites.partes, MAX_DE_NOVO)) : '';
      if (partes) por(N.blocoDeNovo(d, partes), '');
    }
  }
  const lidos = await lerTodos(docs, signal);
  const como = N.plano(lidos.map((l) => l.d), { pedido, novos: lidos.map((l) => l.d.id), limites });
  for (const { x, falta, d, caminho } of lidos) {
    const onde = leArquivos ? relativo(caminho) : '';
    const emPartes = () => {
      const { texto } = x.r;
      const blocos = D.partesDe(x);
      const fim = texto.lastIndexOf('\n', limites.comeco);
      return N.blocoComprido(d, {
        comeco: texto.slice(0, fim > limites.comeco / 2 ? fim : limites.comeco), mapa: T.mapa(blocos, limites.mapa, { comLinhas: leArquivos }), partes: T.relevantes(blocos, pedido, limites.partes),
        como: onde ? `O arquivo é "${onde}": read_file lê as outras partes (start_line) e search_files procura nele.` : '',
      });
    };
    const oTexto = () => (d.letras > limites.inteiro ? emPartes() : N.blocoInteiro(d, x.r.texto));
    const qual = x ? como.get(d.id) : falta;
    if (qual === 'pdf') {
      pdfs.push({ inlineData: { mimeType: 'application/pdf', data: fs.readFileSync(caminho).toString('base64') } });
      por(N.comOPdf(d), d.ver ? N.soONome(d, 'visto', onde) : oTexto()); // (o arquivo só vai desta vez; o texto que ele tem fica na conversa)
    } else if (qual === 'inteiro') por(N.blocoInteiro(d, x.r.texto), oTexto());
    else por(qual === 'partes' ? emPartes() : N.soONome(d, qual, onde));
  }
  if (!agora.length) return { texto: '', depois: '', pdfs };
  const juntos = agora.join('\n\n');
  // com muito texto no meio, a pergunta volta no fim
  const lembrar = juntos.length > 3000 && pedido.trim() ? `\n\n[A pessoa escreveu, no começo desta mensagem: "${pedido.replace(/\s+/g, ' ').trim().slice(0, 400)}". Responda a isso.]` : '';
  return { texto: `\n\n${juntos}${lembrar}`, depois: depois.length ? `\n\n${depois.join('\n\n')}` : '', pdfs };
}

/** "PDF, 12 páginas", como estava quando o documento foi mandado (uma conversa reaberta), ou só o tipo pelo nome. */
function sobreNaConversa(historico, nome) {
  const marca = `${N.MARCA.trim()} "${nome}" (`;
  for (const m of [...historico].reverse()) {
    for (const p of m && m.role === 'user' && Array.isArray(m.parts) ? m.parts : []) {
      const i = p && typeof p.text === 'string' ? p.text.indexOf(marca) : -1;
      if (i >= 0) return p.text.slice(i + marca.length, i + marca.length + 60).split(')')[0];
    }
  }
  return N.descrever({ tipo: N.tipoDoNome(nome), total: 0 });
}

module.exports = { abrirRecebido, noPedido, sobreNaConversa, MAX_DOCUMENTO };
