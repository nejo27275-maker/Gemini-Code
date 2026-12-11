'use strict';

// A configuração do Gitleaks (o job "Gitleaks secret scan" do CI) só pode abrir exceções estreitas. Até a 8.24 o
// [allowlist] global ignora o "condition" e vira OU: um caminho ali libera o arquivo inteiro e um valor ali passa em
// qualquer arquivo. Por isso a exceção fica numa regra, com condition = "AND" (caminho E valor), e cada valor tem
// de estar de fato no arquivo que ela cobre (uma exceção esquecida não pode ficar valendo para sempre) ou dizer o
// commit do histórico que ela cobre ("histórico: <commit>" na linha do valor).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const texto = fs.readFileSync(path.join(RAIZ, '.gitleaks.toml'), 'utf8');
const semComentarios = texto.split('\n').map((l) => l.replace(/\s+#.*$/, '').replace(/^#.*$/, '')).join('\n');

function blocos(cabecalho) {
  const partes = semComentarios.split(/^(?=\[)/m);
  return partes.filter((p) => p.startsWith(cabecalho + '\n') || p.startsWith(cabecalho + '\r\n'));
}

function literais(bloco, chave) {
  const m = bloco.match(new RegExp('^' + chave + '\\s*=\\s*\\[([\\s\\S]*?)\\]\\s*$', 'm'));
  if (!m) return [];
  return [...m[1].matchAll(/'''([^']*)'''/g)].map((x) => x[1]);
}

test('Gitleaks: usa as regras padrão e não tem exceção global (que até a 8.24 vira OU)', () => {
  assert.match(semComentarios, /^\[extend\]\nuseDefault = true$/m);
  assert.doesNotMatch(semComentarios, /^\[allowlist\]/m);
  assert.doesNotMatch(semComentarios, /^\[\[allowlists\]\]/m);
  // uma regra redefinida só pode acrescentar exceções: sem regex própria, ela herda a do Gitleaks
  assert.doesNotMatch(semComentarios, /^(regex|secretGroup|entropy|keywords|path)\s*=/m);
});

test('Gitleaks: cada exceção exige o caminho E o valor, e cada valor está no arquivo ou diz o commit do histórico', () => {
  const excecoes = blocos('[[rules.allowlists]]');
  assert.ok(excecoes.length >= 1);
  for (const bloco of excecoes) {
    assert.match(bloco, /^condition = "AND"$/m);
    const caminhos = literais(bloco, 'paths');
    const valores = literais(bloco, 'regexes');
    assert.equal(caminhos.length, 1, 'uma exceção cobre um arquivo só');
    assert.ok(valores.length >= 1);
    // o mesmo arquivo de teste, opcionalmente na cópia de outro ramo que a main guardou em _branch_archive/<ramo>/
    const m = caminhos[0].match(/^\^(?:\(\?:_branch_archive\/\[\^\/\]\+\/\)\?)?(tests\/[\w-]+(?:\\\.[\w-]+)+)\$$/);
    assert.ok(m, 'exceções só em arquivos de teste: ' + caminhos[0]);
    const arquivo = m[1].replace(/\\\./g, '.');
    const conteudo = fs.readFileSync(path.join(RAIZ, arquivo), 'utf8');
    for (const v of valores) {
      assert.match(v, /^\^[\w-]+\$$/, 'o valor inteiro, sem curinga');
      const linha = texto.split('\n').find((l) => l.includes("'''" + v + "'''"));
      const historico = /# histórico: [0-9a-f]{40}$/.test(linha);
      const noArquivo = conteudo.includes("'" + v.slice(1, -1) + "'");
      assert.ok(noArquivo || historico, v + ': não está mais em ' + arquivo + '; tire a exceção ou diga o commit (histórico: <sha>)');
      assert.ok(!(noArquivo && historico), v + ' ainda está em ' + arquivo + ': não é só do histórico');
    }
  }
});
