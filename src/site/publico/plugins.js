/* plugins.js (v0.65.0) — a página dos plugins: as ferramentas extras (ligar e desligar no chat comum; as sensíveis
 * pedem um "sim" a mais), os aliados (conversar com um), os conectores (MCP) e as skills (só para ver).
 * Tudo montado elemento por elemento (textContent); o servidor confere o que pode ser ligado. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  const criar = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code site)');
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.erro || `HTTP ${r.status}`), { precisaConfirmar: d.precisaConfirmar });
    return d;
  }
  async function confirmarSensivel(p) {
    const { valor } = await G.abrirDialogo($('dlg-sensivel'), { antes: () => {
      $('dlg-sensivel-titulo').textContent = `Ligar "${p.nome}"?`;
      $('dlg-sensivel-texto').textContent = p.aviso || 'Este plugin mexe em algo sensível.';
    } });
    return valor === 'sim';
  }

  function cartaoPlugin(p) {
    const li = criar('li', `plugin${p.ligado ? ' ligado' : ''}`);
    li.dataset.id = p.id;
    const nome = criar('span', 'nome-plugin', p.nome);
    if (p.sensivel) nome.append(criar('span', 'selo-sensivel', 'sensível'));
    if (p.parcial) nome.append(criar('span', 'selo-parcial', '(em parte)'));
    const D = window.DesenhosNucleo; // v0.112.0: o desenho de cada plugin
    if (D) li.append(D.ladrilho(D.doPlugin(p.id), document));
    // v0.105.0: na versão web, o lugar do plugin (a página dele, ou só no aparelho) no lugar da chave de ligar
    if (p.web) {
      const lugar = p.web.pagina && /^\/[a-z]+(?:\?(?:aba|modo)=[a-z0-9-]+|#pedido=[\w.%!'()*~-]+)?$/.test(p.web.pagina) ? Object.assign(criar('a', 'botao', 'Abrir'), { href: p.web.pagina }) : criar('span', 'selo-parcial', 'só no aparelho');
      li.append(nome, lugar, criar('p', 'descricao', p.descricao));
      return li;
    }
    const chave = criar('button', 'chave');
    chave.type = 'button';
    chave.setAttribute('role', 'switch');
    chave.setAttribute('aria-checked', String(p.ligado));
    chave.setAttribute('aria-label', `${p.ligado ? 'Desligar' : 'Ligar'} ${p.nome}`);
    chave.addEventListener('click', async () => {
      const ligar = !p.ligado;
      if (ligar && p.sensivel && !(await confirmarSensivel(p))) return;
      chave.disabled = true;
      try {
        const d = await chamar('/api/plugins/ligar', { id: p.id, ligado: ligar, ...(ligar && p.sensivel ? { confirmado: true } : {}) });
        li.replaceWith(cartaoPlugin(d.plugin));
        status(d.plugin.ligado ? `"${p.nome}" ligado no chat comum.` : `"${p.nome}" desligado.`);
      } catch (e) { status(e.message, true); chave.disabled = false; }
    });
    li.append(nome, chave, criar('p', 'descricao', p.descricao));
    return li;
  }

  function cartaoAliado(a, atual, podeTrocar) {
    const li = criar('li', `aliado${a.nome === atual ? ' atual' : ''}`);
    li.append(criar('span', 'nome-plugin', a.nome));
    if (a.nome === atual) li.append(criar('span', 'selo-parcial', 'conversando agora'));
    else if (podeTrocar) {
      const b = criar('button', 'botao', 'Conversar');
      b.type = 'button';
      b.addEventListener('click', async () => {
        try {
          await chamar('/api/aliado', { nome: a.nome });
          location.href = `/chat#t=${encodeURIComponent(token)}`;
        } catch (e) { status(e.message, true); }
      });
      li.append(b);
    } else li.append(criar('span'));
    li.append(criar('p', 'descricao', a.descricao || ''));
    return li;
  }

  function linha(nome, detalhe) {
    const li = criar('li', 'linha');
    li.append(criar('span', 'nome-plugin', nome), criar('span', 'detalhe', detalhe));
    return li;
  }

  async function carregar() {
    let d;
    try { d = await chamar('/api/plugins/lista'); } catch (e) { status(e.message, true); return; }
    $('lista-plugins').replaceChildren(...d.plugins.map(cartaoPlugin));
    $('lista-aliados').replaceChildren(...d.aliados.map((a) => cartaoAliado(a, d.aliado, d.trocaDeAliado)));
    $('aliados-vazio').hidden = d.aliados.length > 0;
    $('lista-conectores').replaceChildren(...d.conectores.map((c) => linha(c.nome, `${c.tipo}${c.ligado ? '' : ' · desligado'}`)));
    $('conectores-vazio').hidden = d.conectores.length > 0;
    $('lista-skills').replaceChildren(...d.skills.map((s) => linha(s.nome, s.descricao)));
    $('skills-vazio').hidden = d.skills.length > 0;
    status('');
  }

  // o voltar leva a chave junto (como as outras páginas)
  $('btn-voltar').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    location.href = `/chat#t=${encodeURIComponent(token)}`;
  });

  carregar();
  window.__plugins = Object.freeze({ carregar });
})();
