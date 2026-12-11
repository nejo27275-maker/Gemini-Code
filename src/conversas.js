// src/conversas.js (v0.65.0; v0.88.0: o núcleo comum, conversas-nucleo.js) — as conversas do site guardadas, como no ChatGPT: a lista do lado (as de hoje, de ontem,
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
// v0.88.0: o que não mexe no disco (o título, o corte, a lista, a busca, o que a página mostra e o Markdown) é o núcleo
// comum, o mesmo da versão web (que guarda cifrado no navegador)
const N = require('./site/publico/conversas-nucleo');

const { ID_OK, MAX_CONVERSAS, MAX_BYTES, MAX_TITULO, AVISO_CORTE, limpar, tituloDe, historicoOk, falasDaPessoa, encurtar, validar, entradaDe, paraMarkdown } = N;

/**
 * v0.91.0: o campo `conselho` do arquivo (a memória do último veredito, que o servidor calculou): o novo, nenhum (null)
 * ou, sem o campo, o que a conversa já tinha. Só passa o que o núcleo do conselho confere (lerMemoria).
 */
function memoriaDoConselho(conselho, anterior) {
  const m = conselho === undefined ? (anterior && anterior.conselho) : conselho;
  const ok = m ? require('./site/publico/conselho-nucleo').lerMemoria(m) : null;
  return ok ? { conselho: ok } : {};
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

  /** O índice; se sumiu ou estragou, é refeito a partir dos arquivos das conversas. */
  function lerIndice() {
    try {
      const d = lerArquivo(arquivoIndice(), 16 * 1024 * 1024);
      if (d && d.versao === 1 && Array.isArray(d.conversas)) return d.conversas.filter((e) => e && typeof e.id === 'string' && ID_OK.test(e.id));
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

  /** A lista (as fixadas primeiro, depois a mais recente); `busca` olha o título e o que a pessoa escreveu. */
  function listar({ busca = '', limite = maxConversas } = {}) {
    return N.filtrarLista(lerIndice(), { busca, limite });
  }

  function abrir(id) {
    if (typeof id !== 'string' || !ID_OK.test(id)) throw Object.assign(new Error('id de conversa inválido'), { status: 400 });
    let c;
    try { c = validar(lerArquivo(arquivoDe(id), 64 * 1024 * 1024)); } catch { c = null; }
    if (!c) throw Object.assign(new Error('essa conversa não existe mais'), { status: 404 });
    return c;
  }

  /**
   * Guarda (nova, com `id` null, ou a mesma). Devolve a entrada da lista. O título fica o que já era (a pessoa pode
   * ter renomeado); numa nova, vem de `titulo`.
   */
  function salvar(id, { historico, turnos = [], aliado = null, titulo = null, conselho } = {}) {
    if (!historicoOk(historico)) throw new Error('histórico inválido');
    const lista = lerIndice();
    const quando = agora().toISOString();
    let anterior = null;
    if (id) {
      if (typeof id !== 'string' || !ID_OK.test(id)) throw new Error('id de conversa inválido');
      try { anterior = abrir(id); } catch { anterior = null; }
    }
    const novoId = anterior ? anterior.id : N.novoId(crypto.randomBytes(4));
    const { historico: h, cortada } = encurtar(historico);
    const conversa = {
      versao: 1, id: novoId,
      titulo: anterior ? anterior.titulo : (limpar(titulo, MAX_TITULO) || 'Conversa'),
      aliado: aliado ? limpar(aliado, 80) : null,
      criadaEm: anterior ? anterior.criadaEm : quando, atualizadaEm: quando,
      fixada: anterior ? anterior.fixada : false,
      historico: h, turnos: Array.isArray(turnos) ? turnos.slice(-200) : [],
      ...(cortada || (anterior && anterior.cortada) ? { cortada: true } : {}),
      // v0.91.0: a memória do último veredito do conselho; sem `conselho`, fica a que a conversa já tinha (null tira)
      ...memoriaDoConselho(conselho, anterior),
    };
    gravar(arquivoDe(novoId), conversa);
    const entrada = entradaDe(conversa);
    // muitas: as mais antigas que não estão fixadas saem
    const { lista: nova, sair } = N.podar([...lista.filter((e) => e.id !== novoId), entrada], maxConversas, novoId);
    for (const x of sair) { try { fs.unlinkSync(arquivoDe(x)); } catch { /* já saiu */ } }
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
    if (typeof id !== 'string' || !ID_OK.test(id)) throw Object.assign(new Error('id de conversa inválido'), { status: 400 });
    const lista = lerIndice();
    const existia = lista.some((e) => e.id === id) || fs.existsSync(arquivoDe(id));
    if (!existia) throw Object.assign(new Error('essa conversa não existe mais'), { status: 404 });
    try { fs.unlinkSync(arquivoDe(id)); } catch { /* já saiu */ }
    gravarIndice(lista.filter((e) => e.id !== id));
    return true;
  }

  return { listar, abrir, salvar, renomear, fixar, apagar, pasta: dir };
}

module.exports = { criarStore, tituloDe, encurtar, falasDaPessoa, paraMarkdown, ID_OK, MAX_CONVERSAS, MAX_BYTES, AVISO_CORTE, MAX_TITULO, limpar, validar, entradaDe };
