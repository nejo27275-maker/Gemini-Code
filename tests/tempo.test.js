'use strict';
// v0.70.0: a previsão do tempo da página "Meu dia" (src/tempo.js e /api/tempo). O que precisa valer:
//   - um nome solto: só as capitais da lista (a latitude e a longitude com 2 casas); outro é erro, sem pedido nenhum;
//   - (v0.114.0) qualquer cidade: a pessoa procura pelo nome e escolhe; o lugar escolhido é conferido de novo a cada pedido;
//   - só o endereço fixo do Open-Meteo, pelo mesmo caminho seguro do nó "http" das automações;
//   - cada número da resposta é conferido (um valor estranho vira "sem dado", nunca texto da resposta);
//   - o código do tempo vira palavras; se o serviço recusar o código (HTTP 400), a previsão vem sem ele;
//   - 30 minutos de cache por cidade (abrir a página de novo não pede de novo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-tempo-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../src/tempo');
const { openMeteoFalso } = require('./fixtures/cidadesFalsas');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const RESPOSTA = {
  daily: {
    time: ['2026-11-24', '2026-11-25'], weather_code: [2, 61],
    temperature_2m_max: [31.4, 29.6], temperature_2m_min: [22.2, 21.5], precipitation_probability_max: [40, 85],
  },
};
function falso(respostas) {
  const pedidos = [];
  const fila = [...respostas];
  const http = async (url, o) => { pedidos.push({ url, o }); const r = fila.length > 1 ? fila.shift() : fila[0]; return typeof r === 'function' ? r(url) : r; };
  return { http, pedidos };
}
const ok = (json) => ({ status: 200, ok: true, texto: typeof json === 'string' ? json : JSON.stringify(json), tipo: 'application/json' });

test('o endereço: só o host fixo, a latitude e a longitude com 2 casas, hoje e amanhã', () => {
  const u = new URL(T.enderecoDaPrevisao({ lat: -23.5505, lon: -46.6333 }));
  assert.equal(u.origin, 'https://api.open-meteo.com');
  assert.equal(u.pathname, '/v1/forecast');
  assert.deepEqual(Object.fromEntries(u.searchParams), {
    latitude: '-23.55', longitude: '-46.63', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto', forecast_days: '2',
  });
  assert.equal(new URL(T.enderecoDaPrevisao({ lat: 1, lon: 2 }, { comCodigo: false })).searchParams.get('daily'), 'temperature_2m_max,temperature_2m_min,precipitation_probability_max');
});

test('a resposta: os números conferidos, o código do tempo em palavras, o texto do dia', () => {
  assert.deepEqual(T.lerPrevisao(RESPOSTA), {
    hoje: { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' },
    amanha: { max: 30, min: 22, chuva: 85, condicao: 'chuva' },
  });
  // valores estranhos viram "sem dado"; um texto nunca passa como número
  const estranho = T.lerPrevisao({ daily: { temperature_2m_max: [30, 99], temperature_2m_min: ['<script>', 20], precipitation_probability_max: [-5, 101], weather_code: [42, 'x'] } });
  assert.deepEqual(estranho.hoje, { max: 30, min: null, chuva: null, condicao: '' });
  assert.deepEqual(estranho.amanha, { max: null, min: 20, chuva: null, condicao: '' });
  // hoje sem nenhuma temperatura que preste: "não consegui", nunca "?° / ?°"
  assert.throws(() => T.lerPrevisao({ daily: { temperature_2m_max: [99], temperature_2m_min: ['<b>'] } }), /sem as temperaturas/);
  assert.throws(() => T.lerPrevisao({}), /formato inesperado/);
  assert.throws(() => T.lerPrevisao({ daily: { temperature_2m_max: [], temperature_2m_min: [] } }), /sem as temperaturas/);
  for (const [c, nome] of [[0, 'céu limpo'], [3, 'nublado'], [45, 'neblina'], [53, 'garoa'], [81, 'pancadas de chuva'], [95, 'trovoadas'], [99, 'trovoadas com granizo'], [7, '']]) assert.equal(T.condicao(c), nome, String(c));
  assert.equal(T.textoDoDia({ max: 31, min: 22, chuva: 40, condicao: 'chuva' }), '31° / 22°, chuva, chance de chuva: 40%');
  // v0.114.0: cada palavra que a previsão pode dizer tem o desenho dela (a tabela dos desenhos e a dos códigos andam juntas)
  const { condicao } = require('../src/condicaoDoTempo');
  const D = require('../src/site/publico/desenhos-nucleo');
  const palavras = new Set(Array.from({ length: 100 }, (_, i) => condicao(i)).filter(Boolean));
  assert.deepEqual([...palavras].sort(), Object.keys(D.TEMPO).sort());
  for (const p of palavras) assert.ok(D.tem(D.doTempo(p)), p);
  for (const p of ['', null, undefined, 7, {}, '__proto__', 'constructor']) assert.equal(D.doTempo(p), 'tempo');
  assert.equal(T.textoDoDia({ max: 31, min: null, chuva: null, condicao: '' }), '31° / ?°');
});

test('a previsão por um nome solto: só as capitais (outra cidade é erro, sem pedido); 30 minutos de cache por cidade', async () => {
  const f = falso([ok(RESPOSTA)]);
  let agora = 1000;
  const tempo = T.criarTempo({ http: f.http, agora: () => agora });
  const a = await tempo.previsao('sao paulo');
  assert.equal(a.cidade, 'São Paulo');
  assert.deepEqual(a.hoje, { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' });
  assert.match(f.pedidos[0].url, /latitude=-23\.55&longitude=-46\.63/);
  assert.equal(f.pedidos[0].o.metodo, 'GET');
  await tempo.previsao('São Paulo');
  assert.equal(f.pedidos.length, 1, 'do cache');
  agora += T.CACHE_MS + 1;
  await tempo.previsao('São Paulo');
  assert.equal(f.pedidos.length, 2, 'o cache venceu');
  await assert.rejects(tempo.previsao('Campinas'), /fora da lista/);
  await assert.rejects(tempo.previsao('https://evil.example/'), /fora da lista/);
  assert.equal(f.pedidos.length, 2, 'cidade fora da lista: nenhum pedido');
  assert.equal(tempo.cidades().length, 27);
});

test('a previsão: o código recusado (HTTP 400) pede de novo sem ele; sem rede e resposta estragada viram erro claro', async () => {
  const f = falso([{ status: 400, ok: false, texto: '{"error":true}' }, ok({ daily: { temperature_2m_max: [30, 31], temperature_2m_min: [20, 21], precipitation_probability_max: [10, 20] } })]);
  const p = await T.criarTempo({ http: f.http }).previsao('Recife');
  assert.equal(p.hoje.condicao, '');
  assert.equal(p.hoje.max, 30);
  assert.ok(!new URL(f.pedidos[1].url).searchParams.get('daily').includes('weather_code'));
  const semRede = { status: 0, ok: false, erro: 'ECONNREFUSED' };
  const comProblema = { status: 503, ok: false, texto: '' };
  await assert.rejects(T.criarTempo({ http: falso([semRede, semRede]).http }).previsao('Recife'), /sem conexão/);
  await assert.rejects(T.criarTempo({ http: falso([comProblema, comProblema]).http }).previsao('Recife'), /HTTP 503/);
  // v0.115.0: um tropeço ganha mais uma tentativa; uma recusa, não
  for (const tropeco of [semRede, comProblema]) assert.equal((await T.criarTempo({ http: falso([tropeco, ok(RESPOSTA)]).http }).previsao('Recife')).cidade, 'Recife');
  const recusa = falso([{ status: 429, ok: false, texto: '' }, ok(RESPOSTA)]);
  await assert.rejects(T.criarTempo({ http: recusa.http }).previsao('Recife'), /HTTP 429/);
  await assert.rejects(T.criarTempo({ http: falso([ok('{estragado')]).http }).previsao('Recife'), /estragada/);
});

test('v0.114.0: qualquer cidade: procurar pelo nome (com o estado), escolher, e a previsão é a daquele lugar', async () => {
  const f = openMeteoFalso();
  const tempo = T.criarTempo(f);
  const [achada, ...outras] = await tempo.procurar('Santa Cruz, RN');
  assert.deepEqual([achada, outras.length], [{ nome: 'Santa Cruz', onde: 'Rio Grande do Norte, Brasil', lat: -6.23, lon: -36.02 }, 0], 'com o estado dito, só a dele');
  const u = new URL(f.pedidos[0]);
  assert.equal(u.origin, 'https://geocoding-api.open-meteo.com');
  assert.deepEqual(Object.fromEntries(u.searchParams), { name: 'Santa Cruz', count: '100', language: 'pt', format: 'json' }, 'sai só o nome');
  assert.deepEqual((await tempo.procurar('santa cruz')).map((l) => l.onde), ['Rio Grande do Norte, Brasil', 'Pernambuco, Brasil', 'Rio Grande do Sul, Brasil'], 'sem o estado: as de nome igual primeiro');
  // uma capital vem da nossa lista, mesmo sem internet
  f.foraDoAr = true;
  assert.deepEqual(await tempo.procurar('São Paulo'), [{ nome: 'São Paulo', onde: 'São Paulo, Brasil', lat: -23.55, lon: -46.63 }]);
  await assert.rejects(tempo.procurar('Campinas'), /sem conexão/);
  assert.deepEqual(await tempo.achar('sao paulo'), { nome: 'São Paulo', onde: '', lat: -23.55, lon: -46.63 });
  f.foraDoAr = false;
  // o --cidade de um comando: a mais provável com o nome escrito, ou o aviso de como dizer melhor
  assert.equal((await tempo.achar('santa cruz, pe')).onde, 'Pernambuco, Brasil');
  await assert.rejects(tempo.achar('Lugar \u001bNenhum'), (e) => e.status === 404 && e.message === 'não achei a cidade "Lugar  Nenhum": confira o nome, ou diga o estado junto (Santa Cruz, RN)');

  f.pedidos.length = 0;
  const p = await tempo.previsao({ ...achada, lat: -6.22944 });
  assert.deepEqual([p.cidade, p.hoje.max, p.hoje.condicao], ['Santa Cruz', 31, 'parcialmente nublado']);
  assert.match(f.pedidos[0], /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=-6\.23&longitude=-36\.02&/);
  assert.equal((await tempo.previsao({ nome: 'Casa da vó', lat: -6.23, lon: -36.02 })).cidade, 'Casa da vó', 'o mesmo lugar com outro nome: o cache serve, e o nome é o da pessoa');
  assert.equal(f.pedidos.length, 1);
  // o cache guarda no máximo 50 lugares: o mais antigo sai
  for (let i = 0; i < 50; i++) await tempo.previsao({ nome: `L${i}`, lat: i, lon: i });
  assert.equal(f.pedidos.length, 51);
  await tempo.previsao({ nome: 'L49', lat: 49, lon: 49 });
  assert.equal(f.pedidos.length, 51, 'o último ainda está guardado');
  await tempo.previsao(achada);
  assert.equal(f.pedidos.length, 52, 'o primeiro saiu');
});

test('v0.114.0: o lugar que a página guardou é conferido de novo: nome limpo, latitude e longitude que existem', async () => {
  assert.deepEqual(T.lerLugar({ nome: `  Santa\u0007 \u202eCruz\n${'x'.repeat(200)}`, lat: -6.22944, lon: -36.02278, onde: 'x' }), { nome: `Santa Cruz ${'x'.repeat(69)}`, lat: -6.23, lon: -36.02 });
  const semTexto = { toString: null, valueOf: null };
  const ruins = [null, 7, 'Recife', [], {}, { nome: 'x' }, { nome: '', lat: 1, lon: 1 }, { nome: 'x', lat: '1', lon: 1 }, { nome: 'x', lat: 91, lon: 1 }, { nome: 'x', lat: 1, lon: -181 }, { nome: 'x', lat: NaN, lon: 1 }, { nome: 'x', lat: Infinity, lon: 1 }, { nome: semTexto, lat: 1, lon: 1 }, { nome: 'x', lat: semTexto, lon: 1 }];
  for (const r of ruins) assert.equal(T.lerLugar(r), null, String(ruins.indexOf(r)));
  const f = openMeteoFalso();
  const tempo = T.criarTempo(f);
  for (const lugar of ruins) assert.deepEqual([(await T.rota(tempo, { lugar })).status, f.pedidos.length], [400, 0]);
  for (const procurar of ['', ' a ', 'x'.repeat(61), 7, null, semTexto, ['Recife']]) assert.deepEqual([(await T.rota(tempo, { procurar })).status, f.pedidos.length], [400, 0]);
});

test('site: /api/tempo dá a lista das capitais, a previsão da escolhida e recusa outra cidade', async (t) => {
  const site = require('../src/site/servidor');
  const token = 'p'.repeat(32);
  const f = openMeteoFalso();
  const s = site.criarServidorSite({ token, tempo: T.criarTempo(f), chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, conversar: async () => ({ texto: '', historico: [] }) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const pedir = (corpo, comToken = true) => new Promise((resolve, reject) => {
    const dados = Buffer.from(JSON.stringify(corpo));
    const req = http.request({ host: '127.0.0.1', port: porta, path: '/api/tempo', method: 'POST', headers: { host: `127.0.0.1:${porta}`, 'content-type': 'application/json', 'content-length': dados.length, ...(comToken ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
      let c = ''; res.on('data', (d) => { c += d; }); res.on('end', () => resolve({ status: res.statusCode, j: JSON.parse(c) }));
    });
    req.on('error', reject);
    req.end(dados);
  });
  assert.equal((await pedir({ cidade: 'Recife' }, false)).status, 401);
  const lista = await pedir({});
  assert.equal(lista.status, 200, 'sem cidade: a lista das capitais');
  assert.equal(lista.j.cidades.length, 27);
  assert.deepEqual(lista.j.cidades.find((c) => c.nome === 'São Paulo'), { nome: 'São Paulo', lat: -23.55, lon: -46.63 });
  assert.equal((await pedir({ cidade: '' })).status, 400);
  assert.equal((await pedir({ cidade: 42 })).status, 400);
  const r = await pedir({ cidade: 'Recife' });
  assert.equal(r.status, 200);
  assert.deepEqual({ cidade: r.j.cidade, hoje: r.j.hoje }, { cidade: 'Recife', hoje: { max: 31, min: 22, chuva: 40, condicao: 'parcialmente nublado' } });
  const fora = await pedir({ cidade: 'Atlântida' });
  assert.equal(fora.status, 400);
  assert.match(fora.j.erro, /fora da lista/);
  assert.equal((await pedir({ cidade: 'x'.repeat(200) })).status, 400);
  assert.equal(f.pedidos.length, 1);
  // v0.114.0: procurar outra cidade e pedir a previsão da escolhida
  const achadas = await pedir({ procurar: 'Santa Cruz, RN' });
  assert.deepEqual(achadas, { status: 200, j: { lugares: [{ nome: 'Santa Cruz', onde: 'Rio Grande do Norte, Brasil', lat: -6.23, lon: -36.02 }] } });
  assert.equal((await pedir({ lugar: achadas.j.lugares[0] })).j.cidade, 'Santa Cruz');
  assert.deepEqual((await pedir({ procurar: 'Lugar Nenhum' })).j, { lugares: [] });
  f.foraDoAr = true;
  assert.deepEqual(await pedir({ procurar: 'Campinas' }), { status: 502, j: { erro: 'sem conexão' } });
  assert.equal((await pedir({ lugar: { nome: 'x', lat: 1, lon: 1 } })).status, 502);
});
