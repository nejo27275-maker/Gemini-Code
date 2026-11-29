// src/biblia/index.js (v0.62.0) — a Bíblia do gemini-code: ler, buscar, o versículo do dia, os planos de leitura e
// os favoritos. O texto vem de uma tradução instalada neste aparelho (src/biblia/textos.js): a Bíblia Livre, que o
// gemini-code baixa do eBible.org (licença aberta), ou outra que a pessoa importa. Nada de citar de memória.
'use strict';

const livros = require('./livros');
const textos = require('./textos');
const pessoal = require('./pessoal');

/** O versículo do dia com o texto, se houver uma tradução instalada. */
function versiculoDoDia({ data = new Date(), traducao = null } = {}) {
  const ref = livros.versiculoDoDia(data);
  const referencia = livros.formatarReferencia(ref);
  try {
    const r = textos.ler(ref, { traducao });
    return { referencia, ref, texto: r.versos.map((v) => (r.versos.length > 1 ? `${v.n} ${v.t}` : v.t)).join(' '), traducao: r.traducao };
  } catch (e) {
    return { referencia, ref, texto: null, erro: e.message };
  }
}

/** O texto de um trecho para mostrar ou mandar ao modelo: "16 Porque..." por linha, e a tradução no fim. */
function textoDoTrecho(r, { comNumeros = true } = {}) {
  return `${r.referencia} (${r.traducao.nome})\n${r.versos.map((v) => (comNumeros ? `${v.n} ${v.t}` : v.t)).join('\n')}`;
}

module.exports = {
  ...livros,
  traducoes: textos.traducoes, traducao: textos.traducao, ler: textos.ler, buscar: textos.buscar, importar: textos.importar,
  remover: textos.remover, baixarBibliaLivre: textos.baixarBibliaLivre, BIBLIA_LIVRE: textos.BIBLIA_LIVRE,
  versiculoDoDia, textoDoTrecho,
  iniciarPlano: pessoal.iniciarPlano, pararPlano: pessoal.pararPlano, estadoDoPlano: pessoal.estadoDoPlano, marcar: pessoal.marcar,
  favoritos: pessoal.favoritos, favoritar: pessoal.favoritar, desfavoritar: pessoal.desfavoritar, diaLocal: pessoal.diaLocal,
  refDoDia: livros.versiculoDoDia,
};
