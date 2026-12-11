/* web-trava.js (v0.88.0) — a senha do app vale para o site todo. Nas páginas da versão web (o chat, o estudo, o xadrez,
 * a música, o treino e o design), com a senha do app e sem a sessão desta aba, uma tela cobre a página:
 *  - o resto da página fica inerte (`inert`: o Tab, o leitor de tela e o toque não chegam nela) e um diálogo que a
 *    página abrir por baixo fecha na hora;
 *  - destrancar (B.destrancar, que espera mais a cada senha errada) recarrega a página: ela abre de novo, com os dados;
 *  - trancar (15 minutos sem uso, o "Trancar" de outra aba) e apagar tudo também recarregam: o que estava aberto sai da
 *    tela e da memória;
 *  - "Esqueci a senha" (dois toques) apaga o que estava criptografado (a chave, as conversas, os sites, os designs e os
 *    treinos anotados); o que as páginas guardam sem o cofre (os cartões do estudo, as partidas, as músicas) fica.
 * Hospedada de verdade, no GitHub Pages (que não manda o cabeçalho frame-ancestors), uma página aberta dentro da página
 * de outro site (que poderia enganar os toques) fica coberta e inerte, só com o link para abrir direto.
 * O app (web.html) tem a sua própria tela da trava e a mesma recusa, no web.js. */
(function () {
  'use strict';

  const B = window.GeminiWebBase;
  if (!B) return;

  const CHAVE_MOTIVO = 'gc-web-trava-motivo';
  const PRAZO_SEGUNDO_TOQUE_MS = 6000;
  const EM_OUTRO_SITE = window.top !== window.self;
  let travada = false; // a página está coberta (pela senha ou por estar dentro de outro site)
  let recarregando = false;

  /** Recarrega a página (uma vez); o motivo aparece na tela da trava depois. */
  function recarregar(motivo) {
    if (recarregando) return;
    recarregando = true;
    try {
      if (motivo) window.sessionStorage.setItem(CHAVE_MOTIVO, String(motivo).slice(0, 200));
    } catch { /* sem armazenamento: a tela só não diz o motivo */ }
    window.location.reload();
  }
  function lerMotivo() {
    try {
      const m = window.sessionStorage.getItem(CHAVE_MOTIVO) || '';
      window.sessionStorage.removeItem(CHAVE_MOTIVO);
      return m;
    } catch { return ''; }
  }

  B.aoMudar((ev) => {
    if (!ev) return;
    if (ev.tipo === 'trancado' && !travada) recarregar(ev.motivo || 'Trancado.');
    else if (ev.tipo === 'apagado') recarregar('');
  });
  // a página voltou do cache do navegador (o Voltar) depois de trancar: abre de novo, já trancada
  window.addEventListener('pageshow', (ev) => {
    if (!ev.persisted || travada) return;
    B.cofre.estado().then((e) => { if (e && e.trancado) recarregar(''); }, () => {});
  });

  function el(tag, props, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'texto') e.textContent = v;
      else if (k === 'classe') e.className = v;
      else e.setAttribute(k, v);
    }
    for (const f of filhos) if (f) e.append(f);
    return e;
  }

  /** Cobre a página com `tela`: o resto fica inerte (também o que ela puser depois) e nenhum diálogo dela abre por cima. */
  function cobrir(tela) {
    travada = true;
    const inerte = (n) => {
      if (n === tela || n.nodeType !== 1 || ['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'NOSCRIPT'].includes(n.tagName)) return;
      n.inert = true;
    };
    for (const n of [...document.body.children]) inerte(n);
    new window.MutationObserver((lista) => {
      for (const m of lista) for (const n of m.addedNodes) inerte(n);
    }).observe(document.body, { childList: true });
    new window.MutationObserver((lista) => {
      for (const m of lista) {
        const d = m.target;
        if (d.tagName === 'DIALOG' && d.open && !tela.contains(d)) d.close();
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    document.documentElement.classList.add('trava-web-aberta');
    document.body.append(tela);
  }

  /** Dentro da página de outro site: só o aviso e o link que abre esta página direto (na janela inteira). */
  function foraDoLugar() {
    const abrir = el('a', { href: window.location.href, target: '_top', rel: 'noopener noreferrer', classe: 'trava-web-link', texto: 'Abrir direto' });
    cobrir(el('div', { classe: 'trava-web', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'trava-web-titulo' },
      el('div', { classe: 'trava-web-caixa' },
        el('h2', { id: 'trava-web-titulo', texto: 'Abra o Gemini Code direto' }),
        el('p', { texto: 'Por segurança, o Gemini Code Web só abre direto no endereço dele, nunca dentro de outro site.' }),
        abrir)));
    abrir.focus();
  }

  function mostrar(motivo) {
    const campo = el('input', { id: 'trava-web-senha', type: 'password', autocomplete: 'current-password', maxlength: '200' });
    const entrar = el('button', { type: 'submit', classe: 'trava-web-entrar', texto: 'Abrir' });
    const esqueci = el('button', { type: 'button', texto: 'Esqueci a senha' });
    const estado = el('p', { classe: 'trava-web-estado', role: 'status', 'aria-live': 'polite' });
    const form = el('form', { novalidate: '', autocomplete: 'off' },
      el('label', { for: 'trava-web-senha', texto: 'Senha do app' }),
      campo,
      el('div', { classe: 'trava-web-botoes' }, entrar, esqueci));
    const tela = el('div', { classe: 'trava-web', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'trava-web-titulo' },
      el('div', { classe: 'trava-web-caixa' },
        el('h2', { id: 'trava-web-titulo', texto: 'O Gemini Code está trancado' }),
        motivo ? el('p', { classe: 'trava-web-motivo', texto: motivo }) : null,
        el('p', { texto: 'A sua chave e as suas conversas estão criptografadas neste navegador. Digite a senha do app para abrir.' }),
        form,
        estado,
        el('p', { classe: 'trava-web-dica', texto: 'Sem a senha, o que está criptografado não abre. Os cartões do estudo, as partidas de xadrez e as músicas não usam a senha e continuam aqui.' })));

    function dizer(texto, perigo = false) {
      estado.textContent = texto;
      estado.classList.toggle('trava-web-perigo', Boolean(perigo && texto));
    }

    cobrir(tela);
    campo.focus();

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const senha = campo.value;
      campo.value = '';
      if (!senha) { dizer('Digite a senha do app.', true); campo.focus(); return; }
      entrar.disabled = true;
      dizer('Abrindo…');
      const r = await B.destrancar(senha).catch(() => ({ ok: false, espera: 1 }));
      if (r && r.ok) { dizer('Aberto.'); recarregar(''); return; }
      // cada erro espera mais (até 30 s): adivinhar a senha pela tela fica lento
      const espera = Math.max(1, Math.min(30, Number(r && r.espera) || 1));
      dizer(`Senha errada. Tente de novo em ${espera} s.`, true);
      setTimeout(() => {
        entrar.disabled = false;
        if (estado.textContent.startsWith('Senha errada')) dizer('Senha errada.', true);
        campo.focus();
      }, espera * 1000);
    });

    // "Esqueci a senha": o primeiro toque avisa; o segundo (em 6 s) apaga
    let armado = 0;
    esqueci.addEventListener('click', async () => {
      if (Date.now() - armado > PRAZO_SEGUNDO_TOQUE_MS) {
        armado = Date.now();
        esqueci.textContent = 'Toque de novo para apagar';
        dizer('Tocar de novo apaga deste navegador a chave do Gemini, as conversas, os sites, os designs e os treinos anotados. Não tem como desfazer.', true);
        setTimeout(() => {
          if (!armado || Date.now() - armado < PRAZO_SEGUNDO_TOQUE_MS) return;
          armado = 0;
          esqueci.textContent = 'Esqueci a senha';
          dizer('');
        }, PRAZO_SEGUNDO_TOQUE_MS + 100);
        return;
      }
      armado = 0;
      esqueci.disabled = true;
      entrar.disabled = true;
      dizer('Apagando…');
      try { await B.apagarTudo(); } catch { /* recarrega do mesmo jeito: o que sobrou continua trancado */ }
      recarregar('');
    });
  }

  function comecar() {
    if (EM_OUTRO_SITE) { foraDoLugar(); return; }
    const motivo = lerMotivo();
    B.cofre.estado().then((e) => { if (e && e.trancado && !travada) mostrar(motivo); }, () => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comecar, { once: true });
  else comecar();
})();
