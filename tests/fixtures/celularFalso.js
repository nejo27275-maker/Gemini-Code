'use strict';
// v0.58.0: um celular Android de mentira para os testes da proteção (tests/protecao.test.js). Fica atrás do adb falso
// (tests/fixtures/adbFalso.js): pm, appops, settings, dumpsys, cmd, ip e ping guardam estado numa pasta e anotam cada
// comando que o "aparelho" executou. O adb falso junta os argumentos sem escapar, como o real.
const fs = require('fs');
const path = require('path');
const { criarAdbFalso } = require('./adbFalso');

const MALWARE = 'com.atualiza.seguranca';
const DEVICE_POLICY = [
  'Current Device Policy Manager state:',
  '  Immutable state:',
  '    mHasFeature=true',
  '  Enabled Device Admins (User 0, provisioningState: 0):',
  `    ${MALWARE}/.Admin$Receptor:`,
  '      uid=10234',
  '      testOnlyAdmin=false',
  '      policies:',
  '        force-lock',
  '        wipe-data',
  '        reset-password',
  '      passwordQuality=0x0',
  '    com.google.android.gms/com.google.android.gms.mdm.receivers.MdmDeviceAdminReceiver:',
  '      uid=10150',
  '      testOnlyAdmin=false',
  '      policies:',
  '        wipe-data',
  '        force-lock',
  '    mPasswordOwner=-1',
  '  Stats:',
  '    lastSecurityLogRetrieval=-1',
].join('\n');

const DONO = [
  '  Device Owner: ',
  '    admin=ComponentInfo{com.empresa.mdm/com.empresa.mdm.Receiver}',
  '    name=',
  '    package=com.empresa.mdm',
  '    isOrganizationOwnedDevice=true',
  '    User ID: 0',
  '',
  '  Profile Owner (User 10): ',
  '    admin=ComponentInfo{com.trabalho.app/com.trabalho.app.Admin}',
  '    name=',
  '    package=com.trabalho.app',
].join('\n');

const WIFI_ABERTO = [
  'Wifi is enabled',
  'Wifi scanning is always available',
  '==== Primary ClientModeManager instance ====',
  'Wifi is connected to "Cafe Gratis"',
  'WifiInfo: SSID: "Cafe Gratis", BSSID: 9c:53:22:aa:bb:cc, MAC: 02:00:00:00:00:00, IP: /192.168.0.10, Security type: 0, Supplicant state: COMPLETED, Wi-Fi standard: 5, RSSI: -55, Link speed: 433Mbps, Frequency: 5180MHz, Net ID: 3',
].join('\n');
const VARREDURA = [
  '    BSSID              Frequency      RSSI           Age(sec)     SSID                                 Flags',
  '  9c:53:22:aa:bb:cc       5180        -55            1.2          Cafe Gratis                          [ESS][WPS]',
  '  10:20:30:40:50:60       2412        -70            3.0          Vizinho                              [WPA2-PSK-CCMP][RSN-PSK-CCMP][ESS]',
].join('\n');
const VIZINHOS = [
  '192.168.0.1 dev wlan0 lladdr aa:bb:cc:dd:ee:01 REACHABLE',
  '192.168.0.66 dev wlan0 lladdr aa:bb:cc:dd:ee:01 STALE',
  '192.168.0.20 dev wlan0 lladdr 11:22:33:44:55:66 STALE',
  '192.168.0.99 dev wlan0  FAILED',
  'fe80::1 dev wlan0 lladdr aa:bb:cc:dd:ee:01 router STALE',
].join('\n');

function criarCelularFalso({ comum = require('../../src/protecao/comum') } = {}) {
  const FAKE = criarAdbFalso();
  const E = path.join(FAKE.DIR, 'estado');
  fs.mkdirSync(E);
  const STUBS = FAKE.env.ADB_STUBS;
  const REGISTRA = 'printf \'%s\' "${0##*/}" >> "$LOG"; for x in "$@"; do printf \'\\t%s\' "$x" >> "$LOG"; done; printf \'\\n\' >> "$LOG"';
  const FUNCOES = [
    'ler() { [ -f "$1" ] || return 0; while IFS= read -r l || [ -n "$l" ]; do printf \'%s\\n\' "$l"; done < "$1"; }',
    'tem() { [ -f "$1" ] || return 1; while IFS= read -r l || [ -n "$l" ]; do [ "$l" = "$2" ] && return 0; done < "$1"; return 1; }',
    'tirar() { [ -f "$1" ] || return 0; novo=""; while IFS= read -r l || [ -n "$l" ]; do [ "$l" = "$2" ] || novo="$novo$l\n"; done < "$1"; printf "%b" "$novo" > "$1"; }',
  ].join('\n');
  const stub = (nome, corpo, { registrar = true } = {}) => {
    fs.writeFileSync(path.join(STUBS, nome), `#!/bin/sh\n${registrar ? REGISTRA : ''}\nE='${E}'\n${FUNCOES}\n${corpo}\n`);
    fs.chmodSync(path.join(STUBS, nome), 0o755);
  };
  // no Windows quem roda é o sh do Git, que tem o /usr/bin dele
  const real = (prog) => (process.platform === 'win32' ? `/usr/bin/${prog}` : ['/usr/bin', '/bin'].map((d) => path.join(d, prog)).find((x) => fs.existsSync(x)));
  stub('sh', `exec /bin/sh "$@"`, { registrar: false });
  stub('head', `exec ${real('head')} "$@"`, { registrar: false });
  stub('grep', `exec ${real('grep')} "$@"`, { registrar: false });
  stub('pm', `case "$*" in
    "list packages -3 -i") [ -f "$E/terceiros" ] && while IFS=' ' read -r pac inst || [ -n "$pac" ]; do [ -n "$pac" ] && printf 'package:%s  installer=%s\\n' "$pac" "$inst"; done < "$E/terceiros"; exit 0 ;;
    "list packages -d") [ -f "$E/desativados" ] && while IFS= read -r l || [ -n "$l" ]; do [ -n "$l" ] && printf 'package:%s\\n' "$l"; done < "$E/desativados"; exit 0 ;;
  esac
  case "$1" in
    disable-user) printf '%s\\n' "$4" >> "$E/desativados"; printf 'Package %s new state: disabled-user\\n' "$4" ;;
    enable) tirar "$E/desativados" "$2"; printf 'Package %s new state: enabled\\n' "$2" ;;
    suspend) printf 'Package %s new suspended state: true\\n' "$4" ;;
    unsuspend) printf 'Package %s new suspended state: false\\n' "$4" ;;
    uninstall)
      if tem "$E/admins-ativos" "$2"; then printf 'Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]\\n'; exit 1; fi
      novo=''; while IFS=' ' read -r pac inst || [ -n "$pac" ]; do [ "$pac" = "$2" ] || novo="$novo$pac $inst\\n"; done < "$E/terceiros"; printf "%b" "$novo" > "$E/terceiros"; printf 'Success\\n' ;;
    path) printf 'package:/data/app/~~abc==/%s-xyz==/base.apk\\n' "$2" ;;
  esac`);
  stub('appops', `case "$1" in
    query-op) if [ -s "$E/op.$2" ]; then ler "$E/op.$2"; else printf 'No operations.\\n'; fi ;;
    set) if [ "$4" = deny ] || [ "$4" = ignore ]; then tirar "$E/op.$3" "$2"; else printf '%s\\n' "$2" >> "$E/op.$3"; fi ;;
    get) for f in "$E"/op.*; do [ -f "$f" ] || continue; if tem "$f" "$2"; then printf '%s: allow; time=+1h2m ago\\n' "\${f##*/op.}"; fi; done ;;
  esac`);
  stub('settings', `arq="$E/$2.$3"
  case "$1" in
    get) if [ -s "$arq" ]; then ler "$arq"; else printf 'null\\n'; fi ;;
    put) printf '%s' "$4" > "$arq" ;;
    delete) printf '' > "$arq"; printf 'Deleted 1 rows\\n' ;;
  esac`);
  stub('dumpsys', `case "$1" in
    device_policy) ler "$E/device_policy" ;;
    lock_settings) printf 'User State:\\n  User 0\\n    Quality: 131072\\n    CredentialType: Pin\\n' ;;
    connectivity)
      modo=$(ler "$E/global.private_dns_mode"); spec=$(ler "$E/global.private_dns_specifier")
      if [ "$modo" = hostname ]; then
        if [ -f "$E/dns-quebrado" ]; then printf '  LinkProperties{InterfaceName: wlan0 UsePrivateDns: true PrivateDnsServerName: %s Domains: null}\\n' "$spec"
        else printf '  LinkProperties{InterfaceName: wlan0 UsePrivateDns: true PrivateDnsServerName: %s ValidatedPrivateDnsAddresses: [/94.140.14.15,/94.140.15.16] Domains: null}\\n' "$spec"; fi
      else printf '  LinkProperties{InterfaceName: wlan0 DnsAddresses: [/192.168.0.1] UsePrivateDns: false}\\n'; fi ;;
    package) printf 'Packages:\\n  Package [%s] (8a1c2d):\\n    userId=10234\\n    versionName=2.1\\n    targetSdk=29\\n    firstInstallTime=2026-11-15 09:12:01\\n    lastUpdateTime=2026-11-15 09:12:01\\n    installerPackageName=com.google.android.packageinstaller\\n    initiatingPackageName=com.whatsapp\\n    install permissions:\\n      android.permission.INTERNET: granted=true\\n    User 0: ceDataInode=1 installed=true\\n      runtime permissions:\\n        android.permission.READ_SMS: granted=true, flags=[ USER_SET ]\\n        android.permission.CAMERA: granted=false, flags=[ ]\\n\\n  Package [outro.pacote] (1):\\n    versionName=9\\n' "$2" ;;
  esac`);
  stub('cmd', `case "$1 $2" in
    "role get-role-holders") case "$3" in *SMS) printf 'com.google.android.apps.messaging\\n' ;; *HOME) printf 'com.google.android.apps.nexuslauncher\\n' ;; esac ;;
    "package query-activities") ler "$E/icones" ;;
    "notification disallow_listener") arq="$E/secure.enabled_notification_listeners"; atual=$(ler "$arq"); novo=''; IFS=':'; set -f; for c in $atual; do [ "$c" = "$3" ] || novo="\${novo:+$novo:}$c"; done; printf '%s' "$novo" > "$arq" ;;
    "wifi status") ler "$E/wifi-status" ;;
    "wifi list-networks") ler "$E/wifi-salvas" ;;
    "wifi list-scan-results") ler "$E/wifi-varredura" ;;
  esac`);
  stub('ime', `case "$1" in
    set) printf 'Input method %s selected for user #0\\n' "$2" ;;
    disable) printf 'Input method %s: now disabled for user #0\\n' "$2" ;;
    reset) printf 'Reset\\n' ;;
  esac`);
  stub('am', `case "$1" in start) printf 'Starting: Intent { %s }\\n' "$*" ;; esac`);
  stub('ip', `case "$*" in
    "route get 8.8.8.8") printf '8.8.8.8 via 192.168.0.1 dev wlan0 table 1021 src 192.168.0.10 uid 2000\\n    cache\\n' ;;
    neigh) ler "$E/neigh" ;;
    "-o addr") ler "$E/ifaces" ;;
  esac`);
  stub('ping', `for a; do alvo="$a"; done
  modo=$(ler "$E/global.private_dns_mode"); spec=$(ler "$E/global.private_dns_specifier")
  if [ "$modo" = hostname ] && [ -f "$E/dns-quebrado" ]; then printf 'ping: unknown host %s\\n' "$alvo"; exit 2; fi
  if [ "$alvo" = ad.doubleclick.net ] && [ "$modo" = hostname ]; then case "$spec" in *adguard*) printf 'PING ad.doubleclick.net (0.0.0.0) 56(84) bytes of data.\\n'; exit 1 ;; esac; fi
  printf 'PING %s (142.250.78.14) 56(84) bytes of data.\\n64 bytes from 142.250.78.14: icmp_seq=1 ttl=117 time=12.3 ms\\n' "$alvo"`);
  stub('getprop', `printf '[ro.product.manufacturer]: [samsung]\\n[ro.product.model]: [SM-A155M]\\n[ro.build.version.release]: [14]\\n[ro.build.version.sdk]: [34]\\n[ro.build.version.security_patch]: [2026-09-01]\\n[ro.boot.verifiedbootstate]: [green]\\n[ro.boot.flash.locked]: [1]\\n[ro.build.type]: [user]\\n[ro.build.tags]: [release-keys]\\n[ro.debuggable]: [0]\\n[ro.crypto.state]: [encrypted]\\n'`);
  stub('stat', `printf '123456\\n'`);

  function reiniciar() {
    for (const f of fs.readdirSync(E)) fs.rmSync(path.join(E, f), { force: true });
    const w = (nome, txt) => fs.writeFileSync(path.join(E, nome), txt);
    w('terceiros', [`com.whatsapp com.android.vending`, `com.termux org.fdroid.fdroid`, `${MALWARE} com.google.android.packageinstaller`,
      'com.bitwarden.x8 com.android.vending', 'com.anydesk.anydeskandroid com.android.vending', ''].join('\n'));
    w('op.SYSTEM_ALERT_WINDOW', `${MALWARE}\ncom.bitwarden.x8\n`);
    w('op.REQUEST_INSTALL_PACKAGES', `${MALWARE}\n`);
    w('secure.enabled_accessibility_services', `${MALWARE}/${MALWARE}.Servico:com.bitwarden.x8/com.x8.Accessibility$Svc`);
    w('secure.enabled_notification_listeners', `${MALWARE}/.Leitor:com.google.android.gms/.Notif`);
    w('secure.default_input_method', 'com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME');
    w('secure.enabled_input_methods', `com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME;-921088104:${MALWARE}/.Teclado`);
    w('icones', 'com.whatsapp/.Main\ncom.termux/.app.TermuxActivity\ncom.bitwarden.x8/.MainActivity\ncom.anydesk.anydeskandroid/.MainActivity\n');
    w('device_policy', DEVICE_POLICY);
    w('admins-ativos', `${MALWARE}\n`);
    w('wifi-status', WIFI_ABERTO);
    w('wifi-varredura', VARREDURA);
    w('wifi-salvas', 'Network Id      SSID                         Security type\n3            "Cafe Gratis"                 open\n');
    w('neigh', VIZINHOS);
    w('ifaces', '1: lo    inet 127.0.0.1/8 scope host lo\n30: wlan0    inet 192.168.0.10/24 brd 192.168.0.255 scope global wlan0\n');
    FAKE.limpar();
  }
  const estado = (nome) => (fs.existsSync(path.join(E, nome)) ? fs.readFileSync(path.join(E, nome), 'utf8') : null);
  const conectar = () => comum.conectarAparelho({ cfg: { adbPath: FAKE.WRAP }, plataforma: 'linux' });
  /** Os comandos que o "aparelho" executou, como texto ("appops set com.x SYSTEM_ALERT_WINDOW deny"). */
  const executados = () => FAKE.noAparelho().map((c) => c.join(' '));
  const MUDANCAS = /^(?:settings (?:put|delete)|appops set|pm (?:disable-user|enable|suspend|unsuspend|uninstall)|am (?:force-stop|start)|ime (?:set|disable|reset)|cmd notification)/;
  return { FAKE, E, reiniciar, estado, conectar, executados, MUDANCAS };
}

module.exports = { criarCelularFalso, MALWARE, DEVICE_POLICY, DONO, WIFI_ABERTO, VARREDURA, VIZINHOS };
