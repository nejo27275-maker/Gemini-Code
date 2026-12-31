// src/documentos/letras.js (v0.116.0) — as letras dos PDFs: o que cada código quer dizer nas codificações que o formato já traz
// prontas (WinAnsi, MacRoman, Standard, a fonte Symbol) e o nome que as fontes dão a cada desenho ("ccedilla" → "ç", "fi" → "fi").
'use strict';

const linha = (s) => Array.from(s);
const ASCII = linha(' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~');
/** 256 posições: o ASCII no lugar, e de 128 em diante o que vier (um espaço = nada). */
function montar(resto, trocas = {}) {
  const t = new Array(256).fill('');
  ASCII.forEach((c, i) => { t[32 + i] = c; });
  linha(resto).forEach((c, i) => { t[128 + i] = c === ' ' ? '' : c; });
  for (const [k, v] of Object.entries(trocas)) t[Number(k)] = v;
  return Object.freeze(t);
}
const LATIM1 = '¡¢£¤¥¦§¨©ª«¬ ®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿ';
const CODIFICACOES = Object.freeze(Object.assign(Object.create(null), {
  WinAnsiEncoding: montar(`€ ‚ƒ„…†‡ˆ‰Š‹Œ Ž  ‘’“”•–—˜™š›œ žŸ ${LATIM1}`, { 160: ' ', 173: '-' }),
  MacRomanEncoding: montar('ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ ÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ', { 202: ' ' }),
  StandardEncoding: montar(`${' '.repeat(33)}¡¢£⁄¥ƒ§¤'“«‹›ﬁﬂ –†‡· ¶•‚„”»…‰ ¿ \`´ˆ˜¯˘˙¨ ˚¸ ˝˛ˇ—${' '.repeat(16)}Æ ª    ŁØŒº     æ   ı  łøœß    `, { 39: '’', 96: '‘' }),
  vazia: montar(''),
}));
/** A fonte Symbol: as letras gregas e os sinais de conta. */
const SIMBOLO = (() => {
  const t = new Array(256).fill('');
  linha(' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_ αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼').forEach((c, i) => { t[32 + i] = c; });
  linha('€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈… ─↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑').forEach((c, i) => { t[160 + i] = c === ' ' ? '' : c; });
  return Object.freeze(t);
})();

const ACENTOS = Object.freeze(Object.assign(Object.create(null), {
  grave: '\u0300', acute: '\u0301', circumflex: '\u0302', tilde: '\u0303', macron: '\u0304', breve: '\u0306', dotaccent: '\u0307', dieresis: '\u0308',
  ring: '\u030a', hungarumlaut: '\u030b', caron: '\u030c', commaaccent: '\u0327', cedilla: '\u0327', ogonek: '\u0328',
}));
/** Os nomes que não saem de uma regra ("letra + acento"). */
const NOMES = (() => {
  const t = Object.create(null);
  const par = (s) => { const p = s.trim().split(/\s+/); for (let i = 0; i + 1 < p.length; i += 2) t[p[i]] = p[i + 1]; };
  par(`exclam ! quotedbl " numbersign # dollar $ percent % ampersand & quotesingle ' parenleft ( parenright ) asterisk * plus + comma , hyphen - period . slash /
    zero 0 one 1 two 2 three 3 four 4 five 5 six 6 seven 7 eight 8 nine 9 colon : semicolon ; less < equal = greater > question ? at @
    bracketleft [ backslash \\ bracketright ] asciicircum ^ underscore _ grave \` braceleft { bar | braceright } asciitilde ~
    exclamdown ¡ cent ¢ sterling £ currency ¤ yen ¥ brokenbar ¦ section § dieresis ¨ copyright © ordfeminine ª guillemotleft « logicalnot ¬ registered ® macron ¯
    degree ° plusminus ± twosuperior ² threesuperior ³ acute ´ mu µ paragraph ¶ periodcentered · middot · cedilla ¸ onesuperior ¹ ordmasculine º guillemotright »
    onequarter ¼ onehalf ½ threequarters ¾ questiondown ¿ multiply × divide ÷ AE Æ ae æ OE Œ oe œ Oslash Ø oslash ø Eth Ð eth ð Thorn Þ thorn þ germandbls ß
    Lslash Ł lslash ł dotlessi ı dotlessj ȷ Dcroat Đ dcroat đ Hbar Ħ hbar ħ
    quoteleft ‘ quoteright ’ quotedblleft “ quotedblright ” quotesinglbase ‚ quotedblbase „ guilsinglleft ‹ guilsinglright › endash – emdash — bullet • dagger † daggerdbl ‡
    ellipsis … perthousand ‰ fraction ⁄ trademark ™ Euro € florin ƒ circumflex ˆ tilde ˜ caron ˇ breve ˘ dotaccent ˙ ring ˚ hungarumlaut ˝ ogonek ˛
    ff ff fi fi fl fl ffi ffi ffl ffl
    minus − lessequal ≤ greaterequal ≥ notequal ≠ approxequal ≈ equivalence ≡ similar ∼ congruent ≅ proportional ∝ infinity ∞ summation ∑ product ∏ integral ∫ radical √
    partialdiff ∂ gradient ∇ element ∈ notelement ∉ intersection ∩ union ∪ propersubset ⊂ reflexsubset ⊆ logicaland ∧ logicalor ∨ universal ∀ existential ∃ emptyset ∅
    therefore ∴ angle ∠ perpendicular ⊥ dotmath ⋅ asteriskmath ∗ circleplus ⊕ circlemultiply ⊗ lozenge ◊
    arrowleft ← arrowup ↑ arrowright → arrowdown ↓ arrowboth ↔ arrowdblleft ⇐ arrowdblright ⇒ arrowdblboth ⇔
    Alpha Α Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι Kappa Κ Lambda Λ Mu Μ Nu Ν Xi Ξ Omicron Ο Pi Π Rho Ρ Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ Omega Ω
    alpha α beta β gamma γ delta δ epsilon ε epsilon1 ϵ zeta ζ eta η theta θ theta1 ϑ iota ι kappa κ lambda λ nu ν xi ξ omicron ο pi π omega1 ϖ rho ρ sigma σ sigma1 ς tau τ
    upsilon υ phi φ phi1 ϕ chi χ psi ψ omega ω
    square □ filledbox ■ blacksquare ■ circle ○ H18533 ■ checkmark ✓ a20 ✔ a21 ✕ a73 ■ a71 ● club ♣ diamond ♦ heart ♥ spade ♠
    fi_ fi numero № estimated ℮ minute ′ second ″
    minusplus ∓ circleminus ⊖ circledivide ⊘ circledot ⊙ circlecopyrt © openbullet ∘ equivasymptotic ≍ propersuperset ⊃ reflexsuperset ⊇ precedes ≺ follows ≻ precedesequal ⪯
    followsequal ⪰ lessmuch ≪ greatermuch ≫ similarequal ≃ arrownortheast ↗ arrownorthwest ↖ arrowsoutheast ↘ arrowsouthwest ↙ arrowbothv ↕ arrowdblup ⇑ arrowdbldown ⇓ arrowdblbothv ⇕
    prime ′ owner ∋ triangle △ triangleinv ▽ negationslash \u0338 mapsto ↦ Rfractur ℜ Ifractur ℑ latticetop ⊤ aleph ℵ unionmulti ⊎ unionsq ⊔ intersectionsq ⊓ subsetsqequal ⊑ supersetsqequal ⊒
    floorleft ⌊ floorright ⌋ ceilingleft ⌈ ceilingright ⌉ angbracketleft ⟨ angbracketright ⟩ bardbl ∥ vextendsingle | vextenddouble ∥ wreathproduct ≀ coproduct ∐ nabla ∇ contintegral ∮
    pi1 ϖ rho1 ϱ triangleright ▹ triangleleft ◃ star ⋆ flat ♭ natural ♮ sharp ♯ lscript ℓ weierstrass ℘ hatwide ˆ tildewide ˜ dotlessj ȷ suppress ’`);
  Object.assign(t, { space: ' ', nbspace: ' ', nonbreakingspace: ' ', softhyphen: '-', sfthyphen: '-', tab: ' ', visiblespace: ' ' });
  return Object.freeze(t);
})();

// os sinais de conta na ordem da fonte do TeX: as revistas da Elsevier chamam cada um pelo número dele ("C0" é o menos, "C2" o vezes)
const SINAIS_DO_TEX = Array.from('−·×∗÷⋄±∓⊕⊖⊗⊘⊙◯∘•≍≡⊆⊇≤≥⪯⪰∼≈⊂⊃≪≫≺≻←→↑↓↔↗↘≃⇐⇒⇑⇓⇔↖↙∝′∞∈∋');
const DA_ELSEVIER = Object.freeze(Object.assign(Object.create(null), { onequarter: '=', thorn: '+', eth: '(', Thorn: ')', onehalf: '[' }));
/** O mesmo que nomeParaTexto, numa fonte de nome conhecido que usa os nomes de outro jeito ("p ¼ 0" é "p = 0"). */
function nomeNaFonte(nome, fonte) {
  if (fonte.startsWith('Adv')) {
    const m = /^C(\d{1,2})$/.exec(nome);
    if (m && SINAIS_DO_TEX[Number(m[1])]) return SINAIS_DO_TEX[Number(m[1])];
    if (nome in DA_ELSEVIER && /^Adv(?:MacMth|P4C4E74)/.test(fonte)) return DA_ELSEVIER[nome];
  }
  return nomeParaTexto(nome);
}

/** O texto de um nome de desenho ("ccedilla" → "ç"); null quando o nome não diz ("g37"). */
function nomeParaTexto(nome) {
  let n = String(nome);
  const ponto = n.indexOf('.', 1);
  if (ponto > 0) n = n.slice(0, ponto); // "a.sc", "um.velho"
  if (n in NOMES) return NOMES[n];
  if (/^[A-Za-z]$/.test(n)) return n;
  const semTamanho = n.replace(/(?:[bB]igg?|text|display|oldstyle)$/, ''); // o LaTeX: "summationdisplay", "parenleftbigg", "threeoldstyle"
  if (semTamanho !== n && semTamanho in NOMES) return NOMES[semTamanho];
  let m = /^([A-Za-z])(grave|acute|circumflex|tilde|macron|breve|dotaccent|dieresis|ring|hungarumlaut|caron|commaaccent|cedilla|ogonek)$/.exec(n);
  if (m) return (m[1] + ACENTOS[m[2]]).normalize('NFC');
  m = /^uni((?:[0-9A-F]{4}){1,8})$/.exec(n);
  if (m) return m[1].match(/.{4}/g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');
  m = /^u([0-9A-F]{4,6})$/.exec(n);
  if (m) { const c = parseInt(m[1], 16); return c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : null; }
  if (n.includes('_')) { const p = n.split('_').slice(0, 8).map((x) => (x ? nomeParaTexto(x) : '')); return p.every((x) => x !== null) ? p.join('') : null; }
  return null;
}

/**
 * A tabela "código → letra" que vem DENTRO de uma fonte Type 1 (o LaTeX não a repete no PDF: sem ela, "x ∈ {3}" saía "x 2 f3g").
 * @param {Buffer} dados o programa da fonte @returns {string[]|null} 256 posições, ou null quando ele não traz uma
 */
function codificacaoDaFonte(dados) {
  const fim = dados.indexOf('eexec');
  const s = dados.toString('latin1', 0, Math.min(fim < 0 ? dados.length : fim, 65536));
  if (/\/Encoding\s+StandardEncoding\b/.test(s)) return CODIFICACOES.StandardEncoding;
  const t = new Array(256).fill('');
  let quantas = 0;
  for (const [, c, nome] of s.matchAll(/\bdup\s+(\d{1,3})\s*\/([^\s/{}()<>[\]%]{1,64})\s+put\b/g)) {
    const x = Number(c) < 256 && nome !== '.notdef' ? nomeParaTexto(nome) : null;
    if (x) { t[Number(c)] = x; quantas++; }
  }
  return quantas ? t : null;
}

module.exports = { CODIFICACOES, SIMBOLO, nomeParaTexto, nomeNaFonte, codificacaoDaFonte };
