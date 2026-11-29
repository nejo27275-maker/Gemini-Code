// src/protecao/aparelho.js (v0.58.0) — o estado de segurança do próprio aparelho: a idade da atualização de segurança,
// o bootloader, root, sistema de teste, depuração ligada, a verificação de apps (Play Protect), a senha de bloqueio e
// a criptografia. Só LÊ: getprop, settings get e dumpsys, por um script fixo.
// Sem adb, lê o que o Termux consegue sozinho (o getprop e a procura do "su"); o resto fica "não deu para ver".
'use strict';

const fs = require('fs');
const { achado, lerGetprop, lerScript, valorDeSetting } = require('./comum');

const LUGARES_DO_SU = Object.freeze(['/system/bin/su', '/system/xbin/su', '/sbin/su', '/su/bin/su', '/system/sbin/su', '/vendor/bin/su',
  '/data/local/xbin/su', '/data/local/bin/su', '/debug_ramdisk/su']);

// tudo fixo: nenhum dado de fora entra aqui
const SCRIPT_APARELHO = [
  'echo @@props; getprop',
  'echo @@adb; settings get global adb_enabled',
  'echo @@adbwifi; settings get global adb_wifi_enabled',
  'echo @@dev; settings get global development_settings_enabled',
  'echo @@verif; settings get global package_verifier_enable',
  'echo @@fontes; settings get secure install_non_market_apps',
  'echo @@lock; dumpsys lock_settings 2>&1 | head -80',
  `echo @@su; for f in ${LUGARES_DO_SU.join(' ')}; do [ -e "$f" ] && echo "$f"; done; true`,
  'echo @@fim',
].join('\n');

/** O tipo de bloqueio de tela pelo "dumpsys lock_settings" (texto ou número). null quando não aparece. */
function lerCredencial(texto) {
  const m = /CredentialType:\s*(-?\w+)/.exec(String(texto || ''));
  if (!m) return null;
  const v = m[1].toUpperCase();
  const nomes = { NONE: 'nenhum', '-1': 'nenhum', PATTERN: 'padrão', 1: 'padrão', PASSWORD: 'senha', 2: 'senha', PIN: 'PIN', 3: 'PIN', PASSWORD_OR_PIN: 'senha ou PIN', 4: 'senha' };
  return nomes[v] || null;
}

/** Quantos meses tem a atualização de segurança ("2026-09-05"). */
function idadeDoPatch(patch, agora = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(patch || '').trim());
  if (!m) return null;
  const meses = (agora.getUTCFullYear() - Number(m[1])) * 12 + (agora.getUTCMonth() - (Number(m[2]) - 1));
  return { data: `${m[3]}/${m[2]}/${m[1]}`, meses: Math.max(0, meses) };
}

/**
 * Lê o aparelho. `executar` (adb) pode faltar: aí só o getprop do próprio Termux (`getpropLocal`) e a procura do su.
 * @returns {Promise<{ props: object, settings: object, credencial: string|null, su: string[], pelo: 'adb'|'local'|'nada' }>}
 */
async function coletarAparelho(executar, { getpropLocal = getpropDoTermux, existe = fs.existsSync } = {}) {
  if (executar) {
    const r = await lerScript(executar, SCRIPT_APARELHO);
    if (!r.erro && r.secoes.props) {
      const s = r.secoes;
      return {
        pelo: 'adb', props: lerGetprop(s.props), credencial: lerCredencial(s.lock),
        su: String(s.su || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => LUGARES_DO_SU.includes(l)),
        settings: { adb: valorDeSetting(s.adb), adbWifi: valorDeSetting(s.adbwifi), dev: valorDeSetting(s.dev), verificacao: valorDeSetting(s.verif), fontes: valorDeSetting(s.fontes) },
      };
    }
  }
  const texto = getpropLocal ? await getpropLocal() : '';
  const props = lerGetprop(texto);
  return { pelo: Object.keys(props).length ? 'local' : 'nada', props, credencial: null, settings: {}, su: LUGARES_DO_SU.filter((f) => { try { return existe(f); } catch { return false; } }) };
}

/** O getprop do próprio celular (Termux): só um programa do sistema, com prazo. '' fora do Android. */
async function getpropDoTermux() {
  if (process.platform !== 'android') return '';
  const p = require('../sandbox').acharProgramaConfiavel('getprop', { locais: ['/system/bin/getprop'] });
  if (!p) return '';
  const r = await require('../processoComPrazo').rodarComPrazo(p, [], { prazoMs: 8000, maxSaida: 1024 * 1024 });
  return r.abriu && !r.prazo ? r.saida : '';
}

/**
 * O que preocupa no aparelho. @returns {{ resumo: string, achados: Array }}
 */
function avaliarAparelho(d, { agora = new Date() } = {}) {
  const p = d.props || {};
  const s = d.settings || {};
  const achados = [];
  const modelo = [p['ro.product.manufacturer'] || p['ro.product.brand'], p['ro.product.model']].filter(Boolean).join(' ');
  const versao = p['ro.build.version.release'] ? `Android ${p['ro.build.version.release']}${p['ro.build.version.sdk'] ? ` (API ${p['ro.build.version.sdk']})` : ''}` : '';
  const resumo = [modelo, versao].filter(Boolean).join(', ') || 'aparelho sem identificação';
  if (d.pelo === 'nada') {
    achados.push(achado('info', 'Não deu para ler o aparelho', 'Sem o adb e fora do Android, as configurações do celular não aparecem.', 'Ligue a depuração por Wi-Fi e conecte o adb (gemini-code protecao ajuda).'));
    return { resumo, achados };
  }

  // a atualização de segurança: é a melhor medida de "o sistema tem as correções conhecidas"
  const patch = idadeDoPatch(p['ro.build.version.security_patch'], agora);
  if (!patch) achados.push(achado('info', 'Atualização de segurança: não informada'));
  else if (patch.meses > 12) achados.push(achado('perigo', `Atualização de segurança de ${patch.data}: mais de um ano sem correções`, 'Falhas conhecidas desse período estão abertas, e golpes as usam.', 'Configurações > Sistema > Atualização do sistema. Se o fabricante parou de atualizar, considere trocar de aparelho para usar banco e documentos.'));
  else if (patch.meses > 3) achados.push(achado('atencao', `Atualização de segurança de ${patch.data} (${patch.meses} meses)`, '', 'Configurações > Sistema > Atualização do sistema (e Atualização do Google Play).'));
  else achados.push(achado('ok', `Atualização de segurança de ${patch.data}`));

  // o bootloader e a verificação do sistema
  const boot = String(p['ro.boot.verifiedbootstate'] || '').toLowerCase();
  const desbloqueado = boot === 'orange' || p['ro.boot.flash.locked'] === '0' || String(p['ro.boot.vbmeta.device_state'] || '').toLowerCase() === 'unlocked';
  if (boot === 'red') achados.push(achado('perigo', 'O sistema não passou na verificação de inicialização', 'O próprio aparelho diz que o sistema pode ter sido alterado.', 'Leve a uma assistência autorizada ou reinstale o sistema oficial.'));
  else if (desbloqueado) achados.push(achado('atencao', 'Bootloader desbloqueado', 'Quem pegar o celular pode trocar o sistema por outro, e a verificação de inicialização fica desligada.', 'Se não foi você que desbloqueou, procure uma assistência autorizada.'));
  else if (boot === 'yellow') achados.push(achado('atencao', 'Sistema com chave própria (verificação amarela)', 'É normal em sistemas alternativos (ex.: GrapheneOS); estranho num celular comum.'));

  if (d.su && d.su.length) achados.push(achado('atencao', 'Aparelho com root', `Achei o "su" em ${d.su.join(', ')}.`, 'Um app com root passa por cima de todas as proteções: só dê root a apps em que você confia muito. Se você não fez root, isso é grave: leve a uma assistência.'));
  const tipo = p['ro.build.type'];
  if (p['ro.debuggable'] === '1' || (tipo && tipo !== 'user')) achados.push(achado('atencao', `Sistema de teste (${tipo || 'depurável'})`, 'Sistemas de teste deixam mais portas abertas que o sistema de loja.'));
  if (/test-keys/.test(String(p['ro.build.tags'] || ''))) achados.push(achado('atencao', 'Sistema assinado com chaves de teste', 'Não é o sistema oficial do fabricante.'));
  if (String(p['ro.crypto.state'] || '') === 'unencrypted') achados.push(achado('perigo', 'Armazenamento sem criptografia', 'Quem pegar o celular consegue ler os arquivos.', 'Configurações > Segurança > Criptografia (num aparelho atual, ela é obrigatória: confira se o sistema é oficial).'));

  // a senha de bloqueio
  if (d.credencial === 'nenhum') achados.push(achado('perigo', 'Sem senha, PIN ou padrão de bloqueio', 'Quem pegar o celular entra no WhatsApp, no banco e nos e-mails.', 'Configurações > Segurança > Bloqueio de tela: use um PIN de 6 dígitos ou senha (e a digital, se quiser).'));
  else if (d.credencial === 'padrão') achados.push(achado('info', 'Bloqueio por padrão (desenho)', 'O desenho é fácil de ver por cima do ombro e deixa marca na tela.', 'Prefira um PIN de 6 dígitos ou uma senha.'));
  else if (d.credencial) achados.push(achado('ok', `Bloqueio de tela: ${d.credencial}`));

  // depuração e verificação de apps (só pelo adb)
  if (s.adb === '1') achados.push(achado('atencao', 'Depuração USB ligada', 'Num computador que você autorizou, dá para controlar o celular pelo cabo.', 'Desligue quando não usar: Opções do desenvolvedor > Depuração USB.'));
  if (s.adbWifi === '1') achados.push(achado('info', 'Depuração por Wi-Fi ligada', 'É por ela que esta proteção olha os apps. Ela exige pareamento com código e desliga sozinha quando você troca de rede.', 'Quando terminar: Opções do desenvolvedor > Depuração por Wi-Fi > desligar.'));
  if (s.verificacao === '0') achados.push(achado('atencao', 'Verificação de apps (Play Protect) desligada', 'Apps perigosos conhecidos deixam de ser avisados.', 'Play Store > foto do perfil > Play Protect > Configurações > ligar "Verificar apps".'));
  if (s.fontes === '1') achados.push(achado('atencao', 'Instalação de apps de "fontes desconhecidas" liberada para tudo', '', 'Configurações > Segurança > desligue "Fontes desconhecidas".'));
  return { resumo, achados };
}

module.exports = { SCRIPT_APARELHO, LUGARES_DO_SU, lerCredencial, idadeDoPatch, coletarAparelho, getpropDoTermux, avaliarAparelho };
