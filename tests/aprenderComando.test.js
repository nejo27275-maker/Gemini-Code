'use strict';
// v0.107.0: "gemini-code aprender" e o "/aprender" do chat (src/aprenderCommands.js): o que cada um mostra, faz e recusa.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const CASA = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-aprender-cmd-'));
process.env.HOME = CASA;
process.env.USERPROFILE = CASA;
const { executar } = require('../src/aprenderCommands');
const { criar } = require('../src/aprender');
test.after(() => fs.rmSync(CASA, { recursive: true, force: true }));

const ARTIGO = { query: { pages: [{ title: 'Vulcão', extract: 'Um vulcão é uma estrutura geológica. '.repeat(20) }] } };
const ESTUDO = JSON.stringify({ fatos: ['Um vulcão expele lava, gases e cinzas.', 'O Kilauea fica no Havaí.', 'O magma vira lava quando chega à superfície.', 'O Krakatoa entrou em erupção em 1883.'], prova: Array.from({ length: 5 }, (_, n) => ({ p: `Pergunta ${n}?`, a: ['certa', 'errada um', 'errada dois', 'errada três'], certa: 0 })) });
/** Um comando atrás do outro no mesmo aprendizado; devolve as linhas e o código de cada um. */
function bancada(t, { perguntarFn = async () => null } = {}) {
  const pasta = path.join(fs.mkdtempSync(path.join(CASA, 'x-')), 'aprendizado');
  const aprendiz = criar({ pasta, perguntarFn, buscarFn: async (url) => (/list=search/.test(url) ? { query: { search: [{ title: 'Vulcão' }] } } : ARTIGO) });
  return async (texto, o = {}) => {
    const linhas = [];
    const r = await executar(texto, { aprendiz, mostrar: (l) => linhas.push(...l), cwd: CASA, ...o });
    return { ...r, linhas, tela: linhas.map((l) => l.texto).join('\n') };
  };
}
const codigoNaTela = (tela) => /^ {4}([a-z0-9]{4,}) {2}/m.exec(tela)[1];

test('vazio, ensinar, repetir, recusar, ver, editar, parar, voltar, desfazer e apagar, cada um com a sua resposta', async (t) => {
  const f = bancada(t);
  assert.match((await f('')).tela, /Ainda não aprendi nada com você[^]*Aprender: ligado; pergunta antes de estudar/);
  assert.deepEqual([(await f('que a loja fecha às segundas')).tela, (await f('a loja fecha às segundas')).tela], ['Aprendi: A loja fecha às segundas', 'Disso eu já sabia.']);
  const nao = await f('que a minha senha é girafa42');
  assert.deepEqual([nao.codigo, nao.linhas[0].nivel], [1, 'aviso']);
  assert.match(nao.tela, /^Não anotei: /);
  const ver = await f('lista');
  assert.match(ver.tela, /O que eu aprendi: 1 anotação; já usei 0 vezes[^]*Sobre você\n {4}[a-z0-9]{4} {2}A loja fecha às segundas/);
  const c = codigoNaTela(ver.tela);
  assert.equal((await f(`editar ${c}`)).tela, `Escreva o texto novo: gemini-code aprender editar ${c} O TEXTO NOVO`);
  assert.equal((await f(`editar ${c} a loja fecha aos domingos`)).tela, 'Corrigi. Agora é: a loja fecha aos domingos');
  assert.equal((await f(`parar ${c}`)).tela, 'Não uso mais: a loja fecha aos domingos');
  assert.match((await f('')).tela, /\(parada: não uso\)/);
  assert.equal((await f(`voltar ${c}`)).tela, 'Voltei a usar: a loja fecha aos domingos');
  assert.equal((await f('desfazer')).tela, 'Desfiz. Voltou a ser: A loja fecha às segundas');
  assert.equal((await f(`apagar ${c.toUpperCase()}`)).tela, 'Apaguei: A loja fecha às segundas');
  assert.deepEqual([(await f('desfazer')).tela, (await f('apagar zzzz')).tela, (await f('parar')).tela],
    ['Não há nada para desfazer.', 'Não achei a anotação zzzz. Os códigos: gemini-code aprender', 'Diga qual: gemini-code aprender parar CÓDIGO. Os códigos: gemini-code aprender']);
});

test('ligar, desligar e estudar sozinha; no chat, os exemplos dizem /aprender', async (t) => {
  const f = bancada(t);
  assert.match((await f('desligar')).tela, /desligado/);
  assert.match((await f('', { noChat: true })).tela, /Aprender: DESLIGADO[^]*Para ligar: \/aprender ligar/);
  assert.match((await f('ligar')).tela, /ligado/);
  assert.match((await f('sozinha on')).tela, /^Estudar: estuda sozinha o que não soube, quando a conversa está parada \(até 3 por dia\)\.$/);
  assert.match((await f('')).tela, /Aprender: ligado; estuda sozinha/);
  assert.match((await f('sozinha off')).tela, /^Estudar: não estuda\.$/);
  assert.equal((await f('parar-estudo')).tela, 'Não estou estudando nada agora.');
  assert.match((await f('ajuda')).tela, /^O que a IA aprendeu sozinha com você/);
});

test('estudar: diz em que passo está e o motivo de não guardar; sem uma IA aqui, diz isso', async (t) => {
  const sem = await bancada(t)('estudar vulcão');
  assert.equal(sem.codigo, 1);
  assert.equal(sem.tela, 'procurando uma fonte…\nlendo e anotando…\nEstudar precisa de uma IA com chave (o modelo do aparelho não dá conta).');
  // uma IA que acerta a prova só com as anotações
  const sabe = bancada(t, { perguntarFn: async (p) => {
    if (!/Responda à prova/.test(p.sistema)) return ESTUDO;
    return JSON.stringify({ respostas: [...p.texto.matchAll(/^([A-D])\) certa$/gm)].map((m) => (/anotações entre/.test(p.sistema) ? m[1] : '?')) });
  } });
  const r = await sabe('estudar vulcão');
  assert.match(r.tela, /^procurando uma fonte…\nlendo e anotando…\nfazendo a prova…\n/);
  assert.deepEqual([r.codigo, r.linhas[3].nivel], [0, 'ok'], r.tela);
  assert.match(r.tela, /fonte: Vulcão, https:\/\/pt\.wikipedia\.org\/wiki\/Vulc%C3%A3o$/);
  assert.match((await sabe('')).tela, /1 anotação \(1 estudo\)[^]*• O Kilauea fica no Havaí\.[^]*na prova: 0 de 5 antes, 5 depois/);
  const f = bancada(t, { perguntarFn: async () => { throw new Error('caiu'); } });
  const caiu = await f('estudar vulcão');
  assert.equal(caiu.codigo, 1);
  assert.doesNotMatch(caiu.tela, /undefined|\[object/);
  assert.match((await f('')).tela, /Ainda não aprendi nada/);
});

test('exportar cria um arquivo novo (nunca por cima, nem numa pasta protegida), e importar traz de volta; esquecer-tudo pergunta', async (t) => {
  const f = bancada(t);
  await f('que a loja fecha às segundas');
  assert.match((await f('exportar notas.json')).tela, /^Gravei em .*notas\.json$/);
  const arq = path.join(CASA, 'notas.json');
  assert.match(fs.readFileSync(arq, 'utf8'), /A loja fecha às segundas/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(arq).mode & 0o777, 0o600);
  assert.equal((await f('exportar notas.json')).tela, 'Já existe um arquivo notas.json: escolha outro nome');
  assert.match((await f(`exportar ${path.join(CASA, '.gemini-code', 'config.json')}`)).tela, /^Essa pasta é do próprio gemini-code/);
  const outro = bancada(t);
  assert.equal((await outro('importar notas.json')).tela, 'Entraram 1 de 1.');
  assert.equal((await outro('importar notas.json')).tela, 'Entraram 0 de 1 (as outras eu já tinha, ou não podem ser guardadas).');
  assert.match((await outro('importar nada.json')).tela, /^Não achei o arquivo nada\.json$/);
  assert.match((await outro('importar')).tela, /^Diga o arquivo/);
  assert.deepEqual([(await outro('esquecer-tudo')).tela, (await outro('esquecer-tudo', { perguntar: async () => 'n' })).tela], ['Nada foi apagado.', 'Nada foi apagado.']);
  let pergunta = '';
  assert.equal((await outro('esquecer tudo', { perguntar: async (p) => { pergunta = p; return 'S'; } })).tela, 'Esqueci tudo.');
  assert.match(pergunta, /\(1 anotação\)[^]*Não dá para desfazer/);
  assert.match((await outro('')).tela, /Ainda não aprendi nada/);
});
