/* oficina-midia.js (v0.110.0) — as imagens e os vídeos da Oficina, feitos no canvas do navegador (sem IA, sem enviar
 * nada): arrumar uma foto, as quatro vistas do holograma, gravar um vídeo e juntar arquivos num .zip. As contas do
 * holograma vêm do celular (a `grade` e a `visibilidade` de src/holograma.js); aqui só se desenha com elas. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.OficinaMidia = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_LADO = 4096;

  // ---- a foto -----------------------------------------------------------------------------------------------------------
  /** O retângulo do corte central na proporção pedida ("4:5"); '' = a imagem inteira. */
  function corteCentral(w, h, proporcao) {
    const m = /^(\d{1,2}):(\d{1,2})$/.exec(proporcao || '');
    if (!m) return { x: 0, y: 0, w, h };
    const alvo = Number(m[1]) / Number(m[2]);
    const nw = w / h > alvo ? Math.round(h * alvo) : w;
    const nh = w / h > alvo ? h : Math.round(w / alvo);
    return { x: Math.floor((w - nw) / 2), y: Math.floor((h - nh) / 2), w: nw, h: nh };
  }
  /**
   * "Melhorar" (sem IA): estica a luz da foto (ignorando 0,5% de cada ponta), com um limite para não estourar, e dá um
   * pouco de nitidez. `d`: os bytes RGBA; muda no lugar.
   */
  function melhorarPixels(d, w, h) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
    const n = d.length / 4;
    let acc = 0; let baixo = 0; let alto = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.005) { baixo = i; break; } }
    acc = 0;
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.005) { alto = i; break; } }
    baixo = Math.min(baixo, 60);
    alto = Math.max(alto, 170);
    const f = Math.min(1.6, 255 / Math.max(1, alto - baixo));
    const tabela = Uint8ClampedArray.from({ length: 256 }, (_, i) => (i - baixo) * f);
    const luz = new Uint8ClampedArray(n);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      d[i] = tabela[d[i]]; d[i + 1] = tabela[d[i + 1]]; d[i + 2] = tabela[d[i + 2]];
      luz[p] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
    }
    // a nitidez só na luz (na cor, ela cria franjas)
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const g = Math.max(-24, Math.min(24, (4 * luz[p] - luz[p - 1] - luz[p + 1] - luz[p - w] - luz[p + w]) * 0.18));
        const i = p * 4;
        d[i] += g; d[i + 1] += g; d[i + 2] += g;
      }
    }
  }
  function corDosPixels(d, cor) {
    for (let i = 0; i < d.length; i += 4) {
      const l = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      if (cor === 'pb') { d[i] = l; d[i + 1] = l; d[i + 2] = l; } else if (cor === 'sepia') { d[i] = l * 1.08 + 12; d[i + 1] = l * 0.95 + 6; d[i + 2] = l * 0.76; } else { d[i] = l + (d[i] - l) * 1.35; d[i + 1] = l + (d[i + 1] - l) * 1.35; d[i + 2] = l + (d[i + 2] - l) * 1.35; }
    }
  }
  /** Quebra o texto para caber na largura (em `medir(texto)`), com no máximo 3 linhas. */
  function linhasDoTexto(texto, largura, medir) {
    const out = [];
    let atual = '';
    for (const p of texto.split(/\s+/).filter(Boolean)) {
      const t = atual ? `${atual} ${p}` : p;
      if (atual && medir(t) > largura) { out.push(atual); atual = p; } else atual = t;
    }
    if (atual) out.push(atual);
    return out.length > 3 ? [...out.slice(0, 2), out.slice(2).join(' ')] : out;
  }
  /** Desenha a foto com os ajustes em `tela`. `foto`: um ImageBitmap; `o`: { giro 0-3, espelhar, corte, cor, melhorar, texto, lugar }. */
  function desenharFoto(tela, foto, o = {}) {
    const deitada = o.giro % 2 === 1;
    const c = corteCentral(deitada ? foto.height : foto.width, deitada ? foto.width : foto.height, o.corte);
    const f = Math.min(1, MAX_LADO / Math.max(c.w, c.h));
    tela.width = Math.max(1, Math.round(c.w * f));
    tela.height = Math.max(1, Math.round(c.h * f));
    const x = tela.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, tela.width, tela.height);
    x.save();
    x.translate(tela.width / 2, tela.height / 2);
    x.scale(f * (o.espelhar ? -1 : 1), f);
    x.rotate((o.giro || 0) * Math.PI / 2);
    x.drawImage(foto, -foto.width / 2, -foto.height / 2);
    x.restore();
    if (o.melhorar || o.cor) {
      const im = x.getImageData(0, 0, tela.width, tela.height);
      if (o.melhorar) melhorarPixels(im.data, tela.width, tela.height);
      if (o.cor) corDosPixels(im.data, o.cor);
      x.putImageData(im, 0, 0);
    }
    if (o.texto) {
      const tam = Math.round(Math.min(tela.width, tela.height) * 0.075);
      x.font = `700 ${tam}px system-ui, sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.lineJoin = 'round';
      const linhas = linhasDoTexto(o.texto, tela.width * 0.9, (t) => x.measureText(t).width);
      const alt = tam * 1.25;
      const y0 = o.lugar === 'alto' ? alt : o.lugar === 'meio' ? tela.height / 2 - (linhas.length - 1) * alt / 2 : tela.height - alt * linhas.length;
      linhas.forEach((t, i) => {
        x.lineWidth = tam * 0.18;
        x.strokeStyle = 'rgba(0,0,0,.75)';
        x.strokeText(t, tela.width / 2, y0 + i * alt, tela.width * 0.96);
        x.fillStyle = '#ffffff';
        x.fillText(t, tela.width / 2, y0 + i * alt, tela.width * 0.96);
      });
    }
  }

  // ---- o holograma ------------------------------------------------------------------------------------------------------
  // (x, y) do desenho -> a vista: os mesmos espelhos de src/holograma.js (norte -flop, sul -flip, oeste -transpose,
  // leste -transverse), como matriz do canvas numa vista de lado t
  const MATRIZ = Object.freeze({ norte: (t) => [-1, 0, 0, 1, t, 0], sul: (t) => [1, 0, 0, -1, 0, t], oeste: () => [0, 1, 1, 0, 0, 0], leste: (t) => [0, -1, -1, 0, t, t] });
  /** Uma vista pronta: a imagem (w x h) inteira num quadrado de lado t, com a borda sumindo. `giro`: 1 = de frente, -1 = de costas. */
  function criarVista(H, t, w, h, criarTela) {
    const e = H.encaixe(w, h, t);
    const mascara = criarTela(t, t);
    const mx = mascara.getContext('2d');
    const im = mx.createImageData(t, t);
    for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) im.data[(y * t + x) * 4 + 3] = Math.round(255 * H.visibilidade(x + 0.5 - t / 2, y + 0.5 - t / 2, e.w / 2, e.h / 2));
    mx.putImageData(im, 0, 0);
    const vista = criarTela(t, t);
    const vx = vista.getContext('2d');
    const plana = criarTela(t, t);
    const px = plana.getContext('2d');
    return (fonte, giro = 1) => {
      vx.globalCompositeOperation = 'source-over';
      vx.clearRect(0, 0, t, t);
      vx.drawImage(fonte, (t - e.w) / 2, (t - e.h) / 2, e.w, e.h);
      vx.globalCompositeOperation = 'destination-in';
      vx.drawImage(mascara, 0, 0);
      if (giro === 1) return vista;
      px.clearRect(0, 0, t, t);
      const lw = Math.max(0.02, Math.abs(giro)) * t;
      px.save();
      px.translate(t / 2, 0);
      px.scale(giro < 0 ? -1 : 1, 1);
      px.drawImage(vista, -lw / 2, 0, lw, t);
      px.restore();
      return plana;
    };
  }
  /** O desenhista do holograma em `tela`: (fonte, giro) => desenha as quatro vistas sobre preto. */
  function criarHolograma(H, tela, w, h, { lado = 1080, criarTela }) {
    const g = H.grade(lado);
    tela.width = g.lado;
    tela.height = g.lado;
    const x = tela.getContext('2d');
    const vista = criarVista(H, g.vista, w, h, criarTela);
    return (fonte, giro = 1) => {
      const v = vista(fonte, giro);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.fillStyle = '#000000';
      x.fillRect(0, 0, g.lado, g.lado);
      for (const c of g.casas) {
        const [a, b, cc, d, e, f] = MATRIZ[c.nome](g.vista);
        x.setTransform(a, b, cc, d, c.x + e, c.y + f);
        x.drawImage(v, 0, 0);
      }
      x.setTransform(1, 0, 0, 1, 0, 0);
    };
  }

  // ---- gravar -----------------------------------------------------------------------------------------------------------
  const TIPOS_VIDEO = Object.freeze(['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']);
  function tipoDeVideo(R) { return typeof R === 'function' ? TIPOS_VIDEO.find((t) => R.isTypeSupported(t)) || '' : ''; }
  /**
   * Grava `tela` por `segundos`, chamando `quadro(t)` a cada quadro (`t` em segundos). `trilha`: uma faixa de som.
   * @returns {Promise<{ blob: Blob, extensao: string }>}
   */
  function gravar(tela, segundos, quadro, { trilha = null, sinal = null, aoAndar = () => {} } = {}) {
    const R = window.MediaRecorder;
    const tipo = tipoDeVideo(R);
    if (!tipo || typeof tela.captureStream !== 'function') return Promise.reject(new Error('este navegador não grava vídeo: use o Chrome, o Edge ou o Firefox'));
    return new Promise((ok, falha) => {
      quadro(0);
      const fluxo = tela.captureStream(30);
      if (trilha) fluxo.addTrack(trilha);
      const pedacos = [];
      const rec = new R(fluxo, { mimeType: tipo, videoBitsPerSecond: 6_000_000 });
      let parado = false;
      let erro = null;
      const parar = () => { if (!parado) { parado = true; if (rec.state !== 'inactive') rec.stop(); } };
      rec.ondataavailable = (e) => { if (e.data && e.data.size) pedacos.push(e.data); };
      rec.onerror = () => { erro = new Error('a gravação falhou neste navegador'); parar(); };
      rec.onstop = () => {
        for (const f of fluxo.getVideoTracks()) f.stop();
        if (sinal && sinal.aborted) falha(new Error('parei a gravação'));
        else if (erro || !pedacos.length) falha(erro || new Error('a gravação saiu vazia'));
        else ok({ blob: new Blob(pedacos, { type: tipo.split(';')[0] }), extensao: tipo.startsWith('video/mp4') ? 'mp4' : 'webm' });
      };
      const inicio = performance.now();
      const passo = () => {
        if (parado) return;
        const t = (performance.now() - inicio) / 1000;
        if (t >= segundos || (sinal && sinal.aborted)) { parar(); return; }
        try { quadro(t); } catch (e) { erro = e; parar(); return; }
        aoAndar(t / segundos);
        requestAnimationFrame(passo);
      };
      rec.start(1000);
      requestAnimationFrame(passo);
    });
  }

  // ---- zip (sem compactar: são poucos textos) ----------------------------------------------------------------------------
  /** Um .zip com { caminho: texto }. `crc32`: o do celular (src/crc32.js). @returns {Uint8Array} */
  function zip(arquivos, crc32) {
    const TE = new TextEncoder();
    const partes = [];
    const centro = [];
    let pos = 0;
    const cabeca = (n, escrever) => { const b = new Uint8Array(n); const v = new DataView(b.buffer); escrever(v); return b; };
    for (const [nome, texto] of Object.entries(arquivos)) {
      const n = TE.encode(nome);
      const d = TE.encode(texto);
      const crc = crc32(d) >>> 0;
      const comum = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, n.length, true); };
      const local = cabeca(30, (v) => { v.setUint32(0, 0x04034b50, true); comum(v, 4); });
      centro.push(cabeca(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); comum(v, 6); v.setUint32(42, pos, true); }), n);
      partes.push(local, n, d);
      pos += 30 + n.length + d.length;
    }
    const tamCentro = centro.reduce((s, x) => s + x.length, 0);
    const total = Object.keys(arquivos).length;
    const fim = cabeca(22, (v) => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, total, true); v.setUint16(10, total, true); v.setUint32(12, tamCentro, true); v.setUint32(16, pos, true); });
    const tudo = [...partes, ...centro, fim];
    const out = new Uint8Array(tudo.reduce((s, x) => s + x.length, 0));
    let o = 0;
    for (const x of tudo) { out.set(x, o); o += x.length; }
    return out;
  }

  return Object.freeze({ corteCentral, melhorarPixels, corDosPixels, linhasDoTexto, desenharFoto, criarHolograma, MATRIZ, tipoDeVideo, gravar, zip });
});
