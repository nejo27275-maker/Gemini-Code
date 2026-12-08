// src/protecao/apps.js (v0.58.0) — os apps que podem escurecer a tela, controlar o celular ou bloquear você de usar.
// Como os golpes fazem isso, e o que é procurado aqui:
//   - SOBREPOSIÇÃO ("aparecer sobre outros apps"): desenha por cima de tudo — a tela preta, a tela falsa de banco;
//   - ACESSIBILIDADE: vê e toca na tela por você — o controle remoto dos golpes, e o "não me deixa abrir as
//     Configurações para desinstalar";
//   - ADMINISTRADOR DO APARELHO: bloqueia a tela, troca a senha, apaga o celular e impede a desinstalação;
//   - LEITOR DE NOTIFICAÇÕES: lê os códigos de confirmação que chegam; TECLADO: lê tudo o que é digitado;
//   - SMS padrão, VPN sempre ativa, instalar outros apps, acesso a todos os arquivos, ícone escondido.
// O nível de cada app junta os poderes e a ORIGEM (loja ou arquivo instalado à mão). Nada aqui é antivírus: um
// gerenciador de senhas usa acessibilidade, um app de bate-papo usa sobreposição. Por isso: avisa, e só mexe com
// a pessoa confirmando, num app que ela escolheu.
//   neutralizar: tira os poderes e para o app NA HORA (desliga acessibilidade, nega sobreposição, tira o leitor de
//                notificações, troca o teclado, desliga a VPN, força a parada e desativa) — tudo reversível;
//   remover:     neutraliza e desinstala; se o app for administrador, abre a tela certa para tirar (o adb não pode).
// Só apps instalados pelo usuário (os de fábrica ficam de fora: mexer neles pode quebrar o celular), nunca o Termux.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { achado, NIVEIS, PACOTE_OK, COMPONENTE_OK, lerScript, lerListaDePacotes, lerComponentes, valorDeSetting } = require('./comum');

// os apps que rodam a própria proteção: nunca são neutralizados nem removidos por ela
const PROTEGIDOS = Object.freeze(['com.termux', 'com.termux.api', 'com.termux.boot', 'com.termux.widget', 'com.termux.styling', 'com.termux.x11']);

const LOJAS = Object.freeze({
  'com.android.vending': 'Google Play', 'com.google.android.feedback': 'Google Play', 'com.sec.android.app.samsungapps': 'Galaxy Store',
  'com.huawei.appmarket': 'AppGallery (Huawei)', 'com.xiaomi.market': 'GetApps (Xiaomi)', 'com.xiaomi.mipicks': 'GetApps (Xiaomi)',
  'com.amazon.venezia': 'Amazon Appstore', 'org.fdroid.fdroid': 'F-Droid', 'org.fdroid.basic': 'F-Droid', 'com.aurora.store': 'Aurora Store',
  'com.heytap.market': 'App Market (OPPO/realme)', 'com.oppo.market': 'App Market (OPPO)', 'com.vivo.appstore': 'V-Appstore (vivo)', 'com.bbk.appstore': 'V-Appstore (vivo)',
  'com.motorola.appdirectedsmsproxy': 'Moto', 'com.lenovo.leos.appstore': 'Lenovo App Center', 'com.transsion.phonemaster': 'Palm Store',
});
const INSTALADORES_DE_ARQUIVO = Object.freeze(['com.google.android.packageinstaller', 'com.android.packageinstaller', 'com.samsung.android.packageinstaller', 'com.miui.packageinstaller', 'com.oplus.appdetail']);
// apps de acesso remoto: legítimos, mas o golpe da "falsa central do banco" manda instalar um deles para controlar
// o celular da vítima. Só os nomes de pacote conhecidos com certeza.
const ACESSO_REMOTO = Object.freeze({
  'com.anydesk.anydeskandroid': 'AnyDesk', 'com.teamviewer.quicksupport.market': 'TeamViewer QuickSupport', 'com.teamviewer.host.market': 'TeamViewer Host',
  'com.carriez.flutter_hbb': 'RustDesk', 'com.sand.airdroid': 'AirDroid', 'com.sand.airdroidbiz': 'AirDroid Business',
});

const PODERES = Object.freeze({
  sobreposicao: 'aparece por cima de outros apps (pode cobrir a tela, até deixá-la preta)',
  acessibilidade: 'serviço de acessibilidade: vê e toca na tela por você',
  administrador: 'administrador do aparelho',
  notificacoes: 'lê todas as notificações (inclusive códigos de confirmação)',
  teclado: 'é o teclado em uso: vê tudo o que é digitado',
  sms: 'é o app de SMS padrão: lê e envia SMS',
  vpn: 'é a VPN sempre ativa: todo o tráfego passa por ele',
  instalar: 'pode instalar outros apps',
  arquivos: 'acesso a todos os arquivos',
  uso: 'vê quais apps você usa',
  inicio: 'é a tela inicial (launcher)',
  assistente: 'é o assistente: pode ler a tela quando chamado',
  tela: 'pode gravar ou transmitir a tela sem perguntar',
});
// os mesmos poderes em poucas palavras (para as listas)
const NOME_DO_PODER = Object.freeze({
  sobreposicao: 'cobrir a tela', acessibilidade: 'controlar a tela', administrador: 'administrador', notificacoes: 'ler notificações', teclado: 'teclado em uso',
  sms: 'SMS padrão', vpn: 'VPN sempre ativa', instalar: 'instalar apps', arquivos: 'todos os arquivos', uso: 'ver apps usados', inicio: 'tela inicial',
  assistente: 'assistente', tela: 'gravar a tela',
});
// políticas de administrador que bloqueiam ou apagam
const POLITICAS = Object.freeze({
  'force-lock': 'bloquear a tela', 'reset-password': 'trocar a senha de bloqueio', 'wipe-data': 'apagar o celular',
  'limit-password': 'exigir tipo de senha', 'watch-login': 'ver tentativas de desbloqueio', 'disable-camera': 'desligar a câmera',
  'disable-keyguard-features': 'desligar recursos da tela de bloqueio', 'expire-password': 'fazer a senha expirar', 'encrypted-storage': 'exigir criptografia',
});

// tudo fixo: nenhum dado de fora entra aqui
const SCRIPT_APPS = [
  'echo @@terceiros; pm list packages -3 -i 2>&1',
  'echo @@desativados; pm list packages -d 2>&1',
  'echo @@sobreposicao; appops query-op SYSTEM_ALERT_WINDOW allow 2>&1',
  'echo @@instalar; appops query-op REQUEST_INSTALL_PACKAGES allow 2>&1',
  'echo @@arquivos; appops query-op MANAGE_EXTERNAL_STORAGE allow 2>&1',
  'echo @@uso; appops query-op GET_USAGE_STATS allow 2>&1',
  'echo @@tela; appops query-op PROJECT_MEDIA allow 2>&1',
  'echo @@acessibilidade; settings get secure enabled_accessibility_services 2>&1',
  'echo @@notificacoes; settings get secure enabled_notification_listeners 2>&1',
  'echo @@teclado; settings get secure default_input_method 2>&1',
  'echo @@teclados; settings get secure enabled_input_methods 2>&1',
  'echo @@sms; cmd role get-role-holders android.app.role.SMS 2>/dev/null || settings get secure sms_default_application 2>&1',
  'echo @@inicio; cmd role get-role-holders android.app.role.HOME 2>/dev/null; true',
  'echo @@assistente; settings get secure assistant 2>&1',
  'echo @@vpn; settings get secure always_on_vpn_app 2>&1',
  'echo @@vpnbloqueio; settings get secure always_on_vpn_lockdown 2>&1',
  'echo @@icones; cmd package query-activities --components -a android.intent.action.MAIN -c android.intent.category.LAUNCHER 2>&1',
  'echo @@admins; dumpsys device_policy 2>&1',
  'echo @@fim',
].join('\n');

// ---------------------------------------------------------------------------
// Leitores
// ---------------------------------------------------------------------------
/** "package:com.x  installer=com.android.vending" -> Map(pacote -> instalador|null) */
function lerTerceiros(texto) {
  const out = new Map();
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^package:([A-Za-z][\w.]*)(?:\s|$)/.exec(l.trim());
    if (!m || !PACOTE_OK.test(m[1])) continue;
    const i = /installer=(\S+)/.exec(l);
    out.set(m[1], i && i[1] !== 'null' && PACOTE_OK.test(i[1]) ? i[1] : null);
  }
  return out;
}

/**
 * Os administradores do aparelho no "dumpsys device_policy": a seção "Enabled Device Admins" (cada componente e as
 * políticas dele) e o "Device Owner"/"Profile Owner". O recuo muda entre versões do Android: a seção acaba na
 * primeira linha com recuo igual ou menor que o do título. O bloco do dono ("Device Owner: ", "Profile Owner (User
 * 10): ") só existe quando há um, e o pacote vem nas linhas de dentro dele ("admin=ComponentInfo{...}", "package=").
 * @returns {{ admins: Array<{ pacote, componente, politicas: string[] }>, dono: string|null, perfis: Array<{ pacote, usuario }> }}
 */
function lerAdministradores(texto) {
  const admins = [];
  let dono = null;
  const perfis = [];
  const linhas = String(texto || '').split(/\r?\n/);
  const recuo = (l) => l.length - l.trimStart().length;
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (/^\s*Enabled Device Admins\b/.test(l)) {
      const r = recuo(l);
      let atual = null;
      for (i += 1; i < linhas.length; i++) {
        const x = linhas[i];
        if (!x.trim()) continue;
        if (recuo(x) <= r) { i -= 1; break; }
        const m = /^\s*([A-Za-z][\w.]*\/[\w.$]+):\s*$/.exec(x);
        if (m && COMPONENTE_OK.test(m[1])) {
          atual = admins.find((a) => a.componente === m[1]);
          if (!atual) { atual = { pacote: m[1].split('/')[0], componente: m[1], politicas: [] }; admins.push(atual); }
          continue;
        }
        const pol = /^\s*([a-z][a-z-]+)\s*$/.exec(x);
        if (pol && atual && POLITICAS[pol[1]] && !atual.politicas.includes(pol[1])) atual.politicas.push(pol[1]);
      }
      continue;
    }
    const donoOuPerfil = /^\s*(Device Owner|Profile Owner)(?: \(User (\d+)\))?:\s*$/.exec(l);
    if (donoOuPerfil) {
      const r = recuo(l);
      for (let j = i + 1; j < Math.min(linhas.length, i + 10) && linhas[j].trim() && recuo(linhas[j]) > r; j++) {
        const m = /^\s*admin=ComponentInfo\{([A-Za-z][\w.]*)\//.exec(linhas[j]) || /^\s*package=([A-Za-z][\w.]*)\s*$/.exec(linhas[j]);
        if (!m || !PACOTE_OK.test(m[1])) continue;
        if (donoOuPerfil[1] === 'Device Owner') dono = dono || m[1];
        else if (!perfis.some((p) => p.pacote === m[1])) perfis.push({ pacote: m[1], usuario: Number(donoOuPerfil[2] || 0) });
        break;
      }
    }
  }
  return { admins, dono, perfis };
}

/** Os pacotes que têm ícone na tela de apps (qualquer formato do "query-activities"). */
function lerComIcone(texto) {
  const out = new Set();
  let viuComponente = false;
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /([A-Za-z][\w.]*)\/[\w.$]+/.exec(l.trim());
    if (m && PACOTE_OK.test(m[1])) { out.add(m[1]); viuComponente = true; }
  }
  return viuComponente ? out : null; // null: não deu para saber (comando que não existe neste Android)
}

function origemDe(instalador, terceiro) {
  if (!terceiro) return { origem: 'sistema', nome: 'veio de fábrica' };
  if (!instalador) return { origem: 'desconhecida', nome: 'origem não registrada (instalado por arquivo, pelo adb ou por outra via)' };
  // v0.92.0: só uma loja DA tabela: um instalador chamado "constructor" vinha do Object e o app contava como de loja
  // (o vigiar --agir não age sozinho num app de loja)
  if (Object.prototype.hasOwnProperty.call(LOJAS, instalador)) return { origem: 'loja', nome: LOJAS[instalador] };
  if (INSTALADORES_DE_ARQUIVO.includes(instalador)) return { origem: 'arquivo', nome: 'instalado de um arquivo APK' };
  if (instalador === 'com.android.shell') return { origem: 'adb', nome: 'instalado pelo adb (de um computador)' };
  return { origem: 'outro-app', nome: `instalado por outro app (${instalador})` };
}

/** Junta as seções do script num estado: os apps e os poderes de cada um. */
function montarEstado(s) {
  const terceiros = lerTerceiros(s.terceiros);
  const desativados = new Set(lerListaDePacotes(s.desativados));
  const admins = lerAdministradores(s.admins);
  const comIcone = lerComIcone(s.icones);
  const estado = {
    terceiros, desativados, admins, comIcone,
    sobreposicao: new Set(lerListaDePacotes(s.sobreposicao)),
    instalar: new Set(lerListaDePacotes(s.instalar)),
    arquivos: new Set(lerListaDePacotes(s.arquivos)),
    uso: new Set(lerListaDePacotes(s.uso)),
    tela: new Set(lerListaDePacotes(s.tela)),
    acessibilidade: lerComponentes(s.acessibilidade),
    notificacoes: lerComponentes(s.notificacoes),
    teclado: lerComponentes(s.teclado)[0] || null,
    teclados: lerComponentes(s.teclados),
    sms: lerListaDePacotes(s.sms)[0] || null,
    inicio: lerListaDePacotes(s.inicio)[0] || null,
    assistente: lerComponentes(s.assistente)[0] || null,
    vpn: (() => { const v = valorDeSetting(s.vpn); return v && PACOTE_OK.test(v) ? v : null; })(),
    vpnBloqueio: valorDeSetting(s.vpnbloqueio) === '1',
  };
  return estado;
}

/** Os poderes de um pacote no estado. */
function poderesDe(pacote, e) {
  const p = [];
  if (e.sobreposicao.has(pacote)) p.push('sobreposicao');
  if (e.acessibilidade.some((c) => c.pacote === pacote)) p.push('acessibilidade');
  if (e.admins.admins.some((a) => a.pacote === pacote)) p.push('administrador');
  if (e.notificacoes.some((c) => c.pacote === pacote)) p.push('notificacoes');
  if (e.teclado && e.teclado.pacote === pacote) p.push('teclado');
  if (e.sms === pacote) p.push('sms');
  if (e.vpn === pacote) p.push('vpn');
  if (e.instalar.has(pacote)) p.push('instalar');
  if (e.arquivos.has(pacote)) p.push('arquivos');
  if (e.uso.has(pacote)) p.push('uso');
  if (e.inicio === pacote) p.push('inicio');
  if (e.assistente && e.assistente.pacote === pacote) p.push('assistente');
  if (e.tela.has(pacote)) p.push('tela');
  return p;
}

/**
 * O nível de um app: os poderes, juntos, e a origem. Um app de fábrica só informa (não dá para removê-lo, e o normal
 * é ele ter poderes). Um app que a pessoa marcou como confiável fica "ok", com a nota.
 */
function avaliarApp(app) {
  if (app.protegido) return { nivel: 'ok', motivos: ['faz parte do Termux, que roda esta proteção'] };
  // de fábrica: não dá para desinstalar, e é normal ter poderes (o "Encontre meu dispositivo" é administrador, o
  // leitor de tela usa acessibilidade). Só informa.
  if (!app.terceiro) {
    const sensiveis = (app.poderes || []).filter((x) => ['acessibilidade', 'administrador', 'sobreposicao', 'notificacoes', 'vpn', 'tela'].includes(x));
    return sensiveis.length ? { nivel: 'info', motivos: [`app de fábrica com: ${sensiveis.map((x) => PODERES[x].split(':')[0].split(' (')[0]).join('; ')}`] } : { nivel: 'ok', motivos: [] };
  }
  const p = new Set(app.poderes);
  const fora = app.origem !== 'loja';
  const motivos = [];
  const explicados = new Set(); // poderes que uma combinação já explicou (não repete sozinho)
  let nivel = 'ok';
  const subir = (n, motivo, cobre = []) => {
    if (NIVEIS[n] > NIVEIS[nivel]) nivel = n;
    if (motivo && !motivos.includes(motivo)) motivos.push(motivo);
    for (const c of cobre) explicados.add(c);
  };
  const sozinho = (poder, n, motivo) => { if (p.has(poder) && !explicados.has(poder)) subir(n, motivo, [poder]); };
  const politicas = (app.politicas || []).filter((x) => POLITICAS[x]);
  const listaPol = politicas.map((x) => POLITICAS[x]).join(', ');
  const bloqueiaOuApaga = politicas.some((x) => ['force-lock', 'reset-password', 'wipe-data'].includes(x));
  const esconde = app.escondido ? ['escondido'] : [];

  // as combinações: é assim que os golpes agem
  if (p.has('acessibilidade') && p.has('sobreposicao')) {
    if (fora || app.escondido) subir('perigo', `vê e controla a tela E pode cobri-la (a tela preta dos golpes de banco), e ${app.escondido ? 'esconde o ícone' : 'não veio de uma loja'}`, ['acessibilidade', 'sobreposicao', ...esconde]);
    else subir('atencao', 'vê e controla a tela e pode cobri-la: gerenciadores de senha usam os dois, e golpes também. Confira se foi você que ligou', ['acessibilidade', 'sobreposicao']);
  }
  if (p.has('administrador') && bloqueiaOuApaga && (fora || app.escondido || p.has('acessibilidade') || p.has('sobreposicao'))) subir('perigo', `é administrador e pode ${listaPol}; enquanto for, não dá para desinstalar`, ['administrador']);
  const novo = (...poderes) => poderes.some((x) => !explicados.has(x));
  if (p.has('acessibilidade') && (fora || app.escondido) && novo('acessibilidade')) subir('perigo', `controla a tela e ${app.escondido ? 'esconde o ícone' : 'não veio de uma loja'}`, ['acessibilidade', ...esconde]);
  if (p.has('teclado') && fora) subir('perigo', 'é o teclado em uso e não veio de uma loja: pode ler as senhas', ['teclado']);
  if (p.has('vpn') && fora) subir('perigo', 'é a VPN sempre ativa e não veio de uma loja: vê para onde vai todo o tráfego', ['vpn']);
  if (p.has('sobreposicao') && fora && (p.has('notificacoes') || p.has('sms')) && novo('notificacoes', 'sms')) subir('perigo', 'cobre a tela e lê os códigos que chegam (notificações ou SMS), e não veio de uma loja', ['sobreposicao', 'notificacoes', 'sms']);
  if (p.has('notificacoes') && fora && app.escondido && novo('notificacoes')) subir('perigo', 'lê os códigos que chegam, esconde o ícone e não veio de uma loja', ['notificacoes', 'escondido']);
  if (p.has('acessibilidade') && p.has('tela') && novo('tela')) subir(fora ? 'perigo' : 'atencao', 'vê a tela (transmite) e toca por você: é um controle remoto', ['acessibilidade', 'tela']);

  // um poder sozinho
  sozinho('acessibilidade', 'atencao', 'controla a tela (normal em leitor de tela e gerenciador de senhas: confira se foi você que ligou)');
  sozinho('administrador', 'atencao', bloqueiaOuApaga ? `é administrador (pode ${listaPol})` : 'é administrador do aparelho');
  sozinho('notificacoes', 'atencao', 'lê todas as notificações, inclusive códigos de confirmação');
  sozinho('sobreposicao', fora ? 'atencao' : 'info', 'pode aparecer por cima de outros apps');
  sozinho('teclado', 'atencao', 'é o teclado em uso: vê tudo o que você digita');
  sozinho('sms', 'atencao', 'é o app de SMS padrão: lê e envia SMS');
  sozinho('vpn', 'atencao', 'é a VPN sempre ativa: todo o tráfego passa por ele');
  if (fora) sozinho('instalar', 'atencao', 'pode instalar outros apps e não veio de uma loja');
  sozinho('assistente', 'atencao', 'é o assistente: pode ler a tela quando chamado');
  if (fora) sozinho('tela', 'atencao', 'pode gravar ou transmitir a tela sem perguntar');
  if (fora) sozinho('arquivos', 'info', 'tem acesso a todos os arquivos');
  if (app.escondido && fora && !explicados.has('escondido')) subir('atencao', 'não tem ícone na tela de apps (fica escondido)', ['escondido']);
  if (Object.prototype.hasOwnProperty.call(ACESSO_REMOTO, app.pacote)) subir('atencao', `é um app de acesso remoto (${ACESSO_REMOTO[app.pacote]}): com ele, outra pessoa vê e controla o celular. O golpe da "falsa central do banco" manda instalar um desses; banco nenhum pede isso`);
  if (fora && !motivos.length) subir('info', app.nomeOrigem);
  if (app.confiavel && nivel !== 'ok') { motivos.unshift('você marcou como confiável'); nivel = 'ok'; }
  return { nivel, motivos };
}

/** Os apps (de terceiros e os de fábrica com algum poder sensível), cada um com poderes, origem e nível. */
function analisarEstado(e, { confiaveis = [] } = {}) {
  const pacotes = new Set([...e.terceiros.keys()]);
  const sensiveis = ['sobreposicao', 'acessibilidade', 'administrador', 'notificacoes', 'teclado', 'sms', 'vpn', 'assistente'];
  const candidatos = [...e.sobreposicao, ...e.acessibilidade.map((c) => c.pacote), ...e.admins.admins.map((a) => a.pacote), ...e.notificacoes.map((c) => c.pacote),
    e.teclado && e.teclado.pacote, e.sms, e.vpn, e.assistente && e.assistente.pacote].filter(Boolean);
  for (const c of candidatos) pacotes.add(c);
  const apps = [];
  for (const pacote of pacotes) {
    const terceiro = e.terceiros.has(pacote);
    const poderes = poderesDe(pacote, e);
    if (!terceiro && !poderes.some((x) => sensiveis.includes(x))) continue;
    const o = origemDe(terceiro ? e.terceiros.get(pacote) : null, terceiro);
    const admin = e.admins.admins.find((a) => a.pacote === pacote);
    const app = {
      pacote, terceiro, instalador: terceiro ? e.terceiros.get(pacote) : null, origem: o.origem, nomeOrigem: o.nome, poderes,
      politicas: admin ? admin.politicas : [], escondido: Boolean(e.comIcone && terceiro && !e.comIcone.has(pacote)),
      desativado: e.desativados.has(pacote), confiavel: confiaveis.includes(pacote), protegido: PROTEGIDOS.includes(pacote),
      dono: e.admins.dono === pacote,
    };
    Object.assign(app, avaliarApp(app));
    apps.push(app);
  }
  apps.sort((a, b) => NIVEIS[b.nivel] - NIVEIS[a.nivel] || a.pacote.localeCompare(b.pacote));
  return apps;
}

/** Os achados gerais dos apps (para o relatório). */
function achadosDosApps(apps, e) {
  const achados = [];
  for (const a of apps.filter((x) => x.nivel === 'perigo' || x.nivel === 'atencao')) {
    achados.push(achado(a.nivel, `${a.pacote}${a.terceiro ? '' : ' (de fábrica)'}: ${a.motivos[0]}`, [a.motivos.slice(1).join('; '), a.nomeOrigem].filter(Boolean).join(' · '),
      a.terceiro && !a.protegido ? `Se não reconhece: gemini-code protecao neutralizar ${a.pacote}` : ''));
  }
  if (e.admins.dono && !e.terceiros.has(e.admins.dono)) achados.push(achado('info', `O aparelho é gerenciado por ${e.admins.dono} (dono do aparelho)`, 'Normal em celular de empresa.'));
  else if (e.admins.dono) achados.push(achado('perigo', `${e.admins.dono} é DONO do aparelho (gerencia tudo)`, 'Num celular pessoal isso não é normal: o dono instala, apaga e bloqueia o que quiser.', 'Se o celular não é de empresa, procure uma assistência: tirar um "dono" exige restaurar o aparelho (faça backup antes).'));
  for (const p of e.admins.perfis) {
    if (p.usuario === 0) achados.push(achado('atencao', `${p.pacote} gerencia o seu perfil principal`, 'Num celular pessoal isso não é normal.', 'Se não é de empresa ou escola, veja em Configurações > Contas (ou Segurança) quem gerencia o aparelho.'));
    else achados.push(achado('info', `Perfil de trabalho gerenciado por ${p.pacote}`, 'O que está no perfil de trabalho fica separado dos seus apps.'));
  }
  if (e.vpnBloqueio && !e.vpn) achados.push(achado('info', 'O bloqueio "sem VPN, sem internet" está ligado sem uma VPN definida'));
  const fora = apps.filter((a) => a.terceiro && a.origem !== 'loja').length;
  if (fora) achados.push(achado('info', `${fora} app(s) instalado(s) fora de uma loja`, 'Não é um problema por si só; é onde os golpes costumam entrar.', 'Veja a lista com: gemini-code protecao apps'));
  if (!achados.some((a) => a.nivel === 'perigo' || a.nivel === 'atencao')) achados.push(achado('ok', 'Nenhum app com poderes perigosos fora do comum'));
  return achados;
}

/** Lê os apps do aparelho. @returns {Promise<{ estado, apps } | { erro }>} */
async function coletarApps(executar, { confiaveis = [] } = {}) {
  const r = await lerScript(executar, SCRIPT_APPS);
  if (r.erro) return { erro: r.erro };
  if (!('terceiros' in r.secoes)) return { erro: 'o aparelho não respondeu à leitura dos apps.' };
  const estado = montarEstado(r.secoes);
  return { estado, apps: analisarEstado(estado, { confiaveis }) };
}

// ---------------------------------------------------------------------------
// Um app em detalhe (dumpsys package)
// ---------------------------------------------------------------------------
const PERMISSOES_PERIGOSAS = Object.freeze({
  READ_SMS: 'ler SMS', RECEIVE_SMS: 'receber SMS', SEND_SMS: 'enviar SMS', READ_CALL_LOG: 'ler o histórico de ligações', CALL_PHONE: 'fazer ligações',
  READ_CONTACTS: 'ler a agenda', ACCESS_FINE_LOCATION: 'localização exata', ACCESS_BACKGROUND_LOCATION: 'localização mesmo fechado',
  RECORD_AUDIO: 'microfone', CAMERA: 'câmera', READ_PHONE_STATE: 'número e estado do telefone', READ_PHONE_NUMBERS: 'seu número',
  READ_EXTERNAL_STORAGE: 'ler arquivos', READ_MEDIA_IMAGES: 'ler fotos', READ_MEDIA_VIDEO: 'ler vídeos', BODY_SENSORS: 'sensores do corpo',
  ANSWER_PHONE_CALLS: 'atender ligações', PROCESS_OUTGOING_CALLS: 'ver ligações que você faz', GET_ACCOUNTS: 'ver as contas',
});

// as operações do "appops get" que dizem algo sobre o que o app pode fazer
const OPERACOES = Object.freeze({
  SYSTEM_ALERT_WINDOW: 'aparecer sobre outros apps', REQUEST_INSTALL_PACKAGES: 'instalar outros apps', MANAGE_EXTERNAL_STORAGE: 'acesso a todos os arquivos',
  GET_USAGE_STATS: 'ver quais apps você usa', PROJECT_MEDIA: 'gravar ou transmitir a tela sem perguntar', WRITE_SETTINGS: 'mudar configurações do sistema',
  ACCESS_RESTRICTED_SETTINGS: 'liberado para configurações restritas (acessibilidade, notificações)',
});

/** As operações liberadas no "appops get PACOTE" ("SYSTEM_ALERT_WINDOW: allow; time=..." e "Uid mode: ..."). */
function lerOperacoes(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^\s*(?:Uid mode:\s*)?([A-Z_]+):\s*allow\b/.exec(l);
    if (m && OPERACOES[m[1]] && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** O bloco "Package [pacote]" do dumpsys package. */
function lerPacote(texto, pacote) {
  const linhas = String(texto || '').split(/\r?\n/);
  const i = linhas.findIndex((l) => l.trim().startsWith(`Package [${pacote}]`));
  if (i < 0) return null;
  const recuo = linhas[i].length - linhas[i].trimStart().length;
  let fim = i + 1;
  while (fim < linhas.length && (!linhas[fim].trim() || linhas[fim].length - linhas[fim].trimStart().length > recuo)) fim++;
  const bloco = linhas.slice(i, fim).join('\n');
  const campo = (nome) => { const m = new RegExp(`\\b${nome}=([^\\s,]+(?: [0-9:]{8})?)`).exec(bloco); return m ? m[1] : ''; };
  const concedidas = [];
  for (const m of bloco.matchAll(/android\.permission\.([A-Z_]+): granted=true/g)) if (PERMISSOES_PERIGOSAS[m[1]] && !concedidas.includes(m[1])) concedidas.push(m[1]);
  return {
    versao: campo('versionName'), alvoSdk: campo('targetSdk'), instalado: campo('firstInstallTime'), atualizado: campo('lastUpdateTime'),
    instalador: campo('installerPackageName'), iniciador: campo('initiatingPackageName'), origemPacote: campo('originatingPackageName'),
    concedidas,
  };
}

/** O detalhe de um app: versão, datas, quem instalou (e de onde), as permissões sensíveis e as operações liberadas. */
async function detalharApp(executar, pacote) {
  if (!PACOTE_OK.test(String(pacote || ''))) return { erro: 'informe o nome do pacote do app (ex.: com.exemplo.app). A lista sai em: gemini-code protecao apps' };
  const r = await executar(['dumpsys', 'package', pacote]);
  if (r.erro) return { erro: r.erro };
  const d = lerPacote(r.stdout, pacote);
  if (!d) return { erro: `não achei o app ${pacote} neste aparelho.` };
  const ops = await executar(['appops', 'get', pacote]);
  d.operacoes = ops.erro ? [] : lerOperacoes(ops.stdout);
  return d;
}

// ---------------------------------------------------------------------------
// Neutralizar, remover, reativar
// ---------------------------------------------------------------------------
/** Confere que dá para mexer neste app: instalado pelo usuário e não é o próprio Termux. */
function podeMexer(pacote, estado) {
  if (!PACOTE_OK.test(String(pacote || ''))) return 'informe o nome do pacote do app (ex.: com.exemplo.app). A lista sai em: gemini-code protecao apps';
  if (PROTEGIDOS.includes(pacote)) return `${pacote} é o app que roda esta proteção: não mexo nele.`;
  if (!estado.terceiros.has(pacote)) {
    const temPoder = poderesDe(pacote, estado).length;
    return temPoder ? `${pacote} veio de fábrica: mexer num app do sistema pode quebrar o celular. Se ele parece perigoso, procure o fabricante ou uma assistência.`
      : `não achei ${pacote} entre os apps instalados pelo usuário.`;
  }
  return null;
}

/**
 * Os passos para tirar os poderes do app e pará-lo, na ordem que funciona contra um golpe que se defende: primeiro
 * a acessibilidade (sem ela, ele não consegue mais "apertar voltar" quando você abre as Configurações), depois a
 * sobreposição (não cobre mais a tela), o resto, e só então força a parada e desativa.
 * @returns {Array<{ titulo, argv, alternativa? }>}
 */
function planoNeutralizar(pacote, e) {
  const passos = [];
  const acess = e.acessibilidade.filter((c) => c.pacote === pacote);
  if (acess.length) {
    const resto = e.acessibilidade.filter((c) => c.pacote !== pacote).map((c) => c.componente);
    passos.push(resto.length
      ? { titulo: 'desligar o serviço de acessibilidade dele', argv: ['settings', 'put', 'secure', 'enabled_accessibility_services', resto.join(':')] }
      : { titulo: 'desligar o serviço de acessibilidade dele', argv: ['settings', 'delete', 'secure', 'enabled_accessibility_services'] });
    if (!resto.length) passos.push({ titulo: 'desligar a acessibilidade (era o único serviço ligado)', argv: ['settings', 'put', 'secure', 'accessibility_enabled', '0'] });
  }
  if (e.sobreposicao.has(pacote)) passos.push({ titulo: 'negar "aparecer sobre outros apps"', argv: ['appops', 'set', pacote, 'SYSTEM_ALERT_WINDOW', 'deny'] });
  for (const c of e.notificacoes.filter((x) => x.pacote === pacote)) {
    const resto = e.notificacoes.filter((x) => x.pacote !== pacote).map((x) => x.componente);
    passos.push({
      titulo: 'tirar o acesso às notificações', argv: ['cmd', 'notification', 'disallow_listener', c.componente],
      alternativa: resto.length ? ['settings', 'put', 'secure', 'enabled_notification_listeners', resto.join(':')] : ['settings', 'delete', 'secure', 'enabled_notification_listeners'],
    });
  }
  if (e.instalar.has(pacote)) passos.push({ titulo: 'negar "instalar outros apps"', argv: ['appops', 'set', pacote, 'REQUEST_INSTALL_PACKAGES', 'deny'] });
  if (e.arquivos.has(pacote)) passos.push({ titulo: 'negar "acesso a todos os arquivos"', argv: ['appops', 'set', pacote, 'MANAGE_EXTERNAL_STORAGE', 'deny'] });
  if (e.tela.has(pacote)) passos.push({ titulo: 'negar "gravar a tela sem perguntar"', argv: ['appops', 'set', pacote, 'PROJECT_MEDIA', 'deny'] });
  if (e.uso.has(pacote)) passos.push({ titulo: 'negar "ver quais apps você usa"', argv: ['appops', 'set', pacote, 'GET_USAGE_STATS', 'deny'] });
  // o teclado: primeiro troca para outro (sem teclado, você não digitaria nada), depois desliga o dele
  if (e.teclado && e.teclado.pacote === pacote) {
    const outro = e.teclados.find((c) => c.pacote !== pacote);
    passos.push(outro ? { titulo: `trocar o teclado para ${outro.pacote}`, argv: ['ime', 'set', outro.componente] }
      : { titulo: 'voltar ao teclado do sistema', argv: ['ime', 'reset'] });
  }
  for (const c of e.teclados.filter((x) => x.pacote === pacote)) passos.push({ titulo: 'desligar o teclado dele', argv: ['ime', 'disable', c.componente] });
  if (e.vpn === pacote) {
    // primeiro o bloqueio "sem VPN, sem internet": parar a VPN com ele ligado deixaria o celular sem internet
    passos.push({ titulo: 'desligar o bloqueio "sem VPN, sem internet"', argv: ['settings', 'put', 'secure', 'always_on_vpn_lockdown', '0'] });
    passos.push({ titulo: 'tirar a VPN sempre ativa', argv: ['settings', 'delete', 'secure', 'always_on_vpn_app'] });
  }
  passos.push({ titulo: 'forçar a parada (para tudo o que ele está fazendo agora)', argv: ['am', 'force-stop', pacote] });
  passos.push({ titulo: 'desativar o app (fica parado até você reativar)', argv: ['pm', 'disable-user', '--user', '0', pacote], alternativa: ['pm', 'suspend', '--user', '0', pacote] });
  return passos;
}

/** A saída de um comando do Android diz que ele falhou? (muitos saem com código 0 e escrevem o erro) */
function falhou(r) {
  if (r.erro) return r.erro;
  const s = `${r.stdout || ''}\n${r.stderr || ''}`;
  const m = /(Exception|Error:|Failure|Unknown command|not found|Security|denied|Cannot|can't|Bad argument|Invalid)[^\n]*/i.exec(s);
  return m ? m[0].trim().slice(0, 300) : null;
}

/** Roda os passos. Um passo que falha não para os outros (cada poder tirado já ajuda). */
async function executarPassos(executar, passos) {
  const feitos = [];
  for (const p of passos) {
    let erro = falhou(await executar(p.argv));
    let viaAlternativa = false;
    if (erro && p.alternativa) {
      const e2 = falhou(await executar(p.alternativa));
      if (!e2) { erro = null; viaAlternativa = true; } else erro = `${erro} / ${e2}`;
    }
    feitos.push({ titulo: p.titulo, ok: !erro, erro, viaAlternativa });
  }
  return feitos;
}

const COMO_TIRAR_ADMINISTRADOR = [
  'Ele é administrador do aparelho, e o Android não deixa desinstalar um administrador (nem pelo adb). Tire assim:',
  '  Configurações > Segurança (ou Biometria e segurança) > Apps de administração do dispositivo (ou "Administradores")',
  '  > desmarque o app > Desativar. Depois rode de novo: gemini-code protecao remover PACOTE',
  'Já tirei a acessibilidade e a sobreposição dele, então ele não consegue mais fechar essa tela nem cobri-la.',
];
const MODO_SEGURANCA = [
  'Se nem assim der para mexer (a tela fica presa, preta ou volta sozinha), use o MODO DE SEGURANÇA, que liga o celular só',
  'com os apps de fábrica: segure o botão de desligar, depois toque e SEGURE em "Desligar" até aparecer "Reiniciar no',
  'modo de segurança" (em alguns celulares: ligue segurando o volume para baixo). Lá, desinstale o app em Configurações > Apps',
  '(tirando antes o administrador, como acima), e reinicie normalmente.',
];

/** Os passos para abrir a tela dos administradores (o nome da tela muda entre fabricantes). */
const ABRIR_ADMINISTRADORES = Object.freeze([
  ['am', 'start', '-n', 'com.android.settings/.Settings$DeviceAdminSettingsActivity'],
  ['am', 'start', '-n', 'com.android.settings/.DeviceAdminSettings'],
  ['am', 'start', '-a', 'android.settings.SECURITY_SETTINGS'],
]);
async function abrirAdministradores(executar) {
  for (const argv of ABRIR_ADMINISTRADORES) {
    const r = await executar(argv);
    if (!falhou(r) && !/does not exist|unable to resolve/i.test(`${r.stdout}${r.stderr}`)) return true;
  }
  return false;
}

/** Desinstala (depois de neutralizar). @returns {{ ok, administrador, saida }} */
async function desinstalar(executar, pacote) {
  const r = await executar(['pm', 'uninstall', pacote]);
  const saida = `${r.stdout || ''}${r.stderr || ''}${r.erro || ''}`.trim();
  if (/^Success/m.test(saida)) return { ok: true, saida };
  return { ok: false, administrador: /DEVICE_POLICY_MANAGER|device admin|active admin/i.test(saida), saida: saida.slice(0, 300) };
}

/** Volta a ligar um app desativado/suspenso pela proteção (os poderes NÃO voltam sozinhos). */
function planoReativar(pacote) {
  return [
    { titulo: 'reativar o app', argv: ['pm', 'enable', pacote] },
    { titulo: 'tirar a suspensão', argv: ['pm', 'unsuspend', '--user', '0', pacote] },
  ];
}

// ---------------------------------------------------------------------------
// O APK de um app instalado, pela engenharia reversa
// ---------------------------------------------------------------------------
const MAX_APK = 512 * 1024 * 1024;
const CAMINHO_APK = /^\/[\w./~=+@-]{1,500}\.apk$/;

/**
 * Analisa o APK de um app instalado com a engenharia reversa (src/reversa). No próprio celular, lê o arquivo onde ele
 * está (os APKs instalados podem ser lidos por outros apps); senão, copia pelo "adb pull" para uma pasta temporária
 * e apaga no fim. Nada é executado.
 */
async function analisarApk(conexao, pacote, { reversa = require('../reversa'), ler = fs.accessSync } = {}) {
  if (!PACOTE_OK.test(String(pacote || ''))) return { erro: 'informe o nome do pacote do app.' };
  const r = await conexao.executar(['pm', 'path', pacote]);
  if (r.erro) return { erro: r.erro };
  const caminhos = String(r.stdout || '').split(/\r?\n/).map((l) => l.trim().replace(/^package:/, '')).filter((c) => CAMINHO_APK.test(c));
  const base = caminhos.find((c) => /\/base\.apk$/.test(c)) || caminhos[0];
  if (!base) return { erro: `não achei o APK de ${pacote} (o app está instalado?).` };
  if (conexao.local) {
    try { ler(base, fs.constants.R_OK); return { texto: await reversa.resumo(base), caminho: base, partes: caminhos.length }; } catch { /* sem leitura: copia pelo adb */ }
  }
  const tam = await conexao.executar(['stat', '-c', '%s', base]);
  const bytes = Number(String(tam.stdout || '').trim());
  if (Number.isFinite(bytes) && bytes > MAX_APK) return { erro: `o APK tem ${Math.round(bytes / 1048576)} MB: grande demais para copiar e analisar aqui.` };
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-apk-'));
  try {
    const destino = path.join(pasta, `${pacote}.apk`);
    const p = await conexao.rodar(['pull', base, destino]);
    if (p.erro || !fs.existsSync(destino)) return { erro: `não consegui copiar o APK: ${String(p.erro || p.stderr || '').slice(0, 300)}` };
    return { texto: await reversa.resumo(destino), caminho: base, partes: caminhos.length };
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

module.exports = {
  PROTEGIDOS, LOJAS, INSTALADORES_DE_ARQUIVO, PODERES, NOME_DO_PODER, POLITICAS, SCRIPT_APPS, PERMISSOES_PERIGOSAS, COMO_TIRAR_ADMINISTRADOR, MODO_SEGURANCA, ABRIR_ADMINISTRADORES,
  ACESSO_REMOTO, OPERACOES, lerOperacoes,
  lerTerceiros, lerAdministradores, lerComIcone, origemDe, montarEstado, poderesDe, avaliarApp, analisarEstado, achadosDosApps, coletarApps,
  lerPacote, detalharApp, podeMexer, planoNeutralizar, falhou, executarPassos, abrirAdministradores, desinstalar, planoReativar, analisarApk,
};
