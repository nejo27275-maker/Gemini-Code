'use strict';

const fs = require('node:fs');
const path = require('node:path');
const criptografia = require('./criptografia');
const criptografiaPasta = require('./criptografiaPasta');

const USO = [
  'Uso:',
  '  gemini-code criptografia criptografar ARQUIVO [--saida ARQUIVO.gcc]',
  '  gemini-code criptografia decifrar ARQUIVO.gcc [--saida ARQUIVO]',
  '  gemini-code criptografia criptografar-pasta PASTA [--saida PASTA.gccvault]',
  '  gemini-code criptografia decifrar-pasta PASTA.gccvault [--saida PASTA]',
  '  gemini-code criptografia criptografar-branch [PASTA_GIT] [--saida BRANCH.gccbranchvault]',
  '  gemini-code criptografia status',
  '',
  'Pastas: um cofre protege recursivamente os arquivos comuns; nomes e caminhos ficam cifrados.',
  'Branch: cria um snapshot cifrado de todos os blobs do commit HEAD, sem incluir .git nem arquivos não rastreados.',
  'A senha é digitada de forma oculta. Não a coloque nos argumentos do comando.',
  'A saída nunca sobrescreve arquivos existentes; a origem permanece intacta.',
].join('\n');

function linha(nivel, texto) { return { nivel, texto }; }

function interpretarArgs(args, entradaPadrao) {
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
  if (posicionais.length === 0 && entradaPadrao) return { entrada: entradaPadrao, saida };
  if (posicionais.length !== 1) throw new Error('Informe exatamente um arquivo ou uma pasta de entrada.');
  return { entrada: posicionais[0], saida };
}

function verificarEntrada(caminho, pasta) {
  const absoluto = path.resolve(caminho);
  const st = fs.lstatSync(absoluto);
  if (st.isSymbolicLink() || (pasta ? !st.isDirectory() : !st.isFile())) {
    throw new Error(pasta
      ? 'A origem precisa ser uma pasta comum, sem link simbólico.'
      : 'A origem precisa ser um arquivo comum, sem link simbólico.');
  }
  return absoluto;
}

async function executar(args = []) {
  const [acao, ...resto] = args;
  if (!acao || ['ajuda', 'help', '--help'].includes(acao)) {
    return { linhas: [linha('texto', USO)] };
  }
  if (acao === 'status') {
    const kdf = criptografia.KDF.name === 'argon2id'
      ? 'Argon2id (64 MiB, 3 passagens, 2 lanes)'
      : 'scrypt (N=32768, r=8, p=3; alternativa compatível)';
    return {
      linhas: [
        linha('ok', 'Formato de arquivo: GCCRYPT v' + criptografia.VERSAO + ' / cofre de pastas: GCCRYPT-DIR v1'),
        linha('texto', 'Cifra autenticada: AES-256-GCM; derivação de senha: ' + kdf + '; RSA: não utilizado.'),
        linha('texto', 'Senha nova: mínimo de 16 caracteres. Salt e nonce aleatórios; chave derivada apagada da memória após uso.'),
        linha('texto', 'Pastas: até 50.000 arquivos e 45 MiB no total. A origem não é apagada.'),
      ],
    };
  }

  const cifrar = ['criptografar', 'cifrar', 'encrypt'].includes(acao);
  const decifrar = ['decifrar', 'descriptografar', 'decrypt'].includes(acao);
  const cifrarPasta = ['criptografar-pasta', 'cifrar-pasta', 'encrypt-dir'].includes(acao);
  const decifrarPasta = ['decifrar-pasta', 'descriptografar-pasta', 'decrypt-dir'].includes(acao);
  const cifrarBranch = ['criptografar-branch', 'cifrar-branch', 'encrypt-branch'].includes(acao);
  if (!cifrar && !decifrar && !cifrarPasta && !decifrarPasta && !cifrarBranch) {
    return { codigo: 1, linhas: [linha('erro', USO)] };
  }

  let senha;
  try {
    const { entrada, saida } = interpretarArgs(resto, cifrarBranch ? '.' : undefined);
    verificarEntrada(entrada, cifrarPasta || cifrarBranch);
    const prompt = require('./ui/prompt');
    if (cifrar || cifrarPasta || cifrarBranch) {
      const respostas = await prompt.perguntarSegredos([
        'Nova senha (mínimo 16 caracteres): ',
        'Repita a senha: ',
      ]);
      if (respostas[0] !== respostas[1]) throw new Error('As senhas não coincidem. Nenhum arquivo ou cofre foi criado.');
      senha = respostas[0];
    } else {
      [senha] = await prompt.perguntarSegredos(['Senha para decifrar: ']);
    }

    let resultado;
    if (cifrar) resultado = criptografia.cifrarArquivo(entrada, saida, senha);
    else if (decifrar) resultado = criptografia.decifrarArquivo(entrada, saida, senha);
    else if (cifrarPasta) resultado = await criptografiaPasta.criptografarPasta(entrada, saida || (path.resolve(entrada) + '.gccvault'), senha);
    else if (cifrarBranch) resultado = criptografiaPasta.criptografarBranch(entrada, saida, senha);
    else resultado = await criptografiaPasta.decifrarPasta(entrada, saida || (path.resolve(entrada) + '.recuperada'), senha);

    senha = '';
    const ePasta = cifrarPasta || decifrarPasta || cifrarBranch;
    return {
      linhas: [
        linha('ok', (cifrar || cifrarPasta || cifrarBranch ? 'Proteção criada' : 'Conteúdo recuperado') + ': ' + resultado.caminho),
        linha('texto', ePasta
          ? `${resultado.arquivos} arquivos protegidos/recuperados; ${resultado.bytes} bytes. ${resultado.branch ? 'Branch: ' + resultado.branch + ' (' + resultado.commit + '). ' : ''}A estrutura e o índice ficam autenticados; a origem não foi apagada.`
          : `${resultado.bytes} bytes processados. A origem foi mantida sem alteração.`),
      ],
    };
  } catch (erro) {
    senha = '';
    return { codigo: 1, linhas: [linha('erro', erro.message)] };
  }
}

module.exports = { executar, USO };
