'use strict';
// src/ultra.js (v0.73.0) — o modo Ultra: o modelo mais forte, pensando no máximo. Qual é (v0.107.0): o que a pessoa
// escolheu para o Ultra, entre todos os modelos de resposta que ela tem (src/escolhaDeModelo.js: um Gemini da chave, um
// modelo de outra IA ou um local); sem escolha, o "pro" mais novo que a chave do Gemini enxerga (escolhido como na versão
// web: src/web/publico/web-nucleo.js); e para quem usa outra IA no Normal, a mesma, só pensando no máximo.
// Quando ele não pode responder (sem cota, "limit: 0", comum no plano grátis; a cota do dia acabada, v0.83.0; a conta da
// outra IA sem crédito, a chave recusada ou o modelo que sumiu), roda de novo com o de sempre, ainda pensando no máximo, e
// avisa.
//   config modeloUltra: '' (o automático), um nome gemini-... ou ID:MODELO (gemini-code modelos ultra NOME).
const W = require('./web/publico/web-nucleo');
const E = require('./escolhaDeModelo');
const MN = require('./site/publico/modelos-nucleo');

let guardado = null; // { em, chave, nome } — a lista do Google, lida no máximo uma vez por dia
const DIA_MS = 24 * 60 * 60 * 1000;

/** A escolha da pessoa no nome que o roteador entende (src/provider.js escolher). */
async function paraORoteador(e, cfg) {
  if (e.ia === 'gemini') return e.modelo;
  if (e.ia === 'llamacpp') return '@local';
  if (e.ia === 'code-ia') return '@codeia';
  if (e.modelo) return `${e.ia}:${e.modelo}`;
  if (E.ehLocal(e.ia)) return `${e.ia}:`;
  // "o de sempre" desta IA é o da tabela (ou o mais novo da lista), e não o que ela usa no Normal
  try { return `${e.ia}:${await require('./ias').resolverModelo(e.ia, { cfg: { ...cfg, iaModelos: undefined } })}`; } catch { return `@${e.ia}`; }
}

/**
 * O modelo do Ultra para esta config, como o roteador entende, ou null (só o pensamento no máximo). `comOutraIa`: a conversa
 * já é com outra IA (o /ia do chat do terminal): o automático fica com ela.
 */
async function modeloUltra(cfg, { listar = () => require('./gemini').listarModelos(), agora = Date.now, comOutraIa = false } = {}) {
  if (!cfg || require('./solo').ativo(cfg)) return null;
  const e = E.escolhaDoUltra(cfg);
  if (e && (e.ia !== 'gemini' || cfg.apiKey)) return paraORoteador(e, cfg);
  // v0.100.0: com outra IA (src/ias.js) ou a API OpenAI como nuvem, o Ultra é só o pensamento no máximo
  if (comOutraIa || !cfg.apiKey || !E.ultraDoGemini(cfg)) return null;
  const pronto = proConhecido(cfg, agora);
  if (pronto) return pronto;
  const lista = await listar();
  return lembrarLista(cfg, (Array.isArray(lista) ? lista : []).map((m) => m && m.name), agora);
}
/** O "pro" mais novo destes nomes (a lista da chave, lida aqui ou pela janela "Quem responde"), guardado por um dia. */
function lembrarLista(cfg, nomes, agora = Date.now) {
  const { ultra } = W.escolherModelos(nomes.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: ['generateContent'] })));
  guardado = { em: agora(), chave: cfg.apiKey, nome: ultra };
  return ultra;
}
/** O "pro" mais novo desta chave, se a lista já foi lida hoje ('' = ainda não): para mostrar sem ir à rede. */
function proConhecido(cfg, agora = Date.now) {
  return guardado && cfg && guardado.chave === cfg.apiKey && agora() - guardado.em < DIA_MS ? guardado.nome : '';
}

/**
 * Quem vai responder no Ultra, só para abrir a conexão antes (src/conexao.js): um nome que o roteador entende, sem ir à
 * rede, ou '' (o automático: o mesmo endereço do Normal).
 */
function quemNoUltra(cfg) {
  const e = E.escolhaDoUltra(cfg);
  if (!e) return '';
  return e.ia === 'gemini' ? e.modelo : E.ehLocal(e.ia) ? '@local' : `@${e.ia}`;
}

/** O erro é o "limit: 0" do Google (o modelo não tem cota nesta chave)? */
const semCota = (e) => /limit:\s*0\b/i.test(String((e && e.message) || ''));
/** v0.83.0: o erro é a cota do dia que acabou (o plano grátis dá poucos pedidos por dia ao "pro")? */
const cotaDoDia = (e) => Boolean(e && (e.cotaDoDia || e.motivoGoogle === 'cota-do-dia'));
/** v0.107.0: por que o modelo de outra IA não pode responder agora ('' = não é um desses casos: o erro sobe). */
function outraIaNaoPode(pro, e) {
  if (!e || typeof pro !== 'string' || MN.GEMINI_OK.test(pro)) return '';
  if (e.limiteDeGasto) return 'a conta chegou ao limite de gasto do mês';
  if (e.semCredito || e.status === 402) return 'a conta está sem crédito';
  if (e.status === 401 || e.status === 403) return 'a chave não foi aceita';
  if (e.status === 404) return 'esse modelo não existe mais na sua conta';
  return '';
}
/** Roda neste aparelho ("@local", "@codeia", "ollama:qwen3:4b")? Não há chave nem conta que possa faltar. */
const ehLocal = (pro) => /^@(?:local|codeia)$/.test(pro) || E.ehLocal(pro.replace(/:.*$/, ''));
/** O nome para a pessoa: "Claude Opus 9", "gemini-3.6-pro" fica como está (é o nome que ela vê na lista do Google). */
const comoChamar = (pro) => (MN.GEMINI_OK.test(pro) ? pro : pro === '@local' ? 'modelo local' : pro === '@codeia' ? 'code-ia'
  : pro.startsWith('ollama:') ? pro.slice(7) || 'Ollama' : MN.nomeLegivel(pro.replace(/^@/, '').replace(/^[a-z0-9-]+:/, '')) || pro);

/**
 * Roda com o pro; quando ele não pode responder (e sem nada mostrado ainda, e sem ninguém ter parado), roda com o de
 * sempre. `rodar(modelo)` faz o pedido (modelo undefined = o roteador escolhe).
 */
async function rodarUltra({ pro, padrao, rodar, emitiu = () => false, parado = () => false, avisar = () => {} }) {
  if (!pro) return rodar(padrao);
  try {
    return await rodar(pro);
  } catch (e) {
    const motivo = outraIaNaoPode(pro, e);
    if (!(semCota(e) || cotaDoDia(e) || motivo) || emitiu() || parado()) throw e;
    avisar(motivo
      ? `O ${comoChamar(pro)} não respondeu (${motivo}): usei o modelo do Normal, pensando no máximo.`
      : cotaDoDia(e) && !semCota(e)
        ? `A cota do dia do ${pro} acabou: usei o modelo de sempre, pensando no máximo.`
        : `O ${pro} não tem cota na sua chave (o plano grátis não inclui): usei o modelo de sempre, pensando no máximo.`);
    return rodar(padrao);
  }
}

/** Para os testes: esquece a lista guardada. */
function _esquecer() { guardado = null; }

module.exports = { modeloUltra, proConhecido, lembrarLista, quemNoUltra, rodarUltra, semCota, cotaDoDia, outraIaNaoPode, comoChamar, ehLocal, _esquecer };
