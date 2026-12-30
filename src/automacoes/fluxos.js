// src/automacoes/fluxos.js (v0.63.0) — as automações por nós: o que é uma automação válida (o gatilho, os nós e as
// ligações, sem laços: ela sempre termina), os modelos prontos e onde ficam (~/.gemini-code/automacoes, em
// PROTECTED_DIRS: o modelo nunca grava uma automação). Agendar é criar uma rotina "fluxo" (src/routines.js) com o
// gatilho dela: o serviço de rotinas (gemini-code routines service) roda no horário.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { TIPOS, limpar, comoTexto, numeroDe } = require('./nos');

const ID_OK = /^[a-z0-9][a-z0-9-]{0,39}$/;
const NO_OK = /^[a-z0-9_-]{1,20}$/;
const MAX_NOS = 40;
const MAX_FLUXOS = 100;
const MAX_EXECUCOES = 300;
const GATILHOS = Object.freeze(['manual', 'uma_vez', 'diario', 'intervalo']);
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function comStatus(status, msg, extra = {}) { return Object.assign(new Error(msg), { status, ...extra }); }

// ---------------------------------------------------------------------------
// O gatilho
// ---------------------------------------------------------------------------
/** manual (só quando a pessoa manda), uma_vez (data e hora), diario (HH:MM, dias opcionais) ou intervalo (minutos). */
function validarGatilho(g, { agora = new Date(), exigirFuturo = false } = {}) {
  if (g === undefined || g === null) return { tipo: 'manual' };
  if (typeof g !== 'object' || Array.isArray(g)) throw new Error('gatilho inválido');
  switch (g.tipo) {
    case undefined:
    case 'manual':
      return { tipo: 'manual' };
    case 'uma_vez': {
      const d = typeof g.quando === 'string' ? new Date(g.quando) : null;
      if (!d || !Number.isFinite(d.getTime())) throw new Error('gatilho "uma vez": falta a data e a hora');
      if (exigirFuturo && d.getTime() <= agora.getTime()) throw new Error('gatilho "uma vez": a data já passou — escolha outra');
      return { tipo: 'uma_vez', quando: d.toISOString() };
    }
    case 'diario': {
      if (typeof g.hora !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(g.hora)) throw new Error('gatilho "todo dia": a hora é HH:MM (ex.: 07:30)');
      let dias = null;
      if (g.dias !== undefined && g.dias !== null) {
        if (!Array.isArray(g.dias) || !g.dias.length || !g.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) throw new Error('gatilho "todo dia": os dias vão de 0 (domingo) a 6 (sábado)');
        dias = [...new Set(g.dias)].sort((a, b) => a - b);
        if (dias.length === 7) dias = null;
      }
      return { tipo: 'diario', hora: g.hora, ...(dias ? { dias } : {}) };
    }
    case 'intervalo': {
      const n = numeroDe(g.minutos);
      if (!Number.isInteger(n) || n < 5 || n > 10080) throw new Error('gatilho "a cada": de 5 minutos a 7 dias (10080 minutos)');
      return { tipo: 'intervalo', minutos: n };
    }
    default:
      throw new Error(`gatilho desconhecido (use: ${GATILHOS.join(', ')})`);
  }
}

/** O gatilho como gatilho de rotina (src/routines.js). null para o manual. */
function gatilhoDaRotina(g, timezone) {
  if (g.tipo === 'uma_vez') return { type: 'once', runAt: g.quando, timezone };
  if (g.tipo === 'intervalo') return { type: 'interval', intervalMs: g.minutos * 60000, timezone };
  if (g.tipo === 'diario') {
    const [hh, mm] = g.hora.split(':').map(Number);
    return { type: 'cron', expression: `${mm} ${hh} * * ${g.dias ? g.dias.join(',') : '*'}`, timezone };
  }
  return null;
}

/** "todo dia às 07:00", "a cada 15 minutos", "uma vez, em 18/11/2026 21:00"... */
function textoDoGatilho(g) {
  if (!g || g.tipo === 'manual') return 'só quando você mandar rodar';
  if (g.tipo === 'uma_vez') return `uma vez, em ${new Date(g.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`;
  if (g.tipo === 'diario') return `todo dia às ${g.hora}${g.dias ? ` (${g.dias.map((d) => DIAS[d]).join(', ')})` : ''}`;
  if (g.minutos % 60 === 0) return g.minutos === 60 ? 'a cada hora' : `a cada ${g.minutos / 60} horas`;
  return `a cada ${g.minutos} minutos`;
}

// ---------------------------------------------------------------------------
// A automação inteira
// ---------------------------------------------------------------------------
/**
 * Confere tudo o que vem de fora (a página, um arquivo, a proposta da IA): nome, gatilho, cada nó pelo tipo dele, as
 * ligações e que não há laço. Devolve só os campos conhecidos.
 */
function validarFluxo(entrada, { agora } = {}) {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) throw new Error('automação inválida');
  const nome = limpar(entrada.nome, 81);
  if (!nome) throw new Error('falta o nome da automação');
  if (nome.length > 80) throw new Error('o nome passa de 80 letras');
  const id = entrada.id === undefined || entrada.id === null || entrada.id === '' ? null : comoTexto(entrada.id);
  if (id !== null && !ID_OK.test(id)) throw new Error('id da automação inválido');
  const descricao = limpar(entrada.descricao || '', 300);
  const gatilho = validarGatilho(entrada.gatilho, { agora });
  if (!Array.isArray(entrada.nos) || !entrada.nos.length) throw new Error('a automação precisa de pelo menos um nó');
  if (entrada.nos.length > MAX_NOS) throw new Error(`no máximo ${MAX_NOS} nós`);
  const nos = [];
  const ids = new Set();
  const pos = (v) => (Number.isFinite(numeroDe(v)) ? Math.max(-5000, Math.min(5000, Math.round(numeroDe(v)))) : 0);
  entrada.nos.forEach((n, i) => {
    const onde = `nó ${i + 1}`;
    if (!n || typeof n !== 'object' || Array.isArray(n)) throw new Error(`${onde}: inválido`);
    if (typeof n.id !== 'string' || !NO_OK.test(n.id)) throw new Error(`${onde}: o id é de 1 a 20 letras minúsculas, números, - ou _`);
    if (ids.has(n.id)) throw new Error(`${onde}: id repetido (${n.id})`);
    ids.add(n.id);
    if (typeof n.tipo !== 'string' || !Object.prototype.hasOwnProperty.call(TIPOS, n.tipo)) throw new Error(`${onde} (${n.id}): tipo desconhecido (tipos: ${Object.keys(TIPOS).join(', ')})`);
    const tipo = TIPOS[n.tipo];
    let config;
    try { config = tipo.validar(n.config && typeof n.config === 'object' && !Array.isArray(n.config) ? n.config : {}); } catch (e) { throw new Error(`${onde} (${n.id}, ${tipo.nome}): ${e.message}`, { cause: e }); }
    const no = { id: n.id, tipo: n.tipo, config, x: pos(n.x), y: pos(n.y) };
    if (n.tipo === 'condicao') { no.sim = n.sim || null; no.nao = n.nao || null; } else no.proximo = n.proximo || null;
    nos.push(no);
  });
  for (const no of nos) {
    for (const k of ['proximo', 'sim', 'nao']) {
      if (no[k] === undefined || no[k] === null) continue;
      if (typeof no[k] !== 'string' || !ids.has(no[k])) throw new Error(`nó ${no.id}: "${k}" aponta para um nó que não existe`);
    }
  }
  const inicio = entrada.inicio === undefined || entrada.inicio === null || entrada.inicio === '' ? nos[0].id : comoTexto(entrada.inicio);
  if (!ids.has(inicio)) throw new Error('"inicio" aponta para um nó que não existe');
  // sem laço: toda automação termina
  const porId = new Map(nos.map((n) => [n.id, n]));
  const estado = new Map();
  const visitar = (nid, caminho) => {
    if (estado.get(nid) === 2) return;
    if (estado.get(nid) === 1) throw new Error(`a automação tem um laço (${[...caminho, nid].join(' → ')}): ela precisa terminar`);
    estado.set(nid, 1);
    const n = porId.get(nid);
    for (const k of ['proximo', 'sim', 'nao']) if (n[k]) visitar(n[k], [...caminho, nid]);
    estado.set(nid, 2);
  };
  for (const n of nos) visitar(n.id, []);
  return { ...(id ? { id } : {}), nome, ...(descricao ? { descricao } : {}), gatilho, inicio, nos };
}

/** Um texto curto da automação (para a lista, para a IA): o gatilho e a sequência dos nós a partir do início. */
function resumoDoFluxo(f) {
  const porId = new Map(f.nos.map((n) => [n.id, n]));
  const linhas = [`${f.nome} — ${textoDoGatilho(f.gatilho)}`];
  const vistos = new Set();
  const andar = (nid, recuo) => {
    if (!nid || vistos.has(nid) || vistos.size > 60) return;
    vistos.add(nid);
    const n = porId.get(nid);
    const conf = Object.entries(n.config).map(([k, v]) => `${k}: ${typeof v === 'string' ? v.slice(0, 80) : JSON.stringify(v).slice(0, 80)}`).join('; ');
    linhas.push(`${'  '.repeat(recuo)}- ${n.id} (${TIPOS[n.tipo].nome})${conf ? `: ${conf}` : ''}`);
    if (n.tipo === 'condicao') {
      linhas.push(`${'  '.repeat(recuo + 1)}se sim:`);
      andar(n.sim, recuo + 2);
      linhas.push(`${'  '.repeat(recuo + 1)}se não:`);
      andar(n.nao, recuo + 2);
    } else andar(n.proximo, recuo);
  };
  andar(f.inicio, 0);
  return linhas.join('\n');
}

// ---------------------------------------------------------------------------
// v0.64.0: a previsão do tempo (Open-Meteo: sem chave; só a latitude e a longitude saem, com 2 casas, ~1 km)
// ---------------------------------------------------------------------------
/** As capitais do Brasil (latitude e longitude com 2 casas). Outra cidade: `achar` e `procurar` de src/tempo.js. */
const CIDADES = Object.freeze([
  ['Aracaju', -10.91, -37.07], ['Belém', -1.46, -48.49], ['Belo Horizonte', -19.92, -43.94], ['Boa Vista', 2.82, -60.67],
  ['Brasília', -15.79, -47.88], ['Campo Grande', -20.47, -54.62], ['Cuiabá', -15.6, -56.1], ['Curitiba', -25.43, -49.27],
  ['Florianópolis', -27.6, -48.55], ['Fortaleza', -3.73, -38.53], ['Goiânia', -16.68, -49.25], ['João Pessoa', -7.12, -34.86],
  ['Macapá', 0.03, -51.07], ['Maceió', -9.67, -35.74], ['Manaus', -3.12, -60.02], ['Natal', -5.79, -35.21],
  ['Palmas', -10.18, -48.33], ['Porto Alegre', -30.03, -51.23], ['Porto Velho', -8.76, -63.9], ['Recife', -8.05, -34.88],
  ['Rio Branco', -9.97, -67.81], ['Rio de Janeiro', -22.91, -43.17], ['Salvador', -12.97, -38.5], ['São Luís', -2.53, -44.3],
  ['São Paulo', -23.55, -46.63], ['Teresina', -5.09, -42.8], ['Vitória', -20.32, -40.34],
].map(([nome, lat, lon]) => Object.freeze({ nome, lat, lon })));
const semAcento = (t) => comoTexto(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
function cidade(nome) {
  const c = CIDADES.find((x) => semAcento(x.nome) === semAcento(nome));
  if (!c) throw new Error(`cidade fora da lista (as capitais: ${CIDADES.map((x) => x.nome).join(', ')}); para outra, use --lat e --lon`);
  return c;
}
function coordenada(v, nome, max) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN;
  if (!Number.isFinite(n) || Math.abs(n) > max) throw new Error(`${nome} inválida (de -${max} a ${max})`);
  return Math.round(n * 100) / 100;
}
/** O endereço da previsão: hoje e amanhã, a chance de chuva e as temperaturas, no fuso do lugar. */
function urlDoTempo({ lat, lon }) {
  const q = new URLSearchParams({
    latitude: String(coordenada(lat, 'latitude', 90)), longitude: String(coordenada(lon, 'longitude', 180)),
    daily: 'precipitation_probability_max,temperature_2m_max,temperature_2m_min', timezone: 'auto', forecast_days: '2',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}
const PADRAO_TEMPO = { lat: -8.05, lon: -34.88 }; // Recife (o fuso padrão das rotinas): mude a cidade

// ---------------------------------------------------------------------------
// Modelos prontos (a pessoa ajusta e salva)
// ---------------------------------------------------------------------------
const emMinutos = (min, agora = new Date()) => new Date(agora.getTime() + min * 60000).toISOString();
const MODELOS = Object.freeze({
  'versiculo-manha': () => ({
    nome: 'Versículo do dia de manhã', descricao: 'Todo dia às 7h, uma notificação com o versículo do dia (precisa da Bíblia instalada).',
    gatilho: { tipo: 'diario', hora: '07:00' },
    nos: [
      { id: 'versiculo', tipo: 'biblia', config: {}, proximo: 'avisar', x: 40, y: 40 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'Versículo do dia', texto: '{{versiculo.referencia}} — {{versiculo.texto}}' }, x: 40, y: 280 },
    ],
  }),
  // v0.69.0: o resumo do dia do Google (precisa do Google conectado)
  'resumo-dia': () => ({
    nome: 'Resumo do dia de manhã', descricao: 'Todo dia às 7h, uma notificação com a agenda de hoje, as tarefas que vencem e quantos e-mails não lidos (precisa do Google conectado: gemini-code google entrar).',
    gatilho: { tipo: 'diario', hora: '07:00' },
    nos: [
      { id: 'dia', tipo: 'google', config: { dia: 'hoje' }, proximo: 'avisar', x: 40, y: 40 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'O seu dia', texto: '{{dia.texto}}' }, x: 40, y: 280 },
    ],
  }),
  'site-fora': () => ({
    nome: 'Avisar se o site cair', descricao: 'A cada 15 minutos abre o site e avisa se ele não respondeu bem.',
    gatilho: { tipo: 'intervalo', minutos: 15 },
    nos: [
      { id: 'site', tipo: 'http', config: { url: 'https://exemplo.com.br/', metodo: 'GET' }, proximo: 'caiu', x: 40, y: 40 },
      { id: 'caiu', tipo: 'condicao', config: { valor: '{{site.ok}}', operador: 'igual', comparar: 'false' }, sim: 'avisar', nao: null, x: 40, y: 280 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'O site caiu', texto: 'O site respondeu {{site.status}} às {{agora.hora}}.' }, x: 40, y: 520 },
    ],
  }),
  'downloads-antivirus': () => ({
    nome: 'Antivírus nos downloads', descricao: 'Todo dia às 21h verifica os downloads e avisa se achar perigo.',
    gatilho: { tipo: 'diario', hora: '21:00' },
    nos: [
      { id: 'varrer', tipo: 'antivirus', config: {}, proximo: 'achou', x: 40, y: 40 },
      { id: 'achou', tipo: 'condicao', config: { valor: '{{varrer.perigo}}', operador: 'maior', comparar: '0' }, sim: 'avisar', nao: null, x: 40, y: 280 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'Antivírus', texto: '{{varrer.resumo}}. Veja: gemini-code antivirus downloads' }, x: 40, y: 520 },
    ],
  }),
  'resumo-agente': () => ({
    nome: 'Resumo do projeto de manhã', descricao: 'Todo dia às 8h o agente olha a pasta do projeto (só lendo) e manda um resumo.',
    gatilho: { tipo: 'diario', hora: '08:00', dias: [1, 2, 3, 4, 5] },
    nos: [
      { id: 'resumo', tipo: 'agente', config: { prompt: 'Olhe a pasta do projeto e diga em até 3 linhas o que tem de novo ou pendente (arquivos TODO, anotações). Não mude nada.' }, proximo: 'avisar', x: 40, y: 40 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'Resumo do projeto', texto: '{{resumo.texto}}' }, x: 40, y: 280 },
    ],
  }),
  agua: () => ({
    nome: 'Beber água', descricao: 'A cada 2 horas, um lembrete para beber água.',
    gatilho: { tipo: 'intervalo', minutos: 120 },
    nos: [{ id: 'avisar', tipo: 'notificar', config: { titulo: 'Água', texto: 'Hora de beber um copo de água.' }, x: 40, y: 40 }],
  }),
  // v0.64.0: a previsão do tempo (o caminho no JSON é o do Open-Meteo: daily.<variável>.<dia>, 0 = hoje, 1 = amanhã)
  chuva: () => ({
    nome: 'Avisar se vai chover amanhã', descricao: 'Todo dia às 20h vê a previsão (Open-Meteo, sem chave) e avisa se a chance de chuva amanhã passar de 60%.',
    gatilho: { tipo: 'diario', hora: '20:00' },
    nos: [
      { id: 'tempo', tipo: 'http', config: { url: urlDoTempo(PADRAO_TEMPO), metodo: 'GET' }, proximo: 'chove', x: 40, y: 40 },
      { id: 'chove', tipo: 'condicao', config: { valor: '{{tempo.json.daily.precipitation_probability_max.1}}', operador: 'maior', comparar: '60' }, sim: 'avisar', nao: null, x: 40, y: 280 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'Amanhã deve chover', texto: 'Chance de chuva: {{tempo.json.daily.precipitation_probability_max.1}}%. Máxima de {{tempo.json.daily.temperature_2m_max.1}}°. Leve o guarda-chuva.' }, x: 40, y: 520 },
    ],
  }),
  'tempo-manha': () => ({
    nome: 'Previsão do tempo de manhã', descricao: 'Todo dia às 7h, uma notificação com a máxima, a mínima e a chance de chuva de hoje (Open-Meteo).',
    gatilho: { tipo: 'diario', hora: '07:00' },
    nos: [
      { id: 'tempo', tipo: 'http', config: { url: urlDoTempo(PADRAO_TEMPO), metodo: 'GET' }, proximo: 'avisar', x: 40, y: 40 },
      { id: 'avisar', tipo: 'notificar', config: { titulo: 'O tempo hoje', texto: 'Máxima {{tempo.json.daily.temperature_2m_max.0}}°, mínima {{tempo.json.daily.temperature_2m_min.0}}°, chuva {{tempo.json.daily.precipitation_probability_max.0}}%.' }, x: 40, y: 280 },
    ],
  }),
  depois: (agora = new Date()) => ({
    nome: 'Me lembrar depois', descricao: 'Uma vez só, daqui a 30 minutos (mude a hora).',
    gatilho: { tipo: 'uma_vez', quando: emMinutos(30, agora) },
    nos: [{ id: 'avisar', tipo: 'notificar', config: { titulo: 'Lembrete', texto: 'Escreva aqui o que é para lembrar.' }, x: 40, y: 40 }],
  }),
});
const NOMES_MODELOS = Object.freeze(Object.fromEntries(Object.entries(MODELOS).map(([k, f]) => [k, f().nome])));

// ---------------------------------------------------------------------------
// Onde ficam
// ---------------------------------------------------------------------------
const slug = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'automacao';
const versaoDe = (f) => crypto.createHash('sha256').update(JSON.stringify({ n: f.nome, d: f.descricao || '', g: f.gatilho, i: f.inicio, nos: f.nos })).digest('hex').slice(0, 16);

/**
 * @param {{ pasta?: string, rotinas?: object, timezone?: string, agora?: () => Date }} [o]
 */
function criarStore({ pasta = null, rotinas = null, timezone = null, agora = () => new Date() } = {}) {
  const dir = () => pasta || require('../config').AUTOMACOES_DIR;
  const arquivo = () => path.join(dir(), 'fluxos.json');
  const arquivoExec = () => path.join(dir(), 'execucoes.json');
  const rot = () => rotinas || require('../routines').createRoutineStore();
  const fuso = () => timezone || require('../routines').DEFAULT_TIMEZONE;

  function lerJson(p, padrao) {
    try {
      const st = fs.lstatSync(p);
      if (!st.isFile() || st.size > 8 * 1024 * 1024) return padrao;
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch { return padrao; }
  }
  function gravarJson(p, valor) {
    fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
    const tmp = `${p}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(valor, null, 2), { mode: 0o600 });
    require('../trocarArquivo').trocarArquivo(tmp, p);
  }
  const lerTudo = () => { const d = lerJson(arquivo(), null); return d && Array.isArray(d.fluxos) ? d.fluxos.filter((f) => f && typeof f.id === 'string' && ID_OK.test(f.id)) : []; };
  const gravarTudo = (lista) => gravarJson(arquivo(), { versao: 1, fluxos: lista });

  function listar() { return lerTudo(); }
  function obter(id) { return lerTudo().find((f) => f.id === comoTexto(id)) || null; }

  function desagendar(f) {
    if (!f || !f.rotinaId) return;
    try { rot().pause(f.rotinaId); } catch { /* já pausada */ }
    try { rot().remove(f.rotinaId); } catch { /* já removida */ }
  }
  /** O gatilho da rotina, conferido antes de mexer em qualquer coisa (data passada e manual são recusados). */
  function gatilhoParaAgendar(f) {
    const trigger = gatilhoDaRotina(validarGatilho(f.gatilho, { agora: agora(), exigirFuturo: true }), fuso());
    if (!trigger) throw comStatus(400, 'esta automação só roda quando você manda (gatilho manual): mude o gatilho para agendar');
    return trigger;
  }
  function agendar(f, trigger) {
    const r = rot().create({ name: `Automação: ${f.nome}`.slice(0, 120), trigger, action: { type: 'fluxo', id: f.id }, category: 'automacoes' });
    try { rot().activate(r.id); } catch (e) {
      try { rot().remove(r.id); } catch { /* fica como rascunho, sem rodar */ }
      throw e;
    }
    return r.id;
  }
  /** Troca a agenda de `antes` pela de `depois` (null: só tira). Se a nova falhar, a automação fica parada (e salva assim). */
  function reagendar(antes, depois, trigger) {
    desagendar(antes);
    if (!trigger) return { ...depois, ativo: false, rotinaId: null };
    try {
      return { ...depois, ativo: true, rotinaId: agendar(depois, trigger) };
    } catch (e) {
      const parada = { ...depois, ativo: false, rotinaId: null };
      gravarTudo(lerTudo().map((x) => (x.id === parada.id ? parada : x)));
      throw e;
    }
  }

  /** Salva (nova ou trocando). `versao`: a que a página abriu (outra no disco = conflito). */
  function salvar(entrada, { versao = null } = {}) {
    const v = validarFluxo(entrada, { agora: agora() });
    const lista = lerTudo();
    const atual = v.id ? lista.find((f) => f.id === v.id) : null;
    if (v.id && !atual) throw comStatus(404, `a automação "${v.id}" não existe mais`);
    if (atual && versao && versao !== atual.versao) throw comStatus(409, 'a automação mudou desde que você abriu (em outra página ou no terminal): recarregue', { conflito: true });
    if (!atual && lista.length >= MAX_FLUXOS) throw comStatus(400, `no máximo ${MAX_FLUXOS} automações`);
    let id = v.id;
    if (!id) {
      const base = slug(v.nome);
      id = base;
      for (let n = 2; lista.some((f) => f.id === id); n++) id = `${base}-${n}`;
    }
    const quando = agora().toISOString();
    let novo = { ...v, id, ativo: atual ? atual.ativo : false, rotinaId: atual ? atual.rotinaId : null, criadoEm: atual ? atual.criadoEm : quando, alteradoEm: quando };
    novo.versao = versaoDe(novo);
    // ativa, com o gatilho mudado: agenda de novo (manual pausa). Uma data que já passou é recusada antes de tirar a
    // agenda antiga: a automação continua como estava.
    if (atual && atual.ativo && JSON.stringify(atual.gatilho) !== JSON.stringify(novo.gatilho)) {
      const trigger = novo.gatilho.tipo === 'manual' ? null : gatilhoParaAgendar(novo);
      novo = reagendar(atual, novo, trigger);
    }
    gravarTudo(atual ? lerTudo().map((f) => (f.id === id ? novo : f)) : [...lista, novo]);
    return novo;
  }

  function remover(id) {
    const f = obter(id);
    if (!f) throw comStatus(404, 'essa automação não existe');
    desagendar(f);
    gravarTudo(lerTudo().filter((x) => x.id !== f.id));
    return f;
  }

  function ativar(id) {
    const f = obter(id);
    if (!f) throw comStatus(404, 'essa automação não existe');
    const trigger = gatilhoParaAgendar(f); // antes de mexer: a agenda que existe continua se este falhar
    const novo = reagendar(f, f, trigger);
    gravarTudo(lerTudo().map((x) => (x.id === f.id ? novo : x)));
    return novo;
  }

  function pausar(id) {
    const f = obter(id);
    if (!f) throw comStatus(404, 'essa automação não existe');
    desagendar(f);
    const novo = { ...f, ativo: false, rotinaId: null };
    gravarTudo(lerTudo().map((x) => (x.id === f.id ? novo : x)));
    return novo;
  }

  /** Depois de rodar a de "uma vez": não está mais agendada (a rotina também se encerra). */
  function terminouUmaVez(id) {
    const f = obter(id);
    if (!f) return;
    gravarTudo(lerTudo().map((x) => (x.id === f.id ? { ...f, ativo: false, rotinaId: null } : x)));
  }

  function registrarExecucao(id, r) {
    const lista = lerJson(arquivoExec(), []);
    const atual = Array.isArray(lista) ? lista : [];
    atual.push({
      fluxo: String(id), em: agora().toISOString(), origem: r.origem || 'manual', ok: Boolean(r.ok), ms: r.ms || 0,
      ...(r.erro ? { erro: limpar(r.erro, 300) } : {}),
      passos: (r.passos || []).slice(0, 100).map((p) => ({ no: p.no, tipo: p.tipo, ok: p.ok, ms: p.ms, ...(p.resumo ? { resumo: limpar(p.resumo, 300) } : {}), ...(p.erro ? { erro: limpar(p.erro, 300) } : {}), ...(p.caminho ? { caminho: p.caminho } : {}) })),
    });
    gravarJson(arquivoExec(), atual.slice(-MAX_EXECUCOES));
  }
  function execucoes(id = null, max = 20) {
    const lista = lerJson(arquivoExec(), []);
    return (Array.isArray(lista) ? lista : []).filter((e) => !id || e.fluxo === comoTexto(id)).slice(-max).reverse();
  }

  return { listar, obter, salvar, remover, ativar, pausar, terminouUmaVez, registrarExecucao, execucoes };
}

/** Um modelo pronto, com as opções da pessoa (hora, url, minutos, quando; v0.64.0: cidade ou lat/lon no do tempo). */
function modelo(id, { hora, url, minutos, quando, nome, cidade: nomeCidade, lat, lon } = {}, agora = new Date()) {
  // v0.92.0: só os modelos da própria lista ("automacao criar constructor" achava o que o objeto herda e quebrava)
  const fabrica = typeof id === 'string' && Object.prototype.hasOwnProperty.call(MODELOS, id) ? MODELOS[id] : null;
  if (!fabrica) throw new Error(`modelo desconhecido (modelos: ${Object.keys(MODELOS).join(', ')})`);
  const f = fabrica(agora);
  if (typeof nome === 'string' || (typeof nome === 'number' && Number.isFinite(nome))) f.nome = String(nome).slice(0, 80);
  if (hora && f.gatilho.tipo === 'diario') f.gatilho.hora = hora;
  if (minutos && f.gatilho.tipo === 'intervalo') f.gatilho.minutos = numeroDe(minutos);
  if (quando && f.gatilho.tipo === 'uma_vez') f.gatilho.quando = quando;
  const http = f.nos.find((x) => x.tipo === 'http');
  if (http && ehDoTempo(http.config.url) && (nomeCidade || lat !== undefined || lon !== undefined)) {
    if (nomeCidade) http.config.url = urlDoTempo(cidade(nomeCidade));
    else if (lat === undefined || lon === undefined) throw new Error('diga as duas: --lat e --lon');
    else http.config.url = urlDoTempo({ lat, lon });
  }
  if (url && http) http.config.url = url;
  return validarFluxo(f, { agora });
}
const ehDoTempo = (u) => { try { return new URL(u).hostname === 'api.open-meteo.com'; } catch { return false; } };

module.exports = {
  validarGatilho, gatilhoDaRotina, textoDoGatilho, validarFluxo, resumoDoFluxo, criarStore, modelo, versaoDe,
  MODELOS, NOMES_MODELOS, GATILHOS, ID_OK, MAX_NOS, MAX_FLUXOS, CIDADES, cidade, urlDoTempo, ehDoTempo,
};
