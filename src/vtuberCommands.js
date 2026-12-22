// src/vtuberCommands.js (v0.104.0) — "gemini-code vtuber": instalar o rastreador do rosto (pergunta antes), ver o estado
// e apagar. A página em si abre pelo site ("gemini-code vtuber" sem nada abre /vtuber).
'use strict';

const I = require('./vtuber/instalar');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ codigo: 0, linhas });
const falha = (texto) => ({ codigo: 1, linhas: [L('erro', `Erro: ${texto}`)] });

const USO = [
  'Uso: gemini-code vtuber                 abre a página do modo VTuber no site',
  '     gemini-code vtuber instalar        baixa o rastreador do rosto (MediaPipe, uns 18 MB; pergunta antes)',
  '     gemini-code vtuber status          diz se o rastreador está instalado',
  '     gemini-code vtuber apagar          apaga o rastreador baixado',
];

/**
 * @param {string[]} args
 * @param {object} [deps] { perguntar, fetchFn, destino } (para os testes)
 */
async function executar(args = [], deps = {}) {
  const sub = String(args[0] || 'ajuda').toLowerCase();
  const destino = deps.destino || I.pasta();
  const perguntar = deps.perguntar || ((q) => require('./ui/prompt').ask(q));
  switch (sub) {
    case 'instalar': {
      const r = await perguntar(`Baixar o rastreador do rosto (MediaPipe ${I.VERSAO}, do npm e do Google, uns 18 MB) para ${destino}? Cada arquivo é conferido por hash. (s/N) `);
      if (!/^(s|sim|y|yes)$/i.test(String(r || '').trim())) return ok(L('dim', 'Nada baixado.'));
      try {
        const feito = await I.instalar({ destino, fetchFn: deps.fetchFn });
        return ok(L('ok', `Rastreador instalado (${(feito.bytes / 1048576).toFixed(1).replace('.', ',')} MB, conferido por hash).`),
          L('texto', 'Agora: gemini-code vtuber (ou "Modo VTuber" em Todas as funções) e toque em "Ligar a câmera".'));
      } catch (e) { return falha(e.message); }
    }
    case 'status':
    case 'estado':
      return ok(L('texto', I.instalado(destino) ? `Rastreador instalado em ${destino}.` : 'Rastreador não instalado (gemini-code vtuber instalar).'));
    case 'apagar': {
      const r = await perguntar(`Apagar o rastreador baixado em ${destino}? (s/N) `);
      if (!/^(s|sim|y|yes)$/i.test(String(r || '').trim())) return ok(L('dim', 'Nada apagado.'));
      I.apagar(destino);
      return ok(L('ok', 'Rastreador apagado.'));
    }
    default:
      return ok(...USO.map((t) => L('texto', t)));
  }
}

module.exports = { executar, USO };
