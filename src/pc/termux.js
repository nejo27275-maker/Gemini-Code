// src/pc/termux.js (v0.107.0) — as funções do computador que o celular também tem, pelo Termux:API: volume, brilho, lanterna,
// vibrar, copiar e colar, notificação, papel de parede, gravar som, bateria. O que mexe na tela de outros apps no celular é com a
// ferramenta adb.
'use strict';

const os = require('os');

const limitar = (n, min = 0, max = 100) => Math.min(max, Math.max(min, Math.round(n)));

/** Roda um comando do Termux:API; lança com o caminho para resolver (instalar o app, dar a permissão). */
async function api(c, nome, args = [], { entrada, oQue, permissao, prazoMs } = {}) {
  const T = require('../termuxApi');
  const r = await T.rodar(nome, args, { entrada, prazoMs, ...c.termux });
  if (!r.ok) throw new Error(T.explicar(r.motivo, { oQue, permissao }));
  return r.saida;
}
const lerJson = (t) => { try { return JSON.parse(t); } catch { return null; } };

const MUSICA = 'music';
async function somDaMusica(c) {
  const l = lerJson(await api(c, 'termux-volume', [], { oQue: 'ler o volume' }));
  const m = Array.isArray(l) ? l.find((x) => x && x.stream === MUSICA) : null;
  if (!m || !(Number(m.max_volume) > 0)) throw new Error('o celular não disse o volume.');
  return { agora: Number(m.volume), max: Number(m.max_volume) };
}
const lerVolume = async (c) => { const { agora, max } = await somDaMusica(c); return { n: limitar((agora * 100) / max), mudo: agora === 0 }; };
const porVolume = async (c, n) => { const { max } = await somDaMusica(c); await api(c, 'termux-volume', [MUSICA, String(Math.round((max * limitar(n)) / 100))], { oQue: 'mudar o volume' }); };
// o Android não tem um "mudo" da mídia: fica guardado o volume de antes, enquanto este programa estiver aberto
async function mudo(c, sim) {
  const { n } = await lerVolume(c);
  if (sim) { if (n > 0) c.volumeDeAntes = n; await porVolume(c, 0); } else if (n === 0) await porVolume(c, c.volumeDeAntes || 40);
}

/** O Android só deixa mudar o brilho, não ler. */
async function brilho(c, n) {
  if (n === null) throw new Error('o Android não deixa ler o brilho da tela, só mudar (ex.: 60).');
  await api(c, 'termux-brightness', [String(Math.max(1, Math.round((limitar(n) * 255) / 100)))], { oQue: 'mudar o brilho', permissao: 'mudar as configurações do sistema' });
  return limitar(n);
}

const copiar = (c, texto) => api(c, 'termux-clipboard-set', [], { entrada: texto, oQue: 'copiar o texto' });
const lerCopiado = async (c, max) => (await api(c, 'termux-clipboard-get', [], { oQue: 'ler o que foi copiado' })).replace(/\n$/, '').slice(0, max);
const notificar = (c, titulo, texto) => api(c, 'termux-notification', ['--title', titulo, '--content', texto], { oQue: 'mostrar a notificação', permissao: 'notificações' });
const papelDeParede = (c, arquivo) => api(c, 'termux-wallpaper', ['-f', arquivo], { oQue: 'trocar o papel de parede', prazoMs: 30000 });
const lanterna = (c, ligar) => api(c, 'termux-torch', [ligar ? 'on' : 'off'], { oQue: 'usar a lanterna', permissao: 'câmera' });
const vibrar = (c, ms) => api(c, 'termux-vibrate', ['-d', String(ms), '-f'], { oQue: 'vibrar' });
/**
 * Grava o microfone por `segundos` num arquivo novo (.m4a). O gravador do Termux:API trabalha sozinho: aqui se espera o tempo e
 * se manda fechar, também quando a pessoa para antes. Devolve quantos segundos gravou.
 */
async function gravarSom(c, arquivo, segundos, { espera = (ms, signal) => new Promise((r) => { const t = setTimeout(r, ms); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }) } = {}) {
  const o = { oQue: 'gravar o som', permissao: 'microfone' };
  const parar = new AbortController();
  const tarefa = require('../emAndamento').acompanharTarefa(() => parar.abort());
  try {
    const dito = await api(c, 'termux-microphone-record', ['-f', arquivo, '-l', String(segundos), '-e', 'aac', '-b', '128', '-r', '44100', '-c', '1'], o);
    if (/already in progress/i.test(dito)) throw new Error('o celular já está gravando outra coisa.');
    const antes = Date.now();
    try { if (!parar.signal.aborted) await espera(segundos * 1000, parar.signal); } finally { await api(c, 'termux-microphone-record', ['-q'], o); }
    return parar.signal.aborted ? Math.min(segundos, Math.round((Date.now() - antes) / 1000)) : segundos;
  } finally { tarefa.fim(); }
}
async function radio(c, tipo, ligar) {
  if (tipo !== 'wifi') throw new Error('o Android não deixa um programa ligar ou desligar o Bluetooth: use o painel do celular.');
  if (ligar === null) { const j = lerJson(await api(c, 'termux-wifi-connectioninfo', [], { oQue: 'ler o Wi-Fi', permissao: 'localização' })); return j ? j.supplicant_state === 'COMPLETED' : null; }
  // desde o Android 10, o sistema ignora o pedido e o comando não diz nada
  throw new Error('desde o Android 10, só a pessoa liga ou desliga o Wi-Fi: use o painel do celular.');
}
async function bateria(c) {
  const j = lerJson(await api(c, 'termux-battery-status', [], { oQue: 'ler a bateria' }));
  if (!j || !Number.isFinite(Number(j.percentage))) return null;
  return { n: limitar(Number(j.percentage)), tomada: !/^UNPLUGGED$/i.test(String(j.plugged || '')), temperatura: Number.isFinite(Number(j.temperature)) ? Math.round(Number(j.temperature) * 10) / 10 : undefined };
}

/** O Termux não tem lixeira: o arquivo vai para a do FreeDesktop, na pasta dele. */
const lixeira = async (c, arquivo) => {
  try { require('./linux').paraALixeira(arquivo, { casa: require('../config').pastaDoUsuario() }); } catch (e) {
    if (e.cause && e.cause.code === 'EXDEV') throw new Error('esse arquivo está na memória compartilhada do Android, que não tem lixeira pelo Termux.', { cause: e });
    throw e;
  }
};
const programas = (c) => require('./linux').programas(c);

/** "SM-A155M, Android 14", pelo getprop (só leitura). */
function modelo({ ler = (n) => require('child_process').execFileSync('/system/bin/getprop', [n], { encoding: 'utf8', timeout: 3000 }).trim() } = {}) {
  try { const [m, v] = ['ro.product.model', 'ro.build.version.release'].map(ler); return [m, v && `Android ${v}`].filter(Boolean).join(', '); } catch { return `Android (${os.arch()})`; }
}

module.exports = { lerVolume, porVolume, mudo, brilho, copiar, lerCopiado, notificar, papelDeParede, lanterna, vibrar, gravarSom, radio, bateria, lixeira, programas, modelo };
