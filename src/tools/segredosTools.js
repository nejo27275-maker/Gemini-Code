// src/tools/segredosTools.js (v0.76.0) — "pedir_segredo": a IA pede a chave que o projeto precisa (a string do
// MongoDB, a chave de uma API, a senha de um banco) na hora em que precisa. A pessoa digita num campo escondido (no
// terminal, sem eco; no site, um cartão com campo de senha) e o valor vai DIRETO para o cofre de segredos
// (src/cofre.js): a IA recebe só se foi guardado, o nome e o tipo — nunca o valor. Depois ela usa o nome (o código lê
// process.env.NOME; o run_shell recebe "segredos"). Nunca numa rotina nem para um convidado.
'use strict';

const prompt = require('../ui/prompt'); // pelo objeto: os testes trocam prompt.pedirSegredo
const { paraExibir, semControlesInvisiveis } = require('../ui/textoSeguro');
const N = require('../site/publico/segredos-nucleo');

const MAX_MOTIVO = 200;
// o que a pessoa lê antes de digitar: uma IA enganada por um texto de fora poderia pedir a senha do banco
const AVISO_PESSOA = 'Ela vai direto para o cofre de segredos (cifrado, neste aparelho); a IA não vê o valor. ' +
  'Dê só chaves de projeto (banco de dados, APIs) — nunca a senha do seu banco, do e-mail ou de redes sociais.';

const declarations = [
  {
    name: 'pedir_segredo',
    description:
      'Pede à pessoa uma chave que o projeto precisa e que ainda não está no cofre de segredos (a string de conexão do ' +
      'MongoDB, a chave de uma API, a senha de um banco de dados). A pessoa digita num campo escondido e o valor vai ' +
      'direto para o cofre cifrado: você NUNCA vê o valor, só fica sabendo se ela guardou. Depois use o nome: no código, ' +
      'process.env.NOME; para rodar, run_shell com "segredos": ["NOME"]. Nunca peça senha de banco, e-mail ou rede social ' +
      'da pessoa, nem peça para ela colar a chave no chat.',
    parameters: {
      type: 'object',
      properties: {
        nome: { type: 'string', description: 'O nome da variável de ambiente que o código lê, ex.: MONGODB_URI, STRIPE_SECRET_KEY' },
        motivo: { type: 'string', description: 'Para que a chave serve, numa frase curta (ex.: "conectar o site da loja ao banco MongoDB")' },
      },
      required: ['nome', 'motivo'],
    },
  },
];

const limparMotivo = (t) => semControlesInvisiveis(String(t == null ? '' : t)).replace(/\s+/g, ' ').trim().slice(0, MAX_MOTIVO);

function descreverGuardado(r) {
  return `${r.nome} (${[r.rotulo, ...(r.hosts || []).slice(0, 2)].join(' · ')})`;
}

async function pedirSegredo(args) {
  const nome = typeof args.nome === 'string' ? args.nome.trim() : '';
  const problema = N.problemaNoNome(nome);
  if (problema) return `Erro: nome recusado (${problema}).`;
  const motivo = limparMotivo(args.motivo);
  if (!motivo) return 'Erro: diga em "motivo" para que a chave serve (a pessoa lê antes de digitar).';
  let convidado = false;
  try { convidado = require('../security').getSessionRole() === 'guest'; } catch { /* sem sessão: dono */ }
  if (convidado) return 'Erro: o cofre de segredos não está disponível na sessão de convidado.';
  if (prompt.perguntasSuspensas()) return 'Erro: numa rotina agendada ninguém pode dar a chave. Explique o que falta: a pessoa guarda com "gemini-code segredos guardar ' + nome + '".';
  const cofre = require('../cofre').padrao();
  const e = cofre.estado();
  if (e.danificado) return `Erro: ${e.erro}`;
  if (e.existe && !e.aberto) return 'Erro: o cofre de segredos usa a chave de segurança e está fechado nesta execução; a pessoa abre o gemini-code de novo e digita a chave de segurança.';
  if (cofre.nomesSeAberto().includes(nome)) {
    const i = cofre.listar().find((x) => x.nome === nome);
    return `${nome} já está no cofre${i ? ` (${[i.rotulo, ...i.hosts.slice(0, 2)].join(' · ')})` : ''}: não precisa pedir. Use process.env.${nome} no código e run_shell com "segredos": ["${nome}"].`;
  }
  const texto = [
    '',
    `[gemini-code] A IA pede uma chave para o projeto: ${nome}`,
    `  Para quê (segundo a IA): ${paraExibir(motivo)}`,
    `  ${AVISO_PESSOA}`,
  ].join('\n');
  // os espaços das pontas vêm do copiar e colar (uma chave ou um endereço não tem espaço na ponta); só espaço = não deu
  const valor = String((await prompt.pedirSegredo({ nome, motivo, texto, aviso: AVISO_PESSOA })) || '').trim();
  if (!valor) {
    return `A pessoa não deu ${nome} agora. Não insista nem peça para colar no chat: diga o que falta e que ela pode guardar ` +
      `depois com "gemini-code segredos guardar ${nome}" (ou na página Chaves).`;
  }
  try {
    const r = cofre.guardar(nome, valor, { descricao: motivo });
    return `Guardado no cofre: ${descreverGuardado(r)}. Você não vê o valor. No código, use process.env.${r.nome}; ` +
      `para rodar um comando com a chave, run_shell com "segredos": ["${r.nome}"] (a pessoa confirma).` +
      (r.curto ? ` Atenção: o valor tem menos de ${N.MIN_MASCARA} caracteres e não é escondido das saídas.` : '');
  } catch (err) {
    return `Erro: não consegui guardar ${nome} no cofre (${err.message}).`;
  }
}

async function execute(name, args) {
  if (name !== 'pedir_segredo') throw new Error(`Ferramenta desconhecida: ${name}`);
  return pedirSegredo(args && typeof args === 'object' ? args : {});
}

module.exports = { declarations, execute, AVISO_PESSOA, MAX_MOTIVO };
