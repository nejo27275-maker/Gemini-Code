/* aovivo-nucleo.js (v0.105.0) — a voz ao vivo da versão web (a Live API do Gemini): a pessoa fala, a IA ouve e responde
 * falando, e pode ver a câmera ou a tela. O que não depende do navegador fica aqui (e é testado no Node):
 *   - o som do microfone (Float32 na taxa do aparelho) vira PCM de 16 bits a 16 kHz, mono, em base64;
 *   - o som da IA (PCM de 16 bits a 24 kHz) volta a Float32 para tocar;
 *   - as mensagens do WebSocket (setup, áudio, quadro, texto) e a leitura do que o Google manda, conferida;
 *   - o endereço do WebSocket leva só um token de uso único e curto (pedido com a chave no cabeçalho), nunca a chave. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiAoVivo = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TAXA_ENTRADA = 16000;
  const TAXA_SAIDA = 24000;
  const HOST = 'generativelanguage.googleapis.com';
  const CAMINHO_WS = (versao) => `/ws/google.ai.generativelanguage.${versao}.GenerativeService.BidiGenerateContentConstrained`;
  const VERSOES = Object.freeze(['v1beta', 'v1alpha']); // o token e o WebSocket na mesma versão da API
  const TOKEN_OK = /^[A-Za-z0-9_\-./=]{8,512}$/;
  const MODELO_OK = /^(?:models\/)?gemini-[a-z0-9.-]{1,80}$/;
  const MAX_AUDIO_B64 = 2 * 1024 * 1024;
  const MAX_TEXTO = 4000;
  const MAX_QUADRO_B64 = 2 * 1024 * 1024;
  // eslint-disable-next-line no-control-regex
  const INVISIVEIS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u2069\ufeff]/g;
  const limpo = (t, max) => (typeof t === 'string' ? t.replace(INVISIVEIS, '').slice(0, max) : '');

  /** Float32 (-1..1) na taxa `de` -> Int16 a `para` Hz (média dos pontos de cada janela; sem estourar). */
  function floatParaPcm16(amostras, de, para = TAXA_ENTRADA) {
    const n = amostras && typeof amostras.length === 'number' ? amostras.length : 0;
    if (!n || !(de > 0) || !(para > 0)) return new Int16Array(0);
    const passo = de / para;
    const saida = new Int16Array(Math.max(0, Math.floor(n / passo)));
    for (let i = 0; i < saida.length; i++) {
      const ini = Math.floor(i * passo);
      const fim = Math.min(n, Math.max(ini + 1, Math.floor((i + 1) * passo)));
      let soma = 0;
      for (let k = ini; k < fim; k++) soma += Number(amostras[k]) || 0;
      const v = Math.max(-1, Math.min(1, soma / (fim - ini)));
      saida[i] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
    }
    return saida;
  }

  /** PCM de 16 bits little-endian (os bytes) -> Float32 (-1..1). Um byte sobrando no fim é ignorado. */
  function pcm16ParaFloat(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(0);
    const n = b.length >> 1;
    const saida = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let v = b[2 * i] | (b[2 * i + 1] << 8);
      if (v >= 0x8000) v -= 0x10000;
      saida[i] = v / 0x8000;
    }
    return saida;
  }

  function base64DeBytes(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes && bytes.buffer ? bytes.buffer : 0);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function bytesDeBase64(texto) {
    if (typeof texto !== 'string' || texto.length > MAX_AUDIO_B64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(texto)) return new Uint8Array(0);
    const s = atob(texto);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  /** O som do microfone pronto para mandar: Float32 da taxa do aparelho -> base64 do PCM16 a 16 kHz. */
  function audioParaMandar(amostras, taxa) {
    const pcm = floatParaPcm16(amostras, taxa, TAXA_ENTRADA);
    return base64DeBytes(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  }

  // O catálogo models.list informa capacidades, mas não informa preço nem elegibilidade de faturamento.
  // Classificação conservadora baseada nos modelos Live documentados: não presumir que um modelo desconhecido é grátis.
  const NIVEL_CUSTO_AOVIVO = Object.freeze({
    'gemini-4-live': 'elegivel-free-tier',
    // a tabela de preços do Google (conferida em 25/12/2026) também põe estes no Free Tier: a chave que não tem o 4 usa o 3.8
    'gemini-3.8-live': 'elegivel-free-tier',
    'gemini-3.1-flash-live-preview': 'elegivel-free-tier',
    'gemini-live-1': 'pago',
  });
  function modelosAoVivo(lista) {
    const candidatos = (Array.isArray(lista) ? lista : []).map((m) => {
      const nome = m && typeof m.name === 'string' ? m.name.replace(/^models\//, '') : '';
      const metodos = m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (!MODELO_OK.test(nome) || !metodos.includes('bidiGenerateContent')) return null;
      return { nome, custo: NIVEL_CUSTO_AOVIVO[nome] || 'desconhecido' };
    }).filter(Boolean);
    const versao = (n) => { const v = /gemini-(\d+(?:\.\d+)?)/.exec(n); return v ? Number(v[1]) : 0; };
    const ordenar = (a, b) => (Number(/preview|exp/.test(a.nome)) - Number(/preview|exp/.test(b.nome)))
      || (Number(!/live/.test(a.nome)) - Number(!/live/.test(b.nome)))
      || (versao(b.nome) - versao(a.nome)) || a.nome.localeCompare(b.nome);
    return {
      elegiveisFreeTier: candidatos.filter((m) => m.custo === 'elegivel-free-tier').sort(ordenar),
      pagos: candidatos.filter((m) => m.custo === 'pago').sort(ordenar),
      desconhecidos: candidatos.filter((m) => m.custo === 'desconhecido').sort(ordenar),
    };
  }
  /** Escolhe modelo elegível ao Free Tier primeiro; elegibilidade não garante que o projeto esteja no Free Tier. */
  function escolherModeloAoVivo(lista, { permitirPago = false } = {}) {
    const disponiveis = modelosAoVivo(lista);
    return (disponiveis.elegiveisFreeTier[0] || (permitirPago ? disponiveis.pagos[0] : null))?.nome || '';
  }

  /** O endereço do WebSocket com o token (só o token: a chave nunca vai na URL). '' se o token não presta. */
  function enderecoDoSocket(token, versao = 'v1beta') {
    if (typeof token !== 'string' || !TOKEN_OK.test(token) || !VERSOES.includes(versao)) return '';
    return `wss://${HOST}${CAMINHO_WS(versao)}?access_token=${encodeURIComponent(token)}`;
  }
  /** O corpo do pedido do token (uso único: abre UMA conversa em até 1 minuto e vale no máximo 30 minutos). */
  function pedidoDeToken(agora = Date.now()) {
    return { uses: 1, expireTime: new Date(agora + 30 * 60000).toISOString(), newSessionExpireTime: new Date(agora + 60000).toISOString() };
  }

  const INSTRUCAO = 'Você está numa conversa por voz, ao vivo, em português do Brasil (ou no idioma da pessoa). Responda curto e natural, como numa ligação: uma ideia por vez, sem listas, sem Markdown e sem ler links. Quando a pessoa mostrar a câmera ou a tela, descreva só o que ajuda e diga quando não der para ver direito. Compare quadros consecutivos quando houver mudança visível. Para distância/profundidade, dê apenas uma estimativa qualitativa e explique que uma única câmera não mede profundidade real. Ao ouvir sons, classifique apenas quando houver evidência audível; informe confiança aproximada (baixa, média ou alta), considere voz, passos, cachorro, baleia e outras classes, e diga "não identificado" quando incerto. Nunca invente sons, objetos, distâncias ou ações. Nunca diga que fez algo que não fez.';
  /** Nível RMS de um bloco PCM Float32: usado só para estimar o começo da fala, sem guardar o áudio. */
  function nivelRms(amostras) {
    const n = amostras && Number.isSafeInteger(amostras.length) ? amostras.length : 0;
    if (!n) return 0;
    let soma = 0;
    for (let i = 0; i < n; i++) {
      const v = Number(amostras[i]);
      if (Number.isFinite(v)) soma += v * v;
    }
    return Math.sqrt(soma / n);
  }

  /** Latência observada entre dois eventos monotônicos do navegador; null para medições inválidas. */
  function latenciaEmMs(inicio, fim) {
    return Number.isFinite(inicio) && Number.isFinite(fim) && fim >= inicio ? Math.round((fim - inicio) * 10) / 10 : null;
  }

  function mensagemDeSetup({ modelo, sistema = '' } = {}) {
    const m = typeof modelo === 'string' ? modelo.replace(/^models\//, '') : '';
    if (!MODELO_OK.test(m)) throw new Error('modelo ao vivo inválido');
    return {
      setup: {
        model: `models/${m}`,
        generationConfig: { responseModalities: ['AUDIO'] },
        systemInstruction: { parts: [{ text: [INSTRUCAO, limpo(sistema, 8000)].filter(Boolean).join('\n\n') }] },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    };
  }
  const mensagemDeAudio = (b64) => ({ realtimeInput: { audio: { data: b64, mimeType: `audio/pcm;rate=${TAXA_ENTRADA}` } } });
  function mensagemDeQuadro(b64) {
    if (typeof b64 !== 'string' || !b64 || b64.length > MAX_QUADRO_B64) throw new Error('quadro inválido');
    return { realtimeInput: { video: { data: b64, mimeType: 'image/jpeg' } } };
  }
  function mensagemDeTexto(t) {
    const x = limpo(t, MAX_TEXTO).trim();
    if (!x) throw new Error('texto vazio');
    return { realtimeInput: { text: x } };
  }

  /**
   * O que o Google mandou (o JSON de uma mensagem do WebSocket) -> { pronto, audios: [Uint8Array], daPessoa, daIA,
   * interrompido, terminou, saindo, erro }. Só o que conhecemos; o resto é ignorado.
   */
  function lerMensagem(m) {
    const r = { pronto: false, audios: [], daPessoa: '', daIA: '', interrompido: false, terminou: false, saindo: false, erro: '' };
    if (!m || typeof m !== 'object' || Array.isArray(m)) return r;
    if (m.setupComplete) r.pronto = true;
    if (m.goAway) r.saindo = true;
    if (m.error && typeof m.error === 'object') r.erro = limpo(String(m.error.message || 'erro do Gemini'), 300);
    const sc = m.serverContent && typeof m.serverContent === 'object' ? m.serverContent : null;
    if (sc) {
      const parts = sc.modelTurn && Array.isArray(sc.modelTurn.parts) ? sc.modelTurn.parts : [];
      for (const p of parts.slice(0, 50)) {
        const d = p && p.inlineData;
        if (d && typeof d.mimeType === 'string' && /^audio\/pcm/.test(d.mimeType)) {
          const b = bytesDeBase64(d.data);
          if (b.length) r.audios.push(b);
        }
      }
      if (sc.inputTranscription && typeof sc.inputTranscription.text === 'string') r.daPessoa = limpo(sc.inputTranscription.text, MAX_TEXTO);
      if (sc.outputTranscription && typeof sc.outputTranscription.text === 'string') r.daIA = limpo(sc.outputTranscription.text, MAX_TEXTO);
      r.interrompido = sc.interrupted === true;
      r.terminou = sc.turnComplete === true;
    }
    return r;
  }

  return {
    TAXA_ENTRADA, TAXA_SAIDA, HOST, CAMINHO_WS, VERSOES, TOKEN_OK, MODELO_OK, INSTRUCAO, pedidoDeToken,
    floatParaPcm16, pcm16ParaFloat, base64DeBytes, bytesDeBase64, audioParaMandar, nivelRms, modelosAoVivo, escolherModeloAoVivo, enderecoDoSocket, latenciaEmMs,
    mensagemDeSetup, mensagemDeAudio, mensagemDeQuadro, mensagemDeTexto, lerMensagem,
  };
});
