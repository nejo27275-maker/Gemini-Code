/* efeitos-nucleo.js (v0.85.0; v0.86.0: também na página) — efeitos sonoros feitos no próprio aparelho, sem IA e
 * sem crédito: chuva, trovão, vento, mar, fogueira, sino, campainha, notificação, bip, alarme, sirene, laser, moeda,
 * pulo, explosão, aplausos, relógio, coração, pássaros, clique, whoosh, batida na porta, gota, ruído (branco, rosa
 * ou marrom) e, na v0.86.0, grilos, passos, digitação, telefone, rio e buzina.
 *  - Cada efeito é uma receita de síntese: ruído filtrado, osciladores e envelopes, com sorteio de semente fixa (a
 *    mesma descrição dá sempre o mesmo som). Os testes conferem cada um pela análise do próprio áudio (altura,
 *    espectro, ritmo, direção), não de ouvido.
 *  - A descrição só escolhe, de listas fixas: os efeitos (até MAX_JUNTOS), a força, a duração, as repetições,
 *    grave/agudo, a cor do ruído e o bpm. Nada dela vira código, caminho ou comando.
 *  - A saída é estéreo, 44,1 kHz, sem nível DC, com entrada e saída suaves e o pico em -1 dBFS; o WAV sai pelo
 *    wav() do estúdio (musica-nucleo.js).
 * Puro: sem DOM, sem rede. Roda no navegador (window.EfeitosNucleo; carregue antes o descricao-nucleo.js e o
 * musica-nucleo.js), num Web Worker (só a síntese: { id, plano } -> { id, ok, r: { canais, taxa, segundos } }) e no
 * Node (require). */
(function (raiz, fabrica) {
  const noNode = typeof module === 'object' && module.exports;
  const api = fabrica({
    descricao: () => (noNode ? module.require('./descricao-nucleo') : raiz.DescricaoNucleo),
    musica: () => (noNode ? module.require('./musica-nucleo') : raiz.MusicaNucleo),
  });
  if (noNode) module.exports = api;
  else {
    raiz.EfeitosNucleo = api;
    // num Web Worker (a página faz o som sem travar a tela): o plano já entendido -> os dois canais, transferidos
    if (typeof raiz.importScripts === 'function' && typeof raiz.postMessage === 'function' && typeof document === 'undefined') {
      raiz.onmessage = (ev) => {
        const m = ev.data || {};
        try {
          const som = api.sintetizarEfeito(m.plano);
          raiz.postMessage({ id: m.id, ok: true, r: som }, som.canais.map((c) => c.buffer));
        } catch (e) { raiz.postMessage({ id: m.id, ok: false, erro: String((e && e.message) || e) }); }
      };
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (pecas) {
  'use strict';

  // as peças de fora, pedidas só na hora: a síntese (o Web Worker) não precisa delas
  const D = () => {
    const d = pecas.descricao();
    if (!d) throw new Error('falta o descricao-nucleo.js (carregue-o antes deste arquivo).');
    return d;
  };
  const normalizar = (texto) => D().normalizar(texto);
  const numero = (tok) => D().numero(tok);
  const lerSegundos = (norm) => D().lerSegundos(norm);
  const lerVezes = (norm) => D().lerVezes(norm);
  const lerBpm = (norm) => D().lerBpm(norm);
  const sementeDoTexto = (norm) => D().semente(norm);

  const TAXA = 44100;
  const MIN_SEGUNDOS = 0.1;
  const MAX_SEGUNDOS = 60;
  const MAX_VEZES = 20;
  const MAX_JUNTOS = 4;
  const BPM = Object.freeze([40, 200]);
  const PICO = 0.89; // -1 dBFS
  const TAU = Math.PI * 2;
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------------------
  // As peças: sorteio, ruídos, filtros, envelopes
  // ---------------------------------------------------------------------------
  // v0.92.0: só número ou texto viram número: Number() de um objeto vindo de fora ({"valueOf":1}) quebrava com o erro
  // interno do V8 (o texto da descrição passa pelo normalizar do descricao-nucleo.js)
  const numeroDe = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

  /** Sorteio mulberry32: rápido, bom para ruído e sempre igual para a mesma semente. */
  function aleatorio(semente) {
    let a = (numeroDe(semente) >>> 0) || 0x9e3779b9;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** Um sorteio só desta camada, tirado da semente do efeito (cada lado e cada camada com o seu). */
  const fluxo = (ctx, k) => aleatorio((ctx.semente ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0);
  /** O tempo até o próximo acontecimento num processo de Poisson (pingos, estalos). */
  const proximo = (rnd, porSegundo) => -Math.log(1 - rnd()) / porSegundo;

  /** Ruído rosa (o filtro de Paul Kellet): a energia cai 3 dB por oitava, como a chuva e o mar. */
  function ruidoRosa(rnd) {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    return () => {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      const s = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      return s * 0.11;
    };
  }
  /** Ruído marrom (o branco somado e esquecido aos poucos): cai 6 dB por oitava, grave como trovão. */
  function ruidoMarrom(rnd) {
    let b = 0;
    return () => { b = (b + 0.02 * (rnd() * 2 - 1)) / 1.02; return b * 3.5; };
  }

  /** Um filtro biquadrado (RBJ): passa-baixa, passa-alta ou passa-faixa (0 dB no centro); `ajustar` muda a frequência. */
  function filtro(tipo, f, q = Math.SQRT1_2) {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let a1 = 0;
    let a2 = 0;
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    const ajustar = (freq) => {
      const w = (TAU * limitar(freq, 10, TAXA * 0.45)) / TAXA;
      const cw = Math.cos(w);
      const al = Math.sin(w) / (2 * q);
      const a0 = 1 + al;
      if (tipo === 'baixa') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; } else if (tipo === 'alta') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 = (-2 * cw) / a0; a2 = (1 - al) / a0;
    };
    ajustar(f);
    const passo = (x) => {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      return y;
    };
    return { passo, ajustar };
  }

  /** Um valor que passeia devagar entre 0 e 1 (pontos sorteados ligados por cosseno): rajadas e variações. */
  function passeio(rnd, hz) {
    let a = rnd();
    let b = rnd();
    let fase = 0;
    const passo = hz / TAXA;
    return () => {
      fase += passo;
      if (fase >= 1) { fase -= 1; a = b; b = rnd(); }
      return a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * fase));
    };
  }

  /** Soma `gerar(k)` (k = 0..n-1) nos dois canais a partir da amostra `ini`, com o pan `p` (-1 esquerda, 1 direita). */
  function somar(ctx, ini, n, p, gerar) {
    const gl = Math.cos(((p + 1) * Math.PI) / 4);
    const gr = Math.sin(((p + 1) * Math.PI) / 4);
    const fim = Math.min(ctx.n, ini + n);
    for (let i = Math.max(0, ini); i < fim; i++) { const v = gerar(i - ini); ctx.L[i] += v * gl; ctx.R[i] += v * gr; }
  }

  /** Correção polyBLEP: a onda quadrada sem o serrilhado (aliasing) que a quina reta faz. */
  function polyblep(t, dt) {
    if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
    if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
    return 0;
  }
  /** Uma onda quadrada com a frequência que pode mudar a cada amostra (laser, moeda, pulo, alarme). */
  function quadrada() {
    let fase = 0;
    return (f) => {
      const dt = Math.min(0.45, f / TAXA);
      let v = fase < 0.5 ? 1 : -1;
      v += polyblep(fase, dt);
      v -= polyblep((fase + 0.5) % 1, dt);
      fase += dt;
      if (fase >= 1) fase -= 1;
      return v;
    };
  }

  /** Uma nota de parciais [razão, amplitude, decaimento em s], com 2 ms de ataque: sino, campainha, notificação. */
  function nota(ctx, inicio, f, parciais, amp, p, dur) {
    const ataque = 0.002 * TAXA;
    const validos = parciais.filter(([r]) => f * r < TAXA * 0.45);
    somar(ctx, Math.floor(inicio * TAXA), Math.round(dur * TAXA), p, (k) => {
      const s = k / TAXA;
      let v = 0;
      for (const [r, a, tau] of validos) v += a * Math.sin(TAU * f * r * s) * Math.exp(-s / tau);
      return v * amp * Math.min(1, k / ataque);
    });
  }
  // o sino de igreja: o "hum" uma oitava abaixo, a nota, a terça menor, a quinta, a oitava (as mais agudas morrem antes)
  const PARCIAIS_SINO = Object.freeze([[0.5, 0.12, 4], [1, 1, 2.6], [1.19, 0.3, 1.8], [1.5, 0.2, 1.4], [2, 0.42, 1.1], [2.51, 0.15, 0.8], [3, 0.09, 0.6], [4.17, 0.05, 0.4]]);
  const PARCIAIS_CAMPAINHA = Object.freeze([[1, 1, 1], [2, 0.22, 0.4], [3, 0.1, 0.25], [4.2, 0.04, 0.12]]);
  const PARCIAIS_NOTIFICACAO = Object.freeze([[1, 1, 0.3], [2, 0.12, 0.12], [3, 0.04, 0.06]]);

  // ---------------------------------------------------------------------------
  // Os efeitos. Cada um soma no contexto { n, L, R, semente }; `o` traz forca (0-1), fator (grave/agudo), bpm,
  // vezes, inicio (s), tamanho (s, de um bip ou whoosh), cor (do ruído) e total (s).
  // ---------------------------------------------------------------------------
  function chuva(ctx, o) {
    // o chiado: ruído rosa de cada lado (independentes: o som fica largo), sem o grave e sem o agudo demais
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const rosa = ruidoRosa(fluxo(ctx, 1 + lado));
      const alta = filtro('alta', 350);
      const baixa = filtro('baixa', 6000 + 4000 * o.forca);
      const varia = passeio(fluxo(ctx, 3 + lado), 0.8);
      const nivel = 0.5 + 0.5 * o.forca;
      for (let i = 0; i < ctx.n; i++) canal[i] += baixa.passo(alta.passo(rosa())) * nivel * (0.8 + 0.4 * varia());
    }
    // os pingos: bolhas que sobem de tom (a ressonância de Minnaert), cada um num lugar. É a parte mais pesada do
    // gemini-code inteiro de efeitos, por isso o laço é direto (sem somar) e o decaimento é uma multiplicação.
    const rnd = fluxo(ctx, 5);
    const porSegundo = 40 + 260 * o.forca;
    for (let t = proximo(rnd, porSegundo); t * TAXA < ctx.n; t += proximo(rnd, porSegundo)) {
      const passo = (TAU * (1400 + rnd() * 3600)) / TAXA;
      const sobe = 0.25 + 0.5 * rnd();
      const tau = (0.0015 + rnd() * 0.005) * TAXA; // em amostras
      const amp = (0.08 + 0.5 * rnd() * rnd()) * (0.5 + o.forca);
      const p = rnd() * 1.8 - 0.9;
      const gl = Math.cos(((p + 1) * Math.PI) / 4) * amp;
      const gr = Math.sin(((p + 1) * Math.PI) / 4) * amp;
      const queda = Math.exp(-1 / tau);
      const ini = Math.floor(t * TAXA);
      const fim = Math.min(ctx.n, ini + Math.ceil(tau * 5));
      let env = 1;
      let fase = 0;
      for (let i = ini, k = 0; i < fim; i++, k++) {
        fase += passo * (1 + sobe * Math.min(1, k / (tau * 3)));
        const v = Math.sin(fase) * env;
        ctx.L[i] += v * gl;
        ctx.R[i] += v * gr;
        env *= queda;
      }
    }
  }

  function umTrovao(ctx, ini, len, forca, k) {
    const rnd = fluxo(ctx, 100 + k);
    // o estalo: ruído claro, curto e forte (o raio perto)
    const estalo = filtro('passa', 1500 + 1500 * rnd(), 0.7);
    const ampEstalo = 0.25 + 0.75 * forca;
    somar(ctx, ini, Math.round((0.08 + 0.1 * forca) * TAXA), rnd() * 0.8 - 0.4,
      (j) => estalo.passo(rnd() * 2 - 1) * Math.exp(-j / (0.03 * TAXA)) * ampEstalo * Math.min(1, j / 20));
    // o ronco: ruído marrom grave que rola (rajadas lentas) e morre devagar, um pouco diferente de cada lado
    const ataque = (0.15 + 0.2 * rnd()) * TAXA;
    const rolar = 2.5 + 3 * rnd();
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const marrom = ruidoMarrom(fluxo(ctx, 200 + 2 * k + lado));
      const baixa = filtro('baixa', 300);
      const rola = passeio(fluxo(ctx, 300 + 2 * k + lado), rolar);
      for (let j = 0; j < len && ini + j < ctx.n; j++) {
        if (j % 64 === 0) baixa.ajustar(70 + 280 * Math.exp(-j / (len * 0.4)));
        const r = rola();
        canal[ini + j] += baixa.passo(marrom()) * Math.min(1, j / ataque) * Math.exp(-j / (len * 0.3)) * (0.3 + r * r * 1.4) * 2.5;
      }
    }
  }
  function trovao(ctx, o) {
    // numa duração longa, vários; "vezes" diz quantos
    const rnd = fluxo(ctx, 99);
    const comeco = o.inicio;
    const resto = o.total - comeco;
    const vezes = o.vezesPedidas || Math.max(1, Math.round(resto / 7));
    const cada = resto / vezes;
    for (let k = 0; k < vezes; k++) {
      const inicio = comeco + k * cada + (k ? rnd() * cada * 0.3 : 0);
      const len = Math.round(Math.min(o.total - inicio, 4 + 3 * o.forca + rnd() * 2) * TAXA);
      if (len > 0.2 * TAXA) umTrovao(ctx, Math.floor(inicio * TAXA), len, o.forca, k);
    }
  }

  function vento(ctx, o) {
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const ruido = ruidoRosa(fluxo(ctx, 20 + lado));
      const faixa = filtro('passa', 500, 1.2 + 4 * o.forca); // o Q alto assobia
      const marrom = ruidoMarrom(fluxo(ctx, 22 + lado));
      const grave = filtro('baixa', 150);
      const centro = passeio(fluxo(ctx, 24 + lado), 0.3);
      const rajada = passeio(fluxo(ctx, 26 + lado), 0.2 + 0.4 * o.forca);
      for (let i = 0; i < ctx.n; i++) {
        const r = rajada();
        if (i % 32 === 0) faixa.ajustar(220 + 1000 * centro() * (0.5 + 0.7 * r));
        canal[i] += (faixa.passo(ruido()) * 3 + grave.passo(marrom()) * o.forca) * (0.12 + 0.88 * r * r);
      }
    }
  }

  function mar(ctx, o) {
    // as ondas: cada uma sobe (40% do período), quebra e espalha; quando se cruzam, vale a maior
    const rnd = fluxo(ctx, 60);
    const env = new Float32Array(ctx.n);
    for (let t = -rnd() * 3; t * TAXA < ctx.n;) {
      const periodo = 6 + rnd() * 4;
      const pico = 0.55 + 0.45 * rnd();
      const subida = periodo * 0.4;
      const desce = periodo * (0.3 + 0.15 * o.forca);
      const ini = Math.floor(t * TAXA);
      const len = Math.floor(periodo * 1.8 * TAXA);
      for (let k = Math.max(0, -ini); k < len && ini + k < ctx.n; k++) {
        const s = k / TAXA;
        const e = (s < subida ? 0.5 - 0.5 * Math.cos((Math.PI * s) / subida) : Math.exp(-(s - subida) / desce)) * pico;
        if (e > env[ini + k]) env[ini + k] = e;
      }
      t += periodo;
    }
    // a espuma: quanto mais alta a onda, mais aberto o filtro (o chiado da quebra)
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const rosa = ruidoRosa(fluxo(ctx, 61 + lado));
      const marrom = ruidoMarrom(fluxo(ctx, 63 + lado));
      const baixa = filtro('baixa', 500);
      for (let i = 0; i < ctx.n; i++) {
        const e = env[i];
        if (i % 32 === 0) baixa.ajustar(300 + (2500 + 3000 * o.forca) * e * e);
        canal[i] += baixa.passo(rosa() + marrom() * 0.6) * (0.06 + e);
      }
    }
  }

  function fogueira(ctx, o) {
    // o fundo: o ronco baixo do fogo
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const marrom = ruidoMarrom(fluxo(ctx, 70 + lado));
      const baixa = filtro('baixa', 350);
      const varia = passeio(fluxo(ctx, 72 + lado), 1.5);
      for (let i = 0; i < ctx.n; i++) canal[i] += baixa.passo(marrom()) * (0.15 + 0.15 * varia());
    }
    // os estalos: rajadas de cliques curtos (muitos pequenos, poucos grandes)
    const rnd = fluxo(ctx, 74);
    const porSegundo = 4 + 22 * o.forca;
    for (let t = proximo(rnd, porSegundo); t * TAXA < ctx.n; t += proximo(rnd, porSegundo)) {
      const grande = rnd() < 0.1;
      const cliques = grande ? 1 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * rnd() * 10);
      const p = rnd() * 1.6 - 0.8;
      let ini = Math.floor(t * TAXA);
      for (let c = 0; c < cliques; c++) {
        const amp = (grande ? 0.7 + 0.3 * rnd() : 0.08 + 0.5 * rnd() ** 3) * (0.5 + 0.5 * o.forca);
        const tau = (grande ? 0.003 + 0.003 * rnd() : 0.0004 + 0.0012 * rnd()) * TAXA;
        const alta = filtro('alta', grande ? 600 : 1500 + 3000 * rnd());
        somar(ctx, ini, Math.ceil(tau * 7), p, (k) => alta.passo(rnd() * 2 - 1) * Math.exp(-k / tau) * amp);
        ini += Math.floor((0.002 + 0.025 * rnd()) * TAXA);
      }
    }
  }

  function sino(ctx, o) {
    const f0 = limitar(523.25 * o.fator, 130, 2100); // Dó5; grave, uma oitava abaixo; agudo, uma acima
    for (let r = 0; r < o.vezes; r++) nota(ctx, o.inicio + r * 1.6, f0, PARCIAIS_SINO, 1, 0, 6);
  }
  function campainha(ctx, o) {
    const ding = limitar(659.25 * o.fator, 150, 2600); // Mi5, e o "dom" uma terça maior abaixo (Dó5)
    for (let r = 0; r < o.vezes; r++) {
      const t = o.inicio + r * 2.2;
      nota(ctx, t, ding, PARCIAIS_CAMPAINHA, 1, -0.15, 2.5);
      nota(ctx, t + 0.55, ding * 0.7937, PARCIAIS_CAMPAINHA, 1, 0.15, 3);
    }
  }
  function notificacao(ctx, o) {
    const f0 = limitar(783.99 * o.fator, 200, 3000); // Sol5 e, logo depois, a quarta acima (Dó6)
    for (let r = 0; r < o.vezes; r++) {
      const t = o.inicio + r * 0.9;
      nota(ctx, t, f0, PARCIAIS_NOTIFICACAO, 0.8, 0, 0.8);
      nota(ctx, t + 0.12, f0 * 1.33484, PARCIAIS_NOTIFICACAO, 1, 0, 1);
    }
  }
  function bip(ctx, o) {
    const f0 = limitar(1000 * o.fator, 200, 4000);
    const len = o.tamanho;
    const borda = Math.min(0.004, len / 4);
    for (let r = 0; r < o.vezes; r++) {
      somar(ctx, Math.floor((o.inicio + r * (len + 0.14)) * TAXA), Math.round(len * TAXA), 0, (k) => {
        const s = k / TAXA;
        const e = limitar(Math.min(s, len - s) / borda, 0, 1);
        return Math.sin(TAU * f0 * s) * (0.5 - 0.5 * Math.cos(Math.PI * e));
      });
    }
  }
  function alarme(ctx, o) {
    // o despertador digital: 4 bips em meio segundo e meio segundo de silêncio, sem parar
    const f0 = limitar(2000 * o.fator, 400, 4000);
    const q = quadrada();
    const suave = filtro('baixa', 7000);
    for (let i = 0; i < ctx.n; i++) {
      const s = i / TAXA - o.inicio;
      const ciclo = s - Math.floor(s);
      const dentro = s >= 0 && ciclo < 0.5 ? ciclo % 0.125 : 1;
      const env = dentro < 0.07 ? Math.min(1, dentro / 0.003, (0.07 - dentro) / 0.003) : 0;
      const y = suave.passo(q(f0) * env * 0.5);
      ctx.L[i] += y;
      ctx.R[i] += y;
    }
  }
  function sirene(ctx, o) {
    // sobe e desce (a "wail"), com o timbre aberto de uma corneta: harmônicos 1 a 6
    const baixo = limitar(650 * o.fator, 200, 1200);
    const alto = baixo * 2.08;
    const amps = [1, 0.5, 0.33, 0.22, 0.15, 0.1];
    let fase = 0;
    for (let i = 0; i < ctx.n; i++) {
      const s = i / TAXA - o.inicio;
      if (s < 0) continue;
      fase += (baixo + (alto - baixo) * (0.5 - 0.5 * Math.cos((TAU * s) / 2.6))) / TAXA;
      fase -= Math.floor(fase);
      let v = 0;
      for (let h = 0; h < amps.length; h++) v += amps[h] * Math.sin(TAU * (h + 1) * fase);
      ctx.L[i] += v * 0.45;
      ctx.R[i] += v * 0.45;
    }
  }
  function laser(ctx, o) {
    // a frequência despenca (2400 -> ~220 Hz) em menos de um quarto de segundo
    const alto = limitar(2400 * o.fator, 600, 5000);
    const baixo = alto / 11;
    for (let r = 0; r < o.vezes; r++) {
      const q = quadrada();
      const suave = filtro('baixa', 9000);
      somar(ctx, Math.floor((o.inicio + r * 0.32) * TAXA), Math.round(0.4 * TAXA), 0, (k) => {
        const s = k / TAXA;
        return suave.passo(q(baixo + (alto - baixo) * Math.exp(-s / 0.06)) * Math.min(1, k / 30) * Math.exp(-s / 0.12) * 0.6);
      });
    }
  }
  function moeda(ctx, o) {
    // três notas subindo depressa (o arpejo de Dó maior: Dó6, Mi6, Sol6), a última com eco
    const notas = [1046.5, 1318.51, 1567.98].map((x) => limitar(x * o.fator, 200, 4000));
    for (let r = 0; r < o.vezes; r++) {
      const q = quadrada();
      const suave = filtro('baixa', 8000);
      somar(ctx, Math.floor((o.inicio + r * 0.45) * TAXA), Math.round(0.5 * TAXA), 0, (k) => {
        const s = k / TAXA;
        const env = s < 0.12 ? 1 : Math.exp(-(s - 0.12) / 0.12);
        return suave.passo(q(notas[Math.min(2, Math.floor(s / 0.06))]) * env * Math.min(1, k / 40) * 0.5);
      });
    }
  }
  function pulo(ctx, o) {
    // sobe pouco mais de uma oitava e meia em 0,16 s
    const de = limitar(260 * o.fator, 80, 1500);
    for (let r = 0; r < o.vezes; r++) {
      const q = quadrada();
      const suave = filtro('baixa', 6000);
      somar(ctx, Math.floor((o.inicio + r * 0.38) * TAXA), Math.round(0.34 * TAXA), 0, (k) => {
        const s = k / TAXA;
        const env = s < 0.12 ? 1 : Math.exp(-(s - 0.12) / 0.06);
        return suave.passo(q(de * 3.2 ** Math.min(1, s / 0.16)) * env * Math.min(1, k / 40) * 0.5);
      });
    }
  }
  function explosao(ctx, o) {
    for (let r = 0; r < o.vezes; r++) {
      const inicio = o.inicio + r * 1.8;
      const ini = Math.floor(inicio * TAXA);
      const len = Math.round(Math.max(0.3, Math.min(o.total - inicio, 2.5 + 2 * o.forca)) * TAXA);
      const tau = 0.35 + 0.6 * o.forca;
      // o estrondo: ruído que começa aberto e fecha depressa (o agudo some primeiro)
      for (const lado of [0, 1]) {
        const canal = lado ? ctx.R : ctx.L;
        const rnd = fluxo(ctx, 400 + 2 * r + lado);
        const marrom = ruidoMarrom(fluxo(ctx, 450 + 2 * r + lado));
        const baixa = filtro('baixa', 6000, 0.9);
        for (let k = 0; k < len && ini + k < ctx.n; k++) {
          const s = k / TAXA;
          if (k % 32 === 0) baixa.ajustar(80 + 6500 * Math.exp(-s / 0.18));
          canal[ini + k] += baixa.passo((rnd() * 2 - 1) * 0.7 + marrom() * 0.8) * Math.min(1, k / 60) * Math.exp(-s / tau);
        }
      }
      // o soco grave (a frequência cai de 105 para 35 Hz)
      let fase = 0;
      somar(ctx, ini, Math.round(1.2 * TAXA), 0, (k) => {
        const s = k / TAXA;
        fase += (TAU * (35 + 70 * Math.exp(-s / 0.1))) / TAXA;
        return Math.sin(fase) * Math.exp(-s / 0.3) * Math.min(1, k / 60) * (0.9 + 0.6 * o.forca);
      });
      // os destroços: estalos que vão rareando
      const rnd = fluxo(ctx, 480 + r);
      for (let t = 0.15; t < Math.min(len / TAXA, 2.5); t += proximo(rnd, 40 * Math.exp(-t / 0.6) + 2)) {
        const amp = 0.25 * Math.exp(-t / 0.8) * rnd();
        const tauC = (0.0005 + 0.001 * rnd()) * TAXA;
        const alta = filtro('alta', 1200);
        somar(ctx, ini + Math.floor(t * TAXA), Math.ceil(tauC * 7), rnd() * 1.6 - 0.8, (k) => alta.passo(rnd() * 2 - 1) * Math.exp(-k / tauC) * amp);
      }
    }
  }
  function aplausos(ctx, o) {
    // cada pessoa no seu ritmo, no seu lugar e com a sua mão; no fim, vão parando aos poucos
    const rnd = fluxo(ctx, 80);
    const pessoas = Math.round(8 + 60 * o.forca);
    for (let p = 0; p < pessoas; p++) {
      const ritmo = 3 + 3.5 * rnd();
      const pan = rnd() * 1.8 - 0.9;
      const fc = 800 + 1800 * rnd();
      const q = 0.8 + 1.2 * rnd();
      const mao = 0.5 + 0.5 * rnd();
      const para = o.total > 2 ? o.total * (0.75 + 0.25 * rnd()) : o.total;
      for (let t = o.inicio + rnd() * 0.5; t < para; t += (1 / ritmo) * (0.85 + 0.3 * rnd())) {
        const banda = filtro('passa', fc * (0.9 + 0.2 * rnd()), q);
        const tau = (0.003 + 0.005 * rnd()) * TAXA;
        const amp = mao * (0.7 + 0.3 * rnd());
        somar(ctx, Math.floor(t * TAXA), Math.ceil(tau * 7), pan, (k) => banda.passo(rnd() * 2 - 1) * Math.exp(-k / tau) * amp * Math.min(1, k / 20));
      }
    }
  }
  // o tique e o taque: um estalo e o "tlim" curto das peças de metal (modos [Hz, amplitude, decaimento em s])
  const MODOS_RELOGIO = Object.freeze([
    Object.freeze([[1900, 1, 0.008], [3150, 0.7, 0.006], [4700, 0.45, 0.004], [720, 0.5, 0.01]]),
    Object.freeze([[1500, 1, 0.009], [2600, 0.7, 0.007], [3900, 0.45, 0.005], [560, 0.6, 0.012]]),
  ]);
  function relogio(ctx, o) {
    // tique (mais agudo) e taque, um por batida (60 bpm: um por segundo)
    const periodo = 60 / o.bpm;
    const rnd = fluxo(ctx, 90);
    const estalo = [0.8, -0.5, 0.2];
    for (let b = 0, t = o.inicio; t * TAXA < ctx.n; b++, t = o.inicio + b * periodo) {
      const modos = MODOS_RELOGIO[b % 2];
      const fases = modos.map(() => rnd() * TAU);
      somar(ctx, Math.floor(t * TAXA), Math.round(0.06 * TAXA), b % 2 ? 0.2 : -0.2, (k) => {
        const s = k / TAXA;
        let v = 0;
        for (let m = 0; m < modos.length; m++) v += modos[m][1] * Math.sin(TAU * modos[m][0] * s + fases[m]) * Math.exp(-s / modos[m][2]);
        return (k < 3 ? estalo[k] : 0) + v * Math.min(1, k / 4);
      });
    }
  }
  function batida(ctx, t, amp, de, ate) {
    let fase = 0;
    const corpo = filtro('baixa', 220);
    const rnd = fluxo(ctx, 160 + Math.floor(t * 100));
    somar(ctx, Math.floor(t * TAXA), Math.round(0.4 * TAXA), 0, (k) => {
      const s = k / TAXA;
      fase += (TAU * (ate + (de - ate) * Math.exp(-s / 0.04))) / TAXA;
      const env = Math.min(1, s / 0.008) * Math.exp(-s / 0.055);
      // a fundamental quase não sai num alto-falante de celular: o segundo harmônico e um baque abafado ajudam
      return (Math.sin(fase) + 0.4 * Math.sin(2 * fase) + corpo.passo(rnd() * 2 - 1) * 0.6) * env * amp;
    });
  }
  function coracao(ctx, o) {
    // "tum-tá": a segunda batida mais fraca, logo depois da primeira
    const periodo = 60 / o.bpm;
    const intervalo = Math.min(0.33, periodo * 0.38);
    for (let b = 0, t = o.inicio; t * TAXA < ctx.n; b++, t = o.inicio + b * periodo) {
      batida(ctx, t, 1, 65, 38);
      batida(ctx, t + intervalo, 0.72, 80, 48);
    }
  }
  function passaros(ctx, o) {
    // algumas aves, cada uma com a sua altura e o seu lugar, cantando frases de 2 a 7 chilreios
    const rnd = fluxo(ctx, 110);
    const aves = 2 + Math.round(2 * o.forca);
    for (let a = 0; a < aves; a++) {
      const base = 2600 + 2400 * rnd();
      const pan = rnd() * 1.6 - 0.8;
      const porSegundo = 0.3 + 0.5 * rnd();
      const sobe = rnd() < 0.5;
      for (let t = o.inicio + rnd() * 1.5; t < o.total; t += proximo(rnd, porSegundo) + 0.4) {
        const chilreios = 2 + Math.floor(rnd() * 6);
        let s0 = t;
        for (let c = 0; c < chilreios && s0 < o.total; c++) {
          const len = 0.04 + 0.07 * rnd();
          const de = base * (0.85 + 0.3 * rnd());
          const ate = de * (sobe ? 1.15 + 0.35 * rnd() : 0.7 + 0.2 * rnd());
          const vib = 25 + 35 * rnd();
          const prof = 0.03 + 0.05 * rnd();
          const amp = 0.4 + 0.6 * rnd();
          let fase = 0;
          somar(ctx, Math.floor(s0 * TAXA), Math.round(len * TAXA), pan, (k) => {
            const s = k / TAXA;
            const x = s / len;
            fase += (TAU * (de + (ate - de) * x) * (1 + prof * Math.sin(TAU * vib * s))) / TAXA;
            const env = Math.sin(Math.PI * x);
            return Math.sin(fase) * env * env * amp;
          });
          s0 += len + 0.03 + 0.06 * rnd();
        }
      }
    }
    // as folhas: um sopro bem baixo no fundo
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const rosa = ruidoRosa(fluxo(ctx, 112 + lado));
      const baixa = filtro('baixa', 1800);
      const varia = passeio(fluxo(ctx, 114 + lado), 0.4);
      for (let i = 0; i < ctx.n; i++) canal[i] += baixa.passo(rosa()) * 0.05 * (0.5 + varia());
    }
  }
  function clique(ctx, o) {
    // o estalo de um botão: um sopro de ruído curtíssimo e o "tic" de plástico que some em poucos ms
    for (let r = 0; r < o.vezes; r++) {
      const rnd = fluxo(ctx, 120 + r);
      const alta = filtro('alta', 1500);
      const f = limitar(2600 * o.fator, 600, 6000);
      const fase = rnd() * TAU;
      somar(ctx, Math.floor((o.inicio + r * 0.12) * TAXA), Math.round(0.03 * TAXA), 0, (k) => {
        const s = k / TAXA;
        const ruido = alta.passo(rnd() * 2 - 1) * Math.exp(-s / 0.0006);
        const tic = (Math.sin(TAU * f * s + fase) * Math.exp(-s / 0.003) + 0.5 * Math.sin(TAU * f * 1.62 * s) * Math.exp(-s / 0.0018)) * Math.min(1, k / 3);
        return ruido + tic * 0.7;
      });
    }
  }
  function whoosh(ctx, o) {
    // o ar passando: o filtro abre e fecha com o volume, e o som vai da esquerda para a direita
    const len = o.tamanho;
    for (let r = 0; r < o.vezes; r++) {
      const ini = Math.floor((o.inicio + r * (len + 0.15)) * TAXA);
      const n = Math.round(len * TAXA);
      const ruido = fluxo(ctx, 130 + r);
      const banda = filtro('passa', 400, 1.3);
      for (let k = 0; k < n && ini + k < ctx.n; k++) {
        const x = k / n;
        const forma = Math.sin(Math.PI * x) ** 2;
        if (k % 32 === 0) banda.ajustar(350 + 3000 * forma);
        const v = banda.passo(ruido() * 2 - 1) * forma * 2.5;
        const p = -0.9 + 1.8 * x;
        ctx.L[ini + k] += v * Math.cos(((p + 1) * Math.PI) / 4);
        ctx.R[ini + k] += v * Math.sin(((p + 1) * Math.PI) / 4);
      }
    }
  }
  function porta(ctx, o) {
    // cada batida: o corpo grave da porta, a madeira e o estalo do nó do dedo
    const rnd = fluxo(ctx, 140);
    for (let r = 0; r < o.vezes; r++) {
      const t = o.inicio + r * 0.2 + rnd() * 0.02;
      const madeira = filtro('passa', 900 + 100 * rnd(), 5);
      const amp = r === o.vezes - 1 ? 1 : 0.9;
      let fase = 0;
      somar(ctx, Math.floor(t * TAXA), Math.round(0.15 * TAXA), 0, (k) => {
        const s = k / TAXA;
        fase += (TAU * (105 + 60 * Math.exp(-s / 0.015))) / TAXA;
        const corpo = Math.sin(fase) * Math.exp(-s / 0.03);
        const x = (rnd() * 2 - 1) * Math.exp(-s / 0.004);
        return (corpo * 0.8 + madeira.passo(x) * 3) * amp * Math.min(1, k / 15);
      });
    }
  }
  function gota(ctx, o) {
    // o "ploc": uma bolha que sobe de tom depressa e some
    const rnd = fluxo(ctx, 150);
    const base = limitar(650 * o.fator, 200, 2500);
    for (let r = 0; r < o.vezes; r++) {
      const t = o.inicio + r * 0.6 + (r ? rnd() * 0.25 : 0);
      const f0 = base * (0.9 + 0.2 * rnd());
      let fase = 0;
      somar(ctx, Math.floor(t * TAXA), Math.round(0.25 * TAXA), rnd() * 0.6 - 0.3, (k) => {
        const s = k / TAXA;
        fase += (TAU * f0 * (1 + 1.6 * (1 - Math.exp(-s / 0.012)))) / TAXA;
        return Math.sin(fase) * Math.min(1, s / 0.001) * Math.exp(-s / 0.035);
      });
    }
  }
  function ruido(ctx, o) {
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const r = fluxo(ctx, 170 + lado);
      const fonte = o.cor === 'marrom' ? ruidoMarrom(r) : (o.cor === 'rosa' ? ruidoRosa(r) : () => r() * 2 - 1);
      for (let i = 0; i < ctx.n; i++) canal[i] += fonte();
    }
  }

  // v0.86.0: grilos, passos, digitação, telefone, rio e buzina
  function grilos(ctx, o) {
    // cada grilo: um tom agudo (3,8 a 5,2 kHz) em pulsos de 16 ms a cada 32 ms, 3 ou 4 por chilreio, de 1,6 a 3
    // chilreios por segundo, cada um num lugar
    const rnd = fluxo(ctx, 180);
    const quantos = 2 + Math.round(3 * o.forca);
    const len = 0.016;
    for (let g = 0; g < quantos; g++) {
      const f = limitar((3800 + 1400 * rnd()) * o.fator, 1500, 9000);
      const pan = rnd() * 1.6 - 0.8;
      const porSegundo = 1.6 + 1.4 * rnd();
      const pulsos = 3 + Math.floor(rnd() * 2);
      const amp = 0.45 + 0.55 * rnd();
      for (let t = o.inicio + rnd() / porSegundo; t < o.total; t += (0.92 + 0.16 * rnd()) / porSegundo) {
        for (let p = 0; p < pulsos; p++) {
          const fase0 = rnd() * TAU;
          somar(ctx, Math.floor((t + p * 0.032) * TAXA), Math.round(len * TAXA), pan, (k) => {
            const x = k / (len * TAXA);
            const env = Math.sin(Math.PI * x);
            return Math.sin((TAU * f * k) / TAXA + fase0) * env * env * amp;
          });
        }
      }
    }
  }
  function passos(ctx, o) {
    // cada passo: o calcanhar (um baque grave) e logo depois a sola raspando; um pé de cada lado
    const periodo = 60 / o.bpm;
    const rnd = fluxo(ctx, 190);
    for (let b = 0, t = o.inicio; t * TAXA < ctx.n; b++, t = o.inicio + b * periodo + (rnd() - 0.5) * 0.02) {
      const pan = b % 2 ? 0.3 : -0.3;
      const amp = 0.85 + 0.15 * rnd();
      const corpo = filtro('baixa', 160 + 60 * rnd());
      const r1 = fluxo(ctx, 1000 + 2 * b);
      let fase = 0;
      somar(ctx, Math.floor(t * TAXA), Math.round(0.12 * TAXA), pan, (k) => {
        const s = k / TAXA;
        fase += (TAU * (75 + 55 * Math.exp(-s / 0.02)) * o.fator) / TAXA;
        const env = Math.min(1, s / 0.003) * Math.exp(-s / 0.022);
        return (Math.sin(fase) + corpo.passo(r1() * 2 - 1) * 2) * env * amp;
      });
      const raspa = filtro('passa', 2200 + 1200 * rnd(), 0.8);
      const r2 = fluxo(ctx, 1001 + 2 * b);
      somar(ctx, Math.floor((t + 0.045) * TAXA), Math.round(0.1 * TAXA), pan, (k) => {
        const s = k / TAXA;
        return raspa.passo(r2() * 2 - 1) * Math.min(1, s / 0.006) * Math.exp(-s / 0.03) * 0.35 * amp;
      });
    }
  }
  function umaTecla(ctx, t, espaco, k, rnd) {
    // o estalo do plástico (bem curto) e o "toc" da tecla descendo; o espaço é maior e mais grave
    const r = fluxo(ctx, 2000 + k);
    const f = espaco ? 700 + 200 * rnd() : 1700 + 1500 * rnd();
    const amp = espaco ? 1 : 0.6 + 0.4 * rnd();
    const alta = filtro('alta', espaco ? 300 : 1200);
    const fase = rnd() * TAU;
    somar(ctx, Math.floor(t * TAXA), Math.round(0.04 * TAXA), rnd() * 0.5 - 0.25, (j) => {
      const s = j / TAXA;
      const estalo = alta.passo(r() * 2 - 1) * Math.exp(-s / 0.0012);
      const toc = Math.sin(TAU * f * s + fase) * Math.exp(-s / (espaco ? 0.01 : 0.004)) * Math.min(1, j / 4);
      return (estalo * 0.8 + toc * 0.6) * amp;
    });
  }
  function digitacao(ctx, o) {
    // as palavras: rajadas de 2 a 8 teclas, o espaço no fim, e de vez em quando uma pausa (pensando)
    const rnd = fluxo(ctx, 200);
    const porSegundo = TECLAS_POR_SEGUNDO[o.ritmo] || TECLAS_POR_SEGUNDO.normal;
    let t = o.inicio;
    let tecla = 0;
    while (t < o.total) {
      const palavra = 2 + Math.floor(rnd() * 7);
      for (let c = 0; c <= palavra && t < o.total; c++) {
        umaTecla(ctx, t, c === palavra, ++tecla, rnd);
        t += (0.6 + 0.8 * rnd()) / porSegundo;
      }
      if (rnd() < 0.15) t += 0.4 + 0.8 * rnd();
    }
  }
  // o telefone antigo: o martelinho bate em dois sinos, um de cada vez, 20 vezes por segundo, por 1 s ("trrrim")
  const PARCIAIS_TELEFONE = Object.freeze([[1, 1, 0.12], [2.76, 0.3, 0.05], [5.4, 0.12, 0.03]]);
  function telefone(ctx, o) {
    const sinos = [limitar(1250 * o.fator, 300, 5000), limitar(1610 * o.fator, 380, 6400)];
    for (let r = 0; r < o.vezes; r++) {
      for (let b = 0; b < 20; b++) nota(ctx, o.inicio + r * 3 + b * 0.05, sinos[b % 2], PARCIAIS_TELEFONE, 0.5, b % 2 ? 0.15 : -0.15, 0.3);
    }
  }
  function rio(ctx, o) {
    // a água correndo: um chiado médio que oscila e muitas bolhas pequenas e graves (o riacho); forte (correnteza,
    // cachoeira), mais chiado e mais grave, e as bolhas somem no meio
    for (const lado of [0, 1]) {
      const canal = lado ? ctx.R : ctx.L;
      const rosa = ruidoRosa(fluxo(ctx, 210 + lado));
      const marrom = ruidoMarrom(fluxo(ctx, 212 + lado));
      const faixa = filtro('passa', 800, 0.6);
      const varia = passeio(fluxo(ctx, 214 + lado), 1.2);
      const nivel = 0.25 + 0.75 * o.forca;
      for (let i = 0; i < ctx.n; i++) canal[i] += (faixa.passo(rosa()) * 1.6 + marrom() * 0.7 * o.forca) * nivel * (0.75 + 0.5 * varia());
    }
    const rnd = fluxo(ctx, 216);
    const porSegundo = 50 + 70 * (1 - o.forca);
    for (let t = proximo(rnd, porSegundo); t * TAXA < ctx.n; t += proximo(rnd, porSegundo)) {
      const f0 = limitar((300 + 900 * rnd()) * o.fator, 120, 4000);
      const amp = (0.05 + 0.25 * rnd() * rnd()) * (1.2 - o.forca);
      const tau = 0.012 + 0.02 * rnd();
      let fase = 0;
      somar(ctx, Math.floor(t * TAXA), Math.round(tau * 5 * TAXA), rnd() * 1.4 - 0.7, (k) => {
        const s = k / TAXA;
        fase += (TAU * f0 * (1 + 0.8 * (1 - Math.exp(-s / 0.01)))) / TAXA;
        return Math.sin(fase) * Math.min(1, s / 0.002) * Math.exp(-s / tau) * amp;
      });
    }
  }
  function buzina(ctx, o) {
    // duas cornetas numa terça maior (5:4), timbre de lata (onda quadrada um pouco abafada), sem vibrato
    const len = o.tamanho;
    const f1 = limitar(415 * o.fator, 100, 2000);
    for (let r = 0; r < o.vezes; r++) {
      const a = quadrada();
      const b = quadrada();
      const abafa = filtro('baixa', 3200);
      somar(ctx, Math.floor((o.inicio + r * (len + 0.18)) * TAXA), Math.round(len * TAXA), 0, (k) => {
        const s = k / TAXA;
        const env = Math.min(1, s / 0.01) * Math.min(1, (len - s) / 0.03);
        return abafa.passo(a(f1) + b(f1 * 1.25)) * 0.5 * env;
      });
    }
  }

  // ---------------------------------------------------------------------------
  // O catálogo. "ambiente" enche a duração; "pontual" tem o seu tamanho e se repete com "vezes" (um a cada `espaco`
  // segundos; `vezes` aqui é o padrão). "nivel" é o peso na mistura com outros; "entra" e "sai", as rampas de volume
  // (s) no começo e no fim; "inicio", quando ele começa sozinho (o primeiro tique não pode cair na rampa de 2 ms do
  // arquivo); "forca" diz se a força escrita muda o som dele sozinho. Um apelido "x|forte" já diz a força; "x|agudo",
  // a altura; "x|rosa", a cor do ruído.
  // ---------------------------------------------------------------------------
  const AMBIENTE = Object.freeze({ entra: 0.25, sai: 0.6, forca: true, inicio: 0 });
  const RITMADO = Object.freeze({ entra: 0.002, sai: 0.05, forca: false, inicio: 0.02 });
  const PONTUAL = Object.freeze({ entra: 0.002, sai: 0.03, forca: false, inicio: 0.02 });
  const def = (nome, tipo, segundos, gerar, apelidos, extra = {}) => Object.freeze({
    nome, tipo, segundos, gerar, apelidos: Object.freeze(apelidos), nivel: 1, espaco: 0, vezes: 1,
    ...(tipo === 'ambiente' ? AMBIENTE : PONTUAL), ...extra,
  });
  const EFEITOS = Object.freeze({
    chuva: def('chuva', 'ambiente', 10, chuva, ['chuva', 'chuvas', 'chuvinha|leve', 'chovendo', 'garoa|leve', 'chuvisco|leve', 'aguaceiro|forte', 'rain'], { nivel: 0.75 }),
    trovao: def('trovão', 'ambiente', 7, trovao, ['trovao', 'trovoes', 'trovoada', 'trovejando', 'raio', 'raios', 'thunder'], { entra: 0.002, inicio: 0.05 }),
    vento: def('vento', 'ambiente', 10, vento, ['vento', 'ventos', 'ventania|forte', 'brisa|leve', 'wind'], { nivel: 0.55 }),
    mar: def('mar', 'ambiente', 20, mar, ['mar', 'ondas', 'onda', 'praia', 'oceano', 'ressaca|forte', 'ocean', 'waves', 'sea'], { nivel: 0.8 }),
    fogueira: def('fogueira', 'ambiente', 10, fogueira, ['fogueira', 'fogo', 'lareira', 'brasa', 'brasas', 'crepitar', 'crepitando', 'fire', 'campfire'], { nivel: 0.7 }),
    sino: def('sino', 'pontual', 4.5, sino, ['sino', 'sinos', 'badalada', 'badaladas', 'sininho|agudo', 'bell'], { espaco: 1.6, sai: 0.3 }),
    campainha: def('campainha', 'pontual', 2.8, campainha, ['campainha', 'ding dong', 'dim dom', 'interfone', 'doorbell'], { espaco: 2.2, sai: 0.3 }),
    notificacao: def('notificação', 'pontual', 1, notificacao, ['notificacao', 'notificacoes', 'mensagem chegando', 'plim', 'notification', 'chime'], { espaco: 0.9 }),
    bip: def('bip', 'pontual', 0.35, bip, ['bip', 'bips', 'bipe', 'beep'], { espaco: 0.32 }),
    alarme: def('alarme', 'ambiente', 4, alarme, ['alarme', 'despertador', 'alarm'], { nivel: 0.8, ...RITMADO }),
    sirene: def('sirene', 'ambiente', 6, sirene, ['sirene', 'ambulancia', 'viatura', 'siren'], { nivel: 0.8, ...RITMADO, sai: 0.4 }),
    laser: def('laser', 'pontual', 0.45, laser, ['laser', 'raio laser', 'pew', 'blaster'], { espaco: 0.32 }),
    moeda: def('moeda', 'pontual', 0.55, moeda, ['moeda', 'moedas', 'moedinha', 'coin'], { espaco: 0.45 }),
    pulo: def('pulo', 'pontual', 0.36, pulo, ['pulo', 'pular', 'salto', 'jump'], { espaco: 0.38 }),
    explosao: def('explosão', 'pontual', 3, explosao, ['explosao', 'explosoes', 'bomba', 'estouro', 'boom', 'fogos de artificio', 'rojao', 'explosion'], { espaco: 1.8, sai: 0.3, forca: true }),
    aplausos: def('aplausos', 'ambiente', 6, aplausos, ['aplausos', 'aplauso', 'palmas', 'plateia', 'applause'], { nivel: 0.8 }),
    relogio: def('relógio', 'ambiente', 6, relogio, ['relogio', 'tique taque', 'tic tac', 'tictac', 'tique', 'clock', 'ticking'], { nivel: 0.9, ...RITMADO }),
    coracao: def('coração', 'ambiente', 6, coracao, ['coracao', 'batimento', 'batimentos', 'batida do coracao', 'batidas do coracao', 'heartbeat', 'pulsacao'], RITMADO),
    passaros: def('pássaros', 'ambiente', 12, passaros, ['passaros', 'passaro', 'passarinho', 'passarinhos', 'aves', 'canto dos passaros', 'birds'], { nivel: 0.6 }),
    clique: def('clique', 'pontual', 0.15, clique, ['clique', 'cliques', 'click', 'clic', 'estalo'], { espaco: 0.12 }),
    whoosh: def('whoosh', 'pontual', 1, whoosh, ['whoosh', 'swoosh', 'woosh', 'swish', 'vush', 'transicao'], { espaco: 1.15 }),
    porta: def('batida na porta', 'pontual', 0.75, porta, ['batida na porta', 'batidas na porta', 'bater na porta', 'batendo na porta', 'toc toc', 'toc', 'knock'], { espaco: 0.2, vezes: 3 }),
    gota: def('gota', 'pontual', 0.4, gota, ['gota', 'gotas', 'goteira', 'drop'], { espaco: 0.6 }),
    grilos: def('grilos', 'ambiente', 10, grilos, ['grilos', 'grilo', 'cri cri', 'cricri', 'crickets', 'cricket'], { nivel: 0.6 }),
    passos: def('passos', 'ambiente', 6, passos, ['passos', 'passo', 'pisadas', 'pisando', 'caminhando', 'andando', 'footsteps', 'steps'], { nivel: 0.9, ...RITMADO }),
    digitacao: def('digitação', 'ambiente', 8, digitacao, ['digitacao', 'digitando', 'teclado', 'teclando', 'teclas', 'typing', 'keyboard'], { nivel: 0.8, ...RITMADO }),
    telefone: def('telefone', 'pontual', 1.3, telefone, ['telefone tocando', 'telefone antigo', 'telefone', 'trim', 'ring', 'phone', 'telephone'], { espaco: 3, vezes: 2, sai: 0.3 }),
    rio: def('rio', 'ambiente', 12, rio, ['rio', 'riacho|leve', 'corrego|leve', 'agua corrente', 'agua correndo', 'cachoeira|forte', 'cascata|forte', 'correnteza|forte', 'stream', 'river', 'waterfall|forte'], { nivel: 0.7 }),
    buzina: def('buzina', 'pontual', 0.5, buzina, ['buzina', 'buzinada', 'buzinando', 'fom fom', 'bi bi', 'horn', 'car horn'], { espaco: 0.63 }),
    ruido: def('ruído', 'ambiente', 10, ruido, ['ruido branco|branco', 'ruido rosa|rosa', 'ruido marrom|marrom', 'ruido castanho|marrom', 'white noise|branco', 'pink noise|rosa', 'brown noise|marrom', 'ruido', 'chiado', 'estatica'], { nivel: 0.5, forca: false }),
  });
  // nomes que viram mais de um efeito
  const COMBINACOES = Object.freeze({ tempestade: ['chuva|forte', 'vento', 'trovao'], temporal: ['chuva|forte', 'vento', 'trovao'], storm: ['chuva|forte', 'vento', 'trovao'] });
  const CORES = Object.freeze(['branco', 'rosa', 'marrom']);
  const FORTE = new Set(['forte', 'fortes', 'intensa', 'intenso', 'pesada', 'pesado', 'alta', 'alto', 'grande', 'enorme', 'violenta', 'violento', 'torrencial', 'agitado', 'agitada', 'revolto', 'revolta', 'heavy', 'strong', 'loud', 'big']);
  const FRACA = new Set(['fraca', 'fraco', 'leve', 'leves', 'suave', 'suaves', 'fina', 'fino', 'baixa', 'baixo', 'pouca', 'pouco', 'distante', 'longe', 'pequena', 'pequeno', 'calmo', 'calma', 'tranquilo', 'tranquila', 'light', 'soft', 'gentle', 'small']);
  const MUITO = new Set(['muito', 'muita', 'bem', 'super', 'very']);
  const LIGACAO = new Set(['e', 'com', 'mais', 'and', 'with', 'de', 'do', 'da', 'no', 'na', 'em', 'um', 'uma']);
  const ACELERADO = new Set(['acelerado', 'acelerada', 'rapido', 'rapida', 'rapidos', 'rapidas', 'disparado', 'disparada', 'correndo', 'apressado', 'apressada', 'apressados']);
  const CALMO = new Set(['calmo', 'calma', 'lento', 'lenta', 'lentos', 'lentas', 'devagar', 'devagarinho', 'repouso', 'dormindo', 'tranquilo', 'tranquila']);
  const FORCA = Object.freeze({ forte: 0.85, leve: 0.25 });
  const BPM_DO_CORACAO = Object.freeze({ acelerado: 120, calmo: 55, normal: 70 });
  const BPM_DOS_PASSOS = Object.freeze({ acelerado: 170, calmo: 80, normal: 110 }); // correndo, devagar, andando
  const TECLAS_POR_SEGUNDO = Object.freeze({ acelerado: 11, calmo: 4, normal: 7 });
  /** O andamento de quem tem um (coração, passos, relógio): o pedido ou o do ritmo escrito. */
  const bpmDe = (id, plano) => (id === 'coracao' ? BPM_DO_CORACAO[plano.ritmo] || BPM_DO_CORACAO.normal
    : (id === 'passos' ? BPM_DOS_PASSOS[plano.ritmo] || BPM_DOS_PASSOS.normal : 60));

  // os apelidos já normalizados, do maior para o menor (o mais longo ganha: "raio laser" é laser, não trovão)
  const APELIDOS = (() => {
    const lista = [];
    for (const [id, e] of Object.entries(EFEITOS)) for (const a of e.apelidos) { const [t, marca] = a.split('|'); lista.push({ id, t, marca, palavras: t.split(' ').length }); }
    for (const [t, partes] of Object.entries(COMBINACOES)) lista.push({ id: null, t, partes, palavras: 1 });
    return lista.sort((a, b) => b.palavras - a.palavras || b.t.length - a.t.length);
  })();

  /** Distância de edição (Levenshtein), para sugerir "trovão" a quem escreveu "trovao" errado. */
  function distancia(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return d[a.length][b.length];
  }
  /** O efeito mais perto de uma palavra escrita errado ("trvao" -> "trovão"); só o nosso nome volta, nunca o texto. */
  function sugerir(tokens) {
    let melhor = null;
    for (const tok of tokens) {
      if (tok.length < 4 || tok.length > 20) continue;
      for (const a of APELIDOS) {
        if (a.palavras !== 1 || a.t.length < 4) continue;
        const d = distancia(tok, a.t);
        if (d <= (a.t.length >= 7 ? 2 : 1) && (!melhor || d < melhor.d)) melhor = { d, nome: a.id ? EFEITOS[a.id].nome : a.t };
      }
    }
    return melhor && melhor.nome;
  }
  const nomesDosEfeitos = () => [...Object.values(EFEITOS).map((e) => e.nome), 'tempestade (chuva, vento e trovão)'].join(', ');

  /** A força escrita perto de um efeito: depois ("chuva forte", "vento muito fraco") ou antes ("uma leve brisa"). */
  function forcaPerto(t, ini, fim, usadas) {
    const ler = (i) => {
      if (usadas.has(i)) return null;
      const muito = i > 0 && MUITO.has(t[i - 1]);
      if (FORTE.has(t[i])) { usadas.add(i); return muito ? 0.97 : 0.85; }
      if (FRACA.has(t[i])) { usadas.add(i); return muito ? 0.1 : 0.25; }
      return null;
    };
    for (let i = fim; i < Math.min(t.length, fim + 3); i++) {
      if (LIGACAO.has(t[i])) break;
      const f = ler(i);
      if (f !== null) return f;
    }
    for (let i = ini - 1; i >= Math.max(0, ini - 2); i--) {
      if (LIGACAO.has(t[i])) break;
      const f = ler(i);
      if (f !== null) return f;
    }
    // "muita chuva": sem forte nem fraca, o "muito" logo antes já diz
    if (ini > 0 && MUITO.has(t[ini - 1]) && !usadas.has(ini - 1)) { usadas.add(ini - 1); return FORCA.forte; }
    return null;
  }

  /**
   * A descrição -> o plano: { efeitos: [{ id, forca, vezes, cor }], segundos (pedido ou null), fator, bpm, ritmo,
   * semente, avisos }. `segundos` e `semente` de fora ganham dos do texto. Lança um erro claro quando não acha nenhum
   * efeito; o erro nunca repete o texto da pessoa (só os nossos nomes).
   */
  function entenderEfeito(descricao, { segundos, semente } = {}) {
    const norm = normalizar(descricao);
    if (!norm) throw new Error('descreva o som (ex.: "chuva forte com trovão, 20 segundos").');
    const t = norm.split(' ');
    const avisos = [];
    // os efeitos citados, sem sobreposição (o apelido mais longo ganha)
    const ocupado = new Array(t.length).fill(false);
    const achados = [];
    for (const a of APELIDOS) {
      const w = a.t.split(' ');
      for (let i = 0; i + w.length <= t.length; i++) {
        if (w.some((x, k) => t[i + k] !== x || ocupado[i + k])) continue;
        for (let k = 0; k < w.length; k++) ocupado[i + k] = true;
        achados.push({ ...a, ini: i, fim: i + w.length, efeitos: [] });
      }
    }
    achados.sort((a, b) => a.ini - b.ini);
    if (!achados.length) {
      const s = sugerir(t);
      throw new Error(`não reconheci nenhum efeito na descrição${s ? ` (quis dizer "${s}"?)` : ''}. Sem IA, sei fazer: ${nomesDosEfeitos()}.`);
    }
    const usadas = new Set();
    const efeitos = [];
    // cada citação vira um efeito (uma "tempestade", três); a mesma palavra seguida ("bip bip bip", "toc toc toc")
    // vira repetições do mesmo
    for (const a of achados) {
      const partes = a.partes || [a.marca ? `${a.id}|${a.marca}` : a.id];
      const seguidas = a.t === 'toc toc' ? 2 : 1;
      for (const parte of partes) {
        const [id, marca] = parte.split('|');
        const d = EFEITOS[id];
        let e = efeitos.find((x) => x.id === id);
        if (e) {
          if (!a.partes && d.tipo === 'pontual' && e.fim === a.ini) { e.vezes = (e.vezes || 1) + seguidas; e.fim = a.fim; }
          if (!a.efeitos.includes(e)) a.efeitos.push(e);
          continue;
        }
        e = { id, fim: a.fim, forca: null, vezes: seguidas > 1 ? seguidas : null, cor: null, agudo: false, porTexto: false };
        if (marca === 'forte' || marca === 'leve') e.forca = FORCA[marca];
        else if (marca === 'agudo') e.agudo = true;
        else if (CORES.includes(marca)) e.cor = marca;
        // "3 bips", "duas badaladas", "3 trovões": o número logo antes
        const antes = a.ini > 0 && !a.partes ? numero(t[a.ini - 1]) : null;
        if ((d.tipo === 'pontual' || id === 'trovao') && antes !== null && Number.isInteger(antes) && antes >= 1) { e.vezes = antes; usadas.add(a.ini - 1); }
        efeitos.push(e);
        a.efeitos.push(e);
      }
    }
    // a força escrita perto de cada citação vale para os efeitos dela; a que sobrar, para os que não têm nenhuma
    for (const a of achados) {
      const f = forcaPerto(t, a.ini, a.fim, usadas);
      if (f === null) continue;
      for (const e of a.efeitos) if (!e.porTexto) { e.forca = f; e.porTexto = true; }
    }
    let geral = null;
    for (let i = 0; i < t.length && geral === null; i++) {
      if (usadas.has(i)) continue;
      if (FORTE.has(t[i])) geral = i > 0 && MUITO.has(t[i - 1]) ? 0.97 : FORCA.forte;
      else if (FRACA.has(t[i])) geral = i > 0 && MUITO.has(t[i - 1]) ? 0.1 : FORCA.leve;
    }
    if (efeitos.length > MAX_JUNTOS) { avisos.push(`até ${MAX_JUNTOS} efeitos juntos: usei os ${MAX_JUNTOS} primeiros.`); efeitos.length = MAX_JUNTOS; }
    // repetições, andamento, grave/agudo e a duração
    const vezes = lerVezes(norm);
    let foraDasVezes = false;
    for (const e of efeitos) {
      const d = EFEITOS[e.id];
      if (e.forca === null) e.forca = geral === null ? 0.5 : geral;
      if (e.vezes === null && vezes !== null && (d.tipo === 'pontual' || e.id === 'trovao')) e.vezes = vezes;
      if (e.vezes !== null && !(e.vezes >= 1 && e.vezes <= MAX_VEZES)) { foraDasVezes = true; e.vezes = limitar(Math.round(e.vezes) || 1, 1, MAX_VEZES); }
      if (e.vezes === null && d.vezes > 1) e.vezes = d.vezes;
      if (e.id === 'ruido' && !e.cor) e.cor = 'branco';
    }
    if (foraDasVezes) avisos.push(`de 1 a ${MAX_VEZES} vezes: usei o mais perto.`);
    const temGrave = t.includes('grave') || t.includes('graves');
    const temAgudo = t.includes('agudo') || t.includes('aguda') || t.includes('agudos') || efeitos.some((e) => e.agudo);
    const fator = temGrave && !temAgudo ? 0.5 : (temAgudo && !temGrave ? 2 : 1);
    let bpm = lerBpm(norm);
    if (bpm !== null && (bpm < BPM[0] || bpm > BPM[1])) { avisos.push(`o bpm vai de ${BPM[0]} a ${BPM[1]}: usei o mais perto.`); bpm = limitar(bpm, BPM[0], BPM[1]); }
    let pedidos = segundos !== undefined && segundos !== null ? numeroDe(segundos) : lerSegundos(norm);
    if (pedidos !== null && !Number.isFinite(pedidos)) pedidos = null;
    if (pedidos !== null && (pedidos < MIN_SEGUNDOS || pedidos > MAX_SEGUNDOS)) {
      pedidos = limitar(pedidos, MIN_SEGUNDOS, MAX_SEGUNDOS);
      avisos.push(`um efeito tem de ${textoDeSegundos(MIN_SEGUNDOS)} a ${MAX_SEGUNDOS} segundos: usei ${textoDeSegundos(pedidos)}.`);
    }
    const ritmo = t.some((x) => ACELERADO.has(x)) ? 'acelerado' : (t.some((x) => CALMO.has(x)) ? 'calmo' : null);
    return {
      efeitos: efeitos.map(({ id, forca, vezes: v, cor }) => ({ id, forca, vezes: v, cor })),
      segundos: pedidos,
      fator,
      bpm,
      ritmo,
      semente: semente === undefined || semente === null ? sementeDoTexto(norm) : (numeroDe(semente) >>> 0),
      avisos,
    };
  }

  /** Um efeito do plano, conferido (o plano pode vir de fora: sintetizarEfeito é exportado). */
  function conferirEfeito(e) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !Object.prototype.hasOwnProperty.call(EFEITOS, e.id)) throw new Error('plano de efeito inválido.');
    const d = EFEITOS[e.id];
    const f = numeroDe(e.forca);
    const v = numeroDe(e.vezes);
    const forca = Number.isFinite(f) ? limitar(f, 0, 1) : 0.5;
    const vezes = Number.isFinite(v) && v >= 1 ? limitar(Math.round(v), 1, MAX_VEZES) : d.vezes;
    return { d, id: e.id, forca, vezes, pedidas: Number.isFinite(v) && v >= 1, cor: CORES.includes(e.cor) ? e.cor : 'branco' };
  }

  /** O tamanho de um efeito sozinho, em segundos: o padrão (ambiente) ou o das repetições (pontual). */
  function tamanhoNatural(e) {
    const { d, id, forca, vezes, pedidas } = conferirEfeito(e);
    if (d.tipo === 'ambiente') return id === 'trovao' && pedidas ? Math.max(d.segundos, vezes * 6) : d.segundos;
    if (id === 'bip') return vezes > 1 ? (vezes - 1) * 0.32 + 0.25 : 0.35;
    if (id === 'explosao') return (vezes - 1) * d.espaco + 2.5 + 2 * forca;
    return (vezes - 1) * d.espaco + d.segundos;
  }

  /** A duração do plano, sem sintetizar: a pedida, ou o maior tamanho natural dos efeitos; entre os limites. */
  function duracaoDoPlano(plano) {
    const lista = plano && plano.efeitos;
    if (!Array.isArray(lista) || !lista.length || lista.length > MAX_JUNTOS) throw new Error('plano de efeito inválido.');
    const pedidos = numeroDe(plano.segundos);
    const temPedido = Number.isFinite(pedidos);
    return limitar(temPedido ? pedidos : Math.max(...lista.map(tamanhoNatural)), MIN_SEGUNDOS, MAX_SEGUNDOS);
  }

  /** Rampas de volume em cosseno: `entra` segundos no começo e `sai` segundos no fim. */
  function rampas(L, R, entra, sai) {
    const n = L.length;
    const a = Math.min(Math.round(entra * TAXA), Math.floor(n / 4));
    for (let i = 0; i < a; i++) { const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / a); L[i] *= g; R[i] *= g; }
    const b = Math.min(Math.round(sai * TAXA), Math.floor(n / 3));
    for (let i = 0; i < b; i++) { const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / b); L[n - 1 - i] *= g; R[n - 1 - i] *= g; }
  }

  /**
   * O plano -> o som: { canais: [L, R], taxa, segundos }. Cada efeito é feito à parte, com as suas rampas e no seu
   * próprio pico, e entra na mistura com o seu peso (e a força escrita); o resultado passa pelo acabamento (sem DC,
   * começo e fim em zero, pico em -1 dBFS).
   */
  function sintetizarEfeito(plano) {
    const total = duracaoDoPlano(plano);
    const efeitos = plano.efeitos.map(conferirEfeito);
    const sozinho = efeitos.length === 1;
    const n = Math.max(1, Math.round(total * TAXA));
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const fator = [0.5, 1, 2].includes(plano.fator) ? plano.fator : 1;
    const bpmPedido = Number.isFinite(numeroDe(plano.bpm)) ? limitar(numeroDe(plano.bpm), BPM[0], BPM[1]) : null;
    const semente = numeroDe(plano.semente) >>> 0;
    const temAmbiente = efeitos.some((e) => e.d.tipo === 'ambiente');
    efeitos.forEach((e, k) => {
      const { d } = e;
      const ctx = { n, L: new Float32Array(n), R: new Float32Array(n), semente: (semente + Math.imul(k + 1, 0x85ebca6b)) >>> 0 };
      // junto de um som de ambiente, o pontual (e o trovão) entra um pouco depois do começo
      const depois = !sozinho && temAmbiente && k > 0 && (d.tipo === 'pontual' || e.id === 'trovao');
      const inicio = depois ? Math.min(total * 0.15, 2) : Math.min(d.inicio, total / 4);
      const bpm = bpmPedido || bpmDe(e.id, plano);
      // o bip, o whoosh e a buzina sozinhos, de uma vez, têm o tamanho pedido
      const umSo = sozinho && e.vezes === 1 && plano.segundos !== null && plano.segundos !== undefined;
      const tamanho = e.id === 'bip' ? (e.vezes > 1 ? 0.18 : (umSo ? Math.max(0.03, total - 0.04) : 0.3))
        : (e.id === 'whoosh' ? (umSo ? Math.max(0.15, total - 0.05) : 1)
          : (e.id === 'buzina' ? (umSo ? Math.max(0.1, total - 0.05) : 0.45) : 0));
      d.gerar(ctx, { forca: e.forca, fator, bpm, ritmo: plano.ritmo, vezes: e.vezes, vezesPedidas: e.pedidas ? e.vezes : null, inicio, tamanho, cor: e.cor, total });
      rampas(ctx.L, ctx.R, d.entra, d.sai);
      // sozinho, o acabamento põe o pico no lugar; misturado, cada um entra pelo seu trecho mais alto de 50 ms (não
      // pelo pico de uma amostra: um tique de relógio e uma batida de coração no mesmo pico soam muito diferentes)
      const alto = sozinho ? 1 : volumeCurto(ctx.L, ctx.R);
      if (!Number.isFinite(alto)) throw new Error('o efeito saiu com um valor inválido (é um defeito do gemini-code).');
      if (alto === 0) return; // nada dele coube na duração (um pontual que começaria depois do fim)
      const g = sozinho ? 1 : (d.nivel * (0.6 + 0.8 * e.forca)) / alto;
      for (let i = 0; i < n; i++) { L[i] += ctx.L[i] * g; R[i] += ctx.R[i] * g; }
    });
    acabamento(L, R);
    return { canais: [L, R], taxa: TAXA, segundos: n / TAXA };
  }

  /** O volume do trecho mais alto de 50 ms (RMS dos dois canais, de 25 em 25 ms). */
  function volumeCurto(L, R) {
    const w = Math.round(0.05 * TAXA);
    const n = L.length;
    if (n <= w) { let s = 0; for (let i = 0; i < n; i++) s += L[i] * L[i] + R[i] * R[i]; return Math.sqrt(s / (2 * n)); }
    let maior = 0;
    for (let ini = 0; ini + w <= n; ini += w >> 1) {
      let s = 0;
      for (let i = ini; i < ini + w; i++) s += L[i] * L[i] + R[i] * R[i];
      if (!(s <= maior)) maior = s; // NaN passa e aparece no Number.isFinite de quem chamou
    }
    return Math.sqrt(maior / (2 * w));
  }

  /**
   * Um limitador com 5 ms de antecipação: baixa só os picos raros (o 0,1% de amostras mais alto, no máximo 6 dB), e
   * o resto sobe junto na normalização. Um pingo de chuva ou uma palma que coincidem não decidem mais o volume de
   * tudo; um tom (bip, sirene) tem os picos largos e não muda.
   */
  function limitador(L, R) {
    const n = L.length;
    let pico = 0;
    for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(L[i]), Math.abs(R[i]));
    if (!(pico > 0) || !Number.isFinite(pico)) return;
    const caixas = new Uint32Array(1024);
    for (let i = 0; i < n; i++) caixas[Math.min(1023, Math.floor((Math.max(Math.abs(L[i]), Math.abs(R[i])) / pico) * 1024))]++;
    let acima = 0;
    let k = 1023;
    while (k > 0 && acima + caixas[k] <= n * 0.001) acima += caixas[k--];
    const limiar = pico * Math.max(0.5, (k + 1) / 1024);
    if (limiar >= pico) return;
    // o ganho que cada amostra precisa; o menor dos próximos `la` (a antecipação); a média dos últimos `la` (a
    // descida suave, que chega no ganho certo quando o pico chega); e a volta devagar (~60 ms)
    const la = Math.round(0.005 * TAXA);
    const precisa = new Float32Array(n + la).fill(1);
    for (let i = 0; i < n; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > limiar) precisa[i] = limiar / v; }
    const menor = new Float32Array(n);
    const fila = new Int32Array(n + la);
    let a = 0;
    let b = 0;
    for (let j = 0; j < n + la; j++) {
      while (b > a && precisa[fila[b - 1]] >= precisa[j]) b--;
      fila[b++] = j;
      const i = j - la;
      if (i >= 0) { while (fila[a] < i) a++; menor[i] = precisa[fila[a]]; }
    }
    const volta = 1 - Math.exp(-1 / (0.06 * TAXA));
    let soma = la + 1;
    let g = 1;
    for (let i = 0; i < n; i++) {
      soma += menor[i] - (i > la ? menor[i - la - 1] : 1);
      const media = soma / (la + 1);
      g = media < g ? media : g + (media - g) * volta;
      L[i] *= g;
      R[i] *= g;
    }
  }

  /** Tira o nível DC (passa-alta em ~10 Hz), põe o começo e o fim em zero e o pico em -1 dBFS. */
  function acabamento(L, R) {
    const n = L.length;
    const a = 1 - (TAU * 10) / TAXA;
    for (const c of [L, R]) {
      let x1 = 0;
      let y1 = 0;
      for (let i = 0; i < n; i++) { const y = c[i] - x1 + a * y1; x1 = c[i]; y1 = y; c[i] = y; }
    }
    rampas(L, R, 0.002, 0.01);
    limitador(L, R);
    let pico = 0;
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(L[i]) || !Number.isFinite(R[i])) throw new Error('o efeito saiu com um valor inválido (é um defeito do gemini-code).');
      pico = Math.max(pico, Math.abs(L[i]), Math.abs(R[i]));
    }
    if (!(pico > 1e-6)) throw new Error('o efeito saiu mudo: com essa duração, nada dele coube (tente uma duração maior).');
    const g = PICO / pico;
    for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
  }

  /** 0.35 -> "0,35"; 4.5 -> "4,5"; 7 -> "7"; 20.4 -> "20". */
  function textoDeSegundos(s) {
    const casas = s < 1 ? 100 : (s < 10 ? 10 : 1);
    return String(Math.round(s * casas) / casas).replace('.', ',');
  }

  /** "forte"/"leve" só quando a força muda o som (sozinho, nos de ambiente e na explosão; misturado, no volume). */
  function marcaDaForca(e, misturado) {
    if (!EFEITOS[e.id].forca && !misturado) return '';
    return e.forca >= 0.8 ? 'forte' : (e.forca <= 0.3 ? 'leve' : '');
  }

  /** "chuva forte + vento + trovão, 20 s": o que foi feito, para a pessoa conferir. */
  function textoDoPlano(plano, segundos) {
    const misturado = plano.efeitos.length > 1;
    const partes = plano.efeitos.map((e) => {
      const extra = [e.id === 'ruido' ? e.cor : '', marcaDaForca(e, misturado), e.vezes > 1 ? `${e.vezes} vezes` : ''];
      return [EFEITOS[e.id].nome, ...extra].filter(Boolean).join(' ');
    });
    const extras = [];
    if (plano.fator === 0.5) extras.push('grave');
    if (plano.fator === 2) extras.push('agudo');
    const comBatida = plano.efeitos.find((e) => e.id === 'coracao' || e.id === 'passos' || e.id === 'relogio');
    if (comBatida) extras.push(`${plano.bpm || bpmDe(comBatida.id, plano)} bpm`);
    if (plano.ritmo && plano.efeitos.some((e) => e.id === 'digitacao')) extras.push(plano.ritmo === 'acelerado' ? 'rápida' : 'devagar');
    return `${partes.join(' + ')}${extras.length ? ` (${extras.join(', ')})` : ''}, ${textoDeSegundos(segundos)} s`;
  }

  /** Um nome para o arquivo: "chuva forte vento trovao" (o arquivos.js tira o resto). */
  function nomeDoPlano(plano) {
    const misturado = plano.efeitos.length > 1;
    return plano.efeitos.map((e) => [EFEITOS[e.id].nome, e.id === 'ruido' ? e.cor : '', marcaDaForca(e, misturado)].filter(Boolean).join(' ')).join(' ');
  }

  /** A descrição -> o WAV (bytes), o som, o plano, o texto do que foi feito e um nome de arquivo. */
  function wavDoEfeito(descricao, { segundos, semente } = {}) {
    const plano = entenderEfeito(descricao, { segundos, semente });
    const som = sintetizarEfeito(plano);
    const N = pecas.musica();
    if (!N) throw new Error('falta o musica-nucleo.js (carregue-o antes deste arquivo).');
    return { bytes: N.wav(som), som, plano, segundos: som.segundos, entendido: textoDoPlano(plano, som.segundos), nome: nomeDoPlano(plano) };
  }

  return Object.freeze({
    EFEITOS, COMBINACOES, TAXA, MIN_SEGUNDOS, MAX_SEGUNDOS, MAX_VEZES, MAX_JUNTOS, PICO,
    entenderEfeito, duracaoDoPlano, sintetizarEfeito, textoDoPlano, nomeDoPlano, wavDoEfeito, nomesDosEfeitos,
  });
});
