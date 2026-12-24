// src/pc/webcam.js (v0.107.0) — a webcam do computador: quais existem e uma foto com uma delas.
//  - Windows: o ffmpeg, se houver; senão, a câmera do próprio Windows (MediaCapture), sem instalar nada.
//  - Linux: ffmpeg ou fswebcam.  - Mac: imagesnap ou ffmpeg (o macOS não traz um programa que tire fotos pelo terminal).
// A primeira imagem de uma webcam sai escura: todas esperam um instante, para a luz acertar.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { ps, comoInstalar, PS_ENTRADA } = require('./sistema');
const { limpar, quemLigar } = require('./comum');

const PRAZO_MS = 40000;
const FF = ['-hide_banner', '-loglevel', 'error'];
const umaFoto = (saida) => ['-ss', '1', '-frames:v', '1', '-q:v', '2', '-n', saida];
const comFfmpeg = (entrada) => (saida) => ({ arquivo: 'ffmpeg', args: [...FF, ...entrada, ...umaFoto(saida)] });

// ---------------------------------------------------------------------------
// Quais são
// ---------------------------------------------------------------------------

/** As webcams do Linux. Cada uma aparece em dois lugares; o de índice 1 só traz os dados da imagem. */
function noLinux(pasta = '/sys/class/video4linux') {
  const ler = (n, arq) => { try { return fs.readFileSync(path.join(pasta, n, arq), 'utf8').trim(); } catch { return ''; } };
  let l = [];
  try { l = fs.readdirSync(pasta).filter((n) => /^video\d+$/.test(n)); } catch { /* nenhuma */ }
  return l.filter((n) => ['', '0'].includes(ler(n, 'index'))).sort((a, b) => a.slice(5) - b.slice(5)).map((n) => ({ nome: ler(n, 'name') || n, id: `/dev/${n}` }));
}

/** As que o ffmpeg lista no Windows (dshow): pelo nome alternativo, que não tem os dois-pontos que ele usa de separador. */
function doDshow(texto) {
  const l = [];
  let video = true; // o ffmpeg antigo separa em duas listas; o novo diz o tipo depois do nome
  let ultima = null;
  for (const linha of String(texto).split(/\r?\n/)) {
    const lista = /DirectShow (video|audio) devices/.exec(linha);
    if (lista) { video = lista[1] === 'video'; continue; }
    const outro = /Alternative name "([^"]+)"/.exec(linha);
    if (outro) { if (ultima) ultima.id = outro[1]; continue; }
    const m = /\]\s+"(.+)"(?:\s+\(([^)]*)\))?\s*$/.exec(linha);
    if (!m) continue;
    ultima = (m[2] === undefined ? video : m[2] !== 'audio') ? { nome: m[1], id: m[1] } : null;
    if (ultima) l.push(ultima);
  }
  return l;
}
/** As que o ffmpeg lista no Mac (avfoundation); a tela do Mac também aparece lá, e não é uma câmera. */
function doAvfoundation(texto) {
  const [, video = ''] = /video devices:([\s\S]*?)(?:audio devices:|$)/.exec(String(texto)) || [];
  return [...video.matchAll(/\]\s+\[(\d+)\]\s+(.+)/g)].map((m) => ({ nome: m[2].trim(), id: m[1] })).filter((x) => !/^Capture screen/i.test(x.nome));
}

// ---------------------------------------------------------------------------
// Os jeitos de cada sistema: { nome, cameras, fotos(camera) → [saida → passo] } ou null (falta o programa)
// ---------------------------------------------------------------------------

const TIPOS = ['Windows.Devices.Enumeration.DeviceInformation,Windows.Devices.Enumeration', 'Windows.Devices.Enumeration.DeviceInformationCollection,Windows.Devices.Enumeration', 'Windows.Devices.Enumeration.DeviceClass,Windows.Devices.Enumeration',
  'Windows.Media.Capture.MediaCapture,Windows.Media.Capture', 'Windows.Media.Capture.MediaCaptureInitializationSettings,Windows.Media.Capture', 'Windows.Media.Capture.StreamingCaptureMode,Windows.Media.Capture',
  'Windows.Media.MediaProperties.ImageEncodingProperties,Windows.Media.MediaProperties', 'Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams'];
const doWindows = () => `${require('./windows').WINRT}; ${TIPOS.map((t) => `[void][${t},ContentType=WindowsRuntime]`).join('; ')}`;
const LISTAR = "; $l=Espera ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync([Windows.Devices.Enumeration.DeviceClass]::VideoCapture)) ([Windows.Devices.Enumeration.DeviceInformationCollection]); ConvertTo-Json -Compress @($l | ForEach-Object { @{ nome=[string]$_.Name; id=[string]$_.Id } })";
// as duas primeiras fotos são só para a luz acertar; o número do erro diz o motivo em qualquer idioma
const FOTOGRAFAR = `; ${PS_ENTRADA}; $d=$t | ConvertFrom-Json; $gcA=@([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0];
function Faz($op) { if (-not $gcA.Invoke($null,@($op)).Wait(12000)) { throw 'a câmera não respondeu a tempo' } };
$m=New-Object Windows.Media.Capture.MediaCapture; try {
$s=New-Object Windows.Media.Capture.MediaCaptureInitializationSettings; $s.StreamingCaptureMode=[Windows.Media.Capture.StreamingCaptureMode]::Video; $s.VideoDeviceId=$d.id; Faz ($m.InitializeAsync($s));
$p=[Windows.Media.MediaProperties.ImageEncodingProperties]::CreateJpeg();
foreach ($i in 1..3) { $x=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream; Faz ($m.CapturePhotoToStreamAsync($p,$x)); if ($i -lt 3) { $x.Dispose(); Start-Sleep -Milliseconds 500 } };
$e=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($x.GetInputStreamAt(0)); $a=[IO.File]::Create($d.arquivo); try { $e.CopyTo($a) } finally { $a.Dispose() }
} catch { $e=$_.Exception.GetBaseException(); throw ('{0} [{1:X8}]' -f $e.Message,$e.HResult) } finally { $m.Dispose() }`.replace(/\n/g, ' ');

const JEITOS = {
  linux: [
    (c, { pasta }) => c.tem('ffmpeg') && { nome: 'ffmpeg', cameras: noLinux(pasta), fotos: (cam) => [comFfmpeg(['-f', 'v4l2', '-video_size', '1280x720', '-i', cam.id])] },
    (c, { pasta }) => c.tem('fswebcam') && { nome: 'fswebcam', cameras: noLinux(pasta), fotos: (cam) => [(saida) => ({ arquivo: 'fswebcam', args: ['-q', '-d', cam.id, '--no-banner', '-r', '1280x720', '-S', '20', saida] })] },
  ],
  mac: [
    async (c) => c.tem('imagesnap') && { nome: 'imagesnap', cameras: await noMac(c), fotos: (cam) => [(saida) => ({ arquivo: 'imagesnap', args: ['-q', '-w', '1', '-d', cam.nome, saida] })] },
    async (c) => c.tem('ffmpeg') && {
      nome: 'ffmpeg', cameras: doAvfoundation(await lista(c, ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''])),
      fotos: (cam) => [['-video_size', '1280x720', '-framerate', '30'], ['-framerate', '30'], []].map((o) => comFfmpeg(['-f', 'avfoundation', ...o, '-i', `${cam.id}:none`])),
    },
  ],
  windows: [
    async (c) => c.tem('ffmpeg') && {
      nome: 'ffmpeg', cameras: doDshow(await lista(c, ['-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'])),
      fotos: (cam) => [['-video_size', '1280x720'], []].map((o) => comFfmpeg(['-f', 'dshow', ...o, '-i', `video=${cam.id}`])),
    },
    async (c) => ({ nome: 'Windows', cameras: lerJson((await c.rodar(ps(`${doWindows()}${LISTAR}`), { prazoMs: 30000 })).saida), fotos: (cam) => [(saida) => ps(`${doWindows()}${FOTOGRAFAR}`, { entrada: JSON.stringify({ id: cam.id, arquivo: saida }) })] }),
  ],
};
const lerJson = (t) => { try { return [].concat(JSON.parse(t)).filter((x) => x && typeof x.id === 'string' && x.id); } catch { return []; } };
// "listar" sempre termina com erro: a lista vem no texto dele
const lista = async (c, args) => { const r = await c.rodar({ arquivo: 'ffmpeg', args: ['-hide_banner', ...args] }); return `${r.saida}\n${r.erroInteiro || r.erro}`; };
/** As do Mac, pelo relatório do sistema. */
async function noMac(c) {
  const r = await c.rodar({ arquivo: 'system_profiler', args: ['SPCameraDataType', '-json'] });
  try { return (JSON.parse(r.saida).SPCameraDataType || []).filter((x) => typeof x._name === 'string' && x._name).map((x) => ({ nome: x._name, id: x._name })); } catch { return []; }
}

const onde = (c) => ({ windows: 'Confira em Configurações › Privacidade e segurança › Câmera (ligue também "Permitir que aplicativos da área de trabalho acessem sua câmera").', mac: `Ligue ${quemLigar()} em Ajustes do Sistema › Privacidade e Segurança › Câmera e abra de novo.`, linux: 'Entre no grupo das câmeras (sudo usermod -aG video "$USER") e abra a sessão de novo.' })[c.sistema];
/** O que dizer quando não saiu, com o caminho para resolver. */
function erroDaCamera(c, codigo, detalhe = '') {
  const como = comoInstalar(c.sistema === 'mac' ? 'imagesnap' : 'ffmpeg', { plataforma: c.plataforma, env: c.env, achar: c.achar });
  const m = {
    'falta-programa': `Nenhuma câmera disponível: falta um programa que tire a foto.${como ? ` Instale com: ${como}` : ''}`,
    'sem-camera': 'Nenhuma câmera disponível: não achei uma webcam neste computador.',
    ocupada: 'outro programa está usando a câmera: feche-o e tente de novo.',
    recusado: `o sistema não deixou usar a câmera. ${onde(c)}`,
    falhou: `a câmera não tirou a foto.${c.sistema === 'mac' ? ` ${onde(c)}` : ''}`,
  }[codigo];
  return Object.assign(new Error(`${m}${detalhe ? ` (${limpar(detalhe, 200)})` : ''}`), { codigo });
}
const porQue = (t) => (/80070005|denied|permission|not authorized|negado/i.test(t) ? 'recusado' : /C00D3704|C00D3EA3|800700AA|busy|already in use/i.test(t) ? 'ocupada' : /C00DABE0/i.test(t) ? 'sem-camera' : 'falhou');

/** As webcams deste computador: [{ nome }]. */
async function cameras(c, o = {}) {
  for (const f of JEITOS[c.sistema] || []) { const j = await f(c, o); if (j && j.cameras.length) return j.cameras; }
  return [];
}

/**
 * Uma foto (JPEG) no arquivo NOVO `saida`. `qual`: 0 é a primeira webcam. Devolve { arquivo, camera }; lança com o motivo.
 * `pasta` (testes): onde o Linux lista as câmeras.
 */
async function fotografar(c, { qual = 0, saida, pasta } = {}) {
  const n = Number.isInteger(Number(qual)) && Number(qual) >= 0 ? Number(qual) : 0;
  let erro = null;
  let achou = false;
  const minha = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-webcam-'));
  try {
    for (const f of JEITOS[c.sistema] || []) {
      const j = await f(c, { pasta });
      if (!j) continue;
      achou = true;
      if (!j.cameras.length) continue;
      const cam = j.cameras[n];
      if (!cam) throw new Error(`não achei a câmera ${n + 1}: aqui ${j.cameras.length === 1 ? 'há só uma' : `há ${j.cameras.length}`} (${j.cameras.map((x) => limpar(x.nome, 60)).join(', ')}).`);
      for (const [i, passo] of j.fotos(cam).entries()) {
        const tirada = path.join(minha, `foto-${j.nome}-${i}.jpg`);
        const r = await c.rodar(passo(tirada), { prazoMs: PRAZO_MS });
        if (r.interrompido) throw new Error('parado pela pessoa.');
        if (r.ok && fs.existsSync(tirada) && fs.statSync(tirada).size) { fs.copyFileSync(tirada, saida, fs.constants.COPYFILE_EXCL); return { arquivo: saida, camera: cam.nome }; }
        erro = r;
        if (r.motivo === 'prazo' || ['recusado', 'ocupada'].includes(porQue(r.erro))) break;
      }
    }
  } finally { fs.rmSync(minha, { recursive: true, force: true }); }
  if (!erro) throw erroDaCamera(c, achou ? 'sem-camera' : 'falta-programa');
  const codigo = porQue(erro.erro);
  throw erroDaCamera(c, codigo, codigo === 'falhou' ? erro.erro : '');
}

module.exports = { cameras, fotografar, erroDaCamera, noLinux, doDshow, doAvfoundation, scripts: { listar: () => `${doWindows()}${LISTAR}`, fotografar: () => `${doWindows()}${FOTOGRAFAR}` } };
