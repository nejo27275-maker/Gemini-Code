/* web-inicio.js (v0.112.0) — roda antes do primeiro desenho das páginas da versão web que já vêm com a tela de quem chega
 * pela primeira vez (data-visita: o pedido da chave, a lista vazia, como conectar). Só quem chega pela primeira vez a vê na
 * hora. Quem já esteve aqui (o service worker já cuida da página), ou está no app do Android, pode ter uma chave, uma
 * conversa ou um baralho: para ele a parte espera invisível (class="espera", sistema.css) até a página saber o que mostrar,
 * o que leva um instante, porque os arquivos já estão no aparelho. Um endereço que pede outra parte ("/web#chave") também. */
/* E a hora do aparelho, para a saudação do chat já aparecer certa (chat.css mostra só a dela; a mesma regra do chat.js). */
{
  const h = new Date().getHours();
  document.documentElement.dataset.hora = h >= 5 && h < 12 ? 'manha' : h >= 12 && h < 18 ? 'tarde' : 'noite';
}
if (!location.hash && location.hostname !== 'appassets.androidplatform.net' && !(navigator.serviceWorker && navigator.serviceWorker.controller)) document.documentElement.classList.add('primeira-visita');
