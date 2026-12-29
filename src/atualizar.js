// src/atualizar.js (v0.54.0) — "gemini-code atualizar": traz a versão nova para a pasta onde o gemini-code está
// instalado, quando ela é um clone do git (o jeito do Termux). Um comando só, no lugar de colar um bloco de linhas no
// terminal: um bloco colado enquanto o "pkg install" roda é engolido pelo apt, e a atualização nem acontece.
//
// Só avança (fast-forward): arquivos do gemini-code mexidos à mão nunca são descartados sem a pessoa confirmar
// (--forcar). O git roda sem hooks, sem fsmonitor e sem pedir senha, como nas outras chamadas (src/snapshots.js).
'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const RAIZ = path.join(__dirname, '..');
// nome de ramo simples: nunca começa com "-" (viraria uma opção do git) nem tem "..", espaço ou caractere de refspec
const RAMO_OK = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/;
const MAX_NOVIDADES = 8;

function git(args, { cwd, timeoutMs = 180000, execFileFn = execFile } = {}) {
  return new Promise((resolve) => {
    execFileFn('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args], {
      cwd, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', LANG: 'C' }, // mensagens em inglês: são lidas abaixo
    }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        saida: String(stdout || '').trim(),
        erro: String(stderr || (err && err.message) || '').trim(),
        semGit: Boolean(err && err.code === 'ENOENT'),
      });
    });
  });
}

function lerPacote(raiz) {
  try { return JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')); } catch { return {}; }
}

/** Os títulos do CHANGELOG mais novos que `versaoAntiga` (de cima para baixo), no máximo MAX_NOVIDADES. */
function novidades(raiz, versaoAntiga) {
  let texto;
  try { texto = fs.readFileSync(path.join(raiz, 'CHANGELOG.md'), 'utf8').replace(/\r\n/g, '\n'); } catch { return []; } // no Windows, o git grava CRLF
  const lista = [];
  for (const linha of texto.split('\n')) {
    const m = /^## (\d+\.\d+\.\d+)\s+[—-]\s+(.+)$/.exec(linha);
    if (!m) continue;
    if (m[1] === versaoAntiga) break;
    lista.push({ versao: m[1], titulo: m[2].trim().slice(0, 200) });
    if (lista.length >= MAX_NOVIDADES) break;
  }
  return lista;
}

const ramoValido = (r) => typeof r === 'string' && RAMO_OK.test(r) && !r.includes('..') && !r.endsWith('/') && !r.endsWith('.lock');

/** A primeira linha útil do erro do git, para mostrar junto da explicação. */
const resumo = (erro) => String(erro || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(-1)[0] || '';

/**
 * Atualiza a pasta de instalação.
 * @param {object} [o]
 * @param {string} [o.raiz] a pasta do gemini-code (padrão: a deste arquivo)
 * @param {string|null} [o.ramo] trocar para este ramo (padrão: o atual)
 * @param {boolean} [o.forcar] descartar o que estiver diferente do GitHub — só depois de `confirmar` responder true
 * @param {(pergunta: string) => Promise<boolean>} [o.confirmar]
 * @param {(raiz: string) => Promise<string>} [o.conferir] a versão nova abre? ('' é sim)
 * @param {(raiz: string) => Promise<boolean>} [o.instalar] instala as dependências quando elas mudam (padrão: só avisa)
 * @returns {Promise<{ok: true, mudou: boolean, antes: string, depois: string, ramo: string, novidades: object[], avisos: string[]} | {ok: false, motivo: string, texto: string}>}
 */
async function atualizar({ raiz = RAIZ, ramo = null, forcar = false, confirmar = async () => false, execFileFn, conferir = abreDeVerdade, versaoDoNode = process.versions.node, instalar = null } = {}) {
  const g = (args, o) => git(args, { cwd: raiz, execFileFn, ...o });
  const falha = (motivo, texto) => ({ ok: false, motivo, texto });
  const pacoteAntes = lerPacote(raiz);
  const antes = pacoteAntes.version || '?';
  if (!fs.existsSync(path.join(raiz, '.git'))) {
    return falha('sem-git', `Esta instalação (${raiz}) não veio do git, então não dá para atualizar por aqui. Baixe de novo: git clone https://github.com/nejo27275-maker/Gemini-Code.git`);
  }
  const cabeca = await g(['rev-parse', 'HEAD']);
  if (cabeca.semGit) return falha('sem-programa', 'Falta o git para atualizar. No Termux: pkg install git');
  if (!cabeca.ok) return falha('sem-git', `Não consegui ler a pasta do gemini-code com o git (${resumo(cabeca.erro)}).`);
  const atual = (await g(['rev-parse', '--abbrev-ref', 'HEAD'])).saida; // "HEAD" quando não está em nenhum ramo
  if (ramo !== null && !ramoValido(ramo)) return falha('ramo-invalido', 'Esse nome de ramo não vale. Exemplo: gemini-code atualizar --ramo main');
  const alvo = ramo || (atual && atual !== 'HEAD' ? atual : null);
  if (!alvo) return falha('sem-ramo', 'A pasta do gemini-code não está em nenhum ramo. Diga qual usar: gemini-code atualizar --ramo main');
  if (!ramoValido(alvo)) return falha('ramo-invalido', `O ramo atual ("${alvo}") tem um nome que eu não uso num comando. Atualize à mão: git -C ${raiz} pull --ff-only`);
  const remotos = (await g(['remote'])).saida.split('\n').map((l) => l.trim()).filter(Boolean);
  const origem = remotos.includes('origin') ? 'origin' : remotos[0];
  if (!origem || !ramoValido(origem)) return falha('sem-remoto', 'A pasta do gemini-code não sabe de onde baixar (sem "origin"). Baixe de novo: git clone https://github.com/nejo27275-maker/Gemini-Code.git');

  // busca só o ramo pedido, direto para origin/<ramo>: funciona num clone raso de um ramo só (git clone --depth 1 -b)
  const rastreio = `refs/remotes/${origem}/${alvo}`;
  const busca = await g(['fetch', '--quiet', origem, `+refs/heads/${alvo}:${rastreio}`]);
  if (!busca.ok) {
    if (/couldn't find remote ref|no such ref/i.test(busca.erro)) {
      return falha('ramo-sumiu', `O ramo "${alvo}" não existe mais no GitHub (deve ter entrado na versão principal). Passe para a principal: gemini-code atualizar --ramo main`);
    }
    if (/Could not resolve host|unable to access|Failed to connect|timed out|Connection (refused|reset)|Network is unreachable|early EOF|RPC failed/i.test(busca.erro)) {
      return falha('sem-rede', `Não consegui falar com o GitHub (${resumo(busca.erro)}). Confira a internet e tente de novo.`);
    }
    return falha('busca', `O git não conseguiu baixar a versão nova (${resumo(busca.erro)}).`);
  }
  const novo = await g(['rev-parse', rastreio]);
  if (!novo.ok) return falha('busca', `O git baixou, mas não achei a versão nova (${resumo(novo.erro)}).`);

  // v0.110.0: a versão nova pede um Node mais novo que o daqui? Diz antes, e nada muda
  const pede = nodePedido((await g(['show', `${rastreio}:package.json`])).saida);
  if (pede && Number(String(versaoDoNode).split('.')[0]) < pede) {
    return falha('node-antigo', `A versão nova do gemini-code precisa do Node ${pede}, e o daqui é o ${versaoDoNode}. Nada foi alterado. ${process.env.PREFIX && process.env.TERMUX_VERSION ? 'Atualize com: pkg upgrade -y' : 'Atualize o Node (https://nodejs.org)'}, e rode de novo: gemini-code atualizar`);
  }

  const trocando = alvo !== atual;
  if (trocando) {
    // -B: cria ou move o ramo local; o git recusa sozinho se um arquivo mexido à mão fosse sobrescrito
    const troca = await g(['checkout', '--quiet', '-B', alvo, rastreio]);
    if (!troca.ok) {
      if (/would be overwritten|Please commit your changes or stash/i.test(troca.erro)) return falha('mudancas-locais', mudancasLocais(raiz));
      return falha('troca', `Não consegui passar para o ramo "${alvo}" (${resumo(troca.erro)}).`);
    }
    // daqui em diante, um "git pull" à mão também olha para este ramo (se não der, o atualizar segue funcionando)
    await g(['remote', 'set-branches', origem, alvo]);
    await g(['branch', '--quiet', `--set-upstream-to=${origem}/${alvo}`, alvo]);
  } else if (novo.saida !== cabeca.saida) {
    const avanco = await g(['merge', '--quiet', '--ff-only', rastreio]);
    if (avanco.ok) { /* avançou, ou a pasta já estava À FRENTE do GitHub (nada a fazer): a conferência abaixo diz qual */ } else if (/would be overwritten|Please commit your changes or stash/i.test(avanco.erro)) return falha('mudancas-locais', mudancasLocais(raiz));
    else if (/Not possible to fast-forward|unrelated histories|diverg/i.test(avanco.erro)) {
      if (!forcar) {
        return falha('divergiu', `A sua pasta e o GitHub seguiram caminhos diferentes (o ramo foi refeito, ou há mudanças suas gravadas aqui). Para ficar igual ao GitHub, descartando o que for só daqui: gemini-code atualizar --forcar`);
      }
      const sim = await confirmar(`Isto deixa ${raiz} igual ao GitHub e descarta mudanças feitas à mão nos arquivos do gemini-code (o seu config e os seus projetos ficam em outras pastas: não mudam). Continuar? (s/N) `);
      if (!sim) return falha('cancelado', 'Nada foi alterado.');
      const volta = await g(['reset', '--quiet', '--hard', rastreio]);
      if (!volta.ok) return falha('forcar', `Não consegui deixar a pasta igual ao GitHub (${resumo(volta.erro)}).`);
    } else return falha('avanco', `O git não conseguiu aplicar a versão nova (${resumo(avanco.erro)}).`);
  }
  // mudou de verdade? (uma pasta à frente do GitHub passa pelo "merge" sem mudar nada)
  const fim = await g(['rev-parse', 'HEAD']);
  const mudou = fim.ok && fim.saida !== cabeca.saida;

  // v0.110.0: a versão nova abre neste aparelho? Se não abrir, volta para a que funcionava (--keep não apaga o que foi mexido
  // à mão), e a pessoa fica com o gemini-code de antes em vez de um comando quebrado
  if (mudou) {
    const defeito = await conferir(raiz);
    if (defeito) {
      const volta = trocando && atual !== 'HEAD' ? await g(['checkout', '--quiet', '-B', atual, cabeca.saida]) : await g(['reset', '--quiet', '--keep', cabeca.saida]);
      const texto = `A versão nova baixou, mas não abriu neste aparelho (${defeito})`;
      return volta.ok ? falha('nao-abriu', `${texto}. Voltei para a v${antes}, que continua funcionando. Tente de novo mais tarde.`)
        : falha('nao-abriu', `${texto}, e não consegui voltar sozinho. Rode: git -C ${raiz} reset --keep ${cabeca.saida.slice(0, 12)}`);
    }
  }

  // só leitura de arquivos daqui em diante: o processo ainda está com o código antigo na memória
  const pacoteDepois = lerPacote(raiz);
  const depois = pacoteDepois.version || '?';
  const avisos = [];
  const deps = (p) => JSON.stringify(p.dependencies || {});
  if (deps(pacoteAntes) !== deps(pacoteDepois) && !(instalar && await instalar(raiz))) avisos.push(`As dependências mudaram. Rode: cd ${raiz} && npm install --omit=dev`);
  return { ok: true, mudou, antes, depois, ramo: alvo, novidades: mudou && antes !== depois ? novidades(raiz, antes) : [], avisos };
}

/** O Node mínimo que um package.json (texto) pede: ">=22" -> 22; sem isso, 0. */
function nodePedido(texto) {
  try { const m = /^>=\s*(\d{1,3})/.exec(String(JSON.parse(texto).engines.node)); return m ? Number(m[1]) : 0; } catch { return 0; }
}

/** O programa desta pasta responde ao --version? @returns {Promise<string>} '' (abre) ou o que houve, numa linha */
function abreDeVerdade(raiz) {
  const programa = path.join(raiz, 'bin', 'gemini-code.js');
  if (!fs.existsSync(programa)) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(process.execPath, [programa, '--version'], { cwd: raiz, timeout: 60000, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) { resolve(''); return; }
      const linha = String(stderr || '').split('\n').map((l) => l.trim()).find((l) => /Error|Erro/.test(l)) || (err.killed ? 'demorou demais' : err.message);
      resolve(linha.replace(/\s+/g, ' ').slice(0, 160));
    });
  });
}

/** O npm install da pasta (as dependências mudaram). @returns {Promise<boolean>} deu certo? */
function instalarDependencias(raiz) {
  const vizinho = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'); // no Windows
  const doUnix = path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const npm = [vizinho, doUnix].find((p) => fs.existsSync(p));
  if (!npm) return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile(process.execPath, [npm, 'install', '--omit=dev', '--no-audit', '--no-fund', '--no-update-notifier'], { cwd: raiz, timeout: 180000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err) => resolve(!err));
  });
}

function mudancasLocais(raiz) {
  return `Há arquivos do gemini-code alterados à mão em ${raiz}, e a versão nova mexe neles. Nada foi alterado. Para descartar essas mudanças e ficar igual ao GitHub: gemini-code atualizar --forcar`;
}

/**
 * As linhas para o terminal (texto puro; quem chama pinta). `doIcone`: null, nada ligado por um ícone do computador; '',
 * havia, e já foi desligado; um texto, por que ele não pôde ser desligado.
 */
function linhasDoResultado(r, { doIcone = null, servico = false } = {}) {
  if (!r.ok) return [{ nivel: 'erro', texto: r.texto }];
  const linhas = [];
  if (!r.mudou) linhas.push({ nivel: 'ok', texto: `Você já está na versão mais nova (v${r.depois}, ramo ${r.ramo}).` });
  else {
    linhas.push({ nivel: 'ok', texto: r.antes === r.depois ? `Atualizado (v${r.depois}, ramo ${r.ramo}).` : `Atualizado: v${r.antes} → v${r.depois} (ramo ${r.ramo}).` });
    if (r.novidades.length) {
      linhas.push({ nivel: 'texto', texto: 'O que mudou:' });
      for (const n of r.novidades) linhas.push({ nivel: 'texto', texto: `  ${n.versao} — ${n.titulo}` });
    }
    linhas.push({ nivel: 'dim', texto: doIcone === null ? 'Se o site estiver aberto, feche (Ctrl+C) e abra de novo: gemini-code site --abrir'
      : doIcone ? `O Gemini Code aberto pelo ícone continua na versão antiga (${doIcone}). Depois, desligue e abra de novo: gemini-code app desligar`
        : 'O Gemini Code estava aberto pelo ícone, e eu desliguei: abra de novo por ele, já na versão nova.' });
    if (servico) linhas.push({ nivel: 'dim', texto: 'Os lembretes e as automações ainda rodam na versão antiga. Para trocar: gemini-code routines reiniciar' });
  }
  for (const a of r.avisos) linhas.push({ nivel: 'aviso', texto: a });
  return linhas;
}

module.exports = { atualizar, instalarDependencias, abreDeVerdade, nodePedido, novidades, linhasDoResultado, ramoValido, RAIZ };
