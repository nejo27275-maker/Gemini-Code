// src/antivirus/heuristica.js (v0.60.0) — os SINAIS de cada arquivo, sem rodar nada: o disfarce (nome que engana,
// extensão dupla, foto que é programa), o app Android (os poderes que os golpes de banco e os apps espiões pedem), o
// script (apaga tudo, abre o celular para fora, minera, manda SMS/contatos para a internet, baixa e roda escondido), o
// documento com macro, o PDF que roda coisas, a página de login salva, o ZIP armado e o programa compactado.
// Sinal não é sentença: um app honesto também pode pedir permissão. Os níveis dizem o quanto vale olhar.
'use strict';

const path = require('path');

const MIB = 1024 * 1024;
const MAX_TEXTO = 4 * MIB; // quanto de um script/HTML é lido
const MAX_BINARIO = 32 * MIB; // quanto de um programa/PDF/documento é procurado

const EXECUTAVEIS = /\.(exe|scr|bat|cmd|com|pif|apk|xapk|apks|js|jse|vbs|vbe|wsf|jar|msi|lnk|hta|ps1|sh|elf|bin|dll|cpl)$/i;
const PARECE_INOFENSIVO = /\.(pdf|docx?|xlsx?|pptx?|odt|txt|rtf|jpe?g|png|gif|webp|heic|bmp|mp4|mov|mkv|avi|mp3|m4a|wav|ogg|opus|zip|rar)$/i;
const MARCAS = /(ita[uú]|nubank|bradesco|santander|caixa|banco ?do ?brasil|\bbb\b|inter|picpay|mercado ?pago|whats ?app|instagram|facebook|tik ?tok|correios|gov\.?br|receita|detran|serasa|pix)/i;
const BIDI = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/;

const sinal = (nivel, texto) => ({ nivel, texto });

/** Disfarce: o nome engana (bidi, extensão dupla) ou o conteúdo não é o que o nome diz. */
function disfarce(nome, tipo) {
  const out = [];
  if (BIDI.test(nome)) out.push(sinal('perigo', 'o nome tem caracteres que invertem a direção do texto: a extensão que aparece na tela não é a verdadeira (truque clássico de vírus).'));
  const partes = nome.toLowerCase().split('.');
  if (partes.length >= 3) {
    const ultima = `.${partes[partes.length - 1]}`;
    const penultima = `.${partes[partes.length - 2]}`;
    if (EXECUTAVEIS.test(ultima) && PARECE_INOFENSIVO.test(penultima)) out.push(sinal('perigo', `extensão dupla: parece "${penultima}", mas é "${ultima}" (um programa disfarçado).`));
  }
  const programa = ['pe', 'mz', 'elf', 'macho', 'dex', 'apk'].includes(tipo) || tipo === 'script';
  if (programa && PARECE_INOFENSIVO.test(nome) && !/\.(zip|rar)$/i.test(nome)) {
    out.push(sinal('perigo', `o nome diz "${path.extname(nome)}", mas por dentro é ${tipo === 'apk' ? 'um app Android' : tipo === 'script' ? 'um script' : 'um programa'} (disfarçado).`));
  }
  return out;
}

// ---------------------------------------------------------------------------
// App Android (APK)
// ---------------------------------------------------------------------------
function avaliarApk(apk, nome) {
  const out = [];
  const m = apk.manifesto;
  const curtas = new Set(((m && m.permissoes) || []).map((p) => String(p).split('.').pop()));
  const comps = (m && m.componentes) || [];
  const tem = (re) => comps.some((c) => re.test(c.permissao || ''));
  const acess = tem(/BIND_ACCESSIBILITY_SERVICE/);
  const admin = tem(/BIND_DEVICE_ADMIN/);
  const notif = tem(/BIND_NOTIFICATION_LISTENER_SERVICE/);
  const sms = curtas.has('RECEIVE_SMS') || curtas.has('READ_SMS');
  const sobrepor = curtas.has('SYSTEM_ALERT_WINDOW');
  const instalar = curtas.has('REQUEST_INSTALL_PACKAGES');
  const fortes = [sms && 'lê SMS (códigos)', sobrepor && 'desenha por cima de outros apps (tela falsa ou preta)', admin && 'vira administrador (bloqueia e dificulta tirar)', notif && 'lê as notificações (códigos)'].filter(Boolean);
  if (acess && fortes.length) out.push(sinal('perigo', `controla a tela (acessibilidade) e ainda ${fortes.join(', ')}: é a combinação dos golpes de banco e dos apps espiões.`));
  else if (admin && (sms || sobrepor)) out.push(sinal('perigo', `pede para ser administrador e ${sms ? 'lê SMS' : 'desenha por cima de outros apps'}: combinação de app que sequestra o celular.`));
  else {
    if (acess) out.push(sinal('atencao', 'declara um serviço de acessibilidade: pode ver e tocar na tela de outros apps.'));
    if (admin) out.push(sinal('atencao', 'pede para ser administrador do aparelho.'));
    if (notif) out.push(sinal('atencao', 'lê as notificações (códigos que chegam por notificação).'));
    if (sms) out.push(sinal('atencao', 'lê SMS.'));
    if (sobrepor && instalar) out.push(sinal('atencao', 'desenha por cima de outros apps e instala outros apps.'));
  }
  const cert = apk.assinatura && apk.assinatura.certificado;
  if (cert && cert.depuracao) out.push(sinal('atencao', 'assinado com a chave de depuração do Android: não é versão oficial de loja.'));
  if (m && !(apk.assinatura && apk.assinatura.esquemas && apk.assinatura.esquemas.length)) out.push(sinal('atencao', 'sem assinatura: arquivo modificado ou incompleto.'));
  if (apk.dex && apk.dex.usos && apk.dex.usos.some((u) => /não está no APK/.test(u.oQue))) out.push(sinal('atencao', 'carrega código de fora do APK na hora (o que foi olhado pode não ser tudo).'));
  if (MARCAS.test(nome)) out.push(sinal('atencao', 'APK fora da loja com nome de banco, app famoso ou serviço público: golpes chegam assim. Instale só pela loja oficial.'));
  if (!out.length) out.push(sinal('info', `app Android${m && m.pacote ? ` (${m.pacote})` : ''}: nenhum poder perigoso na lista. Instale só se veio de quem você confia.`));
  return out;
}

// ---------------------------------------------------------------------------
// Scripts e textos com código
// ---------------------------------------------------------------------------
// [nível, o que é, padrão]. Os padrões olham o texto do script; nada é executado. Algumas palavras vão com uma letra
// entre colchetes ("keylog[g]er"): escritas por extenso, este próprio arquivo seria acusado quando a pessoa varre a pasta.
const PADROES_SCRIPT = [
  ['perigo', 'abre o aparelho para outra pessoa comandar de longe (shell reverso)', /bash\s+-i\s*>&\s*\/dev\/tcp\/|\/dev\/tcp\/[\w.-]+\/\d+|\bnc(at)?\b[^\n]{0,60}\s-(e|c)\s+\/?\S*\b(ba|z)?sh\b|socket\.socket\([^)]*\)[\s\S]{0,400}(pty\.spawn|os\.dup2)|System\.Net\.Sockets\.TCPClient[\s\S]{0,600}(iex|Invoke-Expression)/i],
  ['perigo', 'apaga tudo (a raiz, a pasta pessoal ou o armazenamento do celular)', /\brm\s+(-[a-z]*\s+)*-[a-z]*r[a-z]*\s+(-[a-z]*\s+)*(--no-preserve-root\s+)?["']?(\/|~|\$HOME|\/sdcard|\/storage(\/emulated\/0)?)["']?(\/\*)?(\s|;|&|$)/i],
  ['perigo', 'formata ou sobrescreve o disco', /\bmkfs(\.\w+)?\s+\/dev\/|\bdd\s+if=\/dev\/(zero|u?random)\s+of=\/dev\/(sd|mmc|nvme|block)/i],
  ['perigo', 'bomba de processos (trava o aparelho)', /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/],
  ['perigo', 'decodifica um código escondido e roda na hora', /base64\s+(-d|--decode)[^\n]{0,120}\|\s*(sudo\s+)?(ba|z)?sh\b|\becho\s+[A-Za-z0-9+/=]{80,}\s*\|\s*base64\s+(-d|--decode)\s*\|\s*(ba|z)?sh/i],
  ['perigo', 'lê SMS, contatos, ligações ou a localização do celular e manda para a internet', /termux-(sms-list|contact-list|call-log|location|camera-photo|clipboard-get)[\s\S]{0,800}\b(curl|wget|nc|http)/i],
  ['perigo', 'pega senhas e chaves guardadas (navegador, SSH, nuvem, carteiras de cripto) e manda para fora', /(\.ssh\/id_(rsa|ed25519)|\.aws\/credentials|Login[ ]Data|wallet\.dat|\.git-credential[s])[\s\S]{0,800}\b(curl|wget|nc|requests\.post|Invoke-WebRequest|http)/i],
  ['perigo', 'cifra arquivos e pede resgate (sequestro de dados)', /(openssl\s+enc|gpg\s+(-c|--symmetric))[\s\S]{0,800}(bitcoin|monero|btc|xmr|resgate|ransom|descriptografar|decrypt)/i],
  ['atencao', 'minerador de criptomoeda (usa o aparelho para minerar para alguém)', /stratum\+(tcp|ssl|tls):\/\/|\bxmrig\b|--donate[-]level|\bminerd\b|cryptonigh[t]/i],
  ['atencao', 'baixa outro script da internet e roda na hora', /\b(curl|wget)\b[^\n|;]{0,200}\|\s*(sudo\s+)?(ba|z)?sh\b|(\bi[w]r\b|Invoke-WebReques[t]|DownloadStrin[g]|Net\.WebClient)[\s\S]{0,300}\b(iex|Invoke-Expression)\b/i],
  ['atencao', 'roda código escondido (base64, eval)', /\b(eval|exec)\s*\(\s*(atob|base64\.b64decode|unescape|Buffer\.from|decodeURIComponent)\s*\(|powershell[^\n]{0,80}\s-e(nc|ncodedcommand)?\s+[A-Za-z0-9+/=]{40,}|FromBase64Strin[g][\s\S]{0,200}(iex|Invoke-Expression)/i],
  ['atencao', 'se instala para rodar sempre (início do sistema, crontab, .bashrc)', /\bcrontab\s+-[^l]|>>\s*~?\/?(\$HOME\/)?\.(bashrc|profile|zshrc|bash_profile)|\bsystemctl\s+enable\b|CurrentVersion\\Run\b|schtasks\s+\/create/i],
  ['atencao', 'lê o teclado (pode capturar o que você digita)', /GetAsyncKeySt[a]te|SetWindowsHook[E]x|pynput\.keyboard|keylog[g]er/i],
];
const SCRIPTS = /\.(sh|bash|zsh|py|pyw|js|mjs|cjs|ps1|psm1|bat|cmd|vbs|vbe|wsf|php|pl|rb|lua)$/i;

function avaliarTexto(texto, { ehHtml = false, ehSvg = false } = {}) {
  const out = [];
  const vistos = new Set();
  for (const [nivel, oQue, re] of PADROES_SCRIPT) {
    if (vistos.has(oQue)) continue;
    if (re.test(texto)) { vistos.add(oQue); out.push(sinal(nivel, oQue)); }
  }
  if (ehHtml || ehSvg) {
    if (ehSvg && /<script\b/i.test(texto)) out.push(sinal('atencao', 'uma imagem SVG com script dentro (golpes mandam páginas assim como "imagem").'));
    if (/<input[^>]*type\s*=\s*["']?password/i.test(texto) && /<form[^>]*action\s*=\s*["']?https?:\/\//i.test(texto)) out.push(sinal('atencao', 'uma página de login salva como arquivo, que manda a senha para um site: golpes de "confirme seus dados" chegam assim.'));
    if (/document\.write\s*\(\s*(unescape|atob|decodeURIComponent)\s*\(/i.test(texto) || /data:text\/html;base64,/i.test(texto)) out.push(sinal('atencao', 'a página monta o conteúdo escondido (código codificado): comum em páginas de golpe.'));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Documentos, PDF, ZIP e programas
// ---------------------------------------------------------------------------
function avaliarOle(bytes) {
  const s = bytes.toString('latin1');
  if (!s.includes('_VBA_PROJECT') && !s.includes('VBA\u0000') && !/\bAttribute VB_/i.test(s)) return [];
  const roda = /(AutoOpen|Document_Open|Workbook_Open|Auto_Open)/i.test(s);
  const perigosa = /(WScript\.Shell|Shell\s*\(|URLDownloadToFile|CreateObject\s*\(\s*"?(MSXML2|WinHttp)|powershell)/i.test(s);
  if (perigosa && roda) return [sinal('perigo', 'documento com macro que roda sozinha ao abrir e chama programas ou a internet (o jeito clássico de vírus em documento).')];
  return [sinal('atencao', `documento com macro${roda ? ' que roda ao abrir' : ''}: não ative "habilitar conteúdo" se não esperava por isso.`)];
}

function avaliarPdf(bytes) {
  const s = bytes.toString('latin1');
  const out = [];
  if (/\/Launch\b/.test(s)) out.push(sinal('atencao', 'PDF que pede para abrir um programa (/Launch).'));
  if (/\/(JavaScript|JS)\b/.test(s) && /\/(OpenAction|AA)\b/.test(s)) out.push(sinal('atencao', 'PDF com JavaScript que roda ao abrir.'));
  else if (/\/(JavaScript|JS)\b/.test(s)) out.push(sinal('info', 'PDF com JavaScript (formulários usam; a maioria dos leitores do celular não roda).'));
  if (/\/EmbeddedFile\b/.test(s)) out.push(sinal('info', 'PDF com um arquivo anexado dentro.'));
  return out;
}

function avaliarZip(zip, nome) {
  const out = (zip.sinais || []).map((t) => sinal('atencao', t));
  const nomes = zip.entradas.filter((e) => !e.pasta).map((e) => e.nome);
  const programas = nomes.filter((n) => EXECUTAVEIS.test(n) && !/\.(js|sh)$/i.test(n));
  if (programas.length) out.push(sinal('atencao', `tem programa(s) dentro: ${programas.slice(0, 5).map((n) => path.basename(n)).join(', ')}${programas.length > 5 ? '…' : ''}.`));
  if (nomes.some((n) => /\/vbaProject\.bin$/i.test(n))) out.push(sinal('atencao', 'documento do Office com macro (vbaProject.bin).'));
  if (/\.(docx|xlsx|pptx)$/i.test(nome) && nomes.some((n) => /\/vbaProject\.bin$/i.test(n))) out.push(sinal('atencao', 'o nome diz que é documento sem macro (.docx/.xlsx), mas ele tem macro.'));
  return out;
}

// os textos procurados dentro de programas, montados na hora (escritos por extenso, este arquivo seria acusado)
const junta = (...p) => p.join('');
const INDICADORES_BINARIO = [
  ['atencao', 'minerador de criptomoeda', [junta('stratum+', 'tcp://'), junta('stratum+', 'ssl://'), junta('xm', 'rig'), junta('crypto', 'night')]],
  ['atencao', 'traz um shell reverso (abre o aparelho para comando de longe)', [junta('/dev/', 'tcp/'), junta('bash -i ', '>&')]],
];
function avaliarBinario(bytes) {
  const out = [];
  for (const [nivel, oQue, agulhas] of INDICADORES_BINARIO) {
    if (agulhas.some((a) => bytes.indexOf(a, 0, 'latin1') >= 0)) out.push(sinal(nivel, oQue));
  }
  if (bytes.indexOf('UPX!', 0, 'latin1') >= 0) out.push(sinal('atencao', 'compactado com UPX (esconde o que o programa faz; vírus usam muito, programas honestos às vezes).'));
  return out;
}

function avaliarPe(pe) {
  const out = [];
  const tem = (re) => (pe.sinais || []).some((s) => re.test(s.oQue));
  if (tem(/injeção/) && tem(/teclado/)) out.push(sinal('atencao', 'mexe em outros programas e lê o teclado ou a tela: combinação de programa espião.'));
  if ((pe.compactador || []).length) out.push(sinal('atencao', `compactado ou cifrado: ${pe.compactador[0]}.`));
  return out;
}

module.exports = {
  disfarce, avaliarApk, avaliarTexto, avaliarOle, avaliarPdf, avaliarZip, avaliarBinario, avaliarPe,
  PADROES_SCRIPT, SCRIPTS, EXECUTAVEIS, MARCAS, MAX_TEXTO, MAX_BINARIO,
};
