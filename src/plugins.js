// src/plugins.js (v0.65.0) — os "plugins" do gemini-code num lugar só, como os do ChatGPT:
//  - as ferramentas extras: as sob demanda (src/tools/index.js), ligadas no chat comum pelo `ferramentasExtras` do
//    config, ou desligadas. Cada plugin é um grupo com nome e descrição em português. As que tocam em dado sensível ou
//    em aparelho (câmera, saúde, redes, computador, telefone...) explicam o que muda e pedem um "sim" a mais para
//    ligar; cada USO continua perguntando como sempre (ligar aqui não tira nenhuma confirmação).
//  - os conectores (os servidores MCP do mcp.json) e as skills: só para ver. Do conector, só o nome e o tipo (o comando,
//    as variáveis e os cabeçalhos podem ter segredo: nunca saem daqui).
// Quem liga é a pessoa (a página do site, com a chave da execução, ou o terminal): o config.json é protegido do modelo.
'use strict';

const CATALOGO = Object.freeze([
  { id: 'saude', nome: 'Saúde', ferramentas: ['saude_registrar', 'saude_consultar'], sensivel: true,
    descricao: 'Registra pressão, glicose, peso, sono e remédios, e mostra os alertas e o relatório.',
    aviso: 'O chat comum passa a ler e registrar o seu diário de saúde. Ele é um assistente, não um médico: não diagnostica nem receita.' },
  { id: 'camera', nome: 'Câmera', ferramentas: ['camera', 'camera_ip'], sensivel: true,
    descricao: 'Tira fotos com a câmera nativa e gerencia câmeras IP RTSP/ONVIF (senha pelo cofre), com análise pela IA, movimento, alertas e eventos. Painel: gemini-code cameras.',
    aviso: 'A IA pode pedir para usar a câmera. Cada foto ou gravação pergunta antes, sempre; ligar, remover ou apagar o histórico de uma câmera IP também.' },
  { id: 'video', nome: 'Vídeo e foto', ferramentas: ['video'], sensivel: false,
    descricao: 'Edita vídeos e fotos (cortar, legenda, música, cor) e gera vídeo com IA (pergunta antes de gastar a cota).' },
  { id: 'compras', nome: 'Compras do mês', ferramentas: ['compras'], sensivel: false,
    descricao: 'Monta a lista do mês e o orçamento. Nunca faz pedido nem paga nada.' },
  { id: 'redes', nome: 'Redes sociais', ferramentas: ['redes'], sensivel: true,
    descricao: 'Publica pelas APIs oficiais, com as suas chaves, e prepara os textos.',
    aviso: 'Publicar é público: cada publicação pergunta antes, sempre.' },
  { id: 'computador', nome: 'Controlar o computador', ferramentas: ['computador'], sensivel: true,
    descricao: 'Usa o computador (Windows, Mac e Linux) como você: tela, mouse, teclado, janelas, som, brilho, voz, arquivos copiados, programas e mais. No celular (Termux), o que o Android deixa.',
    aviso: 'A IA pode pedir para ver a tela, ouvir o microfone e mexer no computador. Tudo o que muda alguma coisa ou mostra o que é seu pergunta antes; só ler o volume, a bateria, as janelas abertas e os programas não pergunta.' },
  { id: 'desafio', nome: 'Desafios', ferramentas: ['desafio'], sensivel: false,
    descricao: 'Desafios de 30 dias: marcar o dia, a sequência e o lembrete.' },
  { id: 'futebol', nome: 'Treinador de futebol', ferramentas: ['futebol'], sensivel: false,
    descricao: 'Treinos por idade, a prancheta tática e o controle de carga.' },
  { id: 'academia', nome: 'Academia', ferramentas: ['academia'], sensivel: false,
    descricao: 'Monta o treino de musculação do dia (séries, repetições, descanso, técnica) e mostra o progresso das cargas.' },
  { id: 'telefone', nome: 'Telefone e WhatsApp', ferramentas: ['telefone'], sensivel: true,
    descricao: 'Abre o WhatsApp, o discador, o SMS e o e-mail com tudo preenchido; quem envia é você.',
    aviso: 'A IA pode procurar nos seus contatos (pergunta antes de mostrar a lista) e preparar mensagens. Ligar ou mandar direto pergunta sempre.' },
  { id: 'jogo', nome: 'Video game', ferramentas: ['jogo'], sensivel: false,
    descricao: 'Controla o RetroArch, o controle no Android e liga aparelhos pela rede.' },
  { id: 'reversa', nome: 'Engenharia reversa', ferramentas: ['reversa'], sensivel: false,
    descricao: 'Olha por dentro de um APK, .exe, ELF, JAR ou ZIP, sem executar nada.' },
  { id: 'protecao', nome: 'Proteção do celular', ferramentas: ['protecao'], sensivel: true,
    descricao: 'Acha apps que escurecem a tela ou controlam o celular, o DNS que bloqueia golpes e o Wi-Fi.',
    aviso: 'A IA passa a ler os apps e as permissões do celular pelo adb. Mudar qualquer coisa no celular pergunta sempre.' },
  { id: 'design', nome: 'Criador de design', ferramentas: ['design'], sensivel: false,
    descricao: 'Cria e muda telas, posts e desenhos (como o Figma).' },
  { id: 'antivirus', nome: 'Antivírus', ferramentas: ['antivirus'], sensivel: false,
    descricao: 'Verifica arquivos e os downloads; isolar sempre pergunta.' },
  { id: 'xadrez', nome: 'Xadrez', ferramentas: ['xadrez'], sensivel: false,
    descricao: 'Joga, analisa e ensina, sempre pelo motor (nada de chute).' },
  { id: 'biblia', nome: 'Bíblia', ferramentas: ['biblia'], sensivel: false,
    descricao: 'Lê e busca na Bíblia instalada e dá o versículo do dia.' },
  { id: 'biblia_plano', nome: 'Plano de leitura da Bíblia', ferramentas: ['biblia_plano'], sensivel: true,
    descricao: 'O seu plano de leitura e os favoritos.',
    aviso: 'O chat comum passa a ver o seu plano de leitura e os favoritos (prática religiosa é dado pessoal).' },
  { id: 'automacao', nome: 'Automações', ferramentas: ['automacao'], sensivel: false,
    descricao: 'A IA ajuda a montar automações por nós; só propõe (quem salva e agenda é você).' },
  { id: 'google', nome: 'Google (Gmail, Agenda, Tarefas e Drive)', ferramentas: ['google'], sensivel: true,
    descricao: 'Lê os seus e-mails, a agenda, as tarefas e, se você conectar o Drive, os seus arquivos do Google (depois de conectar com "gemini-code google entrar") e prepara compromissos para você salvar no Google Agenda.',
    aviso: 'A IA pode ler os seus e-mails, a agenda, as tarefas e (com o Drive conectado) os seus arquivos: cada leitura pergunta antes, e o que ela ler vai para o modelo de IA. Ela não envia e-mail, não apaga e não muda nada no Google.' },
  { id: 'musica', nome: 'Estúdio de música', ferramentas: ['musica'], sensivel: false,
    descricao: 'Compõe músicas (bateria, baixo, acordes e melodia), faz efeitos sonoros sem IA (chuva, trovão, sino, alarme...), explica acordes e escalas, e mede um áudio (andamento, tom e melodia).' },
  // v0.87.0: o modo de estudo (o tutor cria cartões, quiz e o plano até a prova; guardar é na página)
  { id: 'estudo', nome: 'Modo de estudo', ferramentas: ['estudo'], sensivel: false,
    descricao: 'O tutor cria cartões de revisão, um quiz de múltipla escolha e o plano até a prova, com as datas certas. Só propõe: guardar e fazer é na página do modo de estudo.' },
  // v0.84.0: as ferramentas que vieram dos outros ramos
  { id: 'audio', nome: 'Voz sintética', ferramentas: ['audio'], sensivel: false,
    descricao: 'Fala um texto com uma voz sintética do aparelho (eSpeak) e grava um WAV; não imita a voz de ninguém.' },
  { id: 'security_scan', nome: 'Varredura de segredos', ferramentas: ['security_scan'], sensivel: false,
    descricao: 'Procura chaves e senhas esquecidas nos arquivos do projeto (mostra onde, nunca o valor).' },
  { id: 'model3d', nome: 'Modelos 3D', ferramentas: ['model3d'], sensivel: false,
    descricao: 'Cria objetos 3D (GLB, OBJ ou STL) com peças e materiais, e mostra uma prévia em quatro vistas; nunca sobrescreve um arquivo.' },
  { id: 'godot', nome: 'Godot', ferramentas: ['godot'], sensivel: false,
    descricao: 'Valida, importa e testa um projeto Godot sem abrir a janela (com o Godot instalado; rodar pergunta antes).' },
  { id: 'usb', nome: 'Pendrive (USB)', ferramentas: ['usb'], sensivel: true,
    descricao: 'Lista os pendrives ligados, copia arquivos entre o projeto e o pendrive e ejeta com segurança.',
    aviso: 'A IA passa a ver os pendrives ligados e os arquivos deles. Cada cópia e a ejeção perguntam antes; ela nunca formata nem apaga.' },
]);

// numa linha só: também sem os controles C0 (um nome de conector ou de skill vem de um arquivo)
// eslint-disable-next-line no-control-regex
const C0 = /[\u0000-\u001f\u007f]/g;
const limpar = (t, max = 200) => require('./ui/textoSeguro').semControlesInvisiveis(String(t ?? '')).replace(C0, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** As ferramentas extras, com o estado de cada uma (todas as do plugin ligadas, algumas, nenhuma). */
function lista({ loadConfig = () => require('./config').loadConfig() } = {}) {
  let extras = [];
  try { const cfg = loadConfig(); if (Array.isArray(cfg.ferramentasExtras)) extras = cfg.ferramentasExtras; } catch { /* sem config: tudo desligado */ }
  return CATALOGO.map((p) => {
    const ligadas = p.ferramentas.filter((f) => extras.includes(f));
    return { id: p.id, nome: p.nome, descricao: p.descricao, sensivel: p.sensivel, ...(p.aviso ? { aviso: p.aviso } : {}), ligado: ligadas.length === p.ferramentas.length, ...(ligadas.length && ligadas.length < p.ferramentas.length ? { parcial: true } : {}) };
  });
}

/**
 * Liga ou desliga um plugin no chat comum. Um sensível só liga com `confirmado` (a pessoa leu o aviso). Devolve o
 * plugin como ficou. Erros com `status` (400/404) e, no sensível sem confirmação, `precisaConfirmar`.
 */
function ligar(id, ligado, { confirmado = false, loadConfig = () => require('./config').loadConfig(), saveConfig = (p) => require('./config').saveConfig(p) } = {}) {
  const p = CATALOGO.find((x) => x.id === id);
  if (!p) throw Object.assign(new Error('esse plugin não existe'), { status: 404 });
  if (ligado && p.sensivel && !confirmado) throw Object.assign(new Error(p.aviso), { status: 400, precisaConfirmar: true });
  let extras = [];
  try { const cfg = loadConfig(); if (Array.isArray(cfg.ferramentasExtras)) extras = cfg.ferramentasExtras.filter((x) => typeof x === 'string'); } catch { /* sem config: começa vazio */ }
  const sem = extras.filter((x) => !p.ferramentas.includes(x));
  saveConfig({ ferramentasExtras: ligado ? [...sem, ...p.ferramentas] : sem });
  return lista({ loadConfig }).find((x) => x.id === id);
}

/** Os conectores (servidores MCP): só o nome, o tipo e se está ligado — nada do comando, das variáveis ou do endereço. */
function conectores({ loadMcpServers = () => require('./config').loadMcpServers() } = {}) {
  let servidores;
  try { servidores = loadMcpServers() || {}; } catch { servidores = {}; }
  return Object.entries(servidores).slice(0, 100).map(([nome, s]) => ({
    // v0.92.0: os mesmos campos que o cliente MCP lê (src/tools/mcpClient.js): "url" é remoto e "desativado"
    // (o que "mcp off" grava) é desligado; olhava "disabled", e um servidor desligado aparecia como ligado
    nome: limpar(nome, 80), tipo: s && typeof s === 'object' && s.url ? 'na rede' : 'no aparelho', ligado: !(s && s.desativado === true),
  }));
}

/** As skills (os textos de instrução que a IA lê quando precisa): o nome e a descrição. */
function skills({ listSkills = () => require('./skills/loader').listSkills() } = {}) {
  let todas;
  try { todas = listSkills() || []; } catch { todas = []; }
  return todas.slice(0, 200).map((s) => ({ nome: limpar(s.name, 80), descricao: limpar(s.description, 200) }));
}

module.exports = { CATALOGO, lista, ligar, conectores, skills };
