#!/usr/bin/env node
// bin/gemini-code.js — ponto de entrada da CLI.
'use strict';

const path = require('path');
const fs = require('fs');
// v0.69.0: no Termux, se o Node achar que está em UTC, usa o fuso do Android (antes de qualquer conta com hora)
require('../src/fusoHorario').ajustarFuso();
// v0.70.0: preferência IPv4 automática no Termux, sem alterar redes de outros sistemas.
require('../src/redeTermux').ajustarDnsTermux();
// v0.107.0: no Windows, um programa chamado pelo nome (git, npm, adb) nunca sai da pasta atual (src/pc/sistema.js)
require('../src/pc/sistema').naoProcurarNaPastaAtual();
const chalk = require('../src/terminalColors');

const { loadConfig, saveConfig, SKILLS_DIR, AGENTS_DIR, WORKFLOWS_DIR, HISTORY_DIR } = require('../src/config');
const { getShared: getSharedReadline, ask, perguntarColando } = require('../src/ui/prompt');
const security = require('../src/security');
const configCommands = require('../src/configCommands');
const mcpPresets = require('../src/mcpPresets');
const PACKAGE_JSON = require('../package.json');

// v0.46.1: o agente (ferramentas, provedores, navegador, sandbox...) e o que depende dele só carregam quando o comando
// usa. Antes até "--version", "saude", "compras" e "config" carregavam 78 módulos do projeto (uns 50 ms a mais aqui;
// num celular com Termux, perto de meio segundo em CADA comando).
function sobDemanda(caminho) {
  let modulo = null;
  return new Proxy({}, { get: (_, nome) => (modulo || (modulo = require(caminho)))[nome] });
}
const runOnce = (...a) => require('../src/agent').runOnce(...a);
const runAgentFile = (...a) => require('../src/agents/runner').runAgentFile(...a);
const designTools = sobDemanda('../src/tools/designTools');
const mediaTools = sobDemanda('../src/tools/mediaTools');
const runLive = (...a) => require('../src/live/live').runLive(...a);
const { listSkills } = require('../src/skills/loader');
const toolsIndex = sobDemanda('../src/tools');
const agenda = require('../src/agenda');
const projetos = require('../src/projetos');
const routines = require('../src/routines');
const createRoutineRunner = (...a) => require('../src/routineRunner').createRoutineRunner(...a);
const backup = require('../src/tools/backup');
const sessions = require('../src/sessions');
const checkpoints = require('../src/checkpoints');
const rewind = require('../src/rewind');
const snapshots = require('../src/snapshots');
const hooks = require('../src/hooks');
const planMode = require('../src/planMode');
const usage = require('../src/usage');
const stepApproval = require('../src/stepApproval');
const workflowTools = sobDemanda('../src/tools/workflowTools');
const artifacts = require('../src/artifacts');
const agentProfiles = require('../src/agentProfiles');
const { compactar } = require('../src/compact');
const customCommands = require('../src/customCommands');
const todoTools = sobDemanda('../src/tools/todoTools');
const knowledgeModule = require('../src/knowledge');
const personalAgents = sobDemanda('../src/personalAgents');
const aliadosCommands = sobDemanda('../src/personalAgentCommands');
// v0.43.2: a resposta do modelo vai ao terminal sem sequências de controle (OSC 52, ESC[2J...).
const { paraTerminal } = require('../src/ui/textoSeguro');
// v0.107.0: a resposta da IA desenhada no terminal (negrito, listas, tabelas, contas), sem os sinais crus do Markdown
const respostaTerminal = require('../src/ui/respostaTerminal');
const desenhoDaResposta = (coluna = 0) => respostaTerminal.para(process.stdout, { cor: chalk.ativo, coluna });
const respostaInteira = (texto) => { const d = desenhoDaResposta(); return d.empurrar(paraTerminal(texto)) + d.fim(); };
/** A resposta escrita conforme chega (o run e a ciência): `opcoes` vão para o runOnce; `fim(texto)` escreve o que faltou. */
function respostaAosPedacos() {
  const desenho = desenhoDaResposta();
  let veio = false;
  return {
    opcoes: {
      onText: (pedaco) => { veio = true; process.stdout.write(desenho.empurrar(paraTerminal(pedaco))); },
      antesDeEscrever: () => { if (veio) process.stdout.write(desenho.fim()); },
    },
    fim: (texto) => console.log(veio ? desenho.fim() : respostaInteira(texto)),
  };
}
/** v0.112.0: as fontes da busca na internet, embaixo da resposta (src/ui/fontesTerminal.js). */
function mostrarFontes(resultado) {
  const linhas = require('../src/ui/fontesTerminal').linhasDasFontes(resultado, { cores: Boolean(chalk.ativo && process.stdout.isTTY) });
  if (linhas.length) console.log(`${chalk.dim(linhas.join('\n'))}\n`);
}
const { INSTRUCAO_MODO_CIENCIA } = require('../src/modoCiencia');

let [, , cmd, ...rest] = process.argv;
// v0.90.0: "gemini-code help COMANDO" é o mesmo que "gemini-code COMANDO --help"
if (['help', '--help', '-h'].includes(cmd) && rest.length) { cmd = rest[0]; rest = ['--help']; }

/**
 * v0.90.0: "COMANDO --help" (ou -h) mostra a ajuda DELE e não faz mais nada. Antes, "sub --help" e "ciencia --help"
 * mandavam "--help" para a IA, "chat --help" abria o chat, "backups --help" procurava o arquivo "--help" e "genait
 * --help" criava um checkpoint. Os apelidos levam ao nome da ajuda geral; os comandos em AJUDA_NO_SUBCOMANDO já têm uma
 * ajuda própria inteira (o "ajuda" deles), e os outros mostram as linhas deles na ajuda geral.
 */
const APELIDOS = Object.freeze({
  trust: 'confianca', agents: 'profiles', aliado: 'aliados', web: 'site', painel: 'site', 'antivírus': 'antivirus', av: 'antivirus',
  chess: 'xadrez', 'bíblia': 'biblia', bible: 'biblia', automacoes: 'automacao', 'automação': 'automacao', 'automações': 'automacao',
  nodes: 'automacao', fluxos: 'automacao', 'meu-dia': 'dia', crypto: 'criptografia', segredo: 'segredos', cofre: 'segredos',
  secrets: 'segredos', chave: 'chaves', keys: 'chaves', 'web-app': 'webapp', fone: 'telefone', videogame: 'jogo', hologram: 'holograma',
  analisar: 'reversa', 'proteção': 'protecao', ciber: 'protecao', cyber: 'protecao', seguranca: 'protecao', 'segurança': 'protecao',
  update: 'atualizar', treinador: 'futebol', treinos: 'treino', training: 'treino', 'música': 'musica', music: 'musica',
  estudio: 'musica', 'estúdio': 'musica', estudar: 'estudo', study: 'estudo', council: 'conselho', desafios: 'desafio', rede: 'redes',
  'saúde': 'saude', foto: 'imagem', pc: 'computador', 'câmera': 'camera', 'vídeo': 'video', codeia: 'code-ia', teste: 'testar',
  uninstall: 'desinstalar', voz: 'voice', tuim: 'bichinho', companheiro: 'bichinho', ias: 'ia', models: 'modelos', aprendizado: 'aprender', learn: 'aprender',
});
// v0.102.1: atalho em português sem alterar o significado de `seguranca` sozinho.
if (['seguranca', 'segurança'].includes(cmd) && ['eventos', 'events', 'apagar-eventos', 'limpar-eventos', 'clear-events'].includes(rest[0])) {
  cmd = 'security';
  if (rest[0] === 'eventos') rest[0] = 'events';
  else if (['apagar-eventos', 'limpar-eventos'].includes(rest[0])) rest[0] = 'clear-events';
}
const AJUDA_NO_SUBCOMANDO = new Set([
  'agenda', 'agent', 'aliados', 'antivirus', 'app', 'aprender', 'artifacts', 'automacao', 'biblia', 'camera', 'checkpoints', 'code-ia', 'computador', 'config',
  'conselho', 'context', 'conversas', 'cowork', 'criar', 'criptografia', 'design', 'desinstalar', 'estudo', 'futebol', 'google', 'holograma', 'ia', 'imagem',
  'jogo', 'knowledge', 'llamacpp', 'mcp', 'media', 'modelos', 'musica', 'ollama', 'plugins', 'projetos', 'protecao', 'redes', 'reversa', 'routines',
  'sandbox', 'saude', 'segredos', 'security', 'sessions', 'site', 'skills', 'solo', 'telefone', 'treino', 'tv', 'video', 'voice', 'webapp', 'widget', 'xadrez',
]);
const nomeDaAjuda = (c) => (Object.prototype.hasOwnProperty.call(APELIDOS, c) ? APELIDOS[c] : c);
/** As linhas da ajuda geral que são deste comando (com as que continuam embaixo, mais recuadas). */
function linhasDaAjuda(nome) {
  const out = [];
  let dentro = false;
  for (const l of textoDaAjuda().split('\n')) {
    if (l.startsWith(`  gemini-code ${nome} `) || l === `  gemini-code ${nome}`) { out.push(l); dentro = true; }
    else if (dentro && /^ {4,}\S/.test(l)) out.push(l);
    else dentro = false;
  }
  return out;
}
// "só a ajuda": o comando mostra a ajuda dele com "ajuda" (sem pedir a chave de segurança nem preparar o modelo)
let SO_AJUDA = false;
/** Devolve true quando já mostrou a ajuda (o comando não roda). */
function pedidoDeAjuda() {
  const nome = nomeDaAjuda(cmd);
  if (rest[0] === 'ajuda' && AJUDA_NO_SUBCOMANDO.has(nome)) { SO_AJUDA = true; return false; }
  if (!cmd || !['--help', '-h'].includes(rest[0])) return false;
  if (AJUDA_NO_SUBCOMANDO.has(nome)) { rest[0] = 'ajuda'; SO_AJUDA = true; return false; }
  const linhas = linhasDaAjuda(nome);
  if (!linhas.length) return false; // um comando que não existe: o "Comando desconhecido" de sempre
  console.log(['', ...linhas, '', 'Todos os comandos: gemini-code help'].join('\n'));
  return true;
}

// Rede de segurança: garante que servidores MCP sejam encerrados ao sair
// com Ctrl+C, não importa o comando. Antes só "run", "voice listen", "live"
// e "agent run" (workflow) chamavam stopMcp() explicitamente — "chat" (o
// modo mais usado no dia a dia) nunca chamava, contando só com o processo
// filho receber SIGINT junto com o pai por estar no mesmo grupo do
// terminal. Isso costuma funcionar, mas não é garantido em todo ambiente
// (ex.: gemini-code chamado de dentro de outro script/wrapper) — com o
// handler explícito, a limpeza acontece sempre.
let saindo = false;
function encerrarComLimpeza() {
  if (saindo) return;
  saindo = true;
  // só há servidor MCP para parar se o cliente MCP chegou a ser carregado (não carrega o agente inteiro na saída)
  try { if (require.cache[require.resolve('../src/tools/mcpClient')]) toolsIndex.stopMcp(); } catch { /* já não tem o que fazer aqui */ }
  process.exit(0);
}
process.on('SIGINT', encerrarComLimpeza);
process.on('SIGTERM', encerrarComLimpeza);
// v0.41.0: terminal fechado (SIGHUP) também passa pela limpeza — process.exit dispara o 'exit' que
// encerra os comandos em segundo plano do run_shell; sem isto o Node saía direto e eles ficavam órfãos.
process.on('SIGHUP', encerrarComLimpeza);

function printHelp() { console.log(textoDaAjuda()); }
function textoDaAjuda() {
  return (`
gemini-code v${PACKAGE_JSON.version} — agente de terminal com Gemini (estilo Claude Code / Codex)

Uso:
  gemini-code chat                          Modo conversa interativo com o agente
  gemini-code run [--profile coder|explore|plan|review|test] [--checkpoint] "instrução"  Executa com perfil e salva artefato
  gemini-code genait [--sem-checkpoint] "tarefa"  Alta autonomia responsável, com checkpoint
  gemini-code run --json [--imagem foto.png] "instrução"   Saída JSON para scripts/CI; --imagem manda imagem (repetível)
  gemini-code profiles list|show NOME        Lista perfis e permissões reais do executor
  gemini-code sessions list|new|show|use|delete  Gerencia sessões persistentes
  gemini-code checkpoints create|list|restore    Checkpoints locais com restauração segura
  gemini-code artifacts list|show               Consulta relatórios e resultados salvos
  gemini-code context show                      Mostra arquivos de instrução do projeto
  gemini-code security scan|audit [pasta] | events | clear-events  Auditoria e registro local de segurança
  gemini-code seguranca eventos|apagar-eventos  Atalho em português para o registro local
  gemini-code doctor                            Diagnóstico local de dependências e provedores
  gemini-code chaves [--porta N] [--sem-abrir]  A página Chaves do site: a chave do Gemini e o app do Google (só de escrita) e "Testar tudo" (v0.73.0)
  gemini-code segredos [guardar NOME|importar .env|rodar -- CMD|mcp|apagar NOME]
                                                O cofre de segredos: as chaves dos seus projetos (MongoDB, APIs, bancos), cifradas; a IA usa sem ver (v0.75.0)
  gemini-code ia [chave|usar|nuvem|modelo|modelos|testar|apagar] [ID]
                                                As outras IAs com a SUA chave: Claude, GPT, DeepSeek, OpenRouter, Groq, Mistral e Grok (v0.100.0)
  gemini-code criptografia criptografar|decifrar ARQUIVO [--saida CAMINHO]
  gemini-code criptografia criptografar-pasta|decifrar-pasta PASTA/COFRE [--saida CAMINHO]
  gemini-code criptografia criptografar-branch [PASTA_GIT] [--saida COFRE]
                                                Protege branch inteiro em snapshot cifrado com GCCRYPT v2; sem RSA
  gemini-code testar [--ultra] [--notificar] [--sem-gerar] [--cidade NOME] [--json]
                                                Testa DE VERDADE: internet, chave, modelo, Ultra, Google, tempo, notificação... (v0.73.0)
  gemini-code diagnostico [--vezes N] [--sem-imagem] [--sem-cameras] [--json]
                                                Mede DE VERDADE: tempo da 1ª resposta e total, imagem, câmeras e modo zap; relatório sem a chave (v0.104.0)
  gemini-code vtuber [instalar|status|apagar]   Modo VTuber: a câmera segue o seu rosto e o boneco imita (v0.104.0)
  gemini-code minha-voz [estado|falar|apagar]   Uma cópia da sua própria voz (ElevenLabs, com frase de autorização) (v0.104.0)
  gemini-code atualizar [--ramo main]           Traz a versão nova (instalação pelo git, como no Termux); só avança, nunca descarta sem perguntar
  gemini-code desinstalar [--tudo]              Tira o Gemini Code do aparelho: mostra o que sai e o que fica, e pergunta antes (v0.115.0)
  gemini-code solo on|off|status                code-ia sozinho, sem nenhuma outra IA por trás (Gemini/llama.cpp/Ollama bloqueados)
  gemini-code config set-key SUA_CHAVE       Salva a API key do Gemini
  gemini-code config show                    Mostra a configuração atual
  gemini-code mcp presets|add|list|on|off|remove|check   Conecta Spotify, Blender, Roblox Studio e MongoDB (MCP) sem editar JSON
  gemini-code --version                      Mostra a versão instalada

No modo "chat", digite /help para ver os comandos de sessão (/clear, /model, /save).

  gemini-code design [NOME]                     Criador de design como o Figma (telas, posts, desenhos à mão, fontes); a IA vê o quadro
  gemini-code design lista|exportar|app|aliado  Os designs da pasta, exportar (SVG, site, JSON), o app para iPhone, o aliado "designer"
  gemini-code design slides "assunto" [pasta]   Gera uma apresentação (html+md)
  gemini-code design doc "assunto" [pasta]      Gera um documento (md)
  gemini-code design image "descrição" [pasta]  Gera uma imagem (requer acesso liberado)

  gemini-code media video "descrição" [pasta] [--segundos 3..15] [--resolucao 720p] [--formato reels]   Vídeo com som (Gemini Omni 1.2 Flash, plano pago)
  gemini-code media edit-video arquivo.mp4 "edição" [pasta]   Edita vídeo com IA
  gemini-code media edit-last ID "edição" [pasta]   Refina uma geração anterior
  gemini-code media local-edit input.mp4 output.mp4 [opções]   Corta/redimensiona com FFmpeg
  gemini-code media hologram-2d input.mp4 [output.mp4]   Aplica um efeito visual 2D (cor e linhas)
  gemini-code media hologram-pyramid input.mp4 [output.mp4]   O vídeo para a pirâmide (o mesmo do "holograma")
  gemini-code media music "descrição" [pasta]   Compõe no aparelho, sem IA e sem crédito (estilo, tom, andamento): .wav, .mid e .musica.json
  gemini-code media music "descrição" [pasta] --ia [--trecho] [--wav]   Instrumental com IA (Lyria 3.5 do Google, plano pago; --trecho: 30 s): .mp3 ou .wav
  gemini-code media sound "descrição" [pasta]   Efeito sonoro no aparelho, sem IA e sem crédito (chuva, trovão, sino, alarme...): .wav

  gemini-code voice say "texto"               Fala um texto, com a voz do celular ou do computador [--voz NOME] [--velocidade 1.2] [--salvar fala.wav]
  gemini-code voice listen                    Ouve você pelo microfone e responde falando [--so-texto]
  gemini-code voice vozes|usar|velocidade     As vozes deste computador, e qual usar
  gemini-code voice testar                    Fala uma frase e ouve você: diz se a voz e o microfone funcionam

  gemini-code live                            Conversa AO VIVO por voz, no celular e no computador (você fala, ele responde falando)
  gemini-code live --sem-voz                  Ele ouve você, mas responde só por escrito

  gemini-code modelos [BUSCA]                 Todos os modelos de resposta das suas chaves (o Gemini e as outras IAs)
  gemini-code modelos normal|ultra [MODELO|auto]   Escolhe quem responde no dia a dia, e quem responde com o Ultra ligado
  gemini-code code-ia status                  Mostra o modelo próprio code-ia (instalado? quanto sabe?)
  gemini-code code-ia ask "pergunta"          Pergunta direto pro code-ia (local, sem internet)
  gemini-code code-ia complete "trecho"       Completa código com o gerador próprio
  gemini-code code-ia learn <arquivo|pasta>   Ensina o code-ia (.md/.txt: cada título vira uma pergunta; código .js/.py/.html… vira busca + estilo)
  gemini-code code-ia teach "pergunta" "resposta"   Ensina uma coisa rápida (no chat: /ensinar pergunta :: resposta)
  gemini-code code-ia notes                   Lista o que você ensinou com teach
  gemini-code code-ia unteach "pergunta"       Esquece UMA coisa ensinada (no chat: /ensinados e /esquecer pergunta)
  gemini-code code-ia forget                  Esquece tudo que você ensinou
  gemini-code code-ia reinstall               Refaz o modelo do zero
  gemini-code llamacpp status                 Testa o servidor local sem Ollama
  gemini-code config set-provider hybrid|llamacpp|gemini|openai|ollama|code-ia|claude|gpt|deepseek|openrouter|groq|mistral|xai
                                                Escolhe IA online/local (as outras IAs: gemini-code ia)
  gemini-code config set-openai-key CHAVE | set-openai-model NOME | set-openai-url URL   API compatível com OpenAI (OpenRouter, OpenAI...)
  gemini-code config set-hybrid-cloud gemini|openai|claude|gpt|deepseek|openrouter|groq|mistral|xai   Qual nuvem o modo hybrid usa
  gemini-code config negar|permitir "FERRAMENTA(PADRÃO)" | regras | remover-regra REGRA   Regras de permissão
  gemini-code confianca [status|confiar|negar|esquecer] [PASTA]   Confiança nas instruções do projeto (AGENTS.md...)
  gemini-code config set-llamacpp-url URL      URL do llama.cpp (padrão http://127.0.0.1:8080)
  gemini-code config set-llamacpp-model NOME   Nome usado pelo servidor (padrão local-model)
  gemini-code config set-llamacpp-path CAMINHO Arquivo GGUF local (override opcional)
  gemini-code config set-llamacpp-ctx TOKENS   Contexto do servidor local (padrão 4096; igual ao LLAMA_CTX)
  gemini-code config set-llamacpp-autostart on|off   Sobe o llama-server sozinho quando o chat precisar
  gemini-code llamacpp start|stop|status|log   Liga/desliga o modelo local em segundo plano
  gemini-code ollama models                   Lista modelos de uma instalação Ollama antiga (opcional)

  gemini-code knowledge add <arquivo|pasta>   Ensina o agente: copia .md/.txt (ex.: spec da NetoLang)
  gemini-code knowledge list                  Mostra o conhecimento fixo carregado agora
  gemini-code config set-model hidrogenio|hydrogen|gemini-4-hydrogen   Procura o Hydrogen na lista real da sua chave
  gemini-code config set-fallback-model NOME  Modelo reserva se o principal ficar indisponível (503)
  gemini-code config set-pensamento auto|economico|baixo|alto   Quanto o modelo pensa (auto: na medida do pedido; economico gasta bem menos crédito)
  gemini-code config set-resposta curta|normal|completa   O tamanho da resposta no chat, no site e na voz (normal: na medida)
  gemini-code config set-seguranca padrao|familia|desligada   Os filtros de segurança do Gemini (v0.73.0)
  gemini-code webapp [exportar PASTA]   A versão web para qualquer navegador: conversa (com Ultra) e criar site (v0.73.0)
  gemini-code ponte --origem https://SEU-SITE [--porta 8765]   Liga o site da versão web a este aparelho: cada pedido (comando, arquivo, adb, pendrive, telefone) só roda com o seu sim aqui (v0.105.0)
  gemini-code config set-palavroes filtrar|mostrar   O que aparece sai sem palavrão (filtrar: o padrão)
  gemini-code config set-modelo-ultra auto|NOME   O modelo do modo Ultra (auto: o "pro" mais novo da sua chave)

  gemini-code skills list                     Lista as skills instaladas

  gemini-code aliados listar                   Aliados: agentes pessoais com instruções, memória e conhecimento
  gemini-code aliados criar NOME --ia "o que ele faz"   A IA configura; você revisa e confirma
  gemini-code aliados criar NOME --instrucoes "Você é..." [--iniciador T] [--ferramentas P] [--memoria M]
  gemini-code aliados chat NOME                Conversa com ele (aliados run NOME "msg": uma pergunta só)
  gemini-code aliados conhecimento NOME add ARQ   Anexa arquivos de texto à base dele
  gemini-code aliados ajuda                    Tudo: ver, editar, remover, memoria, exportar, importar

  gemini-code agent run caminho/arquivo.json   Roda um workflow de vários passos OU
                                                abre chat com uma persona pronta
                                                (ex.: agents/exemplos/revisor-de-codigo.json)

  gemini-code cowork server [porta]            Inicia o servidor no PC
  gemini-code cowork connect <ip> --token X    Conecta do celular ao PC (canal cifrado)
  gemini-code cowork novo-token                Troca o token do cowork (o antigo deixa de valer)

  gemini-code adb dispositivos                 Controla uma Android TV/celular SEU por adb (USB ou Wi-Fi)
  gemini-code adb conectar <ip[:porta]>        Conecta na TV pela rede (ligue a depuração por rede antes)
  gemini-code adb descobrir | parear <ip:porta> <código>   Android 11+: acha a TV na rede e pareia com o código da tela
  gemini-code adb info|apps|estado|tela|logcat Lê o aparelho (modelo, apps, app em foco, print, logs)
  gemini-code adb tecla <cima|baixo|ok|voltar|home|play...>   Navega na TV pelo controle virtual
  gemini-code adb abrir <nome ou pacote> | fechar <nome> | digitar "São João" | instalar <app.apk> | shell <cmd>   (pedem confirmação; ex.: adb abrir whatsapp)
  gemini-code adb gravar 20 | tema escuro      Grava a tela em vídeo (1 a 180 s) e troca o tema (pedem confirmação)

  gemini-code saude anotar pressao 13x8        Assistente de saúde (não é médico): diário, alertas, remédios com lembrete,
  gemini-code saude resumo | pagina | aliado   página para a consulta e triagem de emergência (gemini-code saude ajuda)
  gemini-code compras add "arroz 5kg" --qtd 2  Lista de compras do mês por seção, gasto estimado e orçamento
  gemini-code compras mes | ifood              ifood: copia a lista e abre o iFood (o pedido e o pagamento são seus)
  gemini-code redes conectar bluesky           Redes sociais pelas APIs oficiais (Bluesky, Mastodon, Telegram, Discord, Facebook,
  gemini-code redes postar "texto" --em a,b    Instagram, Threads, X): publica em várias ao mesmo tempo (pergunta antes),
  gemini-code redes compartilhar "t" --em whatsapp   abre WhatsApp/LinkedIn/... com o texto pronto, lê menções e agenda posts
  gemini-code computador [volume 40|abrir APP|tela|janelas|info...]   Usa e controla o computador: som, brilho, apps, janelas, mouse,
                                               teclado, print, energia... (Windows, Mac, Linux; gemini-code computador ajuda)
  gemini-code adb ui | tocar "Enviar" | deslizar cima  Celular/TV: lê o que está na tela e toca pelo texto do botão
  gemini-code desafio criar "30 dias de caminhada"  Desafios: lembrete diário, marcar o dia, sequência e postar o progresso
  gemini-code futebol treino|semana|carga|prancheta|aliado   O treinador de futebol: treinos, semana até o jogo, carga e prancheta
  gemini-code treino [registrar|carga|lista|apagar]   Modo treino: o treino no campo (cronômetro, apito, voz) e a carga do time
  gemini-code musica [compor|analisar|teoria|acorde|exportar]   Estúdio de música: compor, copiar um instrumento, ver um áudio
  gemini-code estudo [plano|niveis|aliado]     Modo de estudo: cartões com revisão espaçada, quiz, foco (pomodoro) e um tutor
  gemini-code bichinho [--porta N] [--sem-abrir]   O bichinho companheiro no navegador: o Tuim animado (muda com o assunto,
                                               nunca morre), com o nome que você der; conversa e atende quando você chama pelo nome
  gemini-code aprender [que FRASE]             O que a IA aprendeu sozinha com você: ver, ensinar, mandar estudar um assunto,
                                               corrigir, desfazer e apagar (gemini-code aprender ajuda)
  gemini-code conselho "ideia" [--objetivo X]  O Conselho: cinco conselheiros dizem se a ideia é boa de verdade (nota, veredito,
                                               o que mudar e o teste mais barato); --tem, --para, --json (gemini-code conselho ajuda)
  gemini-code telefone whatsapp NUM "msg"       WhatsApp com a mensagem pronta (você toca em enviar); também ligar, sms, email e contatos
  gemini-code google configurar|entrar|status|sair|hoje|emails|email|agenda|evento|tarefas|arquivos|arquivo   O Gmail, a Agenda, as Tarefas e o Drive do Google (só leitura)
  gemini-code dia                              "Meu dia" no navegador: a agenda de hoje e de amanhã, as tarefas e os e-mails não lidos
  gemini-code jogo status|retroarch|controle|ligar   Video game: RetroArch pela rede, botões de controle no Android, ligar o PC pela rede
  gemini-code holograma FOTO_OU_VIDEO [--girar]  Holograma de pirâmide (quatro vistas em volta do centro); "holograma molde" dá as medidas da pirâmide
  gemini-code reversa ARQUIVO                   Engenharia reversa só de leitura: o que um programa, .exe, APK ou ZIP é por dentro (textos, simbolos, manifesto...)
  gemini-code protecao [apps|socorro|vigiar|dns|rede|link|mensagem|senha]   Proteção do celular: apps que escurecem/controlam/bloqueiam a tela, anúncios e +18, Wi-Fi, golpes
  gemini-code antivirus [CAMINHO|downloads|vigiar|quarentena|chave|clamav|teste]   Antivírus: varre arquivos e downloads (ClamAV, Team Cymru, VirusTotal), isola na quarentena
  gemini-code xadrez [jogar|analisar|problema|licoes|aliado]   Xadrez que joga e ensina: o tabuleiro no navegador (com o professor e a IA) ou aqui no terminal
  gemini-code biblia ["João 3:16"|dia|buscar|baixar|plano|favoritos|aliado]   A Bíblia: ler e ouvir no navegador, versículo do dia, planos de leitura
  gemini-code automacao [listar|modelos|criar|rodar|ativar|pausar]   Automações por nós: o editor no navegador; roda agora, numa data, todo dia ou a cada X minutos
  gemini-code conversas [ver|exportar|renomear|fixar|apagar] ID   As conversas do site guardadas (como no ChatGPT)
  gemini-code plugins [ligar|desligar] ID       Os plugins: ferramentas extras no chat comum, conectores e skills
  gemini-code site --abrir [--aliado treinador]  O site (só neste aparelho): conversa, microfone, foto/vídeo, aliados e o modo voz
  gemini-code site --voz --abrir               Abre o site direto no modo voz (a esfera animada)
  gemini-code site --design --abrir            Abre o site direto no criador de design
  gemini-code site --abrir --modo medicina     Abre o chat já num modo (medicina, cyber, ciencia); --conversas abre na lista das conversas
  gemini-code app [atalho|android|iphone]      O Gemini Code como app no celular: atalho na tela inicial, APK, iPhone
  gemini-code widget [--nova|--ver|--abrir]    O widget do Android: você pergunta na tela inicial e a resposta aparece ali
  gemini-code imagem gerar|editar|aumentar|melhorar|descrever   Imagens com IA ou, para melhorar, sem IA (ImageMagick)
  gemini-code video melhorar|slideshow|gerar   Vídeos: melhorar e slideshow no aparelho (ffmpeg); gerar com IA (Gemini Omni 1.2 Flash, até 15 s, até 4K)
  gemini-code video recuperar v1_...           Baixa de novo um vídeo com IA já feito (e cobrado) que não chegou ao arquivo
  gemini-code camera foto|analisar|vigiar      Câmera do celular/webcam; vigiar avisa quando algo muda
  gemini-code tv diagnostico | otimizar        Melhorador de TV: animações, cache e apps em segundo plano (pergunta)
  gemini-code criar site|app|apk NOME | servir PASTA   Site, app (PWA) ou projeto Android (APK) prontos para personalizar

  gemini-code sandbox                          Mostra se a sandbox do run_shell funciona aqui e o que ela libera
  gemini-code sandbox testar "comando"         Roda um comando na sandbox (para ver o que funciona lá dentro)
  gemini-code config set-sandbox auto|sempre|off   auto: o que roda sem você aprovar vai para a sandbox (Linux + bubblewrap)
  gemini-code config set-sandbox-rede on|off   Internet dentro da sandbox (padrão: off)
  gemini-code config add-pasta-gravavel DIR    O agente grava ali sem perguntar (fora do projeto ele pergunta)
  gemini-code config set-conferir-sintaxe on|off   Depois de editar .js/.json/.py/.sh, avisa se a sintaxe quebrou (padrão: on)
  gemini-code config set-conferir on|off       Antes de encerrar: roda os testes do projeto e revê o que mudou (padrão: on)
  gemini-code config set-pedido leve|completo  leve: as ferramentas grandes e raras só vão quando o assunto pede (padrão: leve)
  gemini-code config set-pesquisa on|abertas|off   A IA pesquisa na internet, com as fontes (abertas: sem usar a sua chave)

  gemini-code ciencia "pergunta"               Modo ciência: explica em formato fixo (números, comparação, dá para escapar?)

  gemini-code agenda add "texto" --dia N       Marca algo num dia (ou --data AAAA-MM-DD)
  gemini-code agenda dia N                     Mostra o que está marcado nesse dia
  gemini-code agenda listar                    Lista tudo que está marcado (mais próximo primeiro)
  gemini-code agenda remover ID                Remove um evento pelo id mostrado em "listar"

  gemini-code routines list                     Lista rotinas persistentes
  gemini-code routines create --name N --url URL (--every 5m | --at ISO | --cron '*/5 * * * *')
  gemini-code routines create --name N --prompt "TAREFA" [--ferramentas a,b] [--passos 20] [--notificar] (--every|--at|--cron)
                                                O agente faz a tarefa sozinho no horário (sem perguntar nada)
  gemini-code routines create --name N --tv "tecla dormir" [--tv "..."] [--alvo IP] (--every|--at|--cron)
                                                Comandos para a TV/celular no horário, sem IA
  gemini-code routines activate ID              Autoriza a execução automática de um rascunho
  gemini-code routines pause ID | resume ID     Pausa ou retoma uma rotina
  gemini-code routines run ID                   Executa uma verificação agora
  gemini-code routines logs [ID] [--limit N]    Consulta o histórico de execuções
  gemini-code routines remove ID --yes           Remove uma rotina pausada/rascunho
  gemini-code routines service                   Inicia o agendador + API persistentes (um só; no Termux, acordado)
  gemini-code routines ligar | reiniciar         Liga o serviço em segundo plano (não prende o terminal)
  gemini-code routines parar                     Para o serviço de rotinas que está rodando
  gemini-code routines boot [remover]            Liga o serviço junto com o computador, ou com o celular (app Termux:Boot)

  gemini-code projetos add "nome" [pasta]      Registra um projeto (aba separada da conversa)
  gemini-code projetos listar                  Lista os projetos registrados
  gemini-code projetos remover "nome"          Remove um projeto da lista
  gemini-code sub "tarefa" [--tipo T]          Roda um subagente isolado (T: explorador | revisor | executor)
  gemini-code backups arquivo                  Lista os backups automáticos de um arquivo (mais recente = 1)
  gemini-code backups restore arquivo [N]      Restaura o backup N (padrão 1); o conteúdo atual também vira backup

Pastas de configuração: ~/.gemini-code (config.json, mcp.json, skills/, agents/, workflows/, aliados/)
`);
}

// Item 12 da revisão (set/2026): comandos de sessão dentro do chat — antes só
// dava pra sair (Ctrl+C); não tinha como limpar o histórico, trocar de
// modelo em runtime ou salvar a conversa (HISTORY_DIR existe em config.js
// desde sempre, mas nunca era usado por ninguém).
const comandosChat = require('../src/site/publico/comandos-chat');
const { CHAT_HELP, distancia } = comandosChat;

// Linhas { nivel, texto } dos módulos de comando (src/workflowCommands.js, src/personalAgentCommands.js).
const CORES_NIVEL = { dim: chalk.dim, erro: chalk.red, aviso: chalk.yellow, ok: chalk.green, texto: (t) => t };
function imprimirLinhas(linhas) {
  for (const l of linhas) console.log((CORES_NIVEL[l.nivel] || chalk.dim)(paraTerminal(l.texto)));
}

/** v0.59.0: as linhas do site (src/siteComando.js) no terminal, com as cores de sempre. */
function saidaDoSite() {
  return {
    ok: (t) => console.log(chalk.green(paraTerminal(t))),
    texto: (t) => console.log(paraTerminal(t)),
    dim: (t) => console.log(chalk.dim(paraTerminal(t))),
    aviso: (t) => console.log(chalk.yellow(paraTerminal(t))),
    erro: (t) => console.error(chalk.red(paraTerminal(t))),
  };
}

// Lê flags simples do tipo "--dia 7 --mes 10" de uma string de comando,
// devolvendo { texto: 'resto sem as flags', dia, mes, ano, data }.
function extrairFlagsAgenda(argsStr) {
  const flags = {};
  const texto = argsStr.replace(/--(dia|mes|ano|data)\s+(\S+)/g, (_, nome, valor) => {
    flags[nome] = valor;
    return '';
  }).trim();
  return { texto, ...flags };
}

function formatarEvento(e) {
  return `  [${e.id}] ${e.data} — ${e.texto}`;
}

function salvarHistorico(history, nomeArg) {
  const nome = (nomeArg || `sessao-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
  const arquivo = path.join(HISTORY_DIR, `${nome}.json`);
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  fs.writeFileSync(arquivo, JSON.stringify(history, null, 2), 'utf8');
  return arquivo;
}

// v0.41.0: confiança no projeto (src/trust.js). Pergunta uma vez por pasta, só se o projeto traz
// instruções para agentes (AGENTS.md, CLAUDE.md, .cursorrules, .gemini-code/commands e /subagentes...).
// Devolve a linha lida quando ela não é resposta (ex.: `echo "pergunta" | gemini-code chat`): o chat a usa
// como primeira mensagem — antes ela era engolida pela pergunta e o processo saía sem responder.
async function perguntarConfiancaNoProjeto() {
  const trust = require('../src/trust');
  if (loadConfig().confiancaProjeto === 'sempre' || trust.estado() !== null) return null;
  const instrucoes = trust.instrucoesDoProjeto();
  if (!instrucoes.length) return null;
  console.log(chalk.yellow('Este projeto traz instruções para agentes, que entram no prompt do modelo:'));
  // Nomes de arquivo vêm do repositório (podem trazer ESC, \r...): exibidos sem o terminal interpretar.
  const { paraExibir } = require('../src/ui/textoSeguro');
  for (const arq of instrucoes) console.log(chalk.yellow(`  ${paraExibir(require('../src/caminhos').paraMostrar(arq))}`));
  console.log(chalk.yellow('Instruções de um repositório de terceiros podem mandar o agente fazer coisas que você não pediu.'));
  const linha = String(await ask('Confiar nelas? [s]im / [n]ão — fica salvo para esta pasta: '));
  const r = linha.trim().toLowerCase();
  if (r === 's' || r === 'y') { trust.definir(process.cwd(), 'confiar'); console.log(chalk.dim('(confiança salva; desfaça com: gemini-code confianca esquecer)\n')); return null; }
  if (r === 'n') { trust.definir(process.cwd(), 'negar'); console.log(chalk.dim('(instruções do projeto ignoradas; só o conhecimento global vale. Mude com: gemini-code confianca confiar)\n')); return null; }
  trust.negarNestaSessao();
  if (!r) { console.log(chalk.dim('(sem resposta: ignorando as instruções do projeto só nesta execução)\n')); return null; }
  console.log(chalk.dim('(não é s/n: ignorando as instruções do projeto só nesta execução; o texto segue como sua primeira mensagem)\n'));
  return linha;
}

// v0.42.0: `aliados chat NOME` abre este mesmo chat com o agente pessoal já ativo e com as conversas DELE
// (~/.gemini-code/aliados/NOME/sessoes.json, valem em qualquer pasta). No chat comum, /aliado NOME liga um
// agente pessoal na conversa atual e @NOME manda só uma mensagem para ele (src/personalAgentCommands.js).
async function chatLoop({ agente: nomeAgente } = {}) {
  const aliadosStore = personalAgents.defaultStore;
  let agenteAtivo = nomeAgente ? aliadosStore.obter(nomeAgente) : null;
  const sessoes = agenteAtivo ? aliadosStore.sessoes(agenteAtivo.name) : sessions;
  console.log(chalk.bold(`gemini-code v${PACKAGE_JSON.version} — modo conversa. Ctrl+C para uma resposta (com a linha vazia, sai), /help para comandos.\n`));
  if (require('../src/solo').ativo()) console.log(chalk.green('[solo] code-ia sozinho: nenhuma outra IA (Gemini, llama.cpp, Ollama) é usada.\n'));
  const primeiraMensagem = await perguntarConfiancaNoProjeto();
  // Item 8 da revisão: usa a MESMA interface de readline que a confirmação
  // de run_shell usa (src/ui/prompt.js), em vez de criar uma própria —
  // evita duas interfaces competindo pelo mesmo stdin.
  const rl = getSharedReadline();
  // v0.100.0: uma linha com chave sai do histórico do readline (a seta para cima não traz a chave de volta), como a
  // resposta do pedirSegredo: o /ia com uma chave colada e a chave colada numa mensagem
  const tirarDoHistorico = (valores) => {
    const v = valores.filter((x) => typeof x === 'string' && x.length >= 8);
    if (!v.length || !Array.isArray(rl.history)) return;
    for (let i = rl.history.length - 1; i >= 0; i--) if (v.some((x) => String(rl.history[i]).includes(x))) rl.history.splice(i, 1);
  };
  // v0.41.0: sessão da pasta atual (src/sessions.js getActiveFor), não a última de qualquer projeto.
  let sessaoAtual = agenteAtivo
    ? sessoes.getActive() || sessoes.create(`Conversa com ${agenteAtivo.name}`)
    : sessoes.getActiveFor(process.cwd()) || sessoes.create(`Sessão de ${path.basename(process.cwd()) || 'raiz'}`);
  let history = Array.isArray(sessaoAtual.history) ? sessaoAtual.history : [];
  let modeloAtual = sessaoAtual.modelName || undefined; // undefined = usa o padrão do config
  let modelosMostrados = null; // v0.107.0: o que cada número da última lista do /modelos escolhe
  if (history.length) console.log(chalk.dim(`Sessão retomada: ${sessaoAtual.name} (${sessaoAtual.id}) — ${history.length} mensagens no histórico. Use /session new para começar outra.\n`));
  else console.log(chalk.dim(`Sessão persistente: ${sessaoAtual.name} (${sessaoAtual.id}). O histórico será salvo automaticamente.\n`));
  if (agenteAtivo) { imprimirLinhas(aliadosCommands.boasVindas(agenteAtivo, aliadosStore)); console.log(''); }
  // stdin fechado (Ctrl+D ou entrada redirecionada): encerra limpo em vez de
  // estourar ERR_USE_AFTER_CLOSE na próxima pergunta.
  let fechado = false;
  let modoPlano = false;
  let ateTerminar = loadConfig().modoAteTerminar === true; // v0.52.0
  let ultra = false; // v0.73.0: o modo Ultra (src/ultra.js)
  let rapido = false; // v0.110.0: /rapido
  // v0.74.0: o "Melhorar o pedido" (src/melhorarPedido.js): começa como a config diz (ligado por padrão)
  let melhorarPedidos = require('../src/melhorarPedido').ligado(loadConfig());
  // v0.87.0: o modo de estudo (src/estudo/terminal.js): { nivel, materia } ligado, null desligado; vale só neste chat
  let estudoNoChat = null;
  let ultimoEstudo = null;
  // v0.90.0: o último conselho deste chat (a nota que ESTE processo calculou), para "/conselho de novo"
  let ultimoConselho = null;
  stepApproval.configurar({ ativo: loadConfig().confirmarEscrita === true, perguntar: (q) => (fechado ? Promise.resolve('n') : require('../src/ui/prompt').ask(q)) });
  // v0.49.2: Ctrl+D no "você>" (fim da entrada) sai pelo encerrarComLimpeza. Antes só marcava `fechado`: com um
  // servidor MCP vivo o processo ficava pendurado para sempre. Com uma mensagem a caminho (entrada por pipe, colagem),
  // o fluxo normal termina a resposta e sai depois, como antes.
  let noPrompt = false; // esperando o "você>" sem nenhuma linha recebida ainda
  rl.on('close', () => {
    fechado = true;
    if (noPrompt) { process.stdout.write('\n'); encerrarComLimpeza(); }
  });
  // v0.49.1: Ctrl+C durante uma resposta PARA a resposta (o agente para no próximo ponto seguro, como o "Parar" do
  // modo site; uma confirmação aberta vale "não") e o chat continua. Ctrl+C de novo enquanto ele para, ou no "você>",
  // sai. Antes, o Ctrl+C só fechava a leitura do teclado: a resposta seguia até o fim (com ferramentas!) e o chat
  // fechava sozinho depois, sem aviso.
  let respostaEmAndamento = null; // AbortController da resposta atual
  rl.on('SIGINT', () => {
    if (!respostaEmAndamento) {
      // v0.49.2: com algo digitado, o Ctrl+C só apaga a linha (como num terminal) — sair perdia a mensagem pela metade
      if (rl.line) {
        rl.write(null, { ctrl: true, name: 'e' }); // cursor para o fim
        rl.write(null, { ctrl: true, name: 'u' }); // apaga a linha
        return;
      }
      process.stdout.write('\n');
      encerrarComLimpeza();
      return;
    }
    if (respostaEmAndamento.signal.aborted) { process.stdout.write(chalk.dim('\n(saindo)\n')); encerrarComLimpeza(); return; }
    respostaEmAndamento.abort();
    require('../src/ui/prompt').cancelarPerguntas();
    // um comando de terminal em andamento é interrompido como num terminal; gravar um arquivo, por exemplo, termina antes
    const comandos = require('../src/emAndamento').interromperTodos();
    if (chalk.ativo) process.stdout.write(respostaTerminal.SEM_ESTILO); // o negrito aberto não segue
    process.stdout.write(chalk.yellow(`\n(parando a resposta${comandos ? ' e o comando em andamento' : ''} — Ctrl+C de novo para sair)\n`));
  });

  // v0.107.0: ela aprende com a conversa (src/aprender.js): só com a pessoa no terminal, e nunca numa sessão de convidado
  const quemAprende = require('../src/aprender');
  const aprendiz = quemAprende.podeAqui() ? quemAprende.criar({ modelName: () => modeloAtual || '' }) : null;
  let paraDizer = []; // o que ela aprendeu, à espera de a pessoa não estar escrevendo
  const dizerOQueAprendeu = () => {
    if (!paraDizer.length || fechado || respostaEmAndamento || (noPrompt && rl.line)) return;
    const linhas = paraDizer.splice(0);
    if (noPrompt && process.stdout.isTTY) process.stdout.write('\r\x1b[K'); // a linha do "você> " volta embaixo do aviso
    imprimirLinhas(linhas);
    if (noPrompt) rl.prompt(true); else console.log('');
  };

  // v0.107.0: quem começa a escrever já abre a conexão com a IA (src/conexao.js: só a conexão, sem chave nem texto):
  // quando a mensagem vai, ela não espera a rede
  if (process.stdin.isTTY) {
    process.stdin.on('keypress', () => {
      if (!respostaEmAndamento && !fechado) require('../src/conexao').esquentar({ modelName: modeloAtual || (agenteAtivo && agenteAtivo.modelName) || undefined });
    });
  }

  const tratarLinha = async (line) => {
    const cmd = line.trim();
    if (!cmd) return ask();

    if (cmd === '/help' || cmd === '/ajuda') {
      console.log(CHAT_HELP);
      return ask();
    }
    if (cmd === '/compact' || cmd === '/compact ia') {
      // v0.41.0: "/compact ia" pede o resumo ao próprio modelo (1 chamada); sem "ia", resumo local grátis.
      const comIa = cmd === '/compact ia';
      const r = comIa
        ? await require('../src/compact').compactarComModelo(history, { chat: (a) => require('../src/provider').chatWithTools({ ...a, modelName: modeloAtual }) })
        : compactar(history);
      if (!r.compactou) console.log(chalk.dim('(conversa ainda curta, nada para compactar)\n'));
      else {
        history = r.history;
        usage.contextoCompactado();
        sessaoAtual = sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
        const como = comIa && !r.comModelo ? ' (o modelo não respondeu; usei o resumo local)' : comIa ? ' feito pelo modelo' : '';
        console.log(chalk.dim(`(compactei ${r.removidas} mensagens antigas num resumo${como}; sessão salva)\n`));
      }
      return ask();
    }
    if (cmd === '/tarefas' || cmd === '/todo') {
      console.log(chalk.dim(todoTools.render() + '\n'));
      return ask();
    }
    if (cmd === '/rewind' || cmd.startsWith('/rewind ')) {
      const arg = cmd.slice('/rewind'.length).trim();
      const force = /(^|\s)--force(\s|$)/.test(arg);
      const resto = arg.replace(/--force/g, '').trim();
      if (resto === 'lista' || resto === 'list') {
        const itens = rewind.listar({ cwd: process.cwd() });
        console.log(chalk.dim(itens.length
          ? itens.map((t, i) => `  ${i + 1}. ${t.em.slice(0, 19).replace('T', ' ')} — ${t.arquivos.length} arquivo(s) — ${t.rotulo}`).join('\n') + '\n'
          : 'Nenhum turno com arquivos gravados neste projeto.\n'));
        return ask();
      }
      const n = resto ? parseInt(resto, 10) : 1;
      if (!Number.isInteger(n) || n < 1) { console.log(chalk.dim('Uso: /rewind [N] [--force] | /rewind lista\n')); return ask(); }
      console.log(chalk.dim(rewind.formatar(rewind.desfazer({ n, force, cwd: process.cwd() })) + '\n'));
      return ask();
    }
    if (cmd === '/snapshots' || cmd.startsWith('/snapshots ')) {
      const partes = cmd.slice('/snapshots'.length).trim().split(/\s+/).filter(Boolean);
      if (!snapshots.raiz()) { console.log(chalk.dim('Esta pasta não é um repositório git (rode git init para ter fotos automáticas).\n')); return ask(); }
      if (partes[0] === 'restaurar') {
        try {
          const r = snapshots.restaurar({ n: parseInt(partes[1], 10) || 1 });
          console.log(chalk.dim(`Restaurado para ${r.restaurada.curto} (${r.restaurada.rotulo}). ${r.fotoAntes ? `O estado anterior ficou salvo como ${r.fotoAntes.curto}.` : ''} Arquivos criados depois da foto não são apagados.\n`));
        } catch (e) { console.log(chalk.red(e.message + '\n')); }
        return ask();
      }
      const fotos = snapshots.listar({});
      console.log(chalk.dim(fotos.length ? fotos.map((f, i) => `  ${i + 1}. ${f.curto} ${f.em.slice(0, 19).replace('T', ' ')} — ${f.rotulo}`).join('\n') + '\n' : 'Nenhuma foto ainda (a primeira sai no próximo turno).\n'));
      return ask();
    }
    if (cmd === '/hooks') {
      const itens = hooks.resumo();
      console.log(chalk.dim(itens.length ? itens.join('\n') + '\n' : 'Nenhum hook. Crie ~/.gemini-code/hooks.json (veja o README) para bloquear ou checar ferramentas.\n'));
      return ask();
    }
    let textoDoPlano = null;
    {
      const pm = planMode.interpretar(cmd, { ativo: modoPlano });
      if (pm) {
        if (pm.acao !== 'aviso') modoPlano = pm.ativo;
        if (pm.aviso) console.log(chalk.dim(pm.aviso + '\n'));
        if (!pm.enviar) return ask();
        textoDoPlano = pm.enviar;
        if (pm.acao === 'aprovar') console.log(chalk.dim('(plano aprovado — executando)'));
      }
    }
    if (cmd === '/custo' || cmd === '/custo zerar') {
      if (cmd === '/custo zerar') { usage.zerar(); console.log(chalk.dim('Contagem zerada.\n')); }
      else console.log(chalk.dim(usage.resumo({ limite: loadConfig().maxTokensSessao }) + '\n'));
      return ask();
    }
    if (cmd === '/passo' || cmd.startsWith('/passo ')) {
      const arg = cmd.slice('/passo'.length).trim().toLowerCase();
      if (arg === 'on' || arg === 'off') stepApproval.configurar({ ativo: arg === 'on' });
      else if (arg) { console.log(chalk.dim('Uso: /passo [on|off]\n')); return ask(); }
      else stepApproval.configurar({ ativo: !stepApproval.ativo() });
      console.log(chalk.dim(stepApproval.ativo() ? 'Passo a passo LIGADO: cada gravação de arquivo pede sua aprovação (s/n/t).\n' : 'Passo a passo desligado.\n'));
      return ask();
    }
    if (cmd === '/ate-terminar' || cmd.startsWith('/ate-terminar ') || cmd === '/até-terminar' || cmd.startsWith('/até-terminar ')) {
      const arg = cmd.replace(/^\/at[eé]-terminar/, '').trim().toLowerCase();
      if (arg === 'on' || arg === 'off') ateTerminar = arg === 'on';
      else if (arg) { console.log(chalk.dim('Uso: /ate-terminar [on|off]\n')); return ask(); }
      else ateTerminar = !ateTerminar;
      console.log(chalk.dim(ateTerminar
        ? 'Modo até terminar LIGADO: o agente continua sozinho até a tarefa estar feita (as permissões continuam sendo perguntadas; Ctrl+C para).\n'
        : 'Modo até terminar desligado.\n'));
      return ask();
    }
    if (cmd === '/melhorar' || cmd.startsWith('/melhorar ')) {
      const arg = cmd.slice('/melhorar'.length).trim().toLowerCase();
      if (arg === 'on' || arg === 'off') melhorarPedidos = arg === 'on';
      else if (arg) { console.log(chalk.dim('Uso: /melhorar [on|off]\n')); return ask(); }
      else melhorarPedidos = !melhorarPedidos;
      console.log(chalk.dim(melhorarPedidos
        ? 'Melhorar o pedido LIGADO: quando você pede para criar algo, o pedido fica mais claro antes de ir para a IA (o seu original vai junto e sempre vale). As perguntas vão direto.\n'
        : 'Melhorar o pedido desligado: os pedidos vão como você escreveu.\n'));
      return ask();
    }
    {
      // v0.87.0: /estudo — a IA vira um tutor (a mesma instrução do site; a ferramenta "estudo" fica ligada nesta sessão)
      const e = require('../src/estudo/terminal').interpretar(cmd, { atual: estudoNoChat, ultimo: ultimoEstudo });
      if (e) {
        estudoNoChat = e.estudo;
        if (estudoNoChat) { ultimoEstudo = estudoNoChat; require('../src/tools').ligarNaSessao('estudo'); }
        console.log(chalk.dim(`${paraTerminal(e.aviso)}\n`));
        return ask();
      }
    }
    if (/^\/conselho(\s|$)/i.test(cmd)) {
      // v0.89.0: o Conselho (src/conselhoCommands.js): cinco conselheiros dizem se a ideia é boa de verdade; o veredito
      // entra na conversa (e na sessão), para ela seguir dali. Ctrl+C para (nas perguntas também), e nada fica guardado.
      const parar = new AbortController();
      respostaEmAndamento = parar;
      try {
        const seguranca = require('../src/seguranca');
        const r = await require('../src/conselhoCommands').noChat(cmd, {
          history, modelName: modeloAtual, signal: parar.signal, ultra, anterior: ultimoConselho,
          escrever: (l) => imprimirLinhas([l]),
          perguntar: (t) => require('../src/ui/prompt').ask(t),
          filtrar: (t) => (seguranca.filtroLigado(loadConfig()) ? seguranca.filtrarPalavroes(t) : t),
        });
        if (r && r.history) {
          history = r.history;
          sessaoAtual = sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
          ultimoConselho = r.memoria || null;
        }
      } catch (err) {
        console.error(chalk.red(`Erro: ${paraTerminal(err && err.message ? err.message : String(err))}`));
      } finally {
        respostaEmAndamento = null;
      }
      console.log('');
      return ask();
    }
    if (/^\/aprender(\s|$)/i.test(cmd)) {
      // v0.107.0: o que ela aprendeu sozinha: ver, ensinar, mandar estudar, corrigir, desfazer (src/aprenderCommands.js)
      if (!aprendiz) { console.log(chalk.yellow('Numa sessão de convidado, ela não aprende nem mostra o que sabe do dono.\n')); return ask(); }
      const parar = new AbortController();
      respostaEmAndamento = parar;
      try {
        await require('../src/aprenderCommands').executar(cmd.slice('/aprender'.length), {
          aprendiz, noChat: true, mostrar: imprimirLinhas, sinal: parar.signal, perguntar: (t) => require('../src/ui/prompt').ask(t),
        });
      } finally { respostaEmAndamento = null; }
      console.log('');
      return ask();
    }
    if (cmd === '/ultra' || cmd.startsWith('/ultra ')) {
      const arg = cmd.slice('/ultra'.length).trim().toLowerCase();
      if (arg === 'on' || arg === 'off') ultra = arg === 'on';
      else if (arg) { console.log(chalk.dim('Uso: /ultra [on|off]\n')); return ask(); }
      else ultra = !ultra;
      console.log(chalk.dim(ultra
        ? 'Modo Ultra LIGADO: o modelo mais forte da sua chave, pensando no máximo (mais lento, e gasta mais da sua cota).\n'
        : 'Modo Ultra desligado.\n'));
      return ask();
    }
    if (cmd === '/rapido' || cmd.startsWith('/rapido ')) {
      // v0.110.0: a resposta rápida (o botão do PR #31): cada pedido pensa como um simples; o Ultra vale mais
      const arg = cmd.slice('/rapido'.length).trim().toLowerCase();
      if (arg && arg !== 'on' && arg !== 'off') { console.log(chalk.dim('Uso: /rapido [on|off]\n')); return ask(); }
      rapido = arg ? arg === 'on' : !rapido;
      console.log(chalk.dim(rapido ? 'Resposta rápida LIGADA: a IA pensa menos antes de escrever (o Ultra, quando ligado, vale mais).\n' : 'Resposta rápida desligada: a IA pensa na medida de cada pedido.\n'));
      return ask();
    }
    if (cmd === '/workflows' || cmd.startsWith('/workflows ')) {
      // v0.25.0: a lógica dos comandos /workflows mora em src/workflowCommands.js (testável sem abrir o terminal)
      const linhas = await require('../src/workflowCommands').tratar(cmd, { pasta: WORKFLOWS_DIR });
      console.log('');
      imprimirLinhas(linhas);
      console.log('');
      return ask();
    }
    {
      // v0.42.0: /aliados, /aliado NOME|off e /memoria (agentes pessoais)
      const g = aliadosCommands.chat(cmd, { agente: agenteAtivo, store: aliadosStore });
      if (g) {
        imprimirLinhas(g.linhas);
        if (g.agente !== undefined) agenteAtivo = g.agente;
        console.log('');
        return ask();
      }
    }
    if (cmd === '/commands') {
      const todos = [...customCommands.carregar({ home: require('../src/config').HOME_DIR }).values()];
      console.log(chalk.dim(todos.length
        ? todos.map((c) => `  /${c.nome}${c.descricao ? ` — ${c.descricao}` : ''} (${c.origem})`).join('\n') + '\n'
        : 'Nenhum comando seu ainda. Crie .gemini-code/commands/revisar.md (use $ARGUMENTS) e use /revisar.\n'));
      return ask();
    }
    if (cmd === '/clear' || cmd === '/nova') {
      history = [];
      sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
      console.log(chalk.dim(cmd === '/nova' ? '(conversa nova: o histórico foi zerado)\n' : '(histórico limpo e sessão salva)\n'));
      return ask();
    }
    // v0.100.0: as outras IAs nesta conversa (src/ias.js). A chave só fora do chat (gemini-code ia chave ID): pedir
    // aqui fecharia o readline do chat, e uma chave colada na conversa iria para o histórico.
    if (cmd === '/ia' || cmd.startsWith('/ia ')) {
      const ias = require('../src/ias');
      const iaCmds = require('../src/iaCommands');
      const [alvo, modelo, ...sobra] = cmd.slice('/ia'.length).trim().split(/\s+/).filter(Boolean);
      const cfg = loadConfig();
      // o mesmo critério do campo do modelo (src/ias.js pareceChave), e qualquer texto longo com cara de chave
      const pareceChave = (t) => ias.pareceChave(t, cfg) || (ias.idDe(t) === null && ias.CHAVE_OK.test(String(t || '')) && String(t).length > 60);
      if (!alvo || ['lista', 'listar', 'list'].includes(alvo.toLowerCase())) {
        imprimirLinhas(iaCmds.linhasDaLista(cfg, { noChat: true }));
        console.log(chalk.dim(`Nesta conversa: ${iaCmds.descreverModeloDaConversa(modeloAtual, cfg)}\n`));
        return ask();
      }
      if ([alvo, modelo, ...sobra].some(pareceChave)) {
        tirarDoHistorico([alvo, modelo, ...sobra].filter(pareceChave));
        console.log(chalk.red('Isso parece uma chave: não cole a chave no chat. Fora do chat: gemini-code ia chave ID (ela não aparece na tela).'));
        console.log(chalk.yellow('Se a chave já apareceu aqui, crie uma nova no site da empresa e apague a antiga.\n'));
        return ask();
      }
      if (require('../src/solo').ativo()) {
        console.log(chalk.yellow('[solo] Modo solo ligado: só o code-ia responde. Para usar outra IA: gemini-code solo off\n'));
        return ask();
      }
      const t = alvo.toLowerCase();
      if (['auto', 'config', 'padrao', 'padrão', 'off'].includes(t)) {
        modeloAtual = undefined;
        sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
        console.log(chalk.dim(`Agora: ${iaCmds.quemResponde(cfg)} (o do config)\n`));
        return ask();
      }
      if (t === 'gemini' || t === 'google') {
        modeloAtual = '@gemini';
        sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
        console.log(chalk.dim(`Agora nesta conversa: o Gemini (${paraTerminal(String(cfg.model || ''))}). /ia auto volta ao do config.\n`));
        if (!cfg.apiKey && !cfg.apiKeyLocked) console.log(chalk.yellow('Falta a chave do Gemini: gemini-code config set-key\n'));
        return ask();
      }
      const id = ias.idDe(alvo);
      if (!id || sobra.length) {
        console.log(chalk.yellow(`Uso: /ia gemini|auto|${ias.USO_DOS_IDS} [MODELO]\n`));
        return ask();
      }
      const ia = ias.info(id);
      if (!ias.chaveDe(id, cfg)) {
        console.log(chalk.yellow(`Falta a chave do ${ia.nome}. Fora do chat: gemini-code ia chave ${id}. Pegue a sua em ${ia.ondePegar}.\n`));
        return ask();
      }
      if (modelo && !ias.MODELO_OK.test(modelo)) {
        console.log(chalk.yellow('Nome de modelo inválido (letras, números e . _ : / @ + -; até 128). Os nomes: gemini-code ia modelos ' + id + '\n'));
        return ask();
      }
      modeloAtual = modelo ? `${id}:${modelo}` : `@${id}`;
      sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
      console.log(chalk.dim(`Agora nesta conversa: ${iaCmds.descreverModeloDaConversa(modeloAtual, cfg)}. /ia auto volta ao do config.\n`));
      return ask();
    }
    if ((cmd === '/local' || cmd === '/cloud' || cmd === '/auto') && require('../src/solo').ativo()) {
      console.log(chalk.yellow('[solo] Modo solo ligado: só o code-ia responde. Para usar outra IA: gemini-code solo off\n'));
      return ask();
    }
    if (cmd === '/local' || cmd === '/cloud' || cmd === '/auto' || cmd === '/codeia') {
      modeloAtual = cmd === '/local' ? '@local' : cmd === '/cloud' ? '@cloud' : cmd === '/codeia' ? '@codeia' : undefined;
      const cfg = loadConfig();
      if (cmd === '/codeia') {
        try { require('../src/code-ia/install').ensureInstalled({ log: (m) => console.log(chalk.dim(m)) }); }
        catch (err) { console.error(chalk.yellow(`[code-ia] ${err.message}`)); }
      }
      sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
      console.log(chalk.dim(
        cmd === '/codeia' ? 'Agora: code-ia (modelo próprio, local)\n'
          : cmd === '/local' ? `Agora: modelo local llama.cpp (${cfg.llamaCppModel || 'local-model'})\n`
          : cmd === '/cloud' ? `Agora: nuvem (${require('../src/iaCommands').nomeDaNuvem(cfg)})\n`
            : `Agora: automático (provider=${cfg.provider})\n`
      ));
      return ask();
    }
    if (cmd === '/ensinados' || cmd.startsWith('/esquecer')) {
      const ci = require('../src/code-ia/install');
      try {
        if (cmd === '/ensinados') {
          const l = ci.listarAnotacoes();
          console.log(chalk.dim(l.length ? `Você me ensinou ${l.length} coisa(s):\n${l.map((t) => `- ${t}`).join('\n')}\n` : 'Você ainda não me ensinou nada com /ensinar.\n'));
        } else {
          const r = ci.esquecerAnotacao(cmd.slice('/esquecer'.length).trim(), { log: (m) => console.log(chalk.dim(m)) });
          console.log(chalk.dim(`Esqueci: ${r.esquecida}\n`));
        }
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}\n`)); }
      return ask();
    }
    if (cmd.startsWith('/ensinar')) {
      const resto = cmd.slice('/ensinar'.length).trim();
      const i = resto.indexOf('::');
      try {
        if (i < 0) throw new Error('Use: /ensinar pergunta :: resposta');
        const r = require('../src/code-ia/install').anotar(resto.slice(0, i), resto.slice(i + 2), { log: (m) => console.log(chalk.dim(m)) });
        console.log(chalk.dim(`${r.substituiu ? 'Atualizei' : 'Aprendi'}! O code-ia agora tem ${r.stats.blocos} blocos de conhecimento.\n`));
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}\n`)); }
      return ask();
    }
    if (cmd === '/modelos' || cmd.startsWith('/modelos ')) {
      // v0.107.0: a mesma escolha do site e do "gemini-code modelos": o número é o da última lista mostrada aqui
      const partes = cmd.slice('/modelos'.length).trim().split(/\s+/).filter(Boolean);
      const r = await require('../src/modelosCommands').executar(partes, { mostrar: imprimirLinhas, noChat: true, mostrados: modelosMostrados });
      if (r.chave) tirarDoHistorico(partes.filter((p) => p.length >= 16));
      imprimirLinhas(r.linhas);
      if (r.mostrados) modelosMostrados = r.mostrados;
      if (r.mudou === 'normal' && modeloAtual !== undefined) {
        // a troca só desta conversa (/ia, /model) sai da frente: a pessoa acabou de escolher para todas
        modeloAtual = undefined;
        sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
      }
      if (r.mudou === 'normal' && agenteAtivo && agenteAtivo.modelName) console.log(chalk.yellow('O aliado desta conversa usa o modelo dele: a troca vale com /aliado off.'));
      console.log('');
      return ask();
    }
    if (cmd === '/model' || cmd.startsWith('/model ')) {
      const novoModelo = cmd.slice('/model'.length).trim();
      const iaCmds = require('../src/iaCommands');
      const outra = novoModelo ? iaCmds.iaDoModelo(novoModelo) : null;
      if (!novoModelo) {
        console.log(chalk.dim(`Modelo atual: ${iaCmds.descreverModeloDaConversa(modeloAtual, loadConfig())} (uso: /model NOME; outras IAs: /ia)\n`));
      } else if (outra) {
        // v0.100.0: "/model claude" ou "/model gpt-5" iam para o Gemini com um nome que ele não tem
        const nomeDaIa = require('../src/ias').info(outra.id).nome;
        console.log(chalk.yellow(`Esse é do ${nomeDaIa}: use /ia ${outra.id}${outra.modelo ? ` ${outra.modelo}` : ''}\n`));
      } else if (require('../src/modeloHydrogen').ehApelidoHydrogen(novoModelo)) {
        const resolvido = await require('../src/gemini').resolverModeloHydrogen();
        if (!resolvido.consultaOk) {
          console.log(chalk.yellow('Não consegui consultar os modelos da sua chave agora; mantive o modelo atual.\n'));
        } else if (!resolvido.modelo) {
          console.log(chalk.yellow('sua chave ainda não enxerga o Gemini 4 Hydrogen. Mantive o modelo atual.\n'));
        } else {
          modeloAtual = resolvido.modelo;
          sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
          console.log(chalk.dim(`Modelo trocado para: Gemini 4 Hydrogen (${modeloAtual})\n`));
        }
      } else {
        modeloAtual = novoModelo;
        sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
        console.log(chalk.dim(`Modelo trocado para: ${novoModelo}\n`));
      }
      return ask();
    }
    if (cmd.startsWith('/save')) {
      const nomeArg = cmd.slice('/save'.length).trim() || undefined;
      try {
        const arquivo = salvarHistorico(history, nomeArg);
        sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual, ...(nomeArg ? { name: nomeArg } : {}) });
        console.log(chalk.dim(`Histórico salvo em: ${arquivo}\nSessão persistente atualizada: ${sessaoAtual.id}\n`));
      } catch (err) {
        console.error(chalk.red('Erro ao salvar: ' + err.message));
      }
      return ask();
    }

    if (cmd.startsWith('/session')) {
      const [sub, ...args] = cmd.slice('/session'.length).trim().split(/\s+/).filter(Boolean);
      try {
        if (sub === 'list' || !sub) {
          const lista = sessoes.list({ limit: 30 });
          console.log(lista.length ? lista.map((s) => `${s.id === sessaoAtual.id ? '* ' : '  '}${s.id} | ${s.name} | ${s.messageCount} mensagens | ${s.updatedAt}`).join('\n') + '\n' : 'Nenhuma sessão salva.\n');
        } else if (sub === 'new') {
          sessaoAtual = sessoes.create(args.join(' ') || undefined, { modelName: modeloAtual });
          history = [];
          console.log(chalk.dim(`Nova sessão: ${sessaoAtual.name} (${sessaoAtual.id})\n`));
        } else if (sub === 'use' || sub === 'load' || sub === 'resume') {
          const existente = sessoes.get(args[0]);
          if (!existente) throw new Error('Sessão não encontrada. Use /session list.');
          sessaoAtual = sessoes.setActive(existente.id);
          history = sessaoAtual.history;
          modeloAtual = sessaoAtual.modelName || undefined;
          console.log(chalk.dim(`Sessão retomada: ${sessaoAtual.name} (${sessaoAtual.id}), ${history.length} mensagens.\n`));
        } else if (sub === 'rename') {
          const nome = args.join(' ');
          if (!nome) throw new Error('Uso: /session rename NOVO_NOME');
          sessaoAtual = sessoes.save(sessaoAtual.id, { name: nome });
          console.log(chalk.dim(`Sessão renomeada: ${sessaoAtual.name}\n`));
        } else if (sub === 'show') {
          console.log(JSON.stringify({ ...sessoes.get(sessaoAtual.id), history: `[${history.length} mensagens]` }, null, 2));
        } else {
          console.log('Uso: /session list | new [nome] | use ID | rename NOME | show\n');
        }
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}\n`)); }
      return ask();
    }

    if (cmd.startsWith('/agenda')) {
      const argsStr = cmd.slice('/agenda'.length).trim();
      const [sub, ...restoArr] = argsStr.split(/\s+/);
      const resto = restoArr.join(' ');
      try {
        if (sub === 'add') {
          const { texto, ...opts } = extrairFlagsAgenda(resto);
          const evento = agenda.adicionarEvento(texto, opts);
          console.log(chalk.dim(`Marcado para ${evento.data}: "${evento.texto}"\n`));
        } else if (sub === 'dia') {
          const dia = restoArr[0];
          const { data, eventos } = agenda.eventosDoDia({ dia });
          console.log(eventos.length
            ? chalk.dim(`Em ${data}:\n${eventos.map(formatarEvento).join('\n')}\n`)
            : chalk.dim(`Nada marcado em ${data}.\n`));
        } else if (sub === 'listar' || !sub) {
          const eventos = agenda.listarEventos();
          console.log(eventos.length
            ? chalk.dim(`Agenda:\n${eventos.map(formatarEvento).join('\n')}\n`)
            : chalk.dim('Agenda vazia.\n'));
        } else if (sub === 'remover') {
          console.log(chalk.dim(agenda.removerEvento(restoArr[0]) ? 'Removido.\n' : 'Id não encontrado.\n'));
        } else {
          console.log(chalk.dim('Uso: /agenda add texto --dia N | /agenda dia N | /agenda listar | /agenda remover ID\n'));
        }
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
      }
      return ask();
    }

    if (cmd.startsWith('/projetos')) {
      const lista = projetos.listarProjetos();
      console.log(lista.length
        ? chalk.dim(lista.map((p) => `  ${p.nome}${p.pasta ? ` (${p.pasta})` : ''}${p.nota ? ` — ${p.nota}` : ''}`).join('\n') + '\n')
        : chalk.dim('Nenhum projeto registrado (gemini-code projetos add "nome" [pasta] fora do chat).\n'));
      return ask();
    }

    if (cmd.startsWith('/ciencia')) {
      const pergunta = cmd.slice('/ciencia'.length).trim();
      if (!pergunta) {
        console.log(chalk.dim('Uso: /ciencia pergunta (ex.: /ciencia quanto tempo passa em 1 segundo perto de um buraco negro?)\n'));
        return ask();
      }
      const parar = new AbortController(); // v0.49.1: Ctrl+C para esta resposta também
      respostaEmAndamento = parar;
      try {
        process.stdout.write(chalk.green('\ngemini-code> '));
        let streamed = false;
        // v0.73.0: o que aparece sai sem palavrão (src/seguranca.js)
        const filtroCiencia = require('../src/seguranca').filtroDaConfig(loadConfig());
        const desenho = desenhoDaResposta('gemini-code> '.length);
        const daCiencia = await runOnce(pergunta, {
          extraSystemInstruction: INSTRUCAO_MODO_CIENCIA,
          onText: (pedaco) => { if (parar.signal.aborted) return; streamed = true; process.stdout.write(desenho.empurrar(paraTerminal(filtroCiencia.empurrar(pedaco)))); },
          antesDeEscrever: () => { if (streamed && !parar.signal.aborted) process.stdout.write(desenho.empurrar(paraTerminal(filtroCiencia.fim())) + desenho.fim()); },
          signal: parar.signal,
        });
        const { text, interrompido } = daCiencia;
        if (streamed && !parar.signal.aborted) process.stdout.write(desenho.empurrar(paraTerminal(filtroCiencia.fim())) + desenho.fim());
        if (interrompido) console.log(chalk.yellow('(resposta parada)\n'));
        else {
          if (!streamed) process.stdout.write(desenho.empurrar(paraTerminal(require('../src/seguranca').filtroLigado(loadConfig()) ? require('../src/seguranca').filtrarPalavroes(text) : text)) + desenho.fim());
          console.log('\n');
          mostrarFontes(daCiencia);
        }
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
      }
      respostaEmAndamento = null;
      return ask();
    }

    // v0.74.0: a IA encerrou esta conversa (foi ofendida): só uma conversa nova continua
    if (require('../src/seguranca').historicoEncerrado(history)) {
      console.log(chalk.yellow(`${require('../src/seguranca').AVISO_ENCERRADA} Digite /nova.\n`));
      return ask();
    }
    let textoEnviado = textoDoPlano || line;
    let ensina = !textoDoPlano; // v0.107.0: só o que a pessoa escreveu ensina: nunca o texto de um comando salvo, nem uma chave
    if (cmd.startsWith('/') && !textoDoPlano) {
      const comandos = customCommands.carregar({ home: require('../src/config').HOME_DIR });
      const custom = customCommands.resolver(cmd, comandos);
      if (custom) { textoEnviado = custom.texto; ensina = false; console.log(chalk.dim(`(comando /${custom.nome})`)); }
      else if (cmd === '/') { console.log(chalk.dim('Digite /help para ver os comandos do chat.\n')); return ask(); }
      else if (cmd === '/imagem') { console.log(chalk.dim('Uso: /imagem ARQUIVO [pergunta] — manda a imagem (png, jpg, webp ou gif) junto com a pergunta.\n')); return ask(); }
      else if (!/^\/(imagem|foto)(\s|$)/.test(cmd) && /^\/[^\s/]+(\s|$)/.test(cmd)) {
        // v0.90.0: um /comando que não existe não vai para a IA (antes ia como mensagem e gastava a chamada); um
        // caminho como "/etc/hosts o que é isto?" ainda vai
        const nome = cmd.split(/\s/)[0].slice(0, 40);
        const parecido = comandosChat.parecido(nome, [...(comandos ? comandos.keys() : [])].map((k) => `/${k}`)); // ou um seu, de .gemini-code/commands
        console.log(chalk.yellow(`Comando desconhecido: ${paraTerminal(nome)}.${parecido ? ` Você quis dizer: ${parecido}?` : ''} Todos os comandos: /help\n`));
        return ask();
      }
    }
    // v0.42.0: "@nome mensagem" vai só esta vez para um agente pessoal; numa conversa vazia com um agente,
    // um número escolhe um dos iniciadores dele.
    let agenteDoTurno = agenteAtivo;
    if (!textoDoPlano) {
      const men = aliadosCommands.mencao(line, aliadosStore);
      const ini = men ? null : aliadosCommands.iniciadorEscolhido(agenteAtivo, line, history.length === 0);
      if (men) { agenteDoTurno = men.agente; textoEnviado = men.mensagem; console.log(chalk.dim(`(só esta mensagem vai para o aliado ${men.agente.name})`)); }
      else if (ini) { textoEnviado = ini; console.log(chalk.dim(`(${ini})`)); }
    }
    // v0.41.0: /imagem CAMINHO [pergunta] e /foto [pergunta] (câmera do celular via Termux:API) mandam imagem ao agente.
    let imagensDoTurno = [];
    if (cmd.startsWith('/imagem ') || cmd === '/foto' || cmd.startsWith('/foto ')) {
      try {
        let arquivo;
        let resto;
        if (cmd.startsWith('/imagem ')) {
          const m = cmd.slice('/imagem '.length).trim().match(/^(?:"([^"]+)"|(\S+))\s*([\s\S]*)$/);
          arquivo = m && (m[1] || m[2]);
          resto = m ? m[3] : '';
        } else {
          arquivo = path.join(require('os').tmpdir(), `gemini-code-foto-${Date.now()}.jpg`);
          console.log(chalk.dim('(tirando foto com a câmera...)'));
          arquivo = await require('../src/camera').foto({ saida: arquivo }); // v0.107.0: a webcam do computador também
          resto = cmd.replace(/^\/foto\s*/, '');
        }
        imagensDoTurno = [require('../src/imagens').lerImagem(arquivo)];
        textoEnviado = resto || 'Descreva esta imagem e aponte o que for relevante para o que estamos fazendo.';
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        return ask();
      }
    }
    // v0.75.0: uma chave colada (a string do MongoDB, um token de API) não vai para a IA nem para a sessão guardada
    // sem a pessoa escolher: guardar no cofre de segredos (a IA recebe só o nome) ou mandar assim
    let linhaParaRegistro = line;
    let notaDoCofre = '';
    {
      const S = require('../src/site/publico/segredos-nucleo');
      const achados = S.acharSegredos(textoEnviado);
      if (achados.length) {
        tirarDoHistorico([...achados, ...S.acharSegredos(line)].map((a) => a.valor));
        const tipos = [...new Set(achados.map((a) => a.rotulo))].join(', ');
        console.log(chalk.yellow(`\n🔒 Sua mensagem parece ter ${achados.length > 1 ? 'chaves' : 'uma chave'} (${tipos}). A IA não precisa ver: no cofre de segredos (cifrado), ela recebe só o nome.`));
        const escolha = String(await require('../src/ui/prompt').ask('   [g] guardar no cofre e mandar só o nome · [m] mandar com a chave · [c] cancelar (g/m/c) ') || '').trim().toLowerCase();
        if (escolha === 'c' || escolha === 'cancelar' || (escolha && !['g', 'guardar', 'm', 'mandar'].includes(escolha))) {
          console.log(chalk.dim('Nada foi enviado.\n'));
          return ask();
        }
        linhaParaRegistro = S.tirarDoTexto(line, S.acharSegredos(line));
        if (escolha === 'm' || escolha === 'mandar') {
          ensina = false;
          console.log(chalk.dim('(vai com a chave: ela vai para a IA e fica na sessão)'));
        } else {
          try {
            const cofre = require('../src/cofre');
            const r = cofre.guardarAchados(cofre.padrao(), achados, { descricao: 'colada no chat do terminal' });
            textoEnviado = S.trocarPorNomes(textoEnviado, r.achados);
            notaDoCofre = `\n\n${S.notaParaIA(r.nomes.map((x) => x.nome))}`;
            for (const g of r.nomes) console.log(chalk.green(`🔒 ${g.novo ? 'Guardei' : 'Já estava no cofre:'} ${g.nome} (${g.rotulo})${g.novo ? ' no cofre, cifrado' : ''}. A IA recebe só $${g.nome}.`));
          } catch (err) {
            console.log(chalk.red(`Não consegui guardar no cofre: ${paraTerminal(err.message)}. Nada foi enviado.\n`));
            return ask();
          }
        }
      }
    }
    // v0.15.0: contexto grande = cada chamada fica cara. Compacta sozinho (sem chamar modelo, sem custo).
    if (usage.contextoGrande(loadConfig().autoCompactTokens, { ctxLocal: require('../src/providers/llamacpp').ctxTamanho(loadConfig()) })) {
      const rc = compactar(history);
      if (rc.compactou) {
        history = rc.history;
        usage.contextoCompactado();
        sessaoAtual = sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
        console.log(chalk.dim(`(contexto grande: compactei ${rc.removidas} mensagens antigas sozinho para gastar menos)`));
      }
    }
    rewind.iniciarTurno(linhaParaRegistro);
    const autoGit = loadConfig().autoGit !== false;
    if (autoGit) snapshots.tirar({ rotulo: `antes: ${linhaParaRegistro}` });
    let guardouParcial = false;
    const comecouEm = Date.now(); // v0.110.0: uma resposta demorada avisa quando termina
    try {
      // Com agente pessoal: instruções, memória, trechos do conhecimento, ferramentas e modelo dele; o modo
      // plano só restringe (interseção das ferramentas). O modelo do agente, se definido, vale sobre o /model.
      const restricao = require('../src/estudo/terminal').opcoes(planMode.opcoes(modoPlano), estudoNoChat); // v0.87.0: + o tutor
      const turno = agenteDoTurno ? personalAgents.prepararTurno(aliadosStore, agenteDoTurno, textoEnviado, { restricao }) : null;
      // v0.46.0: aliado de saúde — aviso de emergência por regras fixas, antes da resposta da IA
      if (turno && turno.alerta) console.log(chalk.red(`\n${turno.alerta}`));
      let streamed = false;
      const parar = new AbortController();
      respostaEmAndamento = parar;
      // v0.74.0: o "Melhorar o pedido": antes de ir, o pedido fica mais claro (a IA recebe o original junto, e ele vale).
      // v0.107.0: só quando a pessoa pede para criar algo; uma pergunta vai direto, sem esperar outro pedido, e um pedido
      // simples pensa pouco antes da primeira palavra (src/site/publico/resposta-nucleo.js)
      const cfgDoTurno = loadConfig();
      // v0.107.0: o que ela já aprendeu e serve a este pedido (um aliado tem a memória dele)
      const fala = textoEnviado;
      const notas = aprendiz && process.stdin.isTTY && !agenteDoTurno ? await aprendiz.preparar(fala, { conversa: sessaoAtual.id, aprende: ensina }) : null;
      const doPedido = require('../src/site/publico/resposta-nucleo');
      const nivelDoTurno = textoDoPlano ? '' : doPedido.avaliar(textoEnviado, { anexos: imagensDoTurno.length > 0, contexto: Boolean(modoPlano || estudoNoChat) }).nivel;
      if (melhorarPedidos && cfgDoTurno.apiKey && !textoDoPlano && !imagensDoTurno.length && doPedido.valeMelhorarAntes(textoEnviado)
        && require('../src/site/publico/melhorar-nucleo').precisaMelhorar(textoEnviado)) {
        console.log(chalk.dim('\n✨ melhorando o pedido…'));
        const m = await require('../src/melhorarPedido').melhorar(textoEnviado, { cfg: cfgDoTurno, signal: parar.signal });
        if (m.melhorado && !parar.signal.aborted) {
          console.log(chalk.dim(`✨ pedido melhorado:\n${paraTerminal(m.melhorado).split('\n').map((l) => `   ${l}`).join('\n')}`));
          textoEnviado = m.texto;
        } else if (m.motivo && m.motivo !== 'parado' && !m.indisponivel) console.log(chalk.dim(`(não deu para melhorar: ${paraTerminal(m.motivo)}; vai como você escreveu)`));
      }
      // v0.75.0: a nota do cofre (só os nomes) vai depois do pedido (e do melhorado)
      if (notaDoCofre) textoEnviado += notaDoCofre;
      const quemFala = `${agenteDoTurno ? agenteDoTurno.name : 'gemini-code'}> `;
      process.stdout.write(chalk.green(`\n${quemFala}`));
      const desenho = desenhoDaResposta(respostaTerminal.colunas(quemFala));
      // v0.73.0: o que aparece sai sem palavrão (src/seguranca.js); o fim de uma palavra espera o próximo pedaço
      const seguranca = require('../src/seguranca');
      const filtroDoTurno = seguranca.filtroDaConfig(loadConfig());
      // v0.73.0: o modo Ultra (src/ultra.js): o modelo mais forte da chave, pensando no máximo; sem cota, o de sempre
      let proDoTurno = null;
      // v0.100.0: numa conversa com outra IA (/ia claude), o Ultra automático é só o pensamento no máximo: o "pro" do
      // Gemini trocaria a IA que a pessoa escolheu (v0.107.0: o modelo escolhido para o Ultra vale sempre)
      const comOutraIa = Boolean(require('../src/provider').iaDoNome(modeloAtual));
      if (ultra) { try { proDoTurno = await require('../src/ultra').modeloUltra(loadConfig(), { comOutraIa }); } catch { proDoTurno = null; } }
      const rodarCom = (modelo) => runOnce(textoEnviado, {
        history,
        modelName: modelo || modeloAtual,
        imagens: imagensDoTurno,
        ...(turno ? turno.opcoes : restricao),
        ...(ateTerminar && !modoPlano ? { ateTerminar: true } : {}),
        ...(ultra ? { modoPensamento: 'alto' } : {}),
        ...(rapido && !ultra ? { nivel: 'simples' } : nivelDoTurno ? { nivel: nivelDoTurno } : {}),
        ...(notas ? { aprendido: { fixo: notas.fixo, junto: notas.junto } } : {}),
        onText: (pedaco) => {
          if (parar.signal.aborted) return; // o que ainda chegar depois do Ctrl+C não aparece
          streamed = true;
          process.stdout.write(desenho.empurrar(paraTerminal(filtroDoTurno.empurrar(pedaco))));
        },
        // o fim da fala que o filtro segurava sai antes do aviso do agente (a ferramenta, o "continuando")
        antesDeEscrever: () => { if (streamed && !parar.signal.aborted) process.stdout.write(desenho.empurrar(paraTerminal(filtroDoTurno.fim())) + desenho.fim()); },
        signal: parar.signal,
      });
      const rodar = () => require('../src/ultra').rodarUltra({
        pro: proDoTurno, padrao: modeloAtual, rodar: rodarCom, emitiu: () => streamed, parado: () => parar.signal.aborted,
        avisar: (t) => console.log(chalk.yellow(`\n${t}`)),
      });
      let resultadoDoTurno;
      try {
        resultadoDoTurno = await (turno ? personalAgents.comAgente(turno.ctx, rodar) : rodar());
      } catch (e) {
        // v0.73.0: um erro no meio (a rede caiu, o Gemini ocupado) não perde o que já foi feito (as ferramentas que
        // rodaram): a conversa fica com isso, marcado como parado por erro, e "continue" segue dali (src/agent.js)
        if (streamed && !parar.signal.aborted) process.stdout.write(desenho.empurrar(paraTerminal(filtroDoTurno.fim())) + desenho.fim());
        if (!parar.signal.aborted && e && Array.isArray(e.historicoParcial) && e.historicoParcial.length > history.length) {
          history = e.historicoParcial;
          sessaoAtual = sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
          guardouParcial = true;
        }
        throw e;
      }
      const { text, history: newHistory, interrompido, encerrada } = resultadoDoTurno;
      history = newHistory;
      sessaoAtual = sessoes.save(sessaoAtual.id, { history, modelName: modeloAtual });
      try { artifacts.createArtifact({ title: line.slice(0, 120), type: 'turno-chat', status: 'concluido', summary: text.slice(0, 1000), content: text, taskId: sessaoAtual.id, cwd: process.cwd(), metadata: { sessionId: sessaoAtual.id, ...(agenteDoTurno ? { agentePessoal: agenteDoTurno.name } : {}) } }); } catch { /* relatório é best-effort e não pode travar o chat */ }
      // Se nada foi impresso via streaming (ex.: resposta veio só como
      // functionCalls sem texto acompanhando, ou streaming desabilitado),
      // imprime o texto completo agora.
      if (streamed && !parar.signal.aborted) process.stdout.write(desenho.empurrar(paraTerminal(filtroDoTurno.fim())) + desenho.fim());
      if (interrompido) console.log(chalk.yellow('(resposta parada)\n'));
      else {
        if (!streamed) process.stdout.write(desenho.empurrar(paraTerminal(seguranca.filtroLigado(loadConfig()) ? seguranca.filtrarPalavroes(text) : text)) + desenho.fim());
        console.log('\n');
        mostrarFontes(resultadoDoTurno);
      }
      if (encerrada) console.log(chalk.yellow(`${seguranca.AVISO_ENCERRADA} Digite /nova.\n`));
      if (notas && notas.ligado && ensina && !interrompido && !encerrada) {
        // a lição sai em segundo plano: a pessoa já pode escrever, e o aviso espera ela não estar escrevendo
        aprendiz.depois({ fala, historico: history, conversa: sessaoAtual.id, ids: notas.ids, sobre: notas.sobre });
        aprendiz.estudarDepois({ livre: () => !respostaEmAndamento && !rl.line });
        aprendiz.novidades().then((n) => { paraDizer.push(...require('../src/aprenderCommands').linhasDasNovidades(n)); dizerOQueAprendeu(); }, () => {});
      }
    } catch (err) {
      console.error(chalk.red('Erro: ' + err.message));
      if (guardouParcial) console.log(chalk.yellow('O que já tinha sido feito ficou guardado: escreva "continue" para seguir de onde parou.\n'));
    }
    if (process.stdout.isTTY && !(respostaEmAndamento && respostaEmAndamento.signal.aborted) && require('../src/ui/sino').tocar(Date.now() - comecouEm, loadConfig())) process.stdout.write('\u0007');
    respostaEmAndamento = null;
    if (modoPlano) console.log(chalk.dim('(modo plano: nada foi alterado. /aprovar executa, /plano off cancela)\n'));
    const rw = rewind.finalizarTurno();
    if (autoGit) { const f = snapshots.tirar({ rotulo: `depois: ${line}` }); if (f) console.log(chalk.dim(`(foto ${f.curto} salva — /snapshots lista, /snapshots restaurar N volta)`)); }
    if (rw) console.log(chalk.dim(`(${rw.arquivos} arquivo(s) gravado(s) neste turno — /rewind desfaz)\n`));
    ask();
  };
  const rotulo = () => [agenteAtivo && agenteAtivo.name, modoPlano && 'plano', ateTerminar && !modoPlano && 'até terminar', estudoNoChat && 'estudo'].filter(Boolean).join(' · ');
  const ask = () => {
    if (fechado) return encerrarComLimpeza();
    dizerOQueAprendeu();
    noPrompt = true;
    // a mensagem chegou (mesmo que a colagem ainda esteja juntando linhas): o fim da entrada não corta mais nada
    return perguntarColando(rl, chalk.cyan(rotulo() ? `você [${rotulo()}]> ` : 'você> '), tratarLinha, 150, () => { noPrompt = false; });
  };
  if (primeiraMensagem) tratarLinha(primeiraMensagem); else ask();
}

// Comandos que nunca precisam da apiKey (ajuda/versão, e "config" porque os
// próprios subcomandos de config/passphrase se viram sozinhos com o cadeado)
// não devem interromper o usuário pedindo a chave de segurança à toa.
// "agenda" e "projetos" são só arquivo local (sem API key nenhuma
// envolvida) — pedir a chave de segurança pra só ver a lista seria atrito
// à toa.
const COMANDOS_SEM_DESBLOQUEIO = new Set([undefined, 'help', '--help', 'version', '--version', '-v', 'desinstalar', 'uninstall', 'config', 'conversas', 'plugins', 'confianca', 'trust', 'agenda', 'projetos', 'backups', 'routines', 'sessions', 'checkpoints', 'artifacts', 'context', 'doctor', 'solo', 'security', 'profiles', 'agents', 'code-ia', 'codeia', 'adb', 'futebol', 'treinador', 'holograma', 'hologram', 'reversa', 'analisar', 'protecao', 'proteção', 'ciber', 'cyber', 'seguranca', 'segurança', 'google', 'webapp', 'web-app', 'criptografia', 'crypto', 'ia', 'ias']);

// v0.61.0: do "xadrez", só a página (o site, onde a IA conversa) usa a chave; jogar, analisar e os problemas não.
const COMANDOS_XADREZ = new Set(['xadrez', 'chess']);
function xadrezUsaModelo() {
  const sub = rest[0];
  return sub === undefined || sub === 'abrir' || String(sub).startsWith('--');
}
// v0.62.0: da "biblia", igual — só a página usa a chave (ler, buscar, planos e baixar, não)
const COMANDOS_BIBLIA = new Set(['biblia', 'bíblia', 'bible']);
// v0.63.0: das automações, só a página (onde a IA ajuda a montar) usa a chave; "rodar" chama o modelo só num nó agente
const COMANDOS_AUTOMACAO = new Set(['automacao', 'automacoes', 'automação', 'automações', 'nodes', 'fluxos']);
// v0.66.0: do modo treino, só a página (onde a IA ajuda) usa a chave; registrar, carga, lista e apagar não
const COMANDOS_TREINO = new Set(['treino', 'treinos', 'training']);
// v0.87.0: do modo de estudo, só a página (onde o tutor conversa) usa a chave; plano, niveis e aliado não
const COMANDOS_ESTUDO = new Set(['estudo', 'estudar', 'study']);
// v0.107.0: do que ela aprendeu sozinha, só estudar um assunto chama a IA
const COMANDOS_APRENDER = new Set(['aprender', 'aprendizado', 'learn']);
// v0.89.0: do Conselho, a ajuda e a lista dos objetivos não chamam a IA
const COMANDOS_CONSELHO = new Set(['conselho', 'council']);
function conselhoUsaModelo() {
  const sub = String(rest[0] || '').toLowerCase();
  return rest.length > 0 && !['ajuda', 'help', '--help', '-h'].includes(sub) && !(sub === 'objetivos' && rest.length === 1);
}
// v0.67.0: do estúdio de música, só a página (onde a IA compõe) usa a chave; compor, analisar, teoria e exportar não
const COMANDOS_MUSICA = new Set(['musica', 'música', 'music', 'estudio', 'estúdio']);
// v0.85.0: o que o "media" faz no aparelho (música e efeito sintetizados, edição e holograma pelo FFmpeg): não usa a
// API key (não pede a chave de segurança) nem outra IA (roda no modo solo)
const MEDIA_LOCAL = new Set(['music', 'sound', 'local-edit', 'hologram-2d', 'hologram-pyramid']);
// v0.94.0: "media music --ia" é a Lyria do Google (usa a API key e a cota paga): não é local
function mediaEhLocal() {
  if (cmd !== 'media' || !MEDIA_LOCAL.has(rest[0])) return false;
  return !(rest[0] === 'music' && rest.slice(1).some((a) => a === '--ia' || a === '--ai'));
}

// v0.42.0: de "aliados", só conversar (chat/run) e criar com --ia chamam o modelo.
function aliadosUsaModelo() {
  const sub = String(rest[0] || '').toLowerCase();
  return ['chat', 'conversar', 'run', 'perguntar', 'ask'].includes(sub) || rest.includes('--ia') || rest.includes('--ai') || rest.some((a) => /^--(ia|ai)=/.test(a));
}

async function garantirDesbloqueio() {
  if (COMANDOS_SEM_DESBLOQUEIO.has(cmd)) return;
  if (COMANDOS_ALIADOS.has(cmd) && !aliadosUsaModelo()) return;
  if (COMANDOS_XADREZ.has(cmd) && !xadrezUsaModelo()) return;
  if (COMANDOS_BIBLIA.has(cmd) && !xadrezUsaModelo()) return;
  if (COMANDOS_AUTOMACAO.has(cmd) && !xadrezUsaModelo() && rest[0] !== 'rodar') return;
  if (COMANDOS_TREINO.has(cmd) && !xadrezUsaModelo()) return;
  if (COMANDOS_MUSICA.has(cmd) && !xadrezUsaModelo()) return;
  if (COMANDOS_ESTUDO.has(cmd) && !xadrezUsaModelo()) return;
  if (COMANDOS_CONSELHO.has(cmd) && !conselhoUsaModelo()) return;
  if (COMANDOS_APRENDER.has(cmd) && !['estudar', 'estude', 'estuda'].includes(String(rest[0] || '').toLowerCase())) return;
  // v0.107.0: o widget nunca pede a senha (não há quem digite): com a chave trancada, a resposta dele diz o que fazer
  if (cmd === 'widget' && rest[0] !== '--abrir') return;
  if (SITE_DO_APP) return; // o site aberto pelo app do Android ou por um ícone: idem (src/siteComando.js)
  if (mediaEhLocal()) return;
  const cfg = loadConfig();
  if (!security.isLocked(cfg) || security.getSessionApiKey()) return;

  console.log(chalk.dim('\n[gemini-code] API key protegida por chave de segurança.'));
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    // v0.73.0: a senha não aparece na tela enquanto é digitada
    const [senha] = await require('../src/ui/prompt').perguntarSegredos(['Chave de segurança: ']);
    if (security.unlock(senha)) {
      if (security.getSessionRole() === 'guest') {
        console.log(chalk.yellow(
          `\n[gemini-code] Sessão de convidado — acesso limitado a: ${security.GUEST_ALLOWED_TOOLS.join(', ')}.\n`
        ));
      }
      return;
    }
    console.log('Chave incorreta.');
  }
  throw new Error('Não foi possível desbloquear a API key (3 tentativas incorretas). Rode o comando de novo.');
}

// Geração de mídia/imagem consome cota da API paga pelo dono — convidado não
// deveria conseguir gastar isso mesmo tendo a chave de convidado em mãos.
function bloquearSeConvidado(mensagem) {
  if (security.getSessionRole() === 'guest') {
    console.log(chalk.yellow(`[gemini-code] Não disponível na sessão de convidado: ${mensagem}`));
    return true;
  }
  return false;
}

// Quando o provedor code-ia é selecionado, prepara o modelo pequeno de conhecimento.
// O padrão é o LLM geral local via llama.cpp; o modelo GGUF é baixado pelo usuário.
const COMANDOS_COM_MODELO = new Set(['chat', 'run', 'genait', 'sub', 'agent', 'live', 'voice', 'ciencia', 'widget']);
const COMANDOS_ALIADOS = new Set(['aliados', 'aliado']);
function bootstrapCodeIa() {
  if (!COMANDOS_COM_MODELO.has(cmd) && !(COMANDOS_ALIADOS.has(cmd) && aliadosUsaModelo())) return;
  if (cmd === 'voice' && rest[0] !== 'listen') return; // falar, escolher a voz e testar o microfone não usam o modelo
  if (cmd === 'widget' && ['--ver', '--abrir'].includes(rest[0])) return;
  if (loadConfig().provider !== 'code-ia' && !require('../src/solo').ativo()) return;
  try {
    require('../src/code-ia/install').ensureInstalled({ log: (m) => console.log(chalk.dim(m)) });
  } catch (err) {
    console.error(chalk.yellow(`[code-ia] não consegui instalar o modelo próprio agora: ${err.message}`));
  }
}

// v0.41.0: run --json — desde o início (inclusive a instalação do code-ia e o desbloqueio), tudo que não é
// o JSON final vai para o stderr; o JSON sai pelo stdout original, numa linha só.
const MODO_JSON = cmd === 'run' && rest.includes('--json');
const escreverStdout = process.stdout.write.bind(process.stdout);
function escreverJson(obj) { escreverStdout(JSON.stringify(obj) + '\n'); }
// v0.107.0: o widget do Android lê a saída deste comando: só o bloco dele sai pelo stdout (src/widget.js, montarSaida)
const MODO_WIDGET = cmd === 'widget' && [undefined, '--nova', '--ver'].includes(rest[0]) && !(rest[0] === undefined && process.stdin.isTTY);
// v0.107.0: os dois comandos fixos do app do Android para o site do Termux: '--app' (liga) e '--endereco' (diz onde está); e o
// do ícone do computador, '--sem-terminal' (src/pc/app.js). Nenhum tem quem digite a senha da chave
const SITE_DO_APP = ['site', 'web', 'painel'].includes(cmd) && rest.length === 1 && ['--app', '--endereco', '--sem-terminal'].includes(rest[0]) ? rest[0] : '';

async function main() {
  if (MODO_JSON || MODO_WIDGET || SITE_DO_APP === '--endereco') process.stdout.write = (...a) => process.stderr.write(...a);
  require('../src/solo').instalarGuarda();
  if (pedidoDeAjuda()) return;
  if (!SO_AJUDA) await garantirDesbloqueio();
  const solo = require('../src/solo');
  if (solo.ativo() && !SO_AJUDA) {
    const bloqueado = new Set(['design', 'media', 'live', 'models', 'modelos', 'ollama']);
    const mediaLocal = mediaEhLocal();
    if ((bloqueado.has(cmd) && !mediaLocal) || (cmd === 'llamacpp' && rest[0] === 'start')) {
      console.log(chalk.yellow(`[solo] "${cmd}" depende de outra IA e está bloqueado no modo solo (só o code-ia roda). Para sair: gemini-code solo off`));
      process.exitCode = 1;
      return;
    }
  }
  if (!SO_AJUDA) bootstrapCodeIa();
  switch (cmd) {
    case 'help':
    case '--help':
    case '-h':
      return printHelp();

    case undefined: {
      // O chat usa o LLM local como padrão. Só instala a code-ia pequena se ela foi escolhida.
      const cfg = loadConfig();
      if (cfg.provider === 'code-ia') {
        const info = require('../src/code-ia/install').ensureInstalled({ log: (m) => console.log(chalk.dim(m)) });
        if (info.acao === 'ok' && cfg.apiKey) return printHelp();
      } else if (cfg.apiKey) {
        return printHelp();
      }
      return chatLoop();
    }

    case 'version':
    case '--version':
    case '-v':
      return console.log(`gemini-code v${PACKAGE_JSON.version}`);

    case 'chat':
      return chatLoop();

    case 'confianca':
    case 'trust': {
      // v0.41.0: gemini-code confianca [status|confiar|negar|esquecer] [PASTA]
      const trust = require('../src/trust');
      const [sub = 'status', pasta = process.cwd()] = rest;
      if (sub === 'status') {
        const e = trust.estado(pasta);
        const inst = trust.instrucoesDoProjeto(pasta);
        console.log(`Pasta: ${path.resolve(pasta)}\nDecisão: ${e || '(nenhuma — instruções ignoradas; use "gemini-code confianca confiar" para liberar)'}\nInstruções do projeto: ${inst.length ? inst.map((a) => path.relative(pasta, a) || a).join(', ') : '(nenhuma)'}`);
        return;
      }
      const decisao = { confiar: 'confiar', negar: 'negar', esquecer: null }[sub];
      if (decisao === undefined) throw new Error('Uso: gemini-code confianca [status|confiar|negar|esquecer] [PASTA]');
      const alvo = trust.definir(pasta, decisao);
      if (decisao) { console.log(`${alvo}: ${decisao}.`); return; }
      // A decisão de uma pasta-mãe continua valendo aqui: dizer qual, em vez de prometer que o chat vai perguntar.
      const herdada = trust.origemDaDecisao(alvo);
      console.log(herdada
        ? `${alvo}: decisão própria apagada, mas continua valendo "${herdada.decisao}" de ${herdada.pasta} (para mudar: gemini-code confianca esquecer ${herdada.pasta}).`
        : `${alvo}: decisão apagada (o chat vai perguntar de novo).`);
      return;
    }

    case 'genait': {
      const args = rest.slice();
      const semCheckpoint = args.includes('--sem-checkpoint');
      const tarefa = args.filter((arg) => arg !== '--sem-checkpoint').join(' ').trim();
      if (!tarefa) {
        console.log('Uso: gemini-code genait [--sem-checkpoint] "tarefa"');
        return;
      }
      const { runGenait } = require('../src/genait');
      await runGenait(tarefa, {
        semCheckpoint,
        onCheckpoint: (checkpoint) => console.log(chalk.dim('Checkpoint preventivo criado: ' + checkpoint.id + '.')),
        onText: (text) => console.log(paraTerminal(text)),
        onArtifact: (report) => console.log(chalk.dim('\nArtefato salvo: ' + report.id + ' (' + report.fileName + ')'))
      });
      return;
    }

    case 'run': {
      const parsed = agentProfiles.parseRunArgs(rest);
      const { profile, createCheckpoint, instruction } = parsed;
      if (!instruction) throw new Error('Informe uma instrução. Uso: gemini-code run [--profile coder|explore|plan|review|test] [--checkpoint] [--imagem ARQ] [--json] [--ate-terminar] "instrução"');
      try {
        const imagens = parsed.imagens.map((arq) => require('../src/imagens').lerImagem(arq));
        let checkpoint = null;
        if (createCheckpoint) {
          checkpoint = checkpoints.createCheckpoint({ root: process.cwd(), reason: 'before-agent-run', label: `Antes de gemini-code run (${profile.name})` });
          console.log(chalk.dim(`Checkpoint preventivo criado: ${checkpoint.id} (${checkpoint.fileCount} arquivos).\n`));
        }
        // v0.104.0: a resposta aparece enquanto o modelo escreve (antes, nada saía até o fim do pedido inteiro)
        const aosPedacos = respostaAosPedacos();
        const resultado = await runOnce(instruction, {
          allowedTools: profile.tools ? [...profile.tools] : undefined,
          extraSystemInstruction: profile.instructions,
          imagens,
          nivel: require('../src/site/publico/resposta-nucleo').avaliar(instruction, { anexos: imagens.length > 0 }).nivel,
          ...(parsed.ateTerminar ? { ateTerminar: true } : {}),
          ...(parsed.json ? {} : aosPedacos.opcoes),
        });
        const { text } = resultado;
        if (!parsed.json) { aosPedacos.fim(text); mostrarFontes(resultado); }
        const report = artifacts.createArtifact({ title: instruction.slice(0, 120), type: profile.artifactType, status: 'concluido', summary: text.slice(0, 1000), content: text, cwd: process.cwd(), metadata: { profile: profile.name, allowedTools: profile.tools ? [...profile.tools] : 'session-default', checkpointId: checkpoint && checkpoint.id } });
        if (parsed.json) {
          const u = usage.estado();
          escreverJson({ ok: true, texto: text, perfil: profile.name, artefato: report.id, checkpoint: checkpoint && checkpoint.id, uso: { chamadasNuvem: u.chamadas, chamadasLocais: u.locais, tokensEntrada: u.prompt, tokensSaida: u.saida }, ...require('../src/tools/pesquisaTools').paraGuardar(resultado) });
        } else console.log(chalk.dim(`\nArtefato salvo: ${report.id} (${report.fileName})`));
      } finally {
        toolsIndex.stopMcp();
      }
      return;
    }

    case 'profiles':
    case 'agents': {
      const [sub, name] = rest;
      if (!sub || sub === 'list' || sub === 'listar') {
        console.log(JSON.stringify(agentProfiles.listProfiles(), null, 2));
        return;
      }
      if (sub === 'show' || sub === 'mostrar') {
        if (!name) throw new Error('Uso: gemini-code profiles show NOME');
        const profile = agentProfiles.resolveProfile(name);
        console.log(JSON.stringify({ ...profile, tools: profile.tools ? [...profile.tools] : 'todas as ferramentas autorizadas pela sessão' }, null, 2));
        return;
      }
      throw new Error('Uso: gemini-code profiles list | profiles show NOME');
    }

    case 'aliados':
    case 'aliado': {
      // v0.42.0: agentes pessoais (src/personalAgentCommands.js)
      const r = await aliadosCommands.cli(rest, { mostrar: imprimirLinhas });
      imprimirLinhas(r.linhas);
      if (r.abrirChat) return chatLoop({ agente: r.abrirChat });
      if (r.codigo) process.exitCode = r.codigo;
      if (['run', 'perguntar', 'ask'].includes(String(rest[0] || '').toLowerCase())) toolsIndex.stopMcp();
      // Uma pergunta feita no caminho (assistente, confirmação, s/n de ferramenta) deixa a readline segurando o
      // terminal: sem fechar, o processo só saía com Ctrl+C.
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'compras': {
      // v0.46.0: lista de compras do mês + ponte para o iFood (src/compras.js)
      const r = await require('../src/comprasCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'site':
    case 'web':
    case 'painel': {
      // v0.48.0: modo site — conversar com o agente pelo navegador, por voz (com a esfera animada) ou, desde a v0.49.0,
      // pela versão chat (/chat: uma conversa comum, por texto). Mesmo servidor e mesma segurança (src/site/).
      // v0.53.0: um site só — o chat tem tudo (voz, aliados, foto e vídeo) e a esfera é um botão; --voz abre direto nela
      // v0.59.0: --design abre no criador de design; o servidor sobe por src/siteComando.js (o mesmo do "design" e do app)
      const USO = 'Uso: gemini-code site [--abrir] [--voz | --design | --conversas | --modo medicina|cyber|ciencia] [--porta 8765] [--aliado NOME]   (--voz: abre direto no modo voz, a esfera; --design: no criador de design; --conversas: na lista das conversas; --modo: o chat já no modo; porta 0 = qualquer uma livre)';
      const flags = { _: [] };
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '--abrir' || a === '--chat' || a === '--voz' || a === '--design' || a === '--conversas' || (SITE_DO_APP && a === SITE_DO_APP)) flags[a.slice(2)] = true;
        else if (a === '--porta' || a === '--aliado' || a === '--modo') {
          // valor obrigatório: "--porta --abrir" não pode virar porta "--abrir"
          if (i + 1 >= rest.length || rest[i + 1].startsWith('--')) { console.error(chalk.red(`Erro: ${a} precisa de um valor. ${USO}`)); process.exitCode = 1; return; }
          flags[a.slice(2)] = rest[++i];
        } else if (a === '--help' || !a.startsWith('--')) flags._.push(a);
        else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(a)}. ${USO}`)); process.exitCode = 1; return; }
      }
      if (['ajuda', 'help', '--help'].includes(flags._[0])) { console.log(USO); return; }
      if (flags._[0] === 'chat') flags.chat = true; // "gemini-code site chat" também vale (o padrão desde a v0.53.0)
      if (flags._[0] === 'voz') flags.voz = true;
      if (flags._[0] === 'design') flags.design = true;
      if (SITE_DO_APP === '--sem-terminal') { await require('../src/pc/app').servir({ aoDesligar: encerrarComLimpeza }); return; }
      if (SITE_DO_APP) {
        const S = require('../src/siteComando');
        if (SITE_DO_APP === '--endereco') {
          const bloco = await S.enderecoParaOApp();
          await new Promise((ok) => { escreverStdout(bloco, ok); });
          process.exit(0);
        }
        const r = await S.siteParaOApp({ saida: saidaDoSite(), deps: { aoDesligar: encerrarComLimpeza } });
        if (!r.servidor) process.exit(r.codigo); // já havia um aberto (ou não deu): o Termux espera o processo terminar
        return;
      }
      const porta = flags.porta === undefined ? 8765 : Number(flags.porta);
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red(`Erro: --porta inválida. ${USO}`)); process.exitCode = 1; return; }
      let aliado = null;
      if (flags.aliado !== undefined) {
        const store = personalAgents.defaultStore;
        let agente = null;
        try { agente = store.carregar(String(flags.aliado)); } catch { /* nome inválido */ }
        if (!agente) { console.error(chalk.red(`Erro: aliado "${paraTerminal(String(flags.aliado))}" não encontrado. Veja os seus com: gemini-code aliados listar`)); process.exitCode = 1; return; }
        aliado = { store, agente };
      }
      // v0.105.0: o chat já num modo (o atalho do app do Android) ou na lista das conversas
      let abertura = '';
      if (flags.modo !== undefined) {
        const Modos = require('../src/site/publico/modos-nucleo');
        const m = String(flags.modo).toLowerCase();
        if (m !== 'normal' && !Modos.modoValido(m)) { console.error(chalk.red(`Erro: modo desconhecido. Os modos: normal, ${Object.keys(Modos.MODOS).join(', ')}.`)); process.exitCode = 1; return; }
        abertura = `modo=${m}`;
      } else if (flags.conversas) abertura = 'painel=conversas';
      const r = await require('../src/siteComando').abrirSite({
        pagina: flags.design ? '/design' : flags.voz ? '/' : '/chat', porta, abrir: Boolean(flags.abrir), aliado, abertura, saida: saidaDoSite(),
      });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'antivirus':
    case 'antivírus':
    case 'av': {
      // v0.60.0: o antivírus (src/antivirus, src/antivirusCommands.js). "vigiar" roda até Ctrl+C.
      const ctrl = new AbortController();
      const aoCtrlC = () => { if (ctrl.signal.aborted) process.exit(130); ctrl.abort(); };
      if (rest[0] === 'vigiar') process.on('SIGINT', aoCtrlC);
      const r = await require('../src/antivirusCommands').executar(rest, { sinal: ctrl.signal });
      process.removeListener('SIGINT', aoCtrlC);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'xadrez':
    case 'chess': {
      // v0.61.0: o xadrez que joga e ensina (src/xadrezCommands.js). Sem subcomando, abre a página no navegador.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code xadrez ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/xadrez', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = await require('../src/xadrezCommands').executar(rest, { imprimir: (l) => imprimirLinhas([l]) });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'biblia':
    case 'bíblia':
    case 'bible': {
      // v0.62.0: a Bíblia (src/biblia, src/bibliaCommands.js). Sem subcomando, abre a página no navegador.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code biblia ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/biblia', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const ctrl = new AbortController();
      const aoCtrlC = () => { if (ctrl.signal.aborted) process.exit(130); ctrl.abort(); };
      if (rest[0] === 'baixar') process.on('SIGINT', aoCtrlC);
      const r = await require('../src/bibliaCommands').executar(rest, { imprimir: (l) => imprimirLinhas([l]), sinal: ctrl.signal });
      process.removeListener('SIGINT', aoCtrlC);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'conversas': {
      // v0.65.0: as conversas do site guardadas (src/conversas.js)
      const r = await require('../src/conversasCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'plugins': {
      // v0.65.0: as ferramentas extras, os conectores e as skills (src/plugins.js)
      const r = await require('../src/pluginsCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'automacao':
    case 'automacoes':
    case 'automação':
    case 'automações':
    case 'nodes':
    case 'fluxos': {
      // v0.63.0: as automações por nós (src/automacoes, src/automacoesCommands.js). Sem subcomando, abre o editor.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code automacao ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/automacoes', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const ctrl = new AbortController();
      const aoCtrlC = () => { if (ctrl.signal.aborted) process.exit(130); ctrl.abort(); };
      if (rest[0] === 'rodar') process.on('SIGINT', aoCtrlC);
      const r = await require('../src/automacoesCommands').executar(rest, { imprimir: (l) => imprimirLinhas([l]), sinal: ctrl.signal });
      process.removeListener('SIGINT', aoCtrlC);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'app': {
      // v0.59.0: o gemini-code como app no celular (atalho do Termux:Widget, APK, iPhone); v0.107.0: e no computador (ícones e
      // janela própria) — src/appCommands.js
      const r = await require('../src/appCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'widget': {
      // v0.107.0: o widget da tela inicial do Android (app/android): a pergunta chega pela entrada padrão e a resposta sai
      // num formato que o app lê (src/widget.js). O app só chama estes comandos fixos.
      const W = require('../src/widget');
      const sub = rest[0];
      if (sub === 'ajuda' || (sub === undefined && process.stdin.isTTY)) { console.log(W.USO.join('\n')); return; }
      if (rest.length > 1 || (sub !== undefined && !['--nova', '--ver', '--abrir'].includes(sub))) {
        console.error(chalk.red('Erro: a pergunta do widget vai pela entrada padrão, não no comando. Ex.: echo "Quanto é 7 x 8?" | gemini-code widget   (veja: gemini-code widget ajuda)'));
        process.exitCode = 1;
        return;
      }
      if (sub === '--abrir') {
        const m = W.abrirMarcada(require('../src/conversas').criarStore());
        const r = await require('../src/siteComando').abrirSite({ pagina: '/chat', abrir: true, conversa: m ? m.c.id : null, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = sub === '--ver' ? W.ver() : await W.responder({ pergunta: process.stdin.isTTY ? '' : await W.lerEntrada(process.stdin), nova: sub === '--nova' });
      // o Termux só devolve a saída quando o processo termina: sai assim que ela foi escrita (uma conexão aberta seguraria)
      await new Promise((ok) => { escreverStdout(W.montarSaida(r), ok); });
      process.exit(r.estado === 'ok' ? 0 : 1);
      return;
    }

    case 'dia':
    case 'meu-dia': {
      // v0.69.0: "Meu dia" — a página do site com a agenda, as tarefas e os e-mails do Google (sem IA)
      const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
      let porta = 8765;
      let semAbrir = false;
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--sem-abrir') semAbrir = true;
        else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
        else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Use: gemini-code dia [--porta N] [--sem-abrir]`)); process.exitCode = 1; return; }
      }
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      const r = await require('../src/siteComando').abrirSite({ pagina: '/dia', porta, abrir: !semAbrir, saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'cameras':
    case 'câmeras': {
      // v0.103.0: o painel das câmeras IP (src/site/publico/cameras.html): cadastrar, testar, ver, ligar e os eventos
      let porta = 8765;
      let semAbrir = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--sem-abrir') semAbrir = true;
        else if (rest[i] === '--porta' && i + 1 < rest.length) porta = Number(rest[++i]);
        else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(rest[i]))}. Use: gemini-code cameras [--porta N] [--sem-abrir]`)); process.exitCode = 1; return; }
      }
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      const r = await require('../src/siteComando').abrirSite({ pagina: '/cameras', porta, abrir: !semAbrir, saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'minha-voz':
    case 'minhavoz': {
      // v0.104.0: "Minha voz" — sem nada, abre a página (a autorização é gravada lá); estado/falar/apagar no terminal
      if (rest[0] && !rest[0].startsWith('--')) {
        const r = await require('../src/minhaVozCommands').executar(rest);
        imprimirLinhas(r.linhas);
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = await require('../src/siteComando').abrirSite({ pagina: '/minha-voz', porta: 8765, abrir: !rest.includes('--sem-abrir'), saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'vtuber': {
      // v0.104.0: o modo VTuber — sem nada, abre a página; instalar/status/apagar cuidam do rastreador do rosto
      if (rest[0] && !rest[0].startsWith('--')) {
        const r = await require('../src/vtuberCommands').executar(rest);
        imprimirLinhas(r.linhas);
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      let porta = 8765;
      let semAbrir = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--sem-abrir') semAbrir = true;
        else if (rest[i] === '--porta' && i + 1 < rest.length) porta = Number(rest[++i]);
        else { console.error(chalk.red('Use: gemini-code vtuber [instalar|status|apagar] [--porta N] [--sem-abrir]')); process.exitCode = 1; return; }
      }
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      if (!require('../src/vtuber/instalar').instalado()) console.log(chalk.yellow('O rastreador do rosto ainda não está aqui: rode "gemini-code vtuber instalar" (sem ele, o boneco segue o dedo ou o mouse).'));
      const r = await require('../src/siteComando').abrirSite({ pagina: '/vtuber', porta, abrir: !semAbrir, saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'bichinho':
    case 'tuim':
    case 'companheiro': {
      // v0.99.0: o bichinho companheiro — a página do site (o Tuim vive no navegador; a conversa usa o gemini-code)
      let porta = 8765;
      let semAbrir = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--sem-abrir') semAbrir = true;
        else if (rest[i] === '--porta' && i + 1 < rest.length) porta = Number(rest[++i]);
        else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(rest[i]))}. Use: gemini-code bichinho [--porta N] [--sem-abrir]`)); process.exitCode = 1; return; }
      }
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      const r = await require('../src/siteComando').abrirSite({ pagina: '/bichinho', porta, abrir: !semAbrir, saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'criptografia':
    case 'crypto': {
      // GCCRYPT v2/DIR: AES-256-GCM, Argon2id ou scrypt; snapshot cifrado do HEAD do branch; sem RSA.
      const r = await require('../src/criptografiaCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'ia':
    case 'ias': {
      // v0.100.0: as outras IAs (src/ias.js, src/iaCommands.js): a chave de cada uma, pedida sem aparecer na tela
      const r = await require('../src/iaCommands').executar(rest, { mostrar: imprimirLinhas });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'segredos':
    case 'segredo':
    case 'cofre':
    case 'secrets': {
      // v0.75.0: o cofre de segredos (src/cofre.js, src/segredosCommands.js): as chaves dos projetos, cifradas
      const r = await require('../src/segredosCommands').executar(rest, { mostrar: imprimirLinhas });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'chaves':
    case 'chave':
    case 'keys': {
      // v0.73.0: a página Chaves do site (a do Gemini e o app do Google, só de escrita, e o "Testar tudo")
      let porta = 8765;
      let semAbrir = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--sem-abrir') semAbrir = true;
        else if (rest[i] === '--porta' && i + 1 < rest.length) porta = Number(rest[++i]);
        else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(rest[i]))}. Use: gemini-code chaves [--porta N] [--sem-abrir]`)); process.exitCode = 1; return; }
      }
      if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      const r = await require('../src/siteComando').abrirSite({ pagina: '/chaves', porta, abrir: !semAbrir, saida: saidaDoSite() });
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'webapp':
    case 'web-app': {
      // v0.73.0: a versão web, para qualquer navegador (src/webCommands.js): sem servidor de IA, a chave é a da pessoa
      // ("gemini-code web" continua sendo o apelido antigo do site do Termux)
      const w = require('../src/webCommands');
      const r = await w.executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      if (!r.servir) return;
      const srv = w.criarServidor();
      srv.on('error', (e) => { console.error(chalk.red(`Erro: ${e.code === 'EADDRINUSE' ? `a porta ${r.servir.porta} está em uso (use --porta 8091)` : e.message}`)); process.exitCode = 1; });
      srv.listen(r.servir.porta, '127.0.0.1', async () => {
        const url = `http://127.0.0.1:${srv.address().port}/`;
        console.log(chalk.green(`Gemini Code Web em ${url} (só neste aparelho). Ctrl+C para parar.`));
        console.log(chalk.dim('Para todo mundo usar: gemini-code webapp exportar ./gemini-web e publique a pasta (veja o LEIA-ME).'));
        if (r.servir.abrir) await require('../src/abrir').abrir(url);
      });
      return;
    }

    case 'ponte': {
      // v0.105.0: a ponte segura entre o site da versão web (Vercel) e este aparelho (src/ponte.js). Só no 127.0.0.1, só o
      // site dito, com o código de pareamento, e NADA roda sem o "sim" aqui no terminal, a cada ação.
      if (rest[0] === 'ajuda' || rest.includes('--help') || rest.includes('-h')) { console.log(linhasDaAjuda('ponte').join('\n')); return; }
      const P = require('../src/ponte');
      const iO = rest.indexOf('--origem');
      const origem = P.origemValida(iO >= 0 ? rest[iO + 1] : '');
      if (!origem) {
        console.error(chalk.red('Erro: diga o endereço do seu site com --origem (só https), por exemplo: gemini-code ponte --origem https://seu-gemini.vercel.app'));
        process.exitCode = 1; return;
      }
      const iP = rest.indexOf('--porta');
      const porta = iP >= 0 ? Number(rest[iP + 1]) : 8765;
      if (!Number.isInteger(porta) || porta < 1 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
      const pr = require('../src/ui/prompt');
      const ponte = P.criarPonte({
        origem,
        log: (t) => console.log(chalk.dim(t)),
        perguntar: async (texto, { prazoMs }) => {
          let relogio;
          const tempo = new Promise((ok) => { relogio = setTimeout(() => { pr.cancelarPerguntas(); ok(''); }, prazoMs); });
          const r = await Promise.race([pr.ask(chalk.yellow(`\n${texto} [s/N] (${Math.round(prazoMs / 1000)} s) `)), tempo]);
          clearTimeout(relogio);
          return /^(s|sim|y|yes)$/i.test(String(r || '').trim());
        },
      });
      try {
        const r = await ponte.iniciar(porta);
        console.log(chalk.green(`Ponte ligada em http://127.0.0.1:${r.porta} (só neste aparelho), só para ${r.site}.`));
        console.log(`No site, abra "Aparelho" e cole a porta ${chalk.bold(r.porta)} e este código (vale até fechar a ponte):`);
        console.log(chalk.bold(r.codigo));
        console.log(chalk.dim('Cada pedido do site aparece aqui e só roda com o seu "s". Ctrl+C fecha a ponte.'));
      } catch (e) {
        console.error(chalk.red(`Erro: ${e.code === 'EADDRINUSE' ? `a porta ${porta} está em uso (use --porta 8766)` : e.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'google': {
      // v0.68.0: o Gmail, a Agenda e as Tarefas (src/google, src/googleCommands.js) — não usa a chave da IA
      const r = await require('../src/googleCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'telefone':
    case 'fone': {
      // v0.55.0: WhatsApp, ligação, SMS, e-mail e agenda (src/telefone.js, src/telefoneCommands.js)
      const r = await require('../src/telefoneCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'jogo':
    case 'videogame': {
      // v0.55.0: controlar video game — RetroArch, botões de controle no Android, ligar pela rede (src/jogo.js)
      const r = await require('../src/jogoCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'holograma':
    case 'hologram': {
      // v0.56.0: holograma de pirâmide — a foto ou o vídeo em quatro vistas, e o molde da pirâmide (src/holograma.js)
      const r = await require('../src/hologramaCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'reversa':
    case 'analisar': {
      // v0.57.0: engenharia reversa só de leitura — nada é executado (src/reversa, src/reversaCommands.js)
      const r = await require('../src/reversaCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'protecao':
    case 'proteção':
    case 'ciber':
    case 'cyber':
    case 'seguranca':
    case 'segurança': {
      // v0.58.0: a proteção do celular — apps perigosos, socorro, vigilância, DNS, Wi-Fi, golpes e senhas (src/protecao)
      const lerStdin = () => (process.stdin.isTTY ? Promise.resolve('') : new Promise((resolve) => {
        let t = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', (d) => { if (t.length < 20000) t += d; });
        process.stdin.on('end', () => resolve(t));
        process.stdin.on('error', () => resolve(t));
      }));
      const r = await require('../src/protecaoCommands').executar(rest, { imprimir: (l) => imprimirLinhas([l]), lerStdin });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'atualizar':
    case 'update': {
      // v0.54.0: traz a versão nova para a pasta de instalação (src/atualizar.js); só avança, nunca descarta sem perguntar
      const USO = 'Uso: gemini-code atualizar [--ramo NOME] [--forcar]   (--ramo: passa para outro ramo, ex.: main; --forcar: fica igual ao GitHub, depois de confirmar)';
      const flags = { ramo: null, forcar: false };
      let ruim = false;
      for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--forcar') flags.forcar = true;
        else if (rest[i] === '--ramo' && rest[i + 1] && !rest[i + 1].startsWith('--')) flags.ramo = rest[++i];
        else ruim = true;
      }
      if (ruim) { console.error(chalk.red(`Erro: opção desconhecida. ${USO}`)); process.exitCode = 1; return; }
      const at = require('../src/atualizar');
      // antes de atualizar: depois, só se leem arquivos (o código daqui é o antigo)
      const S = require('../src/siteComando');
      const sr = require('../src/servicoRotinas');
      const casa = require('../src/config').pastaDoUsuario();
      const pastaCurta = at.RAIZ === casa || at.RAIZ.startsWith(casa + path.sep) ? `~${at.RAIZ.slice(casa.length)}` : at.RAIZ;
      console.log(chalk.dim(`Procurando a versão nova do gemini-code (pasta ${paraTerminal(pastaCurta)})…`));
      const r = await at.atualizar({
        ramo: flags.ramo,
        forcar: flags.forcar,
        confirmar: async (pergunta) => /^s(im)?$/i.test(String(await ask(pergunta)).trim()),
        instalar: at.instalarDependencias,
      });
      // v0.107.0: o que um ícone ligou (src/pc/app.js) não tem terminal para fechar: aberto de novo, ele já vem na versão nova
      const doIcone = r.ok && r.mudou ? S.siteAnotado() : null;
      const porque = doIcone && doIcone.semTerminal ? await S.desligarSite(doIcone) : null;
      imprimirLinhas(at.linhasDoResultado(r, { doIcone: porque, servico: sr.estado().rodando }));
      if (!r.ok) process.exitCode = 1;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'desinstalar':
    case 'uninstall': {
      // v0.115.0: tira do aparelho o que o gemini-code pôs nele (src/desinstalar.js); o que é da pessoa fica
      const prompt = require('../src/ui/prompt'); // antes: a pasta do programa pode sair no meio
      process.exitCode = await require('../src/desinstalar').executar(rest, { ask, mostrar: imprimirLinhas });
      prompt.closeShared();
      return;
    }

    case 'futebol':
    case 'treinador': {
      // v0.52.0: o treinador de futebol (src/futebol.js, src/futebolCommands.js)
      const r = await require('../src/futebolCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'treino':
    case 'treinos':
    case 'training': {
      // v0.66.0: o modo treino (src/treino, src/treinoCommands.js). Sem subcomando, abre a página no navegador.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code treino ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/treino', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = await require('../src/treinoCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'musica':
    case 'música':
    case 'music':
    case 'estudio':
    case 'estúdio': {
      // v0.67.0: o estúdio de música (src/musicaCommands.js). Sem subcomando, abre a página no navegador.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code musica ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/musica', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = await require('../src/musicaCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'zap':
    case 'whatsapp': {
      // v0.104.0: o modo zap (src/zapCommands.js): a IA responde o seu WhatsApp por você, com as suas regras
      if (rest[0] === 'conectar') {
        try {
          await require('../src/zapCommands').conectar(rest.slice(1), { saida: saidaDoSite(), runOnce });
        } catch (err) {
          console.error(chalk.red(`Erro: ${paraTerminal(err && err.message ? err.message : String(err))}`));
          process.exitCode = 1;
        }
        toolsIndex.stopMcp();
        require('../src/ui/prompt').closeShared();
        return;
      }
      const r = await require('../src/zapCommands').executar(rest);
      imprimirLinhas(r.linhas);
      require('../src/ui/prompt').closeShared();
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'estudo':
    case 'estudar':
    case 'study': {
      // v0.87.0: o modo de estudo (src/estudoCommands.js). Sem subcomando, abre a página no navegador.
      if (xadrezUsaModelo()) {
        const args = rest[0] === 'abrir' ? rest.slice(1) : rest;
        let porta = 8765;
        let semAbrir = false;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--sem-abrir') semAbrir = true;
          else if (args[i] === '--porta' && i + 1 < args.length) porta = Number(args[++i]);
          else { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(String(args[i]))}. Veja: gemini-code estudo ajuda`)); process.exitCode = 1; return; }
        }
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/estudo', porta, abrir: !semAbrir, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
        return;
      }
      const r = await require('../src/estudoCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'conselho':
    case 'council': {
      // v0.89.0: o Conselho pelo terminal (src/conselhoCommands.js). O andamento vai para o stderr (o --json sai limpo).
      const seguranca = require('../src/seguranca');
      const r = await require('../src/conselhoCommands').executar(rest, {
        aoAndamento: (l) => console.error((CORES_NIVEL[l.nivel] || chalk.dim)(paraTerminal(l.texto))),
        aoAviso: (t) => console.error(chalk.yellow(paraTerminal(t))),
        filtrar: (t) => (seguranca.filtroLigado(loadConfig()) ? seguranca.filtrarPalavroes(t) : t),
      });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'desafio':
    case 'desafios': {
      // v0.47.0: desafios pessoais (src/desafios.js, src/desafiosCommands.js)
      const r = await require('../src/desafiosCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'redes':
    case 'rede': {
      // v0.47.0: redes sociais pelas APIs oficiais (src/redes.js, src/redesCommands.js)
      const r = await require('../src/redesCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'saude':
    case 'saúde': {
      // v0.46.0: assistente de saúde (src/saude.js, src/saudeCommands.js)
      const r = await require('../src/saudeCommands').executar(rest);
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      return;
    }

    case 'mcp': {
      try { console.log(mcpPresets.comando(rest, { mcpPath: require('../src/config').MCP_PATH })); } catch (err) { console.log(`Erro no mcp.json: ${err.message}`); }
      return;
    }

    case 'config': {
      const [sub, ...args] = rest;
      if (sub === 'set-key') {
        const cfgAtual = loadConfig();
        if (security.isLocked(cfgAtual)) {
          return console.log(
            'A API key está protegida por chave de segurança. Rode "gemini-code config ' +
            'remove-passphrase" primeiro, defina a nova chave, e proteja de novo com "set-passphrase" se quiser.'
          );
        }
        // v0.73.0: sem a chave no comando, ela é pedida sem aparecer na tela (nem ficar no histórico do terminal).
        // Antes, "config set-key" sozinho apagava a chave e dizia "API key salva".
        let chave = typeof args[0] === 'string' ? args[0].trim() : '';
        if (!chave) {
          [chave] = await require('../src/ui/prompt').perguntarSegredos(['Cole a chave da API do Gemini (ela não aparece na tela): ']);
          require('../src/ui/prompt').closeShared();
        }
        if (!chave) return console.log('Nada mudou: a chave veio vazia. Pegue uma grátis em aistudio.google.com/apikey.');
        if (!/^[\x21-\x7e]{10,300}$/.test(chave)) return console.log('Isso não parece uma chave da API (só letras, números e símbolos, sem espaço). Nada mudou.');
        saveConfig({ apiKey: chave });
        console.log('API key salva (ela não aparece mais). Para conferir com o Google: gemini-code testar');
        if (args[0]) console.log(chalk.dim('Dica: da próxima vez, rode só "gemini-code config set-key": a chave é pedida sem aparecer na tela nem ficar no histórico do terminal (ou use a página Chaves: gemini-code chaves).'));
        return;
      }
      {
        if (sub === 'set-model') {
          const linha = await configCommands.aplicarSetModel(args, saveConfig, {
            resolverModeloHydrogen: () => require('../src/gemini').resolverModeloHydrogen(),
          });
          return console.log(linha);
        }
        const linha = configCommands.aplicar(sub, args, saveConfig);
        if (linha !== null) return console.log(linha);
      }
      if (sub === 'set-passphrase') {
        // v0.73.0: as senhas não aparecem na tela enquanto são digitadas
        const [senha1, senha2] = await require('../src/ui/prompt').perguntarSegredos([
          '\nDefina a chave MESTRA (acesso total; não é salva em texto puro nem exibida de novo): ', 'Confirme a chave mestra: ',
        ]);
        if (!senha1) return console.log('Cancelado: chave vazia.');
        if (senha1 !== senha2) return console.log('As chaves digitadas não bateram. Nada foi alterado.');
        try {
          security.lock(senha1);
          console.log(
            'Chave mestra definida. A API key agora fica criptografada em ~/.gemini-code/config.json ' +
            '(e o cofre de segredos, se houver, passa a ser protegido pela mesma chave). ' +
            'Da próxima vez que for usada, o gemini-code vai pedir essa chave automaticamente. ' +
            'Pra dar acesso limitado a outras pessoas sem entregar a chave mestra, use ' +
            '"gemini-code config set-guest-passphrase" (a de convidado nunca abre o cofre).'
          );
          if (security.avisoDoCofre()) console.log(chalk.yellow(`Aviso: ${security.avisoDoCofre()}`));
          return;
        } catch (err) {
          return console.log(`Erro: ${err.message}`);
        }
      }
      if (sub === 'unlock') {
        const [senha] = await require('../src/ui/prompt').perguntarSegredos(['\nChave de segurança: ']);
        const ok = security.unlock(senha);
        if (!ok) return console.log('Chave de segurança incorreta.');
        const papel = security.getSessionRole();
        return console.log(
          papel === 'guest' ? 'Desbloqueado como convidado (acesso limitado) para esta sessão.' : 'Desbloqueado para esta sessão.'
        );
      }
      if (sub === 'set-guest-passphrase') {
        console.log(chalk.dim('Isso cria/troca uma segunda chave, de acesso limitado, para dar a amigos.'));
        const [senhaMestra, senhaConvidado1, senhaConvidado2] = await require('../src/ui/prompt').perguntarSegredos([
          'Chave MESTRA (a sua, para confirmar que é você): ', 'Nova chave de convidado: ', 'Confirme a chave de convidado: ',
        ]);
        if (!senhaConvidado1) return console.log('Cancelado: chave vazia.');
        if (senhaConvidado1 !== senhaConvidado2) return console.log('As chaves digitadas não bateram. Nada foi alterado.');
        try {
          security.setGuestPassphrase(senhaMestra, senhaConvidado1);
          return console.log(
            `Chave de convidado definida. Quem destrancar com ela só tem acesso a: ${security.GUEST_ALLOWED_TOOLS.join(', ')} ` +
            '— sem editar/apagar arquivo, sem rodar shell, sem MCP, sem gerar mídia.'
          );
        } catch {
          return console.log('Chave mestra incorreta — nada foi alterado.');
        }
      }
      if (sub === 'remove-guest-passphrase') {
        const [senhaMestra] = await require('../src/ui/prompt').perguntarSegredos(['\nChave MESTRA (para confirmar que é você): ']);
        try {
          security.removeGuestPassphrase(senhaMestra);
          return console.log('Chave de convidado removida.');
        } catch {
          return console.log('Chave mestra incorreta — nada foi alterado.');
        }
      }
      if (sub === 'remove-passphrase') {
        const [senha] = await require('../src/ui/prompt').perguntarSegredos(['\nChave de segurança atual (para remover a proteção): ']);
        try {
          security.removePassphrase(senha);
          console.log('Chave de segurança removida. A API key volta a ficar em texto puro no config.json (o cofre de segredos continua cifrado, com a chave deste aparelho).');
          if (security.avisoDoCofre()) console.log(chalk.yellow(`Aviso: ${security.avisoDoCofre()}`));
          return;
        } catch {
          return console.log('Chave de segurança incorreta — nada foi alterado.');
        }
      }
      if (sub === 'show') {
        const cfg = loadConfig();
        const mostrar = { ...cfg };
        // Nunca imprime segredo em texto puro na tela, mesmo desbloqueado —
        // evita vazar em print/screenshot/log de terminal. Ver src/security.js.
        if (mostrar.apiKey) mostrar.apiKey = security.mascarar(mostrar.apiKey);
        if (mostrar.openaiApiKey) mostrar.openaiApiKey = security.mascarar(mostrar.openaiApiKey);
        // v0.100.0: as chaves das outras IAs (gemini-code ia chave ...)
        if (mostrar.iaChaves && typeof mostrar.iaChaves === 'object') {
          mostrar.iaChaves = Object.fromEntries(Object.entries(mostrar.iaChaves).map(([k, v]) => [k, typeof v === 'string' && v ? security.mascarar(v) : '']));
        }
        if (mostrar.apiKeyLocked) mostrar.apiKeyLocked = '(protegida por chave mestra — "gemini-code config unlock")';
        if (mostrar.apiKeyLockedGuest) mostrar.apiKeyLockedGuest = '(chave de convidado configurada, acesso limitado)';
        return console.log(JSON.stringify(mostrar, null, 2));
      }
      return console.log(
        'Uso: gemini-code config set-key SUA_CHAVE | set-model NOME (ou hidrogenio|hydrogen|gemini-4-hydrogen, se a chave listar) | set-fast-model NOME | ' +
        'set-pensamento auto|economico|baixo|alto | set-resposta curta|normal|completa | set-seguranca padrao|familia|desligada | set-palavroes filtrar|mostrar | set-modelo-ultra auto|NOME | set-image-model auto|nb3|pro|2.1|2|lite|NOME | set-imagem-tamanho 512|1K|2K|4K|8K|max | set-imagem-qualidade rapida|normal|maxima | set-melhorar on|off | set-continuo on|off | set-conferir on|off | set-pedido leve|completo | set-pesquisa on|abertas|off | set-fallback-model [NOME] | set-wait-quota SEGUNDOS | set-provider hybrid|llamacpp|gemini|openai|ollama|code-ia | set-openai-key CHAVE | set-openai-model NOME | set-openai-url URL | set-hybrid-cloud gemini|openai | ' +
        'set-llamacpp-url URL | set-llamacpp-model NOME | set-llamacpp-path CAMINHO | set-llamacpp-ctx TOKENS | set-llamacpp-autostart on|off | set-ollama-model NOME | ' +
        'set-ollama-url URL | set-passphrase | unlock | remove-passphrase | ' +
        'set-guest-passphrase | remove-guest-passphrase | show'
      );
    }

    case 'design': {
      const [sub, prompt, outDir = './saida-design'] = rest;
      if (sub === 'slides') {
        const r = await designTools.makeSlides(prompt, outDir);
        console.log(`Slides gerados: ${r.htmlPath} (${r.slideCount} slides)`);
      } else if (sub === 'doc') {
        const r = await designTools.makeDoc(prompt, outDir);
        console.log(`Documento gerado: ${r.outPath}`);
      } else if (sub === 'image') {
        if (bloquearSeConvidado('geração de imagem (custa cota da API do dono).')) return;
        const r = await designTools.makeImage(prompt, outDir);
        console.log(`Imagem gerada: ${r.outPath}`);
      } else if (['lista', 'listar', 'exportar', 'app', 'iphone', 'aliado', 'ajuda', 'help', '--help'].includes(sub)) {
        // v0.59.0: o criador de design pelo terminal (src/designCommands.js)
        const r = await require('../src/designCommands').executar(rest);
        imprimirLinhas(r.linhas);
        if (r.codigo) process.exitCode = r.codigo;
      } else {
        // v0.59.0: "gemini-code design [NOME]" abre o criador no navegador (o site sobe aqui, ou a página abre no que já está aberto)
        const args = sub === 'abrir' ? rest.slice(1) : rest;
        const f = { _: [] };
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (a === '--sem-abrir') f.semAbrir = true;
          else if (a === '--porta' && i + 1 < args.length) f.porta = args[++i];
          else if (a.startsWith('--')) { console.error(chalk.red(`Erro: opção desconhecida ${paraTerminal(a)}. Veja: gemini-code design ajuda`)); process.exitCode = 1; return; }
          else f._.push(a);
        }
        const porta = f.porta === undefined ? 8765 : Number(f.porta);
        if (!Number.isInteger(porta) || porta < 0 || porta > 65535) { console.error(chalk.red('Erro: --porta inválida.')); process.exitCode = 1; return; }
        let design = null;
        if (f._[0]) {
          design = require('../src/design/arquivos').nomeDoArquivo(f._[0]) || require('../src/design/arquivos').slug(f._[0]);
        }
        const r = await require('../src/siteComando').abrirSite({ pagina: '/design', porta, abrir: !f.semAbrir, design, saida: saidaDoSite() });
        if (r.codigo) process.exitCode = r.codigo;
      }
      return;
    }

    case 'imagem':
    case 'foto': {
      // v0.46.0: criar, editar, melhorar e descrever imagens (src/imagem.js)
      const [sub, ...resto] = rest;
      const flags = { _: [] };
      for (let i = 0; i < resto.length; i++) {
        if (['--saida', '--modo', '--ampliar', '--formato', '--intensidade', '--tamanho', '--fundo', '--qualidade'].includes(resto[i]) && i + 1 < resto.length) flags[resto[i].slice(2)] = resto[++i];
        else flags._.push(resto[i]);
      }
      const im = require('../src/imagem');
      // v0.46.1: "uso" por falta de argumento sai com código 1 (scripts sabem que não rodou); sem subcomando, 0
      const uso = () => { if (sub && !['ajuda', 'help', '--help'].includes(sub)) process.exitCode = 1; console.log([
        'Uso: gemini-code imagem ajustar FOTO [FOTO2 ...] [opções]       Edição profissional SEM IA (ImageMagick, no aparelho):',
        '       --formato feed|quadrado|stories|youtube   --enquadrar fundo-desfocado|preencher|barras   --melhorar',
        '       --cor natural|vivo|quente|frio|cinema|pb|vintage|dramatico   --brilho -1..1 --contraste 0..3 --saturacao 0..3 --nitidez 0..3',
        '       --intensidade leve|normal|forte (do --melhorar)',
        '       --texto "Oferta" (pode repetir) [--posicao-texto topo|centro|baixo] [--fundo]   --marca logo.png [--posicao-marca ...]',
        '       --qualidade alta|normal|leve   --manter-localizacao (por padrão a localização/EXIF sai)',
        '     gemini-code imagem gerar "descrição" [--formato feed|quadrado|stories|youtube|cinema|faixa|16:9|1:4...]   (com IA; usa a cota da sua chave)',
        '       --tamanho 512|1K|2K|4K|8K|max   --fundo auto|transparente|opaco   --qualidade rapida|normal|maxima',
        '       (o melhor Nano Banana da sua chave; mostra o modelo, o tamanho e o preço antes. 8K e o fundo transparente: Nano Banana 3)',
        '     gemini-code imagem editar FOTO "o que mudar" [--tamanho 2K] [--fundo transparente] [--qualidade maxima]   (com IA)',
        '     gemini-code imagem aumentar FOTO [--tamanho 2K|4K|8K]   A mesma foto em mais resolução (com IA, só o Nano Banana 3)',
        '     gemini-code imagem melhorar FOTO [--modo local|ia] [--ampliar 2] [--intensidade leve|normal|forte]',
        '       (local = ImageMagick, grátis e offline: mede a foto e clareia a escura, tira o granulado, o véu e o contraluz)',
        '     gemini-code imagem descrever FOTO ["pergunta"]',
        '     opções: --saida arquivo.png (nunca sobrescreve: cria um arquivo novo)',
      ].join('\n')); };
      try {
        let r;
        if (sub === 'ajustar') {
          // v0.50.0: edição profissional sem IA (src/imagemEdicao.js); opção desconhecida é recusada, não ignorada
          const BOOL = new Set(['melhorar', 'fundo', 'manter-localizacao']);
          const VALOR = new Set(['saida', 'formato', 'enquadrar', 'cor', 'brilho', 'contraste', 'saturacao', 'nitidez', 'texto',
            'posicao-texto', 'marca', 'posicao-marca', 'qualidade', 'intensidade']);
          const o = { fotos: [], textos: [] };
          for (let i = 0; i < resto.length; i++) {
            const arg = resto[i];
            if (!arg.startsWith('--')) { o.fotos.push(arg); continue; }
            const nome = arg.slice(2);
            if (BOOL.has(nome)) o[nome] = true;
            else if (!VALOR.has(nome)) throw new Error(`opção desconhecida: ${arg}. Veja: gemini-code imagem ajuda`);
            else if (i + 1 >= resto.length) throw new Error(`falta o valor de ${arg}`);
            else if (nome === 'texto') o.textos.push(resto[++i]);
            else o[nome] = resto[++i];
          }
          if (!o.fotos.length) return uso();
          const receita = {
            formato: o.formato, enquadrar: o.enquadrar, cor: o.cor, brilho: o.brilho, contraste: o.contraste, saturacao: o.saturacao,
            nitidez: o.nitidez, melhorar: o.melhorar === true, marca_dagua: o.marca, posicao_marca: o['posicao-marca'],
            qualidade: o.qualidade, manter_localizacao: o['manter-localizacao'] === true, intensidade: o.intensidade,
            textos: o.textos.map((texto) => ({ texto, posicao: o['posicao-texto'] || 'baixo', fundo: o.fundo === true })),
          };
          const feito = await require('../src/imagemEdicao').ajustar(o.fotos, receita, { saida: o.saida });
          for (const f of feito.arquivos) console.log(chalk.green(`Foto editada (sem IA): ${f.arquivo}`) + chalk.dim(` (${f.largura}x${f.altura})`));
          if (feito.passos.length) console.log(chalk.dim(feito.passos.join(', ')));
          return;
        }
        // v0.94.0: o plano da foto com IA (modelo, tamanho, preço) aparece antes; os avisos e uma troca de modelo também
        const avisarImagem = (m) => console.log(chalk.yellow(`Aviso: ${paraTerminal(m)}`));
        const jaAvisados = new Set();
        const planoDaFoto = async (editar, aumentar = false) => {
          const plano = await im.planejar({ formato: flags.formato, tamanho: flags.tamanho, fundo: flags.fundo, qualidade: flags.qualidade, editar, aumentar });
          console.log(chalk.dim(`Com ${paraTerminal(require('../src/modelosDeMidia').resumoDaImagem(plano))}...`));
          for (const a of plano.avisos) { jaAvisados.add(a); avisarImagem(a); }
          return plano;
        };
        if (sub === 'gerar') {
          if (bloquearSeConvidado('geração de imagem (custa cota da API do dono).')) return;
          if (!flags._.length) return uso();
          const plano = await planoDaFoto(false);
          r = await im.gerar(flags._.join(' '), { saida: flags.saida, formato: flags.formato, plano, avisar: avisarImagem });
        } else if (sub === 'editar') {
          if (bloquearSeConvidado('edição de imagem com IA (custa cota da API do dono).')) return;
          if (flags._.length < 2) return uso();
          const plano = await planoDaFoto(true);
          r = await im.editar(flags._[0], flags._.slice(1).join(' '), { saida: flags.saida, plano, avisar: avisarImagem });
        } else if (sub === 'aumentar') {
          if (bloquearSeConvidado('aumentar imagem com IA (custa cota da API do dono).')) return;
          if (!flags._[0]) return uso();
          const plano = await planoDaFoto(true, true);
          r = await im.aumentar(flags._[0], { saida: flags.saida, plano, avisar: avisarImagem });
        } else if (sub === 'melhorar') {
          if (!flags._[0]) return uso();
          // v0.46.1: "--modo xyz" caía na IA; e no "auto" sem ImageMagick a IA rodava sem a trava de convidado
          if (flags.modo !== undefined && !['auto', 'local', 'ia'].includes(flags.modo)) throw new Error('--modo: auto, local (ImageMagick) ou ia.');
          const modo = flags.modo || 'auto';
          const usaIa = modo === 'ia' || (modo === 'auto' && !im.acharMagick());
          if (usaIa && bloquearSeConvidado('melhorar com IA (custa cota da API do dono).')) return;
          const plano = usaIa ? await planoDaFoto(true) : null;
          r = await im.melhorar(flags._[0], { modo, saida: flags.saida, ampliar: flags.ampliar, intensidade: flags.intensidade, plano, avisar: avisarImagem });
        } else if (sub === 'descrever') {
          if (!flags._[0]) return uso();
          console.log(paraTerminal(await im.descrever(flags._[0], flags._.slice(1).join(' ') || undefined)));
          return;
        } else return uso();
        console.log(chalk.green(`Imagem criada (${r.modo === 'ia' ? `com IA${r.modelo ? `, ${r.modelo}${r.tamanho ? ` ${r.tamanho}` : ''}` : ''}` : 'sem IA, pelo ImageMagick'}): ${r.arquivo}`));
        if (Array.isArray(r.avisos)) for (const a of r.avisos) if (!jaAvisados.has(a)) avisarImagem(a);
        // v0.67.0: o "melhorar" sem IA diz o que fez e o antes e depois medidos
        if (r.resumo) console.log(chalk.dim(`Medido: ${r.resumo}`));
        if (r.passos && r.passos.length) console.log(chalk.dim(`Feito: ${r.passos.join('; ')}`));
        if (r.aviso) console.log(chalk.yellow(`Aviso: ${r.aviso}`));
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'criar': {
      // v0.46.0: ponto de partida de site e de app (PWA), sem IA — src/criador.js
      const [sub, ...resto] = rest;
      const flags = { _: [] };
      for (let i = 0; i < resto.length; i++) {
        if (resto[i] === '--abrir') flags.abrir = true;
        else if (resto[i].startsWith('--') && i + 1 < resto.length) flags[resto[i].slice(2)] = resto[++i];
        else flags._.push(resto[i]);
      }
      const criador = require('../src/criador');
      try {
        if (['site', 'app', 'apk'].includes(sub) && flags._[0]) {
          const r = criador.criar({ tipo: sub, nome: flags._[0], titulo: flags.titulo, descricao: flags.descricao });
          console.log(chalk.green(`${sub === 'app' ? 'App (PWA)' : sub === 'apk' ? 'Projeto Android' : 'Site'} criado em ${r.pasta}: ${r.arquivos.join(', ')}`));
          if (sub === 'apk') console.log(chalk.dim(`Para virar APK: cd ${flags._[0]} && gradle --no-daemon :app:assembleDebug (JDK 17, Android SDK 35 e Gradle 8.9 ou mais novo). O APK sai em app/build/outputs/apk/debug/app-debug.apk`));
          else console.log(chalk.dim(`Veja: gemini-code criar servir ${flags._[0]}   ·   Personalize: gemini-code chat → "no ./${flags._[0]}, ..."`));
        } else if (sub === 'servir' && flags._[0]) {
          const porta = Number(flags.porta || 8080);
          if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('porta inválida.');
          const srv = criador.servidor(flags._[0]);
          srv.on('error', (e) => { console.error(chalk.red(`Erro: ${e.code === 'EADDRINUSE' ? `a porta ${porta} está em uso (use --porta 8081)` : e.message}`)); process.exitCode = 1; });
          srv.listen(porta, '127.0.0.1', async () => {
            const url = `http://127.0.0.1:${srv.address().port}/`;
            console.log(chalk.green(`Servindo ${path.resolve(flags._[0])} em ${url} (só neste aparelho). Ctrl+C para parar.`));
            if (flags.abrir) await require('../src/abrir').abrir(url);
          });
          return;
        } else {
          if (sub && !['ajuda', 'help', '--help'].includes(sub)) process.exitCode = 1;
          console.log([
            'Uso: gemini-code criar site NOME [--titulo "Minha Padaria"] [--descricao "..."]   site responsivo, sem IA',
            '     gemini-code criar app NOME [--titulo "Meus Gastos"]                         app PWA (instala no celular, funciona offline)',
            '     gemini-code criar apk NOME [--titulo "Meu App"]                            projeto Android de verdade (o APK sai com o Gradle ou no GitHub)',
            '     gemini-code criar servir PASTA [--porta 8080] [--abrir]                      vê o site/app em http://127.0.0.1',
          ].join('\n'));
        }
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'computador':
    case 'pc': {
      // v0.47.0: usar o computador como uma pessoa; v0.107.0: e controlar o resto dele (src/computadorCommands.js)
      const r = await require('../src/computadorCommands').executar(rest, { mostrar: imprimirLinhas });
      process.exitCode = r.codigo;
      return;
    }

    case 'tv': {
      // v0.46.0: melhorador de TV (src/tvOtimizar.js) — diagnóstico (só lê), otimizar (pergunta a cada passo), desfazer
      const [sub = 'diagnostico', ...resto] = rest;
      const flags = { _: [] };
      for (let i = 0; i < resto.length; i++) {
        if (resto[i] === '--tudo') flags.tudo = true;
        else if (resto[i].startsWith('--') && i + 1 < resto.length) flags[resto[i].slice(2)] = resto[++i];
        else flags._.push(resto[i]);
      }
      const tvo = require('../src/tvOtimizar');
      const adbT = require('../src/tools/adbTools');
      const cfg = loadConfig();
      if (!['diagnostico', 'diagnóstico', 'otimizar', 'desfazer'].includes(sub)) {
        // v0.46.1: antes o subcomando errado só aparecia depois de procurar o adb ("adb não encontrado")
        if (!['ajuda', 'help', '--help'].includes(sub)) process.exitCode = 1;
        console.log('Uso: gemini-code tv diagnostico | otimizar [--tudo] | desfazer   [--alvo IP]');
        return;
      }
      try {
        // TV por Wi-Fi: reconecta antes (a conexão do adb cai quando ela dorme), como as rotinas de TV
        let alvo = flags.alvo || cfg.adbSerial || '';
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(alvo)) alvo = `${alvo}:${Number(cfg.adbPorta) || 5555}`;
        if (/:\d+$/.test(alvo)) await adbT.rodarAdb(cfg.adbPath || 'adb', ['connect', adbT.hostPorta(alvo, cfg.adbPorta)]);
        const executar = tvo.executorAdb({ alvo });
        const teste = await executar(['echo', 'ok']);
        if (teste.erro) { console.error(chalk.red(teste.erro)); process.exitCode = 1; return; }
        if (sub === 'diagnostico' || sub === 'diagnóstico') {
          console.log(paraTerminal(tvo.relatorio(await tvo.diagnostico(executar))));
        } else if (sub === 'otimizar') {
          const r = await tvo.otimizar(executar, require('../src/ui/prompt').ask, flags.tudo ? { passos: Object.keys(tvo.PASSOS) } : {});
          console.log(paraTerminal(tvo.relatorio(r.diagnostico)));
          if (!r.feitos.length) console.log(chalk.green('Nada a otimizar agora (use --tudo para fazer todos os passos mesmo assim).'));
          for (const f of r.feitos) console.log((f.feito ? chalk.green : f.erro ? chalk.red : chalk.dim)(`${f.feito ? 'feito' : f.erro ? `falhou: ${paraTerminal(f.erro)}` : 'pulado'} — ${tvo.PASSOS[f.passo].titulo}`));
          if (r.feitos.some((f) => f.feito && f.passo === 'animacoes')) console.log(chalk.dim('Para voltar as animações ao normal: gemini-code tv desfazer'));
          require('../src/ui/prompt').closeShared();
        } else if (sub === 'desfazer') {
          const erro = await tvo.desfazer(executar);
          console.log(erro ? chalk.red(erro) : chalk.green('Animações de volta em 1x.'));
        }
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'camera':
    case 'câmera': {
      // v0.46.0: câmera do celular/webcam (src/camera.js)
      const [sub, ...resto] = rest;
      const flags = { _: [] };
      for (let i = 0; i < resto.length; i++) {
        if (['--notificar', '--descrever', '--offline'].includes(resto[i])) flags[resto[i].slice(2)] = true;
        else if (resto[i].startsWith('--') && i + 1 < resto.length) flags[resto[i].slice(2)] = resto[++i];
        else flags._.push(resto[i]);
      }
      const cam = require('../src/camera');
      try {
        if (sub === 'ip') {
          // v0.103.0: as câmeras IP (src/cameras/comandos.js), o mesmo serviço do painel /cameras
          process.exitCode = await require('../src/cameras/comandos').camerasIp(resto) || undefined;
          return;
        }
        if (sub === 'evento-android') {
          // v0.103.0: chamado pelo app Android (monitoramento em segundo plano com IA) com o nome da foto do evento
          const r = await require('../src/cameras/android').eventoAndroid(resto[0]);
          console.log(paraTerminal(r.erro ? `Movimento registrado; a IA não analisou: ${r.erro}` : `Evento: ${r.evento.tipo}${r.analise.resumo ? ` · ${r.analise.resumo}` : ''}`));
          return;
        }
        if (sub === 'quais') {
          const { cameras } = require('../src/pc/webcam');
          const l = cam.ehTermuxAndroid() ? [{ nome: 'traseira' }, { nome: 'frontal' }] : await cameras(require('../src/computador').preparado());
          console.log(l.length ? l.map((x, i) => `  ${i}: ${paraTerminal(x.nome)}`).join('\n') : 'Não achei nenhuma webcam neste computador.');
        } else if (sub === 'foto') {
          console.log(chalk.green(`Foto salva: ${await cam.foto({ saida: flags.saida, camera: flags.camera })}`));
        } else if (sub === 'analisar') {
          const r = await cam.analisar(flags._.join(' ') || undefined, { camera: flags.camera, manterFoto: Boolean(flags.saida) });
          console.log(paraTerminal(r.resposta));
        } else if (sub === 'detectar') {
          const r = await cam.detectar({ camera: flags.camera, manterFoto: Boolean(flags.saida), saida: flags.saida, modo: flags.offline ? 'local' : 'auto' });
          if (r.arquivo) console.log(chalk.green(`Foto salva: ${r.arquivo}`));
          console.log(paraTerminal(JSON.stringify({ resumo: r.resumo, contagens: r.contagens, deteccoes: r.deteccoes, aviso: r.aviso }, null, 2)));
        } else if (sub === 'vigiar') {
          let parar = false;
          process.on('SIGINT', () => { parar = true; console.log(chalk.dim('\n(parando depois da foto atual...)')); });
          const { notificarSistema } = require('../src/routineRunner');
          const pv = cam.parametrosVigia({ intervaloS: flags.intervalo, sensibilidade: flags.sensibilidade });
          console.log(chalk.dim(`Vigiando: uma foto a cada ${pv.intervalo} s; mudança acima de ${pv.sensibilidadePct}% guarda a foto em ./${flags.pasta || 'vigia'}. Ctrl+C para parar.`));
          const r = await cam.vigiar({
            intervaloS: flags.intervalo, sensibilidade: flags.sensibilidade, pasta: flags.pasta || 'vigia', camera: flags.camera,
            deveParar: () => parar, log: (m) => console.log(chalk.dim(m)),
            aoDetectar: async ({ arquivo, mudou }) => {
              let texto = `Movimento: ${(mudou * 100).toFixed(0)}% da imagem mudou (${path.basename(arquivo)})`;
              if (flags.descrever) {
                try { texto += ` — ${await require('../src/imagem').descrever(arquivo, 'Em uma frase: o que mudou ou quem/o que aparece nesta foto?')}`; } catch (e) { texto += ` (sem descrição: ${e.message})`; }
              }
              console.log(chalk.yellow(paraTerminal(texto)));
              if (flags.notificar) await notificarSistema('gemini-code: câmera', texto.slice(0, 300));
            },
          });
          console.log(`Fim: ${r.fotos} fotos, ${r.deteccoes} movimento(s); fotos em ${r.pasta}`);
        } else {
          if (sub && !['ajuda', 'help', '--help'].includes(sub)) process.exitCode = 1;
          console.log([
            'Uso: gemini-code camera foto [--camera 1] [--saida foto.jpg]           (celular: 1 = frontal; computador: 1 = a segunda webcam)',
            '     gemini-code camera quais                                               as webcams deste computador',
            '     gemini-code camera analisar "o que tem na geladeira?" [--camera 1]   (manda a foto para a IA)',
            '     gemini-code camera detectar [--offline] [--camera 1] [--saida foto.jpg]   (conta pessoas, veículos, animais e objetos) ',
            '       --offline exige llamaCppMmprojPath configurado com um projetor GGUF multimodal; sem isso usa a nuvem.',
            '     gemini-code camera vigiar [--intervalo 30] [--sensibilidade 5] [--pasta vigia] [--notificar] [--descrever]',
            '     (vigiar compara as fotos no aparelho, sem IA; --descrever pede à IA uma frase sobre cada movimento)',
            '     gemini-code camera ip ...      câmeras IP (RTSP/ONVIF): listar, adicionar, testar, ligar, eventos (gemini-code camera ip ajuda)',
            '     gemini-code cameras            o painel das câmeras no navegador',
          ].join('\n'));
        }
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'video':
    case 'vídeo': {
      // v0.46.0: melhorar vídeo, slideshow de fotos (ffmpeg, local) e vídeo com IA (Gemini Omni Flash desde a v0.84.0) — src/video.js
      // v0.50.0: editar como um editor profissional, juntar, capa, áudio e info — src/videoEdicao.js
      const [sub, ...resto] = rest;
      const BOOLEANOS = new Set(['estabilizar', 'melhorar', 'sem-normalizar', 'fundo']);
      const COM_VALOR = new Set(['saida', 'segundos', 'musica', 'cortar', 'formato', 'enquadrar', 'cor', 'texto', 'posicao-texto',
        'legenda', 'volume-musica', 'marca', 'posicao-marca', 'velocidade', 'fade', 'qualidade', 'brilho', 'contraste', 'saturacao',
        'transicao', 'tempo', 'resolucao']);
      const flags = { _: [], textos: [] };
      let erroFlag = null;
      for (let i = 0; i < resto.length; i++) {
        const arg = resto[i];
        if (!arg.startsWith('--')) { flags._.push(arg); continue; }
        const nome = arg.slice(2);
        if (BOOLEANOS.has(nome)) flags[nome] = true;
        else if (!COM_VALOR.has(nome)) { erroFlag = `opção desconhecida: ${arg}`; break; } else if (i + 1 >= resto.length) { erroFlag = `falta o valor de ${arg}`; break; } else if (nome === 'texto') flags.textos.push(resto[++i]);
        else flags[nome] = resto[++i];
      }
      if (erroFlag) { console.error(chalk.red(`Erro: ${erroFlag}. Veja: gemini-code video ajuda`)); process.exitCode = 1; return; }
      const v = require('../src/video');
      const ve = require('../src/videoEdicao');
      try {
        let r;
        if (sub === 'editar' && flags._[0]) {
          const receita = {
            cortar: flags.cortar, formato: flags.formato, enquadrar: flags.enquadrar, cor: flags.cor, velocidade: flags.velocidade,
            fade: flags.fade, legenda: flags.legenda, musica: flags.musica, volume_musica: flags['volume-musica'],
            marca_dagua: flags.marca, posicao_marca: flags['posicao-marca'], qualidade: flags.qualidade, brilho: flags.brilho,
            contraste: flags.contraste, saturacao: flags.saturacao, estabilizar: flags.estabilizar === true,
            melhorar: flags.melhorar === true, normalizar: flags['sem-normalizar'] !== true,
            textos: flags.textos.map((texto) => ({ texto, posicao: flags['posicao-texto'] || 'baixo', fundo: flags.fundo === true })),
          };
          r = await ve.editar(flags._[0], receita, { saida: flags.saida });
          console.log(chalk.green(`Vídeo editado: ${r.arquivo}`));
          console.log(chalk.dim(ve.descreverResultado(r)));
          return;
        }
        if (sub === 'juntar' && flags._.length) {
          r = await ve.juntar(flags._, { transicao: flags.transicao || 'nenhuma', formato: flags.formato, enquadrar: flags.enquadrar || 'barras', normalizar: flags['sem-normalizar'] !== true, qualidade: flags.qualidade || 'normal', saida: flags.saida });
          console.log(chalk.green(`Vídeos juntados: ${r.arquivo}`));
          console.log(chalk.dim(`${r.clipes} clipes, ${ve.descreverResultado(r)}`));
          return;
        }
        if (sub === 'capa' && flags._[0]) {
          r = await ve.capa(flags._[0], { tempo: flags.tempo, saida: flags.saida });
          console.log(chalk.green(`Capa salva: ${r.arquivo}`));
          return;
        }
        if (sub === 'audio' && flags._[0]) {
          r = await ve.extrairAudio(flags._[0], { saida: flags.saida });
          console.log(chalk.green(`Áudio salvo: ${r.arquivo}`));
          return;
        }
        if (sub === 'info' && flags._[0]) {
          const i = await ve.info(flags._[0]);
          if (!i.largura) throw new Error('não achei imagem nesse arquivo (é só áudio?).');
          const dur = i.duracao ? `${Math.floor(i.duracao / 60)}:${String(Math.round(i.duracao % 60)).padStart(2, '0')}` : '?';
          console.log(`${i.arquivo}\n  duração ${dur} · ${i.largura}x${i.altura}${i.fps ? ` · ${i.fps} fps` : ''} · ${i.temAudio ? 'com áudio' : 'sem áudio'}${i.rotacao ? ` · gravado girado ${i.rotacao}°` : ''}${i.hdr ? ` · HDR (${i.hdr.toUpperCase()})` : ''}`);
          return;
        }
        if (sub === 'recuperar') {
          // v0.95.0: um vídeo com IA feito (e cobrado) que não chegou ao arquivo: baixa de novo pelo número do pedido
          if (bloquearSeConvidado('baixar um vídeo do Google com a chave do dono.')) return;
          const id = flags._[0] || '';
          if (!require('../src/tools/mediaTools').ID_DA_INTERACAO.test(id) || flags._.length > 1) {
            console.error(chalk.red('Erro: diga o número do pedido do vídeo (começa com v1_), o que a mensagem de erro mostrou: gemini-code video recuperar v1_...'));
            process.exitCode = 1;
            return;
          }
          // --saida: uma pasta, ou o nome do arquivo .mp4 (nunca grava por cima: -2, -3...)
          const saida = typeof flags.saida === 'string' && flags.saida.trim() ? flags.saida.trim() : '';
          const ehArquivo = /\.mp4$/i.test(saida);
          const pasta = !saida ? 'videos' : ehArquivo ? (path.dirname(saida) || '.') : saida;
          // (o Ctrl+C sai pela limpeza de sempre: o arquivo só é escrito com o vídeo inteiro na memória)
          console.log(chalk.dim('Lendo o pedido no Google (não gera nada nem cobra)...'));
          const rr = await require('../src/tools/mediaTools').recuperarVideo(id, path.resolve(pasta), ehArquivo ? { fileName: path.basename(saida) } : {});
          console.log(chalk.green(`Vídeo recuperado: ${rr.outPath}`));
          return;
        }
        if (sub === 'melhorar' && flags._[0]) r = await v.melhorar(flags._[0], { saida: flags.saida, estabilizar: flags.estabilizar });
        else if (sub === 'slideshow' && flags._.length) r = await v.slideshow(flags._, { segundos: flags.segundos, musica: flags.musica, saida: flags.saida });
        else if (sub === 'gerar' && flags._.length) {
          if (bloquearSeConvidado('geração de vídeo (custa cota da API do dono).')) return;
          // v0.94.0: Omni 1.2, de 3 a 15 s, 360p a 4K, deitado ou em pé; o modelo e o preço antes de pedir
          const MM = require('../src/modelosDeMidia');
          const plano = MM.planoDoVideo({ resolucao: flags.resolucao, segundos: flags.segundos });
          const proporcao = MM.formatoDoVideo(flags.formato);
          console.log(chalk.dim(`Com ${MM.resumoDoVideo(plano, proporcao)}. Pode levar alguns minutos.`));
          r = await v.gerar(flags._.join(' '), { resolucao: plano.resolucao, segundos: plano.segundos, proporcao });
        } else {
          if (sub && !['ajuda', 'help', '--help'].includes(sub)) process.exitCode = 1;
          console.log([
            'Uso: gemini-code video editar VIDEO.mp4 [opções]       Edição profissional numa passada só (ffmpeg, no aparelho):',
            '       --cortar 0:05-0:35   --formato reels|feed|quadrado|youtube   --enquadrar fundo-desfocado|preencher|barras',
            '       --cor natural|vivo|quente|frio|cinema|pb|vintage|dramatico   --brilho -1..1 --contraste 0..3 --saturacao 0..3',
            '       --texto "Oferta de hoje" (pode repetir) [--posicao-texto topo|centro|baixo] [--fundo]',
            '       --legenda falas.srt   --musica fundo.mp3 [--volume-musica 0.25]   --marca logo.png [--posicao-marca canto-inferior-direito]',
            '       --velocidade 1.25   --fade 0.5   --estabilizar   --melhorar   --sem-normalizar   --qualidade alta|normal|leve',
            '     gemini-code video juntar a.mp4 b.mp4 ... [--transicao suave] [--formato reels]   Junta clipes num vídeo só',
            '     gemini-code video capa VIDEO.mp4 [--tempo 0:12]       A imagem para a capa do post (.jpg)',
            '     gemini-code video audio VIDEO.mp4 [--saida a.mp3]     Só o áudio (.mp3 ou .m4a)',
            '     gemini-code video info VIDEO.mp4                      Duração, tamanho, áudio',
            '     gemini-code video melhorar VIDEO.mp4 [--estabilizar]  Menos ruído, mais nitidez',
            '     gemini-code video slideshow foto1.jpg foto2.jpg ... [--segundos 3] [--musica musica.mp3]',
            '     gemini-code video gerar "descrição" [--segundos 3..15] [--resolucao 360p|720p|1080p|4k] [--formato youtube|reels]',
            '                                                        Com IA (Gemini Omni 1.2 Flash, com som; plano pago; mostra o preço)',
            '     gemini-code video recuperar v1_... [--saida pasta]  Baixa de novo um vídeo com IA já feito (e cobrado) que não',
            '                                                        chegou ao arquivo, pelo número do pedido (não gera nem cobra)',
            '     Sempre cria um arquivo novo (--saida escolhe o nome). Termux: pkg install ffmpeg',
          ].join('\n'));
          return;
        }
        console.log(chalk.green(`Vídeo criado: ${r.arquivo}`));
        if (r.passos && r.passos.length) console.log(chalk.dim(r.passos.join('; ')));
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`));
        process.exitCode = 1;
      }
      return;
    }

    case 'media': {
      const [sub, ...args] = rest;
      if (['video', 'edit-video', 'edit-last'].includes(sub)
        && bloquearSeConvidado('geração/edição de mídia por IA (pode consumir créditos da API).')) return;
      // v0.85.0: a música e o efeito são feitos no aparelho (sem IA), mas gravam arquivos onde a pessoa disser
      // v0.94.0: o --ia ainda gasta a cota de IA do dono (a Lyria), e o motivo diz isso
      if (['music', 'sound'].includes(sub) && bloquearSeConvidado(sub === 'music' && args.includes('--ia')
        ? 'instrumental com IA (custa cota da API do dono).'
        : 'gravar arquivos de música e de som.')) return;

      if (sub === 'video') {
        // v0.94.0: --segundos, --resolucao e --formato como no "video gerar", e o modelo e o preço antes de pedir
        const posicionais = [];
        const op = {};
        for (let i = 0; i < args.length; i++) {
          const a = typeof args[i] === 'string' ? args[i] : '';
          if (/^--(segundos|resolucao|formato)$/.test(a) && i + 1 < args.length) { op[a.slice(2)] = args[++i]; continue; }
          if (a.startsWith('--')) {
            console.error(chalk.red(`Erro: opção desconhecida: ${paraTerminal(a.slice(0, 30))}. Use --segundos 3..15, --resolucao 360p|720p|1080p|4k ou --formato youtube|reels.`));
            process.exitCode = 1;
            return;
          }
          posicionais.push(a);
        }
        const [prompt, outDir = './saida-media'] = posicionais;
        try {
          const MM = require('../src/modelosDeMidia');
          const plano = MM.planoDoVideo({ resolucao: op.resolucao, segundos: op.segundos });
          const proporcao = MM.formatoDoVideo(op.formato);
          console.log(`Com ${MM.resumoDoVideo(plano, proporcao)}. Pode levar alguns minutos.`);
          const result = await mediaTools.makeVideo(prompt, outDir, { resolution: plano.resolucao, aspectRatio: proporcao, segundos: plano.segundos });
          console.log(`Vídeo gerado (${result.model}, ${result.segundos} s): ${result.outPath}`);
        } catch (err) {
          console.error(chalk.red(`Erro: ${err.message}`));
          process.exitCode = 1;
        }
      } else if (sub === 'edit-video') {
        const [input, prompt, outDir = './saida-media'] = args;
        const result = await mediaTools.editVideoFile(input, prompt, outDir);
        console.log(`Vídeo editado (${result.model}): ${result.outPath}`);
      } else if (sub === 'edit-last') {
        const [interactionId, prompt, outDir = './saida-media'] = args;
        const result = await mediaTools.editGeneratedVideo(interactionId, prompt, outDir);
        console.log(`Nova versão (${result.model}): ${result.outPath}`);
      } else if (sub === 'local-edit') {
        const [input, output, ...flags] = args;
        const options = {};
        const allowed = new Set(['--start', '--duration', '--width', '--height']);
        for (let i = 0; i < flags.length; i += 2) {
          const key = flags[i];
          const value = flags[i + 1];
          if (!allowed.has(key) || value === undefined || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) {
            throw new Error('Opção inválida. Use --start segundos --duration segundos --width px --height px.');
          }
          options[key.slice(2)] = Number(value);
        }
        const result = mediaTools.editVideoLocal(input, output, options);
        console.log(`Edição local concluída: ${result.outPath} (${result.metadata.width}x${result.metadata.height}, ${result.metadata.durationSeconds.toFixed(2)}s)`);
      } else if (sub === 'hologram-2d') {
        // v0.84.0: "hologram-2d" (era "hologram", o mesmo nome do "gemini-code hologram", que faz o da pirâmide)
        const [input, requestedOutput] = args;
        // v0.92.0: sem o vídeo, o uso (era o erro cru do Node sobre "paths[0]")
        if (!input || !String(input).trim()) throw new Error('Diga o vídeo. Uso: gemini-code media hologram-2d entrada.mp4 [saida.mp4]');
        const output = requestedOutput || path.join(
          path.dirname(path.resolve(input)),
          path.basename(input, path.extname(input)) + '-efeito-2d.mp4'
        );
        const result = mediaTools.makeHologramVideo(input, output);
        console.log(`Efeito holográfico 2D aplicado: ${result.outPath} (${result.metadata.width}x${result.metadata.height})`);
      } else if (sub === 'hologram-pyramid') {
        const [input, requestedOutput] = args;
        if (!input || !String(input).trim()) throw new Error('Diga o vídeo. Uso: gemini-code media hologram-pyramid entrada.mp4 [saida.mp4]');
        const output = requestedOutput || path.join(
          path.dirname(path.resolve(input)),
          path.basename(input, path.extname(input)) + '-piramide-4-vistas.mp4'
        );
        const result = await mediaTools.makePyramidHologramVideo(input, output);
        console.log(`Formato para pirâmide refletiva 4 lados: ${result.outPath} (${result.metadata.width}x${result.metadata.height})`);
      } else if (sub === 'music' || sub === 'sound') {
        // v0.85.0: feitos no aparelho, sem IA e sem crédito (src/site/publico/efeitos-nucleo.js e descricao-nucleo.js):
        // a descrição só escolhe de listas fixas, e a resposta diz o que foi entendido e o que foi trocado.
        // v0.94.0: "media music ... --ia" é o instrumental com IA (a Lyria do Google, plano pago): --trecho (30 s) e --wav
        const daIa = sub === 'music' ? new Set(['--ia', '--ai', '--trecho', '--wav']) : new Set();
        const ia = args.some((a) => a === '--ia' || a === '--ai') && sub === 'music';
        const semOpcoesDaIa = args.filter((a) => !daIa.has(a));
        const [descricao, outDir = './saida-media', ...sobra] = semOpcoesDaIa;
        const exemplo = ia ? '"Lo-fi hip hop, 80 BPM, D minor, warm Rhodes piano, vinyl crackle, soft drums"'
          : sub === 'music' ? '"bossa nova calma em lá menor, 30 segundos"' : '"chuva forte com trovão, 20 segundos"';
        // v0.90.0: uma opção (--segundos 2) não vira o nome da pasta: a duração e o resto vão na própria descrição
        const opcao = semOpcoesDaIa.find((a) => /^-/.test(String(a)));
        if (opcao) {
          const daMusica = sub === 'music' ? ' Com IA: --ia (e --trecho ou --wav).' : '';
          console.error(chalk.red(`Opção desconhecida: ${paraTerminal(String(opcao).slice(0, 30))}. A duração e o resto vão na descrição (ex.: ${exemplo}).${daMusica}`));
          process.exitCode = 1;
          return;
        }
        if (!ia && args.some((a) => a === '--trecho' || a === '--wav')) {
          console.error(chalk.red('--trecho e --wav são da música com IA: use junto com --ia.'));
          process.exitCode = 1;
          return;
        }
        if (!descricao || !String(descricao).trim() || sobra.length) {
          console.error(chalk.red(`Uso: gemini-code media ${sub} "descrição" [pasta]${sub === 'music' ? ' [--ia [--trecho] [--wav]]' : ''}  (ex.: ${exemplo})`));
          process.exitCode = 1;
          return;
        }
        if (ia) {
          try {
            const MM = require('../src/modelosDeMidia');
            const lyria = require('../src/musica/lyria');
            const plano = MM.planoDaMusica({ tipo: args.includes('--trecho') ? 'trecho' : 'completa', wav: args.includes('--wav') });
            const pedido = lyria.promptInstrumental(descricao, plano); // um erro na descrição antes de qualquer coisa
            // v0.95.0: o que vai junto em inglês e os avisos aparecem antes de gastar; depois, só os novos
            if (pedido.acrescimo) console.log(chalk.dim(`Vai junto, em inglês, para a Lyria entender melhor: ${pedido.acrescimo}`));
            const vistos = new Set([...pedido.avisos, ...plano.avisos]);
            for (const a of vistos) console.log(chalk.yellow(`Aviso: ${a}`));
            console.log(`Com ${MM.resumoDaMusica(plano)}. Pode levar alguns minutos.`);
            // a pasta é conferida e criada lá dentro, só depois da chave (sem chave, nenhuma pasta nova)
            const r = await lyria.gerar({ descricao, tipo: plano.tipo, wav: plano.formato === 'wav', saida: outDir });
            for (const a of r.avisos) if (!vistos.has(a)) console.log(chalk.yellow(`Aviso: ${a}`));
            console.log(chalk.green(`Instrumental feito com IA (${r.nome}${r.segundos ? `, ${lyria.tempo(r.segundos)}` : ''}, ${r.formato.toUpperCase()}; com a marca d'água SynthID do Google, que não se ouve):`));
            console.log(r.arquivo);
            if (r.estrutura) console.log(chalk.dim(`O que a Lyria descreveu da música:\n${paraTerminal(r.estrutura)}`));
          } catch (err) {
            console.error(chalk.red(`Erro: ${err.message}`));
            process.exitCode = 1;
          }
          return;
        }
        try {
          const r = sub === 'music' ? await mediaTools.makeMusic(descricao, outDir) : await mediaTools.makeSound(descricao, outDir);
          for (const a of r.avisos) console.log(chalk.yellow(`Aviso: ${a}`));
          console.log(chalk.green(`${sub === 'music' ? 'Música feita' : 'Efeito feito'} no aparelho, sem IA: ${r.entendido}`));
          for (const f of r.arquivos) console.log(f);
        } catch (err) {
          console.error(chalk.red(`Erro: ${err.message}`));
          process.exitCode = 1;
        }
      } else {
        console.log('Uso: gemini-code media [video|edit-video|edit-last|local-edit|hologram-2d|hologram-pyramid|music|sound] ...');
      }
      return;
    }

    case 'voz':
    case 'voice': {
      // v0.107.0: no computador também, e a escolha da voz (src/voice/comandos.js)
      const r = await require('../src/voice/comandos').executar(rest, {
        async responder(fala) {
          const resposta = await runOnce(fala, { voz: true, nivel: require('../src/site/publico/resposta-nucleo').avaliar(fala).nivel, ...(await require('../src/aprender').usarNotas(fala)) });
          console.log(respostaInteira(resposta.text));
          mostrarFontes(resposta);
          return resposta.text;
        },
      });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      toolsIndex.stopMcp();
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'live': {
      const semVoz = rest.includes('--sem-voz');
      await runLive({ vozAtiva: !semVoz });
      toolsIndex.stopMcp();
      return;
    }

    case 'aprender':
    case 'aprendizado':
    case 'learn': {
      // v0.107.0: o que a IA aprendeu sozinha com a pessoa (src/aprenderCommands.js)
      const ap = require('../src/aprender');
      if (!ap.podeAqui()) { console.error(chalk.red('Numa sessão de convidado, ela não mostra o que aprendeu com o dono.')); process.exitCode = 1; return; }
      const r = await require('../src/aprenderCommands').executar(rest.join(' '), {
        aprendiz: ap.criar(), mostrar: imprimirLinhas, perguntar: process.stdin.isTTY ? (t) => require('../src/ui/prompt').ask(t) : null,
      });
      process.exitCode = r.codigo;
      return;
    }
    case 'models':
    case 'modelos': {
      // v0.107.0: quem responde no Normal e no Ultra, entre todos os modelos das chaves (src/modelosCommands.js)
      const r = await require('../src/modelosCommands').executar(rest, { mostrar: imprimirLinhas, interativo: Boolean(process.stdin.isTTY && process.stdout.isTTY) });
      imprimirLinhas(r.linhas);
      if (r.codigo) process.exitCode = r.codigo;
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'code-ia':
    case 'codeia': {
      const ci = require('../src/code-ia/install');
      const { responder } = require('../src/providers/codeia');
      const { completar } = require('../src/code-ia/model');
      const [sub, ...args] = rest;
      const log = (m) => console.log(chalk.dim(m));
      try {
        if (sub === 'status' || !sub) {
          const r = ci.ensureInstalled({ log });
          const cfg = loadConfig();
          console.log(`code-ia: ${r.acao === 'ok' ? 'instalado e em dia' : r.acao}\n` +
            `  arquivo:   ${ci.modelPath()}\n  corpus:    ${r.stats.arquivos} arquivos, ${r.stats.blocos} blocos de conhecimento\n` +
            `  gerador:   ${r.stats.blocosDeCodigo} trechos de código (${r.stats.tokensDeCodigo} tokens), contexto de até 12 tokens\n` +
            `  ensinar:   gemini-code code-ia learn arquivo.md (pasta: ${ci.learnDir()})\n` +
            `  em uso:    provider=${cfg.provider}${!cfg.apiKey && cfg.codeIaAuto !== false ? ' (sem chave da nuvem → usa llama.cpp local)' : ''}`);
        } else if (sub === 'ask') {
          if (!args.length) throw new Error('Uso: gemini-code code-ia ask "pergunta"');
          console.log(responder(ci.ensureInstalled({ log }).modelo, args.join(' ')));
        } else if (sub === 'complete') {
          if (!args.length) throw new Error('Uso: gemini-code code-ia complete "trecho de código"');
          const trecho = args.join(' ');
          const cont = completar(ci.ensureInstalled({ log }).modelo, trecho);
          console.log(cont ? trecho + cont : '(o code-ia não aprendeu nada parecido com esse trecho; ensine com "code-ia learn")');
        } else if (sub === 'learn') {
          if (!args[0]) throw new Error('Uso: gemini-code code-ia learn <arquivo|pasta> (.md/.txt ou código)');
          const r = ci.ensinar(args[0], { log });
          console.log(`Aprendi ${r.copiados} arquivo(s). Agora o code-ia tem ${r.stats.blocos} blocos de conhecimento.`);
        } else if (sub === 'teach') {
          if (args.length < 2) throw new Error('Uso: gemini-code code-ia teach "pergunta" "resposta"');
          const r = ci.anotar(args[0], args.slice(1).join(' '), { log });
          console.log(`${r.substituiu ? 'Atualizei' : 'Aprendi'}! O code-ia agora tem ${r.stats.blocos} blocos de conhecimento.`);
        } else if (sub === 'notes') {
          const l = ci.listarAnotacoes();
          console.log(l.length ? l.map((t) => `- ${t}`).join('\n') : 'Nada ensinado com teach ainda.');
        } else if (sub === 'unteach') {
          if (!args[0]) throw new Error('Uso: gemini-code code-ia unteach "pergunta"');
          const r = ci.esquecerAnotacao(args.join(' '), { log });
          console.log(`Esqueci: ${r.esquecida}. Sobraram ${r.stats.blocos} blocos.`);
        } else if (sub === 'forget') {
          const r = ci.esquecer({ log });
          console.log(`Esqueci tudo que foi ensinado. Sobraram ${r.stats.blocos} blocos do corpus base.`);
        } else if (sub === 'reinstall') {
          try { fs.rmSync(ci.modelPath(), { force: true }); } catch { /* já não existe */ }
          ci.limparCache();
          const r = ci.ensureInstalled({ log });
          console.log(`code-ia refeito: ${r.stats.blocos} blocos.`);
        } else {
          console.log('Uso: gemini-code code-ia status | ask "pergunta" | complete "trecho" | learn <arquivo|pasta> | teach "pergunta" "resposta" | notes | unteach "pergunta" | forget | reinstall');
        }
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        process.exitCode = 1;
      }
      return;
    }

    case 'ollama': {
      const [sub] = rest;
      const { listarModelosLocais } = require('../src/providers/ollama');
      if (sub === 'models' || sub === 'status') {
        try {
          const modelos = await listarModelosLocais();
          if (sub === 'status') {
            const cfg = loadConfig();
            console.log(`Ollama respondendo. Modelo configurado: ${cfg.ollamaModel} — ${modelos.some((m) => m.name === cfg.ollamaModel || m.name === cfg.ollamaModel + ':latest') ? 'instalado' : 'NÃO instalado (ollama pull ' + cfg.ollamaModel + ')'}`);
            return;
          }
          if (!modelos.length) return console.log('Nenhum modelo instalado. Ex.: ollama pull qwen3:4b-instruct');
          console.log('Modelos locais (gemini-code config set-ollama-model NOME):\n');
          for (const m of modelos) console.log('  ' + m.name + (m.sizeGB ? `  (${m.sizeGB} GB)` : ''));
        } catch (err) {
          console.error(chalk.red(err.message));
          process.exitCode = 1;
        }
        return;
      }
      return console.log('Uso: gemini-code ollama models | status');
    }

    case 'llamacpp': {
      const [sub, ...resto] = rest;
      const llama = require('../src/providers/llamacpp');
      const servidor = require('../src/localServer');
      const cfgL = loadConfig();
      if (sub === 'status') {
        const result = await llama.status();
        if (result.ok) console.log(`llama.cpp respondendo em ${result.url} (contexto configurado: ${llama.ctxTamanho(cfgL)} tokens)`);
        else if (result.estado === 'carregando') console.log(`llama.cpp está carregando o modelo em ${result.url}; aguarde e rode de novo.`);
        else { console.log(`llama.cpp não respondeu em ${result.url}: ${result.error || `HTTP ${result.status}`}\nPara subir: gemini-code llamacpp start`); process.exitCode = 1; }
        return;
      }
      if (sub === 'start') {
        const r = await servidor.iniciar({ url: llama.baseUrl(cfgL), ctx: llama.ctxTamanho(cfgL), status: llama.status, config: cfgL, log: (m) => console.log(m) });
        console.log(r.mensagem);
        if (!r.ok) process.exitCode = 1;
        return;
      }
      if (sub === 'stop') {
        const r = servidor.parar();
        console.log(r.mensagem);
        if (!r.ok) process.exitCode = 1;
        return;
      }
      if (sub === 'log') {
        try { const t = fs.readFileSync(servidor.logPath(), 'utf8'); console.log(t.split('\n').slice(-40).join('\n')); } catch { console.log('Ainda não há log do llama-server.'); }
        return;
      }
      void resto;
      return console.log('Uso: gemini-code llamacpp status | start | stop | log');
    }

    case 'knowledge': {
      const [sub, alvo] = rest;
      const knowledge = require('../src/knowledge');
      if (sub === 'add') {
        if (!alvo) return console.log('Uso: gemini-code knowledge add <arquivo.md|pasta>');
        try {
          const copiados = knowledge.addKnowledge(alvo);
          if (!copiados.length) return console.log('Nada copiado (a pasta não tem .md/.txt).');
          copiados.forEach((c) => console.log('Adicionado: ' + c));
        } catch (err) {
          console.error(chalk.red('Erro: ' + err.message));
          process.exitCode = 1;
        }
        return;
      }
      if (sub === 'list') {
        const { files, text, truncated } = knowledge.loadKnowledge({ maxChars: Number(loadConfig().knowledgeMaxChars) || 10000 });
        if (!files.length) return console.log(`Nenhum conhecimento fixo. Coloque .md em ${knowledge.knowledgeDir()} ou um GEMINI.md no projeto.`);
        files.forEach((f) => console.log('- ' + f));
        console.log(`\n${text.length} caracteres carregados no prompt${truncated ? ' (CORTADO pelo limite knowledgeMaxChars)' : ''}.`);
        return;
      }
      return console.log('Uso: gemini-code knowledge add <arquivo.md|pasta> | list');
    }

    case 'skills': {
      const [sub] = rest;
      if (sub === 'list') {
        const skills = listSkills();
        if (!skills.length) return console.log(`Nenhuma skill em ${SKILLS_DIR}`);
        skills.forEach((s) => console.log(`- ${s.name}: ${s.description}`));
        return;
      }
      return console.log('Uso: gemini-code skills list');
    }

    case 'agent': {
      const [sub, agentPath] = rest;
      if (sub === 'run') {
        if (!agentPath) {
          console.log(`Uso: gemini-code agent run caminho/workflow-ou-agente.json (pasta padrão: ${WORKFLOWS_DIR} ou ${AGENTS_DIR})`);
          return;
        }
        // runAgentFile detecta sozinho se é um workflow (array "steps") ou
        // uma persona de agente, e trata cada um do jeito certo.
        // v0.24.0: se for workflow, a execução entra no histórico (/workflows historico), marcada "terminal".
        const arqRun = path.resolve(agentPath);
        let nomeWf = null;
        try { const d = JSON.parse(fs.readFileSync(arqRun, 'utf8')); if (d && Array.isArray(d.steps)) nomeWf = String(d.name || path.basename(arqRun, '.json')); } catch { /* o runAgentFile mostra o erro de JSON */ }
        const outcome = nomeWf
          ? await workflowTools.rodarComHistorico(nomeWf, () => runAgentFile(arqRun))
          : await runAgentFile(arqRun);
        // Só fecha as conexões MCP quando o workflow termina de rodar; numa
        // persona o chat fica aberto (igual ao comando "chat") e fechar aqui
        // cortaria as ferramentas MCP no meio da conversa.
        if (outcome.type === 'workflow') toolsIndex.stopMcp();
        return;
      }
      if (sub === 'check') {
        // v0.19.0: valida um workflow SEM rodar e sem gastar IA (aceita caminho ou o nome de um workflow salvo)
        if (!agentPath) return console.log('Uso: gemini-code agent check caminho/workflow.json  (ou o nome de um workflow salvo)');
        const arq = fs.existsSync(agentPath) ? path.resolve(agentPath) : path.join(WORKFLOWS_DIR, `${agentPath.replace(/\.json$/, '')}.json`);
        if (!fs.existsSync(arq)) return console.log(`Não achei ${arq}`);
        const { erros, avisos } = workflowTools.validarArquivo(arq);
        for (const e of erros) console.log(chalk.red('ERRO  ') + e);
        for (const a of avisos) console.log(chalk.yellow('AVISO ') + a);
        console.log(erros.length ? chalk.red(`\n${erros.length} erro(s): corrija antes de rodar.`) : chalk.green(`\nOK${avisos.length ? ` (${avisos.length} aviso(s))` : ''}.`));
        if (erros.length) process.exitCode = 1;
        return;
      }
      return console.log(`Uso: gemini-code agent run|check caminho/workflow-ou-agente.json (pasta padrão: ${WORKFLOWS_DIR} ou ${AGENTS_DIR})`);
    }

    case 'cowork': {
      const [sub, ...args] = rest;
      if (sub === 'server') {
        const port = args[0] && !args[0].startsWith('--') ? Number(args[0]) : undefined;
        // v0.85.0: sem o ws, ou com um ws que tem a falha, o erro diz o comando (sem a pilha do "Erro fatal")
        try { require('../src/cowork/server').startServer(port); } catch (err) { console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1; }
        return;
      }
      if (sub === 'connect') {
        const ip = args[0];
        if (!ip) {
          console.log('Uso: gemini-code cowork connect <ip> --token X [--port P]');
          return;
        }
        const tokenIdx = args.indexOf('--token');
        const token = tokenIdx >= 0 ? args[tokenIdx + 1] : '';
        const portIdx = args.indexOf('--port');
        const port = portIdx >= 0 ? Number(args[portIdx + 1]) : loadConfig().coworkPort;
        try { require('../src/cowork/client').connect(ip, port, token); } catch (err) { console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1; }
        return;
      }
      if (sub === 'novo-token') {
        // v0.43.0: o protocolo antigo mandava o token aberto na rede; depois de atualizar os dois lados, troque-o.
        const token = require('../src/cowork/server').novoToken();
        console.log(`Token novo do cowork (o anterior não vale mais): ${token}\nReinicie o "cowork server" e use este token no celular.`);
        return;
      }
      return console.log('Uso: gemini-code cowork server [porta] | gemini-code cowork connect <ip> --token X [--port P] | gemini-code cowork novo-token');
    }

    case 'adb': {
      // v0.43.0: expõe a ferramenta adb (src/tools/adbTools.js) no terminal — útil para parear a TV uma vez
      // antes de o agente usá-la, e para quem prefere a linha de comando. As confirmações acontecem na própria
      // ferramenta (igual ao chat): ações que mudam o aparelho pedem s/n, a menos que adbConfirm:false.
      const adbTools = require('../src/tools/adbTools');
      const bruto = rest.slice();
      let alvoFlag;
      for (const f of ['--alvo', '-s']) { const i = bruto.indexOf(f); if (i !== -1) { alvoFlag = bruto[i + 1]; bruto.splice(i, 2); } }
      // v0.44.1: a leitura das palavras mora na ferramenta (as rotinas de TV usam a mesma)
      const args = adbTools.argsDoComando(bruto);
      if (!args) {
        console.log(`Ação de adb desconhecida: "${bruto[0]}". Use: ${[...new Set(Object.values(adbTools.ALIASES))].join(', ')}.`);
        process.exitCode = 1;
        return;
      }
      if (alvoFlag) args.alvo = alvoFlag;
      try { console.log(await adbTools.execute('adb', args)); }
      catch (err) { console.error(chalk.red('Erro: ' + err.message)); process.exitCode = 1; }
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'ciencia': {
      const pergunta = rest.join(' ');
      if (!pergunta) {
        console.log('Uso: gemini-code ciencia "pergunta" (ex.: "quanto tempo passa em 1 segundo perto de um buraco negro?")');
        return;
      }
      const aosPedacos = respostaAosPedacos();
      const resposta = await runOnce(pergunta, { extraSystemInstruction: INSTRUCAO_MODO_CIENCIA, ...aosPedacos.opcoes });
      aosPedacos.fim(resposta.text);
      mostrarFontes(resposta);
      toolsIndex.stopMcp();
      return;
    }

    case 'sessions': {
      const [sub, ...args] = rest;
      try {
        if (sub === 'list' || sub === 'listar' || !sub) {
          const items = sessions.list();
          console.log(items.length ? items.map((s) => `${s.id} | ${s.name} | ${s.messageCount} mensagens | ${s.updatedAt}`).join('\n') : 'Nenhuma sessão persistente.');
        } else if (sub === 'new' || sub === 'nova') {
          const created = sessions.create(args.join(' ') || undefined);
          console.log(`Sessão criada e definida como ativa: ${created.id} | ${created.name}`);
        } else if (sub === 'show' || sub === 'ver') {
          const session = sessions.get(args[0]);
          if (!session) throw new Error('Sessão não encontrada.');
          console.log(JSON.stringify({ ...session, history: `[${session.history.length} mensagens]` }, null, 2));
        } else if (sub === 'use' || sub === 'resume' || sub === 'retomar') {
          const session = sessions.setActive(args[0]);
          console.log(`Sessão ativa: ${session.id} | ${session.name}`);
        } else if (sub === 'delete' || sub === 'remover') {
          if (!args.includes('--yes')) throw new Error('Exclusão exige --yes.');
          const id = args.find((a) => !a.startsWith('--'));
          console.log(sessions.remove(id, { yes: true }) ? 'Sessão removida.' : 'Sessão não encontrada.');
        } else {
          console.log('Uso: sessions list | new [nome] | show ID | use ID | delete ID --yes');
        }
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1; }
      return;
    }

    case 'checkpoints': {
      const [sub, ...args] = rest;
      const option = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
      const root = option('root') || process.cwd();
      try {
        if (sub === 'create' || sub === 'criar') {
          const label = option('label') || args.filter((a, i) => !a.startsWith('--') && (i === 0 || args[i - 1] !== '--root' && args[i - 1] !== '--label')).join(' ');
          const cp = checkpoints.createCheckpoint({ root, label, reason: 'CLI manual' });
          console.log(`Checkpoint criado: ${cp.id}\nWorkspace: ${cp.root}\nArquivos: ${cp.fileCount}; tamanho: ${cp.totalBytes} bytes\nSegredos comuns, .git e node_modules são ignorados.`);
        } else if (sub === 'list' || sub === 'listar' || !sub) {
          const list = checkpoints.listCheckpoints({ root: option('root') ? path.resolve(root) : undefined });
          console.log(list.length ? list.map((cp) => `${cp.id} | ${cp.fileCount} arquivos | ${cp.createdAt} | ${cp.label || cp.reason}`).join('\n') : 'Nenhum checkpoint encontrado.');
        } else if (sub === 'restore' || sub === 'restaurar') {
          if (!args.includes('--yes')) throw new Error('A restauração altera arquivos do projeto. Revise o checkpoint e confirme com --yes.');
          const id = args.find((a) => !a.startsWith('--'));
          const result = checkpoints.restoreCheckpoint(id, { yes: true, root });
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log('Uso: checkpoints create [--root PASTA] [--label TEXTO] | list [--root PASTA] | restore ID --yes [--root PASTA]');
        }
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1; }
      return;
    }

    case 'artifacts': {
      const [sub, ...args] = rest;
      try {
        if (sub === 'list' || sub === 'listar' || !sub) {
          const list = artifacts.listArtifacts({ limit: Number(args[0] || 30) });
          console.log(list.length ? list.map((a) => paraTerminal(`${a.id} | ${a.status} | ${a.type} | ${a.title} | ${a.createdAt}`)).join('\n') : 'Nenhum artefato salvo.');
        } else if (sub === 'show' || sub === 'ver') {
          const item = artifacts.readArtifact(args[0]);
          if (!item) throw new Error('Artefato não encontrado.');
          // v0.44.0: guarda respostas do modelo (rotinas de agente): passa pelo filtro do terminal
          console.log(paraTerminal(`# ${item.title}\nID: ${item.id}\nTipo: ${item.type} | Estado: ${item.status}\nCriado: ${item.createdAt}\nSHA-256: ${item.sha256}\n\n${item.content}`));
        } else {
          console.log('Uso: artifacts list [limite] | artifacts show ID');
        }
      } catch (err) { console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1; }
      return;
    }

    case 'context': {
      const [sub] = rest;
      if (sub !== 'show' && sub !== 'mostrar' && sub !== undefined) {
        console.log('Uso: context show'); return;
      }
      const cfg = loadConfig();
      const result = knowledgeModule.loadKnowledge({ cwd: process.cwd(), maxChars: Number(cfg.knowledgeMaxChars) || 10000 });
      console.log(JSON.stringify({ cwd: process.cwd(), files: result.files, chars: result.text.length, truncated: result.truncated, text: result.text }, null, 2));
      return;
    }

    case 'security': {
      const [sub, folder] = rest;
      if (sub === 'events' || sub === 'eventos') {
        try {
          const R = require('../src/registroSeguranca');
          const resumo = R.criarRegistro().resumo();
          console.log('Registro local de segurança (eventos recentes):');
          if (resumo.alerta) {
            if (resumo.falhasSeguidas >= R.LIMITE_ALERTA) console.log(`ATENÇÃO: ${resumo.falhasSeguidas} tentativas de login falhas seguidas.`);
            if (resumo.bloqueioRegistrado) console.log('ATENÇÃO: houve bloqueio por excesso de tentativas.');
          }
          if (!resumo.eventos.length) console.log('Nenhum evento registrado.');
          for (const evento of resumo.eventos) {
            console.log(`${evento.dataHora} | ${R.ROTULOS[evento.tipo]} | contagem: ${evento.contagem}`);
          }
        } catch {
          console.error(chalk.red('Não foi possível ler o registro local de segurança.')); process.exitCode = 1;
        }
        return;
      }
      if (['clear-events', 'apagar-eventos', 'limpar-eventos'].includes(sub)) {
        try {
          require('../src/registroSeguranca').criarRegistro().apagar();
          console.log('Registro local de segurança apagado.');
        } catch {
          console.error(chalk.red('Não foi possível apagar o registro local de segurança.')); process.exitCode = 1;
        }
        return;
      }
      if (!['scan', 'verificar', 'audit', 'auditar'].includes(sub)) {
        console.log('Uso: gemini-code security scan|audit [pasta] | events | clear-events');
        return;
      }
      try {
        const report = sub === 'audit' || sub === 'auditar'
          ? require('../src/securityAudit').auditProject(folder || process.cwd())
          : require('../src/securityScan').scanSecrets(folder || process.cwd());
        console.log(JSON.stringify(report, null, 2));
        if (report.complete === false) process.exitCode = 3;
        else if (report.findings.length) process.exitCode = 2;
      } catch (err) {
        console.error(chalk.red(`Erro: ${err.message}`)); process.exitCode = 1;
      }
      return;
    }

    case 'solo': {
      const [sub] = rest;
      const soloMod = require('../src/solo');
      const cfgS = loadConfig();
      if (sub === 'on') {
        const antes = cfgS.provider !== 'code-ia' ? cfgS.provider : (cfgS.providerAntesDoSolo || 'hybrid');
        saveConfig({ modoSolo: true, provider: 'code-ia', providerAntesDoSolo: antes });
        try { require('../src/localServer').parar(); } catch { /* nada rodando */ }
        const info = require('../src/code-ia/install').ensureInstalled({ log: (m) => console.log(chalk.dim(m)) });
        console.log(`Modo solo LIGADO: só o code-ia responde (${info.stats ? info.stats.blocos : '?'} blocos de conhecimento).\nBloqueado: Gemini, llama.cpp, Ollama, design/media/live/models e qualquer API de IA online. Servidor llama.cpp parado, se estava no ar.\nPara voltar: gemini-code solo off`);
        return;
      }
      if (sub === 'off') {
        saveConfig({ modoSolo: false, provider: cfgS.providerAntesDoSolo || 'hybrid' });
        console.log(`Modo solo desligado. Provedor: ${cfgS.providerAntesDoSolo || 'hybrid'}.`);
        return;
      }
      if (sub === undefined || sub === 'status') {
        const lig = soloMod.ativo(cfgS);
        console.log(lig
          ? 'Modo solo: LIGADO — só o code-ia roda; nenhuma outra IA é chamada (roteador travado, comandos de IA recusados, rede de IA bloqueada).'
          : 'Modo solo: desligado. Ligue com: gemini-code solo on (o code-ia passa a rodar sozinho, sem Gemini/llama.cpp/Ollama).');
        return;
      }
      return console.log('Uso: gemini-code solo on | off | status');
    }

    case 'doctor': {
      const which = (name) => require('../src/programas').acharPrograma(name);
      const cfg = loadConfig();
      const bins = ['git', 'claude', 'codex', 'agy', 'hermes', 'kimi', 'kimi-code', 'higgsfield', 'ollama', 'docker'].map((name) => { const binPath = which(name); return { name, available: !!binPath, path: binPath }; });
      const report = { node: process.version, platform: process.platform, cwd: process.cwd(), provider: cfg.provider, model: cfg.model, ollamaModel: cfg.ollamaModel, codeIa: (() => { try { const i = require('../src/code-ia/install'); return { instalado: fs.existsSync(i.modelPath()), arquivo: i.modelPath() }; } catch { return { instalado: false }; } })(), modoSolo: require('../src/solo').ativo(cfg), geminiKeyConfigured: Boolean(cfg.apiKey), llamaCpp: (() => { const srv = require('../src/localServer'); const c = srv.caminhos(); const l = require('../src/providers/llamacpp'); let livreMB = null; try { const st = fs.statfsSync(require('../src/config').pastaDoUsuario()); livreMB = Math.round((st.bavail * st.bsize) / 1048576); } catch { /* sem statfs */ } return { servidorBinario: fs.existsSync(c.servidor), modeloGGUF: fs.existsSync(c.modelo), ctx: l.ctxTamanho(cfg), autoStart: cfg.llamaCppAutoStart === true, pid: srv.lerPid(), espacoLivreMB: livreMB }; })(), integrations: bins,
        // v0.43.3: ferramentas que dependem de algo fora do projeto: o adb (TV/celular) e o pacote ws (cowork).
        // v0.44.0: navegador do agente (ferramenta browser)
        navegador: (() => { const p = require('../src/navegador').acharNavegador({ caminho: cfg.navegadorPath || '' }); return { encontrado: Boolean(p), caminho: p || cfg.navegadorPath || null, abreLocalhost: cfg.navegadorPermitirLocal === true }; })(),
        adb: (() => { const p = cfg.adbPath || 'adb'; const achado = p.includes('/') || p.includes('\\') ? (fs.existsSync(p) ? p : null) : which(p); return { encontrado: Boolean(achado), caminho: achado || p, aparelhoPadrao: cfg.adbSerial || null, confirmar: cfg.adbConfirm !== false }; })(),
        // v0.85.0: também a versão do ws (abaixo da 8.23.0 o cowork não abre: GHSA-37g9-w4hg-h9qr)
        cowork: require('../src/cowork/transporte').estadoDoWs(),
        // v0.54.0: o ffmpeg, o ImageMagick e o app Termux:API abrem de verdade? (instalado e quebrado é comum depois de um "pkg install" pela metade)
        midia: await (async () => { const d = require('../src/diagnosticoMidia'); const e = await d.checarMidia(); return { ...e, avisos: d.avisosDeMidia(e) }; })(),
        // v0.93.0: o que já pareceu defeito e era do ambiente: o UDP (a ferramenta "jogo"), o espaço na pasta temporária e a versão do Git
        ambiente: await (async () => { const d = require('../src/diagnosticoAmbiente'); const e = await d.checarAmbiente(); return { ...e, avisos: d.avisosDoAmbiente(e) }; })(),
        // v0.45.0: sandbox do run_shell (src/sandbox.js)
        sandbox: await (async () => { const sb = require('../src/sandbox'); const i = await sb.verificar(); return { modo: sb.modoDe(cfg), funciona: i.ok, ...(i.ok ? { bwrap: i.arquivo } : { motivo: i.motivo }), rede: cfg.shellSandboxRede === true, confirmarForaDoProjeto: cfg.confirmarForaDoProjeto !== false }; })(),
        note: 'A presença de um executável só indica disponibilidade local; não comprova login, acesso à nuvem ou que a ferramenta funcione corretamente.' };
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    case 'diagnostico':
    case 'diagnóstico': {
      // v0.104.0: o autoteste de verdade (src/diagnostico.js): velocidade, imagem, câmeras e modo zap, com relatório
      if (bloquearSeConvidado('o diagnóstico (usa a chave do dono)')) return;
      const D = require('../src/diagnostico');
      const opcoes = { vezes: 1, imagem: true, cameras: true };
      let json = false;
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '--vezes' && i + 1 < rest.length) opcoes.vezes = Number(rest[++i]);
        else if (a === '--sem-imagem') opcoes.imagem = false;
        else if (a === '--sem-cameras') opcoes.cameras = false;
        else if (a === '--json') json = true;
        else {
          console.log('Uso: gemini-code diagnostico [--vezes N] [--sem-imagem] [--sem-cameras] [--json]');
          console.log('  Mede de verdade, com a sua chave: o tempo até a primeira resposta e o total (conversa simples, pergunta');
          console.log('  de fato e código), uma imagem para o Gemini, um quadro de cada câmera cadastrada e o estado do modo zap.');
          console.log(`  --vezes N  repete cada pergunta N vezes (até ${D.MAX_VEZES}) e mostra a mediana (gasta mais da cota)`);
          console.log('  O relatório fica em ~/.gemini-code/diagnosticos, sem a chave, sem senha e sem o texto das respostas.');
          process.exitCode = a === '--ajuda' || a === '-h' || a === '--help' ? 0 : 1;
          return;
        }
      }
      if (!json) console.log(chalk.bold('Diagnóstico do Gemini Code: faz perguntas de verdade ao Gemini (gasta um pouco da cota)…\n'));
      const res = await D.diagnosticar(opcoes, { aoTestar: (r) => { if (!json) console.log(D.formatar(r)); } });
      const cfgAtual = loadConfig();
      const arquivos = D.salvar(res, { pasta: D.padroes().pasta(), chave: cfgAtual.apiKey || '' });
      if (json) { console.log(JSON.stringify({ ...res, arquivos }, null, 2)); return; }
      console.log(`\n${D.relatorioEmTexto(res).trim().split('\n').pop()}`);
      console.log(chalk.dim(`Relatório: ${arquivos.txt}`));
      if (res.itens.some((r) => r.estado === 'falhou')) process.exitCode = 1;
      return;
    }

    case 'testar':
    case 'teste': {
      // v0.73.0: o teste de verdade (src/testeReal.js): cada linha sai assim que fica pronta
      if (bloquearSeConvidado('o teste de verdade (usa a chave e lê a conta Google do dono)')) return;
      const T = require('../src/testeReal');
      const opcoes = { gerar: true, ultra: false, notificar: false, cidade: T.CIDADE_PADRAO };
      let json = false;
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '--ultra') opcoes.ultra = true;
        else if (a === '--notificar') opcoes.notificar = true;
        else if (a === '--sem-gerar') opcoes.gerar = false;
        else if (a === '--json') json = true;
        else if (a === '--cidade' && i + 1 < rest.length) opcoes.cidade = rest[++i];
        else {
          console.log('Uso: gemini-code testar [--ultra] [--notificar] [--sem-gerar] [--cidade NOME] [--json]');
          console.log('  --ultra      pede também uma resposta ao modelo do Ultra (para ver se a sua chave tem cota para ele)');
          console.log('  --notificar  manda uma notificação de teste');
          console.log('  --sem-gerar  não pede resposta nenhuma ao Gemini (só confere a chave e a lista de modelos)');
          console.log(`  --cidade     a cidade da previsão do tempo, qualquer uma: "Santa Cruz, RN" (padrão: ${T.CIDADE_PADRAO})`);
          process.exitCode = 2;
          return;
        }
      }
      const pinta = { ok: chalk.green, aviso: chalk.yellow, falhou: chalk.red, pulado: chalk.dim };
      const cor = (estado, t) => (pinta[estado] || ((x) => x))(t);
      if (!json) console.log(chalk.bold('Testando de verdade (internet, chave, Google, aparelho...). Pode levar até 1 minuto.\n'));
      const lista = await T.testarTudo(opcoes, { aoTestar: json ? () => {} : (r) => console.log(T.formatar(r, { cor })) });
      if (json) console.log(JSON.stringify(lista, null, 2));
      else console.log(`\n${T.resumo(lista)}`);
      if (lista.some((r) => r.estado === 'falhou')) process.exitCode = 1;
      // a senha da chave (se protegida) abriu a leitura do teclado: fechada, o processo termina
      require('../src/ui/prompt').closeShared();
      return;
    }

    case 'sandbox': {
      // v0.45.0: estado da sandbox do run_shell e um jeito de testar comandos lá dentro.
      const sb = require('../src/sandbox');
      const cfg = loadConfig();
      const [sub, ...resto] = rest;
      const info = await sb.verificar();
      if (sub === 'testar' || sub === 'test') {
        const cmd = resto.join(' ').trim();
        if (!cmd) return console.log('Uso: gemini-code sandbox testar "comando"');
        if (!info.ok) { process.exitCode = 1; return console.log(`A sandbox não funciona aqui: ${info.motivo}`); }
        const prep = sb.montar(cmd, { info, cfg });
        prep.avisos.forEach((a) => console.log(`[sandbox] ${a}`));
        const filho = require('child_process').spawn(prep.arquivo, prep.args, { env: prep.env, stdio: ['ignore', 'inherit', 'inherit', 'pipe'] });
        filho.stdio[3].on('error', () => { /* bwrap saiu antes de ler o filtro */ });
        filho.stdio[3].end(prep.bpf);
        process.exitCode = await new Promise((ok) => { filho.on('error', () => ok(127)); filho.on('close', (c) => ok(c ?? 1)); });
        return;
      }
      if (sub && sub !== 'status') return console.log('Uso: gemini-code sandbox [status]  |  gemini-code sandbox testar "comando"');
      const modo = sb.modoDe(cfg);
      const r = sb.resumo({ cfg });
      const home = require('../src/config').pastaDoUsuario();
      const curto = (p) => (p === home || p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p);
      const explica = { auto: 'comandos que rodam sem você aprovar na hora (confirmShell desligado, regra "permitir", rotinas)', sempre: 'todos os comandos do run_shell', off: 'nenhum comando (desligada)' };
      console.log([
        `Modo: ${modo} — vai para a sandbox: ${explica[modo]}   (config set-sandbox auto|sempre|off)`,
        info.ok ? `Nesta máquina: funciona (bwrap: ${info.arquivo})` : `Nesta máquina: NÃO funciona — ${info.motivo}${modo === 'sempre' ? '\n  Com o modo "sempre", o run_shell recusa os comandos até isso ser resolvido.' : '\n  Os comandos rodam sem sandbox (com a confirmação de sempre).'}`,
        `Rede: ${r.rede ? 'ligada' : 'desligada'}   (config set-sandbox-rede on|off)`,
        `Grava em: ${r.gravaveis.length ? r.gravaveis.map(curto).join(', ') : '(nenhuma pasta)'} e num /tmp descartável; .git/hooks e .git/config só leitura`,
        ...r.avisos.map((a) => `  aviso: ${a}`),
        `Invisível lá dentro: ${r.escondidos.map((e) => curto(e.caminho)).join(', ') || '(nada encontrado)'}, sockets do sistema e variáveis com cara de segredo`,
        `write_file/edit_file fora do projeto: ${cfg.confirmarForaDoProjeto === false ? 'grava sem perguntar' : 'pergunta antes'}   (config set-confirmar-fora on|off)`,
      ].join('\n'));
      return;
    }

    case 'routines': {
      const [sub, ...args] = rest;
      const parseFlags = (items) => {
        const flags = {};
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.startsWith('--')) {
            const key = item.slice(2);
            if (['yes', 'notificar'].includes(key)) flags[key] = true;
            // --tv pode aparecer várias vezes: um passo por vez, na ordem
            else if ((key === 'tv' || key === 'adb') && i + 1 < items.length) (flags.tv = flags.tv || []).push(items[++i]);
            else if (i + 1 < items.length && !items[i + 1].startsWith('--')) flags[key] = items[++i];
            else throw new Error(`Informe um valor para --${key}.`);
          } else if (!flags._) flags._ = [item];
          else flags._.push(item);
        }
        return flags;
      };
      const fmt = (r) => `${r.id} | ${r.status} | ${r.name} | ${r.action.type} | ${r.trigger.type}${r.nextRunAt ? ` | próxima: ${r.nextRunAt}` : ''}`;
      try {
        if (sub === 'list' || sub === 'listar') {
          const lista = routines.list();
          console.log(lista.length ? lista.map(fmt).join('\n') : 'Nenhuma rotina cadastrada.');
          return;
        }
        if (sub === 'create' || sub === 'criar') {
          const flags = parseFlags(args);
          const name = flags.name;
          const url = flags.url;
          const pedido = flags.prompt;
          const tv = flags.tv;
          const lembrete = flags.lembrete;
          const timezone = flags.timezone || routines.DEFAULT_TIMEZONE;
          const triggers = ['every', 'at', 'cron'].filter((k) => flags[k] !== undefined);
          if (!name || [url, pedido, tv, lembrete].filter(Boolean).length !== 1 || triggers.length !== 1) {
            console.log("Uso: gemini-code routines create --name \"Meu site\" --url https://exemplo.com (--every 5m | --at 2026-10-11T08:00:00-03:00 | --cron '*/5 * * * *') [--timezone America/Recife]");
            console.log("  ou: gemini-code routines create --name \"Resumo\" --prompt \"resuma os TODO do projeto\" [--ferramentas read_file,list_dir] [--passos 20] [--notificar] --cron '0 8 * * 1-5'");
            console.log('      (agente: sem ninguém olhando, o que pediria confirmação é recusado; padrão só leitura: ' + routines.FERRAMENTAS_ROTINA_PADRAO.join(', ') + ')');
            console.log("  ou: gemini-code routines create --name \"Dormir\" --tv \"tecla dormir\" --cron '0 23 * * *' [--alvo 192.168.0.50]");
            console.log('      (TV/celular, sem IA; um --tv por passo: ' + routines.ACOES_ROTINA_ADB.join(', ') + ', ex.: --tv "abrir_app com.netflix.ninja" --tv "esperar 5")');
            console.log("  ou: gemini-code routines create --name \"Conta de luz\" --lembrete \"Pagar a conta de luz\" [--titulo \"Contas\"] --cron '0 9 10 * *'");
            console.log('      (só uma notificação no horário, sem IA)');
            return;
          }
          let trigger;
          if (flags.every !== undefined) trigger = { type: 'interval', intervalMs: routines.parseDuration(flags.every), timezone };
          // v0.47.0: --at passa pelo leitor rígido (src/datas.js). Antes ia para o new Date(): "04/11/2026 09:00" virava
          // 11 de ABRIL (formato americano) e a rotina rodava no dia errado sem aviso.
          if (flags.at !== undefined) trigger = { type: 'once', runAt: require('../src/datas').lerDataHora(String(flags.at), { futuro: 'obrigatorio' }).toISOString(), timezone };
          if (flags.cron !== undefined) trigger = { type: 'cron', expression: flags.cron, timezone };
          const ferramentas = flags.ferramentas === undefined ? undefined
            : ['nenhuma', 'none', ''].includes(String(flags.ferramentas).trim()) ? [] : String(flags.ferramentas).split(',').map((t) => t.trim()).filter(Boolean);
          // "--tv 'tecla dormir'" -> { acao: 'tecla', tecla: 'dormir' } (mesma leitura do comando gemini-code adb)
          const passoDaTv = (texto) => {
            const palavras = String(texto).trim().split(/\s+/).filter(Boolean);
            if (/^esperar$/i.test(palavras[0] || '')) return { acao: 'esperar', segundos: Number(palavras[1]) };
            const args = require('../src/tools/adbTools').argsDoComando(palavras);
            if (!args) throw new Error(`comando de aparelho desconhecido: "${texto}". Use: ${routines.ACOES_ROTINA_ADB.join(', ')}.`);
            return args;
          };
          const routine = routines.create({
            name, description: flags.description || '', category: flags.category,
            priority: flags.priority || 'normal', trigger,
            action: lembrete ? { type: 'lembrete', texto: lembrete, titulo: flags.titulo }
              : tv ? { type: 'adb', alvo: flags.alvo, passos: tv.map(passoDaTv), notificar: flags.notificar === true } : pedido
              ? { type: 'agente', prompt: pedido, ferramentas, maxPassos: flags.passos === undefined ? undefined : Number(flags.passos), notificar: flags.notificar === true }
              : { type: 'http-check', url, timeoutMs: flags.timeout ? routines.parseDuration(flags.timeout) : 10000,
                expectedStatus: flags['expected-status'] ? Number(flags['expected-status']) : undefined },
            missedPolicy: flags['missed-policy'] || 'skip',
          });
          if (routine.action.type === 'agente') console.log(`Ferramentas do agente nesta rotina: ${routine.action.ferramentas.length ? routine.action.ferramentas.join(', ') : '(nenhuma)'}; sem ninguém olhando, o que pediria confirmação é recusado.`);
          if (routine.action.type === 'adb') console.log(`Passos no aparelho${routine.action.alvo ? ` ${routine.action.alvo}` : ''} (rodam sem perguntar — você os aprovou agora): ${routine.action.passos.map((p) => Object.values(p).join(' ')).join(' → ')}`);
          console.log(`Rotina criada como rascunho (não executa automaticamente até ser ativada):\n${fmt(routine)}\nAtive com: gemini-code routines activate ${routine.id}`);
          return;
        }
        if (sub === 'show' || sub === 'ver') {
          const routine = routines.get(args[0]);
          console.log(routine ? JSON.stringify(routine, null, 2) : 'Rotina não encontrada.');
          if (!routine) process.exitCode = 1;
          return;
        }
        if (['activate', 'ativar', 'pause', 'pausar', 'resume', 'retomar'].includes(sub)) {
          const id = args[0];
          if (!id) throw new Error(`Informe o ID da rotina. Uso: gemini-code routines ${sub} ID`);
          let updated;
          if (sub === 'activate' || sub === 'ativar') updated = routines.activate(id);
          else if (sub === 'pause' || sub === 'pausar') updated = routines.pause(id);
          else updated = routines.resume(id);
          console.log(updated ? fmt(updated) : 'Rotina não encontrada.');
          if (!updated) process.exitCode = 1;
          return;
        }
        if (sub === 'run' || sub === 'executar') {
          if (!args[0]) throw new Error('Informe o ID da rotina.');
          const runner = createRoutineRunner({ store: routines });
          const result = await runner.execute(args[0], { source: 'cli' });
          console.log(JSON.stringify(result, null, 2));
          if (result.status === 'falhou') process.exitCode = 1;
          return;
        }
        if (sub === 'logs' || sub === 'historico') {
          const flags = parseFlags(args);
          const id = flags._ && flags._[0];
          const execs = routines.executions({ routineId: id, limit: flags.limit || 30 });
          // a resposta de uma rotina de agente é texto do modelo: passa pelo filtro do terminal
          const resumo = (e) => e.error || (e.result && (e.result.resposta ? `${e.result.resposta.split('\n')[0].slice(0, 160)}${e.result.artefato ? ` (completo: gemini-code artifacts show ${e.result.artefato})` : ''}`
            : Array.isArray(e.result.passos) && e.result.passos.length ? `${e.result.message} ${e.result.passos.join(' | ').slice(0, 200)}` : e.result.message)) || '';
          console.log(execs.length ? execs.map((e) => paraTerminal(`${e.id} | ${e.status} | ${e.startedAt} | ${e.routineName} | ${resumo(e)}`)).join('\n') : 'Nenhuma execução registrada.');
          return;
        }
        if (sub === 'remove' || sub === 'remover') {
          const flags = parseFlags(args);
          const id = flags._ && flags._[0];
          if (!id || !flags.yes) throw new Error('Para remover, informe ID e confirme com --yes. Somente rascunhos/rotinas pausadas, falhas ou concluídas podem ser removidos.');
          console.log(routines.remove(id) ? 'Rotina removida.' : 'Rotina não encontrada.');
          return;
        }
        // v0.107.0: aberto pelo sistema, sem terminal (src/pc/aoLigar.js): os programas do terminal, e a pasta da pessoa
        if (args.includes('--ao-ligar')) {
          Object.assign(process.env, require('../src/pc/app').ambiente());
          process.chdir(require('../src/config').pastaDoUsuario());
        }
        const NAO_LIGOU = 'o serviço de rotinas não ligou. Assim o motivo aparece: gemini-code routines service';
        if (['ligar', 'iniciar', 'reiniciar'].includes(sub)) {
          const sr = require('../src/servicoRotinas');
          if (sub === 'reiniciar' && sr.parar().parado && !(await sr.esperar(false))) throw new Error('o serviço de rotinas não parou. Espere um pouco e tente de novo.');
          const r = sr.ligarEmSegundoPlano();
          if (!(await sr.esperar(true))) throw new Error(NAO_LIGOU);
          console.log(r.ja ? 'O serviço de rotinas já está ligado.' : 'Serviço de rotinas ligado, em segundo plano: os lembretes e as automações rodam no horário.');
          const j = sr.ligaJunto();
          if (j && !j.junto) console.log(chalk.dim(`Para ele ligar sozinho junto com o ${j.onde}: gemini-code routines boot`));
          return;
        }
        if (sub === 'service' || sub === 'servico' || sub === 'serviço' || sub === 'worker') {
          const semAcordar = args.includes('--sem-acordar');
          const flags = parseFlags(args.filter((a) => a !== '--sem-acordar' && a !== '--ao-ligar'));
          const port = flags.port !== undefined ? Number(flags.port) : Number(process.env.ROUTINE_API_PORT || 8787);
          if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Porta inválida.');
          // v0.64.0: um serviço só (dois rodavam cada rotina duas vezes)
          const servico = require('../src/servicoRotinas');
          let liberarTrava;
          try { liberarTrava = servico.travar({ porta: port }); } catch (e) {
            if (e.code !== 'JA_RODANDO') throw e;
            console.log(chalk.yellow(`[rotinas] ${paraTerminal(e.message)}: não ligo outro (cada rotina rodaria duas vezes).`));
            console.log(chalk.dim('[rotinas] Para parar o que está rodando: gemini-code routines parar'));
            return;
          }
          let api = null;
          let scheduler = null;
          let acordado = null;
          let parando = false;
          const stop = async (codigo = 0) => {
            if (parando) return;
            parando = true;
            if (scheduler) scheduler.stop();
            if (acordado) await acordado.soltar();
            liberarTrava();
            setTimeout(() => process.exit(codigo), 5000).unref();
            if (api && api.server.listening) api.server.close(() => process.exit(codigo)); else process.exit(codigo);
          };
          // A troca dos handlers é síncrona: nenhum sinal pode cair entre soltar o handler global e instalar o do serviço.
          process.on('exit', () => { liberarTrava(); if (acordado) acordado.soltarSync(); });
          process.once('SIGINT', () => { void stop(0); });
          process.once('SIGTERM', () => { void stop(0); });
          process.removeListener('SIGINT', encerrarComLimpeza);
          process.removeListener('SIGTERM', encerrarComLimpeza);

          const runner = createRoutineRunner({ store: routines });
          api = require('../src/routineApi').startRoutineApi({
            store: routines, runner,
            host: flags.host || process.env.ROUTINE_API_HOST || '127.0.0.1', port,
          });
          // a API é um extra: com a porta ocupada, o agendador continua (as rotinas não dependem dela)
          api.server.on('error', (e) => console.log(chalk.yellow(`[rotinas] A API não abriu (${paraTerminal(e.code || e.message)}); o agendador continua. Outra porta: --port N`)));
          // v0.64.0: no Termux, o celular não congela o serviço com a tela apagada
          acordado = semAcordar ? { acordado: false, soltar: async () => {}, soltarSync: () => {} } : await servico.acordar();
          if (parando) { if (acordado) await acordado.soltar(); return; }
          scheduler = runner.start({
            pollIntervalMs: Number(flags['poll-ms'] || 15000),
            // outro serviço assumiu a trava (achou que a deste era velha): este para, para nenhuma rotina rodar duas vezes
            onTick: () => { if (!servico.aindaDono()) { console.log(chalk.yellow('[rotinas] Outro serviço assumiu: este para.')); void stop(0); } },
          });
          console.log(`[rotinas] Serviço iniciado. Estado salvo em ${routines.ROUTINES_PATH}; execuções em ${routines.EXECUTIONS_PATH}.`);
          if (acordado.acordado) console.log('[rotinas] O Termux fica acordado enquanto o serviço roda (termux-wake-lock); ao parar, ele solta.');
          console.log('[rotinas] O serviço continua enquanto este processo/host estiver ativo; não é hospedagem cloud por si só.');
          console.log(chalk.dim('[rotinas] Parar: Ctrl+C (ou gemini-code routines parar). Em segundo plano: gemini-code routines ligar. Junto com o aparelho: gemini-code routines boot'));
          return;
        }
        if (sub === 'parar' || sub === 'stop') {
          const r = require('../src/servicoRotinas').parar();
          console.log(r.parado ? `Pedi para o serviço de rotinas parar (pid ${r.pid}).` : 'O serviço de rotinas não está rodando.');
          return;
        }
        if (sub === 'boot') {
          // v0.64.0: junto com o celular (o app Termux:Boot roda os scripts de ~/.termux/boot); v0.107.0: e com o computador
          const sr = require('../src/servicoRotinas');
          const onde = (sr.ligaJunto() || {}).onde;
          if (!onde) throw new Error('isso é para o celular (no Termux), o Windows, o Mac e o Linux.');
          if (['remover', 'tirar'].includes(args[0])) {
            const { arquivo } = await sr.ligarJunto(false);
            console.log(arquivo.length ? `Tirei ${arquivo.join(' e ')}: o serviço de rotinas não liga mais sozinho.` : `O serviço de rotinas já não liga junto com o ${onde}.`);
            if (sr.estado().rodando) console.log('Ele segue ligado agora. Para parar: gemini-code routines parar');
            return;
          }
          if (onde === 'celular') {
            console.log('Vou criar ~/.termux/boot/gemini-code-rotinas: quando o celular ligar, o app Termux:Boot roda o serviço de rotinas');
            console.log('(as automações, os lembretes e as rotinas) em segundo plano, com o Termux acordado. Precisa do app Termux:Boot');
            console.log('(da mesma loja do Termux), aberto uma vez depois de instalado.');
          } else {
            console.log('Vou fazer o serviço de rotinas (as automações, os lembretes e as rotinas) ligar em segundo plano sempre que você entrar');
            console.log(`na sua conta do computador: ${{ win32: 'um atalho na pasta Inicializar do Windows', darwin: 'um item de início da sua conta (o Mac avisa que o Node, "node", passou a rodar em segundo plano)' }[process.platform] || 'um arquivo de início da sua sessão'}. Não precisa de senha.`);
          }
          const resposta = args.includes('--sim') ? 's' : await ask('Criar? (s/N) ');
          require('../src/ui/prompt').closeShared();
          if (!/^\s*s(im)?\s*$/i.test(String(resposta || ''))) { console.log('Nada mudou.'); return; }
          const r = await sr.ligarJunto(true);
          if (!(await sr.esperar(true))) throw new Error(`ele vai ligar junto com o ${onde} (${r.arquivo}), mas agora ${NAO_LIGOU}`);
          console.log(`Pronto (${r.arquivo}): ele liga junto com o ${onde}, e já está ligado agora.`);
          if (r.aviso) console.log(chalk.yellow(`Atenção: ${paraTerminal(r.aviso)}`));
          console.log('Para tirar: gemini-code routines boot remover');
          return;
        }
        if (sub === 'status') {
          const all = routines.list();
          const counts = Object.fromEntries(Object.values(routines.STATUSES).map((status) => [status, all.filter((r) => r.status === status).length]));
          const sr = require('../src/servicoRotinas');
          const servico = sr.estado();
          console.log(JSON.stringify({
            runtime: 'local-process',
            scheduler: servico.rodando ? `running (pid ${servico.pid}, since ${servico.desde})` : 'not running (start: gemini-code routines ligar)',
            boot: Boolean((sr.ligaJunto() || {}).junto),
            storage: routines.ROUTINES_PATH, count: all.length, counts,
          }, null, 2));
          return;
        }
        console.log('Uso: gemini-code routines list | create --name N (--url URL | --prompt TAREFA | --tv "COMANDO") (--every 5m | --at ISO | --cron CRON) | activate ID | pause ID | resume ID | run ID | logs [ID] | remove ID --yes | service [--sem-acordar] | ligar | parar | reiniciar | boot [remover] | status');
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        process.exitCode = 1;
      }
      return;
    }

    case 'agenda': {
      const [sub, ...args] = rest;
      try {
        if (sub === 'add') {
          const dataIdx = args.indexOf('--data');
          const diaIdx = args.indexOf('--dia');
          const mesIdx = args.indexOf('--mes');
          const anoIdx = args.indexOf('--ano');
          const flagIdxs = [dataIdx, diaIdx, mesIdx, anoIdx].filter((i) => i >= 0);
          const primeiraFlag = flagIdxs.length ? Math.min(...flagIdxs) : args.length;
          const texto = args.slice(0, primeiraFlag).join(' ');
          const evento = agenda.adicionarEvento(texto, {
            data: dataIdx >= 0 ? args[dataIdx + 1] : undefined,
            dia: diaIdx >= 0 ? args[diaIdx + 1] : undefined,
            mes: mesIdx >= 0 ? args[mesIdx + 1] : undefined,
            ano: anoIdx >= 0 ? args[anoIdx + 1] : undefined,
          });
          console.log(`Marcado para ${evento.data}: "${evento.texto}" (id: ${evento.id})`);
        } else if (sub === 'dia') {
          const { data, eventos } = agenda.eventosDoDia({ dia: args[0] });
          console.log(eventos.length ? `Em ${data}:\n${eventos.map(formatarEvento).join('\n')}` : `Nada marcado em ${data}.`);
        } else if (sub === 'listar') {
          const eventos = agenda.listarEventos();
          console.log(eventos.length ? eventos.map(formatarEvento).join('\n') : 'Agenda vazia.');
        } else if (sub === 'remover') {
          console.log(agenda.removerEvento(args[0]) ? 'Removido.' : 'Id não encontrado.');
        } else {
          console.log('Uso: gemini-code agenda add "texto" --dia N | agenda dia N | agenda listar | agenda remover ID');
        }
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        process.exitCode = 1;
      }
      return;
    }

    case 'sub': {
      const args = rest.slice();
      let tipo = 'explorador';
      const i = args.indexOf('--tipo');
      if (i !== -1) { tipo = args[i + 1] || ''; args.splice(i, 2); }
      const tarefa = args.join(' ').trim();
      if (!tarefa) return console.log('Uso: gemini-code sub "tarefa" [--tipo explorador|revisor|executor]');
      const subagent = require('../src/subagent');
      if (!subagent.TIPOS[tipo]) return console.log(`Tipo desconhecido: "${tipo}". Use: ${Object.keys(subagent.TIPOS).join(', ')}.`);
      const out = await subagent.execute('delegate_task', { task: tarefa, type: tipo }, { allowedPai: security.restringirParaSessao(undefined) });
      console.log('\n' + paraTerminal(out));
      toolsIndex.stopMcp();
      return;
    }

    case 'backups': {
      const [a, b, c] = rest;
      const restaurar = a === 'restore';
      const arquivo = restaurar ? b : a;
      if (!arquivo) return console.log('Uso: gemini-code backups arquivo | backups restore arquivo [N]');
      try {
        if (restaurar) {
          const r = backup.restaurarBackup(arquivo, c || 1);
          console.log(`Restaurado: ${arquivo} ← ${r.restaurado}`);
          if (r.backupDoAtual) console.log(chalk.dim(`(o conteúdo anterior foi guardado em ${r.backupDoAtual})`));
          return;
        }
        const lista = backup.listarBackups(arquivo);
        if (!lista.length) return console.log(`Nenhum backup de ${arquivo}.`);
        lista.forEach((x, i) => console.log(`${i + 1}. ${x.nome.replace('.bak', '')}  (${x.bytes} bytes)`));
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        process.exitCode = 1;
      }
      return;
    }

    case 'projetos': {
      const [sub, ...args] = rest;
      try {
        if (sub === 'add') {
          const [nome, pasta] = args;
          const projeto = projetos.adicionarProjeto(nome, { pasta: pasta || '' });
          console.log(`Projeto registrado: ${projeto.nome}${projeto.pasta ? ` (${projeto.pasta})` : ''}`);
        } else if (sub === 'listar') {
          const lista = projetos.listarProjetos();
          console.log(lista.length
            ? lista.map((p) => `  ${p.nome}${p.pasta ? ` (${p.pasta})` : ''}${p.nota ? ` — ${p.nota}` : ''}`).join('\n')
            : 'Nenhum projeto registrado.');
        } else if (sub === 'remover') {
          console.log(projetos.removerProjeto(args[0]) ? 'Removido.' : 'Não encontrado.');
        } else {
          console.log('Uso: gemini-code projetos add "nome" [pasta] | projetos listar | projetos remover "nome"');
        }
      } catch (err) {
        console.error(chalk.red('Erro: ' + err.message));
        process.exitCode = 1;
      }
      return;
    }

    default: {
      // v0.90.0: um comando que não existe sai com erro (scripts percebem) e sugere o mais parecido
      process.exitCode = 1;
      const parecido = comandoParecido(cmd);
      if (parecido) { console.log(`Comando desconhecido: ${cmd}. Você quis dizer: gemini-code ${parecido}?\nTodos os comandos: gemini-code help`); break; }
      console.log(`Comando desconhecido: ${cmd}`);
      printHelp();
    }
  }
}

/** O comando da ajuda geral (ou apelido) mais parecido com o que foi digitado, se for bem parecido (ou nenhum). */
function comandoParecido(digitado) {
  const d = String(digitado || '').toLowerCase().slice(0, 40);
  if (!d) return null;
  const nomes = new Set(Object.keys(APELIDOS));
  for (const m of textoDaAjuda().matchAll(/^ {2}gemini-code ([a-z][a-z0-9-]*)/gm)) nomes.add(m[1]);
  let melhor = null;
  let menor = Infinity;
  for (const n of nomes) {
    const dist = distancia(d, n);
    if (dist < menor) { menor = dist; melhor = n; }
  }
  // até 2 letras trocadas (1 numa palavra curta); o apelido leva ao nome da ajuda geral
  return melhor && menor <= (d.length <= 4 ? 1 : 2) ? nomeDaAjuda(melhor) : null;
}

main().catch((err) => {
  if (MODO_JSON) escreverJson({ ok: false, erro: err.message });
  else if (MODO_WIDGET) escreverStdout(require('../src/widget').montarSaida({ estado: 'erro', motivo: 'falhou', texto: err.message }));
  else console.error(chalk.red('Erro fatal: ' + err.message));
  process.exit(1);
});
