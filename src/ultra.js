'use strict';
// src/ultra.js (v0.73.0) — o modo Ultra: o modelo mais forte que a chave enxerga (o "pro" mais novo da lista do
// Google, escolhido como na versão web: src/web/publico/web-nucleo.js) e o pensamento no máximo. Sem cota para ele
// ("limit: 0", comum no plano grátis) ou com a cota do dia dele acabada (v0.83.0), roda de novo com o modelo de sempre,
// ainda pensando no máximo, e avisa.
// Fora do Gemini (só o modelo local, ou a nuvem OpenAI), o Ultra é só o pensamento no máximo.
//   config modeloUltra: '' (o automático) ou um nome gemini-... (gemini-code config set-modelo-ultra).
const W = require('./web/publico/web-nucleo');

let guardado = null; // { em, nome } — a lista do Google, lida no máximo uma vez por dia
const DIA_MS = 24 * 60 * 60 * 1000;

/** O nome do modelo Ultra para esta config, ou null (sem Gemini: só o pensamento no máximo). */
async function modeloUltra(cfg, { listar = () => require('./gemini').listarModelos(), agora = Date.now } = {}) {
  if (!cfg || require('./solo').ativo(cfg)) return null;
  const provedor = cfg.provider || 'hybrid';
  if (!['hybrid', 'gemini'].includes(provedor) || (provedor === 'hybrid' && cfg.hybridCloud === 'openai') || !cfg.apiKey) return null;
  if (typeof cfg.modeloUltra === 'string' && W.MODELO_OK.test(cfg.modeloUltra)) return cfg.modeloUltra;
  if (guardado && agora() - guardado.em < DIA_MS) return guardado.nome;
  const lista = await listar();
  const escolha = W.escolherModelos((Array.isArray(lista) ? lista : []).map((m) => ({ name: `models/${m && m.name}`, supportedGenerationMethods: ['generateContent'] })));
  guardado = { em: agora(), nome: escolha.ultra };
  return escolha.ultra;
}

/** O erro é o "limit: 0" do Google (o modelo não tem cota nesta chave)? */
const semCota = (e) => /limit:\s*0\b/i.test(String((e && e.message) || ''));
/** v0.83.0: o erro é a cota do dia que acabou (o plano grátis dá poucos pedidos por dia ao "pro")? */
const cotaDoDia = (e) => Boolean(e && (e.cotaDoDia || e.motivoGoogle === 'cota-do-dia'));

/**
 * Roda com o pro; sem cota para ele (e sem nada mostrado ainda, e sem ninguém ter parado), roda com o de sempre.
 * `rodar(modelo)` faz o pedido (modelo undefined = o roteador escolhe).
 */
async function rodarUltra({ pro, padrao, rodar, emitiu = () => false, parado = () => false, avisar = () => {} }) {
  if (!pro) return rodar(padrao);
  try {
    return await rodar(pro);
  } catch (e) {
    if (!(semCota(e) || cotaDoDia(e)) || emitiu() || parado()) throw e;
    avisar(cotaDoDia(e) && !semCota(e)
      ? `A cota do dia do ${pro} acabou: usei o modelo de sempre, pensando no máximo.`
      : `O ${pro} não tem cota na sua chave (o plano grátis não inclui): usei o modelo de sempre, pensando no máximo.`);
    return rodar(padrao);
  }
}

/** Para os testes: esquece a lista guardada. */
function _esquecer() { guardado = null; }

module.exports = { modeloUltra, rodarUltra, semCota, cotaDoDia, _esquecer };
