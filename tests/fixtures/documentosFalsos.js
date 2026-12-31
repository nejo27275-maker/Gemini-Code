'use strict';
// tests/fixtures/documentosFalsos.js (v0.116.0) — documentos pequenos montados aqui, byte por byte (nenhum é de ninguém): PDF com e sem
// texto, com páginas, com senha (RC4 e AES), e os do Word, Excel, PowerPoint, LibreOffice e EPUB, que são ZIPs.
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { crc32 } = require('../../src/crc32');

/** Um ZIP com { nome: conteúdo }. */
function zip(partes) {
  const locais = [];
  const indice = [];
  let onde = 0;
  for (const [nome, conteudo] of Object.entries(partes)) {
    const n = Buffer.from(nome);
    const cru = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo);
    const dado = nome === 'mimetype' ? cru : zlib.deflateRawSync(cru);
    const c = Buffer.alloc(26); // o que os dois cabeçalhos têm em comum
    c.writeUInt16LE(20, 0); c.writeUInt16LE(0x800, 2); c.writeUInt16LE(nome === 'mimetype' ? 0 : 8, 4); c.writeUInt16LE(0x21, 8);
    c.writeUInt32LE(crc32(cru), 10); c.writeUInt32LE(dado.length, 14); c.writeUInt32LE(cru.length, 18); c.writeUInt16LE(n.length, 22);
    const resto = Buffer.alloc(14);
    resto.writeUInt32LE(onde, 10);
    locais.push(Buffer.from('PK\u0003\u0004', 'latin1'), c, n, dado);
    indice.push(Buffer.from('PK\u0001\u0002\u0014\u0000', 'latin1'), c, resto, n);
    onde += 4 + 26 + n.length + dado.length;
  }
  const ind = Buffer.concat(indice);
  const fim = Buffer.alloc(22);
  fim.write('PK\u0005\u0006', 'latin1');
  fim.writeUInt16LE(Object.keys(partes).length, 8); fim.writeUInt16LE(Object.keys(partes).length, 10); fim.writeUInt32LE(ind.length, 12); fim.writeUInt32LE(onde, 16);
  return Buffer.concat([...locais, ind, fim]);
}

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const relacoes = (l) => `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.map(([id, tipo, alvo]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${tipo}" Target="${alvo}"/>`).join('')}</Relationships>`;
const NS_R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/** Um Word: cada item é um parágrafo; '# título', '- item' ou uma tabela (lista de linhas). */
function docx(itens, partes = {}) {
  const p = (t, estilo) => `<w:p>${estilo ? `<w:pPr>${estilo}</w:pPr>` : ''}<w:r><w:t xml:space="preserve">${xml(t)}</w:t></w:r></w:p>`;
  const corpo = itens.map((i) => (Array.isArray(i) ? `<w:tbl>${i.map((l) => `<w:tr>${l.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`
    : i.startsWith('# ') ? p(i.slice(2), '<w:pStyle w:val="Heading1"/>') : i.startsWith('- ') ? p(i.slice(2), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>') : p(i))).join('');
  return zip({
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    '_rels/.rels': relacoes([['rId1', 'officeDocument', 'word/document.xml']]),
    'word/document.xml': `${X}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo}</w:body></w:document>`,
    'word/styles.xml': `${X}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`,
    ...partes,
  });
}
/** Um Excel: { 'nome da planilha': [[células]] }. `partes`: outras partes do ZIP, ou outro conteúdo para uma destas. */
function xlsx(planilhas, partes = {}) {
  const nomes = Object.keys(planilhas);
  const col = (i) => String.fromCharCode(65 + i);
  const celula = (v, r, i) => (typeof v === 'number' ? `<c r="${col(i)}${r}"><v>${v}</v></c>` : v && v.formula ? `<c r="${col(i)}${r}"><f>${xml(v.formula)}</f><v>${v.valor}</v></c>` : `<c r="${col(i)}${r}" t="inlineStr"><is><t>${xml(v)}</t></is></c>`);
  return zip({
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    'xl/workbook.xml': `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ${NS_R}><sheets>${nomes.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': relacoes(nomes.map((_, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`])),
    ...Object.fromEntries(nomes.map((n, k) => [`xl/worksheets/sheet${k + 1}.xml`, `${X}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${planilhas[n].map((l, r) => `<row r="${r + 1}">${l.map((v, i) => celula(v, r + 1, i)).join('')}</row>`).join('')}</sheetData></worksheet>`])),
    ...partes,
  });
}
/** Um PowerPoint: cada slide é uma lista de textos. */
function pptx(slides, partes = {}) {
  const forma = (t) => `<p:sp><p:txBody><a:p><a:r><a:t>${xml(t)}</a:t></a:r></a:p></p:txBody></p:sp>`;
  return zip({
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    'ppt/presentation.xml': `${X}<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ${NS_R}><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': relacoes(slides.map((_, i) => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`])),
    ...Object.fromEntries(slides.map((s, i) => [`ppt/slides/slide${i + 1}.xml`, `${X}<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree>${s.map(forma).join('')}</p:spTree></p:cSld></p:sld>`])),
    ...partes,
  });
}
/** Um texto do LibreOffice Writer. */
const odt = (itens, partes = {}) => zip({
  mimetype: 'application/vnd.oasis.opendocument.text',
  'content.xml': `${X}<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text>${itens.map((i) => (i.startsWith('# ') ? `<text:h text:outline-level="1">${xml(i.slice(2))}</text:h>` : `<text:p>${xml(i)}</text:p>`)).join('')}</office:text></office:body></office:document-content>`,
  ...partes,
});
/** Um livro EPUB: cada capítulo é um HTML. */
const epub = (capitulos) => zip({
  mimetype: 'application/epub+zip',
  'META-INF/container.xml': `${X}<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="livro.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  'livro.opf': `${X}<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Livro de teste</dc:title></metadata><manifest>${capitulos.map((_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${capitulos.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`,
  ...Object.fromEntries(capitulos.map((c, i) => [`c${i}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><body>${c}</body></html>`])),
});

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------
const ENCHIMENTO = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const md5 = (...b) => crypto.createHash('md5').update(Buffer.concat(b)).digest();
function rc4(chave, dado) {
  const s = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + chave[i % chave.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  const fora = Buffer.alloc(dado.length);
  for (let k = 0, i = 0, j = 0; k < dado.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; fora[k] = dado[k] ^ s[(s[i] + s[j]) & 255]; }
  return fora;
}
const aes = (modo, chave, iv, dado, enche = true) => { const c = crypto.createCipheriv(modo, chave, iv); c.setAutoPadding(enche); return Buffer.concat([c.update(dado), c.final()]); };
/** O resumo da revisão 6 (ISO 32000-2, algoritmo 2.B). */
function resumo6(senha, sal, u = Buffer.alloc(0)) {
  let k = crypto.createHash('sha256').update(Buffer.concat([senha, sal, u])).digest();
  for (let voltas = 1; ; voltas++) {
    const k1 = Buffer.concat(Array(64).fill(Buffer.concat([senha, k, u])));
    const e = aes('aes-128-cbc', k.subarray(0, 16), k.subarray(16, 32), k1, false);
    const resto = e.subarray(0, 16).reduce((s, x) => s + x, 0) % 3;
    k = crypto.createHash(['sha256', 'sha384', 'sha512'][resto]).update(e).digest();
    if (voltas >= 64 && e[e.length - 1] <= voltas - 32) return k.subarray(0, 32);
  }
}
/** O da revisão 5 (o primeiro AES de 256, do Acrobat 9): um SHA-256 só. */
const resumo5 = (senha, sal, u = Buffer.alloc(0)) => crypto.createHash('sha256').update(Buffer.concat([senha, sal, u])).digest();
/**
 * A proteção de um PDF: { dic, cifrar(num, dado) }. `jeito`: 'rc4-40' (os mais velhos), 'rc4', 'aes128', 'aes128-aberto' (os metadados sem
 * proteção), 'aes256-antigo' ou 'aes256'; `senha`: a de abrir ('' = só a cópia é bloqueada).
 */
function protecao(jeito, senha, dono, id, ger = 0) {
  const hexa = (b) => `<${b.toString('hex')}>`;
  if (/^aes256/.test(jeito)) {
    const conta = jeito === 'aes256' ? resumo6 : resumo5;
    const [s, d] = [Buffer.from(senha), Buffer.from(dono)];
    const chave = crypto.randomBytes(32);
    const sais = Array.from({ length: 4 }, () => crypto.randomBytes(8));
    const u = Buffer.concat([conta(s, sais[0]), sais[0], sais[1]]);
    const o = Buffer.concat([conta(d, sais[2], u), sais[2], sais[3]]);
    const zero = Buffer.alloc(16);
    const ue = aes('aes-256-cbc', conta(s, sais[1]), zero, chave, false);
    const oe = aes('aes-256-cbc', conta(d, sais[3], u), zero, chave, false);
    return {
      dic: `<< /Filter /Standard /V 5 /R ${jeito === 'aes256' ? 6 : 5} /Length 256 /P -44 /O ${hexa(o)} /U ${hexa(u)} /OE ${hexa(oe)} /UE ${hexa(ue)} /Perms ${hexa(zero)} /CF << /StdCF << /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF >>`,
      cifrar: (_, dado) => { const iv = crypto.randomBytes(16); return Buffer.concat([iv, aes('aes-256-cbc', chave, iv, dado)]); },
    };
  }
  const velho = jeito === 'rc4-40'; // a chave de 40 bits, sem as voltas
  const semAes = /^rc4/.test(jeito);
  const aberto = jeito === 'aes128-aberto';
  const tam = velho ? 5 : 16;
  const voltas = velho ? 1 : 20;
  const enche = (t) => Buffer.concat([Buffer.from(t, 'latin1'), ENCHIMENTO]).subarray(0, 32);
  let kd = md5(enche(dono || senha));
  if (!velho) for (let i = 0; i < 50; i++) kd = md5(kd);
  kd = kd.subarray(0, tam);
  let o = enche(senha);
  for (let i = 0; i < voltas; i++) o = rc4(kd.map((x) => x ^ i), o);
  const p = Buffer.alloc(4);
  p.writeInt32LE(-44);
  let chave = md5(enche(senha), o, p, id, aberto ? Buffer.alloc(4, 255) : Buffer.alloc(0));
  if (!velho) for (let i = 0; i < 50; i++) chave = md5(chave);
  chave = chave.subarray(0, tam);
  let u = velho ? ENCHIMENTO : md5(ENCHIMENTO, id);
  for (let i = 0; i < voltas; i++) u = rc4(chave.map((x) => x ^ i), u);
  if (!velho) u = Buffer.concat([u, Buffer.alloc(16)]);
  const doObjeto = (num) => md5(chave, Buffer.from([num & 255, (num >> 8) & 255, num >> 16, ger & 255, ger >> 8]), semAes ? Buffer.alloc(0) : Buffer.from('sAlT')).subarray(0, Math.min(16, tam + 5));
  return {
    dic: `<< /Filter /Standard /V ${velho ? 1 : semAes ? 2 : 4} /R ${velho ? 2 : semAes ? 3 : 4}${velho ? '' : ' /Length 128'} /P -44 /O ${hexa(o)} /U ${hexa(u)}${semAes ? '' : ' /CF << /StdCF << /CFM /AESV2 /Length 16 >> >> /StmF /StdCF /StrF /StdCF'}${aberto ? ' /EncryptMetadata false' : ''} >>`,
    cifrar: (num, dado) => { if (semAes) return rc4(doObjeto(num), dado); const iv = crypto.randomBytes(16); return Buffer.concat([iv, aes('aes-128-cbc', doObjeto(num), iv, dado)]); },
  };
}
const NO_WIN = new Map([['—', 0x97], ['–', 0x96], ['€', 0x80], ['“', 0x93], ['”', 0x94]]);
const emWin = (t) => Buffer.from(Array.from(t, (c) => NO_WIN.get(c) || c.charCodeAt(0) & 255));
const doPdf = (t) => emWin(t).toString('latin1').replace(/[\\()]/g, '\\$&');

/**
 * Um PDF. `paginas`: cada uma é um texto (uma linha por linha), null (só uma imagem, como a de um scanner) ou { imagens: [[largura, altura, x, y]], texto }.
 * `senha`: { jeito, senha, dono, ger } protege (`ger`: a geração de cada objeto, que entra na conta da chave dele); `titulo`: o das propriedades; `lixo`: letras que não se deixam ler (uma fonte sem mapa).
 */
function pdf(paginas, { titulo = '', senha = null, comprimir = true } = {}) {
  const id = crypto.createHash('md5').update(String(titulo)).digest();
  const prot = senha ? protecao(senha.jeito, senha.senha || '', senha.dono || 'do dono', id, senha.ger) : null;
  const objetos = []; // [num, bytes]
  const texto = (num, t) => (prot ? `<${prot.cifrar(num, emWin(t)).toString('hex')}>` : `(${doPdf(t)})`);
  const fluxo = (num, dic, dado) => {
    const d = prot ? prot.cifrar(num, dado) : dado;
    return Buffer.concat([Buffer.from(`<< ${dic} /Length ${d.length} >>\nstream\n`), d, Buffer.from('\nendstream')]);
  };
  const FONTE = 3;
  const IMAGEM = 4;
  const INFO = 5;
  objetos.push([1, '<< /Type /Catalog /Pages 2 0 R >>']);
  objetos.push([2, `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${10 + i * 2} 0 R`).join(' ')}] >>`]);
  objetos.push([FONTE, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
  objetos.push([IMAGEM, fluxo(IMAGEM, '/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8', Buffer.from([0, 255, 255, 0]))]);
  objetos.push([INFO, `<< /Title ${texto(INFO, titulo)} >>`]);
  paginas.forEach((p, i) => {
    const num = 10 + i * 2;
    const escrito = (t) => `BT /F1 11 Tf 50 780 Td 14 TL ${t.split('\n').map((l) => `(${doPdf(l)}) Tj T*`).join(' ')} ET`;
    const imagens = (lista) => lista.map(([w, h, x = 0, y = 0]) => `q ${w} 0 0 ${h} ${x} ${y} cm /Im1 Do Q`).join(' ');
    const desenho = p === null ? imagens([[500, 700, 50, 50]]) : typeof p === 'string' ? escrito(p) : `${imagens(p.imagens)} ${escrito(p.texto || '')}`;
    const cru = Buffer.from(desenho, 'latin1');
    objetos.push([num, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${num + 1} 0 R /Resources << /Font << /F1 ${FONTE} 0 R >> /XObject << /Im1 ${IMAGEM} 0 R >> >> >>`]);
    objetos.push([num + 1, fluxo(num + 1, comprimir ? '/Filter /FlateDecode' : '', comprimir ? zlib.deflateSync(cru) : cru)]);
  });
  const CIFRA = 10 + paginas.length * 2;
  if (prot) objetos.push([CIFRA, prot.dic]);
  return montarPdf(objetos, `/Root 1 0 R /Info ${INFO} 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]${prot ? ` /Encrypt ${CIFRA} 0 R` : ''}`, { ger: (senha && senha.ger) || 0 });
}

/** Um fluxo ("stream") pronto para virar um objeto. */
const fluxoPdf = (dic, dado) => { const d = Buffer.isBuffer(dado) ? dado : Buffer.from(dado, 'latin1'); return Buffer.concat([Buffer.from(`<< ${dic} /Length ${d.length} >>\nstream\n`, 'latin1'), d, Buffer.from('\nendstream')]); };
/**
 * O arquivo com estes objetos: [[número, conteúdo]], um texto ou, para um fluxo, os bytes. `comprimida`: a tabela e o que não é fluxo vão
 * comprimidos, como no PDF 1.5. `antes`: um PDF que este atualiza por cima (só os objetos que mudaram vão no fim). `sobra`: o que ficou no
 * arquivo depois dos objetos e que a tabela não cita (uma versão velha de um deles).
 */
function montarPdf(objetos, trailer, { comprimida = false, antes = null, sobra = '', ger = 0 } = {}) {
  const partes = [antes || Buffer.from('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n', 'latin1')];
  let onde = partes[0].length;
  const lugar = new Map(); // número -> [tipo, onde, qual]
  const escrever = (num, x) => {
    const b = Buffer.concat([Buffer.from(`${num} ${ger} obj\n`), Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1'), Buffer.from('\nendobj\n')]);
    lugar.set(num, [1, onde, 0]);
    partes.push(b);
    onde += b.length;
  };
  let max = Math.max(...objetos.map(([n]) => n));
  const juntos = comprimida ? objetos.filter(([, x]) => !Buffer.isBuffer(x)) : [];
  for (const [num, x] of objetos) if (!juntos.some(([n]) => n === num)) escrever(num, x);
  partes.push(Buffer.from(sobra, 'latin1'));
  onde += partes[partes.length - 1].length;
  if (!comprimida) {
    const deAntes = antes ? Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(antes.toString('latin1'))[1]) : 0;
    const linha = (n) => (lugar.has(n) ? `${String(lugar.get(n)[1]).padStart(10, '0')} ${String(ger).padStart(5, '0')} n \n` : `0000000000 ${n ? '00000' : '65535'} f \n`);
    const secoes = antes ? [...lugar.keys()].map((n) => `${n} 1\n${linha(n)}`).join('') : `0 ${max + 1}\n${Array.from({ length: max + 1 }, (_, n) => linha(n)).join('')}`;
    partes.push(Buffer.from(`xref\n${secoes}trailer\n<< /Size ${max + 1} ${trailer}${antes ? ` /Prev ${deAntes}` : ''} >>\nstartxref\n${onde}\n%%EOF\n`));
    return Buffer.concat(partes);
  }
  let corpo = '';
  const indice = juntos.map(([n, x], i) => { const p = corpo.length; corpo += `${x}\n`; lugar.set(n, [2, max + 1, i]); return `${n} ${p}`; }).join(' ');
  escrever(max + 1, fluxoPdf(`/Type /ObjStm /N ${juntos.length} /First ${indice.length + 1} /Filter /FlateDecode`, zlib.deflateSync(Buffer.from(`${indice}\n${corpo}`, 'latin1'))));
  max += 2;
  lugar.set(max, [1, onde, 0]);
  // cada linha da tabela: 1 + 4 + 2 bytes, com o preditor "Up" do PNG (é assim que os programas gravam)
  const linhas = Array.from({ length: max + 1 }, (_, n) => { const [t, p, i] = lugar.get(n) || [0, 0, 0]; return Buffer.from([t, p >>> 24, (p >> 16) & 255, (p >> 8) & 255, p & 255, i >> 8, i & 255]); });
  const comPreditor = linhas.map((l, n) => Buffer.concat([Buffer.from([2]), l.map((v, k) => (v - (n ? linhas[n - 1][k] : 0)) & 255)]));
  const tabela = fluxoPdf(`/Type /XRef /Size ${max + 1} /W [1 4 2] ${trailer} /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 7 >>`, zlib.deflateSync(Buffer.concat(comPreditor)));
  partes.push(Buffer.from(`${max} 0 obj\n`), tabela, Buffer.from(`\nendobj\nstartxref\n${onde}\n%%EOF\n`));
  return Buffer.concat(partes);
}

module.exports = { zip, docx, xlsx, pptx, odt, epub, pdf, montarPdf, fluxoPdf };
