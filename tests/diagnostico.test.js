'use strict';
// v0.104.0: "gemini-code diagnostico" (src/diagnostico.js) com o Gemini, as câmeras e o modo zap simulados: as medidas
// (primeiro pedaço e total, com o "Melhorar o pedido" quando ele entraria), as conferências das respostas, a imagem que
// vai de verdade (um PNG válido de uma cor), o que é pulado quando a primeira pergunta falha e o relatório sem a chave.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/diagnostico');

// montada aqui (uma chave falsa escrita inteira acende o scanner de segredos do próprio projeto)
const CHAVE = ['AIza', 'SyTESTE1234567890abcdefghijklmno'].join('');

/** Um relógio que só anda quando o falso Gemini "demora". */
function relogio() {
  let t = 1_000_000;
  return { agora: () => t, andar: (ms) => { t += ms; } };
}
const zapFalso = (o = {}) => () => ({ P: { lib: path.join(os.tmpdir(), 'nao-existe-zap-lib') }, lerRegras: () => ({ ligado: false, modo: 'todos', ...o }), temSessao: () => Boolean(o.sessao) });
const semCameras = () => ({ listar: () => [] });

function deps(rel, { responder, melhorarLigado = true, cfg = { apiKey: CHAVE, provider: 'gemini', model: 'gemini-3.6-flash' }, ...resto } = {}) {
  const pedidos = [];
  return {
    pedidos,
    d: {
      agora: rel.agora, sorte: () => 0, cfg: () => cfg, usaGemini: () => true,
      melhorarLigado: () => melhorarLigado,
      precisaMelhorar: (t) => t.length > 40,
      melhorar: async (t) => { rel.andar(700); return { texto: `${t} [melhorado]`, melhorado: 'x' }; },
      runOnce: async (texto, o) => {
        pedidos.push({ texto, o });
        return responder(texto, o, rel);
      },
      cameras: semCameras, zap: zapFalso(), prazoPerguntaMs: 5000, prazoCameraMs: 5000,
      ...resto,
    },
  };
}
const bom = (texto, o, rel) => {
  rel.andar(300);
  let r = 'Tudo bem!';
  if (/capital/.test(texto)) r = 'A capital da França é Paris.';
  if (/inverter/.test(texto)) r = '```js\nconst inverter = (s) => [...s].reverse().join("");\n```';
  if (/ehPrimo/.test(texto)) r = 'function ehPrimo(n) { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; }';
  if (o.imagens.length) r = 'vermelho';
  o.onText(r.slice(0, 5));
  rel.andar(900);
  o.onText(r.slice(5));
  return { text: r };
};

test('PNG de uma cor: assinatura, cabeçalho 32×32 RGB e os pixels da cor', () => {
  const png = D.pngDeUmaCor([220, 20, 20]);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.equal(png.readUInt32BE(16), 32);
  assert.equal(png.readUInt32BE(20), 32);
  const idat = png.indexOf('IDAT');
  const cru = zlib.inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  assert.equal(cru.length, 32 * (1 + 32 * 3));
  assert.deepEqual([...cru.subarray(1, 4)], [220, 20, 20]);
  assert.equal(png.toString('ascii', png.length - 8, png.length - 4), 'IEND');
});

test('mede o primeiro pedaço e o total pelo caminho do chat, sem ferramentas; o Melhorar só onde ele entraria', async () => {
  const rel = relogio();
  const { d, pedidos } = deps(rel, { responder: bom });
  const linhas = [];
  const res = await D.diagnosticar({ cameras: false }, { ...d, aoTestar: (r) => linhas.push(D.formatar(r)) });
  const por = Object.fromEntries(res.itens.map((i) => [i.nome, i]));
  // "Oi, tudo bem?" é curta: sem Melhorar; primeiro pedaço em 0,3 s, tudo em 1,2 s
  assert.equal(por['Conversa simples'].estado, 'ok');
  assert.deepEqual([por['Conversa simples'].medida.primeiraMs, por['Conversa simples'].medida.totalMs, por['Conversa simples'].medida.melhorarMs], [300, 1200, 0]);
  // o pedido de código passa pelo Melhorar (0,7 s) e isso entra no tempo de quem espera
  assert.deepEqual([por['Pedido de código'].medida.primeiraMs, por['Pedido de código'].medida.totalMs, por['Pedido de código'].medida.melhorarMs], [1000, 1900, 700]);
  assert.match(por['Pedido de código'].texto, /0,7 s disso no "Melhorar o pedido"/);
  // o código que a "IA" escreveu rodou de verdade, num processo isolado, e acertou os casos
  assert.match(por['Pedido de código'].texto, /o código gerado rodou e acertou 4 de 4 testes/);
  assert.match(por['Pedido de código 2'].texto, /acertou 6 de 6 testes/);
  assert.deepEqual(por['Pedido de código 2'].medida.testes, [{ passou: 6, total: 6 }]);
  assert.equal(por['Pergunta de fato'].medida.conferiu, true);
  for (const p of pedidos) { assert.deepEqual(p.o.allowedTools, []); assert.equal(p.o.maxSteps, 2); }
  // a imagem vai junto, sem Melhorar, e a cor é conferida
  const img = pedidos.find((p) => p.o.imagens.length);
  assert.equal(img.o.imagens[0].inlineData.mimeType, 'image/png');
  assert.equal(por['Imagem para o Gemini'].estado, 'ok');
  assert.match(por['Imagem para o Gemini'].texto, /viu a cor certa \(vermelho\)/);
  assert.equal(por['Câmeras'].estado, 'pulado');
  assert.equal(por['Modo zap'].estado, 'pulado');
  assert.equal(linhas.length, res.itens.length, 'cada linha sai assim que fica pronta');
  assert.equal(res.ambiente.chaveDoGemini, 'configurada');
  assert.ok(!JSON.stringify(res).includes(CHAVE));
});

test('a resposta que não confere vira aviso; várias vezes dão a mediana; o que não veio aos poucos é dito', async () => {
  const rel = relogio();
  let n = 0;
  const { d } = deps(rel, {
    melhorarLigado: false,
    responder: (texto, o) => {
      n++;
      rel.andar(n * 100);
      if (/capital/.test(texto)) return { text: 'Não sei.' };
      if (/ehPrimo/.test(texto)) return { text: 'function ehPrimo(n) { return n % 2 === 1; }' };
      return { text: 'function inverter(s) { return s.split("").reverse().join(""); }' };
    },
  });
  const res = await D.diagnosticar({ vezes: 3, imagem: false, cameras: false }, d);
  const fato = res.itens.find((i) => i.nome === 'Pergunta de fato');
  assert.equal(fato.estado, 'aviso');
  assert.match(fato.texto, /não passou na conferência/);
  assert.match(fato.texto, /mediana de 3 vezes/);
  assert.match(fato.texto, /veio inteira no fim/);
  assert.equal(fato.medida.totalMs, 500, 'as vezes 4, 5 e 6: a mediana é 0,5 s');
  // o código errado da IA é pego quando roda: aviso com os casos que falharam
  const primo = res.itens.find((i) => i.nome === 'Pedido de código 2');
  assert.equal(primo.estado, 'aviso');
  assert.match(primo.texto, /o código gerado acertou 3 de 6 testes \(\[2\] deu false \(esperado true\)/);
  assert.equal(res.itens.find((i) => i.nome === 'Imagem para o Gemini').estado, 'pulado');
  assert.equal(await D.diagnosticar({ vezes: 99, imagem: false, cameras: false }, deps(relogio(), { responder: bom }).d).then((r) => r.itens[0].medida.vezes), D.MAX_VEZES);
});

test('a primeira pergunta falhou: as outras e a imagem são puladas (não gastam a cota à toa); sem chave, uma linha só', async () => {
  const rel = relogio();
  const { d, pedidos } = deps(rel, { responder: () => { throw new Error(`[Gemini] chave recusada ${CHAVE}`); } });
  const res = await D.diagnosticar({ cameras: false }, d);
  assert.equal(pedidos.length, 1);
  assert.deepEqual(res.itens.map((i) => [i.nome, i.estado]).slice(0, 5), [['Conversa simples', 'falhou'], ['Pergunta de fato', 'pulado'], ['Pedido de código', 'pulado'], ['Pedido de código 2', 'pulado'], ['Imagem para o Gemini', 'pulado']]);
  assert.ok(!res.itens[0].texto.includes(CHAVE), 'a chave sai até de uma mensagem de erro');

  const sem = deps(relogio(), { responder: bom, cfg: { provider: 'gemini' } });
  const r2 = await D.diagnosticar({ cameras: false }, sem.d);
  assert.equal(sem.pedidos.length, 0);
  assert.equal(r2.itens[0].nome, 'Chave do Gemini');
  assert.match(D.formatar(r2.itens[0]), /→ pegue uma grátis/);
  assert.equal(r2.ambiente.chaveDoGemini, 'não configurada');
});

test('câmeras: só as cadastradas e liberadas, um quadro de cada (até 4); o erro de uma não derruba as outras', async () => {
  const testadas = [];
  const sistema = {
    listar: () => [
      { id: 'a', nome: 'Portão', consentida: true }, { id: 'b', nome: 'Sala', consentida: false },
      { id: 'c', nome: 'Quintal', consentida: true }, { id: 'd', nome: 'Garagem', consentida: true },
    ],
    testar: async (id, o) => {
      testadas.push([id, o.timeoutMs]);
      if (id === 'c') return { ok: false, ms: 5000, erro: 'a câmera exige usuário e senha' };
      if (id === 'd') throw new Error('Câmera não cadastrada.');
      return { ok: true, ms: 1234, quadro: Buffer.from([1]) };
    },
  };
  const { d } = deps(relogio(), { responder: bom, cameras: () => sistema, zap: zapFalso({ ligado: true, modo: 'lista', sessao: true }) });
  const res = await D.diagnosticar({ imagem: false }, d);
  assert.deepEqual(testadas, [['a', 5000], ['c', 5000], ['d', 5000]], 'a Sala não foi liberada');
  const cams = res.itens.filter((i) => i.nome.startsWith('Câmera '));
  assert.deepEqual(cams.map((c) => [c.nome, c.estado]), [['Câmera Portão', 'ok'], ['Câmera Quintal', 'falhou'], ['Câmera Garagem', 'falhou']]);
  assert.match(cams[0].texto, /1,2 s/);
  const zap = res.itens.find((i) => i.nome === 'Modo zap');
  assert.equal(zap.estado, 'aviso', 'conectado mas sem a biblioteca');
  assert.match(zap.texto, /WhatsApp conectado neste aparelho; respostas ligadas, modo lista/);
});

test('relatório: .txt e .json 0600 na pasta, sem a chave, sem o texto das respostas; não sobrescreve', async () => {
  const pasta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gc-diag-')), 'diagnosticos');
  const { d } = deps(relogio(), { responder: (t, o, rel) => {
    rel.andar(50);
    if (o.imagens.length) return { text: 'vermelho' };
    o.onText('Paris é a resposta secreta');
    return { text: 'Paris é a resposta secreta' };
  } });
  const res = await D.diagnosticar({ cameras: false }, d);
  const arq = D.salvar(res, { pasta, chave: CHAVE });
  for (const f of [arq.txt, arq.json]) {
    const t = fs.readFileSync(f, 'utf8');
    assert.ok(!t.includes(CHAVE));
    assert.ok(!t.includes('resposta secreta'), 'o texto das respostas não vai para o relatório');
    if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  }
  const txt = fs.readFileSync(arq.txt, 'utf8');
  assert.match(txt, /^Diagnóstico do Gemini Code — /);
  assert.match(txt, /IA: gemini, modelo gemini-3\.6-flash; pensamento auto \(adaptativo\); Melhorar o pedido ligado; chave do Gemini configurada/);
  assert.match(txt, /✓ Conversa simples: primeira resposta em 0,1 s/);
  assert.match(txt, /Resumo: \d+ funcionando/);
  JSON.parse(fs.readFileSync(arq.json, 'utf8'));
  assert.throws(() => D.salvar(res, { pasta, chave: CHAVE }), /EEXIST/);
  fs.rmSync(path.dirname(pasta), { recursive: true, force: true });
});

test('rodarCodigo: isolado de verdade (sem arquivos, sem o ambiente), com prazo, e o que não é código vira erro', async () => {
  const [, , inv] = D.PERGUNTAS;
  assert.equal(D.codigoDaResposta('Aqui:\n```javascript\nconst a = 1;\n```\nfim'), 'const a = 1;');
  assert.equal(D.codigoDaResposta('const b = 2;'), 'const b = 2;');
  if (!D.flagDePermissao()) return; // Node antigo: o diagnóstico pula essa parte (e diz por quê)
  assert.deepEqual(await D.rodarCodigo('function inverter(s) { return [...s].reverse().join(""); }', inv), { passou: 4, total: 4, falhas: [] });
  const arquivo = await D.rodarCodigo('function inverter() { return require("fs").readFileSync(__filename, "utf8"); }', inv);
  assert.equal(arquivo.passou, 0);
  assert.match(arquivo.falhas[0], /Access to this API has been restricted|ERR_ACCESS_DENIED|not defined/);
  const ambiente = await D.rodarCodigo(`function inverter() { return process.env.HOME || 'vazio'; }`, inv);
  assert.match(ambiente.falhas[0], /deu "vazio"/, 'sem as variáveis do ambiente (nem a chave, se estivesse lá)');
  assert.deepEqual(await D.rodarCodigo('function inverter() { while (true) {} }', inv, { prazoMs: 800 }), { erro: 'o código não terminou em 1 s' });
  assert.match((await D.rodarCodigo('isto não é código', inv)).erro, /^o código não roda/);
  assert.match((await D.rodarCodigo('const outra = 1;', inv)).erro, /a função inverter não existe/);
});
