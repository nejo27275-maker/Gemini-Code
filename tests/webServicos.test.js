'use strict';
// v0.105.0: o Meu dia, as chaves, os plugins e as automações na versão web (src/web/publico/web-servicos.js, com o
// código do celular empacotado no servicos-web.js). O que precisa valer:
//   - o Google: só o ID do cliente (do tipo web; a chave secreta não é usada nem guardada); o "Conectar" pede só
//     leitura, volta para /dia com um "state" de uso único; uma volta que não bate, atrasada ou recusada não conecta;
//     o acesso sai da barra de endereço na hora e fica cifrado no cofre; um 401 apaga o acesso;
//   - o dia é o mesmo do aparelho (src/google/meuDia.js);
//   - os avisos e as automações agendadas: a loja de rotinas do navegador e o agendador (duas abas não repetem);
//   - as automações: salvar com versão, ativar só com gatilho que agenda, rodar com o motor do aparelho, e os nós que
//     não existem na web dizem onde rodam; a IA do editor só propõe (o rascunho é conferido);
//   - os plugins: o catálogo, com a página de cada um ou "só no aparelho"; ligar é recusado.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const wc = require('../src/webCommands');
const { enxugarJs } = require('../src/web/enxugar');
const { resposta, googleFalso } = require('./fixtures/googleFalso');
const { openMeteoFalso } = require('./fixtures/cidadesFalsas');
const CONTA = require('../src/google/conta');

const WEB = path.join(__dirname, '..', 'src', 'web', 'publico');
const ler = (n) => fs.readFileSync(path.join(WEB, n), 'utf8');
const CLIENTE = '123456789012-abcdefgh12345678.apps.googleusercontent.com';

/** Um "navegador" com o cofre na memória, o pacote do celular e o web-servicos.js. */
// um PNG de 1x1 (o lugar da prévia do modelo 3D nos testes deste arquivo)
const PNG_PEQUENO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

// a lista da chave do Gemini já arrumada (web-nucleo.js escolherModelos)
const LISTA_DA_CHAVE = require('../src/web/publico/web-nucleo').escolherModelos(['gemini-3.6-flash', 'gemini-3.6-pro', 'gemini-3.6-flash-lite', 'gemma-4-31b-it', 'gemini-3-pro-image', 'gemini-embedding-2']
  .map((n) => ({ name: `models/${n}`, supportedGenerationMethods: [n.includes('embedding') ? 'embedContent' : 'generateContent'] })));

function ambiente({ caminho = '/dia', hash = '', fetchFn = async () => resposta(404, {}), dados = new Map(), notificacao = 'granted', perguntar, gemini = true, previa3d = () => ({ png: PNG_PEQUENO, largura: 1, altura: 1, vistas: [] }), sem3d = false, falar } = {}) {
  const notificacoes = [];
  const historia = [];
  class Notificacao { constructor(t, o) { notificacoes.push({ titulo: t, corpo: o && o.body }); } }
  Notificacao.permission = notificacao;
  Notificacao.requestPermission = async () => Notificacao.permission;
  const B = {
    dados: {
      ler: async (k) => (dados.has(k) ? structuredClone(dados.get(k)) : undefined),
      guardar: async (k, v) => { dados.set(k, structuredClone(v)); },
      apagar: async (k) => { dados.delete(k); },
    },
    cofre: { estado: async () => ({ guardada: gemini, trancado: false }), usarChave: async (fn) => fn('AIzaChaveFalsa') },
    lerListaDeModelos: async () => ({ normal: 'gemini-x-flash' }),
    // v0.107.0: os ajustes e a lista da chave, como no web-base.js
    carregarAjustes: async () => ({ modeloNormal: '', modeloUltra: '', ...(dados.get('ajustes') || {}) }),
    mudarAjustes: async (p) => { dados.set('ajustes', { ...(dados.get('ajustes') || {}), ...p }); },
    escolhaGuardada: async () => LISTA_DA_CHAVE,
    modelos: async () => LISTA_DA_CHAVE,
    esquecerPausados: () => { B.pausasEsquecidas = (B.pausasEsquecidas || 0) + 1; },
    perguntarUmaVez: perguntar || (async () => ({ texto: 'ok' })),
    ...(falar ? { falar } : {}), // v0.108.0: a voz da IA
  };
  const local = { pathname: caminho, search: '', hash, origin: 'https://gemini.example' };
  const janela = {
    GeminiWebBase: B,
    // os núcleos que o MOTOR carrega antes do web-servicos.js em toda página
    GeminiModelos: require('../src/site/publico/modelos-nucleo'), GeminiResposta: require('../src/site/publico/resposta-nucleo'),
    GeminiErros: require('../src/site/publico/gemini-erros-nucleo'), GeminiWeb: require('../src/web/publico/web-nucleo'),
    GeminiConversas: { semControlesInvisiveis: (t) => String(t).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '') },
    crypto: require('crypto').webcrypto,
    Notification: Notificacao,
  };
  janela.window = janela;
  const ctx = {
    window: janela, location: local, history: { replaceState: (_, __, u) => { historia.push(u); local.hash = ''; } },
    navigator: {}, document: {}, fetch: (u, o) => fetchFn(u, o), Response, URL, URLSearchParams, AbortSignal, AbortController, TextEncoder, TextDecoder,
    console, setTimeout, clearTimeout, structuredClone, Headers, Proxy,
  };
  vm.createContext(ctx);
  const arquivos = wc.arquivosDaWeb();
  vm.runInContext(ler('modulos-web.js'), ctx);
  ctx.GeminiModulos = janela.GeminiModulos;
  vm.runInContext(arquivos['servicos-web.js'], ctx);
  // v0.106.0: o pouco do Node e o modelo 3D, na ordem da página (o node-web.js logo depois do carregador). A prévia do 3D
  // é trocada por uma pequena (o primeiro registro de um nome fica): a de verdade é conferida em tests/nodeWeb.test.js
  if (previa3d) ctx.GeminiModulos.registrar({ 'model3dPrevia.js': (module) => { module.exports = { renderizarPrevia: previa3d }; } });
  vm.runInContext(arquivos['node-web.js'], ctx);
  janela.GeminiNode = ctx.GeminiNode;
  vm.runInContext(arquivos['ias-web.js'], ctx);
  vm.runInContext(arquivos['ferramentas-web.js'], ctx);
  // v0.108.0: na página o modelo 3D vem só quando a IA chama (uma tag nova); com sem3d, a "página" registra cada tag
  // pedida e roda o arquivo quando ela entra no head
  const tags = [];
  if (sem3d) {
    ctx.document = {
      createElement: (nome) => ({ nome, remove() {} }),
      // sem3d: um número N faz as N primeiras tags falharem (sem internet)
      head: { append: (el) => {
        tags.push({ nome: el.nome, src: el.src, async: el.async });
        const falha = typeof sem3d === 'number' && tags.length <= sem3d;
        setTimeout(() => { if (falha) return el.onerror(); vm.runInContext(arquivos[el.src.slice(1)], ctx); el.onload(); }, 0);
      } },
    };
  } else vm.runInContext(arquivos['model3d-web.js'], ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'modos-nucleo.js'), 'utf8'), ctx);
  janela.GeminiModos = ctx.GeminiModos;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'editor-nucleo.js'), 'utf8'), ctx);
  janela.GeminiEditor = ctx.GeminiEditor;
  vm.runInContext(ler('web-servicos.js'), ctx);
  const S = janela.GeminiWebServicos;
  const pedir = async (rota, corpo = {}) => { const r = await S.pedir(rota, corpo); return r ? { status: r.status, corpo: await r.clone().json().catch(() => null), r } : null; };
  return { S, pedir, dados, notificacoes, historia, local, B, tags, arquivos };
}

test('os escopos do Google na web são os mesmos do aparelho (só leitura)', () => {
  const { S } = ambiente();
  assert.deepEqual({ ...S.ESCOPOS }, { ...CONTA.ESCOPOS });
  for (const e of Object.values(S.ESCOPOS)) assert.match(e, /\.readonly$/);
  assert.deepEqual([...S.PADRAO], [...CONTA.PADRAO]);
});

test('Chaves: só o ID do cliente do Google (do arquivo web ou digitado); a chave secreta não fica', async () => {
  const { pedir, dados } = ambiente({ caminho: '/chaves' });
  assert.equal((await pedir('/api/chaves/google', { id: 'nada' })).status, 400);
  assert.equal((await pedir('/api/chaves/google', { json: '{nao e json' })).status, 400);
  const r = await pedir('/api/chaves/google', { json: JSON.stringify({ web: { client_id: CLIENTE, client_secret: 'GOCSPX-segredo' } }) });
  assert.equal(r.status, 200);
  assert.deepEqual(dados.get('google-cliente'), { id: CLIENTE });
  assert.ok(!JSON.stringify([...dados.values()]).includes('GOCSPX'), 'a chave secreta não é guardada');
  const d = await pedir('/api/chaves/google', { id: CLIENTE, segredo: 'GOCSPX-outro' });
  assert.equal(d.corpo.mudou, false);
  assert.match(d.corpo.aviso, /não é usada/);
  const e = await pedir('/api/chaves/estado');
  assert.deepEqual([e.corpo.gemini.configurada, e.corpo.google.configurado, e.corpo.google.conectado], [true, true, false]);
  assert.equal(e.corpo.google.voltaPara, 'https://gemini.example/dia');
  assert.equal(await pedir('/api/chaves/segredos/lista'), null, 'o cofre de chaves de comandos é só do aparelho');
});

test('Conectar: só leitura, volta para /dia com um state de uso único; sem o ID do cliente, recusa', async () => {
  const { pedir, dados } = ambiente();
  assert.equal((await pedir('/api/google/entrar')).status, 409);
  dados.set('google-cliente', { id: CLIENTE });
  const r = await pedir('/api/google/entrar', { drive: true });
  const u = new URL(r.corpo.url);
  assert.equal(`${u.origin}${u.pathname}`, CONTA.AUTORIZAR);
  assert.equal(u.searchParams.get('response_type'), 'token');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://gemini.example/dia');
  assert.equal(u.searchParams.get('client_id'), CLIENTE);
  assert.deepEqual(u.searchParams.get('scope').split(' '), ['gmail', 'agenda', 'tarefas', 'drive'].map((s) => CONTA.ESCOPOS[s]));
  assert.match(u.searchParams.get('state'), /^[a-f0-9]{32}$/);
  assert.ok(!u.searchParams.has('client_secret'));
  assert.equal(dados.get('google-entrando').state, u.searchParams.get('state'));
  const sem = new URL((await pedir('/api/google/entrar', {})).corpo.url);
  assert.ok(!sem.searchParams.get('scope').includes('drive'), 'o Drive só quando a pessoa marca');
  const e = await pedir('/api/google/estado');
  assert.equal(e.corpo.entrando, true);
});

test('a volta do Google: o acesso sai da barra na hora, é conferido contra o pedido e fica no cofre; o resto não conecta', async () => {
  const dados = new Map([['google-cliente', { id: CLIENTE }], ['google-entrando', { state: 'a'.repeat(32), servicos: ['gmail', 'agenda', 'tarefas'], em: Date.now() }]]);
  const escopos = [CONTA.ESCOPOS.agenda, CONTA.ESCOPOS.tarefas].join(' ');
  const hash = `#access_token=ya29.acesso-do-navegador-123&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(escopos)}&state=${'a'.repeat(32)}`;
  const { pedir, historia, local } = ambiente({ hash, dados });
  assert.deepEqual(historia, ['/dia'], 'o acesso saiu da barra de endereço antes de qualquer pedido');
  assert.equal(local.hash, '');
  const e = await pedir('/api/google/estado');
  assert.equal(e.corpo.conectado, true);
  assert.deepEqual(e.corpo.servicos, ['agenda', 'tarefas']);
  assert.deepEqual(e.corpo.ultimo, { ok: true, servicos: ['agenda', 'tarefas'], faltaram: ['gmail'] });
  assert.equal(dados.get('google-acesso').acesso, 'ya29.acesso-do-navegador-123');
  assert.ok(!dados.has('google-entrando'), 'o state é de uso único');
  assert.ok(!JSON.stringify(e.corpo).includes('ya29'), 'o acesso nunca vai para a página');

  // o state errado, atrasado ou sem pedido: não conecta
  const casos = [
    [`#access_token=ya29.outro-acesso-1234567890&token_type=Bearer&state=${'b'.repeat(32)}`, { state: 'a'.repeat(32), servicos: ['gmail'], em: Date.now() }, /não bateu/],
    [`#access_token=ya29.outro-acesso-1234567890&token_type=Bearer&state=${'a'.repeat(32)}`, { state: 'a'.repeat(32), servicos: ['gmail'], em: Date.now() - 7 * 60 * 1000 }, /não bateu/],
    [`#error=access_denied&state=${'a'.repeat(32)}`, { state: 'a'.repeat(32), servicos: ['gmail'], em: Date.now() }, /não autorizou/],
    [`#access_token=curto&token_type=Bearer&state=${'a'.repeat(32)}`, { state: 'a'.repeat(32), servicos: ['gmail'], em: Date.now() }, /sem um acesso válido/],
  ];
  for (const [h, ent, erro] of casos) {
    const d = new Map([['google-cliente', { id: CLIENTE }], ['google-entrando', ent]]);
    const amb = ambiente({ hash: h, dados: d });
    const s = await amb.pedir('/api/google/estado');
    assert.equal(s.corpo.conectado, false, h);
    assert.match(s.corpo.ultimo.erro, erro, h);
    assert.ok(!d.has('google-acesso'));
  }
  // fora de /dia, o fragmento não é lido
  const fora = ambiente({ caminho: '/chat', hash, dados: new Map([['google-entrando', { state: 'a'.repeat(32), servicos: [], em: Date.now() }]]) });
  assert.deepEqual(fora.historia, []);
});

test('o dia: o mesmo do aparelho (src/google/meuDia.js), com o acesso do navegador; um 401 apaga o acesso', async () => {
  const g = googleFalso({ rotas: [] });
  g.estado.rotas.push(
    [/\/users\/@me\/lists\?/, () => resposta(200, { items: [{ id: 'lista-um_1', title: 'Casa' }] })],
    [/\/lists\/lista-um_1\/tasks\?/, () => resposta(200, { items: [{ title: 'Comprar pão', due: '2026-11-19T00:00:00.000Z' }, { title: 'Sem prazo' }] })],
  );
  const dados = new Map([['google-cliente', { id: CLIENTE }], ['google-acesso', { acesso: 'ya29.acesso-valido-123456', expira: Date.now() + 3000000, servicos: ['tarefas'], pedidos: ['tarefas'], conta: '' }]]);
  const { pedir } = ambiente({ fetchFn: g.fetchFn, dados });
  const d = await pedir('/api/google/dia');
  assert.equal(d.status, 200);
  assert.equal(d.corpo.conectado, true);
  assert.deepEqual(d.corpo.tarefas.map((t) => t.titulo), ['Comprar pão', 'Sem prazo']);
  assert.deepEqual(d.corpo.erros, {});
  for (const p of g.pedidos) {
    assert.equal(p.o.headers.authorization, 'Bearer ya29.acesso-valido-123456');
    assert.equal(p.o.credentials, 'omit');
    assert.ok(!p.url.includes('ya29'), 'o acesso nunca vai na URL');
  }
  const guardado = await pedir('/api/google/dia');
  assert.equal(guardado.corpo.guardado, true, 'abrir de novo em menos de 1 minuto não pede tudo de novo');
  // a busca: o termo conferido
  assert.equal((await pedir('/api/google/procurar', { termo: 'x' })).status, 400);
  // o acesso recusado: apagado (a pessoa conecta de novo)
  g.estado.recusarAcesso = 'ya29.acesso-valido-123456';
  const r = await pedir('/api/google/dia', { forcar: true });
  assert.match(r.corpo.erros.tarefas, /acabou/);
  assert.ok(!dados.has('google-acesso'));
  assert.equal((await pedir('/api/google/estado')).corpo.conectado, false);
  // o compromisso novo: o link do Google Agenda (nada é criado)
  const ev = await pedir('/api/google/evento', { titulo: 'Dentista', inicio: '2026-12-30 15:00', minutos: 30 });
  assert.match(ev.corpo.url, /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
});

test('os avisos: a loja de rotinas do navegador; tocam como notificação na hora (atrasados mais de 2 h não), uma vez só', async () => {
  const { pedir, S, dados, notificacoes } = ambiente();
  const inicio = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const r = await pedir('/api/google/aviso', { titulo: 'Dentista', inicio: inicio.toISOString(), antes: 30, local: 'Centro' });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.avisos.length, 1);
  assert.equal(r.corpo.servico, true);
  const ja = await pedir('/api/google/aviso', { titulo: 'Dentista', inicio: inicio.toISOString(), antes: 30 });
  assert.equal(ja.corpo.ja, true);
  // faz o aviso "vencer" e o agendador conferir duas vezes: uma notificação só
  const l = dados.get('rotinas-web');
  l[0].trigger.runAt = new Date(Date.now() - 60000).toISOString();
  dados.set('rotinas-web', l);
  await S.conferirAgenda();
  await S.conferirAgenda();
  assert.equal(notificacoes.length, 1);
  assert.match(notificacoes[0].corpo, /^Dentista às \d\d:\d\d \(Centro\)$/);
  assert.equal(dados.get('rotinas-web')[0].status, 'concluida');
  // um atrasado demais (o navegador estava fechado): fica perdido, sem tocar
  const r2 = await pedir('/api/google/aviso', { titulo: 'Reunião', inicio: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(), antes: 60 });
  const l2 = dados.get('rotinas-web');
  const x = l2.find((a) => a.id === r2.corpo.aviso.id);
  x.trigger.runAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  dados.set('rotinas-web', l2);
  await S.conferirAgenda();
  assert.equal(notificacoes.length, 1);
  assert.equal(dados.get('rotinas-web').find((a) => a.id === x.id).status, 'perdida');
  // tirar
  const r3 = await pedir('/api/google/aviso', { titulo: 'Almoço', inicio: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(), antes: 15 });
  const t = await pedir('/api/google/aviso', { tirar: r3.corpo.aviso.id });
  assert.deepEqual(t.corpo.avisos, []);
  assert.equal((await pedir('/api/google/aviso', { tirar: 'nao-existe' })).status, 404);
  // sem notificação liberada, o "serviço" (a faixa do Meu dia) diz que falta permitir
  const sem = ambiente({ notificacao: 'default' });
  assert.deepEqual((await sem.pedir('/api/automacoes/servico')).corpo, { servico: false, web: true });
});

test('automações: salvar com versão, ativar só o que agenda, rodar com o motor do aparelho; o que não existe na web diz onde roda', async () => {
  const perguntas = [];
  const { pedir, dados } = ambiente({ caminho: '/automacoes', perguntar: async (p) => { perguntas.push(p); return { texto: 'resposta da IA' }; } });
  const tipos = await pedir('/api/automacoes/tipos');
  assert.ok(tipos.corpo.tipos.find((t) => t.id === 'adb').soNoAparelho);
  assert.ok(!tipos.corpo.tipos.find((t) => t.id === 'notificar').soNoAparelho);
  const modelos = await pedir('/api/automacoes/modelos');
  assert.ok(modelos.corpo.modelos.length >= 5);
  const fluxo = {
    nome: 'Pergunta e anota', gatilho: { tipo: 'manual' }, inicio: 'a',
    nos: [{ id: 'a', tipo: 'agente', config: { prompt: 'Diga oi' }, proximo: 'b' }, { id: 'b', tipo: 'registrar', config: { texto: 'A IA disse: {{a.texto}}' } }],
  };
  const s = await pedir('/api/automacoes/salvar', { fluxo });
  assert.equal(s.status, 200, JSON.stringify(s.corpo));
  const id = s.corpo.automacao.id;
  assert.equal(id, 'pergunta-e-anota');
  assert.match(s.corpo.automacao.versao, /^[a-f0-9]{16}$/);
  assert.equal(s.corpo.automacao.textoGatilho, 'só quando você mandar rodar');
  // a versão antiga não sobrescreve
  const conflito = await pedir('/api/automacoes/salvar', { fluxo: { ...fluxo, id, nome: 'Outro' }, versao: '0000000000000000' });
  assert.equal(conflito.status, 409);
  assert.equal(conflito.corpo.conflito, true);
  // manual não agenda
  assert.equal((await pedir('/api/automacoes/ativar', { id })).status, 400);
  // rodar: o agente responde sem ferramentas, o registro usa a saída dele
  const r = await pedir('/api/automacoes/rodar', { id });
  assert.equal(r.corpo.ok, true, JSON.stringify(r.corpo));
  assert.deepEqual(perguntas, ['Diga oi']);
  assert.match(r.corpo.passos[1].resumo, /^A IA disse: .*resposta da IA/);
  const ex = await pedir('/api/automacoes/execucoes', { id });
  assert.equal(ex.corpo.execucoes.length, 1);
  assert.equal(ex.corpo.execucoes[0].origem, 'site');
  // um nó do aparelho: a automação para com o motivo
  const adb = await pedir('/api/automacoes/salvar', { fluxo: { nome: 'TV', gatilho: { tipo: 'manual' }, inicio: 'a', nos: [{ id: 'a', tipo: 'adb', config: { passos: [{ acao: 'tecla', tecla: 'HOME' }] } }] } });
  assert.equal(adb.status, 400);
  assert.match(adb.corpo.erro, /só roda no gemini-code do celular ou do computador/);
  // "Abrir um site" só alcança a previsão do tempo
  const site = await pedir('/api/automacoes/salvar', { fluxo: { nome: 'Site', gatilho: { tipo: 'manual' }, inicio: 'a', nos: [{ id: 'a', tipo: 'http', config: { url: 'https://exemplo.com/' } }] } });
  const rs = await pedir('/api/automacoes/rodar', { id: site.corpo.automacao.id });
  assert.equal(rs.corpo.ok, true);
  assert.match(rs.corpo.passos[0].resumo, /não respondeu \(na versão web/);
  // agendar todo dia: ativa com a próxima vez; mudar para manual desativa
  const diario = await pedir('/api/automacoes/salvar', { fluxo: { ...fluxo, id, gatilho: { tipo: 'diario', hora: '07:30' } } });
  const at = await pedir('/api/automacoes/ativar', { id });
  assert.equal(at.corpo.automacao.ativo, true);
  const prox = new Date(at.corpo.automacao.proxima);
  assert.equal(`${String(prox.getHours()).padStart(2, '0')}:${String(prox.getMinutes()).padStart(2, '0')}`, '07:30');
  assert.ok(prox.getTime() > Date.now() && prox.getTime() <= Date.now() + 86400000);
  const lista = await pedir('/api/automacoes/lista');
  assert.equal(lista.corpo.automacoes.find((a) => a.id === id).ativo, true);
  const manual = await pedir('/api/automacoes/salvar', { fluxo: { ...fluxo, id }, versao: diario.corpo.automacao.versao });
  assert.equal(manual.corpo.automacao.ativo, false);
  assert.equal((await pedir('/api/automacoes/remover', { id })).corpo.ok, true);
  assert.ok(!dados.get('automacoes-web').some((f) => f.id === id));
});

test('a IA do editor de automações só propõe: o rascunho vem conferido, e uma proposta errada não vira rascunho', async () => {
  const boa = { explicacao: 'Avisa todo dia.', fluxo: { nome: 'Lembrete', gatilho: { tipo: 'diario', hora: '08:00' }, inicio: 'a', nos: [{ id: 'a', tipo: 'notificar', config: { titulo: 'Oi', texto: 'Bom dia' } }] } };
  let resposta = JSON.stringify(boa);
  let opcoes = null;
  const { pedir, dados } = ambiente({ caminho: '/automacoes', perguntar: async (_p, _s, o) => { opcoes = o; return { texto: resposta }; } });
  const r = await pedir('/api/conversa', { texto: 'me avise todo dia às 8', automacao: {} });
  const eventos = (await r.r.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(opcoes.emJson, true);
  assert.match(opcoes.sistema, /só PROPÕE/);
  const prop = eventos.find((e) => e.tipo === 'automacao');
  assert.equal(prop.fluxo.nome, 'Lembrete');
  assert.match(eventos.find((e) => e.tipo === 'resposta').texto, /Nada foi salvo nem agendado/);
  assert.ok(!dados.has('automacoes-web'), 'nada é salvo pela IA');
  resposta = JSON.stringify({ explicacao: 'x', fluxo: { nome: 'Ruim', inicio: 'z', nos: [] } });
  const r2 = await pedir('/api/conversa', { texto: 'faça algo', automacao: {} });
  const ev2 = (await r2.r.text()).trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(!ev2.some((e) => e.tipo === 'automacao'));
  assert.match(ev2.find((e) => e.tipo === 'resposta').texto, /veio com um erro/);
  // sem o pedido de automação, a conversa não é daqui (o chat comum segue no web-api.js)
  assert.equal(await pedir('/api/conversa', { texto: 'oi' }), null);
});

test('plugins: o catálogo do aparelho com a página de cada um na web; ligar é recusado', async () => {
  const { pedir } = ambiente({ caminho: '/plugins' });
  const l = await pedir('/api/plugins/lista');
  const por = Object.fromEntries(l.corpo.plugins.map((p) => [p.id, p]));
  assert.equal(l.corpo.plugins.length, require('../src/plugins').CATALOGO.length);
  assert.deepEqual(por.biblia.web, { pagina: '/biblia' });
  assert.deepEqual(por.google.web, { pagina: '/dia' });
  assert.deepEqual(por.automacao.web, { pagina: '/automacoes' });
  assert.deepEqual(por.usb.web, { aparelho: true });
  assert.deepEqual(por.computador.web, { aparelho: true });
  // v0.110.0: o que funciona no site não aparece como "só no aparelho", e cada endereço passa na conferência da página
  assert.deepEqual(l.corpo.plugins.filter((p) => p.web.aparelho).map((p) => p.id).sort(), ['antivirus', 'camera', 'computador', 'godot', 'jogo', 'protecao', 'redes', 'usb']);
  const F = require('../src/site/publico/funcoes-nucleo');
  const conhecidos = new Set(F.catalogo('web').flatMap((c) => c.sub.flatMap((x) => x.funcoes.map((f) => f.endereco))));
  const RE = new RegExp(/&& \/(\^.+?\$)\/\.test\(p\.web\.pagina\)/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'plugins.js'), 'utf8'))[1]);
  for (const p of l.corpo.plugins.filter((x) => x.web.pagina)) {
    assert.match(p.web.pagina, RE, p.id);
    if (/[?#]/.test(p.web.pagina)) assert.ok(conhecidos.has(p.web.pagina), `${p.id}: ${p.web.pagina} é uma das funções da página Todas as funções`);
  }
  assert.deepEqual(l.corpo.conectores, []);
  assert.equal((await pedir('/api/plugins/ligar', { id: 'saude', ligado: true })).status, 409);
});

test('a previsão do tempo: uma capital ou, v0.114.0, a cidade que a pessoa procurar; só o Open-Meteo', async () => {
  const pedidos = [];
  const fetchFn = async (u) => {
    pedidos.push(String(u));
    return new Response(JSON.stringify({ daily: { temperature_2m_max: [31, 30], temperature_2m_min: [22, 21], precipitation_probability_max: [40, 10], weather_code: [2, 0] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const { pedir } = ambiente({ fetchFn });
  assert.ok((await pedir('/api/tempo')).corpo.cidades.some((c) => c.nome === 'Recife'));
  const t = await pedir('/api/tempo', { cidade: 'recife' });
  assert.deepEqual([t.corpo.cidade, t.corpo.hoje.max, t.corpo.hoje.condicao], ['Recife', 31, 'parcialmente nublado']);
  assert.equal((await pedir('/api/tempo', { cidade: 'Atlântida' })).status, 400);
  assert.ok(pedidos.every((u) => u.startsWith('https://api.open-meteo.com/v1/forecast?')));

  // o código que procura (o da busca na internet) só vem quando alguém procura; sem internet, a próxima vez tenta de novo
  const falso = openMeteoFalso();
  const outra = ambiente({ sem3d: 1, fetchFn: async (u) => new Response((await falso.http(String(u))).texto, { status: 200 }) });
  assert.equal((await outra.pedir('/api/tempo', { cidade: 'Recife' })).status, 200);
  assert.equal(outra.tags.length, 0);
  const sem = await outra.pedir('/api/tempo', { procurar: 'Santa Cruz, RN' });
  assert.deepEqual([sem.status, sem.corpo.erro], [502, 'a procura de cidades não carregou: confira a internet e tente de novo']);
  const [a, b] = await Promise.all([outra.pedir('/api/tempo', { procurar: 'Santa Cruz, RN' }), outra.pedir('/api/tempo', { procurar: 'santa cruz' })]);
  assert.deepEqual(a.corpo.lugares, [{ nome: 'Santa Cruz', onde: 'Rio Grande do Norte, Brasil', lat: -6.23, lon: -36.02 }]);
  assert.equal(b.corpo.lugares.length, 3);
  assert.deepEqual(outra.tags.map((x) => x.src), ['/pesquisa-web.js', '/pesquisa-web.js'], 'a que falhou e uma só para as duas procuras');
  const p = await outra.pedir('/api/tempo', { lugar: a.corpo.lugares[0] });
  assert.deepEqual([p.status, p.corpo.cidade, p.corpo.hoje.max], [200, 'Santa Cruz', 31]);
  assert.deepEqual([...new Set(falso.pedidos.map((u) => new URL(u).hostname))].sort(), ['api.open-meteo.com', 'geocoding-api.open-meteo.com']);
});

// ---------------------------------------------------------------------------
// v0.105.0: as outras IAs no chat da versão web
// ---------------------------------------------------------------------------
const { ReadableStream } = require('stream/web');
const sse = (linhas) => new Response(new ReadableStream({
  start(c) { const enc = new TextEncoder(); for (const l of linhas) c.enqueue(enc.encode(`data: ${typeof l === 'string' ? l : JSON.stringify(l)}\n\n`)); c.close(); },
}), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const CHAVE_GPT = `sk-proj-${'a1B2'.repeat(10)}`;
const CHAVE_CLAUDE = `sk-ant-api03-${'x9Y8'.repeat(10)}`;

test('outras IAs na web: o pedido é o mesmo código do aparelho; nenhum endereço de empresa escrito na página', () => {
  assert.deepEqual(Object.keys(wc.MODULOS_DAS_IAS), ['ias.js', 'escolhaDeModelo.js', 'providers/argumentos.js', 'providers/formatos.js', 'providers/formatoClaude.js', 'providers/nucleoDasIas.js']);
  const pacote = wc.arquivosDaWeb()['ias-web.js'];
  for (const n of ['nucleoDasIas.js', 'formatoClaude.js']) assert.ok(pacote.includes(enxugarJs(fs.readFileSync(path.join(__dirname, '..', 'src', 'providers', n), 'utf8')).trim()), `${n} vai inteiro, só sem os comentários`);
  // o web-servicos.js não repete o que é do núcleo (os endereços, os formatos nem a versão da API)
  assert.doesNotMatch(ler('web-servicos.js'), /chat\/completions|api\.openai\.com|anthropic-version|2026-10-21/);
});

test('outras IAs na web: a chave conferida e guardada cifrada; a escolhida responde só no chat e no modo voz', async () => {
  const pedidos = [];
  const fetchFn = async (u, o = {}) => {
    pedidos.push({ url: String(u), o });
    if (String(u) === 'https://api.openai.com/v1/models') {
      if (new Headers(o.headers).get('authorization') !== `Bearer ${CHAVE_GPT}`) return new Response('{"error":"chave ruim: ' + CHAVE_GPT + '"}', { status: 401 });
      return new Response(JSON.stringify({ data: [{ id: 'gpt-5.2' }, { id: 'gpt-5.2-mini' }, { id: 'gpt-4o' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  };
  const amb = ambiente({ caminho: '/chaves', fetchFn });
  const ruim = await amb.pedir('/api/chaves/ias/guardar', { id: 'gpt', chave: 'curta' });
  assert.equal(ruim.status, 400);
  const g = await amb.pedir('/api/chaves/ias/guardar', { id: 'gpt', chave: CHAVE_GPT });
  assert.equal(g.status, 200, JSON.stringify(g.corpo));
  assert.equal(g.corpo.conferida, true);
  assert.equal(amb.dados.get('ias-web').iaChaves.gpt, CHAVE_GPT, 'guardada no cofre (o B.dados cifra)');
  assert.ok(!JSON.stringify(g.corpo).includes(CHAVE_GPT), 'a chave nunca volta numa resposta');
  assert.equal(pedidos[0].o.credentials, 'omit');
  const e = g.corpo.estado;
  assert.equal(e.ias.find((i) => i.id === 'gpt').chave, 'guardada');
  assert.equal((await amb.pedir('/api/chaves/ias/usar', { id: 'claude' })).status, 409, 'sem a chave, não troca');
  const u = await amb.pedir('/api/chaves/ias/usar', { id: 'gpt' });
  assert.equal(u.corpo.estado.agora, 'GPT (OpenAI)');
  assert.equal(u.corpo.estado.outra, true, 'a página oferece o "Voltar"');
  const m = await amb.pedir('/api/chaves/ias/modelos', { id: 'gpt' });
  assert.equal(m.corpo.emUso, 'gpt-5.2', 'o mais novo da lista da chave');
  // a escolhida vale só no chat e no modo voz
  assert.equal(await amb.S.outraIa(), null, 'na página Chaves não responde');
  for (const [c, espera] of [['/chat', 'gpt'], ['/', 'gpt'], ['/voz', 'gpt'], ['/widget', 'gpt'], ['/estudo', null], ['/dia', null]]) {
    const outro = ambiente({ caminho: c, dados: amb.dados, fetchFn });
    const r = await outro.S.outraIa();
    assert.equal(r ? r.id : null, espera, c);
  }
  // apagar a chave da que responde: volta o Gemini
  const ap = await amb.pedir('/api/chaves/ias/apagar', { id: 'gpt' });
  assert.match(ap.corpo.avisos[0], /o Gemini volta a responder/);
  assert.equal(amb.dados.get('ias-web').provider, '');
  // a chave recusada (401) não fica, e o texto do erro não repete o corpo da resposta
  const r401 = await amb.pedir('/api/chaves/ias/guardar', { id: 'gpt', chave: `sk-proj-${'z'.repeat(40)}` });
  assert.equal(r401.status, 400);
  assert.ok(!r401.corpo.erro.includes(CHAVE_GPT));
});

test('quem responde na web: todos os modelos da chave do Gemini e das outras IAs, um para o Normal e outro para o Ultra', async () => {
  const pedidos = [];
  const fetchFn = async (u, o = {}) => {
    pedidos.push({ url: String(u), o });
    if (String(u) === 'https://api.openai.com/v1/models') return new Response(JSON.stringify({ data: [{ id: 'gpt-5.2', created: 3 }, { id: 'gpt-4o', created: 1 }, { id: 'gpt-image-2' }, { id: 'text-embedding-3-large' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(u).startsWith('https://api.anthropic.com/')) return new Response('{"error":{"type":"authentication_error","message":"invalid x-api-key"}}', { status: 401 });
    return new Response(null, { status: 204 });
  };
  const amb = ambiente({ caminho: '/chat', dados: comIas(''), fetchFn });
  const e = (await amb.pedir('/api/modelos/estado')).corpo;
  assert.deepEqual([e.normal.valor, e.normal.modelo, e.normal.automatico, e.ultra.valor, e.ultra.modelo], ['', 'gemini-3.6-flash', true, '', 'gemini-3.6-pro']);
  assert.deepEqual(e.grupos.map((g) => g.id), ['gemini', 'claude', 'gpt', 'deepseek'], 'só quem tem chave, e nenhum modelo local no navegador');
  assert.ok(e.semChave.total > 30);
  assert.equal(await amb.S.outraIa(), null, 'no automático com a chave do Gemini, é ele');
  assert.equal(await amb.S.outraIa({ ultra: true }), null);
  assert.equal(pedidos.length, 0, 'mostrar quem responde não vai à rede');
  // as listas: do Gemini, o Gemma também (o de imagem e o de busca, não); do GPT, "o de sempre" primeiro
  const doGemini = (await amb.pedir('/api/modelos/lista', { ia: 'gemini' })).corpo.modelos;
  assert.deepEqual(doGemini.map((m) => m.valor).sort(), ['gemini-3.6-flash', 'gemini-3.6-flash-lite', 'gemini-3.6-pro', 'gemma-4-31b-it']);
  const doGpt = await amb.pedir('/api/modelos/lista', { ia: 'gpt' });
  assert.deepEqual(doGpt.corpo.modelos.map((m) => m.valor), ['gpt:', 'gpt:gpt-5.2', 'gpt:gpt-4o']);
  assert.match(doGpt.corpo.modelos[0].nome, /^O de sempre: GPT-5\.2$/);
  assert.ok(!JSON.stringify(doGpt.corpo).includes(CHAVE_GPT));
  const semLista = await amb.pedir('/api/modelos/lista', { ia: 'claude' });
  assert.equal(semLista.status, 502);
  assert.doesNotMatch(semLista.corpo.erro, /^\[/);
  for (const ia of ['xai', 'ollama', '__proto__', { toString: 1 }]) assert.equal((await amb.pedir('/api/modelos/lista', { ia })).status, 400, String(JSON.stringify(ia)));
  // o Normal com outra IA e o modelo dela; o Ultra com outra ainda
  let r = await amb.pedir('/api/modelos/escolher', { modo: 'normal', valor: 'gpt:gpt-4o' });
  assert.deepEqual([r.corpo.estado.normal.valor, r.corpo.estado.normal.rotulo], ['gpt:gpt-4o', 'GPT-4o']);
  assert.deepEqual([r.corpo.estado.ultra.valor, r.corpo.estado.ultra.mesmo, r.corpo.estado.ultra.modelo], ['', true, 'gpt-4o'], 'o Ultra automático fica com a IA do Normal, pensando no máximo');
  let outra = await amb.S.outraIa();
  assert.deepEqual([outra.id, outra.modelo, outra.soDoUltra], ['gpt', 'gpt-4o', false]);
  r = await amb.pedir('/api/modelos/escolher', { modo: 'ultra', valor: 'claude:claude-opus-9' });
  assert.deepEqual([r.corpo.estado.ultra.valor, r.corpo.estado.ultra.rotulo], ['claude:claude-opus-9', 'Claude Opus 9']);
  assert.equal(amb.dados.get('ajustes').modeloUltra, 'claude:claude-opus-9');
  assert.equal(amb.B.pausasEsquecidas, 2, 'escolher tenta de novo um modelo que tinha ficado sem cota');
  outra = await amb.S.outraIa({ ultra: true });
  assert.deepEqual([outra.id, outra.modelo, outra.soDoUltra], ['claude', 'claude-opus-9', true]);
  assert.equal((await amb.S.outraIa()).id, 'gpt', 'o Normal não muda');
  // um Gemini no Normal: a outra IA sai do Normal, e o modelo dela fica lembrado
  await amb.pedir('/api/modelos/escolher', { modo: 'normal', valor: 'gemma-4-31b-it' });
  assert.equal(await amb.S.outraIa(), null);
  assert.deepEqual([amb.dados.get('ajustes').modeloNormal, amb.dados.get('ias-web').provider, amb.dados.get('ias-web').iaModelos.gpt], ['gemma-4-31b-it', '', 'gpt-4o']);
  assert.equal((await amb.S.outraIa({ ultra: true })).id, 'claude');
  // "o de sempre" do GPT: sem o modelo escolhido antes
  await amb.pedir('/api/modelos/escolher', { modo: 'normal', valor: 'gpt:' });
  assert.equal((await amb.S.outraIa()).modelo, '', 'o mais novo da lista na hora de responder');
  await amb.pedir('/api/modelos/escolher', { modo: 'normal', valor: '' });
  await amb.pedir('/api/modelos/escolher', { modo: 'ultra', valor: '' });
  assert.deepEqual([amb.dados.get('ajustes').modeloNormal, amb.dados.get('ajustes').modeloUltra], ['', '']);
  // o que não vale: nada muda, e o erro nunca repete o que veio
  const antes = JSON.stringify([...amb.dados]);
  for (const [modo, valor, status] of [['normal', 'xai:grok-9', 409], ['normal', 'grok:grok-9', 400], ['normal', CHAVE_CLAUDE, 400], ['ultra', `claude:${CHAVE_CLAUDE}`, 400], ['normal', 'ollama:qwen3', 400], ['normal', '__proto__:x', 400], ['turbo', '', 400], ['normal', { toString: 1 }, 400], ['constructor', 'gemini-3.6-pro', 400]]) {
    const ruim = await amb.pedir('/api/modelos/escolher', { modo, valor });
    assert.equal(ruim.status, status, `${modo} ${JSON.stringify(valor).slice(0, 20)}`);
    assert.match(ruim.corpo.erro, /^Nada mudou: /);
    assert.ok(!ruim.corpo.erro.includes(CHAVE_CLAUDE));
  }
  assert.equal(JSON.stringify([...amb.dados]), antes);
  // sem a chave do Gemini: responde a primeira IA que tem chave
  const so = ambiente({ caminho: '/widget', dados: comIas(''), gemini: false, fetchFn });
  assert.equal((await so.S.outraIa()).id, 'claude');
  assert.equal((await so.pedir('/api/modelos/estado')).corpo.normal.ia, 'claude');
  // a conexão adiantada: sem a chave e sem nada da conversa, e só com quem vai responder
  pedidos.length = 0;
  assert.equal(await so.S.esquentarOutraIa(), true);
  assert.deepEqual([pedidos[0].url, pedidos[0].o.method, pedidos[0].o.headers, pedidos[0].o.body], ['https://api.anthropic.com/', 'HEAD', undefined, undefined]);
  assert.equal(await amb.S.esquentarOutraIa(), false, 'o Gemini é o web-base.js que abre');
});

const RESPONSES = (texto, mais = []) => sse([
  { type: 'response.output_text.delta', item_id: 'm', delta: texto.slice(0, 5) }, { type: 'response.output_text.delta', item_id: 'm', delta: texto.slice(5) },
  { type: 'response.output_item.done', item: { type: 'message', id: 'm', role: 'assistant', content: [{ type: 'output_text', text: texto }] } }, ...mais,
  { type: 'response.completed', response: { model: 'gpt-5.2', usage: { input_tokens: 100, output_tokens: 20, output_tokens_details: { reasoning_tokens: 5 } } } },
]);
const chatDelta = (...deltas) => sse([...deltas.map((d) => ({ choices: [{ delta: d }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }, '[DONE]']);
const fotoDaPessoa = { foto: { id: 'foto_00112233445566aa', nome: 'gato.jpg', tamanho: 4, tipo: 'image/jpeg' } };
const comIas = (provider, mais = {}) => new Map([['ias-web', { iaChaves: { gpt: CHAVE_GPT, claude: CHAVE_CLAUDE, deepseek: `sk-${'d4E5'.repeat(8)}` }, iaModelos: { gpt: 'gpt-5.2', deepseek: 'deepseek-v4-flash', ...mais }, provider }]]);

test('outras IAs na web: a conversa no formato de cada uma, com a chave no cabeçalho, as fotos, os tokens e quanto ela pensa', async () => {
  const pedidos = [];
  let resposta = () => RESPONSES('Olá, tudo bem?');
  const fetchFn = async (u, o = {}) => { pedidos.push({ url: String(u), o, corpo: o.body ? JSON.parse(o.body) : null }); return resposta(String(u)); };
  const dados = comIas('gpt');
  const { S } = ambiente({ caminho: '/chat', dados, fetchFn });
  const base = [
    { role: 'model', parts: [{ text: 'mensagem solta do modelo' }] },
    { role: 'user', parts: [{ text: 'oi' }] },
    { role: 'model', parts: [{ text: 'pensando', thought: true }, { text: 'Tudo!' }, { functionCall: { name: 'criar_imagem', args: {} } }] },
    { role: 'user', parts: [fotoDaPessoa, { text: 'e este gato?' }] },
  ];
  const fotos = new Map([[fotoDaPessoa.foto.id, { mimeType: 'image/jpeg', data: 'AAAA' }]]);
  const pedacos = [];
  const usos = [];
  const r = await S.gerarComOutraIa({ outra: await S.outraIa(), base, sistema: 'Seja breve.', fotos, nivel: 'simples', aoTexto: (p) => pedacos.push(p), aoUso: (m, u) => usos.push([m, u.entrada, u.saida]), podePassar: true });
  assert.deepEqual([...pedacos], ['Olá, ', 'tudo bem?']);
  assert.equal(r.texto, 'Olá, tudo bem?');
  assert.equal(r.modelo, 'GPT · GPT-5.2');
  assert.deepEqual(usos, [['GPT · GPT-5.2', 100, 20]]);
  const p = pedidos[pedidos.length - 1];
  assert.equal(p.url, 'https://api.openai.com/v1/responses');
  assert.equal(new Headers(p.o.headers).get('authorization'), `Bearer ${CHAVE_GPT}`);
  assert.ok(!p.url.includes(CHAVE_GPT) && !p.o.body.includes(CHAVE_GPT));
  assert.deepEqual([p.o.credentials, p.o.referrerPolicy, p.o.redirect, p.o.cache], ['omit', 'no-referrer', 'error', undefined]);
  assert.deepEqual([p.corpo.instructions, p.corpo.store, p.corpo.stream, p.corpo.max_output_tokens], ['Seja breve.', false, true, 32000]);
  assert.deepEqual(p.corpo.reasoning, { effort: 'low' }, 'um pedido simples pensa pouco');
  const ultima = p.corpo.input[p.corpo.input.length - 1];
  assert.deepEqual(ultima.content, [{ type: 'input_text', text: '[foto que a pessoa mandou: "gato.jpg"]' }, { type: 'input_image', detail: 'auto', image_url: 'data:image/jpeg;base64,AAAA' }, { type: 'input_text', text: 'e este gato?' }], 'a foto vai, ao lado do nome dela');
  assert.ok(!JSON.stringify(p.corpo).includes('pensando') && !JSON.stringify(p.corpo).includes('mensagem solta'), 'o pensamento e a fala solta do começo não vão');
  // o Ultra: o mesmo modelo, pensando no máximo dele
  await S.gerarComOutraIa({ outra: await S.outraIa(), base, nivel: 'simples', ultra: true, aoTexto: () => {} });
  assert.match(pedidos[pedidos.length - 1].corpo.reasoning.effort, /^(?:high|xhigh|max)$/);
  // o Claude: o formato da Anthropic, com o cabeçalho que libera o navegador
  dados.set('ias-web', { ...dados.get('ias-web'), provider: 'claude' });
  resposta = () => sse([
    { type: 'message_start', message: { model: 'claude-opus-9', usage: { input_tokens: 10 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Oi!' } }, { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3 } }, { type: 'message_stop' },
  ]);
  const rc = await S.gerarComOutraIa({ outra: await S.outraIa(), base, sistema: 'Seja breve.', fotos, aoTexto: () => {} });
  assert.equal(rc.texto, 'Oi!');
  const pc = pedidos[pedidos.length - 1];
  assert.equal(pc.url, 'https://api.anthropic.com/v1/messages');
  const h = new Headers(pc.o.headers);
  assert.equal(h.get('x-api-key'), CHAVE_CLAUDE);
  assert.equal(h.get('anthropic-version'), require('../src/providers/anthropic').VERSAO_API);
  assert.equal(h.get('anthropic-dangerous-direct-browser-access'), 'true');
  assert.equal(pc.corpo.system, 'Seja breve.');
  assert.equal(pc.corpo.messages[0].role, 'user');
  assert.ok(pc.corpo.messages.at(-1).content.some((b) => b.type === 'image' && b.source.data === 'AAAA'), 'a foto vai para o Claude também');
});

test('outras IAs na web: o que o modelo não recebe passa para o Gemini; sem a chave dele, o modelo lê que a foto não foi', async () => {
  const pedidos = [];
  const fetchFn = async (u, o = {}) => { pedidos.push({ url: String(u), corpo: o.body ? JSON.parse(o.body) : null }); return chatDelta({ content: 'Não vejo a foto.' }); };
  const { S } = ambiente({ caminho: '/chat', dados: comIas('deepseek'), fetchFn });
  const fotos = new Map([[fotoDaPessoa.foto.id, { mimeType: 'image/jpeg', data: 'AAAA' }]]);
  const base = [{ role: 'user', parts: [fotoDaPessoa, { text: 'o que é isto?' }] }];
  const passa = await S.gerarComOutraIa({ outra: await S.outraIa(), base, fotos, aoTexto: () => {}, podePassar: true });
  assert.match(passa.passar, /^O DeepSeek · .* não recebe foto por aqui: quem responde esta é o Gemini\.$/);
  assert.equal(pedidos.length, 0, 'nada foi para a empresa');
  // a foto de uma pergunta antiga não tira a IA da conversa: vai só o nome dela
  const segue = await S.gerarComOutraIa({ outra: await S.outraIa(), base: [...base, { role: 'model', parts: [{ text: 'Um gato.' }] }, { role: 'user', parts: [{ text: 'de que raça?' }] }], fotos, aoTexto: () => {}, podePassar: true });
  assert.equal(segue.texto, 'Não vejo a foto.');
  assert.match(JSON.stringify(pedidos[0].corpo.messages), /gato\.jpg\\" \(a imagem não foi: você não vê imagens/);
  assert.ok(!JSON.stringify(pedidos[0].corpo).includes('AAAA'));
  const sem = await S.gerarComOutraIa({ outra: await S.outraIa(), base, fotos, aoTexto: () => {}, podePassar: false });
  assert.equal(sem.texto, 'Não vejo a foto.');
});

test('outras IAs na web: as ferramentas da conversa; o raciocínio cifrado volta para a mesma IA na rodada seguinte', async () => {
  const pedidos = [];
  let n = 0;
  const fetchFn = async (u, o = {}) => {
    pedidos.push(JSON.parse(o.body));
    n++;
    return n === 1 ? sse([
      { type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'Q2lmcmFkbw' } },
      { type: 'response.output_item.done', item: { type: 'function_call', id: 'fc_1', call_id: 'c1', name: 'compras', arguments: '{"acao":"listar"}' } },
      { type: 'response.completed', response: { model: 'gpt-5.2' } },
    ]) : RESPONSES('A lista tem arroz.');
  };
  const { S } = ambiente({ caminho: '/chat', dados: comIas('gpt'), fetchFn });
  const ferramentas = [{ name: 'compras', description: 'a lista', parameters: { type: 'object', properties: { acao: { type: 'string' } } } }];
  const base = [{ role: 'user', parts: [{ text: 'o que tem na lista?' }] }];
  const r = await S.gerarComOutraIa({ outra: await S.outraIa(), base, ferramentas, aoTexto: () => {} });
  assert.deepEqual(JSON.parse(JSON.stringify(r.chamadas)), [{ functionCall: { name: 'compras', args: { acao: 'listar' }, id: 'c1' } }]);
  assert.equal(pedidos[0].tools[0].name, 'compras');
  const turno = [...base, { role: 'model', parts: r.partes }, { role: 'user', parts: [{ functionResponse: { name: 'compras', response: { result: 'arroz' }, id: 'c1' } }] }];
  const r2 = await S.gerarComOutraIa({ outra: await S.outraIa(), base: turno, ferramentas, aoTexto: () => {} });
  assert.equal(r2.texto, 'A lista tem arroz.');
  assert.deepEqual(pedidos[1].input.map((x) => x.type || x.role), ['message', 'reasoning', 'function_call', 'function_call_output']);
  assert.equal(pedidos[1].input[1].encrypted_content, 'Q2lmcmFkbw');
  // guardada e reaberta sem ferramentas (outra rodada), a chamada vira texto e o raciocínio de outra IA não vai
  const dados = comIas('claude');
  const outro = ambiente({ caminho: '/chat', dados, fetchFn: async (u, o) => { pedidos.push(JSON.parse(o.body)); return sse([{ type: 'message_start', message: { model: 'claude-opus-9' } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Ok' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' } }]); } });
  await outro.S.gerarComOutraIa({ outra: await outro.S.outraIa(), base: [...turno, { role: 'model', parts: [{ text: 'A lista tem arroz.' }] }, { role: 'user', parts: [{ text: 'e agora?' }] }], aoTexto: () => {} });
  assert.ok(!JSON.stringify(pedidos.at(-1)).includes('Q2lmcmFkbw'), 'o raciocínio do GPT nunca vai para o Claude');
});

test('outras IAs na web: os erros são textos fixos; a frase da empresa só serve para consertar o pedido', async () => {
  const pedidos = [];
  let resposta;
  const fetchFn = async (u, o = {}) => { pedidos.push({ url: String(u), corpo: o.body ? JSON.parse(o.body) : null }); return resposta(pedidos.length); };
  const dados = comIas('claude');
  const { S } = ambiente({ caminho: '/chat', dados, fetchFn });
  const base = [{ role: 'user', parts: [{ text: 'oi' }] }];
  const pedir = async (mais = {}) => S.gerarComOutraIa({ outra: await S.outraIa(), base, aoTexto: () => {}, ...mais });
  // a empresa que não deixa o navegador falar com ela (CORS) e a chave recusada
  resposta = () => { throw new TypeError('Failed to fetch'); };
  const rr = await pedir();
  assert.match(rr.erro, /^Claude: o navegador não conseguiu falar com api\.anthropic\.com/);
  assert.equal(rr.passageiro, true);
  resposta = () => new Response(`{"error":{"type":"authentication_error","message":"invalid x-api-key ${CHAVE_CLAUDE}"}}`, { status: 401 });
  const r401 = await pedir();
  assert.match(r401.erro, /^Claude: a chave foi recusada \(401\)/);
  assert.ok(!r401.erro.includes(CHAVE_CLAUDE) && !/invalid/.test(r401.erro));
  // o GPT recusa um pedaço do pedido: ele sai sozinho, e a resposta vem (a frase da empresa nunca aparece)
  dados.set('ias-web', { ...dados.get('ias-web'), provider: 'gpt', iaModelos: { gpt: 'gpt-4o' } });
  const antes = pedidos.length;
  resposta = (n) => (n === antes + 1 ? new Response(JSON.stringify({ error: { message: 'max_output_tokens is too large: 32000. This model supports at most 16384 completion tokens.' } }), { status: 400 }) : RESPONSES('Pronto, agora foi.'));
  const avisos = [];
  const r400 = await pedir({ aoAviso: (t) => avisos.push(t) });
  assert.equal(r400.texto, 'Pronto, agora foi.');
  assert.deepEqual(pedidos.slice(antes).map((p) => p.corpo.max_output_tokens), [32000, 16384]);
  assert.ok(!avisos.join(' ').includes('too large'));
  // a cota, a sobrecarga e o texto do meio do caminho: dá para tentar de novo
  resposta = () => new Response('{"error":{"message":"Rate limit"}}', { status: 429 });
  assert.deepEqual([(await pedir()).erro, (await pedir()).passageiro], ['GPT: limite de pedidos (429): espere um pouco.', true]);
  resposta = () => new Response('{"error":{"message":"You exceeded your current quota","code":"insufficient_quota"}}', { status: 429 });
  assert.match((await pedir()).erro, /^GPT: a conta está sem crédito/);
  resposta = () => sse([{ type: 'response.output_text.delta', item_id: 'm', delta: 'Come' }]);
  const cortada = await pedir();
  assert.deepEqual([cortada.texto, cortada.passageiro], ['Come', true]);
  assert.match(cortada.erro, /^GPT: a conexão com api\.openai\.com caiu no meio da resposta\.$/);
  // "Parar" no meio: o que veio fica, sem erro
  const ctrl = new AbortController();
  resposta = () => RESPONSES('Olá, tudo bem?');
  const parada = await pedir({ sinal: ctrl.signal, aoTexto: () => ctrl.abort() });
  assert.deepEqual([parada.parado, parada.erro], [true, undefined]);
});

test('o editor de vídeo e áudio: "Legendar com IA" manda só o som do trecho (WAV) e devolve as legendas conferidas', async () => {
  const pedidos = [];
  const { pedir } = ambiente({ caminho: '/editor', perguntar: async (p, _s, o) => { pedidos.push({ p, o }); return { texto: JSON.stringify({ legendas: [{ inicio: 0.2, fim: 2.5, texto: 'Bom dia a todos' }, { inicio: 3, fim: 99, texto: 'Até logo' }] }) }; } });
  const E = require('../src/site/publico/editor-nucleo');
  const som = Buffer.from(E.wav([new Float32Array(16000 * 4)], 16000)).toString('base64');
  const r = await pedir('/api/editor/legendar', { audio: som, tipo: 'audio/wav', segundos: 4, idioma: 'pt-BR' });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.legendas, [{ inicio: 0.2, fim: 2.5, texto: 'Bom dia a todos' }, { inicio: 3, fim: 4, texto: 'Até logo' }]);
  assert.match(r.corpo.srt, /^1\n00:00:00,200 --> 00:00:02,500\nBom dia a todos\n/);
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].o.emJson, true);
  assert.equal(pedidos[0].o.anexos[0].mimeType, 'audio/wav');
  assert.equal(pedidos[0].o.anexos[0].data, som);
  assert.match(pedidos[0].o.sistema, /Não invente fala/);
  assert.match(pedidos[0].p, /pt-BR/);
  // o que não serve não vai para a IA
  for (const ruim of [{ audio: 'não é base64!', tipo: 'audio/wav', segundos: 4 }, { audio: som, tipo: 'audio/mp3', segundos: 4 }, { audio: som, tipo: 'audio/wav', segundos: 7 * 60 }]) {
    assert.equal((await pedir('/api/editor/legendar', ruim)).status, 400, JSON.stringify(ruim).slice(0, 60));
  }
  assert.equal(pedidos.length, 1);
});

test('Aparelho: pareia com a ponte de verdade (src/ponte.js); o código fica no cofre e não volta; cada ação espera o "sim" de lá', async (t) => {
  const { criarPonte } = require('../src/ponte');
  let sim = true;
  const rodadas = [];
  const ponte = criarPonte({ origem: 'https://gemini.example', perguntar: async () => sim, executar: async (n, a) => { rodadas.push([n, a]); return `ok ${n}`; }, mascarar: (x) => x });
  const { porta, codigo } = await ponte.iniciar(0);
  t.after(() => ponte.fechar());
  // o navegador manda a origem do site sozinho; aqui, o fetch do Node com a mesma origem
  const fetchFn = (u, o) => { assert.match(String(u), /^http:\/\/127\.0\.0\.1:\d+\/ponte\//); return fetch(u, { ...o, headers: { ...o.headers, origin: 'https://gemini.example' } }); };
  const { pedir, dados, S } = ambiente({ caminho: '/aparelho', fetchFn });
  assert.deepEqual([...S.FERRAMENTAS_DA_PONTE], [...require('../src/ponte').FERRAMENTAS], 'a mesma lista do aparelho');
  assert.deepEqual((await pedir('/api/aparelho/estado')).corpo.pareado, false);
  assert.match((await pedir('/api/aparelho/estado')).corpo.ligar, /^gemini-code ponte --origem https:\/\/gemini\.example$/);
  assert.equal((await pedir('/api/aparelho/acao', { acao: 'listar', args: {} })).status, 409, 'sem parear: nada');
  assert.equal((await pedir('/api/aparelho/parear', { porta: 0, codigo })).status, 400);
  assert.equal((await pedir('/api/aparelho/parear', { porta, codigo: 'curto' })).status, 400);
  assert.equal((await pedir('/api/aparelho/parear', { porta, codigo: 'z'.repeat(43) })).status, 401, 'código errado não pareia');
  assert.equal(dados.has('aparelho'), false);
  const p = await pedir('/api/aparelho/parear', { porta, codigo: ` ${codigo} ` });
  assert.equal(p.status, 200);
  assert.equal(JSON.stringify(p.corpo).includes(codigo), false, 'o código não volta para a página');
  assert.deepEqual(dados.get('aparelho').porta, porta);
  const e = await pedir('/api/aparelho/estado');
  assert.equal(e.corpo.ligado, true);
  assert.equal(JSON.stringify(e.corpo).includes(codigo), false);
  const r = await pedir('/api/aparelho/acao', { acao: 'ler', args: { path: 'notas.txt' } });
  assert.deepEqual([r.status, r.corpo.resultado], [200, 'ok read_file']);
  sim = false;
  const n = await pedir('/api/aparelho/acao', { acao: 'shell', args: { command: 'ls' } });
  assert.deepEqual([n.status, n.corpo.recusado], [403, true]);
  assert.deepEqual(rodadas, [['read_file', { path: 'notas.txt' }]], 'recusado no aparelho: nada rodou');
  assert.equal((await pedir('/api/aparelho/acao', { acao: 'apagar_tudo', args: {} })).status, 400);
  // a IA do chat: as ferramentas do aparelho (a lista que ele manda, só as da ponte) e cada chamada com o "sim" de lá
  sim = true;
  const decl = await S.ferramentasDoAparelho();
  assert.deepEqual(decl.map((d) => d.name).sort(), [...S.FERRAMENTAS_DA_PONTE].sort(), 'as declarações do próprio gemini-code');
  assert.deepEqual(JSON.parse(JSON.stringify(await S.rodarNoAparelho('edit_file', { path: 'a.js', old_string: 'a', new_string: 'b' }))), { resultado: 'ok edit_file' });
  assert.deepEqual(rodadas.at(-1), ['edit_file', { path: 'a.js', old_string: 'a', new_string: 'b' }]);
  assert.match((await S.rodarNoAparelho('memory_save', {})).erro, /não passa pela ponte/);
  sim = false;
  assert.deepEqual(Object.keys(await S.rodarNoAparelho('run_shell', { command: 'ls' })).sort(), ['erro', 'recusado']);
  assert.equal((await pedir('/api/aparelho/acao', { acao: 'escrever', args: { path: 'a', content: 'x'.repeat(120 * 1024) } })).status, 413);
  // a ponte desligada: diz como ligar
  await ponte.fechar();
  const d = await pedir('/api/aparelho/acao', { acao: 'listar', args: {} });
  assert.equal(d.status, 502);
  assert.match(d.corpo.erro, /gemini-code ponte --origem https:\/\/gemini\.example/);
  assert.equal((await pedir('/api/aparelho/esquecer')).corpo.pareado, false);
  assert.equal(dados.has('aparelho'), false);
});

test('as ferramentas direto no site (sem o aparelho): compras, desafios, a lista de tarefas e o subagente; a saúde só no modo medicina; os dados só no cofre', async () => {
  const perguntas = [];
  const { S, dados } = ambiente({ caminho: '/chat', perguntar: async (texto, _sinal, o) => ({ texto: `relatório: ${texto.slice(0, 20)} (${o.sistema.slice(0, 14)})` }) });
  const nomes = (modo) => [...S.ferramentasDoSite({ modo }).map((d) => d.name)].sort();
  assert.deepEqual(nomes(''), ['compras', 'delegate_task', 'desafio', 'model3d', 'read_skill', 'todo_write']);
  // a ordem em que vão para a IA (o teste do navegador confere a mesma lista, depois do criar_imagem)
  assert.equal(JSON.stringify(S.ferramentasDoSite({}).map((d) => d.name)), JSON.stringify(['compras', 'desafio', 'todo_write', 'delegate_task', 'read_skill', 'model3d']));
  assert.deepEqual(nomes('medicina'), ['compras', 'delegate_task', 'desafio', 'model3d', 'read_skill', 'saude_consultar', 'saude_registrar', 'todo_write']);
  // as skills que vieram com o site (a pasta skills/ do projeto)
  const sk = S.ferramentasDoSite({}).find((d) => d.name === 'read_skill');
  assert.match(sk.description, /"cyber-defense" \(Defesa cibernetica autorizada/);
  assert.match(await S.rodarFerramentaDoSite('read_skill', { path: 'skills/cyber-defense/SKILL.md' }, {}), /^---\nname: cyber-defense/);
  assert.match(await S.rodarFerramentaDoSite('read_skill', { path: '../../.gemini-code/config.json' }, {}), /^Erro: essa skill não veio com o site/);
  const rodar = (nome, args, o = {}) => S.rodarFerramentaDoSite(nome, args, { perguntar: async (q) => { perguntas.push(q); return o.resposta || 's'; }, modo: o.modo || '' });
  // compras: guardado cifrado no cofre (o cofre de teste guarda o objeto; no navegador o B.dados cifra)
  assert.match(await rodar('compras', { acao: 'adicionar', item: 'arroz 5kg', quantidade: 1, frequencia: 'mensal' }), /arroz/i);
  assert.ok(dados.get('ferramenta:compras.json').itens.some((i) => /arroz/.test(i.nome)), JSON.stringify(dados.get('ferramenta:compras.json')));
  assert.match(await rodar('compras', { acao: 'lista' }), /arroz/i);
  // a saúde: fora do modo medicina, nada; nele, o diário com a referência
  assert.match(await rodar('saude_registrar', { tipo: 'pressao', valor: '13x8' }), /^Erro: saude_registrar só existe no modo medicina/);
  assert.equal(dados.has('ferramenta:saude.json'), false);
  assert.match(await rodar('saude_registrar', { tipo: 'pressao', valor: '13x8' }, { modo: 'medicina' }), /^Anotado: /);
  assert.match(await rodar('saude_consultar', {}, { modo: 'medicina' }), /13/);
  assert.equal(dados.get('ferramenta:saude.json').registros.length, 1);
  // o desafio pergunta antes de criar; "não" não cria; com a hora, o lembrete de todo dia vai para a agenda do navegador
  assert.match(await rodar('desafio', { acao: 'criar', nome: 'caminhada', dias: 10 }, { resposta: 'n' }), /não quis criar/);
  assert.match(perguntas.at(-1), /^Criar o desafio "caminhada" \(10 dias\)\?$/);
  assert.match(await rodar('desafio', { acao: 'criar', nome: 'caminhada', dias: 10, hora: '07:30' }), /^Desafio criado \[[0-9a-f]{6}\]: caminhada, 10 dias .*lembrete às 07:30/);
  const rotina = dados.get('rotinas-web').find((r) => r.category === 'desafios');
  assert.equal(rotina.status, 'ativa');
  assert.equal(rotina.trigger.expression, '30 7 * * *');
  assert.match(await rodar('desafio', { acao: 'feito' }), /^Marcado: caminhada, dia 1\/10/);
  // a lista de tarefas e o subagente
  assert.match(await rodar('todo_write', { todos: [{ content: 'Comprar pão', status: 'in_progress' }] }), /\[~\] Comprar pão/);
  assert.match(await rodar('delegate_task', { task: 'resuma o plano' }), /^Relatório do subagente:\nrelatório: resuma o plano \(Você é um suba\)/);
  assert.match(await rodar('run_shell', {}), /não roda direto no site/);
});

test('o lembrete de todo dia do desafio toca uma vez por dia, na hora, e para depois do fim', async () => {
  const dados = new Map();
  const { S, notificacoes } = ambiente({ caminho: '/chat', dados });
  const agora = new Date();
  const passou = new Date(agora.getTime() - 5 * 60 * 1000);
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  dados.set('rotinas-web', [{ id: '11111111-2222-4333-8444-555555555555', name: 'Desafio: caminhada', trigger: { type: 'cron', expression: `${passou.getMinutes()} ${passou.getHours()} * * *` }, action: { type: 'lembrete', titulo: 'Desafio', texto: 'caminhada — já fez hoje?', ate: '2999-01-01' }, category: 'desafios', status: 'ativa', criadaEm: agora.toISOString() }]);
  if (passou.getDate() !== agora.getDate()) return; // perto da meia-noite: o horário de 5 minutos atrás é de ontem
  await S.conferirAgenda();
  await S.conferirAgenda();
  assert.equal(notificacoes.length, 1, 'uma vez por dia');
  assert.equal(dados.get('rotinas-web')[0].ultimoDia, hoje);
  dados.set('rotinas-web', [{ ...dados.get('rotinas-web')[0], ultimoDia: '', action: { type: 'lembrete', titulo: 'Desafio', texto: 'x', ate: '2000-01-01' } }]);
  await S.conferirAgenda();
  assert.equal(notificacoes.length, 1, 'depois do fim, não toca');
  assert.equal(dados.get('rotinas-web')[0].status, 'concluida');
});

test('o modelo 3D direto no chat do site: a ferramenta do celular sem "saida", montada no navegador, o mesmo arquivo; erros claros', async () => {
  const { S } = ambiente({ caminho: '/chat' });
  const d = S.ferramentasDoSite({}).find((x) => x.name === 'model3d');
  assert.ok(d, 'o model3d aparece no chat');
  for (const k of ['saida', 'previa', 'conferir']) assert.equal(Object.prototype.hasOwnProperty.call(d.parameters.properties, k), false, `sem ${k} na web`);
  assert.ok(d.parameters.properties.objetos && d.parameters.properties.formato);
  assert.match(d.description, /Na versão web: o modelo é montado no navegador/);
  const objetos = [{ forma: 'cylinder', escala: [0.6, 0.8, 0.6], cor: '#3366cc', material: 'ceramica' }, { forma: 'torus', posicao: [0.35, 0.4, 0], raio: 0.05, rotacao: [90, 0, 0] }];
  for (const formato of ['glb', 'obj', 'stl']) {
    const r = await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'uma caneca', formato, objetos }, {});
    assert.match(r.texto, new RegExp(`^Modelo 3D criado no navegador: .* \\| ${formato.toUpperCase()} \\| 2 objetos`), r.texto);
    assert.match(r.texto, /A pessoa já vê a prévia/);
    const esperado = require('../src/model3d').montar({ prompt: 'uma caneca', objects: objetos, format: formato, output: `/modelo-3d.${formato}` }).arquivos;
    const modelos = r.arquivos.filter((a) => !a.previa);
    assert.equal(JSON.stringify(modelos.map((a) => a.nome)), JSON.stringify(esperado.map((a) => path.basename(a.caminho))));
    for (let i = 0; i < esperado.length; i++) assert.equal(Buffer.compare(Buffer.from(modelos[i].bytes), esperado[i].bytes), 0, `${formato}: ${modelos[i].nome}`);
    assert.equal(modelos[0].tipo, { glb: 'model/gltf-binary', obj: 'model/obj', stl: 'model/stl' }[formato]);
    const previa = r.arquivos.find((a) => a.previa);
    assert.equal(previa.tipo, 'image/png');
    assert.equal(Buffer.compare(Buffer.from(previa.bytes), PNG_PEQUENO), 0);
  }
  assert.match((await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'x', formato: 'fbx', objetos }, {})).texto, /^Erro: formato inválido/);
  assert.match((await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'x', objetos: [] }, {})).texto, /^Erro: informe a lista objetos/);
  assert.match((await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'x', objetos: [{ forma: 'nuvem' }] }, {})).texto, /^Erro ao criar modelo 3D: /);
  assert.equal((await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'x', objetos: [{ forma: 'nuvem' }] }, {})).arquivos, undefined);
});

test('o modelo 3D (a declaração grande) só vai junto quando a conversa fala dele; as outras vão sempre (v0.108.0)', () => {
  const { S } = ambiente({ caminho: '/chat' });
  const nomes = (o) => JSON.parse(JSON.stringify(S.ferramentasDoSite(o).map((d) => d.name)));
  const tamanho = (o) => JSON.stringify(S.ferramentasDoSite(o)).length;
  const SEMPRE = ['compras', 'desafio', 'todo_write', 'delegate_task', 'read_skill'];
  // sem a fala, a lista completa (como antes)
  assert.deepEqual(nomes({}), [...SEMPRE, 'model3d']);
  // uma pergunta qualquer: sem o 3D, e o pedido fica bem menor
  assert.deepEqual(nomes({ texto: 'me explica recursão em python', historico: [] }), SEMPRE);
  const cheio = tamanho({}), leve = tamanho({ texto: 'oi, tudo bem?', historico: [] });
  assert.ok(cheio - leve > 3000, `o pedido comum fica ${cheio - leve} letras menor (${cheio} -> ${leve})`);
  // o assunto do 3D
  for (const t of ['cria um modelo 3D de uma caneca', 'faz um 3d', 'quero imprimir uma peça', 'me dá um STL de chaveiro', 'um objeto pro Godot'])
    assert.deepEqual(nomes({ texto: t, historico: [] }), [...SEMPRE, 'model3d'], t);
  // numa conversa que já usou ou pediu o 3D, ele continua (a fala de agora pode ser só "deixa mais alta")
  const usou = [{ role: 'user', parts: [{ text: 'faz uma coisa' }] }, { role: 'model', parts: [{ functionCall: { name: 'model3d', args: {} } }] }, { role: 'user', parts: [{ functionResponse: { name: 'model3d', response: {} } }] }];
  assert.deepEqual(nomes({ texto: 'deixa mais alta', historico: usou }), [...SEMPRE, 'model3d']);
  const pediu = [{ role: 'user', parts: [{ text: 'quero um modelo 3D de uma casa' }] }, { role: 'model', parts: [{ text: 'De que tamanho?' }] }];
  assert.deepEqual(nomes({ texto: 'grande, com telhado', historico: pediu }), [...SEMPRE, 'model3d']);
  // o contexto que a página pôs junto não conta como assunto (o texto de uma página pode ter qualquer palavra)
  const comContexto = [{ role: 'user', parts: [{ text: 'o que diz o 16?\n\n[Bíblia aberta na página: o modelo 3D da peça]' }] }];
  assert.deepEqual(nomes({ texto: 'e o seguinte?', historico: comContexto }), SEMPRE);
  // a saúde, no modo medicina, vai sempre
  assert.deepEqual(nomes({ modo: 'medicina', texto: 'estou com dor de cabeça', historico: [] }), ['saude_registrar', 'saude_consultar', ...SEMPRE]);
});

test('o modelo 3D vem só quando a IA chama (v0.108.0): a declaração já está no ferramentas-web.js, igual à de sempre', async () => {
  const com = ambiente({ caminho: '/chat' });
  const { S, tags, arquivos } = ambiente({ caminho: '/chat', sem3d: true });
  // a mesma declaração, sem o arquivo do 3D na página
  const decl = (x) => JSON.stringify(x.S.ferramentasDoSite({}).find((d) => d.name === 'model3d'));
  assert.ok(decl({ S }), 'o model3d aparece sem o model3d-web.js');
  assert.equal(decl({ S }), decl(com));
  assert.equal(tags.length, 0, 'nada baixado antes de a IA chamar');
  // a primeira chamada baixa o arquivo (uma tag só, do próprio site) e monta igual ao celular
  const objetos = [{ forma: 'cube', escala: [1, 1, 1] }];
  const [r1, r2] = await Promise.all([
    S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'um cubo', formato: 'stl', objetos }, {}),
    S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'um cubo', formato: 'stl', objetos }, {}),
  ]);
  assert.deepEqual(tags, [{ nome: 'script', src: '/model3d-web.js', async: true }], 'uma tag só, mesmo com duas chamadas juntas');
  const esperado = require('../src/model3d').montar({ prompt: 'um cubo', objects: objetos, format: 'stl', output: '/modelo-3d.stl' }).arquivos[0].bytes;
  for (const r of [r1, r2]) assert.equal(Buffer.from(r.arquivos.find((a) => !a.previa).bytes).toString('hex'), Buffer.from(esperado).toString('hex'));
  await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'um cubo', formato: 'stl', objetos }, {});
  assert.equal(tags.length, 1, 'depois de carregado, não baixa de novo');
  // o arquivo vai para o site e para o service worker, sem tag em página nenhuma
  assert.ok(typeof arquivos['model3d-web.js'] === 'string' && arquivos['model3d-web.js'].length > 50000);
  assert.ok(arquivos['sw.js'].includes('"/model3d-web.js"'), 'o service worker guarda o 3D para abrir sem internet');
});

test('o modelo 3D que não baixou vira um erro para a IA, e a próxima chamada tenta de novo (v0.108.0)', async () => {
  const { S, tags } = ambiente({ caminho: '/chat', sem3d: 1 });
  const objetos = [{ forma: 'cube', escala: [1, 1, 1] }];
  const r1 = await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'um cubo', formato: 'stl', objetos }, {});
  assert.match(r1.texto, /^Erro: o modelo 3D não carregou nesta página/);
  assert.ok(!r1.arquivos);
  const r2 = await S.rodarFerramentaDoSite('model3d', { acao: 'gerar', prompt: 'um cubo', formato: 'stl', objetos }, {});
  assert.ok(r2.arquivos && r2.arquivos.length, 'na segunda vez baixou e montou');
  assert.equal(tags.length, 2);
});

test('a voz da IA no site (v0.108.0): o audio só vai quando a conversa fala de áudio, chama a voz do Gemini e devolve o WAV', async () => {
  const pedidosDeFala = [];
  const WAV = Uint8Array.from([...Buffer.from('RIFF'), 36, 0, 0, 0, ...Buffer.from('WAVEfmt ')]);
  const { S } = ambiente({ caminho: '/chat', falar: async (o, sinal) => { pedidosDeFala.push({ ...o, sinal: Boolean(sinal) }); return { bytes: WAV, segundos: 1.5, modelo: 'gemini-3.8-flash-tts' }; } });
  const nomes = (o) => JSON.parse(JSON.stringify(S.ferramentasDoSite(o).map((d) => d.name)));
  assert.ok(nomes({}).includes('audio'), 'na lista completa');
  assert.ok(!nomes({ texto: 'me explica frações', historico: [] }).includes('audio'), 'uma pergunta qualquer não leva o audio');
  for (const t of ['grava um áudio dizendo oi', 'lê isso em voz alta', 'faz uma narração do texto', 'quero um wav'])
    assert.ok(nomes({ texto: t, historico: [] }).includes('audio'), t);
  const d = S.ferramentasDoSite({}).find((x) => x.name === 'audio');
  assert.equal(d.parameters.properties.voz.enum.length, 30, 'só as vozes prontas do Google');
  assert.match(d.description, /nunca imite a voz de uma pessoa real/);
  const r = await S.rodarFerramentaDoSite('audio', { texto: 'Olá!', voz: 'Kore', estilo: 'calmo' }, { sinal: new AbortController().signal });
  assert.deepEqual(pedidosDeFala, [{ texto: 'Olá!', voz: 'Kore', estilo: 'calmo', sinal: true }]);
  assert.match(r.texto, /^Fala criada \(1\.5 s, gemini-3\.8-flash-tts, voz Kore\)/);
  assert.equal(r.arquivos.length, 1);
  assert.equal(r.arquivos[0].tipo, 'audio/wav');
  assert.equal(r.arquivos[0].fala, true);
  assert.equal(Buffer.from(r.arquivos[0].bytes).toString('hex'), Buffer.from(WAV).toString('hex'));
  // o erro da voz volta para a IA, sem arquivo
  const { S: S2 } = ambiente({ caminho: '/chat', falar: async () => ({ erro: 'a cota de voz da sua chave acabou por agora' }) });
  const r2 = await S2.rodarFerramentaDoSite('audio', { texto: 'Olá!' }, {});
  assert.equal(r2.texto, 'Erro: a cota de voz da sua chave acabou por agora');
  assert.ok(!r2.arquivos);
  // sem a voz nesta página, o audio nem aparece
  const { S: S3 } = ambiente({ caminho: '/chat' });
  assert.ok(!S3.ferramentasDoSite({}).some((x) => x.name === 'audio'));
});
