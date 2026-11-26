'use strict';
// src/segredosCommands.js (v0.75.0) — "gemini-code segredos ...": o cofre de segredos (src/cofre.js) pelo terminal.
// O valor é pedido sem aparecer na tela (perguntarSegredos), nunca como argumento: o histórico do shell guardaria.
// Nada aqui imprime um valor: a lista mostra o nome, o tipo, os endereços e a impressão (um HMAC que só diz se duas
// chaves são iguais). "rodar" entrega os valores ao ambiente de um comando da própria pessoa, com a saída mascarada.
const fs = require('fs');
const path = require('path');
const N = require('./site/publico/segredos-nucleo');

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Cofre de segredos — as chaves dos seus projetos (MongoDB, APIs, bancos), cifradas neste aparelho:',
  '  gemini-code segredos                          a lista (só os nomes, nunca os valores)',
  '  gemini-code segredos guardar MONGODB_URI      pede o valor sem mostrar na tela',
  '        [--descricao "banco da loja"] [--hosts api.exemplo.com] [--arquivo chave.pem] [--trocar]',
  '  gemini-code segredos importar .env            guarda cada NOME=valor do arquivo (e oferece apagar o arquivo)',
  '  gemini-code segredos projeto                  as chaves que o projeto daqui lê: o que está no cofre e o que falta',
  '        [--pedir] pergunta as que faltam, sem mostrar na tela   [--env] leva as do .env para o cofre',
  '  gemini-code segredos rodar -- npm start       roda o comando com os segredos no ambiente (a saída esconde os valores)',
  '        [--so MONGODB_URI,STRIPE_KEY] [--sem-mascara]',
  '  gemini-code segredos mcp                      tira as chaves escritas no mcp.json para o cofre',
  '  gemini-code segredos apagar NOME',
  'No chat, a IA usa os segredos sem ver: o código lê process.env.NOME, e cada comando com segredo pergunta antes.',
  'O MongoDB no chat: gemini-code mcp add mongodb (só leitura; a string de conexão vem do cofre).',
];

function lerFlags(itens) {
  const flags = { _: [] };
  for (let i = 0; i < itens.length; i++) {
    const it = String(itens[i]);
    if (it === '--') { flags['--'] = itens.slice(i + 1).map(String); break; }
    if (it.startsWith('--') && it.length > 2) {
      const prox = itens[i + 1];
      flags[it.slice(2)] = prox !== undefined && !String(prox).startsWith('--') ? String(itens[++i]) : true;
    } else flags._.push(it);
  }
  return flags;
}

const sim = (r) => ['s', 'sim', 'y', 'yes'].includes(String(r || '').trim().toLowerCase());
const lista = (v) => (typeof v === 'string' ? v.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean) : []);

function dataCurta(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** O modo do cofre em palavras. */
function protecaoEmPalavras(modo) {
  return modo === 'senha'
    ? 'protegido pela sua chave de segurança'
    : 'cifrado com a chave deste aparelho (para proteger com senha: gemini-code config set-passphrase)';
}

/**
 * Lê um .env: [{ nome, valor, linha, original }] e os ignorados [{ linha, motivo }]. Aceita "export", aspas simples,
 * duplas (com \n, \t, \" e \\) e crases, valor de várias linhas entre aspas (uma chave privada) e o comentário "#"
 * depois de um valor sem aspas.
 */
function lerDotenv(texto) {
  const linhas = String(texto == null ? '' : texto).replace(/^\uFEFF/, '').split(/\r?\n/);
  const achados = [];
  const ignorados = [];
  for (let i = 0; i < linhas.length; i++) {
    const bruta = linhas[i];
    const l = bruta.trim();
    if (!l || l.startsWith('#')) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(l);
    if (!m) { ignorados.push({ linha: i + 1, motivo: 'não é NOME=valor' }); continue; }
    const original = m[1];
    let resto = m[2];
    let valor;
    const aspas = resto[0];
    if (aspas === '"' || aspas === "'" || aspas === '`') {
      let corpo = resto.slice(1);
      // entre aspas duplas, \" não fecha (o dotenv aceita o escape)
      const fechar = (s) => {
        for (let j = 0; j < s.length; j++) {
          if (aspas === '"' && s[j] === '\\') { j++; continue; }
          if (s[j] === aspas) return j;
        }
        return -1;
      };
      let fim = fechar(corpo);
      const inicio = i;
      while (fim < 0 && i + 1 < linhas.length && i - inicio < 200) { i++; corpo += `\n${linhas[i]}`; fim = fechar(corpo); }
      if (fim < 0) { ignorados.push({ linha: inicio + 1, motivo: 'aspas sem fechar' }); continue; }
      valor = corpo.slice(0, fim);
      if (aspas === '"') valor = valor.replace(/\\([nrt"\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' }[c]));
    } else {
      valor = resto.replace(/\s+#.*$/, '').trim();
    }
    const nome = N.nomeDeVariavel(original);
    if (!nome) { ignorados.push({ linha: i + 1, motivo: `nome "${original.slice(0, 40)}" inválido` }); continue; }
    if (!valor) { ignorados.push({ linha: i + 1, nome, motivo: 'vazio' }); continue; }
    if (N.ehMarcador(valor)) { ignorados.push({ linha: i + 1, nome, motivo: 'é um exemplo, não uma chave' }); continue; }
    if (valor.length > N.MAX_VALOR) { ignorados.push({ linha: i + 1, nome, motivo: 'grande demais' }); continue; }
    const problema = N.problemaNoNome(nome);
    if (problema) { ignorados.push({ linha: i + 1, nome, motivo: 'nome do sistema' }); continue; }
    achados.push({ nome, valor, linha: i + 1, original });
  }
  // o mesmo nome duas vezes: vale o último (como no dotenv)
  const porNome = new Map();
  for (const a of achados) porNome.set(a.nome, a);
  return { achados: [...porNome.values()], ignorados };
}

/** O que, no mcp.json, é um segredo escrito (para levar ao cofre). */
const CHAVE_DE_SEGREDO = /(?:SECRET|TOKEN|PASSWORD|PASSWD|SENHA|KEY|CONNECTION_?STRING|DSN|_URI|_URL|CREDENTIALS?)$/i;
function segredosNoMcp(dados) {
  const lista = [];
  const servidores = dados && dados.mcpServers && typeof dados.mcpServers === 'object' ? dados.mcpServers : {};
  for (const [servidor, e] of Object.entries(servidores)) {
    if (!e || typeof e !== 'object') continue;
    for (const [k, v] of Object.entries(e.env && typeof e.env === 'object' ? e.env : {})) {
      if (typeof v !== 'string' || v.includes('${') || N.ehMarcador(v) || v.length < 8) continue;
      const achou = N.acharSegredos(v).find((a) => a.inicio === 0 && a.fim === v.length);
      const pelaChave = CHAVE_DE_SEGREDO.test(k) && (!/(?:_URI|_URL|DSN)$/i.test(k) || /\/\/[^/\s]*:[^/\s]*@/.test(v));
      if (!achou && !pelaChave) continue;
      lista.push({ servidor, campo: 'env', chave: k, valor: v, tipo: N.tipoDoValor(v).tipo });
    }
    for (const [k, v] of Object.entries(e.headers && typeof e.headers === 'object' ? e.headers : {})) {
      if (typeof v !== 'string' || v.includes('${')) continue;
      const m = /^((?:Bearer|Token|Basic|Bot)\s+)?(\S{16,})$/i.exec(v.trim());
      if (!m || N.ehMarcador(m[2])) continue;
      lista.push({ servidor, campo: 'headers', chave: k, valor: m[2], prefixo: m[1] || '', tipo: N.tipoDoValor(m[2]).tipo });
    }
  }
  return lista;
}

/**
 * @param {string[]} args depois de "segredos"
 * @param {{ cofre?, perguntarSegredos?, ask?, lerArquivo?, apagarArquivo?, spawn?, mcpPath?, saida? }} deps
 */
async function executar(args, deps = {}) {
  const [subBruto, ...resto] = args;
  const sub = String(subBruto || 'lista').toLowerCase();
  const cofre = deps.cofre || require('./cofre').padrao();
  const prompt = () => require('./ui/prompt');
  const perguntarSegredos = deps.perguntarSegredos || ((p) => prompt().perguntarSegredos(p));
  const perguntar = deps.ask || ((q) => prompt().ask(q));
  const flags = lerFlags(resto);
  const linhas = [];
  const ok = (codigo = 0) => ({ linhas, codigo });
  // antes de cada pergunta, o que já foi dito aparece (senão a pessoa veria "Guardar 2?" antes de saber quais)
  const ask = async (q) => {
    if (typeof deps.mostrar === 'function' && linhas.length) deps.mostrar(linhas.splice(0));
    return perguntar(q);
  };
  // v0.78.0: o mesmo para as perguntas escondidas (a lista aparece antes das perguntas)
  const perguntarEscondido = async (perguntas) => {
    if (typeof deps.mostrar === 'function' && linhas.length) deps.mostrar(linhas.splice(0));
    return perguntarSegredos(perguntas);
  };

  if (['ajuda', 'help', '--help', '-h'].includes(sub)) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };

  // o cofre com a chave de segurança e ainda fechado (a chave do Gemini não pediu a senha nesta execução): pede aqui
  async function abrirSePreciso() {
    const e = cofre.estado();
    if (e.danificado) { linhas.push(L('erro', e.erro)); return false; }
    if (!e.existe || e.aberto) return true;
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const [senha] = await perguntarSegredos(['Chave de segurança (abre o cofre de segredos): ']);
      if (!senha) break;
      if (cofre.destrancar(senha)) return true;
      linhas.push(L('aviso', 'Chave incorreta.'));
    }
    linhas.push(L('erro', 'O cofre continua fechado: nada foi mudado.'));
    return false;
  }

  if (sub === 'lista' || sub === 'listar' || sub === 'list' || sub === 'status') {
    if (!(await abrirSePreciso())) return ok(1);
    const e = cofre.estado();
    const itens = cofre.listar();
    if (!itens.length) {
      linhas.push(L('texto', 'O cofre de segredos está vazio.'));
      linhas.push(L('dim', 'Guarde a string do MongoDB: gemini-code segredos guardar MONGODB_URI (o valor não aparece na tela).'));
      linhas.push(L('dim', 'Ou um .env inteiro: gemini-code segredos importar .env   ·   ajuda: gemini-code segredos ajuda'));
      return ok();
    }
    linhas.push(L('texto', `Cofre de segredos (${itens.length}; ${protecaoEmPalavras(e.modo)}):`));
    const largura = Math.min(32, Math.max(...itens.map((i) => i.nome.length)));
    for (const i of itens) {
      const partes = [i.rotulo, i.hosts.length ? i.hosts.join(', ') : '', i.descricao, `guardado em ${dataCurta(i.atualizado)}`, i.impressao].filter(Boolean);
      linhas.push(L('texto', `  ${i.nome.padEnd(largura)}  ${partes.join(' · ')}`));
      if (i.curto) linhas.push(L('aviso', `    (curto demais para ser escondido das saídas: menos de ${N.MIN_MASCARA} caracteres)`));
    }
    linhas.push(L('dim', 'Os valores nunca aparecem. Para usar: gemini-code segredos rodar -- npm start   ·   no chat, a IA pede (você confirma).'));
    return ok();
  }

  if (sub === 'guardar' || sub === 'adicionar' || sub === 'add' || sub === 'set') {
    if (flags._[0]) {
      const problema = N.problemaNoNome(N.NOME_OK.test(String(flags._[0]).toUpperCase()) ? String(flags._[0]).toUpperCase() : String(flags._[0]));
      if (problema) { linhas.push(L('erro', `Nome recusado: ${problema}.`)); return ok(1); }
    }
    if (!(await abrirSePreciso())) return ok(1);
    let valor;
    if (typeof flags.arquivo === 'string') {
      const r = lerArquivoDoValor(flags.arquivo, deps);
      if (r.erro) { linhas.push(L('erro', r.erro)); return ok(1); }
      valor = r.valor;
    } else {
      const nomeMostrado = flags._[0] ? ` de ${flags._[0]}` : '';
      [valor] = await perguntarSegredos([`Cole o valor${nomeMostrado} (ele não aparece na tela): `]);
    }
    if (!valor) { linhas.push(L('aviso', 'Nada foi guardado: o valor veio vazio.')); return ok(1); }
    let nome = flags._[0] ? String(flags._[0]) : '';
    // v0.78.0: a mesma conferência do pedido da IA (o <db_password> do Atlas, a senha sozinha, o campo errado); o
    // valor digitado perde os espaços das pontas, as aspas e o "NOME=" (a linha inteira do .env)
    if (typeof flags.arquivo !== 'string') valor = N.normalizarValor(nome.toUpperCase(), valor);
    const problemaNoValor = valor ? N.problemaNoValor(nome.toUpperCase(), valor).erro : '';
    if (problemaNoValor) { linhas.push(L('erro', `Nada foi guardado: ${problemaNoValor}.`)); return ok(1); }
    if (!valor) { linhas.push(L('aviso', 'Nada foi guardado: o valor veio vazio.')); return ok(1); }
    const tipo = N.tipoDoValor(valor);
    if (!nome) {
      nome = N.nomeLivre(tipo.nome, cofre.nomesSeAberto());
      linhas.push(L('dim', `Sem nome no comando: guardei como ${nome} (${tipo.rotulo}).`));
    } else if (N.NOME_OK.test(nome.toUpperCase()) && nome !== nome.toUpperCase()) {
      nome = nome.toUpperCase();
    }
    const problema = N.problemaNoNome(nome);
    if (problema) { linhas.push(L('erro', `Nome recusado: ${problema}.`)); return ok(1); }
    const jaTem = cofre.nomeDoValor(valor);
    if (jaTem && jaTem !== nome) linhas.push(L('aviso', `Esse mesmo valor já está guardado como ${jaTem}.`));
    let substituir = flags.trocar === true;
    if (!substituir && cofre.nomesSeAberto().includes(nome)) {
      substituir = sim(await ask(`Já existe ${nome} no cofre. Trocar pelo valor novo? (s/N) `));
      if (!substituir) { linhas.push(L('texto', 'Nada mudou.')); return ok(); }
    }
    try {
      const r = cofre.guardar(nome, valor, {
        ...(typeof flags.descricao === 'string' ? { descricao: flags.descricao } : {}),
        ...(typeof flags.hosts === 'string' ? { hosts: lista(flags.hosts) } : {}),
        substituir,
      });
      linhas.push(L('ok', `${r.novo ? 'Guardei' : 'Troquei'} ${r.nome} no cofre (${r.rotulo}${r.hosts.length ? `: ${r.hosts.join(', ')}` : ''}), cifrado.`));
      if (r.curto) linhas.push(L('aviso', `O valor tem menos de ${N.MIN_MASCARA} caracteres: ele não é escondido das saídas dos comandos.`));
      if (typeof flags.arquivo === 'string') linhas.push(L('aviso', `O arquivo ${flags.arquivo} ainda tem a chave em texto: apague quando tiver certeza de que está tudo certo.`));
      linhas.push(L('dim', `No código: process.env.${r.nome}   ·   para rodar: gemini-code segredos rodar -- npm start`));
      return ok();
    } catch (e) {
      linhas.push(L('erro', `Não guardei: ${e.message}.`));
      return ok(1);
    }
  }

  // v0.78.0: as chaves do projeto desta pasta (src/chavesDoProjeto.js: só os nomes; o valor de um .env nunca sai do
  // arquivo): o que já está no cofre e o que falta. --pedir pergunta as que faltam sem mostrar na tela (todas numa
  // chamada só: um cano não perde linhas); --env leva as que têm valor no .env para o cofre, depois do "s".
  if (sub === 'projeto' || sub === 'project' || sub === 'faltam') {
    if (!(await abrirSePreciso())) return ok(1);
    const pasta = deps.cwd || process.cwd();
    const r = (deps.chavesDoProjeto || ((d) => require('./chavesDoProjeto').chavesDoProjeto(d)))(pasta);
    const noCofre = new Set(cofre.nomesSeAberto());
    const segredos = r.chaves.filter((c) => !c.publica && !c.vaza);
    const publicas = r.chaves.filter((c) => c.publica && !c.vaza).map((c) => c.nome);
    const vazam = r.chaves.filter((c) => c.vaza).map((c) => c.nome);
    const nomeDoProjeto = path.basename(pasta);
    if (!segredos.length) {
      linhas.push(L('texto', `Nenhuma chave encontrada em ${nomeDoProjeto}: nenhuma variável com nome de segredo no .env.example ou no código.`));
    } else {
      const faltam = segredos.filter((c) => !noCofre.has(c.nome)).length;
      linhas.push(L('texto', `O projeto ${nomeDoProjeto} lê ${segredos.length} ${segredos.length > 1 ? 'chaves' : 'chave'}: ${segredos.length - faltam} no cofre, ${faltam} ${faltam === 1 ? 'falta' : 'faltam'}.`));
      const largura = Math.min(32, Math.max(...segredos.map((c) => c.nome.length)));
      for (const c of segredos) {
        const tem = noCofre.has(c.nome);
        const situacao = tem ? '✓ no cofre' : c.noEnv ? `em texto no ${c.noEnv}` : '✗ falta';
        linhas.push(L(tem ? 'ok' : 'aviso', `  ${c.nome.padEnd(largura)}  ${situacao}${c.onde.length ? `  · lê em ${c.onde.join(', ')}` : ''}`));
      }
    }
    if (vazam.length) linhas.push(L('erro', `${vazam.join(', ')} ${vazam.length > 1 ? 'vão' : 'vai'} para o navegador de quem abre o site: uma chave secreta com esse nome fica pública. Leia a chave num servidor (uma função) com um nome sem o prefixo.`));
    if (publicas.length) linhas.push(L('dim', `Públicas (vão no site para qualquer um; ficam no .env normal): ${publicas.join(', ')}.`));
    if (r.cortado) linhas.push(L('aviso', 'A procura parou no limite (projeto grande): pode faltar alguma.'));
    const comEnv = segredos.filter((c) => !noCofre.has(c.nome) && c.noEnv);
    if (comEnv.length && flags.env === true) {
      if (flags.sim === true || sim(await ask(`Levar ${comEnv.map((c) => c.nome).join(', ')} do .env para o cofre (cifrado)? O arquivo continua como está. (s/N) `))) {
        const lev = require('./tools/segredosTools').levarDoEnv(pasta, [...new Set(comEnv.map((c) => c.noEnv))], new Set(comEnv.map((c) => c.nome)), cofre);
        for (const n of lev.levadas) noCofre.add(n);
        if (lev.levadas.length) {
          linhas.push(L('ok', `Levei para o cofre: ${lev.levadas.join(', ')}.`));
          linhas.push(L('aviso', `O .env continua com ${lev.levadas.length > 1 ? 'elas' : 'ela'} em texto: para tirar, apague o arquivo e rode com gemini-code segredos rodar -- npm start`));
        }
        for (const e of lev.erros) linhas.push(L('erro', e));
      } else linhas.push(L('texto', 'O .env ficou como está.'));
    } else if (comEnv.length) linhas.push(L('dim', 'Para levar as do .env para o cofre: gemini-code segredos projeto --env'));
    const pedir = segredos.filter((c) => !noCofre.has(c.nome) && !c.noEnv);
    if (pedir.length && flags.pedir === true) {
      const respostas = await perguntarEscondido(pedir.map((c) => `Cole ${c.nome} (ele não aparece na tela; Enter vazio = pular): `));
      const { conferirValor } = require('./tools/segredosTools');
      for (let i = 0; i < pedir.length; i++) {
        const { nome, onde } = pedir[i];
        const c = conferirValor(nome, String((respostas && respostas[i]) || ''));
        if (c.vazio) { linhas.push(L('dim', `${nome}: ficou para depois.`)); continue; }
        if (c.erro) { linhas.push(L('erro', `${nome}: ${c.erro}. Nada foi guardado; rode de novo para tentar.`)); continue; }
        try {
          const g = cofre.guardar(nome, c.valor, { descricao: onde[0] ? `o projeto lê em ${onde[0]}` : `o projeto ${nomeDoProjeto}` });
          linhas.push(L('ok', `${nome} foi para o cofre (${g.rotulo}), cifrada.`));
          if (c.aviso) linhas.push(L('aviso', `  ${c.aviso}.`));
        } catch (e) { linhas.push(L('erro', `${nome}: ${e.message}.`)); }
      }
    } else if (pedir.length) linhas.push(L('dim', 'Para guardar as que faltam (sem mostrar na tela): gemini-code segredos projeto --pedir'));
    return ok();
  }

  if (sub === 'apagar' || sub === 'remover' || sub === 'remove' || sub === 'rm' || sub === 'tirar') {
    const nome = String(flags._[0] || '').toUpperCase();
    if (!nome) { linhas.push(L('erro', 'Uso: gemini-code segredos apagar NOME')); return ok(1); }
    if (!(await abrirSePreciso())) return ok(1);
    if (!cofre.nomesSeAberto().includes(nome)) { linhas.push(L('aviso', `O cofre não tem ${nome}.`)); return ok(1); }
    if (flags.sim !== true && !sim(await ask(`Apagar ${nome} do cofre? Não tem como desfazer. (s/N) `))) { linhas.push(L('texto', 'Nada mudou.')); return ok(); }
    try {
      cofre.apagar(nome);
      linhas.push(L('ok', `${nome} saiu do cofre.`));
      return ok();
    } catch (e) { linhas.push(L('erro', `Não apaguei: ${e.message}.`)); return ok(1); }
  }

  if (sub === 'importar' || sub === 'import') {
    const arquivo = flags._[0] ? String(flags._[0]) : '.env';
    const r = lerArquivoDoValor(arquivo, deps, 256 * 1024);
    if (r.erro) { linhas.push(L('erro', r.erro)); return ok(1); }
    if (!(await abrirSePreciso())) return ok(1);
    const { achados, ignorados } = lerDotenv(r.valor);
    if (!achados.length) {
      linhas.push(L('aviso', `Não achei nenhuma chave em ${arquivo}${ignorados.length ? ` (${ignorados.length} linha(s) ignorada(s))` : ''}.`));
      return ok(1);
    }
    const existentes = new Set(cofre.nomesSeAberto());
    const trocar = flags.trocar === true;
    const novos = achados.filter((a) => !existentes.has(a.nome) || trocar);
    const pulados = achados.filter((a) => existentes.has(a.nome) && !trocar);
    linhas.push(L('texto', `Em ${arquivo}: ${achados.map((a) => `${a.nome} (${N.tipoDoValor(a.valor).rotulo})`).join(', ')}.`));
    if (pulados.length) linhas.push(L('dim', `Já estão no cofre (ficam como estão; --trocar troca): ${pulados.map((a) => a.nome).join(', ')}.`));
    for (const ig of ignorados.slice(0, 10)) linhas.push(L('dim', `  linha ${ig.linha}${ig.nome ? ` (${ig.nome})` : ''}: ${ig.motivo}`));
    if (!novos.length) return ok();
    if (flags.sim !== true && !sim(await ask(`Guardar ${novos.length} no cofre (cifrado)? (s/N) `))) { linhas.push(L('texto', 'Nada mudou.')); return ok(); }
    let guardados = 0;
    for (const a of novos) {
      try { cofre.guardar(a.nome, a.valor, { substituir: trocar }); guardados++; } catch (e) { linhas.push(L('erro', `${a.nome}: ${e.message}`)); }
    }
    linhas.push(L('ok', `Guardei ${guardados} no cofre.`));
    if (guardados && deps.semApagar !== true) {
      const apagar = flags['apagar-arquivo'] === true || sim(await ask(`O ${arquivo} ainda tem as chaves em texto. Apagar o arquivo agora? (s/N) `));
      if (apagar) {
        try { (deps.apagarArquivo || fs.unlinkSync)(arquivo); linhas.push(L('ok', `${arquivo} apagado. Para rodar o projeto: gemini-code segredos rodar -- npm start`)); } catch (e) { linhas.push(L('erro', `Não apaguei ${arquivo}: ${e.message}`)); }
      } else linhas.push(L('aviso', `${arquivo} continua com as chaves em texto. Com o cofre, ele não precisa mais existir: gemini-code segredos rodar -- npm start`));
    }
    return ok();
  }

  if (sub === 'rodar' || sub === 'run' || sub === 'executar') {
    const comando = flags['--'] || [];
    if (!comando.length) { linhas.push(L('erro', 'Uso: gemini-code segredos rodar [--so NOME,NOME] [--sem-mascara] -- COMANDO ARGUMENTOS')); return ok(1); }
    if (!(await abrirSePreciso())) return ok(1);
    const nomes = typeof flags.so === 'string' ? lista(flags.so).map((n) => n.toUpperCase()) : cofre.nomesSeAberto();
    let valores;
    try { valores = nomes.length ? cofre.usar(nomes) : {}; } catch (e) { linhas.push(L('erro', e.message)); return ok(1); }
    const codigo = await rodarComando(comando, valores, { mascarar: flags['sem-mascara'] !== true, deps });
    if (codigo === 127) linhas.push(L('erro', `Comando não encontrado: ${comando[0]}`));
    return ok(codigo);
  }

  if (sub === 'mcp') {
    const mcpPresets = require('./mcpPresets');
    const mcpPath = deps.mcpPath || require('./config').MCP_PATH;
    let dados;
    try { dados = mcpPresets.lerMcp(mcpPath); } catch (e) { linhas.push(L('erro', `Erro no mcp.json: ${e.message}`)); return ok(1); }
    const achados = segredosNoMcp(dados);
    if (!achados.length) { linhas.push(L('ok', 'O mcp.json não tem chave escrita: nada a levar para o cofre.')); return ok(); }
    if (!(await abrirSePreciso())) return ok(1);
    const usados = new Set(cofre.nomesSeAberto());
    const planos = [];
    for (const a of achados) {
      const mesmo = cofre.nomeDoValor(a.valor);
      let nome = mesmo;
      if (!nome) {
        const base = a.campo === 'env' && !N.problemaNoNome(N.nomeDeVariavel(a.chave)) ? N.nomeDeVariavel(a.chave) : N.nomeDeVariavel(`MCP_${a.servidor}_${a.chave === 'Authorization' ? 'TOKEN' : a.chave}`) || 'MCP_TOKEN';
        nome = N.nomeLivre(base, usados);
        usados.add(nome);
      }
      planos.push({ ...a, nome, jaGuardado: Boolean(mesmo) });
    }
    linhas.push(L('texto', 'Chaves escritas no mcp.json:'));
    for (const p of planos) linhas.push(L('texto', `  ${p.servidor} · ${p.campo === 'env' ? 'env' : 'cabeçalho'} ${p.chave} → \${segredo:${p.nome}}${p.jaGuardado ? ' (já está no cofre)' : ''}`));
    if (flags.sim !== true && !sim(await ask('Levar para o cofre e deixar no mcp.json só a referência? (s/N) '))) { linhas.push(L('texto', 'Nada mudou.')); return ok(); }
    for (const p of planos) {
      if (p.jaGuardado) continue;
      try { cofre.guardar(p.nome, p.valor, { descricao: `servidor MCP ${p.servidor}` }); } catch (e) { linhas.push(L('erro', `Não guardei ${p.nome}: ${e.message}. O mcp.json não mudou.`)); return ok(1); }
    }
    for (const p of planos) {
      const e = dados.mcpServers[p.servidor];
      if (p.campo === 'env') e.env[p.chave] = `\${segredo:${p.nome}}`;
      else e.headers[p.chave] = `${p.prefixo}\${segredo:${p.nome}}`;
    }
    try {
      mcpPresets.gravarMcp(mcpPath, dados);
      // a cópia de antes (mcp.json.bak) ainda tinha as chaves em texto: vira a versão nova também
      try { fs.copyFileSync(mcpPath, `${mcpPath}.bak`); fs.chmodSync(`${mcpPath}.bak`, 0o600); } catch { /* sem cópia: segue */ }
    } catch (e) { linhas.push(L('erro', `Os segredos estão no cofre, mas não consegui gravar o mcp.json: ${e.message}`)); return ok(1); }
    linhas.push(L('ok', `Pronto: ${planos.length} chave(s) no cofre; o mcp.json só tem as referências (\${segredo:NOME}).`));
    return ok();
  }

  if (sub === 'proteger' || sub === 'senha') {
    const e = cofre.estado();
    if (e.modo === 'senha') linhas.push(L('ok', 'O cofre já está protegido pela sua chave de segurança (a mesma da chave do Gemini).'));
    else {
      linhas.push(L('texto', 'Hoje o cofre está cifrado com uma chave deste aparelho: protege o arquivo copiado sozinho, não o celular destravado.'));
      linhas.push(L('texto', 'Para proteger com senha (a mesma protege a chave do Gemini): gemini-code config set-passphrase'));
    }
    return ok();
  }

  linhas.push(L('erro', `Não conheço "segredos ${sub}".`));
  for (const t of AJUDA) linhas.push(L('dim', t));
  return ok(1);
}

/** O valor (ou um .env) de um arquivo da pessoa: um arquivo comum, pequeno, fora da pasta do gemini-code. */
function lerArquivoDoValor(caminho, deps = {}, max = N.MAX_VALOR) {
  if (deps.lerArquivo) return deps.lerArquivo(caminho);
  const abs = path.resolve(String(caminho));
  const { HOME_DIR } = require('./config');
  if (abs === HOME_DIR || abs.startsWith(HOME_DIR + path.sep)) return { erro: 'esse arquivo é da pasta do gemini-code: escolha outro' };
  let st;
  try { st = fs.statSync(abs); } catch { return { erro: `não achei ${caminho}` }; }
  if (!st.isFile()) return { erro: `${caminho} não é um arquivo comum` };
  if (st.size > max) return { erro: `${caminho} é grande demais (máx. ${Math.round(max / 1024)} KB)` };
  return { valor: fs.readFileSync(abs, 'utf8').replace(/\r?\n$/, '') };
}

/**
 * Roda o comando da pessoa com os segredos no ambiente. Com a máscara, a saída passa pelo mascarador (o valor vira
 * «segredo NOME»); o Ctrl+C vai para o comando, e o gemini-code espera ele sair. Devolve o código de saída.
 */
function rodarComando(comando, valores, { mascarar = true, deps = {} } = {}) {
  const { spawn } = deps.spawn ? { spawn: deps.spawn } : require('child_process');
  const saida = deps.saida || { out: process.stdout, err: process.stderr };
  const pares = Object.entries(valores).map(([nome, valor]) => ({ nome, valor }));
  return new Promise((resolve) => {
    let filho;
    try {
      filho = spawn(comando[0], comando.slice(1), { stdio: ['inherit', mascarar ? 'pipe' : 'inherit', mascarar ? 'pipe' : 'inherit'], env: { ...process.env, ...valores } });
    } catch { resolve(127); return; }
    const sinais = ['SIGINT', 'SIGTERM'];
    const guardados = sinais.map((s) => [s, process.listeners(s)]);
    for (const s of sinais) process.removeAllListeners(s);
    const repassar = (s) => () => { try { filho.kill(s); } catch { /* já saiu */ } };
    const handlers = sinais.map((s) => [s, repassar(s)]);
    for (const [s, h] of handlers) process.on(s, h);
    const devolver = () => {
      for (const [s, h] of handlers) process.removeListener(s, h);
      for (const [s, ls] of guardados) for (const l of ls) process.on(s, l);
    };
    if (mascarar) {
      const m = N.criarMascara(pares);
      for (const [fluxo, destino] of [[filho.stdout, saida.out], [filho.stderr, saida.err]]) {
        if (!fluxo) continue;
        const f = N.criarMascaradorDeFluxo(m);
        fluxo.setEncoding('utf8');
        fluxo.on('data', (d) => { const t = f.empurrar(d); if (t) destino.write(t); });
        fluxo.on('end', () => { const t = f.fim(); if (t) destino.write(t); });
      }
    }
    let feito = false;
    filho.on('error', (e) => { if (feito) return; feito = true; devolver(); resolve(e && e.code === 'ENOENT' ? 127 : 1); });
    filho.on('close', (codigo, sinal) => { if (feito) return; feito = true; devolver(); resolve(codigo === null ? (sinal === 'SIGINT' ? 130 : 1) : codigo); });
  });
}

module.exports = { executar, lerDotenv, segredosNoMcp, rodarComando, AJUDA };
