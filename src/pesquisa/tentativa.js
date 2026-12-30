'use strict';
// src/pesquisa/tentativa.js (v0.115.0, tirado do src/pesquisa.js) — pedir algo a uma fonte de fora que às vezes tropeça: a
// busca na internet, o tempo do "Meu dia" e o das automações. Roda também no navegador.

const PRAZO_MS = 9000;
const ESPERA_MS = 300;
const DEMORA_MS = 2500;

/** O erro de uma fonte que respondeu mal. O Banco Central às vezes manda um 304 ("nada mudou") a quem nunca perguntou: passa. */
const erroHttp = (status) => Object.assign(new Error(status === 429 ? 'pediu para esperar um pouco (muitas buscas seguidas)' : `respondeu com erro (HTTP ${status})`), { passageiro: [304, 408, 425, 500, 502, 503, 504].includes(status), status });
/**
 * Um tropeço da fonte (`passageiro`: a conexão não abriu ou caiu no meio, ela respondeu "estou com um problema") ganha mais uma
 * tentativa, dentro do mesmo prazo. Uma que não respondeu em 2,5 s também: o segundo pedido sai ao lado do primeiro, e vale o
 * que chegar antes (o serviço de cidades às vezes trava num pedido e responde o seguinte na hora); o outro é cancelado
 * (`signal`). Uma recusa e o "espere um pouco", não. São duas no máximo.
 */
const comOutraTentativa = (buscar, { esperaMs = ESPERA_MS, demoraMs = DEMORA_MS } = {}) => (url, o = {}) => new Promise((resolver, rejeitar) => {
  const ate = Date.now() + (o.prazoMs || PRAZO_MS);
  let andando = 0;
  let foi = false; // a segunda já saiu (ou não vai sair)
  let timer = null;
  const ctrl = new AbortController(); // cancela a que ficou para trás
  const fim = (com, valor) => { clearTimeout(timer); foi = true; com(valor); ctrl.abort(); };
  const tentar = (prazoMs) => {
    andando++;
    Promise.resolve().then(() => buscar(url, { ...o, prazoMs, signal: ctrl.signal })).then((t) => fim(resolver, t), (e) => {
      andando--;
      if (andando) return; // a outra ainda pode chegar
      if (!foi && e && e.passageiro === true && ate - Date.now() - esperaMs >= 500) { clearTimeout(timer); timer = setTimeout(outra, esperaMs); } else fim(rejeitar, e);
    });
  };
  function outra() {
    if (foi) return;
    foi = true;
    if (ate - Date.now() >= 500) tentar(ate - Date.now());
  }
  tentar(ate - Date.now());
  timer = setTimeout(outra, demoraMs);
});

module.exports = { erroHttp, comOutraTentativa, PRAZO_MS };
