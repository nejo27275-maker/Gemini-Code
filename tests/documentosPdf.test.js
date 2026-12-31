'use strict';
// v0.116.0: o leitor de PDF (src/documentos/pdf.js, letras.js e cifras.js), com arquivos montados aqui (tests/fixtures/documentosFalsos.js):
// as letras no lugar certo, as compressões, a tabela comprimida, o PDF atualizado por cima, o quebrado, o com senha e o hostil.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { abrirPdf } = require('../src/documentos/pdf');
const cifras = require('../src/documentos/cifras');
const F = require('./fixtures/documentosFalsos');
const { sorteio } = require('./sorteio');
const { trabalhado } = require('./trabalho');

const FONTE = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
/** Os objetos de um PDF de uma página com estas instruções. `fontes`: { F2: '<< ... >>' }; `mais`: outros objetos; `pagina`: o que mais vai na página. */
const pagina = (instrucoes, { dic = '', recursos = '', pagina: extra = '', mais = [] } = {}) => [
  [1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Count 1 /Kids [3 0 R] >>'],
  [3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> ${recursos} >> ${extra} >>`],
  [4, F.fluxoPdf(dic, instrucoes)], [5, FONTE], ...mais];
const texto = (objetos, opcoes) => abrirPdf(F.montarPdf(objetos, '/Root 1 0 R', opcoes)).pagina(1).texto;
const cerca = (...linhas) => `BT /F1 12 Tf ${linhas.join(' ')} ET`;

test('PDF: o espaço entre as palavras, a quebra de linha e o parágrafo saem das posições', () => {
  // cada palavra desenhada no seu lugar, o espaço feito por um recuo dentro da palavra, e uma coluna de valores
  assert.equal(texto(pagina(cerca('1 0 0 1 50 700 Tm (Valor) Tj', '1 0 0 1 200 700 Tm (R$ 10,00) Tj', '1 0 0 1 50 686 Tm [(Des) 10 (conto) -300 (de) -300 (5%)] TJ',
    '1 0 0 1 50 640 Tm (Outro par\\341grafo) Tj'))), 'Valor   R$ 10,00\nDesconto de 5%\n\nOutro parágrafo');
  // um recuo grande dentro do mesmo pedaço é outra coluna
  assert.equal(texto(pagina(cerca('50 700 Td [(Valor) -8000 (10,00)] TJ'))), 'Valor   10,00');
  // os outros jeitos de andar de linha: T*, ' e "
  assert.equal(texto(pagina(cerca('50 700 Td 14 TL (um) Tj T* (dois) Tj (tr\\352s) \' 0 0 (quatro) " 0 -14 TD (cinco) Tj'))), 'um\ndois\ntrês\nquatro\ncinco');
  // a escala e o lugar do desenho inteiro (cm), guardados e devolvidos por q e Q
  assert.equal(texto(pagina(`q 0.1 0 0 0.1 0 0 cm ${'BT /F1 120 Tf 1 0 0 1 500 7000 Tm (Meio) Tj 1 0 0 1 780 7000 Tm (dia) Tj ET'} Q BT /F1 12 Tf 1 0 0 1 110 700 Tm (e meia) Tj ET`)), 'Meio dia e meia');
  // o espaço a mais em cada branco (Tw), em cada letra (Tc) e a letra alargada (Tz) contam para saber onde a palavra acaba
  assert.equal(texto(pagina(cerca('20 Tw 1 0 0 1 50 700 Tm (a b) Tj 0 Tw 1 0 0 1 88 700 Tm (cd) Tj'))), 'a bcd');
  assert.equal(texto(pagina(cerca('10 Tc 1 0 0 1 50 700 Tm (ab) Tj 0 Tc 1 0 0 1 82 700 Tm (cd) Tj'))), 'abcd');
  assert.equal(texto(pagina(cerca('300 Tz 1 0 0 1 50 700 Tm (ab) Tj 100 Tz 1 0 0 1 86 700 Tm (cd) Tj'))), 'abcd');
  // o expoente (Ts) fica na mesma linha
  assert.equal(texto(pagina(cerca('50 700 Td (m) Tj 4 Ts (2) Tj 0 Ts ( de area) Tj'))), 'm2 de area');
  // o negrito de mentira (o mesmo texto de novo, um tiquinho ao lado) não dobra a palavra
  assert.equal(texto(pagina(cerca('1 0 0 1 50 700 Tm (Total) Tj', '1 0 0 1 50.4 700 Tm (Total) Tj'))), 'Total');
  // os brancos no começo de um pedaço não são o lugar da palavra
  assert.equal(texto(pagina(cerca('1 0 0 1 50 700 Tm (Nome) Tj', '1 0 0 1 50 700 Tm (      : Ana) Tj'))), 'Nome : Ana');
  // uma página virada lê igual
  assert.equal(texto(pagina(cerca('0 1 -1 0 100 50 Tm (De lado) Tj', '0 1 -1 0 114 50 Tm (segunda linha) Tj'), { pagina: '/Rotate 90' })), 'De lado\nsegunda linha');
});

test('PDF: as letras de cada fonte: com mapa, sem mapa, compostas, trocadas, ligadas e as que ninguém lê', () => {
  const mapa = (t) => F.fluxoPdf('', `/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange ${t} endcmap end`);
  // dois bytes por letra, com o mapa que vem dentro (uma por uma, em faixa e em lista)
  const composta = [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+Calibri /Encoding /Identity-H /ToUnicode 7 0 R /DescendantFonts [8 0 R] >>'],
    [7, mapa('2 beginbfchar <0001> <00C7> <0002> <0066006C> endbfchar 2 beginbfrange <0010> <0012> <0061> <0020> <0021> [<00E3> <006F>] endbfrange')],
    [8, '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ABCDEF+Calibri /DW 500 /W [1 [600] 16 18 520] >>']];
  assert.equal(texto(pagina('BT /F2 12 Tf 50 700 Td <0001001000200021> Tj <00020012> Tj ET', { mais: composta })), 'Çaãoflc');
  // a largura de cada letra (uma lista a partir de um código, uma para a faixa toda, ou a de todas) diz onde a palavra acaba
  const larga = (w, x) => texto(pagina(`BT /F2 10 Tf 1 0 0 1 50 700 Tm <0001> Tj 1 0 0 1 ${x} 700 Tm <0010> Tj ET`, { mais: [composta[0], composta[1], [8, `<< /Type /Font /Subtype /CIDFontType2 /DW 2000 ${w} >>`]] }));
  assert.deepEqual([larga('/W [1 [600]]', 56.5), larga('/W [1 [600]]', 61), larga('/W [1 9 900]', 59.5), larga('/W [1 9 900]', 63), larga('', 70), larga('', 74)], ['Ça', 'Ç a', 'Ça', 'Ç a', 'Ça', 'Ç a']);
  // uma faixa comprida (o chinês de uma fonte inteira), e o código que ficou de fora dela
  const faixa = [composta[0], [7, mapa('1 beginbfrange <0100> <0FFF> <4E00> endbfrange')], composta[2]];
  const daFaixa = abrirPdf(F.montarPdf(pagina('BT /F2 12 Tf 50 700 Td <01000101> Tj <1000> Tj <00FF> Tj <0FFF> Tj ET', { mais: faixa }), '/Root 1 0 R')).pagina(1);
  assert.deepEqual([daFaixa.texto, daFaixa.mudas], ['\u4e00\u4e01 \u5cff', 2], 'e o lugar das duas que ninguém lê fica em branco');
  // uma fonte desenhada no próprio PDF (Type3), com a escala dela
  const t3 = (x) => texto(pagina(`BT /F2 10 Tf 1 0 0 1 50 700 Tm (A) Tj 1 0 0 1 ${x} 700 Tm (A) Tj ET`, { mais: [[6, '<< /Type /Font /Subtype /Type3 /FontMatrix [0.01 0 0 0.01 0 0] /FirstChar 65 /Widths [80] /Encoding << /Differences [65 /A] >> >>']] }));
  assert.deepEqual([t3(58.2), t3(62)], ['AA', 'A A']);
  // uma letra por byte, com as trocas de /Differences pelos nomes do PostScript
  const trocada = [[6, '<< /Type /Font /Subtype /Type1 /BaseFont /Arial /Encoding << /BaseEncoding /WinAnsiEncoding /Differences [65 /ccedilla /atilde /uni00F5 /fi /Euro] >> >>']];
  assert.equal(texto(pagina('BT /F2 12 Tf 50 700 Td (ABCDE) Tj ET', { mais: trocada })), 'çãõfi€');
  // a fonte Symbol tem as letras gregas e os sinais de conta; a de figuras vira um marcador; e as codificações do Mac e do PostScript
  const com = (fonte, t) => texto(pagina(`BT /F2 12 Tf 50 700 Td (${t}) Tj ET`, { mais: [[6, `<< /Type /Font /Subtype /Type1 ${fonte} >>`]] }));
  assert.equal(com('/BaseFont /Symbol', 'a = \\270 p \\263 2'), 'α = ÷ π ≥ 2');
  assert.equal(com('/BaseFont /ZapfDingbats', '4'), '•');
  assert.equal(com('/BaseFont /Arial /Encoding /MacRomanEncoding', 'a\\215\\213o'), 'ação');
  assert.equal(com('/BaseFont /Arial /Encoding /StandardEncoding', "\\341\\256 '"), 'Æfi ’');
  // o texto escrito com os sinais da linguagem: um, dois e três números, a barra, o parêntese e a linha que continua embaixo
  assert.equal(com('/BaseFont /Arial', 'a\\053b\\53c \\(d\\) \\\\ e\\\nf\\\r\ng (h)'), 'a+b+c (d) \\ efg (h)');
  assert.equal(texto(pagina(cerca('50 700 Td <416> Tj <4 2 4 3> Tj'))), 'A`BC', 'em hexadecimal, com um número faltando no fim');
  // o texto certo que o programa deixou escrito ao lado (ActualText) vale mais que as letras desenhadas
  assert.equal(texto(pagina(cerca('50 700 Td /Span << /ActualText (a\\347\\343o) >> BDC (xyz) Tj EMC ( certa) Tj'))), 'ação certa');
  // uma fonte sem mapa nenhum: ninguém sabe que letra é, e o leitor diz quantas ficaram mudas em vez de inventar
  const muda = [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+Rara /Encoding /Identity-H /DescendantFonts [7 0 R] >>'], [7, '<< /Type /Font /Subtype /CIDFontType0 >>']];
  const p = abrirPdf(F.montarPdf(pagina('BT /F2 12 Tf 50 700 Td <000100020003> Tj ET', { mais: muda }), '/Root 1 0 R')).pagina(1);
  assert.deepEqual([p.texto, p.mudas], ['', 3]);
  // os invisíveis e os que reordenam o texto saem
  const invisivel = [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /ToUnicode 7 0 R /DescendantFonts [8 0 R] >>'],
    [7, mapa('4 beginbfchar <0001> <0061> <0002> <202E> <0003> <200B> <0004> <0062> endbfchar')], [8, '<< /Type /Font /Subtype /CIDFontType2 /DW 500 >>']];
  assert.equal(texto(pagina('BT /F2 12 Tf 50 700 Td <0001000200030004> Tj ET', { mais: invisivel })), 'ab');
});

/** Pedaços de texto, cada um com o tamanho e o lugar dele (cada letra tem metade do tamanho de largura). `f`: a fonte (F1 ou F2). */
const pedacos = (lista) => `BT ${lista.map(([t, tam, x, y, f = 'F1']) => `/${f} ${tam} Tf 1 0 0 1 ${x} ${y} Tm (${t}) Tj`).join(' ')} ET`;

test('PDF: o expoente, o índice, o número da nota e os centavos do folheto ficam na linha deles', () => {
  const le = (...lista) => texto(pagina(pedacos(lista)));
  assert.equal(le(['x', 12, 50, 700], ['2', 8, 56, 704], [' + 1', 12, 60, 700]), 'x² + 1');
  assert.equal(le(['H', 12, 50, 700], ['2', 8, 56, 697], ['O', 12, 60, 700]), 'H₂O');
  assert.equal(le(['a', 12, 50, 700], ['i', 8, 56, 697], ['2', 8, 56, 705], [' = b', 12, 60, 700]), 'a_i² = b', 'um embaixo do outro');
  assert.equal(le(['e', 12, 50, 700], ['x+1', 8, 56, 705], [' > 0', 12, 68, 700]), 'e^(x+1) > 0');
  assert.equal(le(['10', 12, 50, 700], ['-', 7, 62, 704], ['8', 7, 65.5, 704], [' m', 12, 69, 700]), '10⁻⁸ m', 'em dois pedaços');
  // o que o português escreve assim: 1º, 2ªs, nº; a marca; a nota do texto e a nota no pé da página
  assert.equal(le(['1', 12, 50, 700], ['o', 8, 56, 704], [' lugar', 12, 60, 700]), '1º lugar');
  assert.equal(le(['2', 12, 50, 700], ['as', 8, 56, 704], [' vias', 12, 64, 700]), '2ªs vias');
  assert.equal(le(['the 5', 12, 50, 700], ['th', 8, 80, 704], [' day', 12, 88, 700]), 'the 5th day');
  assert.equal(le(['Marca', 12, 50, 700], ['TM', 7, 80, 704], [' nova', 12, 87, 700]), 'Marca™ nova');
  assert.equal(le(['aluguel', 12, 50, 700], ['1', 7, 92, 704.5], [' mensal', 12, 95.5, 700], ['1', 6, 50, 100.5], [' Lei 8.245', 9, 53, 97]), 'aluguel¹ mensal\n\n¹ Lei 8.245');
  assert.equal(le(['R$ 19', 30, 50, 700], ['99', 16, 125, 710], [' o quilo', 10, 141, 700]), 'R$ 19,99 o quilo');
  assert.equal(le(['R$ 19,', 30, 50, 700], ['99', 16, 140, 710]), 'R$ 19,99');
  // e o que não é: a letra enorme no começo de um texto, o marcador grande de uma lista, a linha de baixo de um título
  assert.equal(le(['E', 36, 50, 700], ['ra uma vez', 11, 68, 717]), 'E\nra uma vez');
  assert.equal(le(['\\225', 16, 50, 700], ['item um', 11, 60, 703]), '• item um');
  assert.equal(le(['A', 20, 50, 700], ['subt\\355tulo', 9, 50, 688]), 'A\nsubtítulo');
  assert.equal(le(['Total', 12, 50, 700], ['pago', 8, 120, 704]), 'Total   pago', 'longe dele, é outra coluna');
});

test('PDF: as fórmulas: a tabela que só a fonte tem, os sinais do LaTeX e das revistas, e as letras de matemática', () => {
  // o LaTeX não diz no PDF o que cada código é: quem diz é a fonte, na parte dela que não é cifrada
  const programa = (...pares) => F.fluxoPdf('/Filter /FlateDecode', zlib.deflateSync(Buffer.from(`%!PS-AdobeFont-1.0\n/Encoding 256 array\n0 1 255 {1 index exch /.notdef put} for\n${pares.map(([c, n]) => `dup ${c} /${n} put`).join('\n')}\nreadonly def\ncurrentfile eexec\ndup 65 /B put lixo`)));
  const daFonte = (nome, instrucoes, ...pares) => abrirPdf(F.montarPdf(pagina(instrucoes, { mais: [[6, `<< /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+${nome} /FontDescriptor 7 0 R >>`], [7, '<< /Type /FontDescriptor /FontFile 8 0 R >>'], [8, programa(...pares)]] }), '/Root 1 0 R')).pagina(1);
  const sinais = daFonte('CMSY10', pedacos([['x ', 10, 50, 700], ['2', 10, 60, 700, 'F2'], [' A, 7 ', 10, 66, 700], ['6', 10, 96, 700, 'F2'], ['= 3', 10, 96, 700]]), [50, 'element'], [54, 'negationslash']);
  assert.deepEqual([sinais.texto, sinais.contas], ['x ∈ A, 7 ≠ 3', 2], 'o risco do "diferente" vem antes do sinal');
  assert.equal(daFonte('CMEX10', 'BT /F2 12 Tf 50 700 Td (Xq\\020) Tj ET', [88, 'summationdisplay'], [113, 'radicalbigg'], [16, 'parenleftbig']).texto, '∑√(', 'os tamanhos do mesmo sinal');
  assert.equal(daFonte('Qualquer', 'BT /F2 12 Tf 50 700 Td (AZ) Tj ET', [65, 'Alpha']).texto, 'Α', 'o que ela não tem é mudo, e o que vem depois do "eexec" é cifrado');
  assert.equal(texto(pagina('BT /F2 12 Tf 50 700 Td (a) Tj ET', { mais: [[6, '<< /Type /Font /Subtype /Type1 /BaseFont /X /FontDescriptor 7 0 R >>'], [7, '<< /FontFile 8 0 R >>'], [8, F.fluxoPdf('', '%!PS\n/Encoding StandardEncoding def\neexec')]] })), 'a');
  // as revistas chamam o sinal pelo número dele na fonte do TeX, e o "igual" de "um quarto"
  const trocas = (nome, dif, t) => texto(pagina(`BT /F2 12 Tf 50 700 Td (${t}) Tj ET`, { mais: [[6, `<< /Type /Font /Subtype /Type1 /BaseFont /${nome} /Encoding << /Differences [${dif}] >> >>`]] }));
  assert.equal(trocas('ABCDEF+AdvMacMthSyN', '65 /C0 /C2 /onequarter /thorn', 'ABCD'), '−×=+');
  assert.equal(trocas('Arial', '65 /onequarter /thorn /C2', 'ABC'), '¼þ', 'numa fonte comum, são eles mesmos');
  // 𝑥 (a letra de matemática do Word) é um x
  const doWord = [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+CambriaMath /Encoding /Identity-H /ToUnicode 7 0 R >>'], [7, F.fluxoPdf('', 'begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <D835DC65> <0002> <D835DFCF> endbfchar endcmap')]];
  const w = abrirPdf(F.montarPdf(pagina('BT /F2 12 Tf 50 700 Td <00010002> Tj ET', { mais: doWord }), '/Root 1 0 R')).pagina(1);
  assert.deepEqual([w.texto, w.contas], ['x1', 2]);
});

/** Cada compressão que um PDF usa, feita aqui. */
const COMPRIMIR = {
  FlateDecode: (b) => zlib.deflateSync(b),
  ASCIIHexDecode: (b) => Buffer.from(`${b.toString('hex').replace(/(.{60})/g, '$1\n')}>`),
  RunLengthDecode(b) { // o que se repete vai uma vez só, com a conta
    const p = [];
    for (let i = 0; i < b.length;) {
      let n = 1;
      while (n < 128 && b[i + n] === b[i]) n++;
      if (n > 1) p.push(Buffer.from([257 - n, b[i]])); else { while (n < 100 && i + n < b.length && b[i + n] !== b[i + n - 1]) n++; p.push(Buffer.from([n - 1]), b.subarray(i, i + n)); }
      i += n;
    }
    return Buffer.concat([...p, Buffer.from([128]), Buffer.from('lixo')]);
  },
  ASCII85Decode(b) {
    let s = '';
    for (let i = 0; i < b.length; i += 4) {
      const x = b.subarray(i, i + 4);
      let v = 0;
      for (let k = 0; k < 4; k++) v = v * 256 + (x[k] || 0);
      const c = [];
      for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(33 + (v % 85))); v = Math.floor(v / 85); }
      s += x.length === 4 && c.join('') === '!!!!!' ? 'z' : c.join('').slice(0, x.length + 1);
    }
    return Buffer.from(`${s}~>`);
  },
  LZWDecode(b, cedo = 1) { // o de verdade: a tabela cresce, e o código passa de 9 para 10, 11 e 12 bits
    let bits = '';
    let tabela = new Map();
    let proximo = 258;
    let larg = 9;
    const por = (c) => { bits += c.toString(2).padStart(larg, '0'); };
    const codigo = (s) => (s.length === 1 ? s.charCodeAt(0) : tabela.get(s));
    por(256);
    let w = '';
    for (const c of b.toString('latin1')) {
      if (!w || tabela.has(w + c)) { w += c; continue; }
      por(codigo(w));
      tabela.set(w + c, proximo++);
      const n = proximo - 1 + cedo;
      larg = n >= 2048 ? 12 : n >= 1024 ? 11 : n >= 512 ? 10 : 9;
      if (proximo === 4094) { por(256); tabela = new Map(); proximo = 258; larg = 9; }
      w = c;
    }
    if (w) por(codigo(w));
    por(257);
    return Buffer.from((bits.match(/.{1,8}/g) || []).map((x) => parseInt(x.padEnd(8, '0'), 2)));
  },
};
/** Cada linha guardada como a diferença para a do lado, a de cima ou as duas (os "preditores" do PNG, um diferente por linha) ou do TIFF. */
function comPreditor(b, larg, tiff) {
  const linhas = [];
  for (let l = 0; l * larg < b.length; l++) {
    const de = (x, y) => (x < 0 || y < 0 ? 0 : b[y * larg + x] || 0);
    const tipo = tiff ? 1 : l % 5;
    const linha = Array.from({ length: larg }, (_, x) => {
      const [a, c, d] = [de(x - 1, l), de(x, l - 1), de(x - 1, l - 1)];
      const q = a + c - d;
      const perto = [a, c, d].reduce((m, v) => (Math.abs(q - v) < Math.abs(q - m) ? v : m));
      return (de(x, l) - [0, a, c, (a + c) >> 1, perto][tipo]) & 255;
    });
    linhas.push(Buffer.from(tiff ? linha : [tipo, ...linha]));
  }
  return Buffer.concat(linhas);
}

test('PDF: as compressões, sozinhas e uma dentro da outra, a tabela comprimida e a atualização por cima', () => {
  const certo = cerca('50 700 Td 14 TL', ...Array.from({ length: 40 }, (_, i) => `(Linha ${i} do contrato) Tj T*`));
  const esperado = texto(pagina(certo));
  assert.equal(esperado.split('\n').length, 40);
  for (const [nome, fazer] of Object.entries(COMPRIMIR)) assert.equal(texto(pagina(fazer(Buffer.from(certo)), { dic: `/Filter /${nome}` })), esperado, nome);
  assert.equal(texto(pagina(COMPRIMIR.ASCII85Decode(COMPRIMIR.FlateDecode(Buffer.from(certo))), { dic: '/Filter [/ASCII85Decode /FlateDecode]' })), esperado, 'duas');
  const comprido = cerca('50 700 Td 14 TL', ...Array.from({ length: 900 }, (_, i) => `(Item ${i * 7919 % 1000}: ${(i * 104729).toString(36)}) Tj T*`));
  const doComprido = texto(pagina(comprido));
  for (const cedo of [1, 0]) assert.equal(texto(pagina(COMPRIMIR.LZWDecode(Buffer.from(comprido), cedo), { dic: `/Filter /LZWDecode /DecodeParms << /EarlyChange ${cedo} >>` })), doComprido, `LZW com a tabela cheia, ${cedo}`);
  for (const [n, tiff] of [[15, false], [2, true]]) assert.equal(texto(pagina(zlib.deflateSync(comPreditor(Buffer.from(certo), 31, tiff)), { dic: `/Filter /FlateDecode /DecodeParms << /Predictor ${n} /Columns 31 >>` })), esperado, `preditor ${n}`);
  assert.equal(texto(pagina(certo), { comprimida: true }), esperado, 'a tabela e os objetos comprimidos (PDF 1.5)');
  // quem diz qual é a versão que vale é a tabela, e não o lugar no arquivo (só um arquivo sem tabela é varrido)
  const velha = `4 0 obj\n<< /Length 40 >>\nstream\n${cerca('50 700 Td (Versao velha) Tj')}\nendstream\nendobj\n`;
  for (const comprimida of [false, true]) assert.equal(texto(pagina(cerca('50 700 Td (Versao certa) Tj')), { comprimida, sobra: velha }), 'Versao certa', `comprimida: ${comprimida}`);
  // um PDF salvo por cima: vale a versão nova da página, e a velha continua no arquivo
  const antes = F.montarPdf(pagina(cerca('50 700 Td (Rascunho) Tj')), '/Root 1 0 R');
  const depois = F.montarPdf([[4, F.fluxoPdf('', cerca('50 700 Td (Assinado) Tj'))]], '/Root 1 0 R', { antes });
  assert.ok(depois.includes('Rascunho'));
  assert.equal(abrirPdf(depois).pagina(1).texto, 'Assinado');
});

test('PDF: o desenho dentro do desenho, a imagem no meio das instruções, os campos preenchidos e o scanner', () => {
  const forma = [[6, F.fluxoPdf('/Type /XObject /Subtype /Form /BBox [0 0 100 100] /Matrix [1 0 0 1 100 -20] /Resources << /Font << /F1 5 0 R >> >>', cerca('50 700 Td (dentro) Tj'))]];
  assert.equal(texto(pagina(`${cerca('50 680 Td (fora) Tj')} /X6 Do ${cerca('50 660 Td (depois) Tj')}`, { recursos: '/XObject << /X6 6 0 R >>', mais: forma })), 'fora   dentro\ndepois', 'no lugar que a matriz dele diz');
  // os bytes de uma imagem podem parecer instruções: são pulados até o fim dela
  assert.equal(texto(pagina(`${cerca('50 700 Td (antes) Tj')} BI /W 4 /H 1 /BPC 8 /CS /G ID (Tj ET\nEI ${cerca('50 680 Td (depois) Tj')}`)), 'antes\ndepois');
  const formulario = [[6, '<< /Type /Annot /Subtype /Widget /FT /Tx /T (nome) /V (Jo\\343o da Silva) /Parent 8 0 R >>'], [7, '<< /Type /Annot /Subtype /Widget /FT /Btn /T (aceito) /AS /Sim /V /Sim >>'], [8, '<< /T (contratante) >>'], [9, '<< /Type /Annot /Subtype /Widget /FT /Tx /T (vazio) >>']];
  assert.equal(texto(pagina(cerca('50 700 Td (Ficha) Tj'), { pagina: '/Annots [6 0 R 7 0 R 9 0 R]', mais: formulario })), 'Ficha\n\nCampos preenchidos:\n- contratante.nome: João da Silva\n- aceito: marcado');
  const p = abrirPdf(F.pdf(['Capa', null], { titulo: 'Relatório — 2026' }));
  assert.deepEqual([p.total, p.titulo, p.pagina(1).texto, p.pagina(2).texto, p.pagina(2).imagens, p.pagina(9).texto], [2, 'Relatório — 2026', 'Capa', '', 1, '']);
});

test('PDF com senha: RC4 de 40 e de 128, AES de 128 e os dois de 256 abrem com a de abrir ou a do dono; sem ela, dizem que precisam', () => {
  for (const jeito of ['rc4-40', 'rc4', 'aes128', 'aes128-aberto', 'aes256-antigo', 'aes256']) {
    const b = F.pdf(['Segredo: ação', null], { titulo: 'Cofre', senha: { jeito, senha: 'abre-1', dono: 'chefe-2' } });
    assert.ok(!b.includes('Cofre') && !b.includes('Segredo'), jeito);
    for (const senha of ['abre-1', 'chefe-2']) { const p = abrirPdf(b, { senha }); assert.deepEqual([p.titulo, p.pagina(1).texto, p.pagina(2).imagens], ['Cofre', 'Segredo: ação', 1], `${jeito} ${senha}`); }
    assert.throws(() => abrirPdf(b), (e) => e.codigo === 'senha' && e.message === 'o PDF tem senha', jeito);
    assert.throws(() => abrirPdf(b, { senha: 'Abre-1' }), (e) => e.codigo === 'senha-errada' && !e.message.includes('Abre'), jeito);
    // só a cópia bloqueada: o PDF abre para todo mundo sem pedir nada, e aqui também
    assert.equal(abrirPdf(F.pdf(['Pode ler'], { senha: { jeito, senha: '', dono: 'chefe-2' } })).pagina(1).texto, 'Pode ler', jeito);
  }
  // nos de 256, a senha pode ter qualquer letra, e quem digita o "ç" com o acento à parte abre igual; nos outros, as letras do português
  for (const jeito of ['aes256-antigo', 'aes256']) assert.equal(abrirPdf(F.pdf(['Oi'], { senha: { jeito, senha: 'ação🔑', dono: 'x' } }), { senha: 'ação🔑'.normalize('NFD') }).pagina(1).texto, 'Oi', jeito);
  assert.equal(abrirPdf(F.pdf(['Oi'], { senha: { jeito: 'rc4', senha: 'ação', dono: 'x' } }), { senha: 'ação' }).pagina(1).texto, 'Oi');
  // a geração do objeto (um arquivo salvo muitas vezes) entra na conta da chave dele
  for (const jeito of ['rc4', 'aes128', 'aes256']) assert.equal(abrirPdf(F.pdf(['Salvo de novo'], { titulo: 'T', senha: { jeito, senha: 's', ger: 300 } }), { senha: 's' }).pagina(1).texto, 'Salvo de novo', jeito);
  // a proteção que só o programa de uma empresa abre
  const outra = F.montarPdf([...pagina(cerca('(x) Tj')), [9, '<< /Filter /EmpresaX /V 1 /R 3 >>']], '/Root 1 0 R /Encrypt 9 0 R');
  assert.throws(() => abrirPdf(outra), (e) => e.codigo === 'protegido');
});

test('PDF com senha: as contas daqui (que rodam no navegador) dão o mesmo que as do Node', () => {
  const sorte = sorteio(116);
  const bytes = (n) => Buffer.from(Array.from({ length: n }, () => Math.floor(sorte() * 256)));
  for (let i = 0; i < 60; i++) {
    const dado = bytes(Math.floor(sorte() * 600));
    for (const bits of [384, 512]) assert.deepEqual(Buffer.from(cifras.sha512(dado, bits)), crypto.createHash(`sha${bits}`).update(dado).digest());
    for (const tam of [16, 32]) {
      const [chave, iv] = [bytes(tam), bytes(16)];
      const c = crypto.createCipheriv(`aes-${tam * 8}-cbc`, chave, iv);
      const cifrado = Buffer.concat([c.update(dado), c.final()]);
      assert.deepEqual(Buffer.from(cifras.decifrar(chave, 'nada', 1, 0, dado)), dado);
      assert.deepEqual(Buffer.from(cifras.aesDecifrar(chave, iv, cifrado)).subarray(0, dado.length), dado, `AES-${tam * 8}`);
      assert.deepEqual(Buffer.from(cifras.aesDecifrar(chave, iv, Buffer.concat([cifrado, bytes(5)]))).subarray(0, dado.length), dado, 'com sobra no fim');
    }
  }
  // o exemplo publicado do RC4 (RFC 6229 usa outro formato; este é o "Key"/"Plaintext" de sempre)
  assert.equal(Buffer.from(cifras.rc4(Buffer.from('Key'), Buffer.from('Plaintext'))).toString('hex'), 'bbf316e8d940af0ad3');
});

test('PDF estragado: a tabela quebrada, o lixo na frente e o arquivo cortado ainda leem o que dá', () => {
  const b = F.pdf(['Página um', 'Página dois'], { titulo: 'Inteiro' });
  const s = b.toString('latin1');
  const ler = (x) => { const p = abrirPdf(Buffer.from(x, 'latin1')); return [p.total, p.pagina(1).texto, p.pagina(2).texto]; };
  const certo = [2, 'Página um', 'Página dois'];
  assert.deepEqual(ler(s.replace(/startxref\s+\d+/, 'startxref\n7')), certo, 'aponta para o lugar errado');
  assert.deepEqual(ler(s.slice(0, s.lastIndexOf('xref\n0'))), certo, 'sem a tabela nem o fim');
  assert.deepEqual(ler(s.replace(/\d{10} 00000 n/g, '0000000001 00000 n')), certo, 'todas as posições erradas');
  assert.deepEqual(ler(`HTTP/1.1 200 OK\r\n\r\n${s}`), certo, 'com lixo antes do começo');
  assert.deepEqual(ler(s.replace(/\/Length \d+/g, '/Length 3')), certo, 'com o tamanho dos fluxos errado');
  assert.throws(() => abrirPdf(b.subarray(0, 400)), (e) => e.codigo === 'estragado');
  assert.throws(() => abrirPdf(Buffer.from('isto é um texto')), (e) => e.codigo === 'nao-e');
  assert.throws(() => abrirPdf(Buffer.from('%PDF-1.7\n')), (e) => e.codigo === 'estragado');
});

test('PDF hostil: o que se repete para sempre, o que se abre dentro de si e o que promete demais não travam', () => {
  const ligeiro = (nome, fazer, ms = 1500) => { const t = trabalhado(); const r = fazer(); assert.ok(trabalhado() - t < ms, `${nome}: ${trabalhado() - t} ms`); return r; };
  const tenta = (b) => { try { const p = abrirPdf(b); return Array.from({ length: Math.min(3, p.total) }, (_, i) => p.pagina(i + 1).texto).join('|'); } catch (e) { assert.ok(e.codigo, e.stack); return e.codigo; } };
  const monta = (obj) => F.montarPdf(obj, '/Root 1 0 R');
  const casos = {
    'páginas que se contêm': () => monta([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Count 9 /Kids [2 0 R 3 0 R] >>'], [3, '<< /Type /Pages /Kids [2 0 R 3 0 R] >>']]),
    'um objeto que é ele mesmo': () => monta([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '2 0 R']]),
    'um desenho que se desenha': () => monta(pagina('/X6 Do /X6 Do /X6 Do', { recursos: '/XObject << /X6 6 0 R >>', mais: [[6, F.fluxoPdf('/Type /XObject /Subtype /Form /Resources << /XObject << /X6 6 0 R >> >>', '/X6 Do /X6 Do /X6 Do')]] })),
    'desenhos que se multiplicam': () => monta(pagina('/X6 Do '.repeat(30), { recursos: '/XObject << /X6 6 0 R >>', mais: Array.from({ length: 11 }, (_, i) => [6 + i, F.fluxoPdf(`/Type /XObject /Subtype /Form /Resources << /XObject << /X${7 + i} ${7 + i} 0 R >> >>`, `/X${7 + i} Do `.repeat(30))]) })),
    'um desenho pesado, repetido cem mil vezes': () => monta(pagina('/X6 Do '.repeat(100000), { recursos: '/XObject << /X6 6 0 R >>', mais: [[6, F.fluxoPdf('/Type /XObject /Subtype /Form /Filter /FlateDecode', zlib.deflateSync(Buffer.from(`(${'a'.repeat(3 * 1048576)})`)))]] })),
    'uma página feita da mesma parte duzentas vezes': () => monta(pagina(zlib.deflateSync(Buffer.alloc(30 * 1048576, 32)), { dic: '/Filter /FlateDecode' }).map(([n, x]) => [n, n === 3 ? x.replace('/Contents 4 0 R', `/Contents [${'4 0 R '.repeat(200)}]`) : x])),
    'um milhão de espaços': () => monta(pagina(cerca(`50 700 Td (a${' '.repeat(390000)}b) Tj`))),
    'as larguras de seis bilhões de letras': () => monta(pagina('BT /F2 12 Tf 50 700 Td <0001> Tj ET', { mais: [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /DescendantFonts [7 0 R] >>'], [7, `<< /Type /Font /Subtype /CIDFontType2 /W [${'0 60000 500 '.repeat(100000)}] >>`]] })),
    'vinte mil faixas de letras para cada uma da página': () => monta(pagina(`BT /F2 12 Tf 50 700 Td <${'FFFE'.repeat(100000)}> Tj ET`, { mais: [[6, '<< /Type /Font /Subtype /Type0 /BaseFont /X /Encoding /Identity-H /ToUnicode 7 0 R >>'], [7, F.fluxoPdf('', `begincmap ${Array.from({ length: 20000 }, (_, i) => `1 beginbfrange <${(i * 2).toString(16).padStart(4, '0')}> <${(i * 2 + 1).toString(16).padStart(4, '0')}> <0061> endbfrange`).join(' ')}`)]] })),
    'duas mil vezes um campo de nome enorme': () => monta(pagina('', { pagina: `/Annots [${'6 0 R '.repeat(2000)}]`, mais: [[6, `<< /Subtype /Widget /FT /Tx /V (x) /T (${'n'.repeat(2000000)}) >>`]] })),
    'cem mil textos certos de um milhão de letras': () => monta(pagina('/Span /P1 BDC EMC '.repeat(100000), { recursos: '/Properties << /P1 6 0 R >>', mais: [[6, `<< /ActualText (${'t'.repeat(1000000)}) >>`]] })),
    'dois mil objetos comprimidos juntos, cada um com três milhões de letras': () => {
      const n = 2000;
      const indice = `${Array.from({ length: n }, (_, i) => `${100 + i} ${i}`).join(' ')} `;
      return monta(pagina('', { pagina: `/Annots [${Array.from({ length: n }, (_, i) => `${100 + i} 0 R`).join(' ')}]`, mais: [[6, F.fluxoPdf(`/Type /ObjStm /N ${n} /First ${indice.length} /Filter /FlateDecode`, zlib.deflateSync(Buffer.from(`${indice}${'('.repeat(3000000)}`)))]] })).toString('latin1').replace(/startxref\s+\d+/, 'startxref\n7'); // (sem a tabela, a varredura acha a caixa)
    },
    'cem mil objetos em hexadecimal sem fechar': () => Buffer.from(`%PDF-1.7\n${Array.from({ length: 100000 }, (_, i) => `${i} 0 obj < 41\n`).join('')}`),
    'cem mil objetos atrás de um comentário': () => Buffer.from(`%PDF-1.7\n${Array.from({ length: 100000 }, (_, i) => `${i} 0 obj %`).join('')}`),
    'cem fins de arquivo que não acabam': () => Buffer.concat([Buffer.from(`%PDF-1.7\n${'trailer << '.repeat(100)}`), Buffer.from('/A 1 '.repeat(2000000))]),
    'listas dentro de listas': () => monta(pagina(`${'['.repeat(200000)} TJ`)),
    'dicionários dentro de dicionários': () => monta([[1, `${'<< /A '.repeat(100000)}`], [2, '<< >>']]),
    'um tamanho de mentira': () => F.montarPdf([[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Count 999999999 /Kids [] >>']], '/Root 1 0 R /Size 99999999999'),
    'a tabela que aponta para ela mesma': () => { const b = monta(pagina(cerca('(x) Tj'))).toString('latin1'); const onde = /startxref\s+(\d+)/.exec(b)[1]; return Buffer.from(b.replace('/Root 1 0 R', `/Root 1 0 R /Prev ${onde}`), 'latin1'); },
    'cem mil textos sem fechar': () => Buffer.from(`%PDF-1.7\n${'1 0 obj ('.repeat(100000)}`),
    'cem mil objetos vazios': () => Buffer.from(`%PDF-1.7\n${Array.from({ length: 100000 }, (_, i) => `${i} 0 obj\n`).join('')}`),
  };
  for (const [nome, fazer] of Object.entries(casos)) { const x = fazer(); const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1'); ligeiro(nome, () => tenta(b), 4000); }
  // uma página que descompacta em 200 MB é recusada, e não vira memória
  const bomba = monta(pagina(zlib.deflateSync(Buffer.alloc(200 * 1024 * 1024, 32), { level: 9 }), { dic: '/Filter /FlateDecode' }));
  assert.ok(bomba.length < 1024 * 1024);
  assert.throws(() => ligeiro('a bomba', () => abrirPdf(bomba).pagina(1), 6000), (e) => e.codigo === 'grande');
});

test('PDF mexido ao acaso: três mil arquivos cortados, trocados e embaralhados, só com os nossos erros e sem demora', () => {
  const sorte = sorteio(20261231);
  const base = [F.pdf(['Contrato de aluguel\nCláusula 1', null, 'Fim'], { titulo: 'T' }), F.montarPdf(pagina(cerca('50 700 Td [(a) -300 (b)] TJ')), '/Root 1 0 R', { comprimida: true }),
    F.pdf(['Protegido'], { senha: { jeito: 'rc4', senha: '', dono: 'd' } }), F.pdf(['Protegido'], { senha: { jeito: 'aes128', senha: '', dono: 'd' } })];
  const t0 = trabalhado();
  let pior = 0;
  let lidos = 0;
  for (let n = 0; n < 3000; n++) {
    let b = Buffer.from(base[n % base.length]);
    const onde = () => Math.floor(sorte() * b.length);
    const jeito = Math.floor(sorte() * 4);
    if (jeito === 0) b = b.subarray(0, onde());
    else if (jeito === 1) for (let i = 0; i < 1 + sorte() * 30; i++) b[onde()] = Math.floor(sorte() * 256);
    else if (jeito === 2) { const a = onde(); b = Buffer.concat([b.subarray(0, a), b.subarray(a + Math.floor(sorte() * 300))]); } else { const a = onde(); const d = onde(); b = Buffer.concat([b.subarray(0, d), b.subarray(a, a + Math.floor(sorte() * 900)), b.subarray(d)]); }
    const t = trabalhado();
    try { const p = abrirPdf(b); for (let i = 1; i <= Math.min(p.total, 5); i++) p.pagina(i); lidos++; } catch (e) { assert.ok(e.codigo, `arquivo ${n}: ${e.stack}`); }
    pior = Math.max(pior, trabalhado() - t);
  }
  assert.ok(lidos > 1000, `${lidos} ainda abriram`);
  assert.ok(pior < 2000 && trabalhado() - t0 < 60000, `o pior levou ${pior} ms`);
});
