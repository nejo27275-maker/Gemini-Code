// src/diagnostico.js (v0.104.0) — "gemini-code diagnostico": o autoteste de verdade, no aparelho da pessoa e com a
// chave dela, para provar no mundo real o que os testes do projeto só conferem com simulação:
//  - a velocidade: o tempo até o primeiro pedaço da resposta e o total, numa conversa simples, numa pergunta de fato e
//    num pedido de código, pelo mesmo caminho do chat (o "Melhorar o pedido" quando ele entraria, e o agente);
//  - a visão: uma imagem feita aqui (um quadrado de uma cor) vai para o Gemini e ele tem de dizer a cor;
//  - as câmeras cadastradas: um quadro de cada uma, pelo FFmpeg (as que a pessoa já cadastrou e liberou; nenhuma é
//    procurada na rede);
//  - o modo zap: biblioteca instalada, WhatsApp conectado, ligado ou não, e as regras (nada vai para a rede).
// O relatório vai para ~/.gemini-code/diagnosticos (pasta só da pessoa, arquivo 0600), em texto e em JSON, sem a chave,
// sem senha e sem o texto das respostas (só o tamanho e se passou na conferência).
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { crc32 } = require('./crc32');
const { semSegredos } = require('./testeReal');

const PERGUNTAS = Object.freeze([
  Object.freeze({ id: 'simples', nome: 'Conversa simples', texto: 'Oi, tudo bem?', confere: (t) => t.trim().length > 0 }),
  Object.freeze({ id: 'fato', nome: 'Pergunta de fato', texto: 'Qual é a capital da França? Responda numa frase.', confere: (t) => /paris/i.test(t) }),
  // o código pedido roda de verdade (rodarCodigo): a resposta só passa se a função existe e acerta os casos
  Object.freeze({
    id: 'codigo', nome: 'Pedido de código',
    texto: 'Escreva uma função em JavaScript chamada inverter que recebe uma string e devolve ela invertida. Só o código.',
    funcao: 'inverter', casos: Object.freeze([[['abc'], 'cba'], [[''], ''], [['Roma'], 'amoR'], [['a b'], 'b a']]),
  }),
  Object.freeze({
    id: 'codigo2', nome: 'Pedido de código 2',
    texto: 'Escreva uma função em JavaScript chamada ehPrimo que recebe um número inteiro e devolve true se ele for primo e false se não for. Só o código.',
    funcao: 'ehPrimo', casos: Object.freeze([[[2], true], [[1], false], [[0], false], [[9], false], [[97], true], [[-7], false]]),
  }),
]);
const PRAZO_CODIGO_MS = 3000;

/** O bloco de código da resposta (o primeiro ```js/```javascript/```), ou o texto inteiro. */
function codigoDaResposta(t) {
  const m = /```(?:javascript|js|jsx|mjs|node)?[^\n]*\n([\s\S]*?)```/i.exec(String(t || ''));
  return (m ? m[1] : String(t || '')).trim();
}

/** O Node deste aparelho isola um processo? (o modelo de permissões: sem arquivos, sem outros programas) */
function flagDePermissao() {
  const f = process.allowedNodeEnvironmentFlags;
  if (f.has('--permission')) return '--permission';
  if (f.has('--experimental-permission')) return '--experimental-permission';
  return null;
}

// o que roda no processo isolado: lê { codigo, funcao, casos } da entrada, define a função e confere cada caso
const CORREDOR = `let e='';process.stdin.setEncoding('utf8');process.stdin.on('data',(d)=>{e+=d;});process.stdin.on('end',()=>{
let r;try{const p=JSON.parse(e);const f=new Function(p.codigo+'\\n;return typeof '+p.funcao+'==="function"?'+p.funcao+':undefined;')();
if(typeof f!=='function'){r={erro:'a função '+p.funcao+' não existe no código'};}else{let ok=0;const falhas=[];
for(const [args,esperado] of p.casos){let v;try{v=f(...args);}catch(x){v='erro: '+(x&&x.message);}
if(Object.is(v,esperado))ok++;else if(falhas.length<3)falhas.push(JSON.stringify(args)+' deu '+JSON.stringify(v)+' (esperado '+JSON.stringify(esperado)+')');}
r={passou:ok,total:p.casos.length,falhas};}}catch(x){r={erro:'o código não roda: '+String(x&&x.message).slice(0,120)};}
process.stdout.write(JSON.stringify(r));});`;

/**
 * Roda o código que a IA escreveu num processo Node separado e isolado (sem ler nem gravar arquivos, sem abrir outros
 * programas, sem as variáveis do ambiente, com prazo) e confere os casos. Nunca no processo do gemini-code.
 * @returns {Promise<{ passou, total, falhas } | { erro } | { pulado }>}
 */
function rodarCodigo(resposta, { funcao, casos }, { spawnFn = require('child_process').spawn, prazoMs = PRAZO_CODIGO_MS } = {}) {
  const flag = flagDePermissao();
  if (!flag) return Promise.resolve({ pulado: 'o Node deste aparelho não isola um processo (precisa do Node 20 ou mais novo)' });
  const codigo = codigoDaResposta(resposta).slice(0, 20000);
  return new Promise((resolve) => {
    let saida = '';
    let fim = false;
    const acabar = (r) => { if (!fim) { fim = true; resolve(r); } };
    let filho;
    try {
      filho = spawnFn(process.execPath, [flag, '-e', CORREDOR], {
        cwd: require('os').tmpdir(), env: {}, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout: prazoMs, killSignal: 'SIGKILL',
      });
    } catch (e) { acabar({ erro: `não consegui rodar o Node: ${linhaLimpa(e && e.message, 80)}` }); return; }
    filho.stdout.on('data', (d) => { if (saida.length < 20000) saida += d; });
    filho.on('error', () => acabar({ erro: 'não consegui rodar o Node' }));
    filho.on('close', (code, sinal) => {
      if (sinal) { acabar({ erro: `o código não terminou em ${Math.round(prazoMs / 1000)} s` }); return; }
      try { acabar(JSON.parse(saida)); } catch { acabar({ erro: 'o código não devolveu resultado' }); }
    });
    filho.stdin.on('error', () => {});
    filho.stdin.end(JSON.stringify({ codigo, funcao, casos }));
  });
}
const PERGUNTA_IMAGEM = 'Qual é a cor desta imagem? Responda só com o nome da cor, em português.';
const PRAZO_PERGUNTA_MS = 90000;
const PRAZO_CAMERA_MS = 15000;
const MAX_CAMERAS = 4;
const MAX_VEZES = 5;
const ICONES = Object.freeze({ ok: '✓', aviso: '!', falhou: '✗', pulado: '–' });

const seg = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1).replace('.', ',')} s`;
const linhaLimpa = (t, max = 200) => semSegredos(String(t == null ? '' : t)).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); // eslint-disable-line no-control-regex
const item = (estado, nome, texto, extra = {}) => ({ estado, nome, texto: linhaLimpa(texto, 300), ...extra, ...(extra.dica ? { dica: linhaLimpa(extra.dica, 200) } : {}) });
const mediana = (l) => { const a = [...l].sort((x, y) => x - y); const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };

/** Um PNG de 32×32 de uma cor só (o que o Gemini tem de reconhecer), feito aqui, sem arquivo. */
function pngDeUmaCor([r, g, b], lado = 32) {
  const pedaco = (tipo, dados) => {
    const t = Buffer.from(tipo, 'ascii');
    const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, dados])) >>> 0);
    return Buffer.concat([tam, t, dados, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0); ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  const linha = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: lado }, () => [r, g, b]).flat())]);
  const cru = Buffer.concat(Array.from({ length: lado }, () => linha));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pedaco('IHDR', ihdr), pedaco('IDAT', zlib.deflateSync(cru)), pedaco('IEND', Buffer.alloc(0))]);
}
const CORES = Object.freeze([
  Object.freeze({ nome: 'vermelho', rgb: [220, 20, 20], aceita: /vermelh|red/i }),
  Object.freeze({ nome: 'verde', rgb: [20, 170, 40], aceita: /verde|green/i }),
  Object.freeze({ nome: 'azul', rgb: [20, 60, 220], aceita: /azul|blue/i }),
]);

/**
 * Uma pergunta pelo caminho do chat: o "Melhorar o pedido" quando ele entraria (a mesma regra do chat), depois o
 * agente sem ferramentas. Mede o primeiro pedaço e o total, do ponto de vista de quem espera.
 */
async function medir(d, texto, { imagens = [] } = {}) {
  const inicio = d.agora();
  let melhorarMs = 0;
  let enviado = texto;
  if (!imagens.length && d.melhorarLigado() && d.precisaMelhorar(texto)) {
    const m = await d.melhorar(texto);
    melhorarMs = d.agora() - inicio;
    if (m && m.melhorado) enviado = m.texto;
  }
  let primeira = null;
  const ctrl = new AbortController();
  const prazo = setTimeout(() => ctrl.abort(), d.prazoPerguntaMs);
  try {
    const r = await d.runOnce(enviado, {
      allowedTools: [], maxSteps: 2, imagens, signal: ctrl.signal,
      onText: (p) => { if (primeira === null && String(p || '').trim()) primeira = d.agora() - inicio; },
      onAviso: () => {},
    });
    const total = d.agora() - inicio;
    const resposta = String((r && r.text) || '');
    if (ctrl.signal.aborted) return { erro: `não terminou em ${Math.round(d.prazoPerguntaMs / 1000)} s` };
    return { primeiraMs: primeira === null ? total : primeira, totalMs: total, melhorarMs, resposta, transmitiu: primeira !== null };
  } catch (e) {
    return { erro: linhaLimpa((e && e.message) || 'falhou') };
  } finally {
    clearTimeout(prazo);
  }
}

async function testarVelocidade(d, vezes, anotar) {
  for (const [k, p] of PERGUNTAS.entries()) {
    const medidas = [];
    let erro = '';
    let conferiu = true;
    const testes = [];
    for (let i = 0; i < vezes; i++) {
      const m = await medir(d, p.texto);
      if (m.erro) { erro = m.erro; break; }
      medidas.push(m);
      if (p.casos) {
        const r = await d.rodarCodigo(m.resposta, p);
        testes.push(r);
        if (r.pulado === undefined && !(r.total && r.passou === r.total)) conferiu = false;
      } else if (!p.confere(m.resposta)) conferiu = false;
    }
    if (!medidas.length) {
      anotar(item('falhou', p.nome, erro || 'sem resposta'));
      // a primeira já falhou (a chave, a cota, a internet): as outras dariam o mesmo erro e gastariam a cota à toa
      if (k === 0) {
        for (const resto of PERGUNTAS.slice(1)) anotar(item('pulado', resto.nome, 'pulei: a conversa simples já falhou (veja acima)'));
        return false;
      }
      continue;
    }
    const primeira = mediana(medidas.map((m) => m.primeiraMs));
    const total = mediana(medidas.map((m) => m.totalMs));
    const melhorar = mediana(medidas.map((m) => m.melhorarMs));
    const partes = [`primeira resposta em ${seg(primeira)}, completa em ${seg(total)}`];
    if (melhorar) partes.push(`${seg(melhorar)} disso no "Melhorar o pedido"`);
    if (vezes > 1) partes.push(`mediana de ${medidas.length} vezes`);
    if (!medidas.every((m) => m.transmitiu)) partes.push('veio inteira no fim, sem aparecer aos poucos');
    // o código que a IA escreveu, rodado: o resultado da última vez (e a falha de qualquer uma)
    if (testes.length) {
      const ruim = testes.find((r) => r.erro || (r.total && r.passou !== r.total));
      const r = ruim || testes[testes.length - 1];
      if (r.pulado) partes.push(`o código não foi rodado: ${r.pulado}`);
      else if (r.erro) partes.push(`o código gerado falhou: ${r.erro}`);
      else if (r.passou === r.total) partes.push(`o código gerado rodou e acertou ${r.passou} de ${r.total} testes`);
      else partes.push(`o código gerado acertou ${r.passou} de ${r.total} testes (${(r.falhas || []).join('; ')})`);
    }
    const estado = erro ? 'aviso' : !conferiu ? 'aviso' : 'ok';
    const naoConferiu = !conferiu && !testes.length ? '; a resposta não passou na conferência' : '';
    anotar(item(estado, p.nome, `${partes.join('; ')}${naoConferiu}${erro ? `; parou numa das vezes: ${erro}` : ''}`, {
      medida: {
        primeiraMs: primeira, totalMs: total, melhorarMs: melhorar, vezes: medidas.length, caracteres: medidas.map((m) => m.resposta.length), conferiu,
        ...(testes.length ? { testes: testes.map((r) => (r.pulado ? { pulado: true } : r.erro ? { erro: linhaLimpa(r.erro, 120) } : { passou: r.passou, total: r.total })) } : {}),
      },
    }));
  }
  return true;
}

async function testarImagem(d, anotar) {
  const cor = CORES[Math.floor(d.sorte() * CORES.length) % CORES.length];
  const png = pngDeUmaCor(cor.rgb);
  const m = await medir(d, PERGUNTA_IMAGEM, { imagens: [{ inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] });
  if (m.erro) { anotar(item('falhou', 'Imagem para o Gemini', m.erro)); return; }
  const acertou = cor.aceita.test(m.resposta);
  anotar(item(acertou ? 'ok' : 'aviso', 'Imagem para o Gemini',
    acertou ? `viu a cor certa (${cor.nome}) em ${seg(m.totalMs)}` : `mandei uma imagem ${cor.nome} e a resposta foi outra ("${linhaLimpa(m.resposta, 40)}")`,
    { medida: { totalMs: m.totalMs, cor: cor.nome, acertou } }));
}

async function testarCameras(d, anotar) {
  let sistema;
  try { sistema = d.cameras(); } catch (e) { anotar(item('falhou', 'Câmeras', linhaLimpa(e && e.message))); return; }
  const lista = (sistema.listar() || []).filter((c) => c && c.consentida);
  if (!lista.length) { anotar(item('pulado', 'Câmeras', 'nenhuma câmera cadastrada e liberada (cadastre com: gemini-code cameras)')); return; }
  for (const c of lista.slice(0, MAX_CAMERAS)) {
    const nome = `Câmera ${linhaLimpa(c.nome || c.id, 40)}`;
    try {
      const r = await sistema.testar(c.id, { timeoutMs: d.prazoCameraMs });
      anotar(r && r.ok ? item('ok', nome, `mandou um quadro em ${seg(r.ms)}`, { medida: { totalMs: r.ms } }) : item('falhou', nome, (r && r.erro) || 'não mandou imagem'));
    } catch (e) {
      anotar(item('falhou', nome, (e && e.message) || 'falhou'));
    }
  }
  if (lista.length > MAX_CAMERAS) anotar(item('pulado', 'Câmeras', `testei as ${MAX_CAMERAS} primeiras de ${lista.length}`));
}

function testarZap(d, anotar) {
  const a = d.zap();
  const regras = a.lerRegras();
  // a mesma conferência do servico.js: instalada e dentro da pasta do modo zap
  const lib = (() => {
    try { return fs.realpathSync(require.resolve('@whiskeysockets/baileys', { paths: [a.P.lib] })).startsWith(fs.realpathSync(a.P.lib) + path.sep); } catch { return false; }
  })();
  const conectado = a.temSessao();
  const partes = [lib ? 'biblioteca instalada' : 'biblioteca não instalada (gemini-code zap instalar)',
    conectado ? 'WhatsApp conectado neste aparelho' : 'WhatsApp não conectado (gemini-code zap conectar)',
    regras.ligado ? `respostas ligadas, modo ${regras.modo}` : 'respostas desligadas'];
  const estado = lib && conectado ? 'ok' : lib || conectado ? 'aviso' : 'pulado';
  anotar(item(estado, 'Modo zap', partes.join('; '), { medida: { biblioteca: lib, conectado, ligado: regras.ligado, modo: regras.modo } }));
}

function padroes() {
  const cfg = () => require('./config').loadConfig();
  return {
    agora: () => Date.now(),
    sorte: Math.random,
    cfg,
    runOnce: (texto, o) => require('./agent').runOnce(texto, o),
    rodarCodigo: (t, p) => rodarCodigo(t, p),
    usaGemini: (c) => require('./testeReal').usaGemini(c),
    melhorarLigado: () => require('./melhorarPedido').ligado(cfg()),
    // a mesma regra da conversa (v0.107.0): só um pedido de criar algo passa pelo "Melhorar o pedido" antes da resposta
    precisaMelhorar: (t) => require('./site/publico/resposta-nucleo').valeMelhorarAntes(t) && require('./site/publico/melhorar-nucleo').precisaMelhorar(t),
    melhorar: (t) => require('./melhorarPedido').melhorar(t, { cfg: cfg() }),
    cameras: () => require('./cameras/agent').obterSistema({ aoAlerta: () => {} }),
    zap: () => require('./zap/armazem').criarArmazem(),
    pasta: () => path.join(require('./config').HOME_DIR, 'diagnosticos'),
    prazoPerguntaMs: PRAZO_PERGUNTA_MS,
    prazoCameraMs: PRAZO_CAMERA_MS,
    aoTestar: () => {},
  };
}

/**
 * Roda tudo na ordem; `aoTestar(item)` recebe cada linha assim que sai.
 * @param {{ vezes?: number, imagem?: boolean, cameras?: boolean }} opcoes
 */
async function diagnosticar(opcoes = {}, deps = {}) {
  const d = { ...padroes(), ...deps };
  const vezes = Math.max(1, Math.min(MAX_VEZES, Math.round(Number(opcoes.vezes)) || 1));
  const lista = [];
  const anotar = (r) => { lista.push(r); try { d.aoTestar(r); } catch { /* quem mostra não derruba */ } };
  const cfg = d.cfg();
  const inicio = new Date(d.agora());
  const ambiente = {
    quando: inicio.toISOString(), node: process.version, plataforma: process.platform,
    termux: Boolean(process.env.TERMUX_VERSION || process.env.PREFIX && /com\.termux/.test(process.env.PREFIX)),
    provedor: linhaLimpa(cfg.provider || 'gemini', 40), modelo: linhaLimpa(cfg.model || '', 80),
    pensamento: linhaLimpa(cfg.pensamento || 'auto', 20), pensamentoAdaptativo: cfg.pensamentoAdaptativo !== false,
    melhorarPedido: Boolean(d.melhorarLigado()), chaveDoGemini: cfg.apiKey ? 'configurada' : 'não configurada',
  };
  const etapa = async (nome, fn) => { try { await fn(); } catch (e) { anotar(item('falhou', nome, (e && e.message) || 'falhou')); } };
  // sem a chave, o Gemini nem é chamado: uma linha clara no lugar de quatro erros iguais
  if (!cfg.apiKey && d.usaGemini(cfg)) {
    anotar(item('falhou', 'Chave do Gemini', 'não configurada: sem ela não dá para medir a velocidade nem a imagem', {
      dica: 'pegue uma grátis em aistudio.google.com/apikey e guarde com: gemini-code config set-key',
    }));
  } else {
    let respondeu = true;
    await etapa('Velocidade', async () => { respondeu = await testarVelocidade(d, vezes, anotar); });
    if (!respondeu) anotar(item('pulado', 'Imagem para o Gemini', 'pulei: a conversa simples já falhou (veja acima)'));
    else if (opcoes.imagem !== false) await etapa('Imagem para o Gemini', () => testarImagem(d, anotar));
    else anotar(item('pulado', 'Imagem para o Gemini', 'pulada (--sem-imagem)'));
  }
  if (opcoes.cameras !== false) await etapa('Câmeras', () => testarCameras(d, anotar));
  else anotar(item('pulado', 'Câmeras', 'puladas (--sem-cameras)'));
  await etapa('Modo zap', () => testarZap(d, anotar));
  return { ambiente, itens: lista, duracaoMs: d.agora() - inicio.getTime() };
}

function formatar(r) {
  const primeira = `${ICONES[r.estado] || '?'} ${r.nome}: ${r.texto}`;
  return r.dica ? `${primeira}\n    → ${r.dica}` : primeira;
}

/** O relatório em texto (o que a pessoa pode mandar para alguém olhar): sem chave, sem senha, sem as respostas. */
function relatorioEmTexto(res) {
  const a = res.ambiente;
  const n = (e) => res.itens.filter((i) => i.estado === e).length;
  return [
    `Diagnóstico do Gemini Code — ${a.quando}`,
    `Aparelho: ${a.termux ? 'Termux (Android)' : a.plataforma}, Node ${a.node}`,
    `IA: ${a.provedor}${a.modelo ? `, modelo ${a.modelo}` : ''}; pensamento ${a.pensamento}${a.pensamentoAdaptativo ? ' (adaptativo)' : ''}; Melhorar o pedido ${a.melhorarPedido ? 'ligado' : 'desligado'}; chave do Gemini ${a.chaveDoGemini}`,
    '',
    ...res.itens.map(formatar),
    '',
    `Resumo: ${n('ok')} funcionando${n('aviso') ? `, ${n('aviso')} com aviso` : ''}${n('falhou') ? `, ${n('falhou')} com problema` : ''}${n('pulado') ? `, ${n('pulado')} não testado${n('pulado') === 1 ? '' : 's'}` : ''}. Levou ${seg(res.duracaoMs)}.`,
  ].map((l) => semSegredos(l)).join('\n') + '\n';
}

/** Grava o relatório (.txt e .json) na pasta só da pessoa; devolve os caminhos. A chave nunca entra. */
function salvar(res, { pasta, chave = '' } = {}) {
  fs.mkdirSync(pasta, { recursive: true, mode: 0o700 });
  const st = fs.lstatSync(pasta);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('a pasta dos diagnósticos não é uma pasta comum');
  const nome = `diagnostico-${res.ambiente.quando.replace(/[:.]/g, '-').replace(/Z$/, '')}`;
  const tirarChave = (t) => (chave && chave.length >= 8 ? t.split(chave).join('[chave]') : t);
  const txt = path.join(pasta, `${nome}.txt`);
  const json = path.join(pasta, `${nome}.json`);
  fs.writeFileSync(txt, tirarChave(relatorioEmTexto(res)), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(json, tirarChave(semSegredos(`${JSON.stringify(res, null, 2)}\n`)), { mode: 0o600, flag: 'wx' });
  return { txt, json };
}

module.exports = { PERGUNTAS, CORES, MAX_VEZES, pngDeUmaCor, codigoDaResposta, rodarCodigo, flagDePermissao, medir, diagnosticar, formatar, relatorioEmTexto, salvar, padroes };
