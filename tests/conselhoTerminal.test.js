'use strict';
// v0.89.0: o Conselho no terminal (src/conselhoCommands.js) — "gemini-code conselho" e o "/conselho" do chat: as
// opções (na linha de comando, separadas pelo shell; no chat, como a pessoa escreve, com aspas ou sem), o que não chama
// a IA (a ajuda, os objetivos, os erros de antes), a chave colada que nunca vai para a IA, o andamento com os nomes da
// lista fixa, o veredito (o filtro de palavrões, o --json), as três perguntas do chat (Enter pula; Ctrl+C cancela), a
// conversa que o conselho lê (como no site) e o veredito que entra nela.
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-conselho-terminal-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const N = require('../src/site/publico/conselho-nucleo');
const conselho = require('../src/conselho');
const C = require('../src/conselhoCommands');
const seguranca = require('../src/seguranca');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const IDEIA = 'Vender marmitas fit para as academias do bairro, com entrega de bicicleta.';
// uma chave de mentira (em pedaços: a varredura de segredos do projeto não pode acusar este arquivo)
const URI_FALSA = 'mongodb+srv://joao:' + 'senhaFalsa' + '9x@cluster0.ab1cd.mongodb.net/loja';
const ESC = String.fromCharCode(0x1b);
const opiniao = (nota, extra = {}) => JSON.stringify({ recusa: false, resumo: `Na minha lente, nota ${nota}.`, pros: ['tem procura'], contras: ['margem apertada'], premissas: ['as academias aceitam'], teste: 'vender 20 numa semana', pergunta: 'qual o preço?', gravidade: 'baixa', confianca: 'media', nota, ...extra });
const relator = (veredito = 'vale') => JSON.stringify({ recusa: false, frase: 'Dá para começar pequeno.', forcas: ['procura'], riscos: ['margem'], mudancas: ['começar com uma academia'], premissas: ['recorrência'], teste: { oQue: 'a recorrência', como: 'pré-venda no WhatsApp', sucesso: '15 pedidos', prazo: '1 semana' }, mudaria: 'o custo por marmita', divergencias: '', perguntas: ['qual o preço?'], veredito });

/** O conselho de verdade (src/conselho.js) com uma IA de mentira; guarda cada pergunta. */
function comIaDeMentira({ nota = 6, veredito = 'vale', antes = null } = {}) {
  const pedidos = [];
  const chat = async (o) => {
    pedidos.push(o);
    if (antes) await antes(o);
    return { text: () => (o.respostaJson === N.ESQUEMA_RELATOR ? relator(veredito) : opiniao(nota)) };
  };
  const avaliar = (o) => conselho.avaliar({ ...o, chat, loadConfig: () => ({ provider: 'gemini', apiKey: 'K' }) });
  return { avaliar, pedidos };
}

const nunca = () => { throw new Error('não devia chamar a IA'); };

test('conselho no terminal: as opções da linha de comando e as do chat (aspas, "renda extra", o apóstrofo da ideia); o que não existe é erro', () => {
  assert.deepEqual(C.lerArgs(['Vender', 'bolo', '--objetivo=Negócio', '--tem', 'R$ 2 mil', '--json']), { ideia: 'Vender bolo', pedido: { objetivo: 'negocio', recursos: 'R$ 2 mil' }, json: true, deu: true });
  assert.deepEqual(C.lerArgs(['--para', 'vizinhos', '--', '--nao-e-opcao', 'ideia']), { ideia: '--nao-e-opcao ideia', pedido: { publico: 'vizinhos' }, json: false, deu: true }, '"--" encerra as opções');
  assert.deepEqual(C.lerArgs(['--objetivo', 'renda extra', 'ideia']).pedido, { objetivo: 'negocio' });
  for (const [args, erro] of [
    [['ideia', '--modelo', 'x'], /opção desconhecida: --modelo/],
    [['ideia', '--tem'], /falta o valor de --tem/],
    [['ideia', '--json=sim'], /--json não leva valor/],
    [['ideia', '--objetivo', 'xpto'], /objetivo desconhecido: "xpto". Use negocio, pessoal, social, trabalho ou outro/],
  ]) assert.throws(() => C.lerArgs(args), erro);

  // no chat, ninguém separa os argumentos: a ideia fica como foi escrita
  assert.deepEqual(C.lerDoChat(`${IDEIA} --objetivo negocio --tem R$ 2 mil e uma bicicleta`), { ideia: `${IDEIA} `, pedido: { objetivo: 'negocio', recursos: 'R$ 2 mil e uma bicicleta' }, deu: true });
  const agua = C.lerDoChat("Caixa d'água que avisa vazamento --objetivo renda extra --para condomínios");
  assert.deepEqual(agua, { ideia: "Caixa d'água que avisa vazamento ", pedido: { objetivo: 'negocio', publico: 'condomínios' }, deu: true }, 'o apóstrofo não é aspa; "renda extra" é um objetivo só');
  assert.equal(C.lerDoChat('--objetivo não sei Um app de caronas da faculdade').pedido.objetivo, 'outro');
  assert.equal(C.lerDoChat('--objetivo não sei Um app de caronas da faculdade').ideia.trim(), 'Um app de caronas da faculdade');
  // as aspas do teclado do celular (curvas) e as retas; a ideia continua depois do valor entre aspas
  const curvas = C.lerDoChat('--tem “R$ 500” Um app de caronas --para "alunos da federal" para a faculdade');
  assert.deepEqual(curvas.pedido, { recursos: 'R$ 500', publico: 'alunos da federal' });
  assert.equal(curvas.ideia.replace(/\s+/g, ' ').trim(), 'Um app de caronas para a faculdade');
  assert.deepEqual(C.lerDoChat('Uma loja -- online de bolos'), { ideia: 'Uma loja -- online de bolos', pedido: {}, deu: false }, '"--" sozinho é texto');
  for (const [texto, erro] of [
    ['Uma ideia --objetvo negocio', /opção desconhecida: --objetvo\. Use --objetivo, --tem ou --para/],
    ['Uma ideia --tem --para x', /falta o valor de --tem/],
    ['Uma ideia --tem "sem fechar', /faltou fechar as aspas de --tem/],
    ['Uma ideia --objetivo xpto', /objetivo desconhecido/],
    ['Uma ideia --para', /falta o valor de --para/],
  ]) assert.throws(() => C.lerDoChat(texto), erro, texto);

  // o objetivo: o número do menu, o nome ou como a pessoa fala; nada herdado de Object
  assert.equal(C.acharObjetivo('1'), 'negocio');
  assert.equal(C.acharObjetivo('5'), 'outro');
  assert.equal(C.acharObjetivo('Hobby'), 'pessoal');
  assert.equal(C.acharObjetivo('FACULDADE'), 'trabalho');
  for (const x of ['6', '0', '__proto__', 'constructor', 'toString', '']) assert.equal(C.acharObjetivo(x), null, x);
  assert.deepEqual(C.OBJETIVOS_NO_MENU, Object.keys(N.OBJETIVOS), 'o menu segue a lista do núcleo');
  for (const k of Object.values(C.APELIDOS_OBJETIVO)) assert.ok(Object.prototype.hasOwnProperty.call(N.OBJETIVOS, k), k);
});

test('gemini-code conselho: a ajuda e os objetivos não chamam a IA; sem ideia, ideia curta, uma chave colada e um objetivo errado param antes', async () => {
  const ajuda = await C.executar(['ajuda'], { avaliar: nunca });
  assert.equal(ajuda.codigo, 0);
  assert.ok(ajuda.linhas.some((l) => l.texto.includes('--objetivo')) && ajuda.linhas.some((l) => l.texto === `  ${N.AVISO}`));
  const obj = await C.executar(['objetivos'], { avaliar: nunca });
  assert.equal(obj.codigo, 0);
  assert.equal(obj.linhas.filter((l) => /^ {2}\d\) /.test(l.texto)).length, 5);
  for (const [args, erro] of [
    [[], /^Erro: escreva a ideia\.$/],
    [['marmita', 'fit'], /conte um pouco mais da ideia/],
    [['Vender', 'bolo', '--objetivo', 'xpto'], /objetivo desconhecido/],
    [[`Um app que guarda ${URI_FALSA} e vende acesso`], /a ideia parece ter uma chave/],
    [[IDEIA, '--tem', `a senha ${URI_FALSA}`], /tire a chave de "--tem" e "--para"/],
    [[IDEIA, '--tem', 'x'.repeat(301)], /passou de 300 caracteres/],
  ]) {
    const r = await C.executar(args, { avaliar: nunca });
    assert.equal(r.codigo, 1, args.join(' '));
    assert.match(r.linhas[0].texto, erro);
    assert.equal(r.linhas[0].nivel, 'erro');
    assert.ok(!JSON.stringify(r).includes('senhaFalsa'), 'a chave não aparece nem no erro');
  }
});

test('gemini-code conselho: o andamento com os nomes da lista, o veredito com o teto da nota, o filtro do que aparece, o --json e os erros', async () => {
  const ia = comIaDeMentira({ nota: 6, veredito: 'vale' });
  const andamento = [];
  const avisos = [];
  const r = await C.executar([IDEIA, '--objetivo', 'negocio', '--tem', 'R$ 2 mil'], {
    avaliar: (o) => ia.avaliar({ ...o, chat: undefined }),
    aoAndamento: (l) => andamento.push(l),
    aoAviso: (t) => avisos.push(t),
    filtrar: (t) => t.replace('Nota do conselho', 'NOTA DO CONSELHO'),
  });
  assert.equal(r.codigo, 0, JSON.stringify(r.linhas));
  assert.equal(ia.pedidos.length, 6);
  assert.ok(ia.pedidos.every((p) => p.history[0].parts[0].text.includes('O objetivo da pessoa: ganhar dinheiro') && p.history[0].parts[0].text.includes('⟦R$ 2 mil⟧')));
  assert.equal(r.linhas[0].texto, '');
  assert.deepEqual(r.linhas[1], { nivel: 'aviso', texto: 'Conselho: 🟡 Vale, com mudanças' }, 'o relator disse "vale", mas a nota 6 sustenta no máximo "vale, com mudanças"');
  assert.ok(r.linhas.some((l) => l.texto === 'NOTA DO CONSELHO: 6 de 10 (confiança média)'), 'o filtro passa pelo que aparece');
  assert.ok(r.linhas.some((l) => /O relator chegou a "Vale a pena", mas a nota do conselho \(6\)/.test(l.texto)));
  assert.deepEqual(r.linhas[r.linhas.length - 1], { nivel: 'dim', texto: N.AVISO });
  assert.equal(andamento[0].texto, '👥 O conselho está avaliando a sua ideia: 5 conselheiros, cada um pela sua lente e sem ver os outros…');
  assert.deepEqual(andamento.slice(1, 6).map((l) => l.texto).sort(), N.CONSELHEIROS.map((c) => `   ${c.emoji} ${c.nome}: nota 6`).sort());
  assert.equal(andamento[6].texto, '   ⚖\ufe0f Relator: juntando as opiniões no veredito…');
  assert.ok(andamento.every((l) => l.nivel === 'dim'));
  assert.deepEqual(avisos, []);

  // os eventos do núcleo: só os ids da lista, com os nomes dela (nunca do evento) e a nota dentro de 0..10
  assert.equal(C.linhaDoAndamento({ etapa: 'conselheiro', id: '__proto__', estado: 'pronto', nota: 5 }), null);
  assert.equal(C.linhaDoAndamento({ etapa: 'conselheiro', id: 'usuario', estado: 'pronto', nota: 99, nome: 'OUTRO NOME' }).texto, '   🙋 Quem usaria: nota 10');
  assert.equal(C.linhaDoAndamento({ etapa: 'conselheiro', id: 'cetico', estado: 'falhou' }).texto, '   🧐 O cético: não respondeu');
  assert.equal(C.linhaDoAndamento({ etapa: 'conselheiro', id: 'riscos', estado: 'recusou' }).texto, '   🚨 Riscos e regras: recusou avaliar');
  assert.equal(C.linhaDoAndamento({ etapa: 'outra' }), null);
  assert.equal(C.linhaDoAndamento(null), null);

  // o --json: o resultado inteiro para scripts (com o rótulo e o aviso), sem o texto do terminal
  const j = await C.executar([IDEIA, '--json'], { avaliar: comIaDeMentira({ nota: 8, veredito: 'vale' }).avaliar });
  assert.equal(j.codigo, 0);
  assert.equal(j.linhas.length, 1);
  const dados = JSON.parse(j.linhas[0].texto);
  assert.equal(dados.veredito, 'vale');
  assert.equal(dados.rotulo, 'Vale a pena');
  assert.equal(dados.aviso, N.AVISO);
  assert.equal(dados.nota, 8);
  assert.equal(dados.conselheiros.length, 5);

  // o aviso do provedor (o modelo trocado) chega limpo, uma vez
  const comAviso = comIaDeMentira({ antes: async (o) => { o.onAviso(`troquei de modelo${ESC}[2J`); } });
  const vistos = [];
  await C.executar([IDEIA], { avaliar: comAviso.avaliar, aoAviso: (t) => vistos.push(t) });
  assert.deepEqual(vistos, ['troquei de modelo[2J']);

  // um erro da IA (a chave recusada) e o "Parar"
  const chaveRuim = comIaDeMentira({ antes: async () => { throw Object.assign(new Error('a chave do Gemini foi recusada'), { status: 400, trocarChave: true }); } });
  const e = await C.executar([IDEIA], { avaliar: chaveRuim.avaliar });
  assert.equal(e.codigo, 1);
  assert.deepEqual(e.linhas, [{ nivel: 'erro', texto: 'Erro no conselho: a chave do Gemini foi recusada' }]);
  assert.equal(chaveRuim.pedidos.length, N.CONCORRENCIA, 'o erro que vale para todos para o conselho na hora: só os que já estavam no ar, nenhum depois (nem o relator)');
  const ctrl = new AbortController();
  const lento = comIaDeMentira({ antes: async () => { ctrl.abort(); } });
  const p = await C.executar([IDEIA], { avaliar: lento.avaliar, signal: ctrl.signal });
  assert.deepEqual(p, { linhas: [{ nivel: 'aviso', texto: 'Conselho parado.' }], codigo: 130 });
});

test('/conselho no chat: pergunta o objetivo, o que a pessoa tem e para quem é (Enter pula); lê a conversa como o site; o veredito entra nela', async () => {
  const anterior = [
    { role: 'user', parts: [{ text: 'quero vender marmitas fit no meu bairro\n\n[contexto adicionado por hook do usuário]\nSEGREDO-DO-HOOK' }] },
    { role: 'model', parts: [{ functionCall: { name: 'web_fetch', args: { url: 'https://exemplo.com' } } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'web_fetch', response: { ok: 'RESULTADO-DA-FERRAMENTA' } } }] },
    { role: 'model', parts: [{ text: 'Boa! Conte para quem você venderia.' }] },
    { role: 'user', parts: [{ text: N.falaDaPessoa('Uma ideia de antes, já avaliada pelo conselho.', { objetivo: 'pessoal' }) }] },
    { role: 'model', parts: [{ text: `${N.TITULO}: ✅ Vale a pena\n\nVEREDITO-ANTIGO` }] },
  ];
  const ia = comIaDeMentira({ nota: 5, veredito: 'testar-antes' });
  const linhas = [];
  const perguntas = [];
  const respostas = ['9', '1', `a senha ${URI_FALSA}`, 'R$ 2 mil e uma bicicleta', ''];
  let modelo;
  const r = await C.noChat(`/conselho ${IDEIA}`, {
    history: anterior, modelName: '@cloud',
    escrever: (l) => linhas.push(l),
    perguntar: async (t) => { perguntas.push(t); return respostas.shift(); },
    avaliar: (o) => { modelo = o.modelName; return ia.avaliar(o); },
  });
  assert.deepEqual(perguntas, [
    'Objetivo (1 a 5; Enter pula): ', 'Objetivo (1 a 5; Enter pula): ',
    'O que você já tem para começar? (dinheiro, tempo, o que sabe fazer; Enter pula): ', 'O que você já tem para começar? (dinheiro, tempo, o que sabe fazer; Enter pula): ',
    'Para quem é? (Enter pula): ',
  ], 'um número fora do menu e uma chave colada pedem de novo; Enter pula');
  const textos = linhas.map((l) => l.texto);
  assert.ok(textos.includes('   1) Ganhar dinheiro (negócio ou renda extra)'));
  assert.ok(textos.includes('Responda com o número (1 a 5) ou Enter para pular.'));
  assert.ok(textos.includes('Isso parece uma chave (uma senha, um token): ela iria para a IA. Escreva sem a chave.'));
  assert.equal(modelo, '@cloud', 'o modelo deste chat (/model, /local, /cloud) vale para o conselho');
  const enviado = ia.pedidos[0].history[0].parts[0].text;
  assert.ok(enviado.includes('O objetivo da pessoa: ganhar dinheiro') && enviado.includes('⟦R$ 2 mil e uma bicicleta⟧') && enviado.includes('Para quem é: não disse.'));
  assert.ok(enviado.includes('Pessoa: quero vender marmitas fit no meu bairro') && enviado.includes('Assistente: Boa! Conte para quem você venderia.'), 'a conversa vai junto, como dado');
  for (const fora of ['SEGREDO-DO-HOOK', 'RESULTADO-DA-FERRAMENTA', 'VEREDITO-ANTIGO', 'senhaFalsa']) assert.ok(!JSON.stringify(ia.pedidos).includes(fora), `${fora} não vai para o conselho`);
  assert.ok(textos.includes('Conselho: 🧪 Teste antes de investir'));
  assert.equal(textos[textos.length - 1], '(o veredito ficou na conversa: pode perguntar sobre ele; /conselho de novo avalia com as mudanças)');

  // o veredito entra na conversa: a fala "Conselho: <ideia>" (o resto atrás da marca) e o Markdown do site
  assert.equal(r.history.length, anterior.length + 2);
  assert.deepEqual(r.history.slice(0, anterior.length), anterior);
  const fala = r.history[anterior.length];
  assert.equal(fala.role, 'user');
  assert.equal(fala.parts[0].text, N.falaDaPessoa(IDEIA, { objetivo: 'negocio', recursos: 'R$ 2 mil e uma bicicleta' }));
  const md = r.history[anterior.length + 1];
  assert.equal(md.role, 'model');
  assert.ok(md.parts[0].text.startsWith(`${N.TITULO}: 🧪 Teste antes de investir`));
  // e a conversa seguinte (no site ou no próximo /conselho) vê "Conselho: <ideia>", sem a marca
  const vistas = C.conversaDoHistorico(r.history);
  assert.deepEqual(vistas.slice(-2).map((m) => [m.quem, m.texto.split('\n')[0]]), [['voce', `${N.PREFIXO}${IDEIA}`], ['agente', `${N.TITULO}: 🧪 Teste antes de investir`]]);
});

test('/conselho no chat: com opções não pergunta nada; a ajuda, a conversa encerrada, o Ctrl+C e os erros não mudam a conversa', async () => {
  // com qualquer opção, a pessoa disse o que queria: nada de perguntas
  const ia = comIaDeMentira({ nota: 7 });
  const r = await C.noChat(`/conselho ${IDEIA} --objetivo hobby`, { perguntar: nunca, avaliar: ia.avaliar, ultra: true, escrever: () => {} });
  assert.equal(r.history.length, 2);
  assert.ok(ia.pedidos[0].history[0].parts[0].text.includes('O objetivo da pessoa: um projeto pessoal ou um hobby'));
  assert.ok(ia.pedidos.every((p) => !('modelName' in p)), 'sem /model no chat, o modelo do conselho');
  const comUltra = [];
  await C.noChat(`/conselho ${IDEIA} --objetivo hobby`, { perguntar: nunca, avaliar: comIaDeMentira().avaliar, ultra: true, escrever: (l) => comUltra.push(l.texto) });
  assert.ok(comUltra.includes('(o conselho usa o modelo de sempre, sem o Ultra: são seis perguntas, e o Ultra gastaria a cota seis vezes)'));

  // não é o comando; a ajuda; os objetivos; sem ideia; ideia curta (antes das perguntas)
  assert.equal(await C.noChat('/conselhos x', { avaliar: nunca }), null);
  assert.equal(await C.noChat('oi', { avaliar: nunca }), null);
  for (const [cmd, espera] of [
    ['/conselho', /^Uso: \/conselho A IDEIA/],
    ['/conselho ajuda', /^Uso: \/conselho A IDEIA/],
    ['/conselho objetivos', /^Os objetivos/],
    ['/conselho --objetivo negocio', /^Erro: escreva a ideia depois de \/conselho/],
    ['/conselho marmita fit', /^Erro: conte um pouco mais da ideia/],
    [`/conselho ${IDEIA} --xyz 1`, /^Erro: opção desconhecida: --xyz/],
    [`/conselho Um app que guarda ${URI_FALSA} --objetivo negocio`, /^Erro: a ideia parece ter uma chave/],
  ]) {
    const linhas = [];
    const r2 = await C.noChat(cmd, { perguntar: nunca, avaliar: nunca, escrever: (l) => linhas.push(l) });
    assert.deepEqual(r2, {}, cmd);
    assert.match(linhas[0].texto, espera, cmd);
  }

  // a IA encerrou a conversa (foi ofendida): o conselho só numa conversa nova
  const encerrada = [{ role: 'user', parts: [{ text: 'ofensa' }] }, { role: 'model', parts: [{ text: `Peço respeito. ${seguranca.MARCA_ENCERRAR}` }] }];
  const avisos = [];
  assert.deepEqual(await C.noChat(`/conselho ${IDEIA}`, { history: encerrada, perguntar: nunca, avaliar: nunca, escrever: (l) => avisos.push(l.texto) }), {});
  assert.deepEqual(avisos, [`${seguranca.AVISO_ENCERRADA} Digite /nova.`]);

  // Ctrl+C numa pergunta: nada vai para a IA
  const ctrl = new AbortController();
  const cancelado = [];
  const r3 = await C.noChat(`/conselho ${IDEIA}`, { signal: ctrl.signal, avaliar: nunca, escrever: (l) => cancelado.push(l.texto), perguntar: async () => { ctrl.abort(); return ''; } });
  assert.deepEqual(r3, {});
  assert.equal(cancelado[cancelado.length - 1], '(conselho cancelado: nada foi enviado)');

  // Ctrl+C no meio do conselho e um erro: a conversa fica como estava
  const ctrl2 = new AbortController();
  const parado = [];
  const r4 = await C.noChat(`/conselho ${IDEIA} --objetivo negocio`, { signal: ctrl2.signal, avaliar: comIaDeMentira({ antes: async () => { ctrl2.abort(); } }).avaliar, escrever: (l) => parado.push(l.texto) });
  assert.deepEqual(r4, {});
  assert.equal(parado[parado.length - 1], '(conselho parado: nada ficou na conversa)');
  const erro = [];
  const r5 = await C.noChat(`/conselho ${IDEIA} --objetivo negocio`, { avaliar: async () => { throw Object.assign(new Error(`quota acabou${ESC}]52;c;x`), { status: 429 }); }, escrever: (l) => erro.push(l) });
  assert.deepEqual(r5, {});
  assert.deepEqual(erro, [{ nivel: 'erro', texto: 'Erro no conselho: quota acabou]52;c;x' }], 'o texto do erro sai sem os controles do terminal');
});

test('/conselho de novo (v0.90.0): escolhe as mudanças e responde às perguntas; um conselho novo do zero, com a nota de antes ao lado; sem o veredito na conversa, nada vai', async () => {
  assert.deepEqual(C.interpretarNoChat('/conselho de novo'), { deNovo: true });
  assert.deepEqual(C.interpretarNoChat('/conselho  De   Novo '), { deNovo: true });
  assert.equal(C.interpretarNoChat('/conselho de novo vender bolo na feira do bairro aos domingos').ideia, 'de novo vender bolo na feira do bairro aos domingos', 'com mais texto, é uma ideia');
  assert.match(C.interpretarNoChat('/conselho ajuda').linhas.map((l) => l.texto).join('\n'), /\/conselho de novo: avalia de novo com as mudanças/);

  const ia1 = comIaDeMentira({ nota: 5, veredito: 'testar-antes' });
  const r1 = await C.noChat(`/conselho ${IDEIA} --objetivo negocio`, { avaliar: ia1.avaliar, escrever: () => {}, perguntar: nunca });
  const md1 = r1.history.at(-1).parts[0].text;
  assert.deepEqual({ ...r1.memoria, pedido: r1.memoria.pedido.objetivo }, { ideia: IDEIA, pedido: 'negocio', nota: 5, veredito: 'testar-antes', md: md1, mudancas: ['começar com uma academia'], perguntas: ['qual o preço?'] });

  // sem a memória, ou com o veredito fora desta conversa: nada vai (e nada é perguntado)
  for (const [history, anterior] of [[r1.history, null], [[], r1.memoria], [r1.history.slice(0, -1), r1.memoria], [r1.history, { ...r1.memoria, md: 'outro texto' }]]) {
    const avisos = [];
    assert.deepEqual(await C.noChat('/conselho de novo', { history, anterior, avaliar: nunca, perguntar: nunca, escrever: (l) => avisos.push(l.texto) }), {});
    assert.deepEqual(avisos, ['Não há um veredito do conselho nesta conversa para avaliar de novo: use /conselho A IDEIA.']);
  }
  // um veredito sem mudanças nem perguntas
  const semNada = [];
  assert.deepEqual(await C.noChat('/conselho de novo', { history: r1.history, anterior: { ...r1.memoria, mudancas: [], perguntas: [] }, avaliar: nunca, perguntar: nunca, escrever: (l) => semNada.push(l.texto) }), {});
  assert.match(semNada[0], /O último veredito não deixou mudanças nem perguntas/);
  // tudo de fora e nada respondido: a ideia é a mesma, e o conselho não é chamado
  const iguais = [];
  const fila0 = ['n', ''];
  assert.deepEqual(await C.noChat('/conselho de novo', { history: r1.history, anterior: r1.memoria, avaliar: nunca, perguntar: async () => fila0.shift(), escrever: (l) => iguais.push(l.texto) }), {});
  assert.match(iguais.at(-1), /A ideia ficou igual à de antes/);

  // a mudança entra (Enter) e a pergunta é respondida (uma chave colada pede de novo, e não vai)
  const ia2 = comIaDeMentira({ nota: 7, veredito: 'vale' });
  const perguntas = [];
  const fila = ['', `custa ${URI_FALSA}`, 'R$ 25'];
  const linhas = [];
  const r2 = await C.noChat('/conselho de novo', { history: r1.history, anterior: r1.memoria, avaliar: ia2.avaliar, escrever: (l) => linhas.push(l.texto), perguntar: async (t) => { perguntas.push(t); return fila.shift(); } });
  assert.deepEqual(perguntas, ['  Incluir "começar com uma academia"? (S/n): ', '  qual o preço? ', '  qual o preço? ']);
  assert.ok(linhas.includes('Isso parece uma chave (uma senha, um token): ela iria para a IA. Escreva sem a chave.'));
  const ideiaNova = N.ideiaComMudancas({ ideia: IDEIA, mudancas: ['começar com uma academia'], perguntas: ['qual o preço?'], respostas: ['R$ 25'] }).texto;
  const conselheiros = ia2.pedidos.filter((o) => o.respostaJson !== N.ESQUEMA_RELATOR);
  assert.equal(conselheiros.length, 5);
  for (const o of conselheiros) {
    const enviado = JSON.stringify(o.history);
    assert.ok(o.history[0].parts[0].text.includes(`⟦${ideiaNova}⟧`), 'a ideia nova vai como dado');
    assert.ok(enviado.includes('O objetivo da pessoa: ganhar dinheiro'), 'o mesmo objetivo de antes');
    assert.ok(!enviado.includes('Nota do conselho') && !enviado.includes('Antes das mudanças'), 'nenhum conselheiro vê o veredito nem a nota de antes');
  }
  assert.ok(!JSON.stringify(ia2.pedidos).includes('senhaFalsa'), 'a chave colada não vai');
  assert.ok(linhas.includes('Antes das mudanças: 5 de 10 (🧪 Teste antes de investir) → agora: 7 de 10 (+2)'));
  assert.ok(linhas.some((t) => /a nota subir não prova que vai dar certo/.test(t)));
  assert.equal(r2.history.length, r1.history.length + 2);
  assert.equal(r2.history.at(-2).parts[0].text, N.falaDaPessoa(ideiaNova, r1.memoria.pedido));
  assert.match(r2.history.at(-1).parts[0].text, /\*\*Antes das mudanças:\*\* 5 de 10/);
  assert.equal(r2.memoria.nota, 7);
  assert.equal(r2.memoria.md, r2.history.at(-1).parts[0].text, 'a memória nova é a deste veredito');

  // Ctrl+C no meio das perguntas: nada vai
  const ctrl = new AbortController();
  const canc = [];
  assert.deepEqual(await C.noChat('/conselho de novo', { history: r2.history, anterior: r2.memoria, signal: ctrl.signal, avaliar: nunca, escrever: (l) => canc.push(l.texto), perguntar: async () => { ctrl.abort(); return ''; } }), {});
  assert.ok(canc.includes('(conselho cancelado: nada foi enviado)'));
  // a conversa encerrada: também não
  const encerrada = [...r2.history, { role: 'model', parts: [{ text: `Chega.${seguranca.MARCA_ENCERRAR}` }] }];
  assert.deepEqual(await C.noChat('/conselho de novo', { history: encerrada, anterior: r2.memoria, avaliar: nunca, perguntar: nunca, escrever: () => {} }), {});
});
