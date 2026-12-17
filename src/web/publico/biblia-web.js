/* biblia-web.js (v0.101.0) — a Bíblia da versão web: o mesmo código do celular, sem mudar uma linha (src/biblia: os
 * livros, os formatos USFM e VPL, ler e buscar, o versículo do dia, o plano e os favoritos; src/tools/bibliaTools.js:
 * a ferramenta "biblia" da IA, a mesma que o celular declara). "gemini-code webapp exportar" põe esses arquivos no
 * lugar da linha marcada abaixo (FONTES), e o carregador é o de modulos-web.js (o mesmo do treino).
 *  - Nada de texto bíblico no código: a pessoa escolhe o arquivo da tradução dela (a Bíblia Livre, de licença aberta,
 *    baixada do eBible.org; ou outra que ela pode usar), e ele é lido AQUI, no navegador: nada vai para a internet.
 *  - O ZIP do eBible.org é aberto por lerZip, sem biblioteca de fora: cada número do arquivo é conferido contra o
 *    tamanho antes de virar leitura; ZIP64 e ZIP em partes ficam de fora; uma entrada com senha ou com outro método é
 *    um erro claro (como no celular, src/reversa/zip.js); o deflate é o do próprio navegador (DecompressionStream),
 *    com teto por entrada e no total; o CRC-32 de cada entrada é conferido.
 *  - O texto, o plano e os favoritos ficam cifrados no cofre da página (web-api.js), como as conversas.
 * Sem eval e sem nada de fora: roda com a CSP da página (script-src 'self'). */
(function () {
  'use strict';

  const M = window.GeminiModulos;
  if (!M) return;

  const FONTES = {}; // webapp exportar: os módulos do celular

  M.registrar(FONTES);

  const comStatus = (status, msg) => Object.assign(new Error(msg), { status });
  const ehBytes = (x) => Object.prototype.toString.call(x) === '[object Uint8Array]';
  // como o Buffer.toString('utf8') do celular: o que não decodifica vira U+FFFD e a marca do começo (BOM) fica
  const utf8 = (bytes) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
  const EXTENSOES = /\.(usfm|sfm|ptx|txt|vpl)$/i; // as mesmas do celular (documentosDe)

  // ---------------------------------------------------------------------------
  // O ZIP (no celular: src/reversa/zip.js)
  // ---------------------------------------------------------------------------
  const FIM = 0x06054b50;
  const CENTRAL = 0x02014b50;
  const LOCAL = 0x04034b50;
  const MAX_COMENTARIO = 0xffff;

  /** Onde começa o fim do diretório (o registro "PK\x05\x06"): de trás para frente, só onde o comentário cabe. */
  function fimDoDiretorio(v) {
    const n = v.byteLength;
    for (let i = n - 22, de = Math.max(0, n - 22 - MAX_COMENTARIO); i >= de; i--) {
      if (v.getUint32(i, true) === FIM && i + 22 + v.getUint16(i + 20, true) <= n) return i;
    }
    return -1;
  }

  /** Descompacta (deflate) com o DecompressionStream do navegador: nunca mais que `esperado` bytes. */
  async function inflar(comprimido, esperado, nome, sinal) {
    if (typeof DecompressionStream !== 'function') throw comStatus(400, 'este navegador não abre ZIP: atualize o navegador ou escolha os arquivos .usfm soltos');
    let fluxo;
    try { fluxo = new Blob([comprimido]).stream().pipeThrough(new DecompressionStream('deflate-raw')); } catch {
      throw comStatus(400, 'este navegador não abre este ZIP: atualize o navegador ou escolha os arquivos .usfm soltos');
    }
    const leitor = fluxo.getReader();
    const saida = new Uint8Array(esperado);
    let n = 0;
    try {
      for (;;) {
        if (sinal && sinal.aborted) throw comStatus(499, 'parado');
        const { done, value } = await leitor.read();
        if (done) break;
        if (n + value.length > esperado) throw comStatus(400, `${nome} tem mais bytes do que o ZIP dizia`);
        saida.set(value, n);
        n += value.length;
      }
    } catch (e) {
      leitor.cancel().catch(() => {});
      if (e && e.status) throw e;
      throw comStatus(400, `não consegui descompactar ${nome} (o ZIP está estragado?)`);
    }
    if (n !== esperado) throw comStatus(400, `${nome} tem ${n} bytes, mas o ZIP dizia ${esperado}`);
    return saida;
  }

  /**
   * As entradas de um ZIP que `aceitar(nome)` quer, descompactadas e conferidas. Como no celular: só as primeiras
   * `maxEntradas` do diretório contam, pastas e nomes de fora ficam de fora, uma entrada maior que `maxEntrada` fica de
   * fora, e uma com senha ou com um método que não é "guardado" nem deflate é um erro. `maxTotal`: o teto do que sai.
   * @returns {Promise<{ nome: string, dados: Uint8Array }[]>}
   */
  async function lerZip(bytes, { aceitar = () => true, maxEntradas = 400, maxEntrada = 8 * 1024 * 1024, maxTotal = 120 * 1024 * 1024, sinal = null } = {}) {
    if (!ehBytes(bytes)) throw comStatus(400, 'arquivo inválido');
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const fim = bytes.length >= 22 ? fimDoDiretorio(v) : -1;
    if (fim < 0) throw comStatus(400, 'não achei o fim do diretório do ZIP (arquivo cortado, ou não é um ZIP): baixe de novo');
    if (v.getUint16(fim + 4, true) !== 0 || v.getUint16(fim + 6, true) !== 0) throw comStatus(400, 'ZIP em várias partes: não leio');
    const total = v.getUint16(fim + 10, true);
    const tamDiretorio = v.getUint32(fim + 12, true);
    const inicioDiretorio = v.getUint32(fim + 16, true);
    if (total === 0xffff || tamDiretorio === 0xffffffff || inicioDiretorio === 0xffffffff) throw comStatus(400, 'ZIP64: não leio (o da Bíblia Livre é um ZIP comum)');
    const fimDiretorio = inicioDiretorio + tamDiretorio;
    if (fimDiretorio > fim) throw comStatus(400, 'o diretório do ZIP aponta para fora do arquivo (arquivo cortado ou corrompido)');
    const { crc32 } = M.carregar('crc32.js');
    const nomes = new TextDecoder('utf-8');
    const saida = [];
    let soma = 0;
    let p = inicioDiretorio;
    for (let i = 0; i < total && i < maxEntradas; i++) {
      if (p + 46 > fimDiretorio || v.getUint32(p, true) !== CENTRAL) throw comStatus(400, 'o diretório do ZIP está estragado');
      const bandeiras = v.getUint16(p + 8, true);
      const metodo = v.getUint16(p + 10, true);
      const crc = v.getUint32(p + 16, true);
      const compactado = v.getUint32(p + 20, true);
      const tamanho = v.getUint32(p + 24, true);
      const nNome = v.getUint16(p + 28, true);
      const prox = p + 46 + nNome + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      const local = v.getUint32(p + 42, true);
      if (prox > fimDiretorio) throw comStatus(400, 'o diretório do ZIP está cortado');
      const nome = nomes.decode(bytes.subarray(p + 46, p + 46 + nNome)).slice(0, 1024);
      p = prox;
      if (nome.endsWith('/') || !aceitar(nome) || tamanho > maxEntrada) continue;
      const curto = nome.slice(0, 120);
      if (bandeiras & 1) throw comStatus(400, `${curto} tem senha.`);
      if (metodo !== 0 && metodo !== 8) throw comStatus(400, `${curto} usa um método de compactação que não leio (${metodo}).`);
      if (compactado > maxEntrada) throw comStatus(400, `${curto} é grande demais (o teto é ${maxEntrada} bytes).`);
      if (local + 30 > inicioDiretorio || v.getUint32(local, true) !== LOCAL) throw comStatus(400, `a entrada ${curto} aponta para um lugar que não é um arquivo do ZIP.`);
      const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (inicio + compactado > inicioDiretorio) throw comStatus(400, `a entrada ${curto} está cortada.`);
      if (soma + tamanho > maxTotal) throw comStatus(413, 'o ZIP descompactado passa do teto: não é o arquivo de uma Bíblia');
      const crus = bytes.subarray(inicio, inicio + compactado);
      let dados;
      if (metodo === 0) {
        if (compactado !== tamanho) throw comStatus(400, `${curto} tem ${compactado} bytes, mas o ZIP dizia ${tamanho}.`);
        dados = crus;
      } else dados = await inflar(crus, tamanho, curto, sinal);
      if (crc32(dados) !== crc) throw comStatus(400, `${curto} não confere com o CRC do ZIP (arquivo corrompido ou adulterado).`);
      soma += dados.length;
      saida.push({ nome, dados });
    }
    return saida;
  }

  /**
   * Os textos dos arquivos que a pessoa escolheu ({ nome, dados: Uint8Array }[]), como o documentosDe do celular: um ZIP
   * vira as entradas .usfm/.sfm/.ptx/.txt/.vpl dele; outro arquivo vai inteiro. @returns {Promise<{ nome, texto }[]>}
   */
  async function documentosDosArquivos(arquivos, { sinal = null } = {}) {
    const T = M.carregar('biblia/textos.js');
    if (!Array.isArray(arquivos) || !arquivos.length) throw comStatus(400, 'escolha o arquivo da Bíblia');
    if (arquivos.length > T.MAX_ENTRADAS) throw comStatus(400, `no máximo ${T.MAX_ENTRADAS} arquivos de uma vez`);
    let soma = 0;
    for (const a of arquivos) {
      if (!a || !ehBytes(a.dados)) throw comStatus(400, 'arquivo inválido');
      soma += a.dados.length;
    }
    if (soma > T.MAX_ARQUIVO) throw comStatus(413, 'arquivo grande demais (até 60 MB)');
    const docs = [];
    for (const a of arquivos) {
      const d = a.dados;
      if (d[0] === 0x50 && d[1] === 0x4b) {
        const entradas = await lerZip(d, { aceitar: (n) => EXTENSOES.test(n), maxEntradas: T.MAX_ENTRADAS, maxEntrada: T.MAX_LIVRO, maxTotal: 2 * T.MAX_ARQUIVO, sinal });
        for (const e of entradas) docs.push({ nome: e.nome, texto: utf8(e.dados) });
      } else docs.push({ nome: 'texto', texto: utf8(d) });
    }
    return docs;
  }

  const api = { lerZip, documentosDosArquivos };
  for (const [chave, nome] of [['biblia', 'biblia/index.js'], ['textos', 'biblia/textos.js'], ['pessoal', 'biblia/pessoal.js'], ['ferramenta', 'tools/bibliaTools.js']]) {
    Object.defineProperty(api, chave, { enumerable: true, get: () => M.carregar(nome) });
  }
  window.GeminiBiblia = Object.freeze(api);
})();
