'use strict';
// v0.79.0: a auditoria das páginas do site num Chrome/Chromium de verdade, no celular (390 px, toque) e no computador
// (1280 px), nos temas claro e escuro. Em cada página:
//   - nenhum erro no console e nenhuma violação da CSP (um style="..." barrado apagava a cor de cada faixa da Música);
//   - nenhuma rolagem para o lado e nada saindo da tela (fora o que está num contêiner que rola ou corta);
//   - todo controle com nome (o texto de exemplo não conta), nenhuma imagem sem alt, nenhum id repetido, nada que receba
//     o foco dentro de aria-hidden;
//   - toques de pelo menos 24 px (WCAG 2.5.8; a caixa de marcar conta com o rótulo dela);
//   - texto com contraste de 4,5:1, ou 3:1 o grande (WCAG 1.4.3).
// E estados além da página recém-aberta: o chat com uma resposta (Markdown, código, tabela, a ferramenta e a permissão
// esperando) e a gaveta de conversas aberta no celular (a conversa atrás fica inerte; fechada, ela sai do Tab).
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-auditoria-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const prompt = require('../src/ui/prompt');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const PAGINAS = ['/', '/chat', '/chaves', '/dia', '/plugins', '/design', '/xadrez', '/biblia', '/treino', '/musica', '/automacoes'];
const TELAS = [
  { nome: 'celular', width: 390, height: 844, mobile: true },
  { nome: 'computador', width: 1280, height: 900, mobile: false },
];
const TEMAS = ['light', 'dark'];
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// roda dentro da página (por isso só usa o que o navegador tem) e devolve os problemas achados, um texto para cada
/* global window, document, getComputedStyle */
function auditar() {
  const problemas = [];
  const vw = window.innerWidth;
  const visivel = (el) => {
    if (el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
  };
  const desc = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    else if (typeof el.className === 'string' && el.className.trim()) s += `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`;
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return t ? `${s} "${t}"` : s;
  };
  const nome = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
      if (t) return t;
    }
    if (el.labels && el.labels.length) {
      const t = [...el.labels].map((l) => l.textContent).join(' ').trim();
      if (t) return t;
    }
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
      const t = (el.textContent || '').trim();
      if (t) return t;
    }
    const titulo = el.getAttribute('title');
    if (titulo && titulo.trim()) return titulo.trim();
    if (el.tagName === 'INPUT' && ['submit', 'button', 'reset'].includes(el.type) && el.value) return el.value;
    const img = el.querySelector && el.querySelector('img[alt]');
    if (img && img.alt.trim()) return img.alt;
    return '';
  };

  if (!document.documentElement.lang) problemas.push('a página não diz a língua (<html lang>)');
  if (!document.title.trim()) problemas.push('a página não tem título');
  if (document.documentElement.scrollWidth > vw + 1) problemas.push(`rola para o lado (${document.documentElement.scrollWidth} px numa tela de ${vw})`);

  // saindo da tela: o que não está dentro de um contêiner que rola ou corta
  const corta = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true;
    return false;
  };
  for (const el of document.querySelectorAll('body *')) {
    if (!visivel(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !corta(el)) {
      const pai = el.parentElement && el.parentElement.getBoundingClientRect();
      if (pai && (pai.right > vw + 1 || pai.left < -1)) continue; // o pai já conta
      problemas.push(`sai da tela: ${desc(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
    }
  }

  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) problemas.push(`id repetido: ${id} (${n} vezes)`);

  const CONTROLES = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch], [role=checkbox]';
  for (const el of document.querySelectorAll(CONTROLES)) {
    if (!visivel(el)) continue;
    if (!nome(el)) {
      const exemplo = el.getAttribute('placeholder');
      problemas.push(exemplo ? `só o texto de exemplo como nome: ${desc(el)} ("${exemplo.slice(0, 30)}")` : `controle sem nome: ${desc(el)} ${el.outerHTML.slice(0, 100)}`);
    }
  }
  for (const el of document.querySelectorAll('[aria-hidden="true"]')) {
    for (const f of el.querySelectorAll(CONTROLES)) {
      if (visivel(f) && !f.disabled && f.getAttribute('tabindex') !== '-1') problemas.push(`recebe o foco dentro de aria-hidden: ${desc(f)}`);
    }
  }

  for (const el of document.querySelectorAll('button, a[href], [role=button], input[type=checkbox], input[type=radio], select')) {
    if (!visivel(el)) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue; // link no meio do texto
    let r = el.getBoundingClientRect();
    if ((el.type === 'checkbox' || el.type === 'radio') && el.labels && el.labels.length) {
      let { left, top, right, bottom } = r; // tocar no rótulo marca a caixa: o alvo é a soma dos dois
      for (const l of el.labels) {
        const q = l.getBoundingClientRect();
        left = Math.min(left, q.left); top = Math.min(top, q.top); right = Math.max(right, q.right); bottom = Math.max(bottom, q.bottom);
      }
      r = { width: right - left, height: bottom - top };
    }
    if (Math.min(r.width, r.height) < 24) problemas.push(`alvo pequeno: ${desc(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }

  for (const img of document.querySelectorAll('img')) if (visivel(img) && !img.hasAttribute('alt')) problemas.push(`imagem sem alt: ${desc(img)}`);

  // contraste: a cor do texto contra o fundo de verdade (sem imagem nem transparência no caminho, que não dá para medir)
  const rgb = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const fundo = (el) => {
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      const c = rgb(cs.backgroundColor);
      if (c && c.a > 0.9) return c;
      if (c && c.a > 0) return null;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const vistos = new Set();
  for (const el of document.querySelectorAll('body *')) {
    if (!visivel(el)) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    // um texto com contorno (as peças brancas do xadrez) se lê pelo contorno
    const cor = rgb(parseFloat(cs.webkitTextStrokeWidth) >= 1 ? cs.webkitTextStrokeColor : cs.color);
    const bg = fundo(el);
    if (!cor || !bg || cor.a < 0.9) continue;
    const l1 = lum(cor);
    const l2 = lum(bg);
    const razao = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const tam = parseFloat(cs.fontSize);
    const grande = tam >= 24 || (tam >= 18.66 && Number(cs.fontWeight) >= 700);
    if (razao < (grande ? 3 : 4.5)) {
      const chave = `${cs.color}|${bg.r},${bg.g},${bg.b}`;
      if (!vistos.has(chave)) { vistos.add(chave); problemas.push(`contraste ${razao.toFixed(2)}:1: ${desc(el)} (${cs.color} sobre rgb(${bg.r}, ${bg.g}, ${bg.b}))`); }
    }
  }
  return problemas.slice(0, 30);
}

const RESPOSTA = [
  '## A loja no ar',
  '',
  'Fiz **três** coisas, e o `server.js` já lê a chave do cofre. Veja [a documentação do Express](https://expressjs.com/pt-br/).',
  '',
  '1. criei a rota `/produtos`;',
  '2. liguei o banco;',
  '3. testei.',
  '',
  '> Rode de novo depois de guardar a chave.',
  '',
  '| Rota | Método |',
  '| --- | --- |',
  '| /produtos | GET |',
  '',
  '```js',
  "app.get('/produtos', async (req, res) => res.json(await Produto.find()));",
  '```',
].join('\n');

test('auditoria das páginas num navegador de verdade: celular e computador, claro e escuro, e o chat com resposta, permissão e gaveta', { skip: pular, timeout: 300000 }, async (t) => {
  const site = require('../src/site/servidor');
  const projeto = path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'loja');
  fs.mkdirSync(path.join(projeto, 'src'), { recursive: true });
  fs.writeFileSync(path.join(projeto, '.env.example'), 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\n');
  fs.writeFileSync(path.join(projeto, 'src', 'app.js'), 'process.env.MONGODB_URI; process.env.STRIPE_SECRET_KEY;\n');
  let liberar = null;
  const conversar = async (texto, { historico, onText, onFerramenta }) => {
    onFerramenta('web_fetch');
    onText(RESPOSTA);
    const pergunta = prompt.ask('O agente quer abrir https://expressjs.com/pt-br/. Permitir? (s/n) ');
    if (liberar) liberar();
    await pergunta;
    const final = `${RESPOSTA}\n\nPronto: a loja responde em /produtos.`;
    onText('\n\nPronto: a loja responde em /produtos.');
    return { texto: final, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: final }] }] };
  };
  const s = site.criarServidorSite({ conversar, pasta: projeto, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;

  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  };
  const esperar = async (expr, ms = 15000) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      try { if (await js(expr)) return; } catch { /* trocando de página */ }
      await dormir(100);
    }
    throw new Error(`não aconteceu: ${expr}`);
  };
  const abrir = async (url) => {
    nav.tirarErros();
    await nav.abrir(url);
    await esperar('document.readyState === "complete"');
    await dormir(700); // as chamadas da página ao servidor (histórico, estado) terminam
  };
  const conferir = async (onde) => {
    const problemas = await js(`(${auditar.toString()})()`);
    const erros = nav.tirarErros();
    assert.deepEqual([...erros, ...problemas], [], `${onde}:\n  - ${[...erros, ...problemas].join('\n  - ')}`);
  };
  const emular = async (tela, tema) => {
    await nav.enviar('Emulation.setDeviceMetricsOverride', { width: tela.width, height: tela.height, deviceScaleFactor: 1, mobile: tela.mobile });
    await nav.enviar('Emulation.setTouchEmulationEnabled', tela.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
    await nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });
  };

  // 1) a primeira visita leva a chave da sessão (no fragmento); as próximas usam a que a página guardou
  await emular(TELAS[1], 'light');
  await abrir(s.endereco('/chat'));
  await esperar('!document.getElementById("texto").disabled');

  // 2) o chat com uma resposta e a permissão esperando: o cartão também passa na auditoria
  const pediu = new Promise((r) => { liberar = r; });
  await js(`(() => { const t = document.getElementById('texto'); t.value = 'põe a loja no ar'; document.getElementById('form').requestSubmit(); })()`);
  await pediu;
  await esperar('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Permitir")');
  await dormir(300);
  await conferir('computador/claro /chat com a permissão esperando');
  await js('[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Permitir").click()');
  await esperar('document.body.innerText.includes("Pronto: a loja responde em /produtos.")');
  await dormir(500);

  // 3) cada página, em cada tela e tema (o chat e a voz já com a conversa de cima)
  for (const tela of TELAS) {
    for (const tema of TEMAS) {
      await emular(tela, tema);
      for (const pagina of PAGINAS) {
        await abrir(`http://127.0.0.1:${porta}${pagina}`);
        await conferir(`${tela.nome}/${tema} ${pagina}`);
      }
      if (!tela.mobile) continue;
      // 4) a gaveta de conversas no celular: aberta, a conversa atrás fica inerte e o foco vai para a busca; fechada,
      //    ela sai do Tab e do leitor de tela, e o foco volta ao botão Conversas
      await abrir(`http://127.0.0.1:${porta}/chat`);
      assert.equal(await js('getComputedStyle(document.getElementById("lateral")).visibility'), 'hidden', 'fechada, a gaveta não recebe o foco');
      await js('document.getElementById("btn-conversas").click()');
      await esperar('document.querySelector(".principal").inert === true && document.getElementById("lateral").contains(document.activeElement)');
      await esperar('document.querySelectorAll("#lista-conversas .item-conversa").length > 0');
      await dormir(400); // termina de deslizar
      await conferir(`${tela.nome}/${tema} /chat com a gaveta aberta`);
      await js('document.getElementById("btn-fechar-lateral").click()');
      await esperar('document.querySelector(".principal").inert === false && document.activeElement === document.getElementById("btn-conversas")');
      await esperar('getComputedStyle(document.getElementById("lateral")).visibility === "hidden"');
    }
  }
});

test('auditoria da versão web (gemini-code webapp) num navegador de verdade: cada aba, no celular e no computador, claro e escuro', { skip: pular, timeout: 180000 }, async (t) => {
  const web = require('../src/webCommands');
  const s = web.criarServidor();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => s.close());
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  t.after(() => nav.fechar());
  const js = async (expr) => {
    const r = await nav.enviar('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`na página: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result ? r.result.value : undefined;
  };
  for (const tela of TELAS) {
    for (const tema of TEMAS) {
      await nav.enviar('Emulation.setDeviceMetricsOverride', { width: tela.width, height: tela.height, deviceScaleFactor: 1, mobile: tela.mobile });
      await nav.enviar('Emulation.setTouchEmulationEnabled', tela.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
      await nav.enviar('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });
      nav.tirarErros();
      await nav.abrir(`http://127.0.0.1:${s.address().port}/`);
      const fim = Date.now() + 15000;
      while (Date.now() < fim && !(await js('document.readyState === "complete" && Boolean(document.querySelector("button.aba"))').catch(() => false))) await dormir(100);
      await dormir(700);
      for (const aba of ['conversa', 'site', 'chave', 'ajustes']) {
        await js(`document.querySelector('button.aba[data-aba="${aba}"]').click()`);
        await dormir(300);
        const problemas = await js(`(${auditar.toString()})()`);
        const erros = nav.tirarErros();
        assert.deepEqual([...erros, ...problemas], [], `web ${tela.nome}/${tema} aba ${aba}:\n  - ${[...erros, ...problemas].join('\n  - ')}`);
      }
    }
  }
});
