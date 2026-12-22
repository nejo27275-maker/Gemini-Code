/* vtuber-nucleo.js (v0.104.0) — o modo VTuber: os pontos do rosto que o rastreador (MediaPipe Face Landmarker, rodando
 * no aparelho) acha na imagem da câmera viram o jeito do boneco: virar e inclinar a cabeça, piscar cada olho, abrir a
 * boca, sorrir e o corpo indo para os lados. Com o espelho ligado (o padrão), o boneco é o seu reflexo: você vira para
 * a sua esquerda e ele vira para a esquerda da tela, como num espelho.
 * Também os bonecos prontos e o boneco montado a partir de uma descrição ("raposa laranja de óculos"), sem IA e sem
 * foto de ninguém: só as peças do desenho daqui.
 * Puro: sem DOM. Roda no navegador (window.VtuberNucleo) e no Node (require), e é testado no Node. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.VtuberNucleo = api;
})(globalThis, function () {
  'use strict';

  // os índices dos pontos do Face Landmarker (478 pontos; a malha do MediaPipe)
  const P = Object.freeze({
    nariz: 1, testa: 10, queixo: 152, bochechaA: 234, bochechaB: 454,
    olhoA: Object.freeze({ fora: 33, dentro: 133, cima: 159, baixo: 145 }), // o olho que aparece à esquerda da imagem crua
    olhoB: Object.freeze({ fora: 263, dentro: 362, cima: 386, baixo: 374 }),
    bocaCima: 13, bocaBaixo: 14, bocaA: 61, bocaB: 291,
  });
  const MIN_PONTOS = 468;
  const NEUTRO = Object.freeze({ yaw: 0, pitch: 0.5 });
  const limitar = (v, a, b) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : 0);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ponto = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

  /** O jeito do rosto parado e de frente: o boneco também. */
  function poseNeutra() {
    return { yaw: 0, pitch: 0, roll: 0, olhoEsq: 1, olhoDir: 1, boca: 0, sorriso: 0, x: 0, y: 0, escala: 1, visto: false };
  }

  /**
   * Os pontos de um rosto (`pontos`, como o Face Landmarker devolve: x e y de 0 a 1 na imagem crua da câmera) viram a
   * pose do boneco. `neutro` é o rosto "de frente" calibrado (o botão Centralizar). Ângulos em radianos; olhos e boca
   * de 0 a 1; x e y de -1 a 1 (o corpo indo para os lados e para cima).
   */
  function poseDoRosto(pontos, { espelho = true, neutro = NEUTRO, sorriso = null } = {}) {
    if (!Array.isArray(pontos) || pontos.length < MIN_PONTOS) return poseNeutra();
    const g = (i) => pontos[i];
    const usados = [P.nariz, P.testa, P.queixo, P.bochechaA, P.bochechaB, P.bocaCima, P.bocaBaixo, P.bocaA, P.bocaB,
      ...Object.values(P.olhoA), ...Object.values(P.olhoB)];
    if (!usados.every((i) => ponto(g(i)))) return poseNeutra();
    const s = espelho ? -1 : 1;
    const largura = dist(g(P.bochechaA), g(P.bochechaB)) || 1e-6;
    const altura = dist(g(P.testa), g(P.queixo)) || 1e-6;
    const meioX = (g(P.bochechaA).x + g(P.bochechaB).x) / 2;
    // virar: o nariz fora do meio das bochechas; levantar: o nariz entre a testa e o queixo
    const yawCru = (g(P.nariz).x - meioX) / largura;
    const pitchCru = (g(P.nariz).y - g(P.testa).y) / (g(P.queixo).y - g(P.testa).y || 1e-6);
    const yaw = limitar(s * (yawCru - (neutro.yaw || 0)) * 2.4, -1.2, 1.2);
    const pitch = limitar((pitchCru - (Number.isFinite(neutro.pitch) ? neutro.pitch : 0.5)) * 3.2, -0.9, 0.9);
    // inclinar: a linha entre os cantos de fora dos olhos
    const a = g(P.olhoA.fora);
    const b = g(P.olhoB.fora);
    const roll = limitar(s * Math.atan2(b.y - a.y, b.x - a.x), -0.9, 0.9);
    // cada olho: a altura aberta sobre a largura (aberto ~0,28; fechado ~0,05)
    const abertura = (o) => limitar((dist(g(o.cima), g(o.baixo)) / (dist(g(o.fora), g(o.dentro)) || 1e-6) - 0.1) / 0.16, 0, 1);
    const olhoDaImagemEsq = abertura(P.olhoA);
    const olhoDaImagemDir = abertura(P.olhoB);
    const boca = limitar((dist(g(P.bocaCima), g(P.bocaBaixo)) / (dist(g(P.bocaA), g(P.bocaB)) || 1e-6) - 0.06) / 0.5, 0, 1);
    // o corpo: onde o rosto está no quadro, e o tamanho dele (mais perto, maior)
    const cx = meioX - 0.5;
    const cy = (g(P.testa).y + g(P.queixo).y) / 2 - 0.5;
    return {
      yaw, pitch, roll,
      // no espelho, o olho que aparece à esquerda da tela é o da direita da imagem crua
      olhoEsq: espelho ? olhoDaImagemDir : olhoDaImagemEsq,
      olhoDir: espelho ? olhoDaImagemEsq : olhoDaImagemDir,
      boca,
      sorriso: limitar(Number(sorriso) || 0, 0, 1),
      x: limitar(s * cx * 2.2, -1, 1),
      y: limitar(cy * 2.2, -1, 1),
      escala: limitar(largura / 0.32, 0.6, 1.6),
      visto: true,
      larguraRosto: largura, alturaRosto: altura,
    };
  }

  /** O "de frente" de agora (para o botão Centralizar): onde o nariz está quando a pessoa olha para a tela. */
  function calibrar(pontos) {
    if (!Array.isArray(pontos) || pontos.length < MIN_PONTOS) return { ...NEUTRO };
    const g = (i) => pontos[i];
    if (![P.nariz, P.testa, P.queixo, P.bochechaA, P.bochechaB].every((i) => ponto(g(i)))) return { ...NEUTRO };
    const largura = dist(g(P.bochechaA), g(P.bochechaB)) || 1e-6;
    const meioX = (g(P.bochechaA).x + g(P.bochechaB).x) / 2;
    return {
      yaw: limitar((g(P.nariz).x - meioX) / largura, -0.4, 0.4),
      pitch: limitar((g(P.nariz).y - g(P.testa).y) / (g(P.queixo).y - g(P.testa).y || 1e-6), 0.2, 0.8),
    };
  }

  /** O sorriso dos "blendshapes" do rastreador (a média dos dois lados), ou 0. */
  function sorrisoDasExpressoes(categorias) {
    if (!Array.isArray(categorias)) return 0;
    const v = (n) => { const c = categorias.find((x) => x && x.categoryName === n); return c && Number.isFinite(c.score) ? c.score : 0; };
    return limitar((v('mouthSmileLeft') + v('mouthSmileRight')) / 2, 0, 1);
  }

  /**
   * Suaviza de um quadro para o outro (o rastreador treme um pouco). `alfa` perto de 1 segue rápido. Sem rosto, o
   * boneco volta devagar para a pose neutra (não congela torto).
   */
  function suavizar(antes, agora, alfa = 0.5) {
    const a = antes || poseNeutra();
    const alvo = agora && agora.visto ? agora : { ...poseNeutra(), visto: false };
    const k = alvo.visto ? limitar(alfa, 0.05, 1) : 0.08;
    const out = { visto: Boolean(alvo.visto) };
    for (const c of ['yaw', 'pitch', 'roll', 'olhoEsq', 'olhoDir', 'boca', 'sorriso', 'x', 'y', 'escala']) {
      const va = Number.isFinite(a[c]) ? a[c] : poseNeutra()[c];
      const vb = Number.isFinite(alvo[c]) ? alvo[c] : poseNeutra()[c];
      // piscar é rápido: o olho fecha sem o atraso da suavização
      out[c] = (c === 'olhoEsq' || c === 'olhoDir') && vb < va ? vb : va + (vb - va) * k;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Os bonecos
  // ---------------------------------------------------------------------------
  const ESPECIES = Object.freeze(['gato', 'raposa', 'urso', 'robo', 'pessoa', 'passaro', 'alien', 'coelho']);
  const ACESSORIOS = Object.freeze(['nenhum', 'chapeu', 'oculos', 'coroa', 'fone', 'laco']);
  const COR_OK = /^#[0-9a-f]{6}$/;
  const AVATARES = Object.freeze([
    Object.freeze({ id: 'mimi', nome: 'Mimi, a gata', especie: 'gato', cor: '#f4a261', cor2: '#fff1e6', olhos: '#2a9d8f', acessorio: 'laco' }),
    Object.freeze({ id: 'rubi', nome: 'Rubi, a raposa', especie: 'raposa', cor: '#e76f51', cor2: '#fdf0d5', olhos: '#264653', acessorio: 'nenhum' }),
    Object.freeze({ id: 'tor', nome: 'Tor, o urso', especie: 'urso', cor: '#8d6e63', cor2: '#d7ccc8', olhos: '#1b1b1b', acessorio: 'fone' }),
    Object.freeze({ id: 'byte', nome: 'Byte, o robô', especie: 'robo', cor: '#90a4ae', cor2: '#26c6da', olhos: '#00e5ff', acessorio: 'nenhum' }),
    Object.freeze({ id: 'kai', nome: 'Kai', especie: 'pessoa', cor: '#f1c27d', cor2: '#3d2b1f', olhos: '#4e342e', acessorio: 'oculos' }),
    Object.freeze({ id: 'tuim', nome: 'Tuim', especie: 'passaro', cor: '#43a047', cor2: '#ffeb3b', olhos: '#111111', acessorio: 'nenhum' }),
    Object.freeze({ id: 'zork', nome: 'Zork, o alien', especie: 'alien', cor: '#7cb342', cor2: '#c5e1a5', olhos: '#000000', acessorio: 'coroa' }),
    Object.freeze({ id: 'nina', nome: 'Nina, a coelha', especie: 'coelho', cor: '#f8bbd0', cor2: '#ffffff', olhos: '#ad1457', acessorio: 'chapeu' }),
  ]);

  /** Um boneco conferido (o que vem do armazenamento ou da descrição): só as peças conhecidas e cores #rrggbb. */
  function validarAvatar(a) {
    const base = AVATARES[0];
    if (!a || typeof a !== 'object') return { ...base };
    const cor = (v, p) => (typeof v === 'string' && COR_OK.test(v.toLowerCase()) ? v.toLowerCase() : p);
    const nome = typeof a.nome === 'string' ? a.nome.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 40) : ''; // eslint-disable-line no-control-regex
    return {
      id: typeof a.id === 'string' && /^[a-z0-9-]{1,30}$/.test(a.id) ? a.id : 'meu',
      nome: nome || 'Meu boneco',
      especie: ESPECIES.includes(a.especie) ? a.especie : base.especie,
      cor: cor(a.cor, base.cor), cor2: cor(a.cor2, base.cor2), olhos: cor(a.olhos, base.olhos),
      acessorio: ACESSORIOS.includes(a.acessorio) ? a.acessorio : 'nenhum',
    };
  }

  // o \b do JavaScript não entende acento ("óculos", "robô"): a fronteira aqui é qualquer coisa que não seja letra ou número
  const palavra = (alternativas) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternativas})(?![\\p{L}\\p{N}])`, 'u');
  const PALAVRAS_ESPECIE = Object.freeze([
    ['gato', palavra('gat[oa]s?|gatinh[oa]|felin[oa]|cat|neko')],
    ['raposa', palavra('raposa|raposinha|fox|kitsune|lob[oa]|cachorr[oa]|cão|cao|dog')],
    ['urso', palavra('urs[oa]|ursinh[oa]|panda|bear')],
    ['robo', palavra('rob[oô]s?|android[e]?|ciborgue|robot|máquina|maquina|mecha')],
    ['passaro', palavra('p[aá]ssar[oa]|passarinh[oa]|ave|pinguim|coruja|papagaio|bird')],
    ['alien', palavra('alien[ií]gena|alien|et|marciano')],
    ['coelho', palavra('coelh[oa]|coelhinh[oa]|bunny|rabbit')],
    ['pessoa', palavra('pessoa|menin[oa]|garot[oa]|mo[cç][oa]|homem|mulher|anime|humano|guri|guria')],
  ]);
  const CORES = Object.freeze([
    ['vermelh', '#e53935'], ['laranja', '#fb8c00'], ['amarel', '#fdd835'], ['verde', '#43a047'], ['azul', '#1e88e5'],
    ['roxo', '#8e24aa'], ['roxa', '#8e24aa'], ['lilás', '#b39ddb'], ['lilas', '#b39ddb'], ['rosa', '#f06292'],
    ['marrom', '#795548'], ['preto', '#212121'], ['preta', '#212121'], ['branc', '#fafafa'], ['cinza', '#9e9e9e'],
    ['dourad', '#ffc107'], ['prata', '#cfd8dc'], ['ciano', '#26c6da'], ['turquesa', '#26a69a'], ['bege', '#d7ccc8'],
  ]);
  const PALAVRAS_ACESSORIO = Object.freeze([
    ['oculos', palavra('[oó]culos|oclinhos?|glasses')], ['chapeu', palavra('chap[eé]u|bon[eé]|cartola|gorro|hat')],
    ['coroa', palavra('coroa|rei|rainha|princes[ae]|crown')], ['fone', palavra('fones?|headset|gamer|dj')],
    ['laco', palavra('la[cç]o|lacinho|fita|bow')],
  ]);

  /**
   * Monta um boneco a partir de uma descrição ("uma raposa azul de óculos", "robô prata com fone"), na hora e sem IA:
   * o bicho, até duas cores (a do corpo e a do detalhe) e um acessório. Devolve o boneco e o que foi entendido (para a
   * página dizer). Nunca usa foto nem rosto de ninguém: são só as peças do desenho daqui.
   */
  function avatarDaDescricao(descricao) {
    const t = String(descricao == null ? '' : descricao).toLowerCase().normalize('NFC').slice(0, 300);
    const entendido = [];
    const achada = PALAVRAS_ESPECIE.find(([, re]) => re.test(t));
    const especie = achada ? achada[0] : 'pessoa';
    if (achada) entendido.push(especie === 'robo' ? 'robô' : especie === 'passaro' ? 'pássaro' : especie);
    // as cores na ordem em que aparecem no texto
    const cores = CORES.map(([palavra, hex]) => ({ i: t.indexOf(palavra), palavra, hex })).filter((c) => c.i >= 0).sort((a, b) => a.i - b.i);
    const unicas = [];
    for (const c of cores) if (!unicas.some((u) => u.hex === c.hex)) unicas.push(c);
    const acessorio = (PALAVRAS_ACESSORIO.find(([, re]) => re.test(t)) || ['nenhum'])[0];
    if (acessorio !== 'nenhum') entendido.push({ oculos: 'óculos', chapeu: 'chapéu', coroa: 'coroa', fone: 'fone', laco: 'laço' }[acessorio]);
    const modelo = AVATARES.find((a) => a.especie === especie) || AVATARES[0];
    const a = validarAvatar({
      id: 'meu', nome: `Meu ${especie === 'robo' ? 'robô' : especie === 'passaro' ? 'pássaro' : especie}`,
      especie, cor: unicas[0] ? unicas[0].hex : modelo.cor, cor2: unicas[1] ? unicas[1].hex : modelo.cor2, olhos: modelo.olhos, acessorio,
    });
    for (const c of unicas.slice(0, 2)) entendido.push(c.palavra.replace(/(vermelh|amarel|branc|dourad)$/, '$1o'));
    return { avatar: a, entendido, achouAlgo: entendido.length > 0 };
  }

  return Object.freeze({
    P, MIN_PONTOS, NEUTRO, ESPECIES, ACESSORIOS, AVATARES,
    poseNeutra, poseDoRosto, calibrar, sorrisoDasExpressoes, suavizar, validarAvatar, avatarDaDescricao,
  });
});
