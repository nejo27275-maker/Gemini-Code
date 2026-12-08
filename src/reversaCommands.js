// src/reversaCommands.js (v0.57.0) — "gemini-code reversa ...": engenharia reversa só de leitura (src/reversa), sem IA.
'use strict';

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Engenharia reversa (só de leitura: nada é executado, instalado nem alterado):',
  '  gemini-code reversa ARQUIVO                      que arquivo é, SHA-256, e o principal: ELF, .exe/.dll, APK, ZIP/JAR, DEX',
  '  gemini-code reversa textos ARQUIVO [--tipo enderecos|emails|caminhos|sinais] [--filtro TEXTO] [--min 6] [--limite 200]',
  '  gemini-code reversa simbolos ARQUIVO [--filtro TEXTO]     o que o programa importa e exporta',
  '  gemini-code reversa secoes ARQUIVO                        seções e segmentos (no .exe, com a entropia de cada uma)',
  '  gemini-code reversa arquivos ARQUIVO [--filtro TEXTO]     a lista de um ZIP, APK ou JAR',
  '  gemini-code reversa manifesto APP.apk                     permissões e partes abertas para outros apps',
  '  gemini-code reversa codigo APP.apk [--filtro TEXTO]       bibliotecas embutidas, classes, o que chama do sistema, endereços',
  '  gemini-code reversa hex ARQUIVO [--inicio 0x100] [--tamanho 256]',
  '  gemini-code reversa embutidos ARQUIVO                     outros arquivos escondidos no meio deste (firmware, instalador...)',
  '  gemini-code reversa mapa ARQUIVO [--blocos 32]            a entropia de cada trecho: onde está compactado ou cifrado',
  '  gemini-code reversa buscar ARQUIVO --bytes "50 4b 03 04"  (ou --texto "senha")   onde aparecem certos bytes ou um texto',
  '  gemini-code reversa comparar ARQUIVO1 ARQUIVO2            onde dois arquivos diferem',
  '  gemini-code reversa desmontar ARQUIVO [--inicio 0x401000] [--tamanho 128] [--simbolo main]   (precisa do objdump: pkg install binutils)',
  '  gemini-code reversa aliado                                cria o aliado "analista" (pelo chat, pela voz e pelo site)',
  'Em qualquer um: --dentro NOME analisa um arquivo de DENTRO de um ZIP/APK/JAR (ex.: --dentro lib/arm64-v8a/libapp.so).',
  'No celular, o que você baixou fica em ~/storage/downloads (rode termux-setup-storage uma vez).',
  'Não é um antivírus: os sinais dizem o que o arquivo PODE fazer. Não serve para quebrar proteção de programa pago.',
];

const SUBCOMANDOS = new Set(['resumo', 'textos', 'hex', 'simbolos', 'secoes', 'arquivos', 'manifesto', 'codigo', 'embutidos', 'mapa', 'buscar', 'comparar', 'desmontar']);
const COM_VALOR = new Set(['filtro', 'tipo', 'min', 'limite', 'inicio', 'tamanho', 'simbolo', 'dentro', 'bytes', 'texto', 'blocos']);

/** Flags estritas: opção desconhecida é erro (não vira nome de arquivo sem querer). */
function lerFlags(itens) {
  const flags = { _: [] };
  for (let i = 0; i < itens.length; i++) {
    const it = String(itens[i]);
    if (!it.startsWith('--')) { flags._.push(it); continue; }
    const nome = it.slice(2);
    if (!COM_VALOR.has(nome)) throw new Error(`opção desconhecida: ${it}`);
    if (i + 1 >= itens.length) throw new Error(`falta o valor de ${it}`);
    flags[nome] = String(itens[++i]);
  }
  return flags;
}

/** Se o caminho existe (só para escolher a mensagem de erro: nada é lido). */
function existe(cwd, caminho) {
  try {
    require('fs').statSync(require('path').resolve(cwd, String(caminho)));
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string[]} args depois de "reversa"
 * @param {{ cwd?: string, reversa?: object, aliados?: object }} deps
 */
async function executar(args, deps = {}) {
  const cwd = deps.cwd || process.cwd();
  const [sub, ...resto] = args;
  const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  const r = deps.reversa || require('./reversa');
  try {
    if (sub === 'aliado') {
      const aliados = deps.aliados || require('./personalAgents').defaultStore;
      if (aliados.existe('analista')) return { linhas: [L('dim', 'O aliado "analista" já existe. Pelo site: gemini-code site --abrir e escolha "analista" no topo (ou: gemini-code aliados chat analista).')], codigo: 0 };
      aliados.criar({
        name: 'analista', description: 'engenharia reversa só de leitura: o que um arquivo, programa ou APK é e o que ele pode fazer',
        instructions: r.INSTRUCOES_ANALISTA, tools: 'reversa', memory: 'confirmar', starters: [...r.INICIADORES_ANALISTA],
      });
      return { linhas: [L('ok', 'Aliado "analista" criado.'), L('dim', 'Pelo site: gemini-code site --aliado analista --abrir (mande o arquivo pelo clipe ou diga o caminho). No terminal: gemini-code aliados chat analista')], codigo: 0 };
    }
    const acao = SUBCOMANDOS.has(sub) ? sub : 'resumo';
    const f = lerFlags(acao === sub ? resto : args);
    const precisa = acao === 'comparar' ? 2 : 1;
    if (f._.length !== precisa) {
      if (acao === 'comparar') return falha('informe os dois arquivos: gemini-code reversa comparar ARQUIVO1 ARQUIVO2');
      if (!f._.length) return falha('informe o arquivo. Veja: gemini-code reversa ajuda');
      // v0.90.0: "reversa info a.txt": o primeiro não é uma ação nem um arquivo (o resumo de um arquivo é "reversa
      // ARQUIVO"). Se ele existe, são dois arquivos ("reversa lib.so app.apk"): um só.
      if (acao !== sub && !existe(cwd, sub)) return falha(`"${String(sub).slice(0, 40)}" não é uma ação da reversa (${[...SUBCOMANDOS].join(', ')}). O resumo de um arquivo: gemini-code reversa ARQUIVO`);
      return falha('informe um arquivo só.');
    }
    const o = { ...f, cwd };
    delete o._;
    if (o.bytes !== undefined) { o.hex = o.bytes; delete o.bytes; }
    const texto = acao === 'comparar' ? await r.comparar(f._[0], f._[1], { cwd }) : await r[acao](f._[0], o);
    return { linhas: String(texto).split('\n').map((t) => L('texto', t)), codigo: 0 };
  } catch (e) {
    return falha(e.message);
  }
}

module.exports = { executar, lerFlags, AJUDA };
