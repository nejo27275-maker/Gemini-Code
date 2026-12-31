/* markdown-nucleo.js (v0.107.0) — o que a IA escreve, na tela. Antes morava no comum.js; agora é um arquivo só para as
 * páginas, a versão web e o Node (os testes, o terminal):
 *  - analisar (puro: texto -> blocos): títulos, listas de verdade (código, tabela, citação, conta e outra lista dentro de um
 *    item), tabelas, citações e avisos, código (as cores: codigo-nucleo.js), e as contas (formula-nucleo.js). Do HTML, só as marcas sem perigo e sem
 *    atributos (<br>, <sub>, <b>...); qualquer outra fica escrita na tela, tal e qual;
 *  - montar (blocos -> elementos): sempre createElement e texto puro, nunca innerHTML; link só http/https, com o endereço de
 *    verdade à mostra; imagem de fora nunca carrega (vira link);
 *  - criarDesenhista: enquanto a resposta chega, só o fim dela é lido e desenhado de novo. Antes cada pedaço refazia a
 *    resposta inteira, e numa resposta longa a tela engasgava. As pontas abertas ("**neg", "$x^2 +", "[texto](http") fecham
 *    sozinhas até o resto chegar (fecharPontas), em vez de piscar os sinais na tela;
 *  - paraTexto: a resposta em texto limpo, para colar no WhatsApp ou num trabalho; paraFala: para ouvir. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(() => require('./formula-nucleo'), () => require('./codigo-nucleo'));
  else raiz.MarkdownNucleo = fabrica(() => raiz.FormulaNucleo || null, () => raiz.CodigoNucleo || null); // lidos a cada uso: a ordem dos <script> não importa
})(globalThis, function (contas, cores) {
  'use strict';

  const MAX_MD = 200000; // além disso, o resto entra como texto simples
  const MAX_PROF = 4; // ênfase dentro de ênfase
  const MAX_CITACAO = 3; // citação dentro de citação
  const MAX_LISTA = 8; // lista dentro de lista
  const LETRA = /[\p{L}\p{N}]/u;
  const ESCAPAVEIS = /[!-/:-@[-`{-~]/; // a pontuação toda: \* \$ \" ...
  const ITEM = /^([ \t]*)([-*+•]|\d{1,9}[.)])([ \t]+)(.*)$/;
  const REGUA = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const TITULO = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
  const CERCA = /^([ \t]*)(`{3,}(?=[^`]*$)|~{3,})[ \t]*([^\s`]*)/;
  const SEPARADOR = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

  const tabela = (o) => Object.freeze(Object.assign(Object.create(null), o));
  const tem = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
  // as marcas de HTML que valem, sem atributo nenhum, e o nó de cada uma
  const MARCAS_HTML = tabela({
    b: 'negrito', strong: 'negrito', i: 'italico', em: 'italico', s: 'riscado', del: 'riscado', strike: 'riscado', u: 'sublinhado', ins: 'sublinhado', sub: 'sub', sup: 'sup', mark: 'marca', kbd: 'tecla', small: 'pequeno',
  });
  const TAGS = tabela({ negrito: 'strong', italico: 'em', riscado: 'del', sublinhado: 'u', sub: 'sub', sup: 'sup', marca: 'mark', tecla: 'kbd', pequeno: 'small' });
  const ENTIDADES = tabela({
    nbsp: '\u00a0', lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™', deg: '°', plusmn: '±', times: '×', divide: '÷',
    frac12: '½', frac14: '¼', frac34: '¾', sup1: '¹', sup2: '²', sup3: '³', middot: '·', bull: '•', rarr: '→', larr: '←', uarr: '↑', darr: '↓', harr: '↔', rArr: '⇒', hArr: '⇔', le: '≤', ge: '≥', ne: '≠', asymp: '≈',
    infin: '∞', radic: '√', sum: '∑', minus: '−', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', omega: 'ω', Omega: 'Ω', euro: '€', pound: '£', cent: '¢', sect: '§', para: '¶',
    laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ordf: 'ª', ordm: 'º', check: '✓', ensp: ' ', emsp: ' ', thinsp: ' ',
    aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', atilde: 'ã', otilde: 'õ', acirc: 'â', ecirc: 'ê', ocirc: 'ô', agrave: 'à', ccedil: 'ç', Aacute: 'Á', Eacute: 'É', Oacute: 'Ó', Ccedil: 'Ç',
  });
  const AVISOS = tabela({ note: ['nota', 'Nota'], tip: ['dica', 'Dica'], important: ['importante', 'Importante'], warning: ['atencao', 'Atenção'], caution: ['cuidado', 'Cuidado'] });

  // ---------------------------------------------------------------------------
  // v0.110.0 (do PR #31): o texto que chegou com os acentos quebrados ("OlÃ¡", "VocÃª", "â€œoiâ€"): UTF-8 lido como
  // Windows-1252. Cada sequência é conferida sozinha: só as que um acento, uma aspa ou um emoji de verdade produziria mudam.
  // O que está entre crases (código) fica como veio: quem pergunta sobre esse erro precisa ver o texto quebrado.
  // ---------------------------------------------------------------------------
  const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'; // 0x80 a 0x9f
  const byteDe = (c) => { const k = CP1252.indexOf(c); return k >= 0 ? 0x80 + k : c.charCodeAt(0); };
  const CONT = `[\u0080-\u00bf${CP1252}]`;
  const QUEBRADO = new RegExp(`\u00f0${CONT}{3}|\u00e2${CONT}{2}|[\u00c2\u00c3]${CONT}`, 'g');
  // "Ã" e "Â" seguidos de uma aspa ou de um espaço duro também existem em texto certo (“AMANHÔ): só valem com outra prova
  const PROVA = /[\u00c2\u00c3][\u0080-\u009f\u00a1-\u00bf€‚ƒ„†‡ˆ‰Š‹ŒŽ•˜™š›œžŸ]|\u00e2€|\u00f0Ÿ/;
  function corrigirMojibake(valor) {
    const s = String(valor == null ? '' : valor);
    if (!PROVA.test(s)) return s;
    return s.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((t, i) => (i % 2 ? t : t.replace(QUEBRADO, (m) => {
      const b = Array.from(m, byteDe);
      const c = b.slice(1).reduce((n, x) => (n << 6) | (x & 0x3f), b[0] & (b.length === 4 ? 0x07 : b.length === 3 ? 0x0f : 0x1f));
      const vale = b.length === 2 ? c >= 0xa0 && c <= 0xff : b.length === 3 ? c >= 0x2000 && c <= 0x2bff : c >= 0x1f000 && c <= 0x1faff;
      return vale ? String.fromCodePoint(c) : m;
    }))).join('');
  }

  // ---------------------------------------------------------------------------
  // Dentro da linha
  // ---------------------------------------------------------------------------
  /** Endereço aceitável para um link: só http/https; '' se não for. */
  function linkSeguro(url) {
    const u = String(url || '').trim().replace(/^<(.*)>$/, '$1');
    if (u.length > 2048 || !/^https?:\/\/\S+$/i.test(u)) return '';
    try {
      const x = new URL(u);
      return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : '';
    } catch { return ''; }
  }
  function hostDe(href) {
    try { return new URL(href).host; } catch { return ''; }
  }
  /** "&nbsp;" e "&#39;" -> o caractere; '' se não é uma entidade que valha (controles ficam escritos). */
  function entidade(nome) {
    if (nome[0] !== '#') return tem(ENTIDADES, nome) ? ENTIDADES[nome] : '';
    const n = /^#[xX]/.test(nome) ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
    const invisivel = !(n >= 32) || (n >= 0x7f && n <= 0x9f) || (n >= 0x200b && n <= 0x200f) || (n >= 0x2028 && n <= 0x202e) || (n >= 0x2060 && n <= 0x2069) || n === 0xfeff || (n >= 0xd800 && n <= 0xdfff) || n > 0x10ffff;
    return invisivel ? '' : String.fromCodePoint(n);
  }

  /** Fecha uma ênfase: no máximo 64 candidatos, para um texto hostil não travar a página. */
  function fechamento(s, desde, marca) {
    let k = desde;
    for (let n = 0; n < 64; n++) {
      k = s.indexOf(marca, k);
      if (k < 0) return -1;
      const antes = s[k - 1];
      const depois = s[k + marca.length];
      const ok = k > desde && !/\s/.test(antes)
        && !(marca.length === 1 && (depois === marca || antes === marca)) // um "*" não fecha no meio de "**"
        && !(marca[0] === '_' && depois !== undefined && LETRA.test(depois)); // nome_com_sublinhado não é itálico
      if (ok) return k;
      k += marca.length;
    }
    return -1;
  }

  const PONTUACAO_COLADA = /^[.,;:!?%)\]”"’'…]+/;
  /**
   * Texto de uma linha (ou parágrafo) -> nós: texto, quebra, codigo, negrito, italico, riscado, sublinhado, sub, sup, marca,
   * tecla, pequeno, link e formula.
   */
  function inline(s, prof = 0) {
    const out = [];
    const F = contas();
    let buf = '';
    const texto = () => { if (buf) { out.push({ t: 'texto', v: buf }); buf = ''; } };
    const filhos = (x) => (prof < MAX_PROF ? inline(x, prof + 1) : [{ t: 'texto', v: x }]);
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if ((c === '$' || (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '['))) && F) {
        const d = F.delimitada(s, i);
        if (d) {
          // o "(" de antes e a vírgula de depois ficam grudados na conta: a linha não quebra entre eles
          const antes = d.bloco ? '' : (/[([“"‘]$/.exec(buf) || [''])[0];
          const depois = (PONTUACAO_COLADA.exec(s.slice(d.fim, d.fim + 8)) || [''])[0];
          if (antes) buf = buf.slice(0, -1);
          texto();
          out.push({ t: 'formula', tex: d.tex, bloco: d.bloco, antes, depois });
          i = d.fim + depois.length;
          if (d.bloco && s[i] === '\n') i++; // a conta sozinha na linha já quebra a linha
          continue;
        }
      }
      if (c === '\\' && F) {
        const e = F.solta(s, i); // v0.110.0: "\frac{1}{2}" sem os "$"
        if (e && e.tex) { texto(); out.push({ t: 'formula', tex: e.tex, bloco: false, antes: '', depois: '' }); i = e.fim; continue; }
      }
      // v0.110.0: ==marcado==, H~2~O e x^2^ (as marcas do Markdown estendido): curtas e coladas, para não confundir com código
      if (c === '=' && s[i + 1] === '=' && !/[=\w]/.test(s[i - 1] || ' ')) {
        const m = /^==(?=[^\s=])([^=\n]{0,198}[^\s=])==(?![=\w])/.exec(s.slice(i, i + 206));
        if (m) { texto(); out.push({ t: 'marca', filhos: filhos(m[1]) }); i += m[0].length; continue; }
      }
      if ((c === '~' || c === '^') && /[\p{L}\d)]/u.test(s[i - 1] || ' ')) {
        const m = (c === '~' ? /^~([0-9+-]{1,4})~(?!~)/ : /^\^([0-9a-zA-Z+-]{1,6})\^(?![\w^])/).exec(s.slice(i, i + 10));
        if (m) { texto(); out.push({ t: c === '~' ? 'sub' : 'sup', filhos: [{ t: 'texto', v: m[1] }] }); i += m[0].length; continue; }
      }
      if (c === '\\' && i + 1 < s.length) {
        if (s[i + 1] === '\n') { i++; continue; } // a barra no fim da linha: só a quebra
        if (ESCAPAVEIS.test(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
      }
      if (c === '\n') { texto(); out.push({ t: 'quebra' }); i++; continue; }
      if (c === '`') {
        let n = 1;
        while (s[i + n] === '`') n++;
        const fim = s.indexOf('`'.repeat(n), i + n);
        if (fim > i + n) {
          texto();
          let v = s.slice(i + n, fim).replace(/\n/g, ' ');
          if (v.length > 2 && v.startsWith(' ') && v.endsWith(' ')) v = v.slice(1, -1);
          out.push({ t: 'codigo', v });
          i = fim + n;
          continue;
        }
        buf += s.slice(i, i + n);
        i += n;
        continue;
      }
      if (c === '&') {
        const m = /^&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,8});/.exec(s.slice(i, i + 12));
        const v = m ? entidade(m[1]) : '';
        if (v) { buf += v; i += m[0].length; continue; }
      }
      if (c === '<') {
        const m = /^<(?:(br)[ \t]*\/?|([a-zA-Z]{1,6}))>/i.exec(s.slice(i, i + 12));
        if (m && m[1]) { texto(); out.push({ t: 'quebra' }); i += m[0].length; if (s[i] === '\n') i++; continue; }
        const nome = m ? m[2].toLowerCase() : '';
        if (nome && tem(MARCAS_HTML, nome)) {
          const desde = i + m[0].length;
          const fim = s.slice(desde, desde + 4000).toLowerCase().indexOf(`</${nome}>`);
          if (fim >= 0) {
            texto();
            if (fim > 0) out.push({ t: MARCAS_HTML[nome], filhos: filhos(s.slice(desde, desde + fim)) });
            i = desde + fim + nome.length + 3;
            continue;
          }
        }
        const url = /^<(https?:\/\/[^\s<>]{1,2048})>/i.exec(s.slice(i, i + 2060));
        const href = url ? linkSeguro(url[1]) : '';
        if (href) { texto(); out.push({ t: 'link', href, nu: true, filhos: [{ t: 'texto', v: url[1] }] }); i += url[0].length; continue; }
      }
      if (c === '[' || (c === '!' && s[i + 1] === '[')) {
        const nota = /^\[\^([^\s\]^]{1,20})\]/.exec(s.slice(i, i + 24)); // a nota de rodapé: um número pequeno em cima
        if (nota) { texto(); out.push({ t: 'sup', filhos: [{ t: 'texto', v: nota[1] }] }); i += nota[0].length; if (s[i] === ':') { buf += ' '; i++; } continue; }
        const ini = c === '!' ? i + 1 : i;
        const m = /^\[((?:[^\]\\\n]|\\.){1,500})\]\(\s*(<[^>\n]{1,2048}>|(?:[^\s()]|\([^\s()]*\)){1,2048})(?:\s+"[^"\n]{0,300}")?\s*\)/.exec(s.slice(ini, ini + 3000));
        if (m) {
          texto();
          const href = linkSeguro(m[2]);
          const rotulo = m[1];
          if (href) out.push({ t: 'link', href, nu: rotulo.trim() === m[2].trim(), filhos: filhos(rotulo) });
          else out.push(...filhos(rotulo)); // link que não é http/https: fica só o texto
          i = ini + m[0].length;
          continue;
        }
      }
      if ((c === 'h' || c === 'H') && (i === 0 || /[\s(<"'*_~[|]/.test(s[i - 1]))) {
        const m = /^https?:\/\/[^\s<>"`]+/i.exec(s.slice(i, i + 2100));
        if (m) {
          let url = m[0];
          // pontuação no fim fica fora do link ("veja https://x.com."); parêntese só sai se estiver sobrando
          while (/[.,;:!?'")\]*_~]$/.test(url)) {
            if (url.endsWith(')') && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) break;
            url = url.slice(0, -1);
          }
          const href = linkSeguro(url);
          if (href) {
            texto();
            out.push({ t: 'link', href, nu: true, filhos: [{ t: 'texto', v: url }] });
            i += url.length;
            continue;
          }
        }
      }
      if (c === '*' || c === '_' || c === '~') {
        const tripla = c !== '~' && s[i + 1] === c && s[i + 2] === c;
        const dupla = s[i + 1] === c;
        if (c === '~' && !dupla) { buf += c; i++; continue; }
        const marca = tripla ? c + c + c : dupla ? c + c : c;
        const prox = s[i + marca.length];
        const antes = s[i - 1];
        const podeAbrir = prox !== undefined && !/\s/.test(prox) && !(c === '_' && antes !== undefined && LETRA.test(antes));
        if (podeAbrir) {
          const fim = fechamento(s, i + marca.length, marca);
          if (fim > 0) {
            texto();
            const dentro = filhos(s.slice(i + marca.length, fim));
            if (tripla) out.push({ t: 'negrito', filhos: [{ t: 'italico', filhos: dentro }] });
            else out.push({ t: marca === '~~' ? 'riscado' : dupla ? 'negrito' : 'italico', filhos: dentro });
            i = fim + marca.length;
            continue;
          }
        }
        buf += marca;
        i += marca.length;
        continue;
      }
      buf += c;
      i++;
    }
    texto();
    return out;
  }

  // ---------------------------------------------------------------------------
  // Linhas -> blocos
  // ---------------------------------------------------------------------------
  const largura = (recuo) => recuo.replace(/\t/g, '    ').length;
  const recuoDe = (l) => largura(/^[ \t]*/.exec(l)[0]);
  /** A linha sem até `n` colunas de recuo (um tab vale 4). */
  function semRecuo(l, n) {
    let k = 0;
    let col = 0;
    while (k < l.length && col < n && (l[k] === ' ' || l[k] === '\t')) { col += l[k] === '\t' ? 4 : 1; k++; }
    return (col > n ? ' '.repeat(col - n) : '') + l.slice(k);
  }

  const BR_ESCRITO = /&lt;br[ \t]*\/?&gt;/gi; // v0.110.0: algumas IAs mandam a quebra da célula já escapada
  function celulas(linha) {
    let l = linha.trim();
    if (l.startsWith('|')) l = l.slice(1);
    if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1);
    const F = contas();
    const out = [];
    let atual = '';
    let crase = false;
    const pronta = (c) => (c.includes('`') ? c : c.replace(BR_ESCRITO, '<br>')).trim();
    for (let k = 0; k < l.length; k++) {
      const ch = l[k];
      if (ch === '\\' && l[k + 1] === '|') { atual += '\\|'; k++; continue; }
      if (ch === '`') crase = !crase;
      if (ch === '$' && !crase && F) { // $|x|$: a barra da conta não separa colunas
        const d = F.delimitada(l, k);
        if (d) { atual += l.slice(k, d.fim); k = d.fim - 1; continue; }
      }
      if (ch === '|' && !crase) { out.push(pronta(atual)); atual = ''; continue; }
      atual += ch;
    }
    out.push(pronta(atual));
    return out.slice(0, 40);
  }

  const abreTabela = (linhas, i) => linhas[i].includes('|') && i + 1 < linhas.length && linhas[i + 1].includes('|') && SEPARADOR.test(linhas[i + 1]);
  const ehItem = (l) => (REGUA.test(l) ? null : ITEM.exec(l));
  /** Num parágrafo aberto, "2024. Foi um ano bom" continua o parágrafo: só um número pequeno começa uma lista ali. */
  const interrompe = (item) => !/\d/.test(item[2]) || parseInt(item[2], 10) < 100;
  /** A linha começa outra coisa (e por isso não continua o parágrafo de cima)? */
  const comecaOutro = (l) => TITULO.test(l) || REGUA.test(l) || CERCA.test(l) || /^ {0,3}>/.test(l) || ITEM.test(l);

  /** Um bloco de código a partir de `linhas[i]`: o corpo sem o recuo da própria cerca. */
  function lerCodigo(linhas, i, cerca) {
    const marca = cerca[2];
    const fimRe = new RegExp(`^[ \\t]*${marca[0]}{${marca.length},}[ \\t]*$`);
    const recuo = largura(cerca[1]);
    const corpo = [];
    let k = i + 1;
    while (k < linhas.length && !fimRe.test(linhas[k])) corpo.push(recuo ? semRecuo(linhas[k++], recuo) : linhas[k++]);
    const aberto = k >= linhas.length;
    const texto = corpo.join('\n');
    const lingua = cerca[3].slice(0, 24);
    return { bloco: lingua.toLowerCase() === 'math' && contas() ? { tipo: 'formula', tex: texto, aberto, depois: '' } : { tipo: 'codigo', lingua, texto, aberto }, ate: aberto ? k : k + 1 };
  }

  /**
   * Uma lista a partir de `linhas[i]`. O item leva tudo o que está recuado embaixo dele (código, tabela, citação, conta,
   * outra lista, um parágrafo depois de uma linha em branco) e a linha seguinte sem recuo que só continua a frase.
   * Aceita o recuo folgado que as IAs usam (dois espaços embaixo de "1.").
   */
  function lerLista(linhas, i0, ctx) {
    const ordenada = /\d/.test(ITEM.exec(linhas[i0])[2]);
    const itens = [];
    let solta = false;
    let i = i0;
    while (i < linhas.length) {
      let k = i;
      while (k < linhas.length && !linhas[k].trim()) k++;
      const m = k < linhas.length ? ehItem(linhas[k]) : null;
      // trocar de numerada para marcadores (ou o contrário) começa outra lista
      if (!m || /\d/.test(m[2]) !== ordenada) break;
      if (k > i && itens.length) solta = true;
      i = k;
      const base = largura(m[1]);
      const coluna = base + m[2].length + (m[4] ? Math.min(4, largura(m[3])) : 1); // onde o texto do item começa
      let conteudo = m[4];
      let marcado = null;
      const tarefa = /^\[([ xX])\][ \t]+(.*)$/.exec(conteudo);
      if (tarefa) { marcado = tarefa[1] !== ' '; conteudo = tarefa[2]; }
      const dentro = [conteudo];
      let recuo = null; // quanto tirar das linhas de dentro: decidido pela primeira
      i++;
      while (i < linhas.length) {
        let n = i;
        while (n < linhas.length && !linhas[n].trim()) n++;
        if (n >= linhas.length) break;
        const l = linhas[n];
        const r = recuoDe(l);
        const cerca = CERCA.exec(l);
        const recuada = r >= coluna || r >= base + 2 || (cerca && r > base);
        const continua = !recuada && n === i && dentro[dentro.length - 1].trim() !== '' && !comecaOutro(l) && !abreTabela(linhas, n) && !/^[ \t]*(?:\$\$|\\\[)/.test(l);
        if (!recuada && !continua) break;
        if (n > i) dentro.push('');
        if (recuada && recuo === null) recuo = Math.min(coluna, r);
        const tirar = recuo === null ? 0 : recuo;
        dentro.push(semRecuo(l, tirar));
        i = n + 1;
        if (cerca) { // o código vai inteiro, com o recuo que tiver
          const { ate } = lerCodigo(linhas, n, cerca);
          for (let x = n + 1; x < ate; x++) dentro.push(semRecuo(linhas[x], tirar));
          i = ate;
        }
      }
      if (dentro.length > 2 && dentro.indexOf('', 1) > 0) solta = true; // um parágrafo (ou outro bloco) depois de uma linha em branco
      itens.push({ marcado, numero: ordenada ? Math.min(999999999, parseInt(m[2], 10)) : 0, blocos: blocosDe(dentro, { ...ctx, lista: ctx.lista + 1 }) });
    }
    return { bloco: { tipo: 'lista', ordenada, solta, itens }, ate: i };
  }

  /** @param {number[]} [lugares] recebe a linha em que cada bloco começa (o desenho por partes usa) */
  const MOLDURA = 'details|summary|div|center|section|p';
  const ABRE_MOLDURA = new RegExp(`^[ \\t]*<(${MOLDURA})(?:[ \\t]+(?:align|open|class|style)(?:="[^"<>]{0,120}")?)*[ \\t]*>`, 'i');
  const FECHA_MOLDURA = new RegExp(`</(${MOLDURA})>[ \\t]*$`, 'i');
  /**
   * A linha `i` sem as marcas de moldura do começo e do fim; o <summary> vira negrito. Só quando o par existe (o que abre
   * fecha mais adiante; o que fecha abriu antes): "<div> é um bloco", de quem ensina HTML, fica como está. null: nada a tirar.
   */
  function semMoldura(linhas, i) {
    let l = linhas[i];
    const abre = linhas.molduras || (linhas.molduras = []);
    let mudou = false;
    for (let n = 0; n < 6; n++) {
      const a = ABRE_MOLDURA.exec(l);
      const z = FECHA_MOLDURA.exec(l);
      const nome = a ? a[1].toLowerCase() : '';
      const fecho = `</${nome}>`;
      if (a && nome === 'summary') {
        const k = l.toLowerCase().indexOf(fecho);
        if (k < 0) break;
        const dentro = l.slice(a[0].length, k).trim();
        const depois = l.slice(k + fecho.length);
        l = dentro ? `**${dentro.replace(/\*\*|<\/?(?:b|strong)>/gi, '')}**` : '';
        if (depois.trim()) linhas.splice(i + 1, 0, '', depois); else linhas.splice(i + 1, 0, '');
        mudou = true;
        break;
      }
      const naLinha = a ? l.toLowerCase().indexOf(fecho, a[0].length) : -1;
      if (naLinha >= 0) { l = (l.slice(a[0].length, naLinha) + l.slice(naLinha + fecho.length)).trimEnd(); mudou = true; continue; }
      const maisAdiante = a && (linhas.slice(i + 1, i + 400).some((x) => x.toLowerCase().includes(fecho)));
      if (maisAdiante) { abre.push(nome); l = l.slice(a[0].length); mudou = true; continue; }
      const p = z ? abre.lastIndexOf(z[1].toLowerCase()) : -1;
      if (p >= 0) { abre.splice(p, 1); l = l.slice(0, z.index); mudou = true; continue; }
      break;
    }
    return mudou ? l : null;
  }

  function blocosDe(linhas, ctx, lugares) {
    const F = contas();
    const blocos = [];
    let para = [];
    let paraDe = 0;
    const por = (b, de) => { blocos.push(b); if (lugares) lugares.push(de); };
    const fecharPara = () => {
      if (para.length) { por({ tipo: 'paragrafo', inline: inline(para.join('\n')) }, paraDe); para = []; }
    };
    const juntar = (l, de) => { if (!para.length) paraDe = de; para.push(l); };
    let i = 0;
    while (i < linhas.length) {
      const l = linhas[i];
      const de = i;
      if (!l.trim()) { fecharPara(); i++; continue; }
      // v0.110.0: <details>, <div align="center">... escritos em volta do texto: some a marca, fica o que está dentro
      if (l.includes('<')) {
        const limpa = semMoldura(linhas, i);
        if (limpa !== null) {
          if (!limpa.trim()) { fecharPara(); i++; continue; }
          if (limpa !== l) { linhas[i] = limpa; continue; }
        }
      }
      const cerca = CERCA.exec(l);
      if (cerca) {
        fecharPara();
        const c = lerCodigo(linhas, i, cerca);
        por(c.bloco, de);
        i = c.ate;
        continue;
      }
      const titulo = TITULO.exec(l);
      if (titulo) { fecharPara(); por({ tipo: 'titulo', nivel: titulo[1].length, inline: inline(titulo[2]) }, de); i++; continue; }
      if (REGUA.test(l)) { fecharPara(); por({ tipo: 'regua' }, de); i++; continue; }
      if (F && /^[ \t]*(?:\$\$|\\\[|\\begin\{)/.test(l)) {
        const c = F.blocoDeConta(linhas, i);
        if (c && (!c.aberto || F.pareceConta(c.tex))) {
          fecharPara();
          const pontuacao = /^[.,;:!?]*$/.test(c.depois);
          por({ tipo: 'formula', tex: c.tex, aberto: c.aberto, depois: pontuacao ? c.depois : '' }, de);
          i = c.ate;
          if (!pontuacao) juntar(c.depois, i - 1); // "$$x$$ onde x é..."
          continue;
        }
      }
      if (abreTabela(linhas, i)) {
        fecharPara();
        const cabecalho = celulas(l);
        const alinhamentos = celulas(linhas[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'centro' : /-+:$/.test(c) ? 'direita' : ''));
        const linhasTabela = [];
        i += 2;
        while (i < linhas.length && linhas[i].includes('|') && linhas[i].trim() && linhasTabela.length < 500) {
          const cs = celulas(linhas[i]);
          linhasTabela.push(cabecalho.map((_, k) => inline(cs[k] || '')));
          i++;
        }
        por({ tipo: 'tabela', alinhamentos, cabecalho: cabecalho.map((c) => inline(c)), linhas: linhasTabela }, de);
        continue;
      }
      if (/^ {0,3}>/.test(l)) {
        fecharPara();
        const dentro = [];
        while (i < linhas.length && /^ {0,3}>/.test(linhas[i])) dentro.push(linhas[i++].replace(/^ {0,3}> ?/, ''));
        const aviso = /^\[!([A-Za-z]{3,9})\][ \t]*$/.exec(dentro[0]);
        const qual = aviso && tem(AVISOS, aviso[1].toLowerCase()) ? AVISOS[aviso[1].toLowerCase()] : null;
        if (qual) dentro.shift();
        por({
          tipo: 'citacao', ...(qual ? { aviso: qual[0], titulo: qual[1] } : {}),
          blocos: ctx.citacao < MAX_CITACAO ? blocosDe(dentro, { ...ctx, citacao: ctx.citacao + 1 }) : [{ tipo: 'paragrafo', inline: inline(dentro.join('\n')) }],
        }, de);
        continue;
      }
      const item = ctx.lista < MAX_LISTA ? ITEM.exec(l) : null;
      if (item && (!para.length || interrompe(item))) {
        fecharPara();
        const r = lerLista(linhas, i, ctx);
        por(r.bloco, de);
        i = r.ate;
        continue;
      }
      juntar(l, de);
      i++;
    }
    fecharPara();
    return blocos;
  }

  const COMECO = Object.freeze({ citacao: 0, lista: 0 });
  /**
   * Texto em Markdown -> blocos: paragrafo, titulo, regua, codigo, citacao, lista, tabela, formula.
   * Funciona com o texto pela metade (enquanto a resposta chega): um bloco de código ainda aberto vira código.
   */
  function analisar(texto) {
    let s = corrigirMojibake(texto);
    let resto = '';
    if (s.length > MAX_MD) { resto = s.slice(MAX_MD); s = s.slice(0, MAX_MD); }
    const blocos = blocosDe(s.replace(/\r\n?/g, '\n').split('\n'), COMECO);
    if (resto) blocos.push({ tipo: 'paragrafo', inline: [{ t: 'texto', v: resto }] });
    return blocos;
  }

  // ---------------------------------------------------------------------------
  // Montar: blocos -> elementos (sempre textContent/createTextNode)
  // ---------------------------------------------------------------------------
  function montarInline(pai, nos, doc) {
    for (const n of nos) {
      if (n.t === 'texto') pai.append(doc.createTextNode(n.v));
      else if (n.t === 'quebra') pai.append(doc.createElement('br'));
      else if (n.t === 'codigo') { const c = doc.createElement('code'); c.textContent = n.v; pai.append(c); }
      else if (n.t === 'formula') {
        const F = contas();
        pai.append(F ? F.montar(doc, n.tex, { bloco: n.bloco, antes: n.antes, depois: n.depois }) : doc.createTextNode(`${n.antes}${n.tex}${n.depois}`));
      } else if (n.t === 'link') {
        const a = doc.createElement('a');
        a.href = n.href; // já conferido: só http/https
        a.title = n.href;
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        montarInline(a, n.filhos, doc);
        pai.append(a);
        if (!n.nu) {
          const h = doc.createElement('span');
          h.className = 'md-host';
          h.textContent = ` (${hostDe(n.href)})`;
          pai.append(h);
        }
      } else if (tem(TAGS, n.t)) {
        const e = doc.createElement(TAGS[n.t]);
        montarInline(e, n.filhos, doc);
        pai.append(e);
      }
    }
  }

  function montarLista(b, fora) {
    const { doc } = fora;
    const o = { ...fora, lista: Math.min(3, (fora.lista || 0) + 1) }; // v0.115.0: a fundura, para a marca certa (escrita.css)
    const lista = doc.createElement(b.ordenada ? 'ol' : 'ul');
    lista.className = `md-lista md-l${o.lista}${b.solta ? ' md-solta' : ''}`;
    if (b.ordenada && b.itens[0].numero !== 1) lista.start = b.itens[0].numero;
    let esperado = b.itens[0].numero;
    b.itens.forEach((it, k) => {
      const li = doc.createElement('li');
      // o número que a IA escreveu vale (1, 2, 4); só "1. 1. 1." é o jeito preguiçoso de contar
      if (b.ordenada && it.numero !== esperado && it.numero !== b.itens[k - 1].numero) { li.value = it.numero; esperado = it.numero; }
      esperado++;
      if (it.marcado !== null) {
        li.className = 'md-tarefa';
        const caixa = doc.createElement('span');
        caixa.className = it.marcado ? 'md-caixa md-feito' : 'md-caixa';
        caixa.textContent = it.marcado ? '☑ ' : '☐ ';
        li.append(caixa);
      }
      it.blocos.forEach((x, n) => {
        if (n === 0 && x.tipo === 'paragrafo') { montarInline(li, x.inline, doc); return; }
        const e = montarBloco(x, o);
        if (x.tipo === 'paragrafo') e.className = 'md-p';
        li.append(e);
      });
      lista.append(li);
    });
    return lista;
  }

  // v0.80.0: os títulos do texto da IA seguem os níveis que ELA usou, a partir de h2: o menor nível do texto vira h2, o
  // seguinte h3, e assim por diante, sem buracos. Antes "## A loja no ar" virava h4 logo depois do h1 da página, e o
  // leitor de tela achava que faltavam dois níveis. A classe md-t1/md-t2/md-t3 dá o tamanho, que não muda com a tag.
  function niveisUsados(blocos, usados = new Set()) {
    for (const b of blocos) {
      if (b.tipo === 'titulo') usados.add(b.nivel);
      else if (b.tipo === 'citacao') niveisUsados(b.blocos, usados);
      else if (b.tipo === 'lista') for (const it of b.itens) niveisUsados(it.blocos, usados);
    }
    return usados;
  }
  function mapaDosTitulos(usados, base) {
    const mapa = new Map();
    [...usados].sort((a, b) => a - b).forEach((n, i) => mapa.set(n, { tag: Math.min(6, base + i), classe: `md-t${Math.min(3, i + 1)}` }));
    return mapa;
  }
  const baseDe = (base) => Math.max(2, Math.min(6, Number(base) || 2));

  // v0.115.0: o código em cores. Cada <code> de um bloco -> a linguagem dele, e o pintor de quem já tem cor
  const crus = new WeakMap();
  const pintores = new WeakMap();
  /** Deixa um <code> com o texto e as cores da linguagem `qual` ('' = sem cor). */
  function pintar(code, qual, texto, doc) {
    const C = qual ? cores() : null;
    let p = pintores.get(code);
    if (p && p.qual !== qual) { pintores.delete(code); code.textContent = ''; p = null; }
    crus.set(code, qual);
    if (!C) { if (code.textContent !== texto) code.textContent = texto; return; }
    if (!p) { code.textContent = ''; p = C.criarPintor(code, doc, qual); pintores.set(code, p); }
    p.pintar(texto);
  }

  function montarBloco(b, o) {
    const { doc, niveis } = o;
    const el = (tag, classe) => { const e = doc.createElement(tag); if (classe) e.className = classe; return e; };
    if (b.tipo === 'paragrafo') { const p = el('p'); montarInline(p, b.inline, doc); return p; }
    if (b.tipo === 'titulo') {
      const n = (niveis && niveis.get(b.nivel)) || { tag: Math.min(6, b.nivel + 1), classe: 'md-t3' };
      const h = el(`h${n.tag}`, `md-titulo ${n.classe}`);
      montarInline(h, b.inline, doc);
      return h;
    }
    if (b.tipo === 'regua') return el('hr');
    if (b.tipo === 'formula') {
      const F = contas();
      if (F) return F.montar(doc, b.tex, { bloco: true, parcial: b.aberto, depois: b.depois });
      const p = el('p');
      p.textContent = b.tex;
      return p;
    }
    if (b.tipo === 'citacao') {
      const q = el('blockquote', b.aviso ? `md-aviso md-aviso-${b.aviso}` : '');
      if (b.aviso) { const t = el('p', 'md-aviso-titulo'); t.textContent = b.titulo; q.append(t); }
      for (const x of b.blocos) q.append(montarBloco(x, o));
      return q;
    }
    if (b.tipo === 'lista') return montarLista(b, o);
    if (b.tipo === 'codigo') {
      const caixa = el('div', 'md-codigo');
      const topo = el('div', 'md-codigo-topo');
      const lingua = el('span', 'md-lingua');
      const C = cores();
      lingua.textContent = C ? C.nomeDe(b.lingua) : b.lingua || 'Texto';
      const copiar = el('button', 'md-copiar');
      copiar.type = 'button';
      copiar.textContent = 'Copiar';
      const pre = el('pre');
      const code = el('code');
      code.textContent = b.texto; // ainda sem cor: quem pinta é o montar ou, enquanto a resposta chega, o desenhista
      crus.set(code, C ? C.lingua(b.lingua) : '');
      if (o.codigos) o.codigos.push(code);
      if (o.copiar) copiar.addEventListener('click', () => o.copiar(code.textContent, copiar)); // o que está na tela: o código pode ter crescido
      topo.append(lingua, copiar);
      pre.append(code);
      caixa.append(topo, pre);
      return caixa;
    }
    if (b.tipo === 'tabela') {
      const caixa = el('div', 'md-tabela');
      const t = el('table');
      const cab = el('thead');
      const tr = el('tr');
      const classe = (k) => (b.alinhamentos[k] ? `md-${b.alinhamentos[k]}` : '');
      b.cabecalho.forEach((c, k) => { const th = el('th', classe(k)); th.scope = 'col'; montarInline(th, c, doc); tr.append(th); });
      cab.append(tr);
      const corpo = el('tbody');
      for (const linha of b.linhas) {
        const r = el('tr');
        linha.forEach((c, k) => { const td = el('td', classe(k)); montarInline(td, c, doc); r.append(td); });
        corpo.append(r);
      }
      t.append(cab, corpo);
      caixa.append(t);
      return caixa;
    }
    return doc.createTextNode('');
  }

  /**
   * Blocos -> um fragmento pronto para entrar na página.
   * @param {{ base?: number, copiar?: (texto, botao) => void }} [o] base: a tag do primeiro título; copiar: o botão do código
   */
  function montar(blocos, doc, { base = 2, copiar = null } = {}) {
    const frag = doc.createDocumentFragment();
    const niveis = mapaDosTitulos(niveisUsados(blocos), baseDe(base));
    const codigos = [];
    for (const b of blocos) frag.append(montarBloco(b, { doc, niveis, copiar, codigos }));
    for (const c of codigos) pintar(c, crus.get(c), c.textContent, doc);
    return frag;
  }

  // ---------------------------------------------------------------------------
  // Enquanto a resposta chega
  // ---------------------------------------------------------------------------
  /** As marcas que ficaram abertas no fim de um parágrafo, fechadas; e a que só começou, escondida até ter o que mostrar. */
  function fecharParagrafo(p, { esperarContas = false } = {}) {
    let s = p
      .replace(/!?\[(?:figu[^\]\n]{0,40})$/i, '') // "[figurin": a figurinha ainda está chegando
      .replace(/(^|[^\\!])!?\[([^\]\n]{0,300})(?:\]\([^)\n]{0,2048})?$/, '$1$2') // "[texto](https://exa": por enquanto, só o texto
      .replace(/<\/?[a-zA-Z]{0,6}$/, '').replace(/&#?[a-zA-Z0-9]{0,8}$/, '');
    if (/(?:^|[^\\])(?:\\\\)*\\$/.test(s)) s = s.slice(0, -1);
    const F = contas();
    const abertas = [];
    const htmls = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '$' || (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '['))) {
        const d = F && F.delimitada(s, i);
        if (d) { i = d.fim; continue; }
        const abre = c === '\\' || s[i + 1] === '$' ? s.slice(i, i + 2) : '$';
        const veio = s.slice(i + abre.length);
        const tex = veio.replace(/\\[a-zA-Z]*$/, '').trimEnd();
        const deDinheiro = abre === '$' && i > 0 && LETRA.test(s[i - 1]); // R$, US$
        if (F && !deDinheiro && !tex.includes('$')) {
          if (!tex && (veio || abre !== '$' || /\s/.test(s[i - 1] || ' '))) return s.slice(0, i); // só abriu: espera
          const comSinal = /[\\^_{]/.test(tex) || (/[=+<>]/.test(tex) && !/^\d[\d.,]*\s/.test(tex));
          if (esperarContas && (abre !== '$' || comSinal)) return s.slice(0, i); // o terminal não apaga o que já escreveu
          if ((abre !== '$' || comSinal) && F.pareceConta(tex)) return `${s.slice(0, i)}${abre}${tex}${abre === '\\(' ? '\\)' : abre === '\\[' ? '\\]' : abre}`;
          if (abre === '$' && !/^\d/.test(tex) && !/\s/.test(veio.trimEnd()) && veio.length <= 16) return s.slice(0, i); // "$x": conta ou $HOME? espera
        }
      }
      if (c === '\\') {
        const e = F ? F.solta(s, i) : null;
        if (e === 'metade') return s.slice(0, i); // "\frac{1": espera o resto
        i = e ? e.fim : i + 2;
        continue;
      }
      if (c === '`') {
        let n = 1;
        while (s[i + n] === '`') n++;
        const fim = s.indexOf('`'.repeat(n), i + n);
        if (fim < 0) return i + n >= s.length ? s.slice(0, i) : `${s}${'`'.repeat(n)}`;
        i = fim + n;
        continue;
      }
      if (c === '<') {
        const m = /^<(\/?)([a-zA-Z]{1,6})>/.exec(s.slice(i, i + 10));
        const nome = m ? m[2].toLowerCase() : '';
        if (nome && tem(MARCAS_HTML, nome)) { if (m[1]) { if (htmls[htmls.length - 1] === nome) htmls.pop(); } else htmls.push(nome); i += m[0].length; continue; }
      }
      if (c === '*' || c === '_' || (c === '~' && s[i + 1] === '~')) {
        let n = 1;
        while (s[i + n] === c && n < 3) n++;
        const marca = c.repeat(n);
        const antes = s[i - 1];
        const depois = s[i + n];
        const topo = abertas[abertas.length - 1];
        const fecha = antes !== undefined && !/\s/.test(antes) && topo && topo[0] === c;
        if (fecha && topo.length <= n) { abertas.pop(); i += topo.length; continue; }
        if (fecha && depois === undefined) { s = s.slice(0, i); break; } // "**negrito*": falta o outro "*"
        if (depois === undefined) { s = s.slice(0, i); break; } // a marca acabou de abrir: ainda não há o que mostrar
        if (!/\s/.test(depois) && !(c === '_' && antes !== undefined && LETRA.test(antes))) abertas.push(marca);
        i += n;
        continue;
      }
      i++;
    }
    s = s.trimEnd();
    while (htmls.length) s += `</${htmls.pop()}>`;
    // a marca que abriu e não tem nada depois dela some
    while (abertas.length) { const m = abertas.pop(); s = s.endsWith(m) ? s.slice(0, -m.length).trimEnd() : s + m; }
    return s;
  }
  /**
   * O texto que ainda está chegando, pronto para mostrar: o que ficou aberto no fim fecha sozinho. Só mexe no último
   * parágrafo (o resto não muda), e nunca dentro de um bloco de código. `esperarContas`: uma conta só aparece inteira.
   */
  function fecharPontas(texto, o = {}) {
    const linhas = texto.split('\n');
    let cerca = null;
    let abriu = 0;
    let ultimaVazia = -1;
    for (let k = 0; k < linhas.length; k++) {
      if (cerca) { if (cerca.test(linhas[k])) { cerca = null; ultimaVazia = k; } continue; }
      const m = CERCA.exec(linhas[k]);
      if (m) { cerca = new RegExp(`^[ \\t]*${m[2][0]}{${m[2].length},}[ \\t]*$`); abriu = k; }
      else if (!linhas[k].trim() && k < linhas.length - 1) ultimaVazia = k; // a quebra do fim ainda não separa nada
    }
    if (cerca) {
      // a cerca do fim pela metade ("``") não aparece como código
      const u = linhas[linhas.length - 1];
      // (nem a que abre, enquanto o nome da linguagem ainda está chegando)
      return abriu === linhas.length - 1 || /^[ \t]*[`~]{1,2}$/.test(u) ? linhas.slice(0, -1).join('\n') : texto;
    }
    const ultima = linhas.length - 1;
    // a tabela só aparece quando a linha dos traços chega (antes, seria um monte de "|")
    const cheia = ultima > 0 && linhas[ultima] === '' ? ultima - 1 : ultima;
    let t = cheia;
    while (t > ultimaVazia && /^[ \t]*\|/.test(linhas[t])) t--;
    const quantas = cheia - t;
    if (quantas === 1 || (quantas === 2 && !SEPARADOR.test(linhas[cheia]))) return linhas.slice(0, t + 1).join('\n');
    if (quantas === 2 || (quantas && cheia < ultima)) return texto;
    if (quantas > 2) { // a última célula, que ainda está chegando
      const corte = linhas[ultima].lastIndexOf('|') + 1;
      return `${linhas.slice(0, ultima).join('\n')}\n${linhas[ultima].slice(0, corte)}${fecharParagrafo(linhas[ultima].slice(corte).trimStart(), o)}`;
    }
    // uma linha que só tem o começo de uma marca ("##", "-", "1.", "```") ainda não diz nada
    if (/^[ \t]*(?:#{1,6}|[-*+>•]|\d{1,3}[.)]?|`{1,3}|~{1,3}|\\\[?|\$\$?|\*\*)[ \t]*$/.test(linhas[ultima])) return linhas.slice(0, -1).join('\n');
    // a conta de várias linhas ($$ sozinho em cima): o desenho dela já aceita a metade
    for (let k = ultimaVazia + 1; k <= ultima; k++) if (/^[ \t]*(?:\$\$|\\\[|\\begin\{)/.test(linhas[k]) && contas() && (contas().blocoDeConta(linhas, k) || {}).aberto) return texto;
    // só o último item (ou o parágrafo) importa: as marcas não atravessam um item de lista
    let de = ultima;
    while (de > ultimaVazia + 1 && !ITEM.test(linhas[de]) && !TITULO.test(linhas[de])) de--;
    const item = /^([ \t]*(?:[-*+•]|\d{1,9}[.)]|#{1,6})[ \t]+)([\s\S]*)$/.exec(linhas.slice(de).join('\n'));
    const cabeca = linhas.slice(0, de).join('\n') + (de > 0 ? '\n' : '');
    return item ? cabeca + item[1] + fecharParagrafo(item[2], o) : cabeca + fecharParagrafo(linhas.slice(de).join('\n'), o);
  }
  /** Os blocos de um texto e a letra em que cada um começa (o terminal imprime os que já terminaram e segue dali). */
  function partes(texto) {
    const linhas = String(texto == null ? '' : texto).replace(/\r\n?/g, '\n').split('\n');
    const lugares = [];
    const blocos = blocosDe(linhas, COMECO, lugares);
    let ate = 0;
    let k = 0;
    return { blocos, onde: lugares.map((l) => { while (k < l) ate += linhas[k++].length + 1; return ate; }) };
  }

  /** Aproveita o que já está na tela: troca só o que mudou (o texto que cresceu ganha letras no fim). Devolve o que fica. */
  function costurar(velho, novo) {
    // um código com cor continua de onde parou: só a última linha é pintada de novo
    if (crus.has(velho) && crus.has(novo) && (pintores.has(velho) || crus.get(novo))) { pintar(velho, crus.get(novo), novo.textContent, velho.ownerDocument); return velho; }
    if (velho.isEqualNode(novo)) return velho;
    if (velho.nodeName !== novo.nodeName) return novo;
    if (velho.nodeType === 3) {
      if (novo.data.startsWith(velho.data)) velho.appendData(novo.data.slice(velho.data.length)); else velho.data = novo.data;
      return velho;
    }
    // uma conta, uma figurinha e tudo o que não é HTML comum: ou é igual, ou troca inteiro
    if (velho.nodeType !== 1 || !velho.cloneNode(false).isEqualNode(novo.cloneNode(false)) || /^(?:mc|figurinha)\b/.test(velho.className) || typeof velho.className !== 'string') return novo;
    const vs = Array.from(velho.childNodes);
    const ns = Array.from(novo.childNodes);
    ns.forEach((n, k) => {
      if (k >= vs.length) { velho.appendChild(n); return; }
      const fica = costurar(vs[k], n);
      if (fica !== vs[k]) velho.replaceChild(fica, vs[k]);
    });
    for (let k = ns.length; k < vs.length; k++) vs[k].remove();
    return velho;
  }

  const ABERTOS = 2; // os últimos blocos, que o texto seguinte ainda pode mudar
  /**
   * Desenha uma resposta que chega aos pedaços em `el`: os blocos que já terminaram ficam como estão, e só o fim é lido e
   * desenhado de novo. `atualizar(texto)` recebe o texto inteiro até agora; `terminar(texto)`, o texto final.
   * @param {{ base?: number, copiar?: Function, enfeitar?: (no) => void }} [o] enfeitar: o que fazer em cada bloco novo
   *   (as figurinhas), antes de ir para a tela
   */
  function criarDesenhista(el, doc, { base = 2, copiar = null, enfeitar = null } = {}) {
    let fixo = ''; // o texto dos blocos que já terminaram
    let usados = new Set(); // os níveis de título deles
    let mapa = new Map();
    let abertos = []; // os elementos do fim
    const igual = (a, b) => a && b && a.tag === b.tag && a.classe === b.classe;

    function zerar() { fixo = ''; usados = new Set(); mapa = new Map(); abertos = []; el.replaceChildren(); }
    function desenhar(bruto, fim) {
      const texto = corrigirMojibake(bruto).replace(/\r\n?/g, '\n'); // v0.110.0: os acentos quebrados já saem certos
      if (!texto.startsWith(fixo)) zerar();
      const resto = texto.slice(fixo.length, fixo.length + MAX_MD);
      const linhas = (fim ? resto : fecharPontas(resto)).split('\n');
      const lugares = [];
      const blocos = blocosDe(linhas, COMECO, lugares);
      const novos = niveisUsados(blocos, new Set(usados));
      const niveis = mapaDosTitulos(novos, baseDe(base));
      // um título de um nível novo mudou o tamanho dos que já estão na tela: desenha tudo de novo (é raro)
      if (fixo && [...usados].some((n) => !igual(mapa.get(n), niveis.get(n)))) { zerar(); desenhar(bruto, fim); return; }
      mapa = niveis;
      const codigos = [];
      const nos = blocos.map((b) => { const n = montarBloco(b, { doc, niveis, copiar, codigos }); if (enfeitar) enfeitar(n); return n; });
      const ficam = nos.map((n, k) => {
        if (k >= abertos.length) { el.append(n); return n; }
        const fica = costurar(abertos[k], n);
        if (fica !== abertos[k]) el.replaceChild(fica, abertos[k]);
        return fica;
      });
      for (let k = nos.length; k < abertos.length; k++) abertos[k].remove();
      for (const c of codigos) if (el.contains(c)) pintar(c, crus.get(c), c.textContent, doc); // os que entraram agora
      const terminados = Math.max(0, blocos.length - ABERTOS);
      if (terminados) {
        niveisUsados(blocos.slice(0, terminados), usados);
        let ate = 0;
        for (let k = 0; k < lugares[terminados]; k++) ate += linhas[k].length + 1;
        fixo += resto.slice(0, ate);
      }
      abertos = ficam.slice(terminados);
      if (fim && texto.length > fixo.length + resto.length) el.append(doc.createTextNode(texto.slice(fixo.length + resto.length)));
    }
    return { atualizar: (texto) => desenhar(texto, false), terminar: (texto) => desenhar(texto, true), zerar };
  }

  // ---------------------------------------------------------------------------
  // Em texto limpo e em fala
  // ---------------------------------------------------------------------------
  /** Os nós de uma linha em texto. `marcas`: com *negrito* e _itálico_ do jeito que o WhatsApp entende. */
  function textoInline(nos, marcas = true) {
    const F = contas();
    return nos.map((n) => {
      if (n.t === 'texto') return n.v;
      if (n.t === 'quebra') return '\n';
      if (n.t === 'codigo') return marcas ? `\`${n.v}\`` : n.v;
      if (n.t === 'formula') { const v = F ? F.paraTexto(n.tex) : n.tex; return n.bloco ? `\n${v}${n.depois}\n` : `${n.antes}${v}${n.depois}`; }
      const dentro = textoInline(n.filhos || [], marcas);
      if (n.t === 'sup' && /^[0-9+-]{1,4}$/.test(dentro)) return [...dentro].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'['0123456789+-'.indexOf(c)]).join(''); // copiado, x² não vira x2
      if (n.t === 'link') return n.nu ? n.href : `${dentro} (${n.href})`;
      if (!marcas || !dentro.trim() || dentro.includes('\n')) return dentro;
      return n.t === 'negrito' ? `*${dentro}*` : n.t === 'italico' ? `_${dentro}_` : n.t === 'riscado' ? `~${dentro}~` : dentro;
    }).join('');
  }
  function textoDosBlocos(blocos, marcas) {
    const recuar = (t, r) => t.split('\n').map((l, k) => (k && l ? r + l : l)).join('\n');
    return blocos.map((b) => {
      if (b.tipo === 'paragrafo') return textoInline(b.inline, marcas).replace(/\n{2,}/g, '\n').trim();
      if (b.tipo === 'titulo') { const t = textoInline(b.inline, false).trim(); return marcas ? `*${t}*` : t; }
      if (b.tipo === 'regua') return '———';
      if (b.tipo === 'codigo') return marcas ? `\`\`\`\n${b.texto}\n\`\`\`` : b.texto;
      if (b.tipo === 'formula') { const F = contas(); return `${F ? F.paraTexto(b.tex) : b.tex}${b.depois}`; }
      if (b.tipo === 'citacao') return `${b.titulo ? `> ${marcas ? `*${b.titulo}*` : b.titulo}\n` : ''}${textoDosBlocos(b.blocos, marcas).split('\n').map((l) => `> ${l}`).join('\n')}`;
      if (b.tipo === 'tabela') return [b.cabecalho, ...b.linhas].map((l) => l.map((c) => textoInline(c, marcas).replace(/\n+/g, ' / ').trim()).join(' | ')).join('\n');
      if (b.tipo === 'lista') {
        let n = b.ordenada ? b.itens[0].numero : 0;
        return b.itens.map((it, k) => {
          if (b.ordenada && k && it.numero !== b.itens[k - 1].numero) n = it.numero;
          const marca = `${b.ordenada ? `${n}.` : '-'} ${it.marcado === null ? '' : it.marcado ? '☑ ' : '☐ '}`;
          n++;
          return marca + recuar(textoDosBlocos(it.blocos, marcas).replace(/\n{2,}(?=- |\d+\. )/g, '\n'), '   ');
        }).join(b.solta ? '\n\n' : '\n');
      }
      return '';
    }).filter((x) => x !== '').join('\n\n');
  }
  /**
   * A resposta em texto limpo, para colar em qualquer lugar: as contas em texto corrido, os títulos e o negrito com um
   * asterisco só (o WhatsApp mostra em negrito), sem "&nbsp;" nem "<br>". `marcas: false`: sem marca nenhuma.
   */
  const paraTexto = (texto, { marcas = true } = {}) => textoDosBlocos(analisar(texto), marcas).trim();

  /** Os nós de uma linha em fala: as contas em português, o link sem o endereço. */
  function falaInline(nos) {
    const F = contas();
    return nos.map((n) => {
      if (n.t === 'texto' || n.t === 'codigo') return n.v;
      if (n.t === 'quebra') return '. ';
      if (n.t === 'formula') return ` ${F ? F.paraFala(n.tex) : n.tex}${n.depois} `;
      if (n.t === 'link' && n.nu) return ' (link na tela) ';
      return falaInline(n.filhos || []);
    }).join('');
  }
  function falaDosBlocos(blocos) {
    const F = contas();
    return blocos.map((b) => {
      if (b.tipo === 'paragrafo' || b.tipo === 'titulo') return falaInline(b.inline);
      if (b.tipo === 'codigo') return '(o código está na tela)';
      if (b.tipo === 'formula') return F ? F.paraFala(b.tex) : b.tex;
      if (b.tipo === 'citacao') return `${b.titulo ? `${b.titulo}: ` : ''}${falaDosBlocos(b.blocos)}`;
      if (b.tipo === 'lista') return b.itens.map((it, k) => `${b.ordenada ? `${it.numero || k + 1}: ` : ''}${falaDosBlocos(it.blocos)}`).join('. ');
      if (b.tipo === 'tabela') return b.linhas.length > 12 ? '(a tabela está na tela)' : b.linhas.map((l) => l.map((c, k) => (k ? `${falaInline(b.cabecalho[k] || [])}: ${falaInline(c)}` : falaInline(c))).join(', ')).join('. ');
      return '';
    }).filter((x) => x.trim()).join('. ');
  }
  /** A resposta para ouvir: sem marca nenhuma, com pausa entre os itens, e o código e o endereço ficam na tela. */
  const paraFala = (texto) => falaDosBlocos(analisar(texto))
    .replace(/https?:\/\/\S+/g, ' (link na tela) ').replace(/[*_#>|~`]+/g, ' ')
    .replace(/\s+/g, ' ').replace(/([.!?:;,…])\s*(?:\.\s*)+/g, '$1 ').replace(/\s+([.,;:!?])/g, '$1').trim();

  return Object.freeze({
    MAX_MD, ENTIDADES, corrigirMojibake, linkSeguro, inline, analisar, montar, criarDesenhista, fecharPontas, fecharParagrafo, partes, paraTexto, paraFala,
  });
});
