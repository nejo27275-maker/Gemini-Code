// src/tools/antivirusTools.js (v0.60.0) — a ferramenta "antivirus" (src/antivirus). Sob demanda (src/tools/index.js):
// entra no aliado "guardiao" (preset "protecao") ou com ferramentasExtras.
//  - Só leem (não perguntam): verificar, downloads, quarentena, status.
//  - Mudam arquivos e perguntam SEMPRE (nenhuma regra "permitir" dispensa): isolar, restaurar e apagar.
//  - Numa rotina (ninguém olhando): só as que leem. Convidado do cowork: só "verificar" dentro do projeto.
//  - Nomes de arquivos e textos de dentro deles vêm de fora: saem limpos e marcados como dados.
'use strict';

const path = require('path');

let deps = {
  ask: (q) => require('../ui/prompt').ask(q),
  suspensas: () => require('../ui/prompt').perguntasSuspensas(),
  papel: () => { try { return require('../security').getSessionRole(); } catch { return null; } },
  av: () => require('../antivirus'),
  quarentena: () => require('../antivirus/quarentena'),
  motores: () => require('../antivirus/motores'),
};

const ACOES = ['verificar', 'downloads', 'quarentena', 'status', 'isolar', 'restaurar', 'apagar'];
const MUDAM = new Set(['isolar', 'restaurar', 'apagar']);
const MAX_LINHAS = 120;

const declarations = [
  {
    name: 'antivirus',
    description:
      'Antivírus: "verificar" um arquivo ou pasta (APK, programa, script, documento, PDF, ZIP) ou "downloads" (a pasta de ' +
      'downloads). Junta o arquivo de teste EICAR, o ClamAV (se instalado), a lista de malware da Team Cymru e o ' +
      'VirusTotal com a chave da pessoa (só o SHA-256 sai do aparelho), e os sinais (disfarce, poderes de app de golpe, ' +
      'script que apaga tudo ou abre o celular para fora, macro, PDF que roda coisas). "quarentena" lista o isolado; ' +
      '"isolar" tira o arquivo do lugar sem apagar, "restaurar" devolve e "apagar" apaga de vez — os três perguntam ' +
      'SEMPRE à pessoa. "status": os motores disponíveis. Diga o que um motor detectou como fato e um sinal como ' +
      'sinal; nunca diga "é seguro" (nada encontrado não é garantia).',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        caminho: { type: 'string', description: 'verificar/isolar: o arquivo ou a pasta' },
        id: { type: 'string', description: 'restaurar/apagar: o id da quarentena (de "quarentena")' },
        para: { type: 'string', description: 'restaurar: outro destino (nunca sobrescreve)' },
        consultar: { type: 'boolean', description: 'verificar/downloads: consultar as listas online pelo SHA-256 (padrão: sim)' },
        todos: { type: 'boolean', description: 'verificar/downloads: listar também os arquivos sem nada encontrado' },
      },
      required: ['acao'],
    },
  },
];

/** O caminho (sem links) fica dentro da pasta do projeto? */
function dentroDoProjeto(p) {
  const fs = require('fs');
  const real = (x) => { try { return fs.realpathSync(x); } catch { return path.resolve(x); } };
  const base = real(process.cwd());
  const alvo = real(path.resolve(String(p)));
  return alvo === base || alvo.startsWith(base + path.sep);
}

const texto = (linhas) => {
  const t = linhas.slice(0, MAX_LINHAS).map((l) => l.texto);
  if (linhas.length > MAX_LINHAS) t.push(`… (+${linhas.length - MAX_LINHAS} linhas)`);
  return t.join('\n');
};
const sim = (r) => /^\s*(s|sim|y|yes)\s*$/i.test(String(r || ''));

async function execute(name, args = {}) {
  if (name !== 'antivirus') throw new Error(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = String(a.acao || '');
  if (!ACOES.includes(acao)) return `Erro: "acao" precisa ser uma de: ${ACOES.join(', ')}.`;
  const comum = require('../antivirus/comum');
  const { paraExibir } = require('../ui/textoSeguro');
  const convidado = deps.papel() === 'guest';
  if (convidado && acao !== 'verificar') return 'Bloqueado: a sessão de convidado só verifica arquivos dentro do projeto.';
  if (MUDAM.has(acao) && deps.suspensas()) return 'Erro: numa rotina (ninguém olhando) o antivírus só verifica; isolar, devolver e apagar precisam da pessoa.';
  try {
    if (acao === 'status') {
      const m = deps.motores();
      const clam = m.acharClamscan();
      return [
        `Assinaturas locais: sim (EICAR e os sinais).`,
        `ClamAV: ${clam ? 'instalado' : 'não instalado (gemini-code antivirus clamav)'}.`,
        `Team Cymru: consulta por DNS (só o SHA-256).`,
        `VirusTotal: ${m.lerChaveVirusTotal() ? 'com a chave da pessoa' : 'sem chave (a pessoa põe com: gemini-code antivirus chave)'}.`,
        `Quarentena: ${deps.quarentena().listar().length} arquivo(s).`,
      ].join('\n');
    }
    if (acao === 'verificar' || acao === 'downloads') {
      let alvo = a.caminho;
      if (acao === 'downloads') {
        alvo = deps.av().pastaDownloads();
        if (!alvo) return 'Não achei a pasta de downloads. No Termux, a pessoa roda uma vez: termux-setup-storage.';
      }
      if (typeof alvo !== 'string' || !alvo.trim()) return 'Erro: "caminho" precisa do arquivo ou da pasta.';
      if (convidado && !dentroDoProjeto(alvo)) return `Bloqueado: a sessão de convidado só verifica arquivos dentro do projeto (${process.cwd()}).`;
      const v = await deps.av().varrer(alvo, { consultar: a.consultar !== false });
      return `${texto(deps.av().linhasDoRelatorio(v, { todos: a.todos === true }))}\n${comum.DADOS}`;
    }
    if (acao === 'quarentena') {
      const itens = deps.quarentena().listar();
      if (!itens.length) return 'A quarentena está vazia.';
      return `${itens.slice(0, 50).map((it) => `- ${it.id}: ${comum.limpar(it.nome, 120)} (era ${comum.limpar(it.original, 200)}; ${new Date(it.quando).toLocaleString('pt-BR')})${it.motivo ? ` — ${comum.limpar(it.motivo, 160)}` : ''}`).join('\n')}\n${comum.DADOS}`;
    }
    if (acao === 'isolar') {
      if (typeof a.caminho !== 'string' || !a.caminho.trim()) return 'Erro: "caminho" precisa do arquivo a isolar.';
      const abs = path.resolve(a.caminho);
      const r = await deps.ask(`${paraExibir(`O assistente quer ISOLAR ${abs}: ele sai de onde está e vai para a quarentena (dá para devolver). Isolar?`)} (s/N) `);
      if (!sim(r)) return 'A pessoa não deixou isolar. Nada mudou.';
      const it = deps.quarentena().isolar(abs, { motivo: 'isolado pelo assistente, com a sua permissão' });
      return `Isolado (id ${it.id}). Devolver: gemini-code antivirus restaurar ${it.id}`;
    }
    if (acao === 'restaurar' || acao === 'apagar') {
      const item = deps.quarentena().listar().find((x) => x.id === String(a.id || ''));
      if (!item) return 'Erro: esse id não existe na quarentena (veja com a ação "quarentena").';
      const pergunta = acao === 'apagar'
        ? `O assistente quer APAGAR DE VEZ ${comum.limpar(item.nome, 120)} (isolado em ${new Date(item.quando).toLocaleString('pt-BR')}). Não dá para desfazer. Apagar?`
        : `O assistente quer DEVOLVER ${comum.limpar(item.nome, 120)} para ${a.para ? path.resolve(String(a.para)) : comum.limpar(item.original, 300)}. Ele foi isolado porque: ${comum.limpar(item.motivo || '?', 200)}. Devolver?`;
      if (!sim(await deps.ask(`${paraExibir(pergunta)} (s/N) `))) return 'A pessoa não deixou. Nada mudou.';
      if (acao === 'apagar') { deps.quarentena().apagar(item.id); return 'Apagado de vez.'; }
      const r = deps.quarentena().restaurar(item.id, { para: typeof a.para === 'string' && a.para.trim() ? a.para : null });
      return `Devolvido para ${r.restauradoEm} (sem permissão de execução).`;
    }
    return `Erro: ação "${acao}" sem tratamento.`;
  } catch (e) {
    return `Erro: ${e && e.message ? e.message : String(e)}`;
  }
}

module.exports = { declarations, execute, ACOES, MUDAM, _setDeps: (d) => { deps = { ...deps, ...d }; } };
