'use strict';
// conexao.js (v0.107.0) — a conexão com a IA fica aberta entre um pedido e outro.
// O fetch do Node fecha uma conexão parada depois de 4 segundos. Cada mensagem (e cada passo do agente depois de uma
// ferramenta mais demorada) abria outra, com 2 a 3 idas e voltas a mais antes da primeira palavra. Aqui ela espera
// MANTER_MS, e `esquentar` abre a conexão enquanto a pessoa ainda está escrevendo.
//   - Só a conexão: o "esquentar" é um HEAD na raiz do endereço oficial, sem chave, sem texto e sem nada da conversa.
//     Nunca no modo solo nem quando quem responde é um modelo local.
//   - MANTER_MS é curto de propósito: no celular, uma conexão parada por muito tempo pode morrer sem avisar (a troca do
//     Wi-Fi pela rede do chip). Se os endereços do aparelho mudaram desde o último uso, as conexões antigas não são usadas.
//   - O Node não tem uma opção pública para isso sem a biblioteca "undici". Ele guarda o despachante do fetch num símbolo
//     conhecido dela: sem ele nesta versão do Node, ou com outro no lugar (um proxy), tudo segue no padrão.
const os = require('os');

const MANTER_MS = 20000;
const DE_NOVO_MS = 12000; // o "esquentar" se repete, enquanto a pessoa escreve, antes de a conexão fechar
const PRAZO_ESQUENTAR_MS = 8000;
// o do Node 26 (undici 8) é o "2"; nele o "1" é só um adaptador para bibliotecas antigas
const SIMBOLOS = ['undici.globalDispatcher.2', 'undici.globalDispatcher.1'].map((s) => Symbol.for(s));
const GEMINI = 'https://generativelanguage.googleapis.com/';

let nosso = null;
let redeDoNosso = '';
/** Os endereços de rede deste aparelho agora (trocou de rede, trocou o texto). '' quando o sistema não deixa ver. */
function redeDeAgora() {
  try {
    return Object.values(os.networkInterfaces()).flat().filter((i) => i && !i.internal).map((i) => i.address).sort().join(' ');
  } catch { return ''; }
}
/** O despachante que mantém as conexões (undefined = o padrão do Node). */
function despachante() {
  try {
    new Headers(); // o Node só carrega o undici (e o símbolo) no primeiro uso
    const padrao = SIMBOLOS.map((s) => globalThis[s]).find(Boolean);
    const Agente = padrao && padrao.constructor;
    if (typeof Agente !== 'function' || Agente.name !== 'Agent') return undefined;
    const rede = redeDeAgora();
    if (nosso && rede !== redeDoNosso) { nosso.close().catch(() => {}); nosso = null; } // o que está no ar termina
    if (!nosso) { nosso = new Agente({ keepAliveTimeout: MANTER_MS }); redeDoNosso = rede; }
    return nosso;
  } catch { return undefined; }
}
/** As opções de um fetch, usando as conexões mantidas. */
function comConexao(init = {}) {
  const dispatcher = despachante();
  return dispatcher ? { ...init, dispatcher } : init;
}

/**
 * O endereço de quem responde uma conversa; '' quando não há o que adiantar: um modelo local, o modo solo, um endereço da
 * própria pessoa ou uma IA sem chave.
 */
function destino({ cfg, modelName } = {}) {
  const c = cfg || require('./config').loadConfig();
  const { provider } = require('./provider').escolher({ cfg: c, modelName, history: [] });
  if (provider === 'gemini') return c.apiKey ? GEMINI : '';
  const ias = require('./ias');
  return ias.existe(provider) && ias.chaveDe(provider, c) ? `${new URL(ias.baseDe(provider)).origin}/` : '';
}
let quando = 0;
/** Abre (ou mantém) a conexão com quem vai responder. Nunca falha nem espera: é só um adiantamento. */
function esquentar(conversa = {}) {
  if (Date.now() - quando < DE_NOVO_MS) return false;
  quando = Date.now();
  try {
    const onde = destino(conversa);
    if (!onde || !despachante()) return false;
    fetch(onde, comConexao({ method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(PRAZO_ESQUENTAR_MS) }))
      .then((r) => (r.body ? r.body.cancel() : undefined)).catch(() => { /* sem rede agora: o pedido de verdade diz o que houve */ });
    return true;
  } catch { return false; }
}

module.exports = { MANTER_MS, DE_NOVO_MS, GEMINI, SIMBOLOS, comConexao, destino, esquentar, _esquecer: () => { quando = 0; } };
