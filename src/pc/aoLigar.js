// src/pc/aoLigar.js (v0.107.0) — os lembretes, as automações e as rotinas ligando junto com o computador
// ("gemini-code routines boot", ou o botão da página de Automações):
//  - Linux: um arquivo em ~/.config/autostart, que o GNOME, o KDE, o XFCE, o Cinnamon e outros abrem com a sessão; num
//    ambiente que não lê essa pasta (sway, i3...), um serviço da conta no systemd;
//  - Mac: um LaunchAgent da conta;
//  - Windows: um atalho na pasta Inicializar.
// Tudo na conta da pessoa, sem senha de administrador. O que é criado roda "gemini-code routines service" (no Windows,
// "routines ligar", que o põe em segundo plano) e leva a nossa marca: um arquivo com o mesmo nome e sem ela nunca é trocado
// nem apagado. Tirar não para o serviço que está rodando agora: isso é o "gemini-code routines parar".
'use strict';

const fs = require('fs');
const path = require('path');

const { pastaDoUsuario } = require('../config');
const { criarLnk, acharLnk, caminhoDoNode, desenho, gravar, lerSe, doExec, valor, xml, pastaConfig } = require('./atalhos');

const MARCA = 'gemini-code routines boot';
const ID = 'gemini-code-rotinas';
const NOME = 'Gemini Code: lembretes e automações';
const O_QUE_E = 'Liga os lembretes, as automações e as rotinas do Gemini Code quando você entra no computador';
const ROTULO_DO_MAC = 'br.geminicode.rotinas';
// os ambientes que abrem o que está em ~/.config/autostart
const LE_O_AUTOSTART = /gnome|kde|xfce|cinnamon|mate|lxqt|lxde|budgie|pantheon|unity|deepin|dde|ukui|cosmic|trinity|enlightenment/i;

const comando = (bin, modo) => [bin, 'routines', modo, '--ao-ligar'];
const doAutostart = (o) => path.join(pastaConfig(o), 'autostart', `${ID}.desktop`);
const doSystemd = (o) => path.join(pastaConfig(o), 'systemd', 'user', `${ID}.service`);
const doMac = ({ casa }) => path.join(casa, 'Library', 'LaunchAgents', `${ROTULO_DO_MAC}.plist`);
const nosso = (arq) => (lerSe(arq) || '').includes(MARCA);

/** Grava o arquivo, se não há um da pessoa com esse nome. */
function gravarNosso(arq, texto) {
  if (lerSe(arq) !== null && !nosso(arq)) throw new Error(`já existe um arquivo seu com esse nome, e deixei como estava: ${arq}`);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  gravar(arq, texto, 0o644);
  return arq;
}

// ---------------------------------------------------------------------------
// Linux
// ---------------------------------------------------------------------------

const textoDoAutostart = ({ node, bin, icone }) => `${[
  '[Desktop Entry]', 'Type=Application', `Name=${NOME}`, `Comment=${O_QUE_E}`, `Exec=${[node, ...comando(bin, 'service')].map(doExec).join(' ')}`, `Icon=${valor(icone)}`,
  'Terminal=false', 'X-GNOME-Autostart-enabled=true', `X-Gemini-Code=${MARCA}`,
].join('\n')}\n`;

/** Um argumento do ExecStart do systemd: "%" e "$" são especiais, e a barra invertida também. */
const argDoSystemd = (a) => { if (/[\r\n\0]/.test(a)) throw new Error('o caminho do gemini-code tem uma quebra de linha: mova a pasta dele.'); return `"${a.replace(/[\\"]/g, '\\$&').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`; };
const textoDoSystemd = ({ node, bin }) => `# criado por "${MARCA}" (para tirar: ${MARCA} remover)
[Unit]
Description=${NOME}

[Service]
ExecStart=${[node, ...comando(bin, 'service')].map(argDoSystemd).join(' ')}
Restart=on-failure
RestartSec=30

[Install]
WantedBy=default.target
`;
const systemctl = async (c, ...args) => (await c.rodar({ arquivo: 'systemctl', args: ['--user', ...args] }, { prazoMs: 20000 })).ok;

async function criarNoLinux(c, o) {
  const ambiente = String(c.env.XDG_CURRENT_DESKTOP || '');
  const le = LE_O_AUTOSTART.test(ambiente);
  if (!le && c.tem('systemctl') && await systemctl(c, 'show-environment')) {
    const arquivo = gravarNosso(doSystemd(o), textoDoSystemd(o));
    if (!(await systemctl(c, 'daemon-reload') && await systemctl(c, 'enable', `${ID}.service`))) { fs.unlinkSync(arquivo); throw new Error('o systemd não aceitou o serviço da sua conta.'); }
    return { jeito: 'systemd', arquivo, ligou: await systemctl(c, 'restart', `${ID}.service`), ...(ambiente ? {} : { aviso: 'ele liga quando você entra na sua conta. Num servidor, para ligar sem ninguém entrar: loginctl enable-linger' }) };
  }
  const arquivo = gravarNosso(doAutostart(o), textoDoAutostart({ ...o, icone: desenho('automacoes', 'png') }));
  return { jeito: 'autostart', arquivo, ...(le ? {} : { aviso: `se ele não ligar sozinho (${ambiente ? `o ${ambiente}` : 'o seu ambiente'} pode não ler ${path.dirname(arquivo)}), ponha no arquivo de início do seu ambiente: gemini-code routines ligar` }) };
}
async function removerDoLinux(c, o) {
  const tirados = [doAutostart(o), doSystemd(o)].filter(nosso);
  if (tirados.includes(doSystemd(o))) await systemctl(c, 'disable', `${ID}.service`);
  for (const f of tirados) fs.unlinkSync(f);
  if (tirados.includes(doSystemd(o))) await systemctl(c, 'daemon-reload');
  return tirados;
}

// ---------------------------------------------------------------------------
// Mac
// ---------------------------------------------------------------------------

// ele volta sozinho se cair; se sair por bem ("gemini-code routines parar", ou porque outro já está ligado), fica parado
const textoDoMac = ({ node, bin, casa }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- criado por "${MARCA}" (para tirar: ${MARCA} remover) -->
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${ROTULO_DO_MAC}</string>
  <key>ProgramArguments</key>
  <array>
${[node, ...comando(bin, 'service')].map((a) => `    <string>${xml(a)}</string>\n`).join('')}  </array>
  <key>WorkingDirectory</key>
  <string>${xml(casa)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>60</integer>
</dict>
</plist>
`;
async function criarNoMac(c, o) {
  const arquivo = gravarNosso(doMac(o), textoDoMac(o));
  const conta = `gui/${o.uid}`;
  const launchctl = (...args) => c.rodar({ arquivo: 'launchctl', args }, { prazoMs: 20000 });
  await launchctl('bootout', `${conta}/${ROTULO_DO_MAC}`); // o de antes, se havia: sem isso, o novo é recusado
  let r;
  for (let i = 0; i < 5 && !(r = await launchctl('bootstrap', conta, arquivo)).ok; i++) await new Promise((ok) => { setTimeout(ok, o.esperaMs); }); // o de antes ainda está saindo
  return { jeito: 'mac', arquivo, ligou: r.ok };
}
async function removerDoMac(c, o) {
  if (!nosso(doMac(o))) return [];
  fs.unlinkSync(doMac(o));
  return [doMac(o)];
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

async function criarNoWindows(c, { node, bin, casa }) {
  // sem ":" no nome: o Windows não aceita
  const [r] = await criarLnk(c, [{ nome: NOME.replace(':', ''), texto: O_QUE_E, args: comando(bin, 'ligar'), icone: desenho('automacoes', 'ico'), pastas: ['Startup'] }], { node, casa, marca: MARCA });
  if (!r) throw new Error('não achei a pasta Inicializar do Windows.');
  if (!r.feito) throw new Error(`já existe um atalho seu com esse nome, e deixei como estava: ${r.arquivo}`);
  require('./app').anotar({ env: c.env, plataforma: c.plataforma, aoLigar: r.arquivo });
  return { jeito: 'windows', arquivo: r.arquivo };
}

// ---------------------------------------------------------------------------

const DO_SISTEMA = Object.freeze({
  __proto__: null,
  linux: { criar: criarNoLinux, remover: removerDoLinux, achar: (o) => [doAutostart(o), doSystemd(o)].find(nosso) },
  mac: { criar: criarNoMac, remover: removerDoMac, achar: (o) => [doMac(o)].find(nosso) },
  // ler o atalho leva quase um segundo: o caminho ficou anotado quando ele foi criado
  windows: { criar: criarNoWindows, remover: (c) => acharLnk(c, ['Startup'], { tirar: true, marca: MARCA }), achar: () => { const a = require('./app').anotado().aoLigar; return a && fs.existsSync(a) ? a : undefined; } },
});
const completar = (c, o) => ({
  env: c.env, casa: pastaDoUsuario(), node: caminhoDoNode(), bin: require('./app').BIN, esperaMs: 1000, uid: process.getuid ? process.getuid() : 0, ...o,
});

/** Existe "ligar junto" neste sistema? */
const existe = (c) => Boolean(DO_SISTEMA[c.sistema]);
/** O arquivo que liga o serviço junto com o computador, ou ''. */
const instalado = (c, o = {}) => (existe(c) && DO_SISTEMA[c.sistema].achar(completar(c, o))) || '';
/**
 * Passa a ligar junto com o computador. Devolve { jeito, arquivo, ligou?, aviso? }: `ligou`, o próprio sistema já o ligou
 * agora; `aviso`, o que a pessoa precisa saber.
 */
async function criar(c, o = {}) {
  if (!existe(c)) throw new Error('isso é para Windows, Mac e Linux.');
  const tudo = completar(c, o);
  // de novo, noutro ambiente: um jeito só
  if (c.sistema === 'linux') await removerDoLinux(c, tudo);
  require('./app').anotar({ env: c.env, plataforma: c.plataforma });
  return DO_SISTEMA[c.sistema].criar(c, tudo);
}
/** Deixa de ligar junto. Devolve os arquivos tirados. */
const remover = async (c, o = {}) => (existe(c) ? DO_SISTEMA[c.sistema].remover(c, completar(c, o)) : []);

module.exports = { criar, remover, instalado, existe, textoDoAutostart, textoDoSystemd, textoDoMac, MARCA, NOME, ROTULO_DO_MAC };
