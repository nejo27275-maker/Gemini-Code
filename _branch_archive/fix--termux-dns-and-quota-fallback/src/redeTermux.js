'use strict';

// No Termux, o Node pode preferir endereços IPv6 que não conseguem completar
// a conexão em algumas redes móveis. O usuário confirmou que ipv4first corrige
// o fetch para a API Gemini; aplique a preferência automaticamente, só no Termux.
const dns = require('node:dns');

function ehTermux({ env = process.env, platform = process.platform } = {}) {
  const prefix = typeof env.PREFIX === 'string' ? env.PREFIX : '';
  const sinalTermux = /(?:^|\/)com\.termux\/files\/usr\/?$/.test(prefix)
    || Boolean(env.TERMUX_VERSION)
    || Boolean(env.TERMUX_APK_RELEASE);
  return (platform === 'linux' || platform === 'android') && sinalTermux;
}

/**
 * Configura IPv4 primeiro no processo atual do Termux.
 * @returns {boolean} true quando a preferência foi aplicada.
 */
function ajustarDnsTermux({ env = process.env, platform = process.platform, moduloDns = dns } = {}) {
  if (!ehTermux({ env, platform }) || typeof moduloDns.setDefaultResultOrder !== 'function') return false;
  try {
    moduloDns.setDefaultResultOrder('ipv4first');
    return true;
  } catch {
    return false;
  }
}

module.exports = { ehTermux, ajustarDnsTermux };
