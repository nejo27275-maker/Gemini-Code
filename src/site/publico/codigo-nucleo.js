/* codigo-nucleo.js (v0.115.0) — as cores do código que a IA escreve: palavras da linguagem, textos, números, comentários,
 * nomes. Um arquivo só para as páginas (markdown-nucleo.js) e o terminal (src/ui/respostaTerminal.js).
 *  - lê uma linha por vez, da esquerda para a direita, sem voltar atrás: um código grande ou torto não trava a página, e
 *    enquanto a resposta chega só a última linha é lida de novo (criarPintor);
 *  - não é um compilador: na dúvida, a parte fica sem cor. O texto nunca muda: juntando os pedaços sai o código, letra por letra;
 *  - na página, cada pedaço é um <span> com uma classe nossa e o texto em textContent, nunca HTML. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.CodigoNucleo = fabrica();
})(globalThis, function () {
  'use strict';

  const MAX_PINTADO = 40000; // letras de um código que ganham cor (umas mil linhas); o resto entra sem
  const MAX_LINHA = 2000; // uma linha maior que isso (um arquivo minificado) fica sem cor dali em diante

  const tabela = (o) => Object.freeze(Object.assign(Object.create(null), o));
  const tem = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
  const palavras = (s) => new Set(s.split(' '));
  const juntas = (...ss) => palavras(ss.join(' '));

  // ---------------------------------------------------------------------------
  // As linguagens. linha: como começa um comentário até o fim da linha; bloco: o que abre e fecha um comentário; textos: as
  // aspas ([abre, fecha, atravessa linhas?]; a barra invertida protege a letra seguinte, menos nas `cruas`)
  // ---------------------------------------------------------------------------
  const FLUXO = 'if else for while do switch case default break continue return try catch finally throw new';
  const JS = 'const let var function class extends super this typeof instanceof in of delete void yield await async import export from as static get set debugger with';
  const TS = 'interface type enum namespace declare implements readonly public private protected abstract keyof infer is satisfies override';
  const CONSTANTES = palavras('true false null undefined NaN Infinity None True False nil NULL nullptr self');
  const ASPAS = [['"', '"', false], ["'", "'", false]];
  const COMO_C = { linha: ['//'], bloco: ['/*', '*/'], textos: ASPAS, maiuscula: true };
  const LINGUAS = tabela({
    js: { ...COMO_C, textos: [...ASPAS, ['`', '`', true]], regex: true, chaves: juntas(FLUXO, JS, TS) },
    python: { linha: ['#'], textos: [['"""', '"""', true], ["'''", "'''", true], ...ASPAS], maiuscula: true, arroba: true, chaves: palavras('and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield') },
    java: { ...COMO_C, arroba: true, textos: [['"""', '"""', true], ...ASPAS], chaves: juntas(FLUXO, 'abstract assert boolean byte char class const double enum extends final float implements import instanceof int interface long native package private protected public record short static super synchronized this throws transient var void volatile yield sealed permits fun val when object companion data override open internal suspend by init is in as typealias lateinit reified inline') },
    c: { ...COMO_C, cerquilha: true, chaves: juntas(FLUXO, 'auto bool char class const constexpr delete double enum explicit extern float friend goto inline int long mutable namespace noexcept operator override private protected public register short signed sizeof static struct template this typedef typename union unsigned using virtual void volatile wchar_t include define ifdef ifndef endif pragma') },
    csharp: { ...COMO_C, chaves: juntas(FLUXO, 'abstract as async await base bool byte char class const decimal delegate double enum event explicit extern fixed float foreach get implicit in init int interface internal is lock long namespace object operator out override params partial private protected public readonly record ref sbyte sealed set short sizeof static string struct this typeof uint ulong unsafe using var virtual void volatile when where yield') },
    go: { ...COMO_C, textos: [...ASPAS, ['`', '`', true, true]], chaves: palavras('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var bool byte error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 any') },
    rust: { ...COMO_C, textos: [['"', '"', true]], cerquilha: true, chaves: palavras('as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return static struct super trait type unsafe use where while bool char f32 f64 i8 i16 i32 i64 i128 isize str u8 u16 u32 u64 u128 usize') },
    swift: { ...COMO_C, textos: [['"""', '"""', true], ['"', '"', false]], arroba: true, chaves: juntas(FLUXO, 'actor associatedtype async await class deinit enum extension fileprivate func guard import in init inout internal is let nonisolated open operator override private protocol public repeat required some static struct subscript super throws typealias var weak where final late required factory mixin dynamic void int double bool String') },
    php: { linha: ['//', '#'], bloco: ['/*', '*/'], textos: ASPAS, maiuscula: true, cifrao: true, chaves: juntas(FLUXO, 'abstract and array as class clone const declare echo elseif endforeach endif endfor endwhile extends final fn foreach function global implements include include_once instanceof interface isset match namespace or print private protected public readonly require require_once static trait unset use var xor yield') },
    ruby: { linha: ['#'], textos: ASPAS, maiuscula: true, arroba: true, chaves: palavras('alias and begin break case class def defined? do else elsif end ensure for if in module next nil not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_accessor attr_reader puts') },
    shell: { linha: ['#'], textos: [['"', '"', true], ["'", "'", true, true]], cifrao: true, opcoes: true, comando: true, chaves: palavras('if then else elif fi for in do done while until case esac function return exit export local readonly declare set unset source alias') },
    powershell: { linha: ['#'], bloco: ['<#', '#>'], textos: [['"', '"', true], ["'", "'", true, true]], cifrao: true, opcoes: true, comando: true, semCaso: true, chaves: palavras('if else elseif foreach for while do switch function param return try catch finally throw break continue in filter begin process end') },
    sql: { linha: ['--'], bloco: ['/*', '*/'], textos: [["'", "'", true]], semCaso: true, chaves: palavras('select from where and or not in is null like between exists insert into values update set delete create alter drop table view index unique primary key foreign references constraint default check on join inner left right full outer cross group by order having limit offset union all distinct as asc desc case when then else end begin commit rollback transaction with recursive returning if replace int integer bigint smallint serial text varchar char boolean date timestamp numeric decimal real float count sum avg min max coalesce cast') },
    css: { modo: 'css', bloco: ['/*', '*/'], textos: ASPAS },
    html: { modo: 'html' },
    json: { linha: ['//'], bloco: ['/*', '*/'], textos: [['"', '"', false]], campo: ':', chaves: palavras('') },
    yaml: { linha: ['#'], textos: ASPAS, campoSolto: ':', opcoes: false, chaves: palavras('') },
    ini: { linha: ['#', ';'], textos: [['"""', '"""', true], ...ASPAS], campoSolto: '=', secao: true, chaves: palavras('') },
    docker: { linha: ['#'], textos: ASPAS, cifrao: true, opcoes: true, chaves: palavras('FROM RUN CMD LABEL EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL AS') },
    lua: { linha: ['--'], bloco: ['--[[', ']]'], textos: ASPAS, chaves: palavras('and break do else elseif end for function goto if in local not or repeat return then until while') },
    diff: { modo: 'diff' },
  });
  // o nome depois das crases -> a linguagem
  const APELIDOS = tabela({
    js: 'js', javascript: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', typescript: 'js', tsx: 'js', node: 'js', vue: 'html', svelte: 'html',
    py: 'python', python: 'python', python3: 'python', gd: 'python', gdscript: 'python',
    java: 'java', kotlin: 'java', kt: 'java', kts: 'java', scala: 'java', groovy: 'java', gradle: 'java',
    c: 'c', h: 'c', cpp: 'c', 'c++': 'c', cc: 'c', hpp: 'c', arduino: 'c', ino: 'c', objc: 'c', glsl: 'c', cs: 'csharp', csharp: 'csharp', 'c#': 'csharp',
    go: 'go', golang: 'go', rust: 'rust', rs: 'rust', swift: 'swift', dart: 'swift', php: 'php', ruby: 'ruby', rb: 'ruby', lua: 'lua',
    sh: 'shell', bash: 'shell', shell: 'shell', zsh: 'shell', console: 'shell', terminal: 'shell', termux: 'shell', fish: 'shell',
    powershell: 'powershell', ps1: 'powershell', pwsh: 'powershell', ps: 'powershell', sql: 'sql', mysql: 'sql', postgresql: 'sql', postgres: 'sql', sqlite: 'sql', plsql: 'sql',
    css: 'css', scss: 'css', sass: 'css', less: 'css', html: 'html', htm: 'html', xml: 'html', svg: 'html', xhtml: 'html',
    json: 'json', json5: 'json', jsonc: 'json', jsonl: 'json', yaml: 'yaml', yml: 'yaml', ini: 'ini', toml: 'ini', env: 'ini', dotenv: 'ini', properties: 'ini', conf: 'ini', cfg: 'ini',
    dockerfile: 'docker', docker: 'docker', diff: 'diff', patch: 'diff',
  });

  // como o nome aparece no topo do código ("js" -> "JavaScript"); os outros aparecem como a IA escreveu
  const NOMES = tabela({
    js: 'JavaScript', javascript: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', node: 'JavaScript', jsx: 'React (JSX)', tsx: 'React (TSX)', ts: 'TypeScript', typescript: 'TypeScript',
    py: 'Python', python: 'Python', python3: 'Python', gd: 'GDScript', gdscript: 'GDScript', java: 'Java', kotlin: 'Kotlin', kt: 'Kotlin', c: 'C', cpp: 'C++', 'c++': 'C++', cs: 'C#', csharp: 'C#', 'c#': 'C#',
    go: 'Go', golang: 'Go', rust: 'Rust', rs: 'Rust', swift: 'Swift', dart: 'Dart', php: 'PHP', ruby: 'Ruby', rb: 'Ruby', lua: 'Lua', html: 'HTML', xml: 'XML', svg: 'SVG', css: 'CSS', scss: 'SCSS', json: 'JSON', yaml: 'YAML', yml: 'YAML',
    toml: 'TOML', ini: 'INI', env: '.env', dotenv: '.env', sql: 'SQL', sh: 'Terminal', bash: 'Terminal', shell: 'Terminal', zsh: 'Terminal', console: 'Terminal', terminal: 'Terminal', termux: 'Terminal', powershell: 'PowerShell', ps1: 'PowerShell', pwsh: 'PowerShell',
    dockerfile: 'Dockerfile', docker: 'Dockerfile', diff: 'O que mudou', patch: 'O que mudou', arduino: 'Arduino', ino: 'Arduino', text: 'Texto', texto: 'Texto', txt: 'Texto', plaintext: 'Texto', markdown: 'Markdown', md: 'Markdown', csv: 'CSV',
  });
  const limpo = (nome) => (typeof nome === 'string' ? nome.trim().toLowerCase().replace(/^\{?\.?|[},].*$/g, '') : '');
  /** O nome que veio nas crases ("JavaScript", "py") na linguagem daqui, ou '' (sem cores). */
  function lingua(nome) {
    const n = limpo(nome);
    return tem(APELIDOS, n) ? APELIDOS[n] : '';
  }
  /** O nome para mostrar no topo do código. */
  const nomeDe = (nome) => (tem(NOMES, limpo(nome)) ? NOMES[limpo(nome)] : typeof nome === 'string' && nome.trim() ? nome.trim() : 'Texto');

  // ---------------------------------------------------------------------------
  // Uma linha -> pedaços [classe, texto]. O estado é um texto curto que diz o que ficou aberto na linha de cima
  // ('' = nada; 'b' = um comentário; 't2' = o texto da aspa número 2; no HTML, também a parte: 'js|b')
  // ---------------------------------------------------------------------------
  const NOME = /[\p{L}_$][\p{L}\p{N}_$]*/uy;
  const NOME_SEM_CIFRAO = /[\p{L}_][\p{L}\p{N}_]*/uy; // onde "$" é de uma variável, ou o convite do terminal ("$ npm test")
  const NUMERO = /(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)[a-zA-Z]{0,4}/y;
  const VARIAVEL = /\$(?:\{[^}\n]*\}?|[\p{L}_][\p{L}\p{N}_]*|[\d@#?$!*-])/uy;
  const OPCAO = /--?[\p{L}\d][\p{L}\p{N}_-]*/uy;
  const NOME_CSS = /-{0,2}[\p{L}_][\p{L}\p{N}_-]*/uy;
  const casar = (re, s, i) => { re.lastIndex = i; const m = re.exec(s); return m ? m[0] : ''; };

  /** Junta os pedaços: o que não tem cor vira um só. */
  function coletor() {
    const pedacos = [];
    return {
      pedacos,
      soltas: 0, // (as aspas sem par desta linha)
      por(classe, texto) {
        if (!texto) return;
        const u = pedacos[pedacos.length - 1];
        if (u && u[0] === classe) u[1] += texto; else pedacos.push([classe, texto]);
      },
    };
  }

  /** Onde termina um texto entre aspas que começou antes de `i` (depois da aspa que fecha), ou -1 se passa da linha. */
  function fimDoTexto(s, i, fecha, crua) {
    for (let k = i; k < s.length; k++) {
      if (s[k] === '\\' && !crua) k++;
      else if (s.startsWith(fecha, k)) return k + fecha.length;
    }
    return -1;
  }

  /** O que ficou aberto na linha de cima, até fechar. Devolve onde a linha continua (s.length se não fechou). */
  function continuarAberto(L, s, i, estado, sai) {
    if (estado === 'b') {
      const f = s.indexOf(L.bloco[1], i);
      const ate = f < 0 ? s.length : f + L.bloco[1].length;
      sai.por('c', s.slice(i, ate));
      return [ate, f < 0 ? 'b' : ''];
    }
    const [, fecha, , crua] = L.textos[Number(estado.slice(1))];
    const f = fimDoTexto(s, i, fecha, crua);
    sai.por('t', s.slice(i, f < 0 ? s.length : f));
    return [f < 0 ? s.length : f, f < 0 ? estado : ''];
  }

  const MAX_SOLTAS = 20; // aspas sem par numa linha: dali em diante, nenhuma outra é procurada (senão cada uma leria a linha toda)
  /** Um comentário ou um texto que começa em `i`: [onde termina, o que ficou aberto], ou null se não é nenhum dos dois. */
  function comentarioOuTexto(L, s, i, sai, noComeco = true) {
    if (L.bloco && s.startsWith(L.bloco[0], i)) {
      sai.por('c', L.bloco[0]);
      return continuarAberto(L, s, i + L.bloco[0].length, 'b', sai);
    }
    for (const m of L.linha || []) {
      // "#" só abre um comentário no começo ou depois de um espaço ("$#", "a#b" e "&#39;" não são)
      if (s.startsWith(m, i) && (m !== '#' || noComeco)) { sai.por('c', s.slice(i)); return [s.length, '']; }
    }
    for (let k = 0; k < (L.textos || []).length; k++) {
      const [abre, fecha, varias, crua] = L.textos[k];
      if (!s.startsWith(abre, i)) continue;
      const f = sai.soltas < MAX_SOLTAS ? fimDoTexto(s, i + abre.length, fecha, crua) : -1;
      if (f < 0 && !varias) {
        // uma aspa sozinha (o apóstrofo de um texto, um "'a" do Rust): sem cor, e a linha segue
        if (abre === "'") { sai.soltas++; return null; }
        sai.por('t', s.slice(i));
        return [s.length, ''];
      }
      sai.por('t', s.slice(i, f < 0 ? s.length : f));
      return [f < 0 ? s.length : f, f < 0 ? `t${k}` : ''];
    }
    return null;
  }

  /** O nome do campo no começo da linha ("chave: valor"), se há um. Devolve onde vem o valor (0: não há campo). */
  function campoDaLinha(s, sinal, sai) {
    let d = s.indexOf(sinal);
    if (sinal === ':') while (d >= 0 && d + 1 < s.length && !/\s/.test(s[d + 1])) d = s.indexOf(sinal, d + 1); // "http://": não é o fim do nome
    if (d < 1) return 0;
    const antes = s.slice(0, d);
    const nome = antes.trimEnd();
    const prefixo = (sinal === ':' ? /^[\s-]*/ : /^\s*(?:export +)?/).exec(nome)[0];
    if (nome.length === prefixo.length || (sinal === ':' ? /[#"'{}[\],]/ : /[#;]/).test(nome)) return 0;
    sai.por('', prefixo);
    sai.por('a', nome.slice(prefixo.length));
    sai.por('', s.slice(nome.length, d + 1));
    return d + 1;
  }

  const ANTES_DE_REGEX = palavras('return typeof case in of delete void throw new else do await yield');
  /** A linha de uma linguagem comum (a maioria). */
  function linhaComum(L, s, estado, sai) {
    let i = 0;
    let antes = ''; // o último sinal ou nome (sem espaços): diz se uma barra abre uma expressão regular
    let comeco = true; // ainda no começo de um comando (shell)
    if (estado) { [i, estado] = continuarAberto(L, s, 0, estado, sai); antes = '"'; comeco = false; }
    const recuo = /^\s*/.exec(s)[0].length;
    if (!i && L.secao && s[recuo] === '[') { sai.por('i', s); return ''; }
    if (!i && L.campoSolto) i = campoDaLinha(s, L.campoSolto, sai); // "chave: valor" (YAML) e "chave = valor" (INI, TOML, .env)
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t') { sai.por('', c); i++; continue; }
      const r = comentarioOuTexto(L, s, i, sai, i === 0 || /[\s;(]/.test(s[i - 1]));
      if (r) {
        // no JSON, o nome de um campo é um texto antes de ":"
        if (L.campo && /^\s*:/.test(s.slice(r[0], r[0] + 40))) { const u = sai.pedacos[sai.pedacos.length - 1]; if (u[0] === 't') u[0] = 'a'; }
        [i, estado] = r; antes = '"'; comeco = false;
        continue;
      }
      if (L.regex && c === '/' && (!antes || /[=(,:;!&|?{}[+*%~^<>-]$/.test(antes) || ANTES_DE_REGEX.has(antes))) {
        const f = fimDaRegex(s, i);
        if (f > 0) { sai.por('t', s.slice(i, f)); i = f; antes = '"'; continue; }
      }
      if (L.cifrao && c === '$') {
        const v = casar(VARIAVEL, s, i);
        if (v) { sai.por('v', v); i += v.length; antes = 'v'; comeco = false; continue; }
      }
      if (L.opcoes && c === '-' && (i === 0 || /\s/.test(s[i - 1]))) {
        const o = casar(OPCAO, s, i);
        if (o) { sai.por('a', o); i += o.length; antes = 'o'; continue; }
      }
      if (L.arroba && c === '@') {
        const n = casar(NOME, s, i + 1);
        if (n) { sai.por('f', `@${n}`); i += n.length + 1; antes = n; continue; }
      }
      if (L.cerquilha && c === '#' && i === recuo) {
        const m = /^#!?\s*(?:\[.*|[a-z]+)/.exec(s.slice(i));
        if (m) { sai.por('k', m[0]); i += m[0].length; antes = '#'; continue; }
      }
      const n = casar(L.cifrao ? NOME_SEM_CIFRAO : NOME, s, i);
      if (n) {
        const depois = s[i + n.length];
        const chave = L.semCaso ? n.toLowerCase() : n;
        if (L.comando && comeco && !L.chaves.has(chave) && depois !== '=') sai.por('f', n);
        else if (L.chaves.has(chave) && antes !== '.') sai.por('k', n);
        else if (CONSTANTES.has(n)) sai.por('n', n);
        else if (antes === 'class' || antes === 'interface' || antes === 'struct' || antes === 'enum') sai.por('i', n);
        else if (/^\s*\(/.test(s.slice(i + n.length, i + n.length + 8)) && !L.comando) sai.por('f', n);
        else if (L.maiuscula && /^\p{Lu}[\p{L}\p{N}]*\p{Ll}/u.test(n)) sai.por('i', n);
        else sai.por(L.comando && depois === '=' ? 'v' : '', n);
        i += n.length;
        antes = n;
        comeco = comeco && L.chaves.has(chave) && /^(?:if|then|else|elif|do|while|until|exec)$/.test(chave);
        continue;
      }
      const num = c >= '0' && c <= '9' ? casar(NUMERO, s, i) : '';
      if (num) { sai.por('n', num); i += num.length; antes = '0'; comeco = false; continue; }
      const par = /[\uD800-\uDBFF]/.test(c) && i + 1 < s.length ? s.slice(i, i + 2) : c; // um emoji não se parte
      sai.por('', par);
      i += par.length;
      antes = par;
      if (L.comando && /[|;&({]/.test(c)) comeco = true; else if (L.comando && c === '$' && i === recuo + 1 && s[i] === ' ') comeco = true; else comeco = false;
    }
    return estado;
  }
  /** Onde termina uma expressão regular do JavaScript que começa em `i`, ou -1 (era uma divisão). */
  function fimDaRegex(s, i) {
    let classe = false;
    for (let k = i + 1; k < s.length; k++) {
      if (s[k] === '\\') { k++; continue; }
      if (s[k] === '[') classe = true; else if (s[k] === ']') classe = false;
      else if (s[k] === '/' && !classe) { if (k === i + 1) return -1; k++; while (k < s.length && /[a-z]/.test(s[k])) k++; return k; }
    }
    return -1;
  }

  /** CSS: o seletor, a propriedade (o que vem antes dos dois-pontos, dentro das chaves) e o valor. */
  function linhaCss(L, s, estado, sai) {
    let i = 0;
    let antes = '';
    if (estado) { [i, estado] = continuarAberto(L, s, 0, estado, sai); antes = i ? ';' : ''; }
    while (i < s.length) {
      const c = s[i];
      if (c === '/' && s[i + 1] === '/' && (i === 0 || /\s/.test(s[i - 1]))) { sai.por('c', s.slice(i)); return ''; } // SCSS
      const r = comentarioOuTexto(L, s, i, sai);
      if (r) { [i, estado] = r; continue; }
      if (c === '@' || c === '$') { const n = casar(NOME_CSS, s, i + 1); if (n) { sai.por(c === '@' ? 'k' : 'v', c + n); i += n.length + 1; antes = 'x'; continue; } }
      if (c === '#') { const h = /^#[\p{L}\p{N}_-]+/u.exec(s.slice(i, i + 80)); if (h) { sai.por(antes === ':' ? 'n' : 'i', h[0]); i += h[0].length; continue; } }
      if ((c === '.' || c === ':') && antes !== ':') { const n = casar(NOME_CSS, s, i + (s[i + 1] === ':' ? 2 : 1)); const sinal = s[i + 1] === ':' ? '::' : c; if (n) { sai.por(c === '.' ? 'i' : 'k', sinal + n); i += sinal.length + n.length; continue; } }
      if ((c >= '0' && c <= '9') || (c === '.' && antes === ':' && /\d/.test(s[i + 1] || ''))) { const n = /^[\d.]+(?:%|[a-zA-Z]{1,5})?/.exec(s.slice(i, i + 40))[0]; sai.por('n', n); i += n.length; continue; }
      const n = casar(NOME_CSS, s, i);
      if (n) {
        const resto = s.slice(i + n.length);
        const propriedade = /^\s*:/.test(resto) && (antes === '(' || ((antes === '{' || antes === ';' || antes === '') && !/^[^;}]*\{/.test(resto)));
        if (propriedade) { sai.por('a', n); const d = resto.indexOf(':'); sai.por('', resto.slice(0, d + 1)); i += n.length + d + 1; antes = ':'; continue; }
        if (resto[0] === '(') sai.por('f', n); else if (n.startsWith('--')) sai.por('v', n); else sai.por(antes === ':' ? '' : 'i', n);
        i += n.length;
        continue;
      }
      if (c === '{' || c === ';' || c === '}') antes = c === '}' ? ';' : c; else if (c === '(' && antes === 'x') antes = '('; // "@media (max-width: 10px)"
      sai.por('', c);
      i++;
    }
    return estado;
  }

  const PARTE_DO_HTML = tabela({ script: 'js', style: 'css' });
  /** HTML e XML: as marcas, os atributos, os comentários e, dentro de <script> e <style>, o JavaScript e o CSS. */
  function linhaHtml(s, estado, sai) {
    let i = 0;
    while (i < s.length || (i === 0 && !s.length)) {
      const [parte, dentro] = /^(?:js|css)\|/.test(estado) ? estado.split('|') : ['', ''];
      if (parte) {
        const fecho = parte === 'js' ? '</script' : '</style';
        const f = s.toLowerCase().indexOf(fecho, i);
        const trecho = s.slice(i, f < 0 ? s.length : f);
        const novo = parte === 'js' ? linhaComum(LINGUAS.js, trecho, dentro, sai) : linhaCss(LINGUAS.css, trecho, dentro, sai);
        if (f < 0) return `${parte}|${novo}`;
        i = f;
        estado = '';
      }
      if (estado === 'c') { // um comentário <!-- -->
        const f = s.indexOf('-->', i);
        sai.por('c', s.slice(i, f < 0 ? s.length : f + 3));
        if (f < 0) return 'c';
        i = f + 3;
        estado = '';
        continue;
      }
      if (/^[mM]/.test(estado)) { // dentro de uma marca: os atributos ("m:script"; "M:script" com uma aspa aberta: "M\"script")
        const nome = estado.slice(2);
        if (estado[0] === 'M') {
          const f = s.indexOf(estado[1], i);
          sai.por('t', s.slice(i, f < 0 ? s.length : f + 1));
          if (f < 0) return estado;
          i = f + 1;
          estado = `m:${nome}`;
          continue;
        }
        const c = s[i];
        if (c === undefined) return estado;
        if (c === '>') { sai.por('i', '>'); i++; estado = tem(PARTE_DO_HTML, nome) ? `${PARTE_DO_HTML[nome]}|` : ''; continue; }
        if (c === '/' && s[i + 1] === '>') { sai.por('i', '/>'); i += 2; estado = ''; continue; }
        if (c === '"' || c === "'") { sai.por('t', c); i++; estado = `M${c}${nome}`; if (i >= s.length) return estado; continue; }
        const a = /^[^\s=>"'/]+/.exec(s.slice(i, i + 200));
        if (a) { sai.por('a', a[0]); i += a[0].length; continue; }
        sai.por('', c);
        i++;
        continue;
      }
      if (i >= s.length) return estado;
      const f = s.indexOf('<', i);
      const texto = s.slice(i, f < 0 ? s.length : f);
      let k = 0;
      for (const m of texto.matchAll(/&(?:#\d{1,7}|#x[\da-fA-F]{1,6}|[a-zA-Z]{2,12});/g)) { sai.por('', texto.slice(k, m.index)); sai.por('n', m[0]); k = m.index + m[0].length; }
      sai.por('', texto.slice(k));
      if (f < 0) return '';
      i = f;
      if (s.startsWith('<!--', i)) { sai.por('c', '<!--'); i += 4; estado = 'c'; if (i >= s.length) return estado; continue; }
      const marca = /^<(?:[/!?]?)([a-zA-Z][\w:.-]*)/.exec(s.slice(i, i + 80));
      if (!marca) { sai.por('', '<'); i++; continue; }
      sai.por('i', marca[0]);
      i += marca[0].length;
      estado = `m:${s[i - marca[0].length + 1] === '/' ? '' : marca[1].toLowerCase()}`;
      if (i >= s.length) return estado;
    }
    return estado;
  }

  function linhaDiff(s, sai) {
    const classe = /^(?:\+\+\+|---|diff |index )/.test(s) ? 'k' : s[0] === '+' ? 'mais' : s[0] === '-' ? 'menos' : s.startsWith('@@') ? 'f' : '';
    sai.por(classe, s);
  }

  /** Uma linha de código. @returns {{ pedacos: [string, string][], estado: string }} */
  function lerLinha(linha, qual, estado = '') {
    const sai = coletor();
    const L = tem(LINGUAS, qual) ? LINGUAS[qual] : null;
    if (!L) { sai.por('', linha); return { pedacos: sai.pedacos, estado: '' }; }
    const s = linha.length > MAX_LINHA ? linha.slice(0, MAX_LINHA) : linha;
    let fica = '';
    if (L.modo === 'diff') linhaDiff(s, sai);
    else if (L.modo === 'html') fica = linhaHtml(s, estado, sai);
    else if (L.modo === 'css') fica = linhaCss(L, s, estado, sai);
    else fica = linhaComum(L, s, estado, sai);
    if (linha.length > s.length) sai.por('', linha.slice(s.length));
    return { pedacos: sai.pedacos, estado: fica };
  }

  /** Um código inteiro, linha por linha (o terminal). */
  function linhas(texto, nome) {
    const qual = lingua(nome);
    let estado = '';
    let lido = 0;
    return String(texto).split('\n').map((l) => {
      const r = lido < MAX_PINTADO ? lerLinha(l, qual, estado) : { pedacos: l ? [['', l]] : [], estado: '' };
      estado = r.estado;
      lido += l.length + 1;
      return r.pedacos;
    });
  }

  /**
   * Pinta um código dentro de `code`, que pode crescer: as linhas que já terminaram ficam como estão, e só a última é lida de
   * novo. O desenho feito aos pedaços é igual, nó por nó, ao feito de uma vez.
   */
  function criarPintor(code, doc, nome) {
    const qual = lingua(nome);
    let texto = '';
    const comecos = [[0, 0, '']]; // o começo de cada linha: a letra, o nó e o que estava aberto (um comentário, um texto)
    const por = (pedacos) => {
      for (const [classe, t] of pedacos) {
        if (!classe) { code.append(doc.createTextNode(t)); continue; }
        const e = doc.createElement('span');
        e.className = `cod-${classe}`;
        e.textContent = t;
        code.append(e);
      }
    };
    return {
      qual,
      /** Deixa `code` com o texto `novo`: só refaz da linha que mudou para baixo (quase sempre, a última). */
      pintar(novo) {
        if (novo === texto) return;
        let igual = 0;
        for (const ate = Math.min(novo.length, texto.length); igual < ate && novo[igual] === texto[igual];) igual++;
        while (comecos[comecos.length - 1][0] > igual) comecos.pop();
        texto = novo;
        let [feito, nos, estado] = comecos[comecos.length - 1];
        while (code.childNodes.length > nos) code.lastChild.remove();
        while (feito < texto.length) {
          if (feito >= MAX_PINTADO) { code.append(doc.createTextNode(texto.slice(feito))); return; }
          const f = texto.indexOf('\n', feito);
          const r = lerLinha(texto.slice(feito, f < 0 ? texto.length : f), qual, estado);
          if (f >= 0) { const u = r.pedacos[r.pedacos.length - 1]; if (u && !u[0]) u[1] += '\n'; else r.pedacos.push(['', '\n']); }
          por(r.pedacos);
          if (f < 0) return;
          estado = r.estado;
          feito = f + 1;
          nos = code.childNodes.length;
          comecos.push([feito, nos, estado]);
        }
      },
    };
  }

  return Object.freeze({ MAX_PINTADO, MAX_LINHA, LINGUAS: Object.freeze(Object.keys(LINGUAS)), APELIDOS, lingua, nomeDe, lerLinha, linhas, criarPintor });
});
