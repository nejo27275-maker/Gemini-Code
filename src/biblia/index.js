// src/biblia/index.js (v0.62.0) — a Bíblia do gemini-code: ler, buscar, o versículo do dia, os planos de leitura e
// os favoritos. O texto vem de uma tradução instalada neste aparelho (src/biblia/textos.js): a Bíblia Livre, que o
// gemini-code baixa do eBible.org (licença aberta), ou outra que a pessoa importa. Nada de citar de memória.
// v0.101.0: criarBiblia monta a mesma Bíblia sobre outra leitura e outro armazem (a versão web: o cofre do navegador).
'use strict';

const livros = require('./livros');
const textos = require('./textos');
const pessoal = require('./pessoal');

/**
 * A Bíblia sobre uma leitura (textos.criarLeitura) e o pessoal (pessoal.criarPessoal): ler, buscar, o versículo do dia,
 * o plano e os favoritos. Importar, remover e baixar ficam com quem guarda (o disco aqui; o cofre na versão web).
 */
function criarBiblia({ leitura, pessoal: p }) {
  /** O versículo do dia com o texto, se houver uma tradução instalada. */
  function versiculoDoDia({ data = new Date(), traducao = null } = {}) {
    const ref = livros.versiculoDoDia(data);
    const referencia = livros.formatarReferencia(ref);
    try {
      const r = leitura.ler(ref, { traducao });
      return { referencia, ref, texto: r.versos.map((v) => (r.versos.length > 1 ? `${v.n} ${v.t}` : v.t)).join(' '), traducao: r.traducao };
    } catch (e) {
      return { referencia, ref, texto: null, erro: e.message };
    }
  }
  return {
    ...livros,
    traducoes: leitura.traducoes, traducao: leitura.traducao, ler: leitura.ler, buscar: leitura.buscar,
    versiculoDoDia, textoDoTrecho,
    iniciarPlano: p.iniciarPlano, pararPlano: p.pararPlano, estadoDoPlano: p.estadoDoPlano, marcar: p.marcar,
    favoritos: p.favoritos, favoritar: p.favoritar, desfavoritar: p.desfavoritar, diaLocal: pessoal.diaLocal,
    refDoDia: livros.versiculoDoDia, BIBLIA_LIVRE: textos.BIBLIA_LIVRE,
  };
}

/** O texto de um trecho para mostrar ou mandar ao modelo: "16 Porque..." por linha, e a tradução no fim. */
function textoDoTrecho(r, { comNumeros = true } = {}) {
  return `${r.referencia} (${r.traducao.nome})\n${r.versos.map((v) => (comNumeros ? `${v.n} ${v.t}` : v.t)).join('\n')}`;
}

module.exports = {
  ...criarBiblia({ leitura: textos, pessoal }),
  importar: textos.importar, remover: textos.remover, baixarBibliaLivre: textos.baixarBibliaLivre,
  criarBiblia,
};
