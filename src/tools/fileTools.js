// src/tools/fileTools.js
'use strict';

const fs = require('fs');
const path = require('path');
const { backupBeforeWrite } = require('./backup');
const rewind = require('../rewind');
const leituras = require('./leituras');
const { isProtected, isSecret, foraDoProjetoParaConvidado, arquivoQueRodaNoGit, confirmarForaDaArea, MSG_SEGREDO, MSG_GIT } = require('./protectedPaths');

// Achado num teste (set/2026): o agente reescreveu sozinho o config.json
// (model/fastModel/imageModel) sem o usuário pedir nem confirmar, voltando
// pra modelos sem cota grátis / já descontinuados que já tinham sido
// corrigidos antes. write_file não tinha nenhuma trava — qualquer arquivo
// valia, incluindo a própria config do gemini-code. Agora esses arquivos
// são protegidos: nem o modelo consegue escrever neles direto, só via
// "gemini-code config set-*" (uma ação explícita do usuário).
//
// v0.40.0: a lista (src/config.js) passou a incluir hooks.json — gravá-lo dava
// ao modelo comandos rodando via `sh -c` a cada ferramenta, sem confirmação —
// e os tokens. A comparação era por path.resolve, então um symlink de dentro
// de um repositório clonado (ex.: docs/settings.json -> ~/.gemini-code/config.json)
// passava direto; agora compara o caminho REAL (symlinks resolvidos, inclusive
// quebrados, e pastas que são symlink) e o inode (hard link) — src/tools/protectedPaths.js.
// v0.41.0: read_file também recusa os segredos (SECRET_PATHS).

// Achado num teste (set/2026, itens 1 e 2 da revisão): read_file não tinha
// limite de tamanho nem tratamento de erro — um arquivo binário grande (ex.:
// uma imagem ou um .zip) enchia o histórico de lixo e podia estourar a cota
// de contexto do modelo numa tacada só; e um caminho inexistente ou uma
// pasta passada por engano derrubavam a chamada com uma exceção crua
// ("ENOENT..."), sem contexto nenhum pro modelo entender o que fazer a
// seguir. Agora: checa existência e tipo antes de ler, detecta binário
// olhando os primeiros bytes, e trunca com aviso explícito em vez de
// silencioso.
// v0.112.0: o limite de verdade era o do agente (cortarResultado, 20 mil letras): o corte vinha no meio de uma linha, sem
// dizer qual nem como ler o resto, e o arquivo contava como lido inteiro (o write_file podia gravar por cima do que o
// agente nem viu). Agora a leitura cabe no limite, para no fim de uma linha, diz o que faltou e manda o mapa do resto
// (src/tools/mapaDoCodigo.js), e só as linhas mostradas contam como vistas.
const { LIMITE_RESULTADO } = require('../outputCompact');
const MAX_TRECHO = LIMITE_RESULTADO - 600; // com folga para o rodapé
const MAX_MAPA = 2600;
// v0.3.8: readFileSync carregava arquivos gigantes (logs de GB) inteiros na memória só para truncar depois.
const MAX_READ_BYTES = 50 * 1024 * 1024;
const MAX_LIST_ENTRIES = 500;

// v0.3.6: a mensagem de truncamento já mandava "leia em partes", mas não
// existia nenhum jeito de ler em partes — o modelo ficava sem saída em
// arquivos grandes. Intervalo 1-based e inclusivo, linhas numeradas para o
// modelo conseguir apontar exatamente onde editar.
/** As linhas que cabem em `limite` letras, a partir de `ini` (1 = a primeira). Uma linha gigante vai só com o começo. */
function caber(linhas, ini, ate, limite, escrever) {
  const saida = []; let tamanho = 0; let n = ini;
  for (; n <= ate; n++) {
    const l = escrever(linhas[n - 1], n);
    if (tamanho + l.length + 1 > limite) break;
    saida.push(l); tamanho += l.length + 1;
  }
  if (n === ini) { // nem a primeira cabe (um arquivo minificado, um JSON numa linha só)
    const l = escrever(linhas[n - 1], n);
    return { texto: `${l.slice(0, limite)}\n[... a linha ${n} tem ${linhas[n - 1].length} caracteres; mostrei só o começo dela]`, ultima: n, cortada: true };
  }
  return { texto: saida.join('\n'), ultima: n - 1, cortada: false };
}

/** @returns {{ texto: string, de?: number, ate?: number, total?: number }} (sem `de`, é um erro para mostrar) */
function lerIntervalo(text, args) {
  const linhas = text.split('\n');
  const total = linhas.length;
  const ini = args.start_line == null ? 1 : Math.floor(Number(args.start_line));
  const fim = args.end_line == null ? total : Math.floor(Number(args.end_line));
  if (Number.isFinite(ini) && ini > total) return { texto: `Erro: start_line (${ini}) passa do fim do arquivo, que tem ${total} linhas.` };
  if (!Number.isFinite(ini) || !Number.isFinite(fim) || ini < 1 || fim < ini) {
    // v0.92.0: só o que veio (um end_line ausente aparecia como "end_line=undefined"), curto
    const mostrar = (v) => String(v).slice(0, 40);
    const veio = [args.start_line != null ? `start_line=${mostrar(args.start_line)}` : '', args.end_line != null ? `end_line=${mostrar(args.end_line)}` : ''].filter(Boolean).join(', ');
    return { texto: `Erro: intervalo inválido (${veio}). Use inteiros com 1 <= start_line <= end_line.` };
  }
  const ate = Math.min(fim, total);
  const largura = String(ate).length;
  const { texto, ultima, cortada } = caber(linhas, ini, ate, MAX_TRECHO, (l, n) => `${String(n).padStart(largura)}\t${l}`);
  const resto = ultima < ate ? `; não coube até a ${ate}: continue com start_line=${ultima + 1}` : '';
  return { texto: `${texto}\n[linhas ${ini}-${ultima} de ${total}${resto}]`, de: ini, ate: cortada ? ini - 1 : ultima, total };
}

/** Um arquivo que não cabe numa leitura: o começo, onde parou, como ler o resto e o que há nele. `blocos`: as partes de um documento. */
function lerOComeco(text, caminho, blocos = null) {
  const linhas = text.split('\n');
  const total = linhas.length;
  const mapaDe = (deLinha) => (blocos ? require('../documentos/trechos').mapa(blocos.filter((b) => b.linha >= deLinha), MAX_MAPA, { comLinhas: true })
    : require('./mapaDoCodigo').mapa(text, caminho, { deLinha, maxChars: MAX_MAPA }));
  const ate = (limite) => caber(linhas, 1, total, limite, (l) => l);
  let { texto, ultima, cortada } = ate(MAX_TRECHO);
  let oMapa = ultima < total ? mapaDe(ultima + 1) : '';
  if (oMapa) { // o mapa entra no lugar do fim do trecho; sem mapa (um log, um texto), o trecho usa o espaço todo
    ({ texto, ultima, cortada } = ate(MAX_TRECHO - MAX_MAPA));
    oMapa = mapaDe(ultima + 1);
  }
  if (cortada && total === 1) {
    return { texto: `${texto}\n\n[arquivo grande, de uma linha só. Para achar algo nela, use search_files; para ver outra parte, run_shell (por exemplo: cut -c${MAX_TRECHO + 1}-${2 * MAX_TRECHO} ARQUIVO).]`, de: 1, ate: 0, total };
  }
  return {
    texto: `${texto}\n\n[arquivo grande: mostrei ${ultima === 1 ? 'a linha 1' : `as linhas 1-${ultima}`} de ${total}. Para ver o resto, leia só o trecho que ` +
      `interessa com start_line e end_line${ultima < total ? ` (a próxima é a ${ultima + 1})` : ''}, ou ache a linha com search_files.` +
      `${oMapa ? ` O que há no resto, com o número da linha:\n${oMapa}` : ''}]`,
    de: 1, ate: cortada ? 0 : ultima, total,
  };
}

/**
 * v0.116.0: um documento (PDF, Word, Excel, PowerPoint, LibreOffice, EPUB, RTF), que antes era só "um arquivo binário": o texto dele, com as
 * páginas, os slides e as planilhas marcados. As linhas são as do texto tirado do documento.
 */
async function lerDocumento(p, args, buf, stat) {
  const D = require('../documentosNoDisco');
  const nome = path.basename(p);
  let x;
  try { x = await D.ler(fs.realpathSync(p), { bytes: buf, st: stat, nome }); } catch (e) { return `Erro: ${D.motivo(nome, e)}`; }
  const { r } = x;
  if (D.semNada(r)) return D.avisoSemTexto(nome, r);
  const intervalo = args.start_line != null || args.end_line != null;
  const texto = !intervalo && r.texto.length <= MAX_TRECHO ? r.texto : intervalo ? lerIntervalo(r.texto, args).texto : lerOComeco(r.texto, p, D.partesDe(x)).texto;
  return require('../site/publico/documento-nucleo').doDisco({ nome, tipo: r.tipo, total: r.total }, `${texto}${D.oQueFalta(r)}`);
}

const declarations = [
  {
    name: 'read_file',
    description:
      'Lê um arquivo de texto do disco, ou o texto de um documento (PDF, Word, Excel, PowerPoint, LibreOffice, EPUB, RTF). Se for grande, vem o começo e o mapa do resto ' +
      '(funções, classes, títulos ou páginas, com o número da linha): leia só o trecho que interessa com start_line/end_line ' +
      '(1-based, inclusivo; as linhas voltam numeradas).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Caminho do arquivo' },
        start_line: { type: 'integer', description: 'Primeira linha a ler (1 = início do arquivo)' },
        end_line: { type: 'integer', description: 'Última linha a ler (inclusiva)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description:
      'Cria um arquivo de texto, ou sobrescreve um inteiro. Para sobrescrever um arquivo que já existe, leia-o antes ' +
      'com read_file (senão a gravação é recusada); para mudar só um trecho, prefira edit_file. Mantém o fim de ' +
      'linha (CRLF) e o BOM do arquivo; o resultado mostra o que mudou e avisa se a sintaxe quebrou.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit_file',
    description:
      'Substitui um trecho exato (old_text) por new_text num arquivo existente, sem reescrever ' +
      'o arquivo inteiro. old_text precisa ocorrer exatamente uma vez no arquivo — inclua contexto ' +
      'suficiente (linhas ao redor) para garantir isso — ou use replace_all: true para trocar todas. ' +
      'O resultado mostra o trecho alterado com números de linha e avisa se a edição quebrou a sintaxe.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        old_text: { type: 'string', description: 'Trecho exato a ser substituído (deve ser único no arquivo)' },
        new_text: { type: 'string', description: 'Texto que entra no lugar' },
        replace_all: { type: 'boolean', description: 'Se true, troca todas as ocorrências (ex.: renomear). Padrão: false.' },
      },
      required: ['path', 'old_text', 'new_text'],
    },
  },
  {
    name: 'list_dir',
    description: 'Lista arquivos e pastas de um diretório.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Diretório (padrão: .)' } },
    },
  },
];

// v0.45.1: falha do sistema ao gravar (pasta sem permissão, disco cheio, nome comprido demais, destino que é uma
// pasta) virava um erro cru do Node; agora diz o motivo em português e o que fazer.
const MOTIVOS_GRAVACAO = {
  EACCES: 'sem permissão para gravar ali', EPERM: 'sem permissão para gravar ali', EROFS: 'o disco ali é só leitura',
  ENOSPC: 'o disco está cheio', ENAMETOOLONG: 'o nome do arquivo (ou do caminho) é comprido demais',
  EISDIR: 'o destino é uma pasta, não um arquivo', ENOTDIR: 'uma parte do caminho é um arquivo, não uma pasta',
  EEXIST: 'já existe um arquivo com esse nome no lugar de uma pasta do caminho',
};
function erroDeGravacao(alvo, err) {
  // o Windows responde "não existe" (ENOENT) a um nome comprido demais
  const codigo = process.platform === 'win32' && String(alvo).split(/[\\/]/).some((n) => n.length > 255) ? 'ENAMETOOLONG' : err && err.code;
  const motivo = MOTIVOS_GRAVACAO[codigo] || (err && err.message) || String(err);
  return `Erro: não deu para gravar ${alvo}: ${motivo}${codigo ? ` (${codigo})` : ''}. Nada foi alterado nesse arquivo.`;
}

async function execute(name, args) {
  switch (name) {
    case 'read_file': {
      // v0.3.8: path ausente fazia path.resolve lançar um TypeError cru.
      if (typeof args.path !== 'string' || !args.path) return 'Erro: read_file precisa de "path".';
      if (isSecret(args.path)) return MSG_SEGREDO;
      const foraR = foraDoProjetoParaConvidado(args.path);
      if (foraR) return foraR;
      const p = path.resolve(args.path);
      if (!fs.existsSync(p)) return `Erro: arquivo não existe: ${args.path}`;
      const stat = fs.statSync(p);
      // v0.112.0: pediu para ler uma pasta: o que há nela vem junto (antes era um passo perdido, só com o erro)
      if (stat.isDirectory()) return `"${args.path}" é uma pasta, não um arquivo. O que há nela:\n${await execute('list_dir', { path: args.path })}`;
      if (stat.size > MAX_READ_BYTES) {
        return `Erro: "${args.path}" tem ${stat.size} bytes (limite de leitura: ${MAX_READ_BYTES}). Use search_files ou run_shell (ex.: sed -n '1,200p' arquivo) para ver só um trecho.`;
      }
      const buf = fs.readFileSync(p);
      if (require('../documentosNoDisco').tipoDe(buf, p)) return lerDocumento(p, args, buf, stat);
      // Heurística simples de binário: byte nulo nos primeiros 8000 bytes.
      if (buf.subarray(0, 8000).includes(0)) {
        leituras.registrar(p, buf); // o agente viu o que há ali (um binário): sobrescrever vira decisão consciente
        return `Erro: "${args.path}" parece ser um arquivo binário (${stat.size} bytes) — não lido como texto.`;
      }
      const text = buf.toString('utf8');
      // v0.50.0: o write_file só sobrescreve o que o agente já leu (src/tools/leituras.js)
      if (args.start_line == null && args.end_line == null && text.length <= LIMITE_RESULTADO) {
        leituras.registrar(p, buf);
        return text;
      }
      const r = args.start_line != null || args.end_line != null ? lerIntervalo(text, args) : lerOComeco(text, args.path);
      if (r.de) leituras.registrar(p, buf, { de: r.de, ate: r.ate, total: r.total });
      return r.texto;
    }
    case 'write_file': {
      if (typeof args.path !== 'string' || !args.path) return 'Erro: write_file precisa de "path".';
      const foraW = foraDoProjetoParaConvidado(args.path);
      if (foraW) return foraW;
      // Antes, um `content` ausente gravava a string "undefined" no arquivo.
      if (typeof args.content !== 'string') return 'Erro: write_file precisa de "content" (texto). Nada foi gravado.';
      const ruim = require('../caminhos').nomeRuimNoWindows(args.path);
      if (ruim) return `Erro: ${ruim}. Nada foi gravado.`;
      // v0.84.0: o .git antes (agora também protegido), para a mensagem dizer o motivo certo.
      if (arquivoQueRodaNoGit(args.path)) return MSG_GIT;
      if (isProtected(args.path)) {
        return (
          'Bloqueado: este arquivo (ou o destino deste link) é configuração protegida do próprio ' +
          'gemini-code — config.json, mcp.json, hooks.json, um token de acesso, um agente pessoal ' +
          '(~/.gemini-code/aliados) ou credenciais do Git — e não pode ser sobrescrito por write_file. Para mudar ' +
          'model/fastModel/imageModel/etc, peça ao usuário para rodar "gemini-code config set-model NOME" ' +
          '(ou o subcomando equivalente); hooks, MCP e agentes pessoais (gemini-code aliados editar) só o ' +
          'próprio usuário edita. Para guardar algo na memória de um agente pessoal, use memory_save.'
        );
      }
      // v0.50.0: como um editor profissional — não sobrescreve o que não leu (nem o que mudou depois da leitura),
      // mantém o fim de linha e o BOM do arquivo, e mostra o que mudou.
      const p = path.resolve(args.path);
      let atual = null;
      let stW = null;
      try { stW = fs.statSync(p); } catch { /* arquivo novo */ }
      if (stW && stW.isFile()) {
        // o mesmo limite do read_file: um arquivo que o agente não consegue ler, ele também não sobrescreve inteiro
        if (stW.size > MAX_READ_BYTES) return `Erro: ${args.path} tem ${stW.size} bytes; o write_file não sobrescreve um arquivo desse tamanho (o limite é ${MAX_READ_BYTES}). Nada foi gravado.`;
        try { atual = fs.readFileSync(p); } catch (err) { return erroDeGravacao(args.path, err); }
      }
      const documento = atual && atual.length ? require('../documentosNoDisco').tipoDe(atual, p) : '';
      if (documento) return `Erro: ${args.path} é ${require('../documentosNoDisco').comArtigo(documento)}: gravar texto por cima estragaria o arquivo. Grave num arquivo novo (.md, .txt ou .csv). Nada foi gravado.`;
      let conteudo = args.content;
      const ajustes = [];
      if (atual && atual.length) {
        const textoAtual = atual.toString('utf8');
        const { fimDeLinha, paraCRLF, contarLinhas } = require('./edicao');
        if (fimDeLinha(textoAtual) === '\r\n' && /(^|[^\r])\n/.test(conteudo)) {
          conteudo = paraCRLF(conteudo);
          ajustes.push('o fim de linha CRLF (Windows) do arquivo foi mantido');
        }
        if (textoAtual.startsWith('\uFEFF') && !conteudo.startsWith('\uFEFF')) {
          conteudo = `\uFEFF${conteudo}`;
          ajustes.push('o BOM do início do arquivo foi mantido');
        }
        if (Buffer.from(conteudo, 'utf8').equals(atual)) {
          leituras.registrar(p, atual);
          return `Sem mudança: ${args.path} (o conteúdo é igual ao que já está no arquivo; nada gravado)`;
        }
        const visto = leituras.situacao(p, atual);
        if (visto === 'nunca') {
          const n = contarLinhas(textoAtual);
          return `Erro: ${args.path} já existe (${n} ${n === 1 ? 'linha' : 'linhas'}) e você não leu este arquivo nesta sessão. ` +
            'Leia com read_file antes de sobrescrever (para não apagar o que está nele), ou use edit_file/edit_files para mudar só um trecho. Nada foi gravado.';
        }
        if (visto === 'mudou') {
          return `Erro: ${args.path} mudou no disco depois da última vez que você o leu (outra pessoa, um comando ou um programa mexeu). ` +
            'Leia de novo com read_file antes de sobrescrever, para não apagar essas mudanças. Nada foi gravado.';
        }
        if (visto === 'parcial') { // v0.112.0
          const vistas = leituras.partesVistas(p);
          const quantas = contarLinhas(textoAtual);
          return `Erro: ${args.path} tem ${quantas === 1 ? 'uma linha enorme' : `${quantas} linhas`} e você só viu ${vistas ? `as linhas ${vistas}` : 'um pedaço'}: sobrescrever ` +
            `apagaria o resto. Para mudar um trecho, use edit_file/edit_files. Para trocar o arquivo inteiro, ${quantas === 1 ? '' : 'leia antes o que falta (start_line) ou '}` +
            'grave num arquivo novo e ponha no lugar com run_shell. Nada foi gravado.';
        }
      }
      // v0.45.0: fora da pasta do projeto (ex.: ~/.bashrc), pergunta antes — src/tools/protectedPaths.js
      const recusaW = await confirmarForaDaArea([args.path]);
      if (recusaW) return recusaW;
      let backupW;
      try {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        rewind.registrar(args.path);
        backupW = backupBeforeWrite(args.path);
        fs.writeFileSync(args.path, conteudo, 'utf8');
      } catch (err) {
        return erroDeGravacao(args.path, err);
      }
      leituras.registrar(p, conteudo);
      const linhasNovas = require('./edicao').contarLinhas(conteudo);
      const partes = [];
      let diffTexto = '';
      if (atual && atual.length) {
        const diff = require('./edicao').resumoDiff(atual.toString('utf8'), conteudo, { maxLinhas: 40 });
        diffTexto = diff.texto;
        partes.push(`Arquivo salvo: ${args.path} (substituiu o conteúdo anterior: +${diff.mais} -${diff.menos} linhas` +
          `${backupW ? '; backup guardado' : ''})`);
      } else {
        partes.push(`Arquivo salvo: ${args.path} (arquivo novo, ${linhasNovas} ${linhasNovas === 1 ? 'linha' : 'linhas'})`);
      }
      for (const a of ajustes) partes.push(`Nota: ${a}.`);
      if (diffTexto) partes.push(diffTexto);
      const sintaxe = await require('./sintaxe').conferirDepoisDeEditar(args.path, atual && atual.length ? atual.toString('utf8') : null, conteudo);
      if (sintaxe) partes.push(sintaxe);
      return partes.join('\n');
    }
    case 'edit_file': {
      if (typeof args.path !== 'string' || !args.path) return 'Erro: edit_file precisa de "path".';
      // v0.50.0: o mesmo núcleo do edit_files (src/tools/multiEditTools.js): fim de linha mantido, espaços no fim
      // das linhas tolerados, trecho mais parecido quando não acha, diff com números de linha e sintaxe conferida.
      // (old_string/new_string e parecidos viram old_text/new_text no núcleo: v0.104.0)
      const edicao = { path: args.path };
      for (const k of ['old_text', 'new_text', 'old_string', 'new_string', 'oldText', 'newText', 'old_str', 'new_str']) {
        if (Object.prototype.hasOwnProperty.call(args, k)) edicao[k] = args[k];
      }
      if (args.replace_all !== undefined) edicao.replace_all = args.replace_all;
      return require('./multiEditTools').editar([edicao], { unica: true });
    }
    case 'list_dir': {
      const dir = args.path || '.';
      const foraL = foraDoProjetoParaConvidado(dir);
      if (foraL) return foraL;
      if (!fs.existsSync(dir)) return `Erro: diretório não existe: ${dir}`;
      if (!fs.statSync(dir).isDirectory()) return `Erro: "${dir}" não é um diretório.`;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      if (!entries.length) return '(vazio)';
      const nomes = entries
        .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
        .sort((a, b) => (a.endsWith('/') === b.endsWith('/') ? a.localeCompare(b) : a.endsWith('/') ? -1 : 1));
      // v0.3.8: pastas com milhares de itens (node_modules, cache) enchiam o contexto.
      if (nomes.length > MAX_LIST_ENTRIES) {
        return nomes.slice(0, MAX_LIST_ENTRIES).join('\n') + `\n[... mostrando ${MAX_LIST_ENTRIES} de ${nomes.length} itens]`;
      }
      return nomes.join('\n');
    }
    default:
      throw new Error(`Ferramenta de arquivo desconhecida: ${name}`);
  }
}

module.exports = { declarations, execute, isProtected };
