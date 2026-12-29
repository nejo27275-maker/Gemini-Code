// src/outputCompact.js (v0.33.0)
// Enxuga a saída de comandos ANTES de mandar ao modelo (gasta menos tokens, o erro útil fica visível):
//  - remove códigos de cor/cursor ANSI;
//  - barras de progresso com \r: fica só o último estado de cada linha;
//  - linhas idênticas seguidas viram uma só com "(×N)"; 3+ linhas em branco viram 1.
// Só para saída de run_shell/run_checks. Conteúdo de arquivos (read_file etc.) NUNCA passa por aqui.
'use strict';

// quanto de um resultado de ferramenta a IA vê (src/agent.js cortarResultado); quem monta um resultado longo cabe aqui
const LIMITE_RESULTADO = 20000;

// CSI (cores, cursor) e OSC (título/links); sem dependências.
// eslint-disable-next-line no-control-regex -- casar ESC/BEL é o objetivo
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;

function compactar(texto) {
  if (typeof texto !== 'string' || !texto) return texto;
  let t = texto.replace(ANSI, '');
  t = t.replace(/\r\n/g, '\n');
  // "baixando 10%\rbaixando 50%\rbaixando 100%" -> só o último
  t = t.split('\n').map((l) => (l.includes('\r') ? (l.split('\r').filter((p) => p !== '').pop() ?? '') : l)).join('\n');
  const out = [];
  let ultima = null; let rep = 0;
  const fechar = () => {
    if (ultima === null) return;
    out.push(rep > 1 ? `${ultima} (×${rep})` : ultima);
  };
  for (const linha of t.split('\n')) {
    if (linha === ultima) { rep++; continue; }
    fechar(); ultima = linha; rep = 1;
  }
  fechar();
  // 3+ linhas em branco seguidas -> 1 (o "(×N)" de linhas vazias vira " (×N)": trata antes)
  return out.map((l) => (/^\s\(×\d+\)$/.test(l) ? '' : l)).join('\n').replace(/\n{3,}/g, '\n\n');
}

// v0.112.0: o que não cabe. Antes ia só o começo e o fim: um "not ok" no meio de mil "ok" sumia, e o agente adivinhava a
// falha. Agora as linhas do meio que parecem falha vão junto, com o que está em volta e o número da linha.
const FORTE = /^\s*(?:not ok\b|[✖✗✘]|FAIL|FALH|ERROR?\b|ERRO\b|E {2,}|Traceback \(|panic:|fatal:|error(?:\[|:)|npm ERR!)|\b(?:Assertion|Type|Reference|Syntax|Range|Runtime|Value|Key|Import|Module\w*)Error\b|Exception\b|: error\b|\berror TS\d/;
const FRACA = /\b(?:fail|falh|erro|exce(?:ption|ç)|expected|esperad|denied|negad|not found|n[aã]o encontrad|undefined)/i;
const SEM_FALHA = /\b(?:0|no|nenhum\w*|sem)\s+(?:fail|falh|erro)|\b(?:fail|falh|erro)\w*\s*[:=]?\s*0\b/i;
const ANTES = 1; const DEPOIS = 4; const MAX_LINHA = 400;

/** Do pedaço que não coube, as linhas que parecem falha, com o contexto. @returns {{ texto: string, restantes: number }} */
function falhasDoMeio(meio, primeiraLinha, limite) {
  const linhas = meio.split('\n');
  const achar = (re) => linhas.reduce((a, l, i) => {
    const t = l.length > MAX_LINHA ? l.slice(0, MAX_LINHA) : l;
    if (re.test(t) && !SEM_FALHA.test(t)) a.push(i);
    return a;
  }, []);
  let achadas = achar(FORTE);
  if (!achadas.length) achadas = achar(FRACA);
  const saida = []; let tamanho = 0; let ate = -1; let usadas = 0;
  for (const i of achadas) {
    if (i <= ate) { usadas++; continue; } // já foi no contexto da anterior
    const de = Math.max(ate + 1, i - ANTES);
    const bloco = linhas.slice(de, i + DEPOIS + 1).map((l, k) => `${primeiraLinha + de + k}: ${l.length > MAX_LINHA ? `${l.slice(0, MAX_LINHA)}…` : l}`);
    if (de > ate + 1 && saida.length) bloco.unshift('...');
    const texto = bloco.join('\n');
    if (tamanho + texto.length + 1 > limite) break;
    saida.push(texto); tamanho += texto.length + 1; ate = i + DEPOIS; usadas++;
  }
  return { texto: saida.join('\n'), restantes: achadas.length - usadas };
}

// v0.112.0: centenas de linhas que só mudam nos números ("lote 0001 ok...", "baixando 3%", os testes que passaram) dizem o mesmo
// que duas. Numa saída longa elas viram as duas primeiras, a conta das outras e a última: menos para a IA ler em todos os
// passos seguintes. Uma linha com cara de falha nunca é juntada, e a nota diz quantas ficaram de fora.
const LONGA = 6000; // até aqui a saída vai como veio
const MIN_PARECIDAS = 8; // linhas
const MAX_CICLO = 8; // um teste que passou ocupa 5 ou 6 linhas no TAP
const PASSOU = /^\s*(?:ok\s+\d+\b|[✔✓√]\s|PASS(?:ED)?\b)|(?:\.{3}\s*ok|\sPASSED(?:\s*\[\s*\d+%\])?)\s*$/;

/** O que se compara entre duas linhas; null numa linha com cara de falha (nunca se junta). */
function forma(linha) {
  const t = linha.length > MAX_LINHA ? linha.slice(0, MAX_LINHA) : linha;
  if (PASSOU.test(t)) return '\0passou';
  if (/^\s*# Subtest: /.test(t)) return '\0subteste';
  if ((FORTE.test(t) || FRACA.test(t)) && !SEM_FALHA.test(t)) return null;
  return t.replace(/\d+(?:[.,:]\d+)*/g, '#').trim();
}

function juntarParecidas(texto) {
  if (texto.length <= LONGA) return texto;
  const linhas = texto.split('\n');
  const formas = linhas.map(forma);
  const saida = [];
  let i = 0; let avisou = false;
  while (i < linhas.length) {
    let ciclo = 0; let ate = 0;
    for (let c = 1; c <= MAX_CICLO && !ciclo; c++) {
      let k = i;
      while (k < linhas.length && formas[k] !== null && (k < i + c || formas[k] === formas[k - c])) k++;
      const vezes = Math.floor((k - i) / c);
      if (vezes >= 4 && vezes * c >= MIN_PARECIDAS) { ciclo = c; ate = i + vezes * c; }
    }
    if (!ciclo) { saida.push(linhas[i++]); continue; }
    saida.push(...linhas.slice(i, i + 2 * ciclo),
      `[... mais ${ate - i - 3 * ciclo} linhas parecidas com as de cima, sem cara de falha${avisou ? '' : ' (para ver todas, mande a saída para um arquivo e leia com read_file)'} ...]`,
      ...linhas.slice(ate - ciclo, ate));
    avisou = true; i = ate;
  }
  return saida.join('\n');
}

/** A saída de um comando que passa do limite: o começo, as falhas do meio e o fim (onde o erro costuma estar). */
function cortarSaida(inteiro, limite) {
  const texto = juntarParecidas(inteiro);
  if (texto.length <= limite) return texto;
  const noFimDaLinha = (s) => { const n = s.lastIndexOf('\n'); return n > s.length - MAX_LINHA && n > 0 ? s.slice(0, n) : s; };
  const doInicioDaLinha = (s) => { const n = s.indexOf('\n'); return n >= 0 && n < MAX_LINHA ? s.slice(n + 1) : s; };
  const inicio = noFimDaLinha(texto.slice(0, Math.round(limite * 0.2)));
  const fim = doInicioDaLinha(texto.slice(-Math.round(limite * 0.6)));
  const meio = texto.slice(inicio.length, texto.length - fim.length);
  const { texto: falhas, restantes } = falhasDoMeio(meio, inicio.split('\n').length, Math.round(limite * 0.2) - 300);
  if (!falhas) { // nada de falha no meio: o espaço dela fica para o começo e o fim
    const a = Math.round(limite * 0.25);
    return `${texto.slice(0, a)}\n\n[... ${texto.length - limite} caracteres do meio omitidos (total: ${texto.length}); mostrando o início e o FIM da saída ...]\n\n${texto.slice(-(limite - a))}`;
  }
  return `${inicio}\n\n[... ${meio.length} caracteres do meio omitidos (total: ${texto.length}). As linhas do meio que parecem falha, com o número de cada uma:]\n${falhas}\n[... ${restantes > 0 ? `e mais ${restantes} linha(s) assim; para ver, rode de novo filtrando (| grep) ...]\n[... ` : ''}o FIM da saída:]\n\n${fim}`;
}

module.exports = { compactar, cortarSaida, juntarParecidas, LIMITE_RESULTADO };
