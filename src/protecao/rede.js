// src/protecao/rede.js (v0.58.0) — a rede em que o celular está agora. O que dá para ver, sem atacar nada:
//   - o Wi-Fi tem senha? (aberto ou WEP: qualquer um por perto lê o que não é criptografado; WPS ligado no roteador);
//   - a rede mexe nas conexões? (portal de login; páginas sem cadeado alteradas; conexões COM cadeado com o
//     certificado errado = alguém no meio);
//   - alguém se passa pelo roteador? (dois endereços com o mesmo endereço físico do roteador na tabela ARP);
//   - há VPN? o DNS é criptografado (src/protecao/dns.js)?
// Pelo adb (cmd wifi, ip neigh, ip route) ou, sem ele, pelo Termux:API (termux-wifi-connectioninfo/scaninfo).
// Os testes de conexão saem daqui (o Termux usa a mesma rede do celular) para endereços FIXOS do Google e da
// Cloudflare — nunca para um endereço vindo do modelo. Nada é varrido: só o que o próprio celular já sabe.
'use strict';

const http = require('http');
const tls = require('tls');
const os = require('os');
const { achado, lerScript, valorDeSetting, PACOTE_OK, textoDeFora } = require('./comum');
const dns = require('./dns');

// tudo fixo: nenhum dado de fora entra aqui
const SCRIPT_REDE = [
  'echo @@wifi; cmd wifi status 2>&1 | head -n 80',
  'echo @@salvas; cmd wifi list-networks 2>&1 | head -n 80',
  'echo @@varredura; cmd wifi list-scan-results 2>&1 | head -n 120',
  'echo @@rota; ip route get 8.8.8.8 2>&1',
  'echo @@vizinhos; ip neigh 2>&1 | head -n 300',
  'echo @@interfaces; ip -o addr 2>&1 | head -n 80',
  'echo @@vpnapp; settings get secure always_on_vpn_app',
  'echo @@vpnbloqueio; settings get secure always_on_vpn_lockdown',
  'echo @@fim',
].join('\n');

// WifiInfo.getCurrentSecurityType (Android 12+)
const TIPO_SEGURANCA = Object.freeze({
  0: 'aberta', 1: 'wep', 2: 'wpa2', 3: 'empresa', 4: 'wpa3', 5: 'empresa', 6: 'owe', 7: 'wapi', 8: 'wapi', 9: 'empresa', 10: 'empresa', 11: 'empresa', 12: 'empresa', 13: 'wpa3',
});
const NOME_SEGURANCA = Object.freeze({
  aberta: 'aberta (sem senha)', wep: 'WEP (antiga, quebrável)', wpa2: 'WPA2/WPA com senha', wpa3: 'WPA3', empresa: 'de empresa (login próprio)',
  owe: 'aberta com criptografia (OWE)', wapi: 'WAPI',
});
const MAC = /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/i;
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const VPN_IF = /^(?:tun|ppp|wg|ipsec|tap|utun)\d*$|^ipsec/;

/** O nome do Wi-Fi como o Android escreve: com aspas, ou "<unknown ssid>" sem a permissão de localização. */
function limparSsid(s) {
  const v = String(s || '').trim().replace(/^"(.*)"$/, '$1');
  if (!v || /^<unknown ssid>$/i.test(v) || v === '0x') return null;
  return textoDeFora(v, 64) || null;
}

/** A segurança pelas "flags" de uma varredura: "[WPA2-PSK-CCMP][RSN-PSK-CCMP][ESS][WPS]". */
function segurancaDasFlags(flags) {
  const f = String(flags || '').toUpperCase();
  if (!f) return null;
  const wps = /\[WPS\]/.test(f);
  let tipo = 'aberta';
  if (/WEP/.test(f)) tipo = 'wep';
  else if (/EAP|802\.1X/.test(f)) tipo = 'empresa';
  else if (/SAE/.test(f)) tipo = 'wpa3';
  else if (/OWE/.test(f)) tipo = 'owe';
  else if (/PSK|WPA/.test(f)) tipo = 'wpa2';
  return { tipo, wps };
}

/** Uma palavra de segurança do "cmd wifi list-networks" ("wpa2-psk", "open", "owe", "wpa3-sae"...). */
function segurancaDaPalavra(p) {
  const v = String(p || '').toLowerCase();
  if (!v) return null;
  if (/owe/.test(v)) return 'owe';
  if (/open|none/.test(v)) return 'aberta';
  if (/wep/.test(v)) return 'wep';
  if (/eap|802|enterprise|suite/.test(v)) return 'empresa';
  if (/sae|wpa3/.test(v)) return 'wpa3';
  if (/psk|wpa/.test(v)) return 'wpa2';
  return null;
}

// ---------------------------------------------------------------------------
// Leitores
// ---------------------------------------------------------------------------
function lerWifiStatus(texto) {
  const t = String(texto || '');
  // sem o "cmd wifi status" (Android 10 ou mais antigo), a saída não diz nada do Wi-Fi: null (vale o Termux:API)
  if (!/Wifi is (?:enabled|disabled|connected|not connected)|WifiInfo:/i.test(t)) return null;
  if (/Wifi is disabled/i.test(t)) return { ligado: false, conectado: false };
  const conectado = /Wifi is connected to/i.test(t) || /Supplicant state:\s*COMPLETED/i.test(t);
  const ssid = limparSsid((/WifiInfo:\s*SSID:\s*("[^"]*"|[^,]*),/.exec(t) || /Wifi is connected to\s+(.+?)\s*$/m.exec(t) || [])[1]);
  const bssid = (/BSSID:\s*([0-9a-f:]{17})/i.exec(t) || [])[1] || null;
  const tipo = /Security type:\s*(-?\d+)/.exec(t);
  const ip = (/\bIP:\s*\/?((?:\d{1,3}\.){3}\d{1,3})/.exec(t) || [])[1] || null;
  const freq = Number((/Frequency:\s*(\d+)\s*MHz/i.exec(t) || [])[1]) || null;
  return {
    ligado: /Wifi is enabled/i.test(t) || conectado, conectado, ssid, bssid: bssid && bssid !== '02:00:00:00:00:00' ? bssid.toLowerCase() : null,
    seguranca: tipo && TIPO_SEGURANCA[tipo[1]] ? TIPO_SEGURANCA[tipo[1]] : null, ip, freq,
  };
}

/** "cmd wifi list-networks": "Network Id   SSID   Security type" e uma linha por rede salva. */
function lerRedesSalvas(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    if (/^\s*Network Id/i.test(l)) continue;
    const m = /^\s*(\d+)\s+(.+?)\s+(\S+)\s*$/.exec(l);
    if (!m) continue;
    out.push({ id: Number(m[1]), ssid: limparSsid(m[2]), seguranca: segurancaDaPalavra(m[3]) });
  }
  return out;
}

/** "cmd wifi list-scan-results": a linha do BSSID conectado e as flags dela. */
function flagsDaVarredura(texto, bssid) {
  if (!bssid) return null;
  for (const l of String(texto || '').split(/\r?\n/)) {
    if (!l.toLowerCase().includes(bssid)) continue;
    const flags = l.match(/\[[^\]\s]*\]/g);
    return flags ? flags.join('') : '';
  }
  return null;
}

/** "8.8.8.8 via 192.168.0.1 dev wlan0 table 1021 src 192.168.0.10 uid 2000" */
function lerRota(texto) {
  const t = String(texto || '');
  const via = (/\bvia\s+((?:\d{1,3}\.){3}\d{1,3})\b/.exec(t) || [])[1] || null;
  const dev = (/\bdev\s+([\w.-]+)/.exec(t) || [])[1] || null;
  const src = (/\bsrc\s+((?:\d{1,3}\.){3}\d{1,3})\b/.exec(t) || [])[1] || null;
  return { gateway: via, interface: dev, ip: src };
}

/** "192.168.0.1 dev wlan0 lladdr aa:bb:cc:dd:ee:ff REACHABLE" (só IPv4 com endereço físico) */
function lerVizinhos(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^((?:\d{1,3}\.){3}\d{1,3})\s+dev\s+([\w.-]+)\s+lladdr\s+([0-9a-f:]{17})\s*(\w*)/i.exec(l.trim());
    if (!m || !MAC.test(m[3]) || /^(?:FAILED|INCOMPLETE)$/i.test(m[4])) continue;
    if (m[3] === '00:00:00:00:00:00' || /^ff:ff:ff:ff:ff:ff$/i.test(m[3])) continue;
    out.push({ ip: m[1], dev: m[2], mac: m[3].toLowerCase(), estado: m[4] || '' });
  }
  return out;
}

/** "ip -o addr": os nomes das interfaces com endereço ("12: tun0    inet 10.7.0.2/32 ..."). */
function lerInterfaces(texto) {
  const out = [];
  for (const l of String(texto || '').split(/\r?\n/)) {
    const m = /^\d+:\s+([\w.@-]+)\s+inet6?\s/.exec(l.trim());
    if (m) { const nome = m[1].split('@')[0]; if (!out.includes(nome)) out.push(nome); }
  }
  return out;
}

/** Alguém se passando pelo roteador: o endereço físico do roteador aparece também para outro IP. */
function suspeitaArp(vizinhos, gateway) {
  if (!gateway) return null;
  const gw = vizinhos.find((v) => v.ip === gateway);
  if (!gw) return null;
  const outros = vizinhos.filter((v) => v.ip !== gateway && v.mac === gw.mac).map((v) => v.ip);
  return outros.length ? { mac: gw.mac, outros } : null;
}

// ---------------------------------------------------------------------------
// Testes de conexão (endereços fixos)
// ---------------------------------------------------------------------------
const URL_204 = 'http://connectivitycheck.gstatic.com/generate_204';
const SITES_TLS = Object.freeze(['www.google.com', 'www.cloudflare.com']);
const CERTIFICADO_ERRADO = new Set(['SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT', 'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_UNTRUSTED', 'CERT_REJECTED', 'HOSTNAME_MISMATCH', 'CERT_SIGNATURE_FAILURE']);
const RELOGIO = new Set(['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID']);

/**
 * O teste do próprio Android ("generate_204"): sem portal e sem ninguém mexendo, a resposta é 204 vazia.
 * @returns {Promise<{ resultado: 'ok'|'portal'|'alterada'|'sem-internet', status?: number, destino?: string }>}
 */
function testarPortal({ get = http.get, prazoMs = 6000 } = {}) {
  return new Promise((resolve) => {
    let fim = false;
    let req = null;
    const terminar = (r) => { if (fim) return; fim = true; clearTimeout(timer); try { if (req) req.destroy(); } catch { /* fechado */ } resolve(r); };
    const timer = setTimeout(() => terminar({ resultado: 'sem-internet', detalhe: 'sem resposta' }), prazoMs);
    try {
      req = get(URL_204, { headers: { 'user-agent': 'gemini-code-protecao' } }, (res) => {
        let corpo = 0;
        res.on('data', (d) => { corpo += d.length; if (corpo > 65536) res.destroy(); });
        res.on('error', () => { /* o fim decide */ });
        res.on('end', () => {
          const status = res.statusCode;
          if (status === 204 && corpo === 0) return terminar({ resultado: 'ok', status });
          if (status >= 300 && status < 400) {
            let destino = '';
            try { destino = new URL(String(res.headers.location || ''), URL_204).host; } catch { /* sem destino */ }
            return terminar({ resultado: 'portal', status, destino });
          }
          terminar({ resultado: status === 200 && corpo > 0 ? 'portal' : 'alterada', status });
        });
        res.on('close', () => terminar({ resultado: 'alterada', status: res.statusCode }));
      });
      req.on('error', (e) => terminar({ resultado: 'sem-internet', detalhe: String((e && e.code) || e) }));
    } catch (e) {
      terminar({ resultado: 'sem-internet', detalhe: String((e && e.message) || e) });
    }
  });
}

function conectarTls(host, { conectar = tls.connect, prazoMs = 7000 } = {}) {
  return new Promise((resolve) => {
    let s = null;
    let fim = false;
    let timer = null;
    const terminar = (r) => { if (fim) return; fim = true; clearTimeout(timer); try { if (s) s.destroy(); } catch { /* fechado */ } resolve(r); };
    timer = setTimeout(() => terminar({ host, resultado: 'sem-resposta' }), prazoMs);
    try {
      s = conectar({ host, port: 443, servername: host }, () => terminar({ host, resultado: s.authorized ? 'ok' : 'certificado', codigo: String(s.authorizationError || '') }));
      s.on('error', (e) => {
        const codigo = String((e && e.code) || '');
        terminar({ host, resultado: CERTIFICADO_ERRADO.has(codigo) ? 'certificado' : RELOGIO.has(codigo) ? 'relogio' : 'sem-resposta', codigo });
      });
    } catch (e) {
      terminar({ host, resultado: 'sem-resposta', codigo: String((e && e.message) || e) });
    }
  });
}

/** As conexões com cadeado chegam inteiras? @returns {Promise<{ resultado: 'ok'|'interceptada'|'relogio'|'sem-internet', sites }>} */
async function testarInterceptacao({ conectar } = {}) {
  const sites = await Promise.all(SITES_TLS.map((h) => conectarTls(h, { conectar })));
  let resultado = 'sem-internet';
  if (sites.some((s) => s.resultado === 'certificado')) resultado = 'interceptada';
  else if (sites.some((s) => s.resultado === 'relogio')) resultado = 'relogio';
  else if (sites.some((s) => s.resultado === 'ok')) resultado = 'ok';
  return { resultado, sites };
}

// ---------------------------------------------------------------------------
// Coletar e avaliar
// ---------------------------------------------------------------------------
/** O Wi-Fi pelo Termux:API (sem adb). */
async function wifiPeloTermux(termux) {
  const info = await termux.rodar('termux-wifi-connectioninfo', [], { prazoMs: 10000 });
  if (!info.ok) return { erro: termux.explicar(info.motivo, { oQue: 'ler o Wi-Fi', permissao: 'localização' }) };
  let j;
  try { j = JSON.parse(info.saida); } catch { return { erro: 'o Termux:API respondeu algo que não entendi.' }; }
  const conectado = String(j.supplicant_state || '').toUpperCase() === 'COMPLETED';
  const bssid = MAC.test(String(j.bssid || '')) && j.bssid !== '02:00:00:00:00:00' ? String(j.bssid).toLowerCase() : null;
  const w = { ligado: true, conectado, ssid: limparSsid(j.ssid), bssid, ip: IPV4.test(String(j.ip || '')) ? j.ip : null, seguranca: null, wps: null };
  if (conectado && bssid) {
    const scan = await termux.rodar('termux-wifi-scaninfo', [], { prazoMs: 15000 });
    if (scan.ok) {
      try {
        const lista = JSON.parse(scan.saida);
        const meu = Array.isArray(lista) ? lista.find((x) => String(x && x.bssid).toLowerCase() === bssid) : null;
        if (meu && typeof meu.capabilities === 'string') { const s = segurancaDasFlags(meu.capabilities); if (s) { w.seguranca = s.tipo; w.wps = s.wps; } }
      } catch { /* sem varredura */ }
    }
  }
  return w;
}

/**
 * Lê a rede. `conexao` (adb) é opcional; sem ela, o Termux:API e as interfaces vistas daqui.
 * @returns {Promise<object>} { pelo, wifi, gateway, vizinhos, arp, vpn, dns, portal, tls }
 */
async function coletarRede({
  conexao = null, termux = require('../termuxApi'), testes = true, testarPortalFn = testarPortal, testarInterceptacaoFn = testarInterceptacao,
  interfacesFn = os.networkInterfaces,
} = {}) {
  const d = { pelo: conexao ? 'adb' : 'local', wifi: null, gateway: null, vizinhos: [], arp: null, vpn: { ativa: false, interfaces: [], app: null, bloqueio: false }, dns: null, portal: null, tls: null };
  if (conexao) {
    const r = await lerScript(conexao.executar, SCRIPT_REDE);
    if (!r.erro) {
      const s = r.secoes;
      const w = lerWifiStatus(s.wifi);
      if (w) {
        if (w.conectado && !w.seguranca && w.ssid) {
          const salva = lerRedesSalvas(s.salvas).find((x) => x.ssid === w.ssid);
          if (salva && salva.seguranca) w.seguranca = salva.seguranca;
        }
        const flags = segurancaDasFlags(flagsDaVarredura(s.varredura, w.bssid));
        if (flags) { w.wps = flags.wps; if (!w.seguranca) w.seguranca = flags.tipo; }
        d.wifi = w;
      }
      const rota = lerRota(s.rota);
      d.gateway = rota.gateway;
      d.interfaceAtual = rota.interface;
      d.vizinhos = lerVizinhos(s.vizinhos);
      d.arp = suspeitaArp(d.vizinhos, d.gateway);
      d.vpn.interfaces = lerInterfaces(s.interfaces).filter((n) => VPN_IF.test(n));
      const app = valorDeSetting(s.vpnapp);
      d.vpn.app = app && PACOTE_OK.test(app) ? app : null;
      d.vpn.bloqueio = valorDeSetting(s.vpnbloqueio) === '1';
    } else d.erroAdb = r.erro;
    d.dns = await dns.lerEstadoDns(conexao.executar);
  }
  // sem o adb, ou um Android em que o adb não fala do Wi-Fi: pelo Termux:API
  if (!d.wifi) {
    const w = await wifiPeloTermux(termux);
    if (w.erro) d.erroWifi = w.erro; else d.wifi = w;
  }
  if (!d.vpn.interfaces.length) {
    try { d.vpn.interfaces = Object.keys(interfacesFn() || {}).filter((n) => VPN_IF.test(n)); } catch { /* sem acesso às interfaces */ }
  }
  d.vpn.ativa = d.vpn.interfaces.length > 0;
  if (testes) {
    d.portal = await testarPortalFn();
    // num portal, as conexões com cadeado são desviadas até o login: o teste diria "interceptada" à toa
    if (d.portal.resultado !== 'portal') d.tls = await testarInterceptacaoFn();
  }
  return d;
}

const COMO_VPN = Object.freeze([
  'VPN no celular: o Android só cria uma VPN por um app de VPN. Escolha um de empresa conhecida, que diga que não',
  'guarda registros do que você faz (ex.: o Proton VPN, que tem plano grátis, ou o app 1.1.1.1 da Cloudflare, o WARP).',
  'Evite VPN grátis desconhecida: algumas vendem o que você faz. Depois de instalar: Configurações > Rede e internet >',
  'VPN > a engrenagem do app > ligue "VPN sempre ativa" e "Bloquear conexões sem VPN".',
  'Mesmo sem VPN: com o DNS privado ligado e sites com cadeado, uma rede aberta já vê bem pouco.',
]);

/** O que a rede significa. @returns {Array} achados */
function avaliarRede(d) {
  const a = [];
  const w = d.wifi;
  const vpn = d.vpn || {};
  if (d.erroWifi && !w) a.push(achado('info', 'Wi-Fi: não deu para ver', d.erroWifi));
  if (w && !w.ligado) a.push(achado('info', 'Wi-Fi desligado: os testes valem para os dados móveis'));
  else if (w && !w.conectado) a.push(achado('info', 'Sem Wi-Fi conectado agora: os testes valem para os dados móveis'));
  else if (w) {
    const nome = w.ssid ? `"${w.ssid}"` : 'atual';
    if (w.seguranca === 'aberta') {
      a.push(vpn.ativa ? achado('info', `Wi-Fi ${nome} é aberto (sem senha), mas a VPN está ligada`, 'O que você faz passa criptografado pela VPN.')
        : achado('atencao', `Wi-Fi ${nome} é aberto (sem senha)`, 'Quem estiver por perto consegue ver o que não é criptografado, e qualquer um pode criar uma rede com o mesmo nome.', 'Para banco e senhas, use os dados móveis ou uma VPN (gemini-code protecao vpn).'));
    } else if (w.seguranca === 'wep') {
      a.push(achado('perigo', `Wi-Fi ${nome} usa WEP`, 'A senha WEP é quebrada em minutos por qualquer um por perto.', 'Se a rede é sua: no roteador, troque para WPA2 ou WPA3. Se não é, use os dados móveis para o que importa.'));
    } else if (w.seguranca === 'owe') {
      a.push(achado('info', `Wi-Fi ${nome} é aberto, mas criptografado (OWE)`, 'Ninguém lê o seu tráfego, mas qualquer um pode entrar na rede.'));
    } else if (w.seguranca) {
      a.push(achado('ok', `Wi-Fi ${nome}: ${Object.prototype.hasOwnProperty.call(NOME_SEGURANCA, w.seguranca) ? NOME_SEGURANCA[w.seguranca] : w.seguranca}`));
    } else {
      a.push(achado('info', `Wi-Fi ${nome}: não deu para ver se tem senha`, d.pelo === 'local' ? 'Com o adb (ou o Termux:API com a localização ligada) dá para ver.' : ''));
    }
    if (w.wps) a.push(achado('info', 'O roteador está com WPS ligado', 'O PIN do WPS é fácil de descobrir: com ele, alguém por perto pega a senha do Wi-Fi.', 'Se o roteador é seu: desligue o WPS na página de configuração dele.'));
  }
  if (d.portal) {
    if (d.portal.resultado === 'portal') a.push(achado('info', `Esta rede pede login numa página${d.portal.destino ? ` (${d.portal.destino})` : ''}`, 'Até você entrar, as conexões são desviadas para lá. Não digite senhas de outras contas nessa página.'));
    else if (d.portal.resultado === 'alterada') a.push(achado('atencao', 'A rede mexeu numa página sem cadeado', `O teste do Android voltou diferente (${d.portal.status || 'sem status'}): a rede altera ou bloqueia o que não é criptografado.`, 'Prefira sites com cadeado e ligue o DNS privado.'));
    else if (d.portal.resultado === 'sem-internet') a.push(achado('info', 'Sem internet agora: os testes de conexão não rodaram'));
  }
  if (d.tls) {
    if (d.tls.resultado === 'interceptada') {
      const codigos = d.tls.sites.filter((s) => s.resultado === 'certificado').map((s) => `${s.host}: ${s.codigo}`).join('; ');
      a.push(achado('perigo', 'Alguém nesta rede está no meio das conexões com cadeado', `O certificado de sites conhecidos não confere (${codigos}).`, 'Saia desta rede agora e não abra banco nem senhas nela. (Em rede de empresa ou escola, pode ser o filtro deles.)'));
    } else if (d.tls.resultado === 'relogio') {
      a.push(achado('atencao', 'Os certificados dos sites parecem vencidos', 'Quase sempre é o relógio do celular errado; às vezes, alguém no meio.', 'Confira a data e a hora: Configurações > Sistema > Data e hora > automático.'));
    } else if (d.tls.resultado === 'ok') a.push(achado('ok', 'As conexões com cadeado chegam inteiras (ninguém no meio)'));
  }
  if (d.arp) {
    a.push(achado('atencao', `Outro aparelho usa o mesmo endereço físico do roteador (${d.arp.outros.join(', ')})`,
      'Pode ser um repetidor de sinal (normal) ou alguém se passando pelo roteador para ver o tráfego (ataque de ARP).', 'Se não há repetidor nessa rede, saia dela; na sua casa, reinicie o roteador e troque a senha do Wi-Fi.'));
  }
  if (d.pelo === 'adb' && d.vizinhos && d.vizinhos.length) a.push(achado('info', `${d.vizinhos.length} aparelho(s) vistos na rede há pouco`, 'Só os que conversaram com o celular recentemente (gemini-code protecao rede --aparelhos mostra a lista).'));
  if (vpn.ativa) a.push(achado('ok', `VPN ligada (${vpn.interfaces.join(', ')})`));
  if (vpn.app) a.push(achado(vpn.bloqueio ? 'ok' : 'info', `VPN sempre ativa: ${vpn.app}${vpn.bloqueio ? ', com o bloqueio "sem VPN, sem internet"' : ''}`));
  else if (!vpn.ativa) a.push(achado('info', 'Sem VPN agora', 'Numa rede de casa com senha isso é normal; numa rede pública, a VPN protege.', 'gemini-code protecao vpn'));
  if (d.dns) a.push(...dns.avaliarDns(d.dns));
  return a;
}

module.exports = {
  SCRIPT_REDE, TIPO_SEGURANCA, NOME_SEGURANCA, URL_204, SITES_TLS, COMO_VPN, VPN_IF,
  limparSsid, segurancaDasFlags, segurancaDaPalavra, lerWifiStatus, lerRedesSalvas, flagsDaVarredura, lerRota, lerVizinhos, lerInterfaces, suspeitaArp,
  testarPortal, conectarTls, testarInterceptacao, wifiPeloTermux, coletarRede, avaliarRede,
};
