'use strict';
// v0.112.0: ler um arquivo grande. Antes, o que passava de 20 mil letras sumia no meio de uma linha, sem dizer onde nem como
// ler o resto, e o arquivo contava como lido inteiro: o write_file gravava por cima do que o agente nem tinha visto.
// HOME falso ANTES de qualquer require de src/ (as cópias de segurança vão para lá).
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME_FALSO = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-arquivo-grande-'));
process.env.HOME = HOME_FALSO;
process.env.USERPROFILE = HOME_FALSO;

const test = require('node:test');
const assert = require('node:assert/strict');
const { LIMITE_RESULTADO } = require('../src/outputCompact');
const { simbolos, mapa } = require('../src/tools/mapaDoCodigo');
const fileTools = require('../src/tools/fileTools');
const leituras = require('../src/tools/leituras');
const multi = require('../src/tools/multiEditTools');

test.after(() => fs.rmSync(HOME_FALSO, { recursive: true, force: true }));
const pasta = fs.mkdtempSync(path.join(HOME_FALSO, 'projeto-'));
const criar = (nome, texto) => { const p = path.join(pasta, nome); fs.writeFileSync(p, texto); return p; };
const ler = (args) => fileTools.execute('read_file', args);
const gravar = (args) => fileTools.execute('write_file', args);
/** Um .js com `n` funções de 10 linhas: a função i começa na linha 10 * i + 1. */
const grande = (n) => Array.from({ length: n }, (_, i) => `function conta${i}(a, b) {\n${`  // linha de enchimento da função ${i}\n`.repeat(7)}  return a + b + ${i};\n}\n`).join('');

test('um arquivo grande vem até o fim de uma linha, diz o que faltou e traz o mapa do resto, tudo dentro do limite', async () => {
  const texto = grande(200);
  const p = criar('contas.js', texto);
  const r = await ler({ path: p });
  assert.ok(r.length <= LIMITE_RESULTADO, `${r.length} letras`);
  const [, ultima, total] = /mostrei as linhas 1-(\d+) de (\d+)/.exec(r).map(Number);
  assert.equal(total, texto.split('\n').length);
  // o que veio é exatamente o começo do arquivo, com a última linha inteira
  const mostrado = r.slice(0, r.indexOf('\n\n[arquivo grande'));
  assert.equal(mostrado, texto.split('\n').slice(0, ultima).join('\n'));
  assert.match(r, new RegExp(`a próxima é a ${ultima + 1}\\)`));
  // o mapa: a primeira função que ainda não apareceu, com a linha certa
  const proxima = Math.ceil(ultima / 10);
  assert.match(r, new RegExp(`conta${proxima}:${proxima * 10 + 1}\\b`));
  assert.ok(r.includes(`${ultima + 1}`));
  // e pular para lá mostra a função
  const trecho = await ler({ path: p, start_line: 1501, end_line: 1510 });
  assert.match(trecho, /^1501\tfunction conta150\(a, b\) \{/);
  assert.match(trecho, /\[linhas 1501-1510 de \d+\]$/);
});

test('um trecho que não cabe também para numa linha inteira e diz de onde continuar; juntando os pedaços sai o arquivo', async () => {
  const texto = grande(300);
  const p = criar('pedacos.js', texto);
  const linhas = [];
  let de = 1;
  for (let volta = 0; volta < 20 && de; volta++) {
    const r = await ler({ path: p, start_line: de });
    assert.ok(r.length <= LIMITE_RESULTADO);
    linhas.push(...r.split('\n').slice(0, -1).map((l) => l.replace(/^\s*\d+\t/, '')));
    const m = /continue com start_line=(\d+)\]$/.exec(r);
    assert.ok(!m || Number(m[1]) > de);
    de = m ? Number(m[1]) : 0;
  }
  assert.equal(linhas.join('\n'), texto);
});

test('uma linha gigante (arquivo minificado) mostra só o começo e avisa; não vira laço nem estoura', async () => {
  const p = criar('tudo.min.js', `const x=[${'1,'.repeat(40000)}1];`);
  const r = await ler({ path: p });
  assert.ok(r.length <= LIMITE_RESULTADO);
  assert.match(r, /a linha 1 tem 80\d{3} caracteres; mostrei só o começo dela/);
  const t = await ler({ path: p, start_line: 1, end_line: 1 });
  assert.ok(t.length <= LIMITE_RESULTADO);
  assert.match(t, /mostrei só o começo dela/);
  // e não conta como lido
  assert.match(await gravar({ path: p, content: 'x' }), /^Erro:/);
  assert.ok(fs.readFileSync(p, 'utf8').startsWith('const x=[1,1'));
});

test('um arquivo pequeno vem inteiro, igual, sem rodapé', async () => {
  const p = criar('pequeno.txt', 'uma linha\noutra linha\n');
  assert.equal(await ler({ path: p }), 'uma linha\noutra linha\n');
  // no limite exato também
  const noLimite = criar('limite.txt', 'a'.repeat(LIMITE_RESULTADO));
  assert.equal(await ler({ path: noLimite }), 'a'.repeat(LIMITE_RESULTADO));
});

test('sobrescrever um arquivo que só foi visto em parte é recusado; depois de ver o resto, pode', async () => {
  leituras._limpar();
  const p = criar('parcial.js', grande(150));
  const antes = fs.readFileSync(p, 'utf8');
  const total = antes.split('\n').length;
  const r = await ler({ path: p });
  const ultima = Number(/mostrei as linhas 1-(\d+)/.exec(r)[1]);
  const recusa = await gravar({ path: p, content: 'tudo novo\n' });
  assert.match(recusa, new RegExp(`você só viu as linhas 1-${ultima}: sobrescrever apagaria o resto`));
  assert.equal(fs.readFileSync(p, 'utf8'), antes);
  // ver um pedaço do meio não basta; ver tudo o que faltava, sim
  await ler({ path: p, start_line: ultima + 50, end_line: ultima + 60 });
  assert.match(await gravar({ path: p, content: 'tudo novo\n' }), new RegExp(`as linhas 1-${ultima}, ${ultima + 50}-${ultima + 60}`));
  for (let de = ultima + 1; de <= total;) {
    const t = await ler({ path: p, start_line: de });
    const m = /continue com start_line=(\d+)\]$/.exec(t);
    de = m ? Number(m[1]) : total + 1;
  }
  assert.doesNotMatch(await gravar({ path: p, content: 'tudo novo\n' }), /^Erro/);
  assert.equal(fs.readFileSync(p, 'utf8'), 'tudo novo\n');
});

test('editar um trecho não faz o arquivo contar como lido inteiro; quem leu tudo continua conhecendo', async () => {
  leituras._limpar();
  const p = criar('editado.js', grande(150));
  // sem ler nada: a edição vale (o trecho é único), sobrescrever não
  assert.match(await multi.execute('edit_files', { edits: [{ path: p, old_text: 'function conta149(a, b) {', new_text: 'function soma149(a, b) {' }] }), /soma149/);
  assert.match(await gravar({ path: p, content: 'x\n' }), /você só viu o que editou: sobrescrever apagaria o resto/);
  // um arquivo pequeno, lido inteiro e editado: pode ser reescrito
  const q = criar('conhecido.js', 'const a = 1;\nconst b = 2;\n');
  await ler({ path: q });
  await fileTools.execute('edit_file', { path: q, old_text: 'const a = 1;', new_text: 'const a = 3;' });
  assert.doesNotMatch(await gravar({ path: q, content: 'const a = 4;\n' }), /^Erro/);
});

test('mudou no disco no meio da leitura: o que foi visto antes não vale mais', async () => {
  leituras._limpar();
  const p = criar('mudou.txt', 'a\nb\nc\n');
  await ler({ path: p, start_line: 1, end_line: 2 });
  assert.equal(leituras.situacao(p, fs.readFileSync(p)), 'parcial');
  fs.writeFileSync(p, 'a\nb\nc\nd\n');
  assert.equal(leituras.situacao(p, fs.readFileSync(p)), 'mudou');
  await ler({ path: p, start_line: 3, end_line: 5 });
  assert.equal(leituras.situacao(p, fs.readFileSync(p)), 'parcial', 'as linhas 1-2 eram do arquivo antigo');
  assert.equal(leituras.partesVistas(p), '3-5');
  await ler({ path: p, start_line: 1, end_line: 2 });
  assert.equal(leituras.situacao(p, fs.readFileSync(p)), 'igual');
});

test('o mapa conhece as linguagens do dia a dia, com a linha certa', () => {
  const nomes = (texto, arquivo) => simbolos(texto, arquivo).map((s) => `${s.nome}:${s.linha}`);
  assert.deepEqual(nomes("'use strict';\nexport async function* baixar(x) {\n  if (x) {\n  }\n}\nclass Fila extends Base {\n  constructor(a) {\n  }\n  async tirar(n) {\n  }\n}\nconst soma = (a, b) => a + b;\nexport const Lista = () => {\n};\ntest('soma dois', () => {});\nmodule.exports = { soma };\n", 'a.js'),
    ['baixar:2', 'Fila:6', 'constructor:7', 'tirar:9', 'soma:12', 'Lista:13', "'soma dois':15"]);
  assert.deepEqual(nomes('interface Pedido {\n  id: string;\n}\ntype Id = string;\nexport default class Loja {\n  private async abrir(a: number): Promise<void> {\n  }\n}\n', 'a.ts'), ['Pedido:1', 'Id:4', 'Loja:5', 'abrir:6']);
  assert.deepEqual(nomes('import os\n\nclass Conta:\n    def saldo(self):\n        pass\n\nasync def main():\n    pass\n', 'a.py'), ['Conta:3', 'saldo:4', 'main:7']);
  assert.deepEqual(nomes('package main\n\ntype Fila struct {\n}\n\nfunc (f *Fila) Tirar() int {\n}\n\nfunc main() {\n}\n', 'a.go'), ['Fila:3', 'Tirar:6', 'main:9']);
  assert.deepEqual(nomes('pub struct Fila;\nimpl Fila {\n    pub async fn tirar(&mut self) -> u8 {\n    }\n}\nfn main() {}\n', 'a.rs'), ['Fila:1', 'Fila:2', 'tirar:3', 'main:6']);
  assert.deepEqual(nomes('package br.x;\n\npublic final class App extends Base {\n  @Override\n  public void onCreate(Bundle b) {\n    if (b == null) {\n    }\n  }\n  private static int soma(int a) {\n    return a;\n  }\n}\n', 'App.java'), ['App:3', 'onCreate:5', 'soma:9']);
  assert.deepEqual(nomes('data class Item(val a: Int)\n\nsuspend fun baixar(x: Int) {\n}\n', 'a.kt'), ['Item:1', 'baixar:3']);
  assert.deepEqual(nomes('#include <x.h>\nstatic int soma(int a, int b)\n{\n  return a + b;\n}\nint main(void) {\n}\n', 'a.c'), ['soma:2', 'main:6']);
  assert.deepEqual(nomes('# Título\n\n```sh\n# comentário no código\n```\n\n## Uso\n', 'a.md'), ['Título:1', 'Uso:7']);
  assert.deepEqual(nomes('CREATE TABLE IF NOT EXISTS clientes (\n  id int\n);\ncreate index por_nome on clientes (nome);\n', 'a.sql').length, 2);
  assert.deepEqual(nomes('ligar() {\n  :\n}\nfunction parar() {\n  :\n}\n', 'a.sh'), ['ligar:1', 'parar:4']);
  assert.deepEqual(nomes('qualquer coisa\n', 'dados.bin'), []);
});

test('o mapa cabe no tamanho pedido: inteiro, só os nomes, ou os primeiros com a conta do resto; rápido até em texto hostil', () => {
  const texto = grande(400);
  const curto = mapa(texto, 'x.js', { maxChars: 800 });
  assert.ok(curto.length <= 800, String(curto.length));
  assert.match(curto, /^conta0:1, conta1:11, .* \.\.\. e mais \d+$/);
  assert.match(mapa(grande(3), 'x.js'), /^1: function conta0\(a, b\)\n11: function conta1\(a, b\)\n21: /);
  assert.match(mapa(grande(3), 'x.js', { deLinha: 12 }), /^21: function conta2/);
  for (const [arquivo, linha] of [['a.js', `${' '.repeat(3)}async ${'a('.repeat(180)}`], ['a.java', `public ${'a <,'.repeat(90)}`], ['a.c', 'int '.repeat(95)], ['a.rs', `impl${' '.repeat(390)}`], ['a.css', '.a'.repeat(190)], ['a.sql', 'create '.repeat(55)]]) {
    const hostil = `${linha}\n`.repeat(4000);
    const t0 = Date.now();
    simbolos(hostil, arquivo);
    assert.ok(Date.now() - t0 < 2500, `${arquivo}: ${Date.now() - t0} ms`);
  }
});
