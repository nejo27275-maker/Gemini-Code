// src/siteComando.js (v0.59.0) — abrir o site do gemini-code: pelo terminal ("gemini-code site", "gemini-code design"),
// pelos atalhos do celular (Termux:Widget, o app de Android) e pelos ícones do computador (src/pc/app.js).
//
// O site aberto fica anotado em ~/.gemini-code/site-aberto.json (porta, chave e pid; em PROTECTED_PATHS e SECRET_PATHS:
// o modelo não lê nem grava). Assim um segundo comando — o atalho da tela inicial tocado de novo, "gemini-code
// design" em outra sessão do Termux — abre a página certa no site que já está rodando, em vez de "porta em uso". A
// chave continua sendo de cada execução: o arquivo some quando o site fecha.
'use strict';

const fs = require('fs');
const path = require('path');
const { trocarArquivo } = require('./trocarArquivo');

// cada página do site: o nome, e o convite dela na lista que o terminal mostra (sem um, ela não aparece lá)
const NOMES = Object.freeze({
  __proto__: null,
  '/': ['Modo voz', 'Direto na esfera'],
  '/chat': ['Conversa'],
  '/design': ['Design', 'Criador de design'],
  '/aovivo': ['Voz ao vivo', 'Voz ao vivo (uma ligação com a IA: ela ouve, responde falando e pode ver a câmera ou a tela)'],
  '/xadrez': ['Xadrez', 'Xadrez (jogar e aprender)'],
  '/biblia': ['Bíblia', 'Bíblia (ler, ouvir e planos de leitura)'],
  '/automacoes': ['Automações', 'Automações por nós (agora ou depois)'],
  '/treino': ['Modo treino', 'Modo treino (o treino no campo, com cronômetro e apito, e a carga do time)'],
  '/musica': ['Estúdio de música', 'Estúdio de música (compor, copiar um instrumento, ver uma música)'],
  '/estudo': ['Modo de estudo', 'Modo de estudo (cartões com revisão espaçada, quiz, foco e o tutor)'],
  '/bichinho': ['Bichinho', 'Bichinho (o companheiro animado com o nome que você der, que conversa e atende pelo nome)'],
  '/dia': ['Meu dia', 'Meu dia (a agenda, as tarefas e os e-mails do Google, sem IA)'],
  '/chaves': ['Chaves', 'Chaves (a do Gemini e o app do Google, que depois de salvas não aparecem mais, e o "Testar tudo")'],
  '/plugins': ['Plugins'], '/aprendizado': ['O que eu aprendi'], '/cameras': ['Câmeras'], '/funcoes': ['Funções'], '/vtuber': ['Modo VTuber'], '/minha-voz': ['Minha voz'],
});
const PAGINAS = Object.freeze(Object.keys(NOMES));
const TOKEN_OK = /^[A-Za-z0-9_-]{16,200}$/;

const registro = () => require('./config').SITE_ABERTO_PATH;

/**
 * Anota o site aberto (só este usuário lê: 0600). `semTerminal`: um ícone o ligou.
 * @returns {() => void} apaga a anotação (se ainda for desta execução)
 */
function anotarSite({ porta, token, semTerminal = false }) {
  const p = registro();
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ porta, token, pid: process.pid, desde: Date.now(), pasta: process.cwd(), semTerminal }), { mode: 0o600 });
    trocarArquivo(tmp, p);
  } catch { return () => {}; }
  const apagar = () => {
    try {
      const r = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (r && r.pid === process.pid) fs.rmSync(p, { force: true });
    } catch { /* já foi */ }
  };
  process.once('exit', apagar);
  return apagar;
}

const vivo = (pid) => {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

/** O site anotado, se ainda estiver rodando: { porta, token, pid, pasta (a em que ele trabalha), semTerminal } ou null. */
function siteAnotado() {
  let r;
  try {
    const st = fs.lstatSync(registro());
    if (!st.isFile() || st.size > 4096) return null;
    r = JSON.parse(fs.readFileSync(registro(), 'utf8'));
  } catch { return null; }
  if (!r || !Number.isInteger(r.porta) || r.porta < 1 || r.porta > 65535 || typeof r.token !== 'string' || !TOKEN_OK.test(r.token) || !Number.isInteger(r.pid)) return null;
  return vivo(r.pid) ? { porta: r.porta, token: r.token, pid: r.pid, pasta: typeof r.pasta === 'string' ? r.pasta : '', semTerminal: r.semTerminal === true } : null;
}

/** Um pedido ao site que está rodando, com a chave dele. Devolve { ok, status, corpo } (status 0: não respondeu). */
async function pedirAoSite({ porta, token }, caminho, corpo = {}, { prazoMs = 5000 } = {}) {
  try {
    const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(corpo), redirect: 'error', signal: AbortSignal.timeout(prazoMs),
    });
    return { ok: r.ok, status: r.status, corpo: await r.json().catch(() => ({})) || {} };
  } catch { return { ok: false, status: 0, corpo: {} }; }
}
/** Desliga o site que um ícone ligou, e espera ele sair. Devolve '' ou o motivo de não poder agora. */
async function desligarSite(anotado, { prazoMs = 8000 } = {}) {
  const r = await pedirAoSite(anotado, '/api/desligar');
  if (!r.ok) return typeof r.corpo.erro === 'string' ? r.corpo.erro : 'ele não respondeu.';
  for (const fim = Date.now() + prazoMs; vivo(anotado.pid); await new Promise((ok) => { setTimeout(ok, 50); })) if (Date.now() > fim) return 'ele demorou demais para desligar.';
  return '';
}

const ABERTURA_OK = /^(?:modo=[a-z]{2,20}|painel=conversas)$/;

/**
 * O endereço de uma página com a chave. Na de design, o design pedido; no chat, a conversa pedida (v0.107.0) e como ele
 * abre (v0.105.0, os atalhos do app: "modo=medicina" ou "painel=conversas", só nesses formatos).
 */
function enderecoDe({ porta, token, pagina = '/chat', design = null, conversa = null, abertura = '' }) {
  const p = PAGINAS.includes(pagina) ? pagina : '/chat';
  const d = p === '/design' && typeof design === 'string' && /^[a-z0-9-]{1,80}$/.test(design) ? `&d=${design}` : '';
  const c = p === '/chat' && typeof conversa === 'string' && require('./conversas').ID_OK.test(conversa) ? `&c=${conversa}` : '';
  const a = p === '/chat' && typeof abertura === 'string' && ABERTURA_OK.test(abertura) ? `&${abertura}` : '';
  return `http://127.0.0.1:${porta}${p}#t=${token}${d}${c}${a}`;
}

/**
 * v0.107.0: o endereço para abrir o navegador num site que já está rodando. O comando que abre o navegador aparece para
 * qualquer usuário do computador (no Linux e no Mac): em vez da chave, vai um endereço que o site dá e que vale uma vez. Um
 * gemini-code mais antigo não sabe dar: aí vai o de sempre.
 */
async function enderecoParaAbrir({ porta, token, ...pedido }) {
  const deSempre = enderecoDe({ porta, token, ...pedido });
  if (require('./pc/sistema').noTermux()) return deSempre; // no Android, um app não vê o comando do outro
  const { endereco } = (await pedirAoSite({ porta, token }, '/api/entrada', pedido)).corpo;
  return typeof endereco === 'string' && ENTRADA_OK.test(endereco) && endereco.startsWith(`http://127.0.0.1:${porta}/`) ? endereco : deSempre;
}
const ENTRADA_OK = /^http:\/\/127\.0\.0\.1:\d{1,5}\/entrar(?:\/[a-z-]{1,30})?\?c=([\w-]{20,100})$/;
/** Uma função que diz se o navegador já abriu este endereço de uso único; null para o endereço de sempre, que não conta. */
function jaChegou({ porta, token }, url) {
  const m = ENTRADA_OK.exec(url);
  return m && (async () => (await pedirAoSite({ porta, token }, '/api/entrada', { usado: m[1] })).corpo.usado === true);
}

// ---------------------------------------------------------------------------
// v0.107.0: o site dentro do app do Android (app/android). O app pede ao Termux dois comandos fixos:
//  - "gemini-code site --app": sobe o site em segundo plano (sem abrir o navegador) e fica rodando; se já há um site
//    aberto, termina na hora. Sem uso por 30 minutos, ele se desliga (a bateria);
//  - "gemini-code site --endereco": escreve o endereço do site que está rodando, num bloco de linhas que o app lê.
// A chave da página vai do gemini-code para o app só por essa resposta (o PendingIntent do próprio app): nunca num
// argumento, num arquivo compartilhado ou num log.
// ---------------------------------------------------------------------------
const MARCA_ENDERECO = '@gemini-code-site 1';
const SEM_USO_MS = 30 * 60 * 1000;

/** A chave do Gemini está guardada com senha? (quem liga o site pelo app não tem onde digitar) */
const trancada = () => require('./security').isLocked(require('./config').loadConfig());

/** O bloco do endereço: estado=ok (com endereco e chave), desligado ou trancada (a chave do Gemini tem senha). */
async function enderecoParaOApp({ deps = {} } = {}) {
  const site = deps.site || require('./site/servidor');
  const anotado = (deps.siteAnotado || siteAnotado)();
  const nosso = anotado ? await site.ehOSite(anotado.porta).catch(() => false) : false;
  const linhas = nosso
    ? ['estado=ok', `endereco=http://127.0.0.1:${anotado.porta}`, `chave=${anotado.token}`]
    : [`estado=${(deps.trancada || trancada)() ? 'trancada' : 'desligado'}`];
  return `${[MARCA_ENDERECO, `versao=${require('../package.json').version}`, ...linhas, 'fim'].join('\n')}\n`;
}

/** Sobe o site para o app: devolve { codigo, servidor } (servidor null: já havia um aberto). */
async function siteParaOApp({ saida, deps = {}, semUsoMs = SEM_USO_MS }) {
  const site = deps.site || require('./site/servidor');
  const anotado = (deps.siteAnotado || siteAnotado)();
  if (anotado && await site.ehOSite(anotado.porta).catch(() => false)) { saida.ok('O site já está aberto.'); return { codigo: 0, servidor: null }; }
  if ((deps.trancada || trancada)()) {
    saida.erro('A chave do Gemini está guardada com senha: abra o Termux, rode "gemini-code site" e digite a senha. Depois, volte ao app.');
    return { codigo: 1, servidor: null };
  }
  // a porta de sempre pode estar com outro programa: qualquer uma livre serve (o app pergunta o endereço)
  let r = await abrirSite({ porta: 8765, saida, deps: { ...deps, semDiagnostico: true }, semUsoMs });
  if (r.codigo) r = await abrirSite({ porta: 0, saida, deps: { ...deps, semDiagnostico: true }, semUsoMs });
  return { codigo: r.codigo, servidor: r.servidor || null };
}

/**
 * Desliga o site quando ninguém usa por `ms` (nenhum pedido e nenhuma resposta em andamento). Só conta o tempo com o aparelho
 * acordado: ao abrir o notebook de manhã, a página de ontem ainda funciona.
 */
function desligarSemUso(s, ms, { saida, aoDesligar }) {
  const cada = Math.max(20, Math.min(60000, Math.round(ms / 10)));
  let parado = 0;
  let antes = Date.now();
  s.servidor.on('request', () => { parado = 0; });
  const relogio = setInterval(() => {
    const agora = Date.now();
    parado += Math.min(Math.max(0, agora - antes), cada * 2);
    antes = agora;
    if (s.ocupado && s.ocupado()) { parado = 0; return; }
    if (parado < ms) return;
    clearInterval(relogio);
    saida.dim('Ninguém usou o site por um tempo: desliguei (ele liga de novo quando precisar).');
    aoDesligar();
  }, cada);
  relogio.unref();
  s.servidor.on('close', () => clearInterval(relogio));
}

// v0.107.0: a porta também é o "endereço" do que as páginas guardam no navegador (cartões de estudo, xadrez, bichinho): com a
// de sempre ocupada por outro programa, as próximas são sempre as mesmas, para nada parecer ter sumido
const PORTAS_DO_COMPUTADOR = Object.freeze([8765, 8766, 8767, 8768, 8769, 0]);
const SEM_USO_NO_COMPUTADOR_MS = 60 * 60 * 1000;

/**
 * O site do computador, aberto por um ícone (src/pc/app.js): roda sem terminal, e cada página aberta avisa de tempos em
 * tempos que está aberta; uma hora depois de a última fechar, ele se desliga. Devolve { codigo, servidor, erro }:
 * servidor null e código 0: outro clique ligou primeiro.
 */
async function siteDoComputador({ deps = {}, semUsoMs = SEM_USO_NO_COMPUTADOR_MS, portas = PORTAS_DO_COMPUTADOR } = {}) {
  if ((deps.trancada || trancada)()) return { codigo: 1, servidor: null, erro: 'a chave do Gemini está guardada com senha, e um ícone não tem onde pedir. Abra um terminal e rode: gemini-code site --abrir' };
  const erros = [];
  const saida = { ok() {}, texto() {}, dim() {}, aviso() {}, erro: (t) => erros.push(t) };
  const { ehOSite } = deps.site || require('./site/servidor');
  let r = { codigo: 1 };
  for (const porta of portas) {
    const abrir = () => abrirSite({ porta, saida, deps: { ...deps, semDiagnostico: true }, semUsoMs, presenca: true });
    r = await abrir();
    // dois cliques juntos: o outro já pegou a porta, mas ainda está anotando o endereço
    if (r.codigo && porta && await ehOSite(porta).catch(() => false)) { await new Promise((ok) => { setTimeout(ok, 400); }); r = await abrir(); }
    if (!r.codigo) break;
  }
  return { codigo: r.codigo, servidor: r.servidor || null, ...(r.codigo ? { erro: erros.at(-1) || 'o site não abriu.' } : {}) };
}

/**
 * Abre o site (ou a página pedida no site que já está aberto).
 * @param {object} o
 * @param {string} [o.pagina] uma de PAGINAS
 * @param {number} [o.porta]
 * @param {boolean} [o.abrir] abre o navegador
 * @param {object|null} [o.aliado] { store, agente } (começa com esse aliado)
 * @param {string|null} [o.design] o design a abrir na página de design
 * @param {string|null} [o.conversa] v0.107.0: a conversa a abrir no chat (o "Abrir no chat" do widget do Android)
 * @param {number} [o.semUsoMs] v0.107.0: sem terminal: ninguém lê esta saída, e ele se desliga sozinho depois deste tempo
 * @param {boolean} [o.presenca] v0.107.0: as páginas avisam que estão abertas
 * @param {{ ok, texto, dim, aviso, erro }} o.saida as linhas para o terminal (já com cor)
 * @returns {Promise<{ codigo: number, servidor?: object }>} o servidor fica rodando até Ctrl+C
 */
async function abrirSite({ pagina = '/chat', porta = 8765, abrir = false, aliado = null, design = null, abertura = '', conversa = null, saida, deps = {}, semUsoMs = 0, presenca = false }) {
  const pedido = { pagina, design, conversa, abertura };
  const site = deps.site || require('./site/servidor');
  const aoDesligar = deps.aoDesligar || (() => process.exit(0));
  const abrirUrl = deps.abrirUrl || ((u) => require('./abrir').abrir(u));
  const personalAgents = deps.personalAgents || require('./personalAgents');
  const store = personalAgents.defaultStore;
  // v0.53.0: trocar de aliado pela página (o mesmo que reabrir com --aliado: as ferramentas e a memória são as dele)
  const aliados = {
    listar: () => store.listar().filter((a) => !a.erro).map((a) => ({ nome: a.name, descricao: a.description || '' })),
    abrir: (nome) => {
      if (!nome) return { nome: null, conversar: site.conversarComAgente({ aliado: null }), sugestoes: null };
      const agente = store.obter(nome);
      // v0.100.0: `modelo` — o modelo próprio dele, se tiver (o chat do site diz que a escolha da IA não vale para ele)
      return { nome: agente.name, conversar: site.conversarComAgente({ aliado: { store, agente } }), sugestoes: agente.starters, modelo: agente.model || '' };
    },
    // v0.116.0: ele tem o read_file? (sem ele, as partes de um documento comprido vão de novo a cada pergunta)
    leArquivos: (nome) => {
      try { const agente = store.carregar(nome); return !agente || agente.tools === null || agente.tools.includes('read_file'); } catch { return true; }
    },
    // v0.100.0: o modelo dele AGORA. Cada mensagem relê o aliado (personalAgents.prepararTurno), então um "aliados editar
    // NOME --modelo ..." com o site aberto vale na hora; removido ou estragado, null (a conversa segue com a versão aberta)
    modeloDe: (nome) => {
      try { const agente = store.carregar(nome); return agente ? (typeof agente.model === 'string' ? agente.model : '') : null; } catch { return null; }
    },
  };
  const s = site.criarServidorSite({
    conversar: site.conversarComAgente({ aliado }),
    log: (m) => saida.dim(m),
    aliado: aliado ? aliado.agente.name : null,
    modeloDoAliado: aliado && typeof aliado.agente.model === 'string' ? aliado.agente.model : '', // v0.100.0
    sugestoes: aliado && Array.isArray(aliado.agente.starters) ? aliado.agente.starters : null, // v0.52.0
    aliados,
    presenca,
    desligar: presenca ? aoDesligar : null,
    // v0.107.0: ela aprende com a conversa (src/aprender.js)
    aprendiz: require('./aprender').podeAqui() ? require('./aprender').criar({ aoErro: (e) => saida.dim(`[aprender] ${require('./ui/textoSeguro').paraExibir(String((e && e.message) || e)).slice(0, 200)}`) }) : null,
    // v0.107.0: a conexão com a IA abre quando a pessoa começa a escrever
    esquentar: ({ modelName, ultra }) => {
      const cfg = require('./config').loadConfig();
      const noUltra = ultra && !modelName ? require('./ultra').quemNoUltra(cfg) : '';
      require('./conexao').esquentar({ cfg, modelName: modelName || noUltra || site.modeloDoSite(cfg) });
    },
  });
  return new Promise((resolve) => {
    let tentouTrocar = false;
    s.servidor.on('error', async (e) => {
      if (e.code !== 'EADDRINUSE') { saida.erro(`Erro: ${e.message}`); resolve({ codigo: 1 }); return; }
      // v0.54.0: quase sempre é o próprio site, aberto em outra sessão do Termux
      const nosso = await site.ehOSite(porta).catch(() => false);
      const anotado = nosso ? siteAnotado() : null;
      if (anotado && anotado.porta === porta) {
        // v0.107.0: o que um ícone ligou trabalha noutra pasta, e segue ligado um tempo depois de a janela fechar: quem abre o site
        // num terminal quer ele nesta pasta
        if (anotado.semTerminal && !semUsoMs && anotado.pasta !== process.cwd() && !tentouTrocar) {
          tentouTrocar = true;
          const porque = await desligarSite(anotado);
          if (!porque) {
            saida.dim(`O Gemini Code aberto pelo ícone trabalhava em outra pasta (${anotado.pasta}): desliguei aquele, e este toma o lugar.`);
            s.servidor.listen(porta, '127.0.0.1');
            return;
          }
          saida.aviso(`O Gemini Code aberto pelo ícone trabalha em outra pasta (${anotado.pasta}), e não deu para trocar: ${porque}`);
        }
        // v0.59.0: abre a página pedida no site que já está rodando (a chave dele está anotada)
        saida.ok(`O site já está aberto ${anotado.semTerminal ? 'pelo ícone' : 'em outra sessão do terminal'}. ${(NOMES[pagina] || NOMES['/chat'])[0]}:`);
        saida.ok(`  ${enderecoDe({ porta, token: anotado.token, ...pedido })}`);
        if (aliado) saida.aviso('O aliado pedido não muda o site que já está aberto: troque pelo topo da página.');
        if (abrir && !(await abrirUrl(await enderecoParaAbrir({ porta, token: anotado.token, ...pedido })))) saida.dim('Não consegui abrir o navegador sozinho: copie o endereço acima.');
        resolve({ codigo: 0 });
        return;
      }
      saida.erro(nosso
        ? `O site já está aberto em outra sessão do terminal (porta ${porta}). Use o endereço que ela mostrou, ou feche lá com Ctrl+C e abra de novo. Para um segundo site: --porta ${porta + 1}`
        : `Erro: a porta ${porta} está em uso por outro programa (use --porta ${porta + 1}, ou --porta 0 para qualquer uma livre)`);
      resolve({ codigo: 1 });
    });
    s.servidor.listen(porta, '127.0.0.1', async () => {
      const portaReal = s.servidor.address().port;
      anotarSite({ porta: portaReal, token: s.token, semTerminal: presenca });
      if (semUsoMs) {
        // ninguém lê este terminal, e a chave da página não aparece em lugar nenhum
        desligarSemUso(s, semUsoMs, { saida, aoDesligar });
        saida.ok('Site do Gemini Code ligado para o app.');
        resolve({ codigo: 0, servidor: s });
        return;
      }
      const aqui = PAGINAS.includes(pagina) ? pagina : '/chat';
      const onde = (p, o = {}) => s.endereco(p, o);
      saida.ok(`Site do Gemini Code${aliado ? ` (começa com o aliado "${aliado.agente.name}")` : ''}:`);
      saida.ok(`  ${onde(aqui, pedido)}`);
      saida.dim(`Tudo nele: conversa, microfone, "Ouvir" nas respostas, foto e vídeo pelo clipe, os aliados no topo, o botão "Modo voz" (a esfera), e na lista do lado as conversas guardadas (como no ChatGPT), as páginas e os plugins.${aqui === '/chat' ? '' : ` Chat: ${onde('/chat')}`}`);
      for (const p of PAGINAS) if (p !== aqui && NOMES[p][1]) saida.dim(`${NOMES[p][1]}: ${onde(p)}`);
      saida.dim('Só neste aparelho (127.0.0.1). A chave no fim do endereço (#t=...) muda a cada vez: não compartilhe. Voz: Chrome ou Edge (no celular, se o Chrome não deixar, o site ouve pelo app Termux:API). As confirmações das ferramentas aparecem na página. Ctrl+C para parar.');
      saida.dim(`Fotos e vídeos que você mandar ficam em ${path.join(process.cwd(), site.PASTA_RECEBIDA)}; os designs, em ${path.join(process.cwd(), 'designs')}.`);
      saida.dim(require('./pc/sistema').noTermux()
        ? 'Como app: no Chrome do celular, menu ⋮ › "Instalar app" (ou "Adicionar à tela inicial"). Atalho que abre o Termux e o site: gemini-code app atalho'
        : 'Como programa deste computador, com ícone e janela própria, sem terminal: gemini-code app atalho');
      // v0.52.0: o site só precisa da chave do Gemini — sem ela, a própria página pede
      try {
        if (site.chavesPadrao().estado().precisa) saida.aviso('Falta a chave da API do Gemini: a página vai pedir (é grátis em aistudio.google.com/apikey). Ou: gemini-code chaves (a página Chaves)');
      } catch { /* sem config: segue */ }
      // v0.54.0: instalado mas quebrado (ffmpeg pela metade, Termux:API sem o app): avisa já, com o conserto
      if (!deps.semDiagnostico) {
        const d = require('./diagnosticoMidia');
        d.checarMidia().then((e) => { for (const aviso of d.avisosDeMidia(e)) saida.aviso(`Aviso: ${aviso}`); }).catch(() => { /* nunca atrapalha */ });
      }
      if (abrir && !(await abrirUrl(require('./pc/sistema').noTermux() || !s.entrada ? onde(aqui, pedido) : s.entrada(pedido)))) saida.dim('Não consegui abrir o navegador sozinho: copie o endereço acima.');
      resolve({ codigo: 0, servidor: s });
    });
  });
}

module.exports = {
  abrirSite, anotarSite, siteAnotado, pedirAoSite, desligarSite, enderecoDe, enderecoParaAbrir, jaChegou, enderecoParaOApp, siteParaOApp, siteDoComputador, desligarSemUso,
  MARCA_ENDERECO, SEM_USO_MS, PAGINAS, NOMES, ABERTURA_OK, PORTAS_DO_COMPUTADOR,
};
