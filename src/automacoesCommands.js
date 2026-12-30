// src/automacoesCommands.js (v0.63.0) — "gemini-code automacao ...": as automações por nós pelo terminal.
//   (sem nada) / abrir             abre o editor de nós no navegador (o bin cuida, pelo src/siteComando.js)
//   listar | modelos
//   criar MODELO [--nome N] [--hora HH:MM] [--minutos N] [--url URL] [--quando "DD/MM/AAAA HH:MM"] [--ativar]
//                [--cidade NOME | --lat N --lon N]   (v0.64.0: os modelos do tempo)
//   ver ID | rodar ID | ativar ID | pausar ID | remover ID | historico [ID]
//   importar ARQUIVO.json [--ativar] | exportar ID [--saida ARQUIVO.json]
// Agendar usa o serviço de rotinas (gemini-code routines service): a automação ativa vira uma rotina "fluxo".
'use strict';

const fs = require('fs');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const AJUDA = [
  'Uso: gemini-code automacao                   abre o editor de nós no navegador (montar, rodar, agendar e a IA ajudando)',
  '     gemini-code automacao listar | modelos',
  '     gemini-code automacao criar MODELO [--hora 07:00] [--minutos 15] [--url URL] [--quando "18/11/2026 21:00"] [--nome N] [--ativar]',
  '     gemini-code automacao criar chuva --cidade "São Paulo" --ativar      (o tempo, em qualquer cidade: --cidade "Santa Cruz, RN")',
  '     gemini-code automacao rodar ID             roda agora e mostra cada nó',
  '     gemini-code automacao ativar ID | pausar ID | remover ID | ver ID | historico [ID]',
  '     gemini-code automacao importar ARQUIVO.json [--ativar] | exportar ID [--saida ARQUIVO.json]',
  '  O que é agendado roda pelo serviço de rotinas. Ligue-o em segundo plano com: gemini-code routines ligar',
  '  (ou, para ele ligar sozinho junto com o computador ou o celular: gemini-code routines boot).',
];

function lerFlags(args) {
  const f = { _: [] };
  const COM_VALOR = ['--nome', '--hora', '--minutos', '--url', '--quando', '--saida', '--porta', '--cidade', '--lat', '--lon'];
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (COM_VALOR.includes(a)) {
      if (i + 1 >= args.length) throw new Error(`${a} precisa de um valor`);
      f[a.slice(2)] = String(args[++i]);
    } else if (a === '--ativar') f.ativar = true;
    else if (a === '--sem-abrir') f.semAbrir = true;
    else if (a.startsWith('--')) throw new Error(`opção desconhecida: ${a.slice(0, 40)}`);
    else f._.push(a);
  }
  return f;
}

const linhasDoResumo = (F, f) => F.resumoDoFluxo(f).split('\n').map((t, i) => L(i === 0 ? 'ok' : 'texto', t));
function linhasDaExecucao(r) {
  const linhas = r.passos.map((p) => L(p.ok ? 'texto' : 'erro', `${p.ok ? '✓' : '✗'} ${p.no}${p.caminho ? ` (${p.caminho === 'sim' ? 'sim' : 'não'})` : ''}: ${p.ok ? p.resumo || 'ok' : p.erro}`));
  linhas.push(r.ok ? L('ok', `Pronto (${(r.ms / 1000).toFixed(1)} s).`) : L('erro', `Parou: ${r.erro}`));
  return linhas;
}

/**
 * @param {string[]} args
 * @param {{ fluxos?, store?, executar?, ask?, imprimir?, agora?: () => Date, sinal? }} [deps]
 */
async function executar(args = [], deps = {}) {
  const F = deps.fluxos || require('./automacoes/fluxos');
  const store = deps.store || F.criarStore();
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const agora = () => (deps.agora ? deps.agora() : new Date());
  const rodarFluxo = deps.executar || ((f, o) => require('./automacoes/motor').executar(f, o));
  /** v0.114.0: a cidade de --cidade: uma capital, ou a mais provável com esse nome no serviço de cidades. */
  const acharCidade = (nome) => (deps.tempo || require('./tempo').criarTempo()).achar(nome);
  const [sub, ...resto] = args;
  try {
    const f = lerFlags(resto);
    const exigir = () => {
      const fl = store.obter(f._[0] || '');
      if (!fl) throw new Error(f._[0] ? `a automação "${String(f._[0]).slice(0, 40)}" não existe (veja: gemini-code automacao listar)` : 'diga o id da automação (veja: gemini-code automacao listar)');
      return fl;
    };
    const avisoServico = L('dim', 'Para rodar no horário, deixe o serviço de rotinas ligado: gemini-code routines ligar (ou, junto com o computador ou o celular: gemini-code routines boot)');
    switch (sub) {
      case undefined:
      case 'ajuda':
      case 'help':
      case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'listar':
      case 'lista': {
        const lista = store.listar();
        if (!lista.length) return ok(L('texto', 'Nenhuma automação ainda.'), L('dim', 'Comece por um modelo: gemini-code automacao modelos'));
        return ok(...lista.map((x) => L(x.ativo ? 'ok' : 'texto', `${x.ativo ? '●' : '○'} ${x.id}: ${x.nome} — ${F.textoDoGatilho(x.gatilho)} (${x.nos.length} ${x.nos.length === 1 ? 'nó' : 'nós'}${x.ativo ? ', ativa' : ''})`)));
      }
      case 'modelos':
        return ok(...Object.keys(F.MODELOS).flatMap((k) => { const m = F.modelo(k, {}, agora()); return [L('ok', `${k}: ${m.nome}`), L('dim', `  ${m.descricao || ''} (${F.textoDoGatilho(m.gatilho)})`)]; }), L('dim', 'Criar: gemini-code automacao criar MODELO [--hora 07:00] [--ativar]'));
      case 'criar': {
        const id = f._[0];
        if (!id || !F.MODELOS[id]) return falha(`diga o modelo: ${Object.keys(F.MODELOS).join(', ')}`);
        let quando;
        if (f.quando) quando = require('./datas').lerDataHora(f.quando, { agora: agora(), futuro: 'obrigatorio', erroFormato: '--quando: use "DD/MM/AAAA HH:MM"', erroPassado: '--quando: essa data já passou' }).toISOString();
        // a cidade só serve aos modelos do tempo: nos outros, nada é procurado
        const doTempo = F.modelo(id, {}, agora()).nos.some((n) => n.tipo === 'http' && F.ehDoTempo(n.config.url));
        const lugar = f.cidade && doTempo ? await acharCidade(f.cidade) : null;
        const novo = store.salvar(F.modelo(id, { hora: f.hora, minutos: f.minutos, url: f.url, quando, nome: f.nome, lat: lugar ? lugar.lat : f.lat, lon: lugar ? lugar.lon : f.lon }, agora()));
        const final = f.ativar ? store.ativar(novo.id) : novo;
        const deOnde = lugar && lugar.onde ? [L('texto', `A cidade: ${lugar.nome} (${lugar.onde}). Não é essa? Diga o estado junto: --cidade "Santa Cruz, RN".`)] : [];
        return ok(L('ok', `Criada: ${final.id}${final.ativo ? ' (ativa)' : ''}.`), ...deOnde, ...linhasDoResumo(F, final), ...(final.ativo ? [avisoServico] : [L('dim', `Rodar agora: gemini-code automacao rodar ${final.id} · agendar: gemini-code automacao ativar ${final.id}`)]));
      }
      case 'ver': {
        const fl = exigir();
        return ok(...linhasDoResumo(F, fl), L('dim', fl.ativo ? 'Ativa (agendada).' : 'Parada.'));
      }
      case 'rodar': {
        const fl = exigir();
        const imprimir = deps.imprimir || (() => {});
        imprimir(L('dim', `Rodando "${fl.nome}"…`));
        const r = await rodarFluxo(fl, { origem: 'terminal', signal: deps.sinal });
        store.registrarExecucao(fl.id, { ...r, origem: 'terminal' });
        return { linhas: linhasDaExecucao(r), codigo: r.ok ? 0 : 1 };
      }
      case 'ativar': {
        const fl = store.ativar(exigir().id);
        return ok(L('ok', `"${fl.nome}" ativa: ${F.textoDoGatilho(fl.gatilho)}.`), avisoServico);
      }
      case 'pausar': {
        const fl = store.pausar(exigir().id);
        return ok(L('ok', `"${fl.nome}" parada (não roda mais no horário).`));
      }
      case 'remover': {
        const fl = exigir();
        const r = await ask(`Apagar a automação "${require('./ui/textoSeguro').paraExibir(String(fl.nome))}"${fl.ativo ? ' (ela está ativa)' : ''}? (s/N) `);
        if (!/^\s*s(im)?\s*$/i.test(String(r || ''))) return ok(L('dim', 'Nada mudou.'));
        store.remover(fl.id);
        return ok(L('ok', `Automação "${fl.nome}" apagada.`));
      }
      case 'historico':
      case 'histórico': {
        const lista = store.execucoes(f._[0] || null, 15);
        if (!lista.length) return ok(L('texto', 'Nenhuma execução ainda.'));
        return ok(...lista.map((e) => L(e.ok ? 'texto' : 'aviso', `${new Date(e.em).toLocaleString('pt-BR')} · ${e.fluxo} (${e.origem}): ${e.ok ? `${e.passos.length} passo(s) ok` : `parou — ${e.erro || '?'}`}`)));
      }
      case 'importar': {
        const arq = f._[0];
        if (!arq) return falha('diga o arquivo .json');
        const st = fs.statSync(arq);
        if (!st.isFile() || st.size > 512 * 1024) return falha('o arquivo precisa ser um JSON de até 512 KB');
        let bruto;
        try { bruto = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { return falha(`o JSON não abre (${e.message})`); }
        if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return falha('o arquivo não tem uma automação (um objeto JSON com "nome" e "nos")');
        delete bruto.id; // importar cria uma nova
        const novo = store.salvar(bruto);
        const final = f.ativar ? store.ativar(novo.id) : novo;
        return ok(L('ok', `Importada: ${final.id}${final.ativo ? ' (ativa)' : ''}.`), ...linhasDoResumo(F, final));
      }
      case 'exportar': {
        const fl = exigir();
        const json = JSON.stringify({ nome: fl.nome, ...(fl.descricao ? { descricao: fl.descricao } : {}), gatilho: fl.gatilho, inicio: fl.inicio, nos: fl.nos }, null, 2);
        if (!f.saida) return ok(...json.split('\n').map((t) => L('texto', t)));
        const destino = path.resolve(f.saida);
        fs.writeFileSync(destino, `${json}\n`, { flag: 'wx' }); // nunca por cima de outro arquivo
        return ok(L('ok', `Exportada para ${destino}`));
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

module.exports = { executar, AJUDA };
