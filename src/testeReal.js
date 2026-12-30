'use strict';
// src/testeReal.js (v0.73.0) — "gemini-code testar" (e o botão "Testar tudo" da página Chaves do site): testa DE
// VERDADE, na internet e no aparelho, o que o gemini-code usa, e diz o que funcionou e o que não, com o conserto:
//   - a internet (o teste do próprio Android, generate_204: também acha o Wi-Fi que pede login);
//   - a chave do Gemini (a lista de modelos), o modelo de sempre (uma resposta curtinha; sem `gerar`, só a lista) e o
//     modo Ultra (o nome; com `ultra`, uma resposta curtinha com ele, para ver se a chave tem cota);
//   - (v0.100.0) as outras IAs (o Claude, o GPT, o DeepSeek...): cada chave conferida sem gastar crédito (a lista de
//     modelos; o OpenRouter em GET /key) e o modelo de cada uma; nunca uma resposta pedida (cada empresa cobra);
//   - o Google (uma leitura pequena de cada serviço conectado) e a previsão do tempo (uma capital);
//   - o app Termux:API, a notificação (só com `notificar` manda uma de teste), o serviço de rotinas, o ffmpeg e o
//     ImageMagick;
//   - (v0.74.0) a criptografia: a do próprio celular (getprop ro.crypto.state) e se a chave está cifrada com senha.
// Só endereços fixos, cada etapa com prazo, nenhum pedido repetido (um 429 é a resposta) e nada muda nas contas. Os
// textos são nossos: nunca uma chave, um token ou o corpo de uma resposta (do Gemini, só a frase do erro, limpa, curta
// e sem nada com cara de chave).
const { linha } = require('./google/servicos');
const { CHAVES_DAS_IAS } = require('./site/publico/gemini-erros-nucleo');

const API_GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const PRAZO_MS = 20000;
const PRAZO_GERAR_MS = 60000;
const MAX_RESPOSTA = 2 * 1024 * 1024;
const PEDIDO = 'Responda apenas com a palavra: ok';
const CIDADE_PADRAO = 'São Paulo';
const ESTADOS = Object.freeze(['ok', 'aviso', 'falhou', 'pulado']);
const ICONES = Object.freeze({ ok: '✓', aviso: '!', falhou: '✗', pulado: '–' });
// um nome de modelo que pode ir no caminho do pedido (sem barra, dois-pontos, "?" ou "..")
const NOME_MODELO = /^[a-z0-9](?:[a-z0-9-]|\.(?!\.)){0,79}$/;
const SERVICOS_GOOGLE = Object.freeze(['gmail', 'agenda', 'tarefas', 'drive']);
const DICA_SEM_CHAVE = 'pegue uma grátis em aistudio.google.com/apikey e guarde com: gemini-code config set-key (ou na página Chaves do site)';
const DICA_CHAVE = 'confira em aistudio.google.com/apikey e guarde de novo com: gemini-code config set-key (ou na página Chaves do site)';

// nada com cara de chave do Google (AIza... ou, v0.84.0, AQ....), de token de acesso (ya29....) ou de "Bearer ..." sai num
// texto; v0.100.0: nem com cara de chave das outras IAs (sk-..., gsk_..., xai-... e, v0.107.0, as das empresas novas)
const semSegredos = (t) => String(t).replace(/AIza[0-9A-Za-z_-]{10,}/g, '[chave]').replace(/AQ\.[0-9A-Za-z_-]{6,}(?:\.[0-9A-Za-z_-]+)*/g, '[chave]')
  .replace(CHAVES_DAS_IAS, '[chave]').replace(/ya29\.[0-9A-Za-z_.-]+/g, '[token]').replace(/Bearer\s+\S+/gi, 'Bearer [token]');
/** Uma linha, sem controles nem invisíveis, sem segredos, cortada. */
const limpo = (t, max = 300) => semSegredos(linha(t, max * 2)).slice(0, max);
const resultado = (estado, nome, texto, dica = '') => ({
  estado: ESTADOS.includes(estado) ? estado : 'falhou', nome: limpo(nome, 60), texto: limpo(texto) || '—', ...(dica ? { dica: limpo(dica) } : {}),
});
const segundos = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1).replace('.', ',')} s`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O gemini-code usa o Gemini nesta config? (sem chave, faltar a chave só importa nesse caso) */
function usaGemini(cfg) {
  try { if (require('./solo').ativo(cfg)) return false; } catch { /* sem o modo solo */ }
  // v0.100.0: o mesmo critério do site (src/ias.js dependeDoGemini)
  return require('./ias').dependeDoGemini(cfg || {});
}

// ---------------------------------------------------------------------------
// O Gemini (pedidos diretos, para ter prazo e não repetir)
// ---------------------------------------------------------------------------
/** Um pedido à API do Gemini: endereço fixo, a chave no cabeçalho (nunca na URL), sem seguir redirecionamento. */
async function pedirGemini(fetchFn, caminho, { chave, corpo = null, prazoMs = PRAZO_MS } = {}) {
  let r;
  try {
    r = await fetchFn(`${API_GEMINI}/${caminho}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': chave, ...(corpo ? { 'content-type': 'application/json' } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      redirect: 'error', signal: AbortSignal.timeout(prazoMs),
    });
  } catch (e) {
    const tempo = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new Error(tempo ? `o Google não respondeu em ${Math.round(prazoMs / 1000)} s` : 'sem conexão com o Gemini (generativelanguage.googleapis.com)', { cause: e });
  }
  let bruto;
  try { bruto = String(await r.text()); } catch { bruto = ''; }
  let json = {};
  if (bruto.length <= MAX_RESPOSTA) { try { json = JSON.parse(bruto); } catch { json = {}; } }
  return { status: Number(r.status) || 0, ok: Boolean(r.ok), json: json && typeof json === 'object' ? json : {} };
}

/**
 * O erro do Gemini em texto nosso (a frase do Google vai junto só quando ajuda, limpa e curta). v0.83.0: o motivo vem
 * do núcleo comum (src/site/publico/gemini-erros-nucleo.js, o mesmo do chat e da versão web): a chave restrita a outras
 * APIs, a sites ou a IPs, a API desligada no projeto, a conta suspensa e a cota do dia têm texto e conserto próprios.
 */
function erroDoGemini({ status, json }, { modelo = '' } = {}) {
  const GE = require('./site/publico/gemini-erros-nucleo');
  const lido = GE.lerErro({ status, corpo: json });
  const original = limpo(lido.original, 160);
  const disse = original ? ` (o Google disse: "${original}")` : '';
  const sobre = modelo ? ` o ${modelo}` : ' esse modelo';
  const doModelo = modelo ? ` do ${modelo}` : ' desse modelo';
  switch (lido.tipo) {
    case 'sem-cota': return { semCota: true, estado: 'falhou', texto: `sem cota para${sobre} na sua chave (o plano grátis não inclui)` };
    case 'cota-do-dia': return { cotaDoDia: true, estado: 'falhou', texto: `a cota do dia${doModelo} acabou`, dica: lido.oQueFazer };
    case 'cota-do-minuto': return { estado: 'falhou', texto: 'a cota por minuto da sua chave acabou', dica: 'espere um minuto e teste de novo' };
    case 'cota': return { estado: 'falhou', texto: 'a cota da sua chave acabou por agora (pedidos demais por minuto ou por dia)', dica: 'espere um pouco e teste de novo' };
    case 'chave-invalida': return { chaveRuim: true, estado: 'falhou', texto: 'o Google recusou a chave (não vale)', dica: DICA_CHAVE };
    case 'chave-vencida': return { chaveRuim: true, estado: 'falhou', texto: 'o Google recusou a chave (venceu)', dica: DICA_CHAVE };
    case 'sem-permissao': return { chaveRuim: true, estado: 'falhou', texto: `o Google negou a chave${disse}`, dica: DICA_CHAVE };
    case 'regiao': return { estado: 'falhou', texto: `o Google não libera a API do Gemini na região de onde o pedido saiu${disse}`, dica: 'uma VPN ligada muda a região: desligue e teste de novo' };
    case 'modelo-sumiu': return { estado: 'falhou', texto: `${sobre.trim()} não existe ou não está liberado para a sua chave`, dica: 'escolha outro com: gemini-code modelos normal' };
    case 'ocupado': return { estado: 'falhou', texto: `o Gemini está ocupado ou fora do ar agora (HTTP ${status || '?'})`, dica: 'tente de novo daqui a pouco' };
    case 'outro': return { estado: 'falhou', texto: `o Gemini respondeu com erro (HTTP ${status || '?'})${disse}` };
    default:
      // a chave restrita (a outras APIs, a sites, a IPs, a apps), a API desligada, a conta suspensa, o faturamento...
      return { ...(lido.trocarChave ? { chaveRuim: true } : {}), estado: 'falhou', texto: `${lido.titulo}${disse}`, dica: lido.oQueFazer };
  }
}

/** Uma resposta curtinha (o pedido mínimo: "ok"). @returns {{ ms, texto, motivo } | { erro }} */
async function gerar(d, chave, modelo) {
  const inicio = d.agora();
  let r;
  try {
    r = await pedirGemini(d.fetchFn, `models/${encodeURIComponent(modelo)}:generateContent`, {
      chave, corpo: { contents: [{ role: 'user', parts: [{ text: PEDIDO }] }] }, prazoMs: PRAZO_GERAR_MS,
    });
  } catch (e) {
    return { erro: { estado: 'falhou', texto: e.message, dica: 'confira a internet e teste de novo' } };
  }
  const ms = d.agora() - inicio;
  if (!r.ok) return { erro: erroDoGemini(r, { modelo }) };
  const c = Array.isArray(r.json.candidates) ? r.json.candidates[0] : null;
  const partes = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
  const texto = partes.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  const bloqueio = r.json.promptFeedback && r.json.promptFeedback.blockReason;
  return { ms, texto, motivo: limpo(bloqueio || (c && c.finishReason) || '', 40) };
}

async function testarGemini(d, cfg, o, anotar) {
  const chave = cfg && typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
  const usa = usaGemini(cfg || {});
  if (!chave) {
    anotar(usa ? resultado('falhou', 'Chave do Gemini', 'não configurada', DICA_SEM_CHAVE)
      : resultado('pulado', 'Chave do Gemini', 'não configurada (você usa outro modelo)'));
    return;
  }
  // a chave: a lista de modelos que ela enxerga
  let r;
  try {
    r = await pedirGemini(d.fetchFn, 'models?pageSize=200', { chave });
  } catch (e) {
    anotar(resultado('falhou', 'Chave do Gemini', e.message, 'confira a internet e teste de novo'));
    return;
  }
  if (!r.ok) {
    const e = erroDoGemini(r);
    anotar(resultado(e.estado, 'Chave do Gemini', e.texto, e.dica));
    return;
  }
  const lista = (Array.isArray(r.json.models) ? r.json.models : [])
    .filter((m) => m && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    // v0.96.0: o nome só quando é texto (um objeto com toString estragado na resposta derrubava a etapa)
    .map((m) => (typeof m.name === 'string' ? m.name : '').replace(/^models\//, ''))
    .filter((n) => NOME_MODELO.test(n));
  anotar(resultado('ok', 'Chave do Gemini', `o Google aceitou (${plural(lista.length, 'modelo liberado', 'modelos liberados')} para ela)`));

  // o modelo de sempre (o lado da nuvem do modo híbrido, e o do provedor gemini)
  const W = require('./web/publico/web-nucleo');
  const modelo = String((cfg && cfg.model) || '');
  const sugestao = W.escolherModelos(lista.map((name) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] }))).normal;
  const dicaTrocar = lista.includes(sugestao) && sugestao !== modelo ? `troque com: gemini-code config set-model ${sugestao}` : 'veja os liberados com: gemini-code modelos';
  const nomeModelo = 'Modelo de sempre';
  // "gemini-x: sem cota para o gemini-x" não: o nome vai uma vez só
  const comNome = (nome, texto) => (texto.includes(nome) ? texto : `${nome}: ${texto}`);
  if (!NOME_MODELO.test(modelo)) {
    anotar(resultado('falhou', nomeModelo, 'o nome do modelo na configuração não parece um modelo do Gemini', dicaTrocar));
  } else if (!o.gerar) {
    anotar(lista.includes(modelo) ? resultado('ok', nomeModelo, `${modelo}: liberado para a sua chave (sem pedir resposta)`)
      : resultado('aviso', nomeModelo, `${modelo} não aparece na lista da sua chave`, dicaTrocar));
  } else {
    const g = await gerar(d, chave, modelo);
    if (g.erro) anotar(resultado(g.erro.estado, nomeModelo, comNome(modelo, g.erro.texto), g.erro.semCota || /não existe/.test(g.erro.texto) ? dicaTrocar : g.erro.dica));
    else if (!g.texto) anotar(resultado('aviso', nomeModelo, `${modelo} respondeu sem texto${g.motivo ? ` (${g.motivo})` : ''}`, 'teste de novo; se continuar, troque o modelo'));
    else anotar(resultado('ok', nomeModelo, `${modelo} respondeu em ${segundos(g.ms)}`));
  }

  // o Ultra: o modelo mais forte que a chave enxerga (o mesmo escolhido pela conversa)
  let ultra;
  try { ultra = await d.modeloUltra(cfg, { listar: async () => lista.map((name) => ({ name })) }); } catch { ultra = null; }
  if (!ultra) {
    anotar(resultado('pulado', 'Modo Ultra', 'sem o Gemini na conversa, o Ultra é só o pensamento no máximo'));
  } else if (!NOME_MODELO.test(ultra)) {
    // v0.107.0: o Ultra escolhido é de outra IA (a chave dela é conferida no passo "Outras IAs") ou um modelo local
    const U = require('./ultra');
    anotar(resultado('pulado', 'Modo Ultra', `usa o ${limpo(U.comoChamar(ultra))} (escolhido por você)${U.ehLocal(ultra) ? ', que responde neste aparelho' : '; a chave dele aparece em "Outras IAs"'}`));
  } else if (ultra === modelo) {
    anotar(resultado('ok', 'Modo Ultra', `usa o ${ultra} (o mesmo de sempre), pensando no máximo`));
  } else if (!o.ultra) {
    anotar(resultado('pulado', 'Modo Ultra', `usa o ${ultra}${lista.includes(ultra) ? '' : ' (que não aparece na lista da sua chave)'}`, o.dicaUltra || 'para ver se a sua chave tem cota para ele: gemini-code testar --ultra'));
  } else {
    const g = await gerar(d, chave, ultra);
    if (g.erro && g.erro.semCota) {
      anotar(resultado('aviso', 'Modo Ultra', `sem cota para o ${ultra} na sua chave (o plano grátis não inclui): o Ultra usa o modelo de sempre, pensando no máximo`));
    } else if (g.erro && g.erro.cotaDoDia) {
      // v0.83.0: até a cota do dia voltar, o Ultra cai para o modelo de sempre (como na conversa)
      anotar(resultado('aviso', 'Modo Ultra', `a cota do dia do ${ultra} acabou: até ela voltar, o Ultra usa o modelo de sempre, pensando no máximo`, g.erro.dica));
    } else if (g.erro) anotar(resultado(g.erro.estado, 'Modo Ultra', comNome(ultra, g.erro.texto), g.erro.dica));
    else anotar(resultado(g.texto ? 'ok' : 'aviso', 'Modo Ultra', g.texto ? `${ultra} respondeu em ${segundos(g.ms)}` : `${ultra} respondeu sem texto${g.motivo ? ` (${g.motivo})` : ''}`));
  }
}

// ---------------------------------------------------------------------------
// v0.100.0: as outras IAs (o Claude, o GPT, o DeepSeek...)
// ---------------------------------------------------------------------------
// Cada uma com chave (guardada ou de uma variável do ambiente), e a que responde sem chave: a conferência de
// src/ias.js testarChave (GET /models no endereço oficial, ou GET /key no OpenRouter: não gasta crédito; prazo e sem
// seguir redirecionamento), todas ao mesmo tempo, as linhas na ordem da tabela. Nunca uma resposta pedida (cada empresa
// cobra por pedido: para isso, gemini-code ia testar ID --gerar) e nunca o valor de uma chave.

/** Quem das outras IAs a conversa usa: a que responde (provider) e a nuvem do automático (hybridCloud). */
function papeisDasIas(cfg) {
  const ias = require('./ias');
  let solo = false;
  try { solo = require('./solo').ativo(cfg); } catch { /* sem o modo solo */ }
  if (solo) return { emUso: null, nuvem: null };
  const nuvem = (cfg.provider || 'hybrid') === 'hybrid' ? ias.nuvem(cfg).provider : null;
  return { emUso: ias.iaEmUso(cfg), nuvem: ias.existe(nuvem) ? nuvem : null };
}

/** As IAs que entram no teste: as com chave e as que a conversa usa (com ou sem chave), na ordem da tabela. */
function iasDoTeste(cfg) {
  const ias = require('./ias');
  const { emUso, nuvem } = papeisDasIas(cfg);
  return ias.IDS.map((id) => ({ id, ia: ias.info(id), origem: ias.chaveCom(id, cfg).origem, usada: id === emUso || id === nuvem, papel: id === emUso ? 'responde agora' : id === nuvem ? 'nuvem do automático' : '' }))
    .filter((x) => x.origem || x.usada);
}

const NADA_DE_OUTRAS = 'nenhuma com chave (é opcional: o Claude, o GPT, o DeepSeek e outras, cada uma com a chave da pessoa)';
const DICA_OUTRAS = 'veja com: gemini-code ia (ou no cartão "Outras IAs" da página Chaves do site)';

// "Claude: a chave foi recusada (401): ...." -> "a chave foi recusada (401): ..." (o nome já está na linha)
const semNome = (nome, t) => { const x = String(t || '').trim(); return (x.startsWith(`${nome}: `) ? x.slice(nome.length + 2) : x).replace(/\.$/, ''); };

// a linha ainda sem limpar (testarOutrasIas tira as chaves antes de cortar e limpar)
const linhaDaIa = (estado, nome, texto, dica = '') => ({ estado, nome, texto, dica });

async function umaOutraIa(d, cfg, x) {
  const ias = require('./ias');
  const { id, ia } = x;
  const nome = `Chave do ${ia.nome}`;
  const site = String(ia.ondePegar).split(',')[0];
  const papel = x.papel ? ` (${x.papel})` : '';
  const voltar = x.papel === 'responde agora' ? 'volte com: gemini-code ia usar voltar' : 'troque com: gemini-code ia nuvem gemini';
  // uma recusa pesa mais na que a conversa usa (os pedidos falham); nas outras é um aviso
  const falha = x.usada ? 'falhou' : 'aviso';
  let t;
  try {
    t = await ias.testarChave(id, { cfg, fetchFn: d.fetchFn });
  } catch (e) {
    return linhaDaIa('falhou', nome, `não deu para conferir: ${limpo((e && e.message) || 'erro', 160)}`);
  }
  if (t.semChave) return linhaDaIa('falhou', nome, `sem chave${papel}: os pedidos vão falhar`, `guarde com: gemini-code ia chave ${id} (pegue em ${site}), ou ${voltar}`);
  if (!t.ok) {
    const texto = `${semNome(ia.nome, t.motivo)}${papel}`;
    if (t.recusada) {
      return linhaDaIa(falha, nome, texto, t.origem === 'ambiente' ? `a chave vem da variável ${ia.ambiente}: corrija lá, ou guarde outra com: gemini-code ia chave ${id}`
        : `pegue outra em ${site} e guarde com: gemini-code ia chave ${id} (ou na página Chaves do site)`);
    }
    if (t.status === 429) return linhaDaIa('aviso', nome, texto, 'teste de novo daqui a um minuto');
    if (t.status === 402) return linhaDaIa(falha, nome, texto, `veja a cobrança da sua conta em ${site}`);
    if (t.status === 403) return linhaDaIa(falha, nome, texto, `confira as permissões da chave em ${site}`);
    if (t.rede) return linhaDaIa(falha, nome, texto, 'confira a internet (ou se esta rede bloqueia esse endereço) e teste de novo');
    return linhaDaIa(falha, nome, texto, 'teste de novo daqui a pouco');
  }
  // v0.107.0: onde a lista é pública, só uma pergunta de verdade diz se a chave vale (e ela gasta: não aqui)
  if (t.publica) return linhaDaIa('aviso', nome, `${semNome(ia.nome, t.motivo)}${papel}`, `uma resposta de verdade (gasta pouco): gemini-code ia testar ${id} --gerar`);
  const vale = `a chave vale${t.origem === 'ambiente' ? ` (da variável ${ia.ambiente})` : ''}`;
  if (!t.nomes) return linhaDaIa('ok', nome, `${vale}${papel}`);
  const lista = plural(t.nomes.length, 'modelo na lista', 'modelos na lista');
  const escolhido = ias.modeloConfigurado(id, cfg);
  const modelo = escolhido || ias.escolherDaLista(id, t.nomes);
  if (!modelo) {
    return linhaDaIa('aviso', nome, `${vale} (${lista}), mas não achei um modelo de conversa nela${papel}`, `veja a lista com: gemini-code ia modelos ${id} (e escolha com: gemini-code ia modelo ${id} NOME)`);
  }
  if (escolhido && !t.nomes.includes(escolhido)) {
    return linhaDaIa('aviso', nome, `${vale} (${lista}), mas o modelo ${escolhido} não aparece nela${papel}`, `veja a lista com: gemini-code ia modelos ${id} (e troque com: gemini-code ia modelo ${id} NOME)`);
  }
  return linhaDaIa('ok', nome, `${vale} (${lista}; usa o ${modelo})${papel}`);
}

async function testarOutrasIas(d, cfg, anotar) {
  const c = cfg || {};
  const lista = iasDoTeste(c);
  if (!lista.length) { anotar(resultado('pulado', 'Outras IAs', NADA_DE_OUTRAS, DICA_OUTRAS)); return; }
  // as chaves desta config nunca saem num texto (nem se uma resposta repetisse uma): tiradas antes de cortar a linha
  const chaves = require('./ias').chavesParaMascarar(c).map((k) => k.valor).filter((v) => v.length >= 8);
  const tirar = (t) => chaves.reduce((s, k) => s.split(k).join('[chave]'), String(t));
  const linhas = await Promise.all(lista.map((x) => umaOutraIa(d, c, x)));
  for (const r of linhas) anotar(resultado(r.estado, r.nome, tirar(r.texto), r.dica ? tirar(r.dica) : ''));
}

/** Sem internet: a linha de cada IA do teste (ou a de "nenhuma"), sem pedido nenhum. */
function outrasIasSemInternet(cfg) {
  const lista = iasDoTeste(cfg || {});
  if (!lista.length) return [resultado('pulado', 'Outras IAs', NADA_DE_OUTRAS, DICA_OUTRAS)];
  return lista.map((x) => resultado('pulado', `Chave do ${x.ia.nome}`, 'sem internet'));
}

// ---------------------------------------------------------------------------
// O Google (uma leitura pequena por serviço conectado) e a previsão do tempo
// ---------------------------------------------------------------------------
async function testarGoogle(d, anotar) {
  const S = require('./google/servicos');
  const { NOMES } = require('./google/conta');
  const conta = d.contaGoogle();
  const e = conta.estado();
  if (!e.configurado) {
    anotar(resultado('pulado', 'Google', 'não configurado (é opcional: o "Meu dia" e a secretária usam)', 'veja docs/GOOGLE.md, ou a página Chaves do site'));
    return;
  }
  if (!e.conectado) {
    anotar(resultado('falhou', 'Google', 'o cliente está configurado, mas a conta não está conectada', 'rode: gemini-code google entrar'));
    return;
  }
  const servicos = SERVICOS_GOOGLE.filter((s) => (e.servicos || []).includes(s));
  if (!servicos.length) {
    anotar(resultado('aviso', 'Google', 'conectado, mas sem nenhum serviço autorizado', 'rode: gemini-code google entrar'));
    return;
  }
  const api = d.criarApiGoogle(conta);
  const ler = {
    gmail: async () => { const n = await S.naoLidos(api); return `abre a caixa de entrada (${plural(n.naoLidos, 'não lido', 'não lidos')})`; },
    agenda: async () => { const l = await S.agendas(api); return `abre a agenda (${plural(l.length, 'agenda marcada', 'agendas marcadas')})`; },
    tarefas: async () => { const l = await api.ler(`${S.TAREFAS}/users/@me/lists?maxResults=20`); const n = Array.isArray(l.items) ? l.items.length : 0; return `abre as tarefas (${plural(n, 'lista', 'listas')})`; },
    drive: async () => { await S.arquivos(api, { max: 1 }); return 'abre os arquivos (só para ler)'; },
  };
  for (const s of servicos) {
    const nome = `Google ${NOMES[s]}`;
    try {
      anotar(resultado('ok', nome, await ler[s]()));
    } catch (err) {
      const msg = (err && err.message) || 'falhou';
      // a entrada (o acesso, a renovação) ou a conexão: os outros serviços falhariam igual
      if ((err && err.codigo) || /sem conexão|não respondeu|não está conectada|desconectada|recusou o acesso/.test(msg)) {
        anotar(resultado('falhou', 'Google', msg));
        return;
      }
      anotar(resultado('falhou', nome, msg, err && err.status === 403 ? 'ative a API desse serviço no seu projeto do Google Cloud (veja docs/GOOGLE.md)' : ''));
    }
  }
}

async function testarTempo(d, cidade, anotar) {
  const { textoDoDia } = require('./tempo');
  try {
    const tempo = d.criarTempo();
    // v0.114.0: um nome escrito pode ser de qualquer cidade; o lugar escolhido no "Meu dia" já vem pronto
    const p = await tempo.previsao(typeof cidade === 'string' ? await tempo.achar(cidade) : cidade);
    anotar(resultado('ok', 'Previsão do tempo', `${p.cidade} hoje: ${textoDoDia(p.hoje) || 'sem dados'}`));
  } catch (e) {
    const msg = (e && e.message) || 'falhou';
    anotar(resultado('falhou', 'Previsão do tempo', msg, e && e.status === 404 ? '' : 'o serviço é o api.open-meteo.com: tente de novo daqui a pouco'));
  }
}

// ---------------------------------------------------------------------------
// O aparelho: Termux:API, notificação, serviço de rotinas, ffmpeg e ImageMagick
// ---------------------------------------------------------------------------
function programa(nome, p, para, instalar) {
  if (!p || !p.encontrado) return resultado('pulado', nome, `não instalado (${para})`, instalar);
  if (p.funciona) return resultado('ok', nome, `abre (versão ${p.versao || '?'})`);
  return resultado('falhou', nome, `instalado, mas não abre: ${p.erro || 'erro'}`, p.dica || instalar);
}

async function testarAparelho(d, o, anotar) {
  let m;
  try { m = await d.checarMidia(); } catch { m = null; }
  const t = (m && m.termuxApi) || { termux: false };
  if (!t.termux) anotar(resultado('pulado', 'Termux:API', 'não é o Termux (só conta no celular)'));
  else if (!t.pacote) anotar(resultado('falhou', 'Termux:API', 'o pacote termux-api não está instalado', 'rode: pkg install termux-api (e instale o app Termux:API, da mesma loja de onde veio o Termux)'));
  else if (!t.app) anotar(resultado('falhou', 'Termux:API', 'o app Termux:API não respondeu', 'instale o app Termux:API (da mesma loja de onde veio o Termux) e abra-o uma vez'));
  else anotar(resultado('ok', 'Termux:API', 'o app respondeu'));

  if (!o.notificar) {
    anotar(resultado('pulado', 'Notificação', 'não testada', o.dicaNotificar || 'para mandar uma de teste: gemini-code testar --notificar'));
  } else {
    let r;
    try { r = await d.notificar('gemini-code: teste', 'Se você está vendo isto, as notificações do gemini-code funcionam.'); } catch { r = 'indisponível'; }
    anotar(r === 'enviada' ? resultado('ok', 'Notificação', 'mandei uma de teste: confira se ela apareceu')
      : resultado('falhou', 'Notificação', 'não deu para mandar', d.plataforma === 'android'
        ? 'instale o app Termux:API e deixe ele mostrar notificações (Configurações > Apps > Termux:API > Notificações)'
        : d.plataforma === 'linux' ? 'instale o notify-send (o pacote libnotify)' : 'este sistema não tem como mandar notificação por aqui'));
  }

  let e;
  try { e = d.estadoRotinas() || { rodando: false }; } catch { e = { rodando: false }; }
  let ativas;
  try { ativas = Number(d.rotinasAtivas()) || 0; } catch { ativas = 0; }
  const nRotinas = plural(ativas, 'rotina ativa', 'rotinas ativas');
  if (e.rodando) anotar(resultado('ok', 'Serviço de rotinas', ativas ? `ligado (${nRotinas})` : 'ligado'));
  else if (!ativas) anotar(resultado('pulado', 'Serviço de rotinas', 'desligado (você não tem rotinas ativas: tudo bem)'));
  else {
    anotar(resultado('aviso', 'Serviço de rotinas', `desligado, com ${nRotinas}: os lembretes, os avisos do "Meu dia" e as automações não tocam`,
      'ligue com: gemini-code routines ligar (e, para ele ligar sozinho junto com o aparelho: gemini-code routines boot)'));
  }

  if (m) {
    anotar(programa('ffmpeg', m.ffmpeg, 'para editar vídeo e música', 'rode: pkg install ffmpeg'));
    anotar(programa('ImageMagick', m.imagemagick, 'para editar fotos', 'rode: pkg install imagemagick'));
  }
}

// v0.79.0: o navegador dos prints (a IA manda print do site e usa o navegador): abre de verdade e tira um print de
// teste (src/printSite.js testarNavegador). Nada sai do aparelho e nada é gravado.
async function testarNavegador(d, anotar) {
  const NOME = 'Navegador dos prints';
  let r;
  try {
    r = await d.testarNavegador();
  } catch (e) {
    anotar(resultado('falhou', NOME, `instalado, mas não abriu: ${limpo((e && e.message) || 'erro', 160)}`,
      d.plataforma === 'android' ? 'atualize e reinstale: pkg upgrade && pkg install chromium (ou aponte outro com: gemini-code config set-navegador-path CAMINHO)'
        : 'reinstale o Chrome/Chromium (ou aponte outro com: gemini-code config set-navegador-path CAMINHO)'));
    return;
  }
  if (!r || !r.encontrado) {
    if (r && r.configurado) anotar(resultado('falhou', NOME, 'o navegador configurado não existe', 'corrija com: gemini-code config set-navegador-path CAMINHO'));
    else {
      anotar(resultado('pulado', NOME, 'não instalado (para a IA mandar print do site e usar o navegador)',
        d.plataforma === 'android' ? 'rode: pkg install x11-repo && pkg install chromium' : 'instale o Chrome ou o Chromium'));
    }
    return;
  }
  const versao = limpo(r.versao || '', 60).replace(/^(?:Headless)?(Chrome|Chromium)\//, '$1 ');
  anotar(resultado('ok', NOME, `abriu e tirou um print de teste${versao ? ` (${versao})` : ''}`));
}

const ENDERECO_204_HTTPS = 'https://www.google.com/generate_204';

// v0.74.0: a criptografia. No celular, o Android cifra os arquivos de todos os apps (o Termux também) quando o
// aparelho tem bloqueio de tela; a chave do Gemini pode, além disso, ficar cifrada com a sua chave de segurança.
async function testarCriptografia(d, cfg, anotar) {
  if (d.plataforma === 'android') {
    let estado;
    try { estado = String((await d.lerPropriedade('ro.crypto.state')) || '').trim(); } catch { estado = ''; }
    if (estado === 'encrypted') anotar(resultado('ok', 'Criptografia do celular', 'ligada: o Android cifra os arquivos, inclusive os do Termux'));
    else if (estado === 'unencrypted') {
      anotar(resultado('aviso', 'Criptografia do celular', 'desligada: os arquivos do celular não estão cifrados', 'ponha uma senha ou PIN no bloqueio de tela (Configurações > Segurança)'));
    } else anotar(resultado('pulado', 'Criptografia do celular', 'o Android não disse'));
  }
  const c = cfg || {};
  if (c.apiKeyLocked) anotar(resultado('ok', 'Chave guardada', 'cifrada com a sua chave de segurança'));
  else if (c.apiKey) {
    anotar(resultado('aviso', 'Chave guardada', 'sem senha (a IA não lê esse arquivo, e só o Termux abre a pasta)', 'para cifrar com uma senha: gemini-code config set-passphrase'));
  }
  // v0.75.0: o cofre de segredos (as chaves dos projetos: MongoDB, APIs, bancos) — só o estado, nunca um nome ou valor
  let ec;
  try { ec = typeof d.estadoCofre === 'function' ? d.estadoCofre() : null; } catch { ec = null; }
  if (ec && ec.existe) {
    const quantas = Number.isInteger(ec.total) && ec.total > 0 ? ` (${ec.total} ${ec.total > 1 ? 'chaves' : 'chave'})` : '';
    if (ec.danificado) anotar(resultado('falhou', 'Cofre de segredos', 'danificado: nada foi mudado nele', 'veja com: gemini-code segredos'));
    else if (ec.modo === 'senha') anotar(resultado('ok', 'Cofre de segredos', `cifrado e protegido pela sua chave de segurança${quantas}`));
    else anotar(resultado('aviso', 'Cofre de segredos', `cifrado com a chave deste aparelho${quantas}: protege o arquivo copiado, não o celular destravado`, 'para proteger com senha: gemini-code config set-passphrase'));
  }
}

async function testarInternet(d, anotar) {
  let r = await d.testarPortal({ prazoMs: 8000 });
  if (r.resultado === 'sem-internet') {
    // o teste do Android (http, gstatic) pode estar bloqueado só nesta rede: um segundo endereço fixo, por https
    try {
      const x = await d.fetchFn(ENDERECO_204_HTTPS, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      try { await x.body?.cancel?.(); } catch { /* sem corpo */ }
      r = { resultado: x.status === 204 ? 'ok' : 'alterada' };
    } catch { /* sem internet mesmo */ }
  }
  if (r.resultado === 'ok') anotar(resultado('ok', 'Internet', 'funcionando'));
  else if (r.resultado === 'portal') anotar(resultado('aviso', 'Internet', `o Wi-Fi está pedindo login${r.destino ? ` (${r.destino})` : ''}`, 'abra o navegador e entre no Wi-Fi, ou use os dados móveis'));
  else if (r.resultado === 'alterada') anotar(resultado('aviso', 'Internet', 'a rede respondeu diferente do normal (um Wi-Fi que pede login, ou um filtro no caminho)', 'se algo abaixo falhar, tente pelos dados móveis'));
  else anotar(resultado('falhou', 'Internet', 'sem internet agora', 'confira o Wi-Fi ou os dados móveis e teste de novo'));
}

// ---------------------------------------------------------------------------
// Tudo
// ---------------------------------------------------------------------------
function padroes() {
  return {
    loadConfig: () => require('./config').loadConfig(),
    fetchFn: (...a) => fetch(...a),
    agora: () => Date.now(),
    testarPortal: (o) => require('./protecao/rede').testarPortal(o),
    modeloUltra: (cfg, o) => require('./ultra').modeloUltra(cfg, o),
    contaGoogle: () => require('./google/conta').criarConta(),
    criarApiGoogle: (conta) => require('./google/servicos').criarApi(conta),
    criarTempo: () => require('./tempo').criarTempo(),
    checarMidia: () => require('./diagnosticoMidia').checarMidia(),
    notificar: (titulo, texto) => require('./routineRunner').notificarSistema(titulo, texto),
    estadoRotinas: () => require('./servicoRotinas').estado(),
    rotinasAtivas: () => require('./routines').createRoutineStore().list({ status: 'ativa' }).length,
    estadoCofre: () => require('./cofre').padrao().estado(),
    testarNavegador: () => require('./printSite').testarNavegador(),
    // o programa do sistema (nunca um achado no PATH), com prazo, sem shell
    lerPropriedade: (nome) => new Promise((ok) => {
      require('child_process').execFile(require('./fusoHorario').GETPROP, [String(nome)], { encoding: 'utf8', timeout: 1500 }, (e, saida) => ok(e ? '' : String(saida || '')));
    }),
    plataforma: process.platform,
    aoTestar: () => {},
    // o prazo de cada etapa (as de rede também têm o prazo de cada pedido, menor)
    // o navegador: o Chromium de um celular pode levar uns 20 s para abrir da primeira vez
    // as outras IAs: todas ao mesmo tempo, cada pedido com 15 s (src/ias.js)
    prazos: { internet: 15000, gemini: 3 * PRAZO_GERAR_MS + PRAZO_MS, ias: 40000, google: 120000, tempo: 30000, aparelho: 30000, navegador: 60000, cripto: 5000 },
  };
}

/**
 * Uma etapa com prazo: o que ela anotar depois do prazo é ignorado (e o prazo vira uma linha "não terminou").
 * Um erro inesperado também vira uma linha (nunca derruba o resto).
 */
async function etapa(nome, ms, fn, anotar) {
  let aberta = true;
  const dentro = (r) => { if (aberta) anotar(r); };
  let timer;
  const prazo = new Promise((resolve) => { timer = setTimeout(() => resolve('prazo'), ms); });
  try {
    const fim = await Promise.race([
      Promise.resolve().then(() => fn(dentro)).then(() => 'fim', (e) => { dentro(resultado('falhou', nome, (e && e.message) || 'falhou')); return 'fim'; }),
      prazo,
    ]);
    if (fim === 'prazo') anotar(resultado('falhou', nome, `não terminou em ${Math.max(1, Math.round(ms / 1000))} s`));
  } finally {
    aberta = false;
    clearTimeout(timer);
  }
}

/**
 * Testa tudo, na ordem; `aoTestar(r)` recebe cada linha assim que ela sai (para mostrar aos poucos).
 * @param {{ gerar?: boolean, ultra?: boolean, notificar?: boolean, cidade?: string | { nome, lat, lon }, dicaNotificar?: string, dicaUltra?: string }} opcoes
 * @returns {Promise<Array<{ estado, nome, texto, dica? }>>}
 */
async function testarTudo(opcoes = {}, deps = {}) {
  const o = {
    gerar: opcoes.gerar !== false, ultra: opcoes.ultra === true, notificar: opcoes.notificar === true,
    cidade: require('./tempo').lerLugar(opcoes.cidade) || (typeof opcoes.cidade === 'string' && opcoes.cidade.trim().slice(0, 60)) || CIDADE_PADRAO,
    // as dicas de "não testado" na página (lá são caixas para marcar, não opções do comando)
    ...(typeof opcoes.dicaNotificar === 'string' ? { dicaNotificar: opcoes.dicaNotificar } : {}),
    ...(typeof opcoes.dicaUltra === 'string' ? { dicaUltra: opcoes.dicaUltra } : {}),
  };
  const d = { ...padroes(), ...deps };
  const cfg = d.cfg || d.loadConfig();
  const lista = [];
  const anotar = (r) => { lista.push(r); try { d.aoTestar(r); } catch { /* quem mostra não derruba o teste */ } };

  const prazo = (nome) => Number((d.prazos || {})[nome]) || padroes().prazos[nome];

  await etapa('Internet', prazo('internet'), (a) => testarInternet(d, a), anotar);
  if (lista[lista.length - 1].estado === 'falhou') {
    anotar(resultado('pulado', 'Chave do Gemini', 'sem internet'));
    for (const r of outrasIasSemInternet(cfg)) anotar(r);
    for (const nome of ['Google', 'Previsão do tempo']) anotar(resultado('pulado', nome, 'sem internet'));
  } else {
    await etapa('Gemini', prazo('gemini'), (a) => testarGemini(d, cfg, o, a), anotar);
    await etapa('Outras IAs', prazo('ias'), (a) => testarOutrasIas(d, cfg, a), anotar);
    await etapa('Google', prazo('google'), (a) => testarGoogle(d, a), anotar);
    await etapa('Previsão do tempo', prazo('tempo'), (a) => testarTempo(d, o.cidade, a), anotar);
  }
  await etapa('Aparelho', prazo('aparelho'), (a) => testarAparelho(d, o, a), anotar);
  await etapa('Navegador dos prints', prazo('navegador'), (a) => testarNavegador(d, a), anotar);
  await etapa('Criptografia', prazo('cripto'), (a) => testarCriptografia(d, cfg, a), anotar);
  return lista;
}

/** Uma linha para o terminal (`cor(estado, texto)` pinta o ícone). */
function formatar(r, { cor = (_e, t) => t } = {}) {
  const primeira = `${cor(r.estado, ICONES[r.estado] || '?')} ${r.nome}: ${r.texto}`;
  return r.dica ? `${primeira}\n    → ${r.dica}` : primeira;
}

/** "Resumo: 8 funcionando, 1 com aviso, 1 com problema, 2 não testados." */
function resumo(lista) {
  const n = (e) => lista.filter((r) => r.estado === e).length;
  const partes = [`${n('ok')} funcionando`];
  if (n('aviso')) partes.push(`${n('aviso')} com aviso`);
  if (n('falhou')) partes.push(`${n('falhou')} com problema`);
  if (n('pulado')) partes.push(`${n('pulado')} não testado${n('pulado') === 1 ? '' : 's'}`);
  return `Resumo: ${partes.join(', ')}.`;
}

module.exports = {
  API_GEMINI, PEDIDO, CIDADE_PADRAO, ESTADOS, ICONES, NOME_MODELO, SERVICOS_GOOGLE,
  semSegredos, limpo, usaGemini, pedirGemini, erroDoGemini, testarTudo, formatar, resumo,
};
