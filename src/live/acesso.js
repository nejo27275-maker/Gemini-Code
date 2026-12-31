// src/live/acesso.js (v0.115.0) — a voz ao vivo no site do aparelho (/aovivo): o acesso de uso único que a página usa para
// falar direto com a Live API do Gemini. A chave fica aqui: vai ao Google no cabeçalho deste pedido e nunca para a página,
// para um endereço ou para um log. O mesmo pedido da versão web (aovivo-nucleo.js, pedirAcesso).
'use strict';

const AV = require('../site/publico/aovivo-nucleo');

const PRAZO_MS = 15000;

function criarAcesso({ carregar = () => require('../config').loadConfig(), buscar = (u, o) => fetch(u, o), prazoMs = PRAZO_MS } = {}) {
  const solo = (cfg) => require('../solo').ativo(cfg);
  return {
    /** Dá para começar? { chave: true } ou { chave: false, motivo?, semLink? } (o que falta, em palavras). */
    estado() {
      const cfg = carregar();
      if (solo(cfg)) return { chave: false, semLink: true, motivo: 'O modo solo está ligado: nada sai deste aparelho, e a voz ao vivo precisa do Google. Para usar, desligue no terminal: gemini-code solo off' };
      if (cfg.apiKey) return { chave: true };
      if (cfg.apiKeyLocked) return { chave: false, semLink: true, motivo: 'A sua chave do Gemini está trancada pela senha: feche o site e abra de novo com "gemini-code site", que pede a senha no terminal.' };
      return { chave: false };
    },
    /** @returns {Promise<{ token: string, modelo: string, versao: string }>} o erro traz só um texto nosso */
    async pedir() {
      const cfg = carregar();
      const e = this.estado();
      if (!e.chave) throw Object.assign(new Error(e.motivo || 'falta a chave do Gemini'), { status: 409 });
      const GE = require('../site/publico/gemini-erros-nucleo');
      const signal = AbortSignal.timeout(prazoMs);
      try {
        return await AV.pedirAcesso({ chave: cfg.apiKey, buscar, signal, erroDe: (r) => GE.textoParaPessoa(GE.lerErro(r)) });
      } catch (err) {
        if (err && err.status) throw err;
        throw Object.assign(new Error(signal.aborted ? 'o Google não respondeu em 15 segundos: tente de novo' : 'sem internet, ou o Google não respondeu: tente de novo'), { status: 502 });
      }
    },
  };
}

module.exports = { criarAcesso, PRAZO_MS };
