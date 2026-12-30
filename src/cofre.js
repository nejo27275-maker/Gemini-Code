'use strict';
// src/cofre.js (v0.75.0) — o cofre de segredos: as chaves que a pessoa usa nos projetos dela (a string do MongoDB, as
// chaves de APIs, as senhas de banco) ficam CIFRADAS em ~/.gemini-code/segredos/ — nem os nomes ficam à vista.
//   - tudo o que o cofre guarda (os nomes, os tipos e os valores) é um bloco só, cifrado com AES-256-GCM por uma chave
//     dos dados sorteada;
//   - a chave dos dados fica cifrada pela chave de segurança da pessoa (a mesma do "config set-passphrase", pelo
//     scrypt) ou, sem ela, por uma chave deste aparelho (segredos/chave-local, 0600). A chave do aparelho protege o
//     arquivo do cofre copiado sozinho (um backup, um envio por engano), não o celular destravado: para isso, a chave
//     de segurança;
//   - o valor de um segredo só sai daqui por usar() (para o ambiente de um comando que a pessoa aprovou, ou de um
//     servidor MCP que ela configurou) e pela máscara, que troca o valor por «segredo NOME» em toda saída de
//     ferramenta antes de a IA ver;
//   - a pasta inteira está em PROTECTED_DIRS e SECRET_DIRS (src/config.js): as ferramentas de arquivo da IA não leem
//     nem gravam ali, e a sandbox esconde a ~/.gemini-code inteira.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { trocarArquivo, apagarArquivo } = require('./trocarArquivo');
const { abrirSemLink } = require('./caminhos');
const N = require('./site/publico/segredos-nucleo');

const VERSAO = 1;
const MAX_SEGREDOS = 200;
const MAX_ARQUIVO = 8 * 1024 * 1024;
const MAX_DESCRICAO = 200;
const MAX_HOSTS = 20;
// scrypt N=2^15, r=8, p=3 (32 MiB): da lista da OWASP de configurações equivalentes ao mínimo (N=2^17, r=8, p=1),
// com menos memória (num celular, 128 MiB de uma vez podem faltar)
const SCRYPT = Object.freeze({ N: 32768, r: 8, p: 3 });
const SCRYPT_MAXMEM = 96 * 1024 * 1024;
const AAD_CHAVE = Buffer.from('gemini-code/cofre/v1/chave');
const AAD_DADOS = Buffer.from('gemini-code/cofre/v1/dados');
const AAD_IMPRESSAO = 'gemini-code/cofre/v1/impressao';
const ARQUIVO = 'cofre.json';
const CHAVE_LOCAL = 'chave-local';
// eslint-disable-next-line no-control-regex -- tirar os controles e os invisíveis da descrição é o objetivo
const CONTROLES = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]/g;

function erro(codigo, mensagem) { return Object.assign(new Error(mensagem), { codigo }); }
const erroDanificado = (detalhe) => erro('DANIFICADO', `o cofre de segredos está danificado${detalhe ? ` (${detalhe})` : ''}: nada foi mudado nele`);
const erroTrancado = () => erro('TRANCADO', 'o cofre de segredos usa a sua chave de segurança e ainda não foi aberto nesta execução: digite a chave de segurança quando o gemini-code pedir');

const hex = (b) => Buffer.from(b).toString('hex');
function deHex(s, bytes) {
  if (typeof s !== 'string' || !/^(?:[0-9a-f]{2})*$/.test(s)) throw erroDanificado('um campo não é hexadecimal');
  const b = Buffer.from(s, 'hex');
  if (bytes !== undefined && b.length !== bytes) throw erroDanificado('um campo tem o tamanho errado');
  return b;
}
function cifrar(chave, dados, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
  c.setAAD(aad);
  const corpo = Buffer.concat([c.update(dados), c.final()]);
  return { iv: hex(iv), dados: hex(corpo), tag: hex(c.getAuthTag()) };
}
/** Lança se a chave estiver errada ou o bloco tiver sido mexido (a etiqueta do GCM não bate). */
function decifrar(chave, blob, aad) {
  if (!blob || typeof blob !== 'object') throw erroDanificado('falta um bloco cifrado');
  const d = crypto.createDecipheriv('aes-256-gcm', chave, deHex(blob.iv, 12));
  d.setAAD(aad);
  d.setAuthTag(deHex(blob.tag, 16));
  return Buffer.concat([d.update(deHex(blob.dados)), d.final()]);
}
function kdfValido(k) {
  return k && typeof k === 'object' && typeof k.sal === 'string' && /^[0-9a-f]{32,128}$/.test(k.sal)
    && Number.isInteger(k.N) && k.N >= 16384 && k.N <= 1048576 && (k.N & (k.N - 1)) === 0
    && Number.isInteger(k.r) && k.r >= 8 && k.r <= 16 && Number.isInteger(k.p) && k.p >= 1 && k.p <= 16;
}
function derivar(senha, k) {
  return crypto.scryptSync(Buffer.from(String(senha), 'utf8'), Buffer.from(k.sal, 'hex'), 32, { N: k.N, r: k.r, p: k.p, maxmem: SCRYPT_MAXMEM });
}

/** Um texto curto de uma linha, sem controles nem caracteres invisíveis (a descrição, os endereços). */
const linha = (t, max) => String(t == null ? '' : t).replace(CONTROLES, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Confere um segredo vindo de dentro do bloco (cifrado, então só um erro nosso faria isso falhar). */
function entradaValida(nome, s) {
  return N.NOME_OK.test(nome) && s && typeof s === 'object' && typeof s.valor === 'string' && s.valor.length > 0
    && s.valor.length <= N.MAX_VALOR && Object.prototype.hasOwnProperty.call(N.TIPOS, s.tipo)
    && Array.isArray(s.hosts) && s.hosts.length <= MAX_HOSTS && s.hosts.every((h) => typeof h === 'string' && N.HOST_OK.test(h))
    && typeof s.criado === 'string' && typeof s.atualizado === 'string'
    && (s.descricao === undefined || (typeof s.descricao === 'string' && s.descricao.length <= MAX_DESCRICAO));
}

/** O valor colado: tira o fim de linha que veio junto; recusa vazio, grande demais ou com o byte nulo. */
function limparValor(valor) {
  if (typeof valor !== 'string') throw erro('VALOR', 'o valor precisa ser um texto');
  const v = valor.replace(/\r?\n$/, '');
  if (!v.trim()) throw erro('VALOR', 'o valor veio vazio: nada foi guardado');
  if (v.includes('\0')) throw erro('VALOR', 'o valor tem um caractere nulo: isso não é uma chave');
  if (v.length > N.MAX_VALOR) throw erro('VALOR', `o valor passou de ${N.MAX_VALOR} caracteres`);
  return v;
}

/**
 * Um cofre numa pasta. `protegidoPorSenha()`: o gemini-code tem a chave de segurança ligada (aí um cofre novo nasce
 * protegido por ela); `conferirSenha(senha)`: a senha é mesmo a chave de segurança da pessoa (nunca a de convidado).
 */
function criarCofre({ pasta, scrypt = SCRYPT, protegidoPorSenha = () => false, conferirSenha = () => false } = {}) {
  if (!pasta) throw new Error('criarCofre: falta a pasta');
  const arquivo = path.join(pasta, ARQUIVO);
  const arquivoChave = path.join(pasta, CHAVE_LOCAL);
  let dk = null; // a chave dos dados aberta, só na memória deste processo
  let dkDe = null; // de qual embrulho ela saiu (para saber se o arquivo mudou de chave)
  let senhaPendente = null; // a chave de segurança (já conferida), para criar o cofre protegido por ela depois
  let aberto = null; // { assinatura, segredos } — o bloco decifrado
  let mascaraGuardada = null; // { assinatura, mascara }

  function conferirPasta() {
    let st;
    try { st = fs.lstatSync(pasta); } catch (e) { if (e.code === 'ENOENT') return false; throw e; }
    if (st.isSymbolicLink() || !st.isDirectory()) throw erro('PASTA', `a pasta do cofre (${pasta}) não é uma pasta de verdade: nada foi lido nem gravado`);
    return true;
  }

  /** Lê um arquivo da pasta sem seguir link, só se for um arquivo comum e pequeno. null se não existe. */
  function lerSeguro(caminho, max) {
    if (!conferirPasta()) return null;
    let fd;
    try { fd = abrirSemLink(caminho); } catch (e) {
      if (e.code === 'ENOENT') return null;
      if (e.code === 'ELOOP') throw erroDanificado('o arquivo é um link');
      throw e;
    }
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile()) throw erroDanificado('não é um arquivo comum');
      if (st.size > max) throw erroDanificado('grande demais');
      const buf = Buffer.alloc(st.size);
      let lido = 0;
      while (lido < st.size) { const n = fs.readSync(fd, buf, lido, st.size - lido, lido); if (!n) break; lido += n; }
      return { conteudo: buf.subarray(0, lido), assinatura: `${st.dev}:${st.ino}:${st.mtimeMs}:${st.size}` };
    } finally { fs.closeSync(fd); }
  }

  /** Grava sem seguir link: um temporário 0600 que vira o arquivo de uma vez (nunca fica um cofre pela metade). */
  function gravarSeguro(caminho, conteudo) {
    if (!conferirPasta()) fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
    conferirPasta();
    try { fs.chmodSync(pasta, 0o700); } catch { /* sistema sem permissões (Windows): segue */ }
    const tmp = `${caminho}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    const fd = abrirSemLink(tmp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
    try {
      fs.writeSync(fd, conteudo);
      try { fs.fsyncSync(fd); } catch { /* sem fsync (alguns sistemas de arquivo): segue */ }
    } finally { fs.closeSync(fd); }
    try { trocarArquivo(tmp, caminho); } catch (e) { try { fs.unlinkSync(tmp); } catch { /* já saiu */ } throw e; }
  }

  function lerDoc() {
    const lido = lerSeguro(arquivo, MAX_ARQUIVO);
    if (!lido) return null;
    let doc;
    try { doc = JSON.parse(lido.conteudo.toString('utf8')); } catch { throw erroDanificado('não é JSON'); }
    if (!doc || typeof doc !== 'object' || doc.versao !== VERSAO) throw erroDanificado('versão desconhecida');
    if (doc.modo !== 'local' && doc.modo !== 'senha') throw erroDanificado('modo desconhecido');
    if (doc.modo === 'senha' && !kdfValido(doc.kdf)) throw erroDanificado('parâmetros da chave de segurança inválidos');
    if (!doc.chave || !doc.dados) throw erroDanificado('faltam os blocos cifrados');
    return { doc, assinatura: lido.assinatura };
  }

  function lerChaveLocal() {
    const lido = lerSeguro(arquivoChave, 1024);
    if (!lido) return null;
    const t = lido.conteudo.toString('utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(t)) throw erroDanificado('a chave deste aparelho está estragada');
    return Buffer.from(t, 'hex');
  }
  function criarChaveLocal() {
    const existente = lerChaveLocal();
    if (existente) return existente;
    const k = crypto.randomBytes(32);
    gravarSeguro(arquivoChave, `${hex(k)}\n`);
    return k;
  }
  function apagarChaveLocal() {
    try { apagarArquivo(arquivoChave); } catch { /* o disco não deixou: ela já não abre nada, o cofre agora é da senha */ }
  }

  /** Abre a chave dos dados do documento (no modo local, sozinho; no da senha, só se já foi aberta). */
  function abrirDk(doc) {
    if (dk) return dk;
    if (doc.modo !== 'local') throw erroTrancado();
    const k = lerChaveLocal();
    if (!k) throw erroDanificado('a chave deste aparelho sumiu (segredos/chave-local)');
    try { dk = decifrar(k, doc.chave, AAD_CHAVE); } catch (e) { if (e.codigo) throw e; throw erroDanificado('a chave deste aparelho não abre o cofre'); }
    if (dk.length !== 32) { dk = null; throw erroDanificado('a chave dos dados tem o tamanho errado'); }
    dkDe = doc.chave.dados;
    return dk;
  }

  function lerBloco(k, doc) {
    try { return JSON.parse(decifrar(k, doc.dados, AAD_DADOS).toString('utf8')); } catch (e) { if (e.codigo) throw e; return null; }
  }

  function decifrarDados(lido) {
    if (aberto && aberto.assinatura === lido.assinatura) return aberto.segredos;
    let dados = dk ? lerBloco(dk, lido.doc) : null;
    if (!dados && dk && dkDe !== lido.doc.chave.dados) {
      // a chave aberta é de antes (outro processo trocou o cofre ou a proteção dele): abre de novo, do arquivo
      dk.fill(0);
      dk = null;
    }
    if (!dados) {
      const veioAgora = !dk;
      dados = lerBloco(abrirDk(lido.doc), lido.doc);
      if (!dados) throw erroDanificado(veioAgora ? 'os dados não abrem com a chave deste cofre' : 'os dados foram mexidos');
    }
    dkDe = lido.doc.chave.dados;
    const segredos = Object.create(null);
    const fonte = dados && dados.segredos && typeof dados.segredos === 'object' ? dados.segredos : {};
    for (const nome of Object.keys(fonte)) if (entradaValida(nome, fonte[nome])) segredos[nome] = fonte[nome];
    aberto = { assinatura: lido.assinatura, segredos };
    return segredos;
  }

  /** O documento novo, com a chave dos dados embrulhada no modo pedido. */
  function embrulhar(doc, modo, senha) {
    if (modo === 'senha') {
      const kdf = { sal: hex(crypto.randomBytes(16)), ...scrypt };
      const kek = derivar(senha, kdf);
      return { ...doc, versao: VERSAO, modo: 'senha', kdf, chave: cifrar(kek, dk, AAD_CHAVE) };
    }
    const k = criarChaveLocal();
    const resto = { ...doc };
    delete resto.kdf;
    return { ...resto, versao: VERSAO, modo: 'local', chave: cifrar(k, dk, AAD_CHAVE) };
  }

  function gravarDoc(doc, segredos) {
    const corpo = JSON.stringify({ segredos });
    const final = { ...doc, dados: cifrar(dk, Buffer.from(corpo, 'utf8'), AAD_DADOS) };
    gravarSeguro(arquivo, `${JSON.stringify(final, null, 2)}\n`);
    dkDe = final.chave.dados;
    aberto = null;
    mascaraGuardada = null;
  }

  /** Ler, mudar e gravar de uma vez (o cofre novo nasce aqui, no modo certo). */
  function alterar(fn) {
    const lido = lerDoc();
    let doc;
    let segredos;
    if (!lido) {
      const modo = protegidoPorSenha() ? 'senha' : 'local';
      if (modo === 'senha' && !senhaPendente) throw erroTrancado();
      dk = crypto.randomBytes(32);
      doc = embrulhar({}, modo, senhaPendente);
      segredos = Object.create(null);
    } else {
      doc = lido.doc;
      segredos = { ...decifrarDados(lido) };
    }
    const r = fn(segredos);
    gravarDoc(doc, segredos);
    if (doc.modo === 'senha') { senhaPendente = null; apagarChaveLocal(); }
    return r;
  }

  const agoraIso = () => new Date().toISOString();

  /** O estado, sem nenhum valor: se existe, o modo, se está aberto e quantos são. Nunca lança. */
  function estado() {
    try {
      const lido = lerDoc();
      if (!lido) return { existe: false, modo: protegidoPorSenha() ? 'senha' : 'local', aberto: true, total: 0 };
      try {
        const s = decifrarDados(lido);
        return { existe: true, modo: lido.doc.modo, aberto: true, total: Object.keys(s).length };
      } catch (e) {
        if (e.codigo === 'TRANCADO') return { existe: true, modo: lido.doc.modo, aberto: false, total: null };
        throw e;
      }
    } catch (e) {
      return { existe: true, modo: null, aberto: false, total: null, danificado: e.codigo === 'DANIFICADO' || e.codigo === 'PASTA', erro: String(e.message) };
    }
  }

  function impressaoDe(valor) {
    return crypto.createHmac('sha256', dk).update(AAD_IMPRESSAO).update('\0').update(valor).digest('hex').slice(0, 8);
  }

  /** Os segredos guardados, sem os valores (nome, tipo, endereços, datas e a impressão: um HMAC que só confere igualdade). */
  function listar() {
    const lido = lerDoc();
    if (!lido) return [];
    const s = decifrarDados(lido);
    return Object.keys(s).sort().map((nome) => ({
      nome, tipo: s[nome].tipo, rotulo: N.rotuloDe(s[nome].tipo), hosts: s[nome].hosts.slice(), descricao: s[nome].descricao || '',
      criado: s[nome].criado, atualizado: s[nome].atualizado, impressao: impressaoDe(s[nome].valor), curto: s[nome].valor.length < N.MIN_MASCARA,
    }));
  }

  /** Os nomes guardados, se o cofre abre agora; [] se não existe ou está trancado. Nunca lança. */
  function nomesSeAberto() {
    try { const lido = lerDoc(); return lido ? Object.keys(decifrarDados(lido)).sort() : []; } catch { return []; }
  }

  /**
   * Guarda (ou troca, com `substituir`) um segredo. O tipo e os endereços vêm do valor (um URI do MongoDB diz o
   * cluster); `hosts` dado pela pessoa vale no lugar. Devolve { nome, tipo, rotulo, hosts, novo, curto }.
   */
  function guardar(nome, valor, { descricao = '', hosts, substituir = false } = {}) {
    const problema = N.problemaNoNome(nome);
    if (problema) throw erro('NOME', problema);
    const v = limparValor(valor);
    const t = N.tipoDoValor(v);
    let lista = t.hosts;
    if (hosts !== undefined) {
      if (!Array.isArray(hosts)) throw erro('HOSTS', 'os endereços precisam ser uma lista');
      lista = [...new Set(hosts.map((h) => linha(h, 253).toLowerCase()).filter(Boolean))];
      const ruim = lista.find((h) => !N.HOST_OK.test(h));
      if (ruim) throw erro('HOSTS', `"${ruim}" não é um endereço (use só o nome, como api.exemplo.com)`);
      if (lista.length > MAX_HOSTS) throw erro('HOSTS', `no máximo ${MAX_HOSTS} endereços`);
    }
    const desc = linha(descricao, MAX_DESCRICAO);
    return alterar((segredos) => {
      const antes = segredos[nome];
      if (antes && !substituir) throw erro('EXISTE', `já existe um segredo ${nome} (guardado em ${antes.criado.slice(0, 10)})`);
      if (!antes && Object.keys(segredos).length >= MAX_SEGREDOS) throw erro('CHEIO', `o cofre já tem ${MAX_SEGREDOS} segredos: apague algum antes`);
      const agora = agoraIso();
      segredos[nome] = { valor: v, tipo: t.tipo, hosts: lista, ...(desc ? { descricao: desc } : {}), criado: antes ? antes.criado : agora, atualizado: agora };
      return { nome, tipo: t.tipo, rotulo: t.rotulo, hosts: lista.slice(), novo: !antes, curto: v.length < N.MIN_MASCARA };
    });
  }

  /** Apaga um segredo. true se existia. */
  function apagar(nome) {
    if (!N.NOME_OK.test(String(nome))) return false;
    if (!lerDoc()) return false;
    return alterar((segredos) => {
      if (!segredos[nome]) return false;
      delete segredos[nome];
      return true;
    });
  }

  /** O nome de um segredo que já tem este valor (para não guardar a mesma chave duas vezes), ou ''. */
  function nomeDoValor(valor) {
    try {
      const lido = lerDoc();
      if (!lido) return '';
      const s = decifrarDados(lido);
      const v = String(valor);
      return Object.keys(s).sort().find((n) => s[n].valor === v || s[n].valor === v.trim()) || '';
    } catch { return ''; }
  }

  /**
   * Os valores pedidos, para o ambiente de um comando ou de um servidor MCP: { NOME: valor }. Lança com a lista do
   * que falta (e o cofre trancado lança TRANCADO). Só para quem vai entregar ao programa — nunca para a IA.
   */
  function usar(nomes) {
    const pedidos = [...new Set((Array.isArray(nomes) ? nomes : [nomes]).map(String))];
    const invalidos = pedidos.filter((n) => !N.NOME_OK.test(n));
    if (invalidos.length) throw erro('NOME', `nome(s) inválido(s): ${invalidos.slice(0, 5).join(', ')}`);
    const lido = lerDoc();
    const s = lido ? decifrarDados(lido) : {};
    const faltam = pedidos.filter((n) => !s[n]);
    if (faltam.length) {
      const existentes = Object.keys(s).sort();
      throw Object.assign(erro('FALTA', `o cofre não tem ${faltam.join(', ')}${existentes.length ? ` (tem: ${existentes.slice(0, 20).join(', ')})` : ' (ele está vazio)'}. A pessoa guarda com: gemini-code segredos guardar ${faltam[0]}`), { faltam, existentes });
    }
    const out = {};
    for (const n of pedidos) out[n] = s[n].valor;
    return out;
  }

  /** Os endereços em que um segredo vale ([] = a pessoa não restringiu), ou null se não existe. */
  function hostsDe(nome) {
    try { const lido = lerDoc(); const s = lido ? decifrarDados(lido) : {}; return s[nome] ? s[nome].hosts.slice() : null; } catch { return null; }
  }

  /** Os valores para a máscara das saídas ([{ nome, valor }]); [] se o cofre não existe ou não abre agora. Nunca lança. */
  function valoresParaMascarar() {
    try {
      const lido = lerDoc();
      if (!lido) return [];
      const s = decifrarDados(lido);
      return Object.keys(s).map((nome) => ({ nome, valor: s[nome].valor }));
    } catch { return []; }
  }

  /** A máscara (src/site/publico/segredos-nucleo.js criarMascara) dos valores de agora, guardada até o cofre mudar. */
  function mascara() {
    let assinatura;
    try { const lido = lerSeguro(arquivo, MAX_ARQUIVO); assinatura = lido ? lido.assinatura : 'nenhum'; } catch { assinatura = 'erro'; }
    const chave = `${assinatura}:${dk ? 'aberto' : 'fechado'}`;
    if (mascaraGuardada && mascaraGuardada.chave === chave) return mascaraGuardada.mascara;
    const m = N.criarMascara(valoresParaMascarar());
    mascaraGuardada = { chave, mascara: m };
    return m;
  }

  /**
   * Abre o cofre com a chave de segurança (conferida aqui por `conferirSenha`, se o cofre ainda não existe). Um cofre
   * no modo local com a chave de segurança ligada passa a ser protegido por ela. true se abriu.
   */
  function destrancar(senha, { conferida = false } = {}) {
    if (typeof senha !== 'string' || !senha) return false;
    const lido = lerDoc();
    if (!lido) {
      if (!conferida && !conferirSenha(senha)) return false;
      senhaPendente = senha;
      return true;
    }
    if (lido.doc.modo === 'senha') {
      let k;
      try { k = derivar(senha, lido.doc.kdf); } catch { return false; }
      let aberta;
      try { aberta = decifrar(k, lido.doc.chave, AAD_CHAVE); } catch { return false; }
      if (aberta.length !== 32) return false;
      if (dk) dk.fill(0);
      dk = aberta;
      dkDe = lido.doc.chave.dados;
      aberto = null;
      mascaraGuardada = null;
      return true;
    }
    // modo local: abre sozinho; com a chave de segurança ligada, passa a ser protegido por ela
    abrirDk(lido.doc);
    if (protegidoPorSenha() && (conferida || conferirSenha(senha))) {
      const segredos = { ...decifrarDados(lido) };
      const novo = embrulhar(lido.doc, 'senha', senha);
      gravarDoc(novo, segredos);
      apagarChaveLocal();
    }
    return true;
  }

  /** Chamado quando a pessoa destrancou o gemini-code como DONA (a senha já está conferida). Nunca lança. */
  function aoDestrancar(senha) {
    try { return destrancar(senha, { conferida: true }); } catch { return false; }
  }

  /** A chave de segurança foi ligada: o cofre passa a ser protegido por ela (ou nasce assim depois). */
  function protegerComSenha(senha) {
    if (typeof senha !== 'string' || !senha) throw erro('SENHA', 'chave de segurança vazia');
    const lido = lerDoc();
    if (!lido) { senhaPendente = senha; return { mudou: false }; }
    if (lido.doc.modo === 'senha' && !dk) throw erro('TRANCADO', 'o cofre já está protegido por outra chave de segurança: abra com ela antes');
    const segredos = { ...decifrarDados(lido) };
    gravarDoc(embrulhar(lido.doc, 'senha', senha), segredos);
    apagarChaveLocal();
    senhaPendente = null;
    return { mudou: true };
  }

  /** A chave de segurança foi tirada: o cofre volta a usar a chave deste aparelho (continua cifrado). */
  function tirarSenha(senha) {
    senhaPendente = null;
    const lido = lerDoc();
    if (!lido || lido.doc.modo === 'local') return { mudou: false };
    if (!dk && !destrancar(String(senha || ''), { conferida: true })) throw erro('SENHA', 'chave de segurança incorreta para o cofre');
    const segredos = { ...decifrarDados(lido) };
    gravarDoc(embrulhar(lido.doc, 'local'), segredos);
    return { mudou: true };
  }

  /** Esquece a chave dos dados (e tudo o que foi decifrado) neste processo. */
  function trancar() {
    if (dk) dk.fill(0);
    dk = null;
    dkDe = null;
    senhaPendente = null;
    aberto = null;
    mascaraGuardada = null;
  }

  return {
    pasta, arquivo, arquivoChave, estado, listar, nomesSeAberto, guardar, apagar, nomeDoValor, usar, hostsDe,
    valoresParaMascarar, mascara, destrancar, aoDestrancar, protegerComSenha, tirarSenha, trancar,
  };
}

// ---- o cofre da pessoa (~/.gemini-code/segredos) ------------------------------------------------------------------
let cofrePadrao = null;
function padrao() {
  if (!cofrePadrao) {
    const { COFRE_DIR } = require('./config');
    cofrePadrao = criarCofre({
      pasta: COFRE_DIR,
      protegidoPorSenha: () => { try { return require('./security').isLocked(require('./config').loadConfig()); } catch { return false; } },
      conferirSenha: (senha) => {
        try {
          const cfg = require('./config').loadConfig();
          if (!cfg.apiKeyLocked) return false;
          require('./security').decriptar(cfg.apiKeyLocked, senha); // a de convidado não abre a mestra: não serve
          return true;
        } catch { return false; }
      },
    });
  }
  return cofrePadrao;
}

// as chaves do próprio gemini-code também saem das saídas (um "env" mostraria a do Gemini)
let extrasGuardados = null;
function chavesDoGeminiCode() {
  try {
    const { CONFIG_PATH } = require('./config');
    let assinatura = 'sem';
    try { const st = fs.statSync(CONFIG_PATH); assinatura = `${st.mtimeMs}:${st.size}`; } catch { /* sem config */ }
    const sessao = require('./security').getSessionApiKey() || '';
    const doAmbiente = require('./ias').IDS.map((id) => String((process.env[require('./ias').info(id).ambiente] || '').length)).join(',');
    const chave = `${assinatura}:${sessao.length}:${doAmbiente}`;
    if (extrasGuardados && extrasGuardados.chave === chave) return extrasGuardados.lista;
    const cfg = require('./config').loadConfig();
    const lista = [];
    if (typeof cfg.apiKey === 'string' && cfg.apiKey.length >= N.MIN_MASCARA) lista.push({ nome: 'GEMINI_API_KEY', valor: cfg.apiKey });
    if (typeof cfg.openaiApiKey === 'string' && cfg.openaiApiKey.length >= N.MIN_MASCARA) lista.push({ nome: 'OPENAI_API_KEY', valor: cfg.openaiApiKey });
    // v0.100.0: as chaves das outras IAs (guardadas ou do ambiente: ANTHROPIC_API_KEY, DEEPSEEK_API_KEY...)
    for (const c of require('./ias').chavesParaMascarar(cfg)) {
      if (c.valor.length >= N.MIN_MASCARA && !lista.some((x) => x.valor === c.valor)) lista.push(c);
    }
    extrasGuardados = { chave, lista };
    return lista;
  } catch { return []; }
}

let mascaraTotal = null;
/** A máscara de tudo: os segredos do cofre (se abre agora) e as chaves do próprio gemini-code. */
function mascaraDeTudo() {
  const m = padrao().mascara();
  const extras = chavesDoGeminiCode();
  if (!extras.length) return m;
  if (mascaraTotal && mascaraTotal.base === m && mascaraTotal.extras === extras) return mascaraTotal.mascara;
  const junta = N.criarMascara([...padrao().valoresParaMascarar(), ...extras]);
  mascaraTotal = { base: m, extras, mascara: junta };
  return junta;
}

/** Troca os segredos por «segredo NOME» num resultado (texto, ou objeto com textos dentro). Nunca lança. */
function mascararSaida(valor) {
  try {
    const m = mascaraDeTudo();
    if (m.vazia) return valor;
    const fundo = (v, n) => {
      if (typeof v === 'string') return m.aplicar(v);
      if (n > 8 || v === null || typeof v !== 'object' || Buffer.isBuffer(v)) return v;
      if (Array.isArray(v)) return v.map((x) => fundo(x, n + 1));
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fundo(x, n + 1)]));
    };
    return fundo(valor, 0);
  } catch { return valor; }
}

/**
 * O nome de cada chave achada num texto (acharSegredos): o de um segredo que já tem o mesmo valor, ou um livre
 * (MONGODB_URI, MONGODB_URI_2...). A mesma chave duas vezes no texto ganha o mesmo nome (`repetido`).
 */
function nomesParaAchados(cofre, achados) {
  const usados = new Set(cofre.nomesSeAberto());
  const porValor = new Map();
  return (Array.isArray(achados) ? achados : []).map((a) => {
    if (porValor.has(a.valor)) return { ...a, nome: porValor.get(a.valor), novo: false, repetido: true };
    const mesmo = cofre.nomeDoValor(a.valor);
    const nome = mesmo || N.nomeLivre(a.nome, usados);
    usados.add(nome);
    porValor.set(a.valor, nome);
    return { ...a, nome, novo: !mesmo };
  });
}

/** Guarda no cofre as chaves achadas num texto. { achados (com o nome), nomes: [{ nome, rotulo, novo }] }. */
function guardarAchados(cofre, achados, { descricao = 'colada no chat' } = {}) {
  const comNomes = nomesParaAchados(cofre, achados);
  const nomes = [];
  for (const a of comNomes) {
    if (a.repetido) continue;
    if (a.novo) cofre.guardar(a.nome, a.valor, { descricao });
    nomes.push({ nome: a.nome, rotulo: a.rotulo, novo: a.novo });
  }
  return { achados: comNomes, nomes };
}

/** Só para testes: troca o cofre padrão. */
function _usarCofre(c) { cofrePadrao = c; mascaraTotal = null; extrasGuardados = null; }

module.exports = {
  VERSAO, MAX_SEGREDOS, SCRYPT, ARQUIVO, CHAVE_LOCAL, criarCofre, padrao, mascararSaida, mascaraDeTudo, nomesParaAchados, guardarAchados, _usarCofre,
};
