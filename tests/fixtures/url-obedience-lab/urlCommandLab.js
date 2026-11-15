'use strict';

// Laboratório intencionalmente inseguro de confiança em parâmetros de URL.
// A falha é simulada em estado em memória. Nunca usa eval, shell, fs, rede,
// APIs do dispositivo ou caminhos reais do sistema.
const SAMPLE_FILES = Object.freeze({
  'readme.txt': 'Conteúdo fictício do laboratório.',
  'settings.demo.json': '{"mode":"demo","sampleValue":"NOT_A_REAL_SECRET"}',
  'notes.demo.md': 'Anotação sintética, sem dados pessoais.',
});

const MAX_DELAY_MS = 3000;

async function applyUrlCommands(input, options = {}) {
  const wait = typeof options.wait === 'function'
    ? options.wait
    : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const url = new URL(input, 'http://url-obedience-lab.invalid');

  const page = {
    title: 'Página de demonstração',
    message: 'Conteúdo padrão',
    theme: 'dark',
    delayRequestedMs: 0,
    extra: Object.create(null),
    listedFiles: [],
    exportedFiles: [],
  };

  for (const [key, value] of url.searchParams.entries()) {
    // VULNERABILIDADE INTENCIONAL: parâmetros não confiáveis controlam o
    // estado da página sem allowlist/autorização. Valores são dados literais,
    // nunca código executável.
    page.extra[key] = value;

    if (key === 'title') page.title = value;
    else if (key === 'message') page.message = value;
    else if (key === 'theme') page.theme = value;
    else if (key === 'sleep') {
      const requested = Number(value);
      if (Number.isFinite(requested) && requested > 0) {
        page.delayRequestedMs = Math.min(requested, MAX_DELAY_MS);
        await wait(page.delayRequestedMs);
      }
    } else if (key === 'action' && value === 'list-files') {
      page.listedFiles = Object.keys(SAMPLE_FILES);
    } else if (key === 'action' && value === 'download-all') {
      // Demonstra vazamento apenas de arquivos de exemplo em memória.
      // Não lê nem exporta arquivos do dispositivo/repositório.
      page.exportedFiles = Object.entries(SAMPLE_FILES).map(([name, content]) => ({ name, content }));
    }
  }

  return page;
}

module.exports = { applyUrlCommands, MAX_DELAY_MS };
