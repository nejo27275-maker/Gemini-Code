/* modulos-web.js (v0.101.0) — o carregador dos módulos do celular na versão web: um CommonJS pequeno, sem eval. O
 * treino (treino-web.js) e a Bíblia (biblia-web.js) trazem o código do celular sem mudar uma linha ("gemini-code
 * webapp exportar" põe os arquivos no lugar marcado de cada um) e o registram aqui; cada módulo roda na primeira vez
 * que alguém pede (carregar).
 *  - O que é do Node e só o celular usa não existe: o "fs", o "path" e o "process" daqui recusam qualquer uso, e pedir
 *    um módulo que não veio (a configuração, as imagens da prancheta) dá um erro claro, nunca um resultado pela metade.
 *  - O "crypto" só dá bytes aleatórios do navegador em hexadecimal (o id de um treino, a versão de uma tradução).
 *  - Um núcleo que a página já carrega (o do treino, por exemplo) entra pelo nome do arquivo do celular, para haver um
 *    conferidor só.
 *  - v0.106.0: uma página que carrega o node-web.js (o modelo 3D e a engenharia reversa) ganha, só ela, o pouco do Node
 *    que esses módulos usam (registrarGlobais): o Buffer e o setImmediate de cada módulo, o "zlib", o "os", o "path" só
 *    de texto (nunca lê o disco) e, no "crypto", o createHash e o leitor de certificado. Sem ele, tudo continua recusando como antes. "node:fs" é o
 *    mesmo que "fs" (o prefixo sai).
 * Antes, o treino-web.js tinha este carregador dentro dele (v0.88.0). Roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const naWeb = (nome) => new Error(`${nome} não existe na versão web`);
  // um módulo do Node que só o celular usa: qualquer coisa pedida a ele dá erro (nunca um resultado pela metade)
  const recusar = (nome) => new Proxy({}, {
    get(_, k) {
      if (typeof k === 'symbol') return undefined;
      throw naWeb(`${nome}.${String(k)}`);
    },
  });
  const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const NATIVOS = Object.freeze({
    fs: recusar('fs'),
    path: recusar('path'),
    crypto: Object.freeze({
      randomBytes(n) {
        const bytes = window.crypto.getRandomValues(new Uint8Array(Math.max(0, Math.min(64, Number(n) || 0))));
        return {
          toString(codificacao) {
            if (codificacao !== 'hex') throw naWeb(`randomBytes().toString('${String(codificacao)}')`);
            return hex(bytes);
          },
        };
      },
    }),
  });
  const PROCESSO = recusar('process'); // o "process" do Node (a pasta atual, o pid): só o celular usa
  // v0.106.0: o que o node-web.js põe (registrarGlobais, uma vez): sem ele, o Buffer e o setImmediate recusam
  const GLOBAIS = { Buffer: recusar('Buffer'), setImmediate: () => { throw naWeb('setImmediate'); } };
  const EXTRAS = Object.create(null); // "zlib", "os", "path", "crypto" com o node-web.js (antes dos NATIVOS)
  let comGlobais = false;

  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const fontes = Object.create(null); // o nome do módulo -> a função com o código dele
  const daPagina = Object.create(null); // o nome do arquivo do celular -> () => o núcleo que a página carregou
  const prontos = Object.create(null);
  // v0.110.0: o que um pacote troca do Node só para os módulos dele (o começo do nome -> { fs, process... }): o vídeo com
  // IA "grava" num disco de mentira, na memória. Para todos os outros, o "fs" e o "process" continuam recusando
  const daFamilia = Object.create(null);
  const familiaDe = (nome) => { const i = nome.indexOf('/'); const f = i > 0 ? nome.slice(0, i + 1) : ''; return f && tem(daFamilia, f) ? daFamilia[f] : null; };

  /**
   * Registra os módulos de um pacote (`novas`: nome -> função) e os núcleos que vêm da página (`pagina`: nome -> função
   * que devolve o núcleo). Um nome que já existe não é trocado (o primeiro fica). `familia` ("extras/") e `nativos`:
   * v0.110.0, o que só os módulos com esse começo de nome recebem no lugar do que recusa.
   */
  function registrar(novas, { pagina = {}, familia = '', nativos = null } = {}) {
    if (/^[a-z0-9-]+\/$/.test(familia) && nativos && !tem(daFamilia, familia)) daFamilia[familia] = nativos;
    for (const [nome, f] of Object.entries(novas || {})) if (typeof f === 'function' && !tem(fontes, nome)) fontes[nome] = f;
    for (const [nome, f] of Object.entries(pagina || {})) if (typeof f === 'function' && !tem(daPagina, nome)) daPagina[nome] = f;
  }

  /**
   * v0.106.0: o pouco do Node que o node-web.js traz ({ Buffer, setImmediate, createHash, zlib, path }). Só a primeira
   * chamada vale (outra página não troca o que já está em uso).
   */
  function registrarGlobais(api) {
    if (comGlobais || !api || typeof api !== 'object') return;
    comGlobais = true;
    if (typeof api.Buffer === 'function') GLOBAIS.Buffer = api.Buffer;
    if (typeof api.setImmediate === 'function') GLOBAIS.setImmediate = api.setImmediate;
    if (api.zlib) EXTRAS.zlib = api.zlib;
    if (api.path) EXTRAS.path = api.path;
    const pequeno = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
    EXTRAS.os = Object.freeze({ endianness: () => (pequeno ? 'LE' : 'BE') });
    if (typeof api.createHash === 'function') EXTRAS.crypto = Object.freeze({ randomBytes: NATIVOS.crypto.randomBytes, createHash: api.createHash, X509Certificate: api.X509Certificate });
  }

  /** O nome de um require relativo, a partir do módulo que pede ('treino/index.js' + '../datas' = 'datas.js'). */
  function resolver(de, pedido) {
    if (!pedido.startsWith('.')) return pedido;
    const partes = de.split('/').slice(0, -1);
    for (const p of pedido.split('/')) {
      if (p === '..') partes.pop();
      else if (p !== '.' && p !== '') partes.push(p);
    }
    const nome = partes.join('/');
    return nome.endsWith('.js') ? nome : `${nome}.js`;
  }

  /** O módulo pelo nome (o "exports" dele): roda na primeira vez. */
  function carregar(pedido, familia = null) {
    const nome = pedido.startsWith('node:') ? pedido.slice(5) : pedido;
    if (familia && tem(familia, nome)) return familia[nome];
    if (tem(EXTRAS, nome)) return EXTRAS[nome];
    if (tem(NATIVOS, nome)) return NATIVOS[nome];
    if (tem(daPagina, nome)) {
      const m = daPagina[nome]();
      if (!m) throw naWeb(`${nome} (fora da página dele)`);
      return m;
    }
    if (tem(prontos, nome)) return prontos[nome].exports;
    if (!tem(fontes, nome)) throw naWeb(nome);
    const modulo = { exports: {} };
    prontos[nome] = modulo;
    const minha = familiaDe(nome);
    try {
      fontes[nome].call(modulo.exports, modulo, modulo.exports, (pedido) => carregar(resolver(nome, String(pedido)), minha), minha && minha.process ? minha.process : PROCESSO, GLOBAIS.Buffer, GLOBAIS.setImmediate);
    } catch (e) {
      delete prontos[nome]; // um módulo que falhou ao abrir não fica pela metade para o próximo pedido
      throw e;
    }
    return modulo.exports;
  }

  window.GeminiModulos = Object.freeze({ registrar, registrarGlobais, carregar: (nome) => carregar(nome) });
})();
