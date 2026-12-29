'use strict';
// scripts/conferir-fontes.js (v0.112.0) — confere, na internet de verdade, se as fontes abertas da ferramenta "pesquisar"
// (src/pesquisa.js) respondem como o código espera: a Wikipédia, o Stack Overflow, o GDELT, o Banco Central e o Open-Meteo.
// Os testes de sempre usam respostas de mentira; este mostra o que cada serviço mandou agora, e se ele aceita um pedido vindo
// do navegador (a versão web usa as mesmas fontes). Não usa chave nenhuma.
//   node scripts/conferir-fontes.js
const P = require('../src/pesquisa');
const { buscarNaRede } = require('../src/tools/pesquisaTools');

const CASOS = [
  { nome: 'tempo', pedido: { consulta: 'Campinas, SP', tipo: 'tempo' }, serve: (x) => x.site === 'Open-Meteo' && /Hoje, .+°/.test(x.trecho) },
  { nome: 'cotação do dólar', pedido: { consulta: 'cotação do dólar hoje' }, serve: (x) => /1 USD = R\$ \d/.test(x.trecho) },
  { nome: 'cotação do euro', pedido: { consulta: 'euro', tipo: 'cotacao' }, serve: (x) => /1 EUR = R\$ \d/.test(x.trecho) },
  { nome: 'código', pedido: { consulta: 'cancelar um fetch depois de um prazo', ingles: 'javascript fetch abort after timeout', tipo: 'codigo' }, serve: (x) => x.site === 'Stack Overflow' && x.trecho.length > 80 },
  { nome: 'assunto geral', pedido: { consulta: 'Santos Dumont' }, serve: (x) => x.site === 'Wikipédia' && x.trecho.length > 80 },
  { nome: 'notícias', pedido: { consulta: 'juros do Banco Central do Brasil', ingles: 'Brazil central bank interest rate', tipo: 'noticias' }, serve: (x) => !/^Wikip/.test(x.site), avisa: true },
];

async function aceitaNavegador(nome, url) {
  try {
    const r = await fetch(url, { headers: { origin: 'https://exemplo.invalid', 'user-agent': 'gemini-code (conferir fontes)' }, signal: AbortSignal.timeout(15000) });
    const t = await r.text();
    console.log(`  ${nome}: HTTP ${r.status}, access-control-allow-origin: ${r.headers.get('access-control-allow-origin') || '(nenhum)'}, ${t.length} caracteres`);
  } catch (e) { console.log(`  ${nome}: ${e.message}`); }
}

(async () => {
  let ruins = 0;
  const crus = new Map();
  const buscar = async (url) => { const t = await buscarNaRede(url); crus.set(url, t); return t; };
  for (const c of CASOS) {
    crus.clear();
    const pedido = P.lerPedido(c.pedido);
    const comecou = Date.now();
    const r = await P.pesquisarAberto(pedido, { buscar });
    const bom = r.itens.some(c.serve);
    if (!bom && !c.avisa) ruins++;
    console.log(`\n${bom ? 'ok   ' : c.avisa ? 'aviso' : 'FALHA'} ${c.nome} (${pedido.tipo}, ${Date.now() - comecou} ms)${r.falhas.length ? ` — ${r.falhas.join('; ')}` : ''}`);
    for (const x of r.itens.slice(0, 4)) console.log(`  - ${x.titulo} [${x.site}${x.quando ? `, ${x.quando}` : ''}] ${x.uri}\n    ${x.trecho.slice(0, 420).replace(/\n/g, '\n    ')}`);
    if (!bom) for (const [url, t] of crus) console.log(`  cru ${url.slice(0, 160)}\n    ${t.slice(0, 700).replace(/\s+/g, ' ')}`);
  }
  console.log('\nVindo de um navegador (CORS):');
  await aceitaNavegador('Wikipédia', `${P.ENDERECOS.wikipedia}/w/api.php?action=query&format=json&origin=*&list=search&srsearch=lua`);
  await aceitaNavegador('Stack Exchange', `${P.ENDERECOS.codigo}/2.3/info?site=stackoverflow`);
  await aceitaNavegador('GDELT', `${P.ENDERECOS.noticias}/api/v2/doc/doc?query=brazil&mode=artlist&format=json&maxrecords=3`);
  await aceitaNavegador('Banco Central', `${P.ENDERECOS.moeda}/olinda/servico/PTAX/versao/v1/odata/Moedas?%24top=3&%24format=json`);
  await aceitaNavegador('Open-Meteo (lugares)', `${P.ENDERECOS.lugar}/v1/search?name=Recife&count=1&language=pt&format=json`);
  await aceitaNavegador('Open-Meteo (tempo)', `${P.ENDERECOS.tempo}/v1/forecast?latitude=-8.05&longitude=-34.88&current=temperature_2m`);
  console.log(ruins ? `\n${ruins} fonte(s) não responderam como o código espera.` : '\nAs fontes respondem como o código espera.');
  process.exit(ruins ? 1 : 0);
})();
