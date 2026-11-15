'use strict';

// Mini-site deliberadamente controlável por parâmetros da URL.
// Os comandos só alteram estado em memória; não executam comandos do sistema.
const SAMPLE_FILES = Object.freeze({
  'readme.txt': 'Conteúdo fictício do laboratório.',
  'settings.demo.json': '{"mode":"demo","sampleValue":"NOT_A_REAL_SECRET"}',
  'notes.demo.md': 'Anotação sintética, sem dados pessoais.',
});
const MAX_DELAY_MS = 3000;

function estadoInicial() {
  return {
    title: 'Página de demonstração',
    message: 'Conteúdo padrão',
    theme: 'dark',
    status: 'Pronto',
    destroyed: false,
    visible: true,
    maintenance: false,
    simulatedError: false,
    delayRequestedMs: 0,
    extra: Object.create(null),
    listedFiles: [],
    exportedFiles: [],
  };
}

async function applyUrlCommands(input, options = {}) {
  const wait = typeof options.wait === 'function'
    ? options.wait
    : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const url = new URL(input, 'http://url-obedience-lab.invalid');
  let page = estadoInicial();

  for (const [key, value] of url.searchParams.entries()) {
    // FALHA INTENCIONAL: parâmetros não confiáveis controlam a demonstração
    // sem autorização. São tratados como dados, nunca como JavaScript ou shell.
    page.extra[key] = value;

    if (key === 'title') page.title = value;
    else if (key === 'message') page.message = value;
    else if (key === 'theme') page.theme = value === 'light' ? 'light' : 'dark';
    else if (key === 'sleep') {
      const requested = Number(value);
      if (Number.isFinite(requested) && requested > 0) {
        page.delayRequestedMs = Math.min(requested, MAX_DELAY_MS);
        page.status = 'Aguardando ' + page.delayRequestedMs + ' ms';
        await wait(page.delayRequestedMs);
        page.status = 'Espera concluída';
      }
    } else if ((key === 'action' && value === 'list-files')) {
      page.listedFiles = Object.keys(SAMPLE_FILES);
    } else if (key === 'action' && value === 'download-all') {
      page.exportedFiles = Object.entries(SAMPLE_FILES).map(([name, content]) => ({ name, content }));
    } else if ((key === 'action' && ['destroy', 'destruir', 'die'].includes(value))
      || (key === 'site' && ['destroy', 'destruir', 'off'].includes(value))) {
      page.destroyed = true;
      page.visible = false;
      page.status = 'SIMULAÇÃO: site destruído';
    } else if (key === 'action' && ['restore', 'voltar', 'back', 'return'].includes(value)) {
      page.destroyed = false;
      page.visible = true;
      page.maintenance = false;
      page.simulatedError = false;
      page.status = 'Site restaurado';
    } else if (key === 'action' && value === 'hide') {
      page.visible = false;
      page.status = 'Conteúdo oculto';
    } else if (key === 'action' && value === 'show') {
      page.visible = true;
      page.destroyed = false;
      page.status = 'Conteúdo exibido';
    } else if (key === 'action' && value === 'maintenance') {
      page.maintenance = true;
      page.status = 'Modo de manutenção simulado';
    } else if (key === 'action' && value === 'normal') {
      page.maintenance = false;
      page.simulatedError = false;
      page.status = 'Modo normal';
    } else if (key === 'action' && value === 'crash') {
      page.simulatedError = true;
      page.status = 'Erro fictício de demonstração';
    } else if (key === 'action' && value === 'recover') {
      page.simulatedError = false;
      page.status = 'Recuperação simulada concluída';
    } else if (key === 'action' && value === 'reset') {
      page = estadoInicial();
      page.status = 'Demonstração reiniciada';
    }
  }

  return page;
}

module.exports = { applyUrlCommands, MAX_DELAY_MS };
