// src/tools/computadorTools.js (v0.47.0; v0.107.0: as funções do computador inteiro) — a ferramenta "computador" do agente
// (src/computador.js). Sob demanda (aliado com o preset "computador"/"central", ou ferramentasExtras).
//  - O que muda alguma coisa, ou mostra o que a pessoa tem na tela ou copiou, pergunta antes. O que só diz como o
//    computador está (volume, janelas abertas, apps, memória) não pergunta.
//  - Uma regra "permitir" escrita como o comando ("computador(tecla *)", "computador(volume *)") dispensa a pergunta; ligar o
//    microfone, mandar para a lixeira, imprimir, desligar, reiniciar e sair da conta perguntam SEMPRE. "negar" bloqueia (src/agent.js).
//  - Nunca digita nem clica na janela do próprio gemini-code: seria responder às perguntas no lugar da pessoa.
//  - Numa rotina (ninguém olhando) ou para um convidado do cowork: recusa sempre.
'use strict';

let deps = {
  ask: (q) => require('../ui/prompt').ask(q),
  suspensas: () => require('../ui/prompt').perguntasSuspensas(),
  papel: () => { try { return require('../security').getSessionRole(); } catch { return null; } },
  computador: () => require('../computador'),
  loadConfig: () => require('../config').loadConfig(),
};

const ACOES = [
  'tela', 'janelas', 'elementos', 'apps', 'abrir', 'clicar', 'preencher', 'digitar', 'tecla', 'rolar', 'mover', 'arrastar', 'focar', 'janela', 'fechar', 'gravar_tela',
  'volume', 'brilho', 'midia', 'falar', 'gravar_som', 'tema', 'papel_de_parede', 'wifi', 'bluetooth', 'copiar', 'ler_copiado', 'notificar', 'bloquear', 'energia', 'lixeira', 'imprimir', 'info', 'programas', 'lanterna', 'vibrar',
];

const declarations = [
  {
    name: 'computador',
    description:
      'Usa o computador do usuário (Windows, macOS, Linux) como uma pessoa. Ver: "janelas"; "elementos" (botões, campos e textos da janela, com nome e posição); ' +
      '"tela" (print; para ver o que tem nele, a ferramenta imagem, acao "descrever"); "apps", "info", "programas". Agir: "abrir" (site, arquivo, pasta ou app pelo nome), ' +
      '"clicar" (pelo "nome" do botão, ou x e y), "preencher" ("nome" do campo + "texto"), "digitar", "tecla", "rolar", "arrastar", "focar", "janela", "fechar". ' +
      'Controlar: volume, brilho, midia, tema, papel_de_parede, wifi, bluetooth, copiar, notificar, bloquear, energia, lixeira, imprimir, gravar_tela, ' +
      '"falar" (o "texto" em voz alta), "gravar_som" (o microfone, num arquivo novo). ' +
      'Prefira "elementos" e depois clicar/preencher pelo nome: acerta mais que a posição. Com "titulo", a ação vale para aquela janela. O usuário confirma cada ação. ' +
      'Senha, quem digita é ele. Para sites, prefira a ferramenta browser. No celular (Termux), só os controles, mais "lanterna" e "vibrar".',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        nome: { type: 'string', description: 'clicar/preencher: o nome do botão ou campo, como em "elementos"; elementos/apps/programas: filtra' },
        titulo: { type: 'string', description: 'parte do título da janela (ou o nome do app). focar/fechar: qual; nas outras, opcional: traz essa janela para a frente antes' },
        texto: { type: 'string', description: 'digitar, preencher, copiar, notificar, falar: o texto' },
        x: { type: 'integer', description: 'clicar, mover, arrastar: posição horizontal em pixels' },
        y: { type: 'integer', description: 'posição vertical em pixels' },
        x2: { type: 'integer', description: 'arrastar: onde soltar (horizontal)' },
        y2: { type: 'integer', description: 'arrastar: onde soltar (vertical)' },
        botao: { type: 'string', enum: ['esquerdo', 'direito', 'meio'], description: 'clicar: padrão esquerdo' },
        duplo: { type: 'boolean', description: 'clicar: duas vezes' },
        tecla: { type: 'string', description: 'tecla: ex. enter, ctrl+c, alt+tab, super, ctrl+shift+t' },
        direcao: { type: 'string', enum: ['cima', 'baixo', 'esquerda', 'direita'], description: 'rolar: padrão baixo' },
        quantidade: { type: 'integer', description: 'rolar: 1 a 20 (padrão 3)' },
        alvo: { type: 'string', description: 'abrir: https://..., um arquivo ou pasta, ou o nome de um app instalado' },
        arquivo: { type: 'string', description: 'papel_de_parede, lixeira, imprimir: qual arquivo; tela, gravar_tela, gravar_som: o arquivo NOVO onde salvar (opcional)' },
        valor: { type: 'string', description: 'volume, brilho: "40", "+10", "-10"; no volume também "mudo" e "som"; sem valor, só diz como está' },
        comando: {
          type: 'string',
          description: 'janela: maximizar, minimizar, restaurar, tela_cheia, esquerda, direita; midia: info, tocar, pausar, proxima, anterior, parar; energia: suspender, hibernar, ' +
            'reiniciar, desligar, sair, cancelar; tema: claro, escuro, estado; wifi, bluetooth, lanterna: ligar, desligar, estado',
        },
        segundos: { type: 'integer', description: 'gravar_tela, gravar_som: 1 a 300; vibrar: até 5' },
      },
      required: ['acao'],
    },
  },
];

const sim = (r) => ['s', 'sim', 'y', 'yes'].includes(String(r || '').trim().toLowerCase());

async function execute(name, args = {}) {
  if (name !== 'computador') throw new Error(`Ferramenta de computador desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = typeof a.acao === 'string' ? a.acao.trim() : '';
  if (!ACOES.includes(acao)) return `Erro: computador precisa de "acao": ${ACOES.join(', ')}.`;
  if (deps.suspensas()) return 'Erro: numa rotina (ninguém olhando) o agente não mexe no computador.';
  if (deps.papel() === 'guest') return 'Bloqueado: a sessão de convidado não controla o computador do dono.';
  try {
    // confere o pedido e olha o computador antes de perguntar: a pessoa nunca autoriza algo que não ia dar certo, e a
    // pergunta diz o que vai acontecer de verdade (qual janela, qual arquivo)
    const p = await deps.computador().preparar(acao, a, { proteger: true });
    let cfg = {};
    try { cfg = deps.loadConfig() || {}; } catch { /* pergunta */ }
    const perguntar = p.pergunta === 'sempre' || (p.pergunta === 'sim' && !require('../permissions').permitido('computador', a, cfg));
    if (perguntar) {
      const { paraExibir } = require('../ui/textoSeguro');
      const resp = await deps.ask(`\n[gemini-code/computador] O agente quer ${paraExibir(p.descricao)}.\nPermitir? (s/n) `);
      if (!sim(resp)) return 'O usuário não autorizou essa ação no computador.';
    }
    const r = await p.rodar({ perguntou: perguntar });
    if (r.arquivo) require('../midiaGerada').registrar(r.arquivo);
    return r.texto;
  } catch (e) { return `Erro: ${e.message}`; }
}

function _testar(novas = {}) { deps = { ...deps, ...novas }; }

module.exports = { declarations, execute, ACOES, _testar };
