// src/pc/voz.js (v0.107.0) — a voz no computador: falar com o sintetizador que o sistema já tem e ouvir o microfone até a pessoa
// parar de falar (quem percebe isso é src/pc/fala.js; quem transforma o som em texto, src/ditado.js).
//  - Windows (System.Speech e as vozes novas do Windows; o microfone pelo winmm) e Mac (say e AVAudioRecorder): nada para instalar.
//  - Linux: espeak-ng ou spd-say para falar; parec, arecord ou ffmpeg para ouvir.
//  - O texto vai sempre pela entrada do programa, nunca por argumento nem dentro de um script.
//  - O microfone só abre quando alguém pede para ouvir, e fecha quando acaba: por aqui, pelo "Parar" ou porque o gemini-code saiu.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const F = require('./fala');
const { ps, jxa, lerPs, comoInstalar } = require('./sistema');
const { semAcento, limpar, texto } = require('./comum');

// ---------------------------------------------------------------------------
// Falar
// ---------------------------------------------------------------------------

const MAX_FALAR = 20000;
const VELOCIDADE = Object.freeze({ min: 0.5, max: 2 });
const lerVelocidade = (v) => { const n = Number(String(v === undefined || v === null || v === '' ? 1 : v).replace(',', '.')); return Number.isFinite(n) ? Math.min(VELOCIDADE.max, Math.max(VELOCIDADE.min, n)) : 1; };

// as robóticas do Mac (Eloquence) existem em todo idioma, com o idioma no nome: "Eddy (Portuguese (Brazil))"
const ROBOTICA = /\(.*\(|^(?:eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const qualidade = (v) => (/premium/i.test(v.nome) ? 30 : /enhanced|aprimorad|natural/i.test(v.nome) ? 20 : 0) + (/^luciana/i.test(v.nome) ? 5 : 0) - (ROBOTICA.test(v.nome) ? 40 : 0);
const idiomaDe = (v) => semAcento(v.idioma).replace('_', '-');
const melhor = (l) => l.slice().sort((a, b) => qualidade(b) - qualidade(a))[0] || null;
const emPortugues = (v) => /^pt\b/.test(idiomaDe(v));
/** A voz pelo nome (ou um pedaço dele) ou pelo idioma ("en"); sem escolha, a melhor em português. null: a do sistema. */
function escolherVoz(lista, preferida = '') {
  const p = semAcento(preferida).replace('_', '-');
  if (p) {
    const achada = lista.find((v) => semAcento(v.nome) === p) || melhor(lista.filter((v) => idiomaDe(v) === p || idiomaDe(v).startsWith(`${p}-`))) || lista.find((v) => semAcento(v.nome).includes(p));
    if (achada) return achada;
  }
  // no espeak-ng, "pt" sozinho é o de Portugal
  return melhor(lista.filter((v) => idiomaDe(v) === 'pt-br')) || melhor(lista.filter(emPortugues));
}

const NO_SAY = /^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,4})\s+#/;
const VOZES_DO_WINDOWS = `Add-Type -AssemblyName System.Speech; if (-not $global:gcVoz) { $global:gcVoz=New-Object System.Speech.Synthesis.SpeechSynthesizer };
$l=@($global:gcVoz.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { @{ nome=$_.VoiceInfo.Name; idioma=$_.VoiceInfo.Culture.Name; tipo='sapi' } });
try { [void][Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]; $l+=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ForEach-Object { @{ nome=$_.DisplayName; idioma=$_.Language; tipo='nova' } }) } catch { };
ConvertTo-Json -Compress -Depth 3 @($l)`.replace(/\n/g, ' ');
// a voz nova devolve o som pronto: quem toca é o SoundPlayer. $d.arquivo: grava num WAV em vez de tocar
const falarNoWindows = (tipo) => (tipo === 'nova' ? `${require('./windows').WINRT}; [void][Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime];
$s=New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer; $s.Voice=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.DisplayName -eq $d.voz })[0]; try { $s.Options.SpeakingRate=$d.vezes } catch { };
$f=Espera ($s.SynthesizeTextToStreamAsync($d.texto)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]);
$l=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($f); if ($d.arquivo) { $a=[IO.File]::Create($d.arquivo); try { $l.CopyTo($a) } finally { $a.Dispose() } } else { (New-Object System.Media.SoundPlayer $l).PlaySync() }`
  : `Add-Type -AssemblyName System.Speech; if ($d.arquivo) { $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile($d.arquivo) } else { if (-not $global:gcVoz) { $global:gcVoz=New-Object System.Speech.Synthesis.SpeechSynthesizer }; $s=$global:gcVoz };
try { if ($d.voz) { $s.SelectVoice($d.voz) }; $s.Rate=$d.ritmo; $s.Speak($d.texto) } finally { if ($d.arquivo) { $s.Dispose() } }`).replace(/\n/g, ' ');

/** As vozes deste computador: [{ nome, idioma, tipo? }]. */
async function vozes(c) {
  if (c.vozes) return c.vozes;
  let l = [];
  if (c.sistema === 'mac') {
    const r = await c.rodar({ arquivo: 'say', args: ['-v', '?'] });
    l = r.saida.split('\n').map((x) => NO_SAY.exec(x)).filter(Boolean).map((m) => ({ nome: m[1].trim(), idioma: m[2].replace('_', '-') }));
  } else if (c.sistema === 'windows') {
    const r = await noWindows(c, ps(VOZES_DO_WINDOWS), { prazoMs: 30000 });
    try { l = [].concat(JSON.parse(r.saida)).filter((v) => v && v.nome); } catch { /* sem a lista: fala com a voz do sistema */ }
  } else if (c.sistema === 'linux' && espeak(c)) {
    const r = await c.rodar({ arquivo: espeak(c), args: ['--voices'] });
    l = r.saida.split('\n').slice(1).map((x) => x.trim().split(/\s+/)).filter((p) => p.length >= 5).map((p) => ({ nome: p[1], idioma: p[1], tipo: 'espeak' }));
  }
  c.vozes = l;
  return l;
}
const espeak = (c) => ['espeak-ng', 'espeak'].find((n) => c.tem(n)) || null;

let sessaoDaVoz = null; // à parte da dos cliques: uma fala comprida não segura mais nada
const noWindows = (c, passo, o) => {
  if (process.platform !== 'win32') return c.rodar(passo, o);
  if (!sessaoDaVoz) sessaoDaVoz = require('./powershell').criar();
  return c.rodar(passo, { ...o, sessaoPs: { sessao: sessaoDaVoz } });
};
/** Fecha o PowerShell da voz (ele também fecha sozinho, parado ou quando o gemini-code sai). */
const fecharVoz = () => { if (sessaoDaVoz) sessaoDaVoz.fechar(); };

const FALTA_FALAR = 'para falar, falta um sintetizador de voz.';
/** Este computador fala? { ok } ou { ok: false, falta: 'o que instalar' }. */
function podeFalar(c) {
  if (c.sistema === 'mac' || c.sistema === 'windows') return { ok: true, falta: '' };
  if (c.sistema === 'termux') { const ok = Boolean((c.termux && c.termux.achar ? c.termux.achar : require('../termuxApi').acharComando)('termux-tts-speak')); return { ok, falta: ok ? '' : 'pkg install termux-api (e o app Termux:API)' }; }
  const ok = Boolean(espeak(c) || c.tem('spd-say'));
  return { ok, falta: ok ? '' : comoInstalar('espeak-ng', { plataforma: c.plataforma, env: c.env, achar: c.achar }) };
}

/**
 * Fala um texto e volta quando terminou. Devolve { voz, portugues }: `portugues` é false quando só há voz de outro idioma.
 * Lança com o motivo. `signal`: calar no meio (então devolve { parado: true }). `arquivo`: grava um WAV em vez de tocar.
 */
async function falar(c, conteudo, { voz = '', velocidade = 1, signal, arquivo = '' } = {}) {
  const t = texto(conteudo).replace(/\r/g, '').trim().slice(0, MAX_FALAR);
  if (!t) return { voz: '', portugues: true };
  const vezes = lerVelocidade(velocidade);
  const prazoMs = 30000 + Math.round((t.length * 200) / vezes);
  if (c.sistema === 'termux' && !arquivo) {
    const T = require('../termuxApi');
    const x = await T.rodar('termux-tts-speak', vezes === 1 ? [] : ['-r', String(vezes)], { entrada: t, prazoMs, signal, ...c.termux });
    if (!x.ok && !(signal && signal.aborted)) throw new Error(T.explicar(x.motivo, { oQue: 'falar' }));
    return signal && signal.aborted ? { voz: '', portugues: true, parado: true } : { voz: '', portugues: true };
  }
  const pode = podeFalar(c);
  if (!pode.ok) throw new Error(`${FALTA_FALAR}${pode.falta ? ` Instale com: ${pode.falta}` : ''}`);
  const lista = await vozes(c);
  const escolhida = escolherVoz(lista, voz);
  let r;
  if (c.sistema === 'mac') {
    r = await c.rodar({ arquivo: 'say', args: [...(escolhida ? ['-v', escolhida.nome] : []), ...(vezes === 1 ? [] : ['-r', String(Math.round(180 * vezes))]), ...(arquivo ? ['-o', arquivo, '--file-format=WAVE', '--data-format=LEI16@22050'] : []), '-f', '-'], entrada: t }, { prazoMs, signal, env: { ...c.env, LC_CTYPE: 'UTF-8' } });
  } else if (c.sistema === 'windows') {
    // o ritmo do System.Speech vai de -10 a 10, e 10 é o triplo da velocidade
    const dados = { texto: t, voz: escolhida ? escolhida.nome : '', ritmo: Math.max(-10, Math.min(10, Math.round((10 * Math.log(vezes)) / Math.log(3)))), vezes, arquivo };
    r = await noWindows(c, ps(`${require('./sistema').PS_ENTRADA}; $d=$t | ConvertFrom-Json; ${falarNoWindows(escolhida ? escolhida.tipo : 'sapi')}`, { entrada: JSON.stringify(dados) }), { prazoMs, signal });
  } else if (espeak(c)) {
    r = await c.rodar({ arquivo: espeak(c), args: ['-v', escolhida ? escolhida.nome : 'pt', '-s', String(Math.round(165 * vezes)), '-b', '1', ...(arquivo ? ['-w', arquivo] : []), '--stdin'], entrada: t }, { prazoMs, signal });
  } else if (arquivo) {
    throw new Error(`para gravar a fala num arquivo, falta o espeak-ng. Instale com: ${comoInstalar('espeak-ng', { plataforma: c.plataforma, env: c.env, achar: c.achar })}`);
  } else {
    r = await c.rodar({ arquivo: 'spd-say', args: ['-w', '-e', '-l', 'pt-BR', ...(vezes === 1 ? [] : ['-r', String(Math.round(100 * (vezes - 1)))])], entrada: `${t}\n` }, { prazoMs, signal });
  }
  if ((signal && signal.aborted) || r.interrompido) return { voz: escolhida ? escolhida.nome : '', portugues: true, parado: true };
  if (!r.ok) throw new Error(`não consegui falar: ${r.erro}`);
  return { voz: escolhida ? escolhida.nome : '', portugues: !lista.length || Boolean(escolhida && emPortugues(escolhida)) || Boolean(voz) };
}
const SEM_PORTUGUES = Object.freeze({
  __proto__: null,
  windows: 'o Windows não tem uma voz em português: em Configurações › Hora e idioma › Fala › Adicionar vozes, escolha "Português (Brasil)".',
  mac: 'o Mac não tem uma voz em português: em Ajustes do Sistema › Acessibilidade › Conteúdo Falado › Voz do Sistema › Gerenciar Vozes, baixe a Luciana.',
  linux: 'não achei uma voz em português no espeak-ng.',
});

/** Fala uma frase de cada vez, na ordem: `dizer(frase)`, `esperar()` (até acabar tudo) e `calar()`. */
function criarFalante(falarFn) {
  let fila = Promise.resolve();
  let ctrl = new AbortController();
  let pendentes = 0;
  return {
    dizer(frase) {
      const { signal } = ctrl;
      pendentes += 1;
      fila = fila.then(() => (signal.aborted ? null : falarFn(frase, { signal }))).finally(() => { pendentes -= 1; });
      fila.catch(() => { /* o erro sai em esperar() */ });
    },
    async esperar() { try { await fila; } finally { fila = Promise.resolve(); } },
    calar() { ctrl.abort(); ctrl = new AbortController(); fila = fila.catch(() => {}); },
    get falando() { return pendentes > 0; },
  };
}

// ---------------------------------------------------------------------------
// Ouvir
// ---------------------------------------------------------------------------

// Grava com o winmm, que todo Windows tem, e escreve o som cru na saída. O laço termina quando ninguém mais lê (o
// gemini-code saiu). O código de saída é 100 + o erro do Windows.
const CS_SOM = `
using System; using System.IO; using System.Runtime.InteropServices; using System.Threading;
public static class GcMicrofone {
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Formato { public ushort tipo, canais; public uint taxa, porSegundo; public ushort bloco, bits, extra; }
  [StructLayout(LayoutKind.Sequential)] struct Pedaco { public IntPtr dados; public uint tamanho, gravado; public IntPtr usuario; public uint sinais, voltas; public IntPtr proximo, reservado; }
  [DllImport("winmm.dll")] static extern uint waveInGetNumDevs();
  [DllImport("winmm.dll")] static extern uint waveInOpen(out IntPtr h, uint aparelho, ref Formato f, IntPtr aviso, IntPtr dado, uint sinais);
  [DllImport("winmm.dll")] static extern uint waveInPrepareHeader(IntPtr h, IntPtr p, uint t);
  [DllImport("winmm.dll")] static extern uint waveInAddBuffer(IntPtr h, IntPtr p, uint t);
  [DllImport("winmm.dll")] static extern uint waveInStart(IntPtr h);
  [DllImport("winmm.dll")] static extern uint waveInReset(IntPtr h);
  [DllImport("winmm.dll")] static extern uint waveInClose(IntPtr h);
  public static int Gravar(int taxa) {
    if (waveInGetNumDevs() == 0) return 102;
    Formato f = new Formato(); f.tipo = 1; f.canais = 1; f.taxa = (uint)taxa; f.bits = 16; f.bloco = 2; f.porSegundo = (uint)taxa * 2;
    IntPtr h; uint r = waveInOpen(out h, 0xFFFFFFFF, ref f, IntPtr.Zero, IntPtr.Zero, 0);
    if (r != 0) return 100 + (int)r;
    int n = 8; int bytes = taxa / 25 * 2; uint t = (uint)Marshal.SizeOf(typeof(Pedaco));
    IntPtr[] p = new IntPtr[n];
    for (int i = 0; i < n; i++) {
      Pedaco c = new Pedaco(); c.dados = Marshal.AllocHGlobal(bytes); c.tamanho = (uint)bytes;
      p[i] = Marshal.AllocHGlobal((int)t); Marshal.StructureToPtr(c, p[i], false);
      waveInPrepareHeader(h, p[i], t); waveInAddBuffer(h, p[i], t);
    }
    r = waveInStart(h); if (r != 0) { waveInClose(h); return 100 + (int)r; }
    Stream saida = Console.OpenStandardOutput(); byte[] b = new byte[bytes];
    for (int i = 0; ; i = (i + 1) % n) {
      Pedaco c;
      while (((c = (Pedaco)Marshal.PtrToStructure(p[i], typeof(Pedaco))).sinais & 1) == 0) Thread.Sleep(5);
      try { Marshal.Copy(c.dados, b, 0, (int)c.gravado); saida.Write(b, 0, (int)c.gravado); saida.Flush(); } catch (IOException) { break; }
      waveInAddBuffer(h, p[i], t);
    }
    waveInReset(h); waveInClose(h); return 0;
  }
}`;
const gravarNoWindows = (taxa) => ps(`${require('./windows').csharp(CS_SOM)}; exit [GcMicrofone]::Gravar(${taxa})`);
// o Mac grava num arquivo, que é lido daqui enquanto cresce; se o gemini-code sair, o script percebe pela troca do pai e para
const gravarNoMac = (taxa, arquivo) => jxa(`ObjC.import('Foundation'); ObjC.import('AVFAudio');
ObjC.bindFunction('getppid', ['int', []]);
function run(argv) {
  const pai = $.getppid(); const s = $.NSMutableDictionary.alloc.init;
  const por = function (n, k) { s.setObjectForKey(n, $(k)); };
  por($.NSNumber.numberWithInt(1819304813), 'AVFormatIDKey'); por($.NSNumber.numberWithDouble(${taxa}), 'AVSampleRateKey'); por($.NSNumber.numberWithInt(1), 'AVNumberOfChannelsKey');
  por($.NSNumber.numberWithInt(16), 'AVLinearPCMBitDepthKey'); por($.NSNumber.numberWithBool(false), 'AVLinearPCMIsFloatKey'); por($.NSNumber.numberWithBool(false), 'AVLinearPCMIsBigEndianKey');
  const g = $.AVAudioRecorder.alloc.initWithURLSettingsError($.NSURL.fileURLWithPath($(argv[0].slice(2))), s, $());
  if (g.isNil() || !g.record) throw new Error('sem gravador');
  while ($.getppid() === pai) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));
}`, [arquivo]);
const NO_LINUX = [
  (t) => ({ arquivo: 'parec', args: ['--raw', '--format=s16le', `--rate=${t}`, '--channels=1', '--latency-msec=30', '--client-name=gemini-code'] }),
  (t) => ({ arquivo: 'arecord', args: ['-q', '-t', 'raw', '-f', 'S16_LE', '-r', String(t), '-c', '1'] }),
  ...['pulse', 'alsa'].map((f) => (t) => ({ arquivo: 'ffmpeg', args: ['-hide_banner', '-loglevel', 'error', '-f', f, '-i', 'default', '-ac', '1', '-ar', String(t), '-f', 's16le', '-'] })),
];
/** Os jeitos de abrir o microfone aqui, do melhor para o pior. `arquivo`: onde o Mac grava. */
const jeitos = (c, taxa, arquivo) => (c.sistema === 'windows' ? [gravarNoWindows(taxa)] : c.sistema === 'mac' ? [gravarNoMac(taxa, arquivo)] : NO_LINUX.map((f) => f(taxa)).filter((p) => c.tem(p.arquivo)));

const ONDE_PERMITIR = { mac: 'Ajustes do Sistema › Privacidade e Segurança › Microfone (ligue o Terminal, ou o app de onde você abriu o gemini-code, e abra-o de novo)', windows: 'Configurações › Privacidade e segurança › Microfone (ligue também "Permitir que aplicativos da área de trabalho acessem seu microfone")' };
/** Por que o microfone não abriu, com o caminho para resolver. O `codigo` é o que as páginas usam. */
function erroDoMicrofone(c, codigo, detalhe = '') {
  const m = {
    'falta-programa': `para ouvir, falta um programa de gravação.${c.sistema === 'linux' ? ` Instale com: ${comoInstalar('pulseaudio-utils', { plataforma: c.plataforma, env: c.env, achar: c.achar })}` : ''}`,
    'sem-microfone': `não achei um microfone neste computador.${c.sistema === 'linux' ? ' Confira nas configurações de som se há um ligado como entrada.' : ''}`,
    recusado: `o sistema não deixou usar o microfone.${ONDE_PERMITIR[c.sistema] ? ` Confira em ${ONDE_PERMITIR[c.sistema]}.` : ''}`,
    mudo: `o microfone abriu, mas só veio silêncio total: ele está mudo, desligado ou sem permissão.${ONDE_PERMITIR[c.sistema] ? ` Confira em ${ONDE_PERMITIR[c.sistema]}.` : ' Confira nas configurações de som qual é a entrada e se ela não está no mudo.'}`,
    demorou: 'o microfone não respondeu.',
    parou: 'o microfone parou no meio.',
  }[codigo];
  return Object.assign(new Error(`${m}${detalhe ? ` (${limpar(detalhe, 200)})` : ''}`), { codigo });
}
/** Este computador ouve? { ok } ou { ok: false, falta }. Não abre o microfone. */
function podeOuvir(c) {
  if (c.sistema === 'termux') { const ok = Boolean((c.termux && c.termux.achar ? c.termux.achar : require('../termuxApi').acharComando)('termux-speech-to-text')); return { ok, falta: ok ? '' : 'pkg install termux-api (e o app Termux:API)' }; }
  const ok = jeitos(c, F.TAXA, '').length > 0;
  return { ok, falta: ok ? '' : comoInstalar('pulseaudio-utils', { plataforma: c.plataforma, env: c.env, achar: c.achar }) };
}

/** Onde começa o som dentro de um WAV que ainda está sendo gravado (os tamanhos do fim do cabeçalho ainda são 0). -1: ainda não chegou. */
function inicioDoSom(b) {
  if (b.length < 12) return -1;
  for (let i = 12; i + 8 <= b.length; i += 8 + b.readUInt32LE(i + 4) + (b.readUInt32LE(i + 4) % 2)) if (b.toString('latin1', i, i + 4) === 'data') return i + 8;
  return -1;
}
/** Lê o que o Mac vai gravando em `arquivo`. */
function seguirArquivo(arquivo, aoReceber) {
  let fd = null;
  let de = -1;
  const b = Buffer.alloc(65536);
  const relogio = setInterval(() => {
    try {
      if (fd === null) fd = fs.openSync(arquivo, 'r');
      if (de < 0) { const n = fs.readSync(fd, b, 0, b.length, 0); de = inicioDoSom(b.subarray(0, n)); if (de < 0) return; }
      for (let n = 1; n > 0;) { n = fs.readSync(fd, b, 0, b.length, de) & ~1; if (n > 0) { de += n; aoReceber(Buffer.from(b.subarray(0, n))); } }
    } catch { /* ainda não existe */ }
  }, 60);
  return () => { clearInterval(relogio); if (fd !== null) { try { fs.closeSync(fd); } catch { /* já fechou */ } fd = null; } };
}

/**
 * Abre o microfone. `aoReceber(pedaco)`: o som (16 bits, um canal), aos pedaços; `aoAcabar(erro)`: ele fechou sozinho.
 * Devolve { parar }.
 */
function abrirSom(c, { taxa = F.TAXA, aoReceber, aoAcabar, spawnFn = spawn }) {
  const pasta = c.sistema === 'mac' ? fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-ouvir-')) : null;
  const arquivo = pasta ? path.join(pasta, 'fala.wav') : '';
  const lista = jeitos(c, taxa, arquivo);
  let atual = null;
  let acompanhado = null;
  let deixarDeSeguir = null;
  let parado = false;
  let recebeu = false;
  const receber = (p) => { if (parado || !p.length) return; recebeu = true; aoReceber(p); };
  const limpar = () => {
    if (acompanhado) acompanhado.fim();
    if (deixarDeSeguir) deixarDeSeguir();
    if (pasta) fs.rmSync(pasta, { recursive: true, force: true });
  };
  const acabar = (erro) => { if (parado) return; parado = true; limpar(); aoAcabar(erro); };
  function tentar(i, detalhe) {
    if (i >= lista.length) { acabar(erroDoMicrofone(c, lista.length ? 'sem-microfone' : 'falta-programa', detalhe)); return; }
    const passo = lista[i];
    let erro = '';
    let sobra = null; // um número de 16 bits cortado entre dois pedaços
    try {
      atual = spawnFn(c.achar(passo.arquivo) || passo.arquivo, passo.args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: c.env, ...(process.platform === 'win32' ? {} : { argv0: path.basename(passo.arquivo) }) });
    } catch (e) { tentar(i + 1, e.message); return; }
    const filho = atual;
    acompanhado = require('../emAndamento').acompanhar(filho, { parar: () => { require('../arvoreDeProcessos').matarArvore(filho.pid); } });
    filho.stderr.on('data', (d) => { if (erro.length < 4000) erro += d; });
    if (pasta) { deixarDeSeguir = seguirArquivo(arquivo, receber); filho.stdout.resume(); } else {
      filho.stdout.on('data', (d) => {
        const p = sobra ? Buffer.concat([sobra, d]) : d;
        sobra = p.length % 2 ? p.subarray(p.length - 1) : null;
        receber(sobra ? p.subarray(0, p.length - 1) : p);
      });
    }
    filho.on('error', (e) => { erro = e.message; saiu(null); });
    filho.on('close', (codigo) => saiu(codigo));
    let foi = false;
    function saiu(codigo) {
      if (foi || parado) return;
      foi = true;
      acompanhado.fim();
      if (acompanhado.interrompido()) acabar(Object.assign(new Error('parado pela pessoa'), { codigo: 'parado' }));
      else if (recebeu) acabar(erroDoMicrofone(c, 'parou', erro));
      else if (c.sistema === 'windows') acabar(erroDoMicrofone(c, codigo === 102 || codigo === 106 ? 'sem-microfone' : 'recusado', codigo > 100 ? '' : erro));
      else if (c.sistema === 'mac') acabar(erroDoMicrofone(c, 'sem-microfone', /sem gravador/.test(erro) ? '' : erro));
      else tentar(i + 1, erro);
    }
  }
  tentar(0, '');
  return {
    parar() {
      if (parado) return;
      parado = true;
      if (atual && atual.pid && !require('../arvoreDeProcessos').matarArvore(atual.pid)) { try { atual.kill('SIGKILL'); } catch { /* já saiu */ } }
      limpar();
    },
  };
}

const ABRIR_MS = 15000; // na primeira vez, o Windows compila o gravador
/**
 * O microfone: `ouvirFala()` espera a pessoa falar e parar; `gravar(segundos)` grava sem prestar atenção. Ele abre no
 * primeiro pedido e fica aberto (o que chega sem ninguém pedir é jogado fora) até `fechar()`.
 */
function criarMicrofone(c, { taxa = F.TAXA, abrir = abrirSom, abrirMs = ABRIR_MS } = {}) {
  let som = null;
  let quem = null; // quem está ouvindo agora: { receber, acabou }
  function pedir(comecar, signal, aoAbrir) {
    if (quem) return Promise.reject(new Error('o microfone já está ouvindo.'));
    return new Promise((resolve, reject) => {
      let zerado = true; // um microfone de verdade nunca manda só zeros
      const jaAberto = Boolean(som);
      let pular = jaAberto ? Math.round(0.25 * taxa) * 2 : 0; // o finzinho do que a própria IA falou
      const acabar = (f, v) => { quem = null; clearTimeout(relogio); if (signal) signal.removeEventListener('abort', parar); f(v); };
      const parar = () => { acabar(resolve, tarefa.parado()); };
      const tarefa = comecar({ fim: (v) => acabar(resolve, v), silencio: () => (zerado ? acabar(reject, erroDoMicrofone(c, 'mudo')) : acabar(resolve, { silencio: true })), zerado: () => zerado });
      let relogio = setTimeout(() => { fechar(); acabar(reject, erroDoMicrofone(c, 'demorou')); }, abrirMs);
      quem = {
        receber(p) {
          if (pular > 0) { const n = Math.min(pular, p.length); pular -= n; p = p.subarray(n); if (!p.length) return; }
          if (relogio) { clearTimeout(relogio); relogio = null; if (aoAbrir) aoAbrir(); } // só agora o que a pessoa disser é ouvido
          if (zerado) zerado = !p.some((x) => x !== 0);
          tarefa.receber(p);
        },
        acabou(e) { acabar(e.codigo === 'parado' ? resolve : reject, e.codigo === 'parado' ? tarefa.parado() : e); },
      };
      if (signal) { if (signal.aborted) { parar(); return; } signal.addEventListener('abort', parar, { once: true }); }
      if (!som) som = abrir(c, { taxa, aoReceber: (p) => { if (quem) quem.receber(p); }, aoAcabar: (e) => { som = null; if (quem) quem.acabou(e); } });
    });
  }
  function fechar() { const s = som; som = null; if (s) s.parar(); }
  return {
    /** { som } (o que a pessoa falou), { silencio: true } (ninguém falou) ou { parado: true }. Lança quando o microfone não abre. */
    ouvirFala({ signal, aoAbrir, aoComecar, ...detector } = {}) {
      return pedir((eu) => {
        const ouvido = F.criarOuvido(detector);
        return {
          receber(p) {
            const r = ouvido.empurrar(p);
            if ((r === 'comecou' || r === 'acabou') && aoComecar) { const f = aoComecar; aoComecar = null; f(); }
            if (r === 'acabou') eu.fim({ som: ouvido.som() }); else if (r === 'silencio') eu.silencio();
          },
          parado: () => ({ parado: true }),
        };
      }, signal, aoAbrir);
    },
    /** { som, segundos } com tudo o que o microfone pegou (menos, se a pessoa parar antes). */
    gravar(segundos, { signal } = {}) {
      return pedir((eu) => {
        const falta = Math.round(segundos * taxa) * 2;
        const partes = [];
        let n = 0;
        const pronto = (parado) => { const b = Buffer.concat(partes); return { som: b.subarray(0, falta), segundos: Math.min(b.length, falta) / 2 / taxa, zerado: eu.zerado(), ...(parado ? { parado } : {}) }; };
        return { receber(p) { partes.push(Buffer.from(p)); n += p.length; if (n >= falta) eu.fim(pronto(false)); }, parado: () => pronto(true) };
      }, signal);
    },
    fechar,
    get aberto() { return Boolean(som); },
  };
}

module.exports = {
  MAX_FALAR, SEM_PORTUGUES, lerVelocidade, vozes, escolherVoz, podeFalar, falar, fecharVoz, criarFalante,
  podeOuvir, erroDoMicrofone, abrirSom, criarMicrofone, inicioDoSom, jeitos,
  scripts: { VOZES_DO_WINDOWS, falarNoWindows, gravarNoWindows: (t) => lerPs(gravarNoWindows(t)), gravarNoMac: (t) => gravarNoMac(t, 'x').args[3] },
};
