'use strict';

/** O dia de uma data, no formato AAAA-MM-DD. */
const diaDe = (data) => data.toISOString().slice(0, 10);

module.exports = { diaDe };
