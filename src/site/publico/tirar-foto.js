/* Gemini Code — a câmera dentro do chat (v0.116.0; comum.js antes). O chat.js só traz este arquivo, e a folha dele, quando a pessoa
 * toca em "Câmera".
 *
 * A câmera abre com o toque da pessoa, a tela diz "Câmera ligada" enquanto ela estiver aberta, e ela desliga ao usar a foto, ao fechar
 * e quando a página sai da frente. Nada é gravado nem enviado daqui: a foto que a pessoa escolhe entra na bandeja da mensagem, como um
 * arquivo do clipe, e só vai para a IA quando ela manda. */
(() => {
  'use strict';
  const G = window.GeminiSite;
  const ONDE_O_LADO = 'gc-chat-camera'; // a câmera em que a pessoa deixou da última vez: 'user', 'environment' ou o id de uma
  const QUALIDADE = 0.92;
  const TRACOS = Object.freeze({
    fechar: 'M6 6l12 12M18 6 6 18',
    luz: 'M13 3 5.5 13.5H11L10 21l8-11h-5.5z',
    galeria: 'M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM4 16.5l4.4-4.4a1.6 1.6 0 0 1 2.3 0l5.8 5.8M14 14.6l1.4-1.4a1.6 1.6 0 0 1 2.3 0l2.6 2.6M15.6 8.7h.01',
    virar: 'M5.2 6.5h2.3L9 4.5h6l1.5 2h2.3A2.2 2.2 0 0 1 21 8.7v8.6a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.3V8.7a2.2 2.2 0 0 1 2.2-2.2zM8.2 12.2a3.9 3.9 0 0 1 7-1.5M15.5 8.6v2.3h-2.3M15.8 13.8a3.9 3.9 0 0 1-7 1.5M8.5 17.4v-2.3h2.3',
  });

  function criar(tag, classe = '', texto = '') {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  }
  function desenho(qual) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', TRACOS[qual]);
    svg.append(p);
    return svg;
  }
  /** Um botão da tela da câmera: o desenho e, embaixo ou do lado, o nome (ou só o nome falado, em `rotulo`). */
  function botao(classe, { traco = '', nome = '', rotulo = '' } = {}) {
    const b = criar('button', classe);
    b.type = 'button';
    if (traco) b.append(desenho(traco));
    if (nome) b.append(criar('span', '', nome));
    if (rotulo) { b.setAttribute('aria-label', rotulo); b.title = rotulo; }
    return b;
  }

  const dlg = criar('dialog', 'tirar-foto');
  dlg.setAttribute('aria-label', 'Câmera');
  const elVideo = criar('video', 'foto-video');
  elVideo.muted = true;
  elVideo.playsInline = true;
  elVideo.setAttribute('playsinline', '');
  const elFoto = criar('img', 'foto-tirada');
  const elFechar = botao('foto-redondo', { traco: 'fechar', rotulo: 'Fechar a câmera' });
  const elLigada = criar('span', 'foto-ligada', 'Câmera ligada');
  const elLuz = botao('foto-redondo', { traco: 'luz', rotulo: 'Luz da câmera' });
  const elEstado = criar('p', 'foto-estado');
  elEstado.setAttribute('role', 'status');
  const elGaleria = botao('foto-lado', { traco: 'galeria', nome: 'Galeria', rotulo: 'Galeria: escolher uma foto pronta' });
  const elDisparo = botao('foto-disparo', { rotulo: 'Tirar a foto' });
  const elVirar = botao('foto-lado', { traco: 'virar', nome: 'Virar', rotulo: 'Virar a câmera: a da frente ou a de trás (também com dois toques na imagem)' });
  const elDeNovo = botao('foto-acao', { nome: 'Tirar outra' });
  const elMais = botao('foto-acao', { nome: 'Usar e tirar mais' });
  const elUsar = botao('foto-acao forte', { nome: 'Usar a foto' });
  const elTentar = botao('foto-acao forte', { nome: 'Tentar de novo' });
  const elEscolher = botao('foto-acao', { nome: 'Escolher uma foto' });
  const cena = criar('div', 'foto-cena');
  const topo = criar('div', 'foto-topo');
  topo.append(elFechar, elLigada, elLuz);
  cena.append(elVideo, elFoto, topo, elEstado);
  const doca = (modo, ...bs) => { const d = criar('div', `foto-doca de-${modo}`); d.append(...bs); return d; };
  dlg.append(cena, doca('vivo', elGaleria, elDisparo, elVirar), doca('foto', elDeNovo, elMais, elUsar), doca('erro', elEscolher, elTentar));
  document.body.append(dlg);
  // no celular, a barra do navegador fica da cor da câmera enquanto ela está aberta (no app, quem faz isso é o app-ponte.js)
  const barra = Object.assign(document.createElement('meta'), { name: 'theme-color', content: '#05070d', media: '(max-width: 699px), (max-height: 479px)' });

  let vez = null; // desta abertura: { stream, foto (Blob), url, usadas, opcoes }
  let abrindo = null; // o pedido de câmera em andamento (abrir ou virar): um só vale

  const dizer = (texto) => { elEstado.textContent = texto; };
  /** 'abrindo' (esperando a câmera), 'vivo', 'foto' (a tirada, para conferir) ou 'erro'. */
  function modo(qual) {
    dlg.dataset.modo = qual;
    const vivo = qual === 'vivo';
    elLigada.hidden = !(vez && vez.stream);
    elFoto.hidden = qual !== 'foto';
    elVideo.hidden = !vivo;
    elDisparo.disabled = !vivo;
    elVirar.disabled = !vivo;
    if (!vivo) elLuz.hidden = true;
  }
  function desligar() {
    abrindo = null;
    elVideo.pause();
    elVideo.srcObject = null;
    if (vez && vez.stream) for (const t of vez.stream.getTracks()) t.stop();
    if (vez) vez.stream = null;
  }
  /** Fecha a tela: a câmera desliga já (o "close" do <dialog> só chega um instante depois). */
  function fechar() { desligar(); dlg.close(); }
  function soltarFoto() {
    if (vez && vez.url) URL.revokeObjectURL(vez.url);
    if (vez) { vez.foto = null; vez.url = ''; }
    elFoto.removeAttribute('src');
  }

  const pedir = (qual) => navigator.mediaDevices.getUserMedia({ video: { ...qual, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
  /** A câmera em que a pessoa deixou; a primeira vez, a de trás (é o que ela quer mostrar). */
  function deSempre() {
    let x = '';
    try { x = localStorage.getItem(ONDE_O_LADO) || ''; } catch { /* o navegador não guarda */ }
    return x === 'user' ? { facingMode: 'user' } : /^[\w+/=-]{16,200}$/.test(x) ? { deviceId: { ideal: x } } : { facingMode: 'environment' };
  }
  function porqueNao(e) {
    const nome = String((e && e.name) || '');
    if (/^(NotAllowed|Security)/.test(nome)) {
      return window.GeminiApp ? 'A câmera está sem permissão: em Ajustes do Android › Apps › Gemini Code › Permissões, permita a câmera e tente de novo.'
        : 'O navegador não deixou usar a câmera: toque no desenho ao lado do endereço da página, permita a câmera e tente de novo.';
    }
    if (/^(NotFound|DevicesNotFound|Overconstrained)/.test(nome)) return 'Não achei uma câmera neste aparelho.';
    if (/^(NotReadable|Abort|TrackStart)/.test(nome)) return 'A câmera está ocupada: feche o outro app que está com ela e tente de novo.';
    return 'Não deu para abrir a câmera.';
  }

  /** Mostra a câmera que abriu. */
  async function mostrar(stream) {
    vez.stream = stream;
    elVideo.srcObject = stream;
    elVideo.classList.toggle('espelho', G.ajustesDaCamera(stream).facingMode === 'user'); // a da frente, como num espelho (a foto sai do lado certo)
    modo('vivo');
    dizer('');
    for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => { if (vez && vez.stream === stream) falhou('A câmera desligou.'); });
    elVideo.play().catch(() => {});
    const faixa = stream.getVideoTracks()[0];
    let podeLuz = false;
    try { podeLuz = Boolean(faixa.getCapabilities && faixa.getCapabilities().torch); } catch { /* este navegador não diz */ }
    elLuz.hidden = !podeLuz;
    elLuz.setAttribute('aria-pressed', 'false');
    if (!dlg.contains(document.activeElement) || document.activeElement === elFechar || document.activeElement === dlg) elDisparo.focus();
    const da = await G.daParaVirar(stream);
    if (vez && vez.stream === stream) elVirar.classList.toggle('nao-ha', !da);
  }
  function falhou(texto) {
    desligar();
    modo('erro');
    dizer(texto);
    elTentar.focus();
  }
  async function ligar() {
    const este = abrindo = {};
    modo('abrindo');
    dizer('Abrindo a câmera…');
    let stream;
    try { stream = await pedir(deSempre()); } catch (e) { if (abrindo === este) falhou(porqueNao(e)); return; }
    if (abrindo !== este || !vez) { for (const t of stream.getTracks()) t.stop(); return; } // fechou antes de ela abrir
    abrindo = null;
    await mostrar(stream);
  }
  async function virar() {
    if (!vez || !vez.stream || dlg.dataset.modo !== 'vivo' || elVirar.classList.contains('nao-ha')) return;
    const comFoco = document.activeElement === elVirar;
    const { stream } = vez;
    const este = abrindo = {};
    vez.stream = null; // (quem vira solta esta: o celular só abre uma por vez)
    modo('abrindo');
    dizer('Virando a câmera…');
    const outra = await G.virarCamera({ stream, abrir: pedir });
    if (abrindo !== este || !vez) { if (outra.stream) for (const t of outra.stream.getTracks()) t.stop(); return; }
    abrindo = null;
    if (!outra.stream) { falhou('Não deu para abrir a câmera.'); return; }
    await mostrar(outra.stream);
    const agora = G.ajustesDaCamera(outra.stream);
    if (outra.virou) try { localStorage.setItem(ONDE_O_LADO, ['user', 'environment'].includes(agora.facingMode) ? agora.facingMode : agora.deviceId || ''); } catch { /* o navegador não guarda */ }
    else dizer('Não achei outra câmera que abrisse: continua a mesma.');
    if (comFoco) elVirar.focus();
  }

  async function tirar() {
    if (!vez || !vez.stream || !elVideo.videoWidth) return;
    const desta = vez;
    const tela = document.createElement('canvas');
    tela.width = elVideo.videoWidth;
    tela.height = elVideo.videoHeight;
    tela.getContext('2d').drawImage(elVideo, 0, 0);
    elVideo.pause(); // a imagem congela no toque, e só sai quando a foto está pronta para aparecer (sem um instante preto no meio)
    elDisparo.disabled = true;
    elVirar.disabled = true;
    const foto = await new Promise((ok) => { tela.toBlob(ok, 'image/jpeg', QUALIDADE); });
    const continua = () => vez === desta && Boolean(vez.stream);
    if (!continua()) return;
    if (!foto) { voltarACamera('Não deu para tirar a foto: tente de novo.'); return; }
    const url = URL.createObjectURL(foto);
    elFoto.src = url;
    elFoto.alt = 'A foto que você acabou de tirar';
    try { await elFoto.decode(); } catch { /* aparece quando der */ }
    if (!continua()) { URL.revokeObjectURL(url); return; }
    vez.foto = foto;
    vez.url = url;
    modo('foto');
    const cabem = vez.opcoes.cabem();
    elMais.disabled = cabem < 2;
    dizer(vez.usadas ? `${vez.usadas === 1 ? '1 foto já está' : `${vez.usadas} fotos já estão`} na mensagem.` : '');
    elUsar.focus();
  }
  const nomeDaFoto = (d = new Date()) => {
    const n = (x) => String(x).padStart(2, '0');
    return `foto-${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}.jpg`;
  };
  function usar(maisUma) {
    if (!vez || !vez.foto) return;
    vez.opcoes.aoUsar(new File([vez.foto], nomeDaFoto(), { type: 'image/jpeg' }));
    vez.usadas++;
    soltarFoto();
    if (!maisUma) { fechar(); return; }
    voltarACamera(`${vez.usadas} ${vez.usadas === 1 ? 'foto' : 'fotos'} na mensagem.`);
  }
  function voltarACamera(texto = '') {
    soltarFoto();
    if (!vez.stream) { ligar(); return; }
    modo('vivo');
    dizer(texto);
    const faixa = vez.stream.getVideoTracks()[0];
    try { elLuz.hidden = !(faixa.getCapabilities && faixa.getCapabilities().torch); } catch { /* este navegador não diz */ }
    elVideo.play().catch(() => {});
    elDisparo.focus();
  }

  elFechar.addEventListener('click', fechar);
  dlg.addEventListener('cancel', desligar); // o Esc (e o "voltar" do celular)
  elDisparo.addEventListener('click', tirar);
  elVirar.addEventListener('click', virar);
  elDeNovo.addEventListener('click', () => voltarACamera());
  elMais.addEventListener('click', () => usar(true));
  elUsar.addEventListener('click', () => usar(false));
  elTentar.addEventListener('click', ligar);
  for (const b of [elGaleria, elEscolher]) b.addEventListener('click', () => { const { escolher } = vez.opcoes; fechar(); escolher(); });
  elLuz.addEventListener('click', async () => {
    const acesa = elLuz.getAttribute('aria-pressed') !== 'true';
    try { await vez.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: acesa }] }); elLuz.setAttribute('aria-pressed', String(acesa)); } catch { dizer('Esta câmera não acendeu a luz.'); }
  });
  // dois toques seguidos na imagem também viram, como nos apps de câmera
  let toqueEm = 0;
  elVideo.addEventListener('pointerup', (e) => {
    if (!e.isPrimary) return;
    const segundo = e.timeStamp - toqueEm < 350;
    toqueEm = segundo ? 0 : e.timeStamp;
    if (segundo) virar();
  });
  function encerrar() {
    if (!vez) return;
    desligar();
    soltarFoto();
    const { aoFechar } = vez.opcoes;
    vez = null;
    modo('abrindo');
    barra.remove();
    window.dispatchEvent(new Event('gc-camera'));
    aoFechar();
  }
  dlg.addEventListener('close', () => { if (!dlg.open) encerrar(); }); // (este aviso chega um instante depois: a tela pode já estar aberta de novo)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !vez || !(vez.stream || abrindo)) return;
    const comFoto = Boolean(vez.foto);
    desligar(); // a foto já tirada continua na tela
    if (comFoto) elLigada.hidden = true;
    else falhou('A câmera desligou porque você saiu da página.');
  });

  modo('abrindo');
  /**
   * Abre a tela da câmera. `cabem()`: quantos arquivos ainda cabem na mensagem; `aoUsar(File)`: cada foto que a pessoa quis;
   * `escolher()`: ela preferiu uma foto pronta; `aoFechar()`: a tela fechou (a câmera já está desligada).
   */
  function abrir(opcoes) {
    if (dlg.open) return;
    encerrar();
    vez = { stream: null, foto: null, url: '', usadas: 0, opcoes };
    dlg.showModal();
    document.head.prepend(barra);
    window.dispatchEvent(new Event('gc-camera'));
    ligar();
  }
  window.GeminiTirarFoto = Object.freeze({ abrir });
})();
