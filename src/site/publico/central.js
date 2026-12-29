/* central.js — a Central da versão web: o que fica no servidor do site (api/gc-backend, nas funções da Vercel). A ligação com
 * o Google (só leitura), as ideias de automação e as integrações. A página não vê o acesso ao Google nem segredo nenhum:
 * o servidor guarda cifrado e responde só o que aparece aqui. Tudo entra na tela com textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  if (!G) return;
  G.registrarApp();

  const PRAZO_MS = 20000;
  const FUSO = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const DA_VOLTA = Object.freeze({
    conectado: ['Google conectado.', false],
    cancelado: ['Você cancelou a entrada no Google: nada foi ligado.', true],
    estado: ['A entrada no Google venceu ou foi aberta em outro navegador. Tente de novo por aqui.', true],
    sessao: ['A sessão tinha vencido: agora ela é nova. Toque em “Conectar o Google” de novo.', true],
    erro: ['O Google não completou a entrada. Tente de novo.', true],
  });

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  function h(tag, classe, texto, ...filhos) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    e.append(...filhos.filter(Boolean));
    return e;
  }
  async function pedir(rota, corpo) {
    let r;
    try {
      r = await fetch(`/api/gc-backend/${rota}`, {
        method: corpo ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(PRAZO_MS),
        ...(corpo ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}),
      });
    } catch { throw new Error('o servidor não respondeu (sem internet?)'); }
    const d = await r.json().catch(() => null);
    if (r.ok && d) return d;
    // um endereço sem JSON é um site publicado sem as funções (GitHub Pages, um servidor de arquivos)
    throw Object.assign(new Error((d && d.erro) || 'este endereço não tem o servidor da Central'), { falta: d && Array.isArray(d.falta) ? d.falta : null, semServidor: !d });
  }
  /** Um botão que pede algo ao servidor: um toque de cada vez, e o erro aparece no alto. */
  function aoTocar(botao, fn) {
    botao.addEventListener('click', async () => {
      if (botao.disabled) return;
      botao.disabled = true;
      try { await fn(); } catch (e) { status(`Não deu: ${e.message}`, true); } finally { botao.disabled = false; }
    });
    return botao;
  }
  const confirmar = async (texto, sim) => (await G.abrirDialogo($('dlg-confirmar'), { antes: () => { $('dlg-confirmar-texto').textContent = texto; $('dlg-confirmar-sim').textContent = sim; } })).valor === 'sim';
  const vazio = (texto) => h('li', 'vazio sem-hora', texto);
  function linha({ quando, titulo, detalhe, selo, acoes, classe = '' }) {
    const nome = h('span', 'principal-texto', titulo);
    if (selo) nome.append(' ', h('span', `selo ${selo[0]}`, selo[1]));
    const li = h('li', quando ? classe : `sem-hora ${classe}`.trim(), undefined, quando && h('span', 'quando', quando), h('span', 'corpo', undefined, nome, detalhe && h('span', 'detalhe', detalhe)));
    if (acoes && acoes.length) li.append(h('div', 'acoes', undefined, ...acoes));
    return li;
  }

  // ---------------------------------------------------------------------------
  // Meu dia no Google
  // ---------------------------------------------------------------------------
  const data = (d, opcoes) => new Intl.DateTimeFormat('pt-BR', opcoes).format(d);
  const chaveDoDia = (d) => data(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
  /** "2026-12-29" é um dia, não um instante: lido no relógio daqui, sem virar o dia anterior. */
  const lerDia = (t) => (/^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(`${t}T00:00:00`) : new Date(t));
  function mostrarEventos(eventos) {
    const agora = new Date();
    const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
    const dias = { hoje: [], amanha: [] };
    for (const e of eventos) {
      const [de, ate] = [lerDia(e.inicio), lerDia(e.fim)];
      if (Number.isNaN(de.getTime())) continue;
      const hora = (d) => data(d, { hour: '2-digit', minute: '2-digit' });
      const li = linha({ quando: e.diaTodo ? 'dia todo' : hora(de), titulo: e.titulo, detalhe: [!e.diaTodo && !Number.isNaN(ate.getTime()) ? `até ${hora(ate)}` : '', e.local].filter(Boolean).join(' · '), classe: ate <= agora ? 'evento passou' : 'evento' });
      if (de < amanha) dias.hoje.push(li); // o que começou antes e ainda não acabou também é de hoje
      if (chaveDoDia(de) === chaveDoDia(amanha) || (de < amanha && ate > amanha)) dias.amanha.push(de < amanha ? li.cloneNode(true) : li);
    }
    $('hoje').replaceChildren(...(dias.hoje.length ? dias.hoje : [vazio('Nada marcado.')]));
    $('amanha').replaceChildren(...(dias.amanha.length ? dias.amanha : [vazio('Nada marcado.')]));
  }
  async function lerGoogle() {
    const d = await pedir(`day?fuso=${encodeURIComponent(FUSO)}`);
    const falta = Array.isArray(d.falta) ? d.falta : [];
    $('btn-conectar').hidden = d.conectado || falta.length > 0;
    $('btn-desconectar').hidden = !d.conectado;
    $('dia').hidden = !d.conectado;
    if (!d.conectado) {
      $('google-estado').textContent = falta.length ? `O Google ainda não foi configurado neste servidor (falta: ${falta.join(', ')}). Pelo navegador, ele já funciona em Meu dia.`
        : d.expirou ? 'O acesso ao Google venceu ou foi retirado. Conecte de novo para continuar.' : 'Ainda sem o Google. O acesso é só de leitura: nada é enviado, mudado ou apagado.';
      return;
    }
    const erros = d.erros && typeof d.erros === 'object' ? d.erros : {};
    const erro = (parte) => [vazio(`Não consegui ler: ${erros[parte]}.`)];
    $('google-estado').textContent = `Conectado${d.conta ? ` como ${d.conta}` : ''}, só para leitura.`;
    mostrarEventos(d.eventos || []);
    if (erros.agenda) { $('hoje').replaceChildren(...erro('agenda')); $('amanha').replaceChildren(); }
    const tarefas = (d.tarefas || []).map((t) => linha({ quando: t.prazo ? data(new Date(t.prazo), { day: '2-digit', month: '2-digit', timeZone: 'UTC' }) : '', titulo: t.titulo, detalhe: t.lista }));
    $('tarefas').replaceChildren(...(erros.tarefas ? erro('tarefas') : tarefas.length ? tarefas : [vazio('Nenhuma tarefa aberta.')]));
    $('emails').textContent = erros.emails ? `Não consegui ler: ${erros.emails}.` : d.emailsNaoLidos === 1 ? '1 e-mail não lido na caixa de entrada.' : `${d.emailsNaoLidos || 0} e-mails não lidos na caixa de entrada.`;
    $('lido').textContent = `Lido às ${data(new Date(d.atualizadoEm), { hour: '2-digit', minute: '2-digit' })}.`;
  }

  // ---------------------------------------------------------------------------
  // As ideias de automação e as integrações
  // ---------------------------------------------------------------------------
  const botao = (texto, fn, classe = '') => { const b = h('button', `botao pequeno ${classe}`.trim(), texto); b.type = 'button'; return aoTocar(b, fn); };
  function mostrarIdeias(lista) {
    $('ideias').replaceChildren(...(Array.isArray(lista) ? lista : []).map((a) => linha({
      titulo: a.nome, detalhe: a.descricao, classe: a.ativa ? '' : 'feita', selo: a.ativa ? null : ['pronto', 'feita'],
      acoes: [
        a.ativa && botao('Montar', async () => {
          // a página Automações lê o pedido, põe na caixa da IA e só manda com o toque da pessoa
          sessionStorage.setItem('gc-ideia', a.descricao ? `${a.nome}: ${a.descricao}` : a.nome);
          location.href = '/automacoes';
        }, 'primario'),
        botao(a.ativa ? 'Já fiz' : 'Reabrir', async () => mostrarIdeias((await pedir('automations', { acao: 'alternar', id: a.id, ativa: !a.ativa })).automacoes)),
        botao('Apagar', async () => {
          if (!await confirmar(`Apagar a ideia “${a.nome}”?`, 'Apagar')) return;
          mostrarIdeias((await pedir('automations', { acao: 'remover', id: a.id })).automacoes);
          status('Ideia apagada.');
        }, 'perigo'),
      ].filter(Boolean),
    })));
  }
  $('form-ideia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('btn-guardar').disabled = true;
    try {
      const d = await pedir('automations', { acao: 'salvar', nome: $('ideia-nome').value, descricao: $('ideia-texto').value });
      $('form-ideia').reset();
      mostrarIdeias(d.automacoes);
      status('Ideia guardada.');
    } catch (e) { status(`Não deu para guardar: ${e.message}`, true); } finally { $('btn-guardar').disabled = false; }
  });
  function mostrarIntegracoes(lista) {
    $('integracoes').replaceChildren(...(Array.isArray(lista) ? lista : []).map((p) => linha({
      titulo: p.nome, detalhe: p.descricao, selo: p.estado === 'pronto' ? ['pronto', 'pronto'] : p.estado === 'falta' ? ['falta', 'falta configurar'] : ['breve', 'fora do servidor'],
    })));
  }

  // ---------------------------------------------------------------------------
  // Os dados e o começo
  // ---------------------------------------------------------------------------
  $('btn-conectar').addEventListener('click', () => { location.href = '/api/gc-backend/google'; }); // o servidor manda para o Google e volta para cá
  aoTocar($('btn-desconectar'), async () => {
    if (!await confirmar('Desconectar o Google deste servidor? O acesso guardado é apagado aqui e retirado no Google.', 'Desconectar')) return;
    await pedir('google', { acao: 'desconectar' });
    await lerGoogle();
    status('Google desconectado.');
  });
  aoTocar($('btn-apagar'), async () => {
    if (!await confirmar('Apagar do servidor a ligação com o Google e todas as ideias deste navegador? Não dá para desfazer.', 'Apagar tudo')) return;
    await pedir('session', { acao: 'apagar' });
    await carregar();
    status('Tudo o que era seu foi apagado do servidor.');
  });
  async function carregar() {
    $('btn-atualizar').disabled = true;
    try {
      await pedir('session', {});
      $('falta').hidden = true;
      $('servidor').hidden = false;
      // cada parte com o seu erro: uma que falha não esconde as outras
      const erros = (await Promise.allSettled([
        lerGoogle(), pedir('automations').then((d) => mostrarIdeias(d.automacoes)), pedir('plugins').then((d) => mostrarIntegracoes(d.plugins)),
      ])).filter((r) => r.status === 'rejected').map((r) => r.reason.message);
      status(erros.length ? `Uma parte não veio: ${[...new Set(erros)].join('; ')}` : '', erros.length > 0);
    } catch (e) {
      $('servidor').hidden = true;
      $('falta').hidden = !e.falta && !e.semServidor;
      $('lista-falta').replaceChildren(...(e.falta || []).map((n) => h('li', '', undefined, h('code', '', n))));
      status(e.falta ? 'Este site ainda não tem o servidor da Central ligado.' : e.message.charAt(0).toUpperCase() + e.message.slice(1) + '.', !e.falta);
    } finally { $('btn-atualizar').disabled = false; }
  }
  $('btn-atualizar').addEventListener('click', carregar);

  if (G.modo !== 'web') { status('Esta página é da versão web.', true); return; }
  // a volta do Google (/central?google=...): diz o que aconteceu e limpa o endereço
  const volta = new URLSearchParams(location.search).get('google');
  const aviso = volta && Object.prototype.hasOwnProperty.call(DA_VOLTA, volta) ? DA_VOLTA[volta] : null;
  if (volta) history.replaceState(null, '', location.pathname);
  carregar().then(() => { if (aviso && !$('servidor').hidden) status(...aviso); });
})();
