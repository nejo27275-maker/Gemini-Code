/* Minha voz (v0.104.0): a cópia da PRÓPRIA voz. A página sorteia a frase com o servidor, grava a pessoa lendo (o
 * microfone só durante a gravação, com o selo "Gravando"; nunca um arquivo enviado), manda a gravação para a
 * conferência e depois gera falas marcadas como sintéticas. Apagar apaga na ElevenLabs e no aparelho.
 * Textos sempre por textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const token = G ? G.lerToken() : '';
  const api = G && token ? G.criarApi(token) : null;
  const MIN_SEGUNDOS = 25;
  const Gravador = window.MediaRecorder;
  const MAX_SEGUNDOS = 90;
  const est = { gravador: null, partes: [], blob: null, tipo: '', inicio: 0, relogio: null, stream: null, urlPrevia: '', urlSaida: '' };
  const status = (t) => { $('status').textContent = t; };

  async function pedir(caminho, corpo) {
    if (!api) throw new Error('abra esta página pelo endereço que o terminal mostrou');
    const r = await api(caminho, corpo);
    let j = {};
    try { j = await r.json(); } catch { /* sem JSON */ }
    if (!r.ok) throw new Error(j.erro || `falhou (HTTP ${r.status})`);
    return j;
  }

  async function atualizar() {
    let e;
    try { e = await pedir('/api/voz/estado', {}); } catch (x) { status(x.message); return; }
    $('sem-chave').hidden = e.temChave;
    $('passo-gravar').hidden = !e.temChave || e.clonada;
    $('passo-falar').hidden = !e.clonada;
    $('marca').textContent = e.aviso || '';
    $('btn-tirar-chave').hidden = !(e.web && e.temChave && !e.clonada);
    if (e.clonada) $('voz-info').textContent = `Voz copiada em ${new Date(e.criadaEm).toLocaleString('pt-BR')}. Ela fica guardada neste aparelho e na sua conta da ElevenLabs.`;
  }

  // v0.110.0: na versão web, a chave da ElevenLabs entra por aqui (no aparelho, ela vem do cofre de segredos)
  $('form-chave').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await pedir('/api/voz/chave', { chave: $('chave').value });
      $('chave').value = '';
      status('Chave guardada.');
      await atualizar();
    } catch (x) { status(x.message); }
  });
  $('btn-tirar-chave').addEventListener('click', async () => {
    try { await pedir('/api/voz/chave', { tirar: true }); status('A chave saiu deste navegador.'); await atualizar(); } catch (x) { status(x.message); }
  });

  $('btn-frase').addEventListener('click', async () => {
    try {
      const f = await pedir('/api/voz/frase', { nome: $('nome').value });
      $('frase').textContent = f.frase;
      $('texto-leitura').replaceChildren(...f.leitura.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
      $('leitura').hidden = false;
      $('btn-clonar').disabled = true;
      $('previa').hidden = true;
      status(`A frase vale por ${Math.round(f.validaAteMs / 60000)} minutos e para uma tentativa.`);
    } catch (x) { status(x.message); }
  });

  function soltarMicrofone() {
    if (est.stream) for (const t of est.stream.getTracks()) t.stop();
    est.stream = null;
    $('gravando-selo').hidden = true;
    clearInterval(est.relogio);
  }

  $('btn-gravar').addEventListener('click', async () => {
    if (!window.MediaRecorder || !navigator.mediaDevices) { status('Este navegador não grava áudio.'); return; }
    try {
      est.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) { status(e && e.name === 'NotAllowedError' ? 'Você não liberou o microfone.' : 'Não consegui abrir o microfone.'); return; }
    const tipos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    const tipo = tipos.find((t) => Gravador.isTypeSupported && Gravador.isTypeSupported(t)) || '';
    est.partes = [];
    est.gravador = new Gravador(est.stream, tipo ? { mimeType: tipo } : undefined);
    est.tipo = (est.gravador.mimeType || tipo || 'audio/webm').split(';')[0];
    est.gravador.ondataavailable = (e) => { if (e.data && e.data.size) est.partes.push(e.data); };
    est.gravador.onstop = () => {
      soltarMicrofone();
      est.blob = new Blob(est.partes, { type: est.tipo });
      const seg = (Date.now() - est.inicio) / 1000;
      if (est.urlPrevia) URL.revokeObjectURL(est.urlPrevia);
      est.urlPrevia = URL.createObjectURL(est.blob);
      $('previa').src = est.urlPrevia;
      $('previa').hidden = false;
      $('btn-gravar').disabled = false;
      $('btn-parar').disabled = true;
      $('btn-clonar').disabled = seg < MIN_SEGUNDOS;
      status(seg < MIN_SEGUNDOS ? `Ficou curta (${Math.round(seg)} s): leia a frase e o texto todo, uns ${MIN_SEGUNDOS} segundos ou mais.` : 'Ouça a gravação. Se estiver boa, toque em "Copiar a minha voz".');
    };
    est.gravador.start(1000);
    est.inicio = Date.now();
    $('gravando-selo').hidden = false;
    $('btn-gravar').disabled = true;
    $('btn-parar').disabled = false;
    est.relogio = setInterval(() => {
      const s = Math.round((Date.now() - est.inicio) / 1000);
      $('tempo').textContent = `${s} s`;
      if (s >= MAX_SEGUNDOS && est.gravador && est.gravador.state === 'recording') est.gravador.stop();
    }, 500);
    status('Gravando: leia a frase e depois o texto.');
  });
  $('btn-parar').addEventListener('click', () => { if (est.gravador && est.gravador.state === 'recording') est.gravador.stop(); });

  function base64(blob) {
    return new Promise((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => falha(new Error('não consegui ler a gravação'));
      r.readAsDataURL(blob);
    });
  }

  $('btn-clonar').addEventListener('click', async () => {
    if (!est.blob) return;
    $('btn-clonar').disabled = true;
    status('Conferindo a frase e copiando a sua voz… (leva alguns segundos)');
    try {
      await pedir('/api/voz/clonar', { audio: await base64(est.blob), tipo: est.tipo });
      status('Pronto: a sua voz foi copiada.');
      await atualizar();
    } catch (x) {
      status(x.message);
      $('leitura').hidden = true; // a frase valia para uma tentativa: peça outra
    }
  });

  $('btn-falar').addEventListener('click', async () => {
    const texto = $('texto').value.trim();
    if (!texto) { status('Escreva o que a voz vai falar.'); return; }
    $('btn-falar').disabled = true;
    status('Gerando o áudio…');
    try {
      const r = await pedir('/api/voz/falar', { texto });
      const bytes = Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0));
      if (est.urlSaida) URL.revokeObjectURL(est.urlSaida);
      const mp3 = new Blob([bytes], { type: 'audio/mpeg' });
      est.urlSaida = URL.createObjectURL(mp3);
      $('saida').src = est.urlSaida;
      $('saida').hidden = false;
      $('btn-baixar').href = est.urlSaida;
      $('btn-baixar').hidden = false;
      G.ligarCompartilhar($('btn-compartilhar'), mp3, 'voz-sintetica.mp3', status);
      status('Pronto. O arquivo leva a etiqueta "voz sintética gerada por IA".');
    } catch (x) { status(x.message); } finally { $('btn-falar').disabled = false; }
  });

  $('btn-apagar').addEventListener('click', async () => {
    if (!window.confirm('Apagar a sua voz copiada? Ela some da ElevenLabs e deste aparelho.')) return;
    try {
      await pedir('/api/voz/apagar', {});
      $('saida').hidden = true;
      $('btn-baixar').hidden = true;
      $('btn-compartilhar').hidden = true;
      status('A sua voz foi apagada da ElevenLabs e deste aparelho.');
      await atualizar();
    } catch (x) { status(x.message); }
  });

  window.addEventListener('pagehide', () => { if (est.gravador && est.gravador.state === 'recording') est.gravador.stop(); soltarMicrofone(); });
  atualizar();
})();
