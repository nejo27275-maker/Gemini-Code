// src/tools/segredosTools.js (v0.76.0; v0.77.0: várias e TODAS de uma vez) — "pedir_segredo": a IA pede as chaves
// que o projeto precisa (a string do MongoDB, as chaves de APIs, a senha de um banco) na hora em que precisa.
//   - uma ("nome"), várias num cartão só ("chaves") ou TODAS as que o projeto usa e ainda faltam ("todas": true, pela
//     procura de src/chavesDoProjeto.js: o .env.example e o código que lê process.env, os.environ...);
//   - a pessoa digita num campo escondido (no terminal, sem eco; no site, um cartão com um campo de senha por chave) e
//     cada valor vai DIRETO para o cofre de segredos (src/cofre.js), pela função `guardar` que vai junto do pedido: a
//     ferramenta (e a IA) recebe só quais foram guardadas, o tipo e os endereços — nunca um valor;
//   - antes de guardar, o valor é conferido (src/site/publico/segredos-nucleo.js `problemaNoValor`): o marcador
//     <db_password> do Atlas, um texto de exemplo, o endereço de outro banco ou a senha sozinha no lugar da string de
//     conexão são recusados com o motivo, e o cartão continua aberto;
//   - as chaves que já estão com valor num .env do projeto: pergunta se leva para o cofre (o valor vai do arquivo para
//     o cofre, sem passar pela IA);
//   - um nome público (VITE_, NEXT_PUBLIC_...) com cara de segredo é um vazamento: nunca é pedido, e a IA é avisada.
// Nunca numa rotina nem para um convidado.
'use strict';

const path = require('path');
const prompt = require('../ui/prompt'); // pelo objeto: os testes trocam prompt.pedirSegredo e prompt.ask
const { paraExibir, semControlesInvisiveis } = require('../ui/textoSeguro');
const N = require('../site/publico/segredos-nucleo');

const MAX_MOTIVO = 200;
const MAX_POR_PEDIDO = 8;
const MAX_PEDIDAS = 30;
// o que a pessoa lê antes de digitar: uma IA enganada por um texto de fora poderia pedir a senha do banco
const AVISO_PESSOA = 'Ela vai direto para o cofre de segredos (cifrado, neste aparelho); a IA não vê o valor. ' +
  'Dê só chaves de projeto (banco de dados, APIs) — nunca a senha do seu banco, do e-mail ou de redes sociais.';

const declarations = [
  {
    name: 'pedir_segredo',
    description:
      'Pede à pessoa as chaves que o projeto precisa e que ainda não estão no cofre de segredos (a string de conexão do ' +
      'MongoDB, a chave de uma API, a senha de um banco). A pessoa digita num campo escondido e cada valor vai direto ' +
      'para o cofre cifrado: você NUNCA vê os valores, só fica sabendo quais foram guardadas. Uma chave: "nome" e ' +
      '"motivo". Várias de uma vez (um cartão só): "chaves". TODAS as que o projeto usa e ainda faltam: "todas": true ' +
      '(o gemini-code procura no .env.example e no código que lê process.env, os.environ, getenv...). Para trocar uma ' +
      'chave guardada que não funcionou: "trocar": true com o "nome". Depois use os nomes: no código, process.env.NOME; ' +
      'para rodar, run_shell com "segredos". Nunca peça senha de banco, e-mail ou rede social da pessoa, nem peça para ' +
      'ela colar a chave no chat.',
    parameters: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'Uma chave: o nome da variável de ambiente que o código lê (ex.: MONGODB_URI)' },
        motivo: { type: 'string', description: 'Para que a chave (ou o conjunto) serve, numa frase curta; a pessoa lê antes de digitar' },
        chaves: {
          type: 'array',
          description: `Várias de uma vez, num cartão só (até ${MAX_POR_PEDIDO} por pedido)`,
          items: {
            type: 'object',
            properties: {
              nome: { type: 'string', description: 'O nome da variável de ambiente' },
              motivo: { type: 'string', description: 'Para que esta chave serve (sem ele, vale o "motivo" geral)' },
            },
            required: ['nome'],
          },
        },
        todas: { type: 'boolean', description: 'true: acha todas as chaves que o projeto usa e ainda não estão no cofre e pede de uma vez' },
        trocar: { type: 'boolean', description: 'true: pede de novo uma chave que já está no cofre (a que estava não funcionou) e troca' },
      },
    },
  },
];

const limpar = (t, max) => semControlesInvisiveis(String(t == null ? '' : t)).replace(/\s+/g, ' ').trim().slice(0, max);
const limparMotivo = (t) => limpar(t, MAX_MOTIVO);

function descreverGuardado(r) {
  return `${r.nome} (${[r.rotulo, ...(r.hosts || []).slice(0, 2)].filter(Boolean).join(' · ')})`;
}

/** Confere o que a pessoa colou, sem guardar: { valor, erro, aviso } ou { vazio: true }. */
function conferirValor(nome, bruto) {
  if (typeof bruto !== 'string') return { erro: 'valor inválido' };
  const valor = N.normalizarValor(nome, bruto);
  if (!valor) return { vazio: true };
  const p = N.problemaNoValor(nome, valor);
  return { valor, erro: p.erro, aviso: p.aviso };
}

/** As chaves com valor nos .env do projeto vão para o cofre: o valor vai do arquivo para o cofre, nunca para a IA. */
function levarDoEnv(cwd, arquivos, nomes, cofre) {
  const { lerPequeno } = require('../chavesDoProjeto');
  const { lerDotenv } = require('../segredosCommands');
  // v0.84.0: isSecretDoGemini (os segredos do próprio gemini-code), não isSecret: este é o caminho que LEVA o .env
  // para o cofre, sem passar pela IA; a regra pelo nome (.env, chave privada) é para as ferramentas do modelo
  const { isProtected, isSecretDoGemini: isSecret } = require('./protectedPaths');
  const levadas = [];
  const erros = [];
  const base = path.resolve(cwd);
  for (const rel of arquivos) {
    const abs = path.resolve(base, rel);
    if (!abs.startsWith(base + path.sep) || isSecret(abs) || isProtected(abs)) continue;
    const lido = lerPequeno(abs, 256 * 1024);
    if (!lido) continue;
    for (const a of lerDotenv(lido.texto).achados) {
      if (!nomes.has(a.nome) || levadas.includes(a.nome)) continue;
      try {
        cofre.guardar(a.nome, a.valor, { descricao: `levada de ${rel}` });
        levadas.push(a.nome);
      } catch (e) { erros.push(`${a.nome}: ${limpar(e.message, 200)}`); }
    }
  }
  return { levadas, erros };
}

async function pedirSegredo(args, deps = {}) {
  const cwd = deps.cwd || process.cwd();
  let convidado = false;
  try { convidado = require('../security').getSessionRole() === 'guest'; } catch { /* sem sessão: dono */ }
  if (convidado) return 'Erro: o cofre de segredos não está disponível na sessão de convidado.';
  const geral = limparMotivo(args.motivo);
  const todas = args.todas === true;
  const explicitas = [];
  if (typeof args.nome === 'string' && args.nome.trim()) explicitas.push({ nome: args.nome.trim(), motivo: geral });
  if (Array.isArray(args.chaves)) {
    for (const c of args.chaves.slice(0, MAX_PEDIDAS)) {
      if (c && typeof c.nome === 'string' && c.nome.trim()) explicitas.push({ nome: c.nome.trim(), motivo: limparMotivo(c.motivo) || geral });
    }
  }
  if (!todas && !explicitas.length) return 'Erro: diga a chave ("nome" e "motivo"), várias ("chaves") ou "todas": true.';
  if (prompt.perguntasSuspensas()) {
    return 'Erro: numa rotina agendada ninguém pode dar a chave. Explique o que falta: a pessoa guarda com ' +
      `"gemini-code segredos guardar ${explicitas[0] ? explicitas[0].nome : 'NOME'}".`;
  }
  const cofre = deps.cofre || require('../cofre').padrao();
  const e = cofre.estado();
  if (e.danificado) return `Erro: ${e.erro}`;
  if (e.existe && !e.aberto) return 'Erro: o cofre de segredos usa a chave de segurança e está fechado nesta execução; a pessoa abre o gemini-code de novo e digita a chave de segurança.';
  const noCofre = new Set(cofre.nomesSeAberto());
  const trocar = args.trocar === true && !todas;

  // as que vão no pedido: as que a IA disse e, com "todas", as que o projeto usa
  const pedidas = new Map();
  const recusadas = [];
  const jaNoCofre = [];
  const publicas = [];
  const vazamentos = [];
  const comEnv = [];
  let achado = null;
  for (const x of explicitas) {
    if (pedidas.has(x.nome)) continue;
    const problema = N.problemaNoNome(x.nome) || (require('../chavesDoProjeto').vazaNoNavegador(x.nome)
      ? 'vai para o navegador de quem abre o site: uma chave secreta com esse nome fica pública; use um nome sem o prefixo e leia a chave num servidor (uma função)'
      : '');
    if (problema) { recusadas.push({ nome: limpar(x.nome, 64), problema }); continue; }
    if (!x.motivo) return `Erro: diga em "motivo" para que ${x.nome} serve (a pessoa lê antes de digitar).`;
    if (noCofre.has(x.nome) && !trocar) { jaNoCofre.push(x.nome); continue; }
    pedidas.set(x.nome, { nome: x.nome, motivo: x.motivo, onde: [], trocar: noCofre.has(x.nome) });
  }
  if (todas) {
    try {
      achado = (deps.chavesDoProjeto || ((d) => require('../chavesDoProjeto').chavesDoProjeto(d)))(cwd);
    } catch (err) {
      return `Erro: não consegui procurar as chaves do projeto (${limpar(err && err.message, 200)}).`;
    }
    for (const c of achado.chaves) {
      if (c.vaza) { vazamentos.push(c.nome); continue; }
      if (c.publica) { publicas.push(c.nome); continue; }
      if (pedidas.has(c.nome) || recusadas.some((r) => r.nome === c.nome)) {
        if (pedidas.has(c.nome)) pedidas.get(c.nome).onde = c.onde.map((o) => limpar(o, 120));
        continue;
      }
      if (N.problemaNoNome(c.nome)) continue;
      if (noCofre.has(c.nome)) { if (!jaNoCofre.includes(c.nome)) jaNoCofre.push(c.nome); continue; }
      if (c.noEnv) { comEnv.push(c); continue; }
      pedidas.set(c.nome, { nome: c.nome, motivo: geral, onde: c.onde.map((o) => limpar(o, 120)), trocar: false });
    }
  }

  // as que já têm valor num .env do projeto: levar para o cofre (uma pergunta só)
  const levadas = [];
  const ficaramNoEnv = [];
  const errosDoEnv = [];
  if (comEnv.length) {
    const arquivos = [...new Set(comEnv.map((c) => c.noEnv))];
    const nomes = comEnv.map((c) => c.nome);
    const resposta = String((await prompt.ask(
      `\n[gemini-code] O projeto tem ${nomes.length === 1 ? 'esta chave' : `estas ${nomes.length} chaves`} em texto puro em ` +
      `${arquivos.map((a) => paraExibir(a)).join(', ')}: ${nomes.join(', ')}.\n` +
      '  Levar para o cofre de segredos (cifrado)? O arquivo continua como está; a IA não vê os valores. (s/n) ',
    )) || '').trim().toLowerCase();
    if (resposta === 's' || resposta === 'sim' || resposta === 'y') {
      const r = levarDoEnv(cwd, arquivos, new Set(nomes), cofre);
      levadas.push(...r.levadas);
      errosDoEnv.push(...r.erros);
      for (const n of nomes) if (!levadas.includes(n) && !r.erros.some((x) => x.startsWith(`${n}:`))) ficaramNoEnv.push(n);
    } else ficaramNoEnv.push(...nomes);
  }

  const lista = [...pedidas.values()];
  const agora = lista.slice(0, MAX_POR_PEDIDO);
  const resto = lista.slice(MAX_POR_PEDIDO).map((c) => c.nome);
  let resultado = { guardadas: [], naoDeu: [], erros: {} };
  if (agora.length) {
    const porNome = new Map(agora.map((c) => [c.nome, c]));
    const guardar = (nome, valor) => {
      const c = porNome.get(nome);
      if (!c) throw new Error('essa chave não foi pedida');
      const r = conferirValor(nome, valor);
      if (r.vazio || r.erro) throw new Error(r.erro || 'a chave veio vazia');
      const descricao = c.motivo || (c.onde[0] ? `o projeto lê em ${c.onde[0]}` : '');
      return { ...cofre.guardar(nome, r.valor, { descricao, substituir: c.trocar === true }), aviso: r.aviso || '' };
    };
    const linhas = [
      '',
      `[gemini-code] A IA pede ${agora.length === 1 ? 'uma chave' : `${agora.length} chaves`} para o projeto:`,
      ...agora.map((c) => `  • ${c.nome}${c.trocar ? ' (troca a que está no cofre)' : ''}` +
        `${c.motivo ? ` — para quê (segundo a IA): ${paraExibir(c.motivo)}` : ''}` +
        `${c.onde.length ? ` · o projeto lê em ${c.onde.map((o) => paraExibir(o)).join(', ')}` : ''}`),
      `  ${AVISO_PESSOA}`,
    ];
    const r = await prompt.pedirSegredo({
      chaves: agora.map((c) => ({ nome: c.nome, motivo: c.motivo, onde: c.onde.slice(), trocar: c.trocar })),
      // v0.76.0: os campos de uma chave só (quem ainda usa o pedido antigo)
      nome: agora[0].nome, motivo: agora[0].motivo,
      texto: linhas.join('\n'), aviso: AVISO_PESSOA, conferir: conferirValor, guardar,
    });
    if (typeof r === 'string') {
      // o pedidor antigo devolvia o valor (uma chave só): guarda aqui
      try {
        const c = conferirValor(agora[0].nome, r);
        if (c.vazio) resultado = { guardadas: [], naoDeu: [agora[0].nome], erros: {} };
        else resultado = { guardadas: [guardar(agora[0].nome, r)], naoDeu: [], erros: {} };
      } catch (err) { resultado = { guardadas: [], naoDeu: [], erros: { [agora[0].nome]: limpar(err.message, 200) } }; }
    } else if (r && typeof r === 'object') {
      const nomesPedidos = new Set(agora.map((c) => c.nome));
      const guardadas = (Array.isArray(r.guardadas) ? r.guardadas : []).filter((g) => g && nomesPedidos.has(g.nome));
      const feitas = new Set(guardadas.map((g) => g.nome));
      const erros = {};
      for (const [n, m] of Object.entries(r.erros && typeof r.erros === 'object' ? r.erros : {})) if (nomesPedidos.has(n)) erros[n] = limpar(m, 200);
      resultado = { guardadas, erros, naoDeu: agora.map((c) => c.nome).filter((n) => !feitas.has(n) && !erros[n]) };
    } else resultado = { guardadas: [], naoDeu: agora.map((c) => c.nome), erros: {} };
  }

  // o que a IA lê: nomes, tipos e endereços; nunca um valor
  const saida = [];
  if (todas && achado && !achado.chaves.length && !explicitas.length) {
    saida.push('Não achei nenhuma chave no projeto (uma variável de ambiente com nome de segredo, como MONGODB_URI ou API_KEY, ' +
      'no .env.example ou no código): nada a pedir.');
  }
  if (levadas.length) {
    saida.push(`Levada${levadas.length === 1 ? '' : 's'} do .env para o cofre: ${levadas.join(', ')}. O .env continua com ` +
      `${levadas.length === 1 ? 'ela' : 'elas'} em texto (e você consegue ler esse arquivo): para tirar, a pessoa apaga o .env e ` +
      'roda o projeto com "gemini-code segredos rodar -- npm start".');
  }
  if (errosDoEnv.length) saida.push(`Não deu para levar do .env: ${errosDoEnv.join('; ')}.`);
  if (resultado.guardadas.length) saida.push(`Guardada${resultado.guardadas.length === 1 ? '' : 's'} no cofre: ${resultado.guardadas.map(descreverGuardado).join(', ')}.`);
  for (const g of resultado.guardadas) {
    if (g.curto) saida.push(`Atenção: ${g.nome} tem menos de ${N.MIN_MASCARA} caracteres e não é escondida das saídas.`);
    if (g.aviso) saida.push(`Sobre ${g.nome}: ${limpar(g.aviso, 200)} (a pessoa troca com pedir_segredo "trocar": true se estiver errada).`);
  }
  const erros = Object.entries(resultado.erros);
  if (erros.length) saida.push(`Não deu para guardar: ${erros.map(([n, m]) => `${n} (${m})`).join('; ')}.`);
  if (resultado.naoDeu.length) {
    saida.push(`A pessoa não deu agora: ${resultado.naoDeu.join(', ')}. Não insista nem peça para colar no chat: diga o que ` +
      'falta e que ela pode guardar depois com "gemini-code segredos guardar NOME" (ou na página Chaves).');
  }
  if (jaNoCofre.length) saida.push(`Já estavam no cofre (não precisa pedir): ${jaNoCofre.join(', ')}.`);
  if (ficaramNoEnv.length) saida.push(`Ficaram só no .env (a pessoa não levou para o cofre agora): ${ficaramNoEnv.join(', ')}.`);
  if (recusadas.length) saida.push(`Nomes recusados: ${recusadas.map((r) => `${r.nome} (${r.problema})`).join('; ')}.`);
  if (publicas.length) {
    saida.push(`Públicas (vão para o navegador de quem abre o site; não são segredo e ficam no .env normal): ${publicas.join(', ')}.`);
  }
  if (vazamentos.length) {
    saida.push(`VAZAMENTO: ${vazamentos.join(', ')} ${vazamentos.length === 1 ? 'vai' : 'vão'} para o navegador de quem abre o ` +
      'site, e uma chave secreta aí fica pública para qualquer um. Avise a pessoa, mova essa chamada para um servidor (uma ' +
      'função) e use um nome sem o prefixo público. Essas não foram pedidas.');
  }
  if (resto.length) saida.push(`Faltam ainda: ${resto.join(', ')} (chame pedir_segredo de novo com elas).`);
  if (achado && achado.cortado) saida.push('A procura parou no limite (projeto grande): pode faltar alguma chave.');
  const usar = [...resultado.guardadas.map((g) => g.nome), ...levadas, ...jaNoCofre];
  if (usar.length) {
    saida.push(`Você não vê os valores. No código, leia do ambiente (process.env.${usar[0]}, ou o jeito da linguagem); para ` +
      `rodar um comando com elas, run_shell com "segredos": [${usar.slice(0, 12).map((n) => `"${n}"`).join(', ')}] (a pessoa confirma).`);
  }
  if (!saida.length) saida.push('Nada a pedir.');
  return saida.join('\n');
}

async function execute(name, args) {
  if (name !== 'pedir_segredo') throw new Error(`Ferramenta desconhecida: ${name}`);
  return pedirSegredo(args && typeof args === 'object' ? args : {});
}

module.exports = { declarations, execute, pedirSegredo, conferirValor, levarDoEnv, AVISO_PESSOA, MAX_MOTIVO, MAX_POR_PEDIDO };
