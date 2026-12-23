// src/musicaCommands.js (v0.67.0) — "gemini-code musica ...": compor, analisar, teoria e exportar pelo terminal, sem IA
// (src/site/publico/musica-nucleo.js e src/musica/arquivos.js). Sem subcomando, o bin abre o estúdio no navegador.
'use strict';

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Estúdio de música — criar, copiar um instrumento e ver uma música:',
  '  gemini-code musica                          abre o estúdio no navegador (compor no quadriculado, gravar um instrumento, ver um áudio, a IA)',
  '  gemini-code musica compor [--estilo pop|rock|funk|lofi|sertanejo|eletronica|bossa|calma] [--tom C] [--escala maior|menor]',
  '                            [--bpm 100] [--compassos 16] [--acordes "C G Am F"] [--melodia "E5:4 D5:2 C5:2 -:4"] [--titulo "..."]',
  '                            [--balanco 50-62] [--loop] [--nome arquivo] [--semente 7] [--sem-wav]   grava .musica.json, .mid e .wav em musicas/',
  '                            com 6 compassos ou mais: introdução, verso, refrão, ponte e final (--loop: uma base que repete)',
  '  gemini-code musica analisar ARQUIVO          volume, andamento, tom e melodia de um áudio (wav; mp3, ogg, m4a... com ffmpeg), MIDI ou .musica.json',
  '  gemini-code musica teoria TOM [ESCALA] [--progressao pop|anos-50|jazz|blues|menor|lofi]   a escala, o campo harmônico e as progressões',
  '  gemini-code musica acorde NOME               as notas de um acorde (Am7, F#m7b5, Gsus4...)',
  '  gemini-code musica exportar ARQUIVO          um .musica.json ou .mid vira .musica.json, .mid e .wav em musicas/',
  '  A melodia em texto: nota:passos (4 passos = 1 tempo; "-" é pausa). Os arquivos são sempre novos (nada é sobrescrito).',
  'Por descrição, também sem IA (v0.85.0; v0.86.0: o instrumento da melodia e a aba Efeitos do estúdio):',
  '  gemini-code media music "bossa nova no violão, 30 segundos" [pasta]   a descrição vira estilo, instrumento, tom e andamento',
  '  gemini-code media sound "chuva forte com trovão, 20 segundos" [pasta]  um efeito sonoro (chuva, trovão, sino, grilos, telefone...)',
  '  No estúdio (gemini-code musica), a aba Efeitos faz o mesmo som na página, sem internet, e baixa o .wav.',
];

const COM_VALOR = new Set(['estilo', 'tom', 'escala', 'bpm', 'compassos', 'acordes', 'melodia', 'titulo', 'nome', 'semente', 'progressao', 'balanco']);
const SEM_VALOR = new Set(['sem-wav', 'loop']);

/** Flags estritas: opção desconhecida é erro (não vira argumento sem querer). */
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

/**
 * @param {string[]} args depois de "musica"
 * @param {{ cwd?: string, arquivos?: object }} deps
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', texto)], codigo: 1 });
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  const N = require('./site/publico/musica-nucleo');
  const A = deps.arquivos || require('./musica/arquivos');
  const { paraTerminal } = require('./ui/textoSeguro');
  const path = require('path');
  const cwd = deps.cwd || process.cwd();
  const rel = (f) => require('./caminhos').paraMostrar(f, cwd);
  const linhasDe = (texto) => String(texto).split('\n').map((t) => L('texto', paraTerminal(t)));
  try {
    const f = lerFlags(resto);
    switch (sub) {
      case 'compor': {
        if (f._.length) return falha(`não entendi "${paraTerminal(f._.join(' '))}" (veja: gemini-code musica ajuda).`);
        if (f.estilo && !N.ESTILOS[f.estilo]) return falha(`estilo desconhecido: use ${Object.keys(N.ESTILOS).join(', ')}.`);
        const m = N.compor({ ...f, semente: f.semente === undefined ? undefined : Number(f.semente), forma: f.loop !== true });
        const r = A.salvar(m, { nome: f.nome, raiz: cwd, wav: f['sem-wav'] !== true });
        return ok(L('ok', `Composta: "${paraTerminal(m.titulo)}" (${Math.round(r.segundos)} s, ${m.bpm} bpm).`),
          ...r.arquivos.map((a) => L('texto', `  ${rel(a)}`)),
          L('dica', 'Abra o .musica.json no estúdio (gemini-code musica › Abrir…) para ouvir e mudar as notas.'));
      }
      case 'analisar': {
        if (f._.length !== 1) return falha('uso: gemini-code musica analisar ARQUIVO');
        const r = await A.ler(f._[0], { cwd });
        const nome = path.basename(f._[0]);
        if (r.tipo === 'musica') return ok(...linhasDe(N.resumoParaIA(r.musica, 6000)));
        return ok(...linhasDe(A.textoDaAnalise(N.analisarAudio(r.amostras, r.taxa), nome)));
      }
      case 'teoria': {
        if (!f._.length || f._.length > 2) return falha('uso: gemini-code musica teoria TOM [ESCALA]  (ex.: teoria G maior)');
        const t = require('./tools/musicaTools');
        const texto = await t.execute('musica', { acao: 'teoria', tom: f._[0], escala: f._[1], progressao: f.progressao });
        return texto.startsWith('Erro:') ? falha(texto.slice(6).trim()) : ok(...linhasDe(texto));
      }
      case 'acorde': {
        if (f._.length !== 1) return falha('uso: gemini-code musica acorde NOME  (ex.: acorde Am7)');
        const c = N.acorde(f._[0]);
        const bemol = /^[A-G](b|♭)/.test(f._[0].trim());
        return ok(L('texto', `${c.nome}: ${c.notas.map((n) => N.nomeDaNota(n, { bemol })).join(', ')}`));
      }
      case 'exportar': {
        if (f._.length !== 1) return falha('uso: gemini-code musica exportar ARQUIVO.musica.json (ou .mid)');
        const r = await A.ler(f._[0], { cwd });
        if (r.tipo !== 'musica') return falha('exportar é de uma música (.musica.json ou .mid); para um áudio use "analisar".');
        const s = A.salvar(r.musica, { nome: f.nome || path.basename(f._[0]).replace(/(\.musica)?\.(json|midi?)$/i, ''), raiz: cwd, wav: f['sem-wav'] !== true });
        return ok(L('ok', `Exportada (${Math.round(s.segundos)} s):`), ...s.arquivos.map((a) => L('texto', `  ${rel(a)}`)));
      }
      default:
        return falha(`não conheço "musica ${paraTerminal(String(sub))}". Veja: gemini-code musica ajuda`);
    }
  } catch (e) {
    return falha(paraTerminal(String(e.message)));
  }
}

module.exports = { executar, AJUDA };
