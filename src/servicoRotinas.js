// src/servicoRotinas.js (v0.64.0) — o serviço de rotinas (gemini-code routines service), que roda as automações, os
// lembretes e as rotinas no horário, do jeito que um celular precisa:
//  - um só por vez: a trava em ~/.gemini-code/rotinas-servico.json (o pid e desde quando). Dois serviços rodavam cada
//    rotina duas vezes (um agente gastando em dobro, um post publicado duas vezes). Um serviço que perde a trava para;
//  - o Termux acordado enquanto ele roda (termux-wake-lock): com a tela apagada, o Android congela o processo e nada
//    roda no horário;
//  - ligar em segundo plano (o botão da página de automações) e parar (gemini-code routines parar);
//  - ligar junto com o celular: um script em ~/.termux/boot (o app Termux:Boot roda os scripts dali quando o celular
//    liga). Só com o "sim" da pessoa, nunca por cima de um script que não é nosso, e nunca através de um link. No
//    computador (v0.107.0), cada sistema do jeito dele: src/pc/aoLigar.js.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { insistir, apagarArquivo } = require('./trocarArquivo');

const MARCA_BOOT = '# criado por "gemini-code routines boot"';
const NOME_BOOT = 'gemini-code-rotinas';
const PEDIDOS_SERVICO = new Set(['service', 'servico', 'serviço', 'worker']);

// no Windows, onde não dá para ver logo de quem é um pid, o serviço mostra que está vivo na data da trava
const SINAL_MS = 30000;
const VIDA_MS = 4 * SINAL_MS;

const trava = () => require('./config').SERVICO_ROTINAS_PATH;
const ehTermux = (env = process.env) => Boolean(env.PREFIX && /com\.termux/.test(env.PREFIX));

/** O processo existe? (EPERM: existe, mas é de outro usuário.) */
function pidVivo(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * É mesmo um serviço de rotinas do gemini-code? O pid de um serviço que morreu pode ter ido para outro programa (depois de
 * reiniciar o aparelho, é o comum). A linha de comando dele diz: no Linux e no Android, a do /proc; no Mac, a do ps. O
 * Windows não a mostra sem demora: lá vale o sinal na trava (estado).
 */
function ehServico(pid, {
  plataforma = process.platform, lerCmdline = (p) => fs.readFileSync(`/proc/${p}/cmdline`, 'utf8'),
  lerPs = (p) => require('child_process').spawnSync('/bin/ps', ['-ww', '-o', 'command=', '-p', String(p)], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).stdout,
} = {}) {
  if (!pidVivo(pid)) return false;
  if (plataforma === 'win32') return true;
  // o ps junta os argumentos com espaços, e a pasta do gemini-code também pode ter espaços
  if (plataforma === 'darwin') return /[\s/]gemini-code(?:\.js)? routines (?:service|servico|serviço|worker)(?:\s|$)/.test(lerPs(pid) || '');
  let cmd;
  try { cmd = lerCmdline(pid).split('\0').filter(Boolean); } catch { return !fs.existsSync('/proc/self'); }
  const i = cmd.findIndex((a) => /(^|[/\\])gemini-code(\.js)?$/.test(a));
  return i >= 0 && cmd[i + 1] === 'routines' && PEDIDOS_SERVICO.has(cmd[i + 2]);
}

function lerTrava() {
  try {
    const st = fs.lstatSync(trava());
    if (!st.isFile() || st.size > 4096) return null;
    const d = JSON.parse(fs.readFileSync(trava(), 'utf8'));
    return d && Number.isInteger(d.pid) ? { ...d, sinal: st.mtimeMs } : null;
  } catch { return null; }
}

/** Está rodando? { rodando, pid?, desde?, porta? } */
function estado(o = {}) {
  const d = lerTrava();
  if (!d || !ehServico(d.pid, o)) return { rodando: false };
  // no Windows, um sinal velho, ou de antes de o computador ligar, é de um serviço que já terminou
  const { plataforma = process.platform, uptime = os.uptime } = o;
  if (plataforma === 'win32' && Date.now() - d.sinal > Math.min(VIDA_MS, uptime() * 1000)) return { rodando: false };
  return { rodando: true, pid: d.pid, desde: typeof d.desde === 'string' ? d.desde : null, porta: Number.isInteger(d.porta) ? d.porta : null };
}

/**
 * Pega a trava para este processo. Lança { code: 'JA_RODANDO', estado } se outro serviço está rodando; uma trava velha
 * (o processo morreu, ou o pid agora é de outro programa) é trocada. Devolve liberar(), que só apaga a trava se ela
 * ainda for deste processo.
 */
function travar({ porta = null, pid = process.pid, ...o } = {}) {
  const p = trava();
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const conteudo = JSON.stringify({ pid, desde: new Date().toISOString(), porta });
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    try {
      insistir(() => fs.writeFileSync(p, conteudo, { flag: 'wx', mode: 0o600 })); // (no Windows, a trava que o serviço de antes acabou de soltar)
      const relogio = setInterval(() => { try { if (aindaDono({ pid })) fs.utimesSync(p, new Date(), new Date()); } catch { /* na próxima */ } }, SINAL_MS);
      relogio.unref();
      return () => { clearInterval(relogio); if (aindaDono({ pid })) { try { apagarArquivo(p, { esperaMs: 500 }); } catch { /* o próximo serviço vê que ela é velha */ } } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const atual = estado(o);
      if (atual.rodando) {
        const desde = atual.desde ? new Date(atual.desde).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '?';
        throw Object.assign(new Error(`o serviço de rotinas já está rodando (pid ${atual.pid}, desde ${desde})`), { code: 'JA_RODANDO', estado: atual });
      }
      try { apagarArquivo(p, { esperaMs: 500 }); } catch { /* tenta de novo */ }
    }
  }
  throw new Error('não consegui pegar a trava do serviço de rotinas');
}

/** A trava ainda é deste processo? (Se outro serviço tirou uma trava achando que era velha, este para.) */
function aindaDono({ pid = process.pid } = {}) {
  const d = lerTrava();
  return Boolean(d && d.pid === pid);
}

/**
 * Liga o serviço em segundo plano (o botão da página): o mesmo comando fixo, sem terminal, sem nada da página. Já
 * rodando: só diz. O serviço novo pega a trava; se dois pedidos chegarem juntos, o segundo serviço sai sozinho.
 */
function ligarEmSegundoPlano({ spawn = require('child_process').spawn, bin = path.join(__dirname, '..', 'bin', 'gemini-code.js'), cwd = null, env = process.env, ...o } = {}) {
  const atual = estado(o);
  if (atual.rodando) return { ja: true, ...atual };
  const filho = spawn(process.execPath, [bin, 'routines', 'service'], {
    detached: true, stdio: 'ignore', cwd: cwd || require('./config').pastaDoUsuario() || undefined, env, windowsHide: true,
  });
  if (filho.unref) filho.unref();
  return { ja: false, iniciado: true, pid: filho.pid };
}

/** Para o serviço que está rodando (SIGTERM: ele solta a trava e o wake lock e sai; no Windows, termina na hora). */
function parar({ matar = (pid, sinal) => process.kill(pid, sinal), plataforma = process.platform, ...o } = {}) {
  const atual = estado({ plataforma, ...o });
  if (!atual.rodando) return { parado: false };
  matar(atual.pid, 'SIGTERM');
  if (plataforma === 'win32' && aindaDono(atual)) fs.rmSync(trava(), { force: true });
  return { parado: true, pid: atual.pid };
}

/** Espera o serviço ligar (ou parar): ele leva um instante para pegar ou soltar a trava. Devolve se aconteceu. */
async function esperar(rodando, { prazoMs = 20000, ...o } = {}) {
  for (const fim = Date.now() + prazoMs; estado(o).rodando !== rodando;) {
    if (Date.now() > fim) return false;
    await new Promise((ok) => { setTimeout(ok, 150); });
  }
  return true;
}

/**
 * No Termux: termux-wake-lock (o celular não congela o serviço com a tela apagada). Devolve soltar(), que roda o
 * termux-wake-unlock. Fora do Termux, ou sem o comando (num lugar em que o modelo não grava), não faz nada.
 */
async function acordar({
  rodar = (nome, args, op) => require('./termuxApi').rodar(nome, args, op),
  achar = (nome) => require('./termuxApi').acharComando(nome),
  rodarSync = (programa) => require('child_process').spawnSync(programa, [], { timeout: 5000, stdio: 'ignore' }),
  noTermux = ehTermux(),
} = {}) {
  const nada = { acordado: false, soltar: async () => {}, soltarSync: () => {} };
  if (!noTermux) return nada;
  const r = await rodar('termux-wake-lock', [], { prazoMs: 10000 });
  if (!r || !r.ok) return { ...nada, motivo: (r && r.motivo) || 'falhou' };
  // o termux-wake-unlock achado agora (fora das pastas do modelo): na saída, o "exit" só roda código síncrono
  const desbloquear = achar('termux-wake-unlock');
  let solto = false;
  return {
    acordado: true,
    soltar: async () => { if (solto) return; solto = true; try { await rodar('termux-wake-unlock', [], { prazoMs: 10000 }); } catch { /* ao sair */ } },
    soltarSync: () => { if (solto || !desbloquear) return; solto = true; try { rodarSync(desbloquear); } catch { /* ao sair */ } },
  };
}

/** Uma pasta comum (não um link): cria se faltar. */
function pastaComum(dir) {
  let st = null;
  try { st = fs.lstatSync(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!st) { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); return; }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`${dir} não é uma pasta comum (é um link?)`);
}

const caminhoBoot = (home) => path.join(home, '.termux', 'boot', NOME_BOOT);

/** O script do Termux:Boot: acorda, vai para a casa e roda o serviço (a saída não vai para arquivo nenhum). */
function textoBoot({ prefix = process.env.PREFIX } = {}) {
  const shell = prefix && path.isAbsolute(prefix) ? path.join(prefix, 'bin', 'sh') : '/bin/sh';
  return `#!${shell}\n${MARCA_BOOT}: liga o serviço de rotinas (as automações, os lembretes e as rotinas) quando o celular liga.\n`
    + '# Para tirar: gemini-code routines boot remover\ntermux-wake-lock\ncd "$HOME" || exit 1\nexec gemini-code routines service >/dev/null 2>&1\n';
}

/** Cria (ou atualiza, se é nosso) o script do Termux:Boot. { arq, criado|atualizado } ou { arq, alheio: true }. */
function instalarBoot({ home, prefix } = {}) {
  const termux = path.join(home, '.termux');
  pastaComum(termux);
  pastaComum(path.join(termux, 'boot'));
  const arq = caminhoBoot(home);
  let st = null;
  try { st = fs.lstatSync(arq); } catch { /* não existe */ }
  if (st && !(st.isFile() && fs.readFileSync(arq, 'utf8').includes(MARCA_BOOT))) return { arq, alheio: true };
  fs.writeFileSync(arq, textoBoot({ prefix }), { mode: 0o700, flag: st ? 'w' : 'wx' });
  fs.chmodSync(arq, 0o700);
  return { arq, [st ? 'atualizado' : 'criado']: true };
}

/** Tira o script do Termux:Boot, se é nosso. */
function removerBoot({ home } = {}) {
  const arq = caminhoBoot(home);
  let st;
  try { st = fs.lstatSync(arq); } catch { return { arq, naoHavia: true }; }
  if (!st.isFile() || !fs.readFileSync(arq, 'utf8').includes(MARCA_BOOT)) return { arq, alheio: true };
  fs.unlinkSync(arq);
  return { arq, removido: true };
}

function bootInstalado({ home } = {}) {
  try { return fs.readFileSync(caminhoBoot(home), 'utf8').includes(MARCA_BOOT); } catch { return false; }
}

/** v0.107.0: o serviço liga junto com o aparelho? { onde: 'celular'|'computador', junto }, ou null onde isso não existe. */
function ligaJunto({ home = require('./config').pastaDoUsuario(), c, termux = ehTermux() } = {}) {
  if (termux) return { onde: 'celular', junto: bootInstalado({ home }) };
  const A = require('./pc/aoLigar');
  const k = c || require('./pc/sistema').contexto();
  return A.existe(k) ? { onde: 'computador', junto: Boolean(A.instalado(k, { casa: home })) } : null;
}
/**
 * Passa a ligar (ou não) junto com o aparelho, e liga agora também. Devolve ligaJunto() com `arquivo` (o criado ou os
 * tirados) e, se há algo a dizer à pessoa, `aviso`.
 */
async function ligarJunto(quer, { home = require('./config').pastaDoUsuario(), prefix = process.env.PREFIX, c, termux = ehTermux(), ligar = ligarEmSegundoPlano, aoLigar = require('./pc/aoLigar') } = {}) {
  const como = (r) => ({ ...ligaJunto({ home, c, termux }), ...r });
  if (termux) {
    const r = quer ? instalarBoot({ home, prefix }) : removerBoot({ home });
    if (r.alheio) throw new Error(`${r.arq} não foi criado pelo gemini-code: deixei como está.`);
    if (!quer) return como({ arquivo: r.removido ? [r.arq] : [] });
    ligar();
    return como({ arquivo: r.arq, aviso: 'falta o app Termux:Boot (da mesma loja do Termux), aberto uma vez depois de instalado: é ele que liga o serviço com o celular' });
  }
  const k = c || require('./pc/sistema').contexto();
  if (!quer) return como({ arquivo: await aoLigar.remover(k, { casa: home }) });
  const r = await aoLigar.criar(k, { casa: home });
  if (!r.ligou) ligar();
  return como({ arquivo: r.arquivo, ...(r.aviso ? { aviso: r.aviso } : {}) });
}

module.exports = {
  estado, travar, aindaDono, ligarEmSegundoPlano, parar, esperar, acordar, ehServico, pidVivo,
  instalarBoot, removerBoot, bootInstalado, textoBoot, caminhoBoot, MARCA_BOOT, ligaJunto, ligarJunto,
};
