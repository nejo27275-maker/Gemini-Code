'use strict';

// O evento do monitoramento em segundo plano do app Android com a opção de IA (v0.103.0). O app (CameraMonitorService)
// guarda UMA foto pequena em Pictures/GeminiCode/gemini-code-evento-<ms>.jpg e roda, pelo RUN_COMMAND do Termux,
// "gemini-code camera evento-android <nome>". Aqui: confere o nome e o arquivo (dentro da pasta, arquivo comum, até
// 8 MB, JPEG de verdade), copia para uma pasta temporária, manda ao modelo multimodal configurado (src/imagem.js
// detectar), registra o evento no mesmo histórico das câmeras IP (cameraId "android") e avisa pela notificação do
// Termux. A cópia temporária some no fim; o app apaga a original em até dois minutos.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PASTA_FOTOS = '/storage/emulated/0/Pictures/GeminiCode';
const NOME_OK = /^gemini-code-evento-\d{13}\.jpg$/;
const MAX_BYTES = 8 * 1024 * 1024;
const VALIDADE_MS = 10 * 60 * 1000;

const TIPO = { pessoa: 'pessoa', veiculo: 'veiculo', carro: 'veiculo', moto: 'veiculo', bicicleta: 'veiculo', onibus: 'veiculo', caminhao: 'veiculo', animal: 'animal', objeto: 'objeto', outro: 'objeto' };

function copiarFoto(nome, { pasta = PASTA_FOTOS, agora = Date.now() } = {}) {
  if (typeof nome !== 'string' || !NOME_OK.test(nome)) throw new Error('Nome de foto de evento inválido.');
  const quando = Number(nome.slice('gemini-code-evento-'.length, -4));
  if (!(Math.abs(agora - quando) <= VALIDADE_MS)) throw new Error('A foto do evento é antiga demais para analisar.');
  const origem = path.join(pasta, nome);
  const st = fs.lstatSync(origem);
  if (!st.isFile()) throw new Error('A foto do evento não é um arquivo comum.');
  if (st.size === 0 || st.size > MAX_BYTES) throw new Error('A foto do evento está vazia ou grande demais.');
  const real = fs.realpathSync(origem);
  if (path.dirname(real) !== fs.realpathSync(pasta)) throw new Error('A foto do evento saiu da pasta esperada.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-evento-android-'));
  const destino = path.join(tmp, 'evento.jpg');
  fs.copyFileSync(real, destino, fs.constants.COPYFILE_EXCL);
  const cab = Buffer.alloc(3);
  const fd = fs.openSync(destino, 'r');
  try { fs.readSync(fd, cab, 0, 3, 0); } finally { fs.closeSync(fd); }
  if (cab[0] !== 0xff || cab[1] !== 0xd8 || cab[2] !== 0xff) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('A foto do evento não é um JPEG.'); }
  return { tmp, arquivo: destino };
}

/**
 * Analisa a foto do evento e registra. Devolve { evento, analise } ou { evento, erro } (a IA falhou: o movimento fica
 * registrado mesmo assim, com o motivo em texto fixo).
 */
async function eventoAndroid(nome, {
  pasta = PASTA_FOTOS, agora = Date.now(), detectarFn = (a, o) => require('../imagem').detectar(a, o),
  registro, notificar = (e) => require('./notificacao').notificarTermux(e), modo = 'auto', timeoutMs = 60000,
} = {}) {
  const { tmp, arquivo } = copiarFoto(nome, { pasta, agora });
  const eventos = registro || require('./agent').registroDeEventos();
  try {
    const controlador = new AbortController();
    const prazo = setTimeout(() => controlador.abort(new Error('Tempo limite da análise da câmera excedido.')), timeoutMs);
    let analise;
    try { analise = await detectarFn(arquivo, { modo, signal: controlador.signal }); } catch (e) {
      const erro = require('./index').classificarErroIA(controlador.signal.aborted ? controlador.signal.reason : e);
      const evento = eventos.adicionar({ cameraId: 'android', tipo: 'movimento', descricao: `a IA não analisou: ${erro}` });
      try { await notificar({ ...evento, nome: 'Câmera do celular' }); } catch { /* sem Termux:API */ }
      return { evento, erro };
    } finally { clearTimeout(prazo); }
    const resumo = typeof analise.resumo === 'string' ? analise.resumo : '';
    const porTipo = {};
    for (const [categoria, q] of Object.entries(analise.contagens || {})) {
      const tipo = Object.prototype.hasOwnProperty.call(TIPO, categoria) ? TIPO[categoria] : null;
      if (tipo && Number.isInteger(q) && q > 0) porTipo[tipo] = (porTipo[tipo] || 0) + q;
    }
    const principal = ['pessoa', 'veiculo', 'animal', 'objeto'].find((t) => porTipo[t]);
    const evento = eventos.adicionar({ cameraId: 'android', tipo: principal || 'movimento', quantidade: principal ? porTipo[principal] : 1, descricao: resumo });
    try { await notificar({ ...evento, nome: 'Câmera do celular' }); } catch { /* sem Termux:API */ }
    return { evento, analise: { resumo, contagens: analise.contagens || {}, aviso: analise.aviso } };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { eventoAndroid, copiarFoto, PASTA_FOTOS, NOME_OK };
