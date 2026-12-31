/* editor.js (v0.105.0) — o editor de vídeo e áudio da versão web: cortar um trecho, ajustar o som (entrada e saída
 * suaves, mais alto sem estourar), legendar (o SRT digitado, aberto de um arquivo, ou escrito pelo Gemini pelo som do
 * trecho) e salvar. O som sai na hora em WAV (o navegador abre o arquivo e corta as amostras); o vídeo é gravado pelo
 * próprio navegador enquanto o trecho toca (a imagem desenhada numa tela, com a legenda se a pessoa quiser, e o som
 * pelo Web Audio), em WebM. O arquivo nunca sai do aparelho; só o som do trecho vai para o Gemini, quando a pessoa toca
 * em "Legendar com IA". Tudo com textContent (nada de HTML vindo de fora). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const E = window.GeminiEditor;
  const $ = (id) => document.getElementById(id);
  const WEB = G && G.modo === 'web';
  const api = G ? G.criarApi(G.lerToken()) : null;
  if (G) G.registrarApp();

  const TAXA_LEGENDA = 16000;
  const TAXA_SOM = 48000;
  const MAX_ARQUIVO = 2 * 1024 * 1024 * 1024;
  const MAX_ABRIR_SOM = 600 * 1024 * 1024; // abrir o som inteiro na memória (o vídeo é gravado sem abrir tudo)
  const LADO_MAX = 1280;

  const elVideo = $('previa-video');
  const elAudio = $('previa-audio');
  const elLegendaViva = $('legenda-viva');
  let arquivo = null;
  let endereco = '';
  let duracao = 0;
  let ehVideo = false;
  let legendas = [];
  let gravando = null; // { parar }
  let baixarUrl = '';

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  const midia = () => (ehVideo ? elVideo : elAudio);

  if (!WEB) {
    status('O editor de vídeo e áudio é da versão web. No celular, peça no chat (a ferramenta de vídeo usa o ffmpeg).', true);
    $('arquivo').disabled = true;
    return;
  }

  /** Espera um evento do elemento (com prazo); false se deu erro ou demorou. */
  function esperar(el, nome, ms = 15000) {
    return new Promise((ok) => {
      const fim = (v) => { clearTimeout(t); el.removeEventListener(nome, bom); el.removeEventListener('error', ruim); ok(v); };
      const bom = () => fim(true);
      const ruim = () => fim(false);
      const t = setTimeout(() => fim(false), ms);
      el.addEventListener(nome, bom, { once: true });
      el.addEventListener('error', ruim, { once: true });
    });
  }
  /** A duração de verdade (o WebM gravado pelo navegador não diz: ir ao fim faz o navegador descobrir). */
  async function descobrirDuracao(el) {
    if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
    el.currentTime = 1e7;
    await esperar(el, 'seeked', 8000);
    const d = el.duration;
    el.currentTime = 0;
    return Number.isFinite(d) && d > 0 ? d : 0;
  }

  // ---------------------------------------------------------------------------
  // abrir o arquivo
  // ---------------------------------------------------------------------------
  $('arquivo').addEventListener('change', () => abrirArquivo($('arquivo').files && $('arquivo').files[0]));
  G.soltarArquivos($('soltar'), ([f]) => { if (!$('arquivo').disabled) abrirArquivo(f); });
  async function abrirArquivo(f) {
    if (!f) return;
    if (f.size > MAX_ARQUIVO) { status('O arquivo passa de 2 GB: escolha um menor.', true); return; }
    if (endereco) URL.revokeObjectURL(endereco);
    arquivo = f;
    endereco = URL.createObjectURL(f);
    legendas = [];
    $('srt').value = '';
    status('Abrindo…');
    // vídeo com imagem, ou só som (um MP4/WebM só de som também é áudio)
    elVideo.hidden = true;
    elAudio.hidden = true;
    elVideo.src = endereco;
    const abriu = await esperar(elVideo, 'loadedmetadata');
    ehVideo = abriu && elVideo.videoWidth > 0;
    if (!ehVideo) {
      elVideo.removeAttribute('src');
      elVideo.load();
      elAudio.src = endereco;
      if (!(await esperar(elAudio, 'loadedmetadata'))) { status('O navegador não conseguiu abrir esse arquivo: tente MP4, WebM, MP3, M4A, OGG ou WAV.', true); return; }
    }
    duracao = await descobrirDuracao(midia());
    if (!duracao) { status('Não consegui saber a duração desse arquivo.', true); return; }
    midia().hidden = false;
    $('previa-caixa').hidden = false;
    $('soltar').dataset.cheio = 'true';
    $('soltar-nome').textContent = 'Trocar o arquivo';
    for (const id of ['secao-trecho', 'secao-legendas', 'secao-salvar']) $(id).hidden = false;
    $('queimar-caixa').hidden = !ehVideo;
    $('btn-cortar-video').hidden = !ehVideo;
    $('inicio').value = E.tempoLegivel(0);
    $('fim').value = E.tempoLegivel(duracao);
    $('info').textContent = `${f.name.slice(0, 80)} · ${ehVideo ? `vídeo ${elVideo.videoWidth}×${elVideo.videoHeight}` : 'áudio'} · ${E.tempoLegivel(duracao)} · ${(f.size / 1048576).toFixed(1).replace('.', ',')} MB`;
    $('baixar').hidden = true;
    mostrarTrecho();
    status('Pronto. Marque o trecho, as legendas e salve.');
  }

  function trechoAtual() { return E.trecho($('inicio').value, $('fim').value, duracao); }
  function mostrarTrecho() {
    try { const t = trechoAtual(); $('duracao-trecho').textContent = `O trecho tem ${E.tempoLegivel(t.segundos)}.`; } catch (e) { $('duracao-trecho').textContent = e.message; }
  }
  $('inicio').addEventListener('input', mostrarTrecho);
  $('fim').addEventListener('input', mostrarTrecho);
  $('btn-inicio-aqui').addEventListener('click', () => { $('inicio').value = E.tempoLegivel(midia().currentTime); mostrarTrecho(); });
  $('btn-fim-aqui').addEventListener('click', () => { $('fim').value = E.tempoLegivel(midia().currentTime); mostrarTrecho(); });

  // ---------------------------------------------------------------------------
  // as legendas
  // ---------------------------------------------------------------------------
  function lerLegendas() { legendas = E.lerSrt($('srt').value); return legendas; }
  $('srt').addEventListener('input', lerLegendas);
  function mostrarLegendaViva() {
    if (!ehVideo) return;
    const l = E.legendaEm(legendas, elVideo.currentTime);
    elLegendaViva.textContent = l ? E.quebrar(l.texto).join('\n') : '';
    elLegendaViva.hidden = !l;
  }
  elVideo.addEventListener('timeupdate', mostrarLegendaViva);
  elVideo.addEventListener('seeked', mostrarLegendaViva);
  $('srt-arquivo').addEventListener('change', async () => {
    const f = $('srt-arquivo').files && $('srt-arquivo').files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { status('O arquivo de legenda passa de 2 MB.', true); return; }
    const lidas = E.lerSrt(await f.text());
    if (!lidas.length) { status('Não achei legendas nesse arquivo (o formato é SRT ou WebVTT).', true); return; }
    legendas = lidas;
    $('srt').value = E.srtDe(legendas);
    status(`${lidas.length} legenda${lidas.length === 1 ? '' : 's'} aberta${lidas.length === 1 ? '' : 's'}.`);
  });
  function baixar(blob, nome) {
    if (baixarUrl) URL.revokeObjectURL(baixarUrl);
    baixarUrl = URL.createObjectURL(blob);
    const a = $('baixar');
    a.href = baixarUrl;
    a.download = nome;
    a.textContent = `Baixar ${nome}`;
    a.hidden = false;
    G.ligarCompartilhar($('compartilhar'), blob, nome, (t) => status(t, true));
    a.focus();
  }
  $('btn-baixar-srt').addEventListener('click', () => {
    if (!lerLegendas().length) { status('Ainda não há legendas.', true); return; }
    baixar(new Blob([E.srtDe(legendas)], { type: 'application/x-subrip' }), E.nomeDeSaida(arquivo && arquivo.name, 'legendas', 'srt'));
    status('A legenda está pronta para baixar.');
  });

  /** O som do arquivo aberto pelo navegador numa taxa (um AudioBuffer). */
  async function abrirSom(taxa, canais) {
    if (arquivo.size > MAX_ABRIR_SOM) throw new Error('o arquivo é grande demais para abrir o som aqui (até 600 MB)');
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (typeof Ctx !== 'function') throw new Error('este navegador não abre áudio');
    const bytes = await arquivo.arrayBuffer();
    const ctx = new Ctx(canais, 1, taxa);
    try {
      return await new Promise((ok, falhou) => { const p = ctx.decodeAudioData(bytes, ok, falhou); if (p && typeof p.then === 'function') p.then(ok, falhou); });
    } catch { throw new Error('o navegador não conseguiu abrir o som desse arquivo'); }
  }
  const canaisDe = (som, max = 2) => Array.from({ length: Math.min(max, som.numberOfChannels) }, (_, i) => som.getChannelData(i));
  function emMono(canais) {
    if (canais.length === 1) return canais[0];
    const out = new Float32Array(canais[0].length);
    for (const c of canais) for (let i = 0; i < out.length; i++) out[i] += c[i] / canais.length;
    return out;
  }
  function base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  $('btn-legendar').addEventListener('click', async () => {
    let t;
    try { t = trechoAtual(); } catch (e) { status(e.message, true); return; }
    if (t.segundos > E.MAX_SEGUNDOS_LEGENDAR + 1) { status(`Legende até ${E.MAX_SEGUNDOS_LEGENDAR / 60} minutos por vez: diminua o trecho e legende o resto depois.`, true); return; }
    const b = $('btn-legendar');
    b.disabled = true;
    status('Preparando o som do trecho…');
    try {
      const som = await abrirSom(TAXA_LEGENDA, 1);
      const [pedaco] = E.cortarCanais([emMono(canaisDe(som))], TAXA_LEGENDA, t);
      status('O Gemini está ouvindo e escrevendo as legendas…');
      const r = await api('/api/editor/legendar', { audio: base64(E.wav([pedaco], TAXA_LEGENDA)), tipo: 'audio/wav', segundos: t.segundos, idioma: (navigator.language || '').slice(0, 5) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro || `HTTP ${r.status}`);
      const novas = (Array.isArray(d.legendas) ? d.legendas : []).map((l) => ({ inicio: l.inicio + t.inicio, fim: l.fim + t.inicio, texto: l.texto }));
      // as do trecho são trocadas pelas novas; as de fora dele ficam
      legendas = [...lerLegendas().filter((l) => l.fim <= t.inicio || l.inicio >= t.fim), ...novas].sort((x, y) => x.inicio - y.inicio);
      $('srt').value = E.srtDe(legendas);
      mostrarLegendaViva();
      status(novas.length ? `Pronto: ${novas.length} legenda${novas.length === 1 ? '' : 's'}. Confira o texto antes de salvar.` : 'O Gemini não achou fala nesse trecho.');
    } catch (e) {
      status(`Não legendei: ${e.message}`, true);
    } finally { b.disabled = false; }
  });

  // ---------------------------------------------------------------------------
  // salvar o som (na hora)
  // ---------------------------------------------------------------------------
  $('btn-cortar-audio').addEventListener('click', async () => {
    let t;
    try { t = trechoAtual(); } catch (e) { status(e.message, true); return; }
    const b = $('btn-cortar-audio');
    b.disabled = true;
    status('Cortando o som…');
    try {
      const som = await abrirSom(TAXA_SOM, 2);
      const canais = E.cortarCanais(canaisDe(som), TAXA_SOM, t);
      if ($('suave').checked) E.suavizar(canais, TAXA_SOM, Math.min(0.5, t.segundos / 4));
      const ganho = $('normalizar').checked ? E.normalizar(canais) : 1;
      baixar(new Blob([E.wav(canais, TAXA_SOM)], { type: 'audio/wav' }), E.nomeDeSaida(arquivo.name, 'trecho', 'wav'));
      status(`Pronto: ${E.tempoLegivel(t.segundos)} de som${ganho > 1.01 ? `, ${Math.round(ganho * 10) / 10}× mais alto` : ''}.`);
    } catch (e) {
      status(`Não cortei: ${e.message}`, true);
    } finally { b.disabled = false; }
  });

  // ---------------------------------------------------------------------------
  // salvar o vídeo (gravado enquanto o trecho toca)
  // ---------------------------------------------------------------------------
  function tipoDeGravacao() {
    if (typeof window.MediaRecorder !== 'function') return '';
    for (const t of ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) if (window.MediaRecorder.isTypeSupported(t)) return t;
    return '';
  }
  function desenharLegenda(ctx, largura, altura, texto) {
    const linhas = E.quebrar(texto);
    if (!linhas.length) return;
    const tam = Math.max(14, Math.round(altura * 0.055));
    ctx.font = `600 ${tam}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, tam / 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.fillStyle = '#ffffff';
    let y = altura - Math.round(altura * 0.06);
    for (const l of [...linhas].reverse()) { ctx.strokeText(l, largura / 2, y); ctx.fillText(l, largura / 2, y); y -= Math.round(tam * 1.25); }
  }
  $('btn-cortar-video').addEventListener('click', async () => {
    let t;
    try { t = trechoAtual(); } catch (e) { status(e.message, true); return; }
    const tipo = tipoDeGravacao();
    if (!tipo) { status('Este navegador não grava vídeo (sem o MediaRecorder em WebM): use o Chrome, o Edge ou o Firefox.', true); return; }
    const queimar = $('queimar').checked && lerLegendas().length > 0;
    const v = document.createElement('video');
    v.src = endereco;
    v.playsInline = true;
    v.preload = 'auto';
    if (!(await esperar(v, 'loadedmetadata'))) { status('O navegador não conseguiu abrir o vídeo para gravar.', true); return; }
    const escala = Math.min(1, LADO_MAX / Math.max(v.videoWidth, v.videoHeight));
    const tela = document.createElement('canvas');
    tela.width = Math.round(v.videoWidth * escala / 2) * 2;
    tela.height = Math.round(v.videoHeight * escala / 2) * 2;
    const ctx = tela.getContext('2d');
    // o som pelo Web Audio (vai para a gravação, não para o alto-falante); suave: o volume sobe e desce nas pontas
    const AC = window.AudioContext || window.webkitAudioContext;
    const audio = new AC();
    const fonte = audio.createMediaElementSource(v);
    const volume = audio.createGain();
    const destino = audio.createMediaStreamDestination();
    fonte.connect(volume).connect(destino);
    const fluxo = tela.captureStream(30);
    for (const faixa of destino.stream.getAudioTracks()) fluxo.addTrack(faixa);
    const pedacos = [];
    const rec = new window.MediaRecorder(fluxo, { mimeType: tipo, videoBitsPerSecond: 4_000_000 });
    rec.addEventListener('dataavailable', (e) => { if (e.data && e.data.size) pedacos.push(e.data); });
    let parar = false;
    let desenho = 0;
    const desenhar = () => {
      ctx.drawImage(v, 0, 0, tela.width, tela.height);
      if (queimar) { const l = E.legendaEm(legendas, v.currentTime); if (l) desenharLegenda(ctx, tela.width, tela.height, l.texto); }
      const feito = (v.currentTime - t.inicio) / t.segundos;
      $('progresso').value = Math.max(0, Math.min(1, feito));
      if (v.currentTime >= t.fim || v.ended || parar) { terminar(); return; }
      desenho = typeof v.requestVideoFrameCallback === 'function' ? v.requestVideoFrameCallback(desenhar) : requestAnimationFrame(desenhar);
    };
    let terminou = false;
    const pronto = new Promise((ok) => rec.addEventListener('stop', ok, { once: true }));
    function terminar() {
      if (terminou) return;
      terminou = true;
      v.pause();
      if (rec.state !== 'inactive') rec.stop();
    }
    gravando = { parar: () => { parar = true; terminar(); } };
    const botoes = ['btn-cortar-video', 'btn-cortar-audio', 'btn-legendar'];
    for (const id of botoes) $(id).disabled = true;
    $('btn-parar').hidden = false;
    $('progresso').hidden = false;
    $('progresso').value = 0;
    status(`Gravando o trecho (leva ${E.tempoLegivel(t.segundos)})…`);
    try {
      // v0.116.0: a imagem do começo do trecho, e não a que estava na tela (ela chega um instante depois do "seeked")
      const quadro = typeof v.requestVideoFrameCallback === 'function' ? new Promise((ok) => { v.requestVideoFrameCallback(() => ok()); }) : null;
      v.currentTime = t.inicio;
      await esperar(v, 'seeked', 10000);
      if (quadro) await Promise.race([quadro, new Promise((ok) => setTimeout(ok, 300))]);
      if ($('suave').checked) {
        const s = Math.min(0.5, t.segundos / 4);
        volume.gain.setValueAtTime(0, audio.currentTime);
        volume.gain.linearRampToValueAtTime(1, audio.currentTime + s);
        volume.gain.setValueAtTime(1, audio.currentTime + t.segundos - s);
        volume.gain.linearRampToValueAtTime(0, audio.currentTime + t.segundos);
      }
      rec.start(1000);
      await audio.resume();
      await v.play();
      desenhar();
      await pronto;
      if (parar) { status('Gravação parada.'); return; }
      baixar(new Blob(pedacos, { type: 'video/webm' }), E.nomeDeSaida(arquivo.name, queimar ? 'trecho-legendado' : 'trecho', 'webm'));
      status(`Pronto: ${E.tempoLegivel(t.segundos)} de vídeo${queimar ? ' com a legenda na imagem' : ''}.`);
    } catch (e) {
      terminar();
      status(`Não gravei: ${(e && e.message) || e}`, true);
    } finally {
      if (typeof v.cancelVideoFrameCallback === 'function' && desenho) { try { v.cancelVideoFrameCallback(desenho); } catch { /* já parou */ } }
      for (const f of fluxo.getTracks()) f.stop();
      audio.close().catch(() => {});
      v.removeAttribute('src');
      v.load();
      gravando = null;
      for (const id of botoes) $(id).disabled = false;
      $('btn-parar').hidden = true;
      $('progresso').hidden = true;
    }
  });
  $('btn-parar').addEventListener('click', () => { if (gravando) gravando.parar(); });

  window.__editor = Object.freeze({ trechoAtual, lerLegendas });
})();
