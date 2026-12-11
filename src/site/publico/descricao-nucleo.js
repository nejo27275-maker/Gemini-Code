/* descricao-nucleo.js (v0.85.0; v0.86.0: também na página) — o texto livre vira escolhas de listas fixas: para o
 * compositor do estúdio (compor() em musica-nucleo.js: o estilo, o instrumento, o tom, a escala, o andamento e o
 * tamanho de "gemini-code media music") e os números dos efeitos sonoros (efeitos-nucleo.js: segundos, vezes e bpm).
 * Sem IA: o que não está nas listas fica de fora, e a resposta diz o que foi entendido e o que foi trocado.
 * Puro: sem DOM, sem rede. Roda no navegador (window.DescricaoNucleo) e no Node (require). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.DescricaoNucleo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_TEXTO = 300;
  const NUMEROS = Object.freeze({
    um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
    onze: 11, doze: 12, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  });
  const SEGUNDO = /^(s|seg|segs|segundo|segundos|sec|secs|second|seconds)$/;
  const MINUTO = /^(min|mins|minuto|minutos|minute|minutes)$/;
  const HORA = /^(h|hora|horas|hour|hours)$/;

  // v0.92.0: só texto ou número viram texto: String() de um objeto vindo de fora ({"toString":1}) quebrava com o erro
  // interno do V8
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');

  /**
   * "Chuva FORTE, com trovões!" -> "chuva forte com trovoes": sem acento e minúsculo; o número "2,5" vira "2.5". Lê os
   * primeiros MAX_TEXTO caracteres (v0.95.0: o pedido da Lyria, até 2000, passa o seu limite).
   */
  function normalizar(texto, max = MAX_TEXTO) {
    return comoTexto(texto).slice(0, max).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/[^a-z0-9.]+/g, ' ')
      .replace(/(^|[^0-9])\.+/g, '$1 ')
      .replace(/\.+([^0-9]|$)/g, ' $1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Um número escrito ("20", "2.5", "vinte", "duas"); null se não for. */
  function numero(tok) {
    if (/^\d{1,6}(\.\d{1,3})?$/.test(tok)) return Number(tok);
    return Object.prototype.hasOwnProperty.call(NUMEROS, tok) ? NUMEROS[tok] : null;
  }

  /** A duração pedida, em segundos ("20 segundos", "1.5 min", "20s", "meio minuto"); null se não houver. */
  function lerSegundos(norm) {
    const t = norm.split(' ');
    for (let i = 0; i < t.length; i++) {
      if (t[i] === 'meio' && MINUTO.test(t[i + 1] || '')) return 30;
      const junto = /^(\d{1,5}(?:\.\d{1,3})?)(s|seg|min|h)$/.exec(t[i]);
      if (junto) return Number(junto[1]) * ({ s: 1, seg: 1, min: 60, h: 3600 })[junto[2]];
      const n = numero(t[i]);
      if (n === null) continue;
      const u = t[i + 1] || '';
      if (SEGUNDO.test(u)) return n;
      if (MINUTO.test(u)) return n * 60;
      if (HORA.test(u)) return n * 3600;
    }
    return null;
  }

  /** Quantas vezes: "3 vezes", "duas vezes", "3x"; null se não disser. */
  function lerVezes(norm) {
    const t = norm.split(' ');
    for (let i = 0; i < t.length; i++) {
      const junto = /^(\d{1,3})x$/.exec(t[i]);
      if (junto) return Number(junto[1]);
      const n = numero(t[i]);
      if (n !== null && /^(vez|vezes|x|times)$/.test(t[i + 1] || '')) return n;
    }
    return null;
  }

  /** O andamento escrito ("120 bpm", "a 90bpm"); null se não houver. */
  function lerBpm(norm) {
    const m = /(?:^| )(\d{2,3}) ?bpm(?= |$)/.exec(norm);
    return m ? Number(m[1]) : null;
  }

  /** O apelido inteiro (uma ou mais palavras) aparece no texto normalizado? */
  function tem(norm, apelido) {
    return ` ${norm} `.includes(` ${apelido} `);
  }

  // ---------------------------------------------------------------------------
  // A música: estilo, tom, escala, andamento e tamanho
  // ---------------------------------------------------------------------------
  // os estilos do compositor (ESTILOS de musica-nucleo.js), com os apelidos de cada um
  const ESTILOS_APELIDOS = Object.freeze([
    ['lofi', ['lofi', 'lo fi', 'chill', 'chillhop', 'para estudar']],
    ['eletronica', ['eletronica', 'eletronico', 'edm', 'house', 'techno', 'tecno', 'dance', 'balada', 'electronic', 'synthwave']],
    ['bossa', ['bossa nova', 'bossa', 'bossanova']],
    ['sertanejo', ['sertanejo', 'sertaneja', 'modao', 'country']],
    ['funk', ['funk', 'funky']],
    ['rock', ['rock', 'roqueira', 'roqueiro']],
    ['calma', ['calma', 'calmo', 'relaxante', 'relaxar', 'tranquila', 'tranquilo', 'para dormir', 'meditacao', 'meditar', 'ninar', 'zen']],
    ['pop', ['pop']],
  ]);
  // estilos que o compositor não tem: o mais perto dele, com o aviso
  const PARECIDOS = Object.freeze([
    [['samba', 'mpb', 'jazz', 'choro'], 'bossa'],
    [['forro', 'piseiro', 'arrocha', 'xote', 'vanera', 'vaneira'], 'sertanejo'],
    [['metal', 'punk', 'grunge', 'hard rock'], 'rock'],
    [['rap', 'hip hop', 'hiphop', 'trap', 'boom bap'], 'lofi'],
    [['reggae', 'reggaeton', 'pagode', 'axe', 'frevo', 'brega', 'kpop', 'k pop'], 'pop'],
    [['gospel', 'louvor', 'hino', 'classica', 'classico'], 'calma'],
  ]);
  const TRISTE = ['triste', 'melancolica', 'melancolico', 'sombria', 'sombrio', 'escura', 'dark', 'sad', 'saudade', 'misteriosa', 'misterioso'];
  const ALEGRE = ['alegre', 'feliz', 'animada', 'animado', 'happy', 'festa', 'verao', 'divertida', 'divertido'];
  const RAPIDA = ['rapida', 'rapido', 'acelerada', 'acelerado', 'agitada', 'agitado', 'energetica', 'energetico', 'fast'];
  const LENTA = ['lenta', 'lento', 'devagar', 'slow', 'arrastada', 'arrastado'];
  // v0.95.0: o balanço (swing) e a base que repete (sem introdução nem final)
  const SWING = ['swing', 'suingue', 'suingado', 'suingada', 'com balanco', 'balancado', 'balancada', 'shuffle'];
  const SEM_SWING = ['sem swing', 'sem suingue', 'sem balanco'];
  const LOOP = ['loop', 'em loop', 'base que repete', 'base para repetir', 'beat para repetir'];
  const NA_FORMA = Object.freeze({ intro: 'introdução', verso: 'verso', refrao: 'refrão', ponte: 'ponte', final: 'final' });
  // v0.86.0: num estilo que não é o "Calma", estas palavras deixam a música um pouco mais lenta (x 0,85)
  const CALMA = ['calma', 'calmo', 'tranquila', 'tranquilo', 'relaxante', 'suave', 'calm', 'chill out'];
  // v0.86.0: o instrumento da melodia (INSTRUMENTOS de musica-nucleo.js); o mais longo primeiro ("piano elétrico")
  const INSTRUMENTOS_APELIDOS = Object.freeze([
    ['eletrico', ['piano eletrico', 'rhodes', 'electric piano']],
    ['piano', ['piano', 'pianinho', 'teclado']],
    ['violao', ['violao', 'violaozinho', 'guitarra acustica', 'acoustic guitar']],
    ['sintetizador', ['sintetizador', 'synth', 'sintetizado']],
    ['pad', ['cordas', 'orquestra', 'orquestral', 'strings']],
    ['sino', ['sino', 'sinos', 'sininho', 'caixinha de musica', 'xilofone', 'music box', 'bells']],
  ]);
  // os que o estúdio não tem: o mais perto, com aviso
  const INSTRUMENTOS_PARECIDOS = Object.freeze([
    [['guitarra', 'guitar', 'ukulele', 'cavaquinho', 'viola'], 'violao'],
    [['violino', 'violinos', 'violoncelo', 'cello', 'harpa'], 'pad'],
    [['flauta', 'saxofone', 'sax', 'trompete', 'gaita', 'acordeon', 'sanfona', 'orgao'], 'sintetizador'],
  ]);
  const NO_INSTRUMENTO = Object.freeze({ piano: 'no piano', eletrico: 'no piano elétrico', sintetizador: 'no sintetizador', pad: 'nas cordas', violao: 'no violão', sino: 'no sino' });
  const NOTAS_PT = Object.freeze({ do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' });
  const CONTEXTO_TOM = /^(em|tom|tonalidade|in|key)$/;

  /**
   * O tom: em português só com contexto ("em lá menor", "tom de ré", "fá sustenido", "si bemol maior"), porque "do",
   * "la" e "sol" são palavras comuns; com letras, "Am", "F#", "Bb", "E maior" ou uma letra depois de "em", "tom" ou
   * "key of" ("rock em E"). Uma letra sozinha ("A calm song", "E no fim") não conta.
   * @returns {{ tom: string, escala: ('maior'|'menor'|null) } | null}
   */
  function lerTom(original, norm, max = MAX_TEXTO) {
    const t = norm.split(' ');
    for (let i = 0; i < t.length; i++) {
      const nome = NOTAS_PT[t[i]];
      if (!nome) continue;
      let j = i + 1;
      let acidente = '';
      if (t[j] === 'sustenido') { acidente = '#'; j++; } else if (t[j] === 'bemol') { acidente = 'b'; j++; }
      const escala = /^(maior|major)$/.test(t[j] || '') ? 'maior' : (/^(menor|minor)$/.test(t[j] || '') ? 'menor' : null);
      const antes = t[i - 1] || '';
      const contexto = CONTEXTO_TOM.test(antes) || (antes === 'de' && /^(tom|tonalidade)$/.test(t[i - 2] || '')) || (antes === 'of' && t[i - 2] === 'key');
      if (contexto || acidente || escala) return { tom: nome + acidente, escala };
    }
    // letras: o texto original (a maiúscula importa: "E" no começo da frase é "e", não Mi)
    const texto = comoTexto(original).slice(0, max);
    const re = /(^|[\s,(])([A-G])(#|\u266f|b|\u266d)?(m(?![a-zà-ú])|min(?![a-zà-ú])|maj(?![a-zà-ú]))?(?=$|[\s,.;:!?)])/g;
    let m;
    while ((m = re.exec(texto))) {
      // v0.95.0: só as palavras perto da letra (as duas de antes e a de depois): num texto longo, normalizar tudo o que
      // vem antes de cada letra custava o quadrado do tamanho; a primeira palavra da janela pode estar cortada e sai
      const ini = Math.max(0, m.index + m[1].length - 60);
      const antes = normalizar(texto.slice(ini, m.index + m[1].length), max).split(' ');
      if (ini > 0) antes.shift();
      const ultima = antes[antes.length - 1] || '';
      const penultima = antes[antes.length - 2] || '';
      const depois = normalizar(texto.slice(m.index + m[0].length, m.index + m[0].length + 40), max).split(' ')[0] || '';
      const acidente = m[3] === '\u266f' ? '#' : (m[3] === '\u266d' ? 'b' : (m[3] || ''));
      const marca = m[4] || '';
      const escalaDepois = /^(maior|major)$/.test(depois) ? 'maior' : (/^(menor|minor)$/.test(depois) ? 'menor' : null);
      const contexto = CONTEXTO_TOM.test(ultima) || (ultima === 'of' && penultima === 'key') || (ultima === 'de' && /^(tom|tonalidade)$/.test(penultima));
      if (acidente || marca || escalaDepois || contexto) {
        return { tom: m[2] + acidente, escala: marca === 'm' || marca === 'min' ? 'menor' : (marca === 'maj' ? 'maior' : escalaDepois) };
      }
    }
    return null;
  }

  /**
   * A descrição de uma música -> as opções do compor() e o que foi entendido. A semente sai do texto: a mesma
   * descrição dá a mesma música. @param {object} N o núcleo de música (ESTILOS, LIMITES, classeDaNota, nomeDoTom)
   * @returns {{ opcoes: object, avisos: string[] }}
   */
  function entenderMusica(descricao, N) {
    const norm = normalizar(descricao);
    if (!norm) throw new Error('descreva a música (ex.: "bossa nova calma em lá menor, 30 segundos").');
    const avisos = [];
    let estilo = null;
    // um gênero escrito ganha do "calma" ("pop calmo" é pop, mais lento); só "calma" sozinha é o estilo Calma
    for (const [id, apelidos] of ESTILOS_APELIDOS) if (!estilo && id !== 'calma' && apelidos.some((a) => tem(norm, a))) estilo = id;
    if (!estilo && ESTILOS_APELIDOS.find(([id]) => id === 'calma')[1].some((a) => tem(norm, a))) estilo = 'calma';
    if (!estilo) {
      for (const [nomes, perto] of PARECIDOS) {
        const achou = nomes.find((a) => tem(norm, a));
        if (achou) { estilo = perto; avisos.push(`não tenho "${achou}": usei o estilo mais perto, ${N.ESTILOS[perto].nome}.`); break; }
      }
    }
    if (!estilo) { estilo = 'pop'; avisos.push(`não achei um estilo na descrição: usei Pop (tenho ${Object.values(N.ESTILOS).map((e) => e.nome).join(', ')}).`); }
    const e = N.ESTILOS[estilo];
    const tom = lerTom(descricao, norm);
    let escala = tom && tom.escala;
    if (!escala && TRISTE.some((a) => tem(norm, a))) escala = 'menor';
    if (!escala && ALEGRE.some((a) => tem(norm, a))) escala = 'maior';
    const [bpmMin, bpmMax] = N.LIMITES.bpm;
    let bpm = lerBpm(norm);
    if (bpm !== null && (bpm < bpmMin || bpm > bpmMax)) { avisos.push(`o andamento vai de ${bpmMin} a ${bpmMax} bpm: usei o mais perto.`); bpm = Math.min(bpmMax, Math.max(bpmMin, bpm)); }
    if (bpm === null) {
      bpm = e.bpm;
      if (RAPIDA.some((a) => tem(norm, a))) bpm = Math.round(e.bpm * 1.25);
      else if (LENTA.some((a) => tem(norm, a))) bpm = Math.round(e.bpm * 0.8);
      else if (estilo !== 'calma' && CALMA.some((a) => tem(norm, a))) bpm = Math.round(e.bpm * 0.85);
      bpm = Math.min(bpmMax, Math.max(bpmMin, bpm));
    }
    const [cMin, cMax] = N.LIMITES.compassos;
    // v0.95.0: sem tamanho pedido, 16 compassos (dá para ter introdução, verso, refrão e final)
    let compassos = 16;
    const pedidos = /(?:^| )(\d{1,3}) compassos?(?= |$)/.exec(norm);
    const segundos = lerSegundos(norm);
    if (pedidos) compassos = Number(pedidos[1]);
    else if (segundos !== null) compassos = Math.round((segundos * bpm) / 240); // 4 tempos por compasso
    if (compassos < cMin || compassos > cMax) {
      avisos.push(`uma música aqui tem de ${cMin} a ${cMax} compassos (${Math.round((cMax * 240) / bpm)} s neste andamento): usei o mais perto.`);
      compassos = Math.min(cMax, Math.max(cMin, compassos));
    }
    let instrumento = null;
    for (const [id, apelidos] of INSTRUMENTOS_APELIDOS) if (!instrumento && apelidos.some((a) => tem(norm, a))) instrumento = id;
    if (!instrumento) {
      for (const [nomes, perto] of INSTRUMENTOS_PARECIDOS) {
        const achou = nomes.find((a) => tem(norm, a));
        if (achou) { instrumento = perto; avisos.push(`não tenho "${achou}": a melodia vai ${NO_INSTRUMENTO[perto]}, o mais perto.`); break; }
      }
    }
    const titulo = N.linha(descricao, N.LIMITES.titulo);
    const opcoes = { estilo, bpm, compassos, titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), semente: semente(norm) };
    if (tom && N.classeDaNota(tom.tom) !== null) opcoes.tom = tom.tom;
    if (escala) opcoes.escala = escala;
    if (instrumento && N.INSTRUMENTOS[instrumento]) opcoes.instrumento = instrumento;
    if (SEM_SWING.some((a) => tem(norm, a))) opcoes.balanco = 50;
    else if (SWING.some((a) => tem(norm, a))) opcoes.balanco = 58;
    if (LOOP.some((a) => tem(norm, a))) opcoes.forma = false;
    return { opcoes, avisos };
  }

  /** FNV-1a de 32 bits do texto normalizado: a semente que faz a mesma descrição dar o mesmo resultado. */
  function semente(norm) {
    let h = 0x811c9dc5;
    for (let i = 0; i < norm.length; i++) { h ^= norm.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0) || 1;
  }

  /**
   * O que foi entendido, já com a música composta: "Bossa nova, Lá menor, 96 bpm, 8 compassos (20 s)"; com o
   * instrumento pedido (v0.86.0), "Bossa nova com a melodia no violão, Lá menor, ...".
   */
  function textoDoEntendido(m, estilo, N, instrumento) {
    const com = instrumento && NO_INSTRUMENTO[instrumento] ? ` com a melodia ${NO_INSTRUMENTO[instrumento]}` : '';
    // v0.95.0: o balanço e as partes da música (na ordem em que aparecem), quando ela tem
    const balanco = m.balanco > 50 ? ', com balanço (swing)' : '';
    const partes = Array.isArray(m.partes) ? [...new Set(m.partes.map((s) => s.parte))].filter((p) => Object.prototype.hasOwnProperty.call(NA_FORMA, p)).map((p) => NA_FORMA[p]) : [];
    const forma = partes.length > 1 ? `; ${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : '';
    return `${N.ESTILOS[estilo].nome}${com}, ${N.nomeDoTom(m.tom, m.escala)} ${m.escala}, ${m.bpm} bpm, ${m.compassos} compassos (${Math.round(N.duracao(m))} s)${balanco}${forma}`;
  }

  return Object.freeze({ normalizar, numero, lerSegundos, lerVezes, lerBpm, lerTom, tem, entenderMusica, textoDoEntendido, semente, MAX_TEXTO });
});
