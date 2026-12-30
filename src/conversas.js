// src/conversas.js (v0.65.0; v0.88.0: o núcleo comum, conversas-nucleo.js) — as conversas do site guardadas, como no ChatGPT: a lista do lado (as de hoje, de ontem,
// as antigas), abrir uma antiga e continuar, começar outra, renomear, fixar, buscar, exportar e apagar.
//  - Onde: ~/.gemini-code/conversas (CONVERSAS_DIR, em PROTECTED_DIRS e SECRET_DIRS): um arquivo por conversa
//    (<id>.json, com o histórico do modelo) e o índice.json (o que a lista mostra). Gravação atômica, 0600.
//  - As fotos não ficam aqui: o runOnce já devolve o histórico sem elas (src/imagens.js). Os turnos com mídia guardam o
//    CAMINHO dos arquivos; ao reabrir, o site registra de novo (as mesmas checagens: tipo, não secreto, não protegido).
//  - v0.107.0: outro programa pode escrever na mesma conversa (o widget do Android, com o site aberto): `versaoDe` diz se o
//    arquivo mudou, e `salvarTurno` junta o turno novo ao que está no disco em vez de passar por cima. As marcas
//    (marcas.json) dizem qual conversa é a do widget.
//  - Limites: MAX_BYTES por conversa (o começo sai, por mensagens inteiras, com um aviso) e MAX_CONVERSAS (as mais
//    antigas não fixadas saem).
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { trocarArquivo, apagarArquivo, passaLogo, dormir } = require('./trocarArquivo');
// v0.88.0: o que não mexe no disco (o título, o corte, a lista, a busca, o que a página mostra e o Markdown) é o núcleo
// comum, o mesmo da versão web (que guarda cifrado no navegador)
const N = require('./site/publico/conversas-nucleo');

// v0.107.0: os nomes que uma marca pode ter (quem continua sempre a mesma conversa)
const MARCAS = Object.freeze(['widget']);
// v0.107.0: a trava das gravações (o site e o widget podem gravar no mesmo instante): quanto se espera por ela, e a
// partir de quando ela é de um programa que fechou no meio
const ESPERA_TRAVA_MS = 3000;
const TRAVA_VELHA_MS = 10000;
/** A versão de um arquivo: cada gravação cria outro (o inode e a hora mudam; o rename não muda nenhum dos dois). */
const versaoDoStat = (st) => `${st.ino}-${st.mtimeNs}-${st.size}`;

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
    const versao = versaoDoStat(fs.lstatSync(tmp, { bigint: true })); // antes do rename: a do arquivo que ESTE programa escreveu
    try { trocarArquivo(tmp, p); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    return versao;
  }

  /**
   * v0.107.0: uma gravação por vez entre programas (quem lê o índice e grava de novo perdia a conversa que o outro acabou
   * de pôr). A trava de um programa que fechou no meio vence sozinha; sem conseguir a trava, grava assim mesmo: perder a
   * resposta seria pior.
   * v0.113.0: no Windows, uma trava que o outro acabou de apagar ainda responde "sem permissão" por um instante. Isso também
   * é uma trava ocupada: antes, quem caía nesse instante gravava sem ela, e uma conversa podia sumir da lista.
   */
  let travado = false;
  function comTrava(fn) {
    if (travado) return fn();
    garantirPasta();
    const trava = path.join(dir(), '.trava');
    const ate = Date.now() + ESPERA_TRAVA_MS;
    let minha = false;
    for (;;) {
      try { fs.closeSync(fs.openSync(trava, 'wx', 0o600)); minha = true; break; } catch (e) { if (e.code !== 'EEXIST' && !passaLogo(e)) break; }
      try {
        if (Date.now() - fs.lstatSync(trava).mtimeMs > TRAVA_VELHA_MS) { fs.rmSync(trava, { force: true }); continue; }
      } catch { /* sumiu agora, ou ainda está sumindo */ }
      if (Date.now() >= ate) break;
      dormir(15);
    }
    travado = true;
    try { return fn(); } finally {
      travado = false;
      if (minha) { try { apagarArquivo(trava, { esperaMs: 500 }); } catch { /* vence sozinha */ } }
    }
  }

  const estragados = new Map(); // o nome → a versão do arquivo que não é uma conversa (não é lido de novo a cada lista)
  /** O que a lista mostra de um arquivo de conversa, ou null: estragado, ou sumiu agora. */
  function entradaDoArquivo(nome) {
    const p = path.join(dir(), nome);
    let versao = null;
    try {
      versao = versaoDoStat(fs.lstatSync(p, { bigint: true }));
      if (estragados.get(nome) === versao) return null;
      const c = validar(lerArquivo(p, 64 * 1024 * 1024));
      if (c && `${c.id}.json` === nome) return entradaDe(c);
    } catch (e) { if (e.code) return null; } // o disco não deixou ler agora: a próxima lista tenta de novo
    estragados.set(nome, versao);
    return null;
  }

  /**
   * O índice. Se sumiu ou estragou, é refeito a partir dos arquivos das conversas. v0.113.0: e ele nunca esconde uma conversa:
   * um arquivo que ficou fora dele (duas gravações no mesmo instante) entra na lista, e o que já não existe sai.
   */
  function lerIndice() {
    let nomes;
    try { nomes = new Set(fs.readdirSync(dir()).filter((n) => /^c_[a-z0-9_]+\.json$/.test(n))); } catch { return []; }
    let lista = null;
    try {
      const d = lerArquivo(arquivoIndice(), 16 * 1024 * 1024);
      if (d && d.versao === 1 && Array.isArray(d.conversas)) lista = d.conversas.filter((e) => e && typeof e.id === 'string' && ID_OK.test(e.id) && nomes.has(`${e.id}.json`));
    } catch { /* refaz abaixo */ }
    const refazer = !lista;
    lista = lista || [];
    for (const e of lista) nomes.delete(`${e.id}.json`);
    for (const n of nomes) { const e = entradaDoArquivo(n); if (e) lista.push(e); }
    if (refazer && lista.length) { try { gravar(arquivoIndice(), { versao: 1, conversas: lista }); } catch { /* sem gravar: a lista ainda aparece */ } }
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
  const salvar = (id, dados) => comTrava(() => gravarConversa(id, dados).entrada);
  function gravarConversa(id, { historico, turnos = [], aliado = null, titulo = null, conselho } = {}) {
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
    const versao = gravar(arquivoDe(novoId), conversa);
    const entrada = entradaDe(conversa);
    // muitas: as mais antigas que não estão fixadas saem
    const { lista: nova, sair } = N.podar([...lista.filter((e) => e.id !== novoId), entrada], maxConversas, novoId);
    for (const x of sair) { try { apagarArquivo(arquivoDe(x)); } catch { /* sai na próxima gravação */ } }
    gravarIndice(nova);
    return { entrada, versao };
  }

  /**
   * v0.107.0: a versão do arquivo de uma conversa no disco (cada gravação troca o arquivo inteiro, então o inode e a hora
   * mudam). null se ela não existe. Quem guarda a versão que leu sabe se outro programa escreveu depois.
   */
  function versaoDe(id) {
    if (typeof id !== 'string' || !ID_OK.test(id)) return null;
    try {
      const st = fs.lstatSync(arquivoDe(id), { bigint: true });
      return st.isFile() ? versaoDoStat(st) : null;
    } catch { return null; }
  }

  /**
   * v0.107.0: guarda um turno numa conversa que outro programa pode ter mudado no meio (o widget respondeu com o site
   * aberto, ou o contrário). `versao`: a que quem chama tinha lido; `texto`: a fala que abriu o turno. Se o arquivo não é
   * mais aquele, o turno novo entra no fim do que está no disco (nada do outro lado se perde).
   * @returns {{ entrada, historico: object[], versao: string|null, juntou: boolean }}
   */
  const salvarTurno = (id, dados) => comTrava(() => gravarTurno(id, dados));
  function gravarTurno(id, { historico, texto = '', versao = null, turnos, ...resto }) {
    let h = historico;
    let t = turnos;
    let juntou = false;
    const noDisco = id ? versaoDe(id) : null;
    if (noDisco && versao && noDisco !== versao) {
      let c;
      try { c = historicoOk(historico) ? abrir(id) : null; } catch { c = null; }
      if (c) {
        h = N.juntarHistoricos(c.historico, historico, texto);
        // os turnos com mídia dos dois lados (o mesmo texto e os mesmos arquivos contam uma vez)
        const chave = (x) => JSON.stringify([x.texto, x.anexos, x.gerados]);
        const vistos = new Set(c.turnos.map(chave));
        t = [...c.turnos, ...(Array.isArray(turnos) ? turnos : []).filter((x) => !vistos.has(chave(x)))];
        juntou = true;
      }
    }
    const r = gravarConversa(id, { historico: h, ...(t !== undefined ? { turnos: t } : {}), ...resto });
    return { entrada: r.entrada, historico: h, versao: r.versao, juntou };
  }

  // v0.107.0: as marcas ("a conversa do widget é esta"): na mesma pasta protegida das conversas
  const arquivoMarcas = () => path.join(dir(), 'marcas.json');
  function lerMarcas() {
    try {
      const d = lerArquivo(arquivoMarcas(), 64 * 1024);
      return d && d.versao === 1 && d.marcas && typeof d.marcas === 'object' && !Array.isArray(d.marcas) ? d.marcas : {};
    } catch { return {}; }
  }
  /** O id da conversa com esta marca, se ela ainda existe; senão null. */
  function marcada(nome) {
    if (!MARCAS.includes(nome)) return null;
    const marcas = lerMarcas();
    const id = Object.prototype.hasOwnProperty.call(marcas, nome) ? marcas[nome] : null;
    return typeof id === 'string' && versaoDe(id) ? id : null;
  }
  /** Marca a conversa (`id` null tira a marca). */
  function marcar(nome, id) {
    if (!MARCAS.includes(nome)) throw new Error('marca desconhecida');
    if (id !== null && (typeof id !== 'string' || !ID_OK.test(id))) throw new Error('id de conversa inválido');
    comTrava(() => {
      const antes = lerMarcas();
      const marcas = {};
      for (const n of MARCAS) {
        const v = n === nome ? id : (Object.prototype.hasOwnProperty.call(antes, n) ? antes[n] : null);
        if (typeof v === 'string' && ID_OK.test(v)) marcas[n] = v;
      }
      gravar(arquivoMarcas(), { versao: 1, marcas });
    });
  }

  function mudar(id, fn) {
    return comTrava(() => {
      const c = abrir(id);
      const novo = fn(c);
      gravar(arquivoDe(c.id), { versao: 1, ...novo });
      const entrada = entradaDe(novo);
      gravarIndice([...lerIndice().filter((e) => e.id !== c.id), entrada]);
      return entrada;
    });
  }
  function renomear(id, titulo) {
    const t = limpar(titulo, MAX_TITULO);
    if (!t) throw Object.assign(new Error('o nome não pode ficar vazio'), { status: 400 });
    return mudar(id, (c) => ({ ...c, titulo: t }));
  }
  const fixar = (id, sim = true) => mudar(id, (c) => ({ ...c, fixada: Boolean(sim) }));

  function apagar(id) {
    if (typeof id !== 'string' || !ID_OK.test(id)) throw Object.assign(new Error('id de conversa inválido'), { status: 400 });
    return comTrava(() => {
      const lista = lerIndice();
      const existia = lista.some((e) => e.id === id) || fs.existsSync(arquivoDe(id));
      if (!existia) throw Object.assign(new Error('essa conversa não existe mais'), { status: 404 });
      // se o disco não deixa, a pessoa fica sabendo (antes a conversa saía da lista e o arquivo continuava no disco)
      try { apagarArquivo(arquivoDe(id)); } catch (e) {
        throw Object.assign(new Error('não consegui apagar esta conversa agora: outro programa está com o arquivo dela aberto. Ela continua na lista; tente de novo daqui a pouco', { cause: e }), { status: 409 });
      }
      gravarIndice(lista.filter((e) => e.id !== id));
      return true;
    });
  }

  return { listar, abrir, salvar, salvarTurno, versaoDe, marcada, marcar, renomear, fixar, apagar, pasta: dir };
}

module.exports = { criarStore, MARCAS, tituloDe, encurtar, falasDaPessoa, paraMarkdown, ID_OK, MAX_CONVERSAS, MAX_BYTES, AVISO_CORTE, MAX_TITULO, limpar, validar, entradaDe };
