// src/tools/usbTools.js
// Controle conservador de pendrives: detectar, listar, copiar arquivos e ejetar.
// Nunca formata, particiona ou apaga unidades. Cópias e ejeção exigem confirmação.
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { ask } = require('../ui/prompt');
const { paraExibir } = require('../ui/textoSeguro');
const protectedPaths = require('./protectedPaths');

const MAX_ENTRIES = 200;
const TIMEOUT_MS = 30000;
const MAX_BUFFER = 1024 * 1024;

const declarations = [{
  name: 'usb',
  description:
    'Gerencia pendrives USB conectados a este computador/aparelho: listar unidades removíveis, listar arquivos, ' +
    'copiar arquivos do projeto para o pendrive, copiar arquivos do pendrive para o projeto e ejetar com segurança. ' +
    'Primeiro use acao listar e depois passe o id retornado. Cópias e ejeção sempre pedem confirmação. ' +
    'Não formata, particiona nem apaga discos. No Android/Termux, o acesso depende de o Android montar o OTG e conceder permissão.',
  parameters: {
    type: 'object',
    properties: {
      acao: {
        type: 'string',
        enum: ['listar', 'arquivos', 'copiar_para', 'copiar_do', 'ejetar'],
        description: 'listar=detecta pendrives; arquivos=lista pasta; copiar_para=projeto → pendrive; copiar_do=pendrive → projeto; ejetar=remoção segura.'
      },
      id: { type: 'string', description: 'ID exato retornado por listar, normalmente /dev/sdX1, /dev/diskXsY ou uma letra de unidade.' },
      pasta: { type: 'string', description: 'arquivos: pasta relativa dentro do pendrive (padrão: raiz).' },
      arquivo: { type: 'string', description: 'copiar_para: arquivo relativo ao projeto; copiar_do: arquivo relativo ao pendrive.' },
      destino: { type: 'string', description: 'Nome/caminho relativo de destino. Para copiar_para, fica no pendrive; para copiar_do, fica no projeto.' }
    },
    required: ['acao']
  }
}];

function executarArquivo(binario, argumentos, execFileFn = execFile) {
  return new Promise((resolve, reject) => {
    execFileFn(binario, argumentos, {
      encoding: 'utf8',
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BUFFER,
      windowsHide: true
    }, (erro, stdout, stderr) => {
      if (erro) {
        const detalhe = String(stderr || erro.message || 'falha desconhecida').trim().slice(0, 500);
        reject(new Error(detalhe));
      } else resolve(String(stdout || ''));
    });
  });
}

function montaArray(valor) {
  if (Array.isArray(valor)) return valor.filter((v) => typeof v === 'string' && v.trim());
  if (typeof valor === 'string' && valor.trim()) return [valor.trim()];
  return [];
}

function obterMountpoints(no) {
  return montaArray(no.mountpoints || no.MOUNTPOINTS || no.mountpoint || no.MOUNTPOINT);
}

function nomeDispositivo(no) {
  if (typeof no.path === 'string' && no.path.startsWith('/dev/')) return no.path;
  if (typeof no.name === 'string' && /^[A-Za-z0-9._-]+$/.test(no.name)) return '/dev/' + no.name;
  return '';
}

function removivel(no) {
  return String(no.tran || no.TRAN || '').toLowerCase() === 'usb' ||
    no.rm === true || no.rm === 1 || no.rm === '1' || no.RM === true || no.RM === 1 || no.RM === '1';
}

function volumesLsblk(dados) {
  const dispositivos = [];
  function adicionar(no, disco, raiz) {
    const tipo = String(no.type || no.TYPE || '').toLowerCase();
    const caminhos = obterMountpoints(no);
    const id = nomeDispositivo(no);
    if (tipo === 'part') {
      dispositivos.push({
        id: id,
        dispositivo: disco,
        nome: no.label || no.LABEL || no.name || no.NAME || id,
        tamanho: no.size || no.SIZE || '',
        sistemaArquivos: no.fstype || no.FSTYPE || '',
        montagem: caminhos[0] || '',
        montado: Boolean(caminhos[0]),
        origem: 'lsblk'
      });
      return;
    }
    const filhos = Array.isArray(no.children) ? no.children : [];
    if (filhos.length) {
      for (const filho of filhos) adicionar(filho, disco, false);
    } else if (raiz) {
      dispositivos.push({
        id: id,
        dispositivo: id,
        nome: no.label || no.LABEL || no.name || no.NAME || id,
        tamanho: no.size || no.SIZE || '',
        sistemaArquivos: no.fstype || no.FSTYPE || '',
        montagem: caminhos[0] || '',
        montado: Boolean(caminhos[0]),
        origem: 'lsblk'
      });
    }
  }
  for (const disco of (dados.blockdevices || [])) {
    if (String(disco.type || disco.TYPE || '').toLowerCase() !== 'disk' || !removivel(disco)) continue;
    const raiz = nomeDispositivo(disco);
    adicionar(disco, raiz, true);
  }
  return dispositivos.filter((v) => v.id && v.dispositivo);
}

function decodificarMount(valor) {
  return String(valor || '').replace(/\\040/g, ' ').replace(/\\011/g, '\t').replace(/\\134/g, '\\').replace(/\\043/g, '#');
}

function caminhoDeMountExterno(mountpoint, dispositivo, termux) {
  const m = path.posix.normalize(mountpoint);
  if (termux) {
    if (/^\/storage\/(?:emulated|self)(?:\/|$)/i.test(m)) return false;
    return /^\/storage\/[^/]+$/i.test(m) || /^\/mnt\/media_rw\/[^/]+$/i.test(m);
  }
  const montadoEmPastaRemovivel = /^\/(?:media|run\/media)\/[^/]+\/[^/]+(?:\/|$)/.test(m) ||
    /^\/mnt\/[^/]+(?:\/|$)/.test(m) || /^\/Volumes\/[^/]+(?:\/|$)/.test(m);
  const dispositivoRemovivel = /^\/dev\/(?:sd[a-z]|disk\d|block\/)/i.test(dispositivo);
  return montadoEmPastaRemovivel && dispositivoRemovivel;
}

function volumesMounts(texto, termux) {
  const porDispositivo = new Map();
  for (const linha of String(texto || '').split(/\r?\n/)) {
    const campos = linha.split(' ');
    if (campos.length < 3) continue;
    const dispositivo = decodificarMount(campos[0]);
    const montagem = decodificarMount(campos[1]);
    const sistemaArquivos = campos[2];
    if (!caminhoDeMountExterno(montagem, dispositivo, termux)) continue;
    const item = {
      id: dispositivo,
      dispositivo: dispositivo,
      nome: path.basename(montagem) || dispositivo,
      tamanho: '',
      sistemaArquivos: sistemaArquivos,
      montagem: montagem,
      montado: true,
      origem: termux ? 'mount-android' : 'mount'
    };
    const anterior = porDispositivo.get(dispositivo);
    // Android costuma expor o mesmo volume em /mnt/media_rw e /storage. Preferimos o caminho público.
    if (!anterior || (termux && montagem.startsWith('/storage/'))) porDispositivo.set(dispositivo, item);
  }
  return [...porDispositivo.values()];
}

function detectarTermux(env = process.env, platform = process.platform) {
  return platform === 'linux' && (
    String(env.PREFIX || '').includes('com.termux') ||
    String(env.TERMUX_VERSION || '').length > 0 ||
    Boolean(env.TERMUX_APP__PACKAGE_NAME)
  );
}

async function detectarWindows(execFileFn) {
  const script = 'Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 } | Select-Object DeviceID,VolumeName,FileSystem,Size,FreeSpace | ConvertTo-Json -Compress';
  const saida = await executarArquivo('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], execFileFn);
  if (!saida.trim()) return [];
  const dados = JSON.parse(saida);
  return (Array.isArray(dados) ? dados : [dados]).map((v) => ({
    id: String(v.DeviceID || ''),
    dispositivo: String(v.DeviceID || ''),
    nome: String(v.VolumeName || v.DeviceID || 'Pendrive'),
    tamanho: v.Size == null ? '' : String(v.Size),
    livre: v.FreeSpace == null ? '' : String(v.FreeSpace),
    sistemaArquivos: String(v.FileSystem || ''),
    montagem: String(v.DeviceID || '') + '\\',
    montado: Boolean(v.DeviceID),
    origem: 'windows'
  })).filter((v) => v.id);
}

async function detectarMac(execFileFn, fsImpl = fs) {
  let nomes;
  try { nomes = fsImpl.readdirSync('/Volumes', { withFileTypes: true }); } catch { return []; }
  const encontrados = [];
  for (const entrada of nomes) {
    if (!entrada.isDirectory()) continue;
    const montagem = path.join('/Volumes', entrada.name);
    try {
      const info = await executarArquivo('diskutil', ['info', montagem], execFileFn);
      if (!/Protocol:\s*USB/i.test(info) && !/Device Location:\s*External/i.test(info)) continue;
      const nodo = info.match(/Device Node:\s*(\/dev\/disk\d+(?:s\d+)?)/i);
      const disco = info.match(/Whole:\s*(\/dev\/disk\d+)/i) || nodo;
      encontrados.push({
        id: nodo ? nodo[1] : montagem,
        dispositivo: disco ? disco[1] : (nodo ? nodo[1] : montagem),
        nome: entrada.name,
        tamanho: '',
        sistemaArquivos: '',
        montagem: montagem,
        montado: true,
        origem: 'macos'
      });
    } catch { /* volume não é USB ou não há permissão */ }
  }
  return encontrados;
}

async function detectarVolumes(opcoes = {}) {
  const platform = opcoes.platform || process.platform;
  const env = opcoes.env || process.env;
  const execFileFn = opcoes.execFileFn || execFile;
  if (platform === 'win32') {
    try { return { volumes: await detectarWindows(execFileFn), aviso: '' }; }
    catch (erro) { return { volumes: [], aviso: 'Não consegui consultar as unidades removíveis do Windows: ' + erro.message }; }
  }
  if (platform === 'darwin') {
    try { return { volumes: await detectarMac(execFileFn, opcoes.fsImpl || fs), aviso: '' }; }
    catch (erro) { return { volumes: [], aviso: 'Não consegui consultar os volumes do macOS: ' + erro.message }; }
  }
  if (platform !== 'linux') return { volumes: [], aviso: 'Sistema operacional não suportado para detecção automática de pendrives.' };

  try {
    const saida = await executarArquivo('lsblk', ['-J', '-o', 'NAME,PATH,TRAN,RM,SIZE,FSTYPE,LABEL,MOUNTPOINTS,TYPE,RO'], execFileFn);
    const volumes = volumesLsblk(JSON.parse(saida));
    if (volumes.length) return { volumes, aviso: '' };
  } catch { /* Termux e sistemas mínimos podem não ter lsblk */ }

  let mounts = opcoes.mountsText;
  if (mounts == null) {
    try { mounts = fs.readFileSync('/proc/self/mounts', 'utf8'); }
    catch {
      try { mounts = fs.readFileSync('/proc/mounts', 'utf8'); }
      catch { mounts = ''; }
    }
  }
  const termux = detectarTermux(env, platform);
  const fallback = volumesMounts(mounts, termux);
  return {
    volumes: fallback,
    aviso: termux
      ? 'Android/Termux: só aparecem volumes OTG montados e acessíveis ao Termux. Conceda o acesso de arquivos no Android; alguns aparelhos só permitem ejetar pela notificação do sistema.'
      : (fallback.length ? 'Detecção baseada nos pontos de montagem porque lsblk não estava disponível.' : '')
  };
}

function dentroDaPasta(raiz, alvo) {
  const relativo = path.relative(raiz, alvo);
  return relativo === '' || (!relativo.startsWith('..' + path.sep) && relativo !== '..' && !path.isAbsolute(relativo));
}

function caminhoRelativoSeguro(raiz, relativo, permitirArquivoNovo = false) {
  if (typeof relativo !== 'string' || !relativo.trim() || relativo.includes('\0') || path.isAbsolute(relativo)) {
    throw new Error('Informe um caminho relativo válido, sem sair da unidade.');
  }
  const base = fs.realpathSync(raiz);
  const alvo = path.resolve(base, relativo);
  if (!dentroDaPasta(base, alvo)) throw new Error('Caminho recusado: não é permitido sair da pasta do pendrive/projeto.');
  if (fs.existsSync(alvo)) {
    const real = fs.realpathSync(alvo);
    if (!dentroDaPasta(base, real)) throw new Error('Caminho recusado: o destino aponta para fora por meio de um link simbólico.');
    return real;
  }
  if (!permitirArquivoNovo) throw new Error('Arquivo não encontrado: ' + relativo);
  const pai = path.dirname(alvo);
  if (!fs.existsSync(pai) || !fs.statSync(pai).isDirectory()) throw new Error('A pasta de destino precisa existir antes da cópia.');
  const paiReal = fs.realpathSync(pai);
  if (!dentroDaPasta(base, paiReal)) throw new Error('Caminho recusado: a pasta de destino aponta para fora da unidade.');
  return path.join(paiReal, path.basename(alvo));
}

function caminhoProjetoSeguro(cwd, relativo, permitirArquivoNovo = false) {
  const raiz = path.resolve(cwd);
  if (typeof relativo !== 'string' || !relativo.trim() || relativo.includes('\0') || path.isAbsolute(relativo)) {
    throw new Error('Informe um caminho relativo ao projeto, sem sair da pasta do projeto.');
  }
  return caminhoRelativoSeguro(raiz, relativo, permitirArquivoNovo);
}

function listarArquivos(montagem, pasta = '.') {
  if (!montagem || !fs.existsSync(montagem) || !fs.statSync(montagem).isDirectory()) {
    return 'Esta unidade não está montada ou o Termux não tem acesso a ela.';
  }
  const alvo = pasta === '.' ? fs.realpathSync(montagem) : caminhoRelativoSeguro(montagem, pasta);
  if (!fs.statSync(alvo).isDirectory()) return 'O caminho informado não é uma pasta.';
  const itens = fs.readdirSync(alvo, { withFileTypes: true })
    .filter((e) => !e.isSymbolicLink())
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!itens.length) return '(pasta vazia)';
  const linhas = itens.slice(0, MAX_ENTRIES).map((e) => {
    const item = path.join(alvo, e.name);
    let tamanho = '';
    try { if (e.isFile()) tamanho = ' (' + fs.statSync(item).size + ' bytes)'; } catch { /* removido durante a leitura */ }
    return (e.isDirectory() ? '[PASTA] ' : '[ARQUIVO] ') + e.name + tamanho;
  });
  if (itens.length > MAX_ENTRIES) linhas.push('[mostrando ' + MAX_ENTRIES + ' de ' + itens.length + ' itens]');
  return linhas.join('\n');
}

function acharVolume(volumes, id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  return volumes.find((v) => v.id === id || v.dispositivo === id) || null;
}

function formatarVolumes(volumes) {
  if (!volumes.length) return 'Nenhum pendrive USB removível foi detectado. Conecte o pendrive e tente novamente.';
  return volumes.map((v) =>
    'ID: ' + v.id + '\nNome: ' + v.nome +
    '\nDispositivo: ' + v.dispositivo +
    '\nTamanho: ' + (v.tamanho || 'não informado') +
    '\nFormato: ' + (v.sistemaArquivos || 'não informado') +
    '\nMontagem: ' + (v.montagem || 'não montado') +
    '\nEstado: ' + (v.montado ? 'montado' : 'conectado, mas não montado')
  ).join('\n\n');
}

async function confirmar(askFn, pergunta) {
  const resposta = String(await askFn(pergunta)).trim().toLowerCase();
  return resposta === 's' || resposta === 'y' || resposta === 'sim' || resposta === 'yes';
}

function erroCopiar(erro) {
  const codigos = {
    EACCES: 'sem permissão para acessar o arquivo',
    EPERM: 'operação não permitida pelo sistema',
    ENOSPC: 'o destino está sem espaço',
    EROFS: 'a unidade está somente para leitura',
    EEXIST: 'o destino já existe; nada foi sobrescrito',
    ENOENT: 'o arquivo ou a pasta não existe',
    EBUSY: 'a unidade está ocupada'
  };
  return codigos[erro.code] || erro.message || String(erro);
}

async function executarEjecao(volume, platform, execFileFn) {
  if (platform === 'linux') {
    if (!/^\/dev\/[A-Za-z0-9._/-]+$/.test(volume.id) || !/^\/dev\/[A-Za-z0-9._/-]+$/.test(volume.dispositivo)) {
      return 'Ejeção bloqueada: o caminho do dispositivo não passou pela validação.';
    }
    if (volume.montado) {
      try { await executarArquivo('udisksctl', ['unmount', '-b', volume.id], execFileFn); }
      catch (erro) { return 'Não consegui desmontar a unidade: ' + erro.message + '. Use a opção de ejetar do sistema.'; }
    }
    try {
      await executarArquivo('udisksctl', ['power-off', '-b', volume.dispositivo], execFileFn);
      return 'Pendrive ejetado com segurança. Agora você pode removê-lo.';
    } catch (erro) {
      return 'A unidade foi desmontada, mas não consegui desligar a alimentação via udisksctl: ' + erro.message + '. Use a opção de remoção segura do sistema.';
    }
  }
  if (platform === 'darwin') {
    if (!/^\/dev\/disk\d+(?:s\d+)?$/.test(volume.dispositivo)) return 'Ejeção bloqueada: identificador do disco inválido.';
    try {
      await executarArquivo('diskutil', ['eject', volume.dispositivo], execFileFn);
      return 'Pendrive ejetado com segurança. Agora você pode removê-lo.';
    } catch (erro) { return 'Não consegui ejetar o pendrive: ' + erro.message; }
  }
  if (platform === 'win32') return 'No Windows, use o ícone “Remover Hardware com Segurança” na bandeja do sistema. A ejeção automática não está habilitada nesta versão.';
  return 'Neste ambiente, ejete o pendrive pelo menu do sistema operacional.';
}

async function execute(name, args, deps = {}) {
  if (name !== 'usb') throw new Error('Ferramenta USB desconhecida: ' + name);
  args = args || {};
  if (!['listar', 'arquivos', 'copiar_para', 'copiar_do', 'ejetar'].includes(args.acao)) {
    return 'Erro: escolha uma ação USB válida: listar, arquivos, copiar_para, copiar_do ou ejetar.';
  }
  const platform = deps.platform || process.platform;
  const cwd = path.resolve(deps.cwd || process.cwd());
  const execFileFn = deps.execFileFn || execFile;
  const askFn = deps.ask || ask;
  const detectado = deps.detectado || await detectarVolumes({
    platform, env: deps.env || process.env, execFileFn, mountsText: deps.mountsText, fsImpl: deps.fsImpl
  });
  const volumes = detectado.volumes || [];
  if (args.acao === 'listar') {
    const texto = formatarVolumes(volumes);
    return detectado.aviso ? texto + '\n\nAviso: ' + detectado.aviso : texto;
  }
  const volume = acharVolume(volumes, args.id);
  if (!volume) return 'Pendrive não encontrado. Execute usb com acao listar e use exatamente um dos IDs exibidos.';
  if (args.acao === 'ejetar') {
    if (platform === 'linux' && detectarTermux(deps.env || process.env, platform)) {
      return 'No Android/Termux, ejete o OTG pela notificação do Android ou pelo app Arquivos. O sistema Android controla a desmontagem e a ejeção do pendrive.';
    }
    const ok = await confirmar(askFn, '\n[Gemini Code] Confirma ejetar o pendrive ' + paraExibir(volume.nome) + ' (' + paraExibir(volume.id) + ')? Feche os arquivos abertos antes. (s/n) ');
    if (!ok) return 'Ejeção cancelada. O pendrive continua conectado.';
    return executarEjecao(volume, platform, execFileFn);
  }
  if (!volume.montado || !volume.montagem || !fs.existsSync(volume.montagem)) {
    return 'O pendrive foi detectado, mas não está montado/acessível. Monte-o no sistema e tente novamente.';
  }
  if (args.acao === 'arquivos') {
    try { return listarArquivos(volume.montagem, args.pasta || '.'); }
    catch (erro) { return 'Não consegui listar esta pasta: ' + erro.message; }
  }
  if (args.acao === 'copiar_para') {
    let fonte, destino;
    try {
      fonte = caminhoProjetoSeguro(cwd, args.arquivo);
      if (!fs.statSync(fonte).isFile()) return 'A origem precisa ser um arquivo, não uma pasta.';
      if (protectedPaths.isSecret(fonte) || protectedPaths.isProtected(fonte)) return 'Cópia bloqueada: arquivos secretos/configurações protegidas não podem ser enviados ao pendrive.';
      destino = caminhoRelativoSeguro(volume.montagem, args.destino || path.basename(fonte), true);
      if (fs.existsSync(destino)) return 'O arquivo de destino já existe. Nada foi sobrescrito.';
    } catch (erro) { return 'Não consegui preparar a cópia: ' + erro.message; }
    const ok = await confirmar(askFn, '\n[Gemini Code] Copiar ' + paraExibir(path.basename(fonte)) + ' para o pendrive ' + paraExibir(volume.nome) + '? (s/n) ');
    if (!ok) return 'Cópia cancelada. Nenhum arquivo foi alterado.';
    try {
      await fs.promises.copyFile(fonte, destino, fs.constants.COPYFILE_EXCL);
      return 'Arquivo copiado para o pendrive: ' + destino + ' (' + fs.statSync(destino).size + ' bytes).';
    } catch (erro) { return 'Falha na cópia: ' + erroCopiar(erro) + '. Nenhum arquivo existente foi sobrescrito.'; }
  }
  if (args.acao === 'copiar_do') {
    let fonte, destino;
    try {
      fonte = caminhoRelativoSeguro(volume.montagem, args.arquivo);
      if (!fs.statSync(fonte).isFile()) return 'A origem precisa ser um arquivo, não uma pasta.';
      destino = caminhoProjetoSeguro(cwd, args.destino || path.basename(fonte), true);
      if (protectedPaths.isSecret(destino) || protectedPaths.isProtected(destino) ||
          protectedPaths.isSecret(path.dirname(destino)) || protectedPaths.isProtected(path.dirname(destino))) {
        return 'Cópia bloqueada: o destino é uma área secreta/configuração protegida.';
      }
      if (fs.existsSync(destino)) return 'O arquivo de destino já existe. Nada foi sobrescrito.';
    } catch (erro) { return 'Não consegui preparar a cópia: ' + erro.message; }
    const ok = await confirmar(askFn, '\n[Gemini Code] Copiar ' + paraExibir(path.basename(fonte)) + ' do pendrive para o projeto? (s/n) ');
    if (!ok) return 'Cópia cancelada. Nenhum arquivo foi alterado.';
    try {
      await fs.promises.copyFile(fonte, destino, fs.constants.COPYFILE_EXCL);
      return 'Arquivo copiado do pendrive para o projeto: ' + destino + ' (' + fs.statSync(destino).size + ' bytes).';
    } catch (erro) { return 'Falha na cópia: ' + erroCopiar(erro) + '. Nenhum arquivo existente foi sobrescrito.'; }
  }
  return 'Ação USB não implementada.';
}

module.exports = {
  declarations, execute, detectarVolumes, detectarTermux, volumesLsblk, volumesMounts,
  caminhoRelativoSeguro, caminhoProjetoSeguro, listarArquivos, formatarVolumes
};
