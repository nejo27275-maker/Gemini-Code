/* chaves.js (v0.73.0) — a aba Chaves do site: a chave do Gemini e o app do Google (o cliente OAuth), só de escrita.
 * O servidor diz só SE há uma chave (nunca o valor); os campos esvaziam na hora do envio; nada daqui vai para a IA.
 * E o "Testar tudo": o teste de verdade (src/testeReal.js), mostrado só com textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  function mensagem(id, texto, erro = false) {
    $(id).textContent = texto || '';
    $(id).classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code site)');
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }
  async function carregar() {
    let d;
    try { d = await chamar('/api/chaves/estado'); } catch (e) { mensagem('gemini-msg', e.message, true); return; }
    const g = d.gemini || {};
    $('gemini-estado').textContent = g.protegida ? 'A chave está protegida por senha: troque pelo terminal (gemini-code config remove-passphrase e depois set-key).'
      : g.configurada ? 'Chave guardada ✓ (ela não aparece mais, nem para você).' : 'Nenhuma chave guardada.';
    $('gemini-estado').classList.toggle('ok', Boolean(g.configurada));
    $('gemini-salvar').disabled = Boolean(g.protegida);
    const o = d.google || {};
    const servicos = Array.isArray(o.servicos) && o.servicos.length ? ` (${o.servicos.join(', ')})` : '';
    $('google-estado').textContent = !o.configurado ? 'Nenhum app do Google guardado.'
      : o.conectado ? `App do Google guardado ✓ e conectado${servicos}.` : 'App do Google guardado ✓. Falta conectar: abra Meu dia e toque em "Conectar ao Google".';
    $('google-estado').classList.toggle('ok', Boolean(o.configurado));
  }

  $('form-gemini').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const campo = $('gemini-chave');
    const chave = campo.value.trim();
    campo.value = ''; // sai da tela na hora
    if (!chave) { mensagem('gemini-msg', 'Cole a chave primeiro.', true); return; }
    $('gemini-salvar').disabled = true;
    mensagem('gemini-msg', 'Conferindo com o Google…');
    try {
      const d = await chamar('/api/chave', { chave });
      mensagem('gemini-msg', d.conferida ? 'Pronto: chave conferida e guardada.' : 'Chave guardada (não deu para conferir agora; a primeira conversa confere).');
    } catch (e) {
      mensagem('gemini-msg', e.message, true);
    }
    $('gemini-salvar').disabled = false;
    carregar();
  });

  $('form-google').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const json = $('google-json').value.trim();
    const id = $('google-id').value.trim();
    const segredo = $('google-segredo').value.trim();
    // os campos esvaziam na hora (o que foi colado não fica na tela)
    $('google-json').value = '';
    $('google-segredo').value = '';
    if (!json && !(id && segredo)) { mensagem('google-msg', 'Cole o conteúdo do arquivo, ou digite o ID e a chave secreta.', true); return; }
    $('google-salvar').disabled = true;
    try {
      const d = await chamar('/api/chaves/google', json ? { json } : { id, segredo });
      $('google-id').value = '';
      mensagem('google-msg', d.mudou ? 'Pronto: app do Google guardado. Agora conecte na página Meu dia.' : 'É o mesmo app de antes: nada mudou.');
    } catch (e) {
      mensagem('google-msg', e.message, true);
    }
    $('google-salvar').disabled = false;
    carregar();
  });

  // "Testar tudo" (o mesmo teste do "gemini-code testar"): cada linha com o ícone, o nome, o texto e o conserto
  const ICONES = { ok: '✓', aviso: '!', falhou: '✗', pulado: '–' };
  const ROTULOS = { ok: 'funcionando', aviso: 'aviso', falhou: 'problema', pulado: 'não testado' };
  function mostrarResultados(lista) {
    const ul = $('testar-lista');
    ul.replaceChildren();
    for (const r of Array.isArray(lista) ? lista : []) {
      const estado = Object.prototype.hasOwnProperty.call(ICONES, r && r.estado) ? r.estado : 'falhou';
      const li = document.createElement('li');
      li.className = `res res-${estado}`;
      const icone = document.createElement('span');
      icone.className = 'res-icone';
      icone.textContent = ICONES[estado];
      icone.setAttribute('aria-label', ROTULOS[estado]);
      const corpo = document.createElement('div');
      const nome = document.createElement('strong');
      nome.textContent = String((r && r.nome) || '');
      const texto = document.createElement('span');
      texto.textContent = `: ${String((r && r.texto) || '')}`;
      corpo.append(nome, texto);
      if (r && r.dica) {
        const dica = document.createElement('small');
        dica.className = 'res-dica';
        dica.textContent = `→ ${String(r.dica)}`;
        corpo.append(dica);
      }
      li.append(icone, corpo);
      ul.append(li);
    }
    ul.hidden = !ul.children.length;
  }
  $('form-testar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const botao = $('testar');
    if (botao.disabled) return;
    botao.disabled = true;
    $('testar-lista').hidden = true;
    mensagem('testar-msg', 'Testando de verdade… pode levar até 1 minuto.');
    let cidade = '';
    try { cidade = localStorage.getItem('gc-dia-cidade') || ''; } catch { /* sem armazenamento */ }
    try {
      const d = await chamar('/api/chaves/testar', { ultra: $('testar-ultra').checked, notificar: $('testar-notificar').checked, ...(cidade ? { cidade } : {}) });
      mostrarResultados(d.resultados);
      mensagem('testar-msg', String(d.resumo || ''), (d.resultados || []).some((r) => r && r.estado === 'falhou'));
    } catch (e) {
      mensagem('testar-msg', e.message, true);
    }
    botao.disabled = false;
  });

  // as outras páginas, com a mesma chave da sessão
  for (const [id, pagina] of [['btn-voltar', '/chat'], ['link-dia', '/dia']]) {
    $(id).addEventListener('click', (ev) => {
      if (!token) return;
      ev.preventDefault();
      location.href = `${pagina}#t=${encodeURIComponent(token)}`;
    });
  }

  if (!api) { mensagem('gemini-msg', 'Abra esta página pelo endereço que o terminal mostrou (gemini-code site).', true); return; }
  carregar();
})();
