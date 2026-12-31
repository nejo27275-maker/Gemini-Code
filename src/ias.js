// src/ias.js (v0.100.0)
// As outras IAs (pedido da pessoa: "acesso a todas as IAs do mundo: Claude, GPT, DeepSeek e etc."). Cada uma com a
// chave da PRÓPRIA pessoa e só no endereço oficial fixo da empresa (nunca um endereço vindo do modelo, de uma página
// ou de um arquivo). O Claude fala direto com a API da Anthropic (src/providers/anthropic.js, sem biblioteca nova:
// a escolha da pessoa); as outras falam o formato compatível com a OpenAI (src/providers/openai.js com o preset daqui).
// O OpenRouter dá acesso a centenas de modelos (de várias empresas) com uma chave só. v0.107.0: entraram as empresas que
// faltavam, o GPT fala o formato Responses e qualquer modelo de resposta da lista serve, no Normal e no Ultra.
//
// A chave fica no config (0600, em SECRET_PATHS e PROTECTED_PATHS: o modelo não lê nem escreve), em `iaChaves`, ou na
// variável de ambiente de cada empresa (ANTHROPIC_API_KEY...). A guardada ganha da do ambiente: a do ambiente pode ser
// de outro programa. Toda saída de ferramenta passa pela máscara (src/cofre.js chavesDoGeminiCode), e nenhuma mensagem
// daqui repete uma chave.
'use strict';

const { loadConfig, saveConfig } = require('./config');
// v0.107.0: quais nomes são modelos de resposta, a ordem e a leitura de cada lista (o mesmo arquivo das páginas)
const modelos = require('./site/publico/modelos-nucleo');

const REPO = 'https://github.com/nejo27275-maker/Gemini-Code';

/** Tabela sem protótipo e congelada: "constructor", "__proto__" e "toString" nunca são uma IA. */
function tabela(o) {
  const t = Object.create(null);
  for (const [k, v] of Object.entries(o)) t[k] = Object.freeze({ id: k, ...v });
  return Object.freeze(t);
}

// prefixos que só uma empresa usa (para dizer "isto parece uma chave do X" quando colam no lugar errado)
const PREFIXOS_CONHECIDOS = Object.freeze([
  { prefixo: 'sk-ant-', ia: 'claude' },
  { prefixo: 'sk-or-', ia: 'openrouter' },
  { prefixo: 'gsk_', ia: 'groq' },
  { prefixo: 'xai-', ia: 'xai' },
  { prefixo: 'pplx-', ia: 'perplexity' },
  { prefixo: 'nvapi-', ia: 'nvidia' },
  { prefixo: 'hf_', ia: 'huggingface' },
  { prefixo: 'csk-', ia: 'cerebras' },
  { prefixo: 'vck_', ia: 'vercel' },
  { prefixo: 'github_pat_', ia: 'github' },
  { prefixo: 'ghp_', ia: 'github' },
  { prefixo: 'AIza', ia: 'gemini' },
  { prefixo: 'AQ.', ia: 'gemini' },
]);

// v0.107.0: as empresas que falam o formato de sempre da OpenAI só dizem o que é delas; o resto é igual para todas. Sem
// modelo fixo (os nomes mudam a cada versão): a pessoa escolhe na lista da chave, ou vai o mais novo dela.
const compativel = (o) => ({
  formato: 'openai', modeloPadrao: '', lista: 'geral', prefixos: [], maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: true, ...o,
});
// quem hospeda modelos abertos de várias empresas: o mais novo da lista pode ser qualquer um, então a preferência é por família
const ABERTOS = Object.freeze([/(?:^|\/)gpt-oss-120b(?:$|[-:])/i, /(?:^|\/)glm-\d/i, /(?:^|\/)kimi-k\d/i, /(?:^|\/)deepseek-v\d/i, /(?:^|\/)qwen\d/i, /llama-?[34]/i]);

const IAS = tabela({
  claude: {
    nome: 'Claude', empresa: 'Anthropic', formato: 'anthropic',
    base: 'https://api.anthropic.com/v1', ambiente: 'ANTHROPIC_API_KEY',
    // o modelo atual da Anthropic (a documentação oficial); outro: gemini-code ia modelo claude NOME
    modeloPadrao: 'claude-opus-5-5',
    ondePegar: 'platform.claude.com, em "API keys" (a conta do Console é separada da assinatura do claude.ai)',
    prefixos: ['sk-ant-api'],
    // o raciocínio conta dentro do max_tokens: 64 mil cabe o raciocínio e uma resposta longa
    maxTokens: 64000, contexto: 1000000,
  },
  gpt: {
    // v0.107.0: o formato Responses (os GPT-6 não usam ferramentas no Chat Completions); os de pesquisa só existem no Chat
    nome: 'GPT', empresa: 'OpenAI', formato: 'responses', chatTambem: true,
    base: 'https://api.openai.com/v1', ambiente: 'OPENAI_API_KEY',
    // sem nome fixo: o mais novo da lista da própria chave (escolherDaLista), porque os nomes mudam a cada versão. O
    // "sol" é o do meio da família nova (o "astra" custa bem mais; o "luna" é o pequeno): a pessoa troca na lista
    modeloPadrao: '', lista: 'gpt', preferidos: [/^gpt-\d{1,2}(?:\.\d{1,2})?(?:-sol)?$/, /^gpt-\d{1,2}(?:\.\d{1,2})?o$/],
    ondePegar: 'platform.openai.com, em "API keys"',
    prefixos: ['sk-'],
    // os modelos novos da OpenAI recusam "max_tokens" no Chat (pedem "max_completion_tokens", que inclui o raciocínio)
    campoMaxTokens: 'max_completion_tokens', maxTokens: 32000, contexto: 272000, opcoesDeStream: true, imagens: true,
    esforco: 'reasoning_effort', cifrado: true,
  },
  deepseek: {
    nome: 'DeepSeek', empresa: 'DeepSeek', formato: 'openai',
    base: 'https://api.deepseek.com', ambiente: 'DEEPSEEK_API_KEY',
    // v0.107.0: o "deepseek-chat" saiu do ar em 24/07/2026: o mais novo da lista da chave (o "flash", o de uso geral)
    modeloPadrao: '', lista: 'deepseek', preferidos: [/^deepseek-v\d+(?:\.\d+)?-flash$/, /^deepseek-(?:flash|chat)$/],
    ondePegar: 'platform.deepseek.com, em "API keys"',
    prefixos: ['sk-'],
    // o V4 pede de volta o raciocínio de todas as rodadas com ferramentas
    maxTokens: 16384, contexto: 128000, opcoesDeStream: true, imagens: false, devolverRaciocinio: true, raciocinioDeTodas: true,
    esforco: 'thinking', esforcoMaximo: 'max',
  },
  openrouter: {
    varias: true, nome: 'OpenRouter', empresa: 'OpenRouter (vários modelos com uma chave só)', formato: 'openai',
    base: 'https://openrouter.ai/api/v1', ambiente: 'OPENROUTER_API_KEY',
    // o roteador automático do OpenRouter escolhe o modelo; para um fixo: gemini-code ia modelo openrouter anthropic/...
    modeloPadrao: 'openrouter/auto',
    ondePegar: 'openrouter.ai, em "Keys"',
    prefixos: ['sk-or-'],
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: true, esforco: 'reasoning', esforcoMaximo: 'xhigh',
    // opcionais do OpenRouter (identificam o app); não carregam nada da pessoa
    cabecalhos: { 'HTTP-Referer': REPO, 'X-Title': 'gemini-code' },
  },
  groq: {
    varias: true, nome: 'Groq', empresa: 'Groq (modelos abertos, muito rápidos)', formato: 'openai',
    base: 'https://api.groq.com/openai/v1', ambiente: 'GROQ_API_KEY',
    // a Groq troca os modelos com frequência: a preferência é por família, o primeiro que a chave tiver
    modeloPadrao: '', lista: 'groq', preferidos: [/^openai\/gpt-oss-120b$/, /^moonshotai\/kimi-k2/, /^meta-models\/muse-spark/, /^qwen\/qwen3/, /^meta-llama\/llama-4-maverick/, /^llama-3\.3-70b-versatile$/],
    ondePegar: 'console.groq.com, em "API Keys"',
    prefixos: ['gsk_'],
    // a maioria dos modelos da Groq não recebe imagens
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: false, esforco: 'reasoning_effort',
  },
  mistral: {
    nome: 'Mistral', empresa: 'Mistral AI', formato: 'openai',
    base: 'https://api.mistral.ai/v1', ambiente: 'MISTRAL_API_KEY',
    modeloPadrao: 'mistral-large-latest',
    ondePegar: 'console.mistral.ai, em "API Keys"',
    prefixos: [],
    // a API da Mistral recusa campos que não conhece: sem stream_options; imagens só em alguns modelos (não arrisca)
    maxTokens: 8192, contexto: 128000, opcoesDeStream: false, imagens: false, esforco: 'reasoning_effort',
  },
  xai: {
    nome: 'Grok', empresa: 'xAI', formato: 'openai', responsesTambem: true,
    base: 'https://api.x.ai/v1', ambiente: 'XAI_API_KEY',
    modeloPadrao: '', lista: 'xai', preferidos: [/^grok-\d{1,2}(?:\.\d{1,2})?(?:-latest)?$/],
    ondePegar: 'console.x.ai, em "API Keys"',
    prefixos: ['xai-'],
    maxTokens: 8192, contexto: 128000, opcoesDeStream: true, imagens: true, esforco: 'reasoning_effort',
  },

  // --- v0.107.0: as outras empresas (o endereço de cada uma conferido na documentação dela em 22/12/2026; nenhuma foi
  // testada com uma chave de verdade: docs/IAS.md) ---
  perplexity: compativel({
    // o Sonar pesquisa na web e responde com as fontes; a API antiga (chat/completions) saiu do ar em 27/09/2026
    nome: 'Perplexity', empresa: 'Perplexity (pesquisa na web)', formato: 'responses', base: 'https://api.perplexity.ai/v1', ambiente: 'PERPLEXITY_API_KEY',
    ondePegar: 'perplexity.ai, nas configurações, em "API"', preferidos: [/^perplexity\/sonar$/, /sonar/], esforco: 'reasoning_effort', ferramentasDaCasa: [{ type: 'web_search' }],
  }),
  kimi: compativel({ nome: 'Kimi', empresa: 'Moonshot AI', base: 'https://api.moonshot.ai/v1', ambiente: 'MOONSHOT_API_KEY', ondePegar: 'platform.kimi.ai, em "API Keys"', esforco: 'reasoning_effort', esforcoMaximo: 'max', devolverRaciocinio: true }),
  zai: compativel({ nome: 'GLM', empresa: 'Z.ai', base: 'https://api.z.ai/api/paas/v4', ambiente: 'ZAI_API_KEY', ondePegar: 'z.ai, em "API Keys"', preferidos: [/^glm-\d+(?:\.\d+)?$/], esforco: 'reasoning_effort' }),
  qwen: compativel({ nome: 'Qwen', empresa: 'Alibaba Cloud', base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', ambiente: 'DASHSCOPE_API_KEY', ondePegar: 'Alibaba Cloud, em "Model Studio" (a chave da região internacional)', preferidos: [/^qwen\d+(?:\.\d+)?-max$/, /^qwen-max/] }),
  minimax: compativel({ nome: 'MiniMax', empresa: 'MiniMax', base: 'https://api.minimax.io/v1', ambiente: 'MINIMAX_API_KEY', ondePegar: 'platform.minimax.io, em "API Keys"', preferidos: [/^minimax-m\d+(?:\.\d+)?$/i] }),
  meta: compativel({ nome: 'Meta', empresa: 'Meta (Muse e Llama)', base: 'https://api.meta.ai/v1', ambiente: 'META_API_KEY', ondePegar: 'ai.developer.meta.com, em "API keys"', preferidos: [/^muse-spark-\d+(?:\.\d+)?$/], esforco: 'reasoning_effort', esforcoMaximo: 'xhigh' }),
  cohere: compativel({ nome: 'Cohere', empresa: 'Cohere', base: 'https://api.cohere.ai/compatibility/v1', ambiente: 'COHERE_API_KEY', ondePegar: 'dashboard.cohere.com, em "API keys"', listaEm: 'https://api.cohere.ai/v1/models?endpoint=chat&page_size=1000', preferidos: [/^command-a-plus/, /^command-a-\d/], opcoesDeStream: false }),
  maritaca: compativel({ nome: 'Maritaca', empresa: 'Maritaca AI (feita no Brasil)', base: 'https://chat.maritaca.ai/api', ambiente: 'MARITACA_API_KEY', ondePegar: 'plataforma.maritaca.ai, em "Chaves de API"', preferidos: [/^sabia-\d+(?:\.\d+)?$/], imagens: false }),
  nova: compativel({ nome: 'Amazon Nova', empresa: 'Amazon', base: 'https://api.nova.amazon.com/v1', ambiente: 'NOVA_API_KEY', ondePegar: 'nova.amazon.com/dev' }),
  ai21: compativel({ nome: 'Jamba', empresa: 'AI21', base: 'https://api.ai21.com/studio/v1', ambiente: 'AI21_API_KEY', ondePegar: 'studio.ai21.com, em "API Keys"', modeloPadrao: 'jamba-large', maxTokens: 4096, imagens: false }),
  reka: compativel({ nome: 'Reka', empresa: 'Reka', base: 'https://api.reka.ai/v1', ambiente: 'REKA_API_KEY', ondePegar: 'platform.reka.ai, em "API Keys"' }),
  writer: compativel({ nome: 'Palmyra', empresa: 'Writer', base: 'https://api.writer.com/v1', caminho: '/chat', ambiente: 'WRITER_API_KEY', ondePegar: 'app.writer.com, em "AI Studio"', imagens: false }),
  upstage: compativel({ nome: 'Solar', empresa: 'Upstage', base: 'https://api.upstage.ai/v1', ambiente: 'UPSTAGE_API_KEY', ondePegar: 'console.upstage.ai, em "API Keys"', preferidos: [/^solar-pro\d+$/], imagens: false }),
  inception: compativel({ nome: 'Mercury', empresa: 'Inception', base: 'https://api.inceptionlabs.ai/v1', ambiente: 'INCEPTION_API_KEY', ondePegar: 'platform.inceptionlabs.ai, em "API Keys"', imagens: false }),
  xiaomi: compativel({ nome: 'MiMo', empresa: 'Xiaomi', base: 'https://api.xiaomimimo.com/v1', ambiente: 'MIMO_API_KEY', cabecalhoDaChave: 'api-key', ondePegar: 'platform.xiaomimimo.com, em "API Keys"', preferidos: [/^mimo-v\d+(?:\.\d+)?-pro$/] }),
  stepfun: compativel({ nome: 'Step', empresa: 'StepFun', base: 'https://api.stepfun.ai/v1', ambiente: 'STEP_API_KEY', ondePegar: 'platform.stepfun.ai, em "API Keys"' }),
  tencent: compativel({ nome: 'Hunyuan', empresa: 'Tencent Cloud', base: 'https://tokenhub-intl.tencentcloudmaas.com/v1', ambiente: 'TENCENT_TOKENHUB_API_KEY', ondePegar: 'Tencent Cloud, em "TokenHub" (a chave da região internacional)' }),
  byteplus: compativel({ nome: 'Seed', empresa: 'BytePlus (ByteDance)', base: 'https://ark.ap-southeast.bytepluses.com/api/v3', ambiente: 'ARK_API_KEY', ondePegar: 'console.byteplus.com, em "ModelArk"' }),
  baidu: compativel({ nome: 'ERNIE', empresa: 'Baidu', base: 'https://qianfan.baidubce.com/v2', ambiente: 'QIANFAN_API_KEY', ondePegar: 'console.bce.baidu.com, em "Qianfan"', preferidos: [/^ernie-\d+(?:\.\d+)?$/] }),
  sarvam: compativel({ nome: 'Sarvam', empresa: 'Sarvam AI', base: 'https://api.sarvam.ai/v2', ambiente: 'SARVAM_API_KEY', ondePegar: 'dashboard.sarvam.ai, em "API Keys"', imagens: false }),
  // quem hospeda os modelos abertos de todas (Llama, Qwen, DeepSeek, GLM, Kimi, GPT-OSS, Gemma, Nemotron...)
  huggingface: compativel({ varias: true, nome: 'Hugging Face', empresa: 'Hugging Face (milhares de modelos abertos)', base: 'https://router.huggingface.co/v1', ambiente: 'HF_TOKEN', ondePegar: 'huggingface.co, em "Settings", "Access Tokens"', prefixos: ['hf_'], preferidos: ABERTOS }),
  nvidia: compativel({ varias: true, nome: 'NVIDIA', empresa: 'NVIDIA (modelos abertos)', base: 'https://integrate.api.nvidia.com/v1', ambiente: 'NVIDIA_API_KEY', ondePegar: 'build.nvidia.com, em "API Keys"', prefixos: ['nvapi-'], preferidos: ABERTOS }),
  github: compativel({ varias: true, nome: 'GitHub Models', empresa: 'GitHub Models (vários modelos com o token do GitHub)', base: 'https://models.github.ai/inference', ambiente: 'GITHUB_MODELS_TOKEN', ondePegar: 'github.com, em "Settings", "Developer settings" (um token só com a permissão "Models")', listaEm: 'https://models.github.ai/catalog/models', preferidos: [/^openai\/gpt-\d+(?:\.\d+)?$/, ...ABERTOS] }),
  vercel: compativel({ varias: true, nome: 'Vercel AI Gateway', empresa: 'Vercel AI Gateway (vários modelos com uma chave só)', base: 'https://ai-gateway.vercel.sh/v1', ambiente: 'AI_GATEWAY_API_KEY', ondePegar: 'vercel.com, em "AI Gateway"', preferidos: [/^openai\/gpt-\d+(?:\.\d+)?(?:-sol)?$/, ...ABERTOS] }),
  together: compativel({ varias: true, nome: 'Together AI', empresa: 'Together AI (modelos abertos)', base: 'https://api.together.ai/v1', ambiente: 'TOGETHER_API_KEY', ondePegar: 'api.together.ai, em "API Keys"', preferidos: ABERTOS }),
  fireworks: compativel({ varias: true, nome: 'Fireworks', empresa: 'Fireworks AI (modelos abertos)', base: 'https://api.fireworks.ai/inference/v1', ambiente: 'FIREWORKS_API_KEY', ondePegar: 'app.fireworks.ai, em "API Keys"', listaEm: 'https://api.fireworks.ai/v1/accounts/fireworks/models?pageSize=200&filter=supports_serverless%3Dtrue', preferidos: ABERTOS }),
  deepinfra: compativel({ varias: true, nome: 'DeepInfra', empresa: 'DeepInfra (modelos abertos)', base: 'https://api.deepinfra.com/v1/openai', ambiente: 'DEEPINFRA_TOKEN', ondePegar: 'deepinfra.com, em "API Keys"', preferidos: ABERTOS }),
  cerebras: compativel({ varias: true, nome: 'Cerebras', empresa: 'Cerebras (modelos abertos, muito rápidos)', base: 'https://api.cerebras.ai/v1', ambiente: 'CEREBRAS_API_KEY', ondePegar: 'cloud.cerebras.ai, em "API Keys"', preferidos: ABERTOS, esforco: 'reasoning_effort' }),
  sambanova: compativel({ varias: true, nome: 'SambaNova', empresa: 'SambaNova (modelos abertos, muito rápidos)', base: 'https://api.sambanova.ai/v1', ambiente: 'SAMBANOVA_API_KEY', ondePegar: 'cloud.sambanova.ai, em "API Keys"', preferidos: ABERTOS }),
  novita: compativel({ varias: true, nome: 'Novita', empresa: 'Novita AI (modelos abertos)', base: 'https://api.novita.ai/openai/v1', ambiente: 'NOVITA_API_KEY', ondePegar: 'novita.ai, em "Key Management"', preferidos: ABERTOS }),
  nebius: compativel({ varias: true, nome: 'Nebius', empresa: 'Nebius Token Factory (modelos abertos)', base: 'https://api.tokenfactory.nebius.com/v1', ambiente: 'NEBIUS_API_KEY', ondePegar: 'tokenfactory.nebius.com, em "API keys"', preferidos: ABERTOS }),
  hyperbolic: compativel({ varias: true, nome: 'Hyperbolic', empresa: 'Hyperbolic (modelos abertos)', base: 'https://api.hyperbolic.ai/inference/v1', ambiente: 'HYPERBOLIC_API_KEY', ondePegar: 'app.hyperbolic.ai, em "API Keys"', preferidos: ABERTOS }),
  siliconflow: compativel({ varias: true, nome: 'SiliconFlow', empresa: 'SiliconFlow (modelos abertos)', base: 'https://api.siliconflow.com/v1', ambiente: 'SILICONFLOW_API_KEY', ondePegar: 'cloud.siliconflow.com, em "API Keys"', preferidos: ABERTOS }),
  baseten: compativel({ varias: true, nome: 'Baseten', empresa: 'Baseten (modelos abertos)', base: 'https://inference.baseten.co/v1', ambiente: 'BASETEN_API_KEY', ondePegar: 'app.baseten.co, em "API keys"', preferidos: ABERTOS }),
  friendli: compativel({ varias: true, nome: 'FriendliAI', empresa: 'FriendliAI (modelos abertos)', base: 'https://api.friendli.ai/serverless/v1', ambiente: 'FRIENDLI_TOKEN', ondePegar: 'friendli.ai, em "Friendli Suite"', preferidos: ABERTOS }),
  wandb: compativel({ varias: true, nome: 'W&B Inference', empresa: 'Weights & Biases (modelos abertos)', base: 'https://api.inference.wandb.ai/v1', ambiente: 'WANDB_API_KEY', ondePegar: 'wandb.ai, em "User settings"', preferidos: ABERTOS }),
  scaleway: compativel({ varias: true, nome: 'Scaleway', empresa: 'Scaleway (modelos abertos, na Europa)', base: 'https://api.scaleway.ai/v1', ambiente: 'SCW_SECRET_KEY', ondePegar: 'console.scaleway.com, em "API keys"', preferidos: ABERTOS }),
  ovhcloud: compativel({ varias: true, nome: 'OVHcloud', empresa: 'OVHcloud AI Endpoints (modelos abertos, na Europa)', base: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', ambiente: 'OVH_AI_ENDPOINTS_ACCESS_TOKEN', ondePegar: 'OVHcloud, em "AI Endpoints"', preferidos: ABERTOS }),
  'ollama-nuvem': compativel({ varias: true, nome: 'Ollama (nuvem)', empresa: 'Ollama (nuvem) com os modelos abertos deles', base: 'https://ollama.com/v1', ambiente: 'OLLAMA_API_KEY', ondePegar: 'ollama.com, em "Settings", "Keys"', preferidos: ABERTOS }),
  poe: compativel({ varias: true, nome: 'Poe', empresa: 'Poe (vários modelos com uma chave só)', base: 'https://api.poe.com/v1', ambiente: 'POE_API_KEY', ondePegar: 'poe.com/api_key' }),
});

const IDS = Object.freeze(Object.keys(IAS));
// apelidos que a pessoa escreve (gemini-code ia usar chatgpt): tabela sem protótipo, lida com hasOwnProperty. O próprio id
// de cada uma sempre vale.
const APELIDOS = (() => {
  const t = Object.create(null);
  const por = {
    claude: ['anthropic'],
    gpt: ['chatgpt', 'openai'],
    deepseek: ['deep-seek'],
    openrouter: ['open-router'],
    mistral: ['mistralai', 'le-chat'],
    xai: ['grok', 'x-ai'],
    perplexity: ['pplx', 'sonar'],
    kimi: ['moonshot', 'moonshotai'],
    zai: ['glm', 'z-ai', 'zhipu'],
    qwen: ['alibaba', 'dashscope'],
    meta: ['muse', 'meta-ai'],
    cohere: ['command'],
    maritaca: ['sabia', 'sabiá', 'maritalk'],
    nova: ['amazon', 'amazon-nova'],
    ai21: ['jamba'],
    writer: ['palmyra'],
    upstage: ['solar'],
    inception: ['mercury'],
    xiaomi: ['mimo'],
    stepfun: ['step'],
    tencent: ['hunyuan'],
    byteplus: ['bytedance', 'doubao', 'seed'],
    baidu: ['ernie', 'qianfan'],
    huggingface: ['hugging-face', 'hf'],
    nvidia: ['nim'],
    github: ['github-models'],
    vercel: ['ai-gateway', 'vercel-ai-gateway'],
    together: ['together-ai'],
    fireworks: ['fireworks-ai'],
    wandb: ['weights-biases'],
    ovhcloud: ['ovh'],
    'ollama-nuvem': ['ollama-cloud'],
  };
  for (const id of IDS) t[id] = id;
  for (const [id, nomes] of Object.entries(por)) for (const n of nomes) t[n] = id;
  return Object.freeze(t);
})();

const CHAVE_OK = /^[A-Za-z0-9_.-]{20,300}$/;
// nomes de modelo: os da OpenRouter têm "/" e ":" (anthropic/claude-..., deepseek/deepseek-r1:free)
const MODELO_OK = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const MAX_LISTA_BYTES = 8 * 1024 * 1024; // a lista de modelos do OpenRouter passa de 1 MB
const PRAZO_LISTA_MS = 15000;
const VALIDADE_LISTA_MS = 60 * 60 * 1000;

const comoTexto = (t) => (typeof t === 'string' ? t : '');
const daTabela = (t, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k);
const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// as linhas de "Uso:" mostram as primeiras (são dezenas): a lista toda fica em "gemini-code ia"
const USO_DOS_IDS = `${IDS.slice(0, 8).join('|')}|... (todas: gemini-code ia)`;

function existe(id) { return daTabela(IAS, id); }
function info(id) { return existe(id) ? IAS[id] : null; }

/** Como a IA aparece para a pessoa: "Claude (Anthropic)", "DeepSeek" (a empresa tem o mesmo nome), "OpenRouter (vários
 *  modelos com uma chave só)" (a descrição já começa com o nome: sem repetir). */
function rotulo(ia) {
  if (!ia) return '';
  if (ia.empresa === ia.nome) return ia.nome;
  if (ia.empresa.startsWith(`${ia.nome} `)) return ia.empresa;
  const [empresa, detalhe] = ia.empresa.split(/ \(|\)$/); // "Weights & Biases (modelos abertos)": sem um parêntese dentro do outro
  return `${ia.nome} (${empresa}${detalhe ? `, ${detalhe}` : ''})`;
}
/** v0.115.0: numa lista estreita, só o nome e a empresa: "Jamba (AI21)", "OpenRouter". */
function rotuloCurto(ia) {
  if (!ia) return '';
  const [empresa] = ia.empresa.split(' (');
  return empresa.startsWith(ia.nome) || ia.nome.startsWith(empresa) ? ia.nome : `${ia.nome} (${empresa})`;
}

// só os testes trocam o endereço (por um servidor local), e só pelo código: nem o config nem uma variável de ambiente
const testes = { bases: null };
/** O endereço da API desta IA: sempre o fixo da tabela, fora dos testes. */
function baseDe(id) {
  const ia = info(id);
  if (!ia) return '';
  return testes.bases && daTabela(testes.bases, id) ? testes.bases[id] : ia.base;
}

/** Os endereços de um pedido de conversa, por formato: { openai, responses } (vazio = esta empresa não tem). */
function enderecosDe(id) {
  const ia = info(id);
  if (!ia || ia.formato === 'anthropic') return { openai: '', responses: '' };
  const base = baseDe(id);
  return {
    openai: ia.formato === 'openai' || ia.chatTambem ? base + (ia.caminho || '/chat/completions') : '',
    responses: ia.formato === 'responses' || ia.responsesTambem ? `${base}/responses` : '',
  };
}
// os modelos de pesquisa da OpenAI só existem no Chat Completions
const SO_NO_CHAT = /(?:^|[-/])search-(?:preview|api)(?:$|-)/;
/** O formato do pedido deste modelo: 'anthropic', 'responses' ou 'openai'. */
function formatoDoModelo(id, modelo) {
  const ia = info(id);
  if (!ia) return '';
  return ia.formato === 'responses' && ia.chatTambem && SO_NO_CHAT.test(comoTexto(modelo)) ? 'openai' : ia.formato;
}

/** O id de uma IA a partir do que a pessoa escreveu ("ChatGPT", "grok", "claude"), ou null. */
function idDe(texto) {
  const t = comoTexto(texto).trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (!t || t.length > 40) return null;
  return daTabela(APELIDOS, t) ? APELIDOS[t] : null;
}

// v0.105.0: a variável do ambiente (na versão web não há ambiente: nada)
function doAmbienteDe(nome) {
  try { return process.env[nome]; } catch { return ''; }
}

function objetoDoConfig(cfg, campo) {
  const v = cfg && cfg[campo];
  return ehObjeto(v) ? v : {};
}

/** De onde vem a chave desta IA: { chave, origem: 'guardada'|'ambiente'|null }. Nunca mostre `chave`. */
function chaveCom(id, cfg = loadConfig()) {
  const ia = info(id);
  if (!ia) return { chave: '', origem: null };
  const guardadas = objetoDoConfig(cfg, 'iaChaves');
  const guardada = daTabela(guardadas, id) ? comoTexto(guardadas[id]).trim() : '';
  if (guardada) return { chave: guardada, origem: 'guardada' };
  const doAmbiente = comoTexto(doAmbienteDe(ia.ambiente)).trim();
  if (doAmbiente) return { chave: doAmbiente, origem: 'ambiente' };
  return { chave: '', origem: null };
}
function chaveDe(id, cfg) { return chaveCom(id, cfg).chave; }

/**
 * Um "nome de modelo" que é, na verdade, uma chave colada no campo errado: o começo de uma chave conhecida, um bloco
 * longo de letras e números sem separador (a chave da Mistral; todo nome de modelo tem "-", ".", "/", ":" ou "_") ou
 * igual a uma das chaves desta config. Nunca é guardado, nunca vai num pedido e nunca aparece numa tela.
 */
const COMECO_DE_CHAVE = /^(?:sk-|gsk_|xai-|pplx-|nvapi-|hf_|csk-|vck_|github_pat_|ghp_|AIza|AQ\.)/;
const BLOCO_DE_CHAVE = /^(?=[A-Za-z0-9]*[0-9])(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{24,}$/;
function pareceChave(texto, cfg = loadConfig()) {
  const t = comoTexto(texto).trim();
  if (!t) return false;
  if (COMECO_DE_CHAVE.test(t) || BLOCO_DE_CHAVE.test(t)) return true;
  return IDS.some((id) => chaveCom(id, cfg).chave === t);
}

/** O modelo que a pessoa escolheu para esta IA (ou o padrão da tabela; '' = escolher da lista da chave). */
function modeloConfigurado(id, cfg = loadConfig()) {
  const ia = info(id);
  if (!ia) return '';
  const escolhidos = objetoDoConfig(cfg, 'iaModelos');
  const escolhido = daTabela(escolhidos, id) ? comoTexto(escolhidos[id]).trim() : '';
  return escolhido && MODELO_OK.test(escolhido) && !pareceChave(escolhido, cfg) ? escolhido : ia.modeloPadrao;
}

/**
 * O problema de uma chave colada (texto para a pessoa), ou null. Nunca repete a chave: diz só o que parece estar
 * errado. Um prefixo de OUTRA empresa é recusado ("isto parece uma chave do Groq").
 */
function problemaNaChave(id, chave) {
  const ia = info(id);
  if (!ia) return 'IA desconhecida.';
  const c = comoTexto(chave).trim();
  if (!c) return 'a chave está vazia.';
  if (/\s/.test(c)) return 'a chave tem espaço ou quebra de linha no meio: copie de novo, só a chave.';
  if (!CHAVE_OK.test(c)) return 'isso não parece uma chave de API (só letras, números, "-", "_" e ".", de 20 a 300 caracteres).';
  if (id === 'claude' && c.startsWith('sk-ant-oat')) {
    return 'isso é um token de login (OAuth), não uma chave de API. Crie uma chave de API em ' + ia.ondePegar + '.';
  }
  if (id === 'claude' && c.startsWith('sk-ant-admin')) {
    return 'isso é uma chave de administrador (Admin API), que não conversa. Crie uma chave de API comum em ' + ia.ondePegar + '.';
  }
  const outra = PREFIXOS_CONHECIDOS.find((p) => c.startsWith(p.prefixo) && p.ia !== id);
  if (outra) {
    const nomeOutra = outra.ia === 'gemini' ? 'do Google (Gemini): para ela, use gemini-code config set-key' : `do ${rotulo(IAS[outra.ia])}`;
    return `isso parece uma chave ${nomeOutra}, não do ${ia.nome}.`;
  }
  if (ia.prefixos.length && !ia.prefixos.some((p) => c.startsWith(p))) {
    return `a chave do ${ia.nome} começa com "${ia.prefixos[0]}". Pegue em ${ia.ondePegar}.`;
  }
  return null;
}

/**
 * A chave como a pessoa colou, sem o que costuma vir junto dela: espaços nas pontas, aspas em volta, "export ",
 * "NOME_DA_VARIAVEL=" (a linha inteira de um .env) e "Bearer ". Não inventa nada: o resto passa por problemaNaChave.
 */
function normalizarChave(id, texto) {
  const ia = info(id);
  let c = comoTexto(texto).trim();
  for (let i = 0; i < 4; i++) {
    const antes = c;
    if (/^export\s+/i.test(c)) c = c.replace(/^export\s+/i, '');
    if (ia && c.startsWith(`${ia.ambiente}=`)) c = c.slice(ia.ambiente.length + 1);
    if (/^bearer\s+/i.test(c)) c = c.replace(/^bearer\s+/i, '');
    if (c.length >= 2 && (c[0] === '"' || c[0] === "'" || c[0] === '`') && c[c.length - 1] === c[0]) c = c.slice(1, -1);
    c = c.trim();
    if (c === antes) break;
  }
  return c;
}

/** Guarda a chave (depois de conferir). Devolve { ok, erro? }. Uma chave vazia nunca apaga a guardada. */
function guardarChave(id, chave, { load = loadConfig, save = saveConfig } = {}) {
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, erro: problema };
  const atual = objetoDoConfig(load(), 'iaChaves');
  const nova = Object.create(null);
  for (const k of Object.keys(atual)) if (existe(k) && comoTexto(atual[k])) nova[k] = atual[k];
  nova[id] = comoTexto(chave).trim();
  save({ iaChaves: { ...nova } });
  esquecerListas(id);
  return { ok: true };
}

function apagarChave(id, { load = loadConfig, save = saveConfig } = {}) {
  if (!existe(id)) return false;
  const atual = objetoDoConfig(load(), 'iaChaves');
  if (!daTabela(atual, id)) return false;
  const nova = {};
  for (const k of Object.keys(atual)) if (k !== id && existe(k) && comoTexto(atual[k])) nova[k] = atual[k];
  save({ iaChaves: Object.keys(nova).length ? nova : undefined });
  esquecerListas(id);
  return true;
}

/** Guarda o modelo escolhido ('' ou 'padrao' volta ao padrão). Devolve { ok, erro? }. */
function guardarModelo(id, modelo, { load = loadConfig, save = saveConfig } = {}) {
  if (!existe(id)) return { ok: false, erro: 'IA desconhecida.' };
  const m = comoTexto(modelo).trim();
  const voltar = !m || m === 'padrao' || m === 'padrão' || m === 'auto';
  if (!voltar && !MODELO_OK.test(m)) return { ok: false, erro: 'nome de modelo inválido (letras, números e . _ : / @ + -; até 128).' };
  const cfg = load();
  // a chave colada no campo do modelo: nada é guardado nem repetido (a chave tem o lugar dela)
  if (!voltar && pareceChave(m, cfg)) return { ok: false, erro: `isso parece uma chave, não o nome de um modelo. A chave vai em: gemini-code ia chave ${id} (ou no campo "A chave" da página Chaves).` };
  const atual = objetoDoConfig(cfg, 'iaModelos');
  const novo = {};
  for (const k of Object.keys(atual)) if (k !== id && existe(k) && MODELO_OK.test(comoTexto(atual[k]))) novo[k] = atual[k];
  if (!voltar) novo[id] = m;
  save({ iaModelos: Object.keys(novo).length ? novo : undefined });
  return { ok: true };
}

/** A IA que responde agora (provider = uma IA da tabela), ou null. */
function iaEmUso(cfg = loadConfig()) {
  return existe(cfg.provider) ? cfg.provider : null;
}

/**
 * O lado "nuvem" do modo híbrido (e do /cloud): o Gemini (padrão), a API OpenAI de antes (hybridCloud: 'openai') ou
 * uma IA da tabela (hybridCloud: 'claude', 'gpt'...). `model` vazio = o provedor escolhe (o da pessoa ou o padrão).
 */
function nuvem(cfg = loadConfig()) {
  if (cfg.hybridCloud === 'openai') return { provider: 'openai', model: cfg.openaiModel, temChave: Boolean(require('./providers/openai').chave(cfg)) };
  if (existe(cfg.hybridCloud)) return { provider: cfg.hybridCloud, model: '', temChave: Boolean(chaveDe(cfg.hybridCloud, cfg)) };
  return { provider: 'gemini', model: cfg.model, temChave: Boolean(cfg.apiKey) };
}

/** O site, o Ultra e o Conselho dependem do Gemini? (provider gemini, ou híbrido com o Gemini como nuvem) */
function dependeDoGemini(cfg = loadConfig()) {
  const p = cfg.provider || 'hybrid';
  return p === 'gemini' || (p === 'hybrid' && nuvem(cfg).provider === 'gemini');
}

// --- a lista de modelos da chave (grátis: não gera nada) ---------------------------------------------------------

const listas = new Map(); // id -> { em, nomes, itens }: os nomes, e o que a empresa diz de cada modelo
function esquecerListas(id) { if (id) listas.delete(id); else listas.clear(); }

// v0.105.0: sem o Buffer do Node (o mesmo arquivo roda na versão web, no navegador): o TextDecoder dos dois
async function lerCorpoLimitado(res, max) {
  if (!res.body || typeof res.body.getReader !== 'function') return new TextDecoder('utf-8').decode(new Uint8Array(await res.arrayBuffer()).subarray(0, max));
  const reader = res.body.getReader();
  const leitor = new TextDecoder('utf-8');
  let texto = '';
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { try { await reader.cancel(); } catch { /* já fechou */ } throw Object.assign(new Error('a lista de modelos veio grande demais'), { grande: true }); }
    texto += leitor.decode(value, { stream: true });
  }
  return texto + leitor.decode();
}

/** A chave no cabeçalho desta empresa ("Authorization: Bearer", ou o nome próprio dela). */
function cabecalhoDaChave(ia, chave) {
  return ia && ia.cabecalhoDaChave ? { [ia.cabecalhoDaChave]: chave } : { Authorization: `Bearer ${chave}` };
}
function cabecalhosDe(id, chave) {
  const ia = info(id);
  if (!chave) return {}; // só para saber se a lista é pública
  if (ia.formato === 'anthropic') return { 'x-api-key': chave, 'anthropic-version': require('./providers/formatoClaude').VERSAO_API };
  return { ...cabecalhoDaChave(ia, chave), ...(ia.cabecalhos || {}) };
}

// o que cada recusa quer dizer (texto fixo: nunca o corpo da resposta, que pode repetir a chave)
const POR_STATUS = Object.freeze(Object.assign(Object.create(null), {
  401: 'a chave foi recusada (401): confira se copiou a chave inteira e se ela ainda existe',
  403: 'a chave não tem permissão para listar os modelos (403)',
  402: 'a conta está sem crédito ou com a cobrança pendente (402)',
  429: 'limite de pedidos por minuto (429): espere um pouco',
}));

/**
 * Um GET com ESTA chave no endereço fixo da IA: o prazo, redirect: 'error' e, numa recusa, um erro com texto fixo
 * ({ status, chaveRecusada } para quem decide; { rede } quando nem chegou). `oQue` só entra no texto de um HTTP sem
 * explicação própria.
 */
async function pedirComChave(id, caminho, chave, { fetchFn = fetch, signal, oQue = 'a lista de modelos' } = {}) {
  const ia = info(id);
  const base = baseDe(id);
  const prazo = AbortSignal.timeout(PRAZO_LISTA_MS);
  let res;
  try {
    // uma empresa que lista os modelos em outro lugar da mesma API tem o endereço inteiro na tabela (nunca de fora dela)
    res = await fetchFn(caminho.startsWith('https://') ? caminho : base + caminho, { headers: cabecalhosDe(id, chave), redirect: 'error', signal: signal ? AbortSignal.any([signal, prazo]) : prazo });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw Object.assign(new Error(`não consegui falar com ${new URL(base).host} (${err && err.name === 'TimeoutError' ? 'sem resposta em 15 s' : 'sem conexão'}).`), { rede: true });
  }
  if (!res || !res.ok) {
    try { await res?.body?.cancel?.(); } catch { /* nada a ler */ }
    const s = Number(res && res.status) || 0;
    throw Object.assign(new Error(`${ia.nome}: ${POR_STATUS[s] || `${oQue} respondeu HTTP ${s}`}.`), { status: s, chaveRecusada: s === 401 });
  }
  return res;
}

function caminhoDaLista(id) {
  const ia = info(id);
  if (ia.listaEm && !(testes.bases && daTabela(testes.bases, id))) return ia.listaEm;
  return ia.formato === 'anthropic' ? '/models?limit=1000' : '/models';
}
/**
 * A lista que ESTA chave enxerga, sem o guardado (para listarModelos e para conferir uma chave antes de guardar):
 * { nomes, itens }. `itens` é o que a empresa diz de cada modelo (modelos-nucleo.js `ler`): se conversa, o contexto, o
 * que aceita.
 */
async function pedirLista(id, chave, { fetchFn, signal } = {}) {
  const ia = info(id);
  const res = await pedirComChave(id, caminhoDaLista(id), chave, { fetchFn, signal });
  let dados;
  try { dados = JSON.parse(await lerCorpoLimitado(res, MAX_LISTA_BYTES)); } catch (err) {
    throw new Error(`${ia.nome}: a lista de modelos veio ${err && err.grande ? 'grande demais' : 'num formato que não entendi'}.`, { cause: err });
  }
  const brutos = Array.isArray(dados) ? dados : Array.isArray(dados && dados.data) ? dados.data : Array.isArray(dados && dados.models) ? dados.models : [];
  const itens = [];
  const vistos = new Set();
  const somar = (bruto) => { const item = modelos.ler(bruto); if (item && !vistos.has(item.id)) { vistos.add(item.id); itens.push(item); } };
  for (const bruto of brutos.slice(0, modelos.MAX_ITENS)) {
    if (!ehObjeto(bruto)) continue;
    somar(bruto);
    // a Mistral lista os apelidos ("mistral-large-latest") dentro do modelo: eles também valem num pedido
    if (Array.isArray(bruto.aliases)) for (const apelido of bruto.aliases.slice(0, 10)) if (typeof apelido === 'string') somar({ ...bruto, id: apelido, name: undefined, display_name: undefined });
  }
  return { nomes: itens.map((i) => i.id), itens };
}

// a conferência de uma chave: o OpenRouter em GET /key (a lista dele é pública: não confere nada), as outras pela lista
// de modelos. Devolve a lista (null no OpenRouter) ou lança o erro de pedirComChave. v0.107.0: nas empresas novas não sei
// se a lista é pública, então a mesma lista é pedida também SEM chave: se abrir (`publica`), ela não prova nada da chave.
async function pedirConferencia(id, chave, { fetchFn, signal } = {}) {
  if (id === 'openrouter') {
    const res = await pedirComChave(id, '/key', chave, { fetchFn, signal, oQue: 'a conferência da chave' });
    try { await lerCorpoLimitado(res, 64 * 1024); } catch { /* a resposta só importa pelo status */ }
    return null;
  }
  if (info(id).lista !== 'geral') return pedirLista(id, chave, { fetchFn, signal });
  const semChave = pedirComChave(id, caminhoDaLista(id), '', { fetchFn, signal })
    .then((res) => { Promise.resolve(res.body && res.body.cancel()).catch(() => {}); return true; }, () => false);
  const lista = await pedirLista(id, chave, { fetchFn, signal });
  return { ...lista, publica: await semChave };
}
const LISTA_PUBLICA = 'a lista de modelos dela é pública (abre com qualquer chave): só a primeira pergunta diz se a chave vale';

/**
 * Os nomes dos modelos que a chave enxerga (GET /models: não gasta crédito de geração). Lança um erro com texto fixo
 * (nunca o corpo da resposta nem a chave). `fetchFn` é trocável nos testes.
 */
async function listarModelos(id, { cfg = loadConfig(), fetchFn = fetch, forcar = false, signal } = {}) {
  return (await lerLista(id, { cfg, fetchFn, forcar, signal })).nomes;
}
async function lerLista(id, { cfg = loadConfig(), fetchFn = fetch, forcar = false, signal } = {}) {
  const ia = info(id);
  if (!ia) throw new Error('IA desconhecida.');
  const chave = chaveDe(id, cfg);
  if (!chave) throw Object.assign(new Error(`sem chave do ${ia.nome}. Guarde com: gemini-code ia chave ${id}`), { semChave: true });
  const guardada = listas.get(id);
  if (!forcar && guardada && Date.now() - guardada.em < VALIDADE_LISTA_MS) return guardada;
  const lista = { em: Date.now(), ...await pedirLista(id, chave, { fetchFn, signal }) };
  listas.set(id, lista);
  return lista;
}
/**
 * v0.109.0: os modelos das IAs que ainda NÃO têm chave aqui, para a pessoa ver o que existe antes de pegar uma. Vêm de um
 * catálogo público que lista os modelos de todas as empresas e abre sem chave: o do OpenRouter e, se ele não responder, o do
 * AI Gateway da Vercel (os dois já estão na tabela). Nenhum nome mora aqui, nenhuma chave vai junto e nada da pessoa sai:
 * é um GET sem cabeçalho nenhum. Devolve { em, fonte, itens }, com `itens` enxutos (dá para guardar e reler com `ler`).
 */
const CATALOGOS = Object.freeze(['openrouter', 'vercel']);
async function catalogoPublico({ fetchFn = fetch, forcar = false, signal } = {}) {
  const guardado = listas.get('(catálogo)');
  if (!forcar && guardado && Date.now() - guardado.em < VALIDADE_LISTA_MS) return guardado;
  for (const fonte of CATALOGOS) {
    try {
      // num catálogo de todas as empresas, o nome diz de quem é o modelo ("anthropic/claude-..."): o que não diz não serve
      const itens = (await pedirLista(fonte, '', { fetchFn, signal })).itens.filter((m) => m.id.indexOf('/') > 0);
      if (!itens.length) continue;
      const enxutos = itens.map((m) => ({
        id: m.id, ...(m.exibir ? { name: m.exibir } : {}), ...(m.criado ? { created: m.criado } : {}), ...(m.contexto ? { context_length: m.contexto } : {}),
        ...(m.saidas ? { output_modalities: m.saidas } : {}), ...(m.conversa === null ? {} : { supports_chat: m.conversa }),
      }));
      const novo = { em: Date.now(), fonte, itens: enxutos };
      listas.set('(catálogo)', novo);
      return novo;
    } catch (err) { if (signal && signal.aborted) throw err; /* tenta o próximo */ }
  }
  throw Object.assign(new Error('não deu para ler o catálogo das outras IAs agora: confira a internet'), { rede: true });
}
/** Os modelos de RESPOSTA desta IA, prontos para a pessoa escolher (modelos-nucleo.js `arrumar`): o nome, as marcas, a ordem. */
async function modelosDeResposta(id, opcoes) { return modelos.arrumar(id, (await lerLista(id, opcoes)).itens); }
/** O que a empresa disse deste modelo na lista (null antes de ela ser lida): { contexto, entradas, ferramentas... }. */
function detalheDoModelo(id, modelo) {
  const lista = listas.get(id);
  return (lista && lista.itens.find((i) => i.id === modelo)) || null;
}

/**
 * O que um pedido a esta IA leva (nucleoDasIas.js): o endereço oficial, a chave no cabeçalho, o formato e os limites
 * deste modelo, pelo que a empresa disse dele na lista (quando ela já foi lida) ou pela tabela.
 */
function presetDe(id, modelo, chave) {
  const ia = info(id);
  const detalhe = detalheDoModelo(id, modelo);
  return {
    ia, modelo, rotulo: id, onde: new URL(baseDe(id)).host, urls: enderecosDe(id), formato: formatoDoModelo(id, modelo),
    cabecalhoDaChave: cabecalhoDaChave(ia, chave), cabecalhos: ia.cabecalhos,
    maxTokens: ia.maxTokens, campoMaxTokens: ia.campoMaxTokens, ctxTokens: (detalhe && detalhe.contexto) || ia.contexto,
    opcoesDeStream: ia.opcoesDeStream, devolverRaciocinio: ia.devolverRaciocinio,
    imagens: veImagens(id, modelo), avisoImagem: `o ${ia.nome} não recebe imagens por aqui`,
    semFerramentas: Boolean(detalhe && detalhe.ferramentas === false),
  };
}
/** Este modelo vê imagens? (o que a empresa disse dele; sem a lista, o que a tabela diz da empresa) */
function veImagens(id, modelo) {
  const ia = info(id);
  const detalhe = detalheDoModelo(id, modelo);
  return detalhe && detalhe.entradas ? detalhe.entradas.includes('image') : ia.formato === 'anthropic' || ia.imagens !== false;
}

/**
 * Confere uma chave ANTES de guardar, sem gastar crédito: lê a lista de modelos com ela (o OpenRouter mostra a
 * lista a qualquer um, então ele confere em GET /key). Devolve { ok, motivo, modelos?, recusada?, rede? }:
 * - ok: a empresa aceitou a chave (`modelos` = quantos ela enxerga, quando veio a lista);
 * - recusada: a empresa disse que a chave não vale (401): não guarde;
 * - qualquer outro problema (sem internet, 403, 429, crédito, um endereço que não respondeu, uma lista pública): não deu
 *   para conferir, e `motivo` diz por quê (quem chama guarda com um aviso).
 * Nunca guarda nada nem a lista (a chave ainda não é a da pessoa), e nenhum texto repete a chave.
 */
async function conferirChave(id, chave, { fetchFn = fetch, signal } = {}) {
  const ia = info(id);
  if (!ia) return { ok: false, recusada: true, motivo: 'IA desconhecida.' };
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, recusada: true, motivo: problema };
  const c = comoTexto(chave).trim();
  try {
    const lista = await pedirConferencia(id, c, { fetchFn, signal });
    if (!lista) return { ok: true, motivo: `o ${ia.nome} aceitou a chave.` };
    if (lista.publica) return { ok: false, publica: true, motivo: `${ia.nome}: ${LISTA_PUBLICA}.` };
    const { nomes } = lista;
    return { ok: true, modelos: nomes.length, motivo: `o ${ia.nome} aceitou a chave (${nomes.length} ${nomes.length === 1 ? 'modelo' : 'modelos'} na lista).` };
  } catch (err) {
    if (signal && signal.aborted) throw err;
    const motivo = comoTexto(err && err.message) || `${ia.nome}: não deu para conferir.`;
    if (err && err.chaveRecusada) return { ok: false, recusada: true, motivo };
    return { ok: false, motivo, ...(err && err.rede ? { rede: true } : {}) };
  }
}

/**
 * Confere a chave que a IA usa HOJE (a guardada, ou a da variável do ambiente), sem gastar crédito: a mesma conferência
 * de antes de guardar (o OpenRouter em GET /key, as outras pela lista de modelos), e a lista nova entra no guardado (a
 * chave já é a da pessoa). Para o "gemini-code ia testar" e o "Testar tudo". Devolve
 * { ok, motivo, origem, nomes?, semChave?, recusada?, rede?, status? } (`nomes` só quando veio a lista; `motivo` sempre
 * começa com o nome da IA e nunca repete a chave). Nunca lança, a não ser num "Parar" (o `signal`).
 */
async function testarChave(id, { cfg = loadConfig(), fetchFn = fetch, signal } = {}) {
  const ia = info(id);
  if (!ia) return { ok: false, origem: null, motivo: 'IA desconhecida.' };
  const { chave, origem } = chaveCom(id, cfg);
  if (!chave) return { ok: false, origem, semChave: true, motivo: `${ia.nome}: sem chave (guarde com: gemini-code ia chave ${id}).` };
  const problema = problemaNaChave(id, chave);
  if (problema) return { ok: false, origem, recusada: true, motivo: `${ia.nome}: ${problema}` };
  try {
    const lista = await pedirConferencia(id, chave, { fetchFn, signal });
    if (!lista) return { ok: true, origem, motivo: `${ia.nome}: a chave vale (conferida em ${new URL(baseDe(id)).host}).` };
    listas.set(id, { em: Date.now(), nomes: lista.nomes, itens: lista.itens });
    const { nomes } = lista;
    if (lista.publica) return { ok: true, publica: true, origem, nomes, motivo: `${ia.nome}: a lista abriu (${nomes.length} modelos), mas não prova a chave: ${LISTA_PUBLICA}.` };
    return { ok: true, origem, nomes, motivo: `${ia.nome}: a chave vale (${nomes.length} ${nomes.length === 1 ? 'modelo' : 'modelos'} na lista).` };
  } catch (err) {
    if (signal && signal.aborted) throw err;
    const texto = comoTexto(err && err.message) || 'não deu para conferir.';
    // "não consegui falar com HOST" vem sem o nome: com várias IAs na tela, cada linha diz de quem é
    const motivo = texto.startsWith(`${ia.nome}: `) ? texto : `${ia.nome}: ${texto}`;
    return {
      ok: false, origem, motivo,
      ...(err && err.chaveRecusada ? { recusada: true } : {}), ...(err && err.rede ? { rede: true } : {}),
      ...(err && Number.isInteger(err.status) && err.status ? { status: err.status } : {}),
    };
  }
}

/**
 * O modelo de conversa mais novo da lista, para as IAs sem nome fixo (os nomes mudam a cada versão): o de uso geral da
 * empresa (`preferidos`, na ordem) e, quando a lista não tem nenhum deles, o primeiro de resposta. '' = nenhum.
 */
function escolherDaLista(id, lista) {
  const ia = info(id);
  if (!ia || !ia.lista) return '';
  const itens = (Array.isArray(lista) ? lista : []).map((x) => (typeof x === 'string' ? modelos.ler({ id: x }) : x)).filter(Boolean);
  const nomes = modelos.arrumar(id, itens).filter((x) => !x.datado && !x.semFerramentas).map((x) => x.id);
  const estaveis = nomes.filter((n) => !modelos.partesDoNome(n).previa);
  for (const re of ia.preferidos || []) {
    const servem = estaveis.filter((n) => re.test(n)); // já vêm do mais novo para o mais antigo
    if (servem.length) return servem.sort((a, b) => modelos.versao(b) - modelos.versao(a) || a.length - b.length)[0];
  }
  // as que têm um nome certo para procurar não chutam: sem ele, a pessoa escolhe
  return ia.lista === 'geral' ? estaveis[0] || nomes[0] || '' : '';
}

/**
 * O modelo para um pedido: o escolhido pela pessoa, o padrão da tabela ou o mais novo da lista da chave. Lança um
 * erro claro quando a lista não tem nenhum que sirva (a pessoa escolhe com gemini-code ia modelo).
 */
async function resolverModelo(id, { cfg = loadConfig(), fetchFn, signal } = {}) {
  const configurado = modeloConfigurado(id, cfg);
  if (configurado) return configurado;
  const { itens } = await lerLista(id, { cfg, fetchFn, signal });
  const escolhido = escolherDaLista(id, itens);
  if (escolhido) return escolhido;
  throw new Error(`${IAS[id].nome}: não achei um modelo de conversa na lista da chave. Veja a lista com: gemini-code ia modelos ${id}; escolha com: gemini-code ia modelo ${id} NOME`);
}

/** Uma linha por IA para a pessoa (sem chave nenhuma): nome, se tem chave e de onde, o modelo e se é a que responde. */
function resumo(cfg = loadConfig()) {
  const emUso = iaEmUso(cfg);
  return IDS.map((id) => {
    const ia = IAS[id];
    const { origem } = chaveCom(id, cfg);
    return {
      id, nome: ia.nome, empresa: ia.empresa,
      chave: origem === 'guardada' ? 'guardada' : origem === 'ambiente' ? `do ambiente (${ia.ambiente})` : 'sem chave',
      temChave: Boolean(origem),
      modelo: modeloConfigurado(id, cfg) || '(o mais novo da lista da chave)',
      emUso: emUso === id,
      ondePegar: ia.ondePegar,
    };
  });
}

/** As chaves desta tabela que estão em uso (guardadas ou do ambiente), para a máscara das saídas. */
function chavesParaMascarar(cfg = loadConfig()) {
  const lista = [];
  for (const id of IDS) {
    const { chave } = chaveCom(id, cfg);
    if (chave) lista.push({ nome: IAS[id].ambiente, valor: chave });
  }
  return lista;
}

module.exports = {
  IAS, IDS, USO_DOS_IDS, APELIDOS, CHAVE_OK, MODELO_OK, existe, info, rotulo, rotuloCurto, idDe, baseDe, chaveDe, chaveCom, modeloConfigurado, pareceChave, problemaNaChave,
  normalizarChave, guardarChave, apagarChave, guardarModelo, iaEmUso, nuvem, dependeDoGemini, listarModelos, modelosDeResposta, catalogoPublico, detalheDoModelo,
  enderecosDe, formatoDoModelo, cabecalhoDaChave, presetDe, veImagens, conferirChave,
  testarChave, escolherDaLista, resolverModelo, resumo, chavesParaMascarar, esquecerListas,
  _testes: {
    definir({ bases = null } = {}) { testes.bases = bases; },
    esquecer() { testes.bases = null; listas.clear(); },
  },
};
