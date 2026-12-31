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
  assert.deepEqual(W.partesDoEvento(ev), { texto: 'Vou criar.', chamadas: [{ functionCall: chamada.functionCall, thoughtSignature: chamada.thoughtSignature }], fim: 'STOP', bloqueio: '', uso: null });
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

// v0.102.0: as páginas de um OGG (RFC 3533) e os pacotes inteiros (um pacote pode seguir na página seguinte)
function lerOgg(buf) {
  const paginas = [];
  const pacotes = [];
  let resto = [];
  let o = 0;
  while (o < buf.length) {
    assert.equal(buf.toString('latin1', o, o + 4), 'OggS', `página em ${o}`);
    const n = buf[o + 26];
    const lacos = [...buf.subarray(o + 27, o + 27 + n)];
    const fim = o + 27 + n + lacos.reduce((a, x) => a + x, 0);
    const semCrc = Buffer.from(buf.subarray(o, fim));
    semCrc.writeUInt32LE(0, 22);
    const daPagina = [];
    let p = o + 27 + n;
    for (const l of lacos) {
      resto.push(buf.subarray(p, p + l));
      p += l;
      if (l < 255) { const pac = Buffer.concat(resto); daPagina.push(pac); pacotes.push(pac); resto = []; }
    }
    paginas.push({ tipo: buf[o + 5], granulo: Number(buf.readBigUInt64LE(o + 6)), serie: buf.readUInt32LE(o + 14), seq: buf.readUInt32LE(o + 18), crc: buf.readUInt32LE(o + 22), crcCalculado: W.crcOgg(semCrc), lacos: n, pacotes: daPagina });
    o = fim;
  }
  return { paginas, pacotes };
}
const FFMPEG = require('../src/video').acharFfmpeg();
const EXIGIR_MIDIA = process.env.GEMINI_CODE_EXIGIR_MIDIA === '1';

test('os áudios do chat (v0.102.0): o nome, a duração, a referência conferida, o rótulo, os mais novos no pedido (em Opus ou contados em WAV) e o som só na fala da pessoa', () => {
  // o nome: limpo como o da foto, com a extensão do formato em que o som ficou
  assert.equal(W.nomeDoAudio('Gravação 2026-12-17.m4a', 'audio/ogg'), 'Gravação 2026-12-17.ogg');
  assert.equal(W.nomeDoAudio('reuniao.MP3', 'audio/wav'), 'reuniao.wav');
  assert.equal(W.nomeDoAudio('../../segredo\u202emp3.exe', 'audio/ogg'), 'segredo mp3.ogg');
  assert.equal(W.nomeDoAudio('', 'audio/ogg'), 'audio.ogg');
  assert.equal(W.nomeDoAudio('x', '__proto__'), 'x.ogg');
  assert.equal(W.nomeDoAudio({ toString() { return 'x'; } }, 'audio/wav'), 'audio.wav');
  // a duração legível (o que não é número vira 0:00)
  for (const [s, t] of [[0, '0:00'], [5.4, '0:05'], [59.6, '1:00'], [65, '1:05'], [600, '10:00'], [3723, '1:02:03'], [-3, '0:00'], [NaN, '0:00'], ['10', '0:00'], [Infinity, '0:00'], [{ valueOf: 1 }, '0:00']]) {
    assert.equal(W.duracaoLegivel(s), t, String(s));
  }
  // a referência guardada: só os campos conhecidos, conferidos
  const id = (n) => `audio_${String(n).padStart(16, '0')}`;
  assert.deepEqual(W.audioDaParte({ audio: { id: id(1), nome: 'a.ogg', tamanho: 10, tipo: 'audio/ogg', segundos: 6.04, extra: 1 } }), { id: id(1), nome: 'a.ogg', tamanho: 10, tipo: 'audio/ogg', segundos: 6 });
  assert.deepEqual(W.audioDaParte({ audio: { id: id(2), nome: { toString: 1 }, tamanho: -1, tipo: 'audio/mpeg', segundos: 9e9 } }), { id: id(2), nome: 'audio.ogg', tamanho: 0, tipo: 'audio/ogg', segundos: W.MAX_SEGUNDOS_AUDIO });
  assert.equal(W.audioDaParte({ audio: { id: id(3), segundos: -2 } }).segundos, 0);
  assert.equal(W.audioDaParte({ audio: { id: id(3), segundos: '6' } }).segundos, 0);
  for (const ruim of [{ audio: { id: 'audio_0123456789abcdeg' } }, { audio: { id: 'foto_0123456789abcdef' } }, { audio: id(1) }, { foto: { id: id(1) } }, null, 'audio']) {
    assert.equal(W.audioDaParte(ruim), null, JSON.stringify(ruim));
  }
  // o rótulo: o nome entre aspas e a duração (no mínimo 0:01); sem a duração, só o nome
  assert.equal(W.rotuloDoAudio({ nome: 'voz.ogg', segundos: 6 }, true), '[áudio que a pessoa mandou: "voz.ogg", 0:06]');
  assert.equal(W.rotuloDoAudio({ nome: 'curto.ogg', segundos: 0.3 }, true), '[áudio que a pessoa mandou: "curto.ogg", 0:01]');
  assert.equal(W.rotuloDoAudio({ nome: 'x.ogg', segundos: 0 }, true), '[áudio que a pessoa mandou: "x.ogg"]');
  assert.match(W.rotuloDoAudio({ nome: 'voz.ogg', segundos: 125 }, false), /^\[áudio que a pessoa mandou: "voz\.ogg", 2:05 \(o som não foi junto desta vez: .+peça para a pessoa mandar de novo\)\]$/);

  // os mais novos primeiro, até o teto de áudios e de bytes; o mesmo uma vez; o do modelo não conta
  const ref = (n, tamanho = 1000, segundos = 10, tipo = 'audio/ogg') => ({ audio: { id: id(n), nome: `a${n}.ogg`, tamanho, tipo, segundos } });
  const historico = [
    { role: 'user', parts: [ref(1), ref(2), { text: 'os dois primeiros' }] },
    { role: 'model', parts: [ref(9), { text: 'ouvi' }] },
    { role: 'user', parts: [ref(3, 15_000_000, 600), { text: 'um grande' }] },
    { role: 'user', parts: [ref(4), ref(4), { foto: { id: 'foto_0000000000000001', nome: 'f.jpg', tamanho: 9, tipo: 'image/jpeg' } }, { text: 'o último' }] },
  ];
  const ids = (l) => l.map((x) => x.id.slice(-2));
  assert.deepEqual(ids(W.audiosParaMandar(historico)), ['04', '03', '01', '02']);
  assert.deepEqual(ids(W.audiosParaMandar(historico, { max: 2 })), ['04', '03']);
  assert.deepEqual(ids(W.audiosParaMandar(historico, { maxBytes: 10_000_000 })), ['04', '01', '02']);
  assert.deepEqual(ids(W.audiosParaMandar([{ role: 'user', parts: [ref(5, W.MAX_AUDIO + 1)] }])), []);
  assert.deepEqual(W.audiosParaMandar('nada'), []);
  // em WAV (o Google recusou o Opus), cada um conta pelo tamanho que terá em WAV: o de 10 minutos ocupa quase tudo
  assert.equal(W.tamanhoEmWav(6), 44 + 6 * 16000 * 2);
  assert.equal(W.tamanhoEmWav(-1), 44);
  assert.equal(W.tamanhoEmWav(NaN), 44);
  assert.equal(W.tamanhoEmWav(1e9), 44 + (W.MAX_SEGUNDOS_AUDIO + 1) * 16000 * 2);
  assert.deepEqual(ids(W.audiosParaMandar(historico, { maxBytes: 19_700_000 })), ['04', '03', '01', '02'], 'em Opus, os quatro cabem');
  const emWav = W.audiosParaMandar(historico, { emWav: true, maxBytes: 19_700_000 });
  assert.deepEqual(ids(emWav), ['04', '03'], 'o de 600 s em WAV (19,2 MB) deixa espaço só para o mais novo');
  assert.deepEqual(emWav.map((x) => x.tamanho), [W.tamanhoEmWav(10), W.tamanhoEmWav(600)]);
  assert.deepEqual(ids(W.audiosParaMandar(historico, { emWav: true })), ['04', '03', '01', '02'], 'no teto de sempre (20 MB), cabem');
  assert.deepEqual(W.audiosParaMandar([{ role: 'user', parts: [ref(6, 777, 10, 'audio/wav')] }], { emWav: true }).map((x) => x.tamanho), [777], 'o que já é WAV conta pelo dele');

  // o pedido: o rótulo e o som (OGG ou WAV); o que não veio vai só pelo rótulo; a referência nunca vai ao Google
  const dados = Buffer.from('som de mentira').toString('base64');
  const audios = new Map([[id(4), { mimeType: 'audio/ogg', data: dados }], [id(1), { mimeType: 'audio/mpeg', data: dados }], [id(2), { mimeType: 'audio/wav', data: 'não é base64!' }], [id(3), { mimeType: 'audio/wav', data: dados }]]);
  const corpo = W.montarPedido({ historico, audios });
  assert.deepEqual(corpo.contents[3].parts.slice(0, 4), [{ text: '[áudio que a pessoa mandou: "a4.ogg", 0:10]' }, { inlineData: { mimeType: 'audio/ogg', data: dados } }, { text: '[áudio que a pessoa mandou: "a4.ogg", 0:10]' }, { inlineData: { mimeType: 'audio/ogg', data: dados } }]);
  assert.match(corpo.contents[3].parts[4].text, /^\[foto que a pessoa mandou: "f\.jpg" \(a imagem não foi junto/, 'a foto sem bytes, só o nome');
  assert.deepEqual(corpo.contents[2].parts, [{ text: '[áudio que a pessoa mandou: "a3.ogg", 10:00]' }, { inlineData: { mimeType: 'audio/wav', data: dados } }, { text: 'um grande' }]);
  assert.match(corpo.contents[0].parts[0].text, /^\[áudio que a pessoa mandou: "a1\.ogg", 0:10 \(o som não foi junto/, 'MP3 não vai como está');
  assert.match(corpo.contents[0].parts[1].text, /^\[áudio que a pessoa mandou: "a2\.ogg", 0:10 \(o som não foi junto/, 'base64 estragado não vai');
  assert.deepEqual(corpo.contents[1], { role: 'model', parts: [{ text: 'ouvi' }] }, 'o "áudio" do modelo não vai');
  assert.ok(!JSON.stringify(corpo).includes('"audio"'), 'a referência guardada nunca vai ao Google');
  assert.ok(W.montarPedido({ historico }).contents.every((m) => m.parts.every((p) => !p.inlineData)), 'sem `audios`, só os nomes');
  assert.doesNotThrow(() => W.montarPedido({ historico, audios: { get: 1 } }));
});

test('o OGG Opus da versão web (v0.102.0): o TOC de cada pacote, o pre-skip do codificador, as páginas (CRC, granule, começo e fim) e o WAV de 16 bits', () => {
  // as amostras (a 48 kHz) de um pacote, pelo TOC: SILK (10, 20, 40, 60 ms), híbrido (10, 20) e CELT (2,5 a 20)
  const toc = (config, codigo, ...resto) => Uint8Array.from([(config << 3) | codigo, ...resto]);
  const casos = [[0, 480], [1, 960], [2, 1920], [3, 2880], [9, 960], [11, 2880], [12, 480], [13, 960], [15, 960], [16, 120], [17, 240], [18, 480], [19, 960], [31, 960]];
  for (const [config, n] of casos) {
    assert.equal(W.amostrasDoPacoteOpus(toc(config, 0, 1, 2)), n, `config ${config}`);
    assert.equal(W.amostrasDoPacoteOpus(toc(config, 1, 1, 2)), Math.min(2 * n, 5760) === 2 * n ? 2 * n : 0, `config ${config}, dois quadros`);
  }
  assert.equal(W.amostrasDoPacoteOpus(toc(19, 3, 6)), 5760, 'código 3: seis quadros de 20 ms (120 ms, o máximo)');
  assert.equal(W.amostrasDoPacoteOpus(toc(19, 3, 7)), 0, '140 ms não vale');
  assert.equal(W.amostrasDoPacoteOpus(toc(19, 3, 0)), 0, 'nenhum quadro');
  assert.equal(W.amostrasDoPacoteOpus(toc(19, 3)), 0, 'sem a contagem');
  assert.equal(W.amostrasDoPacoteOpus(toc(3, 2, 9)), 5760, 'dois quadros de 60 ms');
  for (const nada of [new Uint8Array(0), null, 'x', {}, [0x48], { 0: 0x48, length: 1 }]) assert.equal(W.amostrasDoPacoteOpus(nada), 0, JSON.stringify(nada));

  // o pre-skip do OpusHead que o codificador dá (Uint8Array, ArrayBuffer ou uma vista)
  const cabeca = Buffer.alloc(19);
  cabeca.write('OpusHead', 0, 'latin1');
  cabeca[8] = 1; cabeca[9] = 1; cabeca.writeUInt16LE(104, 10); cabeca.writeUInt32LE(16000, 12);
  assert.equal(W.preSkipDoCabecalho(new Uint8Array(cabeca)), 104);
  assert.equal(W.preSkipDoCabecalho(cabeca.buffer.slice(cabeca.byteOffset, cabeca.byteOffset + 19)), 104);
  assert.equal(W.preSkipDoCabecalho(new DataView(cabeca.buffer, cabeca.byteOffset, 19)), 104);
  const outra = Buffer.from(cabeca); outra[8] = 0x10;
  assert.equal(W.preSkipDoCabecalho(outra), null, 'versão 1.x');
  assert.equal(W.preSkipDoCabecalho(Buffer.from('OpusTags1234567890123')), null);
  assert.equal(W.preSkipDoCabecalho(cabeca.subarray(0, 18)), null);
  assert.equal(W.preSkipDoCabecalho(null), null);

  // o arquivo: o OpusHead sozinho na primeira página (começo), o OpusTags sem comentário na segunda, no máximo 50
  // pacotes por página, o granule somando as amostras e o da última cortando o que o codificador pôs a mais (fim)
  const pacotes = [];
  for (let i = 0; i < 120; i++) pacotes.push(Uint8Array.from([(9 << 3) | 0, ...Array.from({ length: i === 7 ? 600 : i === 8 ? 255 : 30 + (i % 5) }, (_, k) => (i * 31 + k) & 0xff)]));
  const ogg = Buffer.from(W.oggOpus({ pacotes, preSkip: 104, amostras48: 120 * 960 - 104 - 500, serie: 0xdeadbeef }));
  const { paginas, pacotes: lidos } = lerOgg(ogg);
  assert.deepEqual(paginas.map((p) => p.tipo), [0x02, 0, 0, 0, 0x04]);
  assert.deepEqual(paginas.map((p) => p.seq), [0, 1, 2, 3, 4]);
  assert.ok(paginas.every((p) => p.serie === 0xdeadbeef && p.crc === p.crcCalculado), 'o CRC de cada página');
  assert.deepEqual(paginas.map((p) => p.pacotes.length), [1, 1, 50, 50, 20]);
  assert.deepEqual(paginas.map((p) => p.granulo), [0, 0, 50 * 960, 100 * 960, 120 * 960 - 500], 'o fim corta 500 amostras');
  const head = lidos[0];
  assert.deepEqual([head.toString('latin1', 0, 8), head[8], head[9], head.readUInt16LE(10), head.readUInt32LE(12), head.readInt16LE(16), head[18], head.length], ['OpusHead', 1, 1, 104, 16000, 0, 0, 19]);
  const tags = lidos[1];
  assert.equal(tags.toString('latin1', 0, 8), 'OpusTags');
  assert.equal(tags.toString('latin1', 12, 12 + tags.readUInt32LE(8)), 'gemini-code');
  assert.equal(tags.readUInt32LE(12 + tags.readUInt32LE(8)), 0, 'nenhum comentário');
  assert.deepEqual(lidos.slice(2).map((p) => Buffer.from(p).toString('hex')), pacotes.map((p) => Buffer.from(p).toString('hex')), 'os pacotes voltam iguais (também o de 600 e o de 255 bytes)');
  // a última página nunca diz um fim antes da anterior; sem amostras48, vale a soma
  assert.equal(lerOgg(Buffer.from(W.oggOpus({ pacotes: pacotes.slice(0, 60), preSkip: 104, amostras48: 10 }))).paginas.at(-1).granulo, 50 * 960);
  assert.equal(lerOgg(Buffer.from(W.oggOpus({ pacotes: pacotes.slice(0, 3) }))).paginas.at(-1).granulo, 3 * 960);
  assert.throws(() => W.oggOpus({ pacotes: [] }), /sem som/);
  assert.throws(() => W.oggOpus({ pacotes: [new Uint8Array(255 * 256)] }), /grande demais/);

  // o WAV: o cabeçalho de 44 bytes, 16 bits com o limite de -1 a 1, o NaN vira silêncio
  const wav = Buffer.from(W.wavPcm16(Float32Array.from([0, 0.5, -0.5, 1, -1, 2, -2, NaN]), 16000));
  assert.deepEqual([wav.toString('latin1', 0, 4), wav.readUInt32LE(4), wav.toString('latin1', 8, 16), wav.readUInt32LE(16), wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt32LE(28), wav.readUInt16LE(32), wav.readUInt16LE(34), wav.toString('latin1', 36, 40), wav.readUInt32LE(40)],
    ['RIFF', 36 + 16, 'WAVEfmt ', 16, 1, 1, 16000, 32000, 2, 16, 'data', 16]);
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => wav.readInt16LE(44 + i * 2)), [0, 16384, -16384, 32767, -32768, 32767, -32768, 0]);
  assert.equal(W.wavPcm16(null).length, 44);
});

test('o OGG Opus da versão web (v0.102.0) é lido pelo ffmpeg como o original: o mesmo CRC das páginas dele, os mesmos pacotes e o mesmo som, cortado no mesmo lugar', { skip: !FFMPEG && !EXIGIR_MIDIA && 'sem ffmpeg' }, () => {
  assert.ok(FFMPEG, 'ffmpeg não encontrado (GEMINI_CODE_EXIGIR_MIDIA=1)');
  const { execFileSync } = require('child_process');
  const dir = fs.mkdtempSync(path.join(HOME, 'ogg-'));
  const ff = (...a) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  const original = path.join(dir, 'original.ogg');
  ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.3:sample_rate=48000', '-ac', '1', '-c:a', 'opus', '-strict', '-2', '-b:a', '32k', original);
  const bytes = fs.readFileSync(original);
  const lido = lerOgg(bytes);
  // o nosso CRC é o mesmo que o ffmpeg grava (o de cada página dele)
  assert.ok(lido.paginas.every((p) => p.crc === p.crcCalculado), 'o CRC do ffmpeg confere com o nosso');
  const preSkip = W.preSkipDoCabecalho(lido.pacotes[0]);
  assert.ok(preSkip > 0, `pre-skip ${preSkip}`);
  const fim = lido.paginas.at(-1).granulo;
  const nosso = path.join(dir, 'nosso.ogg');
  fs.writeFileSync(nosso, W.oggOpus({ pacotes: lido.pacotes.slice(2).map((p) => new Uint8Array(p)), preSkip, taxaDeEntrada: 48000, amostras48: fim - preSkip, serie: 7 }));
  const som = (arq) => ff('-i', arq, '-f', 's16le', '-ac', '1', '-ar', '48000', '-');
  const a = som(original);
  const b = som(nosso);
  assert.ok(a.length > 0);
  assert.equal(b.length, a.length, 'o mesmo comprimento (o fim cortado no mesmo lugar)');
  assert.ok(a.equals(b), 'o mesmo som');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('os vídeos do chat (v0.102.0): o nome, a referência conferida, o rótulo (os quadros com o tempo e o som), os mais novos no pedido e os quadros só na fala da pessoa', () => {
  // o nome: limpo como o da foto, com a extensão do formato do arquivo
  assert.equal(W.nomeDoVideo('Férias 2026.MOV', 'video/quicktime'), 'Férias 2026.mov');
  assert.equal(W.nomeDoVideo('../../segredo\u202emp4.exe', 'video/webm'), 'segredo mp4.webm');
  assert.equal(W.nomeDoVideo('', 'video/webm'), 'video.webm');
  assert.equal(W.nomeDoVideo('x', '__proto__'), 'x.mp4');
  assert.equal(W.nomeDoVideo({ toString() { return 'x'; } }, 'video/mp4'), 'video.mp4');
  // o tempo de um quadro: com o décimo no primeiro minuto, m:ss depois
  for (const [t, txt] of [[0.5, '0,5 s'], [12, '12,0 s'], [65, '1:05'], [-1, '0,0 s'], [NaN, '0,0 s'], ['3', '0,0 s'], [{ valueOf: 1 }, '0,0 s']]) {
    assert.equal(W.tempoDoQuadro(t), txt, String(t));
  }
  // a referência guardada: só os campos conhecidos, conferidos; sem som, o motivo (um conhecido, ou "mudo")
  const vid = (n) => `video_${String(n).padStart(16, '0')}`;
  assert.deepEqual(W.videoDaParte({ video: {
    id: vid(1), nome: 'v.webm', tamanho: 5000, original: 900000, tipo: 'video/webm', segundos: 12.04, largura: 1280, altura: 720, quadros: 12,
    som: { tipo: 'audio/ogg', tamanho: 3000, segundos: 12, extra: 1 }, semSom: 'mudo', extra: 1,
  } }), { id: vid(1), nome: 'v.webm', tamanho: 5000, original: 900000, tipo: 'video/webm', segundos: 12, largura: 1280, altura: 720, quadros: 12, som: { tipo: 'audio/ogg', tamanho: 3000, segundos: 12 }, semSom: '' });
  assert.deepEqual(W.videoDaParte({ video: {
    id: vid(2), nome: { toString: 1 }, tamanho: -1, original: 1.5, tipo: '__proto__', segundos: 9e9, largura: '1280', altura: 1e9, quadros: 99,
    som: { tipo: 'audio/mpeg', tamanho: 1, segundos: 1 }, semSom: '__proto__',
  } }), { id: vid(2), nome: 'video.mp4', tamanho: 0, original: 0, tipo: 'video/mp4', segundos: W.MAX_SEGUNDOS_VIDEO, largura: 0, altura: 100000, quadros: W.MAX_QUADROS, som: null, semSom: 'mudo' });
  assert.equal(W.videoDaParte({ video: { id: vid(3), semSom: 'silencio' } }).semSom, 'silencio');
  assert.equal(W.videoDaParte({ video: { id: vid(3), semSom: 'constructor' } }).semSom, 'mudo');
  for (const ruim of [{ video: { id: 'video_0123456789abcdeg' } }, { video: { id: 'audio_0123456789abcdef' } }, { video: vid(1) }, { foto: { id: vid(1) } }, null, 'video']) {
    assert.equal(W.videoDaParte(ruim), null, JSON.stringify(ruim));
  }

  // o rótulo: o nome, a duração, quantos quadros (de quanto em quanto tempo) e o som, ou por que o som não foi
  assert.equal(W.rotuloDoVideo({ nome: 'v.webm', segundos: 12, som: { segundos: 12 }, semSom: '' }, { quadros: 12, som: true }),
    '[vídeo que a pessoa mandou: "v.webm", 0:12 (vão 12 quadros, um a cada 1,0 s, cada um com o tempo dele; e o som). Você não vê o vídeo inteiro: só estes quadros e o som]');
  assert.equal(W.rotuloDoVideo({ nome: 'x.mp4', segundos: 0.4, som: null, semSom: 'mudo' }, { quadros: 1, som: false }),
    '[vídeo que a pessoa mandou: "x.mp4", 0:01 (vai 1 quadro, com o tempo dele; sem som: o vídeo não tem som, ou o navegador não conseguiu abrir o som dele). Você não vê o vídeo inteiro: só este quadro]');
  assert.equal(W.rotuloDoVideo({ nome: 'aula.mp4', segundos: 754, som: { segundos: 600 }, semSom: '' }, { quadros: 32, som: true }),
    '[vídeo que a pessoa mandou: "aula.mp4", 12:34 (vão 32 quadros, um a cada 24 s, cada um com o tempo dele; e o som dos primeiros 10:00). Você não vê o vídeo inteiro: só estes quadros e o som]');
  assert.match(W.rotuloDoVideo({ nome: 'filme.mp4', segundos: 7200, som: null, semSom: 'longo' }, { quadros: 32, som: false }), /um a cada 3 min 45 s, .+; sem som: o som vai só nos vídeos de até 15 minutos\)\. .+só estes quadros\]$/);
  for (const motivo of ['mudo', 'silencio', 'grande', 'longo']) {
    assert.ok(W.rotuloDoVideo({ nome: 'x.mp4', segundos: 5, som: null, semSom: motivo }, { quadros: 5, som: false }).includes(W.SEM_SOM[motivo]), motivo);
  }
  assert.match(W.rotuloDoVideo({ nome: 'x.mp4', segundos: 65, som: null, semSom: 'grande' }, null), /^\[vídeo que a pessoa mandou: "x\.mp4", 1:05 \(os quadros e o som não foram junto desta vez: .+peça para a pessoa mandar de novo\)\]$/);

  // os mais novos primeiro, até o teto de vídeos e de bytes; o mesmo uma vez; o do modelo não conta
  const refV = (n, tamanho = 1000, som = { tipo: 'audio/ogg', tamanho: 400, segundos: 10 }) => ({ video: { id: vid(n), nome: `v${n}.webm`, tamanho, original: 9e6, tipo: 'video/webm', segundos: 10, largura: 640, altura: 360, quadros: 10, som, semSom: som ? '' : 'mudo' } });
  const historico = [
    { role: 'user', parts: [refV(1), refV(2), { text: 'os dois primeiros' }] },
    { role: 'model', parts: [refV(9), { text: 'vi' }] },
    { role: 'user', parts: [refV(3, 20_000_000, { tipo: 'audio/ogg', tamanho: 2_400_000, segundos: 600 }), { text: 'um grande' }] },
    { role: 'user', parts: [refV(4), refV(4), { text: 'o último' }] },
  ];
  const ids = (l) => l.map((x) => x.id.slice(-2));
  assert.deepEqual(ids(W.videosParaMandar(historico)), ['04', '03', '01']);
  assert.deepEqual(ids(W.videosParaMandar(historico, { max: 2 })), ['04', '03']);
  assert.deepEqual(ids(W.videosParaMandar(historico, { max: 9, maxBytes: 10_000_000 })), ['04', '01', '02']);
  assert.deepEqual(ids(W.videosParaMandar([{ role: 'user', parts: [refV(5, W.MAX_PACOTE + 1)] }])), []);
  assert.deepEqual(W.videosParaMandar('nada'), []);
  // em WAV (o Google recusou o Opus), o som de cada um conta pelo tamanho que terá em WAV
  const emWav = W.videosParaMandar(historico, { emWav: true, max: 9 });
  assert.deepEqual(emWav.map((x) => x.tamanho), [1000 - 400 + W.tamanhoEmWav(10), 1000 - 400 + W.tamanhoEmWav(10), 1000 - 400 + W.tamanhoEmWav(10)]);
  assert.deepEqual(ids(emWav), ['04', '01', '02'], 'o de 10 minutos em WAV (37 MB) não cabe mais');
  assert.deepEqual(W.videosParaMandar([{ role: 'user', parts: [refV(6, 777, null)] }], { emWav: true }).map((x) => x.tamanho), [777], 'sem som, conta pelo dele');

  // o pedido: o rótulo, cada quadro com o tempo dele, e o som; o que não confere vai só pelo rótulo; a referência nunca vai
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
  const ogg = Buffer.from('som de mentira').toString('base64');
  const videos = new Map([
    [vid(4), { quadros: [{ t: 0.5, mimeType: 'image/jpeg', data: jpeg }, { t: 75, mimeType: 'image/jpeg', data: jpeg }], som: { mimeType: 'audio/ogg', data: ogg } }],
    [vid(1), { quadros: [{ t: 1, mimeType: 'image/png', data: jpeg }], som: null }],
    [vid(2), { quadros: [{ t: 1, mimeType: 'image/jpeg', data: jpeg }], som: { mimeType: 'audio/mpeg', data: ogg } }],
    [vid(3), { quadros: [{ t: 2, mimeType: 'image/jpeg', data: jpeg }], som: null }],
  ]);
  const corpo = W.montarPedido({ historico, videos });
  const rotulo4 = W.rotuloDoVideo(W.videoDaParte(refV(4)), { quadros: 2, som: true });
  const partes4 = [
    { text: rotulo4 },
    { text: '[quadro em 0,5 s]' }, { inlineData: { mimeType: 'image/jpeg', data: jpeg } },
    { text: '[quadro em 1:15]' }, { inlineData: { mimeType: 'image/jpeg', data: jpeg } },
    { text: '[o som do vídeo "v4.webm"]' }, { inlineData: { mimeType: 'audio/ogg', data: ogg } },
  ];
  assert.deepEqual(corpo.contents[3].parts, [...partes4, ...partes4, { text: 'o último' }]);
  assert.deepEqual(corpo.contents[2].parts.slice(1, 3), [{ text: '[quadro em 2,0 s]' }, { inlineData: { mimeType: 'image/jpeg', data: jpeg } }]);
  assert.match(corpo.contents[2].parts[0].text, /^\[vídeo que a pessoa mandou: "v3\.webm", 0:10 \(vai 1 quadro, com o tempo dele; sem som/, 'sem o som no pacote, o rótulo diz');
  assert.match(corpo.contents[0].parts[0].text, /^\[vídeo que a pessoa mandou: "v1\.webm", 0:10 \(os quadros e o som não foram junto/, 'um quadro que não é JPEG não vai');
  assert.match(corpo.contents[0].parts[1].text, /^\[vídeo que a pessoa mandou: "v2\.webm", 0:10 \(os quadros e o som não foram junto/, 'um som em MP3 não vai');
  assert.deepEqual(corpo.contents[1], { role: 'model', parts: [{ text: 'vi' }] }, 'o "vídeo" do modelo não vai');
  assert.ok(!JSON.stringify(corpo).includes('"video"'), 'a referência guardada nunca vai ao Google');
  assert.ok(W.montarPedido({ historico }).contents.every((m) => m.parts.every((p) => !p.inlineData)), 'sem `videos`, só os nomes');
  const demais = new Map([[vid(4), { quadros: Array.from({ length: W.MAX_QUADROS + 1 }, () => ({ t: 1, mimeType: 'image/jpeg', data: jpeg })), som: null }]]);
  assert.ok(W.montarPedido({ historico, videos: demais }).contents[3].parts.every((p) => !p.inlineData), 'mais de 32 quadros: nenhum vai');
  assert.doesNotThrow(() => W.montarPedido({ historico, videos: { get: 1 } }));
  assert.doesNotThrow(() => W.montarPedido({ historico, videos: new Map([[vid(4), { quadros: 'x', som: 7 }]]) }));
});

test('o pacote do vídeo (v0.102.0): os quadros e o som juntos, lidos de volta iguais; mexido, cortado ou estranho não abre (e nunca derruba)', () => {
  const jpeg = (n, tamanho = 50) => { const b = new Uint8Array(tamanho); b.set([0xff, 0xd8, 0xff, 0xe0].slice(0, tamanho)); if (tamanho > 4) b[tamanho - 1] = n; return b; };
  const som = W.wavPcm16(new Float32Array(1600).map((_, i) => Math.sin(i / 3) * 0.5), 16000);
  const quadros = [{ t: 0.5, bytes: jpeg(1) }, { t: 1.5, bytes: jpeg(2, 80) }, { t: 2.555, bytes: jpeg(3, 3) }];
  const pacote = W.pacoteDoVideo({ quadros, som: { tipo: 'audio/wav', bytes: som } });
  assert.equal(String.fromCharCode(...pacote.subarray(0, 4)), 'GCV1');
  const lido = W.lerPacoteDoVideo(pacote);
  assert.deepEqual(lido.quadros.map((q) => q.t), [0.5, 1.5, 2.56], 'o tempo com dois decimais');
  assert.deepEqual(lido.quadros.map((q) => Buffer.from(q.bytes)), quadros.map((q) => Buffer.from(q.bytes)));
  assert.equal(lido.som.tipo, 'audio/wav');
  assert.deepEqual(Buffer.from(lido.som.bytes), Buffer.from(som));
  const semSom = W.lerPacoteDoVideo(W.pacoteDoVideo({ quadros: [{ t: 0, bytes: jpeg(9) }] }));
  assert.equal(semSom.som, null);
  assert.equal(semSom.quadros.length, 1);
  // o Ogg de verdade (o da versão web) também
  const pacotesOpus = Array.from({ length: 5 }, () => Uint8Array.from([0x08, 1, 2, 3]));
  const oggDeVerdade = W.oggOpus({ pacotes: pacotesOpus, preSkip: 104, amostras48: 5 * 480, serie: 7 });
  assert.equal(W.lerPacoteDoVideo(W.pacoteDoVideo({ quadros, som: { tipo: 'audio/ogg', bytes: oggDeVerdade } })).som.tipo, 'audio/ogg');

  // o que não vira pacote: sem quadros, demais, um quadro que não é JPEG ou grande demais, o som de outro formato
  for (const [ruim, por] of [
    [{ quadros: [] }, 'sem quadros'],
    [{ quadros: Array.from({ length: W.MAX_QUADROS + 1 }, () => ({ t: 0, bytes: jpeg(1) })) }, '33 quadros'],
    [{ quadros: [{ t: 0, bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) }] }, 'PNG'],
    [{ quadros: [{ t: 0, bytes: jpeg(1, W.MAX_QUADRO + 1) }] }, 'quadro grande'],
    [{ quadros: [{ t: 0, bytes: [0xff, 0xd8, 0xff] }] }, 'não é Uint8Array'],
    [{ quadros: [{ t: 0, bytes: jpeg(1) }], som: { tipo: 'audio/mpeg', bytes: som } }, 'MP3'],
    [{ quadros: [{ t: 0, bytes: jpeg(1) }], som: { tipo: 'audio/wav', bytes: new Uint8Array(0) } }, 'som vazio'],
    [undefined, 'nada'],
  ]) assert.throws(() => W.pacoteDoVideo(ruim), Error, por);

  // o que não abre: outra marca, o cabeçalho maior que o pacote, um JSON estranho, bytes a mais ou a menos, o som que não
  // é o do cabeçalho, um quadro que não é JPEG
  const comCabecalho = (cab, ...partes) => {
    const c = Buffer.from(JSON.stringify(cab));
    const h = Buffer.alloc(4);
    h.writeUInt32LE(c.length);
    return new Uint8Array(Buffer.concat([Buffer.from('GCV1'), h, c, ...partes.map((p) => Buffer.from(p))]));
  };
  const um = jpeg(5);
  assert.ok(W.lerPacoteDoVideo(comCabecalho({ quadros: [{ t: 1, n: um.length }], som: null }, um)), 'o feito à mão, certo, abre');
  for (const [ruim, por] of [
    [Uint8Array.from([...Buffer.from('GCV2'), ...pacote.subarray(4)]), 'outra marca'],
    [pacote.subarray(0, pacote.length - 1), 'cortado'],
    [Uint8Array.from([...pacote, 0]), 'um byte a mais'],
    [comCabecalho({ quadros: [{ t: 1, n: um.length }], som: { tipo: 'audio/ogg', n: som.length } }, um, som), 'o som diz OGG e é WAV'],
    [comCabecalho({ quadros: [{ t: 1, n: 3 }] }, Uint8Array.from([0x89, 0x50, 0x4e])), 'quadro PNG'],
    [comCabecalho({ quadros: [{ t: -1, n: um.length }] }, um), 'tempo negativo'],
    [comCabecalho({ quadros: [{ t: 1, n: -um.length }] }, um), 'tamanho negativo'],
    [comCabecalho({ quadros: [{ t: 1, n: 1.5 }] }, um), 'tamanho quebrado'],
    [comCabecalho({ quadros: [] }), 'sem quadros'],
    [comCabecalho({ quadros: Array.from({ length: 33 }, () => ({ t: 0, n: um.length })) }, ...Array.from({ length: 33 }, () => um)), '33 quadros'],
    [comCabecalho([1, 2]), 'lista'],
    [comCabecalho({ quadros: { 0: { t: 1, n: um.length }, length: 1 } }, um), 'parece lista'],
    [comCabecalho({ quadros: [{ t: 1, n: um.length }], som: 'audio/wav' }, um), 'som em texto'],
    [new Uint8Array([71, 67, 86, 49, 255, 255, 255, 255]), 'cabeçalho de 4 GB'],
    [Uint8Array.from([...Buffer.from('GCV1'), 3, 0, 0, 0, 0xff, 0xfe, 0xfd]), 'cabeçalho que não é UTF-8'],
    [new Uint8Array(4), 'curto'],
    ['GCV1', 'texto'],
    [Array.from(pacote), 'lista de números'],
  ]) assert.equal(W.lerPacoteDoVideo(ruim), null, por);

  // milhares de pacotes mexidos (um byte trocado, cortados, emendados): sempre null ou um pacote conferido, nunca um erro
  let semente = 12345;
  const aleatorio = (n) => { semente = (semente * 1103515245 + 12345) & 0x7fffffff; return semente % n; };
  for (let i = 0; i < 4000; i++) {
    const b = Uint8Array.from(pacote);
    const voltas = 1 + aleatorio(4);
    for (let k = 0; k < voltas; k++) b[aleatorio(b.length)] = aleatorio(256);
    const x = i % 3 === 0 ? b.subarray(0, aleatorio(b.length)) : i % 3 === 1 ? b : Uint8Array.from([...b, ...b.subarray(0, aleatorio(64))]);
    let r;
    assert.doesNotThrow(() => { r = W.lerPacoteDoVideo(x); });
    if (r) {
      assert.ok(r.quadros.length >= 1 && r.quadros.length <= W.MAX_QUADROS);
      for (const q of r.quadros) assert.ok(q.bytes[0] === 0xff && q.bytes[1] === 0xd8 && q.bytes[2] === 0xff);
      if (r.som) assert.equal(W.formatoDoArquivo(r.som.bytes).tipo, r.som.tipo);
    }
  }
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
  assert.deepEqual(W.partesDoEvento({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: 'Olá' }, { inlineData: {} }, { text: '!' }] }, finishReason: 'STOP' }] }), { texto: 'Olá!', chamadas: [], fim: 'STOP', bloqueio: '', uso: null });
  assert.deepEqual(W.partesDoEvento({ promptFeedback: { blockReason: 'SAFETY' } }), { texto: '', chamadas: [], fim: '', bloqueio: 'SAFETY', uso: null });
  assert.deepEqual(W.partesDoEvento(null), { texto: '', chamadas: [], fim: '', bloqueio: '', uso: null });
  // v0.107.0: os tokens do evento (o último traz o total)
  assert.deepEqual(W.partesDoEvento({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 9 } }).uso, { promptTokenCount: 9 });
  assert.ok(W.FIM_BLOQUEADO.has('SAFETY') && !W.FIM_BLOQUEADO.has('STOP') && !W.FIM_BLOQUEADO.has('MAX_TOKENS'));
});

test('os erros: o passageiro repete (com a espera pedida, até 60 s); "limit: 0", a cota do dia, a chave ruim e o modelo sumido não; a mensagem sai limpa', () => {
  const ESC = String.fromCodePoint(27);
  const RLO = String.fromCodePoint(0x202e);
  // v0.83.0: o motivo vem do núcleo comum (tests/geminiErros.test.js); aqui, o que a versão web faz com ele
  assert.deepEqual(W.classificarErro({ status: 503, corpo: { error: { message: 'overloaded' } } }), { repetir: true, esperaMs: 0, tipo: 'ocupado', mensagem: 'o Gemini está ocupado agora (é do Google, não da sua chave)', status: 503 });
  // v0.102.0: o HTTP vai junto (um 400 num pedido com som em Opus vai de novo em WAV)
  assert.equal(W.classificarErro({ status: 400, corpo: { error: { code: 400, message: 'Request contains an invalid argument.', status: 'INVALID_ARGUMENT' } } }).status, 400);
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
  // v0.105.0: o chat também fala com as outras IAs (só os endereços oficiais da tabela de src/ias.js, cada uma com a chave dela)
  assert.equal(raiz.cab['content-security-policy'], wc.CSP_APP_CHAT);
  const oficiais = [...new Set(Object.values(require('../src/ias').IAS).map((ia) => new URL(ia.base).origin))];
  assert.equal(wc.HOSTS_IAS, oficiais.join(' '));
  assert.ok(oficiais.every((o) => /^https:\/\/[a-z0-9.-]+$/.test(o)), 'só origens https fixas, sem curinga');
  // v0.105.0: e a ponte do aparelho, só no 127.0.0.1 (nenhum outro endereço local, nada de http na internet)
  // v0.114.0: e as fontes da busca na internet, uma por uma, menos as que não deixam um site perguntar (src/pesquisa.js SEM_SITE)
  const P = require('../src/pesquisa');
  const conecta = (csp) => /connect-src ([^;]+)/.exec(csp)[1].split(' ');
  const daBusca = [...new Set(Object.values(P.ENDERECOS))].filter((e) => !P.SEM_SITE.includes(e));
  assert.ok(daBusca.length >= 18 && daBusca.every((o) => /^https:\/\/[a-z0-9.-]+$/.test(o)), 'só origens https fixas, sem curinga');
  assert.deepEqual(conecta(raiz.cab['content-security-policy']).sort(), ['https://generativelanguage.googleapis.com', ...oficiais, ...daBusca, 'http://127.0.0.1:*'].sort(), 'só o Google, as IAs oficiais, a Wikipédia (o estudo de aprender sozinha), as fontes da busca e a ponte do aparelho');
  for (const e of P.SEM_SITE) assert.ok(!raiz.cab['content-security-policy'].includes(e), e);
  // a página Aliados fala com quem responde no chat, e não com as fontes
  assert.deepEqual(conecta((await pedir(porta, '/aliados')).cab['content-security-policy']).sort(), ['https://generativelanguage.googleapis.com', ...oficiais].sort());
  assert.equal((await pedir(porta, '/aprendizado')).cab['content-security-policy'], `${wc.CSP_APRENDIZADO}; frame-ancestors 'none'`);
  assert.match(wc.CSP_APRENDIZADO, new RegExp(`connect-src https://generativelanguage\\.googleapis\\.com ${oficiais.join(' ').replace(/\./g, '\\.')} https://pt\\.wikipedia\\.org https://en\\.wikipedia\\.org;`), '"O que eu aprendi": quem responde no chat e a Wikipédia, mais nada');
  assert.equal((raiz.cab['content-security-policy'].match(/http:\/\//g) || []).length, 1, 'http só para o 127.0.0.1');
  assert.match(wc.CSP_PAGINA, /connect-src https:\/\/generativelanguage\.googleapis\.com;/, 'as outras páginas: só o Google');
  assert.match(raiz.cab['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(raiz.cab['x-frame-options'], 'DENY');
  assert.equal(raiz.cab['cross-origin-opener-policy'], 'same-origin');
  assert.equal(raiz.cab['permissions-policy'], wc.PERMISSOES_CHAT);
  assert.match(wc.PERMISSOES_CHAT, /^camera=\(self\), microphone=\(self\), geolocation=\(\)/, 'v0.116.0: a câmera do clipe do chat');
  assert.match(wc.PERMISSOES, /microphone=\(self\)/, 'o ditado e a gravação do estúdio');
  assert.match(wc.PERMISSOES, /camera=\(\)/);
  assert.equal((await pedir(porta, '/voz')).cab['permissions-policy'], wc.PERMISSOES, 'só o chat, a voz ao vivo e o avatar pedem a câmera');
  assert.equal(raiz.cab['x-content-type-options'], 'nosniff');
  assert.equal(raiz.cab['referrer-policy'], 'no-referrer');
  assert.ok(raiz.corpo.includes(`<meta http-equiv="Content-Security-Policy" content="${wc.CSP_CHAT}">`));
  assert.ok(raiz.corpo.includes('<title>Gemini Code — chat</title>'), 'o endereço principal abre a conversa');
  // cada página pelo endereço sem ".html" (como a Vercel com cleanUrls) e pelo nome do arquivo; o app da chave em /web
  const paginas = [['/chat', 'chat'], ['/estudo', 'Modo de estudo'], ['/estudo.html', 'Modo de estudo'], ['/xadrez', 'Xadrez'],
    ['/musica', 'Estúdio de música'], ['/treino', 'Modo treino'], ['/design', 'Design'], ['/bichinho', 'Bichinho'], ['/bichinho.html', 'Bichinho'], ['/voz', 'modo voz'], ['/voz.html', 'modo voz'],
    ['/biblia', 'Bíblia'], ['/biblia.html', 'Bíblia'], ['/web', 'Gemini Code Web — criar site, chave e ajustes'], ['/index.html', 'chat']];
  for (const [endereco, titulo] of paginas) {
    const r = await pedir(porta, endereco);
    assert.equal(r.status, 200, endereco);
    assert.equal(r.cab['content-type'], 'text/html; charset=utf-8', endereco);
    assert.equal(r.cab['content-security-policy'], ['/chat', '/voz', '/voz.html', '/index.html'].includes(endereco) ? wc.CSP_APP_CHAT : wc.CSP_APP, endereco);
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
  assert.ok(sw.corpo.includes(`const VERSAO = "${require('../package.json').version}-`));
  assert.match(sw.corpo, /const ARQUIVOS = \{"\/":"[0-9a-f]{32}","\/chat":"[0-9a-f]{32}","\/estudo":/);
  assert.equal((await pedir(porta, '/icone-192.png')).cab['content-type'], 'image/png');
  assert.equal((await pedir(porta, '/manifest.webmanifest')).cab['content-type'], 'application/manifest+json');
  for (const ruim of ['/../../etc/passwd', '/%2e%2e/package.json', '/.env', '/src/webCommands.js', '/nada', '/servidor', '/api/historico', '/chat.css.html', '/chat/']) {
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
  assert.ok(!feitos.some((n) => /servidor|\.test\.js$/.test(n)), 'nada do que é só do celular');
  // v0.105.0: o Meu dia, as automações, os plugins e as chaves também rodam no navegador
  for (const nome of ['dia.html', 'automacoes.html', 'plugins.html', 'chaves.html', 'web-servicos.js', 'servicos-web.js', 'icone-dia-192.png']) assert.ok(feitos.includes(nome), nome);
  assert.ok(fs.readFileSync(path.join(pasta, 'index.html'), 'utf8').includes(`content="${wc.CSP_CHAT}"`));
  const leiaMe = fs.readFileSync(path.join(pasta, 'LEIA-ME.txt'), 'utf8');
  assert.match(leiaMe, /Netlify Drop/);
  assert.match(leiaMe, /Vercel/);
  assert.match(leiaMe, /Quem publica este site não vê a\s+chave de ninguém/);
  assert.match(leiaMe, /Criptografado:/);
  assert.match(leiaMe, /raiz do domínio/);
  assert.match(leiaMe, /Sozinha, a IA não mexe em arquivos nem no aparelho/);
  // v0.105.0: o aparelho só pela ponte, e cada pedido com o "s" no terminal de lá
  assert.match(leiaMe.replace(/\s+/g, ' '), /página Aparelho.*"gemini-code ponte --origem ESTE-SITE"\): cada pedido só roda depois do seu "s" no terminal de lá/);
  // v0.96.0: o chat da versão web cria imagens (pergunta antes, com o modelo, o tamanho e o preço)
  assert.match(leiaMe, /cria imagens com o\s+Nano Banana 3/);
  assert.match(leiaMe, /pergunta com o modelo, o tamanho e o\s+preço/);
  // v0.101.0: a Bíblia na versão web (a pessoa baixa e escolhe o arquivo; o texto fica cifrado)
  assert.match(leiaMe, /não baixa a Bíblia de outro site/);
  assert.match(leiaMe, /Bíblia Livre \(CC BY 4\.0, ebible\.org\)/);
  assert.ok(!/mandar fotos\)[^\n]*\n?[^\n]*Bíblia|a Bíblia, os aliados/.test(leiaMe), 'a Bíblia não está mais na lista do que é só do celular');
  // v0.101.0: as fotos no chat (a IA vê; o EXIF fica para trás) e mudar a foto com IA. v0.102.0: os áudios e os vídeos
  assert.ok(!/mandar (fotos|vídeo|áudio)/.test(leiaMe), 'mandar fotos, áudios e vídeos não é mais só do celular');
  assert.match(leiaMe, /vê as fotos, ouve os áudios e vê os vídeos que\s+você manda pelo clipe/);
  assert.match(leiaMe, /do vídeo vão os quadros e o som, nunca o arquivo/);
  assert.match(leiaMe, /EXIF ficam para\s+trás/);
  assert.match(leiaMe, /também a partir da sua foto/);
  assert.match(leiaMe, /lê documentos\s+\(v0\.116\.0: PDF, Word, Excel, PowerPoint, livro, texto\)/);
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
    const doChat = ['/', '/index.html', '/chat', '/chat.html', '/voz', '/voz.html'].includes(rota); // v0.105.0: com as outras IAs
    assert.ok(bloco(rota).includes(`Content-Security-Policy: ${doChat ? wc.CSP_APP_CHAT : wc.CSP_APP}`), rota);
    assert.match(bloco(rota), /X-Frame-Options: DENY/, rota);
    assert.ok(bloco(rota).includes(`Permissions-Policy: ${doChat && !rota.startsWith('/voz') ? wc.PERMISSOES_CHAT : wc.PERMISSOES}`), rota);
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
  assert.deepEqual(manifesto.shortcuts.map((a) => a.url), ['/chat?painel=conversas', '/chat?modo=medicina', '/chat?modo=cyber', '/estudo', '/xadrez', '/treino', '/musica', '/design', '/voz', '/bichinho', '/biblia', '/web#site']);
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
// v0.107.0: todo script da página vai com "defer" (pedidos todos de uma vez, rodam na mesma ordem)
const scriptsDe = (html) => [...html.matchAll(/<script defer src="\/([^"]+)"><\/script>/g)].map((m) => m[1]);

test('as páginas do celular no modo web: a CSP na meta antes de tudo, o motor uma vez antes do comum.js, só arquivos que existem', () => {
  assert.deepEqual(Object.keys(wc.PAGINAS_DO_SITE).sort(), ['aliados.html', 'aovivo.html', 'aparelho.html', 'aprendizado.html', 'arquivos.html', 'automacoes.html', 'biblia.html', 'bichinho.html', 'central.html', 'chat.html', 'chaves.html', 'design.html', 'dia.html', 'editor.html', 'estudo.html', 'funcoes.html', 'index.html', 'minha-voz.html', 'musica.html', 'oficina.html', 'plugins.html', 'treino.html', 'voz.html', 'vtuber.html', 'xadrez.html']);
  // v0.101.0: o que cada página carrega antes do comum.js além do motor (o carregador dos módulos do celular e o
  // pacote daquela página), e nenhuma outra página
  const servicos = ['modulos-web.js', 'servicos-web.js'];
  const aprender = ['aprender-nucleo.js', 'web-aprender.js']; // v0.107.0: aprender sozinha (o núcleo e o lado do navegador)
  // v0.108.0: o modelo 3D sem tag (vem quando a IA chama o model3d)
  // v0.110.0: as ferramentas grandes (web-extras.js) e os aliados (o código do celular deles também vem sem tag, só quando usa)
  // v0.114.0: e a busca na internet (web-pesquisa.js; o código dela também vem sem tag, só quando alguém procura)
  // v0.116.0: e os documentos (web-documentos.js; quem abre o arquivo, documentos-trabalho.js, roda fora da página)
  const ias = ['modulos-web.js', 'node-web.js', 'ias-web.js', 'ferramentas-web.js', 'web-extras.js', ...aprender, 'web-pesquisa.js', 'web-aliados.js', 'web-documentos.js'];
  assert.deepEqual(JSON.parse(JSON.stringify(wc.DO_MOTOR_POR_PAGINA)), {
    'treino.html': ['modulos-web.js', 'treino-web.js'], 'biblia.html': ['modulos-web.js', 'biblia-web.js'],
    'dia.html': servicos, 'automacoes.html': servicos, 'plugins.html': servicos, 'chaves.html': ['modulos-web.js', 'servicos-web.js', 'ias-web.js'],
    // v0.106.0: e as ferramentas que rodam no site (compras, desafios, a saúde no modo medicina, o modelo 3D com o pouco
    // do Node do node-web.js, logo depois do carregador); a página Arquivos com a reversa e os segredos
    'index.html': ias, 'chat.html': ias, 'voz.html': ias, 'arquivos.html': ['modulos-web.js', 'node-web.js', 'arquivos-web.js'],
    // v0.107.0: "O que eu aprendi" estuda com quem responde no chat; o widget do app para Android também responde com ela
    'aprendizado.html': ['modulos-web.js', 'ias-web.js', ...aprender],
    'widget.html': ['modulos-web.js', 'ias-web.js', ...aprender, 'web-pesquisa.js'],
    // v0.110.0: os aliados, a Oficina (sem o motor da IA) e Minha voz
    'aliados.html': ['modulos-web.js', 'node-web.js', 'ias-web.js', 'aliados-web.js', 'web-aliados.js', 'web-documentos.js'],
    'oficina.html': ['modulos-web.js', 'node-web.js', 'oficina-web.js'],
    'minha-voz.html': ['modulos-web.js', 'node-web.js', 'voz-web.js', 'web-voz.js'],
  });
  assert.ok(Object.isFrozen(wc.DO_MOTOR_POR_PAGINA));
  assert.equal(ARQUIVOS_WEB['index.html'], ARQUIVOS_WEB['chat.html'], 'o endereço principal é o chat');
  for (const nome of Object.keys(wc.PAGINAS_DO_SITE)) {
    const html = ARQUIVOS_WEB[nome];
    // v0.104.0: o modo VTuber com a dele (WebAssembly e os arquivos do próprio site)
    // v0.105.0: o Meu dia, as chaves e as automações com a delas (o Google e a previsão do tempo)
    const csp = nome === 'vtuber.html' ? wc.CSP_VTUBER : nome === 'aovivo.html' ? wc.CSP_AOVIVO : nome === 'chaves.html' ? wc.CSP_CHAVES : nome === 'aparelho.html' ? wc.CSP_APARELHO : nome === 'aprendizado.html' ? wc.CSP_APRENDIZADO
      : nome === 'aliados.html' ? wc.CSP_ALIADOS : nome === 'oficina.html' ? wc.CSP_OFICINA : nome === 'minha-voz.html' ? wc.CSP_VOZ_CLONADA : nome === 'central.html' ? wc.CSP_CENTRAL
      : ['dia.html', 'automacoes.html'].includes(nome) ? wc.CSP_SERVICOS : ['index.html', 'chat.html', 'voz.html'].includes(nome) ? wc.CSP_CHAT : wc.CSP_PAGINA;
    const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
    assert.equal(html.split(meta).length - 1, 1, nome);
    assert.ok(html.indexOf(meta) < html.search(/<(script|link)\b/), `${nome}: a CSP vale antes do primeiro arquivo`);
    assert.ok(!/frame-ancestors/.test(meta), 'a meta não aceita frame-ancestors (vai no cabeçalho)');
    // v0.112.0: o primeiro script de toda página é o web-inicio.js: o tema que a pessoa escolheu, se é a primeira visita e, se um
    // arquivo não chegar, abrir de novo. Ele roda antes do primeiro desenho e nenhum outro segura a página; v0.115.0: vem depois
    // das folhas de estilo, para o navegador já ter pedido todas quando ele parar a leitura
    assert.match(html, /<link rel="stylesheet" href="\/web-paginas\.css">\n<script id="gc-inicio" src="\/web-inicio\.js"><\/script>\n<\/head>/, nome);
    assert.equal(html.split('/web-inicio.js').length + html.split('/tema.js').length, 3, `${nome}: uma vez só, e já com o tema dentro`);
    const scripts = scriptsDe(html);
    const comInicio = ['index.html', 'chat.html', 'voz.html', 'estudo.html', 'musica.html', 'treino.html', 'bichinho.html', 'biblia.html', 'dia.html', 'automacoes.html', 'chaves.html'].includes(nome);
    assert.equal(/ data-visita[ >]/.test(html), comInicio, `${nome}: a tela de quem chega`);
    assert.match((html.match(/<script\b[^>]*>/) || [''])[0], /^<script id="gc-inicio" /, nome);
    assert.equal(scripts.length, html.split('<script').length - 2, `${nome}: nenhum outro script segura a página`);
    const proprio = Object.prototype.hasOwnProperty.call(wc.DO_MOTOR_POR_PAGINA, nome) ? wc.DO_MOTOR_POR_PAGINA[nome] : [];
    // v0.112.0: no chat e no modo voz, o que só se usa depois de tocar em alguma coisa vem depois da página
    const depois = wc.COM_O_RESTO_DEPOIS.includes(nome) ? wc.DEPOIS_DA_PAGINA : [];
    const motor = [...wc.MOTOR, ...proprio].filter((n) => !depois.includes(n));
    assert.deepEqual(scripts.slice(0, motor.length + 1), [...motor, 'comum.js'], `${nome}: o motor antes do comum.js`);
    assert.deepEqual(scripts.slice(scripts.length - depois.length), [...depois], `${nome}: o resto no fim, na ordem`);
    assert.deepEqual(proprio.filter((n) => !scripts.includes(n)), [], `${nome}: nada do motor dela ficou de fora`);
    assert.equal(new Set(scripts).size, scripts.length, `${nome}: nenhum script duas vezes (o segredos-nucleo do chat roda uma vez)`);
    assert.equal(scripts.includes('treino-web.js'), nome === 'treino.html', `${nome}: o treino do celular só na página do treino`);
    assert.equal(scripts.includes('biblia-web.js'), nome === 'biblia.html', `${nome}: a Bíblia do celular só na página da Bíblia`);
    assert.equal(scripts.includes('modulos-web.js'), proprio.length > 0, `${nome}: o carregador só onde há módulos do celular`);
    assert.equal(scripts.includes('servicos-web.js'), ['dia.html', 'automacoes.html', 'plugins.html', 'chaves.html'].includes(nome), `${nome}: o Meu dia e as automações do celular só nas páginas delas`);
    assert.equal(scripts.includes('ias-web.js'), ['index.html', 'chat.html', 'voz.html', 'chaves.html', 'aprendizado.html', 'aliados.html'].includes(nome), `${nome}: as outras IAs só no chat, no modo voz, nas chaves, nos aliados e no estudo de "O que eu aprendi"`);
    assert.equal(scripts.includes('web-aprender.js'), ['index.html', 'chat.html', 'voz.html', 'aprendizado.html'].includes(nome), `${nome}: aprender sozinha só no chat, no modo voz e na página dela`);
    assert.equal(scripts.includes('ferramentas-web.js'), ['index.html', 'chat.html', 'voz.html'].includes(nome), `${nome}: as ferramentas do site só no chat e no modo voz`);
    assert.ok(!scripts.includes('model3d-web.js'), `${nome}: o modelo 3D não vai numa tag (v0.108.0: vem quando a IA chama)`);
    assert.equal(scripts.includes('arquivos-web.js'), nome === 'arquivos.html', `${nome}: a reversa e os segredos só na página Arquivos`);
    assert.ok(!scripts.includes('documentos-web.js') && !scripts.includes('documentos-trabalho.js'), `${nome}: o leitor de documentos não vai numa tag (vem quando a pessoa manda um)`);
    assert.equal(scripts.includes('web-documentos.js'), ['index.html', 'chat.html', 'voz.html', 'aliados.html'].includes(nome), `${nome}: os documentos só no chat, no modo voz e nos arquivos dos aliados`);
    assert.ok(!scripts.includes('extras-web.js'), `${nome}: as ferramentas grandes não vão numa tag (vêm quando a IA chama)`);
    assert.ok(!scripts.includes('pesquisa-web.js'), `${nome}: a busca não vai numa tag (vem quando alguém procura)`);
    assert.equal(scripts.includes('web-pesquisa.js'), ['index.html', 'chat.html', 'voz.html'].includes(nome), `${nome}: a busca só no chat e no modo voz (e no widget)`);
    assert.equal(scripts.includes('node-web.js'), ['index.html', 'chat.html', 'voz.html', 'arquivos.html', 'aliados.html', 'oficina.html', 'minha-voz.html'].includes(nome), `${nome}: o pouco do Node só onde o 3D ou a reversa rodam`);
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
  assert.throws(() => wc.paginaWeb('chat.html', chat.replace('<script src="/comum.js">', '<script src="/x.js"></script>\n<script src="/comum.js">')), /carrega um script antes do comum\.js/);
  assert.throws(() => wc.paginaWeb('chat.html', chat.replace('</head>', '<script src="/x.js"></script>\n</head>')), /chat\.html mudou/, 'no alto da página só cabe o tema.js');
  assert.deepEqual(wc.arquivosDaPagina('<script src="/a.js?v=1"></script><link rel="icon" href="/b.png#x"><link href="https://x.example/c.css"><script src="//evil.example/d.js"></script><a href="/e.html">'), ['a.js', 'b.png']);
});

// ---- v0.112.0: os arquivos sem os comentários ----
test('os arquivos da versão web saem sem os comentários e com o mesmo código: cada palavra, na mesma linha, lida pelo leitor de JavaScript do Node', () => {
  // o leitor do próprio Node só abre num processo com --expose-internals
  const programa = `
    const acorn = require('internal/deps/acorn/acorn/dist/acorn');
    const wc = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'webCommands.js'))});
    const inteiros = wc.arquivosDaWeb({ inteiros: true }); const enxutos = wc.arquivosDaWeb();
    const palavras = (js) => { const l = []; for (const t of acorn.tokenizer(js, { ecmaVersion: 'latest', locations: true })) l.push(t.loc.start.line + ' ' + t.type.label + ' ' + js.slice(t.start, t.end)); return l; };
    const r = { arquivos: 0, diferentes: [], antes: 0, depois: 0, comComentario: [] };
    for (const nome of Object.keys(inteiros)) {
      if (!/\\.js$/.test(nome) || nome === 'sw.js') continue; // o sw.js leva o resumo dos outros arquivos: muda junto com eles
      const a = String(inteiros[nome]); const b = String(enxutos[nome]);
      const x = palavras(a); const y = palavras(b); const k = x.findIndex((p, i) => p !== y[i]);
      if (k >= 0 || x.length !== y.length) r.diferentes.push([nome, x[k], y[k]]);
      const comentarios = []; acorn.parse(b, { ecmaVersion: 'latest', onComment: (bloco, texto) => { if (!bloco || texto[0] !== '!') comentarios.push(texto); } });
      if (comentarios.length) r.comComentario.push([nome, comentarios[0]]);
      r.arquivos++; r.antes += a.length; r.depois += b.length;
    }
    palavras(String(enxutos['sw.js'])); console.log(JSON.stringify(r));`;
  const saida = require('child_process').spawnSync(process.execPath, ['--expose-internals', '-e', programa], { encoding: 'utf8', timeout: 120000, maxBuffer: 1 << 26, env: { ...process.env, NODE_OPTIONS: '' } });
  assert.equal(saida.status, 0, saida.stderr);
  const r = JSON.parse(saida.stdout);
  assert.ok(r.arquivos > 80, `${r.arquivos} arquivos`);
  assert.deepEqual(r.diferentes, []);
  assert.deepEqual(r.comComentario.map(([nome]) => nome), ['estudo-gamer.js', 'missao-saber.js'], 'só os dois apps de estudo, que são outros projetos e vão como estão');
  assert.ok(r.depois < r.antes * 0.9, `${r.antes} → ${r.depois}`);
});

test('tirar os comentários: textos, crases, expressões regulares e divisões ficam; o que ele não sabe ler é erro', () => {
  const { enxugarJs: js, enxugarCss: css, enxugar } = require('../src/web/enxugar');
  for (const [antes, depois] of [
    ['  a = 1; // fim\n    b();\n', 'a = 1;\nb();\n'],
    ['x = "// não é" + \'/* nem isto */\'; // é', 'x = "// não é" + \'/* nem isto */\';'],
    ['a/* no meio */b; a /* no meio */ + b', 'a b; a  + b'],
    ['a /* de\nduas */ b', 'a\nb'],
    ['/*! licença */\nx();', '/*! licença */\nx();'],
    ['r = /[/]\\/\\/*/g; // regex', 'r = /[/]\\/\\/*/g;'],
    ['x = a / b / c; // conta', 'x = a / b / c;'],
    ['if (x) /"/.test(y); // regex', 'if (x) /"/.test(y);'],
    ['z = (a) / 2; q = i++ / 2; // divisões', 'z = (a) / 2; q = i++ / 2;'],
    ['return /"/.test(x) // "', 'return /"/.test(x)'],
    ['o.return / 2 // "', 'o.return / 2'],
    ['`a ${b /* fora */ + `c // ${d} "`} // dentro\n  recuo que conta`; // fora', '`a ${b  + `c // ${d} "`} // dentro\n  recuo que conta`;'],
  ]) assert.equal(js(antes), depois, antes);
  for (const ruim of ['x = 1; /* sem fim', '`sem fim ${a', 'a(1))', 'f(() => {', 'x = /sem fim\n']) assert.throws(() => js(ruim), /enxugar:/, ruim);
  assert.equal(css('/* cor */\n.a {\n  content: "/* fica */";\n\n  color: red; /* x */\n}\n/*! licença */\n'), '.a {\ncontent: "/* fica */";\ncolor: red;\n}\n/*! licença */\n');
  assert.throws(() => css('.a {} /* sem fim'), /sem fim/);
  const png = Buffer.from([137, 80, 78, 71]);
  assert.equal(enxugar('icone.png', png), png, 'o que não é código não muda');
});

test('o vercel.json do repositório é o da versão web (site estático, endereços sem ".html", os mesmos cabeçalhos)', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
  assert.deepEqual(vercel, wc.configDaVercel(), 'gere de novo: JSON.stringify(require("./src/webCommands").configDaVercel(), null, 2)');
  assert.ok(vercel.headers.find((h) => h.source === '/(.*)').headers.some((h) => h.key === 'Strict-Transport-Security' && h.value === 'max-age=31536000; includeSubDomains'));
  assert.equal(vercel.buildCommand, 'npm run build:vercel');
  assert.equal(require('../package.json').scripts['build:vercel'], 'node bin/gemini-code.js webapp exportar ./dist --com-vtuber');
  assert.equal(vercel.outputDirectory, 'dist');
  assert.equal(vercel.cleanUrls, true);
  const cabDe = (fonte) => Object.fromEntries((vercel.headers.find((h) => h.source === fonte) || { headers: [] }).headers.map((h) => [h.key, h.value]));
  assert.equal(cabDe('/')['Content-Security-Policy'], wc.CSP_APP_CHAT);
  for (const e of ['/chat', '/voz']) assert.equal(cabDe(e)['Content-Security-Policy'], wc.CSP_APP_CHAT, e);
  assert.deepEqual(['/', '/chat', '/voz'].map((e) => cabDe(e)['Permissions-Policy']), [wc.PERMISSOES_CHAT, wc.PERMISSOES_CHAT, wc.PERMISSOES], 'v0.116.0: a câmera do chat');
  const paginas = vercel.headers.find((h) => h.source.startsWith('/:pagina('));
  assert.deepEqual(/^\/:pagina\(([a-z|]+)\)$/.exec(paginas.source)[1].split('|').sort(), ['arquivos', 'biblia', 'bichinho', 'design', 'editor', 'estudo', 'funcoes', 'musica', 'plugins', 'treino', 'web', 'xadrez']);
  // v0.105.0: o Meu dia, as chaves e as automações falam com o Google (só leitura) e a previsão do tempo (v0.114.0: e a
  // lista de cidades dela); nenhuma outra
  for (const e of ['/dia', '/chaves', '/automacoes']) {
    assert.equal(cabDe(e)['Content-Security-Policy'], e === '/chaves' ? wc.CSP_APP_CHAVES : wc.CSP_APP_SERVICOS, e);
    assert.equal(cabDe(e)['Permissions-Policy'], wc.PERMISSOES, e);
  }
  assert.match(wc.CSP_SERVICOS, /connect-src https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.open-meteo\.com https:\/\/geocoding-api\.open-meteo\.com https:\/\/www\.googleapis\.com https:\/\/gmail\.googleapis\.com https:\/\/tasks\.googleapis\.com;/);
  assert.doesNotMatch(wc.CSP_PAGINA, /open-meteo|gmail/);
  // v0.104.0: o modo VTuber com a CSP e as permissões dele (câmera só nele)
  assert.equal(cabDe('/vtuber')['Content-Security-Policy'], wc.CSP_APP_VTUBER);
  assert.equal(cabDe('/vtuber')['Permissions-Policy'], wc.PERMISSOES_VTUBER);
  assert.match(wc.CSP_VTUBER, /script-src 'self' 'wasm-unsafe-eval';/);
  assert.match(wc.CSP_VTUBER, /connect-src 'self' https:\/\/generativelanguage\.googleapis\.com;/);
  assert.doesNotMatch(wc.CSP_PAGINA, /wasm|camera/);
  assert.match(wc.PERMISSOES_VTUBER, /^camera=\(self\), microphone=\(\)/);
  assert.equal(cabDe(paginas.source)['Content-Security-Policy'], wc.CSP_APP);
  assert.equal(cabDe(paginas.source)['Permissions-Policy'], wc.PERMISSOES);
  // v0.105.0: a voz ao vivo com a dela (o WebSocket só com o Gemini; o microfone, a câmera e a tela só nela)
  assert.equal(cabDe('/aovivo')['Content-Security-Policy'], wc.CSP_APP_AOVIVO);
  assert.equal(cabDe('/aovivo')['Permissions-Policy'], wc.PERMISSOES_AOVIVO);
  assert.match(wc.CSP_AOVIVO, /connect-src https:\/\/generativelanguage\.googleapis\.com wss:\/\/generativelanguage\.googleapis\.com;/);
  assert.doesNotMatch(wc.CSP_PAGINA, /wss:/);
  assert.match(wc.PERMISSOES_AOVIVO, /^camera=\(self\), microphone=\(self\), display-capture=\(self\),/);
  // v0.111.0: a Central só fala com o servidor do próprio site (nem com o Google: quem fala com ele é o servidor)
  assert.equal(cabDe('/central')['Content-Security-Policy'], `${wc.CSP_CENTRAL}; frame-ancestors 'none'`);
  assert.match(wc.CSP_CENTRAL, /connect-src 'self';/);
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
  for (const nome of Object.keys(wc.MODULOS_DA_BIBLIA)) assert.ok(pacote.includes(`${JSON.stringify(nome)}: function (module, exports, require, process, Buffer, setImmediate) {`), nome);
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

/** Uma resposta da rede como o navegador entrega (type "basic" para a mesma origem; redirected quando houve um; o
 * clone igual). */
function comoDaRede(r, type, redirected) {
  const clonar = r.clone.bind(r);
  return Object.defineProperties(r, { type: { value: type }, redirected: { value: redirected }, clone: { value: () => comoDaRede(clonar(), type, redirected) } });
}
const respostaDaRede = (corpo, { status = 200, type = 'basic', redirected = false } = {}) => comoDaRede(new Response(corpo, { status, headers: { 'content-type': 'text/html' } }), type, redirected);

/**
 * Um navegador de mentira para os service workers da versão web: um armazenamento (os caches), as páginas abertas e a
 * rede (`site`: os arquivos publicados agora; `demora`: ms de cada resposta; `falhas`: endereços que não chegam; `mexer`: um
 * servidor que muda o corpo).
 */
function navegadorDeTeste() {
  const vm = require('vm');
  const caixas = new Map();
  const abertas = new Set(); // os ids das páginas abertas
  const nav = { caixas, abertas, site: ARQUIVOS_WEB, online: true, demora: 0, falhas: new Set(), mexer: null, pedidos: [], gravados: [] };
  // como o Cache do navegador: a chave é o endereço, e cada match é uma resposta nova (o corpo de uma não gasta o da outra)
  const cacheDe = (n) => {
    const c = caixas.get(n) || caixas.set(n, new Map()).get(n);
    const k = (x) => String(x && x.url ? new URL(x.url).pathname : x);
    return { put: async (x, r) => { nav.gravados.push(k(x)); c.set(k(x), r.clone()); }, match: async (x) => (c.has(k(x)) ? c.get(k(x)).clone() : undefined), keys: async () => [...c.keys()].map((p) => ({ url: `https://gemini.example${p}` })), delete: async (x) => c.delete(k(x)) };
  };
  const caches = {
    open: async (n) => cacheDe(n),
    has: async (n) => caixas.has(n),
    keys: async () => [...caixas.keys()],
    delete: async (n) => caixas.delete(n),
    match: async (x, { cacheName } = {}) => (caixas.has(cacheName) ? cacheDe(cacheName).match(x) : undefined),
  };
  const rede = async (req, init) => {
    const u = (typeof req === 'string' ? req : req.url).replace('https://gemini.example', '');
    nav.pedidos.push({ u, init });
    if (nav.demora) await new Promise((ok) => { setTimeout(ok, nav.demora); });
    if (!nav.online || nav.falhas.has(u)) throw new TypeError('Failed to fetch');
    const nome = wc.arquivoDoEndereco(nav.site, u.replace(/\/$/, '') || '/') || u.slice(1);
    if (!Object.prototype.hasOwnProperty.call(nav.site, nome)) return respostaDaRede('nada', { status: 404 });
    const corpo = nav.mexer ? nav.mexer(u, nav.site[nome]) : nav.site[nome];
    return respostaDaRede(corpo, { redirected: u.endsWith('.html') });
  };
  /** Um service worker (o sw.js de uma versão) neste navegador. */
  nav.sw = (codigo) => {
    const ouvintes = {};
    const feitos = { pulou: 0, tomou: 0 };
    const self = {
      addEventListener: (tipo, f) => { ouvintes[tipo] = f; },
      location: { origin: 'https://gemini.example' },
      skipWaiting: async () => { feitos.pulou++; },
      clients: { claim: async () => { feitos.tomou++; }, get: async (id) => (abertas.has(id) ? { id } : undefined) },
    };
    const contexto = vm.createContext({ self, caches, fetch: rede, Response, URL, crypto: require('crypto').webcrypto, Uint8Array, Date, setTimeout, clearTimeout });
    self.importScripts = (...enderecos) => { for (const u of enderecos) vm.runInContext(nav.site[u.slice(1)], contexto, { filename: u }); }; // o que ele carrega (receber-sw.js), do próprio site
    vm.runInContext(codigo, contexto, { filename: 'sw.js' });
    const evento = async (tipo, extra = {}, aoResponder = () => {}) => {
      const esperas = [];
      let resposta = null;
      ouvintes[tipo]({ ...extra, waitUntil: (p) => { esperas.push(p); }, respondWith: (p) => { resposta = p; } });
      const r = resposta === null ? null : await resposta;
      aoResponder();
      for (let i = 0; i < esperas.length; i++) await esperas[i]; // um waitUntil pode pedir outro
      return r;
    };
    const url = (c) => (c.startsWith('http') ? c : `https://gemini.example${c}`);
    return {
      feitos, evento, VERSAO: JSON.parse(/const VERSAO = (".*");/.exec(codigo)[1]),
      /** Um arquivo pedido pela página `id`. */
      pedir: (caminho, id = '', metodo = 'GET') => evento('fetch', { request: { method: metodo, url: url(caminho), mode: 'no-cors' }, clientId: id, resultingClientId: '' }),
      /** A pessoa abre uma página, que passa a ser a página `id` (`aoResponder`: a página já tem o que mostrar). */
      abrir: async (caminho, id, aoResponder) => { const r = await evento('fetch', { request: { method: 'GET', url: url(caminho), mode: 'navigate' }, clientId: '', resultingClientId: id }, aoResponder); abertas.add(id); return r; },
    };
  };
  return nav;
}
const DAQUI = (sw) => `gemini-code-web-${sw.VERSAO}`;

test('v0.107.0: na versão web, o que é só dela já vem à mostra na página (sem esperar o script), e o que é só do celular fica escondido pelo CSS', () => {
  const doSite = fs.readFileSync(path.join(__dirname, '..', 'src', 'site', 'publico', 'chat.html'), 'utf8');
  assert.match(doSite, / data-so-web hidden/, 'no site do celular, escondido desde o começo');
  for (const [nome, html] of Object.entries(ARQUIVOS_WEB)) {
    if (!nome.endsWith('.html')) continue;
    // (um atalho do começo do chat, com data-quando, só aparece quando a chave existe: quem decide é o chat.js)
    for (const tag of String(html).match(/<[^>]*\sdata-so-web[^>]*>/g) || []) assert.ok(!/\shidden/.test(tag) || tag.includes('data-quando='), `${nome}: ${tag}`);
  }
  assert.match(String(ARQUIVOS_WEB['index.html']), /<button class="sugestao" type="button" data-so-web>Explique como funciona a energia solar</);
  assert.match(String(ARQUIVOS_WEB['web-paginas.css']), /\[data-so-celular\] \{\s*display: none !important;/);
});

test('o service worker da versão web: depois de guardar a versão inteira, tudo abre da cópia do aparelho, sem pedir nada à rede', async () => {
  const codigo = ARQUIVOS_WEB['sw.js'];
  const lista = JSON.parse(/const ARQUIVOS = (\{.*\});/.exec(codigo)[1]);
  const esperados = Object.keys(ARQUIVOS_WEB).filter((n) => n !== 'sw.js' && n !== '404.html').map((n) => (n === 'index.html' ? '/' : `/${n.replace(/\.html$/, '')}`));
  assert.deepEqual(Object.keys(lista), esperados, 'todo arquivo do site (o sw.js e a página de endereço errado não se guardam)');
  assert.ok(Object.values(lista).every((h) => /^[0-9a-f]{32}$/.test(h)));
  for (const e of ['/', '/chat', '/estudo', '/xadrez', '/musica', '/treino', '/design', '/bichinho', '/voz', '/biblia', '/web', '/previa', '/web-api.js', '/treino-web.js', '/biblia-web.js', '/modulos-web.js', '/xadrez-motor.js', '/bichinho-nucleo.js', '/ate-terminar-nucleo.js', '/app.js', '/markdown-nucleo.js', '/formula-nucleo.js', '/resposta-nucleo.js', '/escrita.css']) assert.ok(esperados.includes(e), e);
  const nav = navegadorDeTeste();
  const sw = nav.sw(codigo);
  assert.match(sw.VERSAO, new RegExp(`^${require('../package.json').version.replace(/\./g, '\\.')}-[0-9a-f]{12}$`));
  nav.caixas.set('gemini-code-web-0.0.1', new Map([['/', respostaDaRede('velho')]]));
  nav.caixas.set('outro-site', new Map());
  await sw.evento('install');
  assert.deepEqual(nav.pedidos.map((p) => p.u).sort(), [...esperados].sort(), 'cada arquivo uma vez');
  assert.ok(nav.pedidos.every((p) => p.init && p.init.cache === 'no-cache'), 'a instalação confere com o site, sem baixar de novo o que a página já baixou');
  assert.equal(sw.feitos.pulou, 1, 'uma versão de antes da v0.107.0 (rede primeiro) não segura a nova');
  await sw.evento('activate');
  assert.equal(sw.feitos.tomou, 1);
  assert.ok(!nav.caixas.has('gemini-code-web-0.0.1') && nav.caixas.has('outro-site'), 'só os caches antigos desta versão web saem');
  // com a versão inteira: nenhum pedido à rede, com ou sem internet
  for (const online of [true, false]) {
    nav.online = online;
    nav.pedidos.length = 0;
    for (const [caminho, nome] of [['/', 'index.html'], ['/chat', 'chat.html'], ['/chat/', 'chat.html'], ['/chat.html', 'chat.html'], ['/index.html', 'index.html']]) {
      assert.equal(await (await sw.abrir(caminho, 'p1')).text(), String(ARQUIVOS_WEB[nome]), caminho);
    }
    assert.equal(await (await sw.pedir('/web-api.js', 'p1')).text(), String(ARQUIVOS_WEB['web-api.js']));
    assert.deepEqual(Buffer.from(await (await sw.pedir('/icone-192.png', 'p1')).arrayBuffer()), Buffer.from(ARQUIVOS_WEB['icone-192.png']));
    assert.deepEqual(nav.pedidos, []);
  }
  // o que o service worker não toca: outro método, outro endereço (o Gemini), o que não é do site, o próprio sw.js
  nav.online = true;
  for (const [caminho, metodo] of [['/', 'POST'], ['https://generativelanguage.googleapis.com/v1beta/models?key=x', 'GET'], ['https://evil.example/', 'GET'],
    ['/api/conversa', 'GET'], ['/nada', 'GET'], ['/sw.js', 'GET'], ['/chat.css.html', 'GET'], ['/constructor', 'GET'], ['/__proto__', 'GET'], ['/__versao-inteira', 'GET']]) {
    assert.equal(await sw.pedir(caminho, 'p1', metodo), null, `${metodo} ${caminho}`);
  }
});

test('o service worker da versão web: a página e a instalação baixam juntas, e cada arquivo é escrito uma vez só (nunca por cima do que outra página lê)', async () => {
  const nav = navegadorDeTeste();
  nav.demora = 5;
  const sw = nav.sw(ARQUIVOS_WEB['sw.js']);
  const pedidos = ['/web-api.js', '/comum.js', '/resposta-nucleo.js'];
  const [, ...vieram] = await Promise.all([sw.evento('install'), ...pedidos.map((u) => sw.pedir(u, 'p1')), ...pedidos.map((u) => sw.pedir(u, 'p2'))]);
  for (const [i, r] of vieram.entries()) assert.equal(await r.text(), String(ARQUIVOS_WEB[pedidos[i % 3].slice(1)]));
  await new Promise((ok) => { setTimeout(ok, 30); });
  const vezes = new Map();
  for (const u of nav.gravados) vezes.set(u, (vezes.get(u) || 0) + 1);
  assert.deepEqual([...vezes].filter(([, n]) => n !== 1), []);
  // o servidor manda outra coisa depois: a cópia certa desta versão fica
  nav.mexer = () => 'mexido';
  nav.caixas.get(DAQUI(sw)).delete('/__versao-inteira');
  const outra = nav.sw(ARQUIVOS_WEB['sw.js']);
  nav.gravados.length = 0;
  assert.equal(await (await outra.pedir('/comum.js', 'p3')).text(), 'mexido', 'a rede primeiro, enquanto a versão não está inteira');
  await new Promise((ok) => { setTimeout(ok, 30); });
  assert.deepEqual(nav.gravados.filter((u) => u !== '/__versao-inteira'), []);
});

test('o service worker da versão web: falta um arquivo ou o servidor mexe neles: a rede primeiro, e a cópia só sem internet', async () => {
  const nav = navegadorDeTeste();
  const sw = nav.sw(ARQUIVOS_WEB['sw.js']);
  nav.falhas.add('/xadrez-motor.js');
  await sw.evento('install');
  assert.equal(sw.feitos.pulou, 1, 'na primeira visita vale mesmo faltando um arquivo');
  await sw.evento('activate');
  assert.equal(nav.caixas.get(DAQUI(sw)).has('/xadrez-motor.js'), false);
  assert.equal(nav.pedidos.filter((p) => p.u === '/xadrez-motor.js').length, 2, 'tenta duas vezes');
  // enquanto falta um arquivo: a rede (o pedido vai como a página fez)
  const outro = navegadorDeTeste();
  outro.mexer = (u, corpo) => (String(u).endsWith('.js') ? corpo : `${corpo}<!-- ${u} -->`); // um servidor que muda as páginas
  const mexido = outro.sw(ARQUIVOS_WEB['sw.js']);
  await mexido.evento('install');
  await mexido.evento('activate');
  outro.pedidos.length = 0;
  assert.match(await (await mexido.abrir('/chat', 'p1')).text(), /<!-- \/chat -->$/);
  assert.equal(outro.pedidos[0].u, '/chat');
  outro.online = false;
  assert.match(await (await mexido.abrir('/chat/', 'p2')).text(), /<!-- \/chat -->$/, 'sem internet, a última cópia');
  assert.equal(await (await mexido.pedir('/xadrez-motor.js', 'p2')).text(), String(ARQUIVOS_WEB['xadrez-motor.js']));
  // o arquivo que faltava chega em segundo plano: daí em diante, tudo da cópia
  nav.falhas.clear();
  const de_novo = nav.sw(ARQUIVOS_WEB['sw.js']); // o navegador desliga e liga o service worker à vontade
  nav.pedidos.length = 0;
  assert.equal(await (await de_novo.abrir('/xadrez', 'p1')).text(), String(ARQUIVOS_WEB['xadrez.html']));
  assert.deepEqual([...new Set(nav.pedidos.map((p) => p.u))].sort(), ['/xadrez', '/xadrez-motor.js'], 'a página, e só o que faltava');
  nav.pedidos.length = 0;
  assert.equal(await (await de_novo.pedir('/xadrez-motor.js', 'p1')).text(), String(ARQUIVOS_WEB['xadrez-motor.js']));
  assert.deepEqual(nav.pedidos, []);
  // nunca guardado e sem internet: diz o que fazer; um 404 da rede vale como veio e não fica guardado
  const vazio = navegadorDeTeste();
  vazio.online = false;
  const sem = vazio.sw(ARQUIVOS_WEB['sw.js']);
  const r = await sem.abrir('/musica', 'p1');
  assert.equal(r.status, 503);
  assert.match(await r.text(), /^Sem internet, e esta página ainda não ficou guardada neste aparelho/);
  vazio.online = true;
  vazio.site = Object.fromEntries(Object.entries(ARQUIVOS_WEB).filter(([n]) => n !== 'musica.html'));
  assert.equal((await sem.abrir('/musica', 'p1')).status, 404);
  assert.ok(!vazio.caixas.get(DAQUI(sem)).has('/musica'));
  // uma resposta redirecionada é refeita (o navegador recusa abrir a redirecionada como página)
  vazio.site = { ...ARQUIVOS_WEB, 'chat.html': 'outra' };
  await sem.abrir('/chat.html', 'p1');
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(Boolean(vazio.caixas.get(DAQUI(sem)).get('/chat').redirected), false);
});

test('o service worker da versão web: a versão nova entra inteira, e cada página aberta segue com os arquivos da versão dela', async () => {
  const nav = navegadorDeTeste();
  const A = nav.sw(ARQUIVOS_WEB['sw.js']);
  await A.evento('install');
  await A.evento('activate');
  await A.abrir('/xadrez', 'aberta');
  // publicaram a versão B: mudaram a página do xadrez, o motor dele e o comum.js
  const arquivosB = { ...ARQUIVOS_WEB };
  delete arquivosB['sw.js'];
  for (const n of ['xadrez.html', 'xadrez-motor.js', 'comum.js']) arquivosB[n] = `${ARQUIVOS_WEB[n]}\n/* B */`;
  arquivosB['sw.js'] = wc.trabalhadorDoSite(arquivosB);
  nav.site = arquivosB;
  assert.notEqual(JSON.parse(/const VERSAO = (".*");/.exec(arquivosB['sw.js'])[1]), A.VERSAO, 'outro conteúdo, outra versão, mesmo com o mesmo número');
  // a rede cai no meio: a nova não entra, e a de antes continua inteira
  nav.falhas.add('/comum.js');
  nav.pedidos.length = 0;
  const meio = nav.sw(arquivosB['sw.js']);
  await assert.rejects(meio.evento('install'), /não veio inteira/);
  assert.equal(meio.feitos.pulou, 0);
  assert.deepEqual([...new Set(nav.pedidos.map((p) => p.u))].sort(), ['/comum.js', '/xadrez', '/xadrez-motor.js'], 'só baixa o que mudou');
  nav.pedidos.length = 0;
  assert.equal(await (await A.abrir('/xadrez', 'outra')).text(), String(ARQUIVOS_WEB['xadrez.html']));
  assert.deepEqual(nav.pedidos, []);
  // a próxima visita segue de onde parou
  nav.falhas.clear();
  const B = nav.sw(arquivosB['sw.js']);
  await B.evento('install');
  assert.deepEqual(nav.pedidos.map((p) => p.u), ['/comum.js']);
  assert.equal(B.feitos.pulou, 1);
  await B.evento('activate');
  assert.ok(nav.caixas.has(DAQUI(A)), 'a versão de antes fica enquanto há uma página dela aberta');
  // quem já estava aberta recebe os arquivos dela (o motor só é pedido na hora de jogar); quem abre agora, os da nova
  nav.pedidos.length = 0;
  assert.equal(await (await B.pedir('/xadrez-motor.js', 'aberta')).text(), String(ARQUIVOS_WEB['xadrez-motor.js']));
  assert.equal(await (await B.abrir('/xadrez', 'nova')).text(), arquivosB['xadrez.html']);
  assert.equal(await (await B.pedir('/xadrez-motor.js', 'nova')).text(), arquivosB['xadrez-motor.js']);
  assert.equal(await (await B.pedir('/comum.js', 'nova')).text(), arquivosB['comum.js']);
  // o service worker desligado e ligado de novo não esquece de onde veio cada página
  const B2 = nav.sw(arquivosB['sw.js']);
  assert.equal(await (await B2.pedir('/xadrez-motor.js', 'aberta')).text(), String(ARQUIVOS_WEB['xadrez-motor.js']));
  assert.deepEqual(nav.pedidos, [], 'tudo sem a rede');
  // a página antiga fechou: na versão seguinte, os arquivos e a anotação dela saem
  nav.abertas.delete('aberta');
  nav.abertas.delete('outra');
  for (const [, r] of nav.caixas.get('gemini-code-paginas')) assert.match(await r.clone().text(), /^\["gemini-code-web-/);
  const antes = [...nav.caixas.get('gemini-code-paginas').entries()];
  nav.caixas.set('gemini-code-paginas', new Map(antes.map(([k]) => [k, new Response(JSON.stringify([DAQUI(k === '/nova' ? B : A), 1]))])));
  nav.caixas.get('gemini-code-paginas').set('/estragada', new Response('{'));
  const B3 = nav.sw(arquivosB['sw.js']);
  await B3.evento('activate');
  assert.deepEqual([...nav.caixas.keys()].filter((k) => k.startsWith('gemini-code-web-')), [DAQUI(B)]);
  assert.deepEqual([...nav.caixas.get('gemini-code-paginas').keys()], ['/nova']);
  // uma anotação que aponta para um cache que não existe, ou que não é da versão web, vale como a versão de agora
  nav.caixas.get('gemini-code-paginas').set('/x', new Response(JSON.stringify(['outro-site', 1])));
  nav.caixas.get('gemini-code-paginas').set('/y', new Response(JSON.stringify(['gemini-code-web-sumiu', 1])));
  for (const id of ['x', 'y', 'ninguem', '']) assert.equal(await (await B3.pedir('/comum.js', id)).text(), arquivosB['comum.js'], id);
});

test('v0.105.0: rede lenta abre a cópia guardada na hora, e a resposta que chega depois fica guardada', async () => {
  // a versão ainda não está inteira (falta um arquivo): é quando a rede vem primeiro. Inteira, a cópia vale sempre (acima)
  const nav = navegadorDeTeste();
  const sw = nav.sw(ARQUIVOS_WEB['sw.js']);
  nav.falhas.add('/xadrez-motor.js');
  const versao = (qual) => { nav.mexer = (u) => `<p>${u} ${qual}</p>`; };
  const guardada = async (p) => nav.caixas.get(DAQUI(sw)).get(p).clone().text();
  nav.caixas.set(DAQUI(sw), new Map([['/chat', respostaDaRede('<p>/chat guardada</p>')]]));
  // rede rápida: a resposta nova vale (rede primeiro)
  versao('nova');
  assert.equal(await (await sw.abrir('/chat', 'p1')).text(), '<p>/chat nova</p>');
  assert.equal(await guardada('/chat'), '<p>/chat nova</p>');
  // rede lenta (mais que o prazo): a cópia guardada abre, e a nova, quando chega, fica para a próxima vez
  versao('lenta');
  nav.demora = 3200;
  const inicio = Date.now();
  let abriuEm = 0;
  const lenta = await sw.abrir('/chat', 'p1', () => { abriuEm = Date.now() - inicio; });
  assert.equal(await lenta.text(), '<p>/chat nova</p>', 'a cópia guardada (a última que a rede entregou)');
  assert.ok(abriuEm >= 2300 && abriuEm < 3100, `abriu no prazo, sem esperar a rede: ${abriuEm} ms`);
  assert.ok(Date.now() - inicio >= 3100, 'o service worker esperou a resposta lenta para guardá-la');
  assert.equal(await guardada('/chat'), '<p>/chat lenta</p>', 'a resposta lenta ficou guardada');
  // sem cópia guardada, a rede lenta ainda vale: nada de 503 por demora
  nav.caixas.get(DAQUI(sw)).delete('/estudo'); // o download em segundo plano já tinha trazido uma cópia dela
  const semCopia = await sw.abrir('/estudo', 'p1');
  assert.equal(semCopia.status, 200);
  assert.equal(await semCopia.text(), '<p>/estudo lenta</p>');
});

test('v0.105.0: a pesquisa no Google com fontes — quando liga, o pedido, as fontes conferidas e sem repetir', () => {
  for (const t of ['qual a cotação do dólar hoje?', 'quem ganhou o jogo do Flamengo ontem? pesquise', 'últimas notícias sobre o Pix', 'previsão do tempo em Recife', 'quanto custa um iPhone novo', 'pesquise o site oficial do Enem']) {
    assert.equal(W.precisaPesquisar(t), true, t);
  }
  for (const t of ['me explica frações', 'escreve um poema sobre o mar', 'agora faz em Python', 'oi', '', null, { toString: 1 }]) assert.equal(W.precisaPesquisar(t), false, typeof t === 'string' ? t : 'outro');
  const historico = [{ role: 'user', parts: [{ text: 'dólar hoje' }] }];
  assert.deepEqual(W.montarPedido({ historico, pesquisa: true }).tools, [{ googleSearch: {} }]);
  assert.equal(W.montarPedido({ historico }).tools, undefined);
  const DECL = { name: 'criar_imagem', description: 'x', parameters: { type: 'object', properties: {} } };
  assert.deepEqual(W.montarPedido({ historico, pesquisa: true, ferramentas: [DECL] }).tools, [{ functionDeclarations: [DECL] }], 'com outra ferramenta, sem a pesquisa');
  assert.equal(W.montarPedido({ historico, pesquisa: true, esquema: { type: 'object' } }).tools, undefined, 'nem com o JSON do design');
  assert.equal(W.montarPedido({ historico, pesquisa: 'sim' }).tools, undefined, 'só true liga');
  // as fontes do evento: só https, título sem controles, as pesquisas limpas
  const ev = { candidates: [{ content: { parts: [{ text: 'O dólar está em R$ 5,10.' }] }, groundingMetadata: {
    webSearchQueries: ['dólar hoje', '', 5, 'cotação\u202e do dólar'],
    groundingChunks: [
      { web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', title: 'bcb.gov.br' } },
      { web: { uri: 'http://inseguro.example/x', title: 'inseguro' } },
      { web: { uri: 'javascript:alert(1)', title: 'js' } },
      { web: { uri: 'https://g1.globo.com/economia\u200b', title: 'g1\u0007.globo.com' } },
      { retrievedContext: { uri: 'https://x.example' } }, null, 7,
    ],
  } }] };
  const p = W.partesDoEvento(ev);
  assert.equal(p.texto, 'O dólar está em R$ 5,10.');
  assert.deepEqual(JSON.parse(JSON.stringify(p.fontes)), [
    { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc', titulo: 'bcb.gov.br' },
    { uri: 'https://g1.globo.com/economia\u200b', titulo: 'g1.globo.com' },
  ].filter((f) => /^https:\/\/[^\s<>"]+$/.test(f.uri)));
  assert.deepEqual(p.consultas, ['dólar hoje', 'cotação do dólar']);
  assert.equal(W.partesDoEvento({ candidates: [{ content: { parts: [{ text: 'x' }] } }] }).fontes, undefined, 'sem pesquisa, nada a mais no evento');
  for (const ruim of [null, {}, { candidates: [{ groundingMetadata: 'x' }] }, { candidates: [{ groundingMetadata: { groundingChunks: 'x', webSearchQueries: {} } }] }]) {
    const r = W.partesDoEvento(ruim);
    assert.deepEqual([r.fontes || [], r.consultas || []], [[], []]);
  }
  // juntar: sem repetir o endereço, no máximo MAX_FONTES
  const f = (n) => ({ uri: `https://f${n}.example/`, titulo: `f${n}` });
  assert.deepEqual(W.juntarFontes([f(1)], [f(1), f(2)]).map((x) => x.titulo), ['f1', 'f2']);
  assert.equal(W.juntarFontes([], Array.from({ length: 30 }, (_, i) => f(i))).length, W.MAX_FONTES);
});

test('v0.104.0: na versão web, a conversa simples vai com pensamento baixo; o resto, o modelo decide; o Ultra pensa no máximo (v0.107.0: o nível de resposta-nucleo.js)', () => {
  const Wn = require('../src/web/publico/web-nucleo');
  const historico = [{ role: 'user', parts: [{ text: 'oi' }] }];
  assert.deepEqual(Wn.montarPedido({ historico, modelo: 'gemini-3.6-flash', nivel: 'simples' }).generationConfig, { thinkingConfig: { thinkingLevel: 'low' } });
  assert.deepEqual(Wn.montarPedido({ historico, modelo: 'gemini-2.5-flash', nivel: 'simples' }).generationConfig, { thinkingConfig: { thinkingBudget: 0 } });
  assert.deepEqual(Wn.montarPedido({ historico, modelo: 'gemini-2.5-pro', nivel: 'simples' }).generationConfig, { thinkingConfig: { thinkingBudget: 128 } });
  assert.equal(Wn.montarPedido({ historico, modelo: 'gemini-3.6-flash' }).generationConfig, undefined);
  for (const nivel of ['normal', 'dificil', 'sim', '', null, { toString: 1 }]) assert.equal(Wn.montarPedido({ historico, modelo: 'gemini-3.6-flash', nivel }).generationConfig, undefined, 'só o simples');
  assert.equal(Wn.montarPedido({ historico, modelo: 'gemini-3.6-flash', ultra: true, nivel: 'simples' }).generationConfig.thinkingConfig.thinkingLevel, 'high');
  // quem mede o pedido é o chat (web-api.js, a mesma conta do site e do terminal): com um anexo ou o contexto de outra
  // página, não é uma conversa simples
  const pub = path.join(__dirname, '..', 'src', 'web', 'publico');
  assert.match(fs.readFileSync(path.join(pub, 'web-api.js'), 'utf8'), /const nivel = rapido \? 'simples' : R\.avaliar\(escrito, \{ anexos: anexos\.length > 0, contexto: Boolean\(/);
  assert.match(fs.readFileSync(path.join(pub, 'web-base.js'), 'utf8'), /const PRAZO_MELHORAR_MS = 6000;/);
});

test('v0.104.0: webapp exportar --com-vtuber põe o rastreador no site (ou avisa e segue sem ele)', async () => {
  const pasta = path.join(HOME, 'com-vtuber');
  let pedido = null;
  const r = await wc.executar(['exportar', pasta, '--com-vtuber'], { instalarVtuber: async (o) => { pedido = o; return { arquivos: ['a', 'b', 'c', 'd', 'e'] }; } });
  assert.equal(r.codigo, 0);
  assert.equal(pedido.destino, path.join(path.resolve(pasta), 'vtuber', 'mp'));
  assert.match(r.linhas[0].texto, /Rastreador do modo VTuber junto \(5 arquivos, conferidos por hash\)/);
  const r2 = await wc.executar(['exportar', path.join(HOME, 'sem-vtuber'), '--com-vtuber'], { instalarVtuber: async () => { throw new Error('sem internet'); } });
  assert.equal(r2.codigo, 0, 'o site sai mesmo sem o rastreador');
  assert.match(r2.linhas[0].texto, /Sem o rastreador do modo VTuber \(sem internet\)/);
  assert.ok(fs.existsSync(path.join(HOME, 'sem-vtuber', 'vtuber.html')));
});

test('Live 1.0: RMS distingue silêncio de voz sem guardar o áudio', () => {
  const AV = require('../src/site/publico/aovivo-nucleo');
  assert.equal(AV.nivelRms(new Float32Array(0)), 0);
  assert.equal(AV.nivelRms(new Float32Array(4)), 0);
  assert.equal(AV.nivelRms(new Float32Array([0.5, -0.5, 0.5, -0.5])), 0.5);
  assert.equal(AV.nivelRms(null), 0);
});

test('Live 1.0: a medição monotônica da primeira resposta é numérica, não negativa e rejeita relógio inválido', () => {
  const AV = require('../src/site/publico/aovivo-nucleo');
  assert.equal(AV.latenciaEmMs(100, 850.25), 750.3);
  assert.equal(AV.latenciaEmMs(10, 10), 0);
  assert.equal(AV.latenciaEmMs(11, 10), null);
  assert.equal(AV.latenciaEmMs(NaN, 20), null);
  assert.equal(AV.latenciaEmMs(1, Infinity), null);
});

test('Live 1.0: confirmação por sessão cobre cobrança e privacidade do Free Tier', () => {
  const publico = path.join(__dirname, '..', 'src', 'site', 'publico');
  const html = fs.readFileSync(path.join(publico, 'aovivo.html'), 'utf8');
  const pagina = fs.readFileSync(path.join(publico, 'aovivo.js'), 'utf8');
  assert.match(html, /id="modelo"/);
  assert.match(html, /id="confirmar-free-tier"/);
  assert.match(html, /sem faturamento vinculado/);
  assert.match(html, /podem ser usados pelo Google para melhorar produtos/);
  assert.match(html, /Não mostre senhas, dados pessoais ou conteúdo confidencial/);
  assert.match(pagina, /if \(!elConfirmarFreeTier\.checked\)/);
  assert.match(pagina, /elConfirmarFreeTier\.checked = false/, 'a confirmação não fica reaproveitada entre sessões');
  assert.match(pagina, /cobrança depende do nível real do projeto/);
});

test('Live 1.0: captura não bloqueia a interface, gravação é explícita e o setup tem prazo', () => {
  const publico = path.join(__dirname, '..', 'src', 'site', 'publico');
  const pagina = fs.readFileSync(path.join(publico, 'aovivo.js'), 'utf8');
  const motor = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', 'publico', 'web-base.js'), 'utf8');
  assert.match(pagina, /createScriptProcessor\(2048, 1, 1\)/, 'blocos menores reduzem a espera no envio de áudio');
  assert.match(pagina, /tela\.toBlob\(/, 'a codificação do quadro é assíncrona');
  assert.match(pagina, /quadroPendente/, 'não acumula codificações de quadros');
  assert.doesNotMatch(pagina, /tela\.toDataURL\(/, 'não codifica JPEG de forma síncrona');
  assert.match(pagina, /new window\.MediaRecorder\(fluxoGravacao/, 'a gravação só é criada pelo botão');
  assert.match(pagina, /microfone\.stream\.getAudioTracks\(\)/, 'inclui o microfone já autorizado no vídeo gravado');
  assert.match(pagina, /window\.GeminiApp[\s\S]*Gravação enviada ao app/, 'usa o caminho de Downloads do app Android');
  assert.match(motor, /setTimeout\(\(\) => ctrl\.abort\(\), 15000\)/, 'a descoberta/token não pode ficar pendurada indefinidamente');
  assert.match(motor, /signal: ctrl\.signal/, 'o prazo cancela a requisição de rede');
});

test('v0.105.0: a voz ao vivo — o som vai em PCM de 16 kHz, volta de 24 kHz, as mensagens da Live API e o token na URL (nunca a chave)', () => {
  const AV = require('../src/site/publico/aovivo-nucleo');
  // 48 kHz -> 16 kHz: um terço das amostras, sem estourar
  const tom = new Float32Array(4800).map((_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000));
  const pcm = AV.floatParaPcm16(tom, 48000);
  assert.equal(pcm.length, 1600);
  assert.ok(Math.max(...pcm) <= 32767 && Math.min(...pcm) >= -32768 && Math.max(...pcm) > 20000);
  assert.deepEqual([...AV.floatParaPcm16(new Float32Array([2, -2, 0.5]), 16000)], [32767, -32768, 16384], 'satura sem virar do avesso');
  assert.equal(AV.floatParaPcm16(null, 48000).length, 0);
  assert.equal(AV.floatParaPcm16(tom, 0).length, 0);
  // ida e volta: PCM16 -> base64 -> bytes -> Float32
  const b64 = AV.audioParaMandar(tom, 48000);
  const volta = AV.pcm16ParaFloat(AV.bytesDeBase64(b64));
  assert.equal(volta.length, 1600);
  assert.ok(Math.abs(volta[100] - pcm[100] / 0x8000) < 1e-6);
  assert.equal(AV.bytesDeBase64('não é base64!').length, 0);
  assert.equal(AV.bytesDeBase64({}).length, 0);
  // o modelo ao vivo da chave (bidiGenerateContent), o estável e o maior primeiro
  const catalogoLive = [
    { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.1-flash-live-preview', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-4-live', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-live-1', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/gemini-live-misterioso', supportedGenerationMethods: ['bidiGenerateContent'] },
    { name: 'models/evil/../x', supportedGenerationMethods: ['bidiGenerateContent'] },
  ];
  assert.equal(AV.escolherModeloAoVivo(catalogoLive), 'gemini-4-live', 'prefere o modelo elegível ao Free Tier e não presume custo de nomes desconhecidos');
  assert.equal(AV.escolherModeloAoVivo(catalogoLive, { permitirPago: true }), 'gemini-4-live', 'mesmo com permissão, o elegível ao Free Tier tem prioridade');
  assert.equal(AV.escolherModeloAoVivo([{ name: 'models/gemini-live-1', supportedGenerationMethods: ['bidiGenerateContent'] }]), '', 'não ativa modelo pago sem permissão');
  assert.equal(AV.escolherModeloAoVivo([{ name: 'models/gemini-live-1', supportedGenerationMethods: ['bidiGenerateContent'] }], { permitirPago: true }), 'gemini-live-1');
  assert.deepEqual(AV.modelosAoVivo(catalogoLive).desconhecidos.map((m) => m.nome), ['gemini-live-misterioso'], 'um modelo Live fora da tabela de preços do Google continua desconhecido, não é presumido gratuito');
  assert.equal(AV.escolherModeloAoVivo([{ name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] }]), '');
  assert.equal(AV.escolherModeloAoVivo('x'), '');
  // a URL só com o token (de uso único), na versão da API em que ele foi feito
  assert.equal(AV.enderecoDoSocket('auth_tokens/abc123def456'), 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=auth_tokens%2Fabc123def456');
  assert.match(AV.enderecoDoSocket('auth_tokens/abc123def456', 'v1alpha'), /\.v1alpha\.GenerativeService/);
  for (const ruim of ['', 'curto', 'a b c d e f g h', 'x'.repeat(600), 'tok&en=1234567', null]) assert.equal(AV.enderecoDoSocket(ruim), '', String(ruim));
  assert.equal(AV.enderecoDoSocket('auth_tokens/abc123def456', 'v9'), '');
  const t = AV.pedidoDeToken(Date.UTC(2026, 11, 22, 12, 0, 0));
  assert.deepEqual(t, { uses: 1, expireTime: '2026-12-22T12:30:00.000Z', newSessionExpireTime: '2026-12-22T12:01:00.000Z' });
  // as mensagens
  const setup = AV.mensagemDeSetup({ modelo: 'gemini-4-live', sistema: 'extra\u202e' });
  assert.equal(setup.setup.model, 'models/gemini-4-live');
  assert.deepEqual(setup.setup.generationConfig, { responseModalities: ['AUDIO'] });
  assert.equal(setup.setup.systemInstruction.parts[0].text, `${AV.INSTRUCAO}\n\nextra`);
  assert.deepEqual([setup.setup.inputAudioTranscription, setup.setup.outputAudioTranscription], [{}, {}]);
  assert.throws(() => AV.mensagemDeSetup({ modelo: '../x' }), /modelo ao vivo inválido/);
  assert.deepEqual(AV.mensagemDeAudio('AAAA'), { realtimeInput: { audio: { data: 'AAAA', mimeType: 'audio/pcm;rate=16000' } } });
  assert.deepEqual(AV.mensagemDeQuadro('/9j/'), { realtimeInput: { video: { data: '/9j/', mimeType: 'image/jpeg' } } });
  assert.throws(() => AV.mensagemDeQuadro(''), /quadro inválido/);
  assert.deepEqual(AV.mensagemDeTexto('  oi\u200b  '), { realtimeInput: { text: 'oi' } });
  assert.throws(() => AV.mensagemDeTexto('   '), /texto vazio/);
  // o que o Google manda
  assert.equal(AV.lerMensagem({ setupComplete: {} }).pronto, true);
  const r = AV.lerMensagem({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: b64 } }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { text: 'x' }] }, outputTranscription: { text: 'Olá!' }, inputTranscription: { text: 'oi\u202e' }, turnComplete: true } });
  assert.equal(r.audios.length, 1);
  assert.equal(r.audios[0].length, 3200);
  assert.deepEqual([r.daIA, r.daPessoa, r.terminou, r.interrompido], ['Olá!', 'oi', true, false]);
  assert.equal(AV.lerMensagem({ serverContent: { interrupted: true } }).interrompido, true);
  assert.equal(AV.lerMensagem({ goAway: { timeLeft: '10s' } }).saindo, true);
  assert.equal(AV.lerMensagem({ error: { message: 'quota' } }).erro, 'quota');
  for (const ruim of [null, 'x', [], { serverContent: 'x' }, { serverContent: { modelTurn: { parts: 'x' } } }]) assert.deepEqual(AV.lerMensagem(ruim).audios, []);
});
