/* Modo VTuber (v0.104.0): a câmera (só depois do toque em "Ligar a câmera"), o rastreador do rosto do MediaPipe
 * (baixado uma vez para o aparelho com "gemini-code vtuber instalar" e servido pelo próprio gemini-code) e o boneco
 * desenhado aqui, animado pelos pontos do rosto. A imagem da câmera não sai do aparelho e nada é gravado. Sem o
 * rastreador, o boneco segue o dedo ou o mouse. Textos sempre por textContent. */
(function () {
  'use strict';

  const N = window.VtuberNucleo;
  const $ = (id) => document.getElementById(id);
  if (!N) return;

  const CHAVE = 'gc-vtuber';
  const MP = '/vtuber/mp';
  const tela = $('palco');
  const ctx = tela.getContext('2d');
  const video = $('video');
  const est = {
    avatar: { ...N.AVATARES[0] }, pose: N.poseNeutra(), alvo: N.poseNeutra(), espelho: true, fundo: 'escuro',
    neutro: { ...N.NEUTRO }, stream: null, rastreador: null, ultimoQuadro: -1, ultimosPontos: null, ligando: false,
    modoPonteiro: true, tempo: 0,
  };

  // o que a pessoa escolheu da última vez (só neste navegador)
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (g && typeof g === 'object') {
      if (g.avatar) est.avatar = N.validarAvatar(g.avatar);
      if (typeof g.espelho === 'boolean') est.espelho = g.espelho;
      if (g.fundo === 'verde' || g.fundo === 'escuro') est.fundo = g.fundo;
    }
  } catch { /* sem armazenamento: começa do padrão */ }
  const guardar = () => { try { localStorage.setItem(CHAVE, JSON.stringify({ avatar: est.avatar, espelho: est.espelho, fundo: est.fundo })); } catch { /* sem armazenamento */ } };
  const status = (t) => { $('status').textContent = t; };

  // ---------------------------------------------------------------------------
  // O desenho
  // ---------------------------------------------------------------------------
  function tom(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
  }
  function elipse(x, y, rx, ry, cor, rot = 0) {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, Math.PI * 2); ctx.fillStyle = cor; ctx.fill();
  }
  function orelhas(a, R) {
    const c = a.cor;
    const d = a.cor2;
    if (a.especie === 'gato' || a.especie === 'raposa') {
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * R * 0.75, -R * 0.45); ctx.lineTo(s * R * 0.55, -R * 1.25); ctx.lineTo(s * R * 0.15, -R * 0.8); ctx.closePath();
        ctx.fillStyle = c; ctx.fill();
        ctx.beginPath(); ctx.moveTo(s * R * 0.62, -R * 0.55); ctx.lineTo(s * R * 0.52, -R * 1.05); ctx.lineTo(s * R * 0.3, -R * 0.78); ctx.closePath();
        ctx.fillStyle = d; ctx.fill();
      }
    } else if (a.especie === 'urso') {
      for (const s of [-1, 1]) { elipse(s * R * 0.72, -R * 0.72, R * 0.3, R * 0.3, c); elipse(s * R * 0.72, -R * 0.72, R * 0.16, R * 0.16, d); }
    } else if (a.especie === 'coelho') {
      for (const s of [-1, 1]) { elipse(s * R * 0.35, -R * 1.25, R * 0.18, R * 0.55, c, s * 0.15); elipse(s * R * 0.35, -R * 1.22, R * 0.08, R * 0.4, d, s * 0.15); }
    } else if (a.especie === 'robo') {
      ctx.strokeStyle = tom(c, 0.7); ctx.lineWidth = R * 0.06;
      ctx.beginPath(); ctx.moveTo(0, -R * 0.95); ctx.lineTo(0, -R * 1.3); ctx.stroke();
      elipse(0, -R * 1.35, R * 0.1, R * 0.1, d);
    } else if (a.especie === 'alien') {
      for (const s of [-1, 1]) {
        ctx.strokeStyle = tom(c, 0.75); ctx.lineWidth = R * 0.05;
        ctx.beginPath(); ctx.moveTo(s * R * 0.3, -R * 0.85); ctx.lineTo(s * R * 0.55, -R * 1.3); ctx.stroke();
        elipse(s * R * 0.55, -R * 1.32, R * 0.09, R * 0.09, d);
      }
    } else if (a.especie === 'pessoa') {
      // o cabelo (cor2)
      ctx.beginPath(); ctx.ellipse(0, -R * 0.25, R * 1.04, R * 0.92, 0, Math.PI, Math.PI * 2); ctx.fillStyle = d; ctx.fill();
    } else if (a.especie === 'passaro') {
      for (const k of [-1, 0, 1]) elipse(k * R * 0.18, -R * 1.0, R * 0.08, R * 0.22, d, k * 0.4);
    }
  }
  function acessorio(a, R) {
    const x = a.acessorio;
    if (x === 'oculos') {
      ctx.strokeStyle = '#111'; ctx.lineWidth = R * 0.05;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * R * 0.36, -R * 0.08, R * 0.2, 0, Math.PI * 2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-R * 0.16, -R * 0.08); ctx.lineTo(R * 0.16, -R * 0.08); ctx.stroke();
    } else if (x === 'chapeu') {
      elipse(0, -R * 0.88, R * 0.95, R * 0.14, '#3e2723');
      ctx.fillStyle = '#4e342e'; ctx.fillRect(-R * 0.55, -R * 1.45, R * 1.1, R * 0.6);
    } else if (x === 'coroa') {
      ctx.beginPath(); ctx.moveTo(-R * 0.45, -R * 0.85);
      for (const [px, py] of [[-0.45, -1.3], [-0.22, -1.05], [0, -1.38], [0.22, -1.05], [0.45, -1.3], [0.45, -0.85]]) ctx.lineTo(px * R, py * R);
      ctx.closePath(); ctx.fillStyle = '#ffc107'; ctx.fill();
    } else if (x === 'fone') {
      ctx.strokeStyle = '#263238'; ctx.lineWidth = R * 0.1;
      ctx.beginPath(); ctx.arc(0, -R * 0.1, R * 1.02, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      for (const s of [-1, 1]) elipse(s * R * 0.98, -R * 0.05, R * 0.16, R * 0.26, '#37474f');
    } else if (x === 'laco') {
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(R * 0.5, -R * 0.85); ctx.lineTo(R * 0.5 + s * R * 0.3, -R * 1.05); ctx.lineTo(R * 0.5 + s * R * 0.3, -R * 0.65); ctx.closePath(); ctx.fillStyle = '#e91e63'; ctx.fill(); }
      elipse(R * 0.5, -R * 0.85, R * 0.08, R * 0.08, '#ad1457');
    }
  }
  function desenhar() {
    const W = tela.width;
    const H = tela.height;
    const p = est.pose;
    const a = est.avatar;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = est.fundo === 'verde' ? '#00b140' : '#10142b';
    ctx.fillRect(0, 0, W, H);
    const escala = Math.max(0.75, Math.min(1.3, p.escala || 1));
    const R = W * 0.2 * escala;
    const respira = Math.sin(est.tempo / 900) * R * 0.02;
    const cx = W / 2 + p.x * W * 0.18;
    const cy = H * 0.5 + p.y * H * 0.12;
    // o corpo, que acompanha a cabeça com atraso
    ctx.save();
    ctx.translate(cx - p.yaw * R * 0.15, cy + R * 1.35 + respira);
    ctx.rotate(p.roll * 0.35);
    elipse(0, R * 0.55, R * 1.05, R * 0.85, a.especie === 'pessoa' ? '#3949ab' : a.cor);
    elipse(0, R * 0.6, R * 0.55, R * 0.55, a.especie === 'pessoa' ? '#5c6bc0' : a.cor2);
    ctx.restore();
    // a cabeça: inclina (roll), vira (yaw: as feições vão para o lado e a cabeça estreita) e levanta (pitch)
    ctx.save();
    ctx.translate(cx, cy + respira);
    ctx.rotate(p.roll);
    orelhas(a, R);
    const estreita = 1 - Math.min(0.25, Math.abs(p.yaw) * 0.18);
    ctx.save();
    ctx.scale(estreita, 1);
    if (a.especie === 'robo') {
      ctx.fillStyle = a.cor; ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-R, -R * 0.95, R * 2, R * 1.8, R * 0.3) : ctx.rect(-R, -R * 0.95, R * 2, R * 1.8);
      ctx.fill();
    } else elipse(0, 0, R, R * 0.95, a.especie === 'pessoa' ? a.cor : a.cor);
    ctx.restore();
    const fx = p.yaw * R * 0.42; // as feições andam para o lado em que a cabeça vira
    const fy = p.pitch * R * 0.35;
    if (a.especie === 'raposa' || a.especie === 'gato' || a.especie === 'urso' || a.especie === 'coelho') elipse(fx, R * 0.35 + fy, R * 0.5, R * 0.38, a.cor2);
    // os olhos: cada um abre e fecha sozinho
    for (const [s, aberto] of [[-1, p.olhoEsq], [1, p.olhoDir]]) {
      const ex = fx + s * R * 0.36;
      const ey = -R * 0.08 + fy;
      const altura = R * 0.17 * Math.max(0.08, aberto);
      if (a.especie === 'robo') { ctx.fillStyle = a.olhos; ctx.fillRect(ex - R * 0.16, ey - altura / 2, R * 0.32, altura); continue; }
      elipse(ex, ey, R * 0.15, altura + R * 0.02, '#ffffff');
      if (aberto > 0.2) {
        elipse(ex + p.yaw * R * 0.05, ey, R * 0.09, Math.min(altura, R * 0.11), a.olhos);
        elipse(ex + p.yaw * R * 0.05 - R * 0.03, ey - R * 0.03, R * 0.025, R * 0.025, '#ffffff');
      }
    }
    // o bico ou o focinho
    if (a.especie === 'passaro') {
      ctx.beginPath(); ctx.moveTo(fx - R * 0.12, R * 0.12 + fy); ctx.lineTo(fx + R * 0.12, R * 0.12 + fy); ctx.lineTo(fx, R * 0.34 + fy); ctx.closePath();
      ctx.fillStyle = '#ff9800'; ctx.fill();
    } else if (a.especie !== 'robo' && a.especie !== 'pessoa' && a.especie !== 'alien') elipse(fx, R * 0.2 + fy, R * 0.08, R * 0.06, '#3e2723');
    // a boca: abre com a sua e sorri com o seu sorriso
    const bx = fx;
    const by = R * 0.45 + fy;
    const abre = p.boca;
    if (abre > 0.08) {
      elipse(bx, by + R * 0.04 * abre, R * (0.16 + 0.06 * p.sorriso), R * 0.22 * abre, '#5d1a1a');
      elipse(bx, by + R * 0.13 * abre, R * 0.09, R * 0.06 * abre, '#e57373');
    } else {
      ctx.strokeStyle = '#4e2b2b'; ctx.lineWidth = R * 0.04; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx - R * 0.16, by); ctx.quadraticCurveTo(bx, by + R * (0.04 + 0.14 * p.sorriso), bx + R * 0.16, by); ctx.stroke();
    }
    // as bochechas quando sorri
    if (p.sorriso > 0.3) for (const s of [-1, 1]) elipse(fx + s * R * 0.58, R * 0.25 + fy, R * 0.12, R * 0.07, 'rgba(255, 120, 140, 0.45)');
    acessorio(a, R);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // O rastreador e a câmera
  // ---------------------------------------------------------------------------
  const PRONTO = 'Pronto: mexa a cabeça, pisque e fale. Toque em "Centralizar" olhando para a tela se o boneco ficar torto.';
  // v0.107.0: o rastreador precisa do WebGL até quando roda no processador; sem ele, a câmera ligava à toa
  const SEM_WEBGL = 'Este navegador está sem o WebGL, que o rastreador do rosto precisa. Ligue a aceleração gráfica nas configurações do navegador (em Sistema), abra de novo e tente outra vez. O boneco segue o dedo ou o mouse por enquanto.';
  function temWebgl() {
    for (const tipo of ['webgl2', 'webgl']) {
      try {
        const g = document.createElement('canvas').getContext(tipo);
        if (!g) continue;
        const solta = g.getExtension('WEBGL_lose_context');
        if (solta) solta.loseContext();
        return true;
      } catch { /* sem este */ }
    }
    return false;
  }
  async function carregarRastreador() {
    if (est.rastreador) return est.rastreador;
    let mp;
    try {
      mp = await import(`${MP}/vision_bundle.mjs`);
    } catch {
      return null; // não instalado (o servidor responde 404) ou a versão web
    }
    if (!temWebgl()) throw new Error(SEM_WEBGL);
    const fileset = { wasmLoaderPath: `${MP}/vision_wasm_internal.js`, wasmBinaryPath: `${MP}/vision_wasm_internal.wasm` };
    const opcoes = (delegate) => ({
      baseOptions: { modelAssetPath: `${MP}/face_landmarker.task`, delegate },
      runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
    });
    subirRastreador = (delegate) => mp.FaceLandmarker.createFromOptions(fileset, opcoes(delegate));
    try {
      est.rastreador = await subirRastreador('GPU');
      naPlaca = true;
    } catch {
      est.rastreador = await subirRastreador('CPU');
      naPlaca = false;
    }
    return est.rastreador;
  }

  // v0.107.0: em alguns aparelhos a placa de vídeo sobe o rastreador e falha a cada quadro. O erro sumia, e o boneco ficava
  // parado com "Pronto" na tela. Agora o rastreador é refeito no processador, uma vez; se nem assim lê, a câmera desliga e
  // a página diz
  const FALHAS_SEGUIDAS = 5;
  let subirRastreador = null;
  let naPlaca = false;
  let falhas = 0;
  function falhouOQuadro() {
    est.alvo = { ...N.poseNeutra(), visto: false };
    if (++falhas < FALHAS_SEGUIDAS) return;
    falhas = 0;
    const velho = est.rastreador;
    est.rastreador = null;
    try { velho.close(); } catch { /* já caiu */ }
    const desistir = () => { if (est.stream) desligar('O rastreador do rosto não conseguiu ler a câmera neste navegador. O boneco volta a seguir o dedo ou o mouse.'); };
    if (!naPlaca) { desistir(); return; }
    naPlaca = false;
    status('A placa de vídeo não deu conta: passando o rastreador para o processador…');
    subirRastreador('CPU').then((r) => { est.rastreador = r; if (est.stream) status(PRONTO); }, desistir);
  }

  function mostrarCamera(ligada) {
    $('camera-selo').hidden = !ligada;
    $('btn-camera').textContent = ligada ? 'Desligar a câmera' : 'Ligar a câmera';
    $('btn-centralizar').disabled = !ligada;
    $('btn-video').disabled = !ligada;
    if (!ligada) $('btn-virar').hidden = true;
    if (!ligada) { video.hidden = true; $('btn-video').setAttribute('aria-pressed', 'false'); }
  }

  function desligar(motivo) {
    if (est.stream) for (const t of est.stream.getTracks()) t.stop();
    est.stream = null;
    video.srcObject = null;
    est.alvo = N.poseNeutra();
    est.modoPonteiro = true;
    mostrarCamera(false);
    if (motivo) status(motivo);
  }

  async function ligar() {
    if (est.ligando) return;
    est.ligando = true;
    $('btn-camera').disabled = true;
    try {
      status('Carregando o rastreador do rosto…');
      let semWebgl = false;
      const r = await carregarRastreador().catch((e) => { semWebgl = Boolean(e) && e.message === SEM_WEBGL; return null; });
      if (semWebgl) { status(SEM_WEBGL); return; }
      if (!r) {
        const web = window.GeminiSite && window.GeminiSite.modo === 'web';
        $('instalar').hidden = web;
        status(web ? 'Não consegui carregar o rastreador do rosto deste site agora. O boneco segue o dedo ou o mouse por enquanto.'
          : 'O rastreador do rosto não está neste aparelho. O boneco segue o dedo ou o mouse por enquanto.');
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { status('Este navegador não deixa usar a câmera.'); return; }
      status('Pedindo a câmera…');
      let stream;
      try {
        stream = await abrirCamera({ facingMode: 'user' });
      } catch (e) {
        const nome = e && e.name;
        status(nome === 'NotAllowedError' ? 'Você não liberou a câmera. Para liberar, toque no cadeado da barra de endereço.'
          : nome === 'NotFoundError' ? 'Não achei câmera neste aparelho.' : 'Não consegui abrir a câmera (outro app pode estar usando).');
        return;
      }
      est.stream = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});
      est.modoPonteiro = false;
      est.alvo = { ...N.poseNeutra(), visto: false }; // o que o dedo ou o piscar deixou não é o rosto da pessoa
      $('instalar').hidden = true;
      mostrarCamera(true);
      status(PRONTO);
      if (await window.GeminiSite.daParaVirar(stream) && est.stream === stream) $('btn-virar').hidden = false;
    } finally {
      est.ligando = false;
      $('btn-camera').disabled = false;
    }
  }
  const abrirCamera = (qual) => navigator.mediaDevices.getUserMedia({ video: { ...qual, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  /** v0.115.0: a outra câmera, com o rastreador e o boneco como estão. */
  async function virar() {
    if (!est.stream || est.ligando) return;
    est.ligando = true;
    for (const id of ['btn-camera', 'btn-virar']) $(id).disabled = true;
    const comFoco = document.activeElement === $('btn-virar');
    try {
      const { stream, virou } = await window.GeminiSite.virarCamera({ stream: est.stream, abrir: abrirCamera });
      if (!stream) { desligar('Não deu para usar a câmera.'); return; }
      est.stream = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});
      est.neutro = { ...N.NEUTRO }; // o "de frente" que a pessoa marcou era o da outra câmera
      status(virou ? PRONTO : 'Não achei outra câmera que abrisse: continua a mesma.');
    } finally {
      est.ligando = false;
      for (const id of ['btn-camera', 'btn-virar']) $(id).disabled = false;
      if (comFoco) $('btn-virar').focus();
    }
  }

  function rastrear(agora) {
    if (!est.stream || !est.rastreador || video.readyState < 2 || video.currentTime === est.ultimoQuadro) return;
    est.ultimoQuadro = video.currentTime;
    let r;
    try { r = est.rastreador.detectForVideo(video, agora); falhas = 0; } catch { falhouOQuadro(); return; }
    const pontos = r && r.faceLandmarks && r.faceLandmarks[0];
    est.ultimosPontos = pontos || null;
    const exp = r && r.faceBlendshapes && r.faceBlendshapes[0] && r.faceBlendshapes[0].categories;
    est.alvo = pontos ? N.poseDoRosto(pontos, { espelho: est.espelho, neutro: est.neutro, sorriso: N.sorrisoDasExpressoes(exp) }) : { ...N.poseNeutra(), visto: false };
  }

  function quadro(agora) {
    est.tempo = agora;
    rastrear(agora);
    est.pose = N.suavizar(est.pose, est.alvo, 0.45);
    desenhar();
    requestAnimationFrame(quadro);
  }

  // sem câmera: o boneco olha para o dedo ou o mouse (e pisca sozinho de vez em quando)
  tela.addEventListener('pointermove', (e) => {
    if (!est.modoPonteiro) return;
    const r = tela.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
    est.alvo = { ...N.poseNeutra(), yaw: nx * 0.9, pitch: ny * 0.6, roll: nx * 0.15, x: nx * 0.3, y: ny * 0.2, visto: true };
  });
  tela.addEventListener('pointerleave', () => { if (est.modoPonteiro) est.alvo = N.poseNeutra(); });
  setInterval(() => {
    if (!est.modoPonteiro) return;
    const antes = est.alvo;
    est.alvo = { ...antes, olhoEsq: 0, olhoDir: 0, visto: true };
    setTimeout(() => { if (est.modoPonteiro) est.alvo = { ...est.alvo, olhoEsq: 1, olhoDir: 1 }; }, 140);
  }, 3800);

  // ---------------------------------------------------------------------------
  // Os botões e a galeria
  // ---------------------------------------------------------------------------
  function desenharGaleria() {
    const g = $('galeria');
    g.replaceChildren(...N.AVATARES.map((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.avatar = a.id;
      b.setAttribute('aria-pressed', String(est.avatar.id === a.id));
      const bola = document.createElement('span');
      bola.className = 'bolinha';
      bola.style.background = a.cor;
      bola.style.borderColor = a.cor2;
      const nome = document.createElement('span');
      nome.textContent = a.nome;
      b.append(bola, nome);
      b.addEventListener('click', () => { est.avatar = N.validarAvatar(a); guardar(); desenharGaleria(); $('entendido').textContent = ''; });
      return b;
    }));
  }
  $('form-criar').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = N.avatarDaDescricao($('descricao').value);
    est.avatar = r.avatar;
    guardar();
    desenharGaleria();
    $('entendido').textContent = r.achouAlgo ? `Montei: ${r.entendido.join(', ')}.` : 'Não reconheci nada na descrição; montei um boneco padrão. Tente um bicho, uma cor e um acessório (óculos, chapéu, coroa, fone, laço).';
  });
  $('btn-camera').addEventListener('click', () => { if (est.stream) desligar('Câmera desligada.'); else ligar(); });
  $('btn-centralizar').addEventListener('click', () => {
    if (!est.ultimosPontos) { status('Não estou vendo o seu rosto agora.'); return; }
    est.neutro = N.calibrar(est.ultimosPontos);
    status('Centralizado: esse é o seu "de frente".');
  });
  const mostrarEspelho = () => $('btn-espelho').setAttribute('aria-pressed', String(est.espelho));
  $('btn-espelho').addEventListener('click', () => { est.espelho = !est.espelho; mostrarEspelho(); guardar(); });
  const mostrarFundo = () => { $('btn-fundo').textContent = est.fundo === 'verde' ? 'Fundo: verde' : 'Fundo: escuro'; tela.classList.toggle('verde', est.fundo === 'verde'); };
  $('btn-fundo').addEventListener('click', () => { est.fundo = est.fundo === 'verde' ? 'escuro' : 'verde'; mostrarFundo(); guardar(); });
  $('btn-virar').addEventListener('click', virar);
  $('btn-video').addEventListener('click', () => {
    video.hidden = !video.hidden;
    $('btn-video').setAttribute('aria-pressed', String(!video.hidden));
  });
  // a câmera desliga quando a página sai da tela (outra aba, o app em segundo plano): nada fica filmando escondido
  document.addEventListener('visibilitychange', () => { if (document.hidden && est.stream) desligar('A câmera desligou porque a página saiu da tela. Toque em "Ligar a câmera" para voltar.'); });
  window.addEventListener('pagehide', () => desligar());

  mostrarEspelho();
  mostrarFundo();
  desenharGaleria();
  requestAnimationFrame(quadro);
  window.__vtuber = { est, desenhar };
})();
