// src/tools/ocasionais.js (v0.112.0) — o pedido leve. Seis ferramentas grandes (fotos, celular por adb, navegador, print do
// site, chaves e workflows) iam escritas em TODO pedido à IA: eram mais da metade do texto fixo, e quase nenhum pedido usa.
// Agora cada uma entra quando a conversa fala do assunto (o que a pessoa pediu, o que já foi usado) ou quando a IA pede,
// com a mais_ferramentas. O pedido fica com menos da metade do tamanho: responde antes, gasta menos e confunde menos a IA.
//
// O que está ligado sai só da conversa (nada guardado): dentro dela só cresce, e uma conversa nova começa leve. Só vale para
// quem não tem lista de ferramentas (um aliado, um perfil, uma rotina e o convidado continuam com a lista deles, inteira).
// Aqui não entra nenhuma ferramenta sob demanda (câmera, saúde, redes, computador...): essas, só a pessoa liga.
'use strict';

const { separarBusca } = require('../site/publico/conversas-nucleo');
const { MARCA: MARCA_DOCUMENTO } = require('../site/publico/documento-nucleo');

const OCASIONAIS = Object.freeze(['imagem', 'adb', 'browser', 'print_site', 'pedir_segredo', 'run_workflow']);
const NOME = 'mais_ferramentas';

// Na dúvida, liga: uma ferramenta a mais custa pouco; uma que falta custa um passo.
const PELO_ASSUNTO = Object.freeze({
  imagem: /(?:image(?:m|ns)|\bfotos?\b|fotografi|desenh|ilustra|\blogo|logomarca|[íi]cones?\b|avatar|banner|cartaz|p[ôo]ster|wallpaper|papel de parede|figurinha|sticker|selfie|holograma|\.(?:png|jpe?g|webp|gif|bmp|heic)\b|\b(?:png|jpe?g|webp)\b)/iu,
  adb: /(?:\badb\b|android|celular|telefone|smartphone|tablet|aparelho|\btvs?\b|televis|chromecast|fire ?stick|aplicativo|\bapps?\b|\bapks?\b|whats ?app|logcat|na tela|controle remoto|abr(?:e|a|ir) (?:o|a) (?!arquivo|pasta|c[óo]digo|projeto))/iu,
  browser: /(?:https?:\/\/|www\.|\.com\b|\bsites?\b|p[áa]ginas?\b|navegador|browser|chrome|firefox|\burl\b|\blinks?\b|internet|\bweb\b|google|online|formul[áa]rio|localhost|pesquis)/iu,
  print_site: /(?:\bsites?\b|p[áa]ginas?\b|\bhtml\b|\.html?\b|\bcss\b|\bprints?\b|screenshot|captura|layout|landing|front-?end|react|\bvue\b|svelte|next\.?js|\bvite\b|responsiv|interface|visual|design|bot[ãa]o|bot[õo]es|\bmenu\b|\btelas?\b)/iu,
  pedir_segredo: /(?:chaves?\b|\bkeys?\b|token|senha|segredo|credencia|\.env\b|\bapis?\b|mongo|banco de dados|postgres|mysql|supabase|firebase|stripe|webhook|login|autentica)/iu,
  run_workflow: /workflow/iu,
});
const MAX_TEXTO = 20000; // de cada fala da pessoa: um arquivo colado não faz a busca pesar

const O_QUE_FAZ = Object.freeze({
  imagem: 'criar, editar, melhorar e descrever fotos, desenhos e logos',
  adb: 'ver e controlar um celular ou uma TV Android (abrir apps, tocar na tela, instalar)',
  browser: 'abrir sites num navegador de verdade: ler, clicar e preencher',
  print_site: 'foto de uma página do projeto, com os erros do console, para conferir o que você fez',
  pedir_segredo: 'a pessoa digita uma chave ou senha do projeto direto no cofre, sem você ver',
  run_workflow: 'rodar uma sequência de passos salva pela pessoa',
});

const declaracao = (faltam) => ({
  name: NOME,
  description: `Liga ferramentas que ainda não estão nesta conversa; use antes de dizer que não consegue fazer algo. ${faltam.map((n) => `"${n}": ${O_QUE_FAZ[n]}`).join('; ')}. ` +
    'Elas ficam prontas no passo seguinte.',
  parameters: {
    type: 'object',
    properties: { ferramentas: { type: 'array', items: { type: 'string', enum: [...faltam] }, description: 'As que você precisa agora' } },
    required: ['ferramentas'],
  },
});

const pedidas = (args) => {
  const v = args && args.ferramentas;
  return (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : []).filter((n) => OCASIONAIS.includes(n));
};

/** O que a conversa já ligou: o que a pessoa escreveu, o que a IA usou ou pediu, e o que uma ferramenta mandou usar. */
function ligadas(historico, { imagens = false } = {}) {
  const s = new Set(imagens ? ['imagem'] : []);
  for (const m of Array.isArray(historico) ? historico : []) {
    for (const p of (m && Array.isArray(m.parts) && m.parts) || []) {
      if (!p || typeof p !== 'object') continue;
      if (p.inlineData) s.add('imagem');
      if (typeof p.text === 'string' && m.role === 'user') {
        const t = separarBusca(p.text).fala.split(MARCA_DOCUMENTO)[0].slice(0, MAX_TEXTO); // (o que a busca na internet trouxe, ou um documento, não é assunto da pessoa)
        for (const n of OCASIONAIS) if (!s.has(n) && PELO_ASSUNTO[n].test(t)) s.add(n);
      }
      const c = p.functionCall;
      if (c && OCASIONAIS.includes(c.name)) s.add(c.name);
      if (c && c.name === NOME) pedidas(c.args).forEach((n) => s.add(n));
      // uma página que a IA acabou de criar: o print é como ela confere
      if (c && typeof c.args?.path === 'string' && /\.(?:html?|css|jsx|tsx|vue|svelte)$/i.test(c.args.path)) s.add('print_site');
      const r = p.functionResponse && p.functionResponse.response && p.functionResponse.response.result;
      if (typeof r === 'string' && /a ferramenta imagem, ação "descrever"/.test(r)) s.add('imagem'); // um PDF escaneado (src/documentosNoDisco.js)
      if (typeof r === 'string' && /\[chaves\][^\n]{0,400}pedir_segredo/.test(r)) s.add('pedir_segredo'); // a nota do src/tools/index.js
    }
  }
  return s;
}

/** As declarações deste passo: as de sempre, as ocasionais ligadas e, se faltar alguma, a mais_ferramentas no fim. */
function escolher(todas, ligadasAgora) {
  const faltam = OCASIONAIS.filter((n) => !ligadasAgora.has(n) && todas.some((d) => d.name === n));
  if (!faltam.length) return todas;
  const fora = new Set(faltam);
  // as ocasionais ligadas vão depois das de sempre: ligar uma no meio não muda o começo do pedido (o cache vale mais)
  const fixas = todas.filter((d) => !OCASIONAIS.includes(d.name));
  return [...fixas, ...todas.filter((d) => OCASIONAIS.includes(d.name) && !fora.has(d.name)), declaracao(faltam)];
}

const declarations = [declaracao(OCASIONAIS)];

async function execute(name, args) {
  if (name !== NOME) throw new Error(`Ferramenta desconhecida: ${name}`);
  const nomes = pedidas(args);
  if (!nomes.length) return `Erro: diga em "ferramentas" quais ligar: ${OCASIONAIS.join(', ')}.`;
  return `Ligadas: ${[...new Set(nomes)].join(', ')}. Já pode usar no próximo passo.`;
}

module.exports = { declarations, execute, ligadas, escolher, OCASIONAIS, NOME };
