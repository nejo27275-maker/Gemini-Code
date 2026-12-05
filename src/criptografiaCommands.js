'use strict';

const fs = require('node:fs');
const path = require('node:path');
const criptografia = require('./criptografia');

const USO = [
  'Uso:',
  '  gemini-code criptografia criptografar ARQUIVO [--saida ARQUIVO.gcc]',
  '  gemini-code criptografia decifrar ARQUIVO.gcc [--saida ARQUIVO]',
  '  gemini-code criptografia status',
  '',
  'A senha é digitada de forma oculta. Não a coloque nos argumentos do comando.',
  'A saída nunca sobrescreve arquivos existentes.',
].join('\n');

function linha(nivel, texto) { return { nivel, texto }; }

function interpretarArgs(args) {
  const posicionais = [];
  let saida;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--saida' || args[i] === '--output') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Informe um caminho depois de --saida.');
      saida = args[++i];
    } else if (args[i].startsWith('--')) {
      throw new Error('Opção desconhecida: ' + args[i]);
    } else {
      posicionais.push(args[i]);
    }
  }
  if (posicionais.length !== 1) throw new Error('Informe exatamente um arquivo de entrada.');
  return { entrada: posicionais[0], saida };
}

function verificarEntrada(caminho) {
  const absoluto = path.resolve(caminho);
  const st = fs.lstatSync(absoluto);
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new Error('A origem precisa ser um arquivo comum, sem link simbólico.');
  }
  return absoluto;
}

async function executar(args = []) {
  const [acao, ...resto] = args;
  if (!acao || ['ajuda', 'help', '--help'].includes(acao)) {
    return { linhas: [linha('texto', USO)] };
  }
  if (acao === 'status') {
    return {
      linhas: [
        linha('ok', 'Formato: ' + criptografia.FORMATO + ' v' + criptografia.VERSAO),
        linha('texto', 'Cifra: AES-256-GCM; derivação de chave: scrypt; RSA: não utilizado.'),
        linha('texto', 'Formato de arquivo próprio do Gemini Code sobre primitivas padronizadas.'),
        linha('texto', 'Limite: 64 MiB por arquivo. A saída nunca sobrescreve arquivos existentes.'),
      ],
    };
  }

  const cifrar = ['criptografar', 'cifrar', 'encrypt'].includes(acao);
  const decifrar = ['decifrar', 'descriptografar', 'decrypt'].includes(acao);
  if (!cifrar && !decifrar) return { codigo: 1, linhas: [linha('erro', USO)] };

  try {
    const { entrada, saida } = interpretarArgs(resto);
    verificarEntrada(entrada);
    const prompt = require('./ui/prompt');
    let senha;
    if (cifrar) {
      const respostas = await prompt.perguntarSegredos([
        'Nova senha (mínimo 12 caracteres): ',
        'Repita a senha: ',
      ]);
      if (respostas[0] !== respostas[1]) throw new Error('As senhas não coincidem. Nenhum arquivo foi criado.');
      senha = respostas[0];
    } else {
      [senha] = await prompt.perguntarSegredos(['Senha para decifrar: ']);
    }

    const resultado = cifrar
      ? criptografia.cifrarArquivo(entrada, saida, senha)
      : criptografia.decifrarArquivo(entrada, saida, senha);

    senha = '';
    return {
      linhas: [
        linha('ok', (cifrar ? 'Arquivo criptografado' : 'Arquivo decifrado') + ': ' + resultado.caminho),
        linha('texto', resultado.bytes + ' bytes processados. A origem foi mantida sem alteração.'),
      ],
    };
  } catch (erro) {
    return { codigo: 1, linhas: [linha('erro', erro.message)] };
  }
}

module.exports = { executar, USO };
