'use strict';

// Resolve os apelidos do Gemini 4 Hydrogen usando somente nomes retornados pela API da chave.
// O ID real varia conforme o catálogo liberado para cada chave; por isso não existe ID fixo aqui.
const APELIDOS_HYDROGEN = new Set(['hidrogenio', 'hidrogen', 'hydrogen', 'gemini-4-hydrogen']);
const NAO_TEXTO = /(?:image|audio|embedding|tts|speech|video|live|realtime)/i;

function normalizarApelido(valor) {
  return String(valor == null ? '' : valor)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

function ehApelidoHydrogen(valor) {
  return APELIDOS_HYDROGEN.has(normalizarApelido(valor));
}

function nomeDoItem(item) {
  if (typeof item === 'string') return item.replace(/^models\//, '');
  if (!item || typeof item !== 'object' || typeof item.name !== 'string') return '';
  return item.name.replace(/^models\//, '');
}

/** Recebe só a lista de texto generateContent de listarModelos/modelosDaChave. */
function encontrarModeloHydrogen(lista) {
  if (!Array.isArray(lista)) return null;
  for (const item of lista) {
    const nome = nomeDoItem(item);
    if (!nome || !/hydrogen/i.test(nome) || NAO_TEXTO.test(nome)) continue;
    return nome;
  }
  return null;
}

function ehModeloHydrogen(nome) {
  return typeof nome === 'string' && /(?:^|[-_])hydrogen(?:$|[-_])/i.test(nome.replace(/^models\//, ''));
}

module.exports = { APELIDOS_HYDROGEN, normalizarApelido, ehApelidoHydrogen, encontrarModeloHydrogen, ehModeloHydrogen };
