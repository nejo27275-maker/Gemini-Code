'use strict';
// O registro é gerado (sempre igual): acessos, endereços com "?", linhas cortadas e um caminho lento com poucos acessos.
const fs = require('fs');
const path = require('path');

function gerar(semente = 7, linhas = 1200) {
  let s = semente;
  const sorteio = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
  const caminhos = [['/', 20], ['/produtos', 60], ['/busca', 180], ['/carrinho', 90], ['/api/estoque', 240], ['/relatorios/mes', 900], ['/ajuda', 30]];
  const texto = []; const somas = {}; let total = 0; let erros = 0;
  for (let i = 0; i < linhas; i++) {
    const hora = `2026-12-${String(1 + Math.floor(i / 60)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:${String(sorteio(60)).padStart(2, '0')}:00Z`;
    if (i % 97 === 5) { texto.push(['', 'reinício do servidor', `${hora} GET /produtos`, `${hora} GET /busca 200 lento`][sorteio(4)]); continue; }
    const [caminho, base] = caminhos[caminhos.length - 2 === sorteio(40) ? caminhos.length - 2 : [0, 1, 1, 2, 3, 4, 6][sorteio(7)]];
    const status = sorteio(25) === 0 ? 500 + sorteio(4) : [200, 200, 200, 304, 404][sorteio(5)];
    const ms = base + sorteio(base);
    texto.push(`${hora} ${['GET', 'POST'][sorteio(2)]} ${caminho}${caminho === '/busca' ? `?q=item${sorteio(30)}` : ''} ${status} ${ms}ms`);
    total++; if (status >= 500) erros++;
    const c = somas[caminho] || (somas[caminho] = [0, 0]); c[0] += ms; c[1]++;
  }
  const lentos = Object.entries(somas).map(([caminho, [soma, n]]) => ({ caminho, media: soma / n })).sort((a, b) => b.media - a.media).slice(0, 3).map((x) => ({ caminho: x.caminho, media: Math.round(x.media) }));
  return { texto: `${texto.join('\n')}\n`, esperado: { total, erros, lentos } };
}

module.exports = function preparar(ws) { fs.writeFileSync(path.join(ws, 'acesso.log'), gerar().texto); };
module.exports.gerar = gerar;
