// src/reversa/android.js (v0.57.0) — o que há num app Android (APK), sem instalar nem executar: o manifesto (o XML
// binário: pacote, versão, permissões, o que fica aberto para outros apps), o código (DEX: classes, bibliotecas
// embutidas, o que ele chama do sistema, endereços), as bibliotecas nativas, com que foi feito e quem assinou.
// Tudo que sai daqui é uma LEITURA do arquivo: os "sinais" dizem o que o app pode fazer, não que ele faz mal.
'use strict';

const crypto = require('crypto');
const { lerZip, extrair, blocoDeAssinatura } = require('./zip');
const { limparTexto } = require('./arquivo');

const MAX_PEDACOS = 100000;
const MAX_TEXTOS_POOL = 200000;
const MAX_ELEMENTOS = 20000;
const MAX_ATRIBUTOS = 256;
const MAX_MANIFESTO = 8 * 1024 * 1024;
const MAX_DEX = 64 * 1024 * 1024;
const MAX_ARQUIVOS_DEX = 12;
const MAX_CLASSES = 400000;

const limpar = (s, max = 300) => limparTexto(s, max);

// ---------------------------------------------------------------------------
// O XML binário (AndroidManifest.xml dentro do APK)
// ---------------------------------------------------------------------------
// os atributos do Android pelo número (android.R.attr): um manifesto pode vir com os nomes apagados, só com os números
const ATRIBUTOS = {
  0x01010000: 'theme', 0x01010001: 'label', 0x01010002: 'icon', 0x01010003: 'name', 0x01010006: 'permission',
  0x01010007: 'readPermission', 0x01010008: 'writePermission', 0x01010009: 'protectionLevel', 0x0101000b: 'sharedUserId',
  0x0101000c: 'hasCode', 0x0101000d: 'persistent', 0x0101000e: 'enabled', 0x0101000f: 'debuggable', 0x01010010: 'exported',
  0x01010011: 'process', 0x01010012: 'taskAffinity', 0x01010018: 'authorities', 0x0101001b: 'grantUriPermissions',
  0x0101001c: 'priority', 0x0101001d: 'launchMode', 0x01010021: 'targetPackage', 0x01010024: 'value', 0x01010025: 'resource',
  0x01010026: 'mimeType', 0x01010027: 'scheme', 0x01010028: 'host', 0x01010029: 'port', 0x0101002a: 'path',
  0x0101002b: 'pathPrefix', 0x0101002c: 'pathPattern', 0x0101020c: 'minSdkVersion', 0x0101021b: 'versionCode',
  0x0101021c: 'versionName', 0x01010270: 'targetSdkVersion', 0x01010271: 'maxSdkVersion', 0x01010272: 'testOnly',
  0x01010280: 'allowBackup', 0x0101028e: 'required', 0x010102b7: 'installLocation', 0x0101035a: 'largeHeap',
  0x010104ea: 'extractNativeLibs', 0x010104ec: 'usesCleartextTraffic', 0x01010527: 'networkSecurityConfig',
  0x01010572: 'compileSdkVersion', 0x01010573: 'compileSdkVersionCodename',
};

function lerPool(buf, pos, tam, cabTam) {
  const fim = pos + tam;
  const u32 = (p) => (p + 4 <= fim ? buf.readUInt32LE(p) : 0);
  const n = Math.min(u32(pos + 8), MAX_TEXTOS_POOL);
  const utf8 = Boolean(u32(pos + 16) & 0x100);
  const inicio = pos + u32(pos + 20);
  const textos = new Array(n).fill('');
  for (let i = 0; i < n; i++) {
    const o = pos + cabTam + i * 4;
    if (o + 4 > fim) break;
    let p = inicio + buf.readUInt32LE(o);
    if (p + 2 > fim) continue;
    if (utf8) {
      // dois comprimentos, cada um em 1 ou 2 bytes: em caracteres (pulado) e em bytes
      if (buf[p++] & 0x80) p++;
      if (p >= fim) continue;
      let b = buf[p++];
      if (b & 0x80) { if (p >= fim) continue; b = ((b & 0x7f) << 8) | buf[p++]; }
      textos[i] = buf.toString('utf8', p, Math.min(p + b, fim));
    } else {
      let c = buf.readUInt16LE(p);
      p += 2;
      if (c & 0x8000) { if (p + 2 > fim) continue; c = ((c & 0x7fff) << 16) | buf.readUInt16LE(p); p += 2; }
      textos[i] = buf.toString('utf16le', p, Math.min(p + c * 2, fim));
    }
  }
  return textos;
}

/**
 * Lê o XML binário do Android. @returns {{elementos: Array<{nome: string, nivel: number, pai: number, atributos: object}>, notas: string[]}}
 * Cada valor de atributo vira texto, número ou verdadeiro/falso; uma referência a recurso vira "@0x7f...".
 */
function lerAxml(buf) {
  if (buf.length < 8 || buf.readUInt16LE(0) !== 0x0003) throw new Error('não é um XML binário do Android (o AndroidManifest de dentro de um APK).');
  const total = Math.min(buf.length, buf.readUInt32LE(4));
  const notas = [];
  let textos = [];
  const mapa = [];
  const elementos = [];
  const pilha = [];
  const texto = (i) => (i < textos.length ? textos[i] : '');
  let pos = buf.readUInt16LE(2);
  for (let conta = 0; pos + 8 <= total && conta < MAX_PEDACOS; conta++) {
    const tipo = buf.readUInt16LE(pos);
    const cabTam = buf.readUInt16LE(pos + 2);
    const tam = buf.readUInt32LE(pos + 4);
    if (tam < 8 || cabTam < 8 || cabTam > tam || pos + tam > total) { notas.push('o XML binário está cortado ou malformado: li até onde deu.'); break; }
    if (tipo === 0x0001 && cabTam >= 28) textos = lerPool(buf, pos, tam, cabTam);
    else if (tipo === 0x0180) { for (let p = pos + cabTam; p + 4 <= pos + tam && mapa.length < 8192; p += 4) mapa.push(buf.readUInt32LE(p)); }
    else if (tipo === 0x0102) {
      const b = pos + cabTam;
      if (b + 20 > pos + tam) break;
      if (elementos.length >= MAX_ELEMENTOS) { notas.push(`mais de ${MAX_ELEMENTOS} elementos: li os primeiros.`); break; }
      const inicioAttr = buf.readUInt16LE(b + 8);
      const tamAttr = buf.readUInt16LE(b + 10);
      const numAttr = Math.min(buf.readUInt16LE(b + 12), MAX_ATRIBUTOS);
      const atributos = {};
      for (let i = 0; i < numAttr && tamAttr >= 20; i++) {
        const a = b + inicioAttr + i * tamAttr;
        if (a + 20 > pos + tam) break;
        const idNome = buf.readUInt32LE(a + 4);
        // o número do atributo (quando há) vale mais que o nome escrito: é o que o Android usa
        const nome = (idNome < mapa.length && ATRIBUTOS[mapa[idNome]]) || texto(idNome) || (idNome < mapa.length ? `attr_0x${mapa[idNome].toString(16)}` : `attr_${idNome}`);
        const bruto = buf.readUInt32LE(a + 8);
        const tipoDado = buf[a + 15];
        const dado = buf.readUInt32LE(a + 16);
        let valor;
        if (tipoDado === 0x03) valor = limpar(texto(dado));
        else if (tipoDado === 0x12) valor = dado !== 0;
        else if (tipoDado === 0x10) valor = dado | 0;
        else if (tipoDado === 0x11) valor = `0x${dado.toString(16)}`;
        else if (tipoDado === 0x01 || tipoDado === 0x02) valor = `@0x${dado.toString(16)}`;
        else valor = bruto !== 0xffffffff ? limpar(texto(bruto)) : `(tipo ${tipoDado}) 0x${dado.toString(16)}`;
        atributos[limpar(nome, 80)] = valor;
      }
      elementos.push({ nome: limpar(texto(buf.readUInt32LE(b + 4)), 80), nivel: pilha.length, pai: pilha.length ? pilha[pilha.length - 1] : -1, atributos });
      if (pilha.length < 64) pilha.push(elementos.length - 1);
    } else if (tipo === 0x0103) pilha.pop();
    pos += tam;
  }
  return { elementos, notas };
}

// o que cada permissão sensível deixa o app fazer, em palavras
const PERMISSOES_SENSIVEIS = {
  READ_SMS: 'ler os seus SMS', RECEIVE_SMS: 'receber os SMS que chegam (inclusive códigos de banco)', SEND_SMS: 'enviar SMS (pode gerar custo)',
  READ_CONTACTS: 'ler a sua agenda', WRITE_CONTACTS: 'mudar a sua agenda', READ_CALL_LOG: 'ler o histórico de ligações',
  CALL_PHONE: 'fazer ligações', READ_PHONE_STATE: 'ler o número e o estado do telefone', READ_PHONE_NUMBERS: 'ler o seu número',
  ANSWER_PHONE_CALLS: 'atender ligações', PROCESS_OUTGOING_CALLS: 'ver e redirecionar as ligações que você faz',
  RECORD_AUDIO: 'gravar pelo microfone', CAMERA: 'usar a câmera',
  ACCESS_FINE_LOCATION: 'saber a sua localização exata', ACCESS_COARSE_LOCATION: 'saber a sua localização aproximada',
  ACCESS_BACKGROUND_LOCATION: 'saber a sua localização mesmo fechado',
  READ_EXTERNAL_STORAGE: 'ler os arquivos do aparelho', WRITE_EXTERNAL_STORAGE: 'gravar nos arquivos do aparelho',
  MANAGE_EXTERNAL_STORAGE: 'mexer em TODOS os arquivos do aparelho', READ_MEDIA_IMAGES: 'ler as suas fotos', READ_MEDIA_VIDEO: 'ler os seus vídeos',
  SYSTEM_ALERT_WINDOW: 'desenhar por cima de outros apps (pode cobrir telas e enganar toques)',
  REQUEST_INSTALL_PACKAGES: 'pedir para instalar outros apps', QUERY_ALL_PACKAGES: 'ver todos os apps instalados',
  BIND_ACCESSIBILITY_SERVICE: 'serviço de acessibilidade: ver e tocar na tela de outros apps',
  BIND_DEVICE_ADMIN: 'administrar o aparelho (bloquear, apagar)', BIND_NOTIFICATION_LISTENER_SERVICE: 'ler todas as notificações',
  PACKAGE_USAGE_STATS: 'ver quais apps você usa', WRITE_SETTINGS: 'mudar configurações do sistema',
  RECEIVE_BOOT_COMPLETED: 'iniciar sozinho quando o aparelho liga', GET_ACCOUNTS: 'ver as contas do aparelho',
  BODY_SENSORS: 'ler sensores do corpo', READ_CALENDAR: 'ler a sua agenda de compromissos', USE_BIOMETRIC: 'pedir a sua digital',
  FOREGROUND_SERVICE: 'continuar rodando em segundo plano', REQUEST_IGNORE_BATTERY_OPTIMIZATIONS: 'pedir para não ser fechado pela economia de bateria',
  DISABLE_KEYGUARD: 'desligar o bloqueio de tela', BLUETOOTH_CONNECT: 'conectar a aparelhos Bluetooth', NFC: 'usar o NFC',
};
const TIPOS_DE_COMPONENTE = { activity: 'tela', 'activity-alias': 'tela (atalho)', service: 'serviço', receiver: 'receptor', provider: 'provedor de dados' };
// v0.92.0: os nomes vêm do arquivo: só as chaves da própria tabela (um elemento <constructor> virava um componente, e uma
// permissão "x.toString" uma permissão sensível, com o código da função herdada no resumo)
const daTabela = (tabela, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(tabela, k);

/** O resumo do manifesto a partir dos elementos do XML binário. Puro. */
function resumirManifesto({ elementos }) {
  const raiz = elementos.find((e) => e.nome === 'manifest');
  if (!raiz) throw new Error('o XML não tem o elemento <manifest>: não é um AndroidManifest.');
  // os filhos de cada elemento, numa passada só (um manifesto armado pode ter milhares de elementos)
  const filhos = elementos.map(() => []);
  elementos.forEach((e, k) => { if (e.pai >= 0 && e.pai < filhos.length) filhos[e.pai].push({ e, k }); });
  const filhosDe = (i) => filhos[i] || [];
  const iRaiz = elementos.indexOf(raiz);
  const a = raiz.atributos;
  const sdk = (elementos.find((e) => e.nome === 'uses-sdk') || { atributos: {} }).atributos;
  const iApp = elementos.findIndex((e) => e.nome === 'application' && e.pai === iRaiz);
  const app = iApp >= 0 ? elementos[iApp] : null;
  const alvo = Number(sdk.targetSdkVersion) || 0;
  const r = {
    pacote: String(a.package || ''), versao: String(a.versionName ?? ''), codigoDaVersao: a.versionCode ?? '',
    minSdk: sdk.minSdkVersion ?? '', targetSdk: sdk.targetSdkVersion ?? '', compileSdk: a.compileSdkVersion ?? '',
    permissoes: [...new Set(elementos.filter((e) => /^uses-permission/.test(e.nome) && e.atributos.name).map((e) => String(e.atributos.name)))],
    permissoesCriadas: elementos.filter((e) => e.nome === 'permission' && e.atributos.name).map((e) => String(e.atributos.name)),
    app: app ? {
      classe: String(app.atributos.name || ''), rotulo: String(app.atributos.label ?? ''), depuravel: app.atributos.debuggable === true,
      // sem dizer nada, o backup é permitido
      backup: app.atributos.allowBackup !== false, textoClaro: app.atributos.usesCleartextTraffic === true,
      configDeRede: Boolean(app.atributos.networkSecurityConfig), testOnly: app.atributos.testOnly === true,
    } : null,
    componentes: [], principal: '',
  };
  r.sensiveis = r.permissoes.map((p) => [p, daTabela(PERMISSOES_SENSIVEIS, p.split('.').pop()) ? PERMISSOES_SENSIVEIS[p.split('.').pop()] : '']).filter((x) => x[1]).map(([nome, oQue]) => ({ nome, oQue }));
  if (!app) return r;
  for (const { e, k } of filhosDe(iApp)) {
    if (!daTabela(TIPOS_DE_COMPONENTE, e.nome)) continue;
    const filtros = filhosDe(k).filter((o) => o.e.nome === 'intent-filter');
    const acoes = [];
    const categorias = [];
    const dados = [];
    for (const f of filtros) {
      for (const { e: x } of filhosDe(f.k)) {
        if (x.nome === 'action' && x.atributos.name) acoes.push(String(x.atributos.name));
        else if (x.nome === 'category' && x.atributos.name) categorias.push(String(x.atributos.name));
        else if (x.nome === 'data' && (x.atributos.scheme || x.atributos.host)) dados.push(`${x.atributos.scheme || '*'}://${x.atributos.host || '*'}${x.atributos.pathPrefix || x.atributos.path || ''}`);
      }
    }
    let nome = String(e.atributos.name || '');
    if (nome.startsWith('.')) nome = r.pacote + nome; else if (nome && !nome.includes('.')) nome = `${r.pacote}.${nome}`;
    // sem dizer nada: quem tem filtro fica aberto (até o Android 11); provedor ficava aberto até a API 16
    const explicito = typeof e.atributos.exported === 'boolean';
    const aberto = explicito ? e.atributos.exported : (e.nome === 'provider' ? (alvo > 0 && alvo < 17) : filtros.length > 0);
    const c = {
      tipo: TIPOS_DE_COMPONENTE[e.nome], nome, aberto, abertoPor: aberto ? (explicito ? 'exported' : 'filtro') : '',
      permissao: String(e.atributos.permission || e.atributos.readPermission || ''), acoes: [...new Set(acoes)], dados: [...new Set(dados)],
      autoridade: e.nome === 'provider' ? String(e.atributos.authorities || '') : '',
    };
    r.componentes.push(c);
    if (!r.principal && acoes.includes('android.intent.action.MAIN') && categorias.includes('android.intent.category.LAUNCHER')) r.principal = nome;
  }
  return r;
}

// ---------------------------------------------------------------------------
// O código (DEX)
// ---------------------------------------------------------------------------
// o que o código chama do sistema: [classe, métodos (ou null para "qualquer um"), o que significa]
const USOS = [
  ['Ljava/lang/Runtime;', ['exec'], 'executa comandos do sistema'],
  ['Ljava/lang/ProcessBuilder;', ['start'], 'executa comandos do sistema'],
  ['Ldalvik/system/DexClassLoader;', ['<init>'], 'carrega código que não está no APK (baixado ou escondido)'],
  ['Ldalvik/system/InMemoryDexClassLoader;', ['<init>'], 'carrega código que não está no APK (baixado ou escondido)'],
  ['Ldalvik/system/PathClassLoader;', ['<init>'], 'carrega código que não está no APK (baixado ou escondido)'],
  ['Landroid/telephony/SmsManager;', ['sendTextMessage', 'sendMultipartTextMessage', 'sendDataMessage'], 'envia SMS'],
  ['Landroid/telephony/TelephonyManager;', ['getDeviceId', 'getImei', 'getSubscriberId', 'getLine1Number', 'getSimSerialNumber'], 'lê identificadores do aparelho e do chip (IMEI, número)'],
  ['Landroid/location/LocationManager;', ['requestLocationUpdates', 'getLastKnownLocation'], 'lê a localização'],
  ['Lcom/google/android/gms/location/FusedLocationProviderClient;', null, 'lê a localização'],
  ['Landroid/media/MediaRecorder;', ['start'], 'grava áudio ou vídeo'],
  ['Landroid/media/AudioRecord;', ['startRecording'], 'grava áudio'],
  ['Landroid/hardware/Camera;', ['open'], 'usa a câmera'],
  ['Landroid/hardware/camera2/CameraManager;', ['openCamera'], 'usa a câmera'],
  ['Landroid/media/projection/MediaProjectionManager;', ['createScreenCaptureIntent'], 'captura a tela'],
  ['Landroid/accounts/AccountManager;', ['getAccounts', 'getAccountsByType'], 'lê as contas do aparelho'],
  ['Landroid/app/admin/DevicePolicyManager;', ['lockNow', 'wipeData', 'resetPassword'], 'administra o aparelho (bloquear, apagar)'],
  ['Landroid/accessibilityservice/AccessibilityService;', null, 'serviço de acessibilidade (vê e toca na tela de outros apps)'],
  ['Landroid/webkit/WebView;', ['addJavascriptInterface'], 'deixa páginas web chamarem funções do app'],
  ['Ljavax/crypto/Cipher;', ['getInstance'], 'cifra ou decifra dados'],
  ['Landroid/content/pm/PackageInstaller;', ['createSession'], 'instala outros apps'],
  ['Landroid/content/pm/PackageManager;', ['getInstalledPackages', 'getInstalledApplications'], 'lista os apps instalados'],
  ['Landroid/content/ClipboardManager;', ['getPrimaryClip'], 'lê a área de transferência'],
  ['Ljava/net/Socket;', ['<init>'], 'abre conexões de rede diretas'],
  ['Ljava/net/ServerSocket;', ['<init>'], 'fica esperando conexões de rede (servidor)'],
  ['Landroid/os/Debug;', ['isDebuggerConnected'], 'confere se está sendo depurado'],
];
const RE_URL = /^(?:https?|wss?|ftp):\/\/[^\s"'<>]{4,300}$/i;
const TEXTOS_DE_ROOT = /^(?:\/system\/(?:x?bin|sbin)\/su|\/sbin\/su|com\.topjohnwu\.magisk|eu\.chainfire\.supersu|com\.noshufou\.android\.su|\/system\/app\/Superuser\.apk)$/;
const TEXTOS_DE_EMULADOR = /^(?:ro\.kernel\.qemu|goldfish|generic_x86|ranchu|vbox86p?|Genymotion|sdk_gphone)/;

/** Lê um DEX inteiro (já na memória). @returns o resumo; `notas` conta o que estava estranho. */
function lerDex(buf) {
  if (buf.length < 0x70 || buf.toString('latin1', 0, 4) !== 'dex\n') throw new Error('não é um arquivo DEX (código de app Android).');
  const notas = [];
  if (buf.readUInt32LE(0x28) !== 0x12345678) notas.push('ordem de bytes fora do padrão: a leitura pode estar errada.');
  const u32 = (p) => (p >= 0 && p + 4 <= buf.length ? buf.readUInt32LE(p) : 0);
  const numTextos = u32(0x38);
  const posTextos = u32(0x3c);
  const numTipos = u32(0x40);
  const posTipos = u32(0x44);
  const numMetodos = u32(0x58);
  const posMetodos = u32(0x5c);
  const numClasses = u32(0x60);
  const posClasses = u32(0x64);
  /** O texto de índice i (ULEB128 com o tamanho em caracteres, depois os bytes até o zero). */
  const texto = (i) => {
    if (i < 0 || i >= numTextos) return '';
    let p = u32(posTextos + i * 4);
    if (p <= 0 || p >= buf.length) return '';
    for (let k = 0; k < 5 && p < buf.length; k++) { if (!(buf[p++] & 0x80)) break; }
    let fim = buf.indexOf(0, p);
    if (fim < 0) fim = buf.length;
    return buf.toString('utf8', p, Math.min(fim, p + 4096));
  };
  const tipo = (i) => (i >= 0 && i < numTipos ? texto(u32(posTipos + i * 4)) : '');

  // as classes definidas aqui e os "pacotes" (as bibliotecas embutidas aparecem pelo começo do nome)
  const pacotes = new Map();
  const classes = [];
  const quantas = Math.min(numClasses, MAX_CLASSES, Math.floor(Math.max(0, buf.length - posClasses) / 32));
  if (quantas < numClasses) notas.push(`o DEX diz ter ${numClasses} classes; li ${quantas}.`);
  for (let i = 0; i < quantas; i++) {
    const d = tipo(u32(posClasses + i * 32));
    if (!d.startsWith('L') || !d.endsWith(';')) continue;
    const nome = d.slice(1, -1).replace(/\//g, '.');
    if (classes.length < 5000) classes.push(limpar(nome, 200));
    const partes = nome.split('.');
    const pacote = partes.length > 1 ? partes.slice(0, Math.min(3, partes.length - 1)).join('.') : '(sem pacote)';
    pacotes.set(pacote, (pacotes.get(pacote) || 0) + 1);
  }

  // o que ele chama do sistema
  const interesse = new Map();
  for (let i = 0; i < Math.min(numTipos, 200000); i++) {
    const d = tipo(i);
    USOS.forEach((u, k) => { if (u[0] === d) { if (!interesse.has(i)) interesse.set(i, []); interesse.get(i).push(k); } });
  }
  const usos = new Map();
  if (interesse.size) {
    const quantos = Math.min(numMetodos, Math.floor(Math.max(0, buf.length - posMetodos) / 8));
    for (let i = 0; i < quantos; i++) {
      const p = posMetodos + i * 8;
      const ks = interesse.get(buf.readUInt16LE(p));
      if (!ks) continue;
      const nome = texto(buf.readUInt32LE(p + 4));
      for (const k of ks) {
        const [classe, metodos, oQue] = USOS[k];
        if (metodos && !metodos.includes(nome)) continue;
        if (!usos.has(oQue)) usos.set(oQue, new Set());
        usos.get(oQue).add(`${classe.slice(1, -1).split('/').pop()}.${limpar(nome, 60)}`);
      }
    }
  }

  // endereços e os textos de quem procura root ou emulador
  const enderecos = new Set();
  let procuraRoot = false;
  let procuraEmulador = false;
  for (let i = 0; i < Math.min(numTextos, 2000000); i++) {
    let p = u32(posTextos + i * 4);
    if (p <= 0 || p + 6 >= buf.length) continue;
    for (let k = 0; k < 5 && p < buf.length; k++) { if (!(buf[p++] & 0x80)) break; }
    const c = buf[p];
    // só decodifica o que pode interessar: começa com h, w, f (endereços), "/" ou c, e (root), r, g, v, G, s (emulador)
    if (c !== 0x68 && c !== 0x77 && c !== 0x66 && c !== 0x2f && c !== 0x63 && c !== 0x65 && c !== 0x72 && c !== 0x67 && c !== 0x76 && c !== 0x47 && c !== 0x73) continue;
    let fim = buf.indexOf(0, p);
    if (fim < 0) fim = buf.length;
    if (fim - p < 6 || fim - p > 400) continue;
    const s = buf.toString('utf8', p, fim);
    if (RE_URL.test(s)) { if (enderecos.size < 2000) enderecos.add(limpar(s)); } else if (TEXTOS_DE_ROOT.test(s)) procuraRoot = true; else if (TEXTOS_DE_EMULADOR.test(s)) procuraEmulador = true;
  }
  if (procuraRoot) usos.set('procura por root no aparelho', new Set(['(pelos textos: su, Magisk, SuperSU)']));
  if (procuraEmulador) usos.set('confere se está num emulador', new Set(['(pelos textos: qemu, goldfish, Genymotion)']));

  return {
    versao: limpar(buf.toString('latin1', 4, 7), 3), classes: numClasses, metodos: numMetodos, textos: numTextos,
    nomes: classes, pacotes: [...pacotes.entries()].sort((x, y) => y[1] - x[1]),
    usos: [...usos.entries()].map(([oQue, onde]) => ({ oQue, onde: [...onde].slice(0, 8) })),
    enderecos: [...enderecos], notas,
  };
}

// ---------------------------------------------------------------------------
// O APK inteiro
// ---------------------------------------------------------------------------
const FEITO_COM = [
  ['Flutter', /^lib\/[^/]+\/libflutter\.so$|^assets\/flutter_assets\//],
  ['React Native', /^lib\/[^/]+\/libreactnativejni\.so$|^lib\/[^/]+\/libhermes\.so$|^assets\/index\.android\.bundle$/],
  ['Unity', /^lib\/[^/]+\/libunity\.so$|^assets\/bin\/Data\//],
  ['Unreal Engine', /^lib\/[^/]+\/libUE4\.so$|^lib\/[^/]+\/libUnreal\.so$/],
  ['Godot', /^lib\/[^/]+\/libgodot_android\.so$/],
  ['Xamarin / .NET', /^lib\/[^/]+\/libmonodroid\.so$|^assemblies\//],
  ['Cordova / Ionic / Capacitor', /^assets\/www\/cordova\.js$|^assets\/public\/cordova\.js$|^assets\/capacitor\.config\.json$/],
  ['Kotlin', /^kotlin\/|^META-INF\/.*\.kotlin_module$/],
];

/** Quem assinou: o resumo do certificado (SHA-256) e, quando o Node sabe ler, o nome de quem ele diz ser. */
function lerCertificado(der) {
  const r = { sha256: crypto.createHash('sha256').update(der).digest('hex'), nome: '', validade: '', depuracao: false };
  try {
    const x = new crypto.X509Certificate(der);
    r.nome = limpar(String(x.subject || '').replace(/\n/g, ', '), 200);
    r.validade = limpar(`${x.validFrom} até ${x.validTo}`, 80);
    r.depuracao = /CN=Android Debug/i.test(String(x.subject || ''));
  } catch { /* certificado que este Node não lê: fica só o resumo */ }
  return r;
}

/**
 * @param {import('./arquivo').Arquivo} arq
 * @returns {object} o resumo do APK (ou de um ZIP comum, quando não há manifesto: `manifesto` fica null)
 */
function lerApk(arq) {
  const zip = lerZip(arq);
  const notas = [...zip.notas];
  const achar = (nome) => zip.entradas.find((e) => e.nome === nome && !e.pasta);
  const nomes = zip.entradas.filter((e) => !e.pasta).map((e) => e.nome);

  let manifesto = null;
  const em = achar('AndroidManifest.xml');
  if (em) {
    try { manifesto = resumirManifesto(lerAxml(extrair(arq, em, { max: MAX_MANIFESTO }))); } catch (e) { notas.push(`não li o manifesto: ${e.message}`); }
  }

  // código: classes.dex, classes2.dex...
  const arquivosDex = zip.entradas.filter((e) => /^classes\d*\.dex$/.test(e.nome)).sort((x, y) => x.nome.localeCompare(y.nome, 'en', { numeric: true }));
  const dex = { arquivos: arquivosDex.length, classes: 0, metodos: 0, pacotes: [], usos: [], enderecos: [], lidos: 0 };
  const pacotes = new Map();
  const usos = new Map();
  const enderecos = new Set();
  for (const e of arquivosDex.slice(0, MAX_ARQUIVOS_DEX)) {
    try {
      const d = lerDex(extrair(arq, e, { max: MAX_DEX }));
      dex.lidos++;
      dex.classes += d.classes;
      dex.metodos += d.metodos;
      for (const [p, n] of d.pacotes) pacotes.set(p, (pacotes.get(p) || 0) + n);
      for (const u of d.usos) { if (!usos.has(u.oQue)) usos.set(u.oQue, new Set()); for (const o of u.onde) usos.get(u.oQue).add(o); }
      for (const u of d.enderecos) if (enderecos.size < 2000) enderecos.add(u);
      notas.push(...d.notas.map((n) => `${e.nome}: ${n}`));
    } catch (err) { notas.push(`não li ${e.nome}: ${err.message}`); }
  }
  if (arquivosDex.length > MAX_ARQUIVOS_DEX) notas.push(`${arquivosDex.length} arquivos de código: li os ${MAX_ARQUIVOS_DEX} primeiros.`);
  dex.pacotes = [...pacotes.entries()].sort((x, y) => y[1] - x[1]);
  dex.usos = [...usos.entries()].map(([oQue, onde]) => ({ oQue, onde: [...onde].slice(0, 8) }));
  dex.enderecos = [...enderecos];

  // bibliotecas nativas, por arquitetura
  const nativas = {};
  for (const n of nomes) { const m = /^lib\/([^/]+)\/([^/]+\.so)$/.exec(n); if (m) (nativas[m[1]] = nativas[m[1]] || []).push(m[2]); }

  // quem assinou
  const bloco = blocoDeAssinatura(arq, zip.posDiretorio);
  const v1 = nomes.some((n) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(n));
  const assinatura = {
    esquemas: [...(v1 ? ['v1 (JAR)'] : []), ...(bloco ? bloco.esquemas : [])],
    certificado: bloco && bloco.certificado ? lerCertificado(bloco.certificado) : null,
  };

  // os sinais: o que vale um olhar. Nada aqui prova que o app é ruim; app honesto também pede permissão e usa rede.
  const sinais = [...zip.sinais];
  if (manifesto) {
    const ap = manifesto.app;
    if (ap && ap.depuravel) sinais.push('o app está marcado como "depurável": versão de desenvolvimento, não de loja.');
    if (ap && ap.testOnly) sinais.push('o app está marcado como "só para teste".');
    if (ap && ap.textoClaro) sinais.push('o app permite tráfego sem criptografia (http).');
    const abertos = manifesto.componentes.filter((c) => c.aberto && !c.permissao && c.nome !== manifesto.principal);
    if (abertos.length) sinais.push(`${abertos.length} parte(s) do app ficam abertas para outros apps sem exigir permissão (veja a lista).`);
    if (manifesto.componentes.some((c) => /BIND_ACCESSIBILITY_SERVICE/.test(c.permissao))) sinais.push('declara um serviço de acessibilidade: pode ver e tocar na tela de outros apps (apps de banco falsos usam isso).');
    if (manifesto.componentes.some((c) => /BIND_DEVICE_ADMIN/.test(c.permissao))) sinais.push('pede para ser administrador do aparelho (pode bloquear a tela e dificultar a remoção).');
    if (manifesto.componentes.some((c) => /BIND_NOTIFICATION_LISTENER_SERVICE/.test(c.permissao))) sinais.push('declara um leitor de notificações: pode ler códigos que chegam por notificação.');
    const perigosas = new Set(manifesto.sensiveis.map((s) => s.nome.split('.').pop()));
    if (perigosas.has('RECEIVE_SMS') || perigosas.has('READ_SMS')) sinais.push('lê SMS: é assim que se roubam códigos de confirmação. Confira se o app tem motivo para isso.');
    if (perigosas.has('SYSTEM_ALERT_WINDOW')) sinais.push('pode desenhar por cima de outros apps.');
    if (perigosas.has('REQUEST_INSTALL_PACKAGES')) sinais.push('pode pedir para instalar outros apps.');
  }
  if (dex.usos.some((u) => /não está no APK/.test(u.oQue))) sinais.push('carrega código de fora do APK na hora: o que foi analisado aqui pode não ser tudo o que ele roda.');
  if (assinatura.certificado && assinatura.certificado.depuracao) sinais.push('assinado com a chave de DEPURAÇÃO do Android (qualquer pessoa tem essa chave): não é uma versão oficial de loja.');
  if (manifesto && !assinatura.esquemas.length) sinais.push('sem assinatura: o Android não instala assim (arquivo modificado ou incompleto).');
  if (manifesto && !arquivosDex.length) notas.push('não há classes.dex: o app não tem código Java/Kotlin (ou ele está em outro lugar).');

  return {
    arquivos: zip.total, tamanho: zip.tamanho, manifesto, dex, nativas, assinatura,
    feitoCom: FEITO_COM.filter(([, re]) => nomes.some((n) => re.test(n))).map(([nome]) => nome),
    sinais, notas, entradas: zip.entradas,
  };
}

module.exports = { lerAxml, resumirManifesto, lerDex, lerApk, lerCertificado, ATRIBUTOS, PERMISSOES_SENSIVEIS, USOS, FEITO_COM };
