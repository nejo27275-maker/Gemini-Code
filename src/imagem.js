// src/imagem.js (v0.46.0) — criar, editar, melhorar e descrever imagens
//   gerar     texto -> imagem (modelo de imagem do Gemini, usa a cota da chave)
//   editar    foto + instrução -> foto nova ("tire o fundo", "deixe em preto e branco")
//   melhorar  foto -> foto mais nítida/clara: com IA (Gemini) ou sem IA, no aparelho, pelo ImageMagick (de graça,
//             offline; Termux: pkg install imagemagick). v0.67.0: sem IA, a receita sai das medidas da foto
//             (src/clarear.js): clareia a escura, tira o granulado, o véu e o contraluz
//   descrever foto + pergunta -> texto (o modelo do chat, se ele enxerga imagem)
// O arquivo de entrada passa pelas travas de src/imagens.js (segredos, formato, tamanho). A saída é SEMPRE um
// arquivo novo (nunca sobrescreve: "-2", "-3"...) e nunca dentro das áreas protegidas do gemini-code.
'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const EXT_DE_MIME = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };
const CODER = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp', '.gif': 'gif' };
const INSTRUCAO_MELHORAR =
  'Melhore a qualidade desta foto mantendo exatamente o mesmo conteúdo, enquadramento, pessoas e objetos: ' +
  'aumente a nitidez, corrija exposição, contraste e cores, reduza ruído e granulação. Não adicione, remova nem ' +
  'invente nada. Devolva só a foto melhorada.';
const TIMEOUT_MAGICK_MS = 120000;

/** Caminho NOVO para a saída: o pedido, ou "<base><sufixo><ext>" ao lado; se existir, -2, -3... */
function destinoNovo({ saida, base, sufixo, ext, cwd = process.cwd() }) {
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  let alvo;
  if (saida) {
    alvo = path.resolve(cwd, String(saida));
    if (!CODER[path.extname(alvo).toLowerCase()]) alvo += ext;
  } else {
    const b = base ? path.join(path.dirname(path.resolve(cwd, base)), path.basename(base, path.extname(base))) : path.join(cwd, 'imagem');
    alvo = `${b}${sufixo}${ext}`;
  }
  const dir = path.dirname(alvo);
  const extFinal = path.extname(alvo);
  const raiz = alvo.slice(0, -extFinal.length);
  for (let i = 2; fs.existsSync(alvo); i++) alvo = `${raiz}-${i}${extFinal}`;
  if (isProtected(alvo) || isSecret(alvo) || isProtected(dir) || isSecret(dir)) throw new Error('esse caminho é protegido do gemini-code; escolha outro lugar para a imagem.');
  return alvo;
}

function gravarNovo(destino, buffer) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, buffer, { flag: 'wx' }); // wx: nunca sobrescreve
  return destino;
}

/**
 * ImageMagick: "magick" (versão 7) ou "convert" (6). null se não houver. v0.107.0: também no Windows, só como "magick" (lá
 * "convert" é um programa do sistema que mexe no disco); o instalador dele cria "C:\Program Files\ImageMagick-7...".
 */
function acharMagick({ env = process.env, plataforma = process.platform, listar = (d) => fs.readdirSync(d) } = {}) {
  const { acharNoPath } = require('./programas');
  if (plataforma !== 'win32') return acharNoPath(['magick', 'convert'], { env, plataforma });
  const pastas = [];
  for (const raiz of [env.ProgramFiles, env.ProgramW6432]) {
    if (!raiz) continue;
    try { pastas.push(...listar(raiz).filter((n) => /^ImageMagick-\d/i.test(n)).sort().reverse().map((n) => path.win32.join(raiz, n))); } catch { /* sem a pasta */ }
  }
  return acharNoPath('magick', { env, plataforma, pastas });
}

/** Outro programa do ImageMagick (compare, identify): no 7 é "magick compare"; no 6, o "compare" ao lado do "convert". */
const programaMagick = (magick, nome) => (/(?:^|[\\/])magick(?:\.exe)?$/i.test(magick) ? { cmd: magick, args: [nome] } : { cmd: path.join(path.dirname(magick), nome), args: [] });

function rodar(arquivo, args, { timeoutMs = TIMEOUT_MAGICK_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile(arquivo, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        // v0.53.3: o ImageMagick nem abriu (biblioteca faltando: atualização pela metade no Termux)
        const dica = require('./bibliotecaQuebrada').dicaDeBiblioteca(stderr || err.message, { programa: 'o ImageMagick' });
        return reject(new Error(`${path.basename(arquivo)} falhou: ${String(stderr || err.message).trim().slice(0, 300)}${dica}`));
      }
      resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

/**
 * Argumentos do ImageMagick para melhorar uma foto: só o primeiro quadro (um GIF animado vira uma foto), endireitada
 * pela orientação da câmera, e a receita de src/clarear.js. v0.67.0: com as medidas da foto (`medidas`, de
 * clarear.medir), a receita sai delas — clareia a foto escura, tira o granulado, o véu e o contraluz; sem medidas, a
 * receita fixa de antes. O formato vai explícito ("jpeg:arquivo") para o ImageMagick não adivinhar o tipo pelo
 * conteúdo (é por aí que entram os formatos perigosos dele).
 */
function argsMelhorar(entrada, saida, { ampliar = 1, medidas = null, intensidade = 'normal' } = {}) {
  const coderIn = CODER[path.extname(entrada).toLowerCase()];
  const coderOut = CODER[path.extname(saida).toLowerCase()];
  if (!coderIn || !coderOut) throw new Error('use .png, .jpg, .webp ou .gif');
  const { ops } = require('./clarear').receita(medidas, { intensidade, ampliar });
  // v0.53.3: "-clamp" depois das contas de cor (está na receita) — num ImageMagick com HDRI (o 7 do Termux) os
  // valores não são cortados sozinhos entre um passo e outro; no 6 sem HDRI, não muda nada
  return [`${coderIn}:${entrada}`, '-delete', '1--1', '-auto-orient', ...ops, '-quality', '92', `${coderOut}:${saida}`];
}

/**
 * Melhora sem IA (ImageMagick). v0.67.0: mede a foto antes (src/clarear.js), monta a receita pelas medidas e mede o
 * resultado: devolve o que foi feito (`passos`) e o antes e depois (`resumo`: "luz média 25% → 53%, granulado ...").
 * Se a medida falhar, usa a receita fixa e avisa.
 */
async function melhorarLocal(arquivo, { saida, ampliar, intensidade = 'normal', magick = acharMagick(), cwd } = {}) {
  if (!magick) throw new Error('para melhorar sem IA, instale o ImageMagick (Termux: pkg install imagemagick; Debian/Ubuntu: sudo apt install imagemagick; macOS: brew install imagemagick; Windows: winget install -e --id ImageMagick.ImageMagick) — ou use o modo com IA.');
  const clarear = require('./clarear');
  if (!clarear.INTENSIDADES[intensidade]) throw new Error(`intensidade: use ${Object.keys(clarear.INTENSIDADES).join(', ')}.`);
  const entrada = path.resolve(cwd || process.cwd(), arquivo);
  require('./imagens').lerImagem(entrada); // mesmas travas da entrada (segredo, formato, tamanho)
  const ext = path.extname(entrada).toLowerCase() === '.gif' ? '.png' : path.extname(entrada).toLowerCase();
  const destino = destinoNovo({ saida, base: entrada, sufixo: '-melhorada', ext, cwd });
  let medidas = null;
  let aviso = '';
  try {
    medidas = await clarear.medir(magick, entrada);
  } catch (e) {
    aviso = `não deu para medir a foto (${String(e.message).slice(0, 200)}); usei a receita fixa`;
  }
  const { passos } = clarear.receita(medidas, { intensidade, ampliar });
  await rodar(magick, argsMelhorar(entrada, destino, { ampliar, medidas, intensidade }));
  if (!fs.existsSync(destino)) throw new Error('o ImageMagick terminou sem criar a imagem.');
  let resumo = '';
  if (medidas) {
    try { resumo = clarear.resumo(medidas, await clarear.medir(magick, destino)); } catch { /* a foto saiu; a medida depois só informa */ }
  }
  return { arquivo: destino, modo: 'local', passos, resumo, ...(aviso ? { aviso } : {}) };
}

async function salvarDaIa(inlineData, opcoes) {
  // v0.92.0: só um tipo DA tabela (o mimeType vem da resposta; "constructor" vinha do Object)
  const ext = (Object.prototype.hasOwnProperty.call(EXT_DE_MIME, inlineData.mimeType) && EXT_DE_MIME[inlineData.mimeType]) || '.png';
  const destino = destinoNovo({ ...opcoes, ext });
  return gravarNovo(destino, Buffer.from(inlineData.data, 'base64'));
}

// v0.52.0: a proporção de cada rede, para criar a imagem já no formato certo (as que o modelo de imagem aceita)
// v0.94.0: também as compridas (1:4, 4:1, 1:8, 8:1: banner, marcador de página) — o modelo que não as fizer usa a
// mais parecida, com aviso. v0.96.0: a tabela e a leitura do pedido vêm do núcleo da foto (o mesmo da versão web)
const { PROPORCOES, proporcao, lerPedido } = require('./site/publico/imagem-nucleo');

const texto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/**
 * v0.94.0: o plano da foto com IA ANTES de pedir — o modelo (o da config ou o melhor da chave), o tamanho, a
 * proporção, o fundo, a qualidade e o preço, para a confirmação mostrar e a geração usar exatamente isso.
 * Valores errados são recusados aqui, antes de gastar cota.
 */
async function planejar({ formato, tamanho, fundo, qualidade, editar: paraEditar = false, aumentar: paraAumentar = false, cfg, planejarImagem } = {}) {
  const MM = require('./modelosDeMidia');
  const config = cfg || require('./config').loadConfig();
  const fazerPlano = planejarImagem || ((c, p) => MM.planejarImagem(c, p));
  if (paraAumentar) {
    let t;
    if (tamanho !== undefined && tamanho !== null && tamanho !== '') {
      t = MM.lerTamanho(tamanho);
      if (!t) throw new Error(`tamanho "${texto(tamanho).slice(0, 20)}" inválido: use 2K, 4K, 8K ou max.`);
    }
    return fazerPlano(config, { tarefa: 'aumentar', tamanho: t });
  }
  const p = lerPedido({ formato, tamanho, fundo, qualidade }, { editar: paraEditar, qualidadePadrao: texto(config.imagemQualidade) });
  return fazerPlano(config, { aspecto: p.aspecto, tamanho: p.tamanho, fundo: p.fundo, qualidade: p.qualidade });
}

/** O que a resposta diz além do arquivo: o modelo usado, o tamanho e o que mudou. */
function sobreAImagem(img, plano) {
  return {
    modelo: (img && img.nomeDoModelo) || (plano && plano.nome) || null,
    tamanho: (img && img.tamanho) || (plano && plano.tamanho) || null,
    avisos: [...((img && img.avisos) || (plano && plano.avisos) || [])],
  };
}

async function gerar(prompt, { saida, cwd, formato, tamanho, fundo, qualidade, plano, avisar, generateImage = (o) => require('./gemini').generateImage(o) } = {}) {
  // v0.95.0: só texto (um objeto com toString estragado derrubava o String())
  const p = texto(prompt).trim();
  if (!p) throw new Error('descreva a imagem que você quer.');
  const aspecto = proporcao(formato);
  const pedido = plano ? { plano } : { ...(aspecto ? { aspecto } : {}), ...(tamanho ? { tamanho } : {}), ...(fundo ? { fundo } : {}), ...(qualidade ? { qualidade } : {}) };
  const img = await generateImage({ prompt: p, ...pedido, ...(avisar ? { avisar } : {}) });
  return { arquivo: await salvarDaIa(img, { saida, base: null, sufixo: `-${Date.now()}`, cwd }), modo: 'ia', ...sobreAImagem(img, plano) };
}

async function editar(arquivo, instrucao, { saida, cwd, plano, avisar, generateImage = (o) => require('./gemini').generateImage(o), sufixo = '-editada' } = {}) {
  const i = texto(instrucao).trim();
  if (!i) throw new Error('diga o que mudar na imagem.');
  const entrada = path.resolve(cwd || process.cwd(), arquivo);
  const foto = require('./imagens').lerImagem(entrada);
  const img = await generateImage({ prompt: i, imagens: [foto], ...(plano ? { plano } : {}), ...(avisar ? { avisar } : {}) });
  return { arquivo: await salvarDaIa(img, { saida, base: entrada, sufixo, cwd }), modo: 'ia', ...sobreAImagem(img, plano) };
}

/** v0.94.0: a mesma foto em 2K, 4K ou 8K (a ampliação direta do Nano Banana 3: mantém a composição e a proporção). */
async function aumentar(arquivo, { saida, cwd, plano, tamanho, avisar, generateImage = (o) => require('./gemini').generateImage(o) } = {}) {
  const entrada = path.resolve(cwd || process.cwd(), arquivo);
  const foto = require('./imagens').lerImagem(entrada);
  const p = plano || await planejar({ aumentar: true, tamanho });
  const img = await generateImage({ prompt: '', imagens: [foto], plano: p, ...(avisar ? { avisar } : {}) });
  return { arquivo: await salvarDaIa(img, { saida, base: entrada, sufixo: `-${String(p.tamanho || '4K').toLowerCase()}`, cwd }), modo: 'ia', ...sobreAImagem(img, p) };
}

/** modo: "auto" (local se houver ImageMagick, senão IA), "local" ou "ia". intensidade (local): leve, normal ou forte. */
async function melhorar(arquivo, { modo = 'auto', saida, ampliar, intensidade, cwd, generateImage, plano, avisar, magick = acharMagick() } = {}) {
  const usarLocal = modo === 'local' || (modo === 'auto' && magick);
  if (usarLocal) return melhorarLocal(arquivo, { saida, ampliar, intensidade: intensidade || 'normal', magick, cwd });
  return editar(arquivo, INSTRUCAO_MELHORAR, { saida, cwd, generateImage, plano, avisar, sufixo: '-melhorada' });
}

/** v0.116.0: um PDF para a IA ver as páginas (escaneado, com assinatura, com gráfico): só o Gemini e o Claude recebem um. */
async function lerPdf(entrada, signal) {
  if (require('./tools/protectedPaths').isSecret(entrada)) throw new Error('Esse arquivo guarda segredos do gemini-code e não pode ser enviado.');
  const st = fs.statSync(entrada);
  if (!st.isFile()) throw new Error(`Não é um arquivo: ${entrada}`);
  const cfg = require('./config').loadConfig();
  const P = require('./provider');
  // no modo híbrido, o modelo local não vê: vai para a nuvem
  const modelName = (cfg.provider || 'hybrid') === 'hybrid' ? '@cloud' : undefined;
  const { provider } = P.escolher({ cfg, modelName, history: [] });
  const { pdf: max } = require('./site/publico/documento-nucleo').limitesDe(provider);
  if (!max) throw new Error('quem responde agora não vê as páginas de um PDF (o Gemini e o Claude veem): mande as fotos das páginas.');
  if (st.size > max) throw new Error(`o PDF passa de ${max / 1e6} MB: mande as fotos das páginas que interessam.`);
  const bytes = fs.readFileSync(entrada);
  if (!bytes.subarray(0, 1024).includes('%PDF-')) throw new Error('O conteúdo do arquivo não é de um PDF.');
  // um PDF que só abre com a senha da pessoa também não abre lá
  let trancado;
  try { trancado = (await require('./documentosNoDisco').ler(fs.realpathSync(entrada), { bytes, st, signal })).r.trancado; } catch (e) { trancado = Boolean(e && e.codigo === 'senha'); }
  if (trancado) throw new Error('o PDF tem senha, e a IA não consegue abrir: peça uma cópia sem a senha, ou as fotos das páginas que interessam.');
  return { inlineData: { mimeType: 'application/pdf', data: bytes.toString('base64') }, modelName };
}

/** Pergunta sobre a imagem (ou um PDF) ao modelo do chat (Gemini, ou um modelo local/OpenAI-compatível que enxergue imagem). */
async function descrever(arquivo, pergunta, { cwd, signal, chatWithTools = (o) => require('./provider').chatWithTools(o) } = {}) {
  const entrada = path.resolve(cwd || process.cwd(), arquivo);
  const foto = path.extname(entrada).toLowerCase() === '.pdf' && fs.existsSync(entrada) ? await lerPdf(entrada, signal) : require('./imagens').lerImagem(entrada);
  const r = await chatWithTools({
    ...(foto.modelName ? { modelName: foto.modelName } : {}),
    systemInstruction: 'Você descreve imagens com precisão, em português do Brasil. Diga só o que dá para ver; se não der para saber, diga.',
    history: [{ role: 'user', parts: [{ inlineData: foto.inlineData }, { text: (texto(pergunta).trim() || (foto.inlineData.mimeType === 'application/pdf' ? 'Transcreva este documento, página por página.' : 'Descreva esta imagem.')).slice(0, 2000) }] }],
    tools: [],
    // v0.77.0: o print_site corta a revisão do print no prazo e no "Parar"
    ...(signal ? { signal } : {}),
  });
  const resposta = typeof r.text === 'function' ? r.text() : texto(r.text);
  return texto(resposta).trim() || '(o modelo não respondeu nada sobre a imagem)';
}

/** Detecção visual estruturada com o modelo multimodal configurado. */
async function detectar(arquivo, { cwd, signal, modo = 'auto', chatWithTools = (o) => require('./provider').chatWithTools(o) } = {}) {
  const entrada = path.resolve(cwd || process.cwd(), arquivo);
  const foto = require('./imagens').lerImagem(entrada);
  const { promptDeteccao, interpretarDeteccao } = require('./deteccaoVisual');
  const cfg = require('./config').loadConfig();
  const temVisaoLocal = Boolean(process.env.LLAMA_MMPROJ_PATH || (typeof cfg.llamaCppMmprojPath === 'string' && cfg.llamaCppMmprojPath.trim()));
  if (!['auto','local','nuvem'].includes(modo)) throw new Error('Modo de visão inválido: use auto, local ou nuvem.');
  if (modo === 'local' && !temVisaoLocal) throw new Error('Visão offline ainda não configurada. Defina llamaCppMmprojPath ou LLAMA_MMPROJ_PATH com o arquivo projetor GGUF compatível.');
  const modelName = modo === 'local' ? '@local' : modo === 'nuvem' ? '@cloud' : temVisaoLocal ? '@local' : '@cloud';
  const pedir = async (nome) => {
    const r = await chatWithTools({
      modelName: nome,
      systemInstruction: 'Você é um detector visual conservador. Analise apenas o conteúdo visível da imagem. Não identifique indivíduos nem leia placas. Responda exclusivamente no JSON solicitado.',
      history: [{ role: 'user', parts: [{ inlineData: foto.inlineData }, { text: promptDeteccao() }] }],
      tools: [],
      ...(signal ? { signal } : {}),
    });
    return interpretarDeteccao(typeof r.text === 'function' ? r.text() : texto(r.text));
  };
  try {
    return { ...(await pedir(modelName)), modelo: modelName === '@local' ? 'local' : 'nuvem' };
  } catch (e) {
    // v0.103.0: no modo automático, o modelo local que falhou (servidor desligado, sem projetor) não deixa a câmera sem
    // análise: a nuvem tenta uma vez. Cancelado ou pedido explicitamente local, o erro vale como está.
    if (modo !== 'auto' || modelName !== '@local' || (signal && signal.aborted)) throw e;
    return { ...(await pedir('@cloud')), modelo: 'nuvem (o modelo local falhou)' };
  }
}

module.exports = {
  INSTRUCAO_MELHORAR, CODER, destinoNovo, acharMagick, programaMagick, argsMelhorar, rodar,
  gerar, editar, aumentar, melhorar, melhorarLocal, descrever, detectar, PROPORCOES, proporcao, planejar, salvarDaIa,
};
