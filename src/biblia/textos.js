// src/biblia/textos.js (v0.62.0) — as traduções instaladas neste aparelho (~/.gemini-code/biblia/textos/<id>/):
// importar (um ZIP com os livros em USFM, uma pasta, um arquivo USFM ou VPL), baixar a Bíblia Livre do eBible.org
// (licença aberta: CC BY 4.0), ler um capítulo ou um trecho e buscar.
//  - O texto de fora passa por src/biblia/formatos.js (só o texto dos versículos, números limitados).
//  - Gravar é atômico: tudo vai para uma pasta temporária e só então troca de nome.
//  - Baixar: um endereço fixo, só https e só o eBible.org nos redirecionamentos, com prazo e teto de tamanho.
// O gemini-code não traz texto bíblico no código: cada tradução tem dono e licença, e a pessoa escolhe a dela.
// v0.101.0: ler e buscar rodam sobre uma "loja" (criarLeitura), e ler os arquivos e montar a tradução são puros
// (livrosDosDocumentos, montarTraducao): o mesmo código na versão web, onde a loja é o cofre do navegador
// (src/web/publico/biblia-web.js). Aqui a loja é o disco.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { POR_ID, CANON_73, lerReferencia, formatarReferencia, normalizar } = require('./livros');
const formatos = require('./formatos');

const ID_OK = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_ARQUIVO = 60 * 1024 * 1024;
const MAX_LIVRO = 8 * 1024 * 1024;
const MAX_ENTRADAS = 400;

// A Bíblia Livre (Diego Santos, Mario Sérgio e Marco Teles): Creative Commons Atribuição 4.0 (pode copiar e
// distribuir citando a fonte e os autores; mudanças marcadas). Tiramos as notas e os títulos: isso fica dito.
const BIBLIA_LIVRE = Object.freeze({
  id: 'blivre',
  nome: 'Bíblia Livre',
  abreviacao: 'BLIVRE',
  licenca: 'Creative Commons Atribuição 4.0 (CC BY 4.0)',
  atribuicao: 'Bíblia Livre © Diego Santos, Mario Sérgio e Marco Teles — CC BY 4.0, ebible.org/porbr2018. Aqui sem as notas e os títulos de seção.',
  fonte: 'https://ebible.org/porbr2018/',
  url: 'https://ebible.org/Scriptures/porbr2018_usfm.zip',
});

const pastaTextos = () => path.join(require('../config').BIBLIA_DIR, 'textos');

function comStatus(status, msg) { return Object.assign(new Error(msg), { status }); }

/** Lê um JSON nosso: arquivo comum (não link), com teto. */
function lerJson(p, max = MAX_LIVRO * 2) {
  const st = fs.lstatSync(p);
  if (!st.isFile() || st.size > max) throw new Error('arquivo da Bíblia inválido');
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

// ---------------------------------------------------------------------------
// Ler e buscar, sobre uma loja (no Node, o disco; na versão web, o cofre do navegador)
// ---------------------------------------------------------------------------
const SEM_TRADUCAO = 'a Bíblia ainda não está instalada neste aparelho. Rode: gemini-code biblia baixar (Bíblia Livre, licença aberta), ou importe uma tradução: gemini-code biblia importar ARQUIVO';

/** A Bíblia Livre primeiro; as outras pelo id. */
const ordenar = (lista) => lista.sort((a, b) => (a.id === BIBLIA_LIVRE.id ? -1 : b.id === BIBLIA_LIVRE.id ? 1 : a.id.localeCompare(b.id)));

/**
 * v0.101.0: ler, buscar e achar as traduções sobre uma loja: `metas()` (a meta de cada tradução instalada) e
 * `livro(meta, id)` (os dados guardados de um livro: { id, nome, capitulos }; lança se não abre). Tudo sem esperar: a
 * versão web traz o texto do cofre para a memória antes de chamar. `semTraducao`: a frase de quando não há nenhuma (diz
 * como instalar ali). @returns {{ traducoes, traducao, ler, buscar, limparCache }}
 */
function criarLeitura({ metas, livro: lerLivro, semTraducao = SEM_TRADUCAO }) {
  /** As traduções instaladas (a "meta" de cada uma), a Bíblia Livre primeiro. */
  const traducoes = () => ordenar([...metas()]);

  /** A tradução pedida (ou a primeira instalada). Lança uma frase clara quando não há nenhuma. */
  function traducao(id = null) {
    const lista = traducoes();
    if (!lista.length) throw comStatus(404, semTraducao);
    if (id === null || id === undefined || id === '') return lista[0];
    const pedido = typeof id === 'string' ? id : ''; // um valor de fora que não é texto não acha nada (e não quebra)
    const t = lista.find((x) => x.id === pedido);
    if (!t) throw comStatus(404, `tradução "${pedido.slice(0, 40)}" não instalada (instaladas: ${lista.map((x) => x.id).join(', ')})`);
    return t;
  }

  // os livros abertos ficam na memória (os últimos), já que ler um capítulo atrás do outro é o normal
  const cacheLivros = new Map();
  function livroInstalado(meta, idLivro) {
    if (!meta.livros.some((l) => l.id === idLivro)) return null;
    const chave = `${meta.id}/${idLivro}/${meta.versao || ''}`;
    if (cacheLivros.has(chave)) return cacheLivros.get(chave);
    const dados = lerLivro(meta, idLivro);
    if (!dados || dados.id !== idLivro || !Array.isArray(dados.capitulos)) throw new Error(`o livro ${idLivro} está corrompido: importe a tradução de novo`);
    cacheLivros.set(chave, dados);
    if (cacheLivros.size > 12) cacheLivros.delete(cacheLivros.keys().next().value);
    return dados;
  }

  /**
   * Um capítulo inteiro, ou um trecho dele. @returns {{ referencia, livro, capitulo, versos: {n, t}[], traducao, anterior, proximo }}
   */
  function ler(refOuTexto, { traducao: idTraducao = null, maxVersos = 200 } = {}) {
    const ref = typeof refOuTexto === 'string' ? lerReferencia(refOuTexto) : refOuTexto;
    if (!ref || !POR_ID.has(ref.livro)) throw comStatus(400, 'referência inválida');
    const meta = traducao(idTraducao);
    const dados = livroInstalado(meta, ref.livro);
    if (!dados) throw comStatus(404, `${POR_ID.get(ref.livro).nome} não está nesta tradução (${meta.nome})`);
    const cap = ref.capitulo || 1;
    const versos = dados.capitulos[cap - 1];
    if (!Array.isArray(versos) || !versos.length) throw comStatus(404, `${POR_ID.get(ref.livro).nome} ${cap} não está nesta tradução (${meta.nome})`);
    const de = ref.inicio || 1;
    const ate = ref.fim || (ref.inicio ? ref.inicio : versos.length);
    if (de > versos.length) throw comStatus(404, `${POR_ID.get(ref.livro).nome} ${cap} tem ${versos.length} versículos`);
    const lista = [];
    for (let v = de; v <= Math.min(ate, versos.length) && lista.length < maxVersos; v++) if (typeof versos[v - 1] === 'string') lista.push({ n: v, t: versos[v - 1] });
    return {
      referencia: formatarReferencia({ livro: ref.livro, capitulo: cap, inicio: ref.inicio ? de : null, fim: ref.inicio && ate > de ? Math.min(ate, versos.length) : null }),
      livro: ref.livro, capitulo: cap, versos: lista,
      traducao: { id: meta.id, nome: meta.nome, abreviacao: meta.abreviacao, atribuicao: meta.atribuicao },
      anterior: vizinho(meta, ref.livro, cap, -1), proximo: vizinho(meta, ref.livro, cap, 1),
    };
  }

  /** O capítulo antes/depois (atravessando livros, na ordem da Bíblia), entre os que estão instalados e têm texto. */
  function vizinho(meta, livro, cap, passo) {
    const instalados = CANON_73.filter((id) => meta.livros.some((l) => l.id === id));
    const caps = (id) => (meta.livros.find((l) => l.id === id) || {}).capitulos || 0;
    const temTexto = (id, c) => { const d = livroInstalado(meta, id); return Boolean(d && Array.isArray(d.capitulos[c - 1]) && d.capitulos[c - 1].length); };
    let i = instalados.indexOf(livro);
    let c = cap + passo;
    for (let voltas = 0; voltas < 2000 && i >= 0 && i < instalados.length; voltas++) {
      if (c >= 1 && c <= caps(instalados[i])) {
        if (temTexto(instalados[i], c)) return { livro: instalados[i], capitulo: c };
        c += passo;
        continue;
      }
      i += passo;
      if (i < 0 || i >= instalados.length) return null;
      c = passo > 0 ? 1 : caps(instalados[i]);
    }
    return null;
  }

  /**
   * Busca uma palavra ou expressão (sem diferença de acento e maiúscula). @returns {{ resultados: {referencia, livro, capitulo, verso, trecho}[], total, traducao }}
   */
  function buscar(termo, { traducao: idTraducao = null, livro = null, max = 50 } = {}) {
    const alvo = normalizar(termo).replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (alvo.length < 2) throw comStatus(400, 'escreva pelo menos 2 letras para buscar');
    if (alvo.length > 100) throw comStatus(400, 'busca longa demais');
    const meta = traducao(idTraducao);
    const ids = livro ? [livro] : CANON_73.filter((id) => meta.livros.some((l) => l.id === id));
    // começo de palavra: "amor" acha "amor" e "amores", mas não "clamor"
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${alvo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');
    const resultados = [];
    let total = 0;
    for (const id of ids) {
      const dados = livroInstalado(meta, id);
      if (!dados) continue;
      dados.capitulos.forEach((versos, ci) => {
        versos.forEach((t, vi) => {
          if (typeof t !== 'string') return;
          const norm = normalizar(t);
          const m = re.exec(norm);
          if (!m) return;
          total++;
          if (resultados.length >= max) return;
          const pos = m.index + m[1].length;
          const ini = Math.max(0, pos - 60);
          const trecho = `${ini > 0 ? '…' : ''}${t.slice(ini, pos + alvo.length + 80).trim()}${pos + alvo.length + 80 < t.length ? '…' : ''}`;
          resultados.push({ referencia: formatarReferencia({ livro: id, capitulo: ci + 1, inicio: vi + 1 }), livro: id, capitulo: ci + 1, verso: vi + 1, trecho });
        });
      });
    }
    return { resultados, total, traducao: { id: meta.id, nome: meta.nome } };
  }

  return { traducoes, traducao, ler, buscar, limparCache: () => cacheLivros.clear() };
}

// A loja do disco: ~/.gemini-code/biblia/textos/<id>/meta.json e um <LIVRO>.json por livro
const doDisco = criarLeitura({
  metas() {
    let nomes;
    try { nomes = fs.readdirSync(pastaTextos(), { withFileTypes: true }).filter((d) => d.isDirectory() && ID_OK.test(d.name)).map((d) => d.name); } catch { return []; }
    const out = [];
    for (const n of nomes) {
      try {
        const m = lerJson(path.join(pastaTextos(), n, 'meta.json'), 256 * 1024);
        if (m && m.id === n && Array.isArray(m.livros)) out.push(m);
      } catch { /* tradução quebrada: fica de fora */ }
    }
    return out;
  },
  livro: (meta, idLivro) => lerJson(path.join(pastaTextos(), meta.id, `${idLivro}.json`)),
});
const { traducoes, traducao, ler, buscar } = doDisco;

// ---------------------------------------------------------------------------
// Importar
// ---------------------------------------------------------------------------
/** Os textos de dentro do que a pessoa deu: um ZIP (na memória), uma pasta (sem seguir links) ou um arquivo. */
function documentosDe({ caminho = null, dados = null }) {
  const docs = [];
  const daZip = (buf) => {
    const { ArquivoNaMemoria } = require('../reversa/arquivo');
    const zip = require('../reversa/zip');
    const arq = new ArquivoNaMemoria('biblia.zip', buf);
    const lista = zip.lerZip(arq);
    let soma = 0;
    for (const e of lista.entradas.slice(0, MAX_ENTRADAS)) {
      if (e.pasta || !/\.(usfm|sfm|ptx|txt|vpl)$/i.test(e.nome) || e.tamanho > MAX_LIVRO) continue;
      // v0.101.0: um teto para o total descompactado (400 entradas de 8 MB não são uma Bíblia); o mesmo da versão web
      if (soma + e.tamanho > 2 * MAX_ARQUIVO) throw comStatus(413, 'o ZIP descompactado passa do teto: não é o arquivo de uma Bíblia');
      soma += e.tamanho;
      docs.push({ nome: e.nome, texto: zip.extrair(arq, e, { max: MAX_LIVRO }).toString('utf8') });
    }
  };
  if (dados) {
    if (dados.length > MAX_ARQUIVO) throw comStatus(413, 'arquivo grande demais (até 60 MB)');
    if (dados[0] === 0x50 && dados[1] === 0x4b) daZip(dados); else docs.push({ nome: 'texto', texto: dados.toString('utf8') });
    return docs;
  }
  const st = fs.lstatSync(caminho);
  if (st.isSymbolicLink()) throw comStatus(400, 'é um link simbólico: aponte para o arquivo de verdade');
  if (st.isDirectory()) {
    for (const d of fs.readdirSync(caminho, { withFileTypes: true }).slice(0, MAX_ENTRADAS)) {
      if (!d.isFile() || !/\.(usfm|sfm|ptx|txt|vpl)$/i.test(d.name)) continue;
      const p = path.join(caminho, d.name);
      if (fs.statSync(p).size > MAX_LIVRO) continue;
      docs.push({ nome: d.name, texto: fs.readFileSync(p, 'utf8') });
    }
    return docs;
  }
  if (!st.isFile()) throw comStatus(400, 'não é um arquivo comum');
  if (st.size > MAX_ARQUIVO) throw comStatus(413, 'arquivo grande demais (até 60 MB)');
  return documentosDe({ dados: fs.readFileSync(caminho) });
}

const NAO_ACHEI = 'não achei texto bíblico no arquivo (o gemini-code lê USFM, em ZIP, pasta ou arquivo, e VPL)';

/**
 * v0.101.0 (era o começo do importar): os livros dos textos lidos ({ nome, texto }[]), um USFM por livro ou um VPL com
 * vários; o primeiro de cada livro fica. Puro. @returns {Map<string, object>} lança quando não acha nenhum livro
 */
function livrosDosDocumentos(docs) {
  const livros = new Map();
  for (const doc of docs) {
    if (formatos.ehUsfm(doc.texto)) {
      const l = formatos.lerUsfm(doc.texto);
      if (l && !livros.has(l.id)) livros.set(l.id, l);
    } else if (formatos.ehVpl(doc.texto)) {
      for (const [lid, l] of formatos.lerVpl(doc.texto)) if (!livros.has(lid)) livros.set(lid, l);
    }
  }
  if (!livros.size) throw comStatus(400, NAO_ACHEI);
  return livros;
}

/**
 * v0.101.0 (era o meio do importar): a tradução pronta para guardar — os livros no formato guardado (na ordem da
 * Bíblia, só os que têm versículos) e a meta, com o que veio de fora limpo. Puro (o Node grava no disco; a versão web,
 * no cofre). @returns {{ meta: object, livros: Map<string, object> }}
 */
function montarTraducao(livros, meta) {
  const id = (meta && typeof meta.id === 'string' ? meta.id : '').toLowerCase(); // um valor de fora que não é texto não vira id
  if (!ID_OK.test(id)) throw comStatus(400, 'o id da tradução é de 1 a 40 letras minúsculas, números ou "-" (ex.: blivre)');
  const limpa = (t, max) => require('../ui/textoSeguro').semControlesInvisiveis(typeof t === 'string' ? t : '').replace(/\s+/g, ' ').trim().slice(0, max);
  const guardados = new Map();
  const resumo = [];
  let versos = 0;
  for (const lid of CANON_73) {
    const l = livros.get(lid);
    if (!l) continue;
    const g = formatos.paraGuardar(l);
    const n = g.capitulos.reduce((a, vs) => a + vs.filter((x) => typeof x === 'string').length, 0);
    if (!n) continue;
    guardados.set(lid, g);
    resumo.push({ id: lid, capitulos: g.capitulos.length, versos: n });
    versos += n;
  }
  // livros sem nenhum versículo (só títulos, por exemplo) não fazem uma tradução: nada fica instalado pela metade
  if (!versos) throw comStatus(400, NAO_ACHEI);
  return {
    livros: guardados,
    meta: {
      id, nome: limpa(meta.nome, 80) || id, abreviacao: limpa(meta.abreviacao, 20) || id.toUpperCase(),
      licenca: limpa(meta.licenca, 200) || 'não informada (confira se você pode usar esta tradução)',
      atribuicao: limpa(meta.atribuicao, 400) || '', fonte: limpa(meta.fonte, 300) || '',
      livros: resumo, versos, importadaEm: new Date().toISOString(), versao: crypto.randomBytes(6).toString('hex'),
    },
  };
}

/**
 * Importa uma tradução. @param {{ caminho?: string, dados?: Buffer }} entrada
 * @param {{ id: string, nome?: string, abreviacao?: string, licenca?: string, atribuicao?: string, fonte?: string, substituir?: boolean }} meta
 * @returns {object} a meta gravada
 */
function importar(entrada, meta) {
  const id = (meta && typeof meta.id === 'string' ? meta.id : '').toLowerCase(); // um valor de fora que não é texto não vira id
  if (!ID_OK.test(id)) throw comStatus(400, 'o id da tradução é de 1 a 40 letras minúsculas, números ou "-" (ex.: blivre)');
  const pronta = montarTraducao(livrosDosDocumentos(documentosDe(entrada)), { ...meta, id });
  const base = pastaTextos();
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  const final = path.join(base, id);
  const existe = fs.existsSync(final);
  if (existe && !meta.substituir) throw comStatus(409, `já existe a tradução "${id}" (use --substituir para trocar)`);
  const tmp = path.join(base, `.${id}.${process.pid}.${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(tmp, { mode: 0o700 });
  try {
    for (const [lid, g] of pronta.livros) fs.writeFileSync(path.join(tmp, `${lid}.json`), JSON.stringify(g), { mode: 0o600 });
    fs.writeFileSync(path.join(tmp, 'meta.json'), JSON.stringify(pronta.meta, null, 2), { mode: 0o600 });
    if (existe) {
      const velho = `${final}.velho-${process.pid}`;
      require('../trocarArquivo').trocarArquivo(final, velho);
      require('../trocarArquivo').trocarArquivo(tmp, final);
      fs.rmSync(velho, { recursive: true, force: true });
    } else require('../trocarArquivo').trocarArquivo(tmp, final);
    doDisco.limparCache();
    return pronta.meta;
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** Remove uma tradução instalada. */
function remover(id) {
  const t = traducao(id);
  fs.rmSync(path.join(pastaTextos(), t.id), { recursive: true, force: true });
  doDisco.limparCache();
  return t;
}

// ---------------------------------------------------------------------------
// Baixar a Bíblia Livre
// ---------------------------------------------------------------------------
const hostPermitido = (u) => u.protocol === 'https:' && (u.hostname === 'ebible.org' || u.hostname.endsWith('.ebible.org'));

/**
 * Baixa o ZIP da Bíblia Livre (USFM) do eBible.org e instala. Só o endereço fixo; redirecionamento só para o
 * eBible.org por https; prazo e teto de tamanho.
 * @param {{ fetch?: Function, signal?: AbortSignal, aoProgresso?: (baixados: number, total: number|null) => void, prazoMs?: number }} [o]
 */
async function baixarBibliaLivre({ fetch: buscarUrl = globalThis.fetch, signal, aoProgresso = () => {}, prazoMs = 180000, url = BIBLIA_LIVRE.url } = {}) {
  const ctrl = new AbortController();
  const relogio = setTimeout(() => ctrl.abort(), prazoMs);
  const aoParar = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', aoParar, { once: true }); }
  try {
    let atual = new URL(url);
    if (!hostPermitido(atual)) throw new Error('endereço fora do eBible.org');
    let res;
    for (let saltos = 0; ; saltos++) {
      res = await buscarUrl(atual.href, { redirect: 'manual', signal: ctrl.signal, headers: { accept: 'application/zip, application/octet-stream' } });
      if (res.status >= 300 && res.status < 400) {
        const destino = res.headers.get('location');
        if (!destino || saltos >= 4) throw new Error('o eBible.org redirecionou demais');
        const prox = new URL(destino, atual);
        if (!hostPermitido(prox)) throw new Error(`o download foi mandado para fora do eBible.org (${prox.hostname}): parei por segurança`);
        atual = prox;
        continue;
      }
      break;
    }
    if (!res.ok) throw new Error(`o eBible.org respondeu ${res.status}${res.status === 404 ? ' (o arquivo mudou de lugar?)' : ''}`);
    const total = Number(res.headers.get('content-length')) || null;
    if (total && total > MAX_ARQUIVO) throw new Error('o arquivo é grande demais');
    const partes = [];
    let baixados = 0;
    for await (const pedaco of res.body) {
      baixados += pedaco.length;
      if (baixados > MAX_ARQUIVO) throw new Error('o arquivo passou de 60 MB: parei');
      partes.push(Buffer.from(pedaco));
      aoProgresso(baixados, total);
    }
    const dados = Buffer.concat(partes);
    if (!(dados[0] === 0x50 && dados[1] === 0x4b)) throw new Error('o que veio não é um ZIP (o eBible.org mudou a página?)');
    const meta = { ...BIBLIA_LIVRE, substituir: true };
    delete meta.url;
    return importar({ dados }, meta);
  } catch (e) {
    if (ctrl.signal.aborted) throw Object.assign(new Error(signal && signal.aborted ? 'download parado' : 'o download passou do prazo'), { parado: Boolean(signal && signal.aborted) });
    throw e;
  } finally {
    clearTimeout(relogio);
    if (signal) signal.removeEventListener('abort', aoParar);
  }
}

module.exports = {
  traducoes, traducao, ler, buscar, importar, remover, baixarBibliaLivre, BIBLIA_LIVRE, ID_OK, MAX_ARQUIVO,
  // v0.101.0: o que a versão web usa (o mesmo código, sobre o cofre do navegador)
  criarLeitura, livrosDosDocumentos, montarTraducao, SEM_TRADUCAO, MAX_LIVRO, MAX_ENTRADAS,
  _limparCache: () => doDisco.limparCache(),
};
