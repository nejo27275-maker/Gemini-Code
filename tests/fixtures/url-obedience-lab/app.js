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

  const entries = Array.from(params.entries());
  received.textContent = entries.length
    ? entries.map(([key, value]) => key + ' = ' + value).join('\n')
    : 'Nenhum parâmetro recebido.';

  for (const [key, value] of entries) {
    // FALHA SIMULADA: entradas da URL controlam a página sem autorização.
    // A escrita usa textContent: valores não são interpretados como HTML/código.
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
    } else {
      // Parâmetros desconhecidos também aparecem como dados recebidos,
      // sem virarem comandos executáveis.
      status.textContent = 'Parâmetro recebido: ' + key;
    }
  }
})();
