'use strict';
// v0.73.0: a versão web (src/web/publico/web-nucleo.js e src/webCommands.js). O que precisa valer:
//   - os modelos vêm da lista da própria chave: o "flash" mais novo no normal e o "pro" mais novo no ultra (sem lite,
//     imagem ou embedding); o ultra pensa no máximo e escreve até o limite do modelo;
//   - o pedido só vai ao endereço fixo da API, com um nome de modelo conferido; a chave nunca entra na URL;
//   - o streaming (SSE) é lido mesmo com o \r\n partido entre pedaços; um evento estragado não derruba a resposta;
//   - os erros: o passageiro repete sozinho (com a espera que o Google pedir, até 60 s), o "limit: 0" e a chave ruim
//     não; a mensagem do Google vai curta e sem caracteres de controle;
//   - o cofre: a chave só cifrada no armazenamento, com uma chave mestra que não pode ser exportada;
//   - o criador de site: o HTML tirado da resposta (até de uma cortada), nada que não seja um site;
//   - o servidor deste aparelho: só os arquivos do app, a CSP do app e a da prévia, o Host conferido; exportar só numa
//     pasta nova ou vazia.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-web-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;

const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/web/publico/web-nucleo');
const wc = require('../src/webCommands');

test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const modelo = (nome, extra = {}) => ({ name: `models/${nome}`, supportedGenerationMethods: ['generateContent'], outputTokenLimit: 65536, ...extra });

test('os modelos: o flash mais novo no normal e o pro mais novo no ultra (sem lite, imagem, embedding); o estável ganha da prévia', () => {
  const e = W.escolherModelos([
    modelo('gemini-2.5-pro'), modelo('gemini-2.5-flash'), modelo('gemini-3.6-flash'), modelo('gemini-3.6-flash-preview-09-2026'),
    modelo('gemini-3.6-pro-preview'), modelo('gemini-3.6-flash-lite'), modelo('gemini-3.6-flash-image'), modelo('gemini-3.6-pro-tts'),
    modelo('gemini-4-ultra'), { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    // v0.84.0: voz e imagem com "prévia" no nome também ficam de fora (depois da prévia, só uma data)
    modelo('gemini-9.9-pro-preview-tts'), modelo('gemini-9.9-flash-exp-image-generation'), modelo('gemini-9.9-flash-preview-native-audio-dialog'),
    modelo('gemini-9.9-pro', { supportedGenerationMethods: ['embedContent'] }), modelo('../../evil'), null, { name: 42 },
  ]);
  assert.equal(e.normal, 'gemini-3.6-flash', 'o estável ganha da prévia na mesma versão');
  assert.equal(e.ultra, 'gemini-3.6-pro-preview');
  assert.deepEqual(e.todos, ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-3.6-flash', 'gemini-3.6-flash-preview-09-2026', 'gemini-3.6-pro-preview']);
  assert.equal(e.limites['gemini-2.5-pro'], 65536);
  // sem pro: o ultra é o melhor flash; sem nada: o padrão
  assert.deepEqual([W.escolherModelos([modelo('gemini-3.6-flash')]).ultra, W.escolherModelos([]).normal, W.escolherModelos(null).ultra], ['gemini-3.6-flash', W.PADRAO.normal, W.PADRAO.normal]);
});

test('o histórico da API remove metadados internos como modelo sem alterar a conversa salva', () => {
  const historico = [
    { role: 'user', parts: [{ text: 'Oi', interno: true }], idLocal: 'u1' },
    { role: 'model', parts: [{ text: 'Olá' }], modelo: 'gemini-3.6-flash', idLocal: 'm1' },
    { role: 'user', parts: [{ text: 'Continue' }], modelo: 'metadado indevido' },
    { role: 'function', parts: [{ text: 'resultado interno' }], modelo: 'não permitido' },
    { role: 'model', parts: [{ text: 'Fim', metadado: 'não enviar' }, { inlineData: { mimeType: 'image/png', data: 'x' } }] },
    null,
  ];
  const esperado = [
    { role: 'user', parts: [{ text: 'Oi' }] },
    { role: 'model', parts: [{ text: 'Olá' }] },
    { role: 'user', parts: [{ text: 'Continue' }] },
    { role: 'model', parts: [{ text: 'Fim' }] },
  ];
  const original = structuredClone(historico);
  assert.deepEqual(W.limparHistorico(historico), esperado);
  assert.deepEqual(W.montarPedido({ historico }).contents, esperado);
  assert.deepEqual(historico, original, 'a limpeza não modifica o histórico persistido');
  assert.deepEqual(W.limparHistorico(null), []);
});

test('as ferramentas do chat (v0.96.0): a chamada (com o id e a assinatura do pensamento) e o resultado vão como vieram, sem o cartão da imagem; sem ferramentas no pedido, viram texto; nunca junto do esquema JSON', () => {
  const chamada = { functionCall: { name: 'criar_imagem', args: { descricao: 'um gato', formato: 'quadrado' }, id: 'c1' }, thoughtSignature: 'YXNzaW5h+/_-=' };
  const resultado = { functionResponse: { name: 'criar_imagem', response: { resultado: 'Imagem criada e mostrada na conversa.' }, id: 'c1' }, midia: { id: 'img_00112233aabbccdd', nome: 'imagem-20261210-101010.png', tamanho: 1234 } };
  const historico = [
    { role: 'user', parts: [{ text: 'cria um gato' }] },
    { role: 'model', parts: [{ text: 'Vou criar.' }, chamada] },
    { role: 'user', parts: [resultado] },
    { role: 'model', parts: [{ text: 'Pronto.' }] },
  ];
  const original = structuredClone(historico);
  const DECL = { name: 'criar_imagem', description: 'x', parameters: { type: 'object', properties: {} } };
  const com = W.montarPedido({ historico, ferramentas: [DECL] });
  assert.deepEqual(com.tools, [{ functionDeclarations: [DECL] }]);
  assert.deepEqual(com.contents, [
    { role: 'user', parts: [{ text: 'cria um gato' }] },
    { role: 'model', parts: [{ text: 'Vou criar.' }, { functionCall: { name: 'criar_imagem', args: { descricao: 'um gato', formato: 'quadrado' }, id: 'c1' }, thoughtSignature: 'YXNzaW5h+/_-=' }] },
    { role: 'user', parts: [{ functionResponse: { name: 'criar_imagem', response: { resultado: 'Imagem criada e mostrada na conversa.' }, id: 'c1' } }] },
    { role: 'model', parts: [{ text: 'Pronto.' }] },
  ], 'o cartão da imagem (midia) fica só na conversa guardada');
  assert.deepEqual(historico, original, 'a conversa guardada não muda');
  // as outras páginas (sem ferramentas no pedido): a mesma conversa, com as ferramentas em texto (um pedido com uma
  // chamada e sem ferramentas é um 400)
  const sem = W.montarPedido({ historico });
  assert.equal(sem.tools, undefined);
  assert.deepEqual(sem.contents.slice(1, 3), [
    { role: 'model', parts: [{ text: 'Vou criar.' }, { text: '[usei a ferramenta criar_imagem: "um gato"]' }] },
    { role: 'user', parts: [{ text: '[resultado de criar_imagem: Imagem criada e mostrada na conversa.]' }] },
  ]);
  // v0.101.0: a chamada de uma ferramenta que este pedido não declara (a "biblia" da página da Bíblia, no pedido do chat
  // que declara o criar_imagem; o criar_imagem no pedido da Bíblia) vai como texto; a declarada continua chamada
  const BIB = { name: 'biblia', description: 'y', parameters: { type: 'object', properties: {} } };
  const comBiblia = [...historico,
    { role: 'user', parts: [{ text: 'lê João 3' }] },
    { role: 'model', parts: [{ functionCall: { name: 'biblia', args: { acao: 'ler', referencia: 'Jo 3' }, id: 'b1' } }] },
    { role: 'user', parts: [{ functionResponse: { name: 'biblia', response: { resultado: 'João 3 (Texto de teste)' }, id: 'b1' } }] },
    { role: 'model', parts: [{ text: 'Lido.' }] }];
  const doChat = W.montarPedido({ historico: comBiblia, ferramentas: [DECL] }).contents;
  assert.deepEqual(doChat.slice(1, 3), com.contents.slice(1, 3), 'a do criar_imagem continua chamada');
  assert.deepEqual(doChat.slice(5, 7), [
    { role: 'model', parts: [{ text: '[usei a ferramenta biblia]' }] },
    { role: 'user', parts: [{ text: '[resultado de biblia: João 3 (Texto de teste)]' }] },
  ]);
  const daBiblia = W.montarPedido({ historico: comBiblia, ferramentas: [BIB] }).contents;
  assert.deepEqual(daBiblia[1].parts[1], { text: '[usei a ferramenta criar_imagem: "um gato"]' });
  assert.deepEqual(daBiblia[5].parts[0], { functionCall: { name: 'biblia', args: { acao: 'ler', referencia: 'Jo 3' }, id: 'b1' } });
  assert.deepEqual(daBiblia[6].parts[0], { functionResponse: { name: 'biblia', response: { resultado: 'João 3 (Texto de teste)' }, id: 'b1' } });
  // o esquema JSON (o design) nunca vai com ferramentas
  const esquema = { type: 'object', properties: { resposta: { type: 'string' } } };
  const design = W.montarPedido({ historico, ferramentas: [DECL], esquema });
  assert.equal(design.tools, undefined);
  assert.equal(design.contents[1].parts[1].text, '[usei a ferramenta criar_imagem: "um gato"]');
  assert.equal(W.montarPedido({ historico, ferramentas: [] }).tools, undefined, 'lista vazia: nenhuma ferramenta');
  // o que não serve fica de fora: um nome inválido, argumentos grandes demais ou que não viram JSON, um id ou uma
  // assinatura estranhos (a parte fica, sem eles), a chamada no papel da pessoa e o resultado no da IA
  const ciclo = {};
  ciclo.eu = ciclo;
  const estranhos = W.limparHistorico([
    { role: 'model', parts: [
      { functionCall: { name: '../evil', args: {} } },
      { functionCall: { name: 'criar_imagem', args: { descricao: 'x'.repeat(20000) } } },
      { functionCall: { name: 'criar_imagem', args: ciclo } },
      { functionCall: { name: 'criar_imagem', args: { a: 1 }, id: 'id com espaço' }, thoughtSignature: 'não é base64!' },
      { functionResponse: { name: 'criar_imagem', response: { ok: 1 } } },
    ] },
    { role: 'user', parts: [{ functionCall: { name: 'criar_imagem', args: {} } }, { functionResponse: { name: 'criar_imagem', response: 'texto solto' } }] },
  ]);
  assert.deepEqual(estranhos, [{ role: 'model', parts: [{ functionCall: { name: 'criar_imagem', args: { a: 1 } } }] }]);
  // o streaming: a chamada vem inteira num evento, junto do texto; o pensamento não é texto
  const ev = { candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: 'Vou criar.' }, chamada, { functionCall: { name: 'x y' } }] }, finishReason: 'STOP' }] };
  assert.deepEqual(W.partesDoEvento(ev), { texto: 'Vou criar.', chamadas: [{ functionCall: chamada.functionCall, thoughtSignature: chamada.thoughtSignature }], fim: 'STOP', bloqueio: '' });
});

test('as fotos do chat (v0.101.0): o nome limpo, o formato pelos bytes, as mais novas no pedido (rótulo e imagem) e as outras só pelo nome', () => {
  // o nome: numa linha, sem pasta, controles, invisíveis, bidi, aspas e colchetes, com a extensão do formato que ficou
  assert.equal(W.nomeDaFoto('IMG_1234.HEIC', 'image/jpeg'), 'IMG_1234.jpg');
  assert.equal(W.nomeDaFoto('captura.PNG', 'image/png'), 'captura.png');
  assert.equal(W.nomeDaFoto('../../etc/passwd', 'image/jpeg'), 'etc passwd.jpg');
  assert.equal(W.nomeDaFoto('foto\u202egpj.exe', 'image/jpeg'), 'foto gpj.jpg');
  assert.equal(W.nomeDaFoto('a"b<c>d[e]f\u0000g\u200b.png', 'image/png'), 'a b c d e f g.png');
  assert.equal(W.nomeDaFoto('.escondida.jpg', 'image/jpeg'), 'escondida.jpg');
  assert.equal(W.nomeDaFoto('', 'image/jpeg'), 'foto.jpg');
  assert.equal(W.nomeDaFoto('...', 'image/png'), 'foto.png');
  assert.equal(W.nomeDaFoto({ toString() { return 'x'; } }, 'image/jpeg'), 'foto.jpg');
  assert.equal(W.nomeDaFoto('x.jpg', '__proto__'), 'x.jpg');
  assert.equal(W.nomeDaFoto('x', { toString: 1 }), 'x.jpg');
  const longo = W.nomeDaFoto(`${'ã'.repeat(300)}.jpg`, 'image/jpeg');
  assert.ok(Array.from(longo).length <= W.MAX_NOME_FOTO && longo.endsWith('.jpg'), longo);
  assert.equal(W.nomeDaFoto('😀 festa.jpeg', 'image/jpeg'), '😀 festa.jpg');
  // a referência guardada: só os campos conhecidos, conferidos
  assert.deepEqual(W.fotoDaParte({ foto: { id: 'foto_0123456789abcdef', nome: 'a.jpg', tamanho: 10, tipo: 'image/jpeg', extra: 1 } }), { id: 'foto_0123456789abcdef', nome: 'a.jpg', tamanho: 10, tipo: 'image/jpeg' });
  assert.deepEqual(W.fotoDaParte({ foto: { id: 'foto_0123456789abcdef', nome: { toString: 1 }, tamanho: -1, tipo: 'image/gif' } }), { id: 'foto_0123456789abcdef', nome: 'foto.jpg', tamanho: 0, tipo: 'image/jpeg' });
  assert.equal(W.fotoDaParte({ foto: { id: 'foto_0123456789abcdeg' } }), null);
  assert.equal(W.fotoDaParte({ foto: { id: 'img_0123456789abcdef' } }), null);
  assert.equal(W.fotoDaParte({ foto: 'foto_0123456789abcdef' }), null);
  assert.equal(W.fotoDaParte(null), null);

  // o que há na conversa quando a IA pede um nome que não existe: as fotos da pessoa e as imagens criadas, separadas
  const daPessoa = (n, nome) => ({ id: `foto_${String(n).padStart(16, '0')}`, nome });
  const criada = (nome) => ({ id: `img_${nome}`, nome });
  assert.equal(W.nomesDaConversa([criada('imagem-20261216-100000.png'), daPessoa(1, 'Praia.jpg'), daPessoa(2, 'Praia.jpg'), daPessoa(3, 'Gato.png')]),
    'As fotos que a pessoa mandou: "Praia.jpg", "Gato.png". As imagens que você criou: "imagem-20261216-100000.png".', 'cada nome uma vez, a mais recente primeiro');
  assert.equal(W.nomesDaConversa([daPessoa(1, 'Praia.jpg')]), 'As fotos que a pessoa mandou: "Praia.jpg".');
  assert.equal(W.nomesDaConversa([criada('a.png')]), 'As imagens que você criou: "a.png".');
  for (const nada of [[], null, 'texto', [null, { id: 7, nome: 'x' }, { id: 'foto_0000000000000001' }]]) {
    assert.equal(W.nomesDaConversa(nada), 'Nesta conversa não há foto da pessoa nem imagem criada.', JSON.stringify(nada));
  }
  const muitas = Array.from({ length: 15 }, (_, i) => daPessoa(i + 1, `f${i + 1}.jpg`));
  assert.equal(W.nomesDaConversa(muitas), `As fotos que a pessoa mandou: ${muitas.slice(0, 10).map((f) => `"${f.nome}"`).join(', ')}.`, 'no máximo 10');
  assert.equal(W.fotoDaParte({ foto: { id: 'foto_0123456789abcdef', tamanho: 1e20 } }).tamanho, 0);

  // o formato pelos primeiros bytes (o nome e o tipo do navegador não contam)
  const b = (...partes) => { const out = []; for (const p of partes) { if (typeof p === 'string') for (const c of p) out.push(c.charCodeAt(0)); else out.push(...p); } while (out.length < 16) out.push(0); return Uint8Array.from(out); };
  const casos = [
    [b([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg', 'imagem'],
    [b([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]), 'image/png', 'imagem'],
    [b('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'image/webp', 'imagem'],
    [b('GIF89a'), 'image/gif', 'imagem'],
    [b('GIF87a'), 'image/gif', 'imagem'],
    [b('BM', [1, 2, 3, 4, 0, 0, 0, 0]), 'image/bmp', 'imagem'],
    [b([0, 0, 0, 24], 'ftypheic'), 'image/heic', 'imagem'],
    [b([0, 0, 0, 24], 'ftypmif1'), 'image/heic', 'imagem'],
    [b([0, 0, 0, 24], 'ftypmif1', [0, 0, 0, 0], 'mif1heic'), 'image/heic', 'imagem'],
    [b([0, 0, 0, 24], 'ftypavif'), 'image/avif', 'imagem'],
    // a marca genérica "mif1" na frente de um AVIF: as compatíveis dizem que é AVIF (só dentro da caixa ftyp)
    [b([0, 0, 0, 28], 'ftypmif1', [0, 0, 0, 0], 'mif1avifmiaf'), 'image/avif', 'imagem'],
    [b([0, 0, 0, 24], 'ftypmsf1', [0, 0, 0, 0], 'msf1avis'), 'image/avif', 'imagem'],
    [b([0, 0, 0, 20], 'ftypmif1', [0, 0, 0, 0], 'mif1avif'), 'image/heic', 'imagem'],
    [b([0, 0, 0, 24], 'ftypisom'), 'video/mp4', 'video'],
    [b([0, 0, 0, 24], 'ftypqt  '), 'video/quicktime', 'video'],
    [b([0, 0, 0, 24], 'ftyp3gp5'), 'video/3gpp', 'video'],
    [b([0, 0, 0, 24], 'ftypM4A '), 'audio/mp4', 'audio'],
    [b([0x1a, 0x45, 0xdf, 0xa3]), 'video/webm', 'video'],
    [b('RIFF', [1, 2, 3, 4], 'AVI '), 'video/x-msvideo', 'video'],
    [b('RIFF', [1, 2, 3, 4], 'WAVE'), 'audio/wav', 'audio'],
    [b('OggS'), 'audio/ogg', 'audio'],
    [b('fLaC'), 'audio/flac', 'audio'],
    [b('ID3'), 'audio/mpeg', 'audio'],
    [b([0xff, 0xfb, 0x90]), 'audio/mpeg', 'audio'],
    [b('#!AMR'), 'audio/amr', 'audio'],
  ];
  for (const [bytes, tipo, midia] of casos) assert.deepEqual(W.formatoDoArquivo(bytes), { tipo, midia }, tipo);
  assert.equal(W.formatoDoArquivo(b('%PDF-1.7')), null);
  assert.equal(W.formatoDoArquivo(b('RIFF', [1, 2, 3, 4], 'XXXX')), null);
  assert.equal(W.formatoDoArquivo(b('BM', [1, 2, 3, 4, 9, 9])), null);
  assert.equal(W.formatoDoArquivo(Uint8Array.from([0xff, 0xd8, 0xff])), null); // curto demais
  assert.equal(W.formatoDoArquivo('nada'), null);
  assert.equal(W.formatoDoArquivo(null), null);

  // base64 igual ao do Node, também nos pedaços (a cada 32 KB)
  for (const n of [0, 1, 2, 3, 0x8000, 0x8000 + 5, 100000]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 7919 + n) & 0xff);
    assert.equal(W.paraBase64(bytes), Buffer.from(bytes).toString('base64'), `n=${n}`);
  }

  // as mais novas primeiro, até o teto de fotos e de bytes; a mesma foto uma vez; foto do modelo não conta
  const ref = (n, tamanho = 1000) => ({ foto: { id: `foto_${String(n).padStart(16, '0')}`, nome: `f${n}.jpg`, tamanho, tipo: 'image/jpeg' } });
  const historico = [
    { role: 'user', parts: [ref(1), ref(2), { text: 'as duas primeiras' }] },
    { role: 'model', parts: [ref(9), { text: 'vi' }] },
    { role: 'user', parts: [ref(3, 3_500_000), { text: 'uma grande' }] },
    { role: 'user', parts: [ref(4), ref(4), { text: 'a última' }] },
  ];
  const ids = (l) => l.map((x) => x.id.slice(-2));
  assert.deepEqual(ids(W.fotosParaMandar(historico)), ['04', '03', '01', '02']);
  assert.deepEqual(ids(W.fotosParaMandar(historico, { max: 2 })), ['04', '03']);
  assert.deepEqual(ids(W.fotosParaMandar(historico, { maxBytes: 3_000_000 })), ['04', '01', '02']); // a grande não cabe, as outras vão
  assert.deepEqual(ids(W.fotosParaMandar(historico, { max: 0 })), []);
  assert.deepEqual(W.fotosParaMandar('nada'), []);
  assert.deepEqual(ids(W.fotosParaMandar([{ role: 'user', parts: [ref(5, W.MAX_FOTO + 1)] }])), []); // maior que uma foto guardada

  // o pedido: a foto com os bytes vai com o rótulo (o nome entre aspas) e a imagem; a outra, só o rótulo; a ordem fica
  const dados = Buffer.from('foto de mentira').toString('base64');
  const fotos = new Map([[ref(4).foto.id, { mimeType: 'image/jpeg', data: dados }], [ref(1).foto.id, { mimeType: 'image/gif', data: dados }], [ref(2).foto.id, { mimeType: 'image/png', data: 'não é base64!' }]]);
  const corpo = W.montarPedido({ historico, fotos });
  assert.deepEqual(corpo.contents[3], { role: 'user', parts: [{ text: '[foto que a pessoa mandou: "f4.jpg"]' }, { inlineData: { mimeType: 'image/jpeg', data: dados } }, { text: '[foto que a pessoa mandou: "f4.jpg"]' }, { inlineData: { mimeType: 'image/jpeg', data: dados } }, { text: 'a última' }] });
  const primeira = corpo.contents[0].parts;
  assert.equal(primeira.length, 3);
  assert.match(primeira[0].text, /^\[foto que a pessoa mandou: "f1\.jpg" \(a imagem não foi junto desta vez/); // GIF não vai como está
  assert.match(primeira[1].text, /^\[foto que a pessoa mandou: "f2\.jpg" \(a imagem não foi junto desta vez/); // base64 estragado não vai
  assert.deepEqual(primeira[2], { text: 'as duas primeiras' });
  assert.deepEqual(corpo.contents[1], { role: 'model', parts: [{ text: 'vi' }] }); // a "foto" do modelo não vai
  assert.ok(!JSON.stringify(corpo).includes('"foto"'), 'a referência guardada nunca vai ao Google');
  // sem `fotos` (o conselho, uma página antiga), todas vão só pelo nome; a conversa guardada não muda
  const semFotos = W.montarPedido({ historico });
  assert.ok(semFotos.contents.every((m) => m.parts.every((p) => !p.inlineData)));
  assert.deepEqual(historico[3].parts[0], ref(4));
  // o objeto sem get (um Map de outro lugar que não é Map) não quebra
  assert.doesNotThrow(() => W.montarPedido({ historico, fotos: { get: 1 } }));
});

test('os modelos de imagem da chave (v0.96.0): para a foto escolher o Nano Banana 3 (ou o melhor que a chave tem), sem entrar na lista do chat', () => {
  const e = W.escolherModelos([
    modelo('gemini-3.6-flash'), modelo('gemini-3.6-pro'), modelo('gemini-nano-banana-3'), modelo('gemini-3-pro-image-preview'),
    modelo('gemini-3.1-flash-image'), modelo('imagen-4.0-generate-001', { supportedGenerationMethods: ['predict'] }),
    modelo('gemini-9-image', { supportedGenerationMethods: ['countTokens'] }), modelo('nano-banana-sem-gemini'), modelo('../gemini-image'),
  ]);
  assert.deepEqual(e.imagens, ['gemini-3-pro-image-preview', 'gemini-3.1-flash-image', 'gemini-nano-banana-3']);
  assert.deepEqual(e.todos, ['gemini-3.6-flash', 'gemini-3.6-pro'], 'os de imagem não entram na lista do chat');
  assert.equal(W.escolherModelos([]).imagens, null, 'lista vazia: não foi lida (a foto tenta a tabela, sem avisar)');
  assert.equal(W.escolherModelos(null).imagens, null);
  assert.deepEqual(W.escolherModelos([modelo('gemini-3.6-flash')]).imagens, [], 'lida, sem nenhum de imagem');
  // um nome que não é texto (na resposta ou na lista guardada) é ignorado: antes, um objeto com toString estragado
  // derrubava a lista inteira ("Cannot convert object to primitive value")
  const hostis = [{ name: { toString: 1 } }, { name: { valueOf: 1, toString: 1 } }, { name: ['models/gemini-nano-banana-3'] }, { name: 42 }, null, 'gemini-3.6-flash'];
  const comHostis = W.escolherModelos([...hostis, modelo('gemini-3.6-flash'), modelo('gemini-nano-banana-3')]);
  assert.deepEqual([comHostis.todos, comHostis.imagens], [['gemini-3.6-flash'], ['gemini-nano-banana-3']]);
  assert.deepEqual(W.escolherModelos(hostis).imagens, [], 'só hostis: lida, nenhum modelo');
});

test('o pedido: o normal deixa o modelo decidir; o ultra pensa no máximo e escreve até o limite; a segurança e o sistema vão junto', () => {
  const hist = [{ role: 'user', parts: [{ text: 'oi' }] }];
  const seg = [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }];
  assert.deepEqual(W.montarPedido({ historico: hist, sistema: 'S', modelo: 'gemini-3.6-flash', seguranca: seg }), {
    contents: hist, systemInstruction: { parts: [{ text: 'S' }] }, safetySettings: seg,
  });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-3.6-pro', limites: { 'gemini-3.6-pro': 131072 } }).generationConfig, { thinkingConfig: { thinkingLevel: 'high' }, maxOutputTokens: W.MAX_SAIDA_ULTRA });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-2.5-pro', limites: { 'gemini-2.5-pro': 8192 } }).generationConfig, { thinkingConfig: { thinkingBudget: 32768 }, maxOutputTokens: 8192 });
  assert.deepEqual(W.montarPedido({ historico: hist, ultra: true, modelo: 'gemini-2.5-flash', limites: { __proto__: 999 } }).generationConfig, { thinkingConfig: { thinkingBudget: 24576 }, maxOutputTokens: 32768 });
  assert.equal(W.pensamentoPara('gemini-2.0-flash', true), null);
  assert.equal(W.pensamentoPara('gemini-3.6-pro', false), null);
  // o endereço: fixo, o modelo conferido, nada de chave
  assert.equal(W.enderecoDe('gemini-3.6-flash'), 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse');
  assert.equal(W.enderecoDe('gemini-3.6-flash', { streaming: false }), 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent');
  for (const ruim of ['../models/x', 'gemini-3?key=AIza', 'https://evil.example/', 'gpt-4', '', null]) assert.throws(() => W.enderecoDe(ruim), /modelo inválido/, String(ruim));
});

test('o streaming: \\r\\n partido entre pedaços, várias linhas de data, [DONE], evento estragado e o último sem linha em branco', () => {
  const ev = (o) => `data: ${JSON.stringify(o)}`;
  const bruto = `${ev({ a: 1 })}\r\n\r\n${ev({ b: 2 })}\r\n\r\ndata: {estragado\r\n\r\ndata: [DONE]\r\n\r\ndata: {"c":\r\ndata: 3}\r\n\r\n${ev({ d: 4 })}`;
  const esperado = [{ a: 1 }, { b: 2 }, { c: 3 }, { d: 4 }];
  for (let i = 0; i <= bruto.length; i++) {
    const l = W.criarLeitorSSE();
    assert.deepEqual([...l.empurrar(bruto.slice(0, i)), ...l.empurrar(bruto.slice(i)), ...l.fim()], esperado, `corte em ${i}`);
  }
  const l = W.criarLeitorSSE();
  assert.deepEqual([...bruto].flatMap((c) => l.empurrar(c)).concat(l.fim()), esperado, 'letra por letra');
  // as partes de um evento: o pensamento fica de fora
  // v0.96.0: e as chamadas de ferramenta do evento (nenhuma aqui)
  assert.deepEqual(W.partesDoEvento({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: 'Olá' }, { inlineData: {} }, { text: '!' }] }, finishReason: 'STOP' }] }), { texto: 'Olá!', chamadas: [], fim: 'STOP', bloqueio: '' });
  assert.deepEqual(W.partesDoEvento({ promptFeedback: { blockReason: 'SAFETY' } }), { texto: '', chamadas: [], fim: '', bloqueio: 'SAFETY' });
  assert.deepEqual(W.partesDoEvento(null), { texto: '', chamadas: [], fim: '', bloqueio: '' });
  assert.ok(W.FIM_BLOQUEADO.has('SAFETY') && !W.FIM_BLOQUEADO.has('STOP') && !W.FIM_BLOQUEADO.has('MAX_TOKENS'));
});

test('os erros: o passageiro repete (com a espera pedida, até 60 s); "limit: 0", a cota do dia, a chave ruim e o modelo sumido não; a mensagem sai limpa', () => {
  const ESC = String.fromCodePoint(27);
  const RLO = String.fromCodePoint(0x202e);
  // v0.83.0: o motivo vem do núcleo comum (tests/geminiErros.test.js); aqui, o que a versão web faz com ele
  assert.deepEqual(W.classificarErro({ status: 503, corpo: { error: { message: 'overloaded' } } }), { repetir: true, esperaMs: 0, tipo: 'ocupado', mensagem: 'o Gemini está ocupado agora (é do Google, não da sua chave)' });
  const espera = W.classificarErro({ status: 429, corpo: { error: { message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '12.4s' }] } } });
  assert.deepEqual([espera.repetir, espera.esperaMs], [true, 14000]);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '30' }).esperaMs, 31000);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'Please retry in 5.2s.' } } }).esperaMs, 7000);
  assert.equal(W.classificarErro({ status: 429, corpo: { error: { message: 'x' } }, retryAfter: '300' }).repetir, false, 'espera longa demais: não fica pendurado');
  const zero = W.classificarErro({ status: 429, corpo: { error: { message: `Quota exceeded: limit: 0, model: gemini-3.6-pro${ESC}[2J${RLO}` } } });
  assert.equal(zero.limiteZero, true);
  assert.equal(zero.repetir, false);
  assert.ok(!zero.mensagem.includes(ESC) && !zero.mensagem.includes(RLO));
  assert.equal(W.classificarErro({ status: 400, corpo: { error: { message: 'API key not valid. Please pass a valid API key.' } } }).chaveRuim, true);
  assert.equal(W.classificarErro({ status: 403, corpo: {} }).chaveRuim, true);
  assert.equal(W.classificarErro({ status: 404, corpo: { error: { message: 'models/x is not found' } } }).modeloSumiu, true);
  assert.match(W.classificarErro({ status: 418, corpo: { error: { message: 'x'.repeat(500) } } }).mensagem, /^O Gemini respondeu com erro \(HTTP 418\)\. \(o Google disse: x{300}\)$/);
  // a cota do dia: o Google pede "tente em 33 s", mas ela só volta à meia-noite do horário do Pacífico: não repete
  const dia = W.classificarErro({ status: 429, corpo: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 50, model: gemini-3.6-pro. Please retry in 33s.', details: [
    { '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '50' }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '33s' }] } } });
  assert.deepEqual([dia.repetir, dia.cotaDoDia, dia.tipo], [false, true, 'cota-do-dia']);
  assert.match(dia.mensagem, /^A cota do dia desse modelo acabou\. Ela volta à meia-noite do horário do Pacífico/);
  // a chave restrita a outras APIs: o motivo e onde guardar a nova
  const restrita = W.classificarErro({ status: 403, corpo: { error: { message: 'Requests to this API generativelanguage.googleapis.com method x are blocked.', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_SERVICE_BLOCKED' }] } } });
  assert.equal(restrita.chaveRuim, true);
  assert.match(restrita.mensagem, /^A chave está restrita a outras APIs.*Generative Language API.*Guarde a nova na aba Chave\./);
  // continuar: o que já veio e o pedido para seguir
  assert.deepEqual(W.pedidoParaContinuar([{ role: 'user', parts: [{ text: 'a' }] }], 'meio'), [
    { role: 'user', parts: [{ text: 'a' }] }, { role: 'model', parts: [{ text: 'meio' }] }, { role: 'user', parts: [{ text: W.CONTINUAR }] },
  ]);
});

/** Um cofre sobre um Map (o "IndexedDB" dos testes); `voltas` baixas deixam o PBKDF2 rápido aqui. */
function cofreDeTeste(guardado = new Map(), extra = {}) {
  return W.criarCofre({
    cripto: globalThis.crypto, guardar: async (k, v) => { guardado.set(k, v); }, ler: async (k) => guardado.get(k), apagar: async (k) => { guardado.delete(k); },
    voltas: 2000, ...extra,
  });
}
const bytesTem = (registro, texto) => Buffer.from(registro.dados).toString('latin1').includes(texto);

test('o cofre: a chave só cifrada no armazenamento, a chave mestra não exportável; apagar a chave não apaga os dados', async () => {
  const guardado = new Map();
  const cofre = cofreDeTeste(guardado);
  assert.deepEqual(await cofre.estado(), { guardada: false, comSenha: false, trancado: false });
  await assert.rejects(cofre.usarChave(async () => 'x'), (e) => e.semChave === true);
  await assert.rejects(cofre.guardarChave('sk-outra-coisa'), /formato de chave inválido: confira se você copiou a chave completa/);
  // v0.82.0 (a correção da pessoa): a chave do Google nem sempre tem 39; vale "AIza" e de 20 a 100 letras, números, _ e -
  for (const n of [20, 30, 45, 100]) assert.ok(W.CHAVE_OK.test(`AIza${'Ab1_-'.repeat(20).slice(0, n)}`), `AIza + ${n}`);
  // v0.84.0: as chaves novas do Google começam com "AQ." (com ou sem mais pontos no meio)
  for (const nova of [`AQ.${'Ab8RN6Lx_-'.repeat(4)}`, `AQ.Ab8RN6Lx.${'Qw3rTy-_9z'.repeat(5)}`, `AQ.${'x'.repeat(300)}`]) assert.ok(W.CHAVE_OK.test(nova), nova.slice(0, 20));
  for (const ruim of ['AQ.curta', `AQ.${'x'.repeat(301)}`, `AQ.${'x'.repeat(30)} y`, `AQ.${'x'.repeat(30)}\u200b`, `aq.${'x'.repeat(30)}`, `BQ.${'x'.repeat(30)}`]) {
    assert.equal(W.CHAVE_OK.test(ruim), false, JSON.stringify(ruim.slice(0, 12)));
  }
  for (const ruim of [`AIza${'a'.repeat(19)}`, `AIza${'a'.repeat(101)}`, `AIza${'a'.repeat(30)} x`, `xAIza${'a'.repeat(35)}`, `AIza${'a'.repeat(30)}\u200b`]) {
    assert.equal(W.CHAVE_OK.test(ruim), false, JSON.stringify(ruim.slice(-6)));
  }
  const chave = `AIza${'Ab1_-'.repeat(7)}`;
  assert.equal(chave.length, 39);
  await cofre.guardarChave(`  ${chave} `);
  const e = await cofre.estado();
  assert.equal(e.guardada, true);
  assert.ok(!('chave' in e) && !JSON.stringify(e).includes('AIza'), 'o estado nunca devolve a chave');
  const registro = guardado.get('chave');
  assert.ok(!bytesTem(registro, 'AIza'), 'no armazenamento, só cifrada');
  assert.equal(registro.iv.length, 12);
  assert.equal(guardado.get('mestra').extractable, false);
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', guardado.get('mestra')), /not extractable|extractable/i);
  assert.ok(guardado.get('envelope') && guardado.get('envelope').dados.length === 48, 'a chave dos dados, só cifrada (32 bytes + a etiqueta)');
  assert.equal(await cofre.usarChave(async (k) => k), chave);
  // uma segunda chave troca a primeira (e o iv muda)
  const outra = `AIza${'Zz9-_'.repeat(7)}`;
  await cofre.guardarChave(outra);
  assert.notDeepEqual(guardado.get('chave').iv, registro.iv);
  assert.equal(await cofre.usarChave(async (k) => k), outra);
  // os dados do app: cifrados, e voltam iguais
  const conversa = [{ role: 'user', parts: [{ text: 'minha conversa secreta' }] }];
  const reg = await cofre.cifrar(conversa);
  assert.equal(cofre.ehCifrado(reg), true);
  assert.equal(cofre.ehCifrado(conversa), false);
  assert.ok(!bytesTem(reg, 'secreta'));
  assert.deepEqual(await cofre.decifrar(reg), conversa);
  // outro "carregamento" da página (um cofre novo sobre o mesmo armazenamento) abre tudo
  const depois = cofreDeTeste(guardado);
  assert.equal(await depois.usarChave(async (k) => k), outra);
  assert.deepEqual(await depois.decifrar(reg), conversa);
  // o cofre perdido (o navegador limpou a mestra): erro claro, nunca a chave
  const semMestra = cofreDeTeste(new Map([['chave', guardado.get('chave')], ['envelope', guardado.get('envelope')]]));
  await assert.rejects(semMestra.usarChave(async (k) => k), (err) => err.semChave === true);
  // apagar a chave deixa os dados abrindo; apagar tudo tira o cofre inteiro
  await cofre.apagarChave();
  assert.equal(guardado.has('chave'), false);
  assert.deepEqual(await cofre.decifrar(reg), conversa);
  await cofre.apagarTudo();
  assert.equal(guardado.size, 0);
});

test('o cofre (v0.96.0): os bytes de uma imagem criada só cifrados (sem passar por JSON) e de volta iguais; mexidos ou com o app trancado, não abrem', async () => {
  const guardado = new Map();
  const cofre = cofreDeTeste(guardado);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from('IHDR a foto da pessoa')]);
  const reg = await cofre.cifrarBinario(png);
  assert.equal(reg.cifrado, 3);
  assert.equal(cofre.ehCifradoBinario(reg), true);
  assert.equal(cofre.ehCifrado(reg), false, 'não é um registro de JSON');
  assert.equal(cofre.ehCifradoBinario(await cofre.cifrar({ x: 1 })), false);
  assert.equal(reg.iv.length, 12);
  assert.ok(!bytesTem(reg, 'IHDR') && !bytesTem(reg, 'a foto da pessoa'), 'no armazenamento, só cifrados');
  assert.deepEqual(new Uint8Array(await cofre.decifrarBinario(reg)), png);
  await assert.rejects(cofre.cifrarBinario('texto'), TypeError);
  await assert.rejects(cofre.cifrarBinario([0x89, 0x50]), TypeError);
  // outro carregamento da página abre; um byte mexido não (a etiqueta do AES-GCM)
  assert.deepEqual(new Uint8Array(await cofreDeTeste(guardado).decifrarBinario(reg)), png);
  const mexido = { ...reg, dados: Uint8Array.from(reg.dados, (b, i) => (i === 5 ? b ^ 1 : b)) };
  await assert.rejects(cofre.decifrarBinario(mexido));
  // com a senha do app: a página recarregada está trancada (nada abre) até destrancar
  await cofre.definirSenha('minha senha forte');
  const trancado = cofreDeTeste(guardado);
  await assert.rejects(trancado.decifrarBinario(reg), (e) => e.trancado === true);
  await assert.rejects(trancado.cifrarBinario(png), (e) => e.trancado === true);
  assert.equal(await trancado.destrancar('minha senha forte'), true);
  assert.deepEqual(new Uint8Array(await trancado.decifrarBinario(reg)), png, 'a imagem de antes da senha continua abrindo');
});

test('a senha do app: sem ela nada abre (nem a chave, nem os dados); a errada não abre; trocar e tirar pedem a atual', async () => {
  const guardado = new Map();
  const cofre = cofreDeTeste(guardado);
  const chave = `AIza${'Ab1_-'.repeat(7)}`;
  await cofre.guardarChave(chave);
  const reg = await cofre.cifrar({ texto: 'oi' });
  await assert.rejects(cofre.definirSenha('curta'), /pelo menos 8/);
  await cofre.definirSenha('minha senha forte');
  assert.equal(guardado.has('mestra'), false, 'sem a mestra: só a senha abre');
  assert.ok(guardado.get('senha').sal.length === 16 && guardado.get('senha').voltas === 2000);
  assert.ok(!JSON.stringify([...guardado.keys()]).includes('minha'), 'a senha não fica guardada');
  assert.deepEqual(await cofre.estado(), { guardada: true, desde: guardado.get('chave').desde, comSenha: true, trancado: false });
  assert.equal(await cofre.usarChave(async (k) => k), chave, 'quem pôs a senha continua aberto');
  // a página recarregada: trancado
  const outra = cofreDeTeste(guardado);
  assert.equal((await outra.estado()).trancado, true);
  await assert.rejects(outra.usarChave(async (k) => k), (e) => e.trancado === true);
  await assert.rejects(outra.decifrar(reg), (e) => e.trancado === true);
  await assert.rejects(outra.cifrar({ x: 1 }), (e) => e.trancado === true);
  assert.equal(await outra.destrancar('senha errada'), false);
  assert.equal((await outra.estado()).trancado, true);
  assert.equal(await outra.destrancar('minha senha forte'), true);
  assert.equal(await outra.usarChave(async (k) => k), chave);
  assert.deepEqual(await outra.decifrar(reg), { texto: 'oi' }, 'os dados de antes da senha continuam abrindo');
  // trancar de novo
  assert.equal(await outra.trancar(), true);
  await assert.rejects(outra.usarChave(async (k) => k), (e) => e.trancado === true);
  // trocar: precisa da atual
  await assert.rejects(outra.definirSenha('outra senha boa', { atual: 'errada' }), /não confere/);
  await outra.definirSenha('outra senha boa', { atual: 'minha senha forte' });
  const terceira = cofreDeTeste(guardado);
  assert.equal(await terceira.destrancar('minha senha forte'), false, 'a antiga não abre mais');
  assert.equal(await terceira.destrancar('outra senha boa'), true);
  // tirar: precisa da atual; depois, volta a mestra do navegador e tudo abre sem senha
  await assert.rejects(terceira.tirarSenha('errada'), /não confere/);
  await terceira.tirarSenha('outra senha boa');
  assert.equal(guardado.has('senha'), false);
  assert.equal(guardado.get('mestra').extractable, false);
  const semSenha = cofreDeTeste(guardado);
  assert.equal(await semSenha.usarChave(async (k) => k), chave);
  assert.deepEqual(await semSenha.decifrar(reg), { texto: 'oi' });
  // o padrão de verdade: 600 mil voltas
  const padrao = W.criarCofre({ cripto: globalThis.crypto, guardar: async (k, v) => { guardado.set(k, v); }, ler: async (k) => guardado.get(k), apagar: async (k) => { guardado.delete(k); } });
  await padrao.definirSenha('senha do padrao');
  assert.equal(guardado.get('senha').voltas, W.PBKDF2_VOLTAS);
  assert.equal(W.PBKDF2_VOLTAS, 600000);
});

test('o cofre: trocar a senha grava tudo de uma vez (lote); o cofre do v0.73.0 passa sozinho, sem perder a chave', async () => {
  const guardado = new Map();
  const lotes = [];
  const cofre = cofreDeTeste(guardado, { lote: async (ops) => { lotes.push(ops.map((o) => `${o.apagar ? '-' : '+'}${o.k}`)); for (const o of ops) { if (o.apagar) guardado.delete(o.k); else guardado.set(o.k, o.v); } } });
  await cofre.guardarChave(`AIza${'Ab1_-'.repeat(7)}`);
  await cofre.definirSenha('uma senha longa');
  assert.deepEqual(lotes.at(-1), ['+senha', '+envelope', '-mestra', '-sessoes'], 'pôr a senha: numa transação só');
  await cofre.tirarSenha('uma senha longa');
  assert.deepEqual(lotes.at(-1), ['+mestra', '+envelope', '-senha', '-sessoes']);
  // o v0.73.0: a chave cifrada direto pela mestra, sem envelope
  const antigo = new Map();
  const mestra = await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const chave = `AIza${'Xy7_-'.repeat(7)}`;
  antigo.set('mestra', mestra);
  antigo.set('chave', { iv, dados: new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, mestra, new TextEncoder().encode(chave))), desde: 123 });
  const migrado = cofreDeTeste(antigo);
  assert.equal(await migrado.usarChave(async (k) => k), chave);
  assert.ok(antigo.get('envelope'), 'ganhou a chave dos dados');
  assert.equal(antigo.get('chave').dk, 1);
  assert.equal(antigo.get('chave').desde, 123, 'desde quando: mantido');
  assert.equal(await cofreDeTeste(antigo).usarChave(async (k) => k), chave, 'e abre de novo depois');
});

/** A "aba" dos testes: o sessionStorage de uma aba (um texto só). */
function abaDeTeste() {
  let t = null;
  return { ler: () => t, guardar: (v) => { t = String(v); }, apagar: () => { t = null; }, get texto() { return t; } };
}

test('a sessão da aba (v0.88.0): com a senha, as outras páginas da mesma aba abrem sem pedir de novo; outra aba, o prazo e trancar pedem', async () => {
  const guardado = new Map();
  let relogio = 1_000_000;
  const agora = () => relogio;
  const aba = abaDeTeste();
  const chave = `AIza${'Ab1_-'.repeat(7)}`;
  const primeira = cofreDeTeste(guardado, { sessao: aba, agora });
  await primeira.guardarChave(chave);
  const reg = await primeira.cifrar({ texto: 'oi' });
  await primeira.definirSenha('minha senha forte');
  // a aba guarda só o id e o sal: nada que abra sozinho
  assert.match(aba.texto, /^[0-9a-f]{24}\.[0-9a-f]{64}$/);
  const [id] = aba.texto.split('.');
  const sessoes = guardado.get('sessoes');
  assert.deepEqual(Object.keys(sessoes), [id]);
  assert.equal(sessoes[id].base.extractable, false, 'a base da sessão: não exportável');
  assert.equal(sessoes[id].base.algorithm.name, 'HKDF');
  assert.equal(sessoes[id].ate, relogio + W.SESSAO_MS);
  assert.equal(W.SESSAO_MS, 15 * 60 * 1000);
  assert.ok(!bytesTem(sessoes[id].envelope, 'AIza'));
  // outra página da mesma aba: abre sem a senha (o estado já diz destrancado)
  const segunda = cofreDeTeste(guardado, { sessao: aba, agora });
  assert.equal((await segunda.estado()).trancado, false);
  assert.equal(await segunda.usarChave(async (k) => k), chave);
  assert.deepEqual(await segunda.decifrar(reg), { texto: 'oi' });
  // outra aba (sem o sal): trancada; o armazenamento sozinho não abre
  const outraAba = cofreDeTeste(guardado, { sessao: abaDeTeste(), agora });
  assert.equal((await outraAba.estado()).trancado, true);
  await assert.rejects(outraAba.usarChave(async (k) => k), (e) => e.trancado === true);
  // um sal trocado (de outro lugar): não abre, e a aba esquece o que tinha
  const estragada = abaDeTeste();
  estragada.guardar(`${id}.${'0'.repeat(64)}`);
  assert.equal((await cofreDeTeste(guardado, { sessao: estragada, agora }).estado()).trancado, true);
  assert.equal(estragada.texto, null);
  for (const lixo of ['', 'x', `${id}.`, `${id}.${'g'.repeat(64)}`, `${'A'.repeat(24)}.${'0'.repeat(64)}`]) {
    const a2 = abaDeTeste();
    a2.guardar(lixo);
    assert.equal((await cofreDeTeste(guardado, { sessao: a2, agora }).estado()).trancado, true, JSON.stringify(lixo));
  }
  // a outra aba destranca: ganha a sessão dela (as duas valem)
  const aba2 = abaDeTeste();
  const daAba2 = cofreDeTeste(guardado, { sessao: aba2, agora });
  assert.equal(await daAba2.destrancar('senha errada'), false);
  assert.equal(aba2.texto, null, 'a senha errada não cria sessão');
  assert.equal(await daAba2.destrancar('minha senha forte'), true);
  assert.equal(Object.keys(guardado.get('sessoes')).length, 2);
  // o prazo: sem uso por 15 minutos, a sessão vence; usar (tocar) estica
  relogio += W.SESSAO_MS - 1000;
  assert.equal(await segunda.tocarSessao(), true);
  relogio += W.SESSAO_MS - 1000;
  assert.equal((await cofreDeTeste(guardado, { sessao: aba, agora }).estado()).trancado, false, 'tocada: ainda vale');
  assert.equal((await cofreDeTeste(guardado, { sessao: aba2, agora }).estado()).trancado, true, 'a da outra aba venceu');
  assert.equal(aba2.texto, null);
  // trancar só esta aba (o tempo sem uso desta página): a outra sessão continua
  assert.equal(await daAba2.destrancar('minha senha forte'), true);
  assert.equal(await segunda.trancar({ todas: false }), true);
  assert.equal(aba.texto, null);
  assert.deepEqual(Object.keys(guardado.get('sessoes')), [aba2.texto.split('.')[0]]);
  await assert.rejects(segunda.usarChave(async (k) => k), (e) => e.trancado === true);
  assert.equal((await cofreDeTeste(guardado, { sessao: aba2, agora }).estado()).trancado, false);
  // trancar tudo (o botão Trancar): nenhuma sessão sobra; a página que já estava aberta esquece quando avisada
  assert.equal(await cofreDeTeste(guardado, { sessao: aba2, agora }).trancar(), true);
  assert.equal(guardado.has('sessoes'), false);
  assert.equal(await daAba2.usarChave(async (k) => k), chave, 'na memória até o aviso');
  daAba2.esquecer();
  await assert.rejects(daAba2.usarChave(async (k) => k), (e) => e.trancado === true);
  assert.equal((await cofreDeTeste(guardado, { sessao: aba2, agora }).estado()).trancado, true);
  // trocar a senha acaba as sessões das outras abas; tirar a senha e apagar tudo também
  const a3 = abaDeTeste();
  const c3 = cofreDeTeste(guardado, { sessao: a3, agora });
  assert.equal(await c3.destrancar('minha senha forte'), true);
  const a4 = abaDeTeste();
  assert.equal(await cofreDeTeste(guardado, { sessao: a4, agora }).destrancar('minha senha forte'), true);
  await c3.definirSenha('outra senha boa', { atual: 'minha senha forte' });
  assert.deepEqual(Object.keys(guardado.get('sessoes')), [a3.texto.split('.')[0]], 'só a de quem trocou');
  assert.equal((await cofreDeTeste(guardado, { sessao: a4, agora }).estado()).trancado, true);
  await c3.tirarSenha('outra senha boa');
  assert.equal(guardado.has('sessoes'), false);
  assert.equal(a3.texto, null);
  await c3.definirSenha('mais uma senha');
  assert.ok(guardado.has('sessoes'));
  await c3.apagarTudo();
  assert.equal(guardado.size, 0);
  assert.equal(a3.texto, null);
  // no máximo 20 sessões guardadas (as mais novas)
  const muitas = new Map();
  const cm = cofreDeTeste(muitas, { sessao: abaDeTeste(), agora });
  await cm.definirSenha('uma senha longa');
  for (let i = 0; i < 25; i++) { relogio += 1; await cofreDeTeste(muitas, { sessao: abaDeTeste(), agora }).destrancar('uma senha longa'); }
  assert.equal(Object.keys(muitas.get('sessoes')).length, 20);
  // sem o lugar da aba (o padrão): nada de sessão, como antes
  const semAba = new Map();
  const ca = cofreDeTeste(semAba);
  await ca.definirSenha('uma senha longa');
  assert.equal(semAba.has('sessoes'), false);
  assert.equal((await cofreDeTeste(semAba).estado()).trancado, true);
  // um armazenamento da aba que falha não derruba nada: só não há sessão
  const quebrada = { ler() { throw new Error('x'); }, guardar() { throw new Error('x'); }, apagar() { throw new Error('x'); } };
  const cq = cofreDeTeste(new Map(), { sessao: quebrada, agora });
  await cq.definirSenha('uma senha longa');
  assert.equal(await cq.destrancar('uma senha longa'), true);
  assert.equal(await cq.trancar(), true);
});

test('o criador de site: o HTML da resposta (o bloco, mesmo cortado; o HTML solto; um pedaço vira página); nada que não seja site', () => {
  const pagina = '<!doctype html>\n<html><body><h1>Oi</h1></body></html>';
  assert.equal(W.extrairHtml(`Aqui está:\n\`\`\`html\n${pagina}\n\`\`\`\nGostou?`), pagina);
  assert.equal(W.extrairHtml(`\`\`\`html\n${pagina}`), pagina, 'a resposta cortada (sem fechar o bloco)');
  assert.equal(W.extrairHtml(pagina), pagina);
  const pedaco = W.extrairHtml('```\n<main><h1>Padaria</h1></main>\n```');
  assert.match(pedaco, /^<!doctype html>[\s\S]*<main><h1>Padaria<\/h1><\/main>[\s\S]*<\/html>$/);
  assert.equal(W.extrairHtml('Desculpe, não posso ajudar com isso.'), '');
  assert.equal(W.extrairHtml(''), '');
  assert.equal(W.extrairHtml(`<!doctype html><p>${'x'.repeat(W.MAX_HTML)}</p>`), '', 'grande demais');
  assert.match(W.pedidoDeMudanca(pagina, 'fundo azul'), /^Este é o site atual:\n```html\n<!doctype html>[\s\S]*```\n\nFaça esta mudança e devolva o arquivo inteiro: fundo azul$/);
  assert.match(W.REGRAS_DO_CRIADOR, /Nunca crie uma página que imite um banco/);
});

// ---------------------------------------------------------------------------
// O comando e o servidor deste aparelho
// ---------------------------------------------------------------------------
function pedir(porta, caminho, { metodo = 'GET', host = `127.0.0.1:${porta}` } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, path: caminho, method: metodo, headers: { host } }, (res) => {
      const partes = []; res.on('data', (d) => partes.push(d)); res.on('end', () => resolve({ status: res.statusCode, cab: res.headers, corpo: Buffer.concat(partes).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('o servidor deste aparelho: as páginas pelos endereços sem ".html" (o chat é o principal), a CSP das páginas e a da prévia, o Host conferido, só GET/HEAD', async (t) => {
  const srv = wc.criarServidor();
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const porta = srv.address().port;
  const raiz = await pedir(porta, '/');
  assert.equal(raiz.status, 200);
  assert.equal(raiz.cab['content-security-policy'], wc.CSP_APP);
  assert.match(raiz.cab['content-security-policy'], /connect-src https:\/\/generativelanguage\.googleapis\.com;/, 'a chave só pode ir para o Google');
  assert.match(raiz.cab['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(raiz.cab['x-frame-options'], 'DENY');
  assert.equal(raiz.cab['cross-origin-opener-policy'], 'same-origin');
  assert.equal(raiz.cab['permissions-policy'], wc.PERMISSOES);
  assert.match(wc.PERMISSOES, /microphone=\(self\)/, 'o ditado e a gravação do estúdio');
  assert.match(wc.PERMISSOES, /camera=\(\)/);
  assert.equal(raiz.cab['x-content-type-options'], 'nosniff');
  assert.equal(raiz.cab['referrer-policy'], 'no-referrer');
  assert.ok(raiz.corpo.includes(`<meta http-equiv="Content-Security-Policy" content="${wc.CSP_PAGINA}">`));
  assert.ok(raiz.corpo.includes('<title>Gemini Code — chat</title>'), 'o endereço principal abre a conversa');
  // cada página pelo endereço sem ".html" (como a Vercel com cleanUrls) e pelo nome do arquivo; o app da chave em /web
  const paginas = [['/chat', 'chat'], ['/estudo', 'Modo de estudo'], ['/estudo.html', 'Modo de estudo'], ['/xadrez', 'Xadrez'],
    ['/musica', 'Estúdio de música'], ['/treino', 'Modo treino'], ['/design', 'Design'], ['/bichinho', 'Bichinho'], ['/bichinho.html', 'Bichinho'], ['/voz', 'modo voz'], ['/voz.html', 'modo voz'],
    ['/biblia', 'Bíblia'], ['/biblia.html', 'Bíblia'], ['/web', 'Gemini Code Web — criar site, chave e ajustes'], ['/index.html', 'chat']];
  for (const [endereco, titulo] of paginas) {
    const r = await pedir(porta, endereco);
    assert.equal(r.status, 200, endereco);
    assert.equal(r.cab['content-type'], 'text/html; charset=utf-8', endereco);
    assert.equal(r.cab['content-security-policy'], wc.CSP_APP, endereco);
    assert.equal(r.cab['x-frame-options'], 'DENY', endereco);
    assert.ok(r.corpo.includes(`<title>${titulo.startsWith('Gemini Code Web') ? titulo : `Gemini Code — ${titulo}`}</title>`), endereco);
  }
  for (const previa of ['/previa', '/previa.html']) {
    const r = await pedir(porta, previa);
    assert.equal(r.cab['content-security-policy'], wc.CSP_PREVIA, previa);
    assert.equal(r.cab['x-frame-options'], undefined, 'a prévia abre no quadro do criador');
  }
  assert.match(wc.CSP_PREVIA, /connect-src 'none'/, 'o site da prévia não acessa a internet');
  assert.match(wc.CSP_PREVIA, /form-action 'none'/);
  assert.match(wc.CSP_PREVIA, /frame-ancestors 'self'/);
  assert.equal((await pedir(porta, '/previa.js')).cab['cross-origin-resource-policy'], 'cross-origin', 'o quadro isolado (origem opaca) carrega o script dele');
  const motor = await pedir(porta, '/web-api.js');
  assert.equal(motor.cab['cross-origin-resource-policy'], 'same-origin');
  assert.equal(motor.cab['content-security-policy'], undefined, 'um script não leva a CSP de página');
  const sw = await pedir(porta, '/sw.js');
  assert.equal(sw.cab['content-type'], 'text/javascript; charset=utf-8');
  assert.ok(sw.corpo.includes(`const VERSAO = ${JSON.stringify(require('../package.json').version)};`));
  assert.match(sw.corpo, /const ARQUIVOS = \["\/","\/chat","\/estudo",/);
  assert.equal((await pedir(porta, '/icone-192.png')).cab['content-type'], 'image/png');
  assert.equal((await pedir(porta, '/manifest.webmanifest')).cab['content-type'], 'application/manifest+json');
  for (const ruim of ['/../../etc/passwd', '/%2e%2e/package.json', '/.env', '/src/webCommands.js', '/nada', '/dia', '/automacoes', '/api/historico', '/chat.css.html', '/chat/']) {
    assert.equal((await pedir(porta, ruim)).status, 404, ruim);
  }
  assert.equal((await pedir(porta, '/%E0%A4%A')).status, 400, 'um endereço que não decodifica');
  assert.equal((await pedir(porta, '/', { host: 'evil.example' })).status, 421, 'outro Host (DNS rebinding)');
  assert.equal((await pedir(porta, '/', { host: `localhost:${porta}` })).status, 200);
  assert.equal((await pedir(porta, '/', { metodo: 'POST' })).status, 405);
  const head = await pedir(porta, '/', { metodo: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.corpo, '');
});

test('exportar: a pasta pronta para publicar (só numa pasta nova ou vazia); o comando e as opções', async () => {
  const pasta = path.join(HOME, 'gemini-web');
  const feitos = wc.exportar(pasta);
  assert.deepEqual(feitos.sort(), [...Object.keys(wc.arquivosDaWeb()), 'LEIA-ME.txt', 'README.md', '_headers', '.nojekyll'].sort());
  for (const nome of ['index.html', 'chat.html', 'estudo.html', 'xadrez.html', 'musica.html', 'treino.html', 'design.html', 'bichinho.html', 'bichinho-nucleo.js', 'voz.html', 'app.js', 'app.css', 'ate-terminar-nucleo.js', 'web.html', 'sw.js', 'treino-web.js', 'web-api.js', 'web-trava.js', 'previa.html',
    'biblia.html', 'biblia.js', 'biblia.css', 'biblia-web.js', 'modulos-web.js', 'icone-biblia-192.png']) {
    assert.ok(feitos.includes(nome), nome);
  }
  assert.ok(!feitos.some((n) => /^(dia|automacoes|plugins|chaves)\.html$|servidor|\.test\.js$/.test(n)), 'nada do que é só do celular');
  assert.ok(fs.readFileSync(path.join(pasta, 'index.html'), 'utf8').includes(`content="${wc.CSP_PAGINA}"`));
  const leiaMe = fs.readFileSync(path.join(pasta, 'LEIA-ME.txt'), 'utf8');
  assert.match(leiaMe, /Netlify Drop/);
  assert.match(leiaMe, /Vercel/);
  assert.match(leiaMe, /Quem publica este site não vê a\s+chave de ninguém/);
  assert.match(leiaMe, /Criptografado:/);
  assert.match(leiaMe, /raiz do domínio/);
  assert.match(leiaMe, /Aqui a IA não mexe em arquivos nem no aparelho/);
  // v0.96.0: o chat da versão web cria imagens (pergunta antes, com o modelo, o tamanho e o preço)
  assert.match(leiaMe, /cria imagens com o\s+Nano Banana 3/);
  assert.match(leiaMe, /pergunta com o modelo, o tamanho e o\s+preço/);
  // v0.101.0: a Bíblia na versão web (a pessoa baixa e escolhe o arquivo; o texto fica cifrado)
  assert.match(leiaMe, /não baixa a Bíblia de outro site/);
  assert.match(leiaMe, /Bíblia Livre \(CC BY 4\.0, ebible\.org\)/);
  assert.ok(!/mandar fotos\)[^\n]*\n?[^\n]*Bíblia|a Bíblia, os aliados/.test(leiaMe), 'a Bíblia não está mais na lista do que é só do celular');
  // v0.101.0: as fotos no chat (a IA vê; o EXIF fica para trás) e mudar a foto com IA; só vídeo e áudio ficam no celular
  assert.ok(!/mandar fotos/.test(leiaMe), 'mandar fotos não é mais só do celular');
  assert.match(leiaMe, /mandar vídeo e áudio\) fica só no gemini-code do Termux/);
  assert.match(leiaMe, /vê as fotos que você manda pelo clipe/);
  assert.match(leiaMe, /EXIF ficam para\s+trás/);
  assert.match(leiaMe, /também a partir da sua foto/);
  assert.match(leiaMe, /as fotos e as imagens do chat/);
  // v0.74.0: hospedar de verdade — os cabeçalhos para Netlify/Cloudflare (a CSP com frame-ancestors só nas páginas; a
  // da prévia só nela, para uma não somar com a outra), o .nojekyll do GitHub Pages e a prévia com a CSP na meta.
  // v0.88.0: cada página pelos dois endereços (com e sem ".html")
  const cab = fs.readFileSync(path.join(pasta, '_headers'), 'utf8');
  const bloco = (rota) => cab.split('\n\n').find((b) => b.split('\n')[0] === rota) || '';
  assert.match(bloco('/*'), /X-Content-Type-Options: nosniff/);
  assert.match(bloco('/*'), /Referrer-Policy: no-referrer/);
  assert.ok(!/Content-Security-Policy/.test(bloco('/*')), 'nenhuma CSP para todos os arquivos (somaria com a da prévia)');
  for (const rota of ['/', '/index.html', '/chat', '/chat.html', '/estudo', '/estudo.html', '/xadrez', '/musica', '/treino', '/design', '/design.html', '/bichinho', '/bichinho.html', '/voz', '/voz.html', '/biblia', '/biblia.html', '/web', '/web.html']) {
    assert.ok(bloco(rota).includes(`Content-Security-Policy: ${wc.CSP_APP}`), rota);
    assert.match(bloco(rota), /X-Frame-Options: DENY/, rota);
    assert.ok(bloco(rota).includes(`Permissions-Policy: ${wc.PERMISSOES}`), rota);
  }
  for (const rota of ['/previa', '/previa.html']) {
    assert.ok(bloco(rota).includes(`Content-Security-Policy: ${wc.CSP_PREVIA}`), rota);
    assert.ok(!bloco(rota).includes('X-Frame-Options'), rota);
  }
  assert.match(bloco('/previa.js'), /Cross-Origin-Resource-Policy: cross-origin/);
  assert.equal(fs.readFileSync(path.join(pasta, '.nojekyll'), 'utf8'), '');
  assert.match(fs.readFileSync(path.join(pasta, 'previa.html'), 'utf8'), /http-equiv="Content-Security-Policy" content="[^"]*connect-src 'none'/);
  assert.match(fs.readFileSync(path.join(pasta, 'web.js'), 'utf8'), /window\.top !== window\.self/, 'o app não roda dentro de outro site');
  assert.match(fs.readFileSync(path.join(pasta, 'web-trava.js'), 'utf8'), /window\.top !== window\.self/, 'nem as páginas');
  const readme = fs.readFileSync(path.join(pasta, 'README.md'), 'utf8');
  assert.match(readme, /^# Gemini Code Web/);
  assert.ok(!/@|AIza/.test(readme), 'nada de e-mail nem chave no README');
  // o manifesto: o app instalado abre o chat; os atalhos levam às páginas, com ícones que existem
  const manifesto = JSON.parse(fs.readFileSync(path.join(pasta, 'manifest.webmanifest'), 'utf8'));
  assert.deepEqual([manifesto.id, manifesto.start_url, manifesto.scope], ['/', '/', '/']);
  assert.deepEqual(manifesto.shortcuts.map((a) => a.url), ['/estudo', '/xadrez', '/treino', '/musica', '/design', '/voz', '/bichinho', '/biblia', '/web#site']);
  for (const icone of [...manifesto.icons, ...manifesto.shortcuts.flatMap((a) => a.icons)]) {
    assert.ok(feitos.includes(icone.src.slice(1)), icone.src);
    assert.equal(fs.readFileSync(path.join(pasta, icone.src.slice(1))).subarray(1, 4).toString('latin1'), 'PNG', icone.src);
  }
  assert.throws(() => wc.exportar(pasta), /não está vazia/);
  fs.writeFileSync(path.join(HOME, 'um-arquivo'), 'x');
  assert.throws(() => wc.exportar(path.join(HOME, 'um-arquivo')), /não é uma pasta/);
  assert.throws(() => wc.exportar(path.join(HOME, '.gemini-code', 'web')), /protegida/);
  assert.throws(() => wc.exportar(''), /diga a pasta nova/);
  // o comando
  const r = await wc.executar(['exportar', path.join(HOME, 'outra')]);
  assert.equal(r.codigo, 0);
  assert.match(r.linhas.map((l) => l.texto).join('\n'), /Vercel[\s\S]*Netlify Drop[\s\S]*Chave e senha/);
  assert.equal((await wc.executar(['exportar'])).codigo, 1);
  assert.deepEqual((await wc.executar([])).servir, { porta: 8090, abrir: true });
  assert.deepEqual((await wc.executar(['servir', '--porta', '0', '--sem-abrir'])).servir, { porta: 0, abrir: false });
  assert.equal((await wc.executar(['--porta', 'abc'])).codigo, 1);
  assert.equal((await wc.executar(['apagar-tudo'])).codigo, 1);
  assert.match((await wc.executar(['ajuda'])).linhas.map((l) => l.texto).join('\n'), /gemini-code webapp exportar PASTA/);
});

// ---------------------------------------------------------------------------
// v0.88.0: as páginas do celular no modo web, o vercel.json, o treino no navegador e o service worker
// ---------------------------------------------------------------------------
const ARQUIVOS_WEB = wc.arquivosDaWeb();
const scriptsDe = (html) => [...html.matchAll(/<script src="\/([^"]+)"><\/script>/g)].map((m) => m[1]);

test('as páginas do celular no modo web: a CSP na meta antes de tudo, o motor uma vez antes do comum.js, só arquivos que existem', () => {
  assert.deepEqual(Object.keys(wc.PAGINAS_DO_SITE).sort(), ['biblia.html', 'bichinho.html', 'chat.html', 'design.html', 'estudo.html', 'index.html', 'musica.html', 'treino.html', 'voz.html', 'xadrez.html']);
  // v0.101.0: o que cada página carrega antes do comum.js além do motor (o carregador dos módulos do celular e o
  // pacote daquela página), e nenhuma outra página
  assert.deepEqual(JSON.parse(JSON.stringify(wc.DO_MOTOR_POR_PAGINA)), { 'treino.html': ['modulos-web.js', 'treino-web.js'], 'biblia.html': ['modulos-web.js', 'biblia-web.js'] });
  assert.ok(Object.isFrozen(wc.DO_MOTOR_POR_PAGINA));
  assert.equal(ARQUIVOS_WEB['index.html'], ARQUIVOS_WEB['chat.html'], 'o endereço principal é o chat');
  for (const nome of Object.keys(wc.PAGINAS_DO_SITE)) {
    const html = ARQUIVOS_WEB[nome];
    const meta = `<meta http-equiv="Content-Security-Policy" content="${wc.CSP_PAGINA}">`;
    assert.equal(html.split(meta).length - 1, 1, nome);
    assert.ok(html.indexOf(meta) < html.search(/<(script|link)\b/), `${nome}: a CSP vale antes do primeiro arquivo`);
    assert.ok(!/frame-ancestors/.test(meta), 'a meta não aceita frame-ancestors (vai no cabeçalho)');
    assert.match(html, /<link rel="stylesheet" href="\/web-paginas\.css">\n<\/head>/, nome);
    const scripts = scriptsDe(html);
    const proprio = Object.prototype.hasOwnProperty.call(wc.DO_MOTOR_POR_PAGINA, nome) ? wc.DO_MOTOR_POR_PAGINA[nome] : [];
    const motor = [...wc.MOTOR, ...proprio];
    assert.deepEqual(scripts.slice(0, motor.length + 1), [...motor, 'comum.js'], `${nome}: o motor antes do comum.js`);
    assert.equal(new Set(scripts).size, scripts.length, `${nome}: nenhum script duas vezes (o segredos-nucleo do chat roda uma vez)`);
    assert.equal(scripts.includes('treino-web.js'), nome === 'treino.html', `${nome}: o treino do celular só na página do treino`);
    assert.equal(scripts.includes('biblia-web.js'), nome === 'biblia.html', `${nome}: a Bíblia do celular só na página da Bíblia`);
    assert.equal(scripts.includes('modulos-web.js'), proprio.length > 0, `${nome}: o carregador só onde há módulos do celular`);
    for (const a of wc.arquivosDaPagina(html)) assert.ok(Object.prototype.hasOwnProperty.call(ARQUIVOS_WEB, a), `${nome} carrega ${a}`);
    assert.ok(!/ (src|href)="(?!\/|#|https:\/\/)/.test(html.replace(/<a [^>]*>/g, '')), `${nome}: todo arquivo pelo endereço absoluto`);
  }
  // o app (criar site, chave e ajustes) já vem pronto, com a mesma CSP
  const app = ARQUIVOS_WEB['web.html'];
  assert.ok(app.includes(`<meta http-equiv="Content-Security-Policy" content="${wc.CSP_PAGINA}">`));
  for (const a of wc.arquivosDaPagina(app)) assert.ok(Object.prototype.hasOwnProperty.call(ARQUIVOS_WEB, a), `web.html carrega ${a}`);
  assert.ok(!Object.keys(ARQUIVOS_WEB).some((n) => /\.test\.|^\.|\.\./.test(n)), 'nada de teste, arquivo oculto ou caminho');
  // o build falha alto (em vez de publicar uma página errada) quando uma página muda de um jeito que ele não espera
  const chat = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'site', 'publico', 'chat.html'), 'utf8');
  assert.throws(() => wc.paginaWeb('chat.html', chat.replace('<meta charset="utf-8">\n', '')), /chat\.html mudou/);
  assert.throws(() => wc.paginaWeb('chat.html', chat.replace('<script src="/comum.js"></script>', '')), /não carrega o comum\.js uma vez/);
  assert.throws(() => wc.paginaWeb('chat.html', chat.replace('</head>', '<script src="/x.js"></script>\n</head>')), /carrega um script antes do comum\.js/);
  assert.deepEqual(wc.arquivosDaPagina('<script src="/a.js?v=1"></script><link rel="icon" href="/b.png#x"><link href="https://x.example/c.css"><script src="//evil.example/d.js"></script><a href="/e.html">'), ['a.js', 'b.png']);
});

test('o vercel.json do repositório é o da versão web (site estático, endereços sem ".html", os mesmos cabeçalhos)', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  assert.deepEqual(vercel, wc.configDaVercel(), 'gere de novo: JSON.stringify(require("./src/webCommands").configDaVercel(), null, 2)');
  assert.equal(vercel.buildCommand, 'npm run build:vercel');
  assert.equal(require('../package.json').scripts['build:vercel'], 'node bin/gemini-code.js webapp exportar ./dist');
  assert.equal(vercel.outputDirectory, 'dist');
  assert.equal(vercel.cleanUrls, true);
  const cabDe = (fonte) => Object.fromEntries((vercel.headers.find((h) => h.source === fonte) || { headers: [] }).headers.map((h) => [h.key, h.value]));
  assert.equal(cabDe('/')['Content-Security-Policy'], wc.CSP_APP);
  const paginas = vercel.headers.find((h) => h.source.startsWith('/:pagina('));
  assert.deepEqual(/^\/:pagina\(([a-z|]+)\)$/.exec(paginas.source)[1].split('|').sort(), ['biblia', 'bichinho', 'chat', 'design', 'estudo', 'musica', 'treino', 'voz', 'web', 'xadrez']);
  assert.equal(cabDe(paginas.source)['Content-Security-Policy'], wc.CSP_APP);
  assert.equal(cabDe(paginas.source)['Permissions-Policy'], wc.PERMISSOES);
  assert.equal(cabDe('/previa')['Content-Security-Policy'], wc.CSP_PREVIA);
  assert.equal(cabDe('/previa.js')['Cross-Origin-Resource-Policy'], 'cross-origin');
  assert.equal(cabDe('/(.*)')['X-Content-Type-Options'], 'nosniff');
  assert.ok(!cabDe('/(.*)')['Content-Security-Policy'], 'nenhuma CSP para todos os arquivos (somaria com a da prévia)');
  assert.ok(fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8').split('\n').includes('/dist/'), 'o build da Vercel não entra no repositório');
});

test('o treino da versão web (treino-web.js): o mesmo código do celular, sem arquivos nem o "process" do Node', async () => {
  const vm = require('vm');
  const ctx = { crypto: globalThis.crypto, TreinoNucleo: require('../src/site/publico/treino-nucleo') };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ARQUIVOS_WEB['modulos-web.js'], ctx, { filename: 'modulos-web.js' });
  vm.runInContext(ARQUIVOS_WEB['treino-web.js'], ctx, { filename: 'treino-web.js' });
  const T = ctx.GeminiTreino;
  assert.ok(Object.isFrozen(T));
  const igual = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
  const futebol = require('../src/futebol');
  const academia = require('../src/academia');
  const treino = require('../src/treino');
  igual(T.treino.opcoes(), treino.opcoes(), 'as opções do treino');
  igual(T.academia.opcoes(), academia.opcoes(), 'as opções da academia');
  for (const o of [{ tema: 'passe', categoria: 'sub-13', jogadores: 14, goleiros: 2, duracao: 75 }, { tema: 'finalizacao', categoria: 'sub-9', jogadores: 8, duracao: 40 }]) {
    igual(T.futebol.planejarTreino(o), futebol.planejarTreino(o), JSON.stringify(o));
  }
  const a = { objetivo: 'hipertrofia', nivel: 'iniciante', divisao: 'ab', dia: 'A', minutos: 50 };
  igual(T.academia.planejarAcademia(a), academia.planejarAcademia(a));
  // o registro: só pelo "armazem" da página (o cofre); o id com os bytes aleatórios do navegador
  let guardado = null;
  const agora = () => new Date('2026-12-07T12:00:00');
  const reg = T.treino.criarRegistro({ armazem: { ler: () => guardado, gravar: (t) => { guardado = t; } }, agora });
  const r = reg.adicionar({ minutos: 60, pse: 6, data: '05/12/2026', grupo: 'time', titulo: 'Treino' });
  assert.match(r.entrada.id, /^t_[0-9a-z]+_[0-9a-f]{6}$/);
  assert.equal(JSON.parse(guardado).sessoes.length, 1);
  let doNode = null;
  const noNode = treino.criarRegistro({ armazem: { ler: () => doNode, gravar: (t) => { doNode = t; } }, agora });
  noNode.adicionar({ minutos: 60, pse: 6, data: '05/12/2026', grupo: 'time', titulo: 'Treino' });
  const semId = (o) => JSON.stringify(o).replace(/t_[0-9a-z]+_[0-9a-f]{6}/g, 'ID');
  assert.equal(semId(reg.carga({ grupo: 'time' })), semId(noNode.carga({ grupo: 'time' })), 'a mesma carga (só o id aleatório muda)');
  // o que é só do celular dá um erro claro, nunca um resultado pela metade
  assert.throws(() => T.treino.criarRegistro({}).carga(), /config\.js não existe na versão web/);
  await assert.rejects(T.futebol.desenharPrancheta({}), /não existe na versão web/);
});

// ---------------------------------------------------------------------------
// v0.101.0: a Bíblia na versão web (biblia-web.js) e o carregador dos módulos do celular (modulos-web.js)
// ---------------------------------------------------------------------------
/** O carregador e a Bíblia da versão web num vm, como a página carrega (o motor antes do comum.js). */
function bibliaNoVm() {
  const vm = require('vm');
  const ctx = { crypto: globalThis.crypto, TextDecoder, DecompressionStream, Blob };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ARQUIVOS_WEB['modulos-web.js'], ctx, { filename: 'modulos-web.js' });
  vm.runInContext(ARQUIVOS_WEB['biblia-web.js'], ctx, { filename: 'biblia-web.js' });
  return ctx;
}
/** Um livro em USFM com texto inventado (nada de tradução de verdade nos testes): caps = [[capítulo, versos], ...] */
const usfmDeTeste = (id, caps) => `\\id ${id} Texto de teste\n\\h ${id}\n${caps.map(([c, n]) => `\\c ${c}\n\\s1 Um título que some\n\\p\n${Array.from({ length: n }, (_, i) => `\\v ${i + 1} Texto de teste ${id} ${c}:${i + 1}, sobre a paz${c === 3 && i === 15 ? ' e o amor' : ''}.`).join('\n')}`).join('\n')}\n`;

test('o carregador dos módulos do celular (modulos-web.js): sem eval, o "fs", o "path" e o "process" recusam, um módulo que não veio é um erro claro', () => {
  const src = ARQUIVOS_WEB['modulos-web.js'];
  // (uma letra entre colchetes: o padrão não acha a si mesmo na auditoria defensiva)
  assert.ok(!/\be[v]al\s*\(|new F[u]nction\b/.test(src), 'sem eval: a CSP da página não deixa');
  const ctx = bibliaNoVm();
  const M = ctx.GeminiModulos;
  assert.ok(Object.isFrozen(M));
  assert.throws(() => M.carregar('fs').readFileSync('/etc/passwd'), /fs\.readFileSync não existe na versão web/);
  assert.throws(() => M.carregar('path').join, /path\.join não existe na versão web/);
  assert.throws(() => M.carregar('config.js'), /config\.js não existe na versão web/);
  assert.throws(() => M.carregar('__proto__'), /não existe na versão web/, 'um nome herdado não é um módulo');
  assert.match(M.carregar('crypto').randomBytes(6).toString('hex'), /^[0-9a-f]{12}$/);
  assert.throws(() => M.carregar('crypto').randomBytes(6).toString('base64'), /não existe na versão web/);
  // o primeiro registro de um nome fica (um pacote não troca o módulo de outro)
  M.registrar({ 'crc32.js': (module) => { module.exports = { crc32: () => 0 }; } });
  assert.notEqual(M.carregar('crc32.js').crc32(new Uint8Array([1, 2, 3])), 0);
  // um módulo que falha ao abrir não fica pela metade: o próximo pedido tenta de novo (e falha igual)
  let vezes = 0;
  M.registrar({ 'quebra.js': () => { vezes++; throw new Error('quebrou'); } });
  assert.throws(() => M.carregar('quebra.js'), /quebrou/);
  assert.throws(() => M.carregar('quebra.js'), /quebrou/);
  assert.equal(vezes, 2);
  // o pacote da Bíblia traz exatamente os módulos da lista, no lugar da linha marcada
  const pacote = ARQUIVOS_WEB['biblia-web.js'];
  assert.ok(!pacote.includes('const FONTES = {}; // webapp exportar'), 'a linha marcada foi trocada');
  for (const nome of Object.keys(wc.MODULOS_DA_BIBLIA)) assert.ok(pacote.includes(`${JSON.stringify(nome)}: function (module, exports, require, process) {`), nome);
  assert.ok(!/['"](config|cofre|redeSegura|navegador)\.js['"]:/.test(pacote), 'nada da configuração, do cofre nem da rede do celular');
  assert.ok(!/\be[v]al\s*\(|new F[u]nction\b/.test(pacote));
});

test('a Bíblia da versão web (biblia-web.js): o ZIP lido no navegador, os mesmos livros, a mesma leitura e a mesma ferramenta do celular', async () => {
  const { zip } = require('./fixtures/binarios');
  const BW = bibliaNoVm().GeminiBiblia;
  assert.ok(Object.isFrozen(BW));
  const GEN = usfmDeTeste('GEN', [[1, 5], [2, 4]]);
  const JHN = usfmDeTeste('JHN', [[1, 5], [2, 3], [3, 18]]);
  const Z = zip([
    { nome: 'porteste/', dados: '' },
    { nome: 'porteste/02-GENteste.usfm', dados: GEN },
    { nome: 'porteste/44-JHNteste.usfm', dados: JHN, guardar: true },
    { nome: 'porteste/copr.htm', dados: '<html>licença</html>' },
  ]);
  const docs = await BW.documentosDosArquivos([{ nome: 'porbr2018_usfm.zip', dados: new Uint8Array(Z) }]);
  assert.deepEqual(JSON.parse(JSON.stringify(docs)), [{ nome: 'porteste/02-GENteste.usfm', texto: GEN }, { nome: 'porteste/44-JHNteste.usfm', texto: JHN }],
    'o deflate e o guardado, sem a pasta e sem o que não é texto bíblico');
  // um arquivo solto vai inteiro (a marca do começo fica, como no Buffer.toString do celular)
  assert.deepEqual(JSON.parse(JSON.stringify(await BW.documentosDosArquivos([{ nome: 'x.usfm', dados: new TextEncoder().encode(`\ufeff${GEN}`) }]))), [{ nome: 'texto', texto: `\ufeff${GEN}` }]);
  // os mesmos livros, a mesma tradução e a mesma leitura do celular (o código é o mesmo arquivo)
  const T = require('../src/biblia/textos');
  const daWeb = BW.textos.montarTraducao(BW.textos.livrosDosDocumentos(docs), { id: 'teste', nome: 'Teste' });
  const doNode = T.montarTraducao(T.livrosDosDocumentos(JSON.parse(JSON.stringify(docs))), { id: 'teste', nome: 'Teste' });
  const semVersao = (m) => JSON.stringify({ ...m, versao: '', importadaEm: '' });
  assert.equal(semVersao(daWeb.meta), semVersao(doNode.meta));
  assert.match(daWeb.meta.versao, /^[a-f0-9]{12}$/, 'a versão com os bytes aleatórios do navegador');
  // o mesmo relógio nos dois (a hora de cada favorito e o dia de hoje do plano vêm dele)
  const hoje = new Date('2026-12-16T10:00:00');
  const montar = (mod, pronta) => {
    const valores = {};
    const leitura = mod.textos.criarLeitura({ metas: () => [pronta.meta], livro: (m, id) => pronta.livros.get(id) || null });
    const pessoal = mod.pessoal.criarPessoal({ ler: (n, padrao) => (n in valores ? valores[n] : padrao), gravar: (n, v) => { valores[n] = v; }, apagar: (n) => { const t = n in valores; delete valores[n]; return t; }, agora: () => new Date(hoje) });
    return { bib: mod.biblia.criarBiblia({ leitura, pessoal }), valores };
  };
  const web = montar(BW, daWeb);
  const node = montar({ textos: T, pessoal: require('../src/biblia/pessoal'), biblia: require('../src/biblia') }, doNode);
  const igual = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
  igual(web.bib.ler('João 3:16-17'), node.bib.ler('João 3:16-17'), 'ler');
  assert.match(web.bib.ler('Jo 3:16').versos[0].t, /^Texto de teste JHN 3:16, sobre a paz e o amor\.$/);
  igual(web.bib.buscar('amor'), node.bib.buscar('amor'), 'buscar');
  igual(web.bib.iniciarPlano('evangelhos30'), node.bib.iniciarPlano('evangelhos30'), 'o plano');
  assert.equal(web.valores['plano.json'].inicio, '2026-12-16', 'o plano começa no dia do relógio');
  igual(web.bib.favoritar('Jo 3:16'), node.bib.favoritar('Jo 3:16'), 'os favoritos');
  assert.equal(web.valores['favoritos.json'][0].em, hoje.toISOString(), 'a hora do favorito vem do relógio');
  igual(web.bib.versiculoDoDia({ data: hoje }), node.bib.versiculoDoDia({ data: hoje }), 'o versículo do dia');
  igual(web.valores, node.valores, 'o que vai para o cofre é o que o celular grava em arquivo');
  assert.throws(() => web.bib.ler('Gn 50:1'), (e) => e.status === 404 && /Gênesis 50 não está nesta tradução \(Teste\)/.test(e.message));
  // a ferramenta "biblia" da IA: a mesma declaração e o mesmo texto do celular
  const F = BW.ferramenta;
  igual(F.declarations.map((d) => d.name), require('../src/tools/bibliaTools').declarations.map((d) => d.name));
  F._setDeps({ biblia: () => web.bib, hoje: () => hoje });
  const texto = await F.execute('biblia', { acao: 'ler', referencia: 'Jo 3:16-17' });
  assert.match(texto, /Texto de teste JHN 3:16, sobre a paz e o amor\./);
  assert.match(texto, /Texto de teste JHN 3:17/);
  // o que não é uma Bíblia: um erro com o motivo, nunca uma tradução vazia
  assert.throws(() => BW.textos.montarTraducao(BW.textos.livrosDosDocumentos([{ nome: 'texto', texto: 'nada de versículo aqui' }]), { id: 'x', nome: 'X' }), (e) => e.status === 400 && /não achei texto bíblico/.test(e.message));
});

test('o ZIP da versão web: com senha, outro método, CRC errado, cortado, tetos e milhares de arquivos estragados — sempre o nosso erro, nunca travar', async () => {
  const { zip } = require('./fixtures/binarios');
  const BW = bibliaNoVm().GeminiBiblia;
  const usfm = (n) => ({ nome: `p/${n}.usfm`, dados: usfmDeTeste('GEN', [[1, 30]]) });
  const erro = async (bytes, padrao, opcoes, status = 400) => {
    await assert.rejects(BW.lerZip(new Uint8Array(bytes), opcoes), (e) => e.status === status && padrao.test(e.message), String(padrao));
  };
  await erro(zip([{ ...usfm('a'), cifrado: true }]), /tem senha/);
  await erro(zip([{ ...usfm('a'), metodo: 12 }]), /método de compactação que não leio \(12\)/);
  await erro(zip([{ ...usfm('a'), crcErrado: true }]), /não confere com o CRC/);
  await erro(zip([{ ...usfm('a'), crcErrado: true, guardar: true }]), /não confere com o CRC/);
  const bom = zip([usfm('a'), usfm('b')]);
  await erro(bom.subarray(0, bom.length - 5), /fim do diretório/);
  await erro(Buffer.from('PK nada de zip aqui'), /fim do diretório/);
  await erro(Buffer.alloc(0), /fim do diretório/);
  await assert.rejects(BW.lerZip('não são bytes'), (e) => e.status === 400);
  // os tetos: uma entrada maior que o teto fica de fora; o total descompactado passa do teto
  assert.deepEqual((await BW.lerZip(new Uint8Array(bom), { maxEntrada: 100 })).length, 0);
  await erro(bom, /passa do teto/, { maxTotal: 1500 }, 413);
  assert.equal((await BW.lerZip(new Uint8Array(zip([usfm('a'), usfm('b'), usfm('c')])), { maxEntradas: 2 })).length, 2, 'só as primeiras entradas do diretório');
  // documentosDosArquivos: nada escolhido, algo que não são bytes, grande demais
  await assert.rejects(BW.documentosDosArquivos([]), (e) => e.status === 400 && /escolha o arquivo/.test(e.message));
  await assert.rejects(BW.documentosDosArquivos([{ nome: 'x', dados: 'texto' }]), (e) => e.status === 400);
  await assert.rejects(BW.documentosDosArquivos([{ nome: 'x', dados: new Uint8Array(BW.textos.MAX_ARQUIVO + 1) }]), (e) => e.status === 413);
  // milhares de ZIPs estragados (bytes trocados e cortes, de um gerador com semente): cada um resolve ou dá o nosso erro
  let semente = 20261216;
  const aleatorio = () => { semente = (semente + 0x6d2b79f5) | 0; let t = Math.imul(semente ^ (semente >>> 15), 1 | semente); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const base = zip([usfm('a'), { ...usfm('b'), guardar: true }, { nome: 'p/c.txt', dados: 'Gn 1:1 Texto de teste' }]);
  const inicio = Date.now();
  let ok = 0;
  let recusados = 0;
  for (let i = 0; i < 3000; i++) {
    const b = new Uint8Array(base);
    const trocas = 1 + Math.floor(aleatorio() * 6);
    for (let j = 0; j < trocas; j++) b[Math.floor(aleatorio() * b.length)] = Math.floor(aleatorio() * 256);
    const fatia = aleatorio() < 0.2 ? b.subarray(0, Math.floor(aleatorio() * b.length)) : b;
    try {
      const r = await BW.lerZip(fatia, { maxEntrada: 64 * 1024, maxTotal: 256 * 1024 });
      assert.ok(Array.isArray(r));
      ok++;
    } catch (e) {
      assert.ok(Object.prototype.toString.call(e) === '[object Error]' && Number.isInteger(e.status) && typeof e.message === 'string' && e.message.length < 400, `ZIP estragado ${i}: ${e && e.stack}`);
      recusados++;
    }
  }
  assert.ok(ok > 0 && recusados > 0, `${ok} lidos, ${recusados} recusados`);
  assert.ok(Date.now() - inicio < 60000, 'sem travar');
});

/** O service worker publicado (sw.js) num vm, com o cache, a rede e o navegador de mentira. */
function swDeTeste(rede) {
  const vm = require('vm');
  const ouvintes = {};
  const caixas = new Map();
  const caixa = (n) => { if (!caixas.has(n)) caixas.set(n, new Map()); return caixas.get(n); };
  const caches = {
    open: async (n) => { const c = caixa(n); return { put: async (k, r) => { c.set(String(k), r); } }; },
    keys: async () => [...caixas.keys()],
    delete: async (n) => caixas.delete(n),
    // como o Cache do navegador: cada match é uma resposta nova (o corpo de uma não gasta o da outra)
    match: async (k) => { for (const c of caixas.values()) if (c.has(String(k))) return c.get(String(k)).clone(); return undefined; },
  };
  const feitos = { pulou: 0, tomou: 0 };
  const self = {
    addEventListener: (tipo, f) => { ouvintes[tipo] = f; },
    location: { origin: 'https://gemini.example' },
    skipWaiting: async () => { feitos.pulou++; },
    clients: { claim: async () => { feitos.tomou++; } },
  };
  vm.runInContext(ARQUIVOS_WEB['sw.js'], vm.createContext({ self, caches, fetch: rede, Response, URL, Promise }), { filename: 'sw.js' });
  const evento = async (tipo, extra = {}) => {
    let espera = null;
    let resposta = null;
    ouvintes[tipo]({ ...extra, waitUntil: (p) => { espera = p; }, respondWith: (p) => { resposta = p; } });
    if (espera) await espera;
    return resposta;
  };
  const pedido = (caminho, metodo = 'GET') => evento('fetch', { request: { method: metodo, url: caminho.startsWith('http') ? caminho : `https://gemini.example${caminho}` } });
  return { caixas, feitos, evento, pedido };
}
/** Uma resposta da rede como o navegador entrega (type "basic" para a mesma origem; redirected quando houve um; o
 * clone igual). */
function comoDaRede(r, type, redirected) {
  const clonar = r.clone.bind(r);
  return Object.defineProperties(r, { type: { value: type }, redirected: { value: redirected }, clone: { value: () => comoDaRede(clonar(), type, redirected) } });
}
const respostaDaRede = (corpo, { status = 200, type = 'basic', redirected = false } = {}) => comoDaRede(new Response(corpo, { status, headers: { 'content-type': 'text/html' } }), type, redirected);

test('o service worker da versão web: guarda as páginas e os arquivos do site (sem ".html"), nada de fora; sem rede, a cópia', async () => {
  const sw = ARQUIVOS_WEB['sw.js'];
  const enderecos = JSON.parse(/const ARQUIVOS = (\[.*\]);/.exec(sw)[1]);
  const esperados = Object.keys(ARQUIVOS_WEB).filter((n) => n !== 'sw.js').map((n) => (n === 'index.html' ? '/' : `/${n.replace(/\.html$/, '')}`));
  assert.deepEqual(enderecos, esperados, 'todo arquivo do site (o sw.js não se guarda)');
  for (const e of ['/', '/chat', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/web', '/previa', '/web-api.js', '/treino-web.js', '/biblia-web.js', '/modulos-web.js', '/xadrez-motor.js', '/bichinho-nucleo.js', '/ate-terminar-nucleo.js', '/app.js']) assert.ok(enderecos.includes(e), e);
  const CACHE = `gemini-code-web-${require('../package.json').version}`;
  // instalar: um arquivo que falha não impede o resto; uma resposta redirecionada é refeita (o navegador recusa abrir a
  // redirecionada como página); um 404 ou uma resposta de outra origem não ficam
  const pedidos = [];
  let online = true;
  let motorFalha = true;
  const rede = async (req, init) => {
    const u = typeof req === 'string' ? req : req.url;
    pedidos.push({ u, init });
    if (!online) throw new TypeError('Failed to fetch');
    const caminho = u.replace('https://gemini.example', '');
    if (caminho === '/xadrez-motor.js' && motorFalha) throw new TypeError('Failed to fetch');
    if (caminho === '/musica') return respostaDaRede('nada', { status: 404 });
    if (caminho === '/design') return respostaDaRede('<p>outro</p>', { type: 'opaque' });
    return respostaDaRede(`<p>${caminho}</p>`, { redirected: caminho === '/estudo' });
  };
  const { caixas, feitos, evento, pedido } = swDeTeste(rede);
  caixas.set('gemini-code-web-0.0.1', new Map([['/', respostaDaRede('velho')]]));
  caixas.set('outro-site', new Map());
  await evento('install');
  assert.deepEqual(pedidos.map((p) => p.u).sort(), [...enderecos].sort());
  assert.ok(pedidos.every((p) => p.init && p.init.cache === 'reload'), 'a instalação pede a versão nova, não a do cache HTTP');
  const nova = caixas.get(CACHE);
  assert.ok(nova.has('/') && nova.has('/chat') && nova.has('/web-api.js'));
  assert.ok(!nova.has('/xadrez-motor.js') && !nova.has('/musica') && !nova.has('/design'));
  assert.equal(nova.get('/estudo').redirected, false, 'a redirecionada foi refeita');
  assert.equal(await nova.get('/estudo').clone().text(), '<p>/estudo</p>');
  assert.equal(feitos.pulou, 1);
  // ativar: só os caches antigos desta versão web saem
  await evento('activate');
  assert.deepEqual([...caixas.keys()].sort(), [CACHE, 'outro-site'].sort());
  assert.equal(feitos.tomou, 1);
  // o que o service worker não toca: outro método, outro endereço (o Gemini), o que não é do site, o próprio sw.js
  for (const [caminho, metodo] of [['/', 'POST'], ['https://generativelanguage.googleapis.com/v1beta/models?key=x', 'GET'], ['https://evil.example/', 'GET'],
    ['/api/conversa', 'GET'], ['/nada', 'GET'], ['/sw.js', 'GET'], ['/chat.css.html', 'GET']]) {
    assert.equal(await pedido(caminho, metodo), null, `${metodo} ${caminho}`);
  }
  // rede primeiro: a resposta nova vale e fica guardada (no endereço sem ".html"; "/chat/" e "/index.html" também); o
  // arquivo que falhou na instalação fica guardado no primeiro pedido que a rede entregar
  assert.equal((await pedido('/xadrez-motor.js')).status, 503, 'sem a rede e sem cópia');
  motorFalha = false;
  pedidos.length = 0;
  for (const [caminho, chave] of [['/chat/', '/chat'], ['/chat.html', '/chat'], ['/index.html', '/'], ['/xadrez-motor.js', '/xadrez-motor.js'], ['/musica', null]]) {
    const r = await pedido(caminho);
    assert.ok(r, caminho);
    const res = await r;
    await new Promise((ok) => setTimeout(ok, 5));
    if (chave) {
      assert.equal(res.status, 200, caminho);
      assert.equal(await nova.get(chave).clone().text(), `<p>${caminho}</p>`, caminho);
    } else {
      assert.equal(res.status, 404, 'a resposta da rede vale como veio');
      assert.ok(!nova.has(caminho), 'um 404 não fica guardado');
    }
  }
  assert.deepEqual(pedidos.map((p) => p.u), ['/chat/', '/chat.html', '/index.html', '/xadrez-motor.js', '/musica'].map((c) => `https://gemini.example${c}`), 'o pedido vai como a página fez');
  // sem rede: a cópia guardada; o que nunca foi guardado responde 503 com o texto do que fazer
  online = false;
  assert.equal(await (await pedido('/chat')).text(), '<p>/chat.html</p>', 'a última cópia de /chat (a do pedido /chat.html)');
  assert.equal(await (await pedido('/estudo/')).text(), '<p>/estudo</p>');
  assert.equal(await (await pedido('/')).text(), '<p>/index.html</p>');
  const semCopia = await pedido('/musica');
  assert.equal(semCopia.status, 503);
  assert.match(await semCopia.text(), /^Sem internet, e esta página ainda não ficou guardada neste aparelho/);
});
