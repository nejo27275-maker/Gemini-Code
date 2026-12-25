// src/pc/comum.js (v0.107.0) — o que as ações do computador (tela.js, controles.js) usam para ler o que a pessoa ou a IA
// pediu e para mostrar o que vem de fora (o título de uma janela, o nome de um botão).
'use strict';

const tem = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
/** Só texto e número viram texto: um objeto vindo de fora não. */
const texto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const semAcento = (v) => texto(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// controles, direção do texto e largura zero: o que faz um título parecer outro
// eslint-disable-next-line no-control-regex -- é justamente o que se tira
const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
const limpar = (t, max = 160) => {
  const s = texto(t).replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** No Mac, a permissão é do programa de onde o gemini-code foi aberto: o Terminal, ou o ícone (src/pc/app.js). */
const quemLigar = () => (process.env.GEMINI_CODE_APP ? 'o Gemini Code (ou o "node", o nome que aparecer lá)' : 'o Terminal (ou o programa de onde você abriu o gemini-code)');

/** O valor de uma tabela pelo nome que a pessoa usou ("próxima", "Tela cheia", "tela-cheia"). */
function escolher(tabela, v, campo) {
  const k = semAcento(v).replace(/[\s-]+/g, '_');
  if (tem(tabela, k)) return tabela[k];
  throw new Error(`"${campo}": ${[...new Set(Object.values(tabela))].join(', ')}.`);
}
const LIGAR = Object.freeze({ __proto__: null, ligar: 'ligar', ligado: 'ligar', on: 'ligar', sim: 'ligar', ativar: 'ligar', desligar: 'desligar', desligado: 'desligar', off: 'desligar', nao: 'desligar', desativar: 'desligar', estado: 'estado', ver: 'estado', '': 'estado' });

/**
 * O que combina melhor com o que a pessoa escreveu: igual, começa com, contém. `nomes(item)` devolve os textos dele, do mais
 * importante para o menos. Devolve só os empatados no melhor nível: [{ item, nivel, qual }].
 */
function procurar(lista, alvo, nomes) {
  const k = semAcento(alvo).replace(/\s+/g, ' ');
  if (!k) return [];
  let melhor = Infinity;
  let achados = [];
  for (const item of lista) {
    nomes(item).forEach((n, qual) => {
      const t = semAcento(n).replace(/\s+/g, ' ');
      const nivel = (t === k ? 0 : t.startsWith(k) ? 1 : k.length > 1 && t.includes(k) ? 2 : 9) + qual * 0.1;
      if (nivel >= 9 || nivel > melhor) return;
      if (nivel < melhor) { melhor = nivel; achados = []; }
      if (!achados.some((a) => a.item === item)) achados.push({ item, nivel, qual });
    });
  }
  return achados;
}

/** O caminho de um arquivo que existe, escrito pela pessoa ou pela IA. Lança o motivo quando não serve. */
function arquivoQueExiste(c, v, para, { pasta = false } = {}) {
  const fs = require('fs');
  const path = require('path');
  const bruto = texto(v).trim();
  if (!bruto) throw new Error(`diga o "arquivo" para ${para}.`);
  if (bruto.includes('\0')) throw new Error('caminho inválido.');
  const p = path.resolve(c.cwd, bruto.replace(/^~(?=$|[\\/])/, () => require('../config').pastaDoUsuario()));
  let st;
  try { st = fs.statSync(p); } catch { throw new Error(`não achei ${p}.`); }
  if (!st.isFile() && !(pasta && st.isDirectory())) throw new Error(`${p} não é um arquivo.`);
  if (require('../tools/protectedPaths').isSecret(p)) throw new Error('esse arquivo é protegido do gemini-code.');
  return { caminho: p, st };
}

module.exports = { tem, texto, semAcento, limpar, quemLigar, escolher, LIGAR, procurar, arquivoQueExiste };
