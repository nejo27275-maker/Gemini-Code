/* aovivo.js (v0.105.0) — a voz ao vivo da versão web: o microfone vai para a Live API do Gemini em pedaços de PCM a
 * 16 kHz, a resposta falada (PCM a 24 kHz) toca assim que chega, e a câmera ou a tela vão como um quadro JPEG por
 * segundo. O WebSocket abre com um token de uso único que a página pede ao motor da versão web (a chave fica no cofre).
 * Falar por cima interrompe: o Google avisa (interrupted) e o que ainda ia tocar para na hora. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const AV = window.GeminiAoVivo;
  const api = G.criarApi(G.lerToken());
  const $ = (id) => document.getElementById(id);
  const elStatus = $('status');
  const elComecar = $('btn-comecar');
  const elCamera = $('btn-camera');
  const elTela = $('btn-tela');
  const elParar = $('btn-parar');
  const elGravar = $('btn-gravar');
  const elIndicadorGravacao = $('indicador-gravacao');
  const elModelo = $('modelo');
  const elConfirmarFreeTier = $('confirmar-free-tier');
  const elLatencia = $('latencia');
  const elPrevia = $('previa');
  const elFalas = $('falas');
  const elForm = $('form');
  const elTexto = $('texto');
  const elMandar = $('btn-mandar');
  const elEsfera = $('esfera');
  const QUADRO_MS = 1000;
  const LADO_QUADRO = 768;

  let ws = null;
  let pronto = false;
  let microfone = null; // { stream, ctx, fonte, processador, mudo }
  let saida = null; // { ctx, proximo, tocando: Set }
  let video = null; // { stream, tipo: 'camera' | 'tela', relogio }
  let falaVoce = null;
  let falaIA = null;
  let gravador = null;
  let latenciaInicioDesdeAudio = 0;
  let latenciaMedida = null;

  const status = (t, erro = false) => { elStatus.textContent = t; elStatus.classList.toggle('erro', erro); };
  function controles() {
    const ligado = Boolean(ws);
    elComecar.disabled = ligado;
    elParar.disabled = !ligado;
    // v0.112.0: um botão grande de cada vez (Começar ou Parar)
    elComecar.hidden = ligado;
    elParar.hidden = !ligado;
    elCamera.disabled = !pronto;
    elTela.disabled = !pronto || !(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
    elTexto.disabled = !pronto;
    elGravar.disabled = !pronto || !video || typeof window.MediaRecorder !== 'function';
    elGravar.hidden = elGravar.disabled; // só existe com a câmera ou a tela ligada
    elGravar.textContent = gravador && gravador.state === 'recording' ? 'Parar gravação' : 'Gravar vídeo';
    elGravar.setAttribute('aria-pressed', String(Boolean(gravador && gravador.state === 'recording')));
    elMandar.disabled = !pronto;
    elCamera.setAttribute('aria-pressed', String(Boolean(video && video.tipo === 'camera')));
    elTela.setAttribute('aria-pressed', String(Boolean(video && video.tipo === 'tela')));
  }

  /** Um balão de fala (de quem, e o texto que vai chegando). */
  function balao(quem) {
    const li = document.createElement('li');
    li.className = `fala ${quem === 'voce' ? 'voce' : 'ia'}`;
    const q = document.createElement('span');
    q.className = 'quem';
    q.textContent = quem === 'voce' ? 'Você' : 'Gemini';
    const t = document.createElement('span');
    li.append(q, t);
    elFalas.append(li);
    li.scrollIntoView({ block: 'nearest' });
    return t;
  }
  function escrever(quem, texto) {
    if (!texto) return;
    if (quem === 'voce') { if (!falaVoce) falaVoce = balao('voce'); falaVoce.textContent += texto; } else { if (!falaIA) falaIA = balao('ia'); falaIA.textContent += texto; }
  }

  function mandar(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  /** A esfera cresce com o volume do microfone (0 a 1, subindo depressa e descendo devagar). */
  let nivel = 0;
  function mostrarNivel(rms) {
    const agora = Math.min(1, Math.max(0, Number(rms) || 0) * 7);
    nivel = agora > nivel ? agora : nivel * 0.8 + agora * 0.2;
    elEsfera.style.setProperty('--nivel', nivel.toFixed(3));
  }
  const falando = () => elEsfera.classList.toggle('falando', Boolean(saida && saida.tocando.size));

  // a resposta falada: cada pedaço vai para a fila de reprodução, sem buracos entre um e outro
  function tocar(bytes) {
    if (!saida) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: AV.TAXA_SAIDA });
      saida = { ctx, proximo: 0, tocando: new Set() };
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    }
    const amostras = AV.pcm16ParaFloat(bytes);
    if (!amostras.length) return;
    const buf = saida.ctx.createBuffer(1, amostras.length, AV.TAXA_SAIDA);
    buf.copyToChannel(amostras, 0);
    const fonte = saida.ctx.createBufferSource();
    fonte.buffer = buf;
    fonte.connect(saida.ctx.destination);
    saida.proximo = Math.max(saida.ctx.currentTime + 0.02, saida.proximo);
    fonte.start(saida.proximo);
    saida.proximo += buf.duration;
    saida.tocando.add(fonte);
    falando();
    fonte.onended = () => { if (saida) saida.tocando.delete(fonte); falando(); };
  }
  function calar() {
    if (!saida) return;
    for (const f of saida.tocando) { try { f.stop(); } catch { /* já parou */ } }
    saida.tocando.clear();
    saida.proximo = 0;
    falando();
  }

  async function ligarMicrofone() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {}); // o toque em Começar libera o som
    const fonte = ctx.createMediaStreamSource(stream);
    const processador = ctx.createScriptProcessor(2048, 1, 1);
    const mudo = ctx.createGain();
    mudo.gain.value = 0; // o processador só roda ligado a uma saída; o som do microfone não toca de volta
    processador.onaudioprocess = (ev) => {
      if (!pronto) return;
      const amostras = ev.inputBuffer.getChannelData(0);
      // Marca o primeiro bloco com energia de voz; é uma estimativa local, não uma medição acústica de laboratório.
      const rms = AV.nivelRms(amostras);
      mostrarNivel(rms);
      if (!latenciaInicioDesdeAudio && rms >= 0.018) latenciaInicioDesdeAudio = performance.now();
      mandar(AV.mensagemDeAudio(AV.audioParaMandar(amostras, ctx.sampleRate)));
    };
    fonte.connect(processador);
    processador.connect(mudo);
    mudo.connect(ctx.destination);
    microfone = { stream, ctx, fonte, processador, mudo };
  }

  function lerResposta(dado) {
    let m;
    try { m = JSON.parse(dado); } catch { return; }
    const r = AV.lerMensagem(m);
    if (r.erro) status(`O Gemini recusou: ${r.erro}`, true);
    if (r.pronto && !pronto) {
      pronto = true;
      status('Pode falar. A IA está ouvindo.');
      elEsfera.classList.add('ligada');
      controles();
    }
    if (r.interrompido) { calar(); falaIA = null; }
    if (r.audios.length && latenciaInicioDesdeAudio && latenciaMedida === null) {
      latenciaMedida = AV.latenciaEmMs(latenciaInicioDesdeAudio, performance.now());
      elLatencia.textContent = latenciaMedida === null
        ? 'Primeira resposta: medição indisponível'
        : `Primeiro áudio recebido: ${latenciaMedida.toFixed(1)} ms desde o início estimado da voz`;
    }
    for (const b of r.audios) tocar(b);
    escrever('voce', r.daPessoa);
    escrever('ia', r.daIA);
    if (r.terminou) { falaVoce = null; falaIA = null; }
    if (r.saindo) status('O Google vai fechar esta conversa em instantes (o limite de tempo de uma ligação). Comece de novo depois.');
  }

  let comFoco = false;
  async function comecar() {
    if (ws) return;
    if (!elConfirmarFreeTier.checked) {
      status('Confirme primeiro que o projeto da chave está no Free Tier e sem faturamento vinculado.', true);
      elConfirmarFreeTier.focus();
      return;
    }
    if (G.modo !== 'web') { status('A voz ao vivo é da versão web (no navegador).', true); return; }
    if (!AV || !window.WebSocket) { status('Este navegador não tem o que a voz ao vivo precisa.', true); return; }
    comFoco = document.activeElement === elComecar;
    elComecar.disabled = true;
    status('Pedindo o microfone…');
    try { await ligarMicrofone(); } catch (e) {
      status(G.mensagemDeErroDeVoz ? G.mensagemDeErroDeVoz(G.codigoDoErroDeMicrofone(e)) : 'Não deu para usar o microfone.', true);
      elComecar.disabled = false;
      if (comFoco) elComecar.focus();
      return;
    }
    status('Abrindo a conversa com o Gemini…');
    let d;
    try {
      const res = await api('/api/aovivo/token', {});
      d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.erro || `HTTP ${res.status}`);
      elModelo.textContent = `Modelo: ${d.modelo} · elegível ao Free Tier; cobrança depende do nível real do projeto`;
    } catch (e) {
      status(`Não deu para abrir: ${e.message}`, true);
      parar(false);
      return;
    }
    const url = AV.enderecoDoSocket(d.token, d.versao);
    if (!url) { status('O Google mandou um acesso que não confere.', true); parar(false); return; }
    try { ws = new WebSocket(url); } catch {
      status('O navegador não conseguiu abrir a conexão ao vivo.', true);
      parar(false);
      return;
    }
    controles();
    if (comFoco) elParar.focus(); // quem usa o teclado continua no botão que tomou o lugar do outro
    ws.onopen = () => {
      try { mandar(AV.mensagemDeSetup({ modelo: d.modelo })); } catch (e) { status(e.message, true); parar(false); }
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') lerResposta(ev.data);
      else if (ev.data && typeof ev.data.text === 'function') ev.data.text().then(lerResposta, () => {});
    };
    ws.onerror = () => status('A conexão com o Gemini falhou.', true);
    ws.onclose = (ev) => {
      if (!ws) return;
      const motivo = typeof ev.reason === 'string' && ev.reason ? `: ${ev.reason.slice(0, 200)}` : '';
      status(pronto ? `A conversa terminou${motivo}.` : `O Gemini fechou a conexão${motivo}.`, !pronto);
      parar(false);
    };
  }

  function salvarGravacao(blob) {
    if (!blob || !blob.size) { status('A gravação ficou vazia.', true); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gemini-code-live-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status(window.GeminiApp
      ? 'Gravação enviada ao app para salvar na pasta Downloads.'
      : 'Gravação baixada pelo navegador.');
  }
  function pararGravacao() {
    if (!gravador) return;
    const atual = gravador;
    gravador = null;
    if (atual.state !== 'inactive') atual.stop();
    elIndicadorGravacao.hidden = true;
    controles();
  }
  function alternarGravacao() {
    if (gravador && gravador.state === 'recording') { pararGravacao(); return; }
    if (!video || typeof window.MediaRecorder !== 'function') return;
    try {
      const tipo = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => window.MediaRecorder.isTypeSupported(t)) || '';
      // Inclui o microfone já autorizado nesta conversa; a gravação só começa após o toque explícito.
      const faixas = [...video.stream.getVideoTracks(), ...(microfone ? microfone.stream.getAudioTracks() : [])];
      const fluxoGravacao = new window.MediaStream(faixas);
      const r = new window.MediaRecorder(fluxoGravacao, tipo ? { mimeType: tipo } : undefined);
      const partes = [];
      r.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
      r.onerror = () => { elIndicadorGravacao.hidden = true; status('Falha ao gravar o vídeo.', true); };
      r.onstop = () => salvarGravacao(new Blob(partes, { type: r.mimeType || 'video/webm' }));
      r.start(1000);
      gravador = r;
      elIndicadorGravacao.hidden = false;
      status('Gravando vídeo localmente. Toque em Parar gravação para salvar.');
      controles();
    } catch { status('Este navegador não conseguiu iniciar a gravação.', true); }
  }

  function pararVideo() {
    pararGravacao();
    if (!video) return;
    clearInterval(video.relogio);
    for (const t of video.stream.getTracks()) t.stop();
    video = null;
    elPrevia.srcObject = null;
    elPrevia.hidden = true;
    controles();
  }
  async function ligarVideo(tipo) {
    if (video && video.tipo === tipo) { pararVideo(); return; }
    pararVideo();
    let stream;
    try {
      stream = tipo === 'tela' ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }) : await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch { status(tipo === 'tela' ? 'A tela não foi compartilhada.' : 'Não deu para usar a câmera.', true); return; }
    elPrevia.srcObject = stream;
    elPrevia.hidden = false;
    elPrevia.play().catch(() => {});
    const tela = document.createElement('canvas');
    const captura = { stream, tipo, relogio: 0, quadroPendente: false };
    captura.relogio = setInterval(() => {
      if (!pronto || !elPrevia.videoWidth || captura.quadroPendente || !stream.active) return;
      const escala = Math.min(1, LADO_QUADRO / Math.max(elPrevia.videoWidth, elPrevia.videoHeight));
      tela.width = Math.round(elPrevia.videoWidth * escala);
      tela.height = Math.round(elPrevia.videoHeight * escala);
      const contexto = tela.getContext('2d');
      if (!contexto) return;
      contexto.drawImage(elPrevia, 0, 0, tela.width, tela.height);
      captura.quadroPendente = true;
      tela.toBlob((blob) => {
        if (!blob || video !== captura || !pronto) { captura.quadroPendente = false; return; }
        const leitor = new FileReader();
        leitor.onload = () => {
          if (video === captura && pronto && typeof leitor.result === 'string') {
            const b64 = leitor.result.split(',')[1] || '';
            try { mandar(AV.mensagemDeQuadro(b64)); } catch { /* quadro grande demais: pula */ }
          }
          captura.quadroPendente = false;
        };
        leitor.onerror = () => { captura.quadroPendente = false; };
        leitor.readAsDataURL(blob);
      }, 'image/jpeg', 0.7);
    }, QUADRO_MS);
    video = captura;
    for (const t of stream.getVideoTracks()) t.addEventListener('ended', pararVideo);
    status(tipo === 'tela' ? 'A IA está vendo a sua tela (um quadro por segundo).' : 'A IA está vendo a câmera (um quadro por segundo).');
    controles();
  }

  function parar(avisar = true) {
    const voltarOFoco = document.activeElement === elParar || (comFoco && document.activeElement === document.body);
    comFoco = false;
    pronto = false;
    const s = ws;
    ws = null;
    if (s && s.readyState <= 1) { try { s.close(1000, 'fim'); } catch { /* já fechou */ } }
    pararVideo();
    if (microfone) {
      try { microfone.processador.disconnect(); microfone.fonte.disconnect(); } catch { /* já desligado */ }
      for (const t of microfone.stream.getTracks()) t.stop();
      microfone.ctx.close().catch(() => {});
      microfone = null;
    }
    calar();
    if (saida) { saida.ctx.close().catch(() => {}); saida = null; }
    falaVoce = null;
    falaIA = null;
    if (avisar) status('Conversa encerrada.');
    latenciaInicioDesdeAudio = 0;
    latenciaMedida = null;
    elLatencia.textContent = '';
    elModelo.textContent = '';
    elEsfera.classList.remove('ligada', 'falando');
    mostrarNivel(nivel = 0);
    elConfirmarFreeTier.checked = false; // cada nova sessão exige confirmar novamente o nível do projeto
    controles();
    if (voltarOFoco && document.activeElement !== elComecar) elComecar.focus();
  }

  elComecar.addEventListener('click', comecar);
  elParar.addEventListener('click', () => parar(true));
  elGravar.addEventListener('click', alternarGravacao);
  elCamera.addEventListener('click', () => ligarVideo('camera'));
  elTela.addEventListener('click', () => ligarVideo('tela'));
  elForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = elTexto.value.trim();
    if (!t || !pronto) return;
    try { mandar(AV.mensagemDeTexto(t)); } catch { return; }
    falaVoce = null;
    escrever('voce', t);
    falaVoce = null;
    elTexto.value = '';
  });
  window.addEventListener('pagehide', () => parar(false));
  controles();
})();
