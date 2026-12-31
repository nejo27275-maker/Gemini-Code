/* web-inicio.js (v0.112.0) — roda antes do primeiro desenho de toda página da versão web, depois das folhas de estilo e junto
 * com o tema.js (o tema que a pessoa escolheu), que o build põe aqui em cima.
 * Algumas páginas já vêm com a tela de quem chega pela primeira vez (data-visita: o pedido da chave, a lista vazia, como
 * conectar). Só quem chega pela primeira vez a vê na hora. Quem já esteve aqui (o service worker já cuida da página), ou está
 * no app do Android, pode ter uma chave, uma conversa ou um baralho: para ele a parte espera invisível (class="espera",
 * sistema.css) até a página saber o que mostrar, o que leva um instante, porque os arquivos já estão no aparelho. Um endereço
 * que pede outra parte ("/web#chave") também. */
/* E a hora do aparelho, para a saudação do chat já aparecer certa (chat.css mostra só a dela; a mesma regra do chat.js). */
{
  const h = new Date().getHours();
  document.documentElement.dataset.hora = h >= 5 && h < 12 ? 'manha' : h >= 12 && h < 18 ? 'tarde' : 'noite';
}
// (v0.116.0: um endereço que pede algo, como uma conversa ou a volta do Google: a página não troca de versão sozinha no meio)
if (location.hash || location.search) document.documentElement.dataset.pedido = 'sim';
if (!location.hash && location.hostname !== 'appassets.androidplatform.net' && !(navigator.serviceWorker && navigator.serviceWorker.controller)) document.documentElement.classList.add('primeira-visita');

/* Um arquivo que não chegou (a internet do celular caiu no meio) deixava a página pela metade, sem dizer nada: um botão que não
 * responde, uma parte que nunca aparece. Enquanto ela abre, se um arquivo dela falha, ela abre de novo sozinha, uma vez; se
 * faltar outra vez (ou sem internet, ou se a pessoa já escreveu algo), diz o que houve, com o botão. Depois de aberta, nada
 * disto age: quem carrega um arquivo depois cuida do erro dele. */
{
  const INTERVALO_MS = 60000;
  let feito = false;
  const jaTentou = () => {
    try {
      const [onde, quando] = JSON.parse(sessionStorage.getItem('gc-abriu-de-novo') || '["", 0]');
      if (onde === location.pathname && Math.abs(Date.now() - quando) < INTERVALO_MS) return true;
      sessionStorage.setItem('gc-abriu-de-novo', JSON.stringify([location.pathname, Date.now()]));
      return false;
    } catch { return true; } // sem onde anotar, melhor só avisar do que abrir sem parar
  };
  // (só os campos de escrever: um controle deslizante já nasce com um valor que não está escrito na página)
  const escreveu = () => [...document.querySelectorAll('textarea, input')].some((c) => ['textarea', 'text', 'password', 'search', 'email', 'url', 'tel'].includes(c.type) && c.value !== c.defaultValue);
  const avisar = () => {
    document.documentElement.dataset.pronta = 'sim'; // o que esperava os scripts aparece como está
    const criar = (tag, texto, estilo) => { const e = document.createElement(tag); e.textContent = texto; Object.assign(e.style, estilo); return e; };
    const BOTAO = { minHeight: '40px', padding: '8px 14px', borderRadius: '10px', border: '1px solid #9fb3d1', background: 'transparent', color: 'inherit', font: 'inherit', fontWeight: '600', cursor: 'pointer' };
    const faixa = criar('div', '', {
      position: 'fixed', left: '12px', right: '12px', bottom: '12px', zIndex: '2147483001', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px', maxWidth: '640px', margin: '0 auto', boxSizing: 'border-box',
      padding: '12px 14px', borderRadius: '14px', background: '#0b1424', color: '#f4f8ff', font: '14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', boxShadow: '0 8px 28px rgba(0, 0, 0, 0.35)',
    });
    faixa.id = 'aviso-pela-metade';
    faixa.setAttribute('role', 'alert');
    const abrir = criar('button', 'Abrir de novo', BOTAO);
    abrir.type = 'button';
    abrir.addEventListener('click', () => location.reload());
    const fechar = criar('button', '✕', { ...BOTAO, minWidth: '40px' });
    fechar.type = 'button';
    fechar.setAttribute('aria-label', 'Fechar este aviso');
    fechar.addEventListener('click', () => faixa.remove());
    faixa.append(criar('span', navigator.onLine === false ? 'Sem internet: esta página não abriu inteira.' : 'Esta página não abriu inteira: um arquivo dela não chegou (a internet oscilou) ou este navegador é antigo demais.', { flex: '1 1 220px' }), abrir, fechar);
    document.body.append(faixa);
  };
  const faltou = () => {
    if (feito) return;
    feito = true;
    if (navigator.onLine !== false && !escreveu() && !jaTentou()) { location.reload(); return; }
    if (document.body) avisar(); else window.addEventListener('DOMContentLoaded', avisar, { once: true });
  };
  const daqui = (endereco) => String(endereco || '').startsWith(`${location.origin}/`);
  window.addEventListener('error', (e) => {
    if (document.readyState === 'complete') return;
    const a = e.target;
    const arquivo = a instanceof Element;
    if (arquivo ? (a.tagName === 'SCRIPT' && daqui(a.src)) || (a.tagName === 'LINK' && a.rel === 'stylesheet' && daqui(a.href)) : daqui(e.filename)) faltou();
  }, true);
  // v0.115.0: as folhas de estilo vêm antes deste arquivo: uma que falhou já não avisa, e fica sem nenhuma regra
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => daqui(l.href) && !(l.sheet && l.sheet.cssRules.length))) faltou();
}
