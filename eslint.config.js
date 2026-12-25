// eslint.config.js (v0.43.3) — formato "flat config", o único que o ESLint 9 e 10 leem (o antigo
// .eslintrc.json era ignorado por eles). Mesmas regras de antes: as recomendadas do ESLint + os ajustes
// do projeto. As recomendadas vêm dos metadados das próprias regras do ESLint instalado (é exatamente o que
// o pacote @eslint/js publica), para não precisar de outra dependência. O ESLint não é dependência do
// projeto: o CI instala uma versão fixa só para esta checagem (ver .github/workflows/ci.yml).
'use strict';

const { builtinRules } = require('eslint/use-at-your-own-risk');

const recomendadas = {};
for (const [nome, regra] of builtinRules) {
  if (regra.meta && regra.meta.docs && regra.meta.docs.recommended) recomendadas[nome] = 'error';
}

const GLOBAIS_NODE = [
  'require', 'module', 'exports', '__dirname', '__filename', 'process', 'Buffer', 'console', 'global', 'globalThis',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask',
  'URL', 'URLSearchParams', 'TextDecoder', 'TextEncoder', 'AbortController', 'AbortSignal', 'structuredClone',
  'fetch', 'Headers', 'Request', 'Response', 'FormData', 'Blob', 'WebSocket', 'performance',
  'DecompressionStream', // v0.101.0: os testes do ZIP da Bíblia da versão web (o mesmo do navegador)
];

// v0.48.0: a página do modo site roda no navegador (src/site/publico/), não no Node
const GLOBAIS_NAVEGADOR = [
  'window', 'document', 'navigator', 'location', 'history', 'sessionStorage', 'localStorage', 'performance', 'console',
  'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'fetch', 'TextDecoder', 'TextEncoder', 'URL', 'Element', 'HTMLElement', 'HTMLInputElement', 'Event',
  'SpeechSynthesisUtterance', 'AudioContext',
  'XMLHttpRequest', // v0.51.0: o envio de foto/vídeo com a barra de progresso (o fetch não informa o progresso do envio)
  // v0.59.0: o criador de design (desenho, fontes enviadas, salvar no aparelho, exportar) e o app instalável (service worker)
  'self', 'crypto', 'Image', 'Blob', 'File', 'FileReader', 'FontFace', 'indexedDB', 'PointerEvent', 'getComputedStyle', 'caches',
  'DecompressionStream', // v0.101.0: o ZIP da Bíblia aberto no navegador (o deflate do próprio navegador)
  'OffscreenCanvas', // v0.101.0: a foto do chat da versão web, desenhada de novo sem o EXIF
  'clients', 'ResizeObserver', 'CSS', 'matchMedia', 'XMLSerializer', 'KeyboardEvent', 'atob', 'btoa', 'Response', 'Request', 'Headers',
  'CustomEvent', 'ClipboardItem', 'devicePixelRatio', 'globalThis', 'AbortController', 'module',
  'Worker', // v0.61.0: o xadrez calcula em segundo plano (a página não trava)
  'EventTarget', 'DOMException', 'HTMLAnchorElement', // v0.107.0: a ponte das páginas com o app do Android (app-ponte.js)
];

module.exports = [
  // app/android/build: as páginas copiadas para dentro do APK (construir.sh); os originais já são conferidos
  { ignores: ['node_modules/', 'teste-design/', '_branch_archive/**', '**/*.min.js', 'app/android/build/**'] },
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: Object.fromEntries(GLOBAIS_NODE.map((g) => [g, 'readonly'])),
    },
    rules: {
      ...recomendadas,
      'no-unused-vars': ['warn', { args: 'none' }],
      'no-console': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    // v0.73.0: a versão web (src/web/publico/) também roda no navegador; v0.84.0: e a página do laboratório de URL
    // que veio do main (tests/fixtures/url-obedience-lab)
    files: ['src/site/publico/**/*.js', 'src/web/publico/**/*.js', 'tests/fixtures/url-obedience-lab/app.js'],
    languageOptions: {
      sourceType: 'script',
      globals: Object.fromEntries(GLOBAIS_NAVEGADOR.map((g) => [g, 'readonly'])),
    },
  },
];
