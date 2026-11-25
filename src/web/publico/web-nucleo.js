/* web-nucleo.js (v0.73.0) — o coração da versão web do gemini-code (qualquer navegador, sem Termux). O mesmo arquivo
 * roda na página e nos testes do Node:
 *   - o Gemini direto do navegador: só o endereço fixo da API, a chave no cabeçalho x-goog-api-key (nunca na URL);
 *   - os modelos: o normal (o "flash" mais novo) e o ultra (o "pro" mais novo), escolhidos da lista que a própria chave
 *     enxerga; o ultra pensa no máximo e pode escrever o máximo que o modelo deixa;
 *   - o erro passageiro (sem conexão, servidor ocupado, 429 com espera curta) tenta de novo sozinho, e a resposta
 *     cortada no meio continua de onde parou;
 *   - o cofre da chave: cifrada (AES-GCM) com uma chave do próprio navegador que não pode ser exportada; a página nunca
 *     mostra a chave de volta (nem para o dono);
 *   - o criador de site: as regras e o HTML tirado da resposta. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiWeb = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const API = 'https://generativelanguage.googleapis.com/v1beta';
  const CHAVE_OK = /^AIza[0-9A-Za-z_-]{35}$/;
  const MODELO_OK = /^gemini-[a-z0-9.-]{1,60}$/;
  const PADRAO = Object.freeze({ normal: 'gemini-3.6-flash' });
  const ESPERAS_MS = Object.freeze([2000, 5000, 10000, 20000]);
  const MAX_CONTINUACOES = 3;
  const MAX_HTML = 2 * 1024 * 1024;
  const MAX_SAIDA_ULTRA = 65536;
  const CONTINUAR = 'A sua resposta foi cortada (a conexão caiu ou acabou o espaço). Continue exatamente de onde parou, sem repetir nada do que já escreveu e sem comentar o corte.';

  // ---------------------------------------------------------------------------
  // Os modelos
  // ---------------------------------------------------------------------------
  const DO_NOME = /^gemini-(\d+(?:\.\d+)?)-(pro|flash)(?:-(preview|exp|latest)[a-z0-9.-]*|-\d{3})?$/;
  /**
   * Da lista da API (models.list) para { normal, ultra, limites, todos }: só os que geram texto (generateContent),
   * "flash" e "pro" (sem lite, imagem, voz ou embedding). O mais novo ganha; na mesma versão, o estável ganha da prévia.
   */
  function escolherModelos(lista) {
    const ok = (Array.isArray(lista) ? lista : []).map((m) => {
      const nome = String((m && m.name) || '').replace(/^models\//, '');
      const metodos = m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      const v = MODELO_OK.test(nome) && metodos.includes('generateContent') ? DO_NOME.exec(nome) : null;
      if (!v) return null;
      const limite = Number(m.outputTokenLimit);
      return { nome, versao: Number(v[1]), tipo: v[2], previa: Boolean(v[3]), limite: Number.isFinite(limite) && limite > 0 ? limite : 0 };
    }).filter(Boolean);
    const melhor = (tipo) => ok.filter((x) => x.tipo === tipo).sort((a, b) => (b.versao - a.versao) || (Number(a.previa) - Number(b.previa)) || a.nome.localeCompare(b.nome))[0];
    const normal = melhor('flash');
    const ultra = melhor('pro') || normal;
    return {
      normal: normal ? normal.nome : PADRAO.normal,
      ultra: ultra ? ultra.nome : PADRAO.normal,
      limites: Object.fromEntries(ok.map((x) => [x.nome, x.limite])),
      todos: ok.map((x) => x.nome).sort(),
    };
  }

  const versaoDoModelo = (modelo) => { const m = /^gemini-(\d+(?:\.\d+)?)/.exec(String(modelo || '')); return m ? Number(m[1]) : 0; };
  /** O pensamento: no normal, o modelo decide (nada); no ultra, o máximo (Gemini 3+: nível alto; 2.5: o orçamento grande). */
  function pensamentoPara(modelo, ultra) {
    if (!ultra) return null;
    const v = versaoDoModelo(modelo);
    if (v >= 3) return { thinkingLevel: 'high' };
    if (v >= 2.5) return { thinkingBudget: /-pro/.test(modelo) ? 32768 : 24576 };
    return null;
  }

  /** O corpo do pedido ao Gemini. */
  function montarPedido({ historico, sistema = '', ultra = false, modelo = PADRAO.normal, limites = {}, seguranca = null } = {}) {
    const gen = {};
    const p = pensamentoPara(modelo, ultra);
    if (p) gen.thinkingConfig = p;
    if (ultra) {
      const lim = Number(limites && Object.prototype.hasOwnProperty.call(limites, modelo) ? limites[modelo] : 0) || 0;
      gen.maxOutputTokens = lim ? Math.min(lim, MAX_SAIDA_ULTRA) : 32768;
    }
    return {
      contents: Array.isArray(historico) ? historico : [],
      ...(sistema ? { systemInstruction: { parts: [{ text: String(sistema) }] } } : {}),
      ...(Object.keys(gen).length ? { generationConfig: gen } : {}),
      ...(Array.isArray(seguranca) && seguranca.length ? { safetySettings: seguranca } : {}),
    };
  }

  /** O endereço de um pedido (o modelo conferido: nada de fora entra na URL). */
  function enderecoDe(modelo, { streaming = true } = {}) {
    if (!MODELO_OK.test(String(modelo || ''))) throw new Error('modelo inválido');
    return `${API}/models/${encodeURIComponent(modelo)}:${streaming ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
  }

  // ---------------------------------------------------------------------------
  // A resposta em streaming (SSE): pedaços de texto -> eventos JSON
  // ---------------------------------------------------------------------------
  function criarLeitorSSE() {
    let buf = '';
    const blocos = (final) => {
      buf = buf.replace(/\r\n/g, '\n');
      const out = [];
      for (;;) {
        let i = buf.indexOf('\n\n');
        if (i < 0) {
          if (!final || !buf.trim()) break;
          i = buf.length;
        }
        const bloco = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const dados = bloco.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
        if (!dados || dados === '[DONE]') continue;
        try { out.push(JSON.parse(dados)); } catch { /* um evento estragado não derruba a resposta */ }
      }
      return out;
    };
    return {
      empurrar(texto) { buf += String(texto); return blocos(false); },
      fim() { return blocos(true); },
    };
  }

  /** O texto (sem os pensamentos), o motivo do fim e um bloqueio, de um evento. */
  function partesDoEvento(ev) {
    const c = ev && Array.isArray(ev.candidates) ? ev.candidates[0] : null;
    const parts = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
    return {
      texto: parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join(''),
      fim: (c && typeof c.finishReason === 'string' && c.finishReason) || '',
      bloqueio: (ev && ev.promptFeedback && typeof ev.promptFeedback.blockReason === 'string' && ev.promptFeedback.blockReason) || '',
    };
  }
  const FIM_BLOQUEADO = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'RECITATION']);

  // ---------------------------------------------------------------------------
  // Os erros: o que tenta de novo sozinho, e o que vira um texto claro
  // ---------------------------------------------------------------------------
  function segundosDe(valor) {
    if (typeof valor === 'number' && Number.isFinite(valor) && valor >= 0) return valor;
    const m = /^(\d+(?:\.\d+)?)s?$/.exec(String(valor || '').trim());
    return m ? Number(m[1]) : null;
  }
  function esperaPedida(corpo, retryAfter) {
    const detalhes = corpo && corpo.error && Array.isArray(corpo.error.details) ? corpo.error.details : [];
    for (const d of detalhes) if (d && d.retryDelay != null) { const s = segundosDe(d.retryDelay); if (s != null) return s; }
    const h = segundosDe(retryAfter);
    if (h != null) return h;
    const m = /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s/i.exec(String((corpo && corpo.error && corpo.error.message) || ''));
    return m ? Number(m[1]) : null;
  }
  const limpo = (t, max) => Array.from(String(t || ''), (c) => { const cp = c.codePointAt(0); return cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) ? ' ' : c; }).join('').replace(/\s+/g, ' ').trim().slice(0, max);

  /**
   * Um erro do Gemini -> { repetir, esperaMs, mensagem, limiteZero?, chaveRuim?, modeloSumiu? }. A mensagem original do
   * Google vai junto, curta e limpa (ela nunca traz a chave).
   */
  function classificarErro({ status, corpo, retryAfter } = {}) {
    const original = limpo(corpo && corpo.error && corpo.error.message, 200);
    const com = (texto) => (original ? `${texto} (o Google disse: ${original})` : texto);
    if (status === 429) {
      if (/limit:\s*0\b/i.test(original)) return { repetir: false, limiteZero: true, mensagem: com('esse modelo não tem cota na sua chave (o plano grátis não inclui)') };
      const s = esperaPedida(corpo, retryAfter);
      if (s != null && s <= 60) return { repetir: true, esperaMs: (Math.ceil(s) + 1) * 1000, mensagem: 'a cota por minuto da sua chave acabou' };
      return { repetir: false, mensagem: com('muitos pedidos agora (a cota da sua chave): espere um pouco e toque em Continuar') };
    }
    if ([500, 502, 503, 504].includes(status)) return { repetir: true, esperaMs: 0, mensagem: 'o Gemini está ocupado' };
    if (status === 400 && /api key not valid|api_key_invalid/i.test(original)) return { repetir: false, chaveRuim: true, mensagem: 'a chave não vale: confira em aistudio.google.com/apikey e guarde de novo na aba Chave' };
    if (status === 401 || status === 403) return { repetir: false, chaveRuim: true, mensagem: com('o Google negou a chave') };
    if (status === 404) return { repetir: false, modeloSumiu: true, mensagem: com('esse modelo não existe mais para a sua chave') };
    return { repetir: false, mensagem: com(`o Gemini respondeu com erro (HTTP ${Number(status) || '?'})`) };
  }

  /** O histórico para continuar uma resposta cortada: o que já veio, e o pedido para seguir dali. */
  function pedidoParaContinuar(historico, parcial) {
    return [...(Array.isArray(historico) ? historico : []), { role: 'model', parts: [{ text: String(parcial) }] }, { role: 'user', parts: [{ text: CONTINUAR }] }];
  }

  // ---------------------------------------------------------------------------
  // O cofre da chave
  // ---------------------------------------------------------------------------
  /**
   * `cripto`: o crypto do navegador (getRandomValues e subtle); `guardar(id, valor)`, `ler(id)` e `apagar(id)`: o
   * IndexedDB (nos testes, um Map). A chave mestra é AES-GCM de 256 bits, criada com extractable = false: nem a página
   * consegue exportá-la. A chave do Gemini fica só cifrada; ela é aberta na hora do pedido e passada para `fn`.
   */
  function criarCofre({ cripto, guardar, ler, apagar }) {
    const subtle = cripto.subtle;
    async function mestra(criar) {
      let k = await ler('mestra');
      if (!k && criar) {
        k = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        await guardar('mestra', k);
      }
      return k || null;
    }
    return {
      async guardarChave(texto) {
        const t = String(texto || '').trim();
        if (!CHAVE_OK.test(t)) throw new Error('isso não parece uma chave do Gemini (ela começa com "AIza" e tem 39 letras e números)');
        const k = await mestra(true);
        const iv = cripto.getRandomValues(new Uint8Array(12));
        const dados = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(t)));
        await guardar('chave', { iv, dados, desde: Date.now() });
        return true;
      },
      /** Só se há chave e desde quando (nunca a chave). */
      async estado() {
        const c = await ler('chave');
        return c && c.dados ? { guardada: true, desde: Number(c.desde) || 0 } : { guardada: false };
      },
      /** Abre a chave só para `fn` (o pedido ao Google) e devolve o que `fn` devolver. */
      async usarChave(fn) {
        const c = await ler('chave');
        const k = await mestra(false);
        if (!c || !c.dados || !k) throw Object.assign(new Error('falta a chave do Gemini: ponha na aba Chave'), { semChave: true });
        let claro;
        try {
          claro = new TextDecoder().decode(await subtle.decrypt({ name: 'AES-GCM', iv: c.iv }, k, c.dados));
        } catch (e) {
          throw Object.assign(new Error('a chave guardada não abre mais (o navegador trocou o cofre): guarde de novo na aba Chave'), { semChave: true, cause: e });
        }
        return fn(claro);
      },
      async apagarChave() {
        await apagar('chave');
        await apagar('mestra');
      },
    };
  }

  // ---------------------------------------------------------------------------
  // O criador de site
  // ---------------------------------------------------------------------------
  const REGRAS_DO_CRIADOR = [
    'Você cria sites de uma página só. Responda APENAS com um bloco ```html contendo UM arquivo HTML completo (começando com <!doctype html>), com o CSS num <style> e o JavaScript num <script> dentro do próprio arquivo.',
    'O site deve ser bonito, moderno e responsivo (celular primeiro), acessível (contraste bom, textos alternativos, rótulos nos campos) e em português do Brasil, a não ser que peçam outro idioma.',
    'Sem frameworks, bibliotecas, fontes ou imagens de fora, a não ser que a pessoa peça: use CSS, SVG embutido e emojis. Sem rastreadores nem anúncios.',
    'Nunca crie uma página que imite um banco, uma loja, um governo ou outro serviço de verdade para pegar senha, cartão ou dados (golpe), nem um formulário que mande dados de alguém para fora.',
    'Quando pedirem uma mudança, devolva o arquivo inteiro de novo, já mudado.',
  ].join(' ');

  /** O HTML da resposta: o bloco ```html (mesmo sem fechar, se a resposta foi cortada) ou o texto todo; '' se não veio um site. */
  function extrairHtml(texto) {
    const t = String(texto || '');
    const bloco = /```(?:html)?[ \t]*\r?\n([\s\S]*?)(?:```|$)/i.exec(t);
    let html = (bloco ? bloco[1] : t).trim();
    if (!html) return '';
    if (!/^(<!doctype html|<html[\s>])/i.test(html)) {
      if (!/<(body|main|section|div|header|h1)\b/i.test(html)) return '';
      html = `<!doctype html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Site</title>\n</head>\n<body>\n${html}\n</body>\n</html>`;
    }
    return html.length > MAX_HTML ? '' : html;
  }

  /** O pedido de mudança: o site atual junto (o modelo devolve o arquivo inteiro de novo). */
  function pedidoDeMudanca(htmlAtual, mudanca) {
    return `Este é o site atual:\n\`\`\`html\n${String(htmlAtual)}\n\`\`\`\n\nFaça esta mudança e devolva o arquivo inteiro: ${String(mudanca)}`;
  }

  return {
    API, CHAVE_OK, MODELO_OK, PADRAO, ESPERAS_MS, MAX_CONTINUACOES, MAX_HTML, MAX_SAIDA_ULTRA, CONTINUAR, REGRAS_DO_CRIADOR, FIM_BLOQUEADO,
    escolherModelos, pensamentoPara, montarPedido, enderecoDe, criarLeitorSSE, partesDoEvento, esperaPedida, classificarErro,
    pedidoParaContinuar, criarCofre, extrairHtml, pedidoDeMudanca,
  };
});
