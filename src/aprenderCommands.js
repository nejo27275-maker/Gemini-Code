'use strict';
// src/aprenderCommands.js (v0.107.0) — "gemini-code aprender" e o "/aprender" do chat do terminal: ver o que ela aprendeu
// sozinha, ensinar, mandar estudar, corrigir, desfazer e apagar. As regras moram no núcleo (aprender-nucleo.js, o mesmo da
// página "O que eu aprendi"); aqui, só o texto da tela e os arquivos de exportar e importar.
const fs = require('fs');
const path = require('path');
const N = require('./site/publico/aprender-nucleo');

const L = (nivel, texto) => ({ nivel, texto });
const MOSTRAR = 60; // anotações na lista do terminal (as mais novas); a página mostra todas

const AJUDA = [
  'O que a IA aprendeu sozinha com você, e o que você quer que ela aprenda:',
  '  gemini-code aprender                       o que ela sabe, com o código de cada anotação',
  '  gemini-code aprender que FRASE             ensina (ex.: aprender que a loja fecha às segundas)',
  '  gemini-code aprender estudar ASSUNTO       lê a Wikipédia, anota, faz uma prova e só guarda se aprendeu',
  '  gemini-code aprender desfazer [CÓDIGO]     desfaz a última mudança (ou a dessa anotação)',
  '  gemini-code aprender editar CÓDIGO FRASE   corrige o que está escrito',
  '  gemini-code aprender parar|voltar CÓDIGO   deixa de usar, ou volta a usar',
  '  gemini-code aprender apagar CÓDIGO         apaga uma',
  '  gemini-code aprender esquecer-tudo         apaga todas (pergunta antes)',
  '  gemini-code aprender sozinha on|perguntar|off   estudar sozinha o que ela não soube: sempre, perguntando ou nunca',
  '  gemini-code aprender ligar|desligar        anotar e usar o que aprendeu (desligada, o que ela sabe fica guardado, sem uso)',
  '  gemini-code aprender exportar ARQUIVO      leva para outro aparelho (e lá: aprender importar ARQUIVO)',
  'No chat: /aprender, com as mesmas palavras. No site: a página "O que eu aprendi".',
  'Ela não muda as regras de segurança, as suas permissões nem o próprio programa: são anotações, que você vê e apaga.',
];
const ESTUDO = Object.freeze({ __proto__: null, sozinha: 'estuda sozinha o que não soube, quando a conversa está parada (até 3 por dia)', perguntar: 'pergunta antes de estudar', nao: 'não estuda' });

const quantas = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
function linhasDaTela(t, { cmd = 'gemini-code aprender' } = {}) {
  const l = [];
  if (!t.total) l.push(L('texto', 'Ainda não aprendi nada com você. É só conversar: quando você me corrige ou diz do que gosta, eu anoto.'));
  else {
    l.push(L('ok', `O que eu aprendi: ${quantas(t.total, 'anotação', 'anotações')}${t.estudos ? ` (${quantas(t.estudos, 'estudo', 'estudos')})` : ''}; já usei ${quantas(t.usos, 'vez', 'vezes')}${t.conferidas ? `, e serviram em ${t.ajudou} das ${t.conferidas} que deu para conferir` : ''}`));
    const mostrar = t.itens.slice(0, MOSTRAR);
    for (const [tipo, info] of Object.entries(N.TIPOS)) {
      const daqui = mostrar.filter((i) => i.tipo === tipo);
      if (!daqui.length) continue;
      l.push(L('texto', `  ${info.rotulo}`));
      for (const i of daqui) {
        l.push(L(i.parada ? 'dim' : 'texto', `    ${N.codigoDe(t.itens, i.id)}  ${i.texto}${i.parada ? ' (parada: não uso)' : ''}`));
        if (i.passos) i.passos.forEach((p, n) => l.push(L('dim', `          ${n + 1}. ${p}`)));
        if (i.fatos) i.fatos.forEach((f) => l.push(L('dim', `          • ${f}`)));
        if (i.fontes && i.fontes.length) l.push(L('dim', `          fonte: ${i.fontes.map((f) => f.url).join(' ')}${i.nota ? ` · na prova: ${i.nota.sem} de ${i.nota.de} antes, ${i.nota.com} depois` : ''}`));
      }
    }
    if (t.itens.length > MOSTRAR) l.push(L('dim', `    … e mais ${t.itens.length - MOSTRAR} (todas na página "O que eu aprendi")`));
  }
  if (t.lacunas.length) {
    l.push(L('texto', '  O que eu não soube'));
    for (const x of t.lacunas.slice(0, 10)) l.push(L('texto', `    ${N.codigoDe(t.lacunas, x.id)}  ${x.assunto}${x.vezes > 1 ? ` (${x.vezes} vezes)` : ''}`));
    l.push(L('dim', `    Para eu estudar: ${cmd} estudar CÓDIGO`));
  }
  l.push(L('dim', t.ligado ? `Aprender: ligado; ${ESTUDO[t.estudo]}. Hoje: ${quantas(t.hoje.licoes, 'pedido curto', 'pedidos curtos')} à IA para aprender, ${quantas(t.hoje.estudos, 'estudo', 'estudos')}.` : `Aprender: DESLIGADO (não anoto nem uso). Para ligar: ${cmd} ligar`));
  return l;
}

/** O que há de novo, em linhas curtas para o chat. */
function linhasDasNovidades(r, { cmd = '/aprender' } = {}) {
  const l = r.novidades.map((n) => L('dim', `💡 ${n.texto}${n.tipo === 'parou' ? '' : ` (${cmd} desfazer)`}`));
  if (r.recado) l.push(L('dim', `💡 ${r.recado}`));
  if (r.lacuna) l.push(L('dim', `💡 Isso eu não sei bem. Para eu estudar: ${cmd} estudar ${r.lacuna.assunto} (e para eu fazer isso sozinha: ${cmd} sozinha on)`));
  return l;
}

/** O arquivo de exportar: sempre novo, na pasta que a pessoa disse, e nunca numa pasta protegida. */
function gravarNovo(nome, texto, cwd) {
  const p = path.resolve(cwd, nome);
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  if (isProtected(p) || isSecret(p)) throw new Error('essa pasta é do próprio gemini-code: escolha outra');
  try { fs.writeFileSync(p, texto, { flag: 'wx', mode: 0o600 }); } catch (e) {
    throw new Error(e.code === 'EEXIST' ? `já existe um arquivo ${nome}: escolha outro nome` : `não consegui gravar ${nome} (${e.code || 'erro'})`, { cause: e });
  }
  return p;
}
function lerArquivo(nome, cwd) {
  let st;
  const p = path.resolve(cwd, nome);
  try { st = fs.statSync(p); } catch { throw new Error(`não achei o arquivo ${nome}`); }
  if (!st.isFile() || st.size > N.LIMITES.arquivo) throw new Error('esse arquivo não é de um aprendizado (ou é grande demais)');
  return fs.readFileSync(p, 'utf8');
}

/**
 * @param {string} texto o que veio depois de "aprender"
 * @param {{ aprendiz: object, mostrar: (linhas: object[]) => void, perguntar?: (t: string) => Promise<string>, noChat?: boolean, sinal?: AbortSignal, cwd?: string }} o
 * @returns {Promise<{ codigo: number }>}
 */
async function executar(texto, { aprendiz, mostrar, perguntar = null, noChat = false, sinal = null, cwd = process.cwd() } = {}) {
  const cmd = noChat ? '/aprender' : 'gemini-code aprender';
  if (/^(?:ajuda|help|--help|-h)$/i.test(String(texto).trim())) { mostrar(AJUDA.map((t, n) => L(n ? 'dim' : 'texto', t))); return { codigo: 0 }; }
  const c = N.lerComando(texto);
  const certo = (t) => { mostrar([L('ok', t)]); return { codigo: 0 }; };
  const nao = (t) => { mostrar([L('aviso', `${t.charAt(0).toUpperCase()}${t.slice(1)}`)]); return { codigo: 1 }; };
  const novas = (r) => { mostrar([...r.novidades.map((n) => L('ok', n.texto)), ...(r.recado ? [L('dim', r.recado)] : [])]); return { codigo: 0 }; };
  try {
    const t = await aprendiz.acao('estado');
    // a anotação pelo código; sem ele, só "desfazer" serve (a última que mudou)
    const aDela = () => (c.codigo ? N.porCodigo(t.itens, c.codigo) : c.acao === 'desfazer' ? t.itens[0] : null);
    const semEla = () => nao(c.codigo ? `Não achei a anotação ${c.codigo}. Os códigos: ${cmd}` : `Diga qual: ${cmd} ${c.acao} CÓDIGO${c.acao === 'editar' ? ' O TEXTO NOVO' : ''}. Os códigos: ${cmd}`);
    switch (c.acao) {
      case 'estado': mostrar(linhasDaTela(t, { cmd })); return { codigo: 0 };
      case 'ligar': await aprendiz.acao('ligar', { ligado: true }); return certo('Aprender: ligado. Anoto o que você me ensina e uso nas próximas conversas.');
      case 'desligar': await aprendiz.acao('ligar', { ligado: false }); return certo('Aprender: desligado. O que eu já sabia continua guardado, mas não anoto nem uso nada.');
      case 'estudo': await aprendiz.acao('estudo', { estudo: c.estudo }); return certo(`Estudar: ${ESTUDO[c.estudo]}.`);
      case 'parar-estudo': return certo((await aprendiz.acao('parar-estudo')).parou ? 'Parei o estudo.' : 'Não estou estudando nada agora.');
      case 'desfazer': { const i = aDela(); if (!i) return c.codigo ? semEla() : nao('Não há nada para desfazer.'); await aprendiz.acao('desfazer', { id: i.id }); return certo(i.antes ? `Desfiz. Voltou a ser: ${i.antes}` : `Desfiz: esqueci "${i.texto}".`); }
      case 'apagar': { const i = aDela(); if (!i) return semEla(); await aprendiz.acao('apagar', { id: i.id }); return certo(`Apaguei: ${i.texto}`); }
      case 'parar': { const i = aDela(); if (!i) return semEla(); await aprendiz.acao('parar', { id: i.id, parar: true }); return certo(`Não uso mais: ${i.texto}`); }
      case 'voltar': { const i = aDela(); if (!i) return semEla(); await aprendiz.acao('parar', { id: i.id, parar: false }); return certo(`Voltei a usar: ${i.texto}`); }
      case 'editar': { const i = aDela(); if (!i || !c.texto) return i ? nao(`Escreva o texto novo: ${cmd} editar ${c.codigo} O TEXTO NOVO`) : semEla(); await aprendiz.acao('editar', { id: i.id, texto: c.texto }); return certo(`Corrigi. Agora é: ${N.linha(c.texto, N.LIMITES.texto)}`); }
      case 'estudar': {
        const l = N.porCodigo(t.lacunas, c.texto);
        const etapas = [];
        const r = await aprendiz.acao('estudar', { assunto: c.texto, id: l ? l.id : '' }, { sinal, avisar: (e) => { if (!etapas.includes(e)) { etapas.push(e); mostrar([L('dim', `${N.ETAPAS[e]}…`)]); } } });
        const aprendeu = Boolean(r.novidades && r.novidades.length);
        mostrar([L(aprendeu ? 'ok' : 'aviso', `${r.assunto ? `${r.assunto}: ` : ''}${r.motivo.charAt(0).toUpperCase()}${r.motivo.slice(1)}.`), ...(r.fontes || []).map((f) => L('dim', `  fonte: ${f.titulo}, ${f.url}`))]);
        return { codigo: r.nota ? 0 : 1 }; // chegou à prova: aprendeu, já sabia ou não ajudou; sem prova, não estudou
      }
      case 'esquecer': {
        if (!t.total && !t.lacunas.length) return certo('Não há nada guardado.');
        const r = perguntar ? String(await perguntar(`Apagar tudo o que eu aprendi (${quantas(t.total, 'anotação', 'anotações')}) e a lista do que estudar? Não dá para desfazer. (s/n) `) || '').trim().toLowerCase() : '';
        if (r !== 's' && r !== 'sim') return nao('Nada foi apagado.');
        await aprendiz.acao('esquecer', { confirmado: true });
        return certo('Esqueci tudo.');
      }
      case 'exportar': { const x = await aprendiz.acao('exportar'); return certo(`Gravei em ${gravarNovo(c.texto || x.nome, x.texto, cwd)}`); }
      case 'importar': { if (!c.texto) return nao(`Diga o arquivo: ${cmd} importar ARQUIVO`); const r = await aprendiz.acao('importar', { texto: lerArquivo(c.texto, cwd) }); return certo(`Entraram ${r.entraram} de ${r.de}${r.entraram < r.de ? ' (as outras eu já tinha, ou não podem ser guardadas)' : ''}.`); }
      default: return novas(await aprendiz.acao('ensinar', { texto: c.texto }));
    }
  } catch (e) { return nao(String((e && e.message) || e)); }
}

module.exports = { executar, linhasDaTela, linhasDasNovidades, AJUDA };
