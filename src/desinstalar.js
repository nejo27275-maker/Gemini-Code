// src/desinstalar.js (v0.115.0) — "gemini-code desinstalar": tira do aparelho o que o gemini-code pôs nele. Mostra a lista, e só
// mexe depois do "sim":
//  - desliga o que está ligado (o site do ícone, os lembretes, o modelo do aparelho);
//  - tira os ícones, o ligar junto com o aparelho, o comando e a linha dele no PATH, cada um só com a nossa marca;
//  - tira a pasta do programa (e o Node que o instalar.sh baixou só para ele), e só quando foi um instalador que a pôs e não há
//    nela nada da pessoa: nem arquivo, nem mudança, nem uma gravação do git que não esteja no GitHub. Se há, ela fica, e o texto
//    diz o que achou.
// O que é da pessoa fica: as conversas, as chaves e os ajustes (~/.gemini-code) só saem com "--tudo", depois de ela escrever
// "apagar tudo"; o que ela criou (a pasta GeminiCode, os projetos) não sai nunca. O que foi instalado pelo sistema (o Node, o
// git, o ffmpeg...) também fica: outros programas usam.
'use strict';

const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const { caminhoReal, dentroDe, mesmoCaminho } = require('./caminhos');
const { apagarArquivo, trocarArquivo } = require('./trocarArquivo');

const L = (nivel, texto) => ({ nivel, texto });
const USO = [
  'Uso: gemini-code desinstalar            tira o Gemini Code deste aparelho: mostra o que sai e o que fica, e pergunta antes',
  '         --tudo                         apaga também as conversas, as chaves e os ajustes (pede para escrever "apagar tudo")',
  '         --sim                          não pergunta (não vale com o --tudo)',
];
const FRASE = 'apagar tudo';
const LINHA_DO_PATH = 'export PATH="$HOME/.local/bin:$PATH" # gemini-code'; // a do instalar.sh
const MARCA_DO_COMANDO = '# gemini-code: feito pelo instalar.sh';

const ler = (arq) => { try { return fs.statSync(arq).isFile() ? fs.readFileSync(arq, 'utf8') : ''; } catch { return ''; } };
const pastaDeVerdade = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch { return false; } };
const mesmo = (a, b) => { try { return mesmoCaminho(caminhoReal(a), caminhoReal(b)); } catch { return false; } };
const curto = (p, casa) => (p === casa || p.startsWith(casa + path.sep) ? `~${p.slice(casa.length)}` : p);

// ---------------------------------------------------------------------------
// O comando que o instalador deixou
// ---------------------------------------------------------------------------

/** { arquivo, jeito, daqui }: `daqui`, ele abre o programa desta pasta. null: não foi um instalador nosso que o pôs. */
function comandoInstalado({ casa, raiz, env, plataforma, termux }) {
  const bin = path.join(raiz, 'bin', 'gemini-code.js');
  if (plataforma === 'win32') {
    if (!env.LOCALAPPDATA) return null;
    const arquivo = path.join(env.LOCALAPPDATA, 'gemini-code', 'bin', 'gemini-code.cmd');
    const m = /^@echo off\r?\nnode "([^"\r\n]+)" %\*\r?\n?$/.exec(ler(arquivo));
    return m && { arquivo, jeito: 'cmd', daqui: mesmo(m[1].replace(/%USERPROFILE%/i, () => env.USERPROFILE || casa), bin) };
  }
  if (termux) {
    const arquivo = path.join(env.PREFIX || '', 'bin', 'gemini-code');
    let alvo;
    try { alvo = fs.readlinkSync(arquivo); } catch { return null; }
    return path.isAbsolute(alvo) && alvo.endsWith('/bin/gemini-code.js') ? { arquivo, jeito: 'link', daqui: mesmo(alvo, bin) } : null; // (o do npm é relativo)
  }
  const arquivo = path.join(casa, '.local', 'bin', 'gemini-code');
  const texto = ler(arquivo);
  const p = /^P='(.*)'$/m.exec(texto);
  return texto.includes(MARCA_DO_COMANDO) && p ? { arquivo, jeito: 'sh', daqui: mesmo(p[1].replace(/'\\''/g, "'"), bin) } : null;
}

/** Um comando "gemini-code" do npm (npm link, npm install -g) que abre o programa desta pasta: o caminho dele, ou null. */
function comandoDoNpm({ raiz, env, plataforma, menos }) {
  const bin = path.join(raiz, 'bin', 'gemini-code.js');
  return require('./programas').pastasDoPath({ env, plataforma }).map((d) => path.join(d, 'gemini-code')).find((p) => p !== menos && fs.existsSync(p) && mesmo(p, bin)) || null;
}

/** Os arquivos em que o instalar.sh pôs a linha do PATH. */
const comALinha = (casa) => ['.bashrc', '.zshrc', '.profile'].map((n) => path.join(casa, n)).filter((a) => ler(a).split('\n').includes(LINHA_DO_PATH));
/** Tira a linha do PATH (e a linha em branco que entrou com ela). O resto do arquivo, a permissão e um link continuam iguais. */
function tirarALinha(arq) {
  const real = fs.realpathSync(arq);
  const linhas = fs.readFileSync(real, 'utf8').split('\n');
  const i = linhas.indexOf(LINHA_DO_PATH);
  linhas.splice(i > 0 && linhas[i - 1] === '' ? i - 1 : i, i > 0 && linhas[i - 1] === '' ? 2 : 1);
  const tmp = `${real}.gemini-code-${process.pid}.tmp`;
  fs.writeFileSync(tmp, linhas.join('\n'), { flag: 'wx', mode: fs.statSync(real).mode & 0o777 });
  try { trocarArquivo(tmp, real); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}

/** O comando no Windows: um .cmd que ainda está rodando é relido pelo cmd.exe no fim. Outro processo o apaga logo depois. */
function apagarDepois(arquivo, { casa, pid = process.pid, spawnFn = spawn } = {}) {
  const codigo = `const fs=require('fs'),path=require('path');const [,arq,pid]=process.argv;const vivo=()=>{try{process.kill(Number(pid),0);return true}catch(e){return e.code==='EPERM'}};
let n=0;const t=setInterval(()=>{if(vivo()&&++n<1200)return;clearInterval(t);setTimeout(()=>{try{fs.rmSync(arq,{force:true})}catch{}for(const d of [path.dirname(arq),path.dirname(path.dirname(arq))])try{fs.rmdirSync(d)}catch{}},700)},100);`;
  spawnFn(process.execPath, ['-e', codigo, arquivo, String(pid)], { cwd: casa, detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

/** Tira a pasta do comando do PATH da conta (no Windows). As outras entradas ficam como estão, até as escritas com %VARIÁVEL%. */
async function tirarDoPathDoWindows(c, pasta) {
  const { ps, PS_ENTRADA } = require('./pc/sistema');
  await c.exigir(ps(`${PS_ENTRADA}; $d=$t | ConvertFrom-Json; $k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true); $v=[string]$k.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames);
$fica=@($v -split ';' | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\\') -ne $d.pasta.TrimEnd('\\') });
if ($v -and ($fica -join ';') -ne $v) { $k.SetValue('Path',($fica -join ';'),$k.GetValueKind('Path')) }; $k.Close(); [Environment]::SetEnvironmentVariable('GEMINI_CODE_DESINSTALADO',$null,'User')`.replace(/\n/g, ' '), { entrada: JSON.stringify({ pasta }) }), { prazoMs: 60000 });
}

// ---------------------------------------------------------------------------
// A pasta do programa
// ---------------------------------------------------------------------------

function git(raiz, args) {
  return new Promise((resolve) => {
    execFile('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', '-c', 'core.fileMode=false', ...args], {
      cwd: raiz, timeout: 60000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', LANG: 'C' },
    }, (e, saida) => resolve(e ? null : String(saida)));
  });
}

/** O que há na pasta do programa que o GitHub não tem de volta: [] quando nada. Na dúvida, algo há. */
async function oQueEhDaPessoa(raiz) {
  if (!pastaDeVerdade(path.join(raiz, '.git'))) return ['ela não veio do git'];
  const estado = await git(raiz, ['status', '--porcelain=v1', '-z', '--ignored', '--untracked-files=normal', '--no-renames']);
  const soAqui = await git(raiz, ['rev-list', '--count', 'HEAD', '--branches', '--not', '--remotes']);
  const guardado = await git(raiz, ['stash', 'list']);
  const pastas = await git(raiz, ['worktree', 'list', '--porcelain']);
  if (estado === null || soAqui === null || guardado === null || pastas === null) return ['não consegui conferir com o git'];
  const achados = [];
  // o npm faz e refaz o package-lock.json; o node_modules e o .DS_Store não são de ninguém
  const arquivos = estado.split('\0').filter(Boolean).filter((l) => !/^(?:!! (?:node_modules\/|(?:.*\/)?\.DS_Store)|.. package-lock\.json)$/.test(l)).map((l) => l.slice(3));
  if (arquivos.length) achados.push(`${arquivos.length === 1 ? 'um arquivo seu' : `${arquivos.length} arquivos seus`}: ${arquivos.slice(0, 4).join(', ')}${arquivos.length > 4 ? '...' : ''}`);
  if (Number(soAqui) > 0) achados.push('gravações do git que não estão no GitHub');
  if (guardado.trim()) achados.push('mudanças guardadas com o git stash');
  if ((pastas.match(/^worktree /gm) || []).length > 1) achados.push('outras pastas ligadas a ela pelo git');
  return achados;
}

/** Esta pasta pode mesmo ser a do programa? (nunca a pasta pessoal, nem uma acima dela) */
function ehAPastaDoPrograma(raiz, casa) {
  const real = caminhoReal(raiz);
  if (dentroDe(caminhoReal(casa), real)) return false;
  try { return JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8')).name === 'gemini-code' && fs.existsSync(path.join(real, 'bin', 'gemini-code.js')); } catch { return false; }
}

/** Apaga uma pasta inteira. Primeiro ela muda de nome: se algo a segura (um terminal aberto nela, no Windows), nada sai pela metade. */
function apagarPasta(pasta, casa) {
  process.chdir(casa); // no Windows, a pasta em que um programa está não sai
  const nova = `${pasta}.apagando-${process.pid}`;
  try { fs.renameSync(pasta, nova); } catch (e) { throw new Error(`algo está usando a pasta (um terminal aberto nela?). Feche e apague à mão: ${pasta} (${e.code || e.message}).`, { cause: e }); }
  try {
    // no Windows, os arquivos do .git são só de leitura
    if (process.platform === 'win32') for (const e of fs.readdirSync(nova, { recursive: true, withFileTypes: true })) if (e.isFile()) { try { fs.chmodSync(path.join(e.parentPath, e.name), 0o666); } catch { /* o rm diz */ } }
    fs.rmSync(nova, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (e) { throw new Error(`parte dela ficou em ${nova}: apague à mão (${e.code || e.message}).`, { cause: e }); }
}

/** O Node que o instalar.sh baixou só para o gemini-code: { pasta, outros } (outros: os programas que a pessoa pôs nele). */
function nodeSoDele(casa) {
  const pasta = path.join(casa, '.gemini-code-node');
  if (!pastaDeVerdade(pasta) || !fs.existsSync(path.join(pasta, 'bin', 'node'))) return null;
  let outros = [];
  try { outros = fs.readdirSync(path.join(pasta, 'lib', 'node_modules')).filter((n) => !['npm', 'corepack', 'gemini-code'].includes(n) && !n.startsWith('.')); } catch { /* sem o npm */ }
  return { pasta, outros };
}

// ---------------------------------------------------------------------------
// O plano: só olha
// ---------------------------------------------------------------------------

/**
 * O que sairia deste aparelho. `itens`: [{ id, texto, tirar }], na ordem de fazer; `ficam`: o que não sai, e por quê.
 * Lança quando não dá para desinstalar agora (com o que fazer).
 */
async function planejar({
  casa = require('./config').pastaDoUsuario(), raiz = require('./atualizar').RAIZ, env = process.env, plataforma = process.platform, termux,
  c, site = require('./siteComando'), servico = require('./servicoRotinas'), modelo = require('./localServer'), atalhos = require('./pc/atalhos'), aoLigar = require('./pc/aoLigar'), spawnFn,
} = {}) {
  const noCelular = termux !== undefined ? termux : require('./pc/sistema').noTermux(env);
  if (process.getuid && process.getuid() === 0 && env.SUDO_USER) throw new Error('rode sem o sudo: o gemini-code foi instalado na sua conta.');
  const k = noCelular ? null : c || require('./computador').preparado();
  const itens = [];
  const ficam = [];
  const item = (id, texto, tirar) => itens.push({ id, texto, tirar });

  const aberto = site.siteAnotado();
  if (aberto && !aberto.semTerminal) throw new Error(`o site está aberto num terminal: feche lá, com Ctrl+C, e rode de novo (processo ${aberto.pid}).`);
  if (aberto) item('site', 'o Gemini Code aberto agora pelo ícone', async () => { const porque = await site.desligarSite(aberto); if (porque) throw new Error(porque); });
  if (servico.estado().rodando) item('servico', 'os lembretes e as automações ligados em segundo plano', async () => { servico.parar(); if (!(await servico.esperar(false))) throw new Error('eles não pararam a tempo.'); });
  if (modelo.vivo(modelo.lerPid())) item('modelo', 'o modelo de IA ligado neste aparelho (llama.cpp)', async () => { const r = modelo.parar(); if (!r.ok) throw new Error(r.mensagem); });

  if (noCelular) {
    if (servico.bootInstalado({ home: casa })) item('ligar-junto', 'o ligar junto com o celular (o Termux:Boot)', async () => { servico.removerBoot({ home: casa }); });
    const A = require('./appCommands');
    const nomes = A.atalhosDoTermux({ home: casa });
    if (nomes.length) item('icones', `os atalhos da tela inicial (${nomes.length})`, async () => { A.atalhosDoTermux({ home: casa, tirar: true }); });
  } else {
    if (aoLigar.instalado(k, { casa })) item('ligar-junto', 'o ligar junto com o computador', async () => { await aoLigar.remover(k, { casa }); });
    const icones = await atalhos.achar(k, { casa });
    if (icones.length) item('icones', `${icones.length === 1 ? 'o ícone' : `os ${icones.length} ícones`} do menu e da área de trabalho`, async () => { await atalhos.remover(k, { casa }); });
  }

  const comando = comandoInstalado({ casa, raiz, env, plataforma, termux: noCelular });
  const doInstalador = Boolean(comando && comando.daqui && ehAPastaDoPrograma(raiz, casa));
  if (comando && !comando.daqui) ficam.push(`o comando gemini-code (${curto(comando.arquivo, casa)}): ele abre outra pasta, e não esta`);
  if (comando && comando.daqui) {
    item('comando', `o comando gemini-code (${curto(comando.arquivo, casa)})`, async () => {
      if (comando.jeito !== 'cmd') { apagarArquivo(comando.arquivo); return; }
      await tirarDoPathDoWindows(k, path.dirname(comando.arquivo));
      apagarDepois(comando.arquivo, { casa, ...(spawnFn ? { spawnFn } : {}) });
    });
    const linhas = comando.jeito === 'sh' ? comALinha(casa) : [];
    // outros programas podem ter ido para a mesma pasta e contar com essa linha
    const vizinhos = comando.jeito === 'sh' ? fs.readdirSync(path.dirname(comando.arquivo)).filter((n) => n !== path.basename(comando.arquivo)) : [];
    if (linhas.length && !vizinhos.length) item('path', `a linha dele em ${linhas.map((a) => curto(a, casa)).join(', ')}`, async () => { for (const a of linhas) tirarALinha(a); });
    else if (linhas.length) ficam.push(`a linha do PATH em ${linhas.map((a) => curto(a, casa)).join(', ')}: outros programas seus usam a mesma pasta (${vizinhos.slice(0, 3).join(', ')}${vizinhos.length > 3 ? '...' : ''})`);
  }

  const doNpm = comandoDoNpm({ raiz, env, plataforma, menos: comando && comando.arquivo });
  if (doNpm) ficam.push(`o comando do npm (${curto(doNpm, casa)}): para tirar, npm rm -g gemini-code`);

  if (doInstalador) {
    const deLa = await oQueEhDaPessoa(raiz);
    const no = comando.jeito === 'sh' ? nodeSoDele(casa) : null;
    if (no && !no.outros.length) item('node', `o Node só dele (${curto(no.pasta, casa)})`, async () => { apagarPasta(no.pasta, casa); });
    else if (no) ficam.push(`o Node em ${curto(no.pasta, casa)}: há programas seus nele (${no.outros.slice(0, 3).join(', ')})`);
    if (!deLa.length) item('programa', `o programa (${curto(raiz, casa)})`, async () => { apagarPasta(raiz, casa); });
    else ficam.push(`a pasta do programa (${curto(raiz, casa)}), porque há nela ${deLa.join('; ')}`);
  } else ficam.push(`a pasta do programa (${curto(raiz, casa)}): não foi o instalador que a pôs. Se não precisar mais dela, apague à mão`);
  return { itens, ficam, casa, onde: noCelular ? 'celular' : 'computador' };
}

// ---------------------------------------------------------------------------
// O comando
// ---------------------------------------------------------------------------

/** Como apagar as conversas, as chaves e os ajustes à mão (depois de desinstalado, o comando não existe mais). */
const aMao = (plataforma) => (plataforma === 'win32' ? 'Remove-Item -Recurse -Force "$env:USERPROFILE\\.gemini-code"   (no PowerShell)' : 'rm -rf ~/.gemini-code');
const AS_CHAVES = 'As chaves continuam valendo nos sites que as deram. Para cancelar a do Gemini: https://aistudio.google.com/apikey';

/**
 * @param {string[]} args
 * @param {{ ask: (pergunta: string) => Promise<string>, mostrar: (linhas: object[]) => void, plano?: object }} deps
 *   `mostrar` escreve na hora (o que vai sair aparece antes da pergunta).
 * @returns {Promise<number>} o código de saída
 */
async function executar(args, { ask, mostrar, ...deps }) {
  if (['ajuda', 'help'].includes(args[0])) { mostrar(USO.map((t) => L('texto', t))); return 0; }
  const estranho = args.find((a) => !['--tudo', '--sim'].includes(a));
  const tudo = args.includes('--tudo');
  const parar = (texto) => { mostrar([L('erro', `Erro: ${texto}`)]); return 1; };
  if (estranho) return parar(`não conheço a opção "${estranho}". ${USO[0]}`);
  if (tudo && args.includes('--sim')) return parar('com o --tudo eu sempre pergunto: o que ele apaga não volta.');
  const { HOME_DIR } = require('./config');
  const plataforma = deps.plataforma || process.platform;
  let plano;
  try { plano = await planejar(deps); } catch (e) { return parar(e.message); }
  const { itens, ficam, casa, onde } = plano;
  const dados = pastaDeVerdade(HOME_DIR);
  if (tudo && !dados && fs.existsSync(HOME_DIR)) return parar(`${HOME_DIR} não é uma pasta comum (é um link?): apague à mão.`);
  if (!itens.length && !(tudo && dados)) { mostrar([L('dim', `Não achei nada instalado pelo Gemini Code neste ${onde}.`), ...ficam.map((t) => L('dim', `Fica: ${t}.`))]); return 0; }

  const criou = path.join(casa, 'GeminiCode');
  const SEUS = 'as suas conversas, as chaves e os ajustes, com o que é de saúde, de estudo, dos treinos e o que ela aprendeu com você';
  mostrar([
    ...(itens.length ? [L('texto', `Vai sair deste ${onde}:`), ...itens.map((x) => L('texto', `  - ${x.texto}`))] : []),
    ...(tudo && dados ? [L('aviso', `E, para sempre: ${SEUS} (${curto(HOME_DIR, casa)}).`)] : []),
    L('texto', 'Fica:'),
    ...(tudo || !dados ? [] : [L('texto', `  - ${SEUS} (${curto(HOME_DIR, casa)}). Para apagar também: gemini-code desinstalar --tudo`)]),
    L('texto', `  - o que você criou${fs.existsSync(criou) ? ` (${curto(criou, casa)} e os seus projetos)` : ' com ele'}, e os programas do sistema que ele usa`),
    L('texto', `  - o app instalado pelo navegador${onde === 'celular' ? ', ou o APK' : ''}, se você instalou um: tire como qualquer outro app`),
    ...ficam.map((t) => L('texto', `  - ${t}`)),
  ]);
  const resposta = args.includes('--sim') ? 's' : String(await ask(tudo ? `Para confirmar, escreva ${FRASE}: ` : 'Tirar? (s/N) ') || '').trim().toLowerCase();
  if (!(tudo ? resposta === FRASE : /^(?:s|sim|y|yes)$/.test(resposta))) { mostrar([L('dim', 'Nada mudou.')]); return 0; }

  let falhas = 0;
  const fazer = async (texto, fn) => { try { await fn(); mostrar([L('ok', `Tirei ${texto}.`)]); } catch (e) { falhas++; mostrar([L('aviso', `Não consegui tirar ${texto}: ${e.message}`)]); } };
  for (const x of itens) await fazer(x.texto, x.tirar);
  if (tudo && dados) await fazer(`${SEUS} (${curto(HOME_DIR, casa)})`, async () => { process.chdir(casa); fs.rmSync(HOME_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  mostrar([
    L(falhas ? 'aviso' : 'ok', falhas ? 'Terminei, menos o que está dito acima.' : `Pronto: o Gemini Code saiu deste ${onde}.`),
    ...(dados && !tudo ? [L('dim', `As suas conversas e chaves continuam em ${curto(HOME_DIR, casa)}: se instalar de novo, tudo volta. Para apagar: ${aMao(plataforma)}`)] : []),
    ...(dados && tudo ? [L('dim', AS_CHAVES)] : []),
    L('dim', 'Para instalar de novo: https://github.com/nejo27275-maker/Gemini-Code#instale-em-1-minuto'),
  ]);
  return falhas ? 1 : 0;
}

module.exports = { executar, planejar, comandoInstalado, oQueEhDaPessoa, ehAPastaDoPrograma, nodeSoDele, tirarALinha, comALinha, apagarPasta, apagarDepois, tirarDoPathDoWindows, USO, FRASE, LINHA_DO_PATH, MARCA_DO_COMANDO };
