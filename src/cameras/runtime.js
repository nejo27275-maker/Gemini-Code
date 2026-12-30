'use strict';

// Núcleo seguro do sistema multi-câmera. Não identifica indivíduos nem persiste rastros pessoais.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');
const { trocarArquivo } = require('../trocarArquivo');

function ipv4Privado(ip) {
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254);
}
function validarFonteRTSP(valor) {
  let u;
  try { u = new URL(String(valor)); } catch { throw new Error('URL RTSP inválida.'); }
  if (u.protocol !== 'rtsp:' && u.protocol !== 'rtsps:') throw new Error('A fonte precisa usar RTSP ou RTSPS.');
  if (u.username || u.password) throw new Error('Não coloque usuário e senha na URL RTSP: guarde no cofre e informe os nomes dos segredos (a senha vai pelo relé local, nunca na URL).');
  if (u.search || u.hash) throw new Error('Parâmetros e fragmentos na URL não são permitidos.');
  const ip = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(ip) !== 4 || !ipv4Privado(ip) || ip.startsWith('127.')) {
    throw new Error('Por segurança, informe o IP IPv4 privado da câmera na rede local.');
  }
  if (!u.pathname || u.pathname === '/') throw new Error('Informe o caminho RTSP fornecido pela câmera.');
  return Object.freeze({ protocolo: u.protocol, host: ip, porta: Number(u.port || 554), caminho: u.pathname });
}

class FilaQuadros {
  constructor(limite = 2) {
    if (!Number.isInteger(limite) || limite < 1 || limite > 32) throw new Error('Limite de fila deve ficar entre 1 e 32.');
    this.limite = limite;
    this.itens = [];
    this.descartados = 0;
  }
  adicionar(quadro) {
    if (!Buffer.isBuffer(quadro)) throw new Error('Quadro precisa ser um Buffer.');
    if (this.itens.length >= this.limite) { this.itens.shift(); this.descartados++; }
    this.itens.push(quadro);
  }
  retirar() { return this.itens.shift() || null; }
  limpar() { this.itens.length = 0; }
  get tamanho() { return this.itens.length; }
}

function contarEmZonas(deteccoes, zonas = []) {
  if (!Array.isArray(deteccoes) || !Array.isArray(zonas)) throw new Error('Detecções e zonas precisam ser listas.');
  const resultado = {};
  for (const zona of zonas) {
    if (!zona || typeof zona.id !== 'string' || !Array.isArray(zona.poligono) || zona.poligono.length < 3) continue;
    const pontos = zona.poligono.map(p => ({ x: Number(p.x), y: Number(p.y) }));
    if (pontos.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1000 || p.y < 0 || p.y > 1000)) continue;
    let total = 0;
    for (const d of deteccoes) {
      if (!d || !d.caixa) continue;
      const x = Number(d.caixa.x) + Number(d.caixa.largura) / 2;
      const y = Number(d.caixa.y) + Number(d.caixa.altura) / 2;
      if (Number.isFinite(x) && Number.isFinite(y) && dentroPoligono({ x, y }, pontos)) total++;
    }
    resultado[zona.id] = total;
  }
  return resultado;
}
function dentroPoligono(p, poligono) {
  let dentro = false;
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i], b = poligono[j];
    if (((a.y > p.y) !== (b.y > p.y)) && p.x < (b.x - a.x) * (p.y - a.y) / ((b.y - a.y) || 1e-9) + a.x) dentro = !dentro;
  }
  return dentro;
}

// Desfoca apenas uma região manualmente selecionada, sem OCR ou leitura de placa.
function filtroDesfoqueRegiao({ x, y, largura, altura }) {
  const n = v => Math.max(0, Math.min(1000, Math.round(Number(v))));
  const X=n(x), Y=n(y), W=n(largura), H=n(altura);
  if (!W || !H || X + W > 1000 || Y + H > 1000) throw new Error('Região de desfoque inválida.');
  const expr = (v) => String(v / 1000);
  return `split[base][roi];[roi]crop=iw*${expr(W)}:ih*${expr(H)}:iw*${expr(X)}:ih*${expr(Y)},boxblur=20:2[blur];[base][blur]overlay=x=main_w*${expr(X)}:y=main_h*${expr(Y)}`;
}

class RegistroEventos {
  constructor({ arquivo, retencaoDias = 7, maxEventos = 5000, agora = () => Date.now() } = {}) {
    if (!arquivo) throw new Error('Informe o arquivo privado do histórico.');
    if (!Number.isInteger(retencaoDias) || retencaoDias < 1 || retencaoDias > 90) throw new Error('Retenção deve ficar entre 1 e 90 dias.');
    if (!Number.isInteger(maxEventos) || maxEventos < 1 || maxEventos > 50000) throw new Error('Limite de eventos inválido.');
    this.arquivo = path.resolve(arquivo);
    this.retencaoMs = retencaoDias * 86400000;
    this.maxEventos = maxEventos;
    this.agora = agora;
  }
  _ler() {
    try {
      const s = fs.readFileSync(this.arquivo, 'utf8');
      const v = JSON.parse(s);
      return Array.isArray(v) ? v : [];
    } catch (e) { if (e.code === 'ENOENT') return []; throw new Error('Histórico de câmeras inválido; não foi alterado.', { cause: e }); }
  }
  listar({ cameraId, desde = 0, tipo, limite } = {}) {
    const lista = this._ler().filter(e => e.timestamp >= desde && (!cameraId || e.cameraId === cameraId) && (!tipo || e.tipo === tipo));
    return Number.isInteger(limite) && limite > 0 ? lista.slice(-limite) : lista;
  }
  adicionar(evento) {
    if (!evento || typeof evento.cameraId !== 'string' || typeof evento.tipo !== 'string') throw new Error('Evento precisa de cameraId e tipo.');
    const permitidos = new Set(['movimento','pessoa','veiculo','animal','objeto','cruzamento','zona','falha','reconexao']);
    if (!permitidos.has(evento.tipo)) throw new Error('Tipo de evento não permitido.');
    const item = {
      id: crypto.randomUUID(), timestamp: this.agora(),
      cameraId: evento.cameraId.slice(0, 80), tipo: evento.tipo,
      quantidade: Number.isInteger(evento.quantidade) ? Math.max(0, Math.min(10000, evento.quantidade)) : 1,
      ...(typeof evento.linhaId === 'string' ? { linhaId: evento.linhaId.slice(0,64) } : {}),
      ...(typeof evento.categoria === 'string' ? { categoria: evento.categoria.slice(0,30) } : {}),
      ...(typeof evento.zonaId === 'string' ? { zonaId: evento.zonaId.slice(0,32) } : {}),
      // v0.103.0: a frase curta da IA (ou o motivo da falha), sem controles nem quebras
      // eslint-disable-next-line no-control-regex -- tirar os controles é o objetivo
      ...(typeof evento.descricao === 'string' && evento.descricao.trim() ? { descricao: evento.descricao.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) } : {}),
      confianca: Number.isFinite(evento.confianca) ? Math.max(0, Math.min(1, evento.confianca)) : null,
    };
    const limiteTempo = this.agora() - this.retencaoMs;
    const eventos = this._ler().filter(e => Number.isFinite(Number(e.timestamp)) && Number(e.timestamp) >= limiteTempo);
    const manter = this.maxEventos - 1;
    if (eventos.length > manter) eventos.splice(0, eventos.length - manter);
    eventos.push(item);
    fs.mkdirSync(path.dirname(this.arquivo), { recursive: true });
    const tmp = this.arquivo + '.tmp-' + crypto.randomBytes(6).toString('hex');
    try { fs.writeFileSync(tmp, JSON.stringify(eventos), { mode: 0o600, flag: 'wx' }); trocarArquivo(tmp, this.arquivo); }
    catch (e) { try { fs.rmSync(tmp, { force: true }); } catch {} throw e; }
    return item;
  }
  apagar() { try { fs.rmSync(this.arquivo, { force: true }); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
}

class GerenciadorCamera {
  constructor({ maxStreams = 2, abrir, fechar } = {}) {
    if (!Number.isInteger(maxStreams) || maxStreams < 1 || maxStreams > 8) throw new Error('Máximo de fluxos deve ficar entre 1 e 8.');
    this.maxStreams = maxStreams; this.abrir = abrir; this.fechar = fechar;
    this.fontes = new Map();
  }
  cadastrar({ id, tipo = 'rtsp', url }) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || this.fontes.has(id)) throw new Error('ID de câmera inválido ou duplicado.');
    const fonte = tipo === 'rtsp' ? validarFonteRTSP(url) : (() => { throw new Error('Tipo de câmera não suportado.'); })();
    this.fontes.set(id, { id, tipo, fonte, estado: 'parada', ultimaFalha: null, consentida: false });
    return this.status(id);
  }
  status(id) {
    const f = this.fontes.get(id);
    if (!f) return null;
    return { id: f.id, tipo: f.tipo, estado: f.estado, ultimaFalha: f.ultimaFalha };
  }
  listar() { return [...this.fontes.keys()].map(id => this.status(id)); }
  async iniciar(id, { consentimento = false } = {}) {
    const f = this.fontes.get(id);
    if (!f) throw new Error('Câmera não cadastrada.');
    if (!consentimento) throw new Error('É necessário consentimento explícito para iniciar a câmera.');
    if (f.estado === 'ativa') return this.status(id);
    if ([...this.fontes.values()].filter(x => x.estado === 'ativa' || x.estado === 'iniciando').length >= this.maxStreams) throw new Error('Limite de câmeras simultâneas atingido.');
    if (typeof this.abrir !== 'function') throw new Error('Adaptador de captura RTSP ainda não está configurado.');
    f.estado = 'iniciando'; f.consentida = true;
    try { await this.abrir({ id, fonte: f.fonte }); f.estado = 'ativa'; f.ultimaFalha = null; }
    catch (e) { f.estado = 'falha'; f.ultimaFalha = String(e.message || e).slice(0, 180); f.consentida = false; throw e; }
    return this.status(id);
  }
  marcarFalha(id, erro) {
    const f = this.fontes.get(id);
    if (!f) return false;
    f.estado = 'falha';
    f.ultimaFalha = String(erro || 'Fluxo encerrado após tentativas de reconexão.').slice(0, 180);
    f.consentida = false;
    return true;
  }
  async parar(id) {
    const f = this.fontes.get(id);
    if (!f) return false;
    if (f.estado === 'ativa' && typeof this.fechar === 'function') await this.fechar({ id });
    f.estado = 'parada'; f.consentida = false;
    return true;
  }
  async pararTodas() { for (const id of this.fontes.keys()) await this.parar(id); }
}
module.exports = { validarFonteRTSP, FilaQuadros, contarEmZonas, filtroDesfoqueRegiao, RegistroEventos, GerenciadorCamera };
