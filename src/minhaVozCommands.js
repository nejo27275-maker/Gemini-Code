// src/minhaVozCommands.js (v0.104.0) — "gemini-code minha-voz": o estado, falar um texto com a voz copiada (o MP3 sai
// marcado como sintético) e apagar. Copiar a voz é só pela página (a gravação da autorização tem de ser feita na hora).
'use strict';

const fs = require('fs');
const path = require('path');
const V = require('./vozClonada');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ codigo: 0, linhas });
const falha = (texto) => ({ codigo: 1, linhas: [L('erro', `Erro: ${texto}`)] });

const USO = [
  'Uso: gemini-code minha-voz                      abre a página "Minha voz" (é lá que você grava a autorização e copia a voz)',
  '     gemini-code minha-voz estado               diz se há uma voz copiada e se a chave da ElevenLabs está guardada',
  '     gemini-code minha-voz falar "texto" [--saida ARQ.mp3]   gera o áudio com a sua voz (marcado como sintético)',
  '     gemini-code minha-voz apagar               apaga a voz na ElevenLabs e neste aparelho',
];

/** @param {object} [deps] { servico, perguntar, cwd } (para os testes) */
async function executar(args = [], deps = {}) {
  const sub = String(args[0] || 'ajuda').toLowerCase();
  const s = deps.servico || V.criarServico();
  const perguntar = deps.perguntar || ((q) => require('./ui/prompt').ask(q));
  try {
    switch (sub) {
      case 'estado':
      case 'status': {
        const e = s.estado();
        return ok(L('texto', e.clonada ? `Voz copiada em ${e.criadaEm.slice(0, 10)}.` : 'Nenhuma voz copiada (grave a autorização em: gemini-code minha-voz).'),
          L(e.temChave ? 'dim' : 'aviso', e.temChave ? 'Chave da ElevenLabs: guardada.' : `Falta a chave da ElevenLabs: gemini-code segredos guardar ${V.NOME_DA_CHAVE} --hosts ${V.HOST}`),
          L('dim', e.aviso));
      }
      case 'falar': {
        const resto = args.slice(1);
        let saida = '';
        const partes = [];
        for (let i = 0; i < resto.length; i++) {
          if (resto[i] === '--saida' && i + 1 < resto.length) saida = resto[++i];
          else partes.push(resto[i]);
        }
        const texto = partes.join(' ').trim();
        if (!texto) return falha('escreva o texto: gemini-code minha-voz falar "Olá, tudo bem?"');
        const mp3 = await s.falar(texto);
        const cwd = deps.cwd || process.cwd();
        const alvo = path.resolve(cwd, saida || `voz-sintetica-${new Date().toISOString().replace(/[:.]/g, '-')}.mp3`);
        if (!/\.mp3$/i.test(alvo)) return falha('o arquivo de saída precisa terminar em .mp3');
        fs.writeFileSync(alvo, mp3, { flag: 'wx' });
        return ok(L('ok', `Áudio salvo: ${alvo}`), L('dim', 'Ele leva a etiqueta "voz sintética gerada por IA".'));
      }
      case 'apagar': {
        const r = await perguntar('Apagar a sua voz copiada na ElevenLabs e neste aparelho? (s/N) ');
        if (!/^(s|sim|y|yes)$/i.test(String(r || '').trim())) return ok(L('dim', 'Nada apagado.'));
        const feito = await s.apagar();
        return ok(L('ok', feito.tinha ? 'A sua voz foi apagada da ElevenLabs e deste aparelho.' : 'Não havia voz copiada.'));
      }
      default:
        return ok(...USO.map((t) => L('texto', t)));
    }
  } catch (e) { return falha(e.message); }
}

module.exports = { executar, USO };
