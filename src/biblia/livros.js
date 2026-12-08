// src/biblia/livros.js (v0.62.0) — os livros da Bíblia e as referências escritas por uma pessoa.
//  - Os 66 livros do cânon protestante e os 7 deuterocanônicos das Bíblias católicas, na ordem católica (tirando os
//    sete, fica a ordem protestante). Cada um com o código USFM (o dos arquivos), o nome, a abreviação e os capítulos.
//  - lerReferencia: "João 3:16", "Jo 3.16-18", "jo 3,16" (a vírgula católica), "1 Co 13", "I Samuel 3",
//    "Salmo 23", "Jd 5" (livro de um capítulo só: é o versículo), "João capítulo 3 versículo 16".
// Puro: nada de disco nem de rede.
'use strict';

// [id USFM, nome, abreviação, capítulos, testamento ('AT'|'NT'), deuterocanônico, outros nomes]
const TABELA = [
  ['GEN', 'Gênesis', 'Gn', 50, 'AT', false, ['gen']],
  ['EXO', 'Êxodo', 'Êx', 40, 'AT', false, ['exo', 'ex']],
  ['LEV', 'Levítico', 'Lv', 27, 'AT', false, ['lev']],
  ['NUM', 'Números', 'Nm', 36, 'AT', false, ['num']],
  ['DEU', 'Deuteronômio', 'Dt', 34, 'AT', false, ['deut']],
  ['JOS', 'Josué', 'Js', 24, 'AT', false, ['jos']],
  ['JDG', 'Juízes', 'Jz', 21, 'AT', false, ['jui']],
  ['RUT', 'Rute', 'Rt', 4, 'AT', false, ['rut']],
  ['1SA', '1 Samuel', '1Sm', 31, 'AT', false, ['1sam']],
  ['2SA', '2 Samuel', '2Sm', 24, 'AT', false, ['2sam']],
  ['1KI', '1 Reis', '1Rs', 22, 'AT', false, ['1re']],
  ['2KI', '2 Reis', '2Rs', 25, 'AT', false, ['2re']],
  ['1CH', '1 Crônicas', '1Cr', 29, 'AT', false, ['1cron', '1 paralipomenos']],
  ['2CH', '2 Crônicas', '2Cr', 36, 'AT', false, ['2cron', '2 paralipomenos']],
  ['EZR', 'Esdras', 'Ed', 10, 'AT', false, ['esd']],
  ['NEH', 'Neemias', 'Ne', 13, 'AT', false, ['nee']],
  ['TOB', 'Tobias', 'Tb', 14, 'AT', true, ['tob']],
  ['JDT', 'Judite', 'Jt', 16, 'AT', true, ['jdt']],
  ['EST', 'Ester', 'Et', 10, 'AT', false, ['est']],
  ['1MA', '1 Macabeus', '1Mc', 16, 'AT', true, ['1mac']],
  ['2MA', '2 Macabeus', '2Mc', 15, 'AT', true, ['2mac']],
  ['JOB', 'Jó', 'Jó', 42, 'AT', false, ['job']],
  ['PSA', 'Salmos', 'Sl', 150, 'AT', false, ['salmo', 'sal', 'ps']],
  ['PRO', 'Provérbios', 'Pv', 31, 'AT', false, ['prov', 'pr']],
  ['ECC', 'Eclesiastes', 'Ec', 12, 'AT', false, ['ecle', 'qoelet', 'coelet']],
  ['SNG', 'Cântico dos Cânticos', 'Ct', 8, 'AT', false, ['canticos', 'cantico', 'cantares', 'cantares de salomao', 'cant']],
  ['WIS', 'Sabedoria', 'Sb', 19, 'AT', true, ['sab']],
  ['SIR', 'Eclesiástico', 'Eclo', 51, 'AT', true, ['sirácida', 'siracida', 'sir']],
  ['ISA', 'Isaías', 'Is', 66, 'AT', false, ['isa']],
  ['JER', 'Jeremias', 'Jr', 52, 'AT', false, ['jer']],
  ['LAM', 'Lamentações', 'Lm', 5, 'AT', false, ['lam']],
  ['BAR', 'Baruc', 'Br', 6, 'AT', true, ['baruque', 'bar']],
  ['EZK', 'Ezequiel', 'Ez', 48, 'AT', false, ['eze']],
  ['DAN', 'Daniel', 'Dn', 12, 'AT', false, ['dan']],
  ['HOS', 'Oseias', 'Os', 14, 'AT', false, ['oséias', 'ose']],
  ['JOL', 'Joel', 'Jl', 3, 'AT', false, []],
  ['AMO', 'Amós', 'Am', 9, 'AT', false, []],
  ['OBA', 'Obadias', 'Ob', 1, 'AT', false, ['abdias', 'abd']],
  ['JON', 'Jonas', 'Jn', 4, 'AT', false, []],
  ['MIC', 'Miqueias', 'Mq', 7, 'AT', false, ['miquéias', 'miq']],
  ['NAM', 'Naum', 'Na', 3, 'AT', false, []],
  ['HAB', 'Habacuque', 'Hc', 3, 'AT', false, ['habacuc', 'hab']],
  ['ZEP', 'Sofonias', 'Sf', 3, 'AT', false, ['sof']],
  ['HAG', 'Ageu', 'Ag', 2, 'AT', false, []],
  ['ZEC', 'Zacarias', 'Zc', 14, 'AT', false, ['zac']],
  ['MAL', 'Malaquias', 'Ml', 4, 'AT', false, ['mal']],
  ['MAT', 'Mateus', 'Mt', 28, 'NT', false, ['mat']],
  ['MRK', 'Marcos', 'Mc', 16, 'NT', false, ['mar', 'mr']],
  ['LUK', 'Lucas', 'Lc', 24, 'NT', false, ['luc']],
  ['JHN', 'João', 'Jo', 21, 'NT', false, ['joa']],
  ['ACT', 'Atos', 'At', 28, 'NT', false, ['atos dos apostolos']],
  ['ROM', 'Romanos', 'Rm', 16, 'NT', false, ['rom']],
  ['1CO', '1 Coríntios', '1Co', 16, 'NT', false, ['1cor']],
  ['2CO', '2 Coríntios', '2Co', 13, 'NT', false, ['2cor']],
  ['GAL', 'Gálatas', 'Gl', 6, 'NT', false, ['gal']],
  ['EPH', 'Efésios', 'Ef', 6, 'NT', false, ['efe']],
  ['PHP', 'Filipenses', 'Fp', 4, 'NT', false, ['fil', 'flp']],
  ['COL', 'Colossenses', 'Cl', 4, 'NT', false, ['col']],
  ['1TH', '1 Tessalonicenses', '1Ts', 5, 'NT', false, ['1tes']],
  ['2TH', '2 Tessalonicenses', '2Ts', 3, 'NT', false, ['2tes']],
  ['1TI', '1 Timóteo', '1Tm', 6, 'NT', false, ['1tim']],
  ['2TI', '2 Timóteo', '2Tm', 4, 'NT', false, ['2tim']],
  ['TIT', 'Tito', 'Tt', 3, 'NT', false, ['tit']],
  ['PHM', 'Filemom', 'Fm', 1, 'NT', false, ['filemon', 'flm']],
  ['HEB', 'Hebreus', 'Hb', 13, 'NT', false, ['heb']],
  ['JAS', 'Tiago', 'Tg', 5, 'NT', false, ['tia']],
  ['1PE', '1 Pedro', '1Pe', 5, 'NT', false, ['1ped', '1pd']],
  ['2PE', '2 Pedro', '2Pe', 3, 'NT', false, ['2ped', '2pd']],
  ['1JN', '1 João', '1Jo', 5, 'NT', false, ['1joa']],
  ['2JN', '2 João', '2Jo', 1, 'NT', false, ['2joa']],
  ['3JN', '3 João', '3Jo', 1, 'NT', false, ['3joa']],
  ['JUD', 'Judas', 'Jd', 1, 'NT', false, []],
  ['REV', 'Apocalipse', 'Ap', 22, 'NT', false, ['apo', 'revelacao']],
];

const LIVROS = Object.freeze(TABELA.map(([id, nome, abrev, capitulos, testamento, deutero], ordem) => Object.freeze({ id, nome, abrev, capitulos, testamento, deutero, ordem })));
const POR_ID = new Map(LIVROS.map((l) => [l.id, l]));
const CANON_66 = Object.freeze(LIVROS.filter((l) => !l.deutero).map((l) => l.id));
const CANON_73 = Object.freeze(LIVROS.map((l) => l.id));

/** Minúsculas, sem acentos, sem pontos, espaços simples; "I Samuel" -> "1 samuel", "primeira" -> "1". */
function normalizar(t) {
  return String(t || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[º°ª]/g, '')
    .replace(/\b(primeir[oa]|1[oa])\b/g, '1').replace(/\b(segund[oa]|2[oa])\b/g, '2').replace(/\b(terceir[oa]|3[oa])\b/g, '3')
    .replace(/^(iii|ii|i)(?=\s+[a-z])/, (r) => String(r.length))
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const semEspaco = (t) => t.replace(/\s+/g, '');

// todos os jeitos de escrever cada livro, normalizados e sem espaço ("1 samuel" e "1samuel" viram "1samuel")
const NOMES = new Map();
for (const [id, nome, abrev, , , , outros] of TABELA) {
  for (const n of [nome, abrev, id, ...outros]) {
    const k = semEspaco(normalizar(n));
    if (k && !NOMES.has(k)) NOMES.set(k, id);
  }
}
// "jo" é João (como nas Bíblias em português); Jó se escreve "Jó" ou "job". Sem acento, "jo" fica com João.
NOMES.set('jo', 'JHN');

/** O livro pelo nome, abreviação ou código. @returns {string|null} o id USFM */
function livroDe(texto) {
  const k = semEspaco(normalizar(texto));
  if (!k) return null;
  if (texto && /^\s*j[óò]\s*$/i.test(String(texto))) return 'JOB';
  return NOMES.get(k) || null;
}

/**
 * Lê uma referência. @returns {{ livro: string, capitulo: number|null, inicio: number|null, fim: number|null }}
 * Lança um Error com uma frase clara quando não entende.
 */
function lerReferencia(texto) {
  const original = String(texto || '').trim().slice(0, 120);
  if (!original) throw new Error('escreva a referência, por exemplo: João 3:16');
  // "Jó 1" com acento: o acento decide (sem ele, "jo" é João)
  const jo = /^\s*j[óò](?=[\s\d.:,]|$)/i.test(original);
  let t = normalizar(original)
    .replace(/\s+(?:capitulos?|cap)\s+/g, ' ')
    .replace(/\s+(?:versiculos?|vers|vv?)\s+/g, ':')
    .replace(/\s*[–—]\s*/g, '-');
  t = t.replace(/\s*([:,-])\s*/g, '$1');
  const m = /^(.+?)\s*(\d{1,3})(?:\s*[:,\s]\s*(\d{1,3})(?:-(\d{1,3}))?)?$/.exec(t);
  let livro;
  let capitulo = null;
  let inicio = null;
  let fim = null;
  if (m) {
    livro = jo && semEspaco(m[1]) === 'jo' ? 'JOB' : livroDe(m[1]);
    capitulo = Number(m[2]);
    if (m[3] !== undefined) inicio = Number(m[3]);
    if (m[4] !== undefined) fim = Number(m[4]);
  } else {
    livro = jo && semEspaco(t) === 'jo' ? 'JOB' : livroDe(t);
  }
  if (!livro) throw new Error(`não reconheci o livro em "${original.slice(0, 40)}" (exemplos: Gênesis, Gn, Salmos, Sl, João, Jo, 1 Coríntios, 1Co)`);
  const l = POR_ID.get(livro);
  // livro de um capítulo só: "Judas 5" é o versículo 5
  if (l.capitulos === 1 && capitulo !== null && inicio === null && capitulo > 1) { inicio = capitulo; capitulo = 1; }
  if (capitulo !== null) {
    if (capitulo < 1 || capitulo > l.capitulos) throw new Error(`${l.nome} tem ${l.capitulos} ${l.capitulos === 1 ? 'capítulo' : 'capítulos'}`);
    if (inicio !== null && inicio < 1) throw new Error('o versículo começa no 1');
    if (fim !== null && fim < inicio) throw new Error('o fim do trecho vem antes do começo');
    if (fim !== null && fim === inicio) fim = null;
  }
  return { livro, capitulo, inicio, fim };
}

/** "João 3:16-18", "Salmos 23", "Rute". */
function formatarReferencia({ livro, capitulo = null, inicio = null, fim = null }, { abreviado = false } = {}) {
  const l = POR_ID.get(livro);
  const nome = l ? (abreviado ? l.abrev : l.nome) : String(livro);
  if (capitulo === null || capitulo === undefined) return nome;
  return `${nome} ${capitulo}${inicio ? `:${inicio}${fim ? `-${fim}` : ''}` : ''}`;
}

// ---------------------------------------------------------------------------
// Versículo do dia: só as referências (o texto vem da tradução instalada). Versículos conhecidos e queridos em
// todas as tradições cristãs. Salmos na numeração hebraica (a das Bíblias protestantes e das católicas recentes).
// ---------------------------------------------------------------------------
const VERSICULOS_DO_DIA = Object.freeze([
  'JHN 3:16', 'PSA 23:1', 'PHP 4:13', 'PRO 3:5-6', 'ISA 41:10', 'ROM 8:28', 'JER 29:11', 'MAT 11:28', 'JOS 1:9', 'PSA 46:1',
  '2TI 1:7', 'MAT 6:33', 'ROM 12:2', '1CO 13:4-7', 'GAL 5:22-23', 'HEB 11:1', 'PSA 119:105', 'ISA 40:31', 'MAT 5:9', 'JHN 14:6',
  'JHN 14:27', 'ROM 5:8', 'EPH 2:8-9', '1JN 4:8', '1JN 4:19', 'PSA 37:5', 'PSA 91:1-2', 'PSA 121:1-2', 'LAM 3:22-23', 'MIC 6:8',
  'MAT 22:37-39', 'MAT 7:7', 'MAT 7:12', 'LUK 6:31', 'JHN 13:34-35', 'JHN 15:13', 'ROM 15:13', '2CO 5:17', '2CO 12:9', 'GAL 2:20',
  'EPH 4:32', 'PHP 4:6-7', 'COL 3:23', '1TH 5:16-18', 'HEB 13:5', 'JAS 1:5', 'JAS 1:19', '1PE 5:7', 'REV 21:4', 'PSA 34:18',
  'PSA 55:22', 'PSA 139:14', 'PRO 16:3', 'PRO 18:10', 'ECC 3:1', 'ISA 26:3', 'ISA 43:2', 'ZEP 3:17', 'NAM 1:7', 'MAT 5:14',
  'MAT 5:16', 'MAT 6:34', 'MAT 28:20', 'MRK 10:27', 'LUK 1:37', 'JHN 1:5', 'JHN 8:32', 'JHN 10:10', 'JHN 11:25', 'JHN 16:33',
  'ACT 1:8', 'ROM 1:16', 'ROM 8:38-39', 'ROM 12:12', '1CO 10:13', '1CO 16:14', '2CO 4:16', 'EPH 3:20', 'EPH 6:10', 'PHP 1:6',
  'PHP 2:3-4', 'COL 3:12', '1TI 4:12', '2TI 3:16', 'HEB 4:16', 'HEB 12:1-2', 'JAS 4:8', '1JN 1:9', '1JN 3:18', 'PSA 16:8',
  'PSA 27:1', 'PSA 103:2-3', 'PSA 118:24', 'PRO 4:23', 'PRO 17:17', 'ISA 9:6', 'ISA 30:15', 'DEU 31:6', 'NUM 6:24-26', 'RUT 1:16',
  '1SA 16:7', 'NEH 8:10', 'PSA 1:1-2', 'PSA 19:14', 'PSA 42:11', 'PSA 51:10', 'PSA 62:1', 'PSA 100:4-5', 'PSA 145:18', 'JER 17:7',
  'EZK 36:26', 'HOS 6:6', 'HAB 3:19', 'MAT 18:20', 'LUK 15:7', 'JHN 6:35', 'ACT 20:35', 'ROM 13:10', '1CO 15:58', 'GAL 6:9',
  'EPH 5:2', 'PHP 4:8', '2TH 3:16', 'HEB 10:23', '1PE 4:8', '1JN 5:14', 'REV 3:20', 'PSA 18:2', 'PSA 32:8', 'PSA 90:12',
]);

/** "JHN 3:16-18" -> { livro, capitulo, inicio, fim } */
function deCodigo(codigo) {
  const m = /^([1-3A-Z]{3}) (\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/.exec(String(codigo));
  if (!m || !POR_ID.has(m[1])) throw new Error(`código de referência inválido: ${String(codigo).slice(0, 30)}`);
  return { livro: m[1], capitulo: Number(m[2]), inicio: Number(m[3]), fim: m[4] ? Number(m[4]) : null };
}

/** O versículo do dia (o mesmo o dia inteiro, em qualquer lugar do aparelho). `data`: um Date (o dia local). */
function versiculoDoDia(data = new Date()) {
  const inicioDoAno = new Date(data.getFullYear(), 0, 1);
  const dia = Math.floor((new Date(data.getFullYear(), data.getMonth(), data.getDate()) - inicioDoAno) / 86400000);
  const i = (dia + data.getFullYear() * 7) % VERSICULOS_DO_DIA.length;
  return deCodigo(VERSICULOS_DO_DIA[i]);
}

// ---------------------------------------------------------------------------
// Planos de leitura (por capítulos)
// ---------------------------------------------------------------------------
const PLANOS = Object.freeze({
  ano: Object.freeze({ nome: 'A Bíblia em 1 ano', dias: 365, livros: 'todos' }),
  nt90: Object.freeze({ nome: 'O Novo Testamento em 90 dias', dias: 90, livros: 'NT' }),
  evangelhos30: Object.freeze({ nome: 'Os Evangelhos em 30 dias', dias: 30, livros: Object.freeze(['MAT', 'MRK', 'LUK', 'JHN']) }),
  salmos30: Object.freeze({ nome: 'Os Salmos em 30 dias', dias: 30, livros: Object.freeze(['PSA']) }),
  proverbios31: Object.freeze({ nome: 'Provérbios em 31 dias (um capítulo por dia)', dias: 31, livros: Object.freeze(['PRO']) }),
});

/**
 * Os capítulos de cada dia do plano. `canon`: '66' (protestante) ou '73' (com os deuterocanônicos).
 * @returns {Array<Array<{livro: string, capitulo: number}>>} um item por dia
 */
// v0.92.0: só um plano DA lista. "hasOwnProperty" e "constructor" vinham do Object: iniciarPlano gravava o plano.json
// e depois quebrava ("ids is not iterable"), e a Bíblia ficava quebrada até a pessoa parar o plano.
const planoValido = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PLANOS, id);

function leiturasDoPlano(idPlano, { canon = '66' } = {}) {
  const plano = planoValido(idPlano) ? PLANOS[idPlano] : null;
  if (!plano) throw new Error(`plano desconhecido: ${String(idPlano).slice(0, 30)} (planos: ${Object.keys(PLANOS).join(', ')})`);
  const base = canon === '73' ? CANON_73 : CANON_66;
  const ids = plano.livros === 'todos' ? base : plano.livros === 'NT' ? base.filter((id) => POR_ID.get(id).testamento === 'NT') : plano.livros;
  const caps = [];
  for (const id of ids) for (let c = 1; c <= POR_ID.get(id).capitulos; c++) caps.push({ livro: id, capitulo: c });
  const dias = [];
  for (let d = 0; d < plano.dias; d++) dias.push(caps.slice(Math.floor((d * caps.length) / plano.dias), Math.floor(((d + 1) * caps.length) / plano.dias)));
  return dias;
}

/** "Gênesis 1–3", "Mateus 28; Marcos 1–2" (os capítulos do dia, juntos por livro). */
function textoDaLeitura(caps) {
  const grupos = [];
  for (const c of caps) {
    const g = grupos[grupos.length - 1];
    if (g && g.livro === c.livro && g.ate === c.capitulo - 1) g.ate = c.capitulo; else grupos.push({ livro: c.livro, de: c.capitulo, ate: c.capitulo });
  }
  return grupos.map((g) => `${POR_ID.get(g.livro).nome} ${g.de}${g.ate !== g.de ? `–${g.ate}` : ''}`).join('; ');
}

module.exports = {
  LIVROS, POR_ID, CANON_66, CANON_73, PLANOS, VERSICULOS_DO_DIA, planoValido,
  normalizar, livroDe, lerReferencia, formatarReferencia, deCodigo, versiculoDoDia, leiturasDoPlano, textoDaLeitura,
};
