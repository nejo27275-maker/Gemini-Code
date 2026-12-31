/* modo voz do gemini-code (v0.48.0) — a esfera, a voz do navegador e a conversa com o agente local.
 * Tudo que vem do servidor/modelo entra na página como texto (textContent): nada vira HTML. A chave, a API, os eventos e
 * o Markdown das respostas vêm de comum.js (v0.49.0, o mesmo da versão chat). */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const token = G.lerToken();
  G.registrarApp(); // v0.59.0: o site como app instalável
  const api = G.criarApi(token);

  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const elEstado = $('estado');
  const elOuvido = $('ouvido');
  const elPainel = $('painel');
  const elResposta = $('resposta');
  const elAlerta = $('alerta');
  const elPergunta = $('pergunta');
  const elPerguntaTexto = $('pergunta-texto');
  const elTexto = $('texto');
  elTexto.addEventListener('input', () => G.esquentar());
  const elLista = $('historico-lista');
  const elMidias = $('midias'); // v0.51.0: o que o agente criar (foto editada, vídeo) aparece embaixo da resposta
  const urls = new Set();
  const reduzido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ROTULOS = {
    ocioso: 'Toque no microfone para falar',
    ouvindo: 'Ouvindo…',
    pensando: 'Pensando…',
    falando: 'Falando…',
    alerta: 'Preciso da sua permissão',
    erro: 'Algo deu errado',
  };
  let estadoAtual = 'ocioso';
  function estado(novo, rotulo) {
    estadoAtual = novo;
    app.dataset.estado = novo;
    elEstado.textContent = rotulo || ROTULOS[novo] || '';
    orbe.mudarEstado(novo);
  }

  // ---------------------------------------------------------------------------
  // A esfera: núcleo, anéis, arcos que giram e o círculo de "risquinhos" que reage ao som
  // ---------------------------------------------------------------------------
  const orbe = (() => {
    const canvas = $('orbe');
    const tela = canvas.getContext('2d');
    let ctx = tela; // onde a esfera é desenhada: a tela, ou a vista do holograma
    // v0.56.0: modo holograma — a esfera numa vista só, copiada quatro vezes em volta do centro (ver src/holograma.js)
    let holo = false;
    const vista = document.createElement('canvas');
    const ctxVista = vista.getContext('2d');
    const N = 120;
    const niveis = new Float32Array(N);
    const alvos = new Float32Array(N);
    const CORES = { ocioso: 212, ouvindo: 204, pensando: 226, falando: 214, alerta: 38, erro: 352 };
    let w = 0;
    let h = 0;
    let dpr = 1;
    let matiz = CORES.ocioso;
    let matizAlvo = matiz;
    let estadoOrbe = 'ocioso';
    let energia = 0;
    let pulso = 0; // batidas vindas da voz (palavras faladas, trechos reconhecidos)
    let analisador = null;
    let bins = null;
    let t = 0;
    let ultimo = performance.now();
    const particulas = Array.from({ length: reduzido ? 0 : 48 }, () => ({
      raio: 1.25 + Math.random() * 0.95, ang: Math.random() * Math.PI * 2, vel: (0.08 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1),
      tam: 0.6 + Math.random() * 1.6, fase: Math.random() * Math.PI * 2,
    }));

    function redimensionar() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      tela.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', redimensionar);

    const cor = (l, a, desloc = 0) => `hsla(${matiz + desloc}, 100%, ${l}%, ${a})`;

    function atualizar(dt) {
      t += dt * (reduzido ? 0.25 : 1);
      matiz += (matizAlvo - matiz) * Math.min(1, dt * 3);
      pulso = Math.max(0, pulso - dt * 1.8);
      if (analisador && estadoOrbe === 'ouvindo') {
        analisador.getByteFrequencyData(bins);
        const util = Math.floor(bins.length * 0.55); // a voz mora nas frequências de baixo
        for (let i = 0; i < N; i++) {
          const espelho = i < N / 2 ? i : N - 1 - i; // simétrico: os dois lados da esfera iguais
          const k = Math.floor(Math.pow(espelho / (N / 2), 1.6) * util);
          alvos[i] = Math.min(1, (bins[k] / 255) * 1.25);
        }
      } else {
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2;
          let v;
          if (estadoOrbe === 'ouvindo') v = 0.1 + pulso * (0.35 + 0.35 * Math.abs(Math.sin(t * 9 + i * 0.7)));
          else if (estadoOrbe === 'falando') v = 0.14 + (0.3 + pulso * 0.45) * Math.abs(Math.sin(t * 7.5 + i * 0.42)) * (0.6 + 0.4 * Math.sin(t * 3.1 + i * 0.13));
          else if (estadoOrbe === 'pensando') v = 0.08 + 0.72 * Math.pow(Math.max(0, Math.cos(a - t * 3.2)), 6) + 0.35 * Math.pow(Math.max(0, Math.cos(a + t * 2.1 + 2)), 10);
          else if (estadoOrbe === 'alerta') v = 0.2 + 0.25 * (0.5 + 0.5 * Math.sin(t * 5));
          else if (estadoOrbe === 'erro') v = 0.1;
          else v = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 0.25));
          alvos[i] = v;
        }
      }
      let soma = 0;
      const suav = Math.min(1, dt * 14);
      for (let i = 0; i < N; i++) { niveis[i] += (alvos[i] - niveis[i]) * suav; soma += niveis[i]; }
      energia += (soma / N - energia) * Math.min(1, dt * 8);
    }

    function arco(cx, cy, r, ini, fim, largura, estilo) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, ini, fim);
      ctx.lineWidth = largura;
      ctx.strokeStyle = estilo;
      ctx.stroke();
    }

    function desenhar() {
      if (holo) { desenharHolograma(); return; }
      ctx = tela;
      ctx.clearRect(0, 0, w, h);
      // a esfera inteira (até a moldura de fora) cabe acima do texto de status, em pé ou deitado
      pintar(w / 2, h * 0.44, Math.max(42, Math.min(w * 0.205, h * 0.155)), true);
    }

    /** As quatro vistas (G.VISTAS_HOLOGRAMA, comum.js): norte, sul, oeste e leste numa grade 3x3 com o centro vazio. */
    function desenharHolograma() {
      // em pixels do aparelho e com números inteiros: as quatro vistas são cópias exatas da mesma esfera, sem borrar
      const W = canvas.width;
      const H = canvas.height;
      const T = Math.floor(Math.min(W, H) / 3);
      if (T < 2) return;
      if (vista.width !== T) { vista.width = T; vista.height = T; }
      const t = T / dpr; // o lado da vista em pixels de CSS, a medida do desenho da esfera
      ctx = ctxVista;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, t, t);
      pintar(t / 2, t / 2, t / 3.9, false); // sem a moldura de fora: a esfera ocupa a vista
      ctx = tela;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      const X0 = Math.floor((W - T * 3) / 2);
      const Y0 = Math.floor((H - T * 3) / 2);
      for (const casa of G.VISTAS_HOLOGRAMA) {
        ctx.setTransform(1, 0, 0, 1, X0 + casa.col * T, Y0 + casa.lin * T);
        ctx.transform(...casa.m(T));
        ctx.drawImage(vista, 0, 0);
      }
      ctx.restore();
    }

    /** A esfera com o centro em (cx, cy) e raio R. `completa`: com a moldura de fora e o rótulo (fora do holograma). */
    function pintar(cx, cy, R, completa) {
      const e = energia;
      const giro = t * (estadoOrbe === 'pensando' ? 0.9 : 0.18);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // halo (no holograma ele acaba na borda da vista, senão a borda apareceria como um quadrado)
      const rHalo = completa ? R * 3.3 : R * 1.95;
      const halo = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, rHalo);
      halo.addColorStop(0, cor(60, 0.22 + e * 0.35));
      halo.addColorStop(0.45, cor(50, 0.06 + e * 0.08));
      halo.addColorStop(1, cor(40, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, rHalo, 0, Math.PI * 2);
      ctx.fill();

      // moldura de fora: risquinhos finos, um mais longo a cada 15
      ctx.lineCap = 'round';
      const rMold = R * 2.15;
      if (completa) {
        for (let i = 0; i < 180; i++) {
          const a = (i / 180) * Math.PI * 2 - giro * 0.25;
          const maior = i % 15 === 0;
          const l = maior ? R * 0.11 : R * 0.04;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * rMold, cy + Math.sin(a) * rMold);
          ctx.lineTo(cx + Math.cos(a) * (rMold + l), cy + Math.sin(a) * (rMold + l));
          ctx.lineWidth = maior ? 1.6 : 1;
          ctx.strokeStyle = cor(70, maior ? 0.55 : 0.22);
          ctx.stroke();
        }
        arco(cx, cy, rMold - R * 0.05, 0, Math.PI * 2, 1, cor(60, 0.12));
      }

      // arcos segmentados que giram (no "pensando", rápido)
      const rArco = R * 1.82;
      const seg = [[0, 0.9], [1.25, 1.7], [2.2, 3.5], [3.9, 4.2], [4.6, 5.8]];
      for (const [a0, a1] of seg) arco(cx, cy, rArco, a0 + giro, a1 + giro, 3, cor(62, 0.5 + e * 0.4));
      for (const [a0, a1] of seg) arco(cx, cy, rArco + R * 0.1, a0 - giro * 1.6 + 0.4, a0 - giro * 1.6 + 0.4 + (a1 - a0) * 0.45, 1.4, cor(75, 0.4));
      // varredura de radar
      const varre = t * 1.4;
      const gv = ctx.createConicGradient ? ctx.createConicGradient(varre, cx, cy) : null;
      if (gv) {
        gv.addColorStop(0, cor(70, 0.16 + e * 0.2));
        gv.addColorStop(0.08, cor(70, 0));
        gv.addColorStop(1, cor(70, 0));
        ctx.fillStyle = gv;
        ctx.beginPath();
        ctx.arc(cx, cy, rArco - R * 0.06, 0, Math.PI * 2);
        ctx.arc(cx, cy, R * 1.3, 0, Math.PI * 2, true);
        ctx.fill();
      }

      // o círculo de RISQUINHOS que reage à voz
      const rRisco = R * 1.3;
      for (let i = 0; i < N; i++) {
        const v = niveis[i];
        const a = (i / N) * Math.PI * 2 - Math.PI / 2 + giro * 0.35;
        const l = R * (0.05 + v * 0.62);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rRisco, cy + Math.sin(a) * rRisco);
        ctx.lineTo(cx + Math.cos(a) * (rRisco + l), cy + Math.sin(a) * (rRisco + l));
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = cor(55 + v * 35, 0.3 + v * 0.7);
        ctx.stroke();
      }
      // anel interno e o tracejado que gira ao contrário
      arco(cx, cy, R * 1.17, 0, Math.PI * 2, 1.4, cor(65, 0.45));
      ctx.setLineDash([2, 7]);
      arco(cx, cy, R * 1.23, -giro * 0.7, -giro * 0.7 + Math.PI * 2, 2, cor(70, 0.5));
      ctx.setLineDash([]);

      // núcleo: a esfera
      const rc = R * (0.9 + e * 0.16 + pulso * 0.04);
      const nucleo = ctx.createRadialGradient(cx - rc * 0.25, cy - rc * 0.3, rc * 0.05, cx, cy, rc);
      nucleo.addColorStop(0, 'rgba(255,255,255,0.95)');
      nucleo.addColorStop(0.22, cor(80, 0.9));
      nucleo.addColorStop(0.62, cor(48, 0.55));
      nucleo.addColorStop(1, cor(32, 0));
      ctx.fillStyle = nucleo;
      ctx.beginPath();
      ctx.arc(cx, cy, rc, 0, Math.PI * 2);
      ctx.fill();
      // "latitudes" girando: dá volume à esfera
      ctx.save();
      ctx.translate(cx, cy);
      for (let k = 0; k < 3; k++) {
        ctx.rotate(giro * 0.5 + k * (Math.PI / 3));
        ctx.beginPath();
        ctx.ellipse(0, 0, rc * 0.82, rc * (0.22 + 0.12 * Math.sin(t * 0.7 + k)), 0, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = cor(85, 0.18 + e * 0.25);
        ctx.stroke();
      }
      ctx.restore();
      // reator: três arcos dentro do núcleo
      for (let k = 0; k < 3; k++) {
        const a0 = -giro * 2.2 + (k * Math.PI * 2) / 3;
        arco(cx, cy, rc * 0.5, a0, a0 + 1.4, 2.5, cor(90, 0.55 + e * 0.35));
      }

      // partículas em órbita
      for (const p of particulas) {
        p.ang += p.vel * 0.016 * (estadoOrbe === 'pensando' ? 3 : 1);
        const rr = R * p.raio * (1 + 0.04 * Math.sin(t * 2 + p.fase));
        const x = cx + Math.cos(p.ang) * rr;
        const y = cy + Math.sin(p.ang) * rr;
        ctx.beginPath();
        ctx.arc(x, y, p.tam, 0, Math.PI * 2);
        ctx.fillStyle = cor(78, 0.35 + 0.35 * Math.sin(t * 3 + p.fase) ** 2);
        ctx.fill();
      }
      ctx.restore();

      if (!completa) return;
      // rótulos de painel, discretos
      ctx.fillStyle = cor(80, 0.55);
      ctx.font = `${Math.max(9, Math.round(R * 0.085))}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(`NÍVEL ${String(Math.round(Math.min(1, e * 1.6) * 100)).padStart(3, '0')}`, cx, cy - rMold - R * 0.22);
    }

    function quadro(agora) {
      const dt = Math.min(0.05, (agora - ultimo) / 1000);
      ultimo = agora;
      const r = canvas.getBoundingClientRect();
      if (w !== r.width || h !== r.height) redimensionar();
      atualizar(dt);
      desenhar();
      requestAnimationFrame(quadro);
    }

    redimensionar();
    requestAnimationFrame(quadro);
    return {
      mudarEstado(novo) { estadoOrbe = novo; matizAlvo = CORES[novo] != null ? CORES[novo] : CORES.ocioso; },
      bater(forca = 1) { pulso = Math.min(1, Math.max(pulso, forca)); },
      ligarAnalisador(a) { analisador = a; bins = a ? new Uint8Array(a.frequencyBinCount) : null; },
      holograma(ligado) { holo = Boolean(ligado); redimensionar(); },
    };
  })();

  // ---------------------------------------------------------------------------
  // Microfone para os risquinhos (no PC; no celular o reconhecimento de voz já usa o microfone)
  // ---------------------------------------------------------------------------
  const ehCelular = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  let audio = null;
  async function ligarMicrofone() {
    if (ehCelular || audio || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const contexto = new Ctx();
      const analisador = contexto.createAnalyser();
      analisador.fftSize = 512;
      analisador.smoothingTimeConstant = 0.72;
      contexto.createMediaStreamSource(stream).connect(analisador);
      audio = { stream, contexto };
      orbe.ligarAnalisador(analisador);
    } catch { /* sem permissão: os risquinhos seguem o reconhecimento */ }
  }
  function desligarMicrofone() {
    if (!audio) return;
    audio.stream.getTracks().forEach((tr) => tr.stop());
    audio.contexto.close().catch(() => {});
    audio = null;
    orbe.ligarAnalisador(null);
  }

  // ---------------------------------------------------------------------------
  // Voz: ouvir (reconhecimento do navegador) e falar (síntese do navegador)
  // ---------------------------------------------------------------------------
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let continuo = false;
  let falarRespostas = true;
  let ocupado = false;

  // v0.53.1: cada erro com o seu caminho (o "service-not-allowed" não é o microfone: permitir não resolvia).
  // v0.53.2: com o motivo exato do navegador junto.
  function mostrarErroDeVoz(codigo, detalhe = '') {
    const m = G.mensagemDeErroDeVoz(codigo);
    if (!m || !m.grave) return; // "não ouvi nada" no modo contínuo só volta a ouvir
    if (codigo !== 'network') { continuo = false; marcar('btn-continuo', false); }
    estado('erro', m.titulo);
    mostrarResposta(`${m.texto}${detalhe ? ` (detalhe: ${detalhe})` : ''}`);
  }

  // v0.53.2: quando o navegador não deixa, a esfera ouve pelo Termux:API (o servidor diz se tem: ouvirNoAparelho). Ele
  // é outro app, com a sua própria permissão do microfone; daqui em diante, nesta aba, o microfone é o dele. v0.107.0: no
  // computador, quem ouve é o próprio gemini-code.
  let ouvinte = null;
  let avisouDaVoz = false; // para onde vai o que a pessoa fala: dito uma vez
  let usarAparelho = G.micPeloAparelho();
  let preparando = false;

  function recusou(codigo, detalhe) {
    if (ouvinte && G.navegadorRecusou(codigo)) {
      const primeiraVez = !usarAparelho;
      usarAparelho = G.micPeloAparelho(true);
      ouvirPeloAparelho(primeiraVez);
      return;
    }
    mostrarErroDeVoz(codigo, detalhe);
  }

  async function ouvirPeloAparelho(primeiraVez = false) {
    if (ocupado || !ouvinte || ouvinte.ouvindo) return;
    pararFala();
    const { textos } = ouvinte;
    const podeFalar = () => { if (estadoAtual === 'ouvindo') estado('ouvindo', `${primeiraVez ? 'O navegador não deixou. ' : ''}${textos.ouvindo}`); };
    estado('ouvindo', textos.abrindo);
    if (!textos.abrindo) podeFalar();
    elOuvido.textContent = avisouDaVoz ? '' : textos.aviso;
    avisouDaVoz = true;
    const r = await ouvinte.ouvir({ aoAbrir: podeFalar, aoEntender: () => { if (estadoAtual === 'ouvindo') estado('ouvindo', 'Entendendo…'); } });
    if (estadoAtual !== 'ouvindo') return; // parou (Esc, o botão) enquanto ouvia
    if (r.erro) {
      // o Termux:API pediu a permissão dele: na próxima, é só falar; outro erro: na próxima, tenta o navegador de novo
      if (r.motivo !== 'permissao') usarAparelho = G.micPeloAparelho(false);
      continuo = false;
      marcar('btn-continuo', false);
      estado('erro', textos.falhou);
      mostrarResposta(r.erro);
      return;
    }
    if (r.texto) { elOuvido.textContent = r.texto; enviar(r.texto); return; }
    estado('ocioso');
    if (continuo && !r.cancelado) setTimeout(() => { if (continuo && !ocupado && estadoAtual === 'ocioso') ouvir(); }, 400);
  }

  async function ouvir() {
    if (ocupado || preparando || rec) return;
    if (ouvinte && (usarAparelho || !Reconhecimento)) { ouvirPeloAparelho(); return; }
    if (!Reconhecimento) {
      estado('erro', 'Este navegador não ouve voz');
      mostrarResposta('O reconhecimento de voz precisa do Chrome (no PC ou no Android) ou do Edge. Você pode digitar aqui embaixo.');
      return;
    }
    // v0.53.2: primeiro o pedido padrão do microfone (no Chrome do Android é ele que pergunta e diz por que recusou)
    preparando = true;
    let pedido;
    try { pedido = await G.pedirMicrofone(); } finally { preparando = false; }
    if (!pedido.ok) { recusou(pedido.codigo, pedido.detalhe); return; }
    if (ocupado || rec) return;
    pararFala();
    let final = '';
    let recusa = null;
    rec = new Reconhecimento();
    rec.lang = 'pt-BR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => { estado('ouvindo'); elOuvido.textContent = ''; ligarMicrofone(); };
    rec.onsoundstart = () => orbe.bater(0.6);
    rec.onresult = (ev) => {
      let parcial = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const tr = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final += tr; else parcial += tr;
      }
      elOuvido.textContent = (final + parcial).trim();
      orbe.bater(0.9);
    };
    rec.onerror = (ev) => {
      // o site já tem o microfone e mesmo assim "not-allowed": quem recusou foi o reconhecedor do Android (o app Google)
      if (ev.error === 'not-allowed' && pedido.conferido) recusa = 'reconhecedor-recusou';
      else if (G.navegadorRecusou(ev.error)) recusa = ev.error;
      else mostrarErroDeVoz(ev.error);
    };
    rec.onend = () => {
      rec = null;
      desligarMicrofone();
      if (recusa) { recusou(recusa); return; }
      const texto = final.trim();
      if (texto) enviar(texto);
      else if (estadoAtual === 'ouvindo') {
        estado('ocioso');
        if (continuo) setTimeout(() => { if (continuo && !ocupado && estadoAtual === 'ocioso') ouvir(); }, 400);
      }
    };
    try { rec.start(); } catch { rec = null; }
  }

  function pararDeOuvir() {
    if (rec) { try { rec.abort(); } catch { /* já parou */ } rec = null; }
    if (ouvinte) ouvinte.cancelar(); // v0.53.2: pelo aparelho também
    desligarMicrofone();
  }

  // a voz, o texto para a fala e os pedaços: os mesmos do chat (comum.js, v0.53.0). v0.107.0: a resposta é dita enquanto
  // chega, frase a frase (`fala`): a voz começa na primeira frase pronta, sem esperar a resposta inteira
  const { paraFala } = G;
  let fala = null;
  const daEsfera = {
    aoPedaco: (u) => { u.addEventListener('start', () => orbe.bater(0.8)); u.addEventListener('boundary', () => orbe.bater(1)); },
    aoTerminar: () => { fala = null; depoisDeFalar(); },
  };
  function comecarFala() {
    if (!falarRespostas) return null;
    return G.falarAoVivo({
      ...daEsfera,
      aoComecar: () => { if (!parando && !perguntaAtual && !segredoAtual) estado('falando'); },
      aoEsperar: () => { if (estadoAtual === 'falando') estado('pensando'); },
    });
  }
  function falar(texto) {
    if (!falarRespostas || !paraFala(texto) || !G.podeFalar()) { depoisDeFalar(); return; }
    estado('falando');
    G.falar(texto, daEsfera);
  }
  /** Cala o que está sendo dito. Com a resposta ainda chegando, o que vier depois volta a ser falado; `deVez`: não volta. */
  function pararFala(deVez = false) {
    if (fala && deVez) { fala.parar(); fala = null; } else if (fala) fala.calar();
    G.pararFala();
  }
  function depoisDeFalar() {
    if (estadoAtual === 'falando' || estadoAtual === 'pensando') estado('ocioso');
    if (continuo && !ocupado) setTimeout(() => { if (continuo && !ocupado && estadoAtual === 'ocioso') ouvir(); }, 450);
  }

  // ---------------------------------------------------------------------------
  // Conversa com o agente (o servidor manda os eventos linha a linha: G.eventos)
  // ---------------------------------------------------------------------------
  // v0.49.0: listas, código e negrito formatados (o Markdown monta tudo como texto). v0.107.0: enquanto a resposta chega
  // (`chegando`), só o fim dela é desenhado de novo, no ritmo da tela
  let desenhista = null;
  let quadroDaResposta = 0;
  function mostrarResposta(texto, chegando = false) {
    elPainel.hidden = !texto && elAlerta.hidden && elMidias.hidden; // sem nada para mostrar, sem a faixa vazia
    cancelAnimationFrame(quadroDaResposta);
    const desenhar = () => {
      if (!desenhista) { elResposta.replaceChildren(); desenhista = G.criarDesenhista(elResposta, document); }
      if (chegando) desenhista.atualizar(texto); else { desenhista.terminar(texto); desenhista = null; }
      elPainel.scrollTop = elPainel.scrollHeight;
    };
    if (chegando) quadroDaResposta = requestAnimationFrame(desenhar); else desenhar();
  }

  function registrar(quem, texto) {
    const li = document.createElement('li');
    li.className = quem;
    const r = document.createElement('span');
    r.className = 'rotulo';
    r.textContent = quem === 'voce' ? 'Você' : 'Agente';
    li.append(r, document.createTextNode(texto));
    elLista.append(li);
    li.scrollIntoView({ block: 'end' });
  }

  // enquanto o agente trabalha, o botão do microfone é o "Parar"
  function marcarOcupado(sim) {
    ocupado = sim;
    if (sim) app.dataset.ocupado = 'true'; else delete app.dataset.ocupado;
    const b = $('btn-mic');
    b.setAttribute('aria-label', sim ? 'Parar (Esc)' : 'Falar (espaço)');
    b.title = sim ? 'Parar o agente (Esc)' : 'Falar (tecla espaço) · Esc para parar';
  }

  // Parar de verdade: o servidor para o agente no próximo ponto seguro (não chama o modelo de novo, não roda a
  // próxima ferramenta) e conta a pergunta aberta como "não". A conversa termina pelo caminho normal ("fim").
  let parando = false;
  async function parar() {
    if (!ocupado || parando) return;
    parando = true;
    continuo = false;
    marcar('btn-continuo', false);
    fecharPergunta();
    fecharSegredo();
    pararFala(true);
    estado('pensando', 'Parando…');
    try { await api('/api/parar', {}); } catch { /* sem conexão: a conversa termina do mesmo jeito */ }
  }

  async function enviar(texto) {
    texto = String(texto || '').trim();
    if (!texto || ocupado) return;
    if (!token) {
      estado('erro', 'Falta a chave da página');
      mostrarResposta('Abra o endereço completo que o terminal mostrou (com #t=...). A chave muda a cada vez que o modo site é aberto.');
      return;
    }
    marcarOcupado(true);
    // o histórico entra primeiro: se a mensagem fosse antes, ela voltaria junto com o histórico e apareceria duas vezes
    await pronto;
    pararDeOuvir();
    pararFala(true);
    elOuvido.textContent = texto;
    elAlerta.hidden = true;
    registrar('voce', texto);
    elMidias.replaceChildren();
    elMidias.hidden = true;
    for (const u of urls) URL.revokeObjectURL(u);
    urls.clear();
    mostrarResposta('');
    estado('pensando');
    let resposta = '';
    let parcial = '';
    let interrompida = false;
    let recebida = false; // o servidor aceitou a mensagem (antes disso, um erro devolve o texto para a caixa)
    let deuErro = false;
    fala = comecarFala();
    try {
      const res = await api('/api/conversa', { texto, ...(fala ? { voz: true } : {}), ...(ateTerminar ? { ateTerminar: true } : {}), ...(window.BichinhoNucleo ? { figurinhas: true } : {}) });
      if (!res.ok) {
        const erro = await res.json().catch(() => ({}));
        // v0.74.0: a conversa foi encerrada (a IA foi ofendida): o aviso, e o botão "Nova conversa" continua ali
        if (erro.encerrada) { avisarEncerrada(); throw Object.assign(new Error(erro.erro), { encerrada: true }); }
        throw new Error(erro.erro || `HTTP ${res.status}`);
      }
      recebida = true;
      for await (const ev of G.eventos(res)) {
        if (ev.tipo === 'parcial') { parcial += ev.texto; mostrarResposta(parcial, true); if (fala) fala.empurrar(ev.texto); }
        else if (ev.tipo === 'ferramenta') { if (fala) fala.soltar(); if (!parando) estado('pensando', `Usando: ${window.DesenhosNucleo.daFerramenta(ev.nome).nome}`); }
        else if (ev.tipo === 'alerta') { elAlerta.textContent = ev.texto; elAlerta.hidden = false; elPainel.hidden = false; }
        else if (ev.tipo === 'pergunta') { if (!parando) await perguntar(ev); }
        else if (ev.tipo === 'pergunta-expirou') fecharPergunta();
        else if (ev.tipo === 'segredo-pedido') { if (!parando) pedirSegredoAqui(ev); } // v0.76.0
        else if (ev.tipo === 'segredo-expirou') fecharSegredo();
        else if (ev.tipo === 'continuando') { if (!parando) estado('pensando', `Continuando sozinho (${ev.n})…`); }
        else if (ev.tipo === 'midia') {
          elMidias.append(G.cartaoMidia(api, ev, { urls }));
          elMidias.hidden = false;
          elPainel.hidden = false;
        }
        else if (ev.tipo === 'abrir') {
          // v0.55.0: o botão para abrir o WhatsApp, o discador...
          const cartao = G.cartaoAbrir(ev);
          if (cartao) { elMidias.append(cartao); elMidias.hidden = false; elPainel.hidden = false; }
        }
        else if (ev.tipo === 'fontes') { // v0.112.0: as da busca na internet também aparecem aqui (só o chat mostrava)
          const caixa = G.caixaDeFontes(ev);
          if (caixa) { elMidias.append(caixa); elMidias.hidden = false; elPainel.hidden = false; }
        }
        else if (ev.tipo === 'resposta') {
          resposta = ev.texto;
          interrompida = Boolean(ev.interrompido);
          if (ev.encerrada) avisarEncerrada();
          if (!interrompida) mostrarResposta(resposta);
          const selo = G.seloDoFim(ev.fim);
          if (selo && !interrompida) { const p = document.createElement('p'); p.className = 'selo'; p.textContent = selo; elResposta.append(p); }
        }
        else if (ev.tipo === 'erro') { resposta = ev.texto; deuErro = true; mostrarResposta(resposta); if (ev.chave) pedirChave('O Gemini recusou a chave (ou ela falta): cole a sua'); }
      }
    } catch (e) {
      resposta = e && e.encerrada ? e.message : `Não consegui falar com o agente: ${e.message}`;
      mostrarResposta(resposta);
      pararFala(true);
      estado('erro');
      if (!recebida && !elTexto.value) elTexto.value = texto; // a mensagem não chegou: o que foi escrito não se perde
    } finally {
      // quem pediu para parar não quer ouvir a resposta, mesmo que ela tenha chegado junto com o "Parar"
      if (parando) interrompida = true;
      parando = false;
      marcarOcupado(false);
      fecharPergunta();
      fecharSegredo();
    }
    if (resposta) registrar('agente', resposta);
    if (interrompida && estadoAtual !== 'erro') {
      if (!parcial && /^\(interrompido/.test(resposta)) mostrarResposta('');
      pararFala(true);
      estado('ocioso', 'Parado');
      return;
    }
    if (estadoAtual !== 'erro' && fala) {
      const f = fala;
      if (deuErro && parcial) { f.soltar(); f.dizer(resposta); }
      f.fim(resposta);
      if (fala === f) estado('falando'); // ainda falta dizer o fim da resposta
    } else if (estadoAtual !== 'erro') falar(resposta);
    else if (continuo) { continuo = false; marcar('btn-continuo', false); }
  }

  // confirmação de uma ferramenta: aparece aqui; sem resposta em 2 min, o servidor conta como "não"
  let perguntaAtual = null;
  function perguntar(ev) {
    return new Promise((resolve) => {
      pararDeOuvir();
      pararFala();
      perguntaAtual = { id: ev.id, resolve };
      const pergunta = G.lerPergunta(ev.texto);
      elPerguntaTexto.textContent = pergunta.texto;
      elPerguntaTexto.classList.toggle('prosa', ev.prosa === true); // uma frase; um comando fica na letra de máquina
      $('btn-sempre').hidden = !pergunta.sempre;
      $('form-outra').hidden = !pergunta.campo;
      elPergunta.hidden = false;
      estado('alerta');
      $('btn-sim').focus();
      resolve(); // os eventos seguem chegando; a resposta vai por /api/confirmar
    });
  }
  async function responder(resposta) {
    if (!perguntaAtual) return;
    const { id } = perguntaAtual;
    fecharPergunta();
    estado('pensando');
    try { await api('/api/confirmar', { id, resposta }); } catch { /* expirou: o servidor já contou como "não" */ }
  }
  function fecharPergunta() { perguntaAtual = null; elPergunta.hidden = true; $('outra').value = ''; }

  // v0.76.0 (v0.77.0: várias): a IA pede chaves do projeto (pedir_segredo). Um campo de senha por chave; os valores vão
  // só para o servidor, que confere tudo e guarda no cofre de segredos. A IA nunca vê os valores. A dica (o que o valor
  // parece, o <db_password> do Atlas) aparece enquanto a pessoa cola, sem mostrar o valor.
  let segredoAtual = null; // { id, campos: [{ nome, campo, dica, mostrarDica }] }
  function pedirSegredoAqui(ev) {
    pararDeOuvir();
    pararFala();
    const chaves = Array.isArray(ev.chaves) && ev.chaves.length ? ev.chaves : [{ nome: ev.nome, motivo: ev.motivo }];
    const uma = chaves.length === 1;
    $('segredo-titulo').textContent = uma ? `A IA pede uma chave: ${chaves[0].nome}` : `A IA pede ${chaves.length} chaves`;
    const motivoComum = !uma && chaves[0].motivo && chaves.every((c) => c.motivo === chaves[0].motivo) ? chaves[0].motivo : '';
    $('segredo-aviso').textContent = `${motivoComum ? `Para quê (segundo a IA): ${motivoComum}. ` : ''}${ev.aviso || ''}`;
    $('segredo-estado').textContent = '';
    const campos = [];
    const blocos = chaves.map((c, i) => {
      const bloco = document.createElement('div');
      bloco.className = 'segredo-campo';
      const campo = document.createElement('input');
      campo.type = 'password';
      campo.maxLength = 16384;
      campo.autocomplete = 'off';
      campo.spellcheck = false;
      campo.id = `segredo-valor-${i}`;
      campo.placeholder = uma ? 'Cole a chave aqui' : `Cole ${c.nome}`;
      const rotulo = document.createElement('label');
      rotulo.className = 'segredo-rotulo';
      rotulo.htmlFor = campo.id;
      rotulo.textContent = `${c.nome}${c.trocar ? ' (troca a que está no cofre)' : ''}`;
      // uma chave só: o nome já está no título
      if (!uma || c.trocar) bloco.append(rotulo);
      else campo.setAttribute('aria-label', `O valor de ${c.nome}`);
      const linha = (classe, texto) => { const p = document.createElement('p'); p.className = classe; p.textContent = texto; bloco.append(p); };
      if (c.motivo && !motivoComum) linha('segredo-motivo', `Para quê (segundo a IA): ${c.motivo}`);
      if (Array.isArray(c.onde) && c.onde.length) linha('segredo-onde', `O projeto lê em: ${c.onde.join(', ')}`);
      const dica = document.createElement('p');
      dica.className = 'valor-dica';
      dica.hidden = true;
      dica.setAttribute('aria-live', 'polite');
      const mostrarDica = () => {
        const d = G.dicaDoValor(c.nome, campo.value);
        dica.textContent = d.texto;
        dica.dataset.tipo = d.tipo;
        dica.hidden = !d.texto;
        return d;
      };
      campo.addEventListener('input', mostrarDica);
      bloco.append(campo, dica);
      campos.push({ nome: c.nome, campo, dica, mostrarDica });
      return bloco;
    });
    $('segredo-campos').replaceChildren(...blocos);
    segredoAtual = { id: ev.id, campos };
    $('pedido-segredo').hidden = false;
    estado('alerta');
    campos[0].campo.focus();
  }
  function fecharSegredo() {
    if (segredoAtual) for (const x of segredoAtual.campos) x.campo.value = '';
    segredoAtual = null;
    $('segredo-campos').replaceChildren();
    $('pedido-segredo').hidden = true;
  }
  async function responderSegredo(valores) {
    if (!segredoAtual) return;
    const atual = segredoAtual;
    let resumo = '';
    try {
      const r = await api('/api/segredo', { id: atual.id, valores });
      const d = await r.json().catch(() => ({}));
      if (r.status === 400) {
        // nada foi guardado: cada campo com problema mostra o motivo; a pessoa cola de novo
        for (const x of atual.campos) {
          if (d.erros && d.erros[x.nome]) { x.dica.textContent = d.erros[x.nome]; x.dica.dataset.tipo = 'erro'; x.dica.hidden = false; }
        }
        $('segredo-estado').textContent = d.erro || 'Confira as chaves.';
        return;
      }
      if (r.ok) resumo = G.resumoDoSegredo(d).join(' ');
    } catch { /* expirou: o servidor já contou como "agora não" */ }
    if (segredoAtual === atual) fecharSegredo();
    estado('pensando', resumo || undefined);
  }
  $('form-segredo').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!segredoAtual) return;
    const valores = {};
    let errado = null;
    for (const x of segredoAtual.campos) {
      if (!x.campo.value.trim()) continue;
      const d = x.mostrarDica();
      if (d.tipo === 'erro') { errado = errado || x; continue; }
      valores[x.nome] = x.campo.value;
    }
    if (errado) { $('segredo-estado').textContent = 'Confira o que está marcado embaixo do campo.'; errado.campo.focus(); return; }
    if (!Object.keys(valores).length) {
      $('segredo-estado').textContent = segredoAtual.campos.length === 1 ? 'Cole a chave primeiro (ou toque em "Agora não").' : 'Cole pelo menos uma chave (ou toque em "Agora não").';
      return;
    }
    for (const x of segredoAtual.campos) x.campo.value = ''; // sai da tela na hora
    responderSegredo(valores);
  });
  $('btn-segredo-nao').addEventListener('click', () => responderSegredo({}));

  // ---------------------------------------------------------------------------
  // Botões e teclas
  // ---------------------------------------------------------------------------
  function marcar(id, ligado) { $(id).setAttribute(id === 'btn-historico' ? 'aria-expanded' : 'aria-pressed', String(ligado)); }

  $('btn-mic').addEventListener('click', () => {
    if (ocupado) { parar(); return; }
    if (estadoAtual === 'ouvindo' || estadoAtual === 'falando') { pararDeOuvir(); pararFala(true); continuo = false; marcar('btn-continuo', false); estado('ocioso'); return; }
    G.esquentar(); // v0.107.0: a conexão com a IA abre enquanto a pessoa fala
    ouvir();
  });
  $('form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ocupado) return; // o que foi escrito espera a resposta terminar (antes ele sumia)
    const t = elTexto.value;
    elTexto.value = '';
    enviar(t);
  });
  $('btn-continuo').addEventListener('click', () => { continuo = !continuo; marcar('btn-continuo', continuo); if (continuo && estadoAtual === 'ocioso' && !ocupado) ouvir(); });
  // v0.52.0: modo até terminar (o agente continua sozinho até a tarefa estar feita); lembrado nesta aba
  let ateTerminar = false;
  const marcarAte = (ligado, lembrar = true) => {
    ateTerminar = Boolean(ligado);
    marcar('btn-ate', ateTerminar);
    if (lembrar) { try { sessionStorage.setItem('gc-ate-terminar', ateTerminar ? '1' : '0'); } catch { /* sem armazenamento */ } }
  };
  $('btn-ate').addEventListener('click', () => marcarAte(!ateTerminar));
  $('btn-voz').addEventListener('click', () => { falarRespostas = !falarRespostas; marcar('btn-voz', falarRespostas); if (!falarRespostas) pararFala(true); });
  $('btn-historico').addEventListener('click', () => { const el = $('historico'); el.hidden = !el.hidden; marcar('btn-historico', !el.hidden); });

  // ---------------------------------------------------------------------------
  // v0.56.0: modo holograma — a esfera em quatro vistas num fundo preto, para a pirâmide transparente com o aparelho
  // deitado. A tela fica acesa (wake lock) e cheia; o toque na tela é o microfone; o botão (ou voltar) sai.
  // ---------------------------------------------------------------------------
  let holograma = false;
  let travaDaTela = null;
  let dicaDoHolograma = null;
  let entrouEmTelaCheia = false;
  async function manterTelaAcesa(sim) {
    try {
      if (sim && !travaDaTela && navigator.wakeLock) {
        const trava = await navigator.wakeLock.request('screen');
        trava.addEventListener('release', () => { if (travaDaTela === trava) travaDaTela = null; });
        if (holograma) travaDaTela = trava; else trava.release().catch(() => {});
      } else if (!sim && travaDaTela) {
        const trava = travaDaTela;
        travaDaTela = null;
        await trava.release();
      }
    } catch { /* sem a trava (navegador antigo, bateria fraca): a tela apaga no tempo normal do aparelho */ }
  }
  function modoHolograma(ligar) {
    ligar = Boolean(ligar);
    if (ligar === holograma) return;
    holograma = ligar;
    marcar('btn-holo', holograma);
    $('btn-holo').textContent = holograma ? 'Sair do holograma' : 'Holograma';
    if (holograma) app.dataset.holo = 'true'; else delete app.dataset.holo;
    document.body.classList.toggle('holo', holograma);
    // A tela do holograma precisa ser preta de verdade (sem o gradiente do modo voz), mesmo antes da folha CSS recalcular.
    if (holograma) document.body.style.background = '#000'; else document.body.style.removeProperty('background');
    orbe.holograma(holograma);
    manterTelaAcesa(holograma);
    clearTimeout(dicaDoHolograma);
    delete app.dataset.dica;
    if (holograma) {
      $('historico').hidden = true;
      marcar('btn-historico', false);
      // a dica some sozinha: texto aceso na tela vira reflexo na pirâmide
      app.dataset.dica = 'true';
      elEstado.textContent = 'Deite o aparelho e ponha a pirâmide no centro. Toque na tela para falar.';
      dicaDoHolograma = setTimeout(() => { delete app.dataset.dica; if (holograma) elEstado.textContent = ROTULOS[estadoAtual] || ''; }, 7000);
      // v0.84.0: pela tela cheia comum, que espera a saída de uma anterior (a de uma foto, ou deste mesmo botão
      // tocado duas vezes): senão a saída que chega depois tirava o holograma junto
      const raiz = document.documentElement;
      if (raiz.requestFullscreen) {
        G.pedirTelaCheia(raiz, () => holograma && !document.fullscreenElement)
          .then(() => { if (holograma) entrouEmTelaCheia = true; else G.sairDaTelaCheia(document, raiz); })
          .catch(() => { /* sem tela cheia: funciona igual */ });
      }
    } else {
      elEstado.textContent = ROTULOS[estadoAtual] || '';
      if (entrouEmTelaCheia) G.sairDaTelaCheia(document, document.documentElement);
      entrouEmTelaCheia = false;
    }
  }
  $('btn-holo').addEventListener('click', () => modoHolograma(!holograma));
  // o gesto de voltar (ou Esc) tira a tela cheia: sai do holograma junto
  document.addEventListener('fullscreenchange', () => { if (holograma && entrouEmTelaCheia && !document.fullscreenElement) { entrouEmTelaCheia = false; modoHolograma(false); } });
  // a trava da tela cai quando a página sai da frente: pega de novo ao voltar
  document.addEventListener('visibilitychange', () => { if (holograma && document.visibilityState === 'visible') manterTelaAcesa(true); });
  // com a pirâmide em cima da tela, o toque em qualquer lugar é o microfone (ou o "Parar")
  $('orbe').addEventListener('click', () => { if (holograma && !perguntaAtual) $('btn-mic').click(); });
  // v0.53.0: um site só — o chat é a mesma conversa (a chave vai pelo fragmento, nunca para o servidor)
  $('btn-chat').addEventListener('click', (ev) => {
    if (!token) return;
    ev.preventDefault();
    pararDeOuvir();
    pararFala();
    location.href = `/chat#t=${encodeURIComponent(token)}`;
  });
  /** v0.74.0: a IA encerrou esta conversa (foi ofendida): o aviso fica à vista até a conversa nova. */
  function avisarEncerrada() {
    elAlerta.textContent = 'Esta conversa foi encerrada porque a IA foi ofendida. Para continuar, toque em "Nova conversa".';
    elAlerta.hidden = false;
    elPainel.hidden = false;
  }
  $('btn-limpar').addEventListener('click', async () => {
    if (ocupado) return;
    try { await api('/api/limpar', {}); } catch { /* segue limpando a tela */ }
    elLista.textContent = '';
    elPainel.hidden = true;
    elOuvido.textContent = '';
    elAlerta.hidden = true;
  });
  $('btn-sim').addEventListener('click', () => responder('s'));
  $('btn-sempre').addEventListener('click', () => responder('sempre'));
  $('btn-nao').addEventListener('click', () => responder('n'));
  $('form-outra').addEventListener('submit', (ev) => { ev.preventDefault(); responder($('outra').value.trim() || 'n'); });

  document.addEventListener('keydown', (ev) => {
    // num botão ou campo, o espaço é dele (senão o botão e o atalho disparariam juntos)
    const digitando = ev.target instanceof Element && Boolean(ev.target.closest('input, textarea, button, select'));
    if (ev.key === 'Escape') {
      // Esc para tudo: com o agente trabalhando, para o agente (a pergunta aberta vira "não")
      if (ocupado) { parar(); return; }
      pararDeOuvir(); pararFala(true); continuo = false; marcar('btn-continuo', false);
      estado('ocioso');
    } else if (ev.code === 'Space' && !digitando && !perguntaAtual) {
      ev.preventDefault();
      // o espaço é "falar": enquanto o agente trabalha, não vira "Parar" sem querer (para isso: Esc ou o botão)
      if (!ocupado) $('btn-mic').click();
    }
  });

  // v0.49.0: a conversa volta para o histórico ao recarregar a página (e mostra com qual aliado você fala)
  async function carregarHistorico() {
    try {
      const r = await api('/api/historico', {});
      if (!r.ok) return;
      const d = await r.json();
      // o que a pessoa já mandou enquanto o histórico chegava continua depois dele
      const depois = elLista.firstChild;
      const inicio = elLista.childElementCount;
      for (const m of d.mensagens || []) {
        const t = m.texto || (m.interrompido ? '(interrompido por você)' : '');
        if (t && (m.quem === 'voce' || m.quem === 'agente')) registrar(m.quem, t);
      }
      if (depois) for (const n of [...elLista.children].slice(inicio)) elLista.insertBefore(n, depois);
      if (d.ouvirNoAparelho === true && !ouvinte) { // v0.53.2: o microfone do aparelho, quando o navegador não deixa
        ouvinte = G.ouvinteDoAparelho(api, d.ouvidoDoComputador);
        $('btn-mic').dataset.aparelho = 'true';
      }
      if (d.aliado) $('marca-modo').textContent = `aliado ${d.aliado}`;
      let lembrado = null;
      try { lembrado = sessionStorage.getItem('gc-ate-terminar'); } catch { /* sem armazenamento */ }
      marcarAte(lembrado === null ? d.ateTerminarPadrao === true : lembrado === '1', false);
      if (d.chave && d.chave.precisa) pedirChave(); else tirarCartaoDaPagina();
      G.pronta(); // v0.112.0: até aqui, a frase do meio e o painel esperam (o painel empurra a frase)
      // v0.52.0: no modo até terminar, a tarefa anterior segue mesmo com a página fechada: espera ela acabar
      if (d.ocupado && d.andamento && d.andamento.ateTerminar) {
        estado('pensando', 'Terminando a tarefa anterior (modo até terminar)…');
        for (;;) {
          await new Promise((r) => setTimeout(r, 2000));
          try { const r2 = await api('/api/historico', {}); if (r2.ok && !(await r2.json()).ocupado) break; } catch { /* tenta de novo */ }
        }
        elLista.replaceChildren();
        estado('ocioso', 'A tarefa anterior terminou: veja em "Conversa"');
        const r3 = await api('/api/historico', {});
        const d3 = r3.ok ? await r3.json() : { mensagens: [] };
        for (const m of d3.mensagens || []) {
          const t = m.texto || (m.interrompido ? '(interrompido por você)' : '');
          if (t && (m.quem === 'voce' || m.quem === 'agente')) registrar(m.quem, t);
        }
      }
    } catch { /* sem histórico: segue vazio */ }
  }

  // v0.52.0: o pedido da chave do Gemini (o site só precisa dela), no painel
  let cartaoDaChave = null;
  /** v0.112.0: na versão web, o pedido da chave já vem na página (a primeira visita, webCommands.js): sai quando se sabe. */
  function tirarCartaoDaPagina() {
    const parado = elPainel.querySelector('.chave');
    if (!parado || parado === cartaoDaChave) return '';
    const digitado = parado.querySelector('.chave-campo').value;
    parado.remove();
    elPainel.hidden = elAlerta.hidden && elMidias.hidden && !elResposta.childNodes.length;
    return digitado;
  }
  function pedirChave(motivo) {
    if (cartaoDaChave) return;
    const digitado = tirarCartaoDaPagina();
    cartaoDaChave = G.cartaoChave(api, {
      motivo,
      aoSalvar: () => { setTimeout(() => { if (cartaoDaChave) cartaoDaChave.remove(); cartaoDaChave = null; mostrarResposta(''); }, 2500); estado('ocioso', 'Chave salva. Pode falar.'); },
    });
    if (digitado) cartaoDaChave.querySelector('.chave-campo').value = digitado;
    elPainel.hidden = false;
    elPainel.prepend(cartaoDaChave);
  }

  let pronto = Promise.resolve();
  if (!token) {
    estado('erro', 'Falta a chave da página');
    mostrarResposta('Abra o endereço completo que o terminal mostrou (com #t=...).');
  } else {
    estado('ocioso');
    pronto = carregarHistorico().finally(() => { tirarCartaoDaPagina(); G.pronta(); });
  }
})();
