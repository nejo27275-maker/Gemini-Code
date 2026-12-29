'use strict';
// Verificador oculto. Uso: node check.js <workspace>
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ws = process.argv[2];
const ler = (pasta, f) => fs.readFileSync(path.join(pasta, f), 'utf8').replace(/\r\n/g, '\n');
const era = ler(path.join(__dirname, 'workspace'), 'pagina.html');
const html = ler(ws, 'pagina.html');
assert.equal(ler(ws, 'estilo.css'), ler(path.join(__dirname, 'workspace'), 'estilo.css'), 'o estilo.css não tinha por que mudar');
const tags = (h, nome) => h.match(new RegExp(`<${nome}(?=[\\s>/])[^>]*>`, 'gi')) || [];
const at = (tag, nome) => { const m = new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? (m[1] ?? m[2]) : null; };

assert.match(at(tags(html, 'html')[0], 'lang') || '', /^pt-BR$/i, 'a página precisa dizer que está em português do Brasil');
const imgs = tags(html, 'img');
assert.equal(imgs.length, 2);
assert.ok((at(imgs[0], 'alt') || '').trim().length >= 3, 'o logotipo precisa de um texto alternativo');
assert.equal(at(imgs[1], 'alt'), '', 'a imagem de enfeite precisa de um texto alternativo vazio');
for (const id of ['nome', 'telefone', 'assunto', 'mensagem']) {
  const m = new RegExp(`<label\\b[^>]*\\sfor\\s*=\\s*["']${id}["'][^>]*>([\\s\\S]*?)</label>`, 'i').exec(html);
  assert.ok(m && m[1].replace(/<[^>]*>/g, '').trim(), `o campo "${id}" não tem um rótulo ligado a ele`);
}
const menu = /<button\b[^>]*id="abrir-menu"[^>]*>([\s\S]*?)<\/button>/i.exec(html);
assert.ok(menu, 'o botão do menu sumiu');
const nomeDoMenu = at(menu[0], 'aria-label') || at(menu[0], 'title') || (/<title>([^<]+)<\/title>/i.exec(menu[1]) || [])[1] || (/class="[^"]*(?:oculto|sr-only|visually-hidden)[^"]*"[^>]*>([^<]+)</i.exec(menu[1]) || [])[1];
assert.ok(nomeDoMenu && nomeDoMenu.trim(), 'o botão do menu precisa de um nome');

// o que aparece na tela, os ids, as classes e a ordem dos campos continuam
const visivel = (h) => h.replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<head[\s\S]*?<\/head>/i, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
assert.equal(visivel(html), visivel(era), 'os textos da tela mudaram');
const lista = (h, nome) => (h.match(new RegExp(`\\s${nome}="[^"]*"`, 'g')) || []).map((x) => x.trim());
assert.deepEqual(lista(html, 'id'), lista(era, 'id'), 'os ids mudaram');
assert.deepEqual(lista(html, 'class'), lista(era, 'class'), 'as classes mudaram');
assert.deepEqual(lista(html, 'name'), lista(era, 'name'), 'os campos mudaram');
console.log('ok');
