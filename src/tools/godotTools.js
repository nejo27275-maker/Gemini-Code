'use strict';

const { ask } = require('../ui/prompt');
const godot = require('../godot');
const { paraExibir } = require('../ui/textoSeguro');

const declarations = [{
  name: 'godot',
  description: 'Valida, importa e executa testes headless de projetos Godot locais. Antes de executar scripts do projeto, pede confirmação. A pasta precisa conter project.godot. Ações: validar, importar, testar e executar.',
  parameters: {
    type: 'object',
    properties: {
      acao: { type: 'string', enum: ['validar', 'importar', 'testar', 'executar'] },
      projeto: { type: 'string', description: 'Pasta raiz do projeto Godot; padrão: projeto atual.' },
      frames: { type: 'integer', description: 'Quantidade de frames no teste de execução headless, de 1 a 36000.' },
    },
    required: ['acao'],
  },
}];

const sim = (v) => ['s', 'sim', 'y', 'yes'].includes(String(v || '').trim().toLowerCase());

async function execute(name, args = {}, deps = {}) {
  if (name !== 'godot') throw new Error('Ferramenta Godot desconhecida: ' + name);
  const acao = String(args.acao || '');
  if (!['validar', 'importar', 'testar', 'executar'].includes(acao)) return 'Erro: escolha validar, importar, testar ou executar.';
  // v0.90.0: só um caminho em texto (uma lista virava o erro cru do Node, "paths[0] must be of type string")
  if (args.projeto !== undefined && args.projeto !== null && typeof args.projeto !== 'string') return 'Erro: "projeto" deve ser o caminho da pasta do projeto Godot (texto).';
  const projeto = args.projeto || process.cwd();
  try {
    const info = godot.validarProjeto(projeto);
    if (acao !== 'validar') {
      const perguntar = deps.ask || ask;
      const resposta = await perguntar(
        '\n[gemini-code] Godot vai executar scripts do projeto ' + paraExibir(info.root) +
        ' (ação: ' + acao + '). Confirma? (s/n) '
      );
      if (!sim(resposta)) return 'Execução cancelada.';
    }
    const r = await godot.executarAcao(acao, projeto, { frames: args.frames, ...(deps.godotOptions || {}) });
    return acao === 'validar'
      ? 'Projeto Godot válido: ' + r.projeto.root + '\n' + r.resultado
      : 'Godot (' + acao + ') concluído em ' + r.projeto.root + '.\n' + r.resultado;
  } catch (e) {
    return 'Erro Godot: ' + e.message;
  }
}

module.exports = { declarations, execute };
