'use strict';
// O workspace é gerado (sempre igual): um arquivo de relatórios com dezenas de funções parecidas.
const fs = require('fs');
const path = require('path');

const ASSUNTOS = ['Vendas', 'Compras', 'Devolucoes', 'Fretes', 'Comissoes', 'Estoque', 'Assinaturas', 'Garantias', 'Impostos', 'Descontos', 'Orcamentos', 'Atendimentos'];
const PERIODOS = ['Diario', 'Semanal', 'Mensal', 'Trimestral', 'Anual'];

function funcao(assunto, periodo) {
  const campo = assunto === 'Estoque' ? 'saldo' : 'valor';
  return `/**
 * Relatório de ${assunto.toLowerCase()} (${periodo.toLowerCase()}).
 * @param {Array<{periodo: string, ${campo}: number, situacao: string}>} itens
 * @param {string} chave o período procurado
 * @returns {{titulo: string, total: number, quantidade: number}}
 */
function relatorio${assunto}${periodo}(itens, chave) {
  let total = 0;
  let quantidade = 0;
  for (const item of itens) {
    if (item.periodo !== chave) continue;
    total += item.${campo};
    quantidade += 1;
  }
  return {
    titulo: '${assunto} — ${periodo.toLowerCase()} ' + chave,
    total: arredondar(total),
    quantidade,
  };
}
`;
}

module.exports = function preparar(ws) {
  const nomes = [];
  const partes = ["'use strict';\n", '/** Duas casas, sem o erro do ponto flutuante. */\nfunction arredondar(n) {\n  return Math.round((n + Number.EPSILON) * 100) / 100;\n}\n'];
  for (const a of ASSUNTOS) for (const p of PERIODOS) { nomes.push(`relatorio${a}${p}`); partes.push(funcao(a, p)); }
  partes.push(`module.exports = {\n  arredondar,\n${nomes.map((n) => `  ${n},\n`).join('')}};\n`);
  fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
  fs.writeFileSync(path.join(ws, 'src', 'relatorios.js'), partes.join('\n'));
  fs.writeFileSync(path.join(ws, 'package.json'), `${JSON.stringify({ name: 'relatorios', version: '1.0.0', private: true }, null, 2)}\n`);
};
module.exports.NOMES = ASSUNTOS.flatMap((a) => PERIODOS.map((p) => `relatorio${a}${p}`));
