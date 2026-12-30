/* oficina.js (v0.110.0) — a página Oficina da versão web: as ferramentas do celular que não gastam IA, rodando aqui no
 * navegador. As contas e as regras são as do celular (oficina-web.js, cofre-nucleo.js); os desenhos e os vídeos são do
 * oficina-midia.js. Nada sai do aparelho, menos o que a pessoa marcar para consultar (o nome de um site; 5 letras do
 * resumo de uma senha). Tudo montado elemento por elemento (textContent). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const B = window.GeminiWebBase;
  const O = window.OficinaMidia;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  if (G) G.registrarApp();
  $('btn-voltar').addEventListener('click', (ev) => { if (!token) return; ev.preventDefault(); location.href = G.enderecoCom('/chat', token); });
  // no celular, sem as contas da versão web: fica só a explicação (com os comandos que fazem o mesmo)
  if (!window.GeminiModulos) {
    $('abas').hidden = true;
    for (const p of document.querySelectorAll('[role="tabpanel"]')) p.hidden = true;
    return;
  }
  const mod = (nome) => window.GeminiModulos.carregar(`oficina/${nome}`);

  const criar = (tag, classe, texto) => {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  };
  const frase = (t) => { const s = String(t || '').trim(); return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?…]$/.test(s) ? '' : '.'}` : ''; };
  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  const enderecos = new Set(); // os blob: em uso (soltos quando o resultado troca)
  function blobEm(caixa, blob) {
    const url = URL.createObjectURL(blob);
    enderecos.add(url);
    caixa.dataset.blobs = `${caixa.dataset.blobs || ''} ${url}`.trim();
    return url;
  }
  function esvaziar(caixa) {
    for (const u of (caixa.dataset.blobs || '').split(' ').filter(Boolean)) { URL.revokeObjectURL(u); enderecos.delete(u); }
    delete caixa.dataset.blobs;
    caixa.replaceChildren();
  }
  function baixar(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = criar('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const botao = (texto, aoTocar, primario = false) => { const b = criar('button', primario ? 'botao primario' : 'botao', texto); b.type = 'button'; b.addEventListener('click', aoTocar); return b; };
  const semExtensao = (n) => String(n || 'arquivo').replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 80) || 'arquivo';
  /** Um formulário que faz algo demorado: um envio por vez, e o erro sempre aparece. */
  function aoEnviar(id, fazer) {
    $(id).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = ev.submitter || $(id).querySelector('[type=submit]');
      if (b.disabled) return;
      b.disabled = true;
      status('');
      try { await fazer(); } catch (e) { status(frase((e && e.message) || e), true); } finally { b.disabled = false; }
    });
  }

  // ---- as abas ----------------------------------------------------------------------------------------------------------
  const abas = [...document.querySelectorAll('[role="tab"]')];
  function abrirAba(aba, { foco = false } = {}) {
    for (const x of abas) {
      const sim = x === aba;
      x.setAttribute('aria-selected', String(sim));
      x.tabIndex = sim ? 0 : -1;
      $(x.getAttribute('aria-controls')).hidden = !sim;
    }
    status('');
    aba.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (foco) aba.focus();
    if (aba.id === 'aba-agenda') abrirAgenda();
  }
  abas.forEach((x, i) => {
    x.addEventListener('click', () => abrirAba(x));
    x.addEventListener('keydown', (ev) => {
      const n = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: abas.length - 1 }[ev.key];
      if (n === undefined) return;
      ev.preventDefault();
      abrirAba(abas[(n + abas.length) % abas.length], { foco: true });
    });
  });

  // v0.113.0: no computador, as ferramentas ficam numa coluna do lado (as setas para cima e para baixo trocam)
  const emColuna = window.matchMedia('(min-width: 1000px)');
  const orientar = () => $('abas').setAttribute('aria-orientation', emColuna.matches ? 'vertical' : 'horizontal');
  emColuna.addEventListener('change', orientar);
  orientar();

  // ---- é golpe? ---------------------------------------------------------------------------------------------------------
  function mostrarSinais(caixa, r, conclusao) {
    esvaziar(caixa);
    const p = criar('p', 'conclusao', conclusao);
    p.dataset.nivel = r.nivel;
    const ul = criar('ul', 'notas');
    for (const s of r.sinais) {
      const li = criar('li', 'nota');
      li.append(criar('p', 'nota-texto', s.titulo));
      if (s.detalhe) li.append(criar('p', 'nota-detalhe', s.detalhe));
      if (s.fazer) li.append(criar('p', 'nota-detalhe', s.fazer));
      ul.append(li);
    }
    const div = criar('div', 'resultado');
    div.append(p, ul);
    caixa.append(div);
  }
  aoEnviar('form-golpe', async () => {
    const T = mod('protecao/golpes.js');
    const texto = $('golpe-texto').value.trim();
    const consultar = $('golpe-consultar').checked;
    const soLink = T.lerLink(texto) && /[./]/.test(texto);
    const r = soLink ? await T.verificarLink(texto, { consultar }) : await T.verificarMensagem(texto, { consultar });
    if (r.erro) throw new Error(r.erro);
    mostrarSinais($('golpe-resultado'), r, soLink ? T.conclusaoDoLink(r) : r.conclusao);
    const falhou = soLink ? r.consulta && r.consulta.erro : r.links.some((l) => l.consulta && l.consulta.erro);
    if (consultar && falhou) status('Não consegui consultar a lista agora: o resultado é só pelos sinais.', true);
  });

  // ---- senha ------------------------------------------------------------------------------------------------------------
  /** Quantas vezes a senha vazou (Have I Been Pwned): só as 5 primeiras letras do SHA-1 saem daqui. */
  async function vezesVazada(senha) {
    const h = Array.from(new Uint8Array(await window.crypto.subtle.digest('SHA-1', new TextEncoder().encode(senha))), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error('sem resposta');
    const linha = (await r.text()).split(/\r?\n/).find((l) => l.split(':')[0].toUpperCase() === h.slice(5));
    return linha ? Number(linha.split(':')[1]) || 0 : 0;
  }
  $('senha-ver').addEventListener('change', () => { $('senha-texto').type = $('senha-ver').checked ? 'text' : 'password'; });
  aoEnviar('form-senha', async () => {
    const senha = $('senha-texto').value;
    if (!senha) throw new Error('digite a senha para conferir');
    const f = mod('protecao/senha.js').forcaDaSenha(senha);
    const caixa = $('senha-resultado');
    const p = criar('p', 'conclusao', `Senha ${f.nivel}. Se a lista de senhas de um site vazasse, dava para descobrir a sua ${f.tempo === 'na hora' ? 'na hora' : `em ${f.tempo}`}.`);
    p.dataset.nivel = /fraca/.test(f.nivel) ? 'perigo' : f.nivel === 'razoável' ? 'atencao' : 'ok';
    const div = criar('div', 'resultado');
    div.append(p);
    if (f.dicas.length) { const ul = criar('ul', 'notas'); for (const d of f.dicas) { const li = criar('li', 'nota'); li.append(criar('p', 'nota-detalhe', d)); ul.append(li); } div.append(ul); }
    caixa.replaceChildren(div);
    if (!$('senha-vazou').checked) return;
    let n;
    try { n = await vezesVazada(senha); } catch { throw new Error('não consegui consultar os vazamentos agora (sem internet?)'); }
    const q = criar('p', 'conclusao', n ? `Essa senha já apareceu ${n.toLocaleString('pt-BR')} ${n === 1 ? 'vez' : 'vezes'} em vazamentos. Troque onde você usa.` : 'Não achei essa senha nos vazamentos conhecidos.');
    q.dataset.nivel = n ? 'perigo' : 'ok';
    div.append(q);
  });
  /** Um inteiro de 0 a n-1 sem viés, do gerador do navegador. */
  function sorteio(n) {
    const limite = Math.floor(0x100000000 / n) * n;
    const u = new Uint32Array(1);
    do window.crypto.getRandomValues(u); while (u[0] >= limite);
    return u[0] % n;
  }
  aoEnviar('form-gerar', async () => {
    $('gerada-texto').value = mod('protecao/senha.js').gerarSenha({ tamanho: $('gerar-tamanho').value, simbolos: $('gerar-simbolos').checked, aleatorio: sorteio });
    $('gerada').hidden = false;
    status('Criei uma senha. Copie agora: ela não fica guardada aqui.');
  });
  $('gerada-copiar').addEventListener('click', async () => { status(await G.copiarTexto($('gerada-texto').value) === false ? 'Não consegui copiar: selecione e copie.' : 'Copiei a senha.'); });

  // ---- o cofre de arquivos ------------------------------------------------------------------------------------------------
  const ehDoCofre = () => { const f = $('cofre-arquivo').files[0]; return Boolean(f && /\.gcc$/i.test(f.name)); };
  $('cofre-arquivo').addEventListener('change', () => {
    const abrir = ehDoCofre();
    $('cofre-de-novo-caixa').hidden = abrir;
    $('cofre-botao').textContent = abrir ? 'Abrir e baixar' : 'Trancar e baixar';
  });
  aoEnviar('form-cofre', async () => {
    const N = window.GeminiCofre;
    const f = $('cofre-arquivo').files[0];
    const abrir = ehDoCofre();
    const senha = $('cofre-senha').value;
    if (!abrir && senha !== $('cofre-de-novo').value) throw new Error('as duas senhas estão diferentes');
    if (!abrir && f.size > N.MAX_ARQUIVO) throw new Error('esse arquivo passa de 64 MB');
    if (abrir && f.size > 95 * 1024 * 1024) throw new Error('esse arquivo é grande demais para o cofre');
    const barra = $('cofre-andar');
    barra.value = 0;
    barra.hidden = false;
    status(abrir ? 'Conferindo a senha…' : 'Trancando…');
    try {
      const dados = new Uint8Array(await f.arrayBuffer());
      const aoAndar = (x) => { barra.value = x; };
      if (abrir) {
        const nome = f.name.replace(/\.gcc$/i, '') || 'arquivo';
        baixar(new Blob([await N.abrir(dados, senha, { aoAndar })]), nome);
        status(`Abri ${nome}.`);
      } else {
        baixar(new Blob([await N.trancar(dados, senha, { aoAndar })]), `${f.name}.gcc`);
        status(`Tranquei: ${f.name}.gcc. O arquivo original continua no aparelho; apague se quiser só o trancado.`);
      }
      $('cofre-senha').value = '';
      $('cofre-de-novo').value = '';
    } finally { barra.hidden = true; }
  });

  // ---- a foto -------------------------------------------------------------------------------------------------------------
  const lerFoto = async (f) => { try { return await window.createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw new Error(`não consegui abrir ${f.name} como foto`); } };
  const comoBlob = (tela, tipo = 'image/png', q) => new Promise((ok, falha) => { tela.toBlob((b) => (b ? ok(b) : falha(new Error('não consegui montar a imagem'))), tipo, q); });
  const novaTela = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let foto = null;
  let nomeDaFoto = '';
  let ajustes = {};
  function redesenharFoto() {
    if (!foto) return;
    O.desenharFoto($('foto-tela'), foto, { ...ajustes, corte: $('foto-corte').value, cor: $('foto-cor').value, texto: $('foto-texto').value.trim(), lugar: $('foto-texto-lugar').value });
    for (const b of document.querySelectorAll('[data-foto][aria-pressed]')) b.setAttribute('aria-pressed', String(Boolean(ajustes[b.dataset.foto])));
  }
  function zerarFoto() { ajustes = { giro: 0, espelhar: false, melhorar: false }; $('foto-corte').value = ''; $('foto-cor').value = ''; $('foto-texto').value = ''; $('foto-texto-lugar').value = 'baixo'; }
  $('foto-arquivo').addEventListener('change', async () => {
    const f = $('foto-arquivo').files[0];
    if (!f) return;
    status('');
    try { const nova = await lerFoto(f); if (foto) foto.close(); foto = nova; } catch (e) { status(frase(e.message), true); return; }
    nomeDaFoto = semExtensao(f.name);
    zerarFoto();
    $('foto-editor').hidden = false;
    redesenharFoto();
  });
  $('foto-acoes').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-foto]');
    if (!b) return;
    if (b.dataset.foto === 'girar') ajustes.giro = (ajustes.giro + 1) % 4; else ajustes[b.dataset.foto] = !ajustes[b.dataset.foto];
    redesenharFoto();
  });
  for (const id of ['foto-corte', 'foto-cor', 'foto-texto-lugar']) $(id).addEventListener('change', redesenharFoto);
  $('foto-texto').addEventListener('input', redesenharFoto);
  $('foto-voltar').addEventListener('click', () => { zerarFoto(); redesenharFoto(); });
  $('foto-baixar').addEventListener('click', async () => {
    try { baixar(await comoBlob($('foto-tela'), 'image/jpeg', 0.92), `${nomeDaFoto}-nova.jpg`); status('Baixei a foto.'); } catch (e) { status(frase(e.message), true); }
  });

  // ---- gravar um vídeo (o das fotos e o do holograma) ----------------------------------------------------------------------
  let gravando = null; // { ctrl }
  async function fazerVideo(caixa, tela, segundos, quadro, nome, trilha) {
    if (gravando) throw new Error('já estou gravando um vídeo: espere ou pare');
    const ctrl = new AbortController();
    gravando = { ctrl };
    esvaziar(caixa);
    const div = criar('div', 'resultado');
    const barra = criar('progress');
    barra.max = 1;
    barra.value = 0;
    barra.setAttribute('aria-label', 'Andamento da gravação');
    div.append(barra, botao('Parar', () => ctrl.abort()));
    caixa.append(div);
    status('Gravando: deixe esta página aberta…');
    try {
      const r = await O.gravar(tela, segundos, quadro, { trilha, sinal: ctrl.signal, aoAndar: (x) => { barra.value = x; } });
      const v = criar('video');
      v.controls = true;
      v.playsInline = true;
      v.src = blobEm(caixa, r.blob);
      div.replaceChildren(v, botao('Baixar o vídeo', () => baixar(r.blob, `${nome}.${r.extensao}`), true));
      status('Pronto: o vídeo está aqui embaixo.');
    } catch (e) { esvaziar(caixa); throw e; } finally { gravando = null; }
  }
  const PROPORCOES = Object.freeze({ '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1080, 1080] });
  aoEnviar('form-video', async () => {
    const arquivos = [...$('video-fotos').files];
    if (!arquivos.length) throw new Error('escolha as fotos');
    if (arquivos.length > 30) throw new Error('no máximo 30 fotos por vídeo');
    const cada = Math.min(10, Math.max(1, Number($('video-segundos').value) || 3));
    status('Abrindo as fotos…');
    const [w, h] = PROPORCOES[$('video-formato').value];
    // cada foto já no tamanho do vídeo: a gravação só copia
    const prontas = [];
    for (const f of arquivos) {
      const bm = await lerFoto(f);
      const t = novaTela(w, h);
      const x = t.getContext('2d');
      const cobre = Math.max(w / bm.width, h / bm.height) * 1.08;
      x.filter = 'blur(24px) brightness(.55)';
      x.drawImage(bm, (w - bm.width * cobre) / 2, (h - bm.height * cobre) / 2, bm.width * cobre, bm.height * cobre);
      x.filter = 'none';
      const cabe = Math.min(w / bm.width, h / bm.height);
      x.drawImage(bm, (w - bm.width * cabe) / 2, (h - bm.height * cabe) / 2, bm.width * cabe, bm.height * cabe);
      bm.close();
      prontas.push(t);
    }
    let som = null;
    const musica = $('video-musica').files[0];
    const total = cada * prontas.length;
    if (musica) {
      som = new window.AudioContext();
      let faixa;
      try { faixa = await som.decodeAudioData(await musica.arrayBuffer()); } catch { await som.close(); throw new Error('não consegui abrir essa música'); }
      const fonte = som.createBufferSource();
      fonte.buffer = faixa;
      fonte.loop = true;
      const volume = som.createGain();
      const saida = som.createMediaStreamDestination();
      fonte.connect(volume).connect(saida);
      som.trilha = saida.stream.getAudioTracks()[0];
      som.tocar = () => { const t = som.currentTime; volume.gain.setValueAtTime(1, t + Math.max(0, total - 1.5)); volume.gain.linearRampToValueAtTime(0.0001, t + total); fonte.start(); };
    }
    const tela = novaTela(w, h);
    const x = tela.getContext('2d');
    const TROCA = Math.min(0.6, cada / 3);
    let tocou = false;
    try {
      await fazerVideo($('video-resultado'), tela, total, (t) => {
        if (som && !tocou) { tocou = true; som.tocar(); }
        const i = Math.min(prontas.length - 1, Math.floor(t / cada));
        const falta = (i + 1) * cada - t;
        x.globalAlpha = 1;
        x.drawImage(prontas[i], 0, 0);
        if (falta < TROCA && prontas[i + 1]) { x.globalAlpha = 1 - falta / TROCA; x.drawImage(prontas[i + 1], 0, 0); }
      }, 'video-das-fotos', som ? som.trilha : null);
    } finally { if (som) som.close().catch(() => {}); }
  });

  // ---- o holograma -----------------------------------------------------------------------------------------------------------
  let holo = null; // { fonte, video, desenhar, nome }
  $('holo-arquivo').addEventListener('change', async () => {
    const f = $('holo-arquivo').files[0];
    if (!f) return;
    status('');
    esvaziar($('holo-resultado'));
    try {
      const H = mod('holograma.js');
      if (holo && holo.url) URL.revokeObjectURL(holo.url);
      if (f.type.startsWith('video/')) {
        const v = document.createElement('video');
        const url = URL.createObjectURL(f);
        v.muted = true;
        v.playsInline = true;
        v.src = url;
        await new Promise((ok, falha) => { v.onloadeddata = ok; v.onerror = () => falha(new Error('não consegui abrir esse vídeo neste navegador')); });
        holo = { fonte: v, video: v, url, desenhar: O.criarHolograma(H, $('holo-tela'), v.videoWidth, v.videoHeight, { criarTela: novaTela }), nome: semExtensao(f.name) };
      } else {
        const bm = await lerFoto(f);
        holo = { fonte: bm, video: null, desenhar: O.criarHolograma(H, $('holo-tela'), bm.width, bm.height, { criarTela: novaTela }), nome: semExtensao(f.name) };
      }
      $('holo-editor').hidden = false;
      $('holo-girar').hidden = Boolean(holo.video);
      $('holo-video').hidden = !holo.video;
      holo.desenhar(holo.fonte);
    } catch (e) { status(frase(e.message), true); }
  });
  $('holo-baixar').addEventListener('click', async () => { try { baixar(await comoBlob($('holo-tela')), `${holo.nome}-holograma.png`); } catch (e) { status(frase(e.message), true); } });
  $('holo-girar').addEventListener('click', async () => {
    const h = holo;
    try { await fazerVideo($('holo-resultado'), $('holo-tela'), 8, (t) => h.desenhar(h.fonte, Math.cos(t / mod('holograma.js').VOLTA_S * 2 * Math.PI)), `${h.nome}-holograma`); } catch (e) { status(frase(e.message), true); }
    h.desenhar(h.fonte);
  });
  $('holo-video').addEventListener('click', async () => {
    const h = holo;
    const dura = Math.min(60, h.video.duration || 0);
    if (!(dura > 0)) { status('Esse vídeo não diz quanto dura: tente outro.', true); return; }
    try { h.video.currentTime = 0; await h.video.play(); await fazerVideo($('holo-resultado'), $('holo-tela'), dura, () => h.desenhar(h.fonte), `${h.nome}-holograma`); } catch (e) { status(frase(e.message), true); } finally { h.video.pause(); }
  });
  $('holo-cheia').addEventListener('click', async () => {
    try { if (holo.video) { holo.video.loop = true; await holo.video.play(); const passo = () => { holo.desenhar(holo.fonte); if (document.fullscreenElement) requestAnimationFrame(passo); else holo.video.pause(); }; await $('holo-tela').requestFullscreen(); passo(); } else await $('holo-tela').requestFullscreen(); } catch { status('Este navegador não abre em tela cheia: baixe a imagem e abra na galeria.', true); }
  });
  /** Um desenho SVG do gemini-code, como imagem, com os botões de baixar. */
  function mostrarSvg(caixa, svg, nome, alt) {
    esvaziar(caixa);
    const div = criar('div', 'resultado');
    const im = criar('img');
    im.alt = alt;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    im.src = blobEm(caixa, blob);
    const acoes = criar('div', 'acoes');
    acoes.append(botao('Baixar em PNG', async () => {
      try { const e = 2; const t = novaTela(im.naturalWidth * e, im.naturalHeight * e); t.getContext('2d').drawImage(im, 0, 0, t.width, t.height); baixar(await comoBlob(t), `${nome}.png`); } catch (e) { status(frase(e.message), true); }
    }, true), botao('Baixar em SVG', () => baixar(blob, `${nome}.svg`)));
    div.append(im, acoes);
    caixa.append(div);
  }
  aoEnviar('form-molde', async () => {
    const H = mod('holograma.js');
    const m = H.medidasDaPiramide($('molde-tela').value);
    const svg = H.svgDoMolde(m);
    const caixa = $('molde-resultado');
    if (svg) mostrarSvg(caixa, svg, `piramide-${String(m.tela).replace('.', '-')}cm`, 'O molde da pirâmide, para imprimir em tamanho real'); else esvaziar(caixa);
    const ul = criar('ul', 'como');
    for (const l of H.textoDoMolde(m)) ul.append(criar('li', '', l.trim().replace(/^\d+\.\s*/, '')));
    caixa.append(ul);
  });

  // ---- a prancheta -----------------------------------------------------------------------------------------------------------
  aoEnviar('form-prancheta', async () => {
    const setas = $('pr-setas').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const m = /^(\d{1,2})\s*(?:->|→|>|:|para)?\s*(\d{1,3}(?:[.]\d)?)\s*[,; ]\s*(\d{1,3}(?:[.]\d)?)$/.exec(l);
      if (!m) throw new Error(`seta ${i + 1}: escreva como 9 -> 50, 10`);
      return { de: Number(m[1]), ate: [Number(m[2]), Number(m[3])] };
    });
    const svg = mod('futebol.js').svgDaPrancheta({ formacao: $('pr-formacao').value, nomes: $('pr-nomes').value, titulo: $('pr-titulo').value, setas });
    mostrarSvg($('pr-resultado'), svg, 'prancheta', `A prancheta com a formação ${$('pr-formacao').value}`);
  });

  // ---- a agenda ---------------------------------------------------------------------------------------------------------------
  const CHAVE_AGENDA = 'agenda';
  async function comAgenda(fn) {
    const J = mod('jsonStore.js')._agenda;
    J.valor = (await B.dados.ler(CHAVE_AGENDA)) || null; // sempre do cofre: outra aba pode ter mudado
    J.mudou = false;
    const r = fn(mod('agenda.js'));
    if (J.mudou) await B.dados.guardar(CHAVE_AGENDA, J.valor);
    return r;
  }
  const porExtenso = (iso) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', ...(a === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
  async function abrirAgenda() {
    let lista;
    let hoje;
    try { lista = await comAgenda((A) => { hoje = A.formatarData(new Date()); return A.listarEventos(); }); } catch (e) { status(frase(e.message), true); return; }
    if (!$('ag-data').value) $('ag-data').value = hoje;
    const vem = lista.filter((e) => e.data >= hoje);
    const foi = lista.filter((e) => e.data < hoje).reverse().slice(0, 20);
    $('ag-lista').replaceChildren(...[...vem, ...foi].map((e) => {
      const li = criar('li', `nota${e.data < hoje ? ' parada' : ''}`);
      li.append(criar('p', 'nota-texto', e.texto), criar('p', 'nota-detalhe', `${e.data === hoje ? 'Hoje, ' : ''}${porExtenso(e.data)}${e.data < hoje ? ' (já passou)' : ''}`));
      const x = criar('div', 'nota-acoes');
      const b = criar('button', 'acao-item', 'Apagar');
      b.type = 'button';
      b.setAttribute('aria-label', `Apagar: ${e.texto}`);
      b.addEventListener('click', async () => { try { await comAgenda((A) => A.removerEvento(e.id)); await abrirAgenda(); status('Apaguei da agenda.'); } catch (er) { status(frase(er.message), true); } });
      x.append(b);
      li.append(x);
      return li;
    }));
    $('ag-vazia').hidden = lista.length > 0;
  }
  aoEnviar('form-agenda', async () => {
    const e = await comAgenda((A) => A.adicionarEvento($('ag-texto').value, { data: $('ag-data').value }));
    $('ag-texto').value = '';
    await abrirAgenda();
    status(`Marquei: ${e.texto}, ${porExtenso(e.data)}.`);
  });

  // ---- o telefone ---------------------------------------------------------------------------------------------------------------
  function camposDoTelefone() {
    const por = $('tel-por').value;
    $('tel-numero-nome').textContent = por === 'email' ? 'E-mail de quem recebe' : por === 'whatsapp' ? 'Número com DDD (vazio: escolher no WhatsApp)' : 'Número com DDD';
    $('tel-numero').inputMode = por === 'email' ? 'email' : 'tel';
    $('tel-assunto-caixa').hidden = por !== 'email';
    $('tel-texto-caixa').hidden = por === 'ligar';
  }
  $('tel-por').addEventListener('change', camposDoTelefone);
  aoEnviar('form-telefone', async () => {
    $('tel-resultado').replaceChildren(); // o botão de antes não serve para o que foi mudado
    const T = mod('telefone.js');
    const por = $('tel-por').value;
    const para = $('tel-numero').value.trim();
    const texto = por === 'ligar' ? '' : T.limparTexto($('tel-texto').value, por === 'sms' ? 600 : 2000);
    let href;
    let rotulo;
    if (por === 'email') {
      href = T.linkEmail(T.lerEmail(para), T.limparTexto($('tel-assunto').value, 200, 'o assunto').replace(/\n/g, ' '), texto);
      rotulo = `Abrir o e-mail para ${para}`;
    } else {
      const n = por === 'whatsapp' && !para ? null : T.lerNumero(para);
      href = por === 'whatsapp' ? T.linkWhatsapp(n, texto) : por === 'sms' ? T.linkSms(n, texto) : T.linkDiscador(n);
      rotulo = `${{ whatsapp: 'Abrir o WhatsApp', sms: 'Abrir o SMS', ligar: 'Abrir o discador' }[por]}${n ? ` para ${T.formatar(n)}` : ''}`;
    }
    const a = criar('a', 'botao primario', rotulo);
    a.href = href;
    a.rel = 'noopener noreferrer';
    if (por === 'whatsapp') a.target = '_blank';
    const div = criar('div', 'resultado');
    div.append(a);
    $('tel-resultado').replaceChildren(div);
    a.focus();
    status('Confira o número e toque no botão: quem envia é você.');
  });

  // ---- o projeto -------------------------------------------------------------------------------------------------------------------
  aoEnviar('form-projeto', async () => {
    const nome = $('pj-nome').value.trim();
    const arquivos = mod('criador.js').montar({ tipo: $('pj-tipo').value, nome, titulo: $('pj-titulo').value.trim(), descricao: $('pj-descricao').value.trim() });
    const comPasta = Object.fromEntries(Object.entries(arquivos).map(([c, t]) => [`${nome}/${c}`, t]));
    baixar(new Blob([O.zip(comPasta, mod('crc32.js').crc32)], { type: 'application/zip' }), `${nome}.zip`);
    status(`Baixei ${nome}.zip, com ${Object.keys(arquivos).length} arquivos. O README explica o próximo passo.`);
  });

  // ---- o code-ia (sem internet) ------------------------------------------------------------------------------------------------
  let modelo = null;
  const SCORE_MINIMO = 2; // o mesmo de src/providers/codeia.js
  aoEnviar('form-code-ia', async () => {
    const M = mod('code-ia/model.js');
    if (!modelo) modelo = M.treinar(mod('code-ia/seed.js'));
    const texto = $('ci-texto').value.trim();
    const completa = /^\s*complet(?:a|e|ar)\s*:\s*([\s\S]+)$/i.exec(texto);
    let r;
    if (completa) {
      const cont = M.completar(modelo, completa[1]);
      r = cont ? `Continuação pelo que eu aprendi (confira antes de usar):\n\n\`\`\`\n${completa[1]}${cont}\n\`\`\`` : 'Não reconheço esse trecho, e prefiro não inventar.';
    } else {
      const achados = M.buscar(modelo, texto, { limite: 3 });
      // e um terço das palavras da pergunta tem de estar na resposta: senão, uma palavra solta trazia algo nada a ver
      const { palavras } = mod('code-ia/tokenizer.js');
      const q = [...new Set(palavras(texto))];
      const fala = (d) => { const tem = new Set(palavras(`${d.titulo} ${d.corpo}`)); return q.filter((w) => tem.has(w)).length >= q.length / 3; };
      const bons = achados.filter((a) => a.score >= SCORE_MINIMO && fala(a.doc));
      if (!bons.length) r = `Isso eu não sei: só sei o que veio comigo.${achados.length ? `\n\nO mais perto que tenho:\n${achados.slice(0, 2).map((a) => `- ${a.doc.titulo}`).join('\n')}` : ''}`;
      else {
        const outros = bons.slice(1).filter((o) => o.score >= bons[0].score * 0.6);
        r = `**${bons[0].doc.titulo}**\n\n${bons[0].doc.corpo}${outros.length ? `\n\nTambém pode ajudar:\n${outros.map((o) => `- ${o.doc.titulo}`).join('\n')}` : ''}`;
      }
    }
    const div = criar('div', 'resultado');
    div.append(G.montarMarkdown(G.analisarMarkdown(r)));
    $('ci-resposta').replaceChildren(div);
  });

  camposDoTelefone();
})();
