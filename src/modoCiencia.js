// src/modoCiencia.js
// Pedido do usuário: um "modo ciência" que explica curiosidade científica
// (ex.: "um segundo perto de um buraco negro") de um jeito profissional e
// sempre com a mesma estrutura, em vez de um texto corrido solto.
//
// Reaproveita o agente/runOnce que já existe (mesma chamada única de API que
// qualquer pergunta normal) — não faz chamada extra nem chama nenhum
// provedor novo, então não custa mais cota do que uma pergunta comum.
'use strict';

// v0.110.0: o texto mora com os outros modos (modos-nucleo.js), que também são os do chat do site e da versão web
const INSTRUCAO_MODO_CIENCIA = require('./site/publico/modos-nucleo').instrucao('ciencia');

module.exports = { INSTRUCAO_MODO_CIENCIA };
