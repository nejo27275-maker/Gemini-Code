/* aprender-aviso.js (v0.107.0) — aprender sozinha, no chat: embaixo da resposta, o que ela acabou de anotar (com
 * "Desfazer"); quando ela não soube, "posso estudar isso?"; e o /aprender. A lista inteira fica na página "O que eu
 * aprendi" (/aprendizado). Tudo do servidor (/api/aprender/*) entra como texto (textContent). */
(function () {
  'use strict';
  const G = window.GeminiSite;

  function criar(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function botao(texto, aoTocar, primario = false) {
    const b = criar('button', `botao-sec aprendeu-botao${primario ? ' aprendeu-primario' : ''}`, texto);
    b.type = 'button';
    b.addEventListener('click', aoTocar);
    return b;
  }
  const frase = (t) => { const s = String(t || '').trim(); return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : ''; };

  // o núcleo (para ler o "/aprender ...") só quando alguém usa o comando; na versão web ele já está na página
  let nucleo = null;
  function carregarNucleo() {
    if (window.GeminiAprender) return Promise.resolve(window.GeminiAprender);
    nucleo = nucleo || new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = '/aprender-nucleo.js';
      s.onload = () => ok(window.GeminiAprender);
      s.onerror = () => { nucleo = null; s.remove(); falha(new Error('sem conexão com o agente')); };
      document.head.append(s);
    });
    return nucleo;
  }

  /**
   * `api(rota, corpo)`: o servidor da página; `anunciar`: a linha de estado do chat; `abrirPagina`: vai a "O que eu
   * aprendi"; `perguntar(texto)`: manda a pergunta de novo (depois de um estudo).
   */
  function montar({ api, anunciar, abrirPagina, perguntar }) {
    async function chamar(acao, corpo = {}) {
      const r = await api(`/api/aprender/${acao}`, corpo);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
      return d;
    }

    function linha(texto, acao = null) {
      const p = criar('p', 'aprendeu-linha');
      const luz = criar('span', 'aprendeu-luz', '\u{1F4A1}');
      luz.setAttribute('aria-hidden', 'true');
      p.append(luz, criar('span', 'aprendeu-texto', texto));
      if (acao) p.append(acao);
      return p;
    }
    /** "Aprendi: ... [Desfazer]"; a que parou por atrapalhar, "[Voltar a usar]". */
    function daNovidade(n) {
      const parou = n.tipo === 'parou';
      const b = botao(parou ? 'Voltar a usar' : 'Desfazer', async () => {
        b.disabled = true;
        try {
          await chamar(parou ? 'parar' : 'desfazer', parou ? { id: n.id, parar: false } : { id: n.id });
          p.querySelector('.aprendeu-texto').textContent = parou ? `Voltei a usar: ${n.texto.replace(/^[^:]*: /, '')}` : 'Desfiz: esqueci isso.';
          b.remove();
          anunciar(parou ? 'Voltei a usar.' : 'Desfeito.');
        } catch (e) { b.disabled = false; anunciar(frase(e.message)); }
      });
      b.setAttribute('aria-label', `${parou ? 'Voltar a usar' : 'Desfazer'}: ${n.texto}`);
      const p = linha(n.texto, b);
      return p;
    }

    /** Um estudo no meio da conversa: a oferta (quando ela não soube), o andamento com "Parar" e o resultado com a fonte. */
    function cartaoDoEstudo({ assunto, id = '', pergunta = '' }) {
      const caixa = criar('div', 'aprendeu-estudo');
      const texto = criar('p', 'aprendeu-texto');
      const botoes = criar('div', 'aprendeu-botoes');
      caixa.setAttribute('role', 'group');
      caixa.setAttribute('aria-label', `Estudar: ${assunto}`);
      caixa.append(texto, botoes);
      const mostrar = (t, ...bs) => {
        const comFoco = botoes.contains(document.activeElement);
        texto.textContent = t;
        botoes.replaceChildren(...bs);
        if (comFoco && bs.length) bs[0].focus();
      };
      async function estudar() {
        const parar = botao('Parar', async () => { parar.disabled = true; try { await chamar('parar-estudo'); } catch { /* o fim do estudo diz */ } });
        mostrar(`Estudando ${assunto}: leio a Wikipédia, anoto e faço uma prova…`, parar);
        anunciar(`Estudando ${assunto}…`);
        let r = null;
        let t;
        try { r = await chamar('estudar', { assunto, id }); t = frase(`${r.assunto ? `${r.assunto}: ` : ''}${r.motivo}`); } catch (e) { t = frase(e.message); }
        const aprendeu = Boolean(r && Array.isArray(r.novidades) && r.novidades.length);
        const depoisDele = [];
        if (aprendeu && pergunta) depoisDele.push(botao('Perguntar de novo', (ev) => { ev.currentTarget.remove(); perguntar(pergunta); }, true));
        if (aprendeu) depoisDele.push(botao('Ver o que anotei', abrirPagina));
        if (!r || r.erro === true || r.parado === true || r.ocupada === true) depoisDele.push(botao('Tentar de novo', estudar));
        mostrar(t, ...depoisDele);
        const fontes = r && Array.isArray(r.fontes) ? G.caixaDeFontes({ fontes: r.fontes.map((f) => ({ uri: f && f.url, titulo: f && f.titulo })) }) : null;
        if (fontes) texto.after(fontes);
        anunciar(t);
      }
      return {
        caixa,
        estudar,
        oferecer() {
          mostrar(`Isso eu não sei bem: “${assunto}”. Posso estudar na Wikipédia e guardar o que aprender?`,
            botao('Estudar agora', estudar, true),
            botao('Sempre fazer isso', async () => { try { await chamar('estudo', { estudo: 'sozinha' }); } catch (e) { anunciar(frase(e.message)); return; } await estudar(); }),
            botao('Agora não', () => { caixa.remove(); }));
        },
      };
    }

    /** Depois de uma resposta que pode ter ensinado algo: espera a anotação ficar pronta e mostra embaixo dela. */
    async function depois(m, pergunta) {
      let d;
      try { d = await chamar('novidades'); } catch { return; }
      const partes = (Array.isArray(d.novidades) ? d.novidades : []).filter((n) => n && typeof n.id === 'string' && typeof n.texto === 'string').map(daNovidade);
      if (typeof d.recado === 'string' && d.recado) partes.push(linha(d.recado));
      if (partes.length) partes[partes.length - 1].append(botao('Ver tudo', abrirPagina));
      if (d.lacuna && typeof d.lacuna.assunto === 'string') {
        const c = cartaoDoEstudo({ assunto: d.lacuna.assunto, id: d.lacuna.id, pergunta });
        c.oferecer();
        partes.push(c.caixa);
      }
      if (!partes.length || !m.li.isConnected) return;
      const caixa = criar('div', 'aprendeu');
      caixa.append(...partes);
      m.embaixo(caixa);
      anunciar(partes[0].querySelector('.aprendeu-texto').textContent);
    }

    /** "/aprender ...": o que tem resposta curta acontece aqui (`mostrar(texto ou elemento)`); o resto é na página. */
    async function comando(escrito, mostrar) {
      try {
        const N = await carregarNucleo();
        const c = N.lerComando(escrito);
        const falar = (r) => mostrar([...(r.novidades || []).map((n) => n.texto), r.recado || ''].filter(Boolean).join(' '));
        if (c.acao === 'ensinar' && !/^(?:ajuda|help)$/i.test(c.texto)) falar(await chamar('ensinar', { texto: c.texto }));
        else if (c.acao === 'ligar' || c.acao === 'desligar') { await chamar('ligar', { ligado: c.acao === 'ligar' }); mostrar(c.acao === 'ligar' ? 'Aprender ligado: anoto o que você me ensina e uso nas próximas conversas.' : 'Aprender desligado: o que eu sabia continua guardado, sem uso.'); } else if (c.acao === 'estudo') {
          await chamar('estudo', { estudo: c.estudo });
          mostrar(c.estudo === 'sozinha' ? 'Quando eu não souber algo e a conversa ficar parada, eu estudo sozinha (até 3 por dia).' : c.estudo === 'nao' ? 'Não estudo mais o que eu não souber.' : 'Pergunto antes de estudar.');
        } else if (c.acao === 'parar-estudo') mostrar((await chamar('parar-estudo')).parou ? 'Parei o estudo.' : 'Não estou estudando nada agora.');
        else if (c.acao === 'desfazer' && !c.codigo) {
          const ultima = (await chamar('estado')).itens[0];
          if (!ultima) { mostrar('Não há nada para desfazer.'); return; }
          await chamar('desfazer', { id: ultima.id });
          mostrar(ultima.antes ? `Desfiz. Voltou a ser: ${ultima.antes}` : `Desfiz: esqueci “${ultima.texto}”.`);
        } else if (c.acao === 'estudar' && c.texto) {
          const cartao = cartaoDoEstudo({ assunto: c.texto });
          mostrar(cartao.caixa);
          await cartao.estudar();
        } else abrirPagina();
      } catch (e) { mostrar(frase(e.message === 'não encontrado' ? 'nesta sessão (de convidado), ela não aprende' : e.message)); }
    }
    return Object.freeze({ depois, comando });
  }

  window.GeminiAprenderAviso = Object.freeze({ criar: montar });
})();
