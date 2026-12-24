// src/config.js
// Guarda e lê a configuração do usuário em ~/.gemini-code/config.json
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const ConfigManager = require('../config-manager');

/**
 * v0.49.2: a pasta do usuário, sempre um caminho absoluto. Com `HOME` vazio (ou relativo), o `os.homedir()` devolve
 * '' e a `.gemini-code` — com a config e a chave da API — ia parar na PASTA ATUAL (num projeto, pronta para um commit).
 * Agora: o HOME quando é absoluto; senão a pasta do usuário no sistema; em último caso, uma pasta só dele no /tmp.
 */
function pastaDoUsuario() {
  const h = os.homedir();
  if (h && path.isAbsolute(h)) return h;
  try {
    const u = os.userInfo().homedir;
    if (u && path.isAbsolute(u)) return u;
  } catch { /* sem conta no sistema (contêiner sem passwd) */ }
  let id = 'usuario';
  try { id = String(os.userInfo().uid); } catch { /* idem */ }
  return path.join(os.tmpdir(), `gemini-code-home-${id}`);
}

const HOME_DIR = path.join(pastaDoUsuario(), '.gemini-code');
const CONFIG_PATH = path.join(HOME_DIR, 'config.json');
const MCP_PATH = path.join(HOME_DIR, 'mcp.json');
const SKILLS_DIR = path.join(HOME_DIR, 'skills');
const AGENTS_DIR = path.join(HOME_DIR, 'agents');
const WORKFLOWS_DIR = path.join(HOME_DIR, 'workflows');
const HISTORY_DIR = path.join(HOME_DIR, 'history');
const HOOKS_PATH = path.join(HOME_DIR, 'hooks.json');
const COWORK_TOKEN_PATH = path.join(HOME_DIR, 'cowork-token.txt');
const ROUTINE_API_TOKEN_PATH = path.join(HOME_DIR, 'routine-api-token.txt');
// v0.102.1: auditoria local mínima (data, tipo e contagem; sem IP, credenciais ou conteúdo).
const SECURITY_EVENTS_PATH = path.join(HOME_DIR, 'eventos-seguranca.jsonl');
// v0.102.2: hash scrypt do login web; nunca contém a senha em texto puro.
const WEB_AUTH_PATH = path.join(HOME_DIR, 'web-auth.json');
const TRUST_PATH = path.join(HOME_DIR, 'confianca.json'); // v0.41.0: src/trust.js
const ALIADOS_DIR = path.join(HOME_DIR, 'aliados'); // v0.42.0: agentes pessoais (src/personalAgents.js)
const ROUTINES_PATH = path.join(HOME_DIR, 'routines.json'); // v0.44.0: em PROTECTED_PATHS (rotinas de agente)
// v0.46.0: dados de saúde (src/saude.js) — pessoais e sensíveis: só pelas ferramentas saude_*, nunca por read_file etc.
const SAUDE_DIR = path.join(HOME_DIR, 'saude');
const SAUDE_PATH = path.join(SAUDE_DIR, 'saude.json');
// v0.47.0: credenciais das redes sociais (src/redes.js): tokens, senhas de app, URL de webhook. Pasta inteira, para
// cobrir também os temporários da gravação (redes.json.tmp-PID).
const REDES_DIR = path.join(HOME_DIR, 'redes');
const REDES_PATH = path.join(REDES_DIR, 'redes.json');
// v0.58.0: a proteção do celular (src/protecao): os apps em que a pessoa confia. Um app nessa lista não é avisado
// nem neutralizado pela vigilância — se o modelo gravasse aqui, tiraria um app perigoso da vista.
const PROTECAO_PATH = path.join(HOME_DIR, 'protecao.json');
// v0.59.0: o site aberto agora (porta, a chave desta execução e o pid; src/siteComando.js), para o atalho do app e o
// "gemini-code design" abrirem a página no site que já está rodando. Guarda a chave do site: o modelo não lê nem grava.
const SITE_ABERTO_PATH = path.join(HOME_DIR, 'site-aberto.json');
// v0.64.0: a trava do serviço de rotinas (um só por vez: o pid e desde quando). Em PROTECTED_PATHS: gravada pelo
// modelo, impediria o serviço de ligar, ou faria um serviço achar que outro assumiu
const SERVICO_ROTINAS_PATH = path.join(HOME_DIR, 'rotinas-servico.json');
// v0.107.0: o Gemini Code como programa do computador (src/pc/app.js e src/pc/atalhos.js): os desenhos dos ícones, e a pasta
// e o PATH com que ele abre. Em PROTECTED_DIRS: uma pasta plantada no PATH trocaria o "git" ou o "node" que a IA chama
const APP_DIR = path.join(HOME_DIR, 'app');
// v0.60.0: o antivírus (src/antivirus): a chave do VirusTotal da pessoa (credencial) e a quarentena (os arquivos
// isolados: o modelo não lê nem grava ali — nem soltaria um vírus, nem leria o conteúdo dele).
const VIRUSTOTAL_PATH = path.join(HOME_DIR, 'virustotal-chave.txt');
const QUARENTENA_DIR = path.join(HOME_DIR, 'quarentena');
// v0.62.0: a Bíblia (src/biblia): os textos instalados (o modelo não grava: plantaria um "versículo" falso que o
// professor citaria depois) e o que é pessoal — o plano de leitura e os favoritos (prática religiosa é dado sensível:
// o modelo nem lê pelas ferramentas de arquivo; só pela ferramenta biblia_plano, que é sob demanda).
const BIBLIA_DIR = path.join(HOME_DIR, 'biblia');
const BIBLIA_PESSOAL_DIR = path.join(BIBLIA_DIR, 'pessoal');
// v0.63.0: as automações por nós (src/automacoes): cada uma define o que roda sozinho no horário (um agente, um site,
// um aparelho) — como o routines.json, só a pessoa grava (pela página, pelo comando); a IA só propõe.
const AUTOMACOES_DIR = path.join(HOME_DIR, 'automacoes');
// v0.65.0: as conversas do site (como no ChatGPT). Protegida (o modelo plantaria uma conversa falsa, que voltaria inteira
// para o contexto ao reabrir) e secreta (são as conversas da pessoa: as ferramentas de arquivo não leem)
const CONVERSAS_DIR = path.join(HOME_DIR, 'conversas');
// v0.66.0: o registro do modo treino (os treinos feitos: dia, grupo, minutos e PSE). Protegido (uma carga falsa plantada
// mudaria quanto o time treina — e o ACWR fala de risco de lesão) e secreto (é dado das pessoas do time, às vezes
// crianças): a IA lê só pela ferramenta futebol e anota só com o "sim" da pessoa.
const TREINOS_DIR = path.join(HOME_DIR, 'treinos');
// v0.68.0: a conta Google (src/google): o cliente OAuth da pessoa (com a chave secreta dele) e os tokens do Gmail, da
// Agenda e das Tarefas. Pasta inteira (cobre os temporários da gravação): protegida (um token plantado ligaria outra
// conta) e secreta (o token dá os e-mails da pessoa).
const GOOGLE_DIR = path.join(HOME_DIR, 'google');
const GOOGLE_PATH = path.join(GOOGLE_DIR, 'google.json');
// v0.75.0: o cofre de segredos (src/cofre.js): as chaves dos projetos da pessoa (a do MongoDB, as de APIs, as senhas de
// banco), cifradas. Pasta inteira (o cofre, a chave deste aparelho e os temporários da gravação): protegida (um cofre
// plantado trocaria a chave que um comando recebe) e secreta (as ferramentas de arquivo da IA nem leem).
const COFRE_DIR = path.join(HOME_DIR, 'segredos');
// v0.103.0: as câmeras IP (src/cameras): o cadastro (endereços, caminhos e os NOMES dos segredos do cofre) e o
// histórico de eventos (o que a IA viu, com a hora). Protegida (um cadastro plantado mandaria a captura para outra
// câmera ou outro segredo) e secreta (o histórico conta quem passou e quando).
const CAMERAS_DIR = path.join(HOME_DIR, 'cameras');
// v0.104.0: o modo zap (src/zap): a sessão do WhatsApp (as chaves do aparelho conectado), as regras (quem recebe
// resposta), o histórico do que foi enviado e a biblioteca Baileys instalada. Protegida (regras plantadas mandariam
// respostas para qualquer um; uma biblioteca plantada rodaria no próximo "zap conectar") e secreta (a sessão é a
// conta do WhatsApp; o histórico, conversas de outras pessoas).
const ZAP_DIR = path.join(HOME_DIR, 'zap');
// v0.104.0: "Minha voz" (a cópia da própria voz pela ElevenLabs): o id da voz e a gravação da autorização
const VOZ_DIR = path.join(HOME_DIR, 'voz');
// v0.107.0: o que a IA aprendeu sozinha (src/aprender.js). Protegida (uma anotação plantada entraria no prompt de toda
// conversa) e secreta (conta o jeito e os projetos da pessoa)
const APRENDIZADO_DIR = path.join(HOME_DIR, 'aprendizado');

// Arquivos que o modelo nunca pode gravar sozinho (write_file/edit_file) e que
// forçam confirmação no run_shell. Cada um, se reescrito, dá ao modelo mais
// poder do que ele já tem: config.json desliga confirmShell; mcp.json e
// hooks.json definem comandos que rodam sem confirmação; os tokens liberam o
// agente para quem estiver na rede. O .bak é restaurado automaticamente se o
// config.json sumir (ver config-manager.js). confianca.json decide se instruções
// de um repositório entram no prompt (o modelo não pode se dar confiança).
// mcp.json.bak/.tmp: cópia e arquivo temporário do `gemini-code mcp add` (src/mcpPresets.js).
const PROTECTED_PATHS = Object.freeze([
  CONFIG_PATH,
  `${CONFIG_PATH}.bak`,
  `${CONFIG_PATH}.tmp`,
  MCP_PATH,
  `${MCP_PATH}.bak`,
  `${MCP_PATH}.tmp`,
  HOOKS_PATH,
  COWORK_TOKEN_PATH,
  ROUTINE_API_TOKEN_PATH,
  SECURITY_EVENTS_PATH,
  `${SECURITY_EVENTS_PATH}.1`,
  `${SECURITY_EVENTS_PATH}.tmp`,
  WEB_AUTH_PATH,
  `${WEB_AUTH_PATH}.tmp`,
  TRUST_PATH,
  // v0.44.0: uma rotina pode rodar o agente sozinho, com o pedido e as ferramentas escritos aqui. Se o modelo
  // gravasse este arquivo, agendaria a si mesmo para depois, sem ninguém olhando.
  ROUTINES_PATH,
  // v0.58.0: os apps confiáveis da proteção do celular (um app ali some dos avisos e da vigilância)
  PROTECAO_PATH,
  // v0.59.0: o site aberto (um registro falso mandaria o atalho abrir outra porta)
  SITE_ABERTO_PATH,
  `${SITE_ABERTO_PATH}.tmp`,
  // v0.60.0: a chave do VirusTotal
  VIRUSTOTAL_PATH,
  `${VIRUSTOTAL_PATH}.tmp`,
  // v0.64.0: a trava do serviço de rotinas
  SERVICO_ROTINAS_PATH,
]);

// v0.42.0: pastas inteiras que o modelo não grava. Cada agente pessoal (aliados/<nome>/) guarda as
// instruções e as ferramentas que ele recebe, a memória que entra no prompt de toda conversa com ele
// e o histórico. Se o modelo pudesse gravar ali, plantaria instruções ou se daria ferramentas para as
// próximas sessões; a memória só muda pela ferramenta memory_save (que pergunta ao usuário por padrão).
// v0.60.0: + a quarentena do antivírus (soltar um arquivo isolado só pelo comando, que pergunta).
// v0.62.0: + a Bíblia inteira (os textos e o pessoal).
// v0.63.0: + as automações. v0.65.0: + as conversas do site. v0.66.0: + o registro do modo treino.
// v0.68.0: + a conta Google. v0.75.0: + o cofre de segredos.
const PROTECTED_DIRS = Object.freeze([ALIADOS_DIR, SAUDE_DIR, REDES_DIR, QUARENTENA_DIR, BIBLIA_DIR, AUTOMACOES_DIR, CONVERSAS_DIR, TREINOS_DIR, GOOGLE_DIR, COFRE_DIR, CAMERAS_DIR, ZAP_DIR, VOZ_DIR, APRENDIZADO_DIR, APP_DIR]);

// v0.46.0: pastas inteiras que o modelo nem LÊ pelas ferramentas de arquivo (read_file, search_files, read_skill,
// imagem): dados de saúde. O aliado de saúde lê pelas ferramentas saude_*, que só existem para ele.
// v0.47.0: e as credenciais das redes sociais — o modelo publica pela ferramenta "redes", que nunca devolve um token.
// v0.60.0: + a quarentena (o conteúdo de um arquivo isolado não vai para o modelo).
// v0.62.0: + o pessoal da Bíblia (o plano de leitura e os favoritos). v0.65.0: + as conversas. v0.66.0: + os treinos.
// v0.68.0: + a conta Google (a chave secreta do cliente e os tokens). v0.75.0: + o cofre de segredos.
const SECRET_DIRS = Object.freeze([SAUDE_DIR, REDES_DIR, QUARENTENA_DIR, BIBLIA_PESSOAL_DIR, CONVERSAS_DIR, TREINOS_DIR, GOOGLE_DIR, COFRE_DIR, CAMERAS_DIR, ZAP_DIR, VOZ_DIR, APRENDIZADO_DIR]);

// v0.41.0: destes o modelo nem LÊ (read_file, search_files, read_skill): guardam a API
// key em texto puro, segredos de servidores MCP ou tokens que dão o agente inteiro pela
// rede. Antes a sessão de convidado lia o cowork-token.txt e virava dona pelo cowork.
const SECRET_PATHS = Object.freeze([
  CONFIG_PATH,
  `${CONFIG_PATH}.bak`,
  `${CONFIG_PATH}.tmp`,
  MCP_PATH,
  `${MCP_PATH}.bak`,
  `${MCP_PATH}.tmp`,
  COWORK_TOKEN_PATH,
  ROUTINE_API_TOKEN_PATH,
  SECURITY_EVENTS_PATH,
  `${SECURITY_EVENTS_PATH}.1`,
  `${SECURITY_EVENTS_PATH}.tmp`,
  WEB_AUTH_PATH,
  `${WEB_AUTH_PATH}.tmp`,
  // v0.59.0: a chave do site aberto (dá a conversa com o agente pelo navegador)
  SITE_ABERTO_PATH,
  `${SITE_ABERTO_PATH}.tmp`,
  // v0.60.0: a chave do VirusTotal
  VIRUSTOTAL_PATH,
  `${VIRUSTOTAL_PATH}.tmp`,
]);

// Versão do formato do config.json. v2: config parou de gravar todos os padrões
// em disco (ver migrarConfig). v3: 'gemini-2.5-flash' também virou padrão
// antigo (404 "no longer available to new users"). v4: o mesmo vale pro
// `fastModel` gravado em disco (usado por "design"). v6 (v0.94.0): o antigo padrão
// de imagem gemini-2.5-flash-image (sai do ar em 15/03/2027) vira o automático.
const CONFIG_VERSION = 6;

const DEFAULT_CONFIG = {
  apiKey: process.env.GEMINI_API_KEY || '',
  // Padrão precisa funcionar pra quem NÃO tem billing (o caso comum) e pra
  // contas novas. Histórico de padrões que quebraram: 'gemini-3.1-pro-preview'
  // (sem tier gratuito, 429 "limit: 0"); 'gemini-2.5-pro' (só pago desde
  // abr/2026, segundo fontes públicas); 'gemini-2.5-flash' (404: "no longer
  // available to new users", o próprio Google manda migrar pro 3.6 Flash).
  // Quem quiser um modelo "pro": gemini-code config set-model NOME
  model: 'gemini-3.6-flash',
  fastModel: 'gemini-3.6-flash',
  // Modelo reserva usado se o principal ficar indisponível (503). Vazio = desligado.
  // Descubra os nomes válidos pra sua chave com: gemini-code modelos gemini
  fallbackModel: '',
  // v0.94.0: '' = o automático, o melhor Nano Banana que a chave enxerga (src/modelosDeMidia.js); um nome fixa o modelo.
  // imagemTamanho: 512, 1K, 2K, 4K, 8K (só o Nano Banana 3) ou MAX; imagemQualidade: rapida, normal ou maxima (pensa mais)
  imageModel: '',
  imagemTamanho: '2K',
  imagemQualidade: 'normal',
  confirmShell: true,
  // v0.52.0: modo até terminar — o chat e o modo site começam com ele ligado (o agente só para quando terminar)
  modoAteTerminar: false,
  // v0.73.0: a segurança da conversa (src/seguranca.js). segurancaConversa: os filtros do Gemini ('padrao', 'familia'
  // ou 'desligada'); filtroPalavroes: o que aparece no terminal e no site sai sem palavrão
  segurancaConversa: 'padrao',
  filtroPalavroes: true,
  // v0.73.0: o modelo do modo Ultra ('' = o "pro" mais novo que a chave enxerga; src/ultra.js). v0.107.0: também um modelo
  // de outra IA (ID:MODELO) ou um local; a lista e a troca: gemini-code modelos ultra
  modeloUltra: '',
  // v0.74.0: o "Melhorar o pedido" (src/melhorarPedido.js): ligado, um pedido de criar algo (v0.107.0: só ele; as
  // perguntas vão direto) fica mais claro antes de ir
  melhorarPedido: true,
  // v0.107.0: a voz com que o gemini-code fala (gemini-code voice usar NOME; '' = a melhor em português) e a velocidade (0.5 a 2)
  vozDoComputador: '',
  velocidadeDaVoz: 1,
  // v0.107.0: o tamanho da resposta no chat, no site e na voz ('curta', 'normal' = na medida, ou 'completa';
  // src/site/publico/resposta-nucleo.js)
  tamanhoResposta: 'normal',
  // v0.45.0: sandbox do run_shell (src/sandbox.js, Linux com bubblewrap). 'auto': comando que roda sem você
  // aprovar na hora (confirmShell:false, regra "permitir", rotina) roda isolado; 'sempre': todos; 'off': nenhum.
  // shellSandboxRede: a sandbox tem internet? pastasGravaveis: pastas além do projeto onde o agente grava sem
  // perguntar (write_file e sandbox). confirmarForaDoProjeto: write_file/edit_file perguntam antes de gravar fora.
  shellSandbox: 'auto',
  shellSandboxRede: false,
  pastasGravaveis: [],
  confirmarForaDoProjeto: true,
  // v0.41.0: regras FERRAMENTA(PADRÃO); "negar" bloqueia sempre, "permitir" dispensa a confirmação de
  // comandos simples do run_shell. Ver src/permissions.js e "gemini-code config regras".
  permissoes: { permitir: [], negar: [] },
  // v0.41.0: 'perguntar' = o chat pergunta uma vez por pasta se confia nas instruções do projeto
  // (AGENTS.md, CLAUDE.md...); 'sempre' = carrega sem perguntar (comportamento antigo). Ver src/trust.js.
  confiancaProjeto: 'perguntar',
  shellTimeoutMs: 120000,
  coworkPort: 8765,
  // Item 4 da revisão: streaming da resposta de texto (via SSE) em modos
  // interativos, pra não deixar o usuário olhando o cursor parado 10-30s.
  // Desative com "gemini-code config show" + editar config.json se preferir
  // o comportamento antigo (resposta só sai inteira no final).
  enableStreaming: true,
  // Permite usar o modelo local automaticamente quando a chave online não foi configurada.
  codeIaAuto: true,
  // Fotos automáticas do projeto (git, referência escondida) a cada turno do chat — ver src/snapshots.js. Desligue com false.
  autoGit: true,
  // --- Custo (v0.15.0) ---
  // maxTokensSessao: teto de tokens do Gemini por sessão do chat/processo (0 = sem limite). Local não conta.
  maxTokensSessao: 0,
  // esperarCotaSegundos (v0.30.0): se o Gemini responder 429 pedindo para aguardar até N segundos (cota por minuto), espera e repete UMA vez. 0 = desligado (padrão). Máx. 300.
  esperarCotaSegundos: 0,
  // prazoSilencioSegundos (v0.104.0): quanto tempo o Gemini pode ficar sem mandar nada (antes ou no meio da resposta) até o pedido virar o erro "a conexão pode ter caído". 30 a 900; padrão 180.
  prazoSilencioSegundos: 180,
  // avisarAoTerminar (v0.110.0): no chat do terminal, uma resposta que levou este tanto de segundos (ou mais) toca o sino do terminal quando termina: no Termux o celular vibra, no PC o som ou a barra piscando. 0 desliga; padrão 10.
  avisarAoTerminar: 10,
  // confirmarEscrita: true liga o /passo já ao abrir o chat (prévia + s/n/t antes de cada write_file/edit_file). Ver src/stepApproval.js.
  confirmarEscrita: false,
  // autoCompactTokens: no chat, se o contexto da última chamada passou disso, roda /compact sozinho (grátis) antes do próximo turno. 0 desliga.
  autoCompactTokens: 60000,
  // v0.41.0: dentro de um pedido longo (muitas ferramentas seguidas), acima disto (caracteres do histórico)
  // os resultados de ferramenta antigos viram um aviso curto; os 6 mais recentes ficam inteiros. 0 desliga.
  contextoMaxChars: 300000,
  // --- Modelos locais/online ---
  // 'hybrid' usa llama.cpp local e, se houver chave, Gemini para pedidos mais complexos.
  // O local funciona sem internet depois de baixar um GGUF. Não requer Ollama.
  provider: 'hybrid',
  // v0.39.0: modo solo — o code-ia roda sozinho, sem nenhuma outra IA por trás (ver src/solo.js). Liga com: gemini-code solo on
  modoSolo: false,
  llamaCppUrl: 'http://127.0.0.1:8080',
  llamaCppModel: 'local-model',
  // Caminho opcional para um GGUF local. Vazio mantém a localização histórica.
  llamaCppModelPath: '',
  // Projetor multimodal GGUF opcional (--mmproj). Com ele, modelos de visão locais recebem imagens offline.
  llamaCppMmprojPath: '',
  llamaCppTemperature: 0.4,
  llamaCppMaxTokens: 1024,
  // v0.37.0: tamanho de contexto do llama-server (tokens). DEVE bater com o --ctx-size do servidor (android/start-llama-server.sh usa 4096).
  llamaCppCtx: 4096,
  // v0.37.0: tempo máximo (ms) sem receber NENHUM dado do llama-server antes de desistir (celular lento no 1º token).
  llamaCppTimeoutMs: 180000,
  // v0.37.0: se o servidor local estiver desligado, sobe sozinho (só vale para endereço local). `gemini-code llamacpp start` faz à mão.
  llamaCppAutoStart: false,
  // Compatibilidade: opcionalmente ainda aceita uma instalação Ollama antiga.
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen3:4b-instruct',
  ollamaNumCtx: 8192,
  ollamaKeepAlive: '10m',
  ollamaTemperature: 0.6,
  hybridComplexityChars: 600, // pedido maior que isso vai pra nuvem no modo hybrid
  // --- v0.41.0: API compatível com OpenAI COM chave (OpenRouter, OpenAI, DeepSeek, Groq...) ---
  // Para usar os mesmos modelos fortes dos outros agentes. provider 'openai' usa sempre; hybridCloud 'openai'
  // usa no lugar do Gemini como lado nuvem do modo hybrid. A chave fica aqui (0600, ilegível pelo modelo) ou
  // em GEMINI_CODE_OPENAI_KEY.
  openaiBaseUrl: 'https://openrouter.ai/api/v1',
  openaiModel: '',
  openaiApiKey: '',
  openaiCtx: 128000, // contexto do modelo escolhido (tokens); só acima disso o histórico é podado
  openaiMaxTokens: 8192,
  hybridCloud: 'gemini',
  // --- v0.41.0: web_fetch ---
  confirmWeb: true, // pergunta antes de cada acesso; domínios abaixo não perguntam
  webDominiosPermitidos: [],
  // Orçamento (em caracteres) do conhecimento fixo injetado no prompt — ver src/knowledge.js
  knowledgeMaxChars: 10000,
  // v0.43.0: ADB — controlar aparelhos Android do próprio usuário (TV, celular) por USB ou Wi-Fi.
  // adbPath: caminho do executável adb; adbSerial: aparelho padrão (-s); adbPorta: porta do adb por rede
  // (connect/tcpip); adbConfirm: pergunta antes de cada ação que muda o aparelho (como confirmShell).
  // Ferramenta em src/tools/adbTools.js; comando "gemini-code adb".
  adbPath: 'adb',
  adbSerial: '',
  adbPorta: 5555,
  adbConfirm: true,
  // v0.44.0: navegador do agente (ferramenta "browser", src/navegador.js). navegadorPath: Chrome/Chromium/Edge
  // (vazio = procura sozinho); navegadorPermitirLocal: deixa abrir 127.0.0.1/localhost (testar o próprio app) —
  // o resto da rede local continua bloqueado. Sites novos seguem confirmWeb/webDominiosPermitidos.
  navegadorPath: '',
  navegadorPermitirLocal: false,
  // v0.46.0: confirmarMidia — a ferramenta imagem/vídeo pergunta antes de gerar com IA (gasta a cota da chave).
  // ferramentasExtras — ferramentas "sob demanda" (saude_*, compras, camera, video) ligadas também no chat comum.
  confirmarMidia: true,
  ferramentasExtras: [],
  // v0.42.0: orçamento por mensagem dos trechos da base de conhecimento de um agente pessoal (src/personalAgents.js)
  aliadosConhecimentoMaxChars: 8000,
};

// v0.94.0: o padrão antigo de imagem (o config gravava todos os padrões até a v2)
const IMAGEM_PADRAO_ANTIGO = 'gemini-2.5-flash-image';
// Padrões antigos de `model` que versões anteriores gravaram em disco.
const MODELOS_PADRAO_ANTIGOS = ['gemini-3.1-pro-preview', 'gemini-2.5-pro', 'gemini-2.5-flash'];
const FAST_MODELOS_PADRAO_ANTIGOS = ['gemini-2.5-flash', 'gemini-2.0-flash'];

/**
 * Bug (set/2026): na primeira execução o config gravava o objeto DEFAULT_CONFIG
 * inteiro em ~/.gemini-code/config.json, e loadConfig() faz
 * { ...DEFAULT_CONFIG, ...onDisk } — o que está no disco sempre vence. Então
 * qualquer mudança de padrão no código (ex.: trocar o modelo que dava 429)
 * NUNCA chegava a quem já tinha rodado uma versão antiga: continuava com o
 * modelo velho pra sempre, tomando 429/"sem cota" mesmo com crédito.
 *
 * Migração (roda uma vez por versão, config com configVersion < atual): se `model` ainda é
 * um padrão antigo, some do arquivo pra voltar a valer o padrão atual.
 * Retorna { config, mudou, avisos }.
 */
function migrarConfig(onDisk) {
  if ((onDisk.configVersion || 1) >= CONFIG_VERSION) {
    return { config: onDisk, mudou: false, avisos: [] };
  }
  const config = { ...onDisk, configVersion: CONFIG_VERSION };
  const avisos = [];
  if (MODELOS_PADRAO_ANTIGOS.includes(config.model)) {
    avisos.push(
      `[config] O modelo '${config.model}' era um padrão antigo gravado no seu config; ` +
      `agora usando '${DEFAULT_CONFIG.model}'. Pra escolher outro: gemini-code config set-model NOME`
    );
    delete config.model;
  }
  if (FAST_MODELOS_PADRAO_ANTIGOS.includes(config.fastModel)) {
    avisos.push(
      `[config] O fastModel '${config.fastModel}' era um padrão antigo gravado no seu config; ` +
      `agora usando '${DEFAULT_CONFIG.fastModel}'. Pra escolher outro: gemini-code config set-fast-model NOME`
    );
    delete config.fastModel;
  }
  if (Number(onDisk.configVersion || 1) < 6 && config.imageModel === IMAGEM_PADRAO_ANTIGO) {
    avisos.push(
      `[config] O modelo de imagem '${IMAGEM_PADRAO_ANTIGO}' era o padrão antigo (sai do ar em 15/03/2027); agora o ` +
      'gemini-code usa o melhor Nano Banana que a sua chave tiver. Pra fixar um: gemini-code config set-image-model NOME'
    );
    delete config.imageModel;
  }
  if (Number(onDisk.configVersion || 1) < 5 && config.provider === 'ollama') {
    config.provider = 'hybrid';
    avisos.push('[config] Provedor local migrado de Ollama para llama.cpp/hybrid; veja ANDROID_TERMUX.md.');
  }
  return { config, mudou: true, avisos };
}

const configManager = new ConfigManager(CONFIG_PATH);

function ensureDirs() {
  // 0o700 só vale para pasta criada agora; guarda chave de API e tokens.
  fs.mkdirSync(HOME_DIR, { recursive: true, mode: 0o700 });
  for (const dir of [SKILLS_DIR, AGENTS_DIR, WORKFLOWS_DIR, HISTORY_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// Item 5 do pedido de segurança (set/2026): se a apiKey estiver trancada
// (ver src/security.js), o config em disco NÃO tem mais o campo `apiKey` em
// texto puro — só `apiKeyLocked` (criptografado). Quem chama loadConfig()
// continua recebendo `apiKey` normalmente (todo o resto do código não
// precisa saber que existe um cadeado), mas só depois de um `unlock` bem
// sucedido nesta mesma sessão; sem isso, `apiKey` vem vazio, igual a quando
// nunca foi configurada.
function aplicarSessaoDesbloqueada(cfg) {
  if (cfg.apiKeyLocked && !cfg.apiKey) {
    try {
      const { getSessionApiKey } = require('./security'); // lazy: evita ciclo com security.js
      const sessao = getSessionApiKey();
      if (sessao) return { ...cfg, apiKey: sessao };
    } catch { /* security.js indisponível: segue sem apiKey, mesmo comportamento de antes */ }
  }
  return cfg;
}

function loadConfig() {
  ensureDirs();
  const onDisk = configManager.load();
  if (onDisk) {
    const { config, mudou, avisos } = migrarConfig(onDisk);
    if (mudou) {
      for (const aviso of avisos) console.error(aviso);
      try { configManager.save(config); } catch { /* segue com o config em memória */ }
    }
    return aplicarSessaoDesbloqueada({ ...DEFAULT_CONFIG, ...config });
  }
  // nem principal nem backup existiam/eram válidos: cria do zero. Só grava o
  // que é do usuário (chave via env, se houver) — NÃO os padrões, senão eles
  // ficam congelados em disco (ver migrarConfig).
  const inicial = { configVersion: CONFIG_VERSION };
  if (process.env.GEMINI_API_KEY) inicial.apiKey = process.env.GEMINI_API_KEY;
  configManager.save(inicial);
  return aplicarSessaoDesbloqueada({ ...DEFAULT_CONFIG, ...inicial });
}

// v0.3.10: saveConfig mesclava em cima de loadConfig(), que devolve (1) todos os
// padrões e (2) a apiKey já DESTRANCADA da sessão. Consequências reais:
//  - depois de unlock(), qualquer saveConfig (ex.: setGuestPassphrase) gravava a
//    chave em TEXTO PURO no config.json, anulando o cadeado;
//  - todo `config set-*` congelava os ~20 padrões em disco, recriando o bug de
//    "padrão antigo preso" que migrarConfig existe para curar.
// Agora a mescla parte só do que o usuário já tem gravado.
function saveConfig(partial) {
  loadConfig(); // cria/migra o arquivo se preciso
  const noDisco = configManager.load() || { configVersion: CONFIG_VERSION };
  const merged = { ...noDisco, ...partial };
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  configManager.save(merged);
  return aplicarSessaoDesbloqueada({ ...DEFAULT_CONFIG, ...merged });
}

function loadMcpServers() {
  if (!fs.existsSync(MCP_PATH)) return {};
  try {
    // v0.92.0: só um objeto de servidores (um texto ou uma lista virava servidores "0", "1"... que falhavam ao subir)
    const s = JSON.parse(fs.readFileSync(MCP_PATH, 'utf8')).mcpServers;
    return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
  } catch {
    return {};
  }
}

module.exports = {
  pastaDoUsuario,
  HOME_DIR,
  CONFIG_PATH,
  MCP_PATH,
  SKILLS_DIR,
  AGENTS_DIR,
  WORKFLOWS_DIR,
  HISTORY_DIR,
  HOOKS_PATH,
  COWORK_TOKEN_PATH,
  ROUTINE_API_TOKEN_PATH,
  SECURITY_EVENTS_PATH,
  WEB_AUTH_PATH,
  TRUST_PATH,
  ALIADOS_DIR,
  ROUTINES_PATH,
  SAUDE_DIR,
  SAUDE_PATH,
  REDES_DIR,
  REDES_PATH,
  PROTECAO_PATH,
  SITE_ABERTO_PATH,
  SERVICO_ROTINAS_PATH,
  APP_DIR,
  VIRUSTOTAL_PATH,
  QUARENTENA_DIR,
  BIBLIA_DIR,
  BIBLIA_PESSOAL_DIR,
  AUTOMACOES_DIR,
  CONVERSAS_DIR,
  TREINOS_DIR,
  GOOGLE_DIR,
  COFRE_DIR,
  CAMERAS_DIR,
  ZAP_DIR,
  VOZ_DIR,
  APRENDIZADO_DIR,
  GOOGLE_PATH,
  PROTECTED_PATHS,
  PROTECTED_DIRS,
  SECRET_PATHS,
  SECRET_DIRS,
  DEFAULT_CONFIG,
  CONFIG_VERSION,
  migrarConfig,
  ensureDirs,
  loadConfig,
  saveConfig,
  loadMcpServers,
};
