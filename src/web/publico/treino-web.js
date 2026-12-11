/* treino-web.js (v0.88.0) — o modo treino da versão web: o mesmo código do celular (src/treino/index.js,
 * src/futebol.js, src/academia.js e src/datas.js), sem mudar uma linha, num carregador pequeno. "gemini-code webapp
 * exportar" põe esses arquivos no lugar da linha marcada abaixo (FONTES); o núcleo do treino é o da página
 * (window.TreinoNucleo, o mesmo arquivo), para haver um conferidor só.
 *  - O registro dos treinos vem do cofre da página (web-api.js passa o "armazem"): nada de arquivos. O "fs" e o "path"
 *    daqui recusam qualquer uso, e o que é só do celular (a configuração, as imagens da prancheta) não existe: pedir um
 *    desses dá um erro claro, nunca um resultado pela metade.
 *  - Cada módulo roda na primeira vez que alguém pede (window.GeminiTreino.treino, .futebol, .academia).
 * Sem eval e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const FONTES = {}; // webapp exportar: os módulos do celular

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
    // o registro só usa os bytes aleatórios em hexadecimal (o id de cada treino)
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
  const DA_PAGINA = Object.freeze({ 'site/publico/treino-nucleo.js': () => window.TreinoNucleo });
  const PROCESSO = recusar('process'); // o "process" do Node (a pasta atual, o pid): só o celular usa

  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const prontos = {};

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

  function carregar(nome) {
    if (tem(NATIVOS, nome)) return NATIVOS[nome];
    if (tem(DA_PAGINA, nome)) {
      const m = DA_PAGINA[nome]();
      if (!m) throw naWeb(`${nome} (fora da página do treino)`);
      return m;
    }
    if (tem(prontos, nome)) return prontos[nome].exports;
    if (!tem(FONTES, nome)) throw naWeb(nome);
    const modulo = { exports: {} };
    prontos[nome] = modulo;
    try {
      FONTES[nome].call(modulo.exports, modulo, modulo.exports, (pedido) => carregar(resolver(nome, String(pedido))), PROCESSO);
    } catch (e) {
      delete prontos[nome]; // um módulo que falhou ao abrir não fica pela metade para o próximo pedido
      throw e;
    }
    return modulo.exports;
  }

  const api = {};
  for (const [chave, nome] of [['treino', 'treino/index.js'], ['futebol', 'futebol.js'], ['academia', 'academia.js']]) {
    Object.defineProperty(api, chave, { enumerable: true, get: () => carregar(nome) });
  }
  window.GeminiTreino = Object.freeze(api);
})();
