// src/siteComando.js (v0.59.0) — abrir o site do gemini-code pelo terminal: "gemini-code site", "gemini-code design"
// e os atalhos do app (Termux:Widget, o app de Android). Antes isso morava no bin; agora os três usam o mesmo caminho.
//
// O site aberto fica anotado em ~/.gemini-code/site-aberto.json (porta, chave e pid; em PROTECTED_PATHS e SECRET_PATHS:
// o modelo não lê nem grava). Assim um segundo comando — o atalho da tela inicial tocado de novo, "gemini-code
// design" em outra sessão do Termux — abre a página certa no site que já está rodando, em vez de "porta em uso". A
// chave continua sendo de cada execução: o arquivo some quando o site fecha.
'use strict';

const fs = require('fs');
const path = require('path');

const PAGINAS = Object.freeze(['/', '/chat', '/design', '/xadrez', '/biblia', '/automacoes', '/plugins', '/aprendizado', '/treino', '/musica', '/estudo', '/bichinho', '/dia', '/chaves', '/cameras', '/vtuber', '/minha-voz']); // v0.107.0: O que eu aprendi; v0.104.0: o modo VTuber e Minha voz; v0.61.0: o xadrez; v0.62.0: a Bíblia; v0.63.0: as automações; v0.65.0: os plugins; v0.66.0: o modo treino; v0.67.0: o estúdio de música; v0.69.0: "Meu dia"; v0.73.0: as Chaves; v0.87.0: o modo de estudo; v0.99.0: o bichinho
const TOKEN_OK = /^[A-Za-z0-9_-]{16,200}$/;

const registro = () => require('./config').SITE_ABERTO_PATH;

/** Anota o site aberto (só este usuário lê: 0600). @returns {() => void} apaga a anotação (se ainda for desta execução) */
function anotarSite({ porta, token }) {
  const p = registro();
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ porta, token, pid: process.pid, desde: Date.now() }), { mode: 0o600 });
    fs.renameSync(tmp, p);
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

/** O site anotado, se ainda estiver rodando: { porta, token, pid } ou null. */
function siteAnotado() {
  let r;
  try {
    const st = fs.lstatSync(registro());
    if (!st.isFile() || st.size > 4096) return null;
    r = JSON.parse(fs.readFileSync(registro(), 'utf8'));
  } catch { return null; }
  if (!r || !Number.isInteger(r.porta) || r.porta < 1 || r.porta > 65535 || typeof r.token !== 'string' || !TOKEN_OK.test(r.token) || !Number.isInteger(r.pid)) return null;
  return vivo(r.pid) ? { porta: r.porta, token: r.token, pid: r.pid } : null;
}

/** O endereço de uma página com a chave (e o design pedido, na página de design; v0.107.0: a conversa pedida, no chat). */
const ABERTURA_OK = /^(?:modo=[a-z]{2,20}|painel=conversas)$/;

function enderecoDe({ porta, token, pagina = '/chat', design = null, conversa = null }) {
  const p = PAGINAS.includes(pagina) ? pagina : '/chat';
  const d = p === '/design' && typeof design === 'string' && /^[a-z0-9-]{1,80}$/.test(design) ? `&d=${design}` : '';
  const c = p === '/chat' && typeof conversa === 'string' && require('./conversas').ID_OK.test(conversa) ? `&c=${conversa}` : '';
  return `http://127.0.0.1:${porta}${p}#t=${token}${d}${c}`;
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

/** Desliga o site quando ninguém usa por `ms` (nenhum pedido e nenhuma resposta em andamento). */
function desligarSemUso(s, ms, { saida, aoDesligar }) {
  let ultimo = Date.now();
  s.servidor.on('request', () => { ultimo = Date.now(); });
  const relogio = setInterval(() => {
    if (s.ocupado && s.ocupado()) { ultimo = Date.now(); return; }
    if (Date.now() - ultimo < ms) return;
    clearInterval(relogio);
    saida.dim('Ninguém usou o site do app por um tempo: desliguei para poupar a bateria (o app liga de novo quando precisar).');
    aoDesligar();
  }, Math.max(20, Math.min(60000, Math.round(ms / 10))));
  relogio.unref();
  s.servidor.on('close', () => clearInterval(relogio));
}

/**
 * Abre o site (ou a página pedida no site que já está aberto).
 * @param {object} o
 * @param {'/'|'/chat'|'/design'|'/xadrez'|'/biblia'|'/automacoes'|'/plugins'|'/aprendizado'|'/treino'|'/musica'|'/estudo'|'/bichinho'|'/dia'|'/chaves'|'/cameras'|'/vtuber'|'/minha-voz'} [o.pagina]
 * @param {number} [o.porta]
 * @param {boolean} [o.abrir] abre o navegador
 * @param {object|null} [o.aliado] { store, agente } (começa com esse aliado)
 * @param {string|null} [o.design] o design a abrir na página de design
 * @param {string|null} [o.conversa] v0.107.0: a conversa a abrir no chat (o "Abrir no chat" do widget do Android)
 * @param {{ ok, texto, dim, aviso, erro }} o.saida as linhas para o terminal (já com cor)
 * @returns {Promise<{ codigo: number, servidor?: object }>} o servidor fica rodando até Ctrl+C
 */
async function abrirSite({ pagina = '/chat', porta = 8765, abrir = false, aliado = null, design = null, abertura = '', conversa = null, saida, deps = {}, semUsoMs = 0 }) {
  // v0.105.0: o atalho do app do Android abre o chat num modo ("modo=medicina") ou na lista das conversas
  // ("painel=conversas"); só esses formatos, e só no chat
  const doAtalho = pagina === '/chat' && ABERTURA_OK.test(String(abertura || '')) ? `&${abertura}` : '';
  const site = deps.site || require('./site/servidor');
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
    s.servidor.on('error', async (e) => {
      if (e.code !== 'EADDRINUSE') { saida.erro(`Erro: ${e.message}`); resolve({ codigo: 1 }); return; }
      // v0.54.0: quase sempre é o próprio site, aberto em outra sessão do Termux
      const nosso = await site.ehOSite(porta).catch(() => false);
      const anotado = nosso ? siteAnotado() : null;
      if (anotado && anotado.porta === porta) {
        // v0.59.0: abre a página pedida no site que já está rodando (a chave dele está anotada)
        const url = enderecoDe({ porta, token: anotado.token, pagina, design, conversa }) + doAtalho;
        saida.ok(`O site já está aberto em outra sessão do terminal. ${{ '/design': 'Design', '/xadrez': 'Xadrez', '/biblia': 'Bíblia', '/automacoes': 'Automações', '/treino': 'Modo treino', '/musica': 'Estúdio de música', '/estudo': 'Modo de estudo', '/bichinho': 'Bichinho', '/dia': 'Meu dia', '/chaves': 'Chaves', '/cameras': 'Câmeras', '/vtuber': 'Modo VTuber', '/minha-voz': 'Minha voz' }[pagina] || 'Página'}:`);
        saida.ok(`  ${url}`);
        if (aliado) saida.aviso('O aliado pedido não muda o site que já está aberto: troque pelo topo da página.');
        if (abrir && !(await abrirUrl(url))) saida.dim('Não consegui abrir o navegador sozinho: copie o endereço acima.');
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
      anotarSite({ porta: portaReal, token: s.token });
      if (semUsoMs) {
        // o site do app: ninguém lê este terminal, e a chave da página não aparece em lugar nenhum
        desligarSemUso(s, semUsoMs, { saida, aoDesligar: deps.aoDesligar || (() => process.exit(0)) });
        saida.ok('Site do Gemini Code ligado para o app do Android.');
        resolve({ codigo: 0, servidor: s });
        return;
      }
      const chat = s.endereco('/chat', { conversa });
      const voz = s.endereco('/');
      const des = s.endereco('/design', { design });
      const xad = s.endereco('/xadrez');
      const bib = s.endereco('/biblia');
      const aut = s.endereco('/automacoes');
      const tre = s.endereco('/treino');
      const mus = s.endereco('/musica');
      const est = s.endereco('/estudo');
      const bic = s.endereco('/bichinho');
      const dia = s.endereco('/dia');
      const cha = s.endereco('/chaves');
      const cam = s.endereco('/cameras');
      const vtu = s.endereco('/vtuber');
      const voz2 = s.endereco('/minha-voz');
      const principal = { '/design': des, '/xadrez': xad, '/biblia': bib, '/automacoes': aut, '/treino': tre, '/musica': mus, '/estudo': est, '/bichinho': bic, '/dia': dia, '/chaves': cha, '/cameras': cam, '/vtuber': vtu, '/minha-voz': voz2, '/': voz }[pagina] || chat;
      saida.ok(`Site do Gemini Code${aliado ? ` (começa com o aliado "${aliado.agente.name}")` : ''}:`);
      saida.ok(`  ${principal}`);
      saida.dim(`Tudo nele: conversa, microfone, "Ouvir" nas respostas, foto e vídeo pelo clipe, os aliados no topo, o botão "Modo voz" (a esfera), e na lista do lado as conversas guardadas (como no ChatGPT), as páginas e os plugins.${pagina === '/chat' ? '' : ` Chat: ${chat}`}`);
      if (pagina !== '/') saida.dim(`Direto na esfera: ${voz}`);
      if (pagina !== '/design') saida.dim(`Criador de design: ${des}`);
      if (pagina !== '/xadrez') saida.dim(`Xadrez (jogar e aprender): ${xad}`);
      if (pagina !== '/biblia') saida.dim(`Bíblia (ler, ouvir e planos de leitura): ${bib}`);
      if (pagina !== '/automacoes') saida.dim(`Automações por nós (agora ou depois): ${aut}`);
      if (pagina !== '/treino') saida.dim(`Modo treino (o treino no campo, com cronômetro e apito, e a carga do time): ${tre}`);
      if (pagina !== '/musica') saida.dim(`Estúdio de música (compor, copiar um instrumento, ver uma música): ${mus}`);
      if (pagina !== '/estudo') saida.dim(`Modo de estudo (cartões com revisão espaçada, quiz, foco e o tutor): ${est}`);
      if (pagina !== '/bichinho') saida.dim(`Bichinho (o companheiro animado com o nome que você der, que conversa e atende pelo nome): ${bic}`);
      if (pagina !== '/dia') saida.dim(`Meu dia (a agenda, as tarefas e os e-mails do Google, sem IA): ${dia}`);
      if (pagina !== '/chaves') saida.dim(`Chaves (a do Gemini e o app do Google, que depois de salvas não aparecem mais, e o "Testar tudo"): ${cha}`);
      saida.dim('Só neste aparelho (127.0.0.1). A chave no fim do endereço (#t=...) muda a cada vez: não compartilhe. Voz: Chrome ou Edge (no celular, se o Chrome não deixar, o site ouve pelo app Termux:API). As confirmações das ferramentas aparecem na página. Ctrl+C para parar.');
      saida.dim(`Fotos e vídeos que você mandar ficam em ${path.join(process.cwd(), site.PASTA_RECEBIDA)}; os designs, em ${path.join(process.cwd(), 'designs')}.`);
      saida.dim('Como app: no Chrome do celular, menu ⋮ › "Instalar app" (ou "Adicionar à tela inicial"). Atalho que abre o Termux e o site: gemini-code app atalho');
      // v0.52.0: o site só precisa da chave do Gemini — sem ela, a própria página pede
      try {
        if (site.chavesPadrao().estado().precisa) saida.aviso('Falta a chave da API do Gemini: a página vai pedir (é grátis em aistudio.google.com/apikey). Ou: gemini-code chaves (a página Chaves)');
      } catch { /* sem config: segue */ }
      // v0.54.0: instalado mas quebrado (ffmpeg pela metade, Termux:API sem o app): avisa já, com o conserto
      if (!deps.semDiagnostico) {
        const d = require('./diagnosticoMidia');
        d.checarMidia().then((e) => { for (const aviso of d.avisosDeMidia(e)) saida.aviso(`Aviso: ${aviso}`); }).catch(() => { /* nunca atrapalha */ });
      }
      if (abrir && !(await abrirUrl(principal + doAtalho))) saida.dim('Não consegui abrir o navegador sozinho: copie o endereço acima.');
      resolve({ codigo: 0, servidor: s });
    });
  });
}

module.exports = { abrirSite, anotarSite, siteAnotado, enderecoDe, enderecoParaOApp, siteParaOApp, desligarSemUso, MARCA_ENDERECO, SEM_USO_MS, PAGINAS, ABERTURA_OK };
