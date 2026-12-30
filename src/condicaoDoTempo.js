// src/condicaoDoTempo.js (v0.112.0) — o código do tempo de cada dia (a tabela da OMM que o Open-Meteo usa), em palavras:
// o "Meu dia" (src/tempo.js) e a busca na internet (src/pesquisa/clima.js) dizem a mesma coisa.
'use strict';

const CONDICOES = [
  [[0], 'céu limpo'], [[1], 'quase limpo'], [[2], 'parcialmente nublado'], [[3], 'nublado'], [[45, 48], 'neblina'],
  [[51, 53, 55, 56, 57], 'garoa'], [[61, 63, 65, 66, 67], 'chuva'], [[71, 73, 75, 77, 85, 86], 'neve'],
  [[80, 81, 82], 'pancadas de chuva'], [[95], 'trovoadas'], [[96, 99], 'trovoadas com granizo'],
];
const POR_CODIGO = new Map(CONDICOES.flatMap(([codigos, nome]) => codigos.map((c) => [c, nome])));
const condicao = (codigo) => (Number.isInteger(codigo) ? POR_CODIGO.get(codigo) || '' : '');

module.exports = { condicao };
