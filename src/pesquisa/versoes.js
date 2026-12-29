// src/pesquisa/versoes.js (v0.112.0) — a versão mais nova de um programa, de uma linguagem ou de um pacote, para a busca na
// internet (src/pesquisa.js): direto de quem publica. Uma IA lembra as versões de quando foi treinada; quem vai escrever um
// package.json ou um requirements.txt precisa da de hoje.
//   - programas, linguagens, sistemas e aparelhos: endoflife.date (a mais nova de cada linha e até quando ela tem suporte);
//   - pacotes: o registro de cada linguagem (npm, PyPI, crates.io, RubyGems, Packagist, Go, NuGet, pub.dev, Hex e Maven).
'use strict';

const { comoTexto, linha, objeto, lista, semAcento, LINK, daIso, json } = require('./texto');

const FIM_DE_VIDA = 'https://endoflife.date';

// ---------------------------------------------------------------------------
// comparar versões
// ---------------------------------------------------------------------------
/** Uma versão pronta para usar ("1.2.3", "v2.0", "33.8.0-jre"), e não um teste ("2.0.0-beta.1", "6.0rc1"). */
const ePronta = (v) => /^v?\d/.test(v) && !/(?:^|[.\-_\d])(?:a|b|c|rc|alpha|beta|dev|pre|preview|canary|next|nightly|snapshot|m)[.\-_]?\d*(?:$|[.\-_+])/i.test(v);
function compararVersoes(a, b) {
  const partes = (v) => (comoTexto(v).replace(/^v/i, '').split(/[-+]/)[0].match(/\d+/g) || []).slice(0, 8).map(Number);
  const [x, y] = [partes(a), partes(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
const maisNova = (versoes) => versoes.map((v) => linha(v, 60)).filter(ePronta).sort((a, b) => compararVersoes(b, a))[0] || '';

// ---------------------------------------------------------------------------
// os registros de pacotes
// ---------------------------------------------------------------------------
const licencaDe = (v) => linha(Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ou ') : v, 60);
const caminho = (nome) => nome.split('/').map(encodeURIComponent).join('/');
/** Cada um: as palavras que o dizem na busca, os nomes que ele aceita, o que pedir e como ler (null: não achou o pacote). */
const REGISTROS = Object.freeze({
  __proto__: null,
  npm: {
    nome: 'npm', origem: 'https://registry.npmjs.org', diz: /\bnpm\b|\bnode(?:\.?js)?(?= (?:package|pacote|lib))|\bpacotes? (?:do )?(?:node|javascript|js|typescript)\b/, aceita: /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9_][\w.-]*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/${encodeURIComponent(p).replace(/^%40/, '@')}/latest`);
      const v = linha(j.version, 60);
      return v ? { versao: v, instalar: `npm install ${p}@${v}`, licenca: licencaDe(j.license), exige: objeto(j.engines) && linha(j.engines.node, 40) ? `Node ${linha(j.engines.node, 40)}` : '', aviso: linha(j.deprecated, 200), pagina: `https://www.npmjs.com/package/${p}` } : null;
    },
  },
  pypi: {
    nome: 'PyPI', origem: 'https://pypi.org', diz: /\bpip\b|\bpypi\b|\bpacotes? (?:do )?python\b|\bpython (?:package|lib)/, aceita: /^[a-z0-9][\w.-]*$/i,
    async ler(pedir, p) {
      // a lista das últimas publicadas é pequena; a mais nova dela que está pronta é a que o pip instala
      const rss = await pedir(`/rss/project/${encodeURIComponent(p.toLowerCase())}/releases.xml`, { cru: true });
      const v = maisNova([...rss.matchAll(/<item>\s*<title>([^<]{1,60})<\/title>/g)].slice(0, 60).map((m) => m[1]));
      if (!v) return null;
      const j = await pedir(`/pypi/${encodeURIComponent(p)}/${encodeURIComponent(v)}/json`);
      const i = objeto(j.info) ? j.info : {};
      const publicado = lista(j.urls).map((u) => comoTexto(u.upload_time)).sort()[0];
      return { versao: v, quando: daIso(publicado), instalar: `pip install ${p}==${v}`, licenca: licencaDe(i.license_expression || (comoTexto(i.license).length < 40 ? i.license : '')), exige: linha(i.requires_python, 40) ? `Python ${linha(i.requires_python, 40)}` : '', aviso: i.yanked === true ? `retirada pelo autor: ${linha(i.yanked_reason, 160) || 'sem motivo'}` : '', pagina: `https://pypi.org/project/${p}/` };
    },
  },
  crates: {
    nome: 'crates.io', origem: 'https://crates.io', diz: /\bcrates?\b|\bcargo\b|\bpacotes? (?:do |em )?rust\b/, aceita: /^[a-z][\w-]*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/api/v1/crates/${encodeURIComponent(p)}`);
      const c = objeto(j.crate) ? j.crate : {};
      const v = linha(c.max_stable_version || c.max_version, 60);
      const dela = lista(j.versions).find((x) => x.num === v) || {};
      return v ? { versao: v, quando: daIso(dela.created_at), instalar: `cargo add ${p}@${v}`, licenca: licencaDe(dela.license), exige: linha(dela.rust_version, 20) ? `Rust ${linha(dela.rust_version, 20)}` : '', pagina: `https://crates.io/crates/${p}` } : null;
    },
  },
  gems: {
    nome: 'RubyGems', origem: 'https://rubygems.org', diz: /\bgems?\b|\brubygems\b|\bpacotes? (?:do |em )?ruby\b/, aceita: /^[a-z0-9][\w.-]*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/api/v1/gems/${encodeURIComponent(p)}.json`);
      const v = linha(j.version, 60);
      return v ? { versao: v, quando: daIso(j.version_created_at), instalar: `gem install ${p} -v ${v}`, licenca: licencaDe(j.licenses), pagina: `https://rubygems.org/gems/${p}` } : null;
    },
  },
  packagist: {
    nome: 'Packagist', origem: 'https://repo.packagist.org', diz: /\bcomposer\b|\bpackagist\b|\bpacotes? (?:do |em )?php\b/, aceita: /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i,
    async ler(pedir, p) {
      const nome = p.toLowerCase();
      const j = await pedir(`/p2/${caminho(nome)}.json`);
      const todas = lista(objeto(j.packages) ? j.packages[nome] : null);
      const v = maisNova(todas.map((x) => x.version));
      const dela = todas.find((x) => x.version === v) || {};
      return v ? { versao: v.replace(/^v/, ''), quando: daIso(dela.time), instalar: `composer require ${nome}:^${v.replace(/^v/, '')}`, licenca: licencaDe((todas[0] || {}).license), pagina: `https://packagist.org/packages/${nome}` } : null;
    },
  },
  go: {
    nome: 'Go', origem: 'https://proxy.golang.org', diz: /\bgo (?:module|modulo|mod|get|package)\b|\bgolang\b|\bpacotes? (?:do |em )?go\b|\bmodulos? (?:do |em )?go\b/, aceita: /^[a-z0-9][\w-]*(?:\.[\w-]+)+(?:\/[\w.~-]+)+$/i,
    async ler(pedir, p) {
      // o endereço do Go escreve uma letra maiúscula como "!minúscula"
      const j = await pedir(`/${p.replace(/[A-Z]/g, (l) => `!${l.toLowerCase()}`)}/@latest`);
      const v = linha(j.Version, 60);
      return v ? { versao: v, quando: daIso(j.Time), instalar: `go get ${p}@${v}`, pagina: `https://pkg.go.dev/${p}` } : null;
    },
  },
  nuget: {
    nome: 'NuGet', origem: 'https://api.nuget.org', diz: /\bnuget\b|\bdotnet add\b|\bpacotes? (?:do |em )?(?:\.net|c#|csharp)/, aceita: /^[a-z0-9_][\w.-]*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/v3-flatcontainer/${encodeURIComponent(p.toLowerCase())}/index.json`);
      const v = maisNova((Array.isArray(j.versions) ? j.versions : []).filter((x) => typeof x === 'string').slice(-400));
      return v ? { versao: v, instalar: `dotnet add package ${p} --version ${v}`, pagina: `https://www.nuget.org/packages/${p}` } : null;
    },
  },
  pub: {
    nome: 'pub.dev', origem: 'https://pub.dev', diz: /\bpub(?:\.dev)?\b|\bdart\b|\bflutter\b/, aceita: /^[a-z_]\w*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/api/packages/${encodeURIComponent(p.toLowerCase())}`);
      const u = objeto(j.latest) ? j.latest : {};
      const v = linha(u.version, 60);
      return v ? { versao: v, quando: daIso(u.published), instalar: `dart pub add ${p.toLowerCase()}:^${v}`, exige: objeto(u.pubspec) && objeto(u.pubspec.environment) && linha(u.pubspec.environment.sdk, 40) ? `Dart ${linha(u.pubspec.environment.sdk, 40)}` : '', aviso: j.isDiscontinued === true ? 'o autor parou de cuidar deste pacote' : '', pagina: `https://pub.dev/packages/${p.toLowerCase()}` } : null;
    },
  },
  hex: {
    nome: 'Hex', origem: 'https://hex.pm', diz: /\bhex(?:\.pm)?\b|\belixir\b|\berlang\b/, aceita: /^[a-z]\w*$/i,
    async ler(pedir, p) {
      const j = await pedir(`/api/packages/${encodeURIComponent(p.toLowerCase())}`);
      const v = linha(j.latest_stable_version || j.latest_version, 60);
      const dela = lista(j.releases).find((x) => x.version === v) || {};
      return v ? { versao: v, quando: daIso(dela.inserted_at), instalar: `{:${p.toLowerCase()}, "~> ${v}"}`, licenca: licencaDe(objeto(j.meta) ? j.meta.licenses : ''), pagina: `https://hex.pm/packages/${p.toLowerCase()}` } : null;
    },
  },
  maven: {
    nome: 'Maven Central', origem: 'https://repo1.maven.org', diz: /\bmaven\b|\bgradle\b|\bpacotes? (?:do |em )?(?:java|kotlin)\b/, aceita: /^[a-z][\w-]*(?:\.[\w-]+)+:[\w.-]+$/i,
    async ler(pedir, p) {
      const [grupo, artefato] = p.split(':');
      const xml = await pedir(`/maven2/${grupo.split('.').map(encodeURIComponent).join('/')}/${encodeURIComponent(artefato)}/maven-metadata.xml`, { cru: true });
      const v = maisNova([...xml.matchAll(/<version>([^<]{1,60})<\/version>/g)].slice(-600).map((m) => m[1])) || linha((/<release>([^<]{1,60})<\/release>/.exec(xml) || [])[1], 60);
      return v ? { versao: v, instalar: `${p}:${v}`, pagina: `https://central.sonatype.com/artifact/${grupo}/${artefato}` } : null;
    },
  },
});

// ---------------------------------------------------------------------------
// o que a busca pergunta
// ---------------------------------------------------------------------------
const PALAVRAS_DE_VERSAO = /\b(?:qual|quais|que|e|eh|a|as|o|os|da|das|do|dos|de|para|pro|no|na|versao|versoes|version|versions|mais|nova|novas|novo|recente|recentes|ultima|ultimas|ultimo|atual|atuais|estavel|estaveis|stable|latest|current|release|lancamento|numero|hoje|agora|lts|suporte|ate|quando|pacote|pacotes|package|packages|biblioteca|lib|modulo|module|crate|crates|gem|gems|npm|pip|pypi|cargo|composer|packagist|nuget|maven|gradle|rubygems|hex|pub|dart|flutter|elixir|golang|of|the|for|is|what|instalar|install|add|require|get|tem|ainda|ja|saiu|foi|existe|fim|vida|eol|end|life|last|support|supported|until|when|does|still|new|newest)\b/g;
// "o pacote python requests": a linguagem já disse o registro, e não é parte do nome
const LINGUAGEM = /^(?:node|node\.js|javascript|js|typescript|python|rust|ruby|php|go|java|kotlin|c#|csharp|\.net|em) +(?=\S)/;
/**
 * "qual a versão mais nova do node?" -> { alvo: 'node' }; "npm @angular/core" -> { registro: 'npm', alvo: '@angular/core' };
 * "suporte do python 3.10" -> { alvo: 'python', linhaDela: '3.10' }
 */
function lerAlvo(texto) {
  const original = linha(texto, 160).replace(/[?!"“”'’,;]+/g, ' ');
  const t = semAcento(original);
  const registro = Object.keys(REGISTROS).find((r) => REGISTROS[r].diz.test(t)) || '';
  // um nome de pacote com cara de um (com barra, dois-pontos ou @) vale como está escrito
  const inteiro = original.split(/\s+/).find((p) => /^@[\w.-]+\/[\w.-]+$|^[\w.-]+\/[\w.~/-]+$|^[a-z][\w-]*(?:\.[\w-]+)+:[\w.-]+$/i.test(p));
  if (inteiro) return { registro: registro || (inteiro[0] === '@' ? 'npm' : inteiro.includes(':') ? 'maven' : /^[\w-]+\.[\w.-]+\//.test(inteiro) ? 'go' : 'packagist'), alvo: inteiro.replace(/[.]+$/, ''), linhaDela: '' };
  let resto = t.replace(PALAVRAS_DE_VERSAO, ' ').replace(/\s+/g, ' ').trim();
  // só havia palavras comuns: a própria palavra era o nome ("flutter", "gradle")
  if (!resto) resto = (/\b(npm|pip|cargo|composer|nuget|maven|gradle|dart|flutter|elixir|golang)\b/.exec(t) || [''])[0];
  if (registro) resto = resto.replace(LINGUAGEM, '').replace(LINGUAGEM, '');
  const numeroDela = /^(.+?)[ -]v?(\d+(?:\.\d+){0,3})(?:\.x)?$/.exec(resto);
  return { registro, alvo: (numeroDela ? numeroDela[1] : resto).slice(0, 80).trim(), linhaDela: numeroDela ? numeroDela[2] : '' };
}

// ---------------------------------------------------------------------------
// endoflife.date
// ---------------------------------------------------------------------------
const chaveDe = (t) => semAcento(t).replace(/^(?:apache|google|microsoft|oracle|red hat) /, '').replace(/[^a-z0-9+#]+/g, '').replace(/js$/, '');
let produtos = null; // a lista dos produtos, por algumas horas ({ em, lista })
async function listaDeProdutos(buscar, agora) {
  if (!produtos || agora - produtos.em > 6 * 3600 * 1000 || agora < produtos.em) {
    const j = await json(buscar, `${FIM_DE_VIDA}/api/v1/products/`);
    produtos = { em: agora, lista: lista(objeto(j) ? j.result : null).filter((p) => /^[a-z0-9][a-z0-9.+-]{0,60}$/.test(comoTexto(p.name))) };
  }
  return produtos.lista;
}
async function noFimDeVida(buscar, { alvo, linhaDela }, agora) {
  const procurada = chaveDe(alvo);
  if (!procurada) return null;
  const nomes = (p) => [p.name, p.label, ...(Array.isArray(p.aliases) ? p.aliases : [])].map(chaveDe);
  const todos = await listaDeProdutos(buscar, agora);
  // ("kernel linux" é o "Linux Kernel" de lá: as mesmas palavras, em outra ordem)
  const trocadas = (t) => chaveDe(semAcento(t).split(/[\s-]+/).sort().join(' '));
  const p = todos.find((x) => semAcento(x.name) === semAcento(alvo)) || todos.find((x) => nomes(x).includes(procurada)) || todos.find((x) => /[\s-]/.test(alvo) && trocadas(x.label) === trocadas(alvo));
  if (!p) return null;
  const j = await json(buscar, `${FIM_DE_VIDA}/api/v1/products/${p.name}/`);
  const r = objeto(j) && objeto(j.result) ? j.result : {};
  const linhas = lista(r.releases).map((x) => {
    const u = objeto(x.latest) ? x.latest : {};
    return {
      nome: linha(x.name, 40), rotulo: linha(x.label || x.name, 60), versao: linha(u.name, 40), saiu: daIso(u.date), nasceu: daIso(x.releaseDate), lts: x.isLts === true, fim: daIso(x.eolFrom),
      // o suporte de todos (isEol) é uma coisa; o pago ou estendido, que continua depois dele, é outra (isMaintained junta os dois)
      viva: typeof x.isEol === 'boolean' ? !x.isEol : x.isMaintained === true, soPago: x.isEol === true && x.isMaintained === true, fimPago: daIso(x.eoesFrom),
    };
  }).filter((x) => x.nome);
  if (!linhas.length) return null;
  const escrever = (x) => `${x.rotulo}${x.lts && !/lts/i.test(x.rotulo) ? ' (LTS)' : ''}: ${x.versao ? `${x.versao}${x.saiu ? `, de ${x.saiu}` : ''}` : x.nasceu ? `lançada em ${x.nasceu}` : 'sem número'}${x.fim ? `; ${x.viva ? 'suporte até' : 'sem suporte desde'} ${x.fim}` : ''}${x.soPago ? ` (daí em diante, só o suporte pago ou estendido${x.fimPago ? `, até ${x.fimPago}` : ''})` : ''}`;
  // "python 3.10.4" é da linha 3.10; "ubuntu 24" é a 24.04
  const pedida = linhaDela ? linhas.find((x) => x.nome === linhaDela) || linhas.find((x) => linhaDela.startsWith(`${x.nome}.`)) || linhas.find((x) => /^[.-]/.test(x.nome.slice(linhaDela.length)) && x.nome.startsWith(linhaDela)) : null;
  const vivas = linhas.filter((x) => x.viva);
  const pagas = linhas.filter((x) => x.soPago);
  const nova = linhas[0];
  const lts = nova.lts ? null : vivas.find((x) => x.lts); // a de suporte longo, quando a mais nova não é uma
  const nome = linha(r.label, 80) || p.name;
  return {
    titulo: `Versões: ${nome}`, uri: `${FIM_DE_VIDA}/${p.name}`, site: 'endoflife.date', ...(nova.saiu ? { quando: nova.saiu } : {}),
    trecho: [
      `A mais nova: ${nova.versao || nova.rotulo}${nova.saiu || nova.nasceu ? ` (${nova.saiu || nova.nasceu})` : ''}.`,
      ...(lts && lts.versao ? [`A de suporte longo (LTS) mais nova: ${lts.versao}${lts.saiu ? ` (${lts.saiu})` : ''}.`] : []),
      ...(pedida ? [`A que você perguntou: ${escrever(pedida)}.`] : linhaDela ? [`A linha ${linhaDela} não está na lista deles.`] : []),
      ...(vivas.length ? ['Com suporte hoje:', ...vivas.slice(0, 7).map((x) => `- ${escrever(x)}`)] : []),
      ...(pagas.length ? [`Sem o suporte normal, só com o pago ou estendido: ${pagas.slice(0, 6).map((x) => x.rotulo).join(', ')}.`] : []),
    ].join('\n'),
  };
}

async function noRegistro(buscar, registro, alvo) {
  const r = REGISTROS[registro];
  if (!r || alvo.length > 120 || !r.aceita.test(alvo) || alvo.includes('..')) return null;
  const pedir = async (caminhoDela, { cru = false } = {}) => {
    const t = await buscar(`${r.origem}${caminhoDela}`, { maximo: 4 * 1024 * 1024 });
    if (cru) return comoTexto(t);
    let j;
    try { j = JSON.parse(t); } catch { throw new Error('respondeu algo que não entendi'); }
    return objeto(j) ? j : {};
  };
  let v;
  try { v = await r.ler(pedir, alvo); } catch (e) { if (/HTTP 40[04]/.test(String(e && e.message))) return null; throw e; } // não existe lá
  if (!v || !LINK.test(v.pagina)) return null;
  return {
    titulo: `${alvo} no ${r.nome}`, uri: v.pagina, site: r.nome, ...(v.quando ? { quando: v.quando } : {}),
    trecho: [`Versão mais nova: ${v.versao}${v.quando ? ` (${v.quando})` : ''}.`, `Para usar: ${v.instalar}`, v.exige ? `Precisa de ${v.exige}.` : '', v.licenca ? `Licença: ${v.licenca}.` : '', v.aviso ? `AVISO do autor: ${v.aviso}` : ''].filter(Boolean).join('\n'),
  };
}

/** @returns {Promise<{ itens: object[], falhas: string[] }>} */
async function nasVersoes(buscar, { consulta, ingles = '' }, agora) {
  const falhas = [];
  const tentar = async (nome, fn) => { try { return await fn(); } catch (e) { falhas.push(`${nome}: ${linha(e && e.message, 120) || 'não respondeu'}`); return null; } };
  let pedido = lerAlvo(consulta);
  if (!pedido.alvo && ingles) pedido = lerAlvo(ingles);
  if (!pedido.alvo) return { itens: [], falhas };
  const compacto = pedido.alvo.replace(/\s+/g, '-');
  if (pedido.registro) {
    const x = await tentar(REGISTROS[pedido.registro].nome, () => noRegistro(buscar, pedido.registro, compacto));
    if (x) return { itens: [x], falhas };
  }
  const produto = await tentar('endoflife.date', () => noFimDeVida(buscar, pedido, agora));
  if (produto) return { itens: [produto], falhas };
  // com o endoflife.date fora do ar, um pacote de mesmo nome (há um "ubuntu" no npm) passaria pelo programa
  if (pedido.registro || falhas.length) return { itens: [], falhas };
  // não é um programa conhecido nem disseram de que linguagem: o npm e o PyPI, cada um com o seu
  const dois = await Promise.all(['npm', 'pypi'].map((r) => tentar(REGISTROS[r].nome, () => noRegistro(buscar, r, compacto))));
  return { itens: dois.filter(Boolean), falhas };
}

module.exports = { FIM_DE_VIDA, REGISTROS, ePronta, compararVersoes, maisNova, lerAlvo, nasVersoes, _esquecer: () => { produtos = null; } };
