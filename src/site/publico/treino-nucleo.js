/* treino-nucleo.js (v0.66.0) — o núcleo do modo treino do gemini-code: a sessão (os blocos com tempo, as séries de
 * trabalho e descanso, os lembretes de segurança), a validação de tudo o que vem de fora (a página, a IA, um arquivo),
 * a linha do tempo do modo ao vivo (em que bloco, série e segundo o treino está), o que a voz anuncia e a escala de
 * esforço (PSE) do registro. Puro: sem DOM. Roda no navegador (window.TreinoNucleo) e no Node (require), e é testado
 * no Node. Nada de fora passa sem o validador: números com limite, textos sem controles, só os campos conhecidos. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.TreinoNucleo = api;
})(globalThis, function () {
  'use strict';

  const LIMITES = Object.freeze({
    blocos: 24, titulo: 100, nome: 80, texto: 1500, rotulo: 60, lembretes: 8, lembrete: 300,
    segundos: Object.freeze([10, 7200]), minutos: Object.freeze([1, 120]), vezes: Object.freeze([1, 30]),
    trabalho: Object.freeze([5, 3600]), descanso: Object.freeze([0, 1800]), total: 4 * 3600,
    jogadores: Object.freeze([1, 60]), goleiros: Object.freeze([0, 10]), agua: Object.freeze([0, 60]),
    extra: 30 * 60, // o "+1 min" do modo ao vivo: no máximo 30 minutos a mais num mesmo trecho
  });
  const FASES = Object.freeze({
    aquecimento: 'Aquecimento', principal: 'Exercício principal', jogo: 'Jogo', final: 'Volta à calma', pausa: 'Pausa', livre: 'Bloco',
  });
  // as duas linhas de segurança que todo treino leva (src/futebol.js usa estas mesmas)
  const LEMBRETES_FIXOS = Object.freeze([
    'Água à vontade e pausa para hidratar a cada 15–20 minutos (no calor forte, mais vezes e na sombra).',
    'Dor que não passa, pancada na cabeça ou tontura: tire do treino e procure avaliação médica — na dúvida, fora.',
  ]);
  // a percepção de esforço da sessão (a escala CR-10 de Borg, como Foster usa para a carga: PSE x minutos)
  const PSE = Object.freeze(['Repouso', 'Muito, muito fácil', 'Fácil', 'Moderado', 'Um pouco difícil', 'Difícil', '', 'Muito difícil', '', '', 'Máximo']);
  const AGUA_PADRAO = 15;

  // ---- academia (v0.66.0): o treino por séries, repetições e carga
  const LIMITES_ACADEMIA = Object.freeze({
    exercicios: 20, series: Object.freeze([1, 10]), reps: Object.freeze([1, 100]), carga: Object.freeze([0, 500]),
    descanso: Object.freeze([0, 600]), tempo: Object.freeze([5, 3600]), texto: 600, segundosPorSerie: 40,
  });
  const GRUPOS = Object.freeze({
    peito: 'Peito', costas: 'Costas', ombros: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps', pernas: 'Pernas',
    posterior: 'Posterior de coxa', gluteos: 'Glúteos', panturrilha: 'Panturrilha', abdomen: 'Abdômen e core',
    cardio: 'Cardio', corpo: 'Corpo todo', alongamento: 'Alongamento',
  });
  // as linhas de segurança de todo treino de academia (ninguém tira)
  const LEMBRETES_ACADEMIA = Object.freeze([
    'Aqueça antes (5 a 10 minutos de cardio leve) e comece leve: a técnica vem antes da carga.',
    'Dor aguda (não a queimação do músculo), tontura, falta de ar fora do normal ou dor no peito: pare na hora. Com pressão alta, problema de coração, lesão ou gravidez, treine só com liberação médica.',
    'A carga certa deixa 1 ou 2 repetições "na reserva" no fim da série, sem perder a técnica. Na dúvida, peça para um profissional de educação física olhar o movimento.',
  ]);

  // controles C0/C1 (menos \t, \n e \r, tratados à parte), de largura zero e de direção (bidi)
  // eslint-disable-next-line no-control-regex
  const CONTROLES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto vindo de
  // um JSON dava "[object Object]" no resultado, ou quebrava com o erro interno do V8)
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  // o mesmo para números: só número ou texto ("12", "7,5"); o resto é NaN (Number() de um objeto também quebrava)
  const numeroDe = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.trim().replace(',', '.')) : NaN);
  /** Numa linha só, sem controles, espaços juntados, cortado em `max`. */
  function linha(t, max) {
    return comoTexto(t).replace(CONTROLES, ' ').replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  /** Várias linhas (no máximo uma em branco seguida), sem controles, cortado em `max`. */
  function texto(t, max) {
    return comoTexto(t).replace(/\r\n?/g, '\n').replace(CONTROLES, ' ').replace(/\t/g, ' ')
      .split('\n').map((l) => l.replace(/ {2,}/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  }
  const vazio = (v) => v === undefined || v === null || v === '';
  /** Um número inteiro dentro de [min, max] (aceita "12" e "12,0"); fora disso, um erro que diz o que vale. */
  function inteiro(v, rotulo, faixa, padrao) {
    if (vazio(v)) {
      if (padrao === undefined) throw new Error(`falta ${rotulo}`);
      return padrao;
    }
    const n = numeroDe(v);
    if (!Number.isFinite(n)) throw new Error(`${rotulo} precisa ser um número`);
    const r = Math.round(n);
    if (r < faixa[0] || r > faixa[1]) throw new Error(`${rotulo}: de ${faixa[0]} a ${faixa[1]}`);
    return r;
  }
  /** A PSE: de 0 a 10, de meio em meio ponto. */
  function lerPse(v, rotulo = 'a PSE') {
    const n = numeroDe(v);
    if (vazio(v) || !Number.isFinite(n) || n < 0 || n > 10) throw new Error(`${rotulo} vai de 0 a 10`);
    return Math.round(n * 2) / 2;
  }
  const temCampo = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function validarBloco(b, i) {
    const n = `bloco ${i + 1}`;
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error(`${n}: precisa ser um objeto`);
    const nome = linha(b.nome, LIMITES.nome);
    if (!nome) throw new Error(`${n}: falta o nome`);
    const fase = typeof b.fase === 'string' && temCampo(FASES, b.fase) ? b.fase : 'livre';
    let segundos;
    let series = null;
    if (!vazio(b.series)) {
      const s = b.series;
      if (typeof s !== 'object' || Array.isArray(s)) throw new Error(`${n}: "series" precisa ser { vezes, trabalho, descanso }`);
      const vezes = inteiro(s.vezes, `${n}: quantas vezes`, LIMITES.vezes);
      const trabalho = inteiro(s.trabalho, `${n}: o tempo de cada série (segundos)`, LIMITES.trabalho);
      const descanso = inteiro(s.descanso, `${n}: o descanso (segundos)`, LIMITES.descanso, 0);
      segundos = vezes * trabalho + (vezes - 1) * descanso;
      if (vezes > 1) series = { vezes, trabalho, descanso };
    } else if (!vazio(b.segundos)) segundos = inteiro(b.segundos, `${n}: o tempo (segundos)`, LIMITES.segundos);
    else segundos = inteiro(b.minutos, `${n}: o tempo (minutos)`, LIMITES.minutos) * 60;
    if (segundos < LIMITES.segundos[0] || segundos > LIMITES.segundos[1]) throw new Error(`${n}: o tempo vai de ${LIMITES.segundos[0]} segundos a ${LIMITES.segundos[1] / 60} minutos`);
    const out = { nome, fase, segundos };
    if (series) out.series = series;
    const t = texto(b.texto, LIMITES.texto);
    if (t) out.texto = t;
    if (!vazio(b.pse)) out.pse = lerPse(b.pse, `${n}: a PSE prevista`);
    return out;
  }

  /**
   * Confere um treino que veio de fora e devolve um NOVO, limpo: só os campos conhecidos, os números dentro dos
   * limites, os textos sem controles, e as linhas de segurança sempre presentes (ninguém tira). Erro em português.
   */
  function validarSessao(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('o treino precisa ser um objeto');
    if (s.tipo === 'academia') return validarAcademia(s);
    if (!Array.isArray(s.blocos) || !s.blocos.length) throw new Error('o treino precisa de pelo menos um bloco');
    if (s.blocos.length > LIMITES.blocos) throw new Error(`no máximo ${LIMITES.blocos} blocos`);
    const blocos = s.blocos.map(validarBloco);
    const total = blocos.reduce((a, b) => a + b.segundos, 0);
    if (total > LIMITES.total) throw new Error(`o treino passa de ${LIMITES.total / 3600} horas`);
    const lembretes = [...LEMBRETES_FIXOS];
    for (const l of (Array.isArray(s.lembretes) ? s.lembretes : []).slice(0, 20)) {
      const x = linha(l, LIMITES.lembrete);
      if (x && !lembretes.includes(x) && lembretes.length < LIMITES.lembretes) lembretes.push(x);
    }
    const out = { titulo: linha(s.titulo, LIMITES.titulo) || 'Treino', origem: s.origem === 'treinador' ? 'treinador' : 'livre' };
    const categoria = linha(s.categoria, LIMITES.rotulo);
    if (categoria) out.categoria = categoria;
    const tema = linha(s.tema, LIMITES.rotulo);
    if (tema) out.tema = tema;
    if (!vazio(s.jogadores)) out.jogadores = inteiro(s.jogadores, 'o número de jogadores', LIMITES.jogadores);
    if (!vazio(s.goleiros)) out.goleiros = inteiro(s.goleiros, 'o número de goleiros', LIMITES.goleiros);
    out.agua = inteiro(s.agua, 'o lembrete da água (minutos)', LIMITES.agua, AGUA_PADRAO);
    out.blocos = blocos;
    out.lembretes = lembretes;
    out.total = total;
    return out;
  }

  /** As repetições: "10", "8-12" (uma faixa) ou um número. @returns {{ min, max }} */
  function lerReps(v, rotulo) {
    const t = comoTexto(v).trim().replace(/\s+/g, '').replace(/[–—a]/g, '-');
    const m = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(t);
    if (!m) throw new Error(`${rotulo}: use um número (10) ou uma faixa (8-12)`);
    const min = Number(m[1]);
    const max = m[2] === undefined ? min : Number(m[2]);
    const [a, b] = LIMITES_ACADEMIA.reps;
    if (min < a || max > b || min > max) throw new Error(`${rotulo}: de ${a} a ${b}, e a faixa do menor para o maior`);
    return { min, max };
  }
  const textoReps = (r) => (r.min === r.max ? String(r.min) : `${r.min}-${r.max}`);

  function validarExercicio(e, i) {
    const n = `exercício ${i + 1}`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new Error(`${n}: precisa ser um objeto`);
    const nome = linha(e.nome, LIMITES.nome);
    if (!nome) throw new Error(`${n}: falta o nome`);
    const L = LIMITES_ACADEMIA;
    const out = {
      nome, grupo: typeof e.grupo === 'string' && temCampo(GRUPOS, e.grupo) ? e.grupo : 'corpo',
      series: inteiro(e.series, `${n}: as séries`, L.series, 3),
    };
    if (!vazio(e.tempo)) out.tempo = inteiro(e.tempo, `${n}: o tempo de cada série (segundos)`, L.tempo); // prancha, esteira
    else out.reps = lerReps(e.reps === undefined ? '10' : (typeof e.reps === 'object' && e.reps ? `${comoTexto(e.reps.min)}-${comoTexto(e.reps.max)}` : e.reps), `${n}: as repetições`);
    if (!vazio(e.carga)) {
      const c = numeroDe(e.carga);
      if (!Number.isFinite(c) || c < L.carga[0] || c > L.carga[1]) throw new Error(`${n}: a carga vai de ${L.carga[0]} a ${L.carga[1]} kg`);
      out.carga = Math.round(c * 2) / 2;
    }
    out.descanso = inteiro(e.descanso, `${n}: o descanso (segundos)`, L.descanso, 60);
    const t = texto(e.texto, L.texto);
    if (t) out.texto = t;
    return out;
  }

  /** O tempo que um exercício leva (as séries, com ~40 s cada uma de repetições, e os descansos entre elas). */
  const tempoDoExercicio = (e) => e.series * (e.tempo || LIMITES_ACADEMIA.segundosPorSerie) + (e.series - 1) * e.descanso;

  /** Confere um treino de academia de fora (como validarSessao: devolve um NOVO, limpo, com as linhas de segurança). */
  function validarAcademia(s) {
    if (!Array.isArray(s.exercicios) || !s.exercicios.length) throw new Error('o treino precisa de pelo menos um exercício');
    if (s.exercicios.length > LIMITES_ACADEMIA.exercicios) throw new Error(`no máximo ${LIMITES_ACADEMIA.exercicios} exercícios`);
    const exercicios = s.exercicios.map(validarExercicio);
    const lembretes = [...LEMBRETES_ACADEMIA];
    for (const l of (Array.isArray(s.lembretes) ? s.lembretes : []).slice(0, 20)) {
      const x = linha(l, LIMITES.lembrete);
      if (x && !lembretes.includes(x) && lembretes.length < LIMITES.lembretes + 1) lembretes.push(x);
    }
    const out = { tipo: 'academia', titulo: linha(s.titulo, LIMITES.titulo) || 'Treino de academia', origem: s.origem === 'treinador' ? 'treinador' : 'livre' };
    for (const k of ['objetivo', 'nivel', 'divisao', 'dia']) {
      const v = linha(s[k], LIMITES.rotulo);
      if (v) out[k] = v;
    }
    out.exercicios = exercicios;
    out.lembretes = lembretes;
    // o tempo estimado: os exercícios e o descanso entre um e outro
    out.total = exercicios.reduce((a, e, i) => a + tempoDoExercicio(e) + (i < exercicios.length - 1 ? e.descanso : 0), 0);
    if (out.total > LIMITES.total) throw new Error(`o treino passa de ${LIMITES.total / 3600} horas`);
    return out;
  }

  /**
   * Os passos do ao vivo da academia: cada série (de repetições: espera o "Fiz a série"; de tempo: conta o tempo) e
   * cada descanso (conta o tempo). Entre um exercício e o próximo, o descanso do exercício que acabou.
   */
  function passosDaAcademia(sessao) {
    const passos = [];
    sessao.exercicios.forEach((e, ex) => {
      for (let k = 1; k <= e.series; k++) {
        passos.push({ tipo: 'serie', ex, serie: k, de: e.series, ...(e.tempo ? { segundos: e.tempo } : {}) });
        const ultimo = ex === sessao.exercicios.length - 1 && k === e.series;
        if (!ultimo && e.descanso > 0) passos.push({ tipo: 'descanso', ex, serie: k, de: e.series, segundos: e.descanso, troca: k === e.series });
      }
    });
    return passos;
  }

  /** A carga estimada para 1 repetição máxima (fórmula de Epley): para comparar séries de pesos e repetições diferentes. */
  const rmEstimado = (kg, reps) => (reps > 0 && kg > 0 ? Math.round(kg * (1 + reps / 30) * 10) / 10 : 0);

  /**
   * Quantas séries de `trabalho` + `descanso` cabem em `alvo` segundos: o número mais perto do que o exercício pede,
   * com o trabalho ajustado de 5 em 5 segundos para encher o tempo sem passar dele. `total` é o que as séries usam
   * (a sobra, de poucos segundos, vai para o bloco seguinte).
   */
  function ajustarSeries(alvo, trabalho, descanso) {
    const T = Math.max(0, Math.round(alvo));
    const w = Math.max(LIMITES.trabalho[0], Math.round(trabalho));
    const r = Math.max(0, Math.round(descanso));
    let n = Math.max(1, Math.min(LIMITES.vezes[1], Math.round((T + r) / (w + r))));
    let wa = n > 1 ? Math.floor((T - (n - 1) * r) / n / 5) * 5 : T;
    while (n > 1 && wa < Math.max(LIMITES.trabalho[0], Math.round(w / 2))) { // pouco tempo: menos séries, mais longas
      n--;
      wa = n > 1 ? Math.floor((T - (n - 1) * r) / n / 5) * 5 : T;
    }
    if (n === 1) return { vezes: 1, trabalho: T, descanso: 0, total: T };
    return { vezes: n, trabalho: wa, descanso: r, total: n * wa + (n - 1) * r };
  }

  /**
   * A linha do tempo do modo ao vivo: cada trecho (um bloco inteiro, ou cada série e cada descanso de um bloco com
   * séries) com o início e o fim em segundos. `extras` = { [índice do trecho]: segundos a mais } (o "+1 min").
   */
  function linhaDoTempo(sessao, extras = {}) {
    const segmentos = [];
    let t = 0;
    sessao.blocos.forEach((b, bi) => {
      const partes = [];
      if (b.series) {
        for (let k = 1; k <= b.series.vezes; k++) {
          partes.push({ tipo: 'trabalho', serie: k, segundos: b.series.trabalho });
          if (k < b.series.vezes && b.series.descanso > 0) partes.push({ tipo: 'descanso', serie: k, segundos: b.series.descanso });
        }
      } else partes.push({ tipo: 'bloco', serie: 0, segundos: b.segundos });
      for (const p of partes) {
        const i = segmentos.length;
        const mais = Math.min(LIMITES.extra, Math.max(0, Math.round(numeroDe(extras && extras[i]) || 0)));
        const dur = p.segundos + mais;
        segmentos.push({ indice: i, bloco: bi, tipo: p.tipo, serie: p.serie, de: b.series ? b.series.vezes : 0, inicio: t, fim: t + dur, segundos: dur });
        t += dur;
      }
    });
    return { segmentos, total: t };
  }

  /** Onde o treino está depois de `t` segundos de treino (sem contar as pausas). */
  function posicao(linhaTempo, t) {
    const seg = linhaTempo.segmentos;
    if (!seg.length) return null;
    const tt = Math.max(0, numeroDe(t) || 0);
    if (tt >= linhaTempo.total) {
      const ultimo = seg[seg.length - 1];
      return { fim: true, indice: ultimo.indice, segmento: ultimo, decorrido: linhaTempo.total, noSegmento: ultimo.segundos, restante: 0 };
    }
    let lo = 0;
    let hi = seg.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (seg[m].inicio <= tt) lo = m; else hi = m - 1;
    }
    const s = seg[lo];
    return { fim: false, indice: lo, segmento: s, decorrido: tt, noSegmento: tt - s.inicio, restante: s.fim - tt };
  }

  /** "8:05", "1:02:30". */
  function formatarTempo(seg) {
    const s = Math.max(0, Math.round(numeroDe(seg) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
  }
  /** "8 minutos", "1 minuto e 30 segundos", "45 segundos" (para a voz). */
  function tempoFalado(seg) {
    const s = Math.max(0, Math.round(numeroDe(seg) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    const min = m ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : '';
    const sec = r ? `${r} ${r === 1 ? 'segundo' : 'segundos'}` : '';
    return min && sec ? `${min} e ${sec}` : min || sec || '0 segundos';
  }

  /** O que aparece em cima do relógio: "Série 2 de 5", "Descanso", "Aquecimento"... */
  function rotuloDoTrecho(sessao, seg) {
    const b = sessao.blocos[seg.bloco];
    if (seg.tipo === 'trabalho') return `Série ${seg.serie} de ${seg.de}`;
    if (seg.tipo === 'descanso') return `Descanso — falta${seg.de - seg.serie === 1 ? '' : 'm'} ${seg.de - seg.serie} ${seg.de - seg.serie === 1 ? 'série' : 'séries'}`;
    return FASES[b.fase] || FASES.livre;
  }

  /** O que a voz diz quando um trecho começa (curto: o treinador está no campo). */
  function anuncio(sessao, seg) {
    const b = sessao.blocos[seg.bloco];
    if (seg.tipo === 'descanso') return `Descanso: ${tempoFalado(seg.segundos)}.`;
    if (seg.tipo === 'trabalho') {
      if (seg.serie === 1) return `${b.nome}. ${seg.de} séries de ${tempoFalado(seg.segundos)}. Valendo!`;
      return `Série ${seg.serie} de ${seg.de}. Valendo!`;
    }
    return `${b.nome}: ${tempoFalado(seg.segundos)}.`;
  }

  /** O rótulo de uma nota de PSE (6, 8 e 9 ficam entre os vizinhos, como na escala). */
  function rotuloPse(v) {
    const n = Math.round(numeroDe(v));
    if (!Number.isFinite(n) || n < 0 || n > 10) return '';
    if (PSE[n]) return PSE[n];
    if (n === 6) return 'Entre difícil e muito difícil';
    if (n === 8) return 'Entre muito difícil e máximo';
    return 'Quase o máximo';
  }

  /** O treino em poucas linhas, para a IA (os textos já passaram pelo validador; são conteúdo, não instruções). */
  function resumoParaIA(sessao, andamento, max = 6000) {
    if (sessao.tipo === 'academia') return resumoDaAcademia(sessao, andamento, max);
    const L = [`"${sessao.titulo}" (${sessao.origem === 'treinador' ? 'montado pelo treinador' : 'montado à mão'}${sessao.categoria ? `, ${sessao.categoria}` : ''}${sessao.jogadores ? `, ${sessao.jogadores} jogadores` : ''}) — ${sessao.blocos.length} blocos, ${formatarTempo(sessao.total)} no total:`];
    sessao.blocos.forEach((b, i) => {
      const series = b.series ? ` (${b.series.vezes} séries de ${formatarTempo(b.series.trabalho)}${b.series.descanso ? `, descanso de ${formatarTempo(b.series.descanso)}` : ''})` : '';
      L.push(`${i + 1}. [${FASES[b.fase]}] ${b.nome} — ${formatarTempo(b.segundos)}${series}${b.pse !== undefined ? `, PSE prevista ${b.pse}` : ''}`);
    });
    if (andamento && Number.isInteger(andamento.bloco) && andamento.bloco >= 0 && andamento.bloco < sessao.blocos.length) {
      const b = sessao.blocos[andamento.bloco];
      const decorrido = Math.max(0, Math.min(sessao.total, numeroDe(andamento.decorrido) || 0));
      L.push(`Agora: bloco ${andamento.bloco + 1} ("${b.nome}"), ${formatarTempo(decorrido)} de ${formatarTempo(sessao.total)} de treino${andamento.pausado ? ' (pausado)' : ''}.`);
      if (b.texto) L.push(`O bloco atual: ${b.texto.replace(/\n+/g, ' / ')}`);
    }
    L.push(`Lembretes: ${sessao.lembretes.join(' ')}`);
    const t = L.join('\n');
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  }

  /** "3 × 8-12 · 60 kg · descanso 1:30" (ou "3 × 0:40" num exercício de tempo). */
  function textoDoExercicio(e) {
    const qtd = e.tempo ? `${e.series} × ${formatarTempo(e.tempo)}` : `${e.series} × ${textoReps(e.reps)}`;
    return `${qtd}${e.carga !== undefined ? ` · ${String(e.carga).replace('.', ',')} kg` : ''}${e.descanso ? ` · descanso ${formatarTempo(e.descanso)}` : ''}`;
  }
  function resumoDaAcademia(sessao, andamento, max) {
    const extras = ['objetivo', 'nivel', 'divisao', 'dia'].filter((k) => sessao[k]).map((k) => sessao[k]).join(', ');
    const L = [`"${sessao.titulo}" (treino de academia${extras ? `: ${extras}` : ''}, ${sessao.origem === 'treinador' ? 'montado pelo gemini-code' : 'montado à mão'}) — ${sessao.exercicios.length} exercícios, uns ${formatarTempo(sessao.total)}:`];
    sessao.exercicios.forEach((e, i) => L.push(`${i + 1}. [${GRUPOS[e.grupo]}] ${e.nome} — ${textoDoExercicio(e)}`));
    if (andamento && Number.isInteger(andamento.ex) && andamento.ex >= 0 && andamento.ex < sessao.exercicios.length) {
      const e = sessao.exercicios[andamento.ex];
      const serie = Number.isInteger(andamento.serie) && andamento.serie >= 1 && andamento.serie <= e.series ? andamento.serie : 1;
      L.push(`Agora: exercício ${andamento.ex + 1} ("${e.nome}"), série ${serie} de ${e.series}${andamento.descanso ? ' (no descanso)' : ''}.`);
      if (e.texto) L.push(`Como fazer: ${e.texto.replace(/\n+/g, ' / ')}`);
    }
    L.push(`Lembretes: ${sessao.lembretes.join(' ')}`);
    const t = L.join('\n');
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
  }

  return Object.freeze({
    LIMITES, FASES, LEMBRETES_FIXOS, PSE, AGUA_PADRAO, LIMITES_ACADEMIA, GRUPOS, LEMBRETES_ACADEMIA,
    linha, texto, inteiro, lerPse, validarBloco, validarSessao, ajustarSeries, linhaDoTempo, posicao,
    formatarTempo, tempoFalado, rotuloDoTrecho, anuncio, rotuloPse, resumoParaIA,
    lerReps, textoReps, validarExercicio, validarAcademia, tempoDoExercicio, passosDaAcademia, rmEstimado, textoDoExercicio,
  });
});
