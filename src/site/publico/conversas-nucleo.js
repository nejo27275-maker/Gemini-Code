/* conversas-nucleo.js (v0.88.0) — o que as conversas guardadas têm de igual no celular e na versão web: o título de
 * uma conversa nova, o corte de uma conversa grande demais, a entrada da lista (com a prévia e a busca), as mais antigas
 * que saem quando passam do limite, o que a página mostra de um histórico (paraExibicao) e o Markdown de exportar.
 * Antes ficava em src/conversas.js e em src/site/servidor.js; agora o mesmo código roda no Node (o site do celular, que
 * guarda em ~/.gemini-code/conversas) e no navegador (src/web/publico/web-api.js, que guarda cifrado no IndexedDB).
 * Puro, sem DOM e sem disco. Depende só dos núcleos do "Melhorar o pedido" e da segurança da conversa. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./melhorar-nucleo'), require('./seguranca-nucleo'));
  else raiz.GeminiConversas = fabrica(raiz.GeminiMelhorar, raiz.GeminiSeguranca);
})(globalThis, function (Mel, Seg) {
  'use strict';

  const ID_OK = /^c_[a-z0-9]{6,12}_[a-f0-9]{8}$/;
  const MAX_CONVERSAS = 1000;
  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_TITULO = 80;
  const MAX_MIDIAS_POR_RESPOSTA = 20; // v0.96.0: os cartões de mídia de uma resposta do agente (paraExibicao midiaDe)
  const AVISO_CORTE = '[...histórico do meio da conversa foi omitido para caber: as primeiras mensagens ficaram de fora]';
  // as respostas que pararam (as mesmas de src/agent.js: conferido em teste)
  const AVISO_INTERROMPIDO = '(interrompido por você)';
  const AVISO_ERRO = '(parou por um erro)';

  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto vindo de
  // um arquivo estragado dava "[object Object]", ou quebrava a lista inteira com o erro interno do V8)
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  // o mesmo que src/ui/textoSeguro.js semControlesInvisiveis: sem C1 e sem os que reordenam o texto (bidi)
  const semControlesInvisiveis = (t) => comoTexto(t).replace(/[\u0080-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
  // numa linha só (título, nome): também sem os controles C0 (o ESC de uma sequência de terminal, o NUL, o BEL)
  // eslint-disable-next-line no-control-regex
  const C0 = /[\u0000-\u001f\u007f]/g;
  const limpar = (t, max) => semControlesInvisiveis(t).replace(C0, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const semAcento = (t) => comoTexto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /** O título de uma conversa nova: a primeira mensagem, cortada numa palavra. */
  function tituloDe(texto) {
    const t = limpar(texto, 400);
    if (!t) return 'Conversa';
    if (t.length <= 60) return t;
    const corte = t.slice(0, 60);
    const espaco = corte.lastIndexOf(' ');
    return `${(espaco > 30 ? corte.slice(0, espaco) : corte).replace(/[\s,.;:!?-]+$/, '')}…`;
  }

  // v0.112.0: a busca na internet feita antes da IA (src/pesquisa/antes.js) vai no mesmo texto, depois da fala da pessoa: é
  // texto de terceiros, e não aparece como se ela tivesse escrito
  const MARCA_BUSCA = '\n\n[PESQUISA NA INTERNET: ';
  const FIM_BUSCA = '[fim da pesquisa]';
  // v0.116.0: no site do aparelho, o documento que a pessoa mandou vai no mesmo texto, depois da fala (a MARCA do documento-nucleo.js)
  const MARCA_DOCUMENTO = '\n\n[DOCUMENTO: ';
  /** @returns {{ fala: string, busca: string }} */
  function separarBusca(texto) {
    const t = comoTexto(texto);
    const i = t.indexOf(MARCA_BUSCA);
    return i < 0 || !t.includes(FIM_BUSCA, i) ? { fala: t, busca: '' } : { fala: t.slice(0, i), busca: t.slice(i + 2) };
  }

  const historicoOk = (h) => Array.isArray(h) && h.every((m) => m && typeof m === 'object' && ['user', 'model'].includes(m.role) && Array.isArray(m.parts));

  /** O que a pessoa escreveu (o texto das mensagens dela), para a prévia e a busca. */
  function falasDaPessoa(historico) {
    const out = [];
    for (const m of historico) {
      if (m.role !== 'user' || m.parts.some((p) => p && p.functionResponse)) continue;
      // v0.74.0: só o que a pessoa escreveu (o pedido melhorado que foi junto para a IA fica de fora)
      const t = Mel.separar(separarBusca(m.parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join(' ')).fala.split(MARCA_DOCUMENTO)[0]).original;
      if (t.trim() && !t.startsWith('[')) out.push(t);
    }
    return out;
  }

  /**
   * v0.107.0: as mensagens do último turno de um histórico (da fala da pessoa que começa com `texto` até o fim), para
   * juntar a uma conversa que outro programa mudou enquanto a resposta vinha. Sem achar a fala (ou sem `texto`), vale a
   * última fala da pessoa; null se não há nenhuma.
   */
  const ehFala = (m) => Boolean(m) && m.role === 'user' && !m.parts.some((p) => p && p.functionResponse);
  function mensagensDoTurno(historico, texto = '') {
    const alvo = comoTexto(texto);
    if (!historicoOk(historico)) return null;
    let ultima = -1;
    for (let i = historico.length - 1; i >= 0; i--) {
      const m = historico[i];
      if (!ehFala(m)) continue;
      if (ultima < 0) ultima = i;
      if (!alvo || m.parts.some((p) => p && typeof p.text === 'string' && p.text.startsWith(alvo))) return historico.slice(i);
    }
    return ultima >= 0 ? historico.slice(ultima) : null;
  }

  /**
   * v0.107.0: dois programas continuaram a mesma conversa (o site e o widget): o histórico que está no disco, com o que é
   * só de quem vai gravar no fim. As mensagens iguais do começo são a parte comum; o que vem depois dela, em `meu`, é o
   * turno novo. Se a parte comum não serve (o começo foi cortado ou resumido), vale o turno que começa com `texto`.
   */
  function juntarHistoricos(doDisco, meu, texto = '') {
    let p = 0;
    while (p < doDisco.length && p < meu.length && JSON.stringify(doDisco[p]) === JSON.stringify(meu[p])) p++;
    if (p === meu.length) return doDisco; // nada de novo
    const novas = p > 0 && ehFala(meu[p]) ? meu.slice(p) : mensagensDoTurno(meu, texto);
    return novas ? [...doDisco, ...novas] : doDisco;
  }

  /** O tamanho em bytes (UTF-8) do JSON de `x`, no Node e no navegador. */
  function bytesDe(x) {
    const s = JSON.stringify(x);
    if (typeof Buffer === 'function' && typeof Buffer.byteLength === 'function') return Buffer.byteLength(s);
    return new TextEncoder().encode(s).length;
  }

  /**
   * Corta o começo de um histórico grande demais, por mensagens inteiras: o novo começo é sempre uma fala da pessoa (nunca
   * o resultado de uma ferramenta sem a chamada dela), com o aviso do corte na frente.
   */
  function encurtar(historico, maxBytes = MAX_BYTES) {
    let h = historico;
    if (bytesDe(h) <= maxBytes) return { historico: h, cortada: false };
    const inicioDeFala = (m) => m.role === 'user' && !m.parts.some((p) => p && p.functionResponse) && m.parts.some((p) => p && typeof p.text === 'string');
    while (h.length > 2 && bytesDe(h) > maxBytes) {
      let i = 1;
      while (i < h.length && !inicioDeFala(h[i])) i++;
      if (i >= h.length) break;
      h = h.slice(i);
    }
    return { historico: [{ role: 'user', parts: [{ text: AVISO_CORTE }] }, { role: 'model', parts: [{ text: 'Certo.' }] }, ...h], cortada: true };
  }

  /** Uma conversa lida de fora (um arquivo, o IndexedDB) conferida: só os campos conhecidos, textos limpos. null se não serve. */
  function validar(c) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !ID_OK.test(c.id) || !historicoOk(c.historico)) return null;
    return {
      id: c.id, titulo: limpar(c.titulo, MAX_TITULO) || 'Conversa', aliado: typeof c.aliado === 'string' ? limpar(c.aliado, 80) : null,
      criadaEm: comoTexto(c.criadaEm), atualizadaEm: comoTexto(c.atualizadaEm), fixada: Boolean(c.fixada),
      historico: c.historico,
      turnos: (Array.isArray(c.turnos) ? c.turnos : []).filter((t) => t && typeof t.texto === 'string').slice(-200).map((t) => ({
        texto: t.texto, sufixo: typeof t.sufixo === 'string' ? t.sufixo : '',
        anexos: (Array.isArray(t.anexos) ? t.anexos : []).filter((x) => typeof x === 'string').slice(0, 20),
        gerados: (Array.isArray(t.gerados) ? t.gerados : []).filter((x) => typeof x === 'string').slice(0, 20),
      })),
      ...(c.cortada ? { cortada: true } : {}),
      // v0.91.0: a memória do último veredito do conselho (escrita só pelo servidor ou pela aba da versão web); quem usa
      // confere de novo com o núcleo do conselho (lerMemoria) antes de qualquer coisa
      ...(c.conselho && typeof c.conselho === 'object' && !Array.isArray(c.conselho) ? { conselho: c.conselho } : {}),
    };
  }

  /** A entrada da lista de uma conversa (o que a lista mostra e onde a busca procura). */
  function entradaDe(c) {
    const falas = falasDaPessoa(c.historico);
    return {
      id: c.id, titulo: c.titulo, aliado: c.aliado || null, criadaEm: c.criadaEm, atualizadaEm: c.atualizadaEm,
      fixada: Boolean(c.fixada), mensagens: falas.length, previa: limpar(falas.join(' · '), 400),
    };
  }

  /** A lista (as fixadas primeiro, depois a mais recente); `busca` olha o título e o que a pessoa escreveu. */
  function filtrarLista(lista, { busca = '', limite = MAX_CONVERSAS } = {}) {
    const termo = semAcento(limpar(busca, 100));
    return (Array.isArray(lista) ? lista : [])
      .filter((e) => e && typeof e.id === 'string' && ID_OK.test(e.id))
      .filter((e) => !termo || semAcento(`${comoTexto(e.titulo)} ${comoTexto(e.previa)}`).includes(termo))
      .sort((a, b) => (Number(b.fixada === true) - Number(a.fixada === true)) || comoTexto(b.atualizadaEm).localeCompare(comoTexto(a.atualizadaEm)))
      .slice(0, limite);
  }

  /** Muitas: as mais antigas que não estão fixadas (nem a que acabou de ser guardada) saem. @returns {{ lista, sair: string[] }} */
  function podar(lista, max, manter) {
    if (lista.length <= max) return { lista, sair: [] };
    const sobrando = lista.filter((e) => !e.fixada && e.id !== manter).sort((a, b) => comoTexto(a.atualizadaEm).localeCompare(comoTexto(b.atualizadaEm)));
    const sair = new Set(sobrando.slice(0, lista.length - max).map((e) => e.id));
    return { lista: lista.filter((e) => !sair.has(e.id)), sair: [...sair] };
  }

  // as falas que não são de ninguém (o hook Stop, a continuação do modo até terminar, os testes que o gemini-code rodou)
  const NAO_E_FALA = ['[hook Stop do usuário]', '[modo até terminar]', '[conferência automática]'];

  /**
   * O histórico (formato do Gemini) -> o que a página mostra: as falas da pessoa e as respostas do agente, com as
   * ferramentas que ele usou. Resultados de ferramenta, pensamentos do modelo e o que foi junto do pedido (o contexto de
   * uma página, depois de uma das `marcas`) ficam de fora. Um turno com vários textos (antes e depois das ferramentas)
   * vira uma mensagem só, como aparece ao vivo. `ignorarParte` (uma RegExp): partes de texto que não aparecem (o
   * marcador de uma imagem já analisada, no celular). Uma resposta da versão web pode trazer `interrompido`/`erro` ao
   * lado do texto (o que já tinha vindo fica na tela). v0.96.0: `midiaDe(parte)` (uma função) lê o cartão de mídia que
   * vai ao lado de um resultado de ferramenta (a imagem que o criar_imagem da versão web fez): ele aparece na resposta
   * do agente (no máximo MAX_MIDIAS_POR_RESPOSTA, sem repetir o id), como ao vivo.
   * @returns {{ quem: 'voce'|'agente'|'aviso', texto: string, melhorado?: string, ferramentas?: string[], midias?: object[], interrompido?: true, erro?: true, encerrada?: true }[]}
   */
  /**
   * v0.99.0: um resumo curto de um texto (53 bits, como o cyrb53; não é segredo nem assinatura, só uma identidade).
   * Puro e igual no Node e no navegador.
   */
  function resumo53(texto) {
    const s = comoTexto(texto);
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761);
      h2 = Math.imul(h2 ^ c, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // a chave de uma resposta: o resumo e quantas respostas iguais vieram antes ("k3j2l1.0")
  const CHAVE_RESPOSTA_OK = /^[0-9a-z]{1,11}\.\d{1,5}$/;

  /**
   * v0.99.0: a identidade de cada resposta do agente, para as reações da página (guardadas só no navegador). A ordem do
   * balão na tela não serve: ao vivo, uma pergunta de permissão divide uma resposta em dois balões, e ao reabrir o
   * histórico junta os dois num só (o achado da revisão); e o começo de uma conversa muito longa sai (encurtar). A
   * chave vem do conteúdo: a fala da pessoa que a resposta respondeu, o texto da resposta (antes do filtro de
   * palavrões, que a pessoa liga e desliga) e as ferramentas que ela usou; mais quantas iguais (a mesma pergunta e a
   * mesma resposta) vieram antes. Recebe a lista de paraExibicao inteira (antes do corte das últimas `max`).
   */
  function marcarChaves(mensagens) {
    const vistas = Object.create(null);
    let pergunta = '';
    for (const m of Array.isArray(mensagens) ? mensagens : []) {
      if (!m || typeof m !== 'object') continue;
      if (m.quem === 'voce') { pergunta = comoTexto(m.texto); continue; }
      if (m.quem !== 'agente') { pergunta = ''; continue; } // um aviso (o meio resumido) separa a pergunta da resposta
      const ferramentas = (Array.isArray(m.ferramentas) ? m.ferramentas : []).map(comoTexto).join('\u0001');
      const r = resumo53([pergunta, comoTexto(m.texto), ferramentas].map((x) => semControlesInvisiveis(x).slice(0, 50000)).join('\u0000'));
      const n = vistas[r] || 0;
      vistas[r] = n + 1;
      m.chave = `${r}.${Math.min(n, 99999)}`;
    }
    return mensagens;
  }

  // v0.112.0: as fontes de uma busca na internet (a ferramenta "pesquisar"), lidas do resultado dela, que fica na conversa
  // (src/pesquisa.js escreve neste formato): ao reabrir, elas continuam embaixo da resposta. As do Google só têm o nome: os
  // termos dele não deixam guardar os endereços.
  const MAX_FONTES = 20;
  function fontesDaPesquisa(texto) {
    const t = comoTexto(texto).slice(0, 60000);
    if (!t.startsWith('[PESQUISA NA INTERNET: ')) return null;
    const linhaDe = (comeco) => { const i = t.lastIndexOf(`\n${comeco}`); return i < 0 ? '' : t.slice(i + 1 + comeco.length).split('\n', 1)[0]; };
    const google = linhaDe('Pesquisado no Google: ');
    if (google) {
      return {
        fontes: linhaDe('Fontes: ').split(' · ').map((x) => ({ titulo: limpar(x.replace(/^\[\d{1,2}\] /, ''), 120) })).filter((x) => x.titulo).slice(0, MAX_FONTES),
        consultas: google.split(' · ').map((x) => limpar(x, 200)).filter(Boolean).slice(0, 6),
      };
    }
    const itens = [...t.matchAll(/^\[\d{1,2}\] ([^\n]{1,400})\n(https:\/\/[^\s<>"]{4,600})$/gm)].slice(0, MAX_FONTES);
    return { fontes: itens.map(([, titulo, uri]) => ({ titulo: limpar(titulo, 200), uri })), consultas: [] };
  }

  function paraExibicao(historico, { max = 200, filtrar = false, marcas = [], ignorarParte = null, midiaDe = null, chaves = false } = {}) {
    const out = [];
    let agente = null;
    let daFala = null; // as fontes da busca feita antes da IA: vão com a resposta que vem depois
    const porFontes = (f) => {
      for (const [campo, igual, teto] of [['fontes', (a, b) => a.titulo === b.titulo && a.uri === b.uri, MAX_FONTES], ['consultas', (a, b) => a === b, 6]]) {
        const antes = agente[campo] || [];
        const todas = [...antes, ...f[campo].filter((x) => !antes.some((y) => igual(x, y)))].slice(0, teto);
        if (todas.length) agente[campo] = todas;
      }
    };
    const fecharAgente = () => {
      if (agente && (agente.texto || agente.ferramentas.length || agente.midias.length || agente.interrompido || agente.erro || agente.encerrada)) out.push(agente);
      agente = null;
    };
    for (const m of Array.isArray(historico) ? historico : []) {
      if (!m || !Array.isArray(m.parts)) continue;
      const textos = m.parts.filter((p) => p && typeof p.text === 'string' && !p.thought && !(ignorarParte && ignorarParte.test(p.text))).map((p) => p.text);
      if (m.role === 'user') {
        if (m.parts.some((p) => p && p.functionResponse)) {
          for (const p of agente ? m.parts : []) {
            const r = p && p.functionResponse && p.functionResponse.name === 'pesquisar' ? p.functionResponse.response : null;
            const f = r ? fontesDaPesquisa(comoTexto(r.result) || comoTexto(r.resultado)) : null; // ("resultado": a versão web)
            if (f) porFontes(f);
          }
          // resultado de ferramenta: não é fala de ninguém (v0.96.0: a imagem que ele trouxe vai para a resposta do agente)
          if (typeof midiaDe === 'function' && agente) {
            for (const p of m.parts) {
              const x = p && p.functionResponse ? midiaDe(p) : null;
              if (x && typeof x.id === 'string' && agente.midias.length < MAX_MIDIAS_POR_RESPOSTA && !agente.midias.some((y) => y.id === x.id)) agente.midias.push(x);
            }
          }
          continue;
        }
        const { fala: t, busca } = separarBusca(textos.join('\n'));
        // v0.101.0: as fotos que a pessoa mandou junto (a versão web guarda a referência ao lado do texto, lida por
        // `midiaDe`): elas aparecem na fala dela, e uma fala só de fotos também aparece
        const fotos = [];
        if (typeof midiaDe === 'function') {
          for (const p of m.parts) {
            const x = p && typeof p.text !== 'string' ? midiaDe(p) : null;
            if (x && typeof x.id === 'string' && fotos.length < MAX_MIDIAS_POR_RESPOSTA && !fotos.some((y) => y.id === x.id)) fotos.push(x);
          }
        }
        if ((!t.trim() && !fotos.length) || NAO_E_FALA.some((x) => t.startsWith(x))) continue;
        fecharAgente();
        daFala = busca ? fontesDaPesquisa(busca) : null;
        if (t.startsWith('[...histórico do meio da conversa foi omitido')) { out.push({ quem: 'aviso', texto: 'O meio desta conversa foi resumido para caber.' }); continue; }
        // o que foi junto do pedido (o contexto de uma página, o design aberto) não é fala da pessoa
        const cortes = marcas.map((x) => t.indexOf(x)).filter((i) => i >= 0);
        // v0.74.0: o pedido melhorado vai junto para a IA, mas a fala é o que a pessoa escreveu (o melhorado, à parte)
        const { original, melhorado } = Mel.separar(cortes.length ? t.slice(0, Math.min(...cortes)) : t);
        out.push({ quem: 'voce', texto: original, ...(melhorado ? { melhorado } : {}), ...(fotos.length ? { midias: fotos } : {}) });
      } else if (m.role === 'model') {
        if (!agente) {
          agente = { quem: 'agente', texto: '', ferramentas: [], midias: [] };
          if (daFala) porFontes(daFala);
          daFala = null;
        }
        for (const p of m.parts) {
          const nome = p && p.functionCall && p.functionCall.name;
          if (comoTexto(nome) && agente.ferramentas.length < 20 && !agente.ferramentas.includes(comoTexto(nome).slice(0, 80))) agente.ferramentas.push(comoTexto(nome).slice(0, 80));
        }
        let t = textos.join('').trim();
        // v0.74.0: a resposta com que a IA encerrou a conversa: a marca não aparece, a mensagem fica marcada
        if (Seg.encerrou(t)) { agente.encerrada = true; t = Seg.semMarcaEncerrar(t); }
        if (m.interrompido === true) agente.interrompido = true;
        if (m.erro === true) agente.erro = true;
        if (t === AVISO_INTERROMPIDO) agente.interrompido = true;
        else if (t === AVISO_ERRO) agente.erro = true;
        else if (t) agente.texto = agente.texto ? `${agente.texto}\n\n${t}` : t;
      }
    }
    fecharAgente();
    // v0.99.0: a chave de cada resposta sai da conversa inteira (antes do corte das últimas `max` e do filtro)
    if (chaves) marcarChaves(out);
    // v0.73.0: as falas do agente sem palavrão (as da pessoa ficam como ela escreveu)
    return out.slice(-max).map((x) => {
      const limpo = semControlesInvisiveis(x.texto).slice(0, 50000);
      const y = { ...x, texto: filtrar && x.quem === 'agente' ? Seg.filtrarPalavroes(limpo) : limpo };
      if (y.quem === 'agente' && !y.ferramentas.length) delete y.ferramentas;
      if (y.quem === 'agente' && !y.midias.length) delete y.midias;
      if (y.melhorado) y.melhorado = semControlesInvisiveis(y.melhorado).slice(0, 4000);
      return y;
    });
  }

  // v0.101.0: o que a pessoa mandou junto, no Markdown de exportar ("(foto: nome.jpg)")
  const ROTULO_DA_MIDIA = Object.freeze(Object.assign(Object.create(null), { imagem: 'foto', video: 'vídeo', audio: 'áudio', documento: 'documento' }));

  /** A conversa em Markdown (para exportar): as falas, sem resultados de ferramentas nem contexto interno. */
  function paraMarkdown(conversa, mensagens) {
    const linhas = [`# ${conversa.titulo}`, '', `_${new Date(conversa.criadaEm).toLocaleString('pt-BR')}${conversa.aliado ? ` · com o aliado ${conversa.aliado}` : ''}_`, ''];
    for (const m of mensagens) {
      if (m.quem === 'voce') {
        // v0.101.0: as fotos que a pessoa mandou (o nome; os bytes ficam onde estão). No celular, os vídeos e áudios também
        const midias = (Array.isArray(m.midias) ? m.midias : []).map((x) => {
          const nome = limpar(x && x.nome, 120);
          return nome ? `(${(x && Object.prototype.hasOwnProperty.call(ROTULO_DA_MIDIA, x.midia) && ROTULO_DA_MIDIA[x.midia]) || 'arquivo'}: ${nome})` : '';
        }).filter(Boolean);
        linhas.push('## Você', '', ...(m.texto ? [m.texto, ''] : []), ...midias.flatMap((x) => [x, '']),
          ...(m.melhorado ? [`> Pedido melhorado: ${String(m.melhorado).replace(/\n/g, '\n> ')}`, ''] : []));
      } else if (m.quem === 'agente') {
        // v0.96.0: as imagens da resposta (o nome do arquivo; os bytes ficam onde estão)
        const midias = (Array.isArray(m.midias) ? m.midias : []).map((x) => limpar(x && x.nome, 120)).filter(Boolean).map((n) => `(imagem: ${n})`);
        const corpo = m.texto || (midias.length ? '' : '(usou ferramentas)');
        linhas.push('## Gemini Code', '', ...(corpo ? [corpo, ''] : []), ...midias.flatMap((x) => [x, '']));
      }
      else linhas.push(`> ${m.texto}`, '');
    }
    return `${linhas.join('\n').trim()}\n`;
  }

  /** Um id novo de conversa (`aleatorio`: 4 bytes, do crypto do Node ou do navegador). */
  function novoId(aleatorio, agora = Date.now()) {
    const hex = Array.from(aleatorio, (b) => b.toString(16).padStart(2, '0')).join('');
    return `c_${Number(agora).toString(36)}_${hex}`;
  }

  return Object.freeze({
    ID_OK, MAX_CONVERSAS, MAX_BYTES, MAX_TITULO, MAX_MIDIAS_POR_RESPOSTA, AVISO_CORTE, AVISO_INTERROMPIDO, AVISO_ERRO,
    semControlesInvisiveis, limpar, semAcento, tituloDe, historicoOk, falasDaPessoa, mensagensDoTurno, juntarHistoricos, bytesDe, encurtar, validar, entradaDe,
    filtrarLista, podar, separarBusca, paraExibicao, paraMarkdown, novoId, resumo53, CHAVE_RESPOSTA_OK, marcarChaves,
  });
});
