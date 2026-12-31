'use strict';
// v0.115.0: a pessoa escolhe o tema: claro, escuro ou o do aparelho. As folhas de estilo continuam escritas com uma parte só
// para o escuro, "@media (prefers-color-scheme: dark)". Na hora de servir (o site e a versão web), esta função repete essa
// parte para <html data-tema="escuro"> e a desliga em <html data-tema="claro">; quem põe o data-tema é o tema.js, antes do
// primeiro desenho. O :where() não muda o peso das regras: nada mais nas folhas precisa saber da escolha.

const COMECO = '@media (prefers-color-scheme: dark) {';

/** Onde fecha a chave aberta em `i`. */
function fimDoBloco(css, i) {
  let fundo = 0;
  for (let k = i; k < css.length; k++) {
    if (css[k] === '{') fundo++;
    else if (css[k] === '}' && --fundo === 0) return k;
  }
  throw new Error('tema: a parte do escuro não fecha');
}

/** As regras de um bloco simples: [seletor, declarações]. */
function regrasDe(bloco) {
  const regras = [];
  for (const m of bloco.matchAll(/([^{}]+)\{([^{}]*)\}/g)) regras.push([m[1].trim(), m[2].trim().replace(/\s*\n\s*/g, ' ')]);
  if (/[^\s]/.test(bloco.replace(/[^{}]+\{[^{}]*\}/g, '')) || regras.some(([s]) => s.startsWith('@'))) throw new Error('tema: na parte do escuro só cabem regras simples');
  return regras;
}

/** ":root" -> ":root:where(...)"; ".x .y" -> ":where(:root...) .x .y": o peso continua o mesmo. */
const seletorCom = (seletor, condicao) => seletor.split(',').map((s) => s.trim())
  .map((s) => (/^:root(?![\w-])/.test(s) ? s.replace(':root', `:root:where(${condicao})`) : `:where(:root${condicao}) ${s}`)).join(', ');
const escrever = (regras, condicao) => regras.map(([s, d]) => `${seletorCom(s, condicao)} { ${d} }`).join(' ');

/** A folha com a escolha do tema. As linhas ficam onde estavam (a parte repetida vai no fim da última linha do bloco). */
function comEscolhaDeTema(folha) {
  const css = String(folha);
  let saida = '';
  let i = 0;
  for (let a = css.indexOf(COMECO); a >= 0; a = css.indexOf(COMECO, i)) {
    const abre = a + COMECO.length - 1;
    const fecha = fimDoBloco(css, abre);
    const dentro = css.slice(abre + 1, fecha);
    const regras = regrasDe(dentro.replace(/\/\*[\s\S]*?\*\//g, ''));
    const linhas = '\n'.repeat(dentro.split('\n').length - 1);
    saida += `${css.slice(i, a)}${COMECO} ${escrever(regras, ':not([data-tema="claro"])')} }${linhas} ${escrever(regras, '[data-tema="escuro"]')}`;
    i = fecha + 1;
  }
  return saida + css.slice(i);
}

module.exports = { comEscolhaDeTema };
