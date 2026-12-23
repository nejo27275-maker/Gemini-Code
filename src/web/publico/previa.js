/* previa.js (v0.73.0) — a prévia do site criado. Esta página roda num quadro isolado (sandbox sem allow-same-origin:
 * uma origem opaca, sem acesso à chave nem aos dados do app) e com a sua própria política: o código do site pode rodar,
 * mas não acessa a internet (connect-src 'none'), não abre janelas nem envia formulários. Ela aceita UMA mensagem, só
 * da página que a abriu, com o HTML, e avisa quando está pronta para recebê-la (v0.107.0: sem o aviso, o app a abre de
 * novo). */
(function () {
  'use strict';
  let usado = false;
  window.addEventListener('message', function (e) {
    if (usado || e.source !== window.parent || !e.data || e.data.tipo !== 'gc-previa' || typeof e.data.html !== 'string' || e.data.html.length > 2 * 1024 * 1024) return;
    usado = true;
    document.open();
    document.write(e.data.html);
    document.close();
  });
  window.parent.postMessage({ tipo: 'gc-previa-pronta' }, '*');
})();
