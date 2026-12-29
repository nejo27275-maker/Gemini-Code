// src/tools/mapaDoCodigo.js (v0.112.0) — o que tem num arquivo, sem ler o arquivo todo: as funções, as classes, os títulos e
// as seções, com o número da linha. O read_file manda este mapa quando o arquivo não cabe numa leitura: o agente vai direto
// à função certa (start_line) em vez de ler tudo, ou de adivinhar o que não viu.
// Só lê o texto, linha por linha, com expressões simples (nada roda, nenhuma dependência). É um mapa, não um compilador: na
// dúvida, uma linha a mais ou a menos não atrapalha.
'use strict';

const path = require('path');

const PALAVRAS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'else', 'do', 'try', 'with', 'new', 'await', 'throw', 'typeof', 'super']);
const JS = [
  /^\s{0,4}(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s*([\w$]+)?\s*\(/,
  /^\s{0,4}(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/,
  /^(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*(?::[^=]{0,80})?=\s*(?:async\s*)?(?:function\b|\([^)]{0,160}\)\s*(?::[^=]{0,60})?=>|[\w$]+\s*=>|class\b)/,
  /^(?:export\s+)?(?:declare\s+)?(?:interface|type|enum|namespace)\s+([\w$]+)/,
  /^\s{0,8}(?:test|it|describe|suite)(?:\.\w+)?\(\s*('[^']{1,90}'?|"[^"]{1,90}"?|`[^`]{1,90}`?)/,
  /^\s{2,4}(?:(?:static|async|get|set|public|private|protected|readonly)\s+)*\*?(#?[\w$]+)\s*\([^;]{0,160}\)\s*(?::[^={]{0,60})?\{\s*$/,
  /^(?:module\.)?exports\.([\w$]+)\s*=\s*(?:async\s*)?(?:function\b|\()/,
];
// as que começam por uma palavra que diz o que é (Java, C#, Kotlin, Swift, Dart, PHP, Scala, C++...)
const COMUM = [
  /^\s*(?:(?:public|private|protected|internal|static|final|abstract|sealed|open|override|partial|export|data|inline|virtual)\s+)*(?:class|interface|enum|struct|object|record|trait|protocol|extension|namespace|module)\s+([\w$]+)/,
  /^\s*(?:(?:public|private|protected|internal|static|final|abstract|open|override|suspend|inline|async|export|virtual|mutating)\s+)*(?:fun|func|function|def|sub|fn)\s+&?(?:\([^)]{0,80}\)\s*)?([\w$]+)\s*[(<]/,
  /^\s*(?:(?:public|private|protected|internal|static|final|abstract|override|async|virtual|synchronized|native|extern|inline|const|unsafe)\s+)+[\w<>[\],.?*&: ]{1,80}\s+([\w$]+)\s*\([^;]{0,200}$/,
  /^[A-Za-z_][\w\s*&:<>,]{0,80}?[\s*&]([A-Za-z_]\w*(?:::~?\w+)?)\s*\([^;]{0,200}$/, // C e C++: no começo da linha, sem ";" no fim
];
const POR_TIPO = [
  [/\.(?:m?[jt]sx?|cjs|cts|mts|vue|svelte)$/i, JS],
  [/\.pyi?$/i, [/^\s*(?:async\s+)?def\s+(\w+)\s*\(/, /^\s*class\s+(\w+)/]],
  [/\.go$/i, [/^func\s+(?:\([^)]{0,80}\)\s*)?(\w+)\s*[([]/, /^type\s+(\w+)\s/]],
  [/\.rs$/i, [/^\s*(?:pub(?:\([^)]{0,30}\))?\s+)?(?:default\s+|const\s+|async\s+|unsafe\s+|extern\s+(?:"[^"]*"\s+)?)*fn\s+(\w+)/, /^\s*(?:pub(?:\([^)]{0,30}\))?\s+)?(?:struct|enum|trait|union|mod|type|macro_rules!)\s+(\w+)/, /^(?:unsafe\s+)?impl\b.{0,20}?\s([\w:<>, ]{1,80})/]],
  [/\.rb$/i, [/^\s*(?:def|class|module)\s+([\w:.?!]+)/]],
  [/\.(?:sh|bash|zsh)$/i, [/^\s*(?:function\s+)?([\w-]+)\s*\(\)\s*\{?/]],
  [/\.(?:md|markdown)$/i, [/^#{1,6}\s+(.{1,120})/]],
  [/\.(?:css|scss|less)$/i, [/^(@(?:media|supports|layer|container|keyframes)[^{]{0,100})\{/, /^\/\*\s*-{2,}\s*(.{1,80})/, /^([.#:a-zA-Z][^{};]{0,90})\{/]],
  [/\.(?:html?|xml|svg)$/i, [/^\s*<((?:h[1-3]|section|main|header|footer|nav|aside|form|dialog|template|script|style)\b[^>]{0,90})/i]],
  [/\.sql$/i, [/^\s*(create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+)?(?:table|view|materialized\s+view|function|procedure|trigger|(?:unique\s+)?index|type)\s+(?:if\s+not\s+exists\s+)?["`\w.]{1,80})/i]],
  [/\.(?:ya?ml)$/i, [/^([\w"'./-]{1,60}):/]],
  [/\.(?:toml|ini|cfg|conf|properties)$/i, [/^\[+([^\]]{1,80})\]+/]],
  [/\.(?:java|kts?|cs|swift|dart|php|scala|groovy|c|cc|cpp|cxx|h|hpp|hh|m|mm|lua|pl|ex|exs)$/i, COMUM],
];
const MAX_LINHA = 400; // uma linha minificada não vira mapa nem gasta tempo

/** Os símbolos de um arquivo de texto, na ordem. @returns {{ linha: number, nome: string, texto: string }[]} */
function simbolos(texto, arquivo, { deLinha = 1 } = {}) {
  const tipo = POR_TIPO.find(([re]) => re.test(path.basename(String(arquivo))));
  if (!tipo) return [];
  const achados = [];
  const linhas = texto.split('\n');
  const eMarkdown = /\.(?:md|markdown)$/i.test(String(arquivo));
  let noCodigo = false; // num Markdown, "# isto" dentro de um bloco de código não é título
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (eMarkdown && /^\s{0,3}(?:```|~~~)/.test(l)) { noCodigo = !noCodigo; continue; }
    if (i < deLinha - 1 || noCodigo || !l || l.length > MAX_LINHA) continue;
    for (const re of tipo[1]) {
      const m = re.exec(l);
      if (!m) continue;
      const nome = (m[1] || 'default').trim();
      if (PALAVRAS.has(nome)) break;
      achados.push({ linha: i + 1, nome, texto: l.trim().replace(/\s+/g, ' ').replace(/\s*\{$/, '').slice(0, 110) });
      break;
    }
  }
  return achados;
}

/** O mapa em texto, dentro de `maxChars`: a linha inteira de cada um; se não couber, só os nomes; se nem assim, o começo. */
function mapa(texto, arquivo, { deLinha = 1, maxChars = 2600 } = {}) {
  const s = simbolos(texto, arquivo, { deLinha });
  if (!s.length) return '';
  const inteiro = s.map((x) => `${x.linha}: ${x.texto}`).join('\n');
  if (inteiro.length <= maxChars) return inteiro;
  const curtos = []; let tamanho = 0;
  for (const x of s) {
    const item = `${x.nome.slice(0, 60)}:${x.linha}`;
    if (tamanho + item.length + 2 > maxChars - 40) break;
    curtos.push(item); tamanho += item.length + 2;
  }
  return curtos.join(', ') + (curtos.length < s.length ? ` ... e mais ${s.length - curtos.length}` : '');
}

module.exports = { simbolos, mapa };
