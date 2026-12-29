// src/permissions.js (v0.41.0)
// Regras de permissão no config.json (que o modelo não consegue gravar):
//   "permissoes": { "negar": ["run_shell(git push*)", "write_file(*.env)"], "permitir": ["run_shell(npm test*)"] }
// - Formato: FERRAMENTA ou FERRAMENTA(PADRÃO). FERRAMENTA aceita * (ex.: "mcp__github__*").
//   PADRÃO é comparado com o alvo da chamada: comando (run_shell), caminho (arquivos), URL
//   (web_fetch); nas demais, o JSON dos argumentos. * = qualquer sequência (inclusive "/"), ? = 1 caractere.
// - negar: bloqueia antes de executar, em qualquer modo (chat, run, subagente, workflow).
//   Num comando composto (;, &, &&, ||, |, quebra de linha) ou com subcomando ($(...), `...`,
//   (...), { ...; }) basta UMA parte bater.
// - permitir: só dispensa a confirmação do run_shell, e nunca para comando composto ou com
//   redirecionamento/substituição — senão "npm test*" liberaria "npm test && rm -rf ~".
//   Comando destrutivo ou que toca arquivo protegido continua pedindo confirmação.
'use strict';

const path = require('path');
const { caminhoReal, dobrarCaminho, semCaixa } = require('./caminhos');

function globParaRegex(glob, flags = 's') {
  const esc = String(glob).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, flags);
}

function parseRegra(regra) {
  const m = String(regra).trim().match(/^([^()\s]+)(?:\((.*)\))?$/s);
  if (!m) return null;
  const padrao = m[2] === undefined ? null : m[2].trim();
  return {
    texto: String(regra).trim(), ferramenta: globParaRegex(m[1]), padrao: padrao === null ? null : globParaRegex(padrao),
    // v0.107.0: para um caminho, como o disco compara: no Windows e no Mac, "*.env" também é o ".ENV"
    padraoDeCaminho: padrao === null ? null : globParaRegex(process.platform === 'win32' ? padrao.replace(/\\/g, '/') : padrao, semCaixa(process.platform) ? 'si' : 's'),
  };
}

const CAMPOS_CAMINHO = new Set(['read_file', 'write_file', 'edit_file', 'list_dir', 'search_files', 'glob_files', 'read_skill']);

/** Alvos de uma chamada (uma ou mais strings) contra os quais o PADRÃO é testado. */
function alvos(nome, args = {}) {
  if (nome === 'run_shell') return [String(args.command || '')];
  if (nome === 'web_fetch') return urls(args.url);
  if (nome === 'pesquisar') return [String(args.consulta || ''), JSON.stringify(args)]; // v0.112.0: "negar": ["pesquisar(*cliente*)"]
  // v0.44.0: no navegador, as regras olham a URL (ex.: "negar": ["browser(*banco*)"]); sem URL, a chamada inteira.
  if (nome === 'browser') return args.url ? urls(args.url) : [JSON.stringify(args)];
  // v0.44.1: no adb, o comando como se escreve ("tecla ok", "abrir_app com.netflix.ninja") — antes só o JSON
  // ({"acao":"tecla",...}) e os exemplos "adb(tecla*)" da documentação nunca batiam. O JSON continua valendo.
  if (nome === 'adb') return [textoAdb(args), JSON.stringify(args)];
  // v0.47.0: no computador, também o comando como se escreve ("tecla ctrl+c", "clicar 100 200", "tela")
  if (nome === 'computador') return [require('./computador').textoDaAcao(String(args.acao || ''), args), JSON.stringify(args)];
  // v0.55.0: no telefone e no jogo, também como se escreve ("whatsapp 5511912345678", "ligar contato:mae",
  // "retroarch pausar", "controle a a start", "ligar pc")
  if (nome === 'telefone') return [require('./telefone').textoDaAcao(String(args.acao || ''), args), JSON.stringify(args)];
  if (nome === 'jogo') return [require('./jogo').textoDaAcao(String(args.acao || ''), args), JSON.stringify(args)];
  // v0.58.0: na proteção, "neutralizar com.x", "dns_ligar familia", "link site.com"
  if (nome === 'protecao') return [require('./protecao/comum').textoDaAcao(String(args.acao || ''), args), JSON.stringify(args)];
  // v0.59.0: no criador de design, "adicionar meu-app", "remover meu-app", "exportar meu-app"
  if (nome === 'design') return [[String(args.acao || ''), typeof args.arquivo === 'string' ? args.arquivo : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.60.0: no antivírus, "verificar /sdcard/Download", "isolar arquivo.apk", "apagar ID"
  if (nome === 'antivirus') return [[String(args.acao || ''), typeof args.caminho === 'string' ? args.caminho : typeof args.id === 'string' ? args.id : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.61.0: no xadrez, "analisar", "avaliar_lance e2e4", "problema mate-dama" (a ferramenta só calcula; nunca pergunta)
  if (nome === 'xadrez') return [[String(args.acao || ''), typeof args.lance === 'string' ? args.lance : typeof args.id === 'string' ? args.id : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.66.0: no futebol, "registrar Sub-15" (anotar um treino no registro: o resto só calcula e nunca pergunta)
  if (nome === 'futebol') return [[String(args.acao || ''), typeof args.grupo === 'string' ? args.grupo : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.68.0: no Google, "agenda", "nao_lidos", "emails from:banco", "evento Dentista" (só leituras e o link do evento)
  if (nome === 'google') return [[String(args.acao || ''), typeof args.busca === 'string' ? args.busca : typeof args.titulo === 'string' ? args.titulo : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.63.0: nas automações, "propor", "ver ID" (a ferramenta só propõe; nunca salva nem agenda)
  if (nome === 'automacao') return [[String(args.acao || ''), typeof args.id === 'string' ? args.id : ''].filter(Boolean).join(' '), JSON.stringify(args)];
  // v0.62.0: na Bíblia, "ler João 3:16", "buscar amor", "iniciar ano", "favoritar Fp 4:13"
  if (nome === 'biblia' || nome === 'biblia_plano') {
    const alvo = ['referencia', 'termo', 'plano'].map((k) => args[k]).find((v) => typeof v === 'string' && v.trim());
    return [[String(args.acao || ''), alvo || ''].filter(Boolean).join(' '), JSON.stringify(args)];
  }
  if (nome === 'edit_files' && Array.isArray(args.edits)) return args.edits.flatMap((e) => caminhos(e && e.path));
  if (CAMPOS_CAMINHO.has(nome)) return caminhos(args.path || '.');
  return [JSON.stringify(args)];
}

// URL como o modelo escreveu e normalizada (HTTPS://Exemplo.COM:443/x → https://exemplo.com/x): sem isso
// variações de maiúsculas/porta padrão escapavam de web_fetch(https://exemplo.com/*).
// v0.47.0: + direcao/x/y/x2/y2 ("tocar 540 1210", "tocar Enviar", "deslizar cima")
const CAMPOS_ADB = ['tecla', 'app', 'link', 'texto', 'espaco', 'chave', 'valor', 'comando', 'arquivo', 'porta', 'linhas', 'direcao', 'x', 'y', 'x2', 'y2'];
function textoAdb(args) {
  const partes = [String(args.acao || '')];
  // conectar/desconectar/parear: o alvo é o assunto do comando ("conectar 192.168.0.50")
  if (['conectar', 'desconectar', 'parear'].includes(args.acao) && args.alvo) partes.push(String(args.alvo));
  for (const c of CAMPOS_ADB) if (args[c] !== undefined && args[c] !== null && args[c] !== '') partes.push(String(args[c]));
  return partes.join(' ');
}

function urls(u) {
  const bruta = String(u || '');
  let normal = '';
  try { normal = new URL(bruta.trim()).href; } catch { /* inválida: fica só a bruta */ }
  return [...new Set([bruta, normal].filter(Boolean))];
}

// Caminho como o modelo escreveu, relativo ao cwd e absoluto: "*.env" pega os três jeitos. v0.107.0: e também o caminho
// real — por um atalho (link), a regra "negar" do arquivo de verdade não batia. No Windows, com "/" (as regras se
// escrevem com "/" em todo sistema) e na forma em que o disco lê ("x.env::$DATA" e "x.env." são o x.env).
function caminhos(p) {
  if (typeof p !== 'string' || !p) return [];
  const abs = path.resolve(p);
  const real = caminhoReal(abs);
  const pasta = caminhoReal(process.cwd());
  const formas = [p, path.relative(process.cwd(), abs) || '.', abs, path.relative(pasta, real) || '.', real];
  if (process.platform !== 'win32') return [...new Set(formas)];
  return [...new Set(formas.flatMap((f) => [f, dobrarCaminho(f)]).map((f) => f.replace(/\\/g, '/')))];
}

// Separa também & (segundo plano), $( ` ( ) { }: sem isso "true & git push", "echo $(git push)"
// e "(git push)" escapavam de run_shell(git push*). Partes a mais só deixam o "negar" mais rígido.
const PARTES_SHELL = /&&|\|\||\$\(|[;|&\n`(){}]/;
const METACARACTERES = /[;&|`<>\n]|\$\(/;

function bate(regra, nome, args, { cadaParteDoShell = false } = {}) {
  if (!regra.ferramenta.test(nome)) return false;
  if (!regra.padrao) return true;
  let lista = alvos(nome, args);
  if (cadaParteDoShell && nome === 'run_shell') lista = [...lista, ...lista[0].split(PARTES_SHELL).map((s) => s.trim()).filter(Boolean)];
  const padrao = CAMPOS_CAMINHO.has(nome) || nome === 'edit_files' ? regra.padraoDeCaminho : regra.padrao;
  return lista.some((a) => padrao.test(a));
}

function regrasDe(cfg, chave) {
  const lista = cfg && cfg.permissoes && Array.isArray(cfg.permissoes[chave]) ? cfg.permissoes[chave] : [];
  return lista.map(parseRegra).filter(Boolean);
}

// edit_files (v0.41.0) faz o mesmo que várias chamadas de edit_file: regras e hooks escritos para
// edit_file valem para cada edição dele — senão "negar": ["edit_file(*.env)"] era contornado.
function equivalentes(nome, args = {}) {
  if (nome === 'edit_files' && Array.isArray(args.edits)) return args.edits.filter((e) => e && typeof e === 'object').map((e) => ({ nome: 'edit_file', args: e }));
  return [];
}

/** @returns {string|null} a regra de "negar" que bloqueia esta chamada, ou null. */
function negada(nome, args, cfg) {
  const chamadas = [{ nome, args }, ...equivalentes(nome, args)];
  const r = regrasDe(cfg, 'negar').find((regra) => chamadas.some((c) => bate(regra, c.nome, c.args, { cadaParteDoShell: true })));
  return r ? r.texto : null;
}

/** true se um comando SIMPLES bate numa regra de "permitir" do run_shell. */
function shellPermitido(command, cfg) {
  if (typeof command !== 'string' || METACARACTERES.test(command)) return false;
  return regrasDe(cfg, 'permitir').some((regra) => regra.padrao && bate(regra, 'run_shell', { command: command.trim() }));
}

/**
 * true se uma chamada (de qualquer ferramenta que NÃO seja o run_shell) bate numa regra de "permitir".
 * Usado pela ferramenta adb (src/tools/adbTools.js) para dispensar a confirmação de ações específicas,
 * ex.: "permitir": ["adb(tecla *)", "adb(abrir_app com.netflix*)"]. Não vale para run_shell (esse usa shellPermitido, que
 * é mais restrito por causa de comandos compostos).
 */
function permitido(nome, args, cfg) {
  if (nome === 'run_shell') return false;
  return regrasDe(cfg, 'permitir').some((regra) => bate(regra, nome, args));
}

function validar(regra) {
  return parseRegra(regra) ? null : `Regra inválida: "${regra}". Use FERRAMENTA ou FERRAMENTA(PADRÃO), ex.: run_shell(npm test*)`;
}

module.exports = { negada, shellPermitido, permitido, parseRegra, validar, globParaRegex, alvos, equivalentes };
