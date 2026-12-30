'use strict';
// v0.65.0: as conversas guardadas (como no ChatGPT) e os plugins — o armazenamento (lista, busca, título, renomear,
// fixar, apagar, o índice refeito, o corte do começo, o limite, a pasta protegida e secreta), o site (guardar a cada
// resposta, abrir uma antiga com o aliado e as fotos dela, nova, exportar, apagar a aberta, nunca no meio de uma
// resposta), os comandos "conversas" e "plugins", e os plugins (o catálogo cobre todas as ferramentas sob demanda, o
// sensível só liga com o "sim", desligar não mexe nas outras, os conectores sem segredo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-conversas-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const C = require('../src/conversas');
const config = require('../src/config');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const fala = (t) => ({ role: 'user', parts: [{ text: t }] });
const resposta = (t) => ({ role: 'model', parts: [{ text: t }] });
const nova = (o = {}) => C.criarStore({ pasta: fs.mkdtempSync(path.join(HOME, 'st-')), ...o });

// ---------------------------------------------------------------------------
// O armazenamento
// ---------------------------------------------------------------------------
test('título: a primeira mensagem, cortada numa palavra, sem controles; vazio vira "Conversa"', () => {
  assert.equal(C.tituloDe('Oi'), 'Oi');
  assert.equal(C.tituloDe('  Me ajude\u202e a planejar   uma viagem\n'), 'Me ajude a planejar uma viagem');
  const longo = C.tituloDe('Quero montar um plano de estudos para o ENEM com matemática, redação e ciências da natureza');
  assert.ok(longo.endsWith('…') && longo.length <= 61, longo);
  assert.doesNotMatch(longo, / …$/);
  assert.equal(C.tituloDe(''), 'Conversa');
  assert.equal(C.tituloDe('\u0000\u0007'), 'Conversa');
});

test('guardar, listar (fixadas primeiro, depois a mais recente), buscar sem acento, renomear, fixar e apagar', () => {
  let t = 0;
  const s = nova({ agora: () => new Date(Date.UTC(2026, 10, 18, 12, 0, t++)) });
  const a = s.salvar(null, { historico: [fala('Receita de pão de queijo'), resposta('Claro')], titulo: 'Receita de pão de queijo' });
  const b = s.salvar(null, { historico: [fala('Treino de futebol'), resposta('Vamos')], titulo: 'Treino de futebol', aliado: 'treinador' });
  assert.match(a.id, C.ID_OK);
  assert.deepEqual(s.listar().map((e) => e.id), [b.id, a.id], 'a mais recente primeiro');
  // continuar a primeira: ela sobe, o título fica
  const a2 = s.salvar(a.id, { historico: [fala('Receita de pão de queijo'), resposta('Claro'), fala('e sem glúten?'), resposta('Também')] });
  assert.equal(a2.id, a.id);
  assert.equal(a2.titulo, 'Receita de pão de queijo');
  assert.equal(a2.mensagens, 2);
  assert.deepEqual(s.listar().map((e) => e.id), [a.id, b.id]);
  assert.equal(s.listar()[1].aliado, 'treinador');
  // buscar: título e o que a pessoa escreveu, sem acento e sem maiúscula
  assert.deepEqual(s.listar({ busca: 'GLUTEN' }).map((e) => e.id), [a.id]);
  assert.deepEqual(s.listar({ busca: 'futebol' }).map((e) => e.id), [b.id]);
  assert.deepEqual(s.listar({ busca: 'xadrez' }), []);
  // renomear (limpo; vazio recusado), fixar (vai para o topo)
  assert.equal(s.renomear(b.id, '  Treinos\u202e do sub-11 ').titulo, 'Treinos do sub-11');
  assert.throws(() => s.renomear(b.id, '   '), /não pode ficar vazio/);
  assert.equal(s.fixar(b.id).fixada, true);
  assert.deepEqual(s.listar().map((e) => e.id), [b.id, a.id], 'a fixada primeiro');
  assert.equal(s.fixar(b.id, false).fixada, false);
  // abrir: o histórico inteiro
  assert.equal(s.abrir(a.id).historico.length, 4);
  assert.throws(() => s.abrir('../../etc/passwd'), (e) => e.status === 400);
  assert.throws(() => s.abrir('c_aaaaaaa_00000000'), (e) => e.status === 404);
  // apagar
  assert.equal(s.apagar(a.id), true);
  assert.throws(() => s.apagar(a.id), (e) => e.status === 404);
  assert.deepEqual(s.listar().map((e) => e.id), [b.id]);
  // os arquivos: 0600, na pasta
  const arq = path.join(s.pasta(), `${b.id}.json`);
  conferirModo(arq, 0o600);
  conferirModo(path.join(s.pasta(), 'indice.json'), 0o600);
});

test('a memória do último veredito do conselho (v0.91.0): guardada com a conversa, conferida, e fica ao continuar, renomear e fixar', () => {
  const Cn = require('../src/site/publico/conselho-nucleo');
  const s = nova();
  const ideia = 'Um aplicativo que avisa quando o ônibus está chegando no ponto.';
  const md = '## 👥 Conselho: 🟡 Vale, com mudanças\n\n**Nota do conselho: 7 de 10**';
  const memoria = { nota: 7, veredito: 'vale-com-mudancas', md, objetivo: 'outro', ideia, pedido: Cn.validarPedido(null), mudancas: ['começar por uma linha'], perguntas: ['onde?'] };
  const h = [fala(`Conselho: ${ideia}`), resposta(md)];
  const e = s.salvar(null, { historico: h, titulo: 'Conselho', conselho: memoria });
  assert.deepEqual(s.abrir(e.id).conselho, Cn.lerMemoria(memoria), 'guardada já conferida');
  // continuar sem dizer nada do conselho: a memória fica
  s.salvar(e.id, { historico: [...h, fala('e agora?'), resposta('teste primeiro')] });
  assert.deepEqual(s.abrir(e.id).conselho, Cn.lerMemoria(memoria));
  // renomear e fixar não mexem nela
  s.renomear(e.id, 'Ônibus');
  s.fixar(e.id);
  assert.deepEqual(s.abrir(e.id).conselho, Cn.lerMemoria(memoria));
  // null tira; uma memória estragada não é guardada (e a que estava sai: o código mandou trocar)
  s.salvar(e.id, { historico: h, conselho: null });
  assert.equal(s.abrir(e.id).conselho, undefined);
  s.salvar(e.id, { historico: h, conselho: memoria });
  s.salvar(e.id, { historico: h, conselho: { ...memoria, nota: 99 } });
  assert.equal(s.abrir(e.id).conselho, undefined, 'a nota fora de 0 a 10 não entra');
  for (const ruim of ['texto', [], { ...memoria, objetivo: 'negocio' }, { ...memoria, md: '' }]) {
    const x = s.salvar(null, { historico: h, titulo: 'x', conselho: ruim });
    assert.equal(s.abrir(x.id).conselho, undefined, JSON.stringify(ruim).slice(0, 60));
  }
  // o arquivo da conversa não guarda nada além dos campos conferidos
  const outra = s.salvar(null, { historico: h, titulo: 'y', conselho: { ...memoria, extra: 'fora', mudancas: ['a\u202e', 'b'] } });
  const lida = s.abrir(outra.id).conselho;
  assert.equal(lida.extra, undefined);
  assert.deepEqual(lida.mudancas, ['a', 'b']);
});

test('o índice estragado ou apagado é refeito dos arquivos; um arquivo ruim fica de fora', () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('um'), resposta('1')], titulo: 'um' });
  const b = s.salvar(null, { historico: [fala('dois'), resposta('2')], titulo: 'dois' });
  fs.writeFileSync(path.join(s.pasta(), 'indice.json'), '{ estragado');
  fs.writeFileSync(path.join(s.pasta(), 'c_zzzzzzz_00000000.json'), '{"id":"c_zzzzzzz_00000000","historico":"não é lista"}');
  assert.deepEqual(s.listar().map((e) => e.id).sort(), [a.id, b.id].sort());
  fs.rmSync(path.join(s.pasta(), 'indice.json'));
  assert.equal(s.listar().length, 2);
  assert.ok(fs.existsSync(path.join(s.pasta(), 'indice.json')), 'regravado');
});

test('grande demais: o começo sai por mensagens inteiras (nunca no meio de uma ferramenta), com o aviso', () => {
  const grande = 'x'.repeat(4000);
  const h = [];
  for (let i = 0; i < 30; i++) {
    h.push(fala(`pergunta ${i} ${grande}`));
    h.push({ role: 'model', parts: [{ functionCall: { name: 'read_file', args: { path: 'a' } } }] });
    h.push({ role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { r: grande } } }] });
    h.push(resposta(`resposta ${i}`));
  }
  const { historico, cortada } = C.encurtar(h, 60000);
  assert.equal(cortada, true);
  assert.ok(Buffer.byteLength(JSON.stringify(historico)) <= 60000 + 500);
  assert.equal(historico[0].parts[0].text, C.AVISO_CORTE);
  assert.equal(historico[1].role, 'model');
  assert.equal(historico[2].role, 'user');
  assert.match(historico[2].parts[0].text, /^pergunta \d+/, 'o novo começo é uma fala da pessoa');
  assert.match(historico[historico.length - 1].parts[0].text, /resposta 29/, 'o fim fica');
  assert.deepEqual(C.encurtar(h.slice(0, 4), 10 * 1024 * 1024), { historico: h.slice(0, 4), cortada: false });
});

test('o limite de conversas: as mais antigas não fixadas saem (a fixada fica)', () => {
  let t = 0;
  const s = nova({ maxConversas: 3, agora: () => new Date(Date.UTC(2026, 0, 1, 0, 0, t++)) });
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(s.salvar(null, { historico: [fala(`c${i}`), resposta('ok')], titulo: `c${i}` }).id);
  s.fixar(ids[0]);
  s.salvar(null, { historico: [fala('c3'), resposta('ok')], titulo: 'c3' });
  const ficaram = s.listar().map((e) => e.titulo);
  assert.deepEqual(ficaram, ['c0', 'c3', 'c2'], 'a c1 (a mais antiga não fixada) saiu');
  assert.equal(fs.existsSync(path.join(s.pasta(), `${ids[1]}.json`)), false);
});

test('a exibição e o Markdown (v0.101.0): as fotos que a pessoa mandou aparecem na fala dela (também uma fala só de fotos), sem repetir; o exportado diz "(foto: nome)"', () => {
  const N = require('../src/site/publico/conversas-nucleo');
  const foto = (n) => ({ foto: { id: `foto_${n}`, nome: `f${n}.jpg` } });
  const midiaDe = (p) => (p.foto ? { id: p.foto.id, nome: p.foto.nome, midia: 'imagem', tamanho: 1 } : null);
  const cartao = (n) => ({ id: `foto_${n}`, nome: `f${n}.jpg`, midia: 'imagem', tamanho: 1 });
  const h = [
    { role: 'user', parts: [foto(1), foto(1), foto(2), { text: 'o que tem aqui?' }] },
    resposta('Um gato e um cachorro.'),
    { role: 'user', parts: [foto(3)] }, // só a foto
    resposta('Uma praia.'),
    fala('valeu'),
    resposta('De nada!'),
  ];
  // sem midiaDe (o site do celular, que põe os anexos depois): a fala só de foto não é fala
  assert.deepEqual(N.paraExibicao(h).map((m) => m.texto), ['o que tem aqui?', 'Um gato e um cachorro.\n\nUma praia.', 'valeu', 'De nada!']);
  const com = N.paraExibicao(h, { midiaDe });
  assert.deepEqual(com, [
    { quem: 'voce', texto: 'o que tem aqui?', midias: [cartao(1), cartao(2)] },
    { quem: 'agente', texto: 'Um gato e um cachorro.' },
    { quem: 'voce', texto: '', midias: [cartao(3)] },
    { quem: 'agente', texto: 'Uma praia.' },
    { quem: 'voce', texto: 'valeu' },
    { quem: 'agente', texto: 'De nada!' },
  ]);
  // o texto não passa pelo midiaDe, e um midiaDe que devolve lixo não quebra nem mostra nada
  for (const e of [null, 'foto_9', 7, { id: 7 }, { nome: 'x.jpg' }]) {
    const r = N.paraExibicao([{ role: 'user', parts: [foto(9), { text: 'e esta?' }] }, resposta('ok')], { midiaDe: () => e });
    assert.deepEqual(r[0], { quem: 'voce', texto: 'e esta?' });
  }
  assert.deepEqual(N.paraExibicao([{ role: 'user', parts: [foto(9)] }, resposta('ok')], { midiaDe: () => null }), [{ quem: 'agente', texto: 'ok' }]);
  // a falas da pessoa (a prévia e a busca da lista) não muda: uma fala só de foto não tem texto
  assert.deepEqual(N.falasDaPessoa(h), ['o que tem aqui?', 'valeu']);

  // o Markdown: as fotos na fala da pessoa ("(foto: nome)"); no celular, os vídeos e os áudios também
  const md = N.paraMarkdown({ titulo: 'Fotos', criadaEm: Date.UTC(2026, 11, 16, 12), aliado: null }, com);
  assert.match(md, /## Você\n\no que tem aqui\?\n\n\(foto: f1\.jpg\)\n\n\(foto: f2\.jpg\)\n\n## Gemini Code\n\nUm gato e um cachorro\.\n\n## Você\n\n\(foto: f3\.jpg\)\n\n## Gemini Code\n\nUma praia\.\n\n/);
  assert.doesNotMatch(md, /foto_[0-9]/, 'o id interno não vai');
  const md2 = N.paraMarkdown({ titulo: 'X', criadaEm: Date.UTC(2026, 11, 16, 12), aliado: null }, [
    { quem: 'voce', texto: 'olha', midias: [{ nome: 'v.mp4', midia: 'video' }, { nome: 'a.m4a', midia: 'audio' }, { nome: 'x.bin', midia: '__proto__' }, { nome: '', midia: 'imagem' }, null, { nome: 'linha\nnova.jpg', midia: 'imagem' }] },
  ]);
  assert.match(md2, /## Você\n\nolha\n\n\(vídeo: v\.mp4\)\n\n\(áudio: a\.m4a\)\n\n\(arquivo: x\.bin\)\n\n\(foto: linha nova\.jpg\)\n$/);
});

test('a exibição e o Markdown (v0.96.0): a imagem que uma ferramenta trouxe vai para a resposta do agente, sem repetir e no máximo 20, e o exportado diz só o nome', () => {
  const N = require('../src/site/publico/conversas-nucleo');
  const chamada = (id) => ({ role: 'model', parts: [{ functionCall: { name: 'criar_imagem', args: { descricao: 'um gato' }, id } }] });
  const retorno = (id, ...midias) => ({ role: 'user', parts: midias.map((m) => ({ functionResponse: { name: 'criar_imagem', response: { resultado: 'ok' }, id }, ...(m ? { midia: m } : {}) })) });
  const img = (n) => ({ id: `img${n}`, nome: `imagem-${n}.png` });
  const midiaDe = (p) => (p.midia ? { id: p.midia.id, nome: p.midia.nome, midia: 'imagem' } : null);
  const h = [
    retorno('antes', img(0)), // um resultado sem uma resposta do agente antes dele: não vai para ninguém
    fala('faz um gato'),
    { role: 'model', parts: [{ text: 'Vou criar.' }, { functionCall: { name: 'criar_imagem', args: {}, id: 'c1' } }] },
    retorno('c1', img(1), img(1), null), // a mesma imagem duas vezes e uma parte sem imagem
    chamada('c2'),
    retorno('c2', img(2)),
    resposta('Pronto.'),
    fala('obrigado'),
    resposta('De nada!'),
  ];
  assert.deepEqual(N.paraExibicao(h), [
    { quem: 'voce', texto: 'faz um gato' },
    { quem: 'agente', texto: 'Vou criar.\n\nPronto.', ferramentas: ['criar_imagem'] },
    { quem: 'voce', texto: 'obrigado' },
    { quem: 'agente', texto: 'De nada!' },
  ], 'sem midiaDe: nenhuma imagem (como antes)');
  const com = N.paraExibicao(h, { midiaDe });
  assert.equal(com.length, 4);
  assert.deepEqual(com[1].midias, [{ id: 'img1', nome: 'imagem-1.png', midia: 'imagem' }, { id: 'img2', nome: 'imagem-2.png', midia: 'imagem' }], 'as duas, cada uma uma vez, na ordem');
  assert.equal('midias' in com[3], false, 'a resposta seguinte não herda as imagens');
  assert.equal('midias' in N.paraExibicao(h, { midiaDe: 'não é uma função' })[1], false);

  // no máximo 20 por resposta: as primeiras ficam
  const muitas = [fala('faz 25'), chamada('m'), retorno('m', ...Array.from({ length: 25 }, (_, i) => img(100 + i))), resposta('Feito.')];
  assert.equal(N.MAX_MIDIAS_POR_RESPOSTA, 20);
  assert.deepEqual(N.paraExibicao(muitas, { midiaDe })[1].midias.map((x) => x.id), Array.from({ length: 20 }, (_, i) => `img${100 + i}`));

  // o que o midiaDe devolver sem um id de texto fica de fora (nunca quebra a lista)
  for (const e of [null, 'img9', 7, { id: 7 }, { id: ['img9'] }, { nome: 'x.png' }]) {
    const r = N.paraExibicao([fala('x'), chamada('e'), retorno('e', img(9)), resposta('ok')], { midiaDe: () => e })[1];
    assert.equal('midias' in r, false, `midiaDe devolveu ${e === null ? 'null' : typeof e}`);
  }

  // o Markdown exportado: uma linha "(imagem: nome)" por imagem, o nome numa linha só, sem o id nem os bytes
  const md = N.paraMarkdown({ titulo: 'Gato', criadaEm: Date.UTC(2026, 11, 10, 12), aliado: null }, [
    { quem: 'voce', texto: 'faz um gato' },
    { quem: 'agente', texto: 'Pronto.', midias: [img(1), { id: 'img2', nome: 'foto\nnova\u0085.png' }, { id: 'img3', nome: '' }, null] },
    { quem: 'agente', texto: '', midias: [img(4)] },
    { quem: 'agente', texto: '' },
  ]);
  assert.match(md, /## Gemini Code\n\nPronto\.\n\n\(imagem: imagem-1\.png\)\n\n\(imagem: foto nova\.png\)\n\n## Gemini Code\n\n\(imagem: imagem-4\.png\)\n\n## Gemini Code\n\n\(usou ferramentas\)\n$/);
  assert.doesNotMatch(md, /img[0-9]/, 'o id interno não vai');
  assert.equal(C.paraMarkdown, N.paraMarkdown, 'o armazenamento exporta com o mesmo');
});

test('reações (v0.99.0): a chave de cada resposta vem do conteúdo (a pergunta, o texto, as ferramentas), não da posição', () => {
  const N = require('../src/site/publico/conversas-nucleo');
  const OK = N.CHAVE_RESPOSTA_OK;
  const agentes = (h, o = {}) => N.paraExibicao(h, { chaves: true, ...o }).filter((x) => x.quem === 'agente');
  assert.equal('chave' in N.paraExibicao([fala('oi'), resposta('Olá!')])[1], false, 'só quando pedida');
  // uma resposta com uma ferramenta no meio (ao vivo, uma pergunta de permissão ali divide a resposta em dois balões):
  // é uma resposta só, com uma chave só
  const h = [
    fala('oi'), resposta('Olá!'),
    fala('faz um site'),
    { role: 'model', parts: [{ text: 'Vou criar.' }, { functionCall: { name: 'write_file', args: {} } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'write_file', response: {} } }] },
    resposta('Pronto, que m' + 'erda de calor.'),
    fala('oi'), resposta('Olá!'),
  ];
  const chaves = agentes(h).map((x) => x.chave);
  assert.equal(chaves.length, 3);
  for (const c of chaves) assert.match(c, OK);
  assert.equal(new Set(chaves).size, 3, 'cada resposta com a sua');
  const [r0, n0] = chaves[0].split('.');
  const [r2, n2] = chaves[2].split('.');
  assert.equal(r0, r2, 'a mesma pergunta e a mesma resposta: o mesmo resumo');
  assert.deepEqual([n0, n2], ['0', '1'], '... contadas na ordem em que vieram');
  assert.notEqual(agentes([fala('olá'), resposta('Olá!')])[0].chave.split('.')[0], r0, 'a mesma resposta a outra pergunta: outra chave');
  assert.notEqual(agentes([fala('faz um site'), resposta('Vou criar.\n\nPronto, que m' + 'erda de calor.')])[0].chave, chaves[1], 'sem a ferramenta: outra chave');
  // a chave não muda com quantas a página mostra (as últimas 200), com o filtro de palavrões nem com o que vem depois
  assert.deepEqual(agentes(h, { max: 1 }).map((x) => x.chave), [chaves[2]]);
  const filtradas = agentes(h, { filtrar: true });
  assert.match(filtradas[1].texto, /m\*\*\*\*/, 'o texto mostrado é o filtrado');
  assert.deepEqual(filtradas.map((x) => x.chave), chaves, 'a chave é a mesma com e sem o filtro');
  assert.deepEqual(agentes(h.slice(0, 6)).map((x) => x.chave), chaves.slice(0, 2), 'chegar outra resposta não muda as de antes');
  // um aviso (o meio resumido) separa a pergunta da resposta que vem depois dele
  const comAviso = agentes([fala('oi'), { role: 'user', parts: [{ text: '[...histórico do meio da conversa foi omitido]' }] }, resposta('Olá!')]);
  assert.notEqual(comAviso[0].chave.split('.')[0], r0);
  // puro, igual sempre, e nada de fora quebra
  assert.equal(N.resumo53('abc'), N.resumo53('abc'));
  assert.notEqual(N.resumo53('abc'), N.resumo53('abd'));
  for (const x of ['', 'x'.repeat(100000), { toString: 1 }, null, 7]) assert.match(N.resumo53(x), /^[0-9a-z]{1,11}$/);
  const estranhas = N.marcarChaves([null, 7, 'x', { quem: 'agente', texto: { toString: 1 }, ferramentas: [{}, 'a'] }, { quem: 'agente' }]);
  assert.match(estranhas[3].chave, OK);
  assert.match(estranhas[4].chave, OK);
  assert.deepEqual(N.marcarChaves('não é lista'), 'não é lista');
  // o chat usa o mesmo formato (a página não carrega este núcleo)
  const chat = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'chat.js'), 'utf8');
  assert.ok(chat.includes(`const CHAVE_RESPOSTA_OK = ${OK.toString()};`), 'chat.js tem a mesma expressão do núcleo');
});

test('a pasta: protegida (o modelo não grava) e secreta (não lê); um link no lugar dela é recusado', () => {
  const pp = require('../src/tools/protectedPaths');
  const arq = path.join(config.CONVERSAS_DIR, 'c_aaaaaaa_00000000.json');
  assert.ok(pp.isProtected(arq));
  assert.ok(pp.isSecret(arq));
  assert.ok(pp.isSecret(path.join(config.CONVERSAS_DIR, 'indice.json')));
  const base = fs.mkdtempSync(path.join(HOME, 'link-'));
  fs.symlinkSync(fs.mkdtempSync(path.join(HOME, 'outro-')), path.join(base, 'conversas'));
  const s = C.criarStore({ pasta: path.join(base, 'conversas') });
  assert.throws(() => s.salvar(null, { historico: [fala('a'), resposta('b')], titulo: 'a' }), /não é uma pasta comum/);
});

// ---------------------------------------------------------------------------
// O site
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { metodo = 'POST', corpo, token, tipo = 'application/json', bruto } = {}) {
  return new Promise((resolve, reject) => {
    const dados = bruto || (corpo === undefined ? null : Buffer.from(JSON.stringify(corpo)));
    const req = http.request({
      host: '127.0.0.1', port: porta, path: caminho, method: metodo,
      headers: { host: `127.0.0.1:${porta}`, ...(dados ? { 'content-type': tipo, 'content-length': dados.length } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      const partes = [];
      res.on('data', (d) => partes.push(d));
      res.on('end', () => resolve({ status: res.statusCode, corpo: Buffer.concat(partes) }));
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}
async function subirSite(t, o = {}) {
  const site = require('../src/site/servidor');
  const token = 'c'.repeat(32);
  const pasta = fs.mkdtempSync(path.join(HOME, 'proj-'));
  const store = o.store || nova();
  const logs = [];
  const s = site.criarServidorSite({
    token, pasta, conversas: store, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, log: (m) => logs.push(m),
    conversar: o.conversar || (async (texto, op) => ({ texto: `eco: ${texto.split('\n')[0]}`, historico: [...op.historico, fala(texto), resposta(`eco: ${texto.split('\n')[0]}`)] })),
    ...(o.extra || {}),
  });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  const porta = s.servidor.address().port;
  const api = async (caminho, corpo = {}) => { const r = await pedir(porta, caminho, { corpo, token }); return { status: r.status, j: JSON.parse(r.corpo.toString('utf8')) }; };
  const conversa = async (texto, extra = {}) => {
    const r = await pedir(porta, '/api/conversa', { corpo: { texto, ...extra }, token });
    return r.corpo.toString('utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  };
  return { s, porta, token, pasta, store, api, conversa, logs };
}

test('site: cada resposta guarda a conversa (o evento "conversa"), nova começa outra e abrir volta para uma antiga', async (t) => {
  const { api, conversa, store } = await subirSite(t);
  assert.deepEqual((await api('/api/conversas/lista')).j, { conversas: [], atual: null });
  let evs = await conversa('Me ajude com a receita de bolo de cenoura');
  const ev1 = evs.find((e) => e.tipo === 'conversa');
  assert.match(ev1.id, C.ID_OK);
  assert.equal(ev1.titulo, 'Me ajude com a receita de bolo de cenoura');
  evs = await conversa('e a cobertura?');
  assert.equal(evs.find((e) => e.tipo === 'conversa').id, ev1.id, 'a mesma conversa');
  assert.equal(store.abrir(ev1.id).historico.length, 4);
  // v0.107.0: a versão é a hora da última mensagem guardada (a página compara ao voltar para a frente)
  const versao = evs.find((e) => e.tipo === 'conversa').versao;
  assert.equal(versao, store.abrir(ev1.id).atualizadaEm);
  assert.deepEqual((await api('/api/historico')).j.conversa, { id: ev1.id, titulo: ev1.titulo, versao });
  // nova conversa: a anterior fica na lista
  assert.equal((await api('/api/limpar')).j.ok, true);
  assert.equal((await api('/api/historico')).j.conversa, null);
  const ev2 = (await conversa('Plano de estudos')).find((e) => e.tipo === 'conversa');
  assert.notEqual(ev2.id, ev1.id);
  const lista = (await api('/api/conversas/lista')).j;
  assert.deepEqual(lista.conversas.map((e) => e.id), [ev2.id, ev1.id]);
  assert.equal(lista.atual, ev2.id);
  assert.equal(lista.conversas[1].mensagens, 2);
  // abrir a antiga: a tela volta com as falas dela
  const ab = (await api('/api/conversas/abrir', { id: ev1.id })).j;
  assert.deepEqual(ab.conversa, { id: ev1.id, titulo: ev1.titulo });
  const h = (await api('/api/historico')).j;
  assert.deepEqual(h.mensagens.map((m) => [m.quem, m.texto]), [['voce', 'Me ajude com a receita de bolo de cenoura'], ['agente', 'eco: Me ajude com a receita de bolo de cenoura'], ['voce', 'e a cobertura?'], ['agente', 'eco: e a cobertura?']]);
  // continuar a antiga: guarda nela
  await conversa('e para assar?');
  assert.equal(store.abrir(ev1.id).historico.length, 6);
  assert.equal((await api('/api/conversas/abrir', { id: 'c_nao_existe' })).status, 400);
  assert.equal((await api('/api/conversas/abrir', { id: 'c_aaaaaaa_00000000' })).status, 404);
});

// ---------------------------------------------------------------------------
// v0.107.0: outro programa (o widget do Android) escreve na mesma conversa
// ---------------------------------------------------------------------------
test('salvarTurno: o turno novo entra no fim do que está no disco quando outro programa escreveu no meio; sem mudança, grava como sempre', () => {
  const s = nova();
  const outro = C.criarStore({ pasta: s.pasta() });
  const a = s.salvarTurno(null, { historico: [fala('oi'), resposta('olá')], texto: 'oi', titulo: 'oi' });
  assert.equal(a.juntou, false);
  assert.equal(a.versao, s.versaoDe(a.entrada.id), 'a versão é a do arquivo que ele escreveu');
  // sem ninguém no meio: o histórico de quem chamou é o que fica
  const b = s.salvarTurno(a.entrada.id, { historico: [...a.historico, fala('e agora?'), resposta('agora sim')], texto: 'e agora?', versao: a.versao });
  assert.equal(b.juntou, false);
  assert.notEqual(b.versao, a.versao);
  // o outro programa leu a versão b e guardou o turno dele; o primeiro, que também leu a b, termina depois
  const lida = outro.abrir(a.entrada.id);
  const doOutro = outro.salvarTurno(a.entrada.id, { historico: [...lida.historico, fala('do widget'), resposta('resposta do widget')], texto: 'do widget', versao: b.versao });
  assert.equal(doOutro.juntou, false);
  const c = s.salvarTurno(a.entrada.id, {
    historico: [...b.historico, fala('do site\n\n[contexto]'), { role: 'model', parts: [{ functionCall: { name: 'read_file', args: {} } }] }, { role: 'user', parts: [{ functionResponse: { name: 'read_file', response: { r: 'x' } } }] }, resposta('resposta do site')],
    texto: 'do site', versao: b.versao, turnos: [{ texto: 'do site', sufixo: '', anexos: ['/x/a.png'], gerados: [] }],
  });
  assert.equal(c.juntou, true);
  assert.deepEqual(C.falasDaPessoa(s.abrir(a.entrada.id).historico), ['oi', 'e agora?', 'do widget', 'do site\n\n[contexto]']);
  assert.equal(s.abrir(a.entrada.id).historico.length, 10, 'com a ferramenta do turno');
  assert.equal(s.abrir(a.entrada.id).turnos.length, 1);
  assert.equal(s.abrir(a.entrada.id).titulo, 'oi', 'o título fica');
  // a fala não está como quem chamou disse (um hook mudou): vale a última fala da pessoa
  outro.salvarTurno(a.entrada.id, { historico: [...s.abrir(a.entrada.id).historico, fala('w2'), resposta('rw2')], texto: 'w2', versao: c.versao });
  s.salvarTurno(a.entrada.id, { historico: [...c.historico, fala('outra'), resposta('r outra')], texto: 'não é esta', versao: c.versao });
  assert.deepEqual(C.falasDaPessoa(s.abrir(a.entrada.id).historico).slice(-2), ['w2', 'outra']);
  // apagada no meio: vira uma conversa nova com o que a pessoa viu, em vez de sumir com a resposta
  outro.apagar(a.entrada.id);
  const d = s.salvarTurno(a.entrada.id, { historico: [fala('depois'), resposta('ok')], texto: 'depois', versao: c.versao, titulo: 'depois' });
  assert.notEqual(d.entrada.id, a.entrada.id);
  assert.equal(s.listar().length, 1);
});

test('a versão do arquivo muda a cada gravação (também renomear) e é null para o que não existe ou não é um id', () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('oi'), resposta('olá')], titulo: 'oi' });
  const v1 = s.versaoDe(a.id);
  assert.match(v1, /^\d+-\d+-\d+$/);
  s.renomear(a.id, 'Outro nome');
  assert.notEqual(s.versaoDe(a.id), v1);
  for (const x of ['c_aaaaaaa_00000000', '../indice', '', null, {}, undefined]) assert.equal(s.versaoDe(x), null);
});

test('as marcas: a conversa do widget fica lembrada; apagada, a marca não vale mais; só os nomes da lista', () => {
  const s = nova();
  assert.equal(s.marcada('widget'), null);
  const a = s.salvar(null, { historico: [fala('oi'), resposta('olá')], titulo: 'oi' });
  s.marcar('widget', a.id);
  assert.equal(C.criarStore({ pasta: s.pasta() }).marcada('widget'), a.id, 'outro programa também vê');
  conferirModo(path.join(s.pasta(), 'marcas.json'), 0o600);
  assert.equal(s.listar().length, 1, 'o arquivo das marcas não é uma conversa');
  fs.rmSync(path.join(s.pasta(), 'indice.json'));
  assert.equal(s.listar().length, 1, 'nem quando o índice é refeito');
  s.apagar(a.id);
  assert.equal(s.marcada('widget'), null);
  const b = s.salvar(null, { historico: [fala('b'), resposta('b')], titulo: 'b' });
  s.marcar('widget', b.id);
  s.marcar('widget', null);
  assert.equal(s.marcada('widget'), null);
  assert.throws(() => s.marcar('__proto__', b.id), /marca desconhecida/);
  assert.throws(() => s.marcar('widget', '../../x'), /inválido/);
  assert.equal(s.marcada('constructor'), null);
  // um arquivo estragado (ou plantado) não derruba nem vale
  for (const x of ['', '[]', '{"versao":1,"marcas":[]}', '{"versao":1,"marcas":{"widget":{"toString":1}}}', '{"versao":1,"marcas":{"widget":"../x"}}', '{"versao":2,"marcas":{"widget":"' + b.id + '"}}']) {
    fs.writeFileSync(path.join(s.pasta(), 'marcas.json'), x);
    assert.equal(s.marcada('widget'), null, x);
  }
});

test('duas gravações ao mesmo tempo (o site e o widget): nenhuma conversa some da lista; a trava de quem fechou no meio vence', async () => {
  const s = nova();
  s.salvar(null, { historico: [fala('base'), resposta('ok')], titulo: 'base' });
  const { spawn } = require('child_process');
  const codigo = `
    const C = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'conversas.js'))});
    const s = C.criarStore({ pasta: process.argv[1] });
    for (let i = 0; i < 15; i++) s.salvar(null, { historico: [{ role: 'user', parts: [{ text: process.argv[2] + i }] }, { role: 'model', parts: [{ text: 'ok' }] }], titulo: process.argv[2] + i });
  `;
  const filhos = ['a', 'b', 'c'].map((n) => new Promise((ok, falha) => {
    const p = spawn(process.execPath, ['-e', codigo, s.pasta(), n], { stdio: ['ignore', 'ignore', 'pipe'] });
    let erro = '';
    p.stderr.on('data', (x) => { erro += x; });
    p.on('close', (c) => (c === 0 ? ok() : falha(new Error(erro))));
  }));
  await Promise.all(filhos);
  const titulos = s.listar().map((e) => e.titulo).sort();
  assert.equal(titulos.length, 46, 'as 45 dos três programas e a de antes');
  assert.equal(new Set(titulos).size, 46);
  assert.equal(fs.existsSync(path.join(s.pasta(), '.trava')), false);
  // um programa que morreu com a trava na mão: depois de 10 s ela não vale mais
  fs.writeFileSync(path.join(s.pasta(), '.trava'), '');
  const velha = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(s.pasta(), '.trava'), velha, velha);
  const antes = Date.now();
  s.salvar(null, { historico: [fala('depois'), resposta('ok')], titulo: 'depois' });
  assert.ok(Date.now() - antes < 1000, 'não espera por uma trava velha');
  assert.equal(fs.existsSync(path.join(s.pasta(), '.trava')), false);
});

/** Roda `fn` como se fosse no Windows, com `trocas` no lugar de funções do fs. */
function noWindows(trocas, fn) {
  const antes = Object.getOwnPropertyDescriptor(process, 'platform');
  const reais = Object.fromEntries(Object.keys(trocas).map((n) => [n, fs[n]]));
  Object.defineProperty(process, 'platform', { ...antes, value: 'win32' });
  try { for (const [n, f] of Object.entries(trocas)) fs[n] = f(reais[n]); return fn(); } finally { Object.assign(fs, reais); Object.defineProperty(process, 'platform', antes); }
}
const recusa = (code) => Object.assign(new Error(`${code}: operation not permitted`), { code });

test('no Windows, a trava que o outro programa acabou de apagar ("sem permissão" por um instante) continua valendo: ninguém grava sem ela', () => {
  const s = nova();
  s.salvar(null, { historico: [fala('base'), resposta('ok')], titulo: 'base' });
  const trava = path.join(s.pasta(), '.trava');
  let recusadas = 0;
  let semTrava = 0;
  noWindows({
    openSync: (real) => (p, ...r) => { if (p === trava && recusadas < 4) { recusadas++; throw recusa('EPERM'); } return real(p, ...r); },
    renameSync: (real) => (de, para) => { if (!fs.existsSync(trava)) semTrava++; return real(de, para); },
  }, () => s.salvar(null, { historico: [fala('x'), resposta('ok')], titulo: 'x' }));
  assert.deepEqual([recusadas, semTrava], [4, 0]);
  assert.equal(s.listar().length, 2);
  assert.equal(fs.existsSync(trava), false);
});

test('a troca do arquivo: ocupado por um instante no Windows, ela espera; ocupado de vez, diz o erro e não deixa o temporário; nos outros sistemas, o erro sobe na hora', () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('base'), resposta('ok')], titulo: 'base' });
  let vezes = 0;
  noWindows({ renameSync: (real) => (de, para) => { if (vezes++ < 3) throw recusa(['EPERM', 'EACCES', 'EBUSY'][vezes - 1]); return real(de, para); } }, () => s.renomear(a.id, 'outro nome'));
  assert.equal(s.listar()[0].titulo, 'outro nome');
  const { trocarArquivo } = require('../src/trocarArquivo');
  const comecou = Date.now();
  noWindows({ renameSync: () => () => { throw recusa('EPERM'); } }, () => assert.throws(() => trocarArquivo('a', 'b', { esperaMs: 60 }), { code: 'EPERM' }));
  assert.ok(Date.now() - comecou < 1000);
  // nos outros sistemas (ou outro erro), sem esperar
  let uma = 0;
  noWindows({ renameSync: () => () => { uma++; throw recusa('ENOSPC'); } }, () => assert.throws(() => trocarArquivo('a', 'b'), { code: 'ENOSPC' }));
  assert.equal(uma, 1);
  assert.deepEqual(fs.readdirSync(s.pasta()).filter((n) => n.includes('.tmp-')), []);
});

test('uma conversa que ficou fora do índice aparece na lista (e volta para ele); a que não existe mais sai; um arquivo estragado não é relido a cada lista', () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('a'), resposta('ok')], titulo: 'a' });
  const b = s.salvar(null, { historico: [fala('b'), resposta('ok')], titulo: 'b' });
  const indice = path.join(s.pasta(), 'indice.json');
  const ler = () => JSON.parse(fs.readFileSync(indice, 'utf8')).conversas.map((e) => e.titulo).sort();
  // outro programa gravou o índice por cima, sem a b
  const d = JSON.parse(fs.readFileSync(indice, 'utf8'));
  fs.writeFileSync(indice, JSON.stringify({ ...d, conversas: d.conversas.filter((e) => e.id !== b.id) }));
  assert.deepEqual(s.listar().map((e) => e.titulo).sort(), ['a', 'b']);
  s.salvar(null, { historico: [fala('c'), resposta('ok')], titulo: 'c' });
  assert.deepEqual(ler(), ['a', 'b', 'c']);
  // apagada por fora
  fs.rmSync(path.join(s.pasta(), `${a.id}.json`));
  assert.deepEqual(s.listar().map((e) => e.titulo).sort(), ['b', 'c']);
  // um arquivo estragado, e um com o nome trocado: fora da lista, e lidos uma vez só
  fs.writeFileSync(path.join(s.pasta(), 'c_estragada_1.json'), '{ "versao": 1,');
  fs.copyFileSync(path.join(s.pasta(), `${b.id}.json`), path.join(s.pasta(), 'c_copia_1.json'));
  const lidos = [];
  const real = fs.readFileSync;
  fs.readFileSync = (p, ...r) => { lidos.push(path.basename(String(p))); return real(p, ...r); };
  try { for (let i = 0; i < 3; i++) assert.deepEqual(s.listar().map((e) => e.titulo).sort(), ['b', 'c']); } finally { fs.readFileSync = real; }
  assert.deepEqual(lidos.filter((n) => n !== 'indice.json').sort(), ['c_copia_1.json', 'c_estragada_1.json']);
});

test('apagar: se o disco não deixa, a pessoa fica sabendo e a conversa continua na lista (nunca some dela ficando no disco)', () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('a'), resposta('ok')], titulo: 'a' });
  const arquivo = path.join(s.pasta(), `${a.id}.json`);
  const real = fs.rmSync;
  fs.rmSync = (p, ...r) => { if (p === arquivo) throw recusa('EPERM'); return real(p, ...r); };
  try { assert.throws(() => s.apagar(a.id), { status: 409, message: /não consegui apagar.*continua na lista/ }); } finally { fs.rmSync = real; }
  assert.equal(s.listar().length, 1);
  assert.equal(fs.existsSync(path.join(s.pasta(), '.trava')), false, 'a trava sai mesmo com o erro');
  s.apagar(a.id);
  assert.deepEqual(fs.readdirSync(s.pasta()), ['indice.json']);
});

test('de verdade: outro programa com o arquivo aberto por um instante não impede a gravação', async () => {
  const s = nova();
  const a = s.salvar(null, { historico: [fala('base'), resposta('ok')], titulo: 'base' });
  // outro programa lê a lista sem parar (como o antivírus e outra janela do site); no Windows isso recusava a troca do arquivo
  const { spawn } = require('child_process');
  const leitor = spawn(process.execPath, ['-e', `const fs = require('fs'); const p = process.argv[1]; process.stdout.write('pronto'); const ate = Date.now() + 1500; while (Date.now() < ate) { try { const fd = fs.openSync(p, 'r'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3); fs.closeSync(fd); } catch { /* trocando */ } }`, path.join(s.pasta(), 'indice.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
  const saiu = new Promise((ok) => leitor.on('close', ok));
  await new Promise((ok) => leitor.stdout.once('data', ok));
  for (let i = 0; i < 25; i++) s.renomear(a.id, `nome ${i}`);
  assert.equal(s.listar()[0].titulo, 'nome 24');
  await saiu;
  assert.deepEqual(fs.readdirSync(s.pasta()).filter((n) => n.includes('.tmp-') || n === '.trava'), []);
});

test('site: o widget responde na conversa aberta — a página fica sabendo, a próxima fala continua de lá e nada se perde nos dois lados', async (t) => {
  let durante = null;
  const { api, conversa, store, s, porta, token } = await subirSite(t, {
    conversar: async (texto, op) => { if (durante) await durante(); return { texto: `eco: ${texto} (${op.historico.length})`, historico: [...op.historico, fala(texto), resposta(`eco: ${texto}`)] }; },
  });
  const ev1 = (await conversa('primeira')).find((e) => e.tipo === 'conversa');
  assert.equal(ev1.mudou, undefined);
  assert.deepEqual((await api('/api/conversas/versao')).j, { id: ev1.id, versao: ev1.versao, ocupado: false });
  // renomear não é mensagem nova
  await api('/api/conversas/renomear', { id: ev1.id, titulo: 'Outro nome' });
  assert.equal((await api('/api/conversas/versao')).j.versao, ev1.versao);
  // o widget (outro programa) guarda um turno
  const widget = C.criarStore({ pasta: store.pasta() });
  const responderNoWidget = (texto) => {
    const versao = widget.versaoDe(ev1.id);
    const c = widget.abrir(ev1.id);
    return widget.salvarTurno(ev1.id, { historico: [...c.historico, fala(texto), resposta(`widget: ${texto}`)], texto, versao });
  };
  responderNoWidget('pelo widget');
  const v = (await api('/api/conversas/versao')).j;
  assert.notEqual(v.versao, ev1.versao, 'a página fica sabendo que mudou');
  assert.deepEqual((await api('/api/historico')).j.mensagens.map((m) => m.texto), ['primeira', 'eco: primeira', 'pelo widget', 'widget: pelo widget']);
  // de novo, sem a página perguntar: a próxima fala já vai com o que o widget guardou
  responderNoWidget('mais uma');
  const evs = await conversa('segunda');
  assert.equal(evs.find((e) => e.tipo === 'resposta').texto, 'eco: segunda (6)', 'as seis mensagens de antes foram para a IA');
  assert.equal(evs.find((e) => e.tipo === 'conversa').mudou, true, 'a página lê a conversa de novo');
  // no meio de uma resposta do site
  durante = async () => { durante = null; responderNoWidget('no meio'); };
  const ev3 = (await conversa('terceira')).find((e) => e.tipo === 'conversa');
  assert.equal(ev3.mudou, true);
  const falas = ['primeira', 'pelo widget', 'mais uma', 'segunda', 'no meio', 'terceira'];
  assert.deepEqual(C.falasDaPessoa(store.abrir(ev1.id).historico), falas);
  assert.deepEqual((await api('/api/historico')).j.mensagens.filter((m) => m.quem === 'voce').map((m) => m.texto), falas);
  assert.equal((await conversa('quarta')).find((e) => e.tipo === 'conversa').mudou, undefined, 'sem nada de fora, nada a recarregar');
  // o endereço do "Abrir no chat"
  assert.equal(s.endereco('/chat', { conversa: ev1.id }), `http://127.0.0.1:${porta}/chat#t=${token}&c=${ev1.id}`);
  for (const ruim of ['x', '../a', `${ev1.id}&t=1`, {}, null]) assert.equal(s.endereco('/chat', { conversa: ruim }), `http://127.0.0.1:${porta}/chat#t=${token}`);
  assert.equal(s.endereco('/xadrez', { conversa: ev1.id }), `http://127.0.0.1:${porta}/xadrez#t=${token}`);
});

test('site: a chave de cada resposta (v0.99.0) vai no evento "conversa" e volta igual no histórico, ao recarregar e ao reabrir', async (t) => {
  const N = require('../src/site/publico/conversas-nucleo');
  // a resposta de "site" tem uma ferramenta no meio (ao vivo, a página mostra dois balões; o histórico junta num só)
  const conversar = async (texto, op) => {
    const meio = texto === 'faz um site'
      ? [{ role: 'model', parts: [{ text: 'Vou criar.' }, { functionCall: { name: 'write_file', args: {} } }] }, { role: 'user', parts: [{ functionResponse: { name: 'write_file', response: {} } }] }, resposta('Pronto.')]
      : [resposta(texto === 'oi' ? 'Olá!' : `eco: ${texto}`)];
    return { texto: 'ok', historico: [...op.historico, fala(texto), ...meio] };
  };
  const { api, conversa } = await subirSite(t, { conversar });
  const chaveDe = async (texto) => (await conversa(texto)).find((e) => e.tipo === 'conversa').resposta;
  const k = [await chaveDe('oi'), await chaveDe('faz um site'), await chaveDe('oi')];
  for (const c of k) assert.match(c, N.CHAVE_RESPOSTA_OK);
  assert.equal(new Set(k).size, 3, 'a mesma pergunta e a mesma resposta duas vezes: chaves diferentes');
  const doHistorico = async () => (await api('/api/historico')).j.mensagens.filter((m) => m.quem === 'agente').map((m) => m.chave);
  assert.deepEqual(await doHistorico(), k, 'recarregar a página: as mesmas chaves');
  const id = (await api('/api/historico')).j.conversa.id;
  assert.equal((await api('/api/limpar')).j.ok, true);
  assert.equal((await api('/api/conversas/abrir', { id })).status, 200);
  assert.deepEqual(await doHistorico(), k, 'reabrir a conversa: as mesmas chaves');
  // a resposta que não foi guardada (sem nada no histórico) não tem chave
  const { conversa: outra } = await subirSite(t, { conversar: async (texto, op) => ({ texto: '', historico: op.historico }) });
  const ev = (await outra('nada')).find((e) => e.tipo === 'conversa');
  assert.equal(ev, undefined);
});

test('site: renomear, fixar, buscar, exportar em Markdown e apagar a aberta (a tela vira nova)', async (t) => {
  const { api, conversa } = await subirSite(t);
  const id = (await conversa('Ideias de presente')).find((e) => e.tipo === 'conversa').id;
  assert.equal((await api('/api/conversas/renomear', { id, titulo: 'Presentes do Natal' })).j.conversa.titulo, 'Presentes do Natal');
  assert.equal((await api('/api/conversas/renomear', { id, titulo: '' })).status, 400);
  assert.equal((await api('/api/conversas/fixar', { id })).j.conversa.fixada, true);
  assert.equal((await api('/api/conversas/lista', { busca: 'natal' })).j.conversas.length, 1);
  assert.equal((await api('/api/conversas/lista', { busca: 'pizza' })).j.conversas.length, 0);
  const md = (await api('/api/conversas/exportar', { id })).j;
  assert.equal(md.titulo, 'Presentes do Natal');
  assert.match(md.markdown, /^# Presentes do Natal\n[\s\S]*## Você\n\nIdeias de presente\n\n## Gemini Code\n\neco: Ideias de presente\n$/);
  const ap = (await api('/api/conversas/apagar', { id })).j;
  assert.deepEqual(ap, { ok: true, eraAAtual: true });
  const h = (await api('/api/historico')).j;
  assert.deepEqual([h.mensagens.length, h.conversa], [0, null]);
  assert.equal((await api('/api/conversas/lista')).j.conversas.length, 0);
});

test('site: nunca trocar no meio de uma resposta; um erro ao guardar não estraga a resposta', async (t) => {
  let soltar;
  const lento = (texto, op) => new Promise((r) => { soltar = () => r({ texto: 'ok', historico: [...op.historico, fala(texto), resposta('ok')] }); });
  const { api, porta, token } = await subirSite(t, { conversar: lento });
  const pendente = pedir(porta, '/api/conversa', { corpo: { texto: 'demora' }, token });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await api('/api/conversas/abrir', { id: 'c_aaaaaaa_00000000' })).status, 409);
  soltar();
  await pendente;
  // o armazenamento falha: a resposta chega, sem o evento, e o log diz
  const quebrado = { listar: () => [], versaoDe: () => null, salvarTurno: () => { throw new Error('disco cheio'); }, abrir: () => { throw Object.assign(new Error('x'), { status: 404 }); } };
  const r2 = await subirSite(t, { store: quebrado });
  const evs = await r2.conversa('oi');
  assert.ok(evs.some((e) => e.tipo === 'resposta'));
  assert.ok(!evs.some((e) => e.tipo === 'conversa'));
  assert.ok(r2.logs.some((l) => /não deu para guardar a conversa: disco cheio/.test(l)));
});

test('site: a conversa guarda o aliado; abrir uma de outro aliado troca para ele (ou avisa, se ele sumiu)', async (t) => {
  const abertos = [];
  const fazer = (nome) => async (texto, op) => ({ texto: `${nome || 'geral'}: ok`, historico: [...op.historico, fala(texto), resposta(`${nome || 'geral'}: ok`)] });
  let existe = ['treinador'];
  const aliados = { listar: () => existe.map((nome) => ({ nome, descricao: '' })), abrir: (nome) => { abertos.push(nome); return { nome, conversar: fazer(nome), sugestoes: [] }; } };
  const { api, conversa, store } = await subirSite(t, { extra: { aliados } });
  assert.equal((await api('/api/aliado', { nome: 'treinador' })).j.aliado, 'treinador');
  const idT = (await conversa('treino de hoje')).find((e) => e.tipo === 'conversa').id;
  assert.equal(store.abrir(idT).aliado, 'treinador');
  assert.equal((await api('/api/historico')).j.conversa.id, idT);
  // trocar de aliado começa outra conversa
  await api('/api/aliado', { nome: null });
  assert.equal((await api('/api/historico')).j.conversa, null);
  const idG = (await conversa('oi')).find((e) => e.tipo === 'conversa').id;
  assert.equal(store.abrir(idG).aliado, null);
  // abrir a do treinador: volta para ele
  const ab = (await api('/api/conversas/abrir', { id: idT })).j;
  assert.equal(ab.aliado, 'treinador');
  assert.equal(abertos[abertos.length - 1], 'treinador');
  assert.match((await conversa('e amanhã?')).find((e) => e.tipo === 'resposta').texto, /^treinador:/);
  // o treinador sumiu: abre com o agente geral e avisa
  await api('/api/conversas/abrir', { id: idG });
  existe = [];
  const ab2 = (await api('/api/conversas/abrir', { id: idT })).j;
  assert.equal(ab2.aliado, null);
  assert.match(ab2.aviso, /não existe mais/);
});

test('site: sem a troca de aliado (o site aberto com um aliado), a conversa de outro é recusada com o caminho', async (t) => {
  const store = nova();
  const id = store.salvar(null, { historico: [fala('oi'), resposta('ok')], titulo: 'oi', aliado: 'treinador' }).id;
  const { api } = await subirSite(t, { store });
  const r = await api('/api/conversas/abrir', { id });
  assert.equal(r.status, 409);
  assert.match(r.j.erro, /aliado "treinador": abra o site com ele/);
});

test('site: a foto de uma conversa antiga volta (o caminho guardado, conferido de novo); a que sumiu fica de fora', async (t) => {
  const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c626001000000050001a5f645400000000049454e44ae426082', 'hex');
  const { api, porta, token, store, conversa } = await subirSite(t);
  const env = JSON.parse((await pedir(porta, '/api/enviar?nome=foto.png', { token, tipo: 'image/png', bruto: PNG })).corpo.toString('utf8'));
  assert.ok(env.id, JSON.stringify(env));
  const id = (await conversa('veja esta foto', { anexos: [env.id] })).find((e) => e.tipo === 'conversa').id;
  const guardada = store.abrir(id);
  assert.equal(guardada.turnos.length, 1);
  assert.match(guardada.turnos[0].anexos[0], /midia-recebida[/\\].+\.png$/, 'o caminho, não o id desta execução');
  await api('/api/limpar');
  await api('/api/conversas/abrir', { id });
  const msgs = (await api('/api/historico')).j.mensagens;
  assert.equal(msgs[0].texto, 'veja esta foto');
  assert.equal(msgs[0].midias.length, 1);
  const midia = await pedir(porta, '/api/midia', { corpo: { id: msgs[0].midias[0].id }, token });
  assert.equal(midia.status, 200);
  assert.deepEqual(midia.corpo.subarray(0, 8), PNG.subarray(0, 8));
  // a foto foi apagada do disco: a conversa abre sem ela
  fs.rmSync(guardada.turnos[0].anexos[0]);
  await api('/api/limpar');
  await api('/api/conversas/abrir', { id });
  assert.equal((await api('/api/historico')).j.mensagens[0].midias, undefined);
});

// ---------------------------------------------------------------------------
// Os plugins
// ---------------------------------------------------------------------------
test('plugins: o catálogo cobre cada ferramenta sob demanda uma vez; ligar entra no chat comum, desligar só tira as do plugin', async () => {
  const P = require('../src/plugins');
  const tools = require('../src/tools');
  const todas = P.CATALOGO.flatMap((p) => p.ferramentas);
  assert.deepEqual([...todas].sort(), [...tools.nomesSobDemanda()].sort());
  assert.equal(new Set(todas).size, todas.length, 'cada ferramenta num plugin só');
  for (const p of P.CATALOGO) assert.ok(!p.sensivel || p.aviso, `${p.id}: o sensível explica o que muda`);
  for (const id of ['saude', 'camera', 'redes', 'computador', 'telefone', 'biblia_plano']) assert.equal(P.CATALOGO.find((p) => p.id === id).sensivel, true, id);
  // num config de mentira
  let cfg = { ferramentasExtras: ['compras', 'naoExiste'] };
  const io = { loadConfig: () => cfg, saveConfig: (x) => { cfg = { ...cfg, ...x }; } };
  assert.equal(P.lista(io).find((p) => p.id === 'compras').ligado, true);
  assert.equal(P.ligar('xadrez', true, io).ligado, true);
  assert.deepEqual(cfg.ferramentasExtras, ['compras', 'naoExiste', 'xadrez']);
  assert.throws(() => P.ligar('camera', true, io), (e) => e.precisaConfirmar === true && /Cada foto/.test(e.message));
  assert.equal(P.ligar('camera', true, { ...io, confirmado: true }).ligado, true);
  assert.equal(P.ligar('saude', true, { ...io, confirmado: true }).ligado, true);
  assert.deepEqual(cfg.ferramentasExtras.slice(-2), ['saude_registrar', 'saude_consultar']);
  cfg.ferramentasExtras = cfg.ferramentasExtras.filter((x) => x !== 'saude_consultar');
  assert.equal(P.lista(io).find((p) => p.id === 'saude').parcial, true, 'metade ligada');
  P.ligar('saude', false, io);
  assert.deepEqual(cfg.ferramentasExtras, ['compras', 'naoExiste', 'xadrez', 'camera', 'camera_ip'], 'desligar saúde preserva o plugin de câmera');
  assert.equal(P.ligar('camera', false, io).ligado, false, 'desligar um sensível não pede nada');
  assert.throws(() => P.ligar('nada', true, io), (e) => e.status === 404);
  // no config de verdade, a ferramenta aparece no chat comum
  P.ligar('xadrez', true);
  assert.ok((await tools.getAllDeclarations()).some((d) => d.name === 'xadrez'));
  P.ligar('xadrez', false);
  assert.ok(!(await tools.getAllDeclarations()).some((d) => d.name === 'xadrez'));
});

test('plugins: os conectores só com nome e tipo (nada do comando, das variáveis ou do endereço) e as skills', () => {
  const P = require('../src/plugins');
  // v0.92.0: "desativado" \u00e9 o campo que "mcp off" grava e o cliente MCP respeita ("disabled" o cliente ignora: o servidor sobe)
  const c = P.conectores({ loadMcpServers: () => ({ drive: { command: 'node', args: ['servidor-secreto.js'], env: { TOKEN: 'abc123' } }, clima: { url: 'https://usuario:senha@exemplo.com/mcp', desativado: true }, 'nome\u202e': {}, outro: { command: 'x', disabled: true } }) });
  assert.deepEqual(c, [{ nome: 'drive', tipo: 'no aparelho', ligado: true }, { nome: 'clima', tipo: 'na rede', ligado: false }, { nome: 'nome', tipo: 'no aparelho', ligado: true }, { nome: 'outro', tipo: 'no aparelho', ligado: true }]);
  assert.doesNotMatch(JSON.stringify(c), /abc123|segredo|senha|node/);
  assert.deepEqual(P.conectores({ loadMcpServers: () => { throw new Error('ilegível'); } }), []);
  assert.deepEqual(P.skills({ listSkills: () => [{ name: 'receitas', description: 'Como escrever\u202e receitas', path: '/x' }] }), [{ nome: 'receitas', descricao: 'Como escrever receitas' }]);
});

test('plugins no site: a lista, ligar (o sensível só com o "sim"), nunca no meio de uma resposta', async (t) => {
  let soltar = null;
  const conversar = (texto, op) => new Promise((r) => { soltar = () => r({ texto: 'ok', historico: [...op.historico, fala(texto), resposta('ok')] }); });
  const { api, porta, token } = await subirSite(t, { conversar });
  const lista = (await api('/api/plugins/lista')).j;
  assert.equal(lista.plugins.length, require('../src/plugins').CATALOGO.length);
  assert.deepEqual([lista.aliados, lista.trocaDeAliado], [[], false]);
  assert.equal((await api('/api/plugins/ligar', { id: 'xadrez', ligado: true })).j.plugin.ligado, true);
  assert.deepEqual(config.loadConfig().ferramentasExtras, ['xadrez']);
  const sem = await api('/api/plugins/ligar', { id: 'camera', ligado: true });
  assert.equal(sem.status, 400);
  assert.equal(sem.j.precisaConfirmar, true);
  assert.equal((await api('/api/plugins/ligar', { id: 'camera', ligado: true, confirmado: true })).j.plugin.ligado, true);
  assert.equal((await api('/api/plugins/ligar', { id: '../x', ligado: true })).status, 400);
  assert.equal((await api('/api/plugins/ligar', { id: 'nada', ligado: true })).status, 404);
  const pendente = pedir(porta, '/api/conversa', { corpo: { texto: 'oi' }, token });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await api('/api/plugins/ligar', { id: 'xadrez', ligado: false })).status, 409);
  soltar();
  await pendente;
  await api('/api/plugins/ligar', { id: 'xadrez', ligado: false });
  await api('/api/plugins/ligar', { id: 'camera', ligado: false });
  assert.deepEqual(config.loadConfig().ferramentasExtras, []);
  // a página existe
  const pag = await pedir(porta, '/plugins', { metodo: 'GET' });
  assert.equal(pag.status, 200);
  assert.doesNotMatch(pag.corpo.toString('utf8'), /\son[a-z]+=|<script>|style=/i);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'plugins.js'), 'utf8'), /innerHTML|insertAdjacentHTML|outerHTML|eval\(|new Function/);
});

// ---------------------------------------------------------------------------
// Os comandos
// ---------------------------------------------------------------------------
test('comando "conversas": listar, buscar, ver, exportar (nunca por cima), renomear, fixar e apagar (pergunta, nome limpo)', async () => {
  const cmd = require('../src/conversasCommands');
  const store = nova();
  const vazio = await cmd.executar([], { store });
  assert.match(vazio.linhas[0].texto, /Nenhuma conversa guardada/);
  const e = store.salvar(null, { historico: [fala('Receita de bolo'), resposta('Misture tudo')], titulo: 'Receita\u0007 de bolo' });
  assert.equal(store.salvar(null, { historico: [fala('x'), resposta('y')], titulo: 'Tela\u001b[2J limpa' }).titulo.includes('\u001b'), false, 'o ESC não fica guardado');
  store.apagar(store.listar({ busca: 'tela' })[0].id);
  assert.match((await cmd.executar(['listar'], { store })).linhas[0].texto, new RegExp(`${e.id} .* Receita de bolo · 1 mensagem`));
  assert.match((await cmd.executar(['listar', '--buscar', 'BOLO'], { store })).linhas[0].texto, /Receita de bolo/);
  const ver = (await cmd.executar(['ver', e.id], { store })).linhas.map((l) => l.texto).join('\n');
  assert.match(ver, /Você:\nReceita de bolo\n\nGemini Code:\nMisture tudo/);
  const saida = path.join(HOME, 'conversa.md');
  assert.match((await cmd.executar(['exportar', e.id, '--saida', saida], { store })).linhas[0].texto, /Exportada/);
  assert.match(fs.readFileSync(saida, 'utf8'), /^# Receita de bolo\n/);
  assert.equal((await cmd.executar(['exportar', e.id, '--saida', saida], { store })).codigo, 1, 'nunca por cima');
  assert.match((await cmd.executar(['renomear', e.id, 'Bolo', 'de', 'cenoura'], { store })).linhas[0].texto, /Bolo de cenoura/);
  assert.match((await cmd.executar(['fixar', e.id], { store })).linhas[0].texto, /fixada no topo/);
  assert.match((await cmd.executar(['soltar', e.id], { store })).linhas[0].texto, /não está mais fixada/);
  let pergunta = '';
  const ask = (r) => async (q) => { pergunta = q; return r; };
  assert.match((await cmd.executar(['apagar', e.id], { store, ask: ask('n') })).linhas[0].texto, /Nada mudou/);
  assert.match(pergunta, /Apagar a conversa "Bolo de cenoura"/);
  assert.match((await cmd.executar(['apagar', e.id], { store, ask: ask('s') })).linhas[0].texto, /apagada/);
  assert.equal(store.listar().length, 0);
  assert.equal((await cmd.executar(['ver', 'c_aaaaaaa_00000000'], { store })).codigo, 1);
  assert.equal((await cmd.executar(['voar'], { store })).codigo, 1);
});

test('comando "plugins": a lista, ligar (o sensível pergunta), desligar; e pelo bin, sem pedir a chave', async () => {
  const cmd = require('../src/pluginsCommands');
  const lista = (await cmd.executar([])).linhas.map((l) => l.texto).join('\n');
  assert.match(lista, /○ camera: Câmera \(sensível\)/);
  assert.match(lista, /Conectores \(MCP\): nenhum/);
  assert.match((await cmd.executar(['ligar', 'compras'])).linhas[0].texto, /"Compras do mês" ligado/);
  let perguntou = '';
  assert.match((await cmd.executar(['ligar', 'redes'], { ask: async (q) => { perguntou = q; return 'n'; } })).linhas[0].texto, /Nada mudou/);
  assert.match(perguntou, /Publicar é público/);
  assert.match((await cmd.executar(['ligar', 'redes'], { ask: async () => 's' })).linhas[0].texto, /"Redes sociais" ligado/);
  assert.match((await cmd.executar(['desligar', 'redes'])).linhas[0].texto, /desligado/);
  assert.match((await cmd.executar(['desligar', 'compras'])).linhas[0].texto, /desligado/);
  assert.equal((await cmd.executar(['ligar'])).codigo, 1);
  assert.equal((await cmd.executar(['ligar', 'nada'])).codigo, 1);
  const { spawnSync } = require('child_process');
  const bin = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'plugins'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 60000 });
  assert.equal(bin.status, 0, bin.stderr);
  assert.match(bin.stdout, /Ferramentas extras/);
  const conv = spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'gemini-code.js'), 'conversas'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' }, timeout: 60000 });
  assert.equal(conv.status, 0, conv.stderr);
});
