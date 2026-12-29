'use strict';
// v0.112.0: os arquivos da versão web saem mais leves: sem os comentários e sem o recuo das linhas. Um quarto do que o chat
// baixava eram explicações do código, que só interessam a quem abre o projeto. Nada mais muda: os nomes, os textos e as
// QUEBRAS DE LINHA ficam (um erro no navegador aponta a mesma linha do arquivo do projeto, e nenhum ponto e vírgula que o
// JavaScript põe sozinho muda de lugar). Um comentário que começa com "/*!" fica (o costume para licenças).
// tests/web.test.js compara, com o leitor de JavaScript do próprio Node, cada palavra do código antes e depois.

// depois destas palavras, uma barra começa uma expressão regular (e não uma divisão)
const ANTES_DE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const COM_PARENTESES = new Set(['if', 'while', 'for', 'with']);
const DE_NOME = /[\p{L}\p{N}_$\u200c\u200d]/u;

/** O fim de um texto entre aspas que começa em `i` (a posição depois da aspa que fecha). */
function fimDoTexto(s, i) {
  const aspa = s[i];
  let k = i + 1;
  while (k < s.length && s[k] !== aspa) k += s[k] === '\\' ? 2 : 1;
  return k + 1;
}
/** O fim de uma expressão regular que começa em `i` (com as letras do fim: /x/gi). */
function fimDaRegex(s, i) {
  let k = i + 1; let classe = false;
  while (k < s.length && (classe || s[k] !== '/')) {
    if (s[k] === '\n') throw new Error('enxugar: expressão regular sem fim');
    if (s[k] === '\\') k++; else if (s[k] === '[') classe = true; else if (s[k] === ']') classe = false;
    k++;
  }
  k++;
  while (k < s.length && DE_NOME.test(s[k])) k++;
  return k;
}
/** O pedaço de um texto com crase a partir de `i`: até a crase que fecha ou até um "${" (que volta a ser código). */
function pedacoDaCrase(s, i) {
  let k = i;
  while (k < s.length) {
    if (s[k] === '\\') { k += 2; continue; }
    if (s[k] === '`') return { fim: k + 1, codigo: false };
    if (s[k] === '$' && s[k + 1] === '{') return { fim: k + 2, codigo: true };
    k++;
  }
  throw new Error('enxugar: texto com crase sem fim');
}

/** O JavaScript sem os comentários e sem o recuo. Um código que ele não souber ler é um erro (o build para). */
function enxugarJs(codigo) {
  const s = String(codigo);
  const saida = []; // os pedaços (juntar um texto grande a cada linha ficava lento)
  let espaco = ''; // o espaço desde a última palavra: só sai se vier outra na mesma linha
  let i = 0;
  let ultimo = ''; // a última palavra ou sinal que conta (sem espaços nem comentários)
  let penultimo = '';
  let comecoDaLinha = true;
  const por = (t) => { if (!comecoDaLinha && espaco) saida.push(espaco); saida.push(t); espaco = ''; comecoDaLinha = false; };
  const pularLinhas = (n) => { saida.push('\n'.repeat(n)); espaco = ''; comecoDaLinha = true; };
  const abertos = []; // os parênteses, colchetes e chaves abertos: { sinal, regexDepois, crase }
  let fechou = null; // o último que fechou
  const anotar = (t) => { penultimo = ultimo; ultimo = t; };
  const regexAqui = () => {
    if (!ultimo) return true;
    if (ultimo === ')') return Boolean(fechou && fechou.regexDepois);
    if (ultimo === ']' || ultimo === '}' || ultimo === 'texto') return false;
    if (ultimo === '++' || ultimo === '--') return !(DE_NOME.test(penultimo.slice(-1)) || penultimo === ')' || penultimo === ']');
    if (DE_NOME.test(ultimo.slice(-1))) return ANTES_DE_REGEX.has(ultimo) && penultimo !== '.' && penultimo !== '?.';
    return true;
  };
  const crase = (de) => {
    const p = pedacoDaCrase(s, de);
    if (p.codigo) { abertos.push({ sinal: '{', crase: true }); anotar('${'); } else anotar('texto');
    return p.fim;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '\n') { pularLinhas(1); i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { espaco += c; i++; continue; }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const fim = s.indexOf('*/', i + 2);
      if (fim < 0) throw new Error('enxugar: comentário sem fim');
      const texto = s.slice(i, fim + 2);
      i = fim + 2;
      if (texto[2] === '!') { por(texto); continue; }
      const linhas = texto.split('\n').length - 1;
      if (linhas) pularLinhas(linhas); else espaco = espaco || ' ';
      continue;
    }
    let fim = i + 1;
    if (c === "'" || c === '"') { fim = fimDoTexto(s, i); anotar('texto'); } else if (c === '`') fim = crase(i + 1);
    else if (c === '/' && regexAqui()) { fim = fimDaRegex(s, i); anotar('texto'); } else if (DE_NOME.test(c)) {
      while (fim < s.length && DE_NOME.test(s[fim])) fim++;
      anotar(s.slice(i, fim));
    } else if ((c === '+' || c === '-') && s[i + 1] === c) { fim = i + 2; anotar(c + c); } else if (c === '?' && s[i + 1] === '.') { fim = i + 2; anotar('?.'); } else {
      if (c === '(' || c === '[' || c === '{') abertos.push({ sinal: c, regexDepois: c === '(' && COM_PARENTESES.has(ultimo) && penultimo !== '.' });
      if (c === ')' || c === ']' || c === '}') {
        fechou = abertos.pop() || null;
        if (!fechou || '([{'.indexOf(fechou.sinal) !== ')]}'.indexOf(c)) throw new Error(`enxugar: "${c}" sem par na linha ${s.slice(0, i).split('\n').length}`);
        if (fechou.crase) { fim = crase(i + 1); por(s.slice(i, fim)); i = fim; continue; }
      }
      anotar(c);
    }
    por(s.slice(i, fim));
    i = fim;
  }
  if (abertos.length) throw new Error(`enxugar: um "${abertos.pop().sinal}" ficou aberto`);
  return saida.join('');
}

/** O CSS sem os comentários, sem o recuo e sem as linhas vazias (o que está entre aspas não muda). */
function enxugarCss(codigo) {
  const s = String(codigo);
  let saida = '';
  for (let i = 0; i < s.length;) {
    if (s[i] === '"' || s[i] === "'") { const fim = fimDoTexto(s, i); saida += s.slice(i, fim); i = fim; continue; }
    if (s[i] === '/' && s[i + 1] === '*') {
      const fim = s.indexOf('*/', i + 2);
      if (fim < 0) throw new Error('enxugar: comentário sem fim no CSS');
      if (s[i + 2] === '!') saida += s.slice(i, fim + 2);
      i = fim + 2;
      continue;
    }
    saida += s[i++];
  }
  return `${saida.split('\n').map((l) => l.trim()).filter(Boolean).join('\n')}\n`;
}

/** Um arquivo da versão web pelo nome: o JavaScript e o CSS enxutos, o resto como veio. */
function enxugar(nome, conteudo) {
  const texto = () => (Buffer.isBuffer(conteudo) ? conteudo.toString('utf8') : String(conteudo));
  if (/\.js$/.test(nome)) return enxugarJs(texto());
  if (/\.css$/.test(nome)) return enxugarCss(texto());
  return conteudo;
}

module.exports = { enxugar, enxugarJs, enxugarCss };
