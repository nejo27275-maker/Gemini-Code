// src/tools/leituras.js (v0.50.0) — o que o agente já viu de cada arquivo nesta sessão.
// Um editor profissional não sobrescreve o que não leu, nem o que mudou depois da última vez que leu: alguém pode
// ter mexido no arquivo (você, no editor; um comando; um formatador). read_file registra o conteúdo lido; write_file,
// edit_file e edit_files registram o que gravaram. Assim o write_file sabe se pode sobrescrever:
//   'nunca'  o arquivo existe e o agente nunca o leu nem gravou nesta sessão
//   'mudou'  o conteúdo no disco é diferente do último que o agente leu ou gravou
//   'igual'  o agente conhece o conteúdo atual
//   'parcial' (v0.112.0) o agente só viu uma parte: sobrescrever apagaria o que ele nem sabe que está ali
// Só a impressão digital (sha256) e os números das linhas vistas ficam guardados, nunca o conteúdo. Por processo; limite de
// entradas.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_ENTRADAS = 5000;
const vistos = new Map(); // caminho real -> { digital, partes }: o último conteúdo lido/gravado; partes null = viu tudo

function chave(caminho) {
  const abs = path.resolve(String(caminho));
  try { return fs.realpathSync(abs); } catch { return abs; }
}
const digital = (buf) => crypto.createHash('sha256').update(Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'utf8')).digest('hex');

function guardar(k, entrada) {
  vistos.delete(k); // reinsere no fim: a ordem do Map vira "mais recente por último"
  vistos.set(k, entrada);
  while (vistos.size > MAX_ENTRADAS) vistos.delete(vistos.keys().next().value);
}

/** Junta os trechos vistos; null quando cobrem o arquivo inteiro. */
function juntar(partes, total) {
  const juntas = [];
  for (const [de, ate] of partes.map((p) => [...p]).sort((a, b) => a[0] - b[0])) {
    const ultima = juntas[juntas.length - 1];
    if (ultima && de <= ultima[1] + 1) ultima[1] = Math.max(ultima[1], ate); else juntas.push([de, ate]);
  }
  return juntas.length === 1 && juntas[0][0] <= 1 && juntas[0][1] >= total ? null : juntas;
}

/**
 * Guarda a impressão digital do conteúdo que o agente acabou de ler ou gravar. `parte` ({ de, ate, total }): só essas linhas
 * apareceram para ele (`ate` menor que `de`: nem uma linha inteira). Nunca lança.
 */
function registrar(caminho, conteudo, parte) {
  try {
    const k = chave(caminho);
    const d = digital(conteudo);
    const antes = vistos.get(k);
    const mesmo = antes && antes.digital === d;
    if (!parte || (mesmo && antes.partes === null)) { guardar(k, { digital: d, partes: null }); return; }
    const vista = parte.ate >= parte.de ? [[parte.de, parte.ate]] : [];
    guardar(k, { digital: d, partes: juntar([...(mesmo ? antes.partes : []), ...vista], parte.total) });
  } catch { /* o registro nunca impede a leitura nem a gravação */ }
}

/** Depois de editar um trecho: quem conhecia o arquivo inteiro continua conhecendo; quem viu uma parte, ou nada, também. */
function registrarEdicao(caminho, antes, depois) {
  try {
    const k = chave(caminho);
    const e = vistos.get(k);
    const conhecia = e && e.digital === digital(antes);
    guardar(k, { digital: digital(depois), partes: conhecia ? e.partes : [] });
  } catch { /* idem */ }
}

/** 'nunca' | 'mudou' | 'parcial' | 'igual' para o conteúdo atual (Buffer ou texto) do arquivo. */
function situacao(caminho, conteudoAtual) {
  const anterior = vistos.get(chave(caminho));
  if (!anterior) return 'nunca';
  if (anterior.digital !== digital(conteudoAtual)) return 'mudou';
  return anterior.partes === null ? 'igual' : 'parcial';
}

/** As linhas que o agente já viu, em texto ("1-400, 900-950"); '' se nenhuma ou se viu tudo. */
function partesVistas(caminho) {
  const e = vistos.get(chave(caminho));
  return e && e.partes ? e.partes.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(', ') : '';
}

function _limpar() { vistos.clear(); }

module.exports = { registrar, registrarEdicao, situacao, partesVistas, _limpar, MAX_ENTRADAS };
