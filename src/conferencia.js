// src/conferencia.js (v0.112.0) — conferir antes de dizer "pronto". São três conferências:
// 1. Os testes. Quando a IA mudou código e vai encerrar sem ter rodado os testes depois da última mudança, o próprio
//    gemini-code roda as verificações do projeto (run_checks, com as mesmas permissões, a mesma sandbox e as mesmas
//    perguntas de sempre). Passou: a resposta termina dizendo o que foi conferido, sem gastar mais um pedido à IA. Falhou: a
//    saída volta para ela corrigir, no máximo MAX_VOLTAS vezes. Não roda quando a pessoa pediu para não testar, quando a
//    ferramenta não está liberada, quando o projeto não tem testes reconhecidos, nem de novo numa pasta em que a pessoa
//    disse não.
// 2. O que mudou. Quando a pessoa limita a mudança ("não mexa em mais nada", "só ali", "deixe o resto como está"), a IA vê
//    uma vez, no fim, todas as linhas que ela mudou somando as edições, e desfaz o que ninguém pediu. Uma mudança num lugar
//    só, ou um arquivo novo, não passa por aqui: não há o que sobrar, e seria um pedido a mais à toa.
// 3. As regras do pedido. Quando a IA mudou código num projeto sem testes e o pedido tem várias exigências, ela confere uma vez
//    cada uma, rodando casos diferentes do exemplo dado. Sem isso, um modelo testa o exemplo, vê que passou e diz que está pronto
//    com uma regra quebrada (visto na medição de 2026-12-29: três das quatro tarefas que falharam).
// Desligar as três: gemini-code config set-conferir off.
'use strict';

const fs = require('fs');
const path = require('path');
const { cortarSaida } = require('./outputCompact');

const MARCA = '[conferência automática]'; // src/site/publico/conversas-nucleo.js esconde da lista de falas
const MAX_VOLTAS = 2;
const MAX_SAIDA = 6000;
const CODIGO = /\.(?:[cm]?[jt]sx?|pyi?|go|rs|java|kts?|cs|fs|php|rb|swift|dart|c|cc|cpp|cxx|h|hpp|vue|svelte|exs?|scala|lua|sql|s?css|html?)$/i;
const RODA = /\.(?:[cm]?[jt]s|py|go|rs|java|kts?|cs|fs|php|rb|swift|dart|c|cc|cpp|cxx|exs?|scala|lua|sh|bash)$/i;
const PAGINA = /\.(?:html?|s?css|[jt]sx|vue|svelte)$/i;
const MIN_PEDIDO = 120; // um pedido mais curto que isto tem uma exigência só
const MAX_PEDIDO = 1500; // quanto dele vai de novo na conferência
const GRAVOU = /^(?:Arquivo salvo|Editado):/m;
const TESTOU = /\b(?:tests?|testes?|pytest|unittest|jest|vitest|mocha|spec|rspec|check|tsc|lint)\b/i;
// "não rode os testes", "sem testar", "não precisa rodar nada": a pessoa decide
const SEM_TESTAR = /(?:^|[^\p{L}])(?:(?:n[ãa]o|nem)\s+(?:precisa\s+|deve\s+|quero\s+(?:que\s+)?(?:voc[êe]\s+)?|é\s+(?:para|pra)\s+)?(?:rod(?:e|ar|em)|execut(?:e|ar|em)|test(?:e|ar|em)|confir(?:a|am)|conferir)|sem\s+(?:rodar|executar|testar|conferir|(?:os\s+)?testes))(?:[^\p{L}]|$)/iu;

const GRAVAM = new Set(['write_file', 'edit_file', 'edit_files']);
const MAX_ARQUIVOS = 60; // quantos arquivos guardados como eram, por pedido
const MAX_BYTES = 1024 * 1024;
const MAX_LINHAS = 60; // do diff de cada arquivo
const POUCAS_LINHAS = 6; // uma mudança num lugar só, até este tamanho, não precisa de revisão

// Como a pessoa limita uma mudança. Só o que fala de deixar o RESTO como está: "não mude a API" ou "não altere os testes"
// são condições do trabalho, e um pedido a mais em cada um deles não se paga.
const MUDAR = '(?:alter|mex|mud|toqu|toc|modifi|edit|troqu|troc|refator|reescrev|reformat|renome)\\p{L}*';
const RESTO = '(?:mais\\s+nada|nada(?:\\s+mais)?|nenhum\\p{L}*\\s+outr\\p{L}*|(?:o|no|do)\\s+(?:resto|restante)|(?:n?[oa]s?\\s+)?(?:outr[oa]s?|demais))';
const AQUI = '(?:isso|isto|nisso|iss[oe]|ess[ea]|est[ea]|ness[ea]|nest[ea]|nel[ea]|ali|aqui|a\\s+linha|na\\s+linha|a\\s+fun[çc][ãa]o|na\\s+fun[çc][ãa]o|o\\s+arquivo|no\\s+arquivo|o\\s+valor|o\\s+texto|o\\s+t[íi]tulo|a\\s+cor|o\\s+nome|o\\s+que)';
const CONSERTAR = `(?:${MUDAR}|(?:corrij|corrig|consert|ajust|arrum|atualiz)\\p{L}*)`;
const LIMITES = [
  `(?:n[ãa]o|nem|sem|nunca)\\s+(?:me\\s+)?(?:precisa\\s+)?${MUDAR}\\s+(?:em\\s+)?${RESTO}`,
  `${CONSERTAR}\\s+(?:s[óo]|somente|apenas|unicamente|exclusivamente)`,
  `(?:s[óo]|somente|apenas|unicamente|exclusivamente)\\s+(?:${CONSERTAR}|${AQUI})`,
  `(?:mant|deix|preserv|conserv)\\p{L}*\\s+(?:tudo\\s+(?:o\\s+)?mais|(?:todo\\s+)?o\\s+(?:resto|restante)|[oa]s\\s+(?:outr[oa]s|demais))`,
  '(?:o\\s+(?:resto|restante)|tudo\\s+(?:o\\s+)?mais)\\s+(?:\\p{L}+\\s+){0,3}(?:igual|como\\s+est|intact|do\\s+mesmo\\s+jeito)',
  '(?:don[’\']?t|do\\s+not|without|never)\\s+(?:chang|touch|modif|edit|alter|refactor|reformat|renam)\\p{L}*\\s+(?:anything|(?:any\\s+|the\\s+)?other|the\\s+rest)',
  '(?:only|just)\\s+(?:chang|touch|modif|edit|alter|fix|updat)\\p{L}*',
  '(?:leav|keep)\\p{L}*\\s+(?:the\\s+rest|everything\\s+else|all\\s+other)',
  'nothing\\s+else',
];
const LIMITA = new RegExp(`(?:^|[^\\p{L}])(?:${LIMITES.join('|')})(?![\\p{L}])`, 'iu');

/** A frase do pedido que limita a mudança, ou ''. */
function limiteDoPedido(pedido) {
  if (typeof pedido !== 'string') return '';
  for (const frase of pedido.slice(0, 20000).split(/(?<=[.!?;])\s+|\n+/)) {
    if (LIMITA.test(frase)) return frase.replace(/\s+/g, ' ').trim().slice(0, 240);
  }
  return '';
}

/** O texto de um arquivo agora: null se ele não existe, undefined se não dá para comparar (grande, binário, protegido). */
function lerTexto(abs) {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size > MAX_BYTES) return undefined;
    const P = require('./tools/protectedPaths');
    if (P.isSecret(abs) || P.isProtected(abs)) return undefined;
    const texto = fs.readFileSync(abs, 'utf8');
    return texto.includes('\0') ? undefined : texto;
  } catch (err) { return err && err.code === 'ENOENT' ? null : undefined; }
}

const recusadas = new Set(); // as pastas em que a pessoa disse não, neste processo

/** A pasta do projeto de um arquivo: a mais próxima dele, até `cwd`, que tenha verificações. null se nenhuma tiver. */
function pastaComTestes(arquivo, cwd, detectar) {
  const raiz = path.resolve(cwd);
  const p = path.dirname(path.resolve(raiz, arquivo));
  if (p !== raiz && !p.startsWith(raiz + path.sep)) return null; // fora do projeto: não é daqui
  return require('./tools/checkTools').projetoDe(p, raiz, detectar);
}

/**
 * @param {{ pedido: string, liberada: boolean, revisar?: boolean, cwd?: string, detectar?: Function }} o
 *   `liberada`: a run_checks está entre as ferramentas deste agente e a config não desligou a conferência.
 *   `revisar`: mostrar à IA o que ela mudou, quando o pedido limita a mudança.
 *   `regras`: num projeto sem testes, pedir à IA que confira cada exigência do pedido rodando o código (ela tem a run_shell).
 */
function criar({ pedido, liberada, revisar = false, regras = false, cwd = process.cwd(), detectar = require('./tools/checkTools').detectarComandos } = {}) {
  const texto = typeof pedido === 'string' ? pedido.slice(0, 20000) : '';
  const podeTestar = !SEM_TESTAR.test(texto);
  const ligada = Boolean(liberada) && podeTestar;
  const limite = revisar ? limiteDoPedido(pedido) : '';
  let confereRegras = Boolean(regras) && podeTestar && texto.trim().length >= MIN_PEDIDO;
  const programa = new Set(); // os arquivos que mudaram neste pedido e que dá para rodar
  let pagina = false; // mexeu numa página: quem a confere é o navegador (print_site), não a run_shell
  let rodou = false; // rodou alguma coisa depois da última mudança
  const originais = new Map(); // caminho completo → como o arquivo era antes da primeira mudança deste pedido
  let revisado = false;
  let mudados = []; let voltas = 0;
  /** Os caminhos que uma ferramenta de gravação vai mexer. */
  const caminhos = (nome, args) => {
    const a = args && typeof args === 'object' ? args : {};
    return (nome === 'edit_files' ? (Array.isArray(a.edits) ? a.edits.map((e) => e && e.path) : []) : [a.path]).filter((f) => typeof f === 'string' && f);
  };

  /** Quando o pedido limita a mudança: todas as linhas que mudaram. null se nada mudou, se foi num lugar só ou só em arquivos novos. */
  const oQueMudou = () => {
    if (!limite || revisado || !originais.size) return null;
    const partes = []; let lugares = 0; let linhas = 0;
    const E = require('./tools/edicao');
    for (const [abs, antes] of originais) {
      const agora = antes === undefined ? undefined : lerTexto(abs);
      if (agora === undefined || agora === antes) continue;
      const nome = path.relative(cwd, abs) || abs;
      if (antes === null || agora === null) {
        const n = E.contarLinhas(antes === null ? agora : antes);
        partes.push(`${nome}: ${antes === null ? 'arquivo novo' : 'apagado'} (${n} ${n === 1 ? 'linha' : 'linhas'})`);
        if (antes !== null) { lugares++; linhas += n; } // um arquivo novo sozinho não tem como voltar a ser como era
        continue;
      }
      const d = E.resumoDiff(antes, agora, { contexto: 1, maxLinhas: MAX_LINHAS });
      const fim = E.fimDeLinha(antes) !== E.fimDeLinha(agora) && d.mais + d.menos > 0;
      partes.push(`${nome}:\n${d.texto}${fim ? '\n(o fim de linha do arquivo inteiro também mudou: CRLF/LF)' : ''}`);
      lugares += d.lugares + (fim ? 1 : 0); linhas += d.mais + d.menos;
    }
    if (!lugares || (lugares === 1 && linhas <= POUCAS_LINHAS)) return null;
    revisado = true;
    return `O pedido limita o que pode mudar: "${limite}"\nEstas são todas as linhas que mudaram desde o começo do pedido ("-" saiu, "+" entrou):\n\n` +
      `${cortarSaida(partes.join('\n\n'), MAX_SAIDA)}\n\n` +
      'Para cada linha, responda para si: o pedido mandou mudar exatamente isto? O que ninguém pediu (um comentário, um nome, um espaço, o mesmo valor em outro lugar) tem de voltar a ser como era: ' +
      'desfaça agora com edit_file, só isso, e depois escreva a resposta final de novo, dizendo só o que ficou.';
  };

  /** Num projeto sem testes, com código mudado e um pedido de várias exigências: cada regra, com um caso que a ponha à prova. */
  const asRegras = () => {
    if (!confereRegras || !programa.size || pagina || [...programa].some((f) => pastaComTestes(f, cwd, detectar))) return null;
    confereRegras = false;
    const p = texto.trim();
    return `Este projeto não tem testes que provem a mudança${rodou ? '' : ', e você ainda não rodou o código depois dela'}. Releia o pedido:\n\n` +
      `«${p.length > MAX_PEDIDO ? `${p.slice(0, MAX_PEDIDO)}…` : p}»\n\n` +
      'Separe cada exigência dele. Para cada uma que você ainda não viu funcionando com um caso DIFERENTE do exemplo do pedido, rode agora um caso que tente quebrá-la, todos num comando só com run_shell: ' +
      'entrada vazia, nos limites e errada; textos com acentos e símbolos; outra ordem e outros tempos; um erro no meio; outra pasta de trabalho. ' +
      'Use o próprio arquivo do projeto, sem copiar nem reescrever o código. Para outra pasta de trabalho, crie uma (mktemp -d) e chame o programa pelo caminho inteiro no mesmo comando: o /tmp some quando ele acaba. ' +
      'Compare com o que o PEDIDO diz, não com o que o código faz. Conserte o que estiver errado, rode de novo e escreva a resposta final outra vez, dizendo só o que ficou.';
  };

  return {
    /** Antes de cada ferramenta: numa gravação, com o pedido limitado, guarda como o arquivo era. */
    antes(nome, args) {
      if (!limite || revisado || !GRAVAM.has(nome)) return;
      for (const f of caminhos(nome, args)) {
        const abs = path.resolve(cwd, f);
        if (!originais.has(abs) && originais.size < MAX_ARQUIVOS) originais.set(abs, lerTexto(abs));
      }
    },

    /**
     * No fim: o que a IA ainda precisa conferir, numa mensagem só (`motivo` é o que aparece para a pessoa). null quando não há
     * nada. Cada conferência acontece uma vez por pedido.
     */
    revisar() {
      const mudou = oQueMudou();
      const exige = asRegras();
      if (!mudou && !exige) return null;
      return {
        motivo: mudou && exige ? 'conferindo o que mudou e cada regra do pedido'
          : mudou ? 'o pedido limita a mudança: conferindo linha por linha o que mudou' : 'o projeto não tem testes: conferindo cada regra do pedido',
        mensagem: `${MARCA} ${[mudou, exige].filter(Boolean).join('\n\n')}\n\n` +
          `Se não há nada a desfazer nem a consertar${exige ? ' e cada regra já foi vista funcionando assim' : ''}, não use ferramenta nenhuma e responda só: OK.`,
      };
    },

    /** Cada ferramenta que rodou: uma gravação de código deixa uma conferência pendente; um teste a resolve. */
    registrar(nome, args, resultado) {
      if (typeof resultado !== 'string') return;
      const gravou = GRAVAM.has(nome) && GRAVOU.test(resultado);
      if (gravou) {
        rodou = false;
        for (const f of caminhos(nome, args)) { if (RODA.test(f)) programa.add(f); else if (PAGINA.test(f)) pagina = true; }
      } else if (nome === 'run_shell' && /\[exit code \d+\]|^Erro ao executar/m.test(resultado)) rodou = true;
      if (!ligada) return;
      const a = args && typeof args === 'object' ? args : {};
      if (nome === 'run_checks' || (nome === 'run_shell' && typeof a.command === 'string' && TESTOU.test(a.command))) { mudados = []; return; }
      if (gravou) mudados.push(...caminhos(nome, args).filter((f) => CODIGO.test(f)));
    },

    /**
     * Antes de encerrar: roda o que falta. `rodar(args)` é a run_checks pelo caminho de sempre (regras, hooks, log).
     * @returns {Promise<null | { passou: boolean, comandos: string, corrigir?: string }>} null: não havia o que conferir
     */
    async conferir(rodar, { avisar = () => {} } = {}) {
      if (!mudados.length) return null;
      const pasta = mudados.map((f) => pastaComTestes(f, cwd, detectar)).find(Boolean);
      mudados = [];
      if (!pasta || recusadas.has(pasta)) return null;
      const comandos = detectar(pasta).map((c) => c.label).join(', ');
      avisar(comandos);
      const saida = await rodar(pasta === path.resolve(cwd) ? {} : { cwd: pasta });
      if (typeof saida !== 'string') return null;
      if (/^run_checks cancelado|^Verificações interrompidas/.test(saida)) {
        if (!require('./ui/prompt').perguntasSuspensas()) recusadas.add(pasta); // numa rotina o "não" é automático: não é da pessoa
        return null;
      }
      if (saida.startsWith('Todas as verificações passaram')) return { passou: true, comandos };
      if (!saida.startsWith('Alguma verificação falhou')) return null; // bloqueado, sem programa, sem sandbox: nada a dizer
      voltas++;
      if (voltas > MAX_VOLTAS) return { passou: false, comandos };
      return {
        passou: false, comandos,
        corrigir: `${MARCA} O gemini-code rodou as verificações do projeto depois da sua última mudança, e algo falhou:\n\n${cortarSaida(saida, MAX_SAIDA)}\n\n` +
          'Se a falha veio da sua mudança, corrija e rode run_checks de novo. Se já falhava antes ou não tem a ver com o pedido, não conserte: diga isso na resposta final.',
      };
    },
  };
}

module.exports = { criar, pastaComTestes, limiteDoPedido, MARCA, MAX_VOLTAS, _esquecer: () => recusadas.clear() };
