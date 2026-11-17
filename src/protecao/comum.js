// src/protecao/comum.js (v0.58.0) — o que as partes da proteção usam juntas: os níveis de um achado, a nota, os
// leitores das saídas dos comandos do Android e a conexão com o aparelho pelo adb.
// O adb é o mesmo da ferramenta "adb" (src/tools/adbTools.js): execFile com uma lista de argumentos e, no aparelho,
// cada argumento entre aspas simples (noAparelho). Os scripts de leitura são FIXOS: nada que venha do modelo, de um
// app ou de um arquivo entra neles. Um nome de pacote ou de componente só chega a um comando depois de conferido.
'use strict';

// perigo > atencao > info > ok
const NIVEIS = Object.freeze({ ok: 0, info: 1, atencao: 2, perigo: 3 });
const ROTULO = Object.freeze({ perigo: 'PERIGO', atencao: 'ATENÇÃO', info: 'info', ok: 'ok' });
const PESO = Object.freeze({ perigo: 25, atencao: 8, info: 0, ok: 0 });

const PACOTE_OK = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/;
// com.app/com.app.Servico, com.app/.Servico ou com.app/com.app.Fora$Dentro
const COMPONENTE_OK = /^([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)\/(\.?[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*)$/;

/**
 * Texto de fora (um nome de Wi-Fi, um nome de app, um trecho de mensagem) pronto para mostrar: sem controles C0/C1
 * (que o terminal executaria), sem os de direção (que reordenam o que se vê) e com tamanho máximo.
 */
function textoDeFora(texto, max = 200) {
  const { semControlesInvisiveis } = require('../ui/textoSeguro');
  let out = '';
  for (const ch of semControlesInvisiveis(String(texto ?? ''))) {
    const c = ch.codePointAt(0);
    out += c < 0x20 || (c >= 0x7f && c <= 0x9f) ? ' ' : ch;
  }
  out = out.replace(/\s+/g, ' ').trim();
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}

/** Um achado: o que foi visto, quanto preocupa e o que fazer. */
const achado = (nivel, titulo, detalhe = '', fazer = '') => ({ nivel, titulo, detalhe, fazer });

const maisGrave = (a, b) => (NIVEIS[b] > NIVEIS[a] ? b : a);

/** A nota (0 a 100) de uma lista de achados: cada perigo tira 25, cada atenção tira 8. */
function nota(achados) {
  return Math.max(0, Math.min(100, 100 - achados.reduce((s, a) => s + (PESO[a.nivel] || 0), 0)));
}
function rotuloDaNota(n) {
  if (n >= 90) return 'muito bom';
  if (n >= 75) return 'bom';
  if (n >= 50) return 'precisa de cuidados';
  return 'em risco';
}

/** Ordena do mais grave para o menos grave (estável). */
const ordenar = (lista) => [...lista].sort((a, b) => NIVEIS[b.nivel] - NIVEIS[a.nivel]);

// ---------------------------------------------------------------------------
// Leitores das saídas do Android
// ---------------------------------------------------------------------------
/** "[ro.build.version.sdk]: [34]" -> { 'ro.build.version.sdk': '34' } */
function lerGetprop(texto) {
  const props = {};
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^\[([^\]]{1,200})\]:\s*\[(.*)\]\s*$/.exec(l);
    if (m) props[m[1]] = m[2];
  }
  return props;
}

/** As seções de um script com marcas "@@nome" numa linha sozinha. */
function lerSecoes(texto) {
  const out = {};
  let atual = null;
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^@@([a-z0-9_]+)\s*$/.exec(l);
    if (m) { atual = m[1]; out[atual] = []; continue; }
    if (atual) out[atual].push(l);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n').trim()]));
}

/** O valor de um "settings get": "null" e vazio viram null. */
function valorDeSetting(texto) {
  const v = String(texto ?? '').split(/\r?\n/)[0].trim();
  return !v || v === 'null' ? null : v;
}

/** Linhas que são só um nome de pacote (appops query-op, cmd role get-role-holders). */
function lerListaDePacotes(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    const p = l.trim().replace(/^package:/, '');
    if (PACOTE_OK.test(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

/** "com.a/com.a.S:com.b/.S2" (enabled_accessibility_services, enabled_notification_listeners, input methods). */
function lerComponentes(texto) {
  const v = valorDeSetting(texto);
  if (!v) return [];
  const out = [];
  for (const parte of v.split(':')) {
    const c = parte.split(';')[0].trim(); // métodos de entrada: "pacote/classe;subtipo;subtipo"
    const m = COMPONENTE_OK.exec(c);
    if (m && !out.some((o) => o.componente === c)) out.push({ pacote: m[1], componente: c });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Conexão com o aparelho pelo adb
// ---------------------------------------------------------------------------
const LOCAL = /^(?:127\.0\.0\.1|localhost|\[?::1\]?)(?::\d+)?$/i;

/** "List of devices attached\nABC\tdevice\n..." -> [{ serial, estado }] */
function lerDispositivos(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/).slice(1)) {
    const m = /^(\S+)\s+(device|unauthorized|offline|recovery|sideload|bootloader|authorizing|no permissions)\b/.exec(l.trim());
    if (m) out.push({ serial: m[1], estado: m[2] });
  }
  return out;
}

const COMO_LIGAR_ADB = [
  'Para olhar os apps, a proteção usa o adb do próprio celular (sem root). Uma vez só (Android 11 ou mais novo):',
  '  1. Configurações > Sobre o telefone > toque 7 vezes em "Número da versão" (liga as Opções do desenvolvedor).',
  '  2. Opções do desenvolvedor > Depuração por Wi-Fi > ligue (precisa estar num Wi-Fi).',
  '  3. Toque em "Parear dispositivo com código": aparece um IP:PORTA e um código de 6 dígitos.',
  '     Com a tela dividida (Termux de um lado), rode: gemini-code adb parear 127.0.0.1:PORTA CODIGO',
  '  4. Na tela "Depuração por Wi-Fi" aparece outro IP:PORTA (a de conectar). Rode: gemini-code adb conectar 127.0.0.1:PORTA',
  '  5. Pronto: gemini-code protecao verificar. (Termux: pkg install android-tools, se faltar o adb.)',
  'A depuração por Wi-Fi desliga sozinha quando você troca de rede; é só conectar de novo (passo 4).',
];

/**
 * Acha o aparelho e devolve como falar com ele. Escolhe, nesta ordem: o `alvo` pedido, o adbSerial do config (se
 * estiver conectado), o único aparelho conectado, ou o próprio celular (127.0.0.1) quando houver mais de um.
 * @returns {Promise<{ alvo: string, executar: Function, rodar: Function, local: boolean } | { erro: string, ajuda: string[] }>}
 */
async function conectarAparelho({ alvo, cfg, adbTools = require('../tools/adbTools'), plataforma = process.platform } = {}) {
  const config = cfg || require('../config').loadConfig();
  const caminho = config.adbPath || 'adb';
  const rodar = (argv) => adbTools.rodarAdb(caminho, argv);
  let pedido = alvo || '';
  if (pedido) {
    try { pedido = adbTools.validarAlvo(pedido); } catch (e) { return { erro: e.message, ajuda: [] }; }
  }
  // ip:porta (ou o próprio celular pela depuração por Wi-Fi): conecta antes, como as rotinas de TV
  const precisaConectar = (s) => /:\d+$/.test(s) || /^\d{1,3}(\.\d{1,3}){3}$/.test(s);
  if (pedido && precisaConectar(pedido)) {
    const r = await rodar(['connect', adbTools.hostPorta(pedido, config.adbPorta)]);
    if (r.erro) return { erro: r.erro, ajuda: /não encontrado/.test(r.erro) ? COMO_LIGAR_ADB : [] };
  }
  const lista = await rodar(['devices']);
  if (lista.erro) return { erro: lista.erro, ajuda: /não encontrado/.test(lista.erro) ? COMO_LIGAR_ADB : [] };
  const aparelhos = lerDispositivos(lista.stdout);
  const prontos = aparelhos.filter((a) => a.estado === 'device');
  let escolhido = null;
  if (pedido) escolhido = prontos.find((a) => a.serial === pedido || a.serial === adbTools.hostPorta(pedido, config.adbPorta));
  else if (config.adbSerial && prontos.some((a) => a.serial === config.adbSerial)) escolhido = prontos.find((a) => a.serial === config.adbSerial);
  else if (prontos.length === 1) [escolhido] = prontos;
  else if (prontos.length > 1) escolhido = prontos.find((a) => LOCAL.test(a.serial)) || null;
  if (!escolhido) {
    const naoAutorizado = aparelhos.find((a) => a.estado === 'unauthorized');
    if (naoAutorizado) return { erro: `o aparelho ${naoAutorizado.serial} ainda não autorizou esta conexão: aceite o aviso "Permitir depuração" na tela dele.`, ajuda: [] };
    if (prontos.length > 1) return { erro: `há ${prontos.length} aparelhos conectados (${prontos.map((a) => a.serial).join(', ')}): escolha um com --alvo.`, ajuda: [] };
    return { erro: pedido ? `não consegui falar com ${pedido} pelo adb.` : 'nenhum aparelho conectado pelo adb.', ajuda: COMO_LIGAR_ADB };
  }
  const serial = escolhido.serial;
  const executar = (argv) => rodar(adbTools.comAlvo(serial, adbTools.noAparelho(...argv)));
  // o próprio celular: o gemini-code roda no Termux dele e o adb fala com 127.0.0.1
  return { alvo: serial, executar, rodar: (argv) => rodar(adbTools.comAlvo(serial, argv)), local: plataforma === 'android' && LOCAL.test(serial) };
}

/**
 * A ação como se escreve, para as regras de permissão: "neutralizar com.x", "dns_ligar familia", "link site.com".
 * (permissions.alvos usa junto com o JSON dos argumentos.)
 */
function textoDaAcao(acao, args = {}) {
  const a = args && typeof args === 'object' ? args : {};
  const assunto = [a.pacote, a.perfil, a.host, a.url].find((v) => typeof v === 'string' && v.trim());
  return [String(acao || ''), assunto ? String(assunto).trim().slice(0, 300) : ''].filter(Boolean).join(' ');
}

/** Roda um script FIXO de leitura no aparelho (sh -c) e devolve as seções. Nada variável entra no script. */
async function lerScript(executar, script) {
  const r = await executar(['sh', '-c', script]);
  if (r.erro) return { erro: r.erro };
  return { secoes: lerSecoes(r.stdout) };
}

module.exports = {
  NIVEIS, ROTULO, PESO, PACOTE_OK, COMPONENTE_OK, COMO_LIGAR_ADB, LOCAL,
  achado, maisGrave, nota, rotuloDaNota, ordenar, textoDeFora,
  lerGetprop, lerSecoes, valorDeSetting, lerListaDePacotes, lerComponentes, lerDispositivos,
  conectarAparelho, lerScript, textoDaAcao,
};
