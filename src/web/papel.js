'use strict';
// papel.js (v0.112.0) — um "document" que só sabe escrever: a montagem da versão web chama com ele as mesmas funções que
// desenham na página (a lista de funções, o bichinho), e o desenho já vai pronto no HTML. Assim ele aparece junto com a
// página, sem esperar os scripts, e nenhum desenho é escrito duas vezes no projeto. Todo texto e todo atributo sai escapado.

const VAZIAS = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'area', 'base', 'col', 'embed']);
const TAG_OK = /^[a-zA-Z][a-zA-Z0-9-]*$/;
const ATRIBUTO_OK = /^[a-zA-Z_:][a-zA-Z0-9_:.-]*$/;
const escTexto = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAtributo = (t) => escTexto(t).replace(/"/g, '&quot;');

/** Um elemento: só o que as funções de desenho usam. */
class No {
  constructor(tag) {
    if (!TAG_OK.test(tag)) throw new Error(`papel: "${tag}" não é um elemento`);
    this.tag = tag;
    this.atributos = new Map();
    this.filhos = [];
  }

  setAttribute(nome, valor) {
    if (!ATRIBUTO_OK.test(nome) || /^on/i.test(nome) || nome === 'style') throw new Error(`papel: o atributo "${nome}" não entra`); // (a CSP também recusa)
    this.atributos.set(nome, String(valor));
  }

  set className(v) { this.setAttribute('class', v); }

  append(...filhos) { this.filhos.push(...filhos); }

  appendChild(filho) { this.filhos.push(filho); return filho; }

  replaceChildren(...filhos) { this.filhos = filhos; }

  set textContent(t) { this.filhos = [String(t)]; }

  toString() {
    const abre = `<${this.tag}${[...this.atributos].map(([k, v]) => (v === '' && k !== 'class' && k !== 'value' ? ` ${k}` : ` ${k}="${escAtributo(v)}"`)).join('')}>`;
    if (VAZIAS.has(this.tag)) return abre;
    return `${abre}${this.filhos.map((f) => (f instanceof No ? f.toString() : escTexto(f))).join('')}</${this.tag}>`;
  }
}

/** O "document" para as funções que desenham. */
const papel = () => ({ createElement: (tag) => new No(tag), createElementNS: (_, tag) => new No(tag) });

module.exports = { papel };
