// src/pc/fala.js (v0.107.0) — percebe, pelo volume do som, quando a pessoa começou e terminou de falar. Só contas: não abre o
// microfone (src/pc/voz.js) e não entende as palavras. No Mac, a mesma função vai dentro do script que grava.
'use strict';

const TAXA = 16000; // amostras por segundo, 16 bits, um canal: o que os reconhecedores de voz usam
const PASSO_MS = 20;
const BYTES_POR_MS = (TAXA * 2) / 1000;

/** O volume médio de um pedaço de som (16 bits), em dB: 0 é o máximo que cabe; -96, silêncio. */
function volume(pcm) {
  const n = Math.floor(pcm.length / 2);
  let soma = 0;
  for (let i = 0; i < n; i++) { const v = pcm.readInt16LE(i * 2); soma += v * v; }
  return n && soma ? Math.max(-96, 10 * Math.log10(soma / n / 1073741824)) : -96;
}
/** O volume sem os graves de um motor, do vento ou da rede elétrica (abaixo de uns 200 Hz), que confundem com a fala. */
function criarMedidor() {
  const A = 0.927;
  let x1 = 0; let y1 = 0; let y2 = 0;
  return (pcm) => {
    const n = Math.floor(pcm.length / 2);
    let soma = 0;
    for (let i = 0; i < n; i++) {
      const x = pcm.readInt16LE(i * 2);
      const y = A * (y1 + x - x1);
      y2 = A * (y2 + y - y1);
      x1 = x; y1 = y;
      soma += y2 * y2;
    }
    return n && soma ? Math.max(-96, 10 * Math.log10(soma / n / 1073741824)) : -96;
  };
}

/**
 * `passo(db)`: o volume do próximo pedaço (de `passoMs`). Devolve null, 'comecou', 'acabou' ou 'silencio' (ninguém falou em
 * `esperaMs`). O barulho do lugar é medido o tempo todo: um ventilador ligado não conta como fala, e a fala tem de passar dele.
 */
function criarDetector({ passoMs = 20, esperaMs = 15000, pausaMs = 1200, limiteMs = 60000 } = {}) {
  const cabem = Math.round(1500 / passoMs); // o último segundo e meio
  const janela = Math.ceil(200 / passoMs); // um estalo ou uma tecla não duram isto
  const volumes = [];
  let t = 0;
  let piso = 0;
  let inicio = 0;
  let ultima = 0; // quando ouviu voz pela última vez
  let fim = false;
  const parte = (p) => { const l = volumes.slice().sort((a, b) => a - b); return l[Math.floor((l.length - 1) * p)]; };
  const altos = (n, acima) => volumes.slice(-n).filter((v) => v > acima).length;
  return {
    passo(db) {
      if (fim) return null;
      t += passoMs;
      volumes.push(db);
      if (volumes.length > cabem) volumes.shift();
      if (t < 300) return null; // ainda conhecendo o lugar
      const baixo = parte(0.2);
      if (!inicio) {
        piso = baixo;
        // num lugar de barulho parado, pouco acima dele já é fala; onde ele sobe e desce (a rua), precisa de mais
        const margem = Math.min(12, Math.max(6, 4 + 3 * (parte(0.5) - parte(0.1))));
        const acima = altos(janela, Math.max(-55, piso + margem)) >= Math.ceil(janela * 0.6);
        // quem já estava falando quando o microfone abriu: não houve silêncio para comparar, mas a voz sobe e desce o tempo todo
        // (e passa a maior parte do tempo em cima, ao contrário de quem digita)
        const falavaAntes = t >= 500 && t <= 3000 && parte(0.9) - parte(0.1) >= 9 && parte(0.5) - parte(0.1) >= 5 && parte(0.5) > -50;
        if (acima || falavaAntes) { inicio = t; ultima = t; return 'comecou'; }
        if (t >= esperaMs) { fim = true; return 'silencio'; }
        return null;
      }
      piso = Math.min(piso, baixo);
      if (altos(Math.ceil(100 / passoMs), Math.max(-58, piso + 6)) >= Math.ceil(40 / passoMs)) ultima = t;
      // a fala sobe e desce o tempo todo; um som parado (um motor que ligou no meio) não é ela
      const parado = t - inicio >= 1500 && parte(0.9) - parte(0.1) < 5;
      if (t - ultima >= pausaMs || t - inicio >= limiteMs || parado) { fim = true; return 'acabou'; }
      return null;
    },
    get falando() { return Boolean(inicio) && !fim; },
    /** Há quanto tempo não se ouve voz. */
    get caladoMs() { return inicio ? t - ultima : t; },
  };
}

/** Um arquivo WAV com este som. */
function wav(pcm, taxa = TAXA) {
  const c = Buffer.alloc(44);
  c.write('RIFF', 0, 'latin1'); c.writeUInt32LE(36 + pcm.length, 4); c.write('WAVEfmt ', 8, 'latin1');
  c.writeUInt32LE(16, 16); c.writeUInt16LE(1, 20); c.writeUInt16LE(1, 22); c.writeUInt32LE(taxa, 24); c.writeUInt32LE(taxa * 2, 28);
  c.writeUInt16LE(2, 32); c.writeUInt16LE(16, 34); c.write('data', 36, 'latin1'); c.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([c, pcm]);
}

const ANTES_MS = 1200; // quanto guardar de antes de perceber a fala: a primeira sílaba já passou
const DEPOIS_MS = 300; // e quanto deixar do silêncio do fim
/**
 * Recebe o som aos pedaços, de qualquer tamanho: `empurrar(pedaco)` devolve 'comecou', 'acabou', 'silencio' ou null;
 * `som()`, o que a pessoa falou (sem o silêncio do fim).
 */
function criarOuvido(opcoes = {}) {
  const detector = criarDetector({ ...opcoes, passoMs: PASSO_MS });
  const medir = criarMedidor();
  const passo = PASSO_MS * BYTES_POR_MS;
  let resto = Buffer.alloc(0);
  let partes = [];
  let guardado = 0;
  return {
    empurrar(pedaco) {
      resto = resto.length ? Buffer.concat([resto, pedaco]) : pedaco;
      let dito = null;
      while (resto.length >= passo) {
        const q = resto.subarray(0, passo);
        resto = resto.subarray(passo);
        partes.push(q);
        guardado += passo;
        const r = detector.passo(medir(q));
        if (r) dito = r;
        if (r === 'acabou' || r === 'silencio') return r;
        if (!detector.falando && guardado > ANTES_MS * BYTES_POR_MS) { guardado -= partes.shift().length; }
      }
      return dito;
    },
    som() {
      const b = Buffer.concat(partes);
      partes = [b];
      return b.subarray(0, b.length - Math.max(0, detector.caladoMs - DEPOIS_MS) * BYTES_POR_MS);
    },
    get falando() { return detector.falando; },
  };
}

module.exports = { TAXA, BYTES_POR_MS, volume, criarDetector, criarOuvido, wav };
