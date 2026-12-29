#!/usr/bin/env node
// evals/comparar.js (v0.112.0) — quanto uma versão do gemini-code é melhor que a outra: as mesmas tarefas (evals/tasks),
// com o MESMO modelo e na MESMA máquina, uma versão depois da outra. O modelo é um aberto, que roda aqui mesmo: não
// gasta a cota de ninguém e qualquer pessoa repete a medida.
//
//   node evals/comparar.js --servidor http://127.0.0.1:8080/v1 --versao antes=/pasta/antiga --versao agora=.
//        [--tarefas a,b] [--rodadas 2] [--tempo 900] [--saida r.json] [--conversas PASTA]
//   node evals/comparar.js --motor /caminho/llama-server --modelo X.gguf ...   (liga e desliga o servidor sozinho)
//   node evals/comparar.js --juntar PASTA [--saida tudo.json]   (soma os relatórios de várias máquinas numa tabela só)
//   node evals/comparar.js --contar PASTA   (mostra, passo a passo, o que o agente fez nas --conversas guardadas)
//
// Cada tarefa roda numa casa (HOME) nova, sem nada da pessoa. A ordem das versões troca a cada rodada, para nenhuma
// ganhar por vir depois. O que é contado: passou ou não no verificador escondido, pedidos ao modelo, tokens e tempo.
// Uma medida com um modelo pequeno diz qual versão do AGENTE trabalha melhor; não diz a nota do Gemini.
'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const E = require('./run');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const portaLivre = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** Lê uma resposta em pedaços (SSE) do servidor: o que ela escreveu, o que chamou e os tokens. */
function lerResposta(texto) {
  const r = { texto: '', chamadas: [], fim: null, lidos: 0, reusados: 0, escritos: 0 };
  for (const linha of texto.split('\n')) {
    if (!linha.startsWith('data: ') || linha.includes('[DONE]')) continue;
    let j;
    try { j = JSON.parse(linha.slice(6)); } catch { continue; }
    const c = Array.isArray(j.choices) ? j.choices[0] : null;
    if (c) {
      if (c.finish_reason) r.fim = c.finish_reason;
      const d = c.delta || {};
      if (typeof d.content === 'string') r.texto += d.content;
      for (const t of Array.isArray(d.tool_calls) ? d.tool_calls : []) {
        const k = r.chamadas[t.index] || (r.chamadas[t.index] = { nome: '', args: '' });
        if (t.function) { k.nome += t.function.name || ''; k.args += t.function.arguments || ''; }
      }
    }
    if (j.usage) {
      r.lidos = Number(j.usage.prompt_tokens) || r.lidos;
      r.escritos = Number(j.usage.completion_tokens) || r.escritos;
      const det = j.usage.prompt_tokens_details;
      if (det) r.reusados = Number(det.cached_tokens) || r.reusados;
    }
  }
  r.chamadas = r.chamadas.filter(Boolean);
  return r;
}

/** Fica entre o gemini-code e o modelo, só nesta máquina, contando. `aoResponder(pedido, resposta)` a cada volta. */
async function criarContador(servidor, aoResponder) {
  const alvo = new URL(servidor);
  const s = http.createServer((req, res) => {
    const partes = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', () => {
      const corpo = Buffer.concat(partes);
      const t0 = Date.now();
      const p = http.request({
        host: alvo.hostname, port: alvo.port, method: req.method, path: alvo.pathname.replace(/\/$/, '') + req.url.replace(/^\/v1/, ''),
        headers: { ...req.headers, host: alvo.host, 'content-length': corpo.length },
      }, (r) => {
        const volta = [];
        res.writeHead(r.statusCode, r.headers);
        r.on('data', (c) => { volta.push(c); res.write(c); });
        r.on('end', () => {
          res.end();
          if (!/\/chat\/completions$/.test(req.url)) return;
          let pedido = {};
          try { pedido = JSON.parse(corpo.toString('utf8')); } catch { /* não é JSON: conta assim mesmo */ }
          const texto = Buffer.concat(volta).toString('utf8');
          aoResponder(pedido, { ...lerResposta(texto), ms: Date.now() - t0, status: r.statusCode, ...(r.statusCode === 200 ? {} : { erro: texto.slice(0, 500) }) });
        });
      });
      p.on('error', (e) => { if (!res.headersSent) res.writeHead(502); res.end(String(e.message)); });
      res.on('close', () => { if (!res.writableEnded) p.destroy(); }); // o gemini-code desistiu: o modelo para também
      p.end(corpo);
    });
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}/v1`, fechar: () => new Promise((r) => { s.close(r); s.closeAllConnections(); }) };
}

/** Liga o llama-server com o modelo e espera ele ficar pronto. */
async function ligarMotor(motor, modelo, { contexto = 40960, extras = [], prazoMs = 180000 } = {}) {
  const porta = await portaLivre();
  const linhas = [];
  const filho = spawn(motor, ['-m', modelo, '--host', '127.0.0.1', '--port', String(porta), '-c', String(contexto), '-np', '1', '--jinja', ...extras], { stdio: ['ignore', 'pipe', 'pipe'] });
  const guardar = (d) => { linhas.push(String(d)); if (linhas.length > 400) linhas.shift(); };
  filho.stdout.on('data', guardar);
  filho.stderr.on('data', guardar);
  let saiu = false;
  filho.on('exit', () => { saiu = true; });
  filho.on('error', () => { saiu = true; });
  const desligar = async () => { if (!saiu) { filho.kill('SIGTERM'); for (let i = 0; i < 50 && !saiu; i++) await espera(100); if (!saiu) filho.kill('SIGKILL'); } };
  const url = `http://127.0.0.1:${porta}`;
  for (const fim = Date.now() + prazoMs; Date.now() < fim;) {
    if (saiu) throw new Error(`O servidor do modelo não ligou:\n${linhas.join('').slice(-1500)}`);
    const ok = await fetch(`${url}/health`).then((r) => r.ok, () => false);
    if (ok) return { url: `${url}/v1`, desligar };
    await espera(500);
  }
  await desligar();
  throw new Error(`O servidor do modelo não ficou pronto em ${prazoMs / 1000} s.`);
}

/** Uma casa (HOME) só desta rodada: o modelo daqui, e nenhuma pergunta (os comandos rodam na sandbox). */
function novaCasa(base, url) {
  const casa = fs.mkdtempSync(path.join(base, 'casa-'));
  fs.mkdirSync(path.join(casa, '.gemini-code'));
  fs.writeFileSync(path.join(casa, '.gemini-code', 'config.json'), JSON.stringify({
    provider: 'openai', openaiBaseUrl: url, openaiApiKey: 'local', openaiModel: 'local', openaiCtx: 32768, openaiMaxTokens: 6000,
    openaiTimeoutMs: 900000, confirmShell: false,
  }));
  return casa;
}

function lerArgs(argv) {
  const o = { versoes: [], tarefas: null, rodadas: 1, tempo: 900, extras: [] };
  const COM_VALOR = new Set(['--servidor', '--motor', '--modelo', '--versao', '--tarefas', '--rodadas', '--tempo', '--saida', '--conversas', '--opcoes-do-motor', '--juntar', '--contar']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { o.ajuda = true; continue; }
    if (!COM_VALOR.has(a)) throw new Error(`Argumento desconhecido: ${a}`);
    if (argv[i + 1] === undefined) throw new Error(`${a} precisa de um valor.`);
    const v = argv[++i];
    if (a === '--versao') {
      const m = /^([\w.-]{1,40})=(.+)$/.exec(v);
      if (!m) throw new Error('--versao é NOME=PASTA (ex.: antes=/tmp/antiga).');
      const bin = path.join(path.resolve(m[2]), 'bin', 'gemini-code.js');
      if (!fs.existsSync(bin)) throw new Error(`Não achei o gemini-code em ${m[2]}.`);
      o.versoes.push({ nome: m[1], bin });
    } else if (a === '--tarefas') o.tarefas = v.split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--opcoes-do-motor') o.extras = v.split(' ').filter(Boolean);
    else if (a === '--rodadas' || a === '--tempo') {
      const n = Number(v);
      if (!Number.isSafeInteger(n) || n < 1 || n > 86400) throw new Error(`${a} precisa ser um número inteiro a partir de 1.`);
      o[a.slice(2)] = n;
    } else o[a.slice(2)] = v;
  }
  if (!o.ajuda && !o.juntar && !o.contar) {
    if (!o.versoes.length) throw new Error('Diga pelo menos uma versão: --versao agora=.');
    if (Boolean(o.servidor) === Boolean(o.motor)) throw new Error('Diga --servidor URL (um que já está ligado) ou --motor e --modelo.');
    if (o.motor && !o.modelo) throw new Error('--motor precisa de --modelo ARQUIVO.gguf.');
    E.listarTarefas(o.tarefas); // um nome errado para antes de ligar o modelo
  }
  return o;
}

const media = (lista) => (lista.length ? lista.reduce((a, b) => a + b, 0) / lista.length : 0);

/**
 * A mesma tarefa, na mesma rodada, nas duas versões: em quantas só uma delas acertou. `sorte`: a chance de um placar tão
 * desigual aparecer se as duas fossem iguais (o teste do sinal, dos dois lados). Com poucas rodadas ela é alta, e a
 * diferença não prova nada.
 */
function pares(resultados, [antes, agora]) {
  const chave = (x) => `${x.id} ${x.rodada}`;
  const dela = (nome) => new Map(resultados.filter((x) => x.versao === nome).map((x) => [chave(x), x.passou]));
  const a = dela(antes); const b = dela(agora);
  let soAntes = 0; let soAgora = 0; let iguais = 0;
  for (const [k, passou] of a) {
    if (!b.has(k)) continue;
    if (passou === b.get(k)) iguais++; else if (passou) soAntes++; else soAgora++;
  }
  const n = soAntes + soAgora;
  let soma = 0; let termo = 0.5 ** n; // a chance de 0 em n; as outras saem da anterior
  for (let k = 0; k <= Math.min(soAntes, soAgora); k++) { soma += termo; termo = (termo * (n - k)) / (k + 1); }
  return { soAntes, soAgora, iguais, sorte: n ? Math.min(1, 2 * soma) : 1 };
}

/** As tarefas que nunca serviram para ajustar o agente ("reservada" no task.json): as que dizem se a melhora é geral. */
const reservadas = () => new Set(E.listarTarefas().filter((t) => t.reservada).map((t) => t.id));

/** O resumo por versão e por tarefa, a partir dos resultados crus. */
function resumir(resultados, versoes) {
  const novas = reservadas();
  const placar = (lista, nome) => { const r = lista.filter((x) => x.versao === nome); return { passou: r.filter((x) => x.passou).length, total: r.length }; };
  const porVersao = Object.fromEntries(versoes.map((nome) => {
    const r = resultados.filter((x) => x.versao === nome);
    return [nome, {
      passou: r.filter((x) => x.passou).length, total: r.length, tempoEsgotado: r.filter((x) => x.estourouTempo).length,
      pedidos: media(r.map((x) => x.pedidos)), tokensLidos: Math.round(media(r.map((x) => x.lidos))), tokensEscritos: Math.round(media(r.map((x) => x.escritos))),
      segundos: Math.round(media(r.map((x) => x.ms)) / 1000),
      conhecidas: placar(resultados.filter((x) => !novas.has(x.id)), nome), reservadas: placar(resultados.filter((x) => novas.has(x.id)), nome),
    }];
  }));
  const porTarefa = [...new Set(resultados.map((x) => x.id))].map((id) => ({
    id, ...Object.fromEntries(versoes.map((nome) => { const r = resultados.filter((x) => x.id === id && x.versao === nome); return [nome, `${r.filter((x) => x.passou).length}/${r.length}`]; })),
  }));
  return { porVersao, porTarefa, ...(versoes.length === 2 ? { pares: pares(resultados, versoes) } : {}) };
}

function tabela(resumo, versoes) {
  const pct = (v) => (v.total ? `${Math.round((100 * v.passou) / v.total)}%` : '-');
  const grupo = (titulo, qual) => (versoes.some((v) => resumo.porVersao[v][qual].total)
    ? [`| ${titulo} | ${versoes.map((v) => { const g = resumo.porVersao[v][qual]; return `${g.passou}/${g.total} (${pct(g)})`; }).join(' | ')} |`] : []);
  const doisGrupos = versoes.some((v) => resumo.porVersao[v].conhecidas.total) && versoes.some((v) => resumo.porVersao[v].reservadas.total);
  const p = resumo.pares;
  return [
    `| Tarefa | ${versoes.join(' | ')} |`, `|---|${versoes.map(() => '---:').join('|')}|`,
    ...resumo.porTarefa.map((t) => `| ${t.id} | ${versoes.map((v) => t[v]).join(' | ')} |`),
    `| **Total** | ${versoes.map((v) => `**${resumo.porVersao[v].passou}/${resumo.porVersao[v].total} (${pct(resumo.porVersao[v])})**`).join(' | ')} |`,
    ...(doisGrupos ? [...grupo('só as tarefas já conhecidas', 'conhecidas'), ...grupo('só as que nunca serviram para ajustar nada', 'reservadas')] : []),
    `| Paradas pelo limite de tempo | ${versoes.map((v) => resumo.porVersao[v].tempoEsgotado).join(' | ')} |`,
    `| Pedidos ao modelo, em média | ${versoes.map((v) => resumo.porVersao[v].pedidos.toFixed(1)).join(' | ')} |`,
    `| Tokens lidos no último pedido, em média | ${versoes.map((v) => resumo.porVersao[v].tokensLidos).join(' | ')} |`,
    `| Tokens escritos, em média | ${versoes.map((v) => resumo.porVersao[v].tokensEscritos).join(' | ')} |`,
    `| Segundos por tarefa, em média | ${versoes.map((v) => resumo.porVersao[v].segundos).join(' | ')} |`,
    ...(p ? ['', `Na mesma tarefa e rodada: só a "${versoes[1]}" acertou ${p.soAgora}, só a "${versoes[0]}" acertou ${p.soAntes}, e as duas deram no mesmo ${p.iguais}. ` +
      `Se as duas fossem iguais, um placar assim ainda apareceria em ${p.sorte < 0.01 ? 'menos de 1' : Math.round(p.sorte * 100)}% das medições.`] : []),
  ].join('\n');
}

/** Roda tudo. @returns {Promise<{ resultados: object[], resumo: object, tabela: string }>} */
async function comparar(o, { log = console.log, rodarAgente = E.rodarAgente } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-comparar-'));
  const motor = o.motor ? await ligarMotor(o.motor, o.modelo, { extras: o.extras }) : null;
  let atual = null; let ordem = 0;
  const contador = await criarContador(motor ? motor.url : o.servidor, (pedido, r) => {
    if (!atual) return;
    atual.pedidos += 1; atual.lidos = r.lidos || atual.lidos; atual.escritos += r.escritos;
    if (r.erro) atual.erros.push(r.erro);
    if (o.conversas) {
      const pasta = path.join(o.conversas, `${atual.id}-${atual.versao}-${atual.rodada}`);
      fs.mkdirSync(pasta, { recursive: true });
      const ultima = (pedido.messages || []).filter((m) => m.role !== 'system').slice(-1)[0] || {};
      fs.writeFileSync(path.join(pasta, `${String(atual.pedidos).padStart(3, '0')}.json`), JSON.stringify({ ultima, ...r }, null, 1));
    }
  });
  const resultados = []; const nomes = o.versoes.map((v) => v.nome);
  try {
    for (let rodada = 1; rodada <= o.rodadas; rodada++) {
      for (const tarefa of E.listarTarefas(o.tarefas)) {
        const versoes = ordem++ % 2 ? [...o.versoes].reverse() : o.versoes;
        for (const v of versoes) {
          const ws = E.prepararWorkspace(tarefa, base);
          const casa = novaCasa(base, contador.url);
          atual = { id: tarefa.id, versao: v.nome, rodada, pedidos: 0, lidos: 0, escritos: 0, erros: [] };
          const exec = await rodarAgente({ command: process.execPath, args: [v.bin, 'run', tarefa.prompt] }, ws, o.tempo * 1000, { HOME: casa, USERPROFILE: casa, GIT_CONFIG_GLOBAL: os.devNull });
          const veredito = E.verificar(tarefa, ws);
          const r = { ...atual, passou: veredito.passou, detalhe: veredito.passou ? '' : veredito.detalhe, ms: exec.ms, estourouTempo: exec.estourou, codigoSaida: exec.codigo, fimDaSaida: exec.saida.slice(-1500) };
          atual = null;
          resultados.push(r);
          log(`${r.passou ? 'PASSOU' : 'FALHOU'}  ${tarefa.id}  ${v.nome}  rodada ${rodada}  ${Math.round(r.ms / 1000)} s  ${r.pedidos} pedidos${r.estourouTempo ? '  (tempo esgotado)' : ''}${r.passou ? '' : `  ${r.detalhe.split('\n')[0].slice(0, 160)}`}`);
          fs.rmSync(ws, { recursive: true, force: true }); fs.rmSync(casa, { recursive: true, force: true });
        }
      }
    }
  } finally {
    await contador.fechar();
    if (motor) await motor.desligar();
    fs.rmSync(base, { recursive: true, force: true });
  }
  const resumo = resumir(resultados, nomes);
  return { resultados, resumo, tabela: tabela(resumo, nomes) };
}

/** Os relatórios (.json) de uma pasta, somados. Só junta o que mediu as mesmas versões com o mesmo modelo. */
function juntar(pasta) {
  const partes = fs.readdirSync(pasta, { recursive: true }).map(String).filter((f) => f.endsWith('.json')).sort()
    .map((f) => { try { return JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')); } catch { return null; } })
    .filter((r) => r && Array.isArray(r.resultados) && r.resultados.length);
  if (!partes.length) throw new Error(`Nenhum relatório em ${pasta}.`);
  const modelos = [...new Set(partes.map((p) => p.modelo))];
  if (modelos.length > 1) throw new Error(`Os relatórios são de modelos diferentes (${modelos.join(', ')}): junte um de cada vez.`);
  const resultados = partes.flatMap((p) => p.resultados);
  const nomes = partes[0].versoes || [...new Set(resultados.map((r) => r.versao))];
  const resumo = resumir(resultados, nomes);
  return { modelo: modelos[0], versoes: nomes, resultados, resumo, tabela: tabela(resumo, nomes) };
}

const textoDaMensagem = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (x && x.text) || '').join('') : '');
const umaLinha = (t, n) => String(t).replace(/\s+/g, ' ').trim().slice(0, n);

/** As conversas guardadas, em poucas linhas por passo: o que voltou da ferramenta, o que o modelo disse e o que chamou. */
function contar(pasta) {
  if (!fs.existsSync(pasta)) return 'Nenhuma conversa guardada.';
  return fs.readdirSync(pasta).sort().map((nome) => {
    const passos = fs.readdirSync(path.join(pasta, nome)).filter((f) => f.endsWith('.json')).sort().map((f) => {
      const p = JSON.parse(fs.readFileSync(path.join(pasta, nome, f), 'utf8'));
      return [
        `  ${f.slice(0, 3)}  ${Math.round(p.ms / 1000)} s, ${p.lidos} lidos (${p.reusados} reusados), ${p.escritos} escritos, ${p.fim || (p.erro ? `erro ${p.status}` : 'cortado')}`,
        `      < ${p.ultima.role || '?'}: ${umaLinha(textoDaMensagem(p.ultima.content), 420)}`,
        ...(p.texto.trim() ? [`      > ${umaLinha(p.texto, 420)}`] : []),
        ...p.chamadas.map((c) => `      > ${c.nome} ${umaLinha(c.args, 520)}`),
        ...(p.erro ? [`      ! ${umaLinha(p.erro, 300)}`] : []),
      ].join('\n');
    });
    return `### ${nome}\n${passos.join('\n')}`;
  }).join('\n');
}

const USO = 'Uso: node evals/comparar.js (--servidor URL | --motor llama-server --modelo X.gguf) --versao NOME=PASTA [--versao NOME=PASTA] ' +
  '[--tarefas a,b] [--rodadas N] [--tempo SEGUNDOS] [--saida r.json] [--conversas PASTA] [--opcoes-do-motor "..."]\n' +
  '     node evals/comparar.js --juntar PASTA [--saida tudo.json]\n     node evals/comparar.js --contar PASTA';

async function main(argv) {
  const o = lerArgs(argv);
  if (o.ajuda) { console.log(USO); return 0; }
  if (o.contar) { console.log(contar(o.contar)); return 0; }
  const r = o.juntar ? juntar(o.juntar) : { modelo: o.modelo ? path.basename(o.modelo) : o.servidor, versoes: o.versoes.map((v) => v.nome), ...await comparar(o) };
  console.log(`\n${r.tabela}`);
  if (o.saida) fs.writeFileSync(o.saida, JSON.stringify({ quando: new Date().toISOString(), node: process.version, ...r }, null, 1));
  return 0;
}

if (require.main === module) main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.message); process.exitCode = 2; });

module.exports = { comparar, juntar, contar, resumir, tabela, pares, lerArgs, lerResposta, criarContador, ligarMotor, main };
