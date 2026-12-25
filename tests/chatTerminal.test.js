'use strict';
// v0.49.1: o "gemini-code chat" num pseudo-terminal de verdade (o "script", do util-linux), com um modelo falso local.
// Ctrl+C durante a resposta PARA a resposta (e corta a conexão com o modelo) e o chat segue; numa confirmação, vale "não"
// e a ação não roda; com um comando rodando, interrompe o comando; duas vezes, sai sem deixar comando órfão; no "você>",
// sai. Antes, o Ctrl+C só fechava a leitura do teclado: a resposta seguia até o fim e o chat fechava sozinho depois.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const CLI = path.join(__dirname, '..', 'bin', 'gemini-code.js');
const temScript = (() => {
  if (process.platform !== 'linux') return false;
  try { execFileSync('script', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
})();
const pular = temScript ? false : 'sem o "script" (util-linux) para abrir um pseudo-terminal';
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
// v0.75.0: a chave colada no chat (montada em pedaços: a varredura de segredos do projeto não pode acusar este arquivo)
const SENHA_DB = 'Senh4' + 'Forte!x9';
const URI_DB = 'mongodb+srv://joao:' + encodeURIComponent(SENHA_DB) + '@cluster0.ab1cd.mongodb.net/loja';
// v0.89.0: o /conselho (os nomes dos conselheiros vêm da lista fixa do núcleo)
const N = require('../src/site/publico/conselho-nucleo');
// eslint-disable-next-line no-control-regex -- tirar as cores e os controles do terminal da tela é o objetivo
const LIMPAR = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r/g;

/** Modelo falso (API compatível com OpenAI): "comando: X" pede run_shell(X); senão escreve "palavra N" a cada 100 ms. */
async function modeloFalso(t) {
  const eventos = [];
  let quebrou = false;
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (d) => { corpo += d; });
    req.on('end', () => {
      const msgs = JSON.parse(corpo || '{}').messages || [];
      const ultima = msgs[msgs.length - 1] || {};
      // v0.89.0: o /conselho — cada conselheiro e o relator respondem em JSON (o provedor OpenAI não tem o modo JSON do
      // Gemini: o núcleo lê o objeto do texto); nenhum pedido do conselho leva ferramentas
      const sistema0 = String((msgs[0] && msgs[0].role === 'system' && msgs[0].content) || '');
      if (sistema0.includes('um conselho que diz, com honestidade')) {
        const quem = /Você é "([^"]+)"/.exec(sistema0);
        const texto = String(ultima.content || '');
        const ferramentas = (JSON.parse(corpo || '{}').tools || []).length;
        eventos.push(`conselho: ${quem ? quem[1] : 'relator'}${ferramentas ? ' COM FERRAMENTAS' : ''}${texto.includes('O objetivo da pessoa: ganhar dinheiro') ? ' (negócio' : ' (?'}${texto.includes('\u27e6R$ 2 mil\u27e7') ? ', R$ 2 mil)' : ')'}`);
        const resposta = quem
          ? { recusa: false, resumo: `opinião de ${quem[1]}`, pros: ['tem procura'], contras: ['margem apertada'], premissas: ['as academias aceitam'], teste: 'vender 10 numa semana', pergunta: 'qual o preço?', gravidade: 'baixa', confianca: 'media', nota: 5 }
          : { recusa: false, frase: 'Teste antes: falta saber se as academias compram.', forcas: ['procura'], riscos: ['margem'], mudancas: ['comece com uma academia'], premissas: ['as academias aceitam'], teste: { oQue: 'a procura', como: 'oferecer em 3 academias', sucesso: '10 pedidos', prazo: '1 semana' }, mudaria: '10 pedidos na semana', divergencias: '', perguntas: ['qual o preço?'], veredito: 'vale' };
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(resposta) } }] })}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.107.0: aprender sozinha: a reflexão é um pedido à parte, sem ferramentas; a pergunta seguinte já traz a lição
      if (sistema0.includes('a parte do gemini-code que aprende com o uso')) {
        eventos.push(`refletiu${(JSON.parse(corpo || '{}').tools || []).length ? ' COM FERRAMENTAS' : ''}`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify({ licoes: [{ tipo: 'gosto', texto: 'Responder em uma frase só', prova: 'prefiro uma frase só', quando: [] }] }) } }] })}\n\n`);
        setTimeout(() => res.end('data: [DONE]\n\n'), 300);
        return;
      }
      if (ultima.role === 'user' && /^(prefiro uma frase só|e agora\?|ainda lembra\?)/.test(String(ultima.content || ''))) {
        eventos.push(`${String(ultima.content).split(/[\n,]/)[0]} ${sistema0.includes('- Responder em uma frase só') ? '(sabe)' : '(não sabe)'}`);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'combinado' } }] })}\n\n`);
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.73.0: depois do comando "echo quebra-depois", o modelo falha uma vez (HTTP 400); no "continue", ele vê se o
      // resultado da ferramenta continuou na conversa
      const comFerramenta = msgs.some((m) => m.role === 'tool' && String(m.content || '').includes('quebra-depois'));
      if (ultima.role === 'tool' && comFerramenta && !quebrou) {
        quebrou = true;
        eventos.push('quebrou');
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'quebrou de propósito' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (ultima.role === 'user' && /^continue$/.test(String(ultima.content || '')) && comFerramenta) {
        eventos.push('continuou com a ferramenta na conversa');
        ev({ choices: [{ delta: { content: 'continuei com o que a ferramenta devolveu' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.76.0: a IA pediu a chave (pedir_segredo): o resultado diz se foi guardada, nunca o valor
      if (ultima.role === 'tool' && /Guardadas? no cofre: MONGODB_URI|não deu agora: MONGODB_URI/.test(String(ultima.content || ''))) {
        const tudo = JSON.stringify(msgs);
        const c = String(ultima.content);
        eventos.push(`${/Guardadas? no cofre/.test(c) ? 'guardou' : 'não deu'}${/não deu agora: STRIPE_SECRET_KEY/.test(c) ? ' (e não deu a do Stripe)' : ''}${tudo.includes(SENHA_DB) || tudo.includes(encodeURIComponent(SENHA_DB)) ? ' E VIU A SENHA' : ''}`);
        ev({ choices: [{ delta: { content: 'chave guardada, vou usar process.env.MONGODB_URI' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      if (ultima.role === 'tool') { eventos.push('depois da ferramenta'); ev({ choices: [{ delta: { content: 'feito' } }] }); res.end('data: [DONE]\n\n'); return; }
      // v0.77.0: duas de uma vez
      if (ultima.role === 'user' && String(ultima.content || '') === 'pede-as-chaves') {
        eventos.push('pediu as chaves');
        ev({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c10', type: 'function', function: { name: 'pedir_segredo', arguments: JSON.stringify({ chaves: [{ nome: 'MONGODB_URI', motivo: 'o banco da loja' }, { nome: 'STRIPE_SECRET_KEY', motivo: 'cobrar no site' }] }) } }] } }] });
        ev({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      if (ultima.role === 'user' && String(ultima.content || '') === 'pede-a-chave') {
        eventos.push('pediu a chave');
        ev({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c9', type: 'function', function: { name: 'pedir_segredo', arguments: JSON.stringify({ nome: 'MONGODB_URI', motivo: 'conectar o site da loja ao banco' }) } }] } }] });
        ev({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.74.0: a IA ofendida encerra (a marca chega partida em pedaços); depois, uma conversa nova responde na hora
      if (ultima.role === 'user' && /ofensa-de-teste/.test(String(ultima.content || ''))) {
        eventos.push('encerrou');
        for (const p of ['Peço respeito. Vou encerrar esta conversa por aqui. [ENCER', 'RAR CONV', 'ERSA]']) ev({ choices: [{ delta: { content: p } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.75.0: a chave colada foi para o cofre: o modelo recebe só o nome (e nunca a senha, em nenhuma mensagem)
      if (ultima.role === 'user' && /\$MONGODB_URI/.test(String(ultima.content || ''))) {
        const tudo = JSON.stringify(msgs);
        eventos.push(`recebeu o nome${tudo.includes(SENHA_DB) || tudo.includes(encodeURIComponent(SENHA_DB)) ? ' E A SENHA' : ''}`);
        ev({ choices: [{ delta: { content: 'vou usar process.env.MONGODB_URI' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.87.0: o /estudo: o pedido leva a instrução do tutor (no nível e na matéria escolhidos) e a ferramenta "estudo"
      if (ultima.role === 'user' && String(ultima.content || '') === 'estuda-comigo') {
        const sistema = String((msgs[0] && msgs[0].role === 'system' && msgs[0].content) || '');
        const nomes = (JSON.parse(corpo || '{}').tools || []).map((x) => x && x.function && x.function.name);
        const nivel = /Nível: ([^.]+)\./.exec(sistema);
        eventos.push(sistema.includes('MODO DE ESTUDO LIGADO')
          ? `tutor (${nivel ? nivel[1] : '?'}${sistema.includes('"Física"') ? ', Física' : ''})${nomes.includes('estudo') ? ' com a ferramenta estudo' : ''}`
          : 'sem o tutor');
        ev({ choices: [{ delta: { content: 'tutor pronto' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      // v0.89.0: a conversa segue do veredito do conselho: ele e a fala "Conselho: <ideia>" estão no histórico
      if (ultima.role === 'user' && String(ultima.content || '') === 'e o conselho?') {
        const viu = msgs.some((x) => x.role === 'assistant' && /Nota do conselho: 5 de 10/.test(String(x.content || '')));
        const fala = msgs.find((x) => x.role === 'user' && String(x.content || '').startsWith('Conselho: '));
        eventos.push(`${viu ? 'viu' : 'NÃO viu'} o veredito e a fala "${fala ? String(fala.content).split('\n')[0] : '?'}"`);
        ev({ choices: [{ delta: { content: 'visto' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      if (ultima.role === 'user' && String(ultima.content || '') === 'oi de novo') {
        eventos.push(`respondeu com ${msgs.filter((m) => m.role === 'user').length} fala(s) na conversa`);
        ev({ choices: [{ delta: { content: 'olá de novo' } }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      const m = /comando:\s*(.+)$/.exec(String(ultima.content || ''));
      if (m) {
        eventos.push(`pede run_shell`);
        // v0.73.0: uma fala antes da ferramenta (o filtro de palavrões segura a última palavra: ela tem de sair antes do aviso)
        if (/quebra-depois/.test(m[1])) ev({ choices: [{ delta: { content: 'vou rodar o comando' } }] });
        ev({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'run_shell', arguments: JSON.stringify({ command: m[1] }) } }] } }] });
        ev({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
        res.end('data: [DONE]\n\n');
        return;
      }
      eventos.push(`texto: ${String(ultima.content || '').slice(0, 80)}`);
      let i = 0;
      const tique = setInterval(() => {
        if (++i > 80) { clearInterval(tique); eventos.push('terminou'); res.end('data: [DONE]\n\n'); return; }
        ev({ choices: [{ delta: { content: `palavra ${i} ` } }] });
      }, 100);
      res.on('close', () => { if (i <= 80) { clearInterval(tique); eventos.push(`cortou na palavra ${i}`); } });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.closeAllConnections?.(); srv.close(); });
  return { porta: srv.address().port, eventos };
}

/** Servidor MCP mínimo (stdio): responde initialize e tools/list e fica vivo; grava o próprio pid. */
const MCP_FALSO = `const fs = require('fs');
fs.writeFileSync(process.argv[2], String(process.pid));
require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  let m; try { m = JSON.parse(l); } catch { return; }
  if (m.id === undefined) return;
  const r = m.method === 'initialize' ? { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'falso', version: '1' } }
    : m.method === 'tools/list' ? { tools: [] } : {};
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r }) + '\\n');
});`;

// O "script" abre o pseudo-terminal e roda o chat numa sessão própria: um SIGKILL só no "script" deixava o node do chat
// vivo por um instante, gravando em ~/.gemini-code enquanto a limpeza apagava a pasta (ENOTEMPTY com a máquina
// carregada, v0.100.0). A limpeza mata também os descendentes do "script", achados no /proc, e espera cada um sumir.
function estadoEPai(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    // o nome do programa vai entre parênteses e pode ter espaço: os campos contam depois do último ")"
    const campos = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return { estado: campos[0], pai: Number(campos[1]) };
  } catch { return null; }
}
function descendentesDe(raiz) {
  let nomes;
  try { nomes = fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)); } catch { return []; }
  const pais = new Map();
  for (const n of nomes) { const s = estadoEPai(n); if (s) pais.set(Number(n), s.pai); }
  const achados = [];
  const visitar = (pid) => { for (const [filho, pai] of pais) if (pai === pid && !achados.includes(filho)) { achados.push(filho); visitar(filho); } };
  visitar(raiz);
  return achados;
}
// um zumbi (morto, esperando o pai) já não grava nada
const vivo = (pid) => { const s = estadoEPai(pid); return Boolean(s) && s.estado !== 'Z' && s.estado !== 'X'; };

/**
 * Abre o chat num pseudo-terminal; devolve como escrever, esperar um texto na tela e saber se saiu. `rede`: um arquivo JS
 * carregado antes do gemini-code (as listas de modelos fictícias); `comando`: outro comando no lugar do chat.
 */
function abrirChat(t, porta, { mcp = false, config = {}, rede = '', comando = 'chat' } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pty-home-'));
  const projeto = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-pty-proj-'));
  // A limpeza primeiro mata o chat e espera ele sair, e só então apaga as pastas. Os t.after rodam na ordem em que foram
  // registrados: antes, a pasta era apagada com o chat ainda gravando em ~/.gemini-code (ENOTEMPTY, v0.94.0). O
  // maxRetries cobre o node dentro do "script", que ainda pode fechar um arquivo logo depois que o "script" saiu.
  let encerrar = async () => {};
  t.after(async () => {
    await encerrar();
    for (const d of [home, projeto]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  fs.mkdirSync(path.join(home, '.gemini-code'));
  fs.writeFileSync(path.join(home, '.gemini-code', 'config.json'), JSON.stringify({
    configVersion: 99, provider: 'openai', openaiBaseUrl: `http://127.0.0.1:${porta}/v1`, openaiApiKey: 'sk-teste',
    openaiModel: 'modelo-falso', autoGit: false, confiancaProjeto: 'sempre', shellSandbox: 'off', ...config,
  }));
  const pidMcp = path.join(home, 'mcp.pid');
  if (mcp) {
    fs.writeFileSync(path.join(home, 'mcp-falso.js'), MCP_FALSO);
    fs.writeFileSync(path.join(home, '.gemini-code', 'mcp.json'), JSON.stringify({ mcpServers: { falso: { command: process.execPath, args: [path.join(home, 'mcp-falso.js'), pidMcp] } } }));
  }
  const env = { ...process.env, HOME: home, USERPROFILE: home, TERM: 'xterm-256color', COLUMNS: '160', LINES: '40' };
  for (const k of ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GEMINI_CODE_OPENAI_KEY', 'GEMINI_CODE_OPENAI_URL', 'NO_COLOR', 'GEMINI_CODE_SOLO',
    // v0.100.0: as chaves das outras IAs da máquina não entram (mudariam o que o /ia mostra)
    'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENROUTER_API_KEY', 'GROQ_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY']) delete env[k];
  if (rede) fs.writeFileSync(path.join(home, 'rede.js'), rede);
  const p = spawn('script', ['-qfec', `'${process.execPath}'${rede ? ` -r '${path.join(home, 'rede.js')}'` : ''} '${CLI}' ${comando}`, '/dev/null'], { cwd: projeto, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let tela = '';
  let saiu = false;
  p.stdout.on('data', (d) => { tela += String(d).replace(LIMPAR, ''); });
  const saida = new Promise((r) => p.on('exit', () => { saiu = true; r(); }));
  encerrar = async () => {
    // o node do chat (e o que ele abriu, como o servidor MCP falso) morre junto com o "script", e a pasta só é apagada
    // depois que nenhum deles pode mais gravar nela
    const filhos = saiu ? [] : descendentesDe(p.pid);
    if (!saiu) p.kill('SIGKILL');
    for (const f of filhos) { try { process.kill(f, 'SIGKILL'); } catch { /* já tinha saído */ } }
    const fim = Date.now() + 5000;
    while (Date.now() < fim && filhos.some(vivo)) await dormir(30);
    await Promise.race([saida, dormir(5000)]);
  };
  const esperar = async (re, ms, desde = 0) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim) {
      const m = re.exec(tela.slice(desde));
      if (m) return desde + m.index + m[0].length;
      if (saiu) break;
      await dormir(30);
    }
    assert.fail(`não apareceu ${re} em ${ms} ms. Tela:\n${tela.slice(-1500)}`);
  };
  const esperarSair = async (ms) => {
    const fim = Date.now() + ms;
    while (Date.now() < fim && !saiu) await dormir(30);
    return saiu;
  };
  const lerConfig = () => JSON.parse(fs.readFileSync(path.join(home, '.gemini-code', 'config.json'), 'utf8'));
  return { escrever: (s) => p.stdin.write(s), esperar, esperarSair, projeto, tela: () => tela, pidMcp, lerConfig };
}

test('chat no terminal: Ctrl+C durante a resposta para a resposta e corta a conexão; o chat segue; no "você>", sai', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('conta uma história\r');
  pos = await chat.esperar(/palavra 3 /, 15000, pos);
  const inicio = Date.now();
  chat.escrever('\x03');
  pos = await chat.esperar(/resposta parada[\s\S]*você> /, 5000, pos);
  assert.ok(Date.now() - inicio < 3000, 'parou logo');
  await dormir(300);
  assert.ok(modelo.eventos.some((e) => e.startsWith('cortou na palavra')), `a conexão com o modelo foi cortada: ${modelo.eventos}`);
  assert.ok(!modelo.eventos.includes('terminou'));
  // o chat continua: outra pergunta funciona
  chat.escrever('outra\r');
  pos = await chat.esperar(/palavra 2 /, 15000, pos);
  chat.escrever('\x03');
  await chat.esperar(/resposta parada[\s\S]*você> /, 5000, pos);
  // no "você>", Ctrl+C sai
  chat.escrever('\x03');
  assert.equal(await chat.esperarSair(5000), true, 'saiu com Ctrl+C no "você>"');
});

test('chat no terminal: Ctrl+C numa confirmação vale "não" — a ação não roda e o modelo não é chamado de novo', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  const alvo = path.join(chat.projeto, 'NAO-DEVIA-EXISTIR');
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever(`roda o comando: touch ${alvo}\r`);
  pos = await chat.esperar(/\(s\/n/, 15000, pos);
  chat.escrever('\x03');
  await chat.esperar(/resposta parada[\s\S]*você> /, 5000, pos);
  await dormir(500);
  assert.equal(fs.existsSync(alvo), false, 'o comando não rodou');
  assert.deepEqual(modelo.eventos, ['pede run_shell'], 'o modelo não foi chamado de novo');
});

test('chat no terminal: Ctrl+C interrompe o comando rodando; duas vezes sai sem deixar comando órfão', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  // 1) um comando comum: o Ctrl+C o interrompe e o chat volta para o "você>"
  chat.escrever('roda o comando: sleep 20\r');
  pos = await chat.esperar(/\(s\/n/, 15000, pos);
  chat.escrever('s\r');
  await dormir(700);
  let inicio = Date.now();
  chat.escrever('\x03');
  pos = await chat.esperar(/parando a resposta e o comando em andamento[\s\S]*resposta parada[\s\S]*você> /, 5000, pos);
  assert.ok(Date.now() - inicio < 3000, 'o comando foi interrompido logo');
  // 2) um comando que ignora o Ctrl+C: o segundo Ctrl+C sai na hora, e o comando não fica rodando sozinho
  const duracao = `47.${process.pid}${Math.floor(Math.random() * 1000)}`; // única: outra suíte rodando junto não confunde
  chat.escrever(`roda o comando: trap '' INT; sleep ${duracao}\r`);
  pos = await chat.esperar(/\(s\/n/, 15000, pos);
  chat.escrever('s\r');
  await dormir(700);
  chat.escrever('\x03');
  await chat.esperar(/parando a resposta/, 3000, pos);
  inicio = Date.now();
  chat.escrever('\x03');
  assert.equal(await chat.esperarSair(3000), true, 'o segundo Ctrl+C saiu');
  assert.ok(Date.now() - inicio < 2000);
  await dormir(300);
  const sobrou = fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).filter((n) => {
    try { return fs.readFileSync(`/proc/${n}/cmdline`, 'utf8') === `sleep\u0000${duracao}\u0000`; } catch { return false; }
  });
  assert.deepEqual(sobrou, [], 'nenhum comando órfão');
});

test('chat no terminal: no "você>", Ctrl+C com texto digitado só apaga a linha; Ctrl+D sai mesmo com um servidor MCP vivo', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta, { mcp: true });
  let pos = await chat.esperar(/você> /, 20000);
  // Ctrl+C com uma mensagem pela metade: antes saía (e a mensagem se perdia); agora só limpa a linha
  chat.escrever('mensagem pela metade');
  await dormir(300);
  chat.escrever('\x03');
  assert.equal(await chat.esperarSair(1000), false, 'o chat continua aberto');
  chat.escrever('oi\r');
  pos = await chat.esperar(/palavra 1 /, 15000, pos);
  assert.deepEqual(modelo.eventos.filter((e) => e.startsWith('texto')), ['texto: oi'], 'a mensagem enviada foi só "oi"');
  chat.escrever('\x03');
  await chat.esperar(/resposta parada[\s\S]*você> /, 5000, pos);
  // o servidor MCP subiu com a primeira mensagem e segue vivo; Ctrl+D (fim da entrada) no "você>" tem de sair
  const pid = Number(fs.readFileSync(chat.pidMcp, 'utf8'));
  assert.ok(pid > 0);
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true, 'saiu com Ctrl+D (antes ficava pendurado pelo servidor MCP)');
  await dormir(300);
  // morto = sumiu, ou virou zumbi (estado Z: já encerrado, só esperando quem o recolha — num contêiner o processo 1
  // nem sempre recolhe órfãos)
  let estado = '';
  try { estado = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].charAt(0); } catch { /* já sumiu */ }
  assert.ok(estado === '' || estado === 'Z', `e o servidor MCP foi encerrado junto (estado: ${estado})`);
});

test('chat no terminal: um erro depois de uma ferramenta guarda o que foi feito; "continue" segue de onde parou (v0.73.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('roda o comando: echo quebra-depois\r');
  pos = await chat.esperar(/\(s\/n/, 15000, pos);
  chat.escrever('s\r');
  assert.match(chat.tela(), /vou rodar o comando\s*→ usando ferramenta: run_shell/, 'a fala inteira sai antes do aviso da ferramenta');
  pos = await chat.esperar(/Erro: [\s\S]*quebrou de propósito[\s\S]*escreva "continue" para seguir de onde parou[\s\S]*você> /, 15000, pos);
  assert.deepEqual(modelo.eventos, ['pede run_shell', 'quebrou']);
  chat.escrever('continue\r');
  await chat.esperar(/continuei com o que a ferramenta devolveu/, 15000, pos);
  assert.deepEqual(modelo.eventos, ['pede run_shell', 'quebrou', 'continuou com a ferramenta na conversa'], 'o resultado do comando continuou na conversa');
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: a IA ofendida encerra a conversa — a marca não aparece; nada mais vai até o /nova (v0.74.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('ofensa-de-teste\r');
  pos = await chat.esperar(/Vou encerrar esta conversa por aqui\.[\s\S]*Esta conversa foi encerrada porque a IA foi ofendida[\s\S]*Digite \/nova\.[\s\S]*você> /, 15000, pos);
  assert.ok(!chat.tela().includes('ENCERRAR'), 'a marca nunca aparece');
  chat.escrever('oi de novo\r');
  pos = await chat.esperar(/Esta conversa foi encerrada[\s\S]*Digite \/nova\.[\s\S]*você> /, 10000, pos);
  assert.deepEqual(modelo.eventos, ['encerrou'], 'o modelo não foi chamado de novo');
  chat.escrever('/nova\r');
  pos = await chat.esperar(/conversa nova[\s\S]*você> /, 10000, pos);
  chat.escrever('oi de novo\r');
  await chat.esperar(/olá de novo/, 15000, pos);
  assert.deepEqual(modelo.eventos, ['encerrou', 'respondeu com 1 fala(s) na conversa'], 'a conversa nova começa do zero');
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: a chave colada pergunta antes; "c" não manda nada; "g" guarda no cofre e o modelo recebe só o nome (v0.75.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever(`conecta no ${URI_DB} por favor\r`);
  pos = await chat.esperar(/parece ter uma chave \(MongoDB\)[\s\S]*\(g\/m\/c\) /, 10000, pos);
  chat.escrever('c\r');
  pos = await chat.esperar(/Nada foi enviado\.[\s\S]*você> /, 10000, pos);
  assert.deepEqual(modelo.eventos, [], 'nada foi para o modelo');
  chat.escrever(`conecta no ${URI_DB} por favor\r`);
  pos = await chat.esperar(/\(g\/m\/c\) /, 10000, pos);
  chat.escrever('g\r');
  pos = await chat.esperar(/Guardei MONGODB_URI \(MongoDB\) no cofre, cifrado\. A IA recebe só \$MONGODB_URI\./, 10000, pos);
  pos = await chat.esperar(/vou usar process\.env\.MONGODB_URI[\s\S]*você> /, 15000, pos);
  assert.deepEqual(modelo.eventos, ['recebeu o nome'], 'o modelo recebeu só o nome');
  // v0.100.0: as linhas com a chave saíram do histórico: a seta para cima mostra o "g" e o "c", nunca a chave
  chat.escrever('\x1b[A'.repeat(6));
  await dormir(400);
  assert.ok(!chat.tela().slice(pos).includes(SENHA_DB), 'a seta para cima não traz a chave de volta');
  chat.escrever('\x15\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: a IA pede a chave (pedir_segredo) — a pessoa digita sem eco, vai para o cofre e o modelo não vê (v0.76.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('pede-a-chave\r');
  pos = await chat.esperar(/A IA pede uma chave para o projeto:[\s\S]*MONGODB_URI — para quê \(segundo a IA\): conectar o site da loja ao banco[\s\S]*Cole MONGODB_URI \(ele não aparece na tela/, 15000, pos);
  chat.escrever(`${URI_DB}\r`);
  await chat.esperar(/chave guardada, vou usar process\.env\.MONGODB_URI[\s\S]*você> /, 15000, pos);
  assert.deepEqual(modelo.eventos, ['pediu a chave', 'guardou'], 'o modelo soube só que foi guardada');
  const tela = chat.tela();
  assert.ok(!tela.includes(SENHA_DB) && !tela.includes(encodeURIComponent(SENHA_DB)), 'a chave não apareceu na tela');
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: a IA pede duas chaves — uma pergunta escondida por chave, o <db_password> do Atlas é recusado e pedido de novo, Enter vazio pula (v0.77.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('pede-as-chaves\r');
  pos = await chat.esperar(/A IA pede 2 chaves para o projeto:[\s\S]*MONGODB_URI — para quê[\s\S]*STRIPE_SECRET_KEY — para quê[\s\S]*Cole MONGODB_URI \(ele não aparece na tela/, 15000, pos);
  // o marcador do Atlas: recusado, com o motivo, e a mesma chave é pedida de novo
  chat.escrever(`${URI_DB.replace(encodeURIComponent(SENHA_DB), '<db_password>')}\r`);
  pos = await chat.esperar(/✗ troque <db_password> pela senha do usuário do banco[\s\S]*Cole MONGODB_URI \(ele não aparece/, 10000, pos);
  chat.escrever(`${URI_DB}\r`);
  pos = await chat.esperar(/🔒 MONGODB_URI foi para o cofre \(MongoDB\)[\s\S]*Cole STRIPE_SECRET_KEY \(ele não aparece/, 10000, pos);
  chat.escrever('\r'); // pula a do Stripe
  await chat.esperar(/chave guardada, vou usar process\.env\.MONGODB_URI[\s\S]*você> /, 15000, pos);
  assert.deepEqual(modelo.eventos, ['pediu as chaves', 'guardou (e não deu a do Stripe)'], 'o modelo soube só o que foi guardado');
  const tela = chat.tela();
  assert.ok(!tela.includes(SENHA_DB) && !tela.includes(encodeURIComponent(SENHA_DB)), 'a chave não apareceu na tela');
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: /estudo liga o tutor no nível e na matéria pedidos (a instrução e a ferramenta "estudo"); /estudo off desliga (v0.87.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  chat.escrever('/estudo enem Física\r');
  pos = await chat.esperar(/Modo de estudo LIGADO \(Ensino médio, ENEM e vestibular · Física\)[\s\S]*você \[estudo\]> /, 10000, pos);
  chat.escrever('estuda-comigo\r');
  pos = await chat.esperar(/tutor pronto[\s\S]*você \[estudo\]> /, 15000, pos);
  chat.escrever('/estudo off\r');
  pos = await chat.esperar(/Modo de estudo desligado[\s\S]*você> /, 10000, pos);
  chat.escrever('estuda-comigo\r');
  await chat.esperar(/tutor pronto[\s\S]*você> /, 15000, pos);
  assert.deepEqual(modelo.eventos, ['tutor (Ensino médio, ENEM e vestibular, Física) com a ferramenta estudo', 'sem o tutor']);
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: /conselho pergunta o objetivo, o que a pessoa tem e para quem é; cinco conselheiros e o relator sem ferramentas; o veredito fica na conversa; Ctrl+C numa pergunta não manda nada (v0.89.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  const ideia = 'Vender marmitas fit para as academias do bairro';
  let pos = await chat.esperar(/você> /, 20000);
  // Ctrl+C numa pergunta: nada vai para a IA, e o chat segue
  chat.escrever(`/conselho ${ideia}\r`);
  pos = await chat.esperar(/Objetivo \(1 a 5; Enter pula\): /, 10000, pos);
  chat.escrever('\x03');
  pos = await chat.esperar(/conselho cancelado: nada foi enviado[\s\S]*você> /, 10000, pos);
  assert.deepEqual(modelo.eventos, []);
  // as três perguntas: 1 (ganhar dinheiro), o que tem e Enter pula para quem é
  chat.escrever(`/conselho ${ideia}\r`);
  pos = await chat.esperar(/Objetivo \(1 a 5; Enter pula\): /, 10000, pos);
  chat.escrever('1\r');
  pos = await chat.esperar(/O que você já tem para começar\?[^\n]*Enter pula\): /, 10000, pos);
  chat.escrever('R$ 2 mil\r');
  pos = await chat.esperar(/Para quem é\? \(Enter pula\): /, 10000, pos);
  chat.escrever('\r');
  pos = await chat.esperar(/Conselho: 🧪 Teste antes de investir[\s\S]*Nota do conselho: 5 de 10[\s\S]*o veredito ficou na conversa[\s\S]*você> /, 20000, pos);
  const tela = chat.tela();
  for (const c of N.CONSELHEIROS) assert.ok(tela.includes(`${c.emoji} ${c.nome}: nota 5`), `o andamento mostra ${c.nome}`);
  const doConselho = modelo.eventos.filter((e) => e.startsWith('conselho: '));
  assert.equal(doConselho.length, 6);
  assert.deepEqual(doConselho.slice(0, 5).sort(), N.CONSELHEIROS.map((c) => `conselho: ${c.nome} (negócio, R$ 2 mil)`).sort(), 'cada conselheiro com a sua lente, sem ferramentas');
  assert.equal(doConselho[5], 'conselho: relator (negócio, R$ 2 mil)', 'o relator por último');
  // a conversa segue do veredito (ele e a fala "Conselho: <ideia>" ficaram no histórico)
  chat.escrever('e o conselho?\r');
  await chat.esperar(/visto[\s\S]*você> /, 15000, pos);
  assert.equal(modelo.eventos[modelo.eventos.length - 1], `viu o veredito e a fala "Conselho: ${ideia}"`);
  chat.escrever('\x04');
  assert.equal(await chat.esperarSair(5000), true);
});

test('chat no terminal: um /comando que não existe não vai para a IA (sugere o parecido); /, /imagem sozinho e /ajuda ajudam; um caminho vai (v0.90.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta);
  let pos = await chat.esperar(/você> /, 20000);
  for (const [linha, re] of [
    ['/xyz', /Comando desconhecido: \/xyz\. Todos os comandos: \/help\n[\s\S]*você> /],
    ['/estudoo física', /Comando desconhecido: \/estudoo\. Você quis dizer: \/estudo\? Todos os comandos: \/help\n[\s\S]*você> /],
    ['/conselh uma ideia', /Você quis dizer: \/conselho\?[\s\S]*você> /],
    ['/', /Digite \/help para ver os comandos do chat\.\n[\s\S]*você> /],
    ['/imagem', /Uso: \/imagem ARQUIVO \[pergunta\][\s\S]*você> /],
    ['/ajuda', /Comandos disponíveis no chat:[\s\S]*\/help \(ou \/ajuda\)[\s\S]*você> /],
  ]) {
    chat.escrever(`${linha}\r`);
    pos = await chat.esperar(re, 10000, pos);
  }
  assert.deepEqual(modelo.eventos, [], 'nada disso chamou o modelo');
  // um comando seu (.md) com nome parecido também é sugerido; um caminho de arquivo vai para a IA como mensagem
  const cmds = path.join(chat.projeto, '.gemini-code', 'commands');
  fs.mkdirSync(cmds, { recursive: true });
  fs.writeFileSync(path.join(cmds, 'revisar-codigo.md'), 'Revise: $ARGUMENTS');
  chat.escrever('/revisar-codig a.js\r');
  pos = await chat.esperar(/Você quis dizer: \/revisar-codigo\?[\s\S]*você> /, 10000, pos);
  chat.escrever('/etc/hosts o que é isto?\r');
  await chat.esperar(/palavra 1 /, 15000, pos);
  assert.deepEqual(modelo.eventos.slice(0, 1), ['texto: /etc/hosts o que é isto?']);
  chat.escrever('\x03');
});

test('chat no terminal: /ia mostra as outras IAs e troca a IA desta conversa sem chamar o modelo; a chave colada no /ia é recusada e sai da seta para cima; /ia auto volta ao do config (v0.100.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  // chave FICTÍCIA de teste, montada em partes
  const chaveClaude = ['sk', 'ant', 'api03', 'chaveficticiadeteste0123456789'].join('-');
  const chat = abrirChat(t, modelo.porta, { config: { iaChaves: { claude: chaveClaude } } });
  let pos = await chat.esperar(/você> /, 20000);
  for (const [linha, re] of [
    ['/ia', /As outras IAs \(cada uma com a SUA chave[\s\S]*claude +Claude \(Anthropic\): chave guardada; modelo claude-opus-5-5\s+Sem chave ainda:\s+gpt, deepseek[\s\S]*Sem chave ainda, uma chave só para os modelos de várias empresas:\s+openrouter, groq[\s\S]*Onde pegar a chave de cada uma: gemini-code ia chave ID[\s\S]*Nesta conversa: a API compatível com a OpenAI \(modelo-falso\)\n[\s\S]*você> /],
    ['/ia gpt', /Falta a chave do GPT\. Fora do chat: gemini-code ia chave gpt\.[\s\S]*você> /],
    ['/ia claude claude-sonnet-5-5', /Agora nesta conversa: o Claude \(Anthropic\), modelo claude-sonnet-5-5\. \/ia auto volta ao do config\.[\s\S]*você> /],
    ['/model', /Modelo atual: o Claude \(Anthropic\), modelo claude-sonnet-5-5 \(uso: \/model NOME; outras IAs: \/ia\)[\s\S]*você> /],
    ['/model gpt-5.2', /Esse é do GPT: use \/ia gpt gpt-5\.2[\s\S]*você> /],
    ['/ia nada', /Uso: \/ia gemini\|auto\|claude\|gpt\|[^\n]+ \[MODELO\][\s\S]*você> /],
    ['/ia auto', /Agora: a API compatível com a OpenAI \(modelo-falso\) \(o do config\)[\s\S]*você> /],
  ]) {
    chat.escrever(`${linha}\r`);
    pos = await chat.esperar(re, 10000, pos);
  }
  // a chave colada no /ia: recusada sem ser repetida, e a linha sai do histórico (a seta para cima não a traz)
  chat.escrever(`/ia ${chaveClaude}\r`);
  pos = await chat.esperar(/Isso parece uma chave: não cole a chave no chat\.[\s\S]*você> /, 10000, pos);
  const aviso = chat.tela().lastIndexOf('Isso parece uma chave');
  assert.ok(!chat.tela().slice(aviso).includes(chaveClaude.slice(-16)), 'o aviso não repete a chave');
  // uma chave sem prefixo (como a da Mistral) no lugar do modelo também: o mesmo critério do "ia modelo"
  const chaveSemPrefixo = ['CHAVEFICTICIA', 'DETESTE', '0123456789AB'].join('');
  chat.escrever(`/ia mistral ${chaveSemPrefixo}\r`);
  pos = await chat.esperar(/Isso parece uma chave: não cole a chave no chat\.[\s\S]*você> /, 10000, pos);
  assert.ok(!chat.tela().slice(chat.tela().lastIndexOf('Isso parece uma chave')).includes(chaveSemPrefixo.slice(-16)));
  chat.escrever('\x1b[A'.repeat(10));
  await dormir(400);
  assert.ok(!chat.tela().slice(pos).includes(chaveClaude.slice(-16)), 'a seta para cima não traz a chave de volta');
  assert.ok(!chat.tela().slice(pos).includes(chaveSemPrefixo.slice(-16)), 'nem a sem prefixo');
  assert.match(chat.tela().slice(pos), /\/ia auto/, 'a seta para cima funciona (traz os comandos de antes)');
  assert.deepEqual(modelo.eventos, [], 'nada disso chamou o modelo');
  // depois do /ia auto, a mensagem vai para o modelo do config
  chat.escrever('\x15oi\r');
  await chat.esperar(/palavra 1 /, 15000, pos);
  assert.deepEqual(modelo.eventos.slice(0, 1), ['texto: oi']);
  chat.escrever('\x03');
});

// v0.107.0: as listas de modelos do Google e da Anthropic são fictícias; o modelo falso (127.0.0.1) segue de verdade
const REDE_DOS_MODELOS = `
  const deVerdade = globalThis.fetch;
  const resposta = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url, o) => {
    const { host, hostname } = new URL(String(url && url.url ? url.url : url));
    if (hostname === '127.0.0.1') return deVerdade(url, o);
    if (host === 'generativelanguage.googleapis.com') return resposta({ models: ['gemini-3.6-pro', 'gemini-3.6-flash'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) });
    if (host === 'api.anthropic.com') return resposta({ data: ['claude-opus-9', 'claude-haiku-9'].map((id) => ({ id })) });
    throw new TypeError('fetch failed');
  };`;
const CHAVES_DOS_MODELOS = { apiKey: ['AI', 'za', 'FICTICIA', 'chaveficticiadeteste0123456789'].join(''), iaChaves: { claude: ['sk', 'ant', 'api03', 'chaveficticiadeteste0123456789'].join('-') } };

test('chat no terminal: ela aprende com o que a pessoa diz, avisa embaixo sem atrapalhar quem está escrevendo, usa na pergunta seguinte, e /aprender desfaz (v0.107.0)', { skip: pular }, async (t) => {
  const { porta, eventos } = await modeloFalso(t);
  const c = abrirChat(t, porta);
  let em = await c.esperar(/você> /, 20000);
  c.escrever('prefiro uma frase só, por favor\r');
  em = await c.esperar(/combinado[^]*?você> /, 15000, em);
  em = await c.esperar(/💡 Aprendi: Responder em uma frase só \(\/aprender desfazer\)[^]*?você> /, 15000, em);
  c.escrever('e agora?\r');
  em = await c.esperar(/combinado[^]*?você> /, 15000, em);
  assert.deepEqual(eventos, ['prefiro uma frase só (não sabe)', 'refletiu', 'e agora? (sabe)']);
  c.escrever('/aprender\r');
  em = await c.esperar(/O que eu aprendi: 1 anotação; já usei 1 vez[^]*Seu jeito[^]*[a-z0-9]{4} {2}Responder em uma frase só[^]*?você> /, 15000, em);
  c.escrever('/aprender desfazer\r');
  em = await c.esperar(/Desfiz: esqueci "Responder em uma frase só"\.[^]*?você> /, 15000, em);
  c.escrever('ainda lembra?\r');
  em = await c.esperar(/combinado[^]*?você> /, 15000, em);
  assert.equal(eventos.at(-1), 'ainda lembra? (não sabe)');
  // quem já está escrevendo não perde a linha: o aviso espera a próxima vez
  c.escrever('prefiro uma frase só, de novo\r');
  em = await c.esperar(/combinado[^]*?você> /, 15000, em);
  c.escrever('/custo');
  await dormir(1200);
  assert.doesNotMatch(c.tela().slice(em), /💡/);
  c.escrever('\r');
  await c.esperar(/💡 Aprendi: Responder em uma frase só[^]*?você> /, 15000, em);
  assert.equal(eventos.filter((e) => e.startsWith('refletiu')).join(), 'refletiu,refletiu');
});

test('chat no terminal: /modelos mostra a lista numerada e troca o Ultra e o Normal pelo número, sem chamar o modelo; a troca do Normal vale no lugar da de só esta conversa (v0.107.0)', { skip: pular }, async (t) => {
  const modelo = await modeloFalso(t);
  const chat = abrirChat(t, modelo.porta, { config: CHAVES_DOS_MODELOS, rede: REDE_DOS_MODELOS });
  let pos = await chat.esperar(/você> /, 20000);
  const dizer = async (linha, re) => { chat.escrever(`${linha}\r`); pos = await chat.esperar(re, 15000, pos); };
  await dizer('/modelos ultra 1', /O número é o da última lista mostrada: rode \/modelos antes\.[\s\S]*você> /);
  await dizer('/modelos', /Normal: Sua API · Modelo Falso\nUltra: {2}[^\n]+\n[\s\S]*Gemini · 2 modelos\n[\s\S]*Claude Opus 9 · claude-opus-9[\s\S]*Trocar: \/modelos normal N ou \/modelos ultra N[\s\S]*você> /);
  const numero = /\n +(\d+) {2}Claude Opus 9 · /.exec(chat.tela().slice(chat.tela().indexOf('Claude · ')))[1];
  await dizer(`/modelos ultra ${numero}`, /No Ultra agora responde: Claude Opus 9\.[\s\S]*você> /);
  assert.equal(chat.lerConfig().modeloUltra, 'claude:claude-opus-9');
  await dizer('/ia claude', /Agora nesta conversa: o Claude[\s\S]*você> /);
  await dizer('/modelos normal modelo falso', /No Normal agora responde: Sua API · Modelo Falso\.[\s\S]*você> /);
  assert.equal(chat.lerConfig().provider, 'openai');
  await dizer('/model', /Modelo atual: a API compatível com a OpenAI \(modelo-falso\)[\s\S]*você> /);
  // "/modelo" não existe: antes ele trocava o modelo para "o"
  await dizer('/modelo', /Comando desconhecido: \/modelo\. Você quis dizer: \/model[^\n]*\?[\s\S]*você> /);
  assert.deepEqual(modelo.eventos, [], 'nada disso chamou o modelo');
  chat.escrever('\x03');
  assert.equal(await chat.esperarSair(8000), true);
});

test('gemini-code modelos ultra num terminal: mostra a lista, pergunta e troca pelo número digitado (v0.107.0)', { skip: pular }, async (t) => {
  const term = abrirChat(t, 9, { config: { ...CHAVES_DOS_MODELOS, provider: 'hybrid' }, rede: REDE_DOS_MODELOS, comando: 'modelos ultra' });
  const pos = await term.esperar(/Hoje no Ultra: automático: Gemini 3\.6 Pro\.\nQuem responde no Ultra\? O número, um pedaço do nome ou auto \(Enter não muda\): /, 20000);
  term.escrever('haiku\r');
  await term.esperar(/No Ultra agora responde: Claude Haiku 9\./, 10000, pos);
  assert.equal(await term.esperarSair(8000), true, 'o comando termina sozinho');
  assert.equal(term.lerConfig().modeloUltra, 'claude:claude-haiku-9');
});
