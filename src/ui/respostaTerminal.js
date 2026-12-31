// src/ui/respostaTerminal.js (v0.107.0) — a resposta da IA desenhada no terminal, como na página: negrito, títulos, listas,
// tabelas, citações, código e as contas em texto corrido (x², √2, 1/3), no lugar dos sinais crus (**, ##, |---|, $\frac{...}$).
//  - lê com o mesmo núcleo das páginas (src/site/publico/markdown-nucleo.js) e só acrescenta: o terminal não apaga o que já
//    escreveu, então o que ainda pode mudar (uma conta, uma tabela, a última palavra) espera um instante;
//  - a linha quebra entre as palavras, com o recuo da lista: numa tela de celular (umas 45 colunas), o terminal cortava as
//    palavras no meio. Código e endereço não são quebrados;
//  - uma tabela que não cabe na largura vira uma lista ("Preço: R$ 10");
//  - as cores são nossas: o texto chega aqui já sem os controles da IA (paraTerminal), e nada dele vira comando do terminal.
// Fora de um terminal (saída para um arquivo, sem cor), quem chama escreve o Markdown como veio.
'use strict';

const M = require('../site/publico/markdown-nucleo');
const F = require('../site/publico/formula-nucleo');
const C = require('../site/publico/codigo-nucleo');

const ESC = String.fromCharCode(27);
const SEM_ESTILO = `${ESC}[0m`;
const NEGRITO = '1';
const FRACO = '2';
const ITALICO = '3';
const SUBLINHADO = '4';
const RISCADO = '9';
const CODIGO = '36';
const MIN_LARGURA = 24;
const MAX_LARGURA = 110; // numa janela larga, a linha comprida demais cansa
const MARCAS = ['•', '◦', '▪'];
const ABERTOS = 2; // os últimos blocos, que o texto seguinte ainda pode mudar
const ESTILOS = Object.freeze(Object.assign(Object.create(null), {
  negrito: NEGRITO, italico: ITALICO, riscado: RISCADO, sublinhado: SUBLINHADO, marca: NEGRITO, tecla: NEGRITO,
}));

// v0.115.0: as cores do código, só as básicas (cada tema de terminal já as deixa legíveis no fundo dele)
const VERMELHO = '31';
const VERDE = '32';
const AMARELO = '33';
const CORES_DO_CODIGO = Object.freeze(Object.assign(Object.create(null), {
  c: FRACO, t: VERDE, n: AMARELO, k: CODIGO, f: NEGRITO, i: CODIGO, a: CODIGO, v: AMARELO, mais: VERDE, menos: VERMELHO,
}));

const SEM_LARGURA = /[\p{Mn}\p{Me}\u200b-\u200d\u2060]|[\ufe00-\ufe0f]/u;
const DOBRADA = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1f64f}\u{1f680}-\u{1f6ff}\u{1f900}-\u{1faff}\u{20000}-\u{3fffd}]/u;
/** Quantas colunas um texto ocupa (um emoji ocupa duas; um acento separado, nenhuma). */
function colunas(texto) {
  let n = 0;
  for (const c of texto) n += c < '\u0300' ? 1 : SEM_LARGURA.test(c) ? 0 : DOBRADA.test(c) ? 2 : 1;
  return n;
}

const com = (estilo, mais) => (mais && !estilo.split(';').includes(mais) ? (estilo ? `${estilo};${mais}` : mais) : estilo);

/** Os nós de uma linha -> pedaços [estilo, texto]. */
function pedacos(nos, estilo = '') {
  const out = [];
  for (const n of nos) {
    if (n.t === 'texto') out.push([estilo, n.v]);
    else if (n.t === 'quebra') out.push([estilo, '\n']);
    else if (n.t === 'codigo') out.push([com(estilo, CODIGO), n.v]);
    else if (n.t === 'formula') out.push([estilo, n.bloco ? `\n${F.paraTexto(n.tex)}${n.depois}\n` : `${n.antes}${F.paraTexto(n.tex)}${n.depois}`]);
    else if (n.t === 'link') {
      if (n.nu) out.push([com(estilo, SUBLINHADO), n.href]);
      else out.push(...pedacos(n.filhos, com(estilo, SUBLINHADO)), [com(estilo, FRACO), ` (${n.href})`]);
    } else if ((n.t === 'sub' || n.t === 'sup') && /^[\p{L}\p{N}+-]{1,12}$/u.test(textoDe(pedacos(n.filhos)))) {
      out.push([estilo, F.paraTexto(`x${n.t === 'sub' ? '_' : '^'}{${textoDe(pedacos(n.filhos))}}`).slice(1)]); // H<sub>2</sub>O -> H₂O
    } else out.push(...pedacos(n.filhos || [], com(estilo, ESTILOS[n.t] || '')));
  }
  return out;
}
const textoDe = (ps) => ps.map((p) => p[1]).join('');

/** Uma linha lógica: o que vem antes dela, o recuo de quando ela quebra, os pedaços, e se pode quebrar. */
const linha = (ps, { antes = [], recuo = '', inteira = false } = {}) => ({ antes, recuo, ps, inteira });

/** Os pedaços de um parágrafo em linhas lógicas (cada quebra escrita pela IA começa outra). */
function linhasDe(ps) {
  const linhas = [[]];
  for (const [e, t] of ps) {
    t.split('\n').forEach((x, k) => {
      if (k) linhas.push([]);
      if (x) linhas[linhas.length - 1].push([e, x]);
    });
  }
  return linhas.filter((l, k) => l.length || (k > 0 && k < linhas.length - 1)).map((l) => linha(l));
}

/** O mesmo grupo de linhas dentro de um item, de uma citação...: `marca` na primeira, `resto` nas outras. */
function dentroDe(linhas, marca, resto) {
  const larg = colunas(textoDe(resto));
  return linhas.map((l, k) => ({ ...l, antes: [...(k ? resto : marca), ...l.antes], recuo: (l.barra || resto.some((p) => p[1].trim()) ? textoDe(resto) : ' '.repeat(larg)) + l.recuo, barra: l.barra || resto.some((p) => p[1].trim()) }));
}

function tabela(b, largura) {
  const linhas = [b.cabecalho, ...b.linhas].map((l) => l.map((c) => pedacos(c).map(([e, t]) => [e, t.replace(/\n+/g, ' · ')])));
  const larguras = b.cabecalho.map((_, k) => Math.max(1, ...linhas.map((l) => colunas(textoDe(l[k] || [])))));
  const total = larguras.reduce((a, x) => a + x, 0) + 3 * (larguras.length - 1);
  if (total <= largura) {
    const encher = (ps, k) => {
      const falta = larguras[k] - colunas(textoDe(ps));
      const esquerda = b.alinhamentos[k] === 'direita' ? falta : b.alinhamentos[k] === 'centro' ? Math.floor(falta / 2) : 0;
      return [['', ' '.repeat(esquerda)], ...ps, ['', ' '.repeat(k === larguras.length - 1 ? 0 : falta - esquerda)]];
    };
    return linhas.flatMap((l, n) => {
      const ps = larguras.flatMap((_, k) => [...(k ? [[FRACO, ' │ ']] : []), ...encher((l[k] || []).map(([e, t]) => [n ? e : com(e, NEGRITO), t]), k)]);
      const x = linha(ps, { inteira: true });
      return n ? [x] : [x, linha([[FRACO, larguras.map((w) => '─'.repeat(w)).join('─┼─')]], { inteira: true })];
    });
  }
  // não cabe (o celular em pé): cada linha da tabela vira um item, com o nome de cada coluna
  return b.linhas.flatMap((_, n) => {
    const l = linhas[n + 1];
    return l.flatMap((ps, k) => {
      const nome = textoDe(linhas[0][k] || []).trim();
      if (!k) return dentroDe([linha(ps.map(([e, t]) => [com(e, NEGRITO), t]))], [['', '• ']], [['', '  ']]);
      return textoDe(ps).trim() ? [linha([[FRACO, nome ? `${nome}: ` : ''], ...ps], { antes: [['', '  ']], recuo: '    ' })] : [];
    });
  });
}

/** O que ainda está chegando é um código (também dentro de um item ou de uma citação)? */
function temCodigoAberto(b) {
  if (!b) return false;
  if (b.tipo === 'codigo') return Boolean(b.aberto);
  if (b.tipo === 'citacao') return temCodigoAberto(b.blocos[b.blocos.length - 1]);
  const it = b.tipo === 'lista' ? b.itens[b.itens.length - 1] : null;
  return Boolean(it) && temCodigoAberto(it.blocos[it.blocos.length - 1]);
}

function linhasDoBloco(b, largura, nivel) {
  if (b.tipo === 'paragrafo') return linhasDe(pedacos(b.inline));
  if (b.tipo === 'titulo') return linhasDe(pedacos(b.inline, b.nivel <= 2 ? `${NEGRITO};${SUBLINHADO}` : NEGRITO));
  if (b.tipo === 'regua') return [linha([[FRACO, '─'.repeat(Math.min(40, largura))]], { inteira: true })];
  if (b.tipo === 'formula') return `${F.paraTexto(b.tex)}${b.depois || ''}`.split('\n').map((l) => linha([['', l]], { antes: [['', '  ']], recuo: '    ' }));
  if (b.tipo === 'codigo') {
    const risco = (t) => linha([[FRACO, t]], { inteira: true });
    return [risco(`── ${b.lingua || 'código'} ──`), ...C.linhas(b.texto, b.lingua).map((l) => linha(l.map(([cor, t]) => [CORES_DO_CODIGO[cor] || '', t]), { inteira: true })), ...(b.aberto ? [] : [risco('──')])];
  }
  if (b.tipo === 'citacao') {
    const dentro = linhasDosBlocos(b.blocos, largura - 2, nivel);
    return dentroDe(b.titulo ? [linha([[NEGRITO, b.titulo]]), ...dentro] : dentro, [[FRACO, '│ ']], [[FRACO, '│ ']]);
  }
  if (b.tipo === 'lista') {
    let n = b.ordenada ? b.itens[0].numero : 0;
    return b.itens.flatMap((it, k) => {
      if (b.ordenada && k && it.numero !== b.itens[k - 1].numero) n = it.numero;
      const marca = b.ordenada ? `${n}. ` : it.marcado === null ? `${MARCAS[Math.min(nivel, MARCAS.length - 1)]} ` : it.marcado ? '☑ ' : '☐ ';
      n++;
      const dentro = it.blocos.flatMap((x) => linhasDoBloco(x, largura - marca.length, nivel + 1));
      return dentroDe(dentro.length ? dentro : [linha([])], [['', marca]], [['', ' '.repeat(marca.length)]]);
    });
  }
  if (b.tipo === 'tabela') return tabela(b, largura);
  return [];
}
/** Blocos em linhas lógicas, com uma linha em branco entre um e outro. */
const linhasDosBlocos = (blocos, largura, nivel = 0) => blocos.flatMap((b, k) => [...(k ? [linha([])] : []), ...linhasDoBloco(b, largura, nivel)]);

/** Linhas lógicas -> pedaços prontos, quebrando entre as palavras. `coluna`: onde o cursor já está na primeira linha. */
function quebrar(linhas, largura, coluna) {
  const out = [];
  linhas.forEach((l, k) => {
    if (k) { out.push(['', '\n']); coluna = 0; }
    if (l.inteira) {
      if (l.antes.length) out.push(...l.antes);
      out.push(...l.ps);
      return;
    }
    out.push(...l.antes);
    coluna += colunas(textoDe(l.antes));
    const comeco = coluna;
    let palavra = []; // uma palavra pode ter mais de um estilo ("neg" + "rito")
    let espaco = [];
    const soltar = () => {
      if (!palavra.length) return;
      const w = colunas(textoDe(palavra));
      const e = colunas(textoDe(espaco));
      if (coluna > comeco && coluna + e + w > largura) {
        out.push(['', '\n'], [l.barra ? FRACO : '', l.recuo]);
        coluna = colunas(l.recuo);
      } else { out.push(...espaco); coluna += e; }
      out.push(...palavra);
      coluna += w;
      palavra = [];
      espaco = [];
    };
    for (const [e, t] of l.ps) {
      for (const x of t.split(/([ \t]+)/)) {
        if (!x) continue;
        if (/^[ \t]/.test(x)) { soltar(); espaco.push([e, x]); } else palavra.push([e, x]);
      }
    }
    soltar();
  });
  return out;
}

/** Desenha um texto inteiro de uma vez. */
function desenhar(texto, { largura = 80, coluna = 0 } = {}) {
  const d = criar({ largura, coluna });
  return d.empurrar(texto) + d.fim();
}

/**
 * O desenho de uma resposta que chega aos pedaços. `empurrar(pedaco)` devolve o que já dá para escrever; `fim()`, o resto
 * (e a próxima parte começa do zero, no começo de uma linha: é o que acontece depois do aviso de uma ferramenta).
 * @param {{ largura?: number, coluna?: number }} [o] coluna: onde o cursor está ("gemini-code> " já ocupa a linha)
 */
function criar({ largura = 80, coluna = 0 } = {}) {
  const larg = Math.max(MIN_LARGURA, Math.min(MAX_LARGURA, Math.floor(Number(largura)) || 80));
  let texto = ''; // o que ainda pode mudar: os últimos blocos
  let saiu = ''; // as letras do desenho deles que já foram escritas
  let onde = coluna;
  let estilo = '';
  let comecou = false;

  function passo(fim) {
    const lido = fim ? texto : M.fecharPontas(texto, { esperarContas: true });
    const { blocos, onde: lugares } = M.partes(lido);
    // uma tabela ou uma conta que ainda está chegando mudaria de largura: espera inteira
    const ultimo = blocos[blocos.length - 1];
    const esconder = !fim && ultimo && (ultimo.tipo === 'tabela' || (ultimo.tipo === 'formula' && ultimo.aberto)) ? 1 : 0;
    const visiveis = esconder ? blocos.slice(0, -1) : blocos;
    let linhas = linhasDosBlocos(visiveis, larg);
    // o que não é parágrafo começa numa linha só dele, e não do lado do "gemini-code>"
    if (onde > 0 && visiveis.length && visiveis[0].tipo !== 'paragrafo') linhas = [linha([]), ...linhas];
    let ps = quebrar(linhas, larg, onde);
    if (!fim && !esconder) ps = semUltimaPalavra(ps, visiveis);
    const out = escrever(ps);
    // os blocos que já terminaram não são lidos de novo
    const prontos = blocos.length - ABERTOS;
    if (!fim && prontos > 0) {
      const ate = quebrar([...(onde > 0 && blocos[0].tipo !== 'paragrafo' ? [linha([])] : []), ...linhasDosBlocos(blocos.slice(0, prontos), larg), linha([]), linha([])], larg, onde);
      const n = textoDe(ate).length;
      if (saiu.length >= n) { texto = texto.slice(lugares[prontos]); saiu = saiu.slice(n); onde = 0; }
    }
    return out;
  }
  /** Enquanto chega, a última palavra espera: ela ainda pode crescer e ir para a outra linha. Num código, a última linha
   * espera inteira: o resto dela pode mudar a cor do começo (uma aspa que abre, um nome que ganha parênteses). */
  function semUltimaPalavra(ps, blocos) {
    const u = blocos[blocos.length - 1];
    const t = textoDe(ps);
    const corte = temCodigoAberto(u) ? t.lastIndexOf('\n') + 1 : u && u.tipo === 'codigo' ? t.length : t.search(/\s*\S*$/);
    let falta = corte;
    const out = [];
    for (const [e, x] of ps) { if (falta <= 0) break; out.push([e, x.slice(0, falta)]); falta -= x.length; }
    return out;
  }
  function escrever(ps) {
    const t = textoDe(ps);
    if (t.length <= saiu.length) return '';
    let pular = saiu.length;
    let out = '';
    for (const [e, x] of ps) {
      if (pular >= x.length) { pular -= x.length; continue; }
      const novo = x.slice(pular);
      pular = 0;
      // espaço não troca o estilo (menos o sublinhado e o riscado, que apareceriam no recuo da linha seguinte)
      if (e !== estilo && (novo.trim() || /(?:^|;)[49](?:;|$)/.test(estilo))) { out += `${estilo ? SEM_ESTILO : ''}${e ? `${ESC}[${e}m` : ''}`; estilo = e; }
      out += novo;
    }
    saiu = t;
    comecou = true;
    return out;
  }

  return {
    empurrar(pedaco) {
      if (!pedaco) return '';
      texto += comecou || texto ? pedaco : String(pedaco).replace(/^\s+/, '');
      return passo(false);
    },
    fim() {
      const out = passo(true) + (estilo ? SEM_ESTILO : '');
      texto = '';
      saiu = '';
      onde = 0;
      estilo = '';
      comecou = false;
      return out;
    },
  };
}

/** Quem escreve num arquivo ou num terminal sem cor recebe o Markdown como veio. */
const COMO_VEIO = Object.freeze({ empurrar: (p) => p, fim: () => '' });
/** O desenho para esta saída: colorido num terminal de verdade; fora dele, o texto como veio. */
function para(saida, { cor = true, coluna = 0 } = {}) {
  return saida && saida.isTTY && cor ? criar({ largura: saida.columns || 80, coluna }) : COMO_VEIO;
}

module.exports = { criar, desenhar, para, colunas, SEM_ESTILO, MAX_LARGURA, MIN_LARGURA };
