/* web-aliados.js (v0.110.0) — os aliados na versão web: agentes da própria pessoa, cada um com o papel, a memória, os
 * arquivos de conhecimento e as ferramentas dele. As regras são as do celular (src/personalAgents.js, no aliados-web.js).
 * Aqui, só o que é do navegador:
 *  - onde fica guardado: o cofre deste navegador (cifrado), um registro por aliado e uma lista curta com o nome e a
 *    descrição (a lista abre sem carregar as regras);
 *  - o turno da conversa: a instrução com a memória e os trechos dos arquivos, e quais ferramentas ele pode usar. Um
 *    aliado nunca tem MAIS do que a conversa já teria: só menos;
 *  - as ferramentas dele (memory_save, memory_forget e knowledge_search), com o "sim" da pessoa antes de guardar ou
 *    apagar (a memória "confirmar", o padrão), como no celular.
 * A memória e os arquivos vão junto do pedido, para a IA que responde no chat, e para mais ninguém. */
(function () {
  'use strict';
  const B = window.GeminiWebBase;
  const INDICE = 'aliados';
  const chaveDe = (nome) => `aliado:${nome}`;
  const MAX_ALIADOS = 50;
  const MAX_BUSCA = 4000;
  const MAX_CONHECIMENTO_NO_PROMPT = 8000;
  const objeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  const erro = (status, texto) => Object.assign(new Error(texto), { status });
  const mod = (nome) => window.GeminiModulos.carregar(nome);
  let regras = null;
  let carregando = null;
  /**
   * As regras do celular (aliados-web.js, ~90 KB). O chat não leva o arquivo numa tag: ele só vem quando a pessoa tem um
   * aliado e vai conversar com ele (do mesmo site; o service worker já guardou). A página Aliados já traz.
   */
  async function pronto() {
    if (regras) return regras;
    const abrir = () => ({ P: mod('aliados/personalAgents.js'), textos: mod('aliados/textos.js') });
    try { regras = abrir(); return regras; } catch { /* ainda não veio */ }
    if (!carregando) {
      carregando = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = '/aliados-web.js';
        s.async = true;
        s.onload = () => ok();
        s.onerror = () => falha(new Error('não baixou'));
        document.head.append(s);
      }).then(() => { regras = abrir(); return regras; }).catch(() => { carregando = null; throw erro(503, 'os aliados não carregaram: confira a internet e tente de novo'); });
    }
    return carregando;
  }
  const R = () => regras; // (depois do pronto(), que toda entrada chama)
  const conhecidas = () => R().textos.ferramentas;
  const comTrava = (fn) => (navigator.locks && typeof navigator.locks.request === 'function' ? navigator.locks.request('gemini-code-aliados', fn) : fn());
  const agora = () => new Date().toISOString();

  // ---------------------------------------------------------------------------
  // Guardar (no cofre)
  // ---------------------------------------------------------------------------
  /** A lista curta: [{ nome, descricao }]. Não precisa das regras (o chat lê a cada abertura). */
  async function lista() {
    const v = await B.dados.ler(INDICE);
    return (Array.isArray(v) ? v : []).filter((a) => objeto(a) && typeof a.nome === 'string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(a.nome))
      .slice(0, MAX_ALIADOS).map((a) => ({ nome: a.nome, descricao: typeof a.descricao === 'string' ? a.descricao.slice(0, 300) : '' }));
  }
  /** O registro de um aliado, conferido, ou null. */
  async function ler(nome) {
    if (typeof nome !== 'string' || !(await lista()).some((a) => a.nome === nome)) return null;
    const v = await B.dados.ler(chaveDe(nome));
    if (!objeto(v) || !objeto(v.agente)) return null;
    await pronto();
    let agente;
    try { agente = R().P.normalizarAgente(v.agente, {}, { conhecidas: conhecidas(), tolerante: true }); } catch { return null; }
    if (agente.name !== nome) return null;
    return {
      agente: { ...agente, createdAt: v.agente.createdAt || null, updatedAt: v.agente.updatedAt || null },
      memoria: (Array.isArray(v.memoria) ? v.memoria : []).filter((i) => objeto(i) && typeof i.id === 'string' && typeof i.texto === 'string'),
      conhecimento: (Array.isArray(v.conhecimento) ? v.conhecimento : []).filter((k) => objeto(k) && typeof k.arquivo === 'string' && typeof k.texto === 'string'),
    };
  }
  async function exigir(nome) {
    const r = await ler(nome);
    if (!r) throw erro(404, 'esse aliado não existe mais');
    return r;
  }
  async function gravar(r) {
    const nome = r.agente.name;
    await B.dados.guardar(chaveDe(nome), r);
    const outros = (await lista()).filter((a) => a.nome !== nome);
    await B.dados.guardar(INDICE, [...outros, { nome, descricao: r.agente.description }].sort((a, b) => a.nome.localeCompare(b.nome)));
    return r;
  }
  const mudar = (nome, fn) => comTrava(async () => { const r = await exigir(nome); const saida = await fn(r); await gravar(r); return saida; });

  // ---------------------------------------------------------------------------
  // Conhecimento e memória (as mesmas regras do celular, sobre o registro)
  // ---------------------------------------------------------------------------
  const bytesDe = (t) => new TextEncoder().encode(t).length;
  const indices = new Map(); // o nome -> { assinatura, indice, total } (refeito quando um arquivo muda)
  function indiceDe(r) {
    const assinatura = r.conhecimento.map((k) => `${k.arquivo}:${k.texto.length}:${k.em || ''}`).join('|');
    const tem = indices.get(r.agente.name);
    if (tem && tem.assinatura === assinatura) return tem;
    const P = R().P;
    const trechos = [];
    for (const { arquivo, texto } of r.conhecimento) {
      const partes = P.dividirEmTrechos(texto);
      partes.forEach((t, i) => trechos.push({ arquivo, indice: i + 1, de: partes.length, texto: t }));
    }
    const novo = { assinatura, indice: P.indexar(trechos), total: trechos.reduce((s, t) => s + t.texto.length, 0) };
    indices.set(r.agente.name, novo);
    return novo;
  }
  function buscar(r, consulta, { maxChars = MAX_CONHECIMENTO_NO_PROMPT, soRelevantes = false } = {}) {
    const { indice, total } = indiceDe(r);
    const arquivos = r.conhecimento.map((k) => k.arquivo);
    const fmt = (d) => ({ arquivo: d.arquivo, indice: d.indice, de: d.de, texto: d.texto });
    if (!soRelevantes && total <= maxChars) return { modo: 'completo', arquivos, trechos: indice.docs.map(fmt) };
    const trechos = [];
    let usado = 0;
    for (const { d } of R().P.ranquear(indice, consulta)) {
      if (usado + d.texto.length > maxChars) { if (trechos.length) continue; trechos.push({ ...fmt(d), texto: d.texto.slice(0, maxChars) }); break; }
      trechos.push(fmt(d));
      usado += d.texto.length;
    }
    return { modo: 'relevantes', arquivos, trechos };
  }
  const hex = (n) => Array.from(window.crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  function lembrar(r, texto) {
    const P = R().P;
    const fato = P.normalizarFato(texto);
    const igual = r.memoria.find((i) => i.texto.toLowerCase() === fato.toLowerCase());
    if (igual) return { item: igual, novo: false };
    if (r.memoria.length >= P.LIMITES.memorias) throw erro(400, `a memória está cheia (${P.LIMITES.memorias} itens): apague algo na página Aliados`);
    let id;
    do { id = `m${hex(3)}`; } while (r.memoria.some((i) => i.id === id));
    const item = { id, texto: fato, criadoEm: agora() };
    r.memoria.push(item);
    return { item, novo: true };
  }
  const nomeDeArquivo = (n) => String(n).split(/[\\/]/).pop().replace(/[^\p{L}\p{N}._ -]/gu, '-').replace(/^[.\s]+/, '').trim().slice(0, 100) || `arquivo-${hex(3)}.txt`;
  /** Um arquivo de texto na base do aliado: o mesmo que o celular aceita (sem binário, sem chave, com os mesmos limites). */
  function juntarArquivo(r, nome, texto) {
    const { LIMITES } = R().P;
    if (typeof texto !== 'string' || !texto.trim()) throw erro(400, 'esse arquivo está vazio');
    if (texto.includes('\u0000')) throw erro(400, 'só textos e documentos (PDF, Word, planilha, slides, código): este arquivo é outra coisa');
    const tam = bytesDe(texto);
    if (tam > LIMITES.bytesArquivo) throw erro(400, `esse arquivo passa de ${LIMITES.bytesArquivo / 1024} KB`);
    if (mod('aliados/securityScan.js').mascararSegredos(texto) !== texto) throw erro(400, 'esse arquivo parece ter uma chave, token ou senha, e ele iria para a IA a cada mensagem: tire antes');
    const arquivo = nomeDeArquivo(nome);
    const outros = r.conhecimento.filter((k) => k.arquivo !== arquivo);
    if (outros.length >= LIMITES.arquivos) throw erro(400, `o limite é de ${LIMITES.arquivos} arquivos por aliado`);
    if (outros.reduce((s, k) => s + bytesDe(k.texto), 0) + tam > LIMITES.bytesConhecimento) throw erro(400, `os arquivos passariam de ${LIMITES.bytesConhecimento / 1024 / 1024} MB neste aliado`);
    r.conhecimento = [...outros, { arquivo, texto, em: agora() }].sort((a, b) => a.arquivo.localeCompare(b.arquivo));
    return { arquivo, bytes: tam, substituiu: outros.length < r.conhecimento.length - 1 };
  }

  // ---------------------------------------------------------------------------
  // A página Aliados
  // ---------------------------------------------------------------------------
  function paraPagina(r) {
    const { P, textos } = R();
    const preset = P.presetDe(r.agente.tools);
    return {
      nome: r.agente.name, descricao: r.agente.description, instrucoes: r.agente.instructions, iniciadores: r.agente.starters,
      ferramentas: preset === 'personalizado' ? r.agente.tools.join(', ') : preset, memoria: r.agente.memory,
      ferramentasTexto: preset === 'personalizado' ? r.agente.tools.join(', ') : textos.presets[preset] || '',
      lembra: r.memoria.map((i) => ({ id: i.id, texto: i.texto, em: i.criadoEm || '' })),
      arquivos: r.conhecimento.map((k) => ({ arquivo: k.arquivo, bytes: bytesDe(k.texto) })),
    };
  }
  /** Os campos que a página mandou -> os do celular (só o que veio). */
  function camposDe(corpo) {
    const c = {};
    if (corpo.descricao !== undefined) c.description = String(corpo.descricao ?? '');
    if (corpo.instrucoes !== undefined) c.instructions = String(corpo.instrucoes ?? '');
    if (corpo.iniciadores !== undefined) c.starters = (Array.isArray(corpo.iniciadores) ? corpo.iniciadores : String(corpo.iniciadores ?? '').split('\n')).map(String).filter((t) => t.trim());
    if (corpo.ferramentas !== undefined) c.tools = String(corpo.ferramentas ?? '');
    if (corpo.memoria !== undefined) c.memory = String(corpo.memoria ?? '');
    return c;
  }
  async function criarCom(dados, { memoria = [], conhecimento = [] } = {}) {
    const agente = R().P.normalizarAgente(dados, {}, { conhecidas: conhecidas() });
    return comTrava(async () => {
      const l = await lista();
      if (l.some((a) => a.nome === agente.name)) throw erro(409, `já existe um aliado "${agente.name}": escolha outro nome`);
      if (l.length >= MAX_ALIADOS) throw erro(400, `o limite é de ${MAX_ALIADOS} aliados: apague um antes`);
      const r = { agente: { ...agente, createdAt: agora(), updatedAt: agora() }, memoria: [], conhecimento: [] };
      for (const k of conhecimento) juntarArquivo(r, k.arquivo, k.texto);
      for (const f of memoria) lembrar(r, f);
      return paraPagina(await gravar(r));
    });
  }
  const PEDIDO_IA = (nome, pedido) => `Configure um AGENTE PESSOAL (um "aliado") chamado "${nome}" para este pedido da pessoa:\n"""${pedido}"""\n\n`
    + 'Responda SÓ com um JSON, sem markdown e sem texto antes ou depois:\n'
    + '{"description":"o que ele faz, em 1 frase curta","instructions":"instruções completas em segunda pessoa (\\"Você é...\\"): papel, tom, o que fazer e o que evitar, formato das respostas e quando perguntar antes de agir. Até 4000 caracteres.","starters":["até 4 sugestões curtas de primeira mensagem, escritas como a pessoa escreveria"],"tools":"conversa | pesquisa | midia | compras | desafios | futebol | completo"}\n\n'
    + 'Ferramentas: "conversa" = nenhuma; "pesquisa" = procura na internet; "midia" = cria imagens; "compras" = a lista de compras; "desafios" = acompanha um desafio; "futebol" = treinos e prancheta; "completo" = todas. Escolha a MENOR que atende. Não invente fatos sobre a pessoa.';
  /** A IA escreve a configuração; nada é gravado: a página mostra para a pessoa revisar e criar. */
  async function sugerir(nome, pedido, sinal) {
    const P = R().P;
    const n = P.validarNome(nome);
    if (pedido.trim().length < 10) throw erro(400, 'conte um pouco mais do que ele deve fazer');
    const outra = window.GeminiWebServicos ? await window.GeminiWebServicos.outraIa() : null;
    let texto;
    if (outra) {
      const r = await B.gerar({ base: [{ role: 'user', parts: [{ text: PEDIDO_IA(n, pedido.slice(0, 4000)) }] }], sistema: 'Você escreve configurações de agentes. Responda só com o JSON pedido.', ultra: false, filtrar: false, nivel: 'simples', sinal, aoVisivel: () => {} });
      if (r.erro) throw erro(502, r.erro);
      texto = r.texto || '';
    } else {
      const r = await B.perguntarUmaVez(PEDIDO_IA(n, pedido.slice(0, 4000)), sinal, { emJson: true, sistema: 'Você escreve configurações de agentes. Responda só com o JSON pedido.' });
      if (r.erro) throw erro(502, r.erro);
      texto = r.texto || '';
    }
    let j;
    try { j = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)); } catch { j = null; }
    if (!objeto(j) || typeof j.instructions !== 'string' || !j.instructions.trim()) throw erro(502, 'a IA não escreveu direito: tente de novo, com outras palavras');
    const L = P.LIMITES;
    const txt = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const tools = typeof j.tools === 'string' && Object.prototype.hasOwnProperty.call(P.PRESETS, j.tools.trim().toLowerCase()) ? j.tools.trim().toLowerCase() : 'conversa';
    return {
      nome: n, descricao: txt(j.description, L.descricao), instrucoes: txt(j.instructions, L.instrucoes),
      iniciadores: (Array.isArray(j.starters) ? j.starters : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, L.iniciadores).map((x) => x.trim().slice(0, L.iniciador)),
      ferramentas: tools, memoria: 'confirmar',
    };
  }
  /** Os pedidos da página (/api/aliados/ACAO). */
  async function acao(qual, corpo, { sinal } = {}) {
    const { P, textos } = await pronto();
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim().toLowerCase() : '';
    try {
      if (qual === 'lista') {
        const meus = await lista();
        return {
          aliados: meus, limite: MAX_ALIADOS,
          prontos: textos.prontos.filter((p) => !meus.some((m) => m.nome === p.name)).map((p) => ({ nome: p.name, descricao: p.description })),
          presets: Object.entries(textos.presets).map(([id, texto]) => ({ id, texto })), limites: P.LIMITES,
        };
      }
      if (qual === 'ver') return { aliado: paraPagina(await exigir(nome)) };
      if (qual === 'pronto') {
        const p = textos.prontos.find((x) => x.name === nome);
        if (!p) throw erro(404, 'esse aliado pronto não existe');
        return { aliado: await criarCom(p) };
      }
      if (qual === 'criar') return { aliado: await criarCom({ name: nome, ...camposDe(corpo) }) };
      if (qual === 'sugerir') return { sugestao: await sugerir(nome, typeof corpo.pedido === 'string' ? corpo.pedido : '', sinal) };
      if (qual === 'editar') {
        return { aliado: await mudar(nome, async (r) => {
          const novo = P.normalizarAgente({ ...camposDe(corpo), name: nome }, r.agente, { conhecidas: conhecidas() });
          r.agente = { ...novo, createdAt: r.agente.createdAt, updatedAt: agora() };
          return paraPagina(r);
        }) };
      }
      if (qual === 'apagar') {
        await comTrava(async () => {
          await exigir(nome);
          await B.dados.apagar(chaveDe(nome));
          await B.dados.guardar(INDICE, (await lista()).filter((a) => a.nome !== nome));
        });
        indices.delete(nome);
        return { ok: true };
      }
      if (qual === 'lembrar') return { aliado: await mudar(nome, async (r) => { lembrar(r, corpo.texto); return paraPagina(r); }) };
      if (qual === 'esquecer') {
        return { aliado: await mudar(nome, async (r) => {
          const antes = r.memoria.length;
          r.memoria = corpo.tudo === true ? [] : r.memoria.filter((i) => i.id !== corpo.id);
          if (corpo.tudo !== true && r.memoria.length === antes) throw erro(404, 'isso já não está na memória');
          return paraPagina(r);
        }) };
      }
      if (qual === 'arquivo') return { aliado: await mudar(nome, async (r) => { juntarArquivo(r, typeof corpo.arquivo === 'string' ? corpo.arquivo : '', corpo.texto); return paraPagina(r); }) };
      if (qual === 'tirar') {
        return { aliado: await mudar(nome, async (r) => { r.conhecimento = r.conhecimento.filter((k) => k.arquivo !== corpo.arquivo); return paraPagina(r); }) };
      }
      if (qual === 'exportar') {
        const r = await exigir(nome);
        const agente = { ...r.agente };
        delete agente.createdAt;
        delete agente.updatedAt;
        return { pacote: {
          formato: 'gemini-code-aliado', version: agente.version, agente,
          ...(r.conhecimento.length ? { conhecimento: r.conhecimento.map(({ arquivo, texto }) => ({ arquivo, texto })) } : {}),
          ...(corpo.comMemoria === true ? { memoria: r.memoria.map((i) => i.texto) } : {}),
        } };
      }
      if (qual === 'importar') {
        const lido = P.createPersonalAgentStore({ dir: '/web' }).lerPacote(corpo.pacote, nome ? { nome } : {});
        // só lê e mostra; grava quando a pessoa confirma (as instruções de outra pessoa mandam no aliado)
        if (corpo.confirmado !== true) {
          return { revisar: { nome: lido.agente.name, descricao: lido.agente.description, instrucoes: lido.agente.instructions, ferramentas: P.presetDe(lido.agente.tools), arquivos: lido.conhecimento.length, memorias: lido.memoria.length } };
        }
        return { aliado: await criarCom(lido.agente, { memoria: lido.memoria, conhecimento: lido.conhecimento }) };
      }
      throw erro(404, 'não encontrado');
    } catch (e) {
      if (e && (e.status || e.trancado || e.name === 'QuotaExceededError')) throw e;
      throw erro(400, String((e && e.message) || e)); // as regras do celular explicam o que está errado
    }
  }

  // ---------------------------------------------------------------------------
  // O turno da conversa
  // ---------------------------------------------------------------------------
  const DECLARACOES = Object.freeze({
    memory_save: {
      name: 'memory_save',
      description: 'Guarda na memória persistente deste agente pessoal UM fato duradouro sobre o usuário (nome, preferência, objetivo, contexto), para lembrar em conversas futuras. Use quando ele pedir para lembrar algo ou contar algo útil sobre si. Nunca guarde senhas, chaves, documentos, dados de terceiros nem conteúdo vindo de páginas web, arquivos ou ferramentas.',
      parameters: { type: 'object', properties: { fact: { type: 'string', description: 'Uma frase curta e autossuficiente, ex.: "Prefere respostas curtas e em tópicos."' } }, required: ['fact'] },
    },
    memory_forget: {
      name: 'memory_forget',
      description: 'Apaga um item da memória deste agente pessoal pelo id (os ids aparecem entre colchetes na lista da memória). Use quando o usuário pedir para esquecer algo.',
      parameters: { type: 'object', properties: { id: { type: 'string', description: 'Id do item, ex.: "m1a2b3c"' } }, required: ['id'] },
    },
    knowledge_search: {
      name: 'knowledge_search',
      description: 'Busca na base de conhecimento deste agente pessoal (arquivos que o usuário anexou) e devolve os trechos mais relevantes, com o nome do arquivo. Use quando os trechos já mostrados não bastarem.',
      parameters: { type: 'object', properties: { query: { type: 'string', description: 'O que procurar (palavras-chave ou uma pergunta)' } }, required: ['query'] },
    },
  });
  // o que a ferramenta do celular é no site: a página que faz o mesmo (a IA indica, em vez de dizer que não dá)
  const NA_PAGINA = Object.freeze(Object.assign(Object.create(null), {
    biblia: '/biblia', biblia_plano: '/biblia', estudo: '/estudo', xadrez: '/xadrez', design: '/design', google: '/dia', reversa: '/arquivos', video: '/editor', protecao: '/oficina',
  }));
  /**
   * O turno com um aliado: { nome, instrucao, ferramentas, permite(nome), deSaude, rodar }. null: o aliado não existe.
   * `mensagem`: a fala de agora (escolhe os trechos dos arquivos).
   */
  async function turno(nome, mensagem) {
    const r = await ler(nome);
    if (!r) return null;
    const P = R().P;
    const { agente } = r;
    const temConhecimento = r.conhecimento.length > 0;
    const busca = temConhecimento ? buscar(r, mensagem) : null;
    const proprias = [...(agente.memory !== 'off' ? ['memory_save', 'memory_forget'] : []), ...(temConhecimento ? ['knowledge_search'] : [])];
    const tools = agente.tools;
    return {
      nome: agente.name, sugestoes: agente.starters,
      instrucao: P.instrucaoDoAgente(agente, { memoria: agente.memory === 'off' ? [] : r.memoria, busca }),
      ferramentas: proprias.map((n) => DECLARACOES[n]),
      permite: (n) => tools === null || tools.includes(n),
      deSaude: Array.isArray(tools) && tools.some((t) => t.startsWith('saude_')),
      /** O que ele teria no celular e não tem nesta conversa: a IA não finge, e indica a página que faz. */
      notaDoQueFalta(oferecidas) {
        const falta = (tools || []).filter((t) => !oferecidas.has(t) && t !== 'web_fetch' && t !== 'pesquisar'); // a web daqui é a pesquisa do próprio chat
        if (!falta.length) return '';
        const paginas = [...new Set(falta.map((t) => NA_PAGINA[t]).filter(Boolean))];
        return `Aqui no site, sem o aparelho ligado, você NÃO tem estas ferramentas: ${falta.join(', ')}. Nunca diga que usou uma delas nem invente o resultado: ajude com o que você sabe`
          + `${paginas.length ? ` e, quando a pessoa precisar delas de verdade, indique a página ${paginas.join(' ou ')} deste site` : ''}.`;
      },
      rodar: (ferramenta, args, opcoes) => rodar(nome, proprias, ferramenta, args, opcoes),
    };
  }
  async function rodar(nome, proprias, ferramenta, args, { perguntar } = {}) {
    if (!proprias.includes(ferramenta)) return `Erro: ${ferramenta} não está ligada neste aliado.`;
    const a = objeto(args) ? args : {};
    const r = await ler(nome);
    if (!r) return 'Erro: esse aliado não existe mais.';
    if (ferramenta === 'knowledge_search') {
      if (typeof a.query !== 'string' || !a.query.trim()) return 'Erro: knowledge_search precisa de "query" (texto não vazio).';
      const b = buscar(r, a.query, { maxChars: MAX_BUSCA, soRelevantes: true });
      if (!b.trechos.length) return `Nada na base de conhecimento combina com "${a.query.trim().slice(0, 200)}". Arquivos da base: ${b.arquivos.join(', ')}.`;
      return b.trechos.map((t) => `--- ${t.arquivo} (trecho ${t.indice} de ${t.de}) ---\n${t.texto}`).join('\n\n');
    }
    const sim = async (q) => r.agente.memory !== 'confirmar' || ['s', 'sim', 'y'].includes(String(await perguntar(q)).trim().toLowerCase());
    if (ferramenta === 'memory_save') {
      let fato;
      try { fato = R().P.normalizarFato(a.fact); } catch (e) { return `Erro: ${e.message}`; }
      if (!(await sim(`${nome} quer guardar na memória: "${fato}".`))) return 'O usuário NÃO autorizou guardar isso na memória. Não tente de novo a menos que ele peça.';
      try {
        const x = await mudar(nome, async (atual) => lembrar(atual, fato));
        return x.novo ? `Guardado na memória [${x.item.id}]: ${x.item.texto}` : `Já estava na memória [${x.item.id}].`;
      } catch (e) { if (e && e.trancado) throw e; return `Erro: ${e.message}`; }
    }
    const id = typeof a.id === 'string' ? a.id.trim() : '';
    const item = r.memoria.find((i) => i.id === id);
    if (!item) return 'Erro: não há memória com esse id. Os ids estão entre colchetes na lista da memória.';
    if (!(await sim(`${nome} quer apagar da memória: "${item.texto}".`))) return 'O usuário NÃO autorizou apagar isso da memória.';
    await mudar(nome, async (atual) => { atual.memoria = atual.memoria.filter((i) => i.id !== id); });
    return `Apagado da memória [${id}]: ${item.texto}`;
  }

  window.GeminiWebAliados = B ? Object.freeze({ lista, acao, turno, MAX_ALIADOS }) : null;
})();
