// src/google/conta.js (v0.68.0) — a conta Google da pessoa: o cliente OAuth DELA (o "app" que ela cria no Google
// Cloud: o gemini-code não traz um) e os tokens, num arquivo protegido e secreto (GOOGLE_DIR: as ferramentas de arquivo
// não leem nem gravam), e o "entrar" pelo navegador.
//
// O entrar é o fluxo dos apps instalados: o navegador abre a página de consentimento do Google, e o Google devolve a
// pessoa para http://127.0.0.1:PORTA/, um servidor que só existe durante o entrar (só 127.0.0.1, só a raiz, só com
// o `state` que sorteamos, uma vez só, até 5 minutos). A raiz é o formato da biblioteca oficial do Google para apps
// de computador (o retorno sem caminho, como o "http://localhost" do JSON do cliente). O código vale só com o `code_verifier` (PKCE,
// S256) que nunca saiu daqui. Os escopos pedidos são só de LEITURA (Gmail, Agenda, Tarefas): o gemini-code não manda
// e-mail, não apaga nada e não muda a agenda pela API (o evento novo abre no Google Agenda, e quem salva é a pessoa).
//
// Os tokens nunca aparecem numa resposta, num erro ou num log: os erros do Google viram textos fixos.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');

const ESCOPOS = Object.freeze({
  gmail: 'https://www.googleapis.com/auth/gmail.readonly',
  agenda: 'https://www.googleapis.com/auth/calendar.readonly',
  tarefas: 'https://www.googleapis.com/auth/tasks.readonly',
  // v0.71.0: o Drive, só para ler (os arquivos da pessoa: pedido só quando ela quer, nunca no padrão)
  drive: 'https://www.googleapis.com/auth/drive.readonly',
});
const NOMES = Object.freeze({ gmail: 'Gmail', agenda: 'Agenda', tarefas: 'Tarefas', drive: 'Drive' });
// o que o "entrar" pede sem a pessoa dizer nada (o Drive dá acesso a todos os arquivos: só com --drive ou a caixa da página)
const PADRAO = Object.freeze(['gmail', 'agenda', 'tarefas']);
const AUTORIZAR = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOGAR = 'https://oauth2.googleapis.com/revoke';
const CLIENTE_OK = /^\d{6,30}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/;
const SEGREDO_OK = /^[A-Za-z0-9_-]{10,100}$/;
const PRAZO_ENTRAR_MS = 5 * 60 * 1000;
const PRAZO_REDE_MS = 20000;
const VERSAO = 1;

/** Base64 da URL, sem o "=" do fim. */
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** O verificador do PKCE (64 caracteres do conjunto permitido) e o desafio (o SHA-256 dele, em base64 da URL). */
function pkce() {
  const verificador = b64url(crypto.randomBytes(48));
  return { verificador, desafio: b64url(crypto.createHash('sha256').update(verificador).digest()) };
}

/**
 * O cliente do JSON que o Google Cloud baixa ("client_secret_....json"). Só o tipo "App para computador" (installed):
 * o de "Aplicativo da Web" não aceita o retorno para 127.0.0.1 sem cadastrar a porta.
 */
function lerCliente(texto) {
  let j;
  try { j = JSON.parse(String(texto)); } catch { throw new Error('esse arquivo não é o JSON do cliente OAuth (baixe em Google Cloud › APIs e serviços › Credenciais).'); }
  if (j && j.web && !j.installed) throw new Error('esse cliente é do tipo "Aplicativo da Web": crie um do tipo "App para computador" (Desktop app). Veja docs/GOOGLE.md.');
  const c = j && j.installed;
  if (!c || typeof c !== 'object') throw new Error('esse JSON não tem o cliente "installed" (o do tipo "App para computador").');
  return validarCliente({ id: c.client_id, segredo: c.client_secret });
}

function validarCliente({ id, segredo } = {}) {
  const i = String(id || '').trim();
  const s = String(segredo || '').trim();
  if (!CLIENTE_OK.test(i)) throw new Error('o ID do cliente não parece um do Google (termina em .apps.googleusercontent.com).');
  if (!SEGREDO_OK.test(s)) throw new Error('a chave secreta do cliente não parece uma do Google (ex.: GOCSPX-...).');
  return { id: i, segredo: s };
}

/** Os serviços pedidos ("gmail,agenda") -> a lista conferida (sem nada pedido: os do PADRAO, sem o Drive). */
function lerServicos(valor) {
  if (valor === undefined || valor === null || valor === '') return [...PADRAO];
  // v0.92.0: só texto e só um serviço DA tabela ("constructor" vinha do Object e virava um escopo pedido ao Google)
  const comoTexto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '?');
  const lista = (Array.isArray(valor) ? valor : comoTexto(valor).split(/[\s,]+/)).map((s) => comoTexto(s).trim().toLowerCase()).filter(Boolean);
  const fora = lista.filter((s) => !Object.prototype.hasOwnProperty.call(ESCOPOS, s));
  if (fora.length) throw new Error(`serviço desconhecido: ${fora.map((s) => s.slice(0, 30)).join(', ')} (use ${Object.keys(ESCOPOS).join(', ')}).`);
  return [...new Set(lista)];
}

/** O erro do Google em palavras (nunca o corpo inteiro da resposta). */
function erroDoGoogle(codigo, contexto) {
  const c = /^[a-z_]{1,40}$/.test(String(codigo || '')) ? String(codigo) : '';
  const com = (texto) => Object.assign(new Error(texto), { codigo: c });
  if (c === 'invalid_grant') return com('a entrada no Google acabou (no modo de teste do Google ela dura 7 dias, e trocar a senha também derruba): rode "gemini-code google entrar" de novo.');
  if (c === 'invalid_client' || c === 'unauthorized_client') return com('o Google não reconheceu o cliente (o ID ou a chave secreta): rode "gemini-code google configurar" com o JSON certo.');
  if (c === 'access_denied') return com('você não autorizou no Google.');
  if (c === 'redirect_uri_mismatch') return com('o Google recusou o retorno para o aparelho: o cliente precisa ser do tipo "App para computador". Veja docs/GOOGLE.md.');
  return com(`o Google recusou ${contexto} (${c || 'sem código'}).`);
}

/**
 * Espera o Google devolver a pessoa: um servidor em 127.0.0.1 (porta livre), só GET / com o `state` certo e o Host
 * certo; responde uma página fixa e fecha. @returns {Promise<{ porta, codigo: Promise<string>, fechar }>}
 */
function esperarRetorno({ state, prazoMs = PRAZO_ENTRAR_MS }) {
  return new Promise((pronto, falhou) => {
    let fim = null;
    const codigo = new Promise((resolve, reject) => { fim = { resolve, reject }; });
    codigo.catch(() => {}); // quem chama trata; aqui só não deixa uma rejeição solta
    let porta = 0;
    let resolvido = false;
    const pagina = (res, status, titulo, texto) => {
      const corpo = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title></head>`
        + `<body style="font:18px/1.5 system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem"><h1 style="font-size:1.4rem">${titulo}</h1><p>${texto}</p></body></html>`;
      res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff',
      });
      res.end(corpo);
    };
    const servidor = http.createServer((req, res) => {
      try {
        if (req.method !== 'GET' || req.headers.host !== `127.0.0.1:${porta}`) { res.writeHead(400); res.end(); return; }
        const u = new URL(req.url, `http://127.0.0.1:${porta}`);
        if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
        if (resolvido) { pagina(res, 410, 'Já foi', 'Esta entrada já terminou. Pode fechar esta aba.'); return; }
        if (u.searchParams.get('state') !== state) { pagina(res, 400, 'Endereço inválido', 'Este retorno não veio do "entrar" que está rodando. Nada foi feito.'); return; }
        resolvido = true;
        const erro = u.searchParams.get('error');
        const c = u.searchParams.get('code') || '';
        if (erro || !/^[\w\-./]{10,2048}$/.test(c)) {
          pagina(res, 400, 'Não autorizado', 'O Google não autorizou. Volte ao gemini-code (o Termux ou a página Meu dia) para ver o motivo.');
          fim.reject(erroDoGoogle(erro || 'sem_codigo', 'a autorização'));
        } else {
          pagina(res, 200, 'Pronto', 'O gemini-code recebeu a autorização. Pode fechar esta aba e voltar ao gemini-code (o Termux ou a página Meu dia).');
          fim.resolve(c);
        }
        setImmediate(fechar);
      } catch {
        try { res.writeHead(400); res.end(); } catch { /* já respondeu */ }
      }
    });
    const relogio = setTimeout(() => {
      if (!resolvido) { resolvido = true; fim.reject(new Error(`o tempo para entrar acabou (${Math.round(prazoMs / 60000)} minutos). Rode de novo.`)); }
      fechar();
    }, prazoMs);
    if (relogio.unref) relogio.unref();
    function fechar() {
      clearTimeout(relogio);
      try { servidor.close(); } catch { /* já fechado */ }
      if (servidor.closeAllConnections) servidor.closeAllConnections();
    }
    servidor.on('error', (e) => falhou(e));
    servidor.listen(0, '127.0.0.1', () => {
      porta = servidor.address().port;
      pronto({ porta, codigo, fechar: () => { if (!resolvido) { resolvido = true; fim.reject(new Error('o entrar foi cancelado.')); } fechar(); } });
    });
  });
}

/** O endereço da página de consentimento do Google (sem segredo nenhum: o cliente e o desafio do PKCE). */
function enderecoDeAutorizar({ clienteId, retorno, escopos, state, desafio, email }) {
  const q = new URLSearchParams({
    client_id: clienteId, redirect_uri: retorno, response_type: 'code', scope: escopos.join(' '),
    code_challenge: desafio, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent',
    ...(email ? { login_hint: email } : {}),
  });
  return `${AUTORIZAR}?${q}`;
}

/**
 * A conta (o arquivo de GOOGLE_DIR). `fetchFn` e `agora` trocáveis nos testes.
 * @param {{ arquivo?: string, fetchFn?: Function, agora?: () => number }} o
 */
function criarConta({ arquivo, fetchFn = (...a) => fetch(...a), agora = () => Date.now() } = {}) {
  const caminho = arquivo || require('../config').GOOGLE_PATH;
  const { lerJson, escreverJson } = require('../jsonStore');
  const vazio = () => ({ version: VERSAO, cliente: null, tokens: null, conta: '' });
  const valido = (d) => d && d.version === VERSAO && typeof d === 'object';
  const ler = () => lerJson(caminho, valido, vazio);
  // v0.71.0: entrar de novo sem dizer quais (os 7 dias do modo de teste acabaram) repete os da última vez, para o
  // Drive não sumir; sair e trocar de cliente esquecem (o Drive volta a ser só quando pedido)
  const lembrados = (d) => (Array.isArray(d.pedidos) && d.pedidos.length > 0 && d.pedidos.length <= 8 && d.pedidos.every((s) => typeof s === 'string' && Object.hasOwn(ESCOPOS, s))
    ? [...new Set(d.pedidos)] : [...PADRAO]);
  const gravar = (d) => {
    escreverJson(caminho, d, { mode: 0o600 });
    try { fs.chmodSync(path.dirname(caminho), 0o700); } catch { /* Windows */ }
  };

  async function postar(url, campos, contexto) {
    let r;
    try {
      r = await fetchFn(url, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(campos).toString(),
        redirect: 'error', signal: AbortSignal.timeout(PRAZO_REDE_MS),
      });
    } catch (e) {
      throw new Error(e && e.name === 'TimeoutError' ? `o Google não respondeu a tempo (${contexto}).` : `sem conexão com o Google (${contexto}).`, { cause: e });
    }
    let j;
    try { j = await r.json(); } catch { j = {}; }
    if (!r.ok) throw erroDoGoogle(j && j.error, contexto);
    return j;
  }

  /** Guarda o cliente (a troca de cliente desfaz a entrada, que era do outro). */
  function configurar(cliente) {
    const c = validarCliente(cliente);
    const d = ler();
    const mudou = !d.cliente || d.cliente.id !== c.id;
    d.cliente = c;
    if (mudou) { d.tokens = null; d.conta = ''; delete d.pedidos; }
    gravar(d);
    return { mudou };
  }

  /** O que dá para mostrar (nunca um token nem a chave secreta). */
  function estado() {
    const d = ler();
    const escopos = d.tokens && Array.isArray(d.tokens.escopos) ? d.tokens.escopos : [];
    const servicos = Object.keys(ESCOPOS).filter((s) => escopos.includes(ESCOPOS[s]));
    return {
      configurado: Boolean(d.cliente), conectado: Boolean(d.tokens && d.tokens.renovacao), servicos,
      conta: typeof d.conta === 'string' ? d.conta.slice(0, 254) : '', desde: d.tokens && d.tokens.desde ? d.tokens.desde : '',
      pedidos: lembrados(d),
    };
  }

  /**
   * Entrar: abre a página do Google (`abrirUrl`) e espera a volta. `avisar(url)` mostra o endereço (para copiar,
   * se o navegador não abrir sozinho). Os escopos são os dos `servicos` pedidos (sem a lista: os da última vez).
   */
  async function entrar({ servicos, abrirUrl = async () => false, avisar = () => {}, prazoMs = PRAZO_ENTRAR_MS } = {}) {
    const d = ler();
    if (!d.cliente) throw new Error('falta o cliente OAuth: rode "gemini-code google configurar ARQUIVO.json" (veja docs/GOOGLE.md).');
    const lista = servicos === undefined || servicos === null || servicos === '' ? lembrados(d) : lerServicos(servicos);
    const escopos = lista.map((s) => ESCOPOS[s]);
    const state = b64url(crypto.randomBytes(24));
    const { verificador, desafio } = pkce();
    const retorno = await esperarRetorno({ state, prazoMs });
    const redirect = `http://127.0.0.1:${retorno.porta}/`;
    const url = enderecoDeAutorizar({ clienteId: d.cliente.id, retorno: redirect, escopos, state, desafio, email: d.conta || '' });
    try {
      avisar(url);
      await abrirUrl(url);
      const codigo = await retorno.codigo;
      const j = await postar(TOKEN, {
        code: codigo, client_id: d.cliente.id, client_secret: d.cliente.segredo, redirect_uri: redirect,
        grant_type: 'authorization_code', code_verifier: verificador,
      }, 'a entrada');
      if (typeof j.access_token !== 'string' || !j.access_token) throw new Error('o Google não devolveu o acesso.');
      if (typeof j.refresh_token !== 'string' || !j.refresh_token) {
        throw new Error('o Google não devolveu a renovação do acesso: tire o acesso do app em myaccount.google.com/permissions e entre de novo.');
      }
      const dados = ler();
      const recebidos = String(j.scope || escopos.join(' ')).split(/\s+/).filter((e) => Object.values(ESCOPOS).includes(e));
      dados.tokens = {
        acesso: j.access_token, renovacao: j.refresh_token, expira: agora() + Math.max(60, Number(j.expires_in) || 3600) * 1000,
        escopos: recebidos, desde: new Date(agora()).toISOString(),
      };
      dados.pedidos = lista;
      gravar(dados);
      const faltaram = lista.filter((s) => !recebidos.includes(ESCOPOS[s]));
      return { servicos: lista.filter((s) => recebidos.includes(ESCOPOS[s])), faltaram };
    } finally {
      retorno.fechar();
    }
  }

  /** Um acesso válido (renova se faltar menos de 1 minuto; `forcar` renova já). */
  async function acesso({ forcar = false } = {}) {
    const d = ler();
    if (!d.cliente || !d.tokens || !d.tokens.renovacao) throw new Error('a conta Google não está conectada: rode "gemini-code google entrar" (veja docs/GOOGLE.md).');
    if (!forcar && typeof d.tokens.acesso === 'string' && d.tokens.expira - agora() > 60000) return d.tokens.acesso;
    let j;
    try {
      j = await postar(TOKEN, { client_id: d.cliente.id, client_secret: d.cliente.segredo, refresh_token: d.tokens.renovacao, grant_type: 'refresh_token' }, 'a renovação do acesso');
    } catch (e) {
      // a renovação não vale mais (revogada, 7 dias do modo de teste, senha trocada): o status passa a dizer a verdade
      if (e && e.codigo === 'invalid_grant') {
        const atual = ler();
        if (atual.tokens && atual.tokens.renovacao === d.tokens.renovacao) { atual.tokens = null; gravar(atual); }
      }
      throw e;
    }
    if (typeof j.access_token !== 'string' || !j.access_token) throw new Error('o Google não devolveu o acesso.');
    const dados = ler();
    if (!dados.tokens) throw new Error('a conta Google foi desconectada.');
    dados.tokens.acesso = j.access_token;
    dados.tokens.expira = agora() + Math.max(60, Number(j.expires_in) || 3600) * 1000;
    gravar(dados);
    return j.access_token;
  }

  /** O serviço tem o escopo? */
  function tem(servico) {
    const d = ler();
    return Boolean(d.tokens && Array.isArray(d.tokens.escopos) && d.tokens.escopos.includes(ESCOPOS[servico]));
  }

  function anotarConta(email) {
    const e = String(email || '').trim();
    if (!/^[^\s@<>"]{1,64}@[^\s@<>"]{1,189}$/.test(e)) return;
    const d = ler();
    if (d.conta === e) return;
    d.conta = e;
    gravar(d);
  }

  /** Sair: pede ao Google para revogar (o melhor que der) e apaga os tokens daqui. O cliente fica. */
  async function sair() {
    const d = ler();
    if (!d.tokens) return { revogado: false, tinha: false };
    let revogado = false;
    try {
      await postar(REVOGAR, { token: d.tokens.renovacao }, 'a revogação');
      revogado = true;
    } catch { /* sem rede ou já revogado: os tokens saem daqui do mesmo jeito */ }
    d.tokens = null;
    delete d.pedidos;
    gravar(d);
    return { revogado, tinha: true };
  }

  /** Esquecer tudo (o cliente também). */
  function esquecer() {
    try { fs.unlinkSync(caminho); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }

  return { configurar, estado, entrar, acesso, tem, anotarConta, sair, esquecer, caminho };
}

module.exports = {
  ESCOPOS, NOMES, PADRAO, AUTORIZAR, TOKEN, REVOGAR, PRAZO_ENTRAR_MS, CLIENTE_OK, SEGREDO_OK,
  b64url, pkce, lerCliente, validarCliente, lerServicos, erroDoGoogle, esperarRetorno, enderecoDeAutorizar, criarConta,
};
