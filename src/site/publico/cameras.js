/* cameras.js (v0.103.0) — o painel das câmeras IP do site: cadastrar (a senha vai direto para o cofre e o campo
 * esvazia na hora), testar a conexão (mostra a imagem que chegou), ligar (só depois do "sim" de cada vez), parar, ver
 * a última imagem da câmera ligada, a última análise da IA, os eventos e a procura ONVIF. Tudo pela API do site com a
 * chave da página; o texto do servidor entra só por textContent (nada vira HTML). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  if (G) G.registrarApp();

  const NOMES_ESTADO = { parada: 'parada', iniciando: 'ligando…', ativa: 'ligada', reconectando: 'reconectando…', desconectada: 'desconectada', falha: 'falhou' };
  const NOMES_CATEGORIA = { movimento: 'Movimento', pessoa: 'Pessoa', veiculo: 'Veículo', animal: 'Animal', objeto: 'Objeto', cruzamento: 'Cruzou linha', zona: 'Zona', falha: 'Falha/queda', reconexao: 'Reconectou' };
  const NOMES_MODO = { movimento: 'IA quando há movimento', intervalo: 'IA a cada intervalo', 'so-movimento': 'só movimento, sem IA', desligada: 'só imagem' };
  let cameras = [];
  let categorias = ['movimento', 'pessoa', 'veiculo', 'animal', 'objeto', 'cruzamento', 'zona', 'falha'];
  const previas = new Map(); // id -> { img, timer }

  function mensagem(id, texto, erro = false) {
    $(id).textContent = texto || '';
    $(id).classList.toggle('erro', Boolean(erro));
  }
  async function chamar(caminho, corpo = {}) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou (gemini-code cameras)');
    const r = await api(caminho, corpo);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
    return d;
  }
  const el = (tag, cls, texto) => { const e = document.createElement(tag); if (cls) e.className = cls; if (texto !== undefined) e.textContent = texto; return e; };
  const hora = (ms) => (ms ? new Date(ms).toLocaleTimeString('pt-BR') : '');
  const dataHora = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR') : '');

  function montarCategorias(marcadas) {
    const caixa = $('f-categorias');
    caixa.textContent = '';
    for (const c of categorias) {
      const rot = el('label', 'marcar');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.value = c; cb.checked = marcadas.includes(c);
      rot.append(cb, el('span', '', NOMES_CATEGORIA[c] || c));
      caixa.append(rot);
    }
  }

  function pararPrevia(id) {
    const p = previas.get(id);
    if (p) { clearInterval(p.timer); previas.delete(id); }
  }
  function iniciarPrevia(id, img) {
    pararPrevia(id);
    const atualizar = async () => {
      try {
        const d = await chamar('/api/cameras/quadro', { id });
        img.src = d.imagem; img.hidden = false;
        img.title = `Imagem de ${hora(d.em)}`;
      } catch { /* ainda sem imagem, ou a câmera parou: a lista atualiza o estado */ }
    };
    atualizar();
    previas.set(id, { img, timer: setInterval(atualizar, 2000) });
  }

  function cartaoDaCamera(c) {
    const li = el('li', 'camera');
    const cab = el('div', 'camera-cab');
    cab.append(el('strong', '', c.nome), el('span', `selo-estado estado-${c.estado}`, NOMES_ESTADO[c.estado] || c.estado));
    li.append(cab);
    li.append(el('small', '', `${c.protocolo === 'rtsps:' ? 'RTSPS' : 'RTSP'} ${c.host}:${c.porta}${c.caminho} · ${c.autenticada ? 'senha no cofre' : 'sem senha'}${c.autenticacao ? ` (${c.autenticacao})` : ''} · ${NOMES_MODO[c.analise.modo] || c.analise.modo}`));
    if (c.ultimaFalha) li.append(el('p', 'erro-camera', `Último erro: ${c.ultimaFalha}${c.proximaTentativaEm ? ` · nova tentativa às ${hora(c.proximaTentativaEm)}` : ''}`));
    if (c.ultimaAnalise) {
      const a = c.ultimaAnalise;
      li.append(el('p', 'analise', a.ok ? `IA às ${hora(a.em)}: ${a.resumo || 'sem descrição'}${a.modelo ? ` (${a.modelo})` : ''}` : `IA às ${hora(a.em)}: ${a.erro}`));
    } else if (c.analisando) li.append(el('p', 'analise', 'A IA está analisando…'));
    // a mesma imagem segue de uma atualização da lista para a outra (sem piscar)
    let img = previas.has(c.id) ? previas.get(c.id).img : null;
    if (!img) { img = el('img', 'previa'); img.hidden = true; }
    img.alt = `Imagem da câmera ${c.nome}`;
    li.append(img);
    const acoes = el('div', 'acoes');
    const ligada = c.consentida && ['iniciando', 'ativa', 'reconectando', 'desconectada'].includes(c.estado);
    const botao = (texto, fn, cls = 'botao') => { const b = el('button', cls, texto); b.type = 'button'; b.addEventListener('click', fn); acoes.append(b); return b; };
    if (ligada) botao('Parar', () => acao('parar', c));
    else botao('Ligar', () => ligar(c), 'botao primario');
    botao('Testar', () => testar(c));
    if (ligada && !['so-movimento', 'desligada'].includes(c.analise.modo)) botao('Analisar agora', () => analisarAgora(c));
    botao('Editar', () => editar(c));
    botao('Remover', () => remover(c));
    li.append(acoes);
    if (ligada) { if (!previas.has(c.id)) iniciarPrevia(c.id, img); } else { pararPrevia(c.id); img.hidden = true; img.removeAttribute('src'); }
    return li;
  }

  async function carregar() {
    let d;
    try { d = await chamar('/api/cameras/lista'); } catch (e) { mensagem('lista-msg', e.message, true); return; }
    cameras = Array.isArray(d.cameras) ? d.cameras : [];
    if (Array.isArray(d.categorias)) categorias = d.categorias;
    if (!$('f-editando').value && !$('f-categorias').children.length) montarCategorias(categorias);
    $('cofre-aviso').hidden = !(d.cofre && d.cofre.aberto === false);
    $('cofre-aviso').textContent = d.cofre && d.cofre.danificado ? 'O cofre de segredos está danificado: as câmeras com senha não ligam até você conferir em Chaves.'
      : 'O cofre de segredos está trancado pela sua chave de segurança: abra-o pelo terminal (gemini-code segredos) para ligar as câmeras com senha.';
    const lista = $('lista');
    const vistos = new Set(cameras.map((c) => c.id));
    for (const id of [...previas.keys()]) if (!vistos.has(id)) pararPrevia(id);
    lista.textContent = '';
    if (!cameras.length) lista.append(el('li', 'vazio', 'Nenhuma câmera ainda. Adicione abaixo ou procure na rede.'));
    for (const c of cameras) lista.append(cartaoDaCamera(c));
    const sel = $('eventos-camera');
    const atual = sel.value;
    sel.textContent = '';
    sel.append(new window.Option('Todas', ''));
    for (const c of cameras) sel.append(new window.Option(c.nome, c.id));
    sel.value = vistos.has(atual) ? atual : '';
  }

  async function carregarEventos() {
    let d;
    try { d = await chamar('/api/cameras/eventos', { ...($('eventos-camera').value ? { id: $('eventos-camera').value } : {}), limite: 100 }); } catch (e) { mensagem('eventos-msg', e.message, true); return; }
    const lista = $('eventos');
    lista.textContent = '';
    const nomes = new Map(cameras.map((c) => [c.id, c.nome]));
    if (!d.eventos.length) { lista.append(el('li', 'vazio', 'Nenhum evento no histórico.')); return; }
    for (const e of d.eventos) {
      const li = el('li', `evento ev-${e.tipo}`);
      li.append(el('span', '', `${NOMES_CATEGORIA[e.tipo] || e.tipo}${e.quantidade > 1 ? ` (${e.quantidade})` : ''} · ${nomes.get(e.cameraId) || (e.cameraId === 'android' ? 'Câmera do celular' : e.cameraId)}${e.zonaId ? ` · zona ${e.zonaId}` : ''}${e.linhaId ? ` · linha ${e.linhaId}` : ''}`));
      if (e.descricao) li.append(el('small', '', e.descricao));
      li.append(el('small', '', dataHora(e.timestamp)));
      lista.append(li);
    }
  }

  async function acao(nome, c) {
    mensagem('lista-msg', '');
    try { await chamar(`/api/cameras/${nome}`, { id: c.id }); } catch (e) { mensagem('lista-msg', e.message, true); }
    carregar();
  }
  async function ligar(c) {
    const modo = NOMES_MODO[c.analise.modo] || c.analise.modo;
    const ok = window.confirm(`Ligar a câmera "${c.nome}"?\n\nEnquanto ligada, o gemini-code recebe o vídeo dela neste aparelho. Análise: ${modo}.${['movimento', 'intervalo'].includes(c.analise.modo) ? ' As imagens analisadas vão ao modelo de IA configurado (e podem gastar cota).' : ' Nenhuma imagem vai para a IA.'} Nada é gravado além dos eventos.`);
    if (!ok) return;
    mensagem('lista-msg', `Ligando ${c.nome}…`);
    try { await chamar('/api/cameras/iniciar', { id: c.id, consentimento: true }); mensagem('lista-msg', `${c.nome} ligada.`); } catch (e) { mensagem('lista-msg', e.message, true); }
    carregar();
  }
  async function testar(c) {
    mensagem('lista-msg', `Testando ${c.nome}…`);
    try {
      const d = await chamar('/api/cameras/testar', { id: c.id });
      mensagem('lista-msg', d.ok ? `${c.nome}: imagem recebida em ${d.ms} ms (autenticação: ${d.autenticacao || 'nenhuma'}).` : `${c.nome}: ${d.erro}`, !d.ok);
      if (d.imagem) { $('form-previa').src = d.imagem; $('form-previa').hidden = false; }
    } catch (e) { mensagem('lista-msg', e.message, true); }
  }
  async function analisarAgora(c) {
    mensagem('lista-msg', `Pedindo à IA uma análise de ${c.nome}…`);
    try {
      const d = await chamar('/api/cameras/analisar', { id: c.id });
      const a = d.ultimaAnalise || {};
      mensagem('lista-msg', a.ok ? `${c.nome}: ${a.resumo || 'nada a descrever'}` : `${c.nome}: ${a.erro || 'a IA não respondeu'}`, !a.ok);
    } catch (e) { mensagem('lista-msg', e.message, true); }
    carregar(); carregarEventos();
  }
  async function remover(c) {
    if (!window.confirm(`Remover a câmera "${c.nome}"? Ela para na hora.`)) return;
    const apagarSegredos = c.autenticada && window.confirm('Apagar também o usuário e a senha dela do cofre?');
    try { await chamar('/api/cameras/remover', { id: c.id, apagarSegredos }); mensagem('lista-msg', `${c.nome} removida.`); } catch (e) { mensagem('lista-msg', e.message, true); }
    if ($('f-editando').value === c.id) limparFormulario();
    carregar();
  }

  function limparFormulario() {
    $('form').reset();
    $('f-editando').value = '';
    $('f-id').disabled = false;
    $('f-senha-rotulo').textContent = 'Senha da câmera';
    $('t-form').textContent = 'Adicionar câmera';
    $('f-salvar').textContent = 'Salvar câmera';
    $('f-cancelar').hidden = true;
    montarCategorias(categorias);
  }
  function editar(c) {
    $('f-editando').value = c.id;
    $('f-id').value = c.id; $('f-id').disabled = true;
    $('f-nome').value = c.nome; $('f-host').value = c.host; $('f-porta').value = c.porta; $('f-caminho').value = c.caminho;
    $('f-protocolo').value = c.protocolo;
    $('f-usuario').value = ''; $('f-senha').value = '';
    $('f-sem-senha').checked = !c.autenticada;
    $('f-senha-rotulo').textContent = c.autenticada ? 'Nova senha (vazio mantém a do cofre)' : 'Senha da câmera';
    $('f-modo').value = c.analise.modo; $('f-intervalo').value = c.analise.intervaloSeg; $('f-sensibilidade').value = c.analise.sensibilidade; $('f-modelo').value = c.analise.modelo;
    montarCategorias(c.alertas.categorias);
    $('f-minimo').value = c.alertas.minimo; $('f-espera').value = c.alertas.intervaloSeg; $('f-notificar').checked = c.alertas.notificar;
    $('t-form').textContent = `Editar ${c.nome}`;
    $('f-salvar').textContent = 'Salvar alterações';
    $('f-cancelar').hidden = false;
    $('form').scrollIntoView({ behavior: 'smooth' });
  }
  function idDoNome(nome) {
    return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  }
  function dadosDoFormulario() {
    const editando = $('f-editando').value;
    const d = {
      nome: $('f-nome').value.trim(), host: $('f-host').value.trim(), porta: Number($('f-porta').value) || 554,
      caminho: $('f-caminho').value.trim(), protocolo: $('f-protocolo').value,
      analise: { modo: $('f-modo').value, intervaloSeg: Number($('f-intervalo').value) || 0, sensibilidade: Number($('f-sensibilidade').value) || 5, modelo: $('f-modelo').value },
      alertas: { categorias: [...$('f-categorias').querySelectorAll('input:checked')].map((i) => i.value), minimo: Number($('f-minimo').value) || 1, intervaloSeg: Number($('f-espera').value) || 30, notificar: $('f-notificar').checked },
    };
    if (editando) d.id = editando;
    else { d.novo = true; d.id = $('f-id').value.trim() || idDoNome(d.nome); }
    if ($('f-sem-senha').checked) d.semSenha = true;
    else {
      const usuario = $('f-usuario').value; const senha = $('f-senha').value;
      if (usuario || senha) { d.usuario = usuario; d.senha = senha; }
    }
    return d;
  }

  $('f-nome').addEventListener('input', () => { if (!$('f-editando').value && !$('f-id').dataset.mexido) $('f-id').value = idDoNome($('f-nome').value); });
  $('f-id').addEventListener('input', () => { $('f-id').dataset.mexido = '1'; });
  $('f-cancelar').addEventListener('click', limparFormulario);
  $('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = dadosDoFormulario();
    $('f-senha').value = ''; // a senha sai da tela na hora
    $('f-salvar').disabled = true;
    mensagem('form-msg', 'Salvando…');
    try {
      const r = await chamar('/api/cameras/salvar', d);
      mensagem('form-msg', `${r.camera.nome} salva (parada). ${r.aviso || 'Use "Testar" e depois "Ligar".'}`);
      limparFormulario();
    } catch (e) { mensagem('form-msg', e.message, true); }
    $('f-salvar').disabled = false;
    carregar();
  });
  $('f-testar').addEventListener('click', async () => {
    const d = dadosDoFormulario();
    mensagem('form-msg', 'Testando (até 15 s)…');
    $('form-previa').hidden = true;
    try {
      // editando sem senha nova: testa a câmera guardada (com a senha do cofre)
      const r = d.id && !d.novo && !d.usuario && !d.semSenha ? await chamar('/api/cameras/testar', { id: d.id }) : await chamar('/api/cameras/testar', { ...d, id: undefined, novo: undefined });
      mensagem('form-msg', r.ok ? `Imagem recebida em ${r.ms} ms (autenticação: ${r.autenticacao || 'nenhuma'}).` : r.erro, !r.ok);
      if (r.imagem) { $('form-previa').src = r.imagem; $('form-previa').hidden = false; }
    } catch (e) { mensagem('form-msg', e.message, true); }
  });

  $('descobrir').addEventListener('click', async () => {
    mensagem('onvif-msg', 'Procurando na rede local (2 segundos)…');
    $('onvif-lista').textContent = '';
    let d;
    try { d = await chamar('/api/cameras/descobrir'); } catch (e) { mensagem('onvif-msg', e.message, true); return; }
    mensagem('onvif-msg', d.encontradas.length ? `${d.encontradas.length} câmera(s) respondeu(ram).` : 'Nenhuma câmera ONVIF respondeu (algumas desligam a procura: cadastre pelo IP).');
    for (const item of d.encontradas) {
      const li = el('li', 'camera');
      li.append(el('small', '', item.endpoint));
      const b = el('button', 'botao', 'Ver perfis'); b.type = 'button';
      b.addEventListener('click', () => verPerfis(item.endpoint, li));
      li.append(b);
      $('onvif-lista').append(li);
    }
  });
  async function verPerfis(endpoint, li) {
    mensagem('onvif-msg', 'Perguntando os perfis à câmera…');
    const usuario = $('f-usuario').value; const senha = $('f-senha').value;
    let d;
    try { d = await chamar('/api/cameras/perfis', { endpoint, ...(usuario && senha ? { usuario, senha } : {}) }); } catch (e) { mensagem('onvif-msg', `${e.message}${usuario ? '' : ' (se ela pede senha, digite o usuário e a senha no formulário acima e tente de novo)'}`, true); return; }
    mensagem('onvif-msg', d.perfis.length ? 'Escolha um perfil para preencher o formulário.' : 'A câmera não informou perfis de vídeo.');
    for (const p of d.perfis) {
      const b = el('button', 'botao', `${p.nome}${p.url ? '' : ' (sem RTSP)'}`); b.type = 'button'; b.disabled = !p.url;
      b.addEventListener('click', () => {
        const u = new URL(p.url.replace(/^rtsps?:/, 'http:'));
        $('f-host').value = u.hostname; $('f-porta').value = u.port || 554; $('f-caminho').value = u.pathname;
        $('f-protocolo').value = p.url.startsWith('rtsps:') ? 'rtsps:' : 'rtsp:';
        if (p.autenticacaoNecessaria) $('f-sem-senha').checked = false;
        mensagem('onvif-msg', `Perfil ${p.nome} no formulário. Confira o nome, a senha e salve.`);
        $('form').scrollIntoView({ behavior: 'smooth' });
      });
      li.append(b);
    }
  }

  $('parar-todas').addEventListener('click', async () => { try { await chamar('/api/cameras/parar-todas'); } catch (e) { mensagem('lista-msg', e.message, true); } carregar(); });
  $('eventos-camera').addEventListener('change', carregarEventos);
  $('apagar-eventos').addEventListener('click', async () => {
    if (!window.confirm('Apagar todo o histórico de eventos das câmeras?')) return;
    try { await chamar('/api/cameras/apagar-eventos', { confirmar: true }); mensagem('eventos-msg', 'Histórico apagado.'); } catch (e) { mensagem('eventos-msg', e.message, true); }
    carregarEventos();
  });

  montarCategorias(categorias);
  carregar().then(carregarEventos);
  setInterval(() => { if (!document.hidden) { carregar(); carregarEventos(); } }, 5000);
})();
