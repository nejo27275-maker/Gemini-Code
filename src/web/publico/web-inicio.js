/* web-inicio.js (v0.112.0) — roda antes do primeiro desenho do chat na versão web. A tela de começo já vem pronta para a
 * primeira visita (webCommands.js, primeiraVisita). Quem já esteve aqui (o service worker já cuida da página), ou está no
 * app do Android, pode ter a chave e uma conversa aberta: para ele a tela fica invisível até o chat.js saber o que mostrar,
 * o que leva um instante, porque os arquivos já estão no aparelho. */
if (location.hostname === 'appassets.androidplatform.net' || (navigator.serviceWorker && navigator.serviceWorker.controller)) document.documentElement.classList.add('ja-veio');
