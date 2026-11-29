// src/hologramaCommands.js (v0.56.0) — "gemini-code holograma ..." (src/holograma.js), sem IA.
'use strict';

const path = require('path');
const holograma = require('./holograma');

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Holograma de pirâmide (sem IA, no aparelho): a foto ou o vídeo vira quatro vistas em volta do centro da tela.',
  '  gemini-code holograma FOTO_OU_VIDEO [--girar] [--segundos 8] [--lado 1080] [--borda suave|reta] [--saida ARQUIVO]',
  '       --girar     (foto) vira um vídeo em que a foto gira como um cartão',
  '       --borda     suave (padrão: a borda some no preto) ou reta',
  '  gemini-code holograma molde [--tela 6.5] [--saida molde.svg]',
  '       as medidas da pirâmide para a sua tela (o lado MENOR dela, em cm) e o molde em tamanho real para imprimir',
  'Fica melhor com o fundo preto: no holograma, preto é "nada". Fotos: ImageMagick. Vídeos: ffmpeg.',
  'No site (gemini-code site), o botão "Holograma" do modo voz mostra a esfera em quatro vistas.',
];

const COM_VALOR = new Set(['segundos', 'lado', 'borda', 'saida', 'tela']);
const SEM_VALOR = new Set(['girar']);

/** Flags estritas: opção desconhecida é erro (não vira nome de arquivo sem querer). */
function lerFlags(itens) {
  const flags = { _: [] };
  for (let i = 0; i < itens.length; i++) {
    const it = String(itens[i]);
    if (!it.startsWith('--')) { flags._.push(it); continue; }
    const nome = it.slice(2);
    if (SEM_VALOR.has(nome)) { flags[nome] = true; continue; }
    if (!COM_VALOR.has(nome)) throw new Error(`opção desconhecida: ${it}`);
    if (i + 1 >= itens.length) throw new Error(`falta o valor de ${it}`);
    flags[nome] = String(itens[++i]);
  }
  return flags;
}

/** O que dizer depois de criar: o arquivo, o que foi feito e como ver. */
function linhasDoResultado(r, { cwd = process.cwd() } = {}) {
  const rel = path.relative(cwd, r.arquivo) || r.arquivo;
  return [
    L('ok', `Holograma criado: ${rel.startsWith('..') ? r.arquivo : rel}`),
    L('texto', r.passos.join('; ')),
    L('texto', 'Para ver: abra em tela cheia, deite o aparelho e ponha a pirâmide no centro da tela (medidas e molde: gemini-code holograma molde).'),
  ];
}

/**
 * @param {string[]} args depois de "holograma"
 * @param {{ cwd?: string, criar?: Function }} deps
 */
async function executar(args, deps = {}) {
  const cwd = deps.cwd || process.cwd();
  const [sub, ...resto] = args;
  const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  try {
    if (sub === 'molde' || sub === 'piramide' || sub === 'pirâmide') {
      const f = lerFlags(resto);
      if (f._.length) return falha(`não entendi "${f._[0]}". Use: gemini-code holograma molde --tela 6.5`);
      const r = holograma.molde({ tela: f.tela }, { saida: f.saida, cwd });
      const linhas = r.linhas.map((t) => L('texto', t));
      if (r.svg) linhas.push(L('ok', `Molde em tamanho real: ${path.relative(cwd, r.svg) || r.svg} (abra no navegador e imprima em 100%)`));
      return { linhas, codigo: 0 };
    }
    const f = lerFlags(args);
    if (f._.length !== 1) return falha(f._.length ? 'informe um arquivo só (uma foto ou um vídeo).' : 'informe a foto ou o vídeo. Veja: gemini-code holograma ajuda');
    if (f.tela !== undefined) return falha('--tela é do molde: gemini-code holograma molde --tela 6.5');
    const criar = deps.criar || holograma.criar;
    const r = await criar(f._[0], { girar: f.girar === true, segundos: f.segundos, lado: f.lado, borda: f.borda }, { saida: f.saida, cwd });
    return { linhas: linhasDoResultado(r, { cwd }), codigo: 0 };
  } catch (e) {
    return falha(e.message);
  }
}

module.exports = { executar, lerFlags, linhasDoResultado, AJUDA };
