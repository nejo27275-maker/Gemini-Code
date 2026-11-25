// src/conversas.js (v0.65.0) — as conversas do site guardadas, como no ChatGPT: a lista do lado (as de hoje, de ontem,
// as antigas), abrir uma antiga e continuar, começar outra, renomear, fixar, buscar, exportar e apagar.
//  - Onde: ~/.gemini-code/conversas (CONVERSAS_DIR, em PROTECTED_DIRS e SECRET_DIRS): um arquivo por conversa
//    (<id>.json, com o histórico do modelo) e o índice.json (o que a lista mostra). Gravação atômica, 0600.
//  - As fotos não ficam aqui: o runOnce já devolve o histórico sem elas (src/imagens.js). Os turnos com mídia guardam o
//    CAMINHO dos arquivos; ao reabrir, o site registra de novo (as mesmas checagens: tipo, não secreto, não protegido).
//  - Limites: MAX_BYTES por conversa (o começo sai, por mensagens inteiras, com um aviso) e MAX_CONVERSAS (as mais
//    antigas não fixadas saem).
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ID_OK = /^c_[a-z0-9]{6,12}_[a-f0-9]{8}$/;
const MAX_CONVERSAS = 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_TITULO = 80;
const AVISO_CORTE = '[...histórico do meio da conversa foi omitido para caber: as primeiras mensagens ficaram de fora]';

// numa linha só (título, nome): também sem os controles C0 (o ESC de uma sequência de terminal, o NUL, o BEL)
// eslint-disable-next-line no-control-regex
const C0 = /[\u0000-\u001f\u007f]/g;
const limpar = (t, max) => require('./ui/textoSeguro').semControlesInvisiveis(String(t ?? '')).replace(C0, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O título de uma conversa nova: a primeira mensagem, cortada numa palavra. */
function tituloDe(texto) {
  const t = limpar(texto, 400);
  if (!t) return 'Conversa';
  if (t.length <= 60) return t;
  const corte = t.slice(0, 60);
  const espaco = corte.lastIndexOf(' ');
  return `${(espaco > 30 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:!?-]+$/, '')}…`;
}

const historicoOk = (h) => Array.isArray(h) && h.every((m) => m && typeof m === 'object' && ['user', 'model'].includes(m.role) && Array.isArray(m.parts));

/** O que a pessoa escreveu (o texto das mensagens dela), para a prévia e a busca. */
function falasDaPessoa(historico) {
  const out = [];
  for (const m of historico) {
    if (m.role !== 'user' || m.parts.some((p) => p && p.functionResponse)) continue;
    // v0.74.0: só o que a pessoa escreveu (o pedido melhorado que foi junto para a IA fica de fora)
    const t = require('./site/publico/melhorar-nucleo').separar(m.parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join(' ')).original;
    if (t.trim() && !t.startsWith('[')) out.push(t);
  }
  return out;
}

/**
 * Corta o começo de um histórico grande demais, por mensagens inteiras: o novo começo é sempre uma fala da pessoa (nunca
 * o resultado de uma ferramenta sem a chamada dela), com o aviso do corte na frente.
 */
function encurtar(historico, maxBytes = MAX_BYTES) {
  let h = historico;
  const tamanho = (x) => Buffer.byteLength(JSON.stringify(x));
  if (tamanho(h) <= maxBytes) return { historico: h, cortada: false };
  const inicioDeFala = (m) => m.role === 'user' && !m.parts.some((p) => p && p.functionResponse) && m.parts.some((p) => p && typeof p.text === 'string');
  while (h.length > 2 && tamanho(h) > maxBytes) {
    let i = 1;
    while (i < h.length && !inicioDeFala(h[i])) i++;
    if (i >= h.length) break;
    h = h.slice(i);
  }
  return { historico: [{ role: 'user', parts: [{ text: AVISO_CORTE }] }, { role: 'model', parts: [{ text: 'Certo.' }] }, ...h], cortada: true };
}

/**
 * @param {{ pasta?: string, agora?: () => Date, maxConversas?: number }} [o]
 */
function criarStore({ pasta = null, agora = () => new Date(), maxConversas = MAX_CONVERSAS } = {}) {
  const dir = () => pasta || require('./config').CONVERSAS_DIR;
  const arquivoIndice = () => path.join(dir(), 'indice.json');
  const arquivoDe = (id) => path.join(dir(), `${id}.json`);

  /** A pasta: criada se faltar; nunca através de um link (a gravação iria para outro lugar). */
  function garantirPasta() {
    let st = null;
    try { st = fs.lstatSync(dir()); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!st) { fs.mkdirSync(dir(), { recursive: true, mode: 0o700 }); return; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw Object.assign(new Error('a pasta das conversas não é uma pasta comum (é um link?)'), { status: 409 });
  }
  function lerArquivo(p, max) {
    const st = fs.lstatSync(p);
    if (!st.isFile() || st.size > max) throw new Error('arquivo de conversa inválido');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  function gravar(p, valor) {
    garantirPasta();
    const tmp = `${p}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(valor), { mode: 0o600 });
    fs.renameSync(tmp, p);
  }

  function entradaDe(c) {
    const falas = falasDaPessoa(c.historico);
    return {
      id: c.id, titulo: c.titulo, aliado: c.aliado || null, criadaEm: c.criadaEm, atualizadaEm: c.atualizadaEm,
      fixada: Boolean(c.fixada), mensagens: falas.length, previa: limpar(falas.join(' · '), 400),
    };
  }
  /** O índice; se sumiu ou estragou, é refeito a partir dos arquivos das conversas. */
  function lerIndice() {
    try {
      const d = lerArquivo(arquivoIndice(), 16 * 1024 * 1024);
      if (d && d.versao === 1 && Array.isArray(d.conversas)) return d.conversas.filter((e) => e && ID_OK.test(String(e.id)));
    } catch { /* refaz abaixo */ }
    let nomes;
    try { nomes = fs.readdirSync(dir()).filter((n) => /^c_[a-z0-9_]+\.json$/.test(n)); } catch { return []; }
    const lista = [];
    for (const n of nomes) {
      try { const c = validar(lerArquivo(path.join(dir(), n), 64 * 1024 * 1024)); if (c) lista.push(entradaDe(c)); } catch { /* arquivo estragado: fica de fora */ }
    }
    if (lista.length) { try { gravar(arquivoIndice(), { versao: 1, conversas: lista }); } catch { /* sem gravar: a lista ainda aparece */ } }
    return lista;
  }
  const gravarIndice = (lista) => gravar(arquivoIndice(), { versao: 1, conversas: lista });

  function validar(c) {
    if (!c || typeof c !== 'object' || !ID_OK.test(String(c.id)) || !historicoOk(c.historico)) return null;
    return {
      id: c.id, titulo: limpar(c.titulo, MAX_TITULO) || 'Conversa', aliado: typeof c.aliado === 'string' ? limpar(c.aliado, 80) : null,
      criadaEm: String(c.criadaEm || ''), atualizadaEm: String(c.atualizadaEm || ''), fixada: Boolean(c.fixada),
      historico: c.historico,
      turnos: (Array.isArray(c.turnos) ? c.turnos : []).filter((t) => t && typeof t.texto === 'string').slice(-200).map((t) => ({
        texto: t.texto, sufixo: typeof t.sufixo === 'string' ? t.sufixo : '',
        anexos: (Array.isArray(t.anexos) ? t.anexos : []).filter((x) => typeof x === 'string').slice(0, 20),
        gerados: (Array.isArray(t.gerados) ? t.gerados : []).filter((x) => typeof x === 'string').slice(0, 20),
      })),
      ...(c.cortada ? { cortada: true } : {}),
    };
  }

  /** A lista (as fixadas primeiro, depois a mais recente); `busca` olha o título e o que a pessoa escreveu. */
  function listar({ busca = '', limite = maxConversas } = {}) {
    const termo = semAcento(limpar(busca, 100));
    return lerIndice()
      .filter((e) => !termo || semAcento(`${e.titulo} ${e.previa || ''}`).includes(termo))
      .sort((a, b) => (Number(b.fixada) - Number(a.fixada)) || String(b.atualizadaEm).localeCompare(String(a.atualizadaEm)))
      .slice(0, limite);
  }

  function abrir(id) {
    if (!ID_OK.test(String(id))) throw Object.assign(new Error('id de conversa inválido'), { status: 400 });
    let c;
    try { c = validar(lerArquivo(arquivoDe(id), 64 * 1024 * 1024)); } catch { c = null; }
    if (!c) throw Object.assign(new Error('essa conversa não existe mais'), { status: 404 });
    return c;
  }

  /**
   * Guarda (nova, com `id` null, ou a mesma). Devolve a entrada da lista. O título fica o que já era (a pessoa pode
   * ter renomeado); numa nova, vem de `titulo`.
   */
  function salvar(id, { historico, turnos = [], aliado = null, titulo = null } = {}) {
    if (!historicoOk(historico)) throw new Error('histórico inválido');
    const lista = lerIndice();
    const quando = agora().toISOString();
    let anterior = null;
    if (id) {
      if (!ID_OK.test(String(id))) throw new Error('id de conversa inválido');
      try { anterior = abrir(id); } catch { anterior = null; }
    }
    const novoId = anterior ? anterior.id : `c_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    const { historico: h, cortada } = encurtar(historico);
    const conversa = {
      versao: 1, id: novoId,
      titulo: anterior ? anterior.titulo : (limpar(titulo, MAX_TITULO) || 'Conversa'),
      aliado: aliado ? limpar(aliado, 80) : null,
      criadaEm: anterior ? anterior.criadaEm : quando, atualizadaEm: quando,
      fixada: anterior ? anterior.fixada : false,
      historico: h, turnos: Array.isArray(turnos) ? turnos.slice(-200) : [],
      ...(cortada || (anterior && anterior.cortada) ? { cortada: true } : {}),
    };
    gravar(arquivoDe(novoId), conversa);
    const entrada = entradaDe(conversa);
    let nova = lista.filter((e) => e.id !== novoId);
    nova.push(entrada);
    // muitas: as mais antigas que não estão fixadas saem
    if (nova.length > maxConversas) {
      const sobrando = nova.filter((e) => !e.fixada && e.id !== novoId).sort((a, b) => String(a.atualizadaEm).localeCompare(String(b.atualizadaEm)));
      const sair = new Set(sobrando.slice(0, nova.length - maxConversas).map((e) => e.id));
      for (const x of sair) { try { fs.unlinkSync(arquivoDe(x)); } catch { /* já saiu */ } }
      nova = nova.filter((e) => !sair.has(e.id));
    }
    gravarIndice(nova);
    return entrada;
  }

  function mudar(id, fn) {
    const c = abrir(id);
    const novo = fn(c);
    gravar(arquivoDe(c.id), { versao: 1, ...novo });
    const entrada = entradaDe(novo);
    gravarIndice([...lerIndice().filter((e) => e.id !== c.id), entrada]);
    return entrada;
  }
  function renomear(id, titulo) {
    const t = limpar(titulo, MAX_TITULO);
    if (!t) throw Object.assign(new Error('o nome não pode ficar vazio'), { status: 400 });
    return mudar(id, (c) => ({ ...c, titulo: t }));
  }
  const fixar = (id, sim = true) => mudar(id, (c) => ({ ...c, fixada: Boolean(sim) }));

  function apagar(id) {
    if (!ID_OK.test(String(id))) throw Object.assign(new Error('id de conversa inválido'), { status: 400 });
    const lista = lerIndice();
    const existia = lista.some((e) => e.id === id) || fs.existsSync(arquivoDe(id));
    if (!existia) throw Object.assign(new Error('essa conversa não existe mais'), { status: 404 });
    try { fs.unlinkSync(arquivoDe(id)); } catch { /* já saiu */ }
    gravarIndice(lista.filter((e) => e.id !== id));
    return true;
  }

  return { listar, abrir, salvar, renomear, fixar, apagar, pasta: dir };
}

/** A conversa em Markdown (para exportar): as falas, sem resultados de ferramentas nem contexto interno. */
function paraMarkdown(conversa, mensagens) {
  const linhas = [`# ${conversa.titulo}`, '', `_${new Date(conversa.criadaEm).toLocaleString('pt-BR')}${conversa.aliado ? ` · com o aliado ${conversa.aliado}` : ''}_`, ''];
  for (const m of mensagens) {
    if (m.quem === 'voce') linhas.push('## Você', '', m.texto, '', ...(m.melhorado ? [`> Pedido melhorado: ${String(m.melhorado).replace(/\n/g, '\n> ')}`, ''] : []));
    else if (m.quem === 'agente') linhas.push('## Gemini Code', '', m.texto || '(usou ferramentas)', '');
    else linhas.push(`> ${m.texto}`, '');
  }
  return `${linhas.join('\n').trim()}\n`;
}

module.exports = { criarStore, tituloDe, encurtar, falasDaPessoa, paraMarkdown, ID_OK, MAX_CONVERSAS, MAX_BYTES, AVISO_CORTE };
