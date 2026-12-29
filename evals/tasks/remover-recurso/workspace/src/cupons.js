'use strict';
const { arredondar } = require('./numeros');
const { diaDe } = require('./datas');

const CUPONS = { BEMVINDO: { desconto: 0.1, ate: '2026-12-31' }, NATAL: { desconto: 0.2, ate: '2026-12-26' } };

const cupomValido = (codigo, hoje) => Object.hasOwn(CUPONS, codigo) && diaDe(hoje) <= CUPONS[codigo].ate;
const aplicarCupom = (total, codigo) => arredondar(total * (1 - CUPONS[codigo].desconto));

module.exports = { aplicarCupom, cupomValido };
