/* aovivo.js (v0.105.0; v0.115.0, uma ligação de verdade) — a voz ao vivo: o microfone vai para a Live API do Gemini em
 * pedaços de PCM a 16 kHz, a resposta falada (PCM a 24 kHz) toca assim que chega, e a câmera ou a tela vão como um quadro
 * JPEG por segundo. O WebSocket abre com um acesso de uso único que a página pede (a chave fica no cofre da versão web, ou
 * no gemini-code do aparelho). Falar por cima interrompe: o Google avisa (interrupted) e o que ainda ia tocar para na hora.
 *   - A ligação não cai: o Google troca de conexão a cada uns 10 minutos (e avisa antes), e a conversa segue do mesmo ponto;
 *     se nem isso der, uma conexão nova recebe o que já foi dito.
 *   - Dez minutos sem ninguém falar encerram sozinhos: o microfone nunca fica aberto à toa.
 *   - Nada é guardado. "Continuar no chat" leva o que foi dito para a caixa de mensagem, e só com o toque da pessoa. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const AV = window.GeminiAoVivo;
  const TOKEN = G.lerToken();
  const api = G.criarApi(TOKEN);
  const $ = (id) => document.getElementById(id);
  const elApp = $('app');
  const elLigacao = $('ligacao');
  const elCena = $('cena');
  const elStatus = $('status');
  const elVez = $('vez');
  const elTempo = $('tempo');
  const elSobre = $('sobre');
  const elComecar = $('btn-comecar');
  const elMic = $('btn-mic');
  const elCamera = $('btn-camera');
  const elTela = $('btn-tela');
  const elVirar = $('btn-virar');
  const elParar = $('btn-parar');
  const elGravar = $('btn-gravar');
  const elIndicadorGravacao = $('indicador-gravacao');
  const elModelo = $('modelo');
  const elConfirmarFreeTier = $('confirmar-free-tier');
  const elVoz = $('sel-voz');
  const elLatencia = $('latencia');
  const elPrevia = $('previa');
  const elFalas = $('falas');
  const elRolagem = $('rolagem');
  const elForm = $('form');
  const elTexto = $('texto');
  const elMandar = $('btn-mandar');
  const SO_FORA = document.querySelectorAll('[data-fora]');
  const SO_DENTRO = document.querySelectorAll('[data-dentro]');
  const SABE_TELA = Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
  const QUADRO_MS = 1000;
  const PRAZO_DO_QUADRO_MS = 8000;
  const LADO_QUADRO = 768;
  const VOZ_RMS = 0.018; // a partir daqui é voz, e não o barulho da sala (uma estimativa)
  const CALADO_MS = 10 * 60 * 1000;
  const ACESSO_NOVO_MS = 25 * 60 * 1000; // o acesso vale 30 minutos: antes disso, a retomada pede outro
  const ESPERAS_MS = [0, 1000, 3000]; // as tentativas de voltar
  const MAX_GUARDADO_MS = 5000; // o que a pessoa fala durante a troca de conexão vai quando ela volta
  const ONDE_A_VOZ = 'gc-aovivo-voz';
  const ONDE_A_CAMERA = 'gc-aovivo-camera'; // a que a pessoa deixou quando virou: 'user', 'environment' ou a do computador

  /**
   * A conversa aberta (null: nenhuma). `acesso`: { token, versao, modelo, em }; `retomada`: o ponto de onde seguir se a
   * conexão cair; `entrou`: já deu para conversar; `trocarAte`: o Google avisou que vai fechar esta conexão.
   */
  let ligacao = null;
  let ws = null;
  let pronto = false;
  let microfone = null; // { stream, ctx, fonte, processador, mudo }
  let mudo = false; // a pessoa silenciou o microfone
  let saida = null; // { ctx, volume, medidor, amostras, proximo, tocando: Set }
  let video = null; // { stream, tipo: 'camera' | 'tela', relogio, oficina (quem faz o JPEG), quadroPendente }
  let abrindoVideo = null; // a conversa que está esperando a pessoa deixar a câmera ou a tela (um segundo toque não abre outra)
  let virando = null; // a virada em andamento (um objeto por vez: a que foi deixada para trás não volta)
  let podeVirar = false;
  let esperaDoPedido = 0; // o "vira a câmera" dito em voz alta espera a frase acabar
  let falaVoce = null;
  let falaIA = null;
  let gravador = null;
  let somGravado = null; // as duas vozes juntas, só enquanto grava
  let vigia = 0;
  let trava = null; // a tela acesa
  let soltarOCofre = null; // a senha do app não tranca a página no meio da conversa
  let vozEm = 0; // quando a pessoa falou por último (performance.now)
  let durou = 0; // quanto durou a última conversa (ms)
  let latenciaInicioDesdeAudio = 0;
  let latenciaMedida = null;

  /** `rotina`: o que o rótulo grande já diz na tela (só o leitor de tela precisa dele por escrito). */
  const status = (t, erro = false, rotina = false) => {
    elStatus.textContent = t;
    elStatus.classList.toggle('erro', erro);
    elStatus.classList.toggle('rotina', rotina);
  };
  const gravando = () => Boolean(gravador && gravador.state === 'recording');
  const marcar = (botao, sim) => botao.setAttribute('aria-pressed', String(Boolean(sim)));

  // ---------------------------------------------------------------------------
  // A tela: fora da ligação, abrindo ou dentro dela
  // ---------------------------------------------------------------------------
  function controles() {
    const dentro = Boolean(ligacao);
    const entrou = dentro && ligacao.entrou;
    const camera = Boolean(virando || (video && video.tipo === 'camera'));
    elLigacao.dataset.estado = !dentro ? 'fora' : entrou ? 'ligada' : 'abrindo';
    elLigacao.classList.toggle('com-video', Boolean(video || virando));
    elApp.classList.toggle('em-ligacao', dentro);
    for (const el of SO_FORA) el.hidden = dentro;
    for (const el of SO_DENTRO) el.hidden = !dentro;
    elComecar.disabled = dentro;
    elParar.disabled = !dentro;
    for (const el of [elMic, elCamera, elTexto, elMandar]) el.disabled = !entrou;
    elTela.hidden = !SABE_TELA; // o celular e o app não compartilham a tela: um botão que nunca liga só confunde
    elTela.disabled = !entrou || !SABE_TELA;
    elGravar.disabled = !entrou || !video || typeof window.MediaRecorder !== 'function';
    elGravar.hidden = elGravar.disabled; // só existe com a câmera ou a tela ligada
    elVirar.hidden = !(camera && podeVirar);
    elVirar.disabled = Boolean(virando) || gravando();
    elPrevia.classList.toggle('virando', Boolean(virando));
    marcar(elGravar, gravando());
    marcar(elCamera, camera);
    marcar(elTela, video && video.tipo === 'tela');
    marcar(elMic, mudo);
    // o que foi dito: durante a ligação, sempre; depois dela, se alguém falou (e aí dá para copiar ou levar para o chat)
    const disse = elFalas.childElementCount > 0;
    const depois = !dentro && disse;
    elLigacao.classList.toggle('depois', depois);
    $('convite').hidden = dentro || depois;
    elVez.hidden = !dentro && !depois;
    $('dito').hidden = !dentro && !disse;
    $('falas-vazio').hidden = disse;
    $('btn-copiar').hidden = $('btn-levar').hidden = dentro || !disse;
    if (!dentro) elSobre.open = false;
    mostrarVez();
  }

  const VEZES = Object.freeze({ abrindo: 'Abrindo a conversa…', retomando: 'Retomando a conversa…', ia: 'Gemini falando', mudo: 'Microfone desligado', voce: 'Ouvindo você', livre: 'Pode falar' });
  function deQuemEAVez() {
    if (!ligacao) return 'fim';
    if (!ligacao.entrou) return 'abrindo';
    if (!pronto) return 'retomando';
    if (saida && saida.tocando.size) return 'ia';
    if (mudo) return 'mudo';
    return vozEm && performance.now() - vozEm < 700 ? 'voce' : 'livre';
  }
  function mostrarVez() {
    const v = deQuemEAVez();
    if (elLigacao.dataset.vez === v) return;
    elLigacao.dataset.vez = v;
    elVez.textContent = v === 'fim' ? `Conversa encerrada${durou ? ` · ${AV.relogio(durou)}` : ''}` : VEZES[v];
  }

  /** Um balão de fala (de quem, e o texto que vai chegando). */
  function balao(quem) {
    const li = document.createElement('li');
    li.className = `fala ${quem === 'voce' ? 'voce' : 'ia'}`;
    const q = document.createElement('span');
    q.className = 'quem';
    q.textContent = quem === 'voce' ? 'Você' : 'Gemini';
    const t = document.createElement('span');
    li.append(q, t);
    elFalas.append(li);
    if (elFalas.childElementCount === 1) controles();
    return t;
  }
  function escrever(quem, texto) {
    if (!texto) return;
    if (quem === 'voce') { if (!falaVoce) falaVoce = balao('voce'); falaVoce.textContent += texto; } else { if (!falaIA) falaIA = balao('ia'); falaIA.textContent += texto; }
    irParaOFim();
  }
  // acompanha o fim do que foi dito, a não ser que a pessoa tenha subido para reler; a câmera e o teclado mudam a altura da caixa
  let noFim = true;
  function irParaOFim() { if (noFim) elRolagem.scrollTop = elRolagem.scrollHeight; }
  elRolagem.addEventListener('scroll', () => { noFim = elRolagem.scrollHeight - elRolagem.scrollTop - elRolagem.clientHeight < 60; }, { passive: true });
  if (typeof ResizeObserver === 'function') new ResizeObserver(irParaOFim).observe(elRolagem);
  const oQueFoiDito = () => [...elFalas.children].map((li) => ({ quem: li.classList.contains('voce') ? 'voce' : 'ia', texto: li.lastElementChild.textContent.trim() })).filter((f) => f.texto);
  const porEscrito = () => oQueFoiDito().map((f) => `${f.quem === 'voce' ? 'Eu' : 'Gemini'}: ${f.texto}`).join('\n');

  function mandar(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  // ---------------------------------------------------------------------------
  // A voz da IA e a esfera
  // ---------------------------------------------------------------------------
  /** A esfera acompanha a voz (0 a 1, subindo depressa e descendo devagar). */
  let nivel = 0;
  function mostrarNivel(rms) {
    const agora = Math.min(1, Math.max(0, Number(rms) || 0) * 7);
    nivel = agora > nivel ? agora : nivel * 0.8 + agora * 0.2;
    elCena.style.setProperty('--nivel', nivel.toFixed(3));
  }
  let quadroDaVoz = 0;
  function acompanharAVozDela() {
    quadroDaVoz = 0;
    if (!saida || !saida.tocando.size) return;
    saida.medidor.getFloatTimeDomainData(saida.amostras);
    mostrarNivel(AV.nivelRms(saida.amostras));
    quadroDaVoz = requestAnimationFrame(acompanharAVozDela);
  }
  function falando() {
    const fala = Boolean(saida && saida.tocando.size);
    if (fala && !quadroDaVoz) quadroDaVoz = requestAnimationFrame(acompanharAVozDela);
    if (!fala && mudo) mostrarNivel(nivel = 0);
    mostrarVez();
  }

  /** O som da resposta sai por aqui; abre no toque em Começar (o iPhone só deixa tocar o que nasceu de um toque). */
  function abrirSaida() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: AV.TAXA_SAIDA });
    const volume = ctx.createGain();
    const medidor = ctx.createAnalyser();
    medidor.fftSize = 1024;
    volume.connect(medidor);
    medidor.connect(ctx.destination);
    saida = { ctx, volume, medidor, amostras: new Float32Array(medidor.fftSize), proximo: 0, tocando: new Set() };
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  // a resposta falada: cada pedaço vai para a fila de reprodução, sem buracos entre um e outro
  function tocar(bytes) {
    if (!saida) abrirSaida();
    const amostras = AV.pcm16ParaFloat(bytes);
    if (!amostras.length) return;
    if (saida.ctx.state === 'suspended') saida.ctx.resume().catch(() => {});
    const buf = saida.ctx.createBuffer(1, amostras.length, AV.TAXA_SAIDA);
    buf.copyToChannel(amostras, 0);
    const fonte = saida.ctx.createBufferSource();
    fonte.buffer = buf;
    fonte.connect(saida.volume);
    saida.proximo = Math.max(saida.ctx.currentTime + 0.02, saida.proximo);
    fonte.start(saida.proximo);
    saida.proximo += buf.duration;
    saida.tocando.add(fonte);
    falando();
    fonte.onended = () => { if (saida) saida.tocando.delete(fonte); falando(); };
  }
  function calar() {
    if (!saida) return;
    for (const f of saida.tocando) { try { f.stop(); } catch { /* já parou */ } }
    saida.tocando.clear();
    saida.proximo = 0;
    falando();
  }

  // ---------------------------------------------------------------------------
  // O microfone
  // ---------------------------------------------------------------------------
  async function ligarMicrofone() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {}); // o toque em Começar libera o som
    const fonte = ctx.createMediaStreamSource(stream);
    const processador = ctx.createScriptProcessor(2048, 1, 1);
    const semSom = ctx.createGain();
    semSom.gain.value = 0; // o processador só roda ligado a uma saída; o som do microfone não toca de volta
    processador.onaudioprocess = (ev) => {
      if (!ligacao || !ligacao.entrou || mudo) { mostrarVez(); return; }
      const amostras = ev.inputBuffer.getChannelData(0);
      // Marca o primeiro bloco com energia de voz; é uma estimativa local, não uma medição acústica de laboratório.
      const rms = AV.nivelRms(amostras);
      if (rms >= VOZ_RMS) {
        vozEm = performance.now();
        ligacao.movimento = Date.now();
        if (!latenciaInicioDesdeAudio) latenciaInicioDesdeAudio = vozEm;
      }
      if (!saida || !saida.tocando.size) mostrarNivel(rms);
      mostrarVez();
      const pedaco = AV.mensagemDeAudio(AV.audioParaMandar(amostras, ctx.sampleRate));
      if (pronto) mandar(pedaco);
      else {
        ligacao.guardado.push(pedaco);
        const cabem = Math.ceil(MAX_GUARDADO_MS / ((amostras.length / ctx.sampleRate) * 1000));
        if (ligacao.guardado.length > cabem) ligacao.guardado.shift();
      }
    };
    fonte.connect(processador);
    processador.connect(semSom);
    semSom.connect(ctx.destination);
    return { stream, ctx, fonte, processador, mudo: semSom };
  }
  function fecharMicrofone(m) {
    if (!m) return;
    try { m.processador.disconnect(); m.fonte.disconnect(); } catch { /* já desligado */ }
    for (const t of m.stream.getTracks()) t.stop();
    m.ctx.close().catch(() => {});
  }
  function silenciar() {
    if (!microfone || !ligacao || !ligacao.entrou) return;
    mudo = !mudo;
    for (const t of microfone.stream.getAudioTracks()) t.enabled = !mudo;
    ligacao.movimento = Date.now();
    if (mudo) {
      ligacao.guardado.length = 0;
      if (pronto) mandar(AV.mensagemDeSilencio()); // ela responde ao que já ouviu, sem esperar mais som
      if (!saida || !saida.tocando.size) mostrarNivel(nivel = 0);
    }
    status(mudo ? 'A IA não está ouvindo você. Dá para escrever.' : 'Microfone ligado de novo. Pode falar.', false, !mudo);
    controles();
  }

  // ---------------------------------------------------------------------------
  // A conexão com o Google: abrir, seguir de onde parou e fechar
  // ---------------------------------------------------------------------------
  function lerResposta(dado) {
    let m;
    try { m = JSON.parse(dado); } catch { return; }
    const r = AV.lerMensagem(m);
    if (r.erro) status(`O Gemini recusou: ${r.erro}`, true);
    if (r.pronto && !pronto) entrar();
    if (r.retomada !== null && ligacao) ligacao.retomada = r.retomada || ligacao.retomada;
    if (r.interrompido) { calar(); falaIA = null; }
    if (r.audios.length && latenciaInicioDesdeAudio && latenciaMedida === null) {
      latenciaMedida = AV.latenciaEmMs(latenciaInicioDesdeAudio, performance.now());
      elLatencia.textContent = latenciaMedida === null
        ? 'Primeira resposta: medição indisponível'
        : `Primeiro áudio recebido: ${latenciaMedida.toFixed(1)} ms desde o início estimado da voz`;
    }
    for (const b of r.audios) tocar(b);
    if (ligacao && (r.audios.length || r.daPessoa || r.daIA)) ligacao.movimento = Date.now();
    escrever('voce', r.daPessoa);
    if (r.daPessoa) ouvirPedido(falaVoce);
    escrever('ia', r.daIA);
    if (r.terminou) { falaVoce = null; falaIA = null; }
    // o Google avisa antes de fechar esta conexão: a troca espera um momento calmo, e não passa do prazo dele
    if (r.saindo && ligacao && !ligacao.trocarAte) ligacao.trocarAte = Date.now() + Math.max(0, (r.saindoEm === null ? 10000 : r.saindoEm) - 2500);
  }

  /** O Google aceitou: a conversa começou (ou voltou). */
  function entrar() {
    pronto = true;
    if (!ligacao.entrou) {
      ligacao.entrou = true;
      ligacao.desde = ligacao.movimento = Date.now();
      status(ligacao.semVoz ? 'Pode falar. Esta voz não existe neste modelo: fica a dele.' : 'Pode falar. A IA está ouvindo.', false, !ligacao.semVoz);
      vigia = setInterval(vigiar, 500);
      vigiar();
      manterATelaAcesa();
    } else status(ligacao.perdeuOFio ? 'A conexão voltou. A IA recebeu o que vocês já tinham dito.' : 'Pronto, a conversa continua.', false, !ligacao.perdeuOFio);
    ligacao.perdeuOFio = false;
    ligacao.voltouEm = Date.now();
    for (const pedaco of ligacao.guardado.splice(0)) mandar(pedaco);
    controles();
  }

  /** A cada meio segundo: o relógio, a troca de conexão que o Google pediu e o silêncio longo. */
  function vigiar() {
    if (!ligacao || !ligacao.entrou) return;
    const agora = Date.now();
    elTempo.textContent = AV.relogio(agora - ligacao.desde);
    if (pronto && agora - ligacao.voltouEm > 5000) ligacao.tentativas = 0; // firme de novo
    const calmo = !(saida && saida.tocando.size) && performance.now() - vozEm > 900;
    if (pronto && ligacao.trocarAte && (calmo || agora >= ligacao.trocarAte)) { retomar({ combinada: true }); return; }
    if (agora - ligacao.movimento > CALADO_MS) parar('Dez minutos sem ninguém falar: encerrei a conversa para o microfone não ficar aberto à toa.');
  }

  async function pedirOAcesso() {
    const res = await api('/api/aovivo/token', {});
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.erro || `HTTP ${res.status}`);
    return { ...d, em: Date.now() };
  }

  function conectar() {
    const url = AV.enderecoDoSocket(ligacao.acesso.token, ligacao.acesso.versao);
    if (!url) { parar('O Google mandou um acesso que não confere.', true); return; }
    let novo;
    try { novo = new WebSocket(url); } catch { parar('O navegador não conseguiu abrir a conexão ao vivo.', true); return; }
    novo.binaryType = 'arraybuffer';
    ws = novo;
    const retomada = ligacao.retomada;
    let fila = Promise.resolve(); // as mensagens em ordem, mesmo se uma chegar como Blob
    novo.onopen = () => {
      if (ws !== novo) return;
      try {
        mandar(AV.mensagemDeSetup({ modelo: ligacao.acesso.modelo, voz: ligacao.semVoz ? '' : ligacao.voz, retomar: retomada, simples: ligacao.simples, sistema: ligacao.perdeuOFio ? AV.sistemaComOQueFoiDito(oQueFoiDito()) : '' }));
      } catch (e) { parar(e.message, true); }
    };
    novo.onmessage = (ev) => {
      const ler = (t) => { if (ws === novo) lerResposta(t); };
      if (typeof ev.data === 'string') ler(ev.data);
      else if (ev.data instanceof ArrayBuffer) ler(new TextDecoder().decode(ev.data));
      else if (ev.data && typeof ev.data.text === 'function') fila = fila.then(() => ev.data.text()).then(ler, () => {});
    };
    novo.onclose = (ev) => { if (ws === novo) caiu(typeof ev.reason === 'string' ? ev.reason : ''); };
  }

  /** A conexão fechou sem a pessoa pedir. */
  function caiu(motivo) {
    ws = null;
    const antes = pronto;
    pronto = false;
    const recusou = antes ? '' : AV.oQueRecusou(motivo);
    if (recusou === 'voz' && ligacao.voz && !ligacao.semVoz) { ligacao.semVoz = true; retomar({ acessoNovo: true, combinada: true }); return; }
    if (recusou === 'extras' && !ligacao.simples) { ligacao.simples = true; ligacao.retomada = ''; retomar({ acessoNovo: true, combinada: true }); return; }
    // com a cota no fim ou o assunto bloqueado, outra conexão daria no mesmo; no começo, só uma queda sem motivo merece outra
    const vale = !AV.semVolta(motivo) && (ligacao.entrou ? ligacao.tentativas < ESPERAS_MS.length : !motivo && !ligacao.tentativas);
    if (vale) {
      if (!antes && ligacao.tentativas >= 2) ligacao.retomada = ''; // o ponto de retomada não serviu: conversa nova, com o que foi dito
      retomar({ acessoNovo: !antes });
      return;
    }
    const porque = AV.porQueFechou(motivo);
    parar(ligacao.entrou ? `A ligação caiu e não voltou${porque ? `: ${porque}` : ''}. Toque em Começar para conversar de novo.` : `O Gemini fechou a conexão${porque ? `: ${porque}` : ''}.`, true);
  }

  /** Outra conexão para a mesma conversa. `acessoNovo`: o de agora já foi gasto ou recusado; `combinada`: não foi uma queda (o
   *  Google pediu a troca, ou a página tirou o que ele recusou), então não espera nem conta como tentativa. */
  async function retomar({ acessoNovo = false, combinada = false } = {}) {
    const desta = ligacao;
    const velho = ws;
    ws = null;
    pronto = false;
    if (velho && velho.readyState <= 1) { try { velho.close(1000, 'troca'); } catch { /* já fechou */ } }
    desta.trocarAte = 0;
    if (desta.entrou && !desta.retomada) desta.perdeuOFio = true;
    const espera = combinada ? 0 : ESPERAS_MS[Math.min(desta.tentativas, ESPERAS_MS.length - 1)];
    if (!combinada) desta.tentativas++;
    if (desta.entrou) status('Um instante: a conexão está trocando, e a conversa continua.', false, true);
    controles();
    if (espera) await new Promise((ok) => { setTimeout(ok, espera); });
    if (ligacao !== desta) return;
    try {
      if (acessoNovo || !desta.retomada || Date.now() - desta.acesso.em > ACESSO_NOVO_MS) desta.acesso = await pedirOAcesso();
    } catch (e) {
      if (ligacao !== desta) return;
      if (desta.entrou && desta.tentativas < ESPERAS_MS.length) { retomar({ acessoNovo: true }); return; }
      parar(`A ligação caiu e não deu para voltar: ${e.message}`, true);
      return;
    }
    if (ligacao === desta) conectar();
  }

  let comFoco = false;
  async function comecar() {
    if (ligacao) return;
    $('link-chave').hidden = true;
    if (!elConfirmarFreeTier.checked) {
      status('Confirme primeiro que o projeto da chave está no Free Tier e sem faturamento vinculado.', true);
      elConfirmarFreeTier.setAttribute('aria-invalid', 'true');
      elConfirmarFreeTier.focus();
      return;
    }
    if (!AV || !window.WebSocket || !(window.AudioContext || window.webkitAudioContext) || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      status('Este navegador não tem o que a voz ao vivo precisa.', true);
      return;
    }
    comFoco = document.activeElement === elComecar;
    const desta = ligacao = { acesso: null, voz: elVoz.value, semVoz: false, simples: false, retomada: '', perdeuOFio: false, tentativas: 0, entrou: false, desde: 0, movimento: Date.now(), voltouEm: 0, trocarAte: 0, guardado: [] };
    abrirSaida(); // no próprio toque
    elFalas.replaceChildren();
    elTempo.textContent = AV.relogio(0);
    if (window.GeminiWebBase && window.GeminiWebBase.ocupar) soltarOCofre = window.GeminiWebBase.ocupar();
    controles();
    if (comFoco) elParar.focus(); // quem usa o teclado continua no botão que tomou o lugar do outro
    try {
      // sem a chave, nem pede o microfone: a página diz o que falta
      const e = await api('/api/aovivo/estado', {}).then((r) => r.json(), () => null);
      if (ligacao !== desta) return;
      if (e && e.chave === false) {
        parar(e.motivo || 'Falta a chave do Gemini: ela é grátis, e a voz ao vivo começa assim que você guardar.', true);
        $('link-chave').hidden = e.semLink === true;
        return;
      }
      status('Pedindo o microfone…');
      let m;
      try { m = await ligarMicrofone(); } catch (err) {
        const { titulo, texto } = G.mensagemDeErroDeVoz(G.codigoDoErroDeMicrofone(err));
        if (ligacao === desta) parar(`${titulo}. ${texto}`, true);
        return;
      }
      if (ligacao !== desta) { fecharMicrofone(m); return; } // encerrou enquanto o navegador perguntava
      microfone = m;
      status('Abrindo a conversa com o Gemini…', false, true);
      desta.acesso = await pedirOAcesso();
      if (ligacao !== desta) return;
      elModelo.textContent = `Modelo: ${desta.acesso.modelo} · elegível ao Free Tier; cobrança depende do nível real do projeto`;
    } catch (e) {
      if (ligacao === desta) parar(`Não deu para abrir: ${e.message}`, true);
      return;
    }
    conectar();
  }

  const FIM = 'Conversa encerrada.';
  /** Fim da ligação: fecha tudo o que ela abriu. `texto`: o que dizer (erro: em vermelho). */
  function parar(texto = FIM, erro = false) {
    const voltarOFoco = [...SO_DENTRO].some((el) => el.contains(document.activeElement)) || (comFoco && document.activeElement === document.body);
    comFoco = false;
    pronto = false;
    if (ligacao) durou = ligacao.entrou ? Date.now() - ligacao.desde : 0;
    ligacao = null;
    clearInterval(vigia);
    const s = ws;
    ws = null;
    if (s && s.readyState <= 1) { try { s.close(1000, 'fim'); } catch { /* já fechou */ } }
    pararVideo();
    fecharMicrofone(microfone);
    microfone = null;
    mudo = false;
    calar();
    if (saida) { saida.ctx.close().catch(() => {}); saida = null; }
    if (trava) { trava.release().catch(() => {}); trava = null; }
    if (soltarOCofre) { soltarOCofre(); soltarOCofre = null; }
    falaVoce = null;
    falaIA = null;
    if (texto) status(texto, erro, texto === FIM);
    latenciaInicioDesdeAudio = 0;
    latenciaMedida = null;
    vozEm = 0;
    elLatencia.textContent = '';
    elModelo.textContent = '';
    mostrarNivel(nivel = 0);
    elConfirmarFreeTier.checked = false; // cada nova sessão exige confirmar novamente o nível do projeto
    controles();
    // o que foi dito fica no alto; o foco volta para o botão sem descer a página
    if (voltarOFoco) elComecar.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  async function manterATelaAcesa() {
    if (!ligacao || trava || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      const t = await navigator.wakeLock.request('screen');
      if (!ligacao) { t.release().catch(() => {}); return; }
      trava = t;
      t.addEventListener('release', () => { if (trava === t) trava = null; });
    } catch { /* sem permissão ou sem suporte: a tela pode apagar */ }
  }

  // ---------------------------------------------------------------------------
  // Gravar a câmera ou a tela, com as duas vozes
  // ---------------------------------------------------------------------------
  function salvarGravacao(blob) {
    if (!blob || !blob.size) { status('A gravação ficou vazia.', true); return; }
    G.baixarArquivo(blob, `gemini-code-live-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`);
    status(window.GeminiApp
      ? 'Gravação enviada ao app para salvar na pasta Downloads.'
      : 'Gravação baixada pelo navegador.');
  }
  /** A sua voz e a dela na mesma faixa; se o navegador não conseguir juntar, vai só a do microfone. */
  function juntarAsVozes() {
    const daPessoa = microfone ? microfone.stream.getAudioTracks() : [];
    try {
      const destino = saida.ctx.createMediaStreamDestination();
      const doMicrofone = saida.ctx.createMediaStreamSource(microfone.stream);
      const volume = saida.volume;
      doMicrofone.connect(destino);
      volume.connect(destino);
      return { faixas: destino.stream.getAudioTracks(), soltar() { try { doMicrofone.disconnect(); volume.disconnect(destino); } catch { /* já fechou */ } } };
    } catch { return { faixas: daPessoa, soltar() {} }; }
  }
  function pararGravacao() {
    if (!gravador) return;
    const atual = gravador;
    gravador = null;
    if (atual.state !== 'inactive') atual.stop();
    if (somGravado) { somGravado.soltar(); somGravado = null; }
    elIndicadorGravacao.hidden = true;
    controles();
  }
  function alternarGravacao() {
    if (gravando()) { pararGravacao(); return; }
    if (!video || typeof window.MediaRecorder !== 'function') return;
    try {
      const tipo = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => window.MediaRecorder.isTypeSupported(t)) || '';
      // Usa o microfone já autorizado nesta conversa; a gravação só começa após o toque explícito.
      somGravado = juntarAsVozes();
      const fluxoGravacao = new window.MediaStream([...video.stream.getVideoTracks(), ...somGravado.faixas]);
      const r = new window.MediaRecorder(fluxoGravacao, tipo ? { mimeType: tipo } : undefined);
      const partes = [];
      r.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
      r.onerror = () => { elIndicadorGravacao.hidden = true; status('Falha ao gravar o vídeo.', true); };
      r.onstop = () => salvarGravacao(new Blob(partes, { type: r.mimeType || 'video/webm' }));
      r.start(1000);
      gravador = r;
      elIndicadorGravacao.hidden = false;
      status('Gravando com as duas vozes. Toque para salvar.');
      controles();
    } catch {
      if (somGravado) { somGravado.soltar(); somGravado = null; }
      status('Este navegador não conseguiu iniciar a gravação.', true);
    }
  }

  // ---------------------------------------------------------------------------
  // A câmera e a tela
  // ---------------------------------------------------------------------------
  function pararVideo() {
    pararGravacao();
    if (!video && !virando) return;
    soltarVideo();
    virando = null; // a outra câmera, se ainda abrir, fecha na hora (virarCamera confere)
    elPrevia.srcObject = null;
    elPrevia.hidden = true;
    elPrevia.classList.remove('espelho');
    controles();
  }
  /** Para de mandar os quadros e solta a câmera ou a tela; a última imagem fica na cena. */
  function soltarVideo() {
    if (!video) return;
    clearInterval(video.relogio);
    fecharOficina(video);
    elPrevia.pause();
    for (const t of video.stream.getTracks()) t.stop();
    video = null;
  }
  const abrirCamera = (qual) => navigator.mediaDevices.getUserMedia({ video: { ...qual, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  /** A câmera em que a pessoa deixou da última vez; a primeira vez, a de trás (é o que ela quer mostrar). */
  function cameraDeSempre() {
    let x = '';
    try { x = localStorage.getItem(ONDE_A_CAMERA) || ''; } catch { /* o navegador não guarda */ }
    return x === 'user' ? { facingMode: 'user' } : /^[\w+/=-]{16,200}$/.test(x) ? { deviceId: { ideal: x } } : { facingMode: 'environment' };
  }

  async function ligarVideo(tipo) {
    if (!ligacao || abrindoVideo === ligacao) return;
    if ((video && video.tipo === tipo) || (virando && tipo === 'camera')) { pararVideo(); return; }
    const desta = abrindoVideo = ligacao;
    pararVideo();
    if (tipo === 'camera') status('Abrindo a câmera…');
    let stream;
    try {
      stream = tipo === 'tela' ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }) : await abrirCamera(cameraDeSempre());
    } catch {
      if (ligacao === desta) status(tipo === 'tela' ? 'A tela não foi compartilhada.' : 'Não deu para usar a câmera.', true);
      return;
    } finally { if (abrindoVideo === desta) abrindoVideo = null; }
    if (ligacao !== desta) { for (const t of stream.getTracks()) t.stop(); return; }
    mostrarVideo(stream, tipo);
    status(tipo === 'tela' ? 'A IA está vendo a sua tela (um quadro por segundo).' : 'A IA está vendo a câmera (um quadro por segundo).');
    if (tipo === 'camera') { podeVirar = await G.daParaVirar(stream); controles(); }
  }
  /** A outra câmera: a da frente ou a de trás (celular), ou a próxima (computador); `lado`: a que a pessoa disse. */
  async function virarCamera(lado = '') {
    if (!video || video.tipo !== 'camera' || virando) return;
    if (gravando()) { status('Pare de gravar para virar a câmera.', true); return; } // o vídeo gravado pararia no meio
    if (!podeVirar) { status('Só achei uma câmera neste aparelho.', true); return; }
    const { stream } = video;
    if (lado && lado === G.ajustesDaCamera(stream).facingMode) { status(`A IA já está vendo a câmera ${lado === 'user' ? 'da frente' : 'de trás'}.`); return; }
    const esta = virando = {};
    const comFocoNela = document.activeElement === elVirar;
    soltarVideo();
    controles();
    status('Virando a câmera…');
    const outra = await G.virarCamera({ stream, abrir: abrirCamera, lado });
    if (virando !== esta) { if (outra.stream) for (const t of outra.stream.getTracks()) t.stop(); return; } // desligou no meio
    if (!outra.stream) { pararVideo(); status('Não deu para usar a câmera.', true); return; }
    virando = null;
    mostrarVideo(outra.stream, 'camera');
    const agora = G.ajustesDaCamera(outra.stream);
    if (outra.virou) try { localStorage.setItem(ONDE_A_CAMERA, ['user', 'environment'].includes(agora.facingMode) ? agora.facingMode : agora.deviceId || ''); } catch { /* o navegador não guarda */ }
    if (!outra.virou) status('Não achei outra câmera que abrisse: continua a mesma.', true);
    else status(agora.facingMode === 'user' ? 'Agora a IA vê a câmera da frente.' : agora.facingMode === 'environment' ? 'Agora a IA vê a câmera de trás.' : 'Agora a IA vê a outra câmera.');
    if (comFocoNela) elVirar.focus();
  }
  /** "Vira a câmera", dito em voz alta: vale uma vez por fala, com a câmera já ligada (ninguém a liga pela voz). */
  function ouvirPedido(bolha) {
    clearTimeout(esperaDoPedido);
    if (!bolha || bolha.dataset.virou || !video || video.tipo !== 'camera') return;
    esperaDoPedido = setTimeout(() => {
      const lado = AV.pedidoDeVirar(bolha.textContent);
      if (lado === null) return;
      bolha.dataset.virou = 'sim';
      virarCamera(lado);
    }, 500);
  }

  // v0.116.0: o JPEG de cada quadro é feito fora da página (aovivo-quadro.js): sai na hora, e o som não espera por ele
  const JEITOS = [(v) => new window.VideoFrame(v, { timestamp: 0 }), (v) => window.createImageBitmap(v)]; // o primeiro quase não ocupa a página
  let jeito = 0; // o que funciona neste navegador; se nenhum, o quadro é feito aqui mesmo
  /** Um quadro da prévia para o trabalhador -> o JPEG em base64, ou '' (não deu). */
  async function foraDaPagina(captura, l, a) {
    try {
      const quem = captura.oficina || (captura.oficina = new Worker('/aovivo-quadro.js'));
      const imagem = await JEITOS[jeito](elPrevia);
      if (video !== captura) { imagem.close(); return ''; }
      return await new Promise((ok) => {
        const prazo = setTimeout(() => ok(''), PRAZO_DO_QUADRO_MS);
        const fim = (r) => { clearTimeout(prazo); ok(typeof r === 'string' ? r : ''); };
        quem.onmessage = (e) => fim(e.data);
        quem.onerror = () => fim('');
        quem.postMessage({ imagem, l, a, qualidade: 0.7 }, [imagem]);
      });
    } catch { return ''; }
  }
  function fecharOficina(captura) { if (captura.oficina) captura.oficina.terminate(); captura.oficina = null; }
  /** O que está na prévia, do lado certo (nunca espelhado), em JPEG base64. '' ou erro: este quadro fica de fora. */
  async function jpegDaPrevia(captura) {
    const escala = Math.min(1, LADO_QUADRO / Math.max(elPrevia.videoWidth, elPrevia.videoHeight));
    const l = Math.max(1, Math.round(elPrevia.videoWidth * escala));
    const a = Math.max(1, Math.round(elPrevia.videoHeight * escala));
    while (jeito < JEITOS.length) {
      const b64 = await foraDaPagina(captura, l, a);
      if (b64 || video !== captura) return b64;
      fecharOficina(captura);
      jeito += 1;
    }
    const tela = document.createElement('canvas');
    tela.width = l;
    tela.height = a;
    tela.getContext('2d', { alpha: false }).drawImage(elPrevia, 0, 0, l, a);
    const blob = await new Promise((ok) => { tela.toBlob(ok, 'image/jpeg', 0.7); });
    return await new Promise((ok, falhou) => {
      const leitor = new FileReader();
      leitor.onload = () => ok(String(leitor.result).split(',')[1] || '');
      leitor.onerror = falhou;
      leitor.readAsDataURL(blob);
    });
  }

  function mostrarVideo(stream, tipo) {
    elPrevia.srcObject = stream;
    elPrevia.hidden = false;
    elPrevia.classList.toggle('espelho', tipo === 'camera' && G.ajustesDaCamera(stream).facingMode === 'user'); // a da frente, como num espelho (a IA recebe do lado certo)
    elPrevia.play().catch(() => {});
    const captura = { stream, tipo, relogio: 0, oficina: null, quadroPendente: false };
    captura.relogio = setInterval(async () => {
      if (!pronto || !elPrevia.videoWidth || elPrevia.readyState < 2 || captura.quadroPendente || !stream.active) return;
      captura.quadroPendente = true;
      const b64 = await jpegDaPrevia(captura).catch(() => '');
      captura.quadroPendente = false;
      if (video !== captura || !pronto) return;
      try { mandar(AV.mensagemDeQuadro(b64)); } catch { /* não saiu, ou é grande demais: pula */ }
    }, QUADRO_MS);
    video = captura;
    for (const t of stream.getVideoTracks()) t.addEventListener('ended', () => { if (video === captura) pararVideo(); });
    controles();
  }

  // ---------------------------------------------------------------------------
  // Os botões
  // ---------------------------------------------------------------------------
  for (const [grupo, nomes] of [['Femininas', AV.VOZES.femininas], ['Masculinas', AV.VOZES.masculinas]]) {
    const g = document.createElement('optgroup');
    g.label = grupo;
    for (const n of nomes) g.append(new window.Option(n, n));
    elVoz.append(g);
  }
  try { elVoz.value = localStorage.getItem(ONDE_A_VOZ) || ''; } catch { /* o navegador não guarda: fica a automática */ }
  if (elVoz.selectedIndex < 0) elVoz.value = '';
  elVoz.addEventListener('change', () => { try { localStorage.setItem(ONDE_A_VOZ, elVoz.value); } catch { /* idem */ } });
  $('link-chave').href = G.modo === 'web' ? '/web#chave' : G.enderecoCom('/chaves', TOKEN);

  elComecar.addEventListener('click', comecar);
  elConfirmarFreeTier.addEventListener('change', () => {
    if (!elConfirmarFreeTier.hasAttribute('aria-invalid')) return;
    elConfirmarFreeTier.removeAttribute('aria-invalid');
    status('Toque em Começar. O navegador vai pedir o microfone.');
  });
  elParar.addEventListener('click', () => parar());
  elMic.addEventListener('click', silenciar);
  elGravar.addEventListener('click', alternarGravacao);
  elCamera.addEventListener('click', () => ligarVideo('camera'));
  elTela.addEventListener('click', () => ligarVideo('tela'));
  elVirar.addEventListener('click', () => virarCamera());
  // dois toques seguidos na imagem também viram, como nos apps de câmera
  let toqueEm = 0;
  elPrevia.addEventListener('pointerup', (e) => {
    if (!e.isPrimary || !video || video.tipo !== 'camera' || !podeVirar) return;
    const segundo = e.timeStamp - toqueEm < 350;
    toqueEm = segundo ? 0 : e.timeStamp;
    if (segundo) virarCamera();
  });
  elForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const t = elTexto.value.trim();
    if (!t || !pronto) return;
    try { mandar(AV.mensagemDeTexto(t)); } catch { return; }
    ligacao.movimento = Date.now();
    falaVoce = null;
    escrever('voce', t);
    falaVoce = null;
    elTexto.value = '';
  });
  $('btn-copiar').addEventListener('click', () => G.copiarTexto(porEscrito(), $('btn-copiar')));
  $('btn-levar').addEventListener('click', () => G.levarParaOChat(porEscrito(), 'voz', TOKEN));
  // o "i" fecha com um toque fora dele ou com Esc
  document.addEventListener('pointerdown', (ev) => { if (elSobre.open && !elSobre.contains(ev.target)) elSobre.open = false; });
  elSobre.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && elSobre.open) { elSobre.open = false; elSobre.querySelector('summary').focus(); } });
  document.addEventListener('visibilitychange', manterATelaAcesa); // o sistema solta a trava quando a página some
  window.addEventListener('pagehide', () => parar(''));
  controles();
})();
