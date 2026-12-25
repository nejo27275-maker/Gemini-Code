'use strict';
// src/computadorCommands.js (v0.107.0) — "gemini-code computador" (ou "pc"): o que a pessoa digita aqui roda direto, sem
// perguntar. As ações são as mesmas da ferramenta da IA (src/computador.js); aqui, só a leitura do que foi digitado.

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Usa o seu computador pelo terminal (Windows, Mac e Linux). O que você digita aqui roda direto:',
  '  gemini-code computador                        o que funciona neste computador e o que falta instalar',
  '  computador info | programas [NOME] | apps [NOME]   o sistema, a memória, o disco e a bateria; o que mais pesa (ou só esse programa); os apps instalados',
  '  computador volume [40|+10|-10|mudo|som]       sem nada, diz como está; o mesmo com: brilho [60|+10|-10]',
  '  computador musica [tocar|pausar|proxima|anterior|parar]   o que estiver tocando; sem nada, diz o que é',
  '  computador falar "TEXTO" | gravar-som SEGUNDOS [som.wav]   em voz alta; e o microfone, num arquivo',
  '  computador abrir "Bloco de notas"             um app, um site (https://...), um arquivo ou uma pasta',
  '  computador janelas | focar "TÍTULO" | fechar "TÍTULO"',
  '  computador janela maximizar|minimizar|restaurar|cheia|esquerda|direita ["TÍTULO"]',
  '  computador tela [foto.png] | gravar SEGUNDOS [video.mp4]',
  '  computador elementos ["TÍTULO"]               os botões e campos da janela, com o nome e o lugar',
  '  computador clicar "NOME" | clicar X Y [--direito|--meio] [--duplo]',
  '  computador preencher "CAMPO" "TEXTO" | digitar "TEXTO" | tecla ctrl+c | rolar baixo [N] | mover X Y | arrastar X Y X2 Y2',
  '      com --janela "TÍTULO", essa janela vem para a frente antes',
  '  computador copiar "TEXTO" | copiado | notificar "TEXTO" [--titulo "TÍTULO"]',
  '  computador tema claro|escuro | papel FOTO | wifi ligar|desligar | bluetooth ligar|desligar',
  '  computador bloquear | energia suspender|hibernar|reiniciar|desligar|sair   (reiniciar e desligar esperam 1 minuto: energia cancelar)',
  '  computador lixeira ARQUIVO | imprimir ARQUIVO',
  '  No celular (Termux): volume, brilho, falar, gravar-som, copiar, notificar, papel, info, programas, lanterna ligar|desligar e vibrar [SEGUNDOS]',
  'Para a IA fazer isso, perguntando antes: ligue "Controlar o computador" na página Plugins, ou "gemini-code plugins ligar computador".',
];

// como a pessoa chama → a ação
const NOMES = Object.freeze({
  __proto__: null, print: 'tela', foto: 'tela', screenshot: 'tela', gravar: 'gravar_tela', video: 'gravar_tela', botoes: 'elementos', campos: 'elementos', escrever: 'digitar', teclas: 'tecla', musica: 'midia',
  papel: 'papel_de_parede', wallpaper: 'papel_de_parede', dizer: 'falar', microfone: 'gravar_som', 'gravar-som': 'gravar_som', copiado: 'ler_copiado', colar: 'ler_copiado', notificacao: 'notificar', avisar: 'notificar', trancar: 'bloquear', informacoes: 'info', processos: 'programas', 'wi-fi': 'wifi', internet: 'wifi',
  aplicativos: 'apps', site: 'abrir', maximizar: 'janela', minimizar: 'janela', restaurar: 'janela', suspender: 'energia', hibernar: 'energia', reiniciar: 'energia', desligar: 'energia',
});
// o que é cada palavra solta, na ordem ("*": o resto todo, com os espaços)
const POSICOES = Object.freeze({
  __proto__: null, tela: ['arquivo'], janelas: [], elementos: ['titulo*'], apps: ['nome*'], abrir: ['alvo*'], preencher: ['nome', 'texto*'], digitar: ['texto*'], tecla: ['tecla*'], rolar: ['direcao', 'quantidade'], mover: ['x', 'y'],
  arrastar: ['x', 'y', 'x2', 'y2'], focar: ['titulo*'], fechar: ['titulo*'], janela: ['comando', 'titulo*'], gravar_tela: ['segundos', 'arquivo'], volume: ['valor'], brilho: ['valor'], midia: ['comando'], falar: ['texto*'], gravar_som: ['segundos', 'arquivo'], tema: ['comando'],
  papel_de_parede: ['arquivo*'], wifi: ['comando'], bluetooth: ['comando'], copiar: ['texto*'], ler_copiado: [], notificar: ['texto*'], bloquear: [], energia: ['comando'], lixeira: ['arquivo*'], imprimir: ['arquivo*'], info: [],
  programas: ['nome*'], lanterna: ['comando'], vibrar: ['segundos'],
});
const COM_VALOR = Object.freeze({ __proto__: null, '--janela': 'titulo', '--titulo': 'titulo', '--arquivo': 'arquivo' });
const SEM_VALOR = Object.freeze({ __proto__: null, '--direito': ['botao', 'direito'], '--meio': ['botao', 'meio'], '--duplo': ['duplo', true] });

/** "clicar 10 20 --direito" → { acao: 'clicar', args: { x: '10', y: '20', botao: 'direito' } }. Lança o que não entendeu. */
function lerPedido(rest) {
  const { semAcento } = require('./pc/comum');
  const dito = semAcento(rest[0]).replace(/\s+/g, '_');
  const acao = NOMES[dito] || dito;
  if (acao !== 'clicar' && !(acao in POSICOES)) throw new Error(`não conheço "${rest[0]}".`);
  const args = {};
  const soltas = [];
  // "maximizar", "desligar"...: a palavra já é o comando
  if (NOMES[dito] === 'janela' || NOMES[dito] === 'energia') soltas.push(dito);
  for (let i = 1; i < rest.length; i++) {
    const p = String(rest[i]);
    if (p === '--') { soltas.push(...rest.slice(i + 1).map(String)); break; } // depois de "--", tudo é texto
    if (SEM_VALOR[p]) args[SEM_VALOR[p][0]] = SEM_VALOR[p][1];
    else if (COM_VALOR[p]) { if (i + 1 >= rest.length) throw new Error(`faltou dizer qual depois de ${p}.`); args[COM_VALOR[p]] = String(rest[++i]); }
    else soltas.push(p);
  }
  const lugares = acao === 'clicar' ? (/^\d+$/.test(soltas[0] || '') && /^\d+$/.test(soltas[1] || '') ? ['x', 'y'] : ['nome*']) : POSICOES[acao];
  const resto = lugares.length && lugares[lugares.length - 1].endsWith('*');
  if (soltas.length > lugares.length && !resto) throw new Error(`sobrou "${soltas[lugares.length]}".`);
  lugares.forEach((nome, i) => {
    const v = nome.endsWith('*') ? soltas.slice(i).join(' ') : soltas[i];
    if (v) args[nome.replace('*', '')] = v;
  });
  return { acao, args };
}

function linhasDoEstado(c) {
  const S = require('./pc/sistema');
  const l = [L('texto', `${S.nomeDoSistema({ plataforma: c.plataforma, env: c.env })}${{ x11: ' (X11)', wayland: ' (Wayland)' }[c.sessao] || ''}`)];
  if (!c.sessao && c.sistema !== 'termux') l.push(L('aviso', require('./computador').SEM_TELA));
  for (const d of require('./computador').diagnostico({ c })) l.push(d.ok ? L('ok', `  ${d.nome}: ok`) : L('aviso', `  ${d.nome}: falta${d.falta ? ` — ${d.falta}` : ' (este ambiente não deixa)'}`));
  if (c.sistema === 'mac') l.push(L('dim', '  O macOS pede a permissão na primeira vez: Ajustes do Sistema › Privacidade e Segurança › Acessibilidade e Gravação de Tela.'));
  return l;
}

/** Roda "gemini-code computador ...". Devolve { codigo }. */
async function executar(rest = [], { mostrar, c } = {}) {
  const pc = require('./computador');
  const [sub] = rest;
  if (!sub || sub === 'status') { mostrar([...linhasDoEstado(c || pc.preparado()), L('dim', 'Tudo o que dá para fazer: gemini-code computador ajuda')]); return { codigo: 0 }; }
  if (['ajuda', 'help', '--help', '-h'].includes(sub)) { mostrar(AJUDA.map((t, i) => L(i ? 'texto' : 'titulo', t))); return { codigo: 0 }; }
  let p;
  try { p = lerPedido(rest); } catch (e) { mostrar([L('erro', `Erro: ${e.message} Veja: gemini-code computador ajuda`)]); return { codigo: 1 }; }
  const r = await pc.executar(p.acao, p.args, c ? { c } : {});
  mostrar(r.texto.split('\n').map((t) => L(r.ok ? 'texto' : 'erro', t)));
  return { codigo: r.ok ? 0 : 1 };
}

module.exports = { executar, lerPedido, AJUDA };
