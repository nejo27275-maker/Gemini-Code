// src/tools/automacaoTools.js (v0.63.0) — a ferramenta "automacao": a IA ajuda a montar automações por nós, mas
// só PROPÕE. Salvar, ativar (agendar) e rodar são sempre da pessoa (na página de automações ou no terminal): o modelo
// nunca deixa trabalho agendado sozinho. Sob demanda (src/tools/index.js): o site liga quando a pessoa conversa pela
// página de automações.
'use strict';

let deps = {
  fluxos: () => require('../automacoes/fluxos'),
  store: () => require('../automacoes/fluxos').criarStore(),
  mostrar: (ev) => require('../automacoes/eventos').mostrar(ev),
};

const ACOES = ['tipos', 'modelos', 'listar', 'ver', 'validar', 'propor'];
const SAIDAS = Object.freeze({
  notificar: 'titulo, texto, enviada', esperar: 'segundos',
  http: 'status (0 = não respondeu), ok (true/false), ms, texto, erro e, se a resposta for JSON, json (use {{no.json.caminho.0}}, ex.: {{tempo.json.daily.temperature_2m_max.0}})',
  condicao: 'valor, resultado', agente: 'texto', biblia: 'referencia, texto', antivirus: 'perigo, atencao, total, resumo',
  adb: 'texto', registrar: 'texto',
  // v0.92.0: faltava o "Meu dia" (v0.69.0) e a lista dizia "Saída: undefined."
  google: 'texto, eventos, tarefas, naoLidos (só o número de e-mails não lidos)',
});

const declarations = [
  {
    name: 'automacao',
    description:
      'Automações por nós do gemini-code: o que roda sozinho agora, numa data, todo dia ou a cada X minutos. Você só ' +
      'PROPÕE: a pessoa revisa, salva e ativa na página de automações (ou no terminal). "tipos": os nós e os campos; ' +
      '"modelos": automações prontas; "listar" e "ver" (id): as da pessoa; "validar" e "propor" recebem a automação ' +
      'em "fluxo_json" ({"nome","gatilho":{"tipo":"manual|uma_vez|diario|intervalo",...},"inicio","nos":[{"id","tipo",' +
      '"config",{"proximo"} ou, na condição, {"sim","nao"}}]}). "propor" mostra na página como rascunho. Use ' +
      '{{no.campo}} para a saída de um nó anterior ({{agora.hora}} e {{agora.data}} também). Sem laços e sem shell. ' +
      'Para mudar a automação aberta na página, mantenha o "id" dela.',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        id: { type: 'string', description: 'ver: o id da automação (de "listar")' },
        fluxo_json: { type: 'string', description: 'validar/propor: a automação inteira, em JSON' },
      },
      required: ['acao'],
    },
  },
];

const limpar = (t, max = 400) => require('../ui/textoSeguro').semControlesInvisiveis(String(t ?? '')).replace(/\s+/g, ' ').trim().slice(0, max);

function textoDosTipos() {
  const { TIPOS, OPERADORES } = require('../automacoes/nos');
  const linhas = ['Gatilhos: manual (só quando a pessoa manda); uma_vez {"quando": ISO com fuso}; diario {"hora": "HH:MM", "dias": [0..6] opcional, 0 = domingo}; intervalo {"minutos": 5 a 10080}.', 'Nós:'];
  for (const [id, t] of Object.entries(TIPOS)) {
    const campos = Object.entries(t.campos).map(([k, v]) => `${k} (${v})`).join('; ');
    linhas.push(`- ${id} — ${t.nome}: ${t.descricao}${campos ? ` Campos: ${campos}.` : ''} Saída: ${SAIDAS[id]}.`);
  }
  linhas.push(`Operadores da condição: ${OPERADORES.join(', ')} (números com vírgula ou ponto; texto sem diferença de acento e maiúscula).`);
  linhas.push('O agente roda sem ninguém olhando: só ferramentas de leitura, a não ser que a pessoa peça outras; nunca proponha run_shell, apagar ou publicar sem ela pedir e entender.');
  return linhas.join('\n');
}

function lerFluxo(a) {
  if (typeof a.fluxo_json !== 'string' || !a.fluxo_json.trim()) throw new Error('"fluxo_json" precisa da automação em JSON');
  if (a.fluxo_json.length > 100000) throw new Error('a automação passa de 100 mil letras');
  let bruto;
  // v0.92.0: o motivo em português e só a posição (era o texto cru do V8, em inglês e com um pedaço do que veio)
  try { bruto = JSON.parse(a.fluxo_json); } catch (e) {
    const pos = String(e && e.message).match(/position (\d+)/);
    throw new Error(`o JSON da automação não abre${pos ? ` (perto do caractere ${Number(pos[1]) + 1})` : ''}: confira as aspas duplas, as vírgulas e as chaves`, { cause: e });
  }
  return deps.fluxos().validarFluxo(bruto);
}

async function execute(name, args = {}) {
  if (name !== 'automacao') throw new Error(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = String(a.acao || '');
  if (!ACOES.includes(acao)) return `Erro: "acao" precisa ser uma de: ${ACOES.join(', ')}.`;
  const F = deps.fluxos();
  try {
    if (acao === 'tipos') return textoDosTipos();
    if (acao === 'modelos') return ['Modelos prontos (a pessoa usa pela página ou por "gemini-code automacao criar MODELO"):', ...Object.keys(F.MODELOS).map((k) => `- ${k}:\n${F.resumoDoFluxo(F.modelo(k)).split('\n').map((l) => `  ${l}`).join('\n')}`)].join('\n');
    if (acao === 'listar') {
      const lista = deps.store().listar();
      if (!lista.length) return 'A pessoa ainda não tem automações.';
      return lista.map((f) => `- ${f.id}: ${limpar(f.nome, 80)} — ${F.textoDoGatilho(f.gatilho)} — ${f.ativo ? 'ativa' : 'parada'} (${f.nos.length} nó(s))`).join('\n');
    }
    if (acao === 'ver') {
      const f = deps.store().obter(String(a.id || ''));
      if (!f) return 'Erro: essa automação não existe (veja com "listar").';
      const nos = f.nos.map((n) => { const c = { ...n }; delete c.x; delete c.y; return c; });
      return `${F.resumoDoFluxo(f)}\n(${f.ativo ? 'ativa' : 'parada'}; o JSON: ${JSON.stringify({ nome: f.nome, gatilho: f.gatilho, inicio: f.inicio, nos })})`;
    }
    const f = lerFluxo(a);
    if (acao === 'validar') return `A automação está certa.\n${F.resumoDoFluxo(f)}`;
    // propor: só mostra (rascunho); nunca salva, nunca agenda
    const mostrada = deps.mostrar({ fluxo: f });
    return mostrada
      ? `Mostrei a automação na página como rascunho. A pessoa revisa os nós e toca em "Salvar" (e em "Ativar" para agendar). Nada foi salvo nem agendado por você.\n${F.resumoDoFluxo(f)}`
      : `A página de automações não está aberta: descreva a automação à pessoa (ela cria em gemini-code automacao, pela página, ou importando o JSON). Nada foi salvo.\n${F.resumoDoFluxo(f)}`;
  } catch (e) {
    return `Erro: ${limpar(e && e.message ? e.message : e)}`;
  }
}

module.exports = { declarations, execute, ACOES, _setDeps: (d) => { deps = { ...deps, ...d }; } };
