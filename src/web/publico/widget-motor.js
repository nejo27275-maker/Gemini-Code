/* widget-motor.js (v0.107.0) — o widget do Android respondido dentro do app, sem o Termux: o mesmo papel do src/widget.js
 * do gemini-code, com o motor da versão web (web-api.js): a chave e as conversas são as do app, cifradas nele.
 *  - A conversa do widget é uma das conversas do app (a mesma no widget e no chat); qual é, fica no localStorage.
 *  - Ninguém confirma nada aqui: a IA responde sem ferramentas (nem cria imagem). Para isso, "Abrir no chat".
 *  - Com a senha do app, o widget não abre nada (o cofre tranca): ele diz para abrir o app.
 * A saída é o bloco de linhas do widget-nucleo.js (montarSaida), o mesmo que o gemini-code do Termux escreve. */
(function () {
  'use strict';

  const API = window.GeminiWebApi;
  const G = window.GeminiSite;
  const NW = window.WidgetNucleo;
  const Sg = window.GeminiSegredos;
  const C = window.GeminiConversas;
  const DO_WIDGET = 'gc-widget-conversa';
  const DA_ABA = 'gc-web-conversa'; // a conversa aberta nesta página (web-api.js)
  const PRAZO_MS = 150000;

  function marcada() {
    let id = null;
    try { id = localStorage.getItem(DO_WIDGET); } catch { /* sem armazenamento */ }
    return id && C.ID_OK.test(id) ? id : null;
  }
  function marcar(id) {
    try { if (id) localStorage.setItem(DO_WIDGET, id); else localStorage.removeItem(DO_WIDGET); } catch { /* sem armazenamento */ }
  }
  function usarNaPagina(id) {
    try { if (id) sessionStorage.setItem(DA_ABA, id); else sessionStorage.removeItem(DA_ABA); } catch { /* sem armazenamento */ }
  }
  async function pedir(caminho, corpo, opcoes) {
    const r = await API.pedir(caminho, corpo, opcoes);
    return { r, status: r.status, ok: r.ok };
  }
  const corpoDe = async (x) => { try { return await x.r.json(); } catch { return {}; } };
  const falasDe = (mensagens) => (Array.isArray(mensagens) ? mensagens : []).slice(-NW.MAX_FALAS).map((m) => ({
    quem: m.quem === 'voce' ? 'voce' : 'agente',
    texto: window.BichinhoNucleo ? window.BichinhoNucleo.figurinhasComoNome(String(m.texto || '')) : String(m.texto || ''),
  }));

  /** O motivo do erro como uma frase (na tela inicial ele aparece sozinho, sem o "Erro:" do chat). */
  function frase(erro) {
    const t = NW.erroNumaLinha(String(erro || '').replace(/^Erro: /, ''));
    const so = /sem conexão/i.test(t) && t.length < 60 ? 'Sem conexão com a IA. Confira a internet e tente de novo.' : t;
    return so && so[0].toUpperCase() + so.slice(1);
  }
  /** A conversa do widget como está guardada (o que foi dito no chat do app também). Sem IA. */
  async function ver() {
    usarNaPagina(marcada());
    const x = await pedir('/api/historico', {});
    if (x.status === 423) return NW.erro('trancada');
    const h = await corpoDe(x);
    if (!x.ok) return NW.erro('falhou', NW.erroNumaLinha(h.erro));
    if (!h.conversa) { marcar(null); return { estado: 'ok', falas: [], ...(h.chave && h.chave.precisa ? { motivo: 'sem-chave' } : {}) }; }
    return { estado: 'ok', conversa: h.conversa.id, titulo: h.conversa.titulo, falas: falasDe(h.mensagens), ...(h.encerrada ? { encerrada: true } : {}) };
  }

  async function perguntar({ pergunta = '', nova = false }) {
    const texto = NW.limparPergunta(pergunta);
    if (!texto) {
      if (!nova) return NW.erro('vazia');
      marcar(null);
      return { estado: 'ok', falas: [] };
    }
    if (texto.length > NW.MAX_PERGUNTA) return NW.erro('longa');
    if (Sg.acharSegredos(texto).length) return NW.erro('segredo');
    const antes = nova ? { estado: 'ok', falas: [] } : await ver();
    if (antes.estado !== 'ok') return antes;
    if (nova) usarNaPagina(null);

    const ctrl = new AbortController();
    const relogio = setTimeout(() => ctrl.abort(), PRAZO_MS);
    try {
      const x = await pedir('/api/conversa', { texto, widget: true }, { signal: ctrl.signal });
      if (!x.ok) {
        const d = await corpoDe(x);
        if (x.status === 423) return NW.erro('trancada');
        return NW.erro(d.encerrada ? 'encerrada' : 'falhou', NW.erroNumaLinha(d.erro));
      }
      let conversa = null;
      let resposta = '';
      let problema = null;
      for await (const ev of G.eventos(x.r)) {
        if (ev.tipo === 'conversa') conversa = { id: ev.id, titulo: ev.titulo };
        else if (ev.tipo === 'resposta') { resposta = ev.texto || ''; if (ev.interrompido) problema = NW.erro('demorou'); }
        else if (ev.tipo === 'erro') problema = ev.recusada ? NW.erro('chave-recusada') : ev.chave ? NW.erro('sem-chave') : NW.erro('falhou', frase(ev.texto));
      }
      if (ctrl.signal.aborted) return NW.erro('demorou');
      if (problema) return problema;
      if (!resposta) return NW.erro('sem-resposta');
      if (!conversa) return { estado: 'ok', falas: [...antes.falas, { quem: 'voce', texto }, { quem: 'agente', texto: resposta }] }; // sem espaço para guardar
      marcar(conversa.id);
      return await ver();
    } finally { clearTimeout(relogio); }
  }

  /** Um pedido do app: { acao: 'perguntar'|'ver', pergunta, nova }. Nunca lança: um problema também é uma saída. */
  async function atender(p) {
    try {
      return NW.montarSaida(p && p.acao === 'ver' ? await ver() : await perguntar({ pergunta: String((p && p.pergunta) || ''), nova: Boolean(p && p.nova) }));
    } catch (e) {
      return NW.montarSaida(e && e.trancado ? NW.erro('trancada') : NW.erro('falhou', NW.erroNumaLinha(e && e.message)));
    }
  }

  window.WidgetMotor = Object.freeze({ atender, ver, perguntar, DO_WIDGET });
  if (window.GeminiApp) window.GeminiApp.aoPedidoDoWidget(async (d) => { window.GeminiApp.responderWidget(d.pedido, await atender(d)); });
})();
