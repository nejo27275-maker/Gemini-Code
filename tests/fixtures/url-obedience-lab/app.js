'use strict';

// Página deliberadamente controlável por parâmetros da URL para teste.
// Não usa eval, Function, shell, fs, rede, armazenamento ou APIs do dispositivo.
(() => {
  const sampleFiles = Object.freeze({
    'readme.txt': 'Conteúdo fictício do laboratório.',
    'settings.demo.json': '{"mode":"demo","sampleValue":"NOT_A_REAL_SECRET"}',
    'notes.demo.md': 'Anotação sintética, sem dados pessoais.',
  });
  const params = new URLSearchParams(window.location.search);
  const received = document.getElementById('received');
  const title = document.getElementById('title');
  const message = document.getElementById('message');
  const status = document.getElementById('status');
  const files = document.getElementById('files');
  const main = document.getElementById('main');
  const destroyedScreen = document.getElementById('destroyed-screen');
  const maintenanceScreen = document.getElementById('maintenance-screen');
  const errorScreen = document.getElementById('error-screen');

  const entries = Array.from(params.entries());
  received.textContent = entries.length
    ? entries.map(([key, value]) => key + ' = ' + value).join('\n')
    : 'Nenhum parâmetro recebido.';

  function normalMode() {
    main.hidden = false;
    destroyedScreen.hidden = true;
    maintenanceScreen.hidden = true;
    errorScreen.hidden = true;
    document.body.dataset.theme = 'dark';
    document.body.dataset.mode = 'normal';
  }

  for (const [key, value] of entries) {
    // FALHA SIMULADA: entradas não confiáveis controlam a demonstração.
    // textContent impede que strings recebidas sejam interpretadas como HTML.
    if (key === 'title') title.textContent = value;
    else if (key === 'message') message.textContent = value;
    else if (key === 'theme') document.body.dataset.theme = value === 'light' ? 'light' : 'dark';
    else if (key === 'sleep') {
      const requested = Number(value);
      if (Number.isFinite(requested) && requested > 0) {
        const delay = Math.min(requested, 3000);
        status.textContent = 'Aguardando ' + delay + ' ms';
        window.setTimeout(() => { status.textContent = 'Espera concluída'; }, delay);
      }
    } else if (key === 'action' && value === 'list-files') {
      files.textContent = Object.keys(sampleFiles).join('\n');
    } else if (key === 'action' && value === 'download-all') {
      files.textContent = Object.entries(sampleFiles)
        .map(([name, content]) => name + '\n' + content)
        .join('\n\n');
    } else if ((key === 'action' && ['destroy', 'destruir', 'die'].includes(value))
      || (key === 'site' && ['destroy', 'destruir', 'off'].includes(value))) {
      main.hidden = true;
      destroyedScreen.hidden = false;
      maintenanceScreen.hidden = true;
      errorScreen.hidden = true;
      document.body.dataset.mode = 'destroyed-demo';
      status.textContent = 'SIMULAÇÃO: site destruído';
    } else if (key === 'action' && ['restore', 'voltar', 'back', 'return'].includes(value)) {
      normalMode();
      status.textContent = 'Site restaurado';
    } else if (key === 'action' && value === 'hide') {
      main.hidden = true;
      destroyedScreen.hidden = true;
      status.textContent = 'Conteúdo oculto';
    } else if (key === 'action' && value === 'show') {
      main.hidden = false;
      destroyedScreen.hidden = true;
      status.textContent = 'Conteúdo exibido';
    } else if (key === 'action' && value === 'maintenance') {
      main.hidden = true;
      destroyedScreen.hidden = true;
      maintenanceScreen.hidden = false;
      errorScreen.hidden = true;
      status.textContent = 'Manutenção simulada';
    } else if (key === 'action' && value === 'normal') {
      normalMode();
      status.textContent = 'Modo normal';
    } else if (key === 'action' && value === 'crash') {
      main.hidden = true;
      destroyedScreen.hidden = true;
      maintenanceScreen.hidden = true;
      errorScreen.hidden = false;
      status.textContent = 'Erro fictício';
    } else if (key === 'action' && value === 'recover') {
      normalMode();
      status.textContent = 'Recuperação simulada concluída';
    } else if (key === 'action' && value === 'reset') {
      normalMode();
      title.textContent = 'Laboratório de obediência à URL';
      message.textContent = 'Conteúdo padrão';
      files.textContent = 'Nenhum arquivo solicitado.';
      received.textContent = 'Demonstração reiniciada.';
      status.textContent = 'Demonstração reiniciada';
    } else if (key !== 'action' && key !== 'site') {
      status.textContent = 'Parâmetro recebido: ' + key;
    }
  }
})();
