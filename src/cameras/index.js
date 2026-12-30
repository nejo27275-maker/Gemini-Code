'use strict';

// O sistema de câmeras IP (v0.103.0): o cadastro guardado (só endereço, caminho e os NOMES dos segredos do cofre), o
// relé autenticado (rtspAuth.js) quando a câmera pede senha, a captura pelo FFmpeg com reconexão e o vigia, a detecção
// de movimento local, a análise pela IA multimodal (por intervalo ou só quando há movimento), as zonas, as linhas, os
// eventos com retenção, os alertas configuráveis e o estado de cada câmera para o painel e para o agente.
//
// Privacidade: nada começa sozinho (iniciar exige consentimento explícito a cada execução; o cadastro guardado começa
// sempre parado), nada é gravado em disco além dos eventos (tipo, quantidade, hora e a frase curta da IA), o último
// quadro só fica na memória enquanto a câmera está ligada e some ao parar, e a senha nunca sai do cofre a não ser para o
// relé, na memória deste processo.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { trocarArquivo } = require('../trocarArquivo');
const { encerrarFilho } = require('../arvoreDeProcessos');
const { RegistroEventos, contarEmZonas, validarFonteRTSP } = require('./runtime');
const { abrirFluxoRTSP } = require('./rtsp');
const { criarRelayRTSP } = require('./rtspAuth');
const { ContadorCruzamento } = require('./linhas');
const { consultarPerfisONVIF, descobrirONVIF, enderecoLocal } = require('./onvif');
const { DetectorMovimento } = require('./movimento');

const TIPO_EVENTO = { pessoa: 'pessoa', veiculo: 'veiculo', carro: 'veiculo', moto: 'veiculo', bicicleta: 'veiculo', onibus: 'veiculo', caminhao: 'veiculo', animal: 'animal', objeto: 'objeto', outro: 'objeto' };
const MODOS = Object.freeze(['intervalo', 'movimento', 'so-movimento', 'desligada']);
const MODELOS = Object.freeze(['auto', 'local', 'nuvem']);
const CATEGORIAS_ALERTA = Object.freeze(['movimento', 'pessoa', 'veiculo', 'animal', 'objeto', 'cruzamento', 'zona', 'falha']);
const ID_OK = /^[a-zA-Z0-9_-]{1,64}$/;
const NOME_SEGREDO = /^[A-Z][A-Z0-9_]{1,63}$/;
const MAX_CAMERAS = 32;
const ESPERAS_RECONEXAO = Object.freeze([30000, 60000, 120000, 300000]);
const ATIVOS = new Set(['iniciando', 'ativa', 'reconectando', 'desconectada']);
// eslint-disable-next-line no-control-regex -- tirar controles e invisíveis do texto vindo de fora é o objetivo
const CONTROLES = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]/g;
const limpar = (t, max) => (typeof t === 'string' || typeof t === 'number' ? String(t) : '').replace(CONTROLES, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v, min, max, padrao) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; return Number.isInteger(n) ? Math.max(min, Math.min(max, n)) : padrao; };

const ANALISE_LEGADA = Object.freeze({ modo: 'intervalo', intervaloSeg: 0, sensibilidade: 5, modelo: 'auto', fps: null });
const ANALISE_PAINEL = Object.freeze({ modo: 'movimento', intervaloSeg: 10, sensibilidade: 5, modelo: 'auto', fps: 1 });
const ALERTAS_PADRAO = Object.freeze({ categorias: ['pessoa', 'veiculo', 'animal', 'objeto', 'cruzamento', 'zona', 'movimento', 'falha'], minimo: 1, intervaloSeg: 30, notificar: true });

function normalizarAnalise(a, padrao = ANALISE_LEGADA) {
  const o = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  const modo = typeof o.modo === 'string' && MODOS.includes(o.modo) ? o.modo : padrao.modo;
  const modelo = typeof o.modelo === 'string' && MODELOS.includes(o.modelo) ? o.modelo : padrao.modelo;
  const fpsBruto = typeof o.fps === 'string' && o.fps.trim() ? Number(o.fps) : o.fps;
  const fps = Number.isFinite(fpsBruto) ? Math.max(0.2, Math.min(5, fpsBruto)) : padrao.fps;
  return { modo, intervaloSeg: inteiro(o.intervaloSeg, 0, 3600, padrao.intervaloSeg), sensibilidade: inteiro(o.sensibilidade, 1, 10, padrao.sensibilidade), modelo, fps };
}
function normalizarAlertas(a, padrao = ALERTAS_PADRAO) {
  const o = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  const categorias = Array.isArray(o.categorias)
    ? [...new Set(o.categorias.filter((c) => typeof c === 'string' && CATEGORIAS_ALERTA.includes(c)))]
    : padrao.categorias.slice();
  return { categorias, minimo: inteiro(o.minimo, 1, 100, padrao.minimo), intervaloSeg: inteiro(o.intervaloSeg, 5, 3600, padrao.intervaloSeg), notificar: typeof o.notificar === 'boolean' ? o.notificar : padrao.notificar };
}
function normalizarZonas(zonas) {
  if (zonas === undefined) return [];
  if (!Array.isArray(zonas) || zonas.length > 32) throw new Error('Informe até 32 zonas.');
  return zonas.filter((z) => z && typeof z.id === 'string' && /^[\w-]{1,32}$/.test(z.id) && Array.isArray(z.poligono) && z.poligono.length >= 3 && z.poligono.length <= 32)
    .map((z) => ({ id: z.id, poligono: z.poligono.map((p) => ({ x: Number(p && p.x), y: Number(p && p.y) })) }))
    .filter((z) => z.poligono.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1000 && p.y >= 0 && p.y <= 1000));
}
function normalizarLinhas(linhas) {
  if (linhas === undefined) return [];
  if (!Array.isArray(linhas) || linhas.length > 32) throw new Error('Informe até 32 linhas.');
  return new ContadorCruzamento(linhas).linhas;
}

/** A fonte validada (IP privado, sem credenciais na URL) a partir do cadastro. */
function fonteDe(cfg) {
  return validarFonteRTSP(`${cfg.protocolo || 'rtsp:'}//${cfg.host}:${cfg.porta}${cfg.caminho}`);
}

/**
 * Confere e monta o cadastro de uma câmera. Aceita `url` (rtsp://IP:porta/caminho, sem usuário e senha) ou `host`,
 * `porta`, `caminho` e `protocolo`. Credenciais só pelos NOMES dos segredos do cofre (`usuarioSecret`, `senhaSecret`).
 */
function configDe(dados, anterior = null, { padraoAnalise = ANALISE_LEGADA } = {}) {
  const d = dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
  const id = anterior ? anterior.id : d.id;
  if (typeof id !== 'string' || !ID_OK.test(id)) throw new Error('ID de câmera inválido: use letras, números, "-" e "_" (até 64).');
  let fonte;
  if (d.url !== undefined) fonte = validarFonteRTSP(d.url);
  else if (d.host !== undefined || !anterior) {
    const host = limpar(d.host, 64);
    const porta = d.porta === undefined || d.porta === '' ? 554 : Number(d.porta);
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('Porta RTSP inválida (1 a 65535).');
    let caminho = limpar(d.caminho, 512) || '/';
    if (!caminho.startsWith('/')) caminho = `/${caminho}`;
    const protocolo = d.protocolo === 'rtsps:' || d.protocolo === 'rtsps' ? 'rtsps:' : 'rtsp:';
    if (/[@\s]/.test(host)) throw new Error('Informe só o IP da câmera, sem usuário ou senha.');
    fonte = validarFonteRTSP(`${protocolo}//${host}:${porta}${caminho}`);
  } else fonte = fonteDe(anterior);
  const usuarioSecret = d.usuarioSecret !== undefined ? d.usuarioSecret : anterior ? anterior.usuarioSecret : undefined;
  const senhaSecret = d.senhaSecret !== undefined ? d.senhaSecret : anterior ? anterior.senhaSecret : undefined;
  const comSegredos = Boolean(usuarioSecret) || Boolean(senhaSecret);
  if (comSegredos && !(typeof usuarioSecret === 'string' && NOME_SEGREDO.test(usuarioSecret) && typeof senhaSecret === 'string' && NOME_SEGREDO.test(senhaSecret))) {
    throw new Error('Informe os nomes dos dois segredos do cofre (usuário e senha), em MAIÚSCULAS, como CAMERA_PORTAO_SENHA.');
  }
  let onvifEndpoint = d.onvifEndpoint !== undefined ? d.onvifEndpoint : anterior ? anterior.onvifEndpoint : undefined;
  if (onvifEndpoint) {
    onvifEndpoint = enderecoLocal(onvifEndpoint);
    if (!onvifEndpoint) throw new Error('Endpoint ONVIF precisa ser HTTP(S) em IPv4 privado.');
  }
  return {
    id,
    nome: limpar(d.nome !== undefined ? d.nome : anterior ? anterior.nome : id, 60) || id,
    protocolo: fonte.protocolo, host: fonte.host, porta: fonte.porta, caminho: fonte.caminho,
    ...(comSegredos ? { usuarioSecret, senhaSecret } : {}),
    ...(onvifEndpoint ? { onvifEndpoint } : {}),
    zonas: d.zonas !== undefined ? normalizarZonas(d.zonas) : anterior ? anterior.zonas : [],
    linhas: d.linhas !== undefined ? normalizarLinhas(d.linhas) : anterior ? anterior.linhas : [],
    analise: normalizarAnalise(d.analise, anterior ? anterior.analise : padraoAnalise),
    alertas: normalizarAlertas(d.alertas, anterior ? anterior.alertas : ALERTAS_PADRAO),
    criado: anterior ? anterior.criado : new Date().toISOString(),
  };
}

/** Uma mensagem curta e fixa para a falha da IA (o texto do provedor pode trazer endereço ou detalhe interno). */
function classificarErroIA(e) {
  const m = String(e && (e.message || e) || '');
  if (/visão offline ainda não configurada/i.test(m)) return 'a visão offline não está configurada (falta o projetor llamaCppMmprojPath)';
  if (/tempo limite|timeout|timed out/i.test(m)) return 'o modelo demorou demais para responder';
  if (/\b429\b|quota|cota|RESOURCE_EXHAUSTED|rate.?limit/i.test(m)) return 'a cota da API do modelo acabou por agora';
  if (/api.?key|chave d[ao] (api|gemini)|PERMISSION_DENIED|unauthori[sz]ed|\b401\b|\b403\b/i.test(m)) return 'falta ou não vale a chave da API do modelo';
  if (/image|imagem|vision|multimodal|mmproj|inline_?data|not support/i.test(m)) return 'o modelo configurado não aceita imagens';
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|network|socket|offline/i.test(m)) return 'o modelo não está acessível (sem internet ou o servidor local desligado)';
  if (/JSON|deteccoes/i.test(m)) return 'o modelo não respondeu no formato de detecção';
  return 'a análise pela IA falhou';
}

async function detectarComGemini(frame, { cameraId, detector, cwd, signal, modo = 'auto' } = {}) {
  if (signal?.aborted) throw signal.reason || new Error('Análise da câmera cancelada.');
  if (typeof detector === 'function') return detector({ cameraId, frame, signal, modo });
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-rtsp-ai-'));
  const arquivo = path.join(pasta, 'quadro.jpg');
  try {
    fs.writeFileSync(arquivo, frame, { mode: 0o600, flag: 'wx' });
    if (signal?.aborted) throw signal.reason || new Error('Análise da câmera cancelada.');
    return await require('../imagem').detectar(arquivo, { cwd, signal, modo });
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

function lerRegistro(arquivo) {
  try {
    const v = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return Array.isArray(v && v.cameras) ? v.cameras : [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw new Error('O cadastro de câmeras está danificado; nada foi alterado nele.', { cause: e });
  }
}
function gravarRegistro(arquivo, cameras) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true, mode: 0o700 });
  const tmp = `${arquivo}.tmp-${crypto.randomBytes(6).toString('hex')}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ versao: 1, cameras }, null, 2), { mode: 0o600, flag: 'wx' });
    trocarArquivo(tmp, arquivo);
  } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch { /* nada */ } throw e; }
}

/**
 * Um segredo do cofre só vai para uma câmera se for dela: restrito ao IP dela (o painel guarda assim) ou, sem
 * restrição, com nome de câmera (CAMERA_... ou CAM_...). Assim um cadastro (feito pela IA, por exemplo) não manda a
 * chave de uma API para um aparelho qualquer da rede, onde uma "câmera" que pede Basic a leria.
 */
function conferirSegredos(cofre, nomes, host) {
  for (const nome of nomes) {
    const hosts = cofre && typeof cofre.hostsDe === 'function' ? cofre.hostsDe(nome) : null;
    if (Array.isArray(hosts) && hosts.length) {
      if (!hosts.includes(host)) throw new Error(`O segredo ${nome} do cofre está restrito a outros endereços e não vale para ${host}.`);
    } else if (!/^CAM(ERA)?_[A-Z0-9_]+$/.test(nome)) {
      throw new Error(`O segredo ${nome} não é de câmera: use um nome que comece com CAMERA_ ou restrinja o segredo ao IP ${host} (gemini-code segredos guardar ${nome} --hosts ${host}).`);
    }
  }
}

/** Erro do cofre em texto para a pessoa (sem valor nenhum). */
function erroDoCofre(e, nomes) {
  if (e && e.codigo === 'TRANCADO') return new Error('O cofre de segredos está trancado: abra-o com a sua chave de segurança antes de ligar esta câmera.');
  if (e && e.codigo === 'FALTA') return new Error(`O cofre não tem ${nomes.filter((n) => (e.faltam || []).includes(n)).join(' e ') || 'os segredos desta câmera'}. Guarde com: gemini-code segredos guardar NOME`);
  return new Error('Não consegui ler as credenciais da câmera no cofre.');
}

/**
 * O serviço de câmeras. `arquivoRegistro` (opcional) guarda o cadastro entre execuções; sem ele, o cadastro vive só
 * na memória (o comportamento antigo). `cofre` lê as credenciais; `conectarFn` troca a conexão do relé (testes).
 */
function criarSistemaCameras({
  arquivoHistorico, arquivoRegistro, retencaoDias = 7, maxStreams = 2, aoQuadro, aoAlerta = () => {},
  detector, ffmpeg = 'ffmpeg', spawnFn, fps = 0.2, timeoutAnaliseMs = 45000, cofre, conectarFn,
  esperasReconexao = ESPERAS_RECONEXAO, maxTentativas = 5, backoffInicialMs = 1000, semDadosMs,
} = {}) {
  if (!arquivoHistorico) throw new Error('Informe o caminho privado do histórico.');
  if (!Number.isInteger(timeoutAnaliseMs) || timeoutAnaliseMs < 1000 || timeoutAnaliseMs > 120000) throw new Error('Timeout de análise deve ficar entre 1000 e 120000 ms.');
  if (!Number.isInteger(maxStreams) || maxStreams < 1 || maxStreams > 8) throw new Error('Máximo de fluxos deve ficar entre 1 e 8.');
  const eventos = new RegistroEventos({ arquivo: arquivoHistorico, retencaoDias });
  const cameras = new Map();
  const obterCofre = () => cofre || require('../cofre').padrao();

  function novoRuntime(cfg) {
    return {
      cfg, estado: 'parada', ultimaFalha: null, consentida: false, fluxo: null, relay: null, controlador: null,
      quadro: null, quadroEm: 0, analisando: false, analisarProximo: false, ultimaAnaliseEm: 0, ultimaAnalise: null,
      detector: new DetectorMovimento({ sensibilidade: cfg.analise.sensibilidade }), ultimoMovimentoEm: 0,
      contador: new ContadorCruzamento(cfg.linhas), ultimoAlerta: new Map(), timerReconexao: null,
      tentativasLongas: 0, proximaTentativaEm: null, reconexoes: 0,
    };
  }
  if (arquivoRegistro) {
    for (const bruto of lerRegistro(arquivoRegistro).slice(0, MAX_CAMERAS)) {
      try { const cfg = configDe(bruto, null, { padraoAnalise: ANALISE_PAINEL }); cameras.set(cfg.id, novoRuntime(cfg)); } catch { /* um item ruim não derruba os outros */ }
    }
  }
  const persistir = () => { if (arquivoRegistro) gravarRegistro(arquivoRegistro, [...cameras.values()].map((r) => r.cfg)); };

  function credencialDe(cfg) {
    if (!cfg.usuarioSecret) return null;
    const nomes = [cfg.usuarioSecret, cfg.senhaSecret];
    const c = obterCofre();
    conferirSegredos(c, nomes, cfg.host);
    let valores;
    try { valores = c.usar(nomes); } catch (e) { throw erroDoCofre(e, nomes); }
    return { usuario: valores[cfg.usuarioSecret], senha: valores[cfg.senhaSecret] };
  }

  function registrar(r, dados, { categoria, quantidade = 1, extra = {}, cooldownMs } = {}) {
    const chave = `${dados.tipo}:${dados.zonaId || dados.linhaId || ''}:${dados.categoria || ''}`;
    const agora = Date.now();
    const espera = cooldownMs !== undefined ? cooldownMs : r.cfg.alertas.intervaloSeg * 1000;
    if (espera && agora - (r.ultimoAlerta.get(chave) || 0) < espera) return null;
    r.ultimoAlerta.set(chave, agora);
    const evento = eventos.adicionar({ cameraId: r.cfg.id, ...dados, quantidade });
    const a = r.cfg.alertas;
    if (a.notificar && a.categorias.includes(categoria) && quantidade >= (categoria === 'falha' ? 1 : a.minimo)) {
      try { const p = aoAlerta({ ...evento, nome: r.cfg.nome, ...extra }); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* alerta externo não interrompe captura */ }
    }
    return evento;
  }

  async function analisar(r, frame, controlador) {
    const cfg = r.cfg;
    r.analisando = true;
    r.ultimaAnaliseEm = Date.now();
    const analiseController = new AbortController();
    const cancelar = () => analiseController.abort(controlador.signal.reason || new Error('Captura interrompida.'));
    controlador.signal.addEventListener('abort', cancelar, { once: true });
    // sem unref: enquanto a análise espera, o prazo dela é o que mantém o processo de pé
    const timerAnalise = setTimeout(() => analiseController.abort(new Error('Tempo limite da análise da câmera excedido.')), timeoutAnaliseMs);
    let analise;
    try {
      analise = await detectarComGemini(frame, { cameraId: cfg.id, detector, signal: analiseController.signal, modo: cfg.analise.modelo });
    } catch (e) {
      if (controlador.signal.aborted) return;
      const erro = classificarErroIA(analiseController.signal.aborted ? analiseController.signal.reason : e);
      r.ultimaAnalise = { em: Date.now(), ok: false, erro };
      registrar(r, { tipo: 'falha', descricao: `IA: ${erro}` }, { categoria: 'falha', cooldownMs: 10 * 60 * 1000 });
      return;
    } finally {
      clearTimeout(timerAnalise);
      controlador.signal.removeEventListener('abort', cancelar);
      r.analisando = false;
    }
    if (controlador.signal.aborted || analiseController.signal.aborted) return;
    if (!analise || !Array.isArray(analise.deteccoes)) {
      r.ultimaAnalise = { em: Date.now(), ok: false, erro: 'o modelo não respondeu no formato de detecção' };
      return;
    }
    const resumo = limpar(analise.resumo, 200);
    r.ultimaAnalise = { em: Date.now(), ok: true, resumo, contagens: analise.contagens || {}, ...(analise.modelo ? { modelo: limpar(analise.modelo, 80) } : {}) };
    for (const [zonaId, quantidade] of Object.entries(contarEmZonas(analise.deteccoes, cfg.zonas || []))) {
      if (quantidade) registrar(r, { tipo: 'zona', zonaId, descricao: resumo }, { categoria: 'zona', quantidade, extra: { zonaId } });
    }
    for (const c of r.contador.atualizar(analise.deteccoes)) {
      registrar(r, { tipo: 'cruzamento', linhaId: c.linhaId, categoria: c.categoria }, { categoria: 'cruzamento', cooldownMs: 0, extra: { direcao: c.direcao } });
    }
    const porTipo = {};
    for (const [categoria, quantidade] of Object.entries(analise.contagens || {})) {
      const tipo = Object.prototype.hasOwnProperty.call(TIPO_EVENTO, categoria) ? TIPO_EVENTO[categoria] : null;
      if (tipo && Number.isInteger(quantidade) && quantidade > 0) porTipo[tipo] = (porTipo[tipo] || 0) + quantidade;
    }
    for (const [tipo, quantidade] of Object.entries(porTipo)) registrar(r, { tipo, descricao: resumo }, { categoria: tipo, quantidade });
    if (typeof aoQuadro === 'function') await aoQuadro({ cameraId: cfg.id, analise });
  }

  async function aoQuadroDaCamera(r, frame, controlador) {
    if (controlador.signal.aborted) return;
    r.quadro = frame;
    r.quadroEm = Date.now();
    if (r.estado === 'reconectando' || r.estado === 'desconectada' || r.estado === 'iniciando') {
      if (r.tentativasLongas || r.estado !== 'iniciando') registrar(r, { tipo: 'reconexao' }, { categoria: 'reconexao', cooldownMs: 0 });
      r.estado = 'ativa';
      r.ultimaFalha = null;
      r.tentativasLongas = 0;
      r.proximaTentativaEm = null;
    }
    const a = r.cfg.analise;
    if (a.modo === 'intervalo') {
      if (Date.now() - r.ultimaAnaliseEm >= a.intervaloSeg * 1000) await analisar(r, frame, controlador);
    } else if (a.modo === 'movimento' && r.analisarProximo && !r.analisando) {
      r.analisarProximo = false;
      analisar(r, frame, controlador).catch(() => {});
    }
  }

  function aoAmostraDaCamera(r, amostra) {
    const a = r.cfg.analise;
    r.detector.ajustar(a.sensibilidade);
    if (!r.detector.detectar(amostra)) return;
    r.ultimoMovimentoEm = Date.now();
    registrar(r, { tipo: 'movimento' }, { categoria: 'movimento' });
    if (a.modo === 'movimento' && !r.analisando && Date.now() - r.ultimaAnaliseEm >= Math.max(5, a.intervaloSeg) * 1000) r.analisarProximo = true;
  }

  async function fecharFluxo(r, motivo = 'Captura interrompida pelo usuário.') {
    if (r.controlador && !r.controlador.signal.aborted) r.controlador.abort(new Error(motivo));
    const fluxo = r.fluxo, relay = r.relay;
    r.fluxo = null; r.relay = null; r.controlador = null;
    if (fluxo) await fluxo.parar();
    if (relay) await relay.fechar();
    r.quadro = null;
    r.analisarProximo = false;
    r.detector.zerar();
    r.contador.limpar();
  }

  function agendarReconexao(r) {
    if (!r.consentida || r.timerReconexao) return;
    const espera = esperasReconexao[Math.min(r.tentativasLongas, esperasReconexao.length - 1)];
    r.tentativasLongas++;
    r.proximaTentativaEm = Date.now() + espera;
    r.timerReconexao = setTimeout(async () => {
      r.timerReconexao = null;
      if (!r.consentida) return;
      r.estado = 'reconectando';
      try { await abrirFluxo(r); } catch (e) {
        r.estado = 'desconectada';
        r.ultimaFalha = limpar(e && e.message, 180);
        agendarReconexao(r);
      }
    }, espera);
    r.timerReconexao.unref?.();
  }

  async function abrirFluxo(r) {
    const cfg = r.cfg;
    const fonte = fonteDe(cfg);
    const credencial = credencialDe(cfg);
    let entrada, relay = null;
    if (credencial) {
      relay = criarRelayRTSP({ fonte, credencial, conectarFn });
      entrada = await relay.pronto;
    }
    const controlador = new AbortController();
    const usaMovimento = cfg.analise.modo === 'movimento' || cfg.analise.modo === 'so-movimento';
    let fluxo;
    try {
      fluxo = abrirFluxoRTSP({
        fonte, entrada, ffmpeg, spawnFn, maxTentativas, backoffInicialMs, semDadosMs,
        fps: cfg.analise.fps || fps,
        ...(usaMovimento ? { aoAmostra: (amostra) => aoAmostraDaCamera(r, amostra) } : {}),
        aoQuadro: (frame) => aoQuadroDaCamera(r, frame, controlador),
        aoEstado: (e) => {
          if (r.fluxo !== fluxo) return;
          if (e.tipo === 'queda') {
            const est = relay && relay.estado();
            if (est && est.autenticacaoRecusada) {
              // senha errada não melhora tentando de novo: para já e avisa
              r.estado = 'falha'; r.consentida = false; r.ultimaFalha = est.ultimoErro;
              registrar(r, { tipo: 'falha', descricao: est.ultimoErro }, { categoria: 'falha', cooldownMs: 0 });
              fecharFluxo(r, 'Credenciais recusadas.').catch(() => {});
              return;
            }
            r.estado = 'reconectando';
            r.reconexoes++;
            r.ultimaFalha = (est && est.ultimoErro) || limpar(e.erro, 180);
          }
        },
      });
    } catch (e) { if (relay) await relay.fechar(); throw e; }
    r.fluxo = fluxo; r.relay = relay; r.controlador = controlador;
    fluxo.encerrado.then((resultado) => {
      if (r.fluxo !== fluxo) return; // parada pela pessoa (fecharFluxo já limpou)
      const erroRelay = relay && relay.estado();
      r.fluxo = null; r.relay = null; r.controlador = null; r.quadro = null;
      controlador.abort(new Error('Fluxo da câmera encerrado.'));
      if (relay) relay.fechar();
      const motivo = (erroRelay && erroRelay.ultimoErro) || limpar(resultado && resultado.erro, 180) || 'a câmera parou de responder';
      r.ultimaFalha = motivo;
      if (!r.consentida) { r.estado = 'parada'; return; }
      if (erroRelay && erroRelay.autenticacaoRecusada) {
        // senha errada não melhora tentando de novo: para e avisa
        r.estado = 'falha'; r.consentida = false;
        registrar(r, { tipo: 'falha', descricao: motivo }, { categoria: 'falha', cooldownMs: 0 });
        return;
      }
      r.estado = 'desconectada';
      registrar(r, { tipo: 'falha', descricao: `desconectada: ${motivo}` }, { categoria: 'falha', cooldownMs: 5 * 60 * 1000 });
      agendarReconexao(r);
    }).catch(() => {});
  }

  function obter(id) {
    const r = typeof id === 'string' ? cameras.get(id) : null;
    if (!r) throw new Error('Câmera não cadastrada.');
    return r;
  }

  function statusDe(r) {
    const c = r.cfg;
    const relay = r.relay ? r.relay.estado() : null;
    return {
      id: c.id, nome: c.nome, tipo: 'rtsp', protocolo: c.protocolo, host: c.host, porta: c.porta, caminho: c.caminho,
      estado: r.estado, ultimaFalha: r.ultimaFalha, consentida: r.consentida,
      autenticada: Boolean(c.usuarioSecret), ...(c.usuarioSecret ? { segredos: { usuario: c.usuarioSecret, senha: c.senhaSecret } } : {}),
      ...(c.onvifEndpoint ? { onvifEndpoint: c.onvifEndpoint } : {}),
      analise: { ...c.analise }, alertas: { ...c.alertas, categorias: c.alertas.categorias.slice() },
      zonas: c.zonas.length, linhas: c.linhas.length,
      ultimoQuadroEm: r.quadroEm || null, ultimoMovimentoEm: r.ultimoMovimentoEm || null,
      ultimaAnalise: r.ultimaAnalise, analisando: r.analisando,
      reconexoes: r.reconexoes, proximaTentativaEm: r.proximaTentativaEm,
      ...(relay && relay.autenticacao ? { autenticacao: relay.autenticacao } : {}),
    };
  }

  function contarAtivas() { return [...cameras.values()].filter((r) => r.consentida && ATIVOS.has(r.estado)).length; }

  async function testarCfg(cfg, { credencial, timeoutMs = 15000 } = {}) {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 2000 || timeoutMs > 60000) throw new Error('Prazo do teste inválido.');
    const fonte = fonteDe(cfg);
    const cred = credencial !== undefined ? credencial : credencialDe(cfg);
    const inicio = Date.now();
    let relay = null, url = `${fonte.protocolo}//${fonte.host}:${fonte.porta}${fonte.caminho}`;
    if (cred) { relay = criarRelayRTSP({ fonte, credencial: cred, conectarFn }); url = await relay.pronto; }
    try {
      const r = await new Promise((resolve) => {
        let filho;
        try {
          filho = (spawnFn || spawn)(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-i', url, '-an', '-frames:v', '1',
            '-vf', 'scale=640:360:force_original_aspect_ratio=decrease', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (e) { resolve({ erroSpawn: e }); return; }
        const partes = []; let tamanho = 0; let stderr = '';
        const prazo = setTimeout(() => { encerrarFilho(filho, 'SIGKILL'); }, timeoutMs);
        filho.stdout.on('data', (d) => { if (tamanho < 4 * 1024 * 1024) { partes.push(d); tamanho += d.length; } });
        filho.stderr?.on('data', (d) => { if (stderr.length < 4000) stderr += d; });
        filho.on('error', (e) => { clearTimeout(prazo); resolve({ erroSpawn: e }); });
        filho.on('close', (code) => { clearTimeout(prazo); resolve({ code, saida: Buffer.concat(partes), stderr }); });
      });
      const ms = Date.now() - inicio;
      const est = relay ? relay.estado() : null;
      const inicioJpeg = r.saida ? r.saida.indexOf(Buffer.from([0xff, 0xd8])) : -1;
      if (inicioJpeg >= 0 && r.saida.lastIndexOf(Buffer.from([0xff, 0xd9])) > inicioJpeg) {
        return { ok: true, ms, autenticacao: est ? est.autenticacao : 'nenhuma', quadro: r.saida.subarray(inicioJpeg, r.saida.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2) };
      }
      let erro;
      if (r.erroSpawn) erro = r.erroSpawn.code === 'ENOENT' ? 'o FFmpeg não está instalado (no Termux: pkg install ffmpeg)' : 'não consegui rodar o FFmpeg';
      else if (est && est.ultimoErro) erro = est.ultimoErro;
      else if (/401/.test(r.stderr || '')) erro = 'a câmera exige usuário e senha';
      else if (/404|not found/i.test(r.stderr || '')) erro = 'a câmera não tem esse caminho RTSP (confira o caminho do perfil)';
      else if (/refused/i.test(r.stderr || '')) erro = 'a câmera recusou a conexão (porta errada ou serviço RTSP desligado)';
      else if (ms >= timeoutMs - 50) erro = 'a câmera não mandou imagem a tempo';
      else erro = 'não chegou imagem da câmera (confira o endereço e o caminho)';
      return { ok: false, ms, erro, ...(est && est.autenticacao ? { autenticacao: est.autenticacao } : {}) };
    } finally { if (relay) await relay.fechar(); }
  }

  return Object.freeze({
    descobrirONVIF: (opcoes) => descobrirONVIF(opcoes),
    /** Perfis ONVIF. `cameraId` usa os segredos dessa câmera; `usuarioSecret`/`senhaSecret` os nomes dados. */
    consultarPerfisONVIF: (endpoint, opcoes = {}) => {
      const o = { ...opcoes };
      if (o.cameraId) {
        const r = obter(o.cameraId);
        delete o.cameraId;
        if (r.cfg.usuarioSecret) { o.usuarioSecret = r.cfg.usuarioSecret; o.senhaSecret = r.cfg.senhaSecret; o.host = r.cfg.host; }
      }
      if ((o.usuarioSecret || o.senhaSecret) && !o.cofre) o.cofre = obterCofre();
      if (!o.host) { const e = enderecoLocal(endpoint); if (e) o.host = new URL(e).hostname; }
      if (o.usuarioSecret || o.senhaSecret) conferirSegredos(o.cofre, [o.usuarioSecret, o.senhaSecret].filter(Boolean), o.host);
      return consultarPerfisONVIF(endpoint, o);
    },
    cadastrar: (dados = {}, { padraoAnalise } = {}) => {
      if (dados && typeof dados.id === 'string' && cameras.has(dados.id)) throw new Error('ID de câmera inválido ou duplicado.');
      if (cameras.size >= MAX_CAMERAS) throw new Error(`No máximo ${MAX_CAMERAS} câmeras cadastradas.`);
      const cfg = configDe(dados, null, { padraoAnalise: padraoAnalise === 'painel' ? ANALISE_PAINEL : ANALISE_LEGADA });
      const r = novoRuntime(cfg);
      cameras.set(cfg.id, r);
      try { persistir(); } catch (e) { cameras.delete(cfg.id); throw e; }
      return statusDe(r);
    },
    /** Troca o que mudou no cadastro (nome, endereço, segredos, análise, alertas, zonas, linhas) e aplica já. */
    atualizar: async (id, parcial = {}) => {
      const r = obter(id);
      const antes = r.cfg;
      const cfg = configDe(parcial, antes);
      r.cfg = cfg;
      try { persistir(); } catch (e) { r.cfg = antes; throw e; }
      r.detector.ajustar(cfg.analise.sensibilidade);
      if (parcial.linhas !== undefined) r.contador = new ContadorCruzamento(cfg.linhas);
      const reabrir = r.consentida && r.fluxo && (
        ['host', 'porta', 'caminho', 'protocolo', 'usuarioSecret', 'senhaSecret'].some((k) => antes[k] !== cfg[k])
        || (['movimento', 'so-movimento'].includes(antes.analise.modo) !== ['movimento', 'so-movimento'].includes(cfg.analise.modo))
        || antes.analise.fps !== cfg.analise.fps);
      if (reabrir) {
        await fecharFluxo(r, 'Configuração alterada.');
        r.estado = 'iniciando';
        try { await abrirFluxo(r); r.estado = 'ativa'; } catch (e) { r.estado = 'falha'; r.consentida = false; r.ultimaFalha = limpar(e.message, 180); throw e; }
      }
      return statusDe(r);
    },
    remover: async (id) => {
      const r = obter(id);
      r.consentida = false;
      if (r.timerReconexao) { clearTimeout(r.timerReconexao); r.timerReconexao = null; }
      await fecharFluxo(r);
      cameras.delete(id);
      persistir();
      return { removida: id, segredos: r.cfg.usuarioSecret ? [r.cfg.usuarioSecret, r.cfg.senhaSecret] : [] };
    },
    /** Um quadro só, para conferir endereço, caminho e senha. Aceita o id de uma câmera cadastrada ou um cadastro novo. */
    testar: async (alvo, opcoes = {}) => testarCfg(typeof alvo === 'string' ? obter(alvo).cfg : configDe(alvo), opcoes),
    iniciar: async (id, { consentimento = false } = {}) => {
      const r = obter(id);
      if (!consentimento) throw new Error('É necessário consentimento explícito para iniciar a câmera.');
      if (r.consentida && ATIVOS.has(r.estado)) return statusDe(r);
      if (contarAtivas() >= maxStreams) throw new Error('Limite de câmeras simultâneas atingido.');
      r.consentida = true;
      r.estado = 'iniciando';
      r.reconexoes = 0;
      r.tentativasLongas = 0;
      try { await abrirFluxo(r); if (r.estado === 'iniciando') r.estado = 'ativa'; r.ultimaFalha = null; } catch (e) {
        r.estado = 'falha'; r.consentida = false; r.ultimaFalha = limpar(e && e.message, 180);
        throw e;
      }
      return statusDe(r);
    },
    parar: async (id) => {
      const r = cameras.get(id);
      if (!r) return false;
      r.consentida = false;
      if (r.timerReconexao) { clearTimeout(r.timerReconexao); r.timerReconexao = null; }
      r.proximaTentativaEm = null;
      await fecharFluxo(r);
      r.estado = 'parada';
      return true;
    },
    pararTodas: async () => { for (const id of [...cameras.keys()]) { const r = cameras.get(id); r.consentida = false; if (r.timerReconexao) { clearTimeout(r.timerReconexao); r.timerReconexao = null; } await fecharFluxo(r); r.estado = 'parada'; } },
    listar: () => [...cameras.values()].map(statusDe),
    status: (id) => { const r = cameras.get(id); return r ? statusDe(r) : null; },
    configuracao: (id) => { const r = obter(id); return JSON.parse(JSON.stringify(r.cfg)); },
    /** O último quadro (JPEG) na memória, só enquanto a câmera está ligada com consentimento. */
    quadroAtual: (id) => { const r = cameras.get(id); return r && r.consentida && r.quadro ? { jpeg: r.quadro, em: r.quadroEm } : null; },
    /** Pede uma análise agora (o botão do painel), com o último quadro. */
    analisarAgora: async (id) => {
      const r = obter(id);
      if (!r.consentida || !r.quadro || !r.controlador) throw new Error('Ligue a câmera e espere a primeira imagem antes de analisar.');
      if (r.analisando) throw new Error('Já há uma análise em andamento nesta câmera.');
      await analisar(r, r.quadro, r.controlador);
      return statusDe(r).ultimaAnalise;
    },
    eventos: (filtros) => eventos.listar(filtros),
    apagarHistorico: () => eventos.apagar(),
    statusFluxo: (id) => cameras.get(id)?.fluxo?.status() || null,
  });
}
module.exports = { criarSistemaCameras, detectarComGemini, configDe, conferirSegredos, classificarErroIA, normalizarAnalise, normalizarAlertas, MODOS, MODELOS, CATEGORIAS_ALERTA };
