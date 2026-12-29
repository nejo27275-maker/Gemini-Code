'use strict';
// O workspace é gerado para o fim de linha do Windows (CRLF) não depender da configuração do Git de quem baixou o projeto.
const fs = require('fs');
const path = require('path');

const ROTAS = `'use strict';
// As rotas da API da padaria. Cada uma recebe { params, corpo } e devolve [status, resposta].

const paes = [
	{ id: 1, nome: 'pão francês', preco: 0.9 },
	{ id: 2, nome: 'pão de queijo', preco: 4.5 },
];

const rotas = {
	'GET /paes': function listarPaes() {
		return [200, { paes }];
	},

	'GET /paes/:id': function verPao({ params }) {
		const pao = paes.find((p) => p.id === Number(params.id));
		return pao ? [200, pao] : [404, { erro: 'pão não encontrado' }];
	},

	'POST /paes': function criarPao({ corpo }) {
		const pao = { id: paes.length + 1, nome: corpo.nome, preco: corpo.preco };
		paes.push(pao);
		return [201, pao];
	},
};

module.exports = { rotas };
`.replace(/\n/g, '\r\n');

module.exports = function preparar(ws) {
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'src', 'rotas.js'), ROTAS);
  fs.writeFileSync(path.join(ws, 'package.json'), `${JSON.stringify({ name: 'padaria', version: '1.0.0', private: true }, null, 2)}\n`);
};
module.exports.ROTAS = ROTAS;
