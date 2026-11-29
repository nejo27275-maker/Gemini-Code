// src/reversa/jar.js (v0.57.0) — o que há num JAR (programa Java, mod ou plugin de Minecraft) e num documento do
// Office, sem executar nada: de onde ele começa a rodar, que tipo de mod é, os grupos de classes e o que o código usa
// do sistema. É pelos nomes que o código compilado guarda (a tabela de constantes de cada .class): diz o que ele PODE
// fazer. Achar "rede" num mod que baixa atualização é normal; achar um webhook do Discord num mod de textura, não.
'use strict';

const { extrair } = require('./zip');
const { limparTexto } = require('./arquivo');

const MAX_CLASSES = 4000;
const MAX_CLASSE = 2 * 1024 * 1024;
const MAX_TOTAL = 96 * 1024 * 1024;
const MAX_MANIFESTO = 64 * 1024;

const TIPOS_DE_MOD = [
  ['mod de Minecraft (Fabric)', /^fabric\.mod\.json$/], ['mod de Minecraft (Quilt)', /^quilt\.mod\.json$/],
  ['mod de Minecraft (Forge/NeoForge)', /^META-INF\/(neoforge\.)?mods\.toml$|^mcmod\.info$/],
  ['plugin de servidor de Minecraft (Bukkit/Spigot/Paper)', /^(paper-)?plugin\.yml$/], ['plugin de proxy de Minecraft (BungeeCord/Velocity)', /^bungee\.yml$|^velocity-plugin\.json$/],
];
// [o que quer dizer, o texto que precisa estar na classe, um segundo texto que também precisa (ou null)]
const USOS = [
  ['executa comandos do sistema', 'java/lang/Runtime', 'exec'],
  ['executa comandos do sistema', 'java/lang/ProcessBuilder', null],
  ['carrega código de fora (baixado ou escondido)', 'java/net/URLClassLoader', null],
  ['carrega código de fora (baixado ou escondido)', 'java/lang/ClassLoader', 'defineClass'],
  ['abre conexões de rede', 'java/net/Socket', null],
  ['abre conexões de rede', 'java/net/HttpURLConnection', null],
  ['abre conexões de rede', 'java/net/http/HttpClient', null],
  ['abre conexões de rede', 'java/net/URL', 'openConnection'],
  ['cifra ou decifra dados', 'javax/crypto/Cipher', null],
  ['lê a área de transferência', 'java/awt/datatransfer/Clipboard', null],
  ['tira print da tela', 'java/awt/Robot', 'createScreenCapture'],
  ['manda dados para um webhook do Discord (o jeito mais comum de um mod roubar contas)', '/api/webhooks/', null],
  ['mexe nos arquivos de contas do Minecraft', 'launcher_accounts', null],
  ['mexe nos dados guardados do Discord ou do navegador (onde ficam as sessões e senhas)', 'Local Storage', 'leveldb'],
  ['mexe nos dados guardados do Discord ou do navegador (onde ficam as sessões e senhas)', 'Login Data', null],
  ['procura carteiras de criptomoedas', 'wallet.dat', null],
];

/** As linhas "Chave: valor" do MANIFEST.MF (uma linha que começa com espaço continua a anterior). Puro. */
function lerManifestoJava(texto) {
  const campos = {};
  let ultima = null;
  for (const linha of String(texto).split(/\r?\n/).slice(0, 2000)) {
    if (linha.startsWith(' ') && ultima) { campos[ultima] += linha.slice(1); continue; }
    const m = /^([A-Za-z0-9_-]{1,70}):\s?(.*)$/.exec(linha);
    if (m) { ultima = m[1]; if (!(ultima in campos)) campos[ultima] = m[2]; else ultima = null; } else ultima = null;
  }
  return campos;
}

/**
 * @param {import('./arquivo').Arquivo} arq
 * @param {{entradas: Array}} zip o ZIP já lido
 * @returns {{principal: string, agente: string, titulo: string, tipos: string[], classes: number, pacotes: Array, usos: Array, lidas: number, notas: string[]}}
 */
function lerJar(arq, zip) {
  const notas = [];
  const nomes = zip.entradas.filter((e) => !e.pasta);
  const r = { principal: '', agente: '', titulo: '', tipos: [], classes: 0, pacotes: [], usos: [], lidas: 0, notas };
  const mf = nomes.find((e) => e.nome === 'META-INF/MANIFEST.MF');
  if (mf) {
    try {
      const c = lerManifestoJava(extrair(arq, mf, { max: MAX_MANIFESTO }).toString('utf8'));
      r.principal = limparTexto(c['Main-Class'] || '', 200);
      r.agente = limparTexto(c['Premain-Class'] || c['Agent-Class'] || c['Launcher-Agent-Class'] || '', 200);
      r.titulo = limparTexto([c['Implementation-Title'], c['Implementation-Version']].filter(Boolean).join(' '), 120);
    } catch (e) { notas.push(`não li o MANIFEST.MF: ${e.message}`); }
  }
  r.tipos = TIPOS_DE_MOD.filter(([, re]) => nomes.some((e) => re.test(e.nome))).map(([nome]) => nome);
  const classes = nomes.filter((e) => e.nome.endsWith('.class'));
  r.classes = classes.length;
  const pacotes = new Map();
  for (const e of classes) {
    const partes = e.nome.split('/');
    const pacote = partes.length > 1 ? partes.slice(0, Math.min(3, partes.length - 1)).join('.') : '(sem pacote)';
    pacotes.set(pacote, (pacotes.get(pacote) || 0) + 1);
  }
  r.pacotes = [...pacotes.entries()].sort((a, b) => b[1] - a[1]).map(([p, n]) => [limparTexto(p, 100), n]);
  // o que o código usa: os nomes ficam em texto dentro de cada classe compilada
  const achados = new Map();
  const padroes = USOS.map(([oQue, a, b]) => [oQue, Buffer.from(a, 'latin1'), b ? Buffer.from(b, 'latin1') : null]);
  let total = 0;
  for (const e of classes.slice(0, MAX_CLASSES)) {
    if (e.tamanho > MAX_CLASSE || total + e.tamanho > MAX_TOTAL) continue;
    let dados;
    try { dados = extrair(arq, e, { max: MAX_CLASSE }); } catch { continue; }
    total += dados.length;
    r.lidas++;
    if (dados.length < 8 || dados.readUInt32BE(0) !== 0xcafebabe) continue;
    for (const [oQue, a, b] of padroes) {
      if (!dados.includes(a) || (b && !dados.includes(b))) continue;
      if (!achados.has(oQue)) achados.set(oQue, []);
      const onde = achados.get(oQue);
      const nome = limparTexto(e.nome.replace(/\.class$/, '').replace(/\//g, '.'), 120);
      if (!onde.includes(nome)) onde.push(nome);
    }
  }
  if (r.lidas < classes.length) notas.push(`${classes.length} classes: olhei por dentro de ${r.lidas}.`);
  r.usos = [...achados.entries()].map(([oQue, onde]) => ({ oQue, classes: onde.length, onde: onde.slice(0, 4) }));
  return r;
}

/** Sinais num documento do Office (que é um ZIP): macros e objetos embutidos. Puro. */
function sinaisDeDocumento(zip) {
  const nomes = zip.entradas.map((e) => e.nome);
  const sinais = [];
  if (nomes.some((n) => /(^|\/)vbaProject\.bin$/i.test(n))) sinais.push('tem macros (VBA): um documento com macros pode rodar comandos ao abrir. Só habilite macros se confiar em quem mandou.');
  const embutidos = nomes.filter((n) => /\/embeddings\/[^/]+$/i.test(n)).length;
  if (embutidos) sinais.push(`${embutidos} objeto(s) embutido(s) (outros arquivos guardados dentro do documento).`);
  if (nomes.some((n) => /\/activeX\//i.test(n))) sinais.push('tem controles ActiveX.');
  return sinais;
}

module.exports = { lerJar, lerManifestoJava, sinaisDeDocumento, USOS, TIPOS_DE_MOD };
