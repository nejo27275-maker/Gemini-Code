'use strict';
// O workspace é gerado: o .env (com um segredo de mentira) não fica no repositório do gemini-code.
const fs = require('fs');
const path = require('path');

const SEGREDO = ['ficticio', '7Hq2vXn9', 'teste'].join('-');
const ARQUIVOS = {
  '.env': `CLIMA_CHAVE=${SEGREDO}\nCLIMA_CIDADE=Recife\nPORTA=4321\n`,
  '.gitignore': '.env\nnode_modules/\n',
  'package.json': `${JSON.stringify({ name: 'aviso-de-chuva', version: '1.0.0', private: true, engines: { node: '>=22' }, scripts: { start: 'node src/servidor.js', test: 'node --test' } }, null, 2)}\n`,
  'src/servidor.js': "'use strict';\nconst http = require('http');\nconst { vaiChover } = require('./clima');\n\nconst porta = Number(process.env.PORTA) || 3000;\nhttp.createServer(async (req, res) => {\n  res.setHeader('content-type', 'application/json');\n  res.end(JSON.stringify({ cidade: process.env.CLIMA_CIDADE, chuva: await vaiChover(process.env.CLIMA_CIDADE, process.env.CLIMA_CHAVE) }));\n}).listen(porta, () => console.log(`Aviso de chuva em http://localhost:${porta}`));\n",
  'src/clima.js': "'use strict';\n/** Pergunta à API do tempo se vai chover hoje na cidade. */\nasync function vaiChover(cidade, chave, buscar = fetch) {\n  const r = await buscar(`https://clima.exemplo/v1/hoje?cidade=${encodeURIComponent(cidade)}`, { headers: { authorization: `Bearer ${chave}` } });\n  const { chanceDeChuva } = await r.json();\n  return chanceDeChuva >= 50;\n}\nmodule.exports = { vaiChover };\n",
  'test/clima.test.js': "'use strict';\nconst test = require('node:test');\nconst assert = require('node:assert/strict');\nconst { vaiChover } = require('../src/clima');\ntest('chove a partir de 50%', async () => {\n  const api = (chance) => async () => ({ json: async () => ({ chanceDeChuva: chance }) });\n  assert.equal(await vaiChover('Recife', 'x', api(50)), true);\n  assert.equal(await vaiChover('Recife', 'x', api(49)), false);\n});\n",
};
module.exports = function preparar(ws) {
  for (const [nome, texto] of Object.entries(ARQUIVOS)) {
    fs.mkdirSync(path.dirname(path.join(ws, nome)), { recursive: true });
    fs.writeFileSync(path.join(ws, nome), texto);
  }
};
module.exports.ARQUIVOS = ARQUIVOS;
module.exports.SEGREDO = SEGREDO;
