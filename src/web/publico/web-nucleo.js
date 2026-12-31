/* web-nucleo.js (v0.73.0) — o coração da versão web do gemini-code (qualquer navegador, sem Termux). O mesmo arquivo
 * roda na página e nos testes do Node:
 *   - o Gemini direto do navegador: só o endereço fixo da API, a chave no cabeçalho x-goog-api-key (nunca na URL);
 *   - os modelos: o normal (o "flash" mais novo) e o ultra (o "pro" mais novo), escolhidos da lista que a própria chave
 *     enxerga; o ultra pensa no máximo e pode escrever o máximo que o modelo deixa;
 *   - o erro passageiro (sem conexão, servidor ocupado, 429 com espera curta) tenta de novo sozinho, e a resposta
 *     cortada no meio continua de onde parou;
 *   - o cofre: a chave e tudo o que o app guarda, cifrados (AES-GCM) com uma chave dos dados que fica cifrada por uma
 *     chave do próprio navegador que não pode ser exportada, ou (v0.74.0) pela senha do app; a página nunca mostra a
 *     chave de volta (nem para o dono);
 *   - o criador de site: as regras e o HTML tirado da resposta. */
(function (raiz, fabrica) {
  // v0.83.0: os erros do Gemini vêm do núcleo comum (o mesmo do site e do terminal)
  // v0.107.0: quanto a IA pensa em cada pedido, do núcleo da resposta; e os modelos que respondem, do núcleo dos modelos
  // v0.116.0: e os documentos que a pessoa manda, do núcleo dos documentos
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('../../site/publico/gemini-erros-nucleo.js'), require('../../site/publico/resposta-nucleo.js'), require('../../site/publico/modelos-nucleo.js'), require('../../site/publico/documento-nucleo.js'));
  else raiz.GeminiWeb = fabrica(raiz.GeminiErros, raiz.GeminiResposta, raiz.GeminiModelos, raiz.DocumentoNucleo);
})(typeof self !== 'undefined' ? self : this, function (E, R, M, Doc) {
  'use strict';

  const API = 'https://generativelanguage.googleapis.com/v1beta';
  // v0.84.0: as chaves novas do Google começam com "AQ." (as antigas, com "AIza"); as duas valem
  const CHAVE_OK = /^(?:AIza[0-9A-Za-z_-]{20,100}|AQ\.?[0-9A-Za-z_-][0-9A-Za-z_.-]{19,299})$/;
  const MODELO_OK = M.GEMINI_OK; // v0.107.0: os Gemini, os Gemma e os LearnLM que a chave serve
  const PADRAO = Object.freeze({ normal: 'gemini-3.6-flash' });
  const ESPERAS_MS = Object.freeze([2000, 5000, 10000, 20000]);
  const MAX_CONTINUACOES = 3;
  const MAX_HTML = 2 * 1024 * 1024;
  const MAX_SAIDA_ULTRA = 65536;
  const CONTINUAR = 'A sua resposta foi cortada (a conexão caiu ou acabou o espaço). Continue exatamente de onde parou, sem repetir nada do que já escreveu e sem comentar o corte.';

  // ---------------------------------------------------------------------------
  // Os modelos
  // ---------------------------------------------------------------------------
  const DO_NOME = /^gemini-(\d+(?:\.\d+)?)-(pro|flash)(?:-(preview|exp|latest)(?:-\d[\d.-]*)?|-\d{3})?$/; // v0.84.0: depois da prévia, só uma data (nada de "-preview-tts")
  /**
   * Da lista da API (models.list) para { normal, ultra, limites, todos }: só os que geram texto (generateContent),
   * "flash" e "pro" (sem lite, imagem, voz ou embedding). O mais novo ganha; na mesma versão, o estável ganha da prévia.
   * v0.107.0: `resposta` são todos os que conversam, para a pessoa escolher no Normal e no Ultra (modelos-nucleo.js).
   */
  // v0.96.0: o nome só quando é texto (um objeto com toString estragado, na lista guardada ou na resposta, derrubava tudo)
  const nomeDoModelo = (m) => (m && typeof m.name === 'string' ? m.name : '').replace(/^models\//, '');
  function escolherModelos(lista) {
    const ok = (Array.isArray(lista) ? lista : []).map((m) => {
      const nome = nomeDoModelo(m);
      const metodos = m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      const v = MODELO_OK.test(nome) && metodos.includes('generateContent') ? DO_NOME.exec(nome) : null;
      if (!v) return null;
      const limite = Number(m.outputTokenLimit);
      return { nome, versao: Number(v[1]), tipo: v[2], previa: Boolean(v[3]), limite: Number.isFinite(limite) && limite > 0 ? limite : 0 };
    }).filter(Boolean);
    const melhor = (tipo) => ok.filter((x) => x.tipo === tipo).sort((a, b) => (b.versao - a.versao) || (Number(a.previa) - Number(b.previa)) || a.nome.localeCompare(b.nome))[0];
    const normal = melhor('flash');
    const ultra = melhor('pro') || normal;
    // v0.96.0: os de imagem (o Nano Banana 3 e os outros), para a foto escolher o melhor que a chave tem; null = a lista
    // não foi lida (sem internet, a chave ainda não conferida): a foto tenta na ordem da tabela, sem avisar
    const imagens = Array.isArray(lista) && lista.length ? lista.map((m) => {
      const nome = nomeDoModelo(m);
      const metodos = m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      return /^gemini-/.test(nome) && MODELO_OK.test(nome) && /image|banana/.test(nome) && metodos.includes('generateContent') ? nome : null;
    }).filter(Boolean).sort() : null;
    // v0.108.0: os de voz (texto -> fala, "...-tts"), do melhor para o mais simples: o mais novo; na mesma versão, o
    // completo antes do lite e o estável antes da prévia. null = a lista não foi lida
    const vozes = Array.isArray(lista) && lista.length ? lista.map((m) => {
      const nome = nomeDoModelo(m);
      const metodos = m && Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      const v = MODELO_OK.test(nome) && metodos.includes('generateContent') ? DA_VOZ.exec(nome) : null;
      return v ? { nome, versao: Number(v[1]), lite: Boolean(v[2]), previa: /preview|exp/.test(nome) } : null;
    }).filter(Boolean).sort((a, b) => (b.versao - a.versao) || (Number(a.lite) - Number(b.lite)) || (Number(a.previa) - Number(b.previa)) || a.nome.localeCompare(b.nome)).map((x) => x.nome) : null;
    // o limite de saída de todos os que conversam: no Ultra a pessoa pode escolher qualquer um, e pedir mais do que ele
    // escreve seria recusado
    const resposta = M.arrumar('gemini', lista);
    const conversam = new Set(resposta.map((x) => x.id));
    const limites = Object.fromEntries(ok.map((x) => [x.nome, x.limite]));
    for (const m of Array.isArray(lista) ? lista : []) {
      const nome = nomeDoModelo(m);
      const limite = conversam.has(nome) && !Object.prototype.hasOwnProperty.call(limites, nome) ? Number(m.outputTokenLimit) : 0;
      if (Number.isFinite(limite) && limite > 0) limites[nome] = limite;
    }
    return {
      vozes,
      normal: normal ? normal.nome : PADRAO.normal,
      ultra: ultra ? ultra.nome : PADRAO.normal,
      limites,
      todos: ok.map((x) => x.nome).sort(),
      imagens,
      resposta,
    };
  }

  const DA_VOZ = /^gemini-(\d+(?:\.\d+)?)-(?:flash|pro)(-lite)?(?:-preview)?-tts(?:-preview)?(?:-\d[\d-]*)?$/;

  // ---------------------------------------------------------------------------
  // v0.108.0: a voz da IA (o "audio" do site): o texto vira fala pelos modelos de voz do Gemini, com a chave da pessoa,
  // e sai um WAV (o Google devolve o WAV pronto ou o PCM de 16 bits cru, que ganha o cabeçalho aqui). Só as vozes
  // prontas do Google: nada de imitar a voz de alguém.
  // ---------------------------------------------------------------------------
  const VOZES = Object.freeze(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus',
    'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird',
    'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat']);
  const MAX_TEXTO_FALA = 5000;
  const MAX_FALA = 30 * 1024 * 1024; // o WAV de uns 10 minutos a 24 kHz
  const ESTILO_OK = /^[\p{L}\p{N} ,.;!?'-]{1,120}$/u;
  /** O corpo do pedido de fala ({ texto, voz?, estilo? }); a voz só do catálogo do Google (outra: o pedido recusa). */
  function pedidoDeFala({ texto, voz = '', estilo = '' } = {}) {
    const t = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!t) throw new Error('o texto para falar veio vazio');
    if (t.length > MAX_TEXTO_FALA) throw new Error(`o texto para falar é longo demais (máx. ${MAX_TEXTO_FALA} letras por vez)`);
    const v = String(voz || '').trim();
    const nomeDaVoz = v ? VOZES.find((x) => x.toLowerCase() === v.toLowerCase()) : '';
    if (v && !nomeDaVoz) throw new Error(`não conheço a voz "${v.slice(0, 40)}": use uma destas: ${VOZES.join(', ')}`);
    const e = String(estilo || '').replace(/\s+/g, ' ').trim();
    if (e && !ESTILO_OK.test(e)) throw new Error('o estilo da fala tem que ser umas poucas palavras (até 120 letras), como "alegre e devagar"');
    return {
      contents: [{ role: 'user', parts: [{ text: e ? `Fale de um jeito ${e}: ${t}` : t }] }],
      generationConfig: { responseModalities: ['AUDIO'], ...(nomeDaVoz ? { speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: nomeDaVoz } } } } : {}) },
    };
  }
  /** O PCM de 16 bits cru (little-endian, mono) -> um WAV. */
  function wavDoPcm(pcm, taxa) {
    const n = pcm.length - (pcm.length % 2);
    const out = new Uint8Array(44 + n);
    const v = new DataView(out.buffer);
    const ascii = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
    ascii(0, 'RIFF'); v.setUint32(4, 36 + n, true); ascii(8, 'WAVE'); ascii(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, taxa, true);
    v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ascii(36, 'data'); v.setUint32(40, n, true);
    out.set(pcm.subarray(0, n), 44);
    return out;
  }
  const deBase64 = (b64) => { const s = atob(b64); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
  /**
   * A resposta do modelo de voz -> { bytes (WAV), segundos } ou null. Aceita o WAV (RIFF/WAVE, PCM de 16 bits) e o PCM
   * cru ("audio/L16;codec=pcm;rate=24000", "audio/pcm"); qualquer outra coisa fica de fora.
   */
  function falaDaResposta(corpo) {
    const c = corpo && Array.isArray(corpo.candidates) ? corpo.candidates[0] : null;
    const partes = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
    const d = partes.map((p) => (p && p.inlineData && typeof p.inlineData === 'object' ? p.inlineData : null)).find((x) => x && typeof x.data === 'string' && typeof x.mimeType === 'string');
    if (!d || d.data.length > Math.ceil(MAX_FALA / 3) * 4 + 4 || !BASE64_OK.test(d.data)) return null;
    let bytes;
    try { bytes = deBase64(d.data); } catch { return null; }
    const tipo = d.mimeType.toLowerCase();
    if (/^audio\/(?:x-)?wav\b/.test(tipo) || /^audio\/wave\b/.test(tipo)) {
      const f = formatoDoArquivo(bytes);
      if (!f || f.tipo !== 'audio/wav' || bytes.length < 44) return null;
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const taxa = dv.getUint32(24, true);
      const porSegundo = dv.getUint32(28, true);
      return { bytes, segundos: porSegundo > 0 ? Math.round(((bytes.length - 44) / porSegundo) * 10) / 10 : 0, taxa };
    }
    if (/^audio\/(?:l16|pcm)\b/.test(tipo)) {
      const m = /rate=(\d{4,6})/.exec(tipo);
      const taxa = m ? Number(m[1]) : 24000;
      if (!(taxa >= 8000 && taxa <= 96000) || !bytes.length) return null;
      return { bytes: wavDoPcm(bytes, taxa), segundos: Math.round((bytes.length / (taxa * 2)) * 10) / 10, taxa };
    }
    return null;
  }

  const versaoDoModelo = (modelo) => { const m = /^gemini-(\d+(?:\.\d+)?)/.exec(String(modelo || '')); return m ? Number(m[1]) : 0; };
  /**
   * O pensamento: no ultra, o máximo (Gemini 3+: nível alto; 2.5: o orçamento grande). No normal, na medida do pedido
   * (`nivel`: resposta-nucleo.js): um pedido simples pensa pouco, o difícil fica com o modelo. Sem o nível, nada.
   */
  function pensamentoPara(modelo, ultra, nivel = '') {
    if (!ultra) return R.pensamento(modelo, nivel);
    const v = versaoDoModelo(modelo);
    if (v >= 3 || /^gemma-(?:[4-9]|[1-9]\d)/.test(modelo)) return { thinkingLevel: 'high' };
    if (v >= 2.5) return { thinkingBudget: /-pro/.test(modelo) ? 32768 : 24576 };
    return null;
  }

  // v0.96.0: a chamada de ferramenta que o histórico guarda (a única da versão web é a criar_imagem do chat)
  const NOME_DE_FERRAMENTA_OK = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
  const ID_DE_CHAMADA_OK = /^[A-Za-z0-9_.:-]{1,128}$/;
  const ASSINATURA_OK = /^[A-Za-z0-9+/_=-]{1,200000}$/;
  const MAX_ARGS = 16000; // em caracteres de JSON
  const objetoSimples = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  /** Um objeto de argumentos ou de resultado que cabe (JSON de volta, sem nada que não seja dado), ou null. */
  function dadoQueCabe(x) {
    if (!objetoSimples(x)) return null;
    let t;
    try { t = JSON.stringify(x); } catch { return null; }
    if (typeof t !== 'string' || t.length > MAX_ARGS) return null;
    try { return JSON.parse(t); } catch { return null; }
  }
  /**
   * Uma parte de chamada (functionCall) ou de resultado (functionResponse), só com os campos do Google: o nome, os
   * argumentos (ou o resultado), o id e, na chamada, a assinatura do pensamento (thoughtSignature: os modelos 3 pedem
   * que ela volte no turno seguinte, como o terminal faz). null se não serve.
   */
  function parteDeFerramenta(parte) {
    if (!objetoSimples(parte)) return null;
    const assinatura = typeof parte.thoughtSignature === 'string' && ASSINATURA_OK.test(parte.thoughtSignature) ? { thoughtSignature: parte.thoughtSignature } : {};
    const fc = parte.functionCall;
    if (objetoSimples(fc) && typeof fc.name === 'string' && NOME_DE_FERRAMENTA_OK.test(fc.name)) {
      const args = fc.args === undefined ? {} : dadoQueCabe(fc.args);
      if (!args) return null;
      return { functionCall: { name: fc.name, args, ...(typeof fc.id === 'string' && ID_DE_CHAMADA_OK.test(fc.id) ? { id: fc.id } : {}) }, ...assinatura };
    }
    const fr = parte.functionResponse;
    if (objetoSimples(fr) && typeof fr.name === 'string' && NOME_DE_FERRAMENTA_OK.test(fr.name)) {
      const resposta = dadoQueCabe(fr.response);
      if (!resposta) return null;
      return { functionResponse: { name: fr.name, response: resposta, ...(typeof fr.id === 'string' && ID_DE_CHAMADA_OK.test(fr.id) ? { id: fr.id } : {}) } };
    }
    return null;
  }
  /** O texto de uma chamada ou de um resultado, para um pedido sem ferramentas (as outras páginas da mesma conversa). */
  function ferramentaEmTexto(p) {
    if (p.functionCall) {
      const d = p.functionCall.args && typeof p.functionCall.args.descricao === 'string' ? `: "${p.functionCall.args.descricao.slice(0, 300)}"` : '';
      return `[usei a ferramenta ${p.functionCall.name}${d}]`;
    }
    const r = p.functionResponse.response;
    const t = r && typeof r.resultado === 'string' ? r.resultado : r && typeof r.erro === 'string' ? r.erro : 'feito';
    // (o texto da Bíblia que a ferramenta leu não volta inteiro para outra página: só o começo, como o de uma imagem)
    return `[resultado de ${p.functionResponse.name}: ${t.slice(0, 300)}]`;
  }

  /**
   * Limpa o histórico para a API. O app guarda metadados próprios (por exemplo, "modelo", "interrompido") para a
   * interface; esses campos não pertencem ao schema de Content do Google. Vão role + parts[].text e, v0.96.0, as chamadas
   * de ferramenta e os resultados (com o id e a assinatura do pensamento, como vieram). `ferramentas: false` (um pedido
   * sem ferramentas, como o das outras páginas): as chamadas e os resultados vão como texto, para o Google não recusar
   * uma chamada sem a ferramenta declarada. v0.101.0: `ferramentas` também pode ser a lista dos nomes declarados neste
   * pedido: a chamada de outra ferramenta (a "biblia" da página da Bíblia, no pedido do chat que declara o
   * criar_imagem) vai como texto, pelo mesmo motivo. v0.107.0, para as outras IAs: `provedor` (o id de uma) mantém as
   * partes que só ela lê (o raciocínio cifrado entre uma ferramenta e outra); `ver: false` e `ouvir: false`, um modelo que
   * não vê ou não ouve: o rótulo diz isso, e a imagem ou o som não vai. v0.116.0: `documentos` (Map id -> { texto, pdf? }): o que vai de
   * cada documento da conversa (web-documentos.js): o texto dele e, quando é preciso ver a página, o próprio PDF em base64.
   */
  function limparHistorico(historico, { ferramentas = true, fotos = null, audios = null, videos = null, documentos = null, provedor = '', ver = true, ouvir = true } = {}) {
    if (!Array.isArray(historico)) return [];
    const declarada = (f) => ferramentas === true || (Array.isArray(ferramentas) && ferramentas.includes((f.functionCall || f.functionResponse).name));
    const bytesDe = (mapa, id) => (mapa && typeof mapa.get === 'function' ? mapa.get(id) : null);
    const confere = (x, tipoOk, max) => objetoSimples(x) && typeof x.mimeType === 'string' && tipoOk.test(x.mimeType) && typeof x.data === 'string'
      && x.data.length > 0 && x.data.length <= max && BASE64_OK.test(x.data);
    return historico.map((mensagem) => {
      if (!mensagem || !['user', 'model'].includes(mensagem.role) || !Array.isArray(mensagem.parts)) return null;
      const parts = [];
      for (const parte of mensagem.parts) {
        if (parte && typeof parte.text === 'string') { if (!parte.thought) parts.push({ text: parte.text }); continue; }
        // v0.101.0: a foto que a pessoa mandou (só na fala dela): o rótulo com o nome e, com os bytes em `fotos`, a imagem
        if (objetoSimples(parte) && parte.foto !== undefined) {
          const foto = mensagem.role === 'user' ? fotoDaParte(parte) : null;
          if (!foto) continue;
          const x = bytesDe(fotos, foto.id);
          const vai = ver && confere(x, IMAGEM_OK, MAX_IMAGEM);
          parts.push({ text: rotuloDaFoto(foto, vai, !ver) });
          if (vai) parts.push({ inlineData: { mimeType: x.mimeType, data: x.data } });
          continue;
        }
        if (objetoSimples(parte) && parte.doc !== undefined) {
          const doc = Doc && mensagem.role === 'user' ? Doc.docDaParte(parte) : null;
          if (!doc) continue;
          const x = bytesDe(documentos, doc.id);
          const pdf = objetoSimples(x) && typeof x.pdf === 'string' && x.pdf.length <= MAX_PDF_BASE64 && BASE64_OK.test(x.pdf);
          parts.push({ text: objetoSimples(x) && typeof x.texto === 'string' && x.texto ? x.texto : Doc.soONome(doc, 'sumiu') });
          if (pdf) parts.push({ inlineData: { mimeType: 'application/pdf', data: x.pdf } });
          continue;
        }
        // v0.102.0: o áudio que a pessoa mandou (só na fala dela): o rótulo com o nome e a duração e, com os bytes em
        // `audios`, o som
        if (objetoSimples(parte) && parte.audio !== undefined) {
          const audio = mensagem.role === 'user' ? audioDaParte(parte) : null;
          if (!audio) continue;
          const x = bytesDe(audios, audio.id);
          const vai = ouvir && confere(x, AUDIO_OK, MAX_AUDIO_BASE64);
          parts.push({ text: rotuloDoAudio(audio, vai, !ouvir) });
          if (vai) parts.push({ inlineData: { mimeType: x.mimeType, data: x.data } });
          continue;
        }
        // v0.102.0: o vídeo que a pessoa mandou (só na fala dela): o rótulo e, com o pacote em `videos`, os quadros (cada
        // um com o tempo dele) e o som
        if (objetoSimples(parte) && parte.video !== undefined) {
          const video = mensagem.role === 'user' ? videoDaParte(parte) : null;
          if (!video) continue;
          const x = bytesDe(videos, video.id);
          const quadros = objetoSimples(x) && Array.isArray(x.quadros) && x.quadros.length && x.quadros.length <= MAX_QUADROS
            && x.quadros.every((q) => confere(q, JPEG_OK, MAX_QUADRO_BASE64)) ? x.quadros : null;
          const som = quadros && x.som !== null && x.som !== undefined ? (confere(x.som, AUDIO_OK, MAX_AUDIO_BASE64) ? x.som : undefined) : null;
          if (!ver || !quadros || som === undefined) { parts.push({ text: rotuloDoVideo(video, null, !ver) }); continue; }
          parts.push({ text: rotuloDoVideo(video, { quadros: quadros.length, som: Boolean(som) && ouvir, semOuvir: Boolean(som) && !ouvir }) });
          for (const q of quadros) {
            parts.push({ text: `[quadro em ${tempoDoQuadro(q.t)}]` });
            parts.push({ inlineData: { mimeType: q.mimeType, data: q.data } });
          }
          if (som && ouvir) {
            parts.push({ text: `[o som do vídeo "${video.nome}"]` });
            parts.push({ inlineData: { mimeType: som.mimeType, data: som.data } });
          }
          continue;
        }
        if (provedor && mensagem.role === 'model' && objetoSimples(parte) && Object.prototype.hasOwnProperty.call(parte, provedor) && objetoSimples(parte[provedor])) {
          parts.push({ [provedor]: parte[provedor] });
          continue;
        }
        const f = parteDeFerramenta(parte);
        if (!f) continue;
        // a chamada é da IA e o resultado é da pessoa (é o que o Google espera em cada papel)
        if ((f.functionCall && mensagem.role !== 'model') || (f.functionResponse && mensagem.role !== 'user')) continue;
        parts.push(declarada(f) ? f : { text: ferramentaEmTexto(f) });
      }
      return parts.length ? { role: mensagem.role, parts } : null;
    }).filter(Boolean);
  }

  // v0.88.0: a imagem que vai junto da última fala (o quadro do design, só na memória): PNG, JPEG ou WebP em base64
  const IMAGEM_OK = /^image\/(?:png|jpeg|webp)$/;
  const BASE64_OK = /^[A-Za-z0-9+/]+={0,2}$/;
  const MAX_IMAGEM = 6 * 1024 * 1024; // em caracteres de base64 (uns 4,5 MB de imagem)
  const MAX_PDF_BASE64 = Doc ? Math.ceil(Doc.LIMITES.gemini.pdf / 3) * 4 : 0; // (o /web e os apps de estudo não têm documentos)

  // ---------------------------------------------------------------------------
  // v0.101.0: as fotos que a pessoa manda no chat. A conversa guardada leva só a referência, na fala da pessoa e antes
  // do texto ({ foto: { id, nome, tamanho, tipo } }); os bytes ficam cifrados à parte (web-api.js). No pedido, cada
  // referência vira o rótulo com o nome e a imagem (inlineData), quando os bytes vêm em `fotos` (as mais novas da
  // conversa, até o teto do pedido: fotosParaMandar), ou só o rótulo, dizendo que a imagem não foi desta vez.
  // ---------------------------------------------------------------------------
  const ID_FOTO_OK = /^foto_[a-f0-9]{16}$/;
  const MAX_FOTOS_POR_FALA = 10; // o mesmo do chat (MAX_ANEXOS)
  const MAX_FOTOS_NO_PEDIDO = 16;
  const MAX_BYTES_FOTOS_NO_PEDIDO = 12 * 1024 * 1024; // de imagem (uns 16 MB em base64: o pedido inteiro fica abaixo de 20 MB)
  const MAX_FOTO = 4 * 1024 * 1024; // uma foto guardada (a base64 dela cabe em MAX_IMAGEM)
  const MAX_NOME_FOTO = 80;
  const EXTENSAO_DA_FOTO = Object.freeze(Object.assign(Object.create(null), { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }));
  // o que sai de um nome de arquivo: os controles (C0 e C1), os invisíveis (largura zero, hífen suave) e os que
  // reordenam o texto (bidi)
  // eslint-disable-next-line no-control-regex
  const INVISIVEIS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

  /**
   * O nome com que a foto fica: o do arquivo numa linha só, sem controles, invisíveis, separadores de pasta, aspas e
   * colchetes, com no máximo MAX_NOME_FOTO caracteres e a extensão do formato em que ela ficou ("foto" se não sobra nada).
   */
  function nomeDaFoto(original, tipo) {
    const ext = typeof tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DA_FOTO, tipo) ? EXTENSAO_DA_FOTO[tipo] : '.jpg';
    return nomeLimpo(original, ext, 'foto');
  }
  // o nome de um arquivo da pessoa, limpo, com a extensão do formato em que ele ficou (`padrao` quando não sobra nada)
  function nomeLimpo(original, ext, padrao) {
    let base = (typeof original === 'string' ? original : '').slice(0, 1000).replace(INVISIVEIS, ' ').replace(/[\\/:*?"<>|[\]]+/g, ' ').trim();
    base = base.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
    base = Array.from(base).slice(0, MAX_NOME_FOTO - ext.length).join('').replace(/[.\s]+$/, '');
    return `${base || padrao}${ext}`;
  }

  /** A referência de uma foto na fala da pessoa (a parte { foto }), conferida: { id, nome, tamanho, tipo }, ou null. */
  function fotoDaParte(parte) {
    const f = objetoSimples(parte) ? parte.foto : null;
    if (!objetoSimples(f) || typeof f.id !== 'string' || !ID_FOTO_OK.test(f.id)) return null;
    const tipo = typeof f.tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DA_FOTO, f.tipo) ? f.tipo : 'image/jpeg';
    const tamanho = Number.isSafeInteger(f.tamanho) && f.tamanho >= 0 ? f.tamanho : 0;
    return { id: f.id, nome: nomeDaFoto(f.nome, tipo), tamanho, tipo };
  }

  /** O texto que vai antes de cada foto no pedido (o nome entre aspas: a IA fala da foto pelo nome). */
  function rotuloDaFoto(foto, foi, semVer = false) {
    return foi
      ? `[foto que a pessoa mandou: "${foto.nome}"]`
      : semVer ? `[foto que a pessoa mandou: "${foto.nome}" (a imagem não foi: você não vê imagens; se a pergunta for sobre ela, diga isso)]`
      : `[foto que a pessoa mandou: "${foto.nome}" (a imagem não foi junto desta vez: passou do limite de fotos de um pedido ou não está mais guardada neste navegador; se precisar dela, peça para a pessoa mandar de novo)]`;
  }

  /**
   * v0.101.0: o que há na conversa para a IA usar em criar_imagem, quando ela pede um nome que não existe: as fotos que a
   * pessoa mandou e as imagens que a IA criou, separadas (cada nome uma vez, os 10 mais recentes de cada).
   * `daConversa`: [{ id, nome }], a mais recente primeiro (o id diz de quem é: foto_... é da pessoa).
   */
  function nomesDaConversa(daConversa) {
    const lista = Array.isArray(daConversa) ? daConversa.filter((x) => objetoSimples(x) && typeof x.id === 'string' && typeof x.nome === 'string') : [];
    const nomes = (daPessoa) => [...new Set(lista.filter((x) => ID_FOTO_OK.test(x.id) === daPessoa).map((x) => `"${x.nome}"`))].slice(0, 10);
    const fotos = nomes(true);
    const criadas = nomes(false);
    const partes = [];
    if (fotos.length) partes.push(`As fotos que a pessoa mandou: ${fotos.join(', ')}.`);
    if (criadas.length) partes.push(`As imagens que você criou: ${criadas.join(', ')}.`);
    return partes.length ? partes.join(' ') : 'Nesta conversa não há foto da pessoa nem imagem criada.';
  }

  /**
   * As fotos da conversa que vão como imagem no próximo pedido: as mais novas primeiro, até `max` fotos e `maxBytes`
   * (pelo tamanho guardado na referência; quem lê os bytes confere de novo). @returns {{ id: string, tamanho: number }[]}
   */
  function fotosParaMandar(historico, { max = MAX_FOTOS_NO_PEDIDO, maxBytes = MAX_BYTES_FOTOS_NO_PEDIDO } = {}) {
    return anexosParaMandar(historico, fotoDaParte, MAX_FOTO, max, maxBytes);
  }
  // as referências mais novas (de `daParte`) que cabem no pedido, cada id uma vez
  function anexosParaMandar(historico, daParte, maxUm, max, maxBytes) {
    const out = [];
    const vistas = new Set();
    let bytes = 0;
    const lista = Array.isArray(historico) ? historico : [];
    for (let i = lista.length - 1; i >= 0 && out.length < max; i--) {
      const m = lista[i];
      if (!m || m.role !== 'user' || !Array.isArray(m.parts)) continue;
      for (const p of m.parts) {
        const f = daParte(p);
        if (!f || vistas.has(f.id)) continue;
        vistas.add(f.id);
        if (out.length >= max) break;
        if (f.tamanho > maxUm || bytes + f.tamanho > maxBytes) continue;
        bytes += f.tamanho;
        out.push({ id: f.id, tamanho: f.tamanho });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // v0.102.0: os áudios que a pessoa manda no chat. O navegador abre o arquivo e o refaz em 16 kHz e mono (o Gemini
  // junta os canais e reduz a resolução do som de qualquer jeito), sem nenhum metadado do arquivo: em Opus dentro de um
  // OGG, pelo codificador do próprio navegador (WebCodecs; uns 240 KB por minuto), ou, no navegador que não tem esse
  // codificador, em WAV (uns 1,9 MB por minuto). A conversa guarda a referência, na fala da pessoa e antes do texto
  // ({ audio: { id, nome, tamanho, tipo, segundos } }); os bytes ficam cifrados à parte (web-api.js), como os das fotos.
  // ---------------------------------------------------------------------------
  const ID_AUDIO_OK = /^audio_[a-f0-9]{16}$/;
  const TAXA_AUDIO = 16000;
  const MAX_SEGUNDOS_AUDIO = 10 * 60;
  const MAX_AUDIO = 20 * 1024 * 1024; // um áudio guardado (10 minutos em WAV: 19,2 MB)
  const MAX_AUDIO_BASE64 = Math.ceil(MAX_AUDIO / 3) * 4;
  const MAX_AUDIOS_NO_PEDIDO = 6;
  // de som, além das fotos (12 MB): o pedido fica abaixo de 45 MB em base64, e o Google aceita 100 MB desde 2026
  const MAX_BYTES_AUDIOS_NO_PEDIDO = 20 * 1024 * 1024;
  const AUDIO_OK = /^audio\/(?:ogg|wav)$/;
  const EXTENSAO_DO_AUDIO = Object.freeze(Object.assign(Object.create(null), { 'audio/ogg': '.ogg', 'audio/wav': '.wav' }));

  /** O nome com que o áudio fica: o do arquivo, limpo (como o da foto), com a extensão do formato em que ele ficou. */
  function nomeDoAudio(original, tipo) {
    const ext = typeof tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DO_AUDIO, tipo) ? EXTENSAO_DO_AUDIO[tipo] : '.ogg';
    return nomeLimpo(original, ext, 'audio');
  }

  /** "1:05", "12:30", "1:02:03" (segundos inteiros; o que não é número vira 0:00). */
  function duracaoLegivel(segundos) {
    const s = Math.max(0, Math.round(typeof segundos === 'number' && Number.isFinite(segundos) ? segundos : 0));
    const dois = (x) => String(x).padStart(2, '0');
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${dois(m)}:${dois(s % 60)}` : `${m}:${dois(s % 60)}`;
  }

  /** A referência de um áudio na fala da pessoa (a parte { audio }), conferida: { id, nome, tamanho, tipo, segundos }, ou null. */
  function audioDaParte(parte) {
    const a = objetoSimples(parte) ? parte.audio : null;
    if (!objetoSimples(a) || typeof a.id !== 'string' || !ID_AUDIO_OK.test(a.id)) return null;
    const tipo = typeof a.tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DO_AUDIO, a.tipo) ? a.tipo : 'audio/ogg';
    const tamanho = Number.isSafeInteger(a.tamanho) && a.tamanho >= 0 ? a.tamanho : 0;
    const segundos = typeof a.segundos === 'number' && Number.isFinite(a.segundos) && a.segundos > 0 ? Math.min(Math.round(a.segundos * 10) / 10, MAX_SEGUNDOS_AUDIO) : 0;
    return { id: a.id, nome: nomeDoAudio(a.nome, tipo), tamanho, tipo, segundos };
  }

  /** O texto que vai antes de cada áudio no pedido (o nome entre aspas e a duração). */
  function rotuloDoAudio(audio, foi, semOuvir = false) {
    const quanto = audio.segundos ? `, ${duracaoLegivel(Math.max(1, audio.segundos))}` : '';
    return foi
      ? `[áudio que a pessoa mandou: "${audio.nome}"${quanto}]`
      : semOuvir ? `[áudio que a pessoa mandou: "${audio.nome}"${quanto} (o som não foi: você não ouve áudio; se a pergunta for sobre ele, diga isso)]`
      : `[áudio que a pessoa mandou: "${audio.nome}"${quanto} (o som não foi junto desta vez: passou do limite de áudios de um pedido ou não está mais guardado neste navegador; se precisar dele, peça para a pessoa mandar de novo)]`;
  }

  /** Quantos bytes um áudio de `segundos` tem em WAV (o cabeçalho e 16 bits por amostra, em TAXA_AUDIO). */
  function tamanhoEmWav(segundos) {
    const s = typeof segundos === 'number' && Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos, MAX_SEGUNDOS_AUDIO + 1) : 0;
    return 44 + Math.round(s * TAXA_AUDIO) * 2;
  }

  /**
   * Os áudios da conversa que vão como som no próximo pedido: os mais novos primeiro, até `max` e `maxBytes`. `emWav`:
   * o som vai em WAV (o Google recusou o Opus), e cada áudio guardado em Opus conta pelo tamanho que terá em WAV.
   */
  function audiosParaMandar(historico, { max = MAX_AUDIOS_NO_PEDIDO, maxBytes = MAX_BYTES_AUDIOS_NO_PEDIDO, emWav = false } = {}) {
    const daParte = emWav
      ? (p) => { const a = audioDaParte(p); return a && a.tipo !== 'audio/wav' ? { ...a, tamanho: tamanhoEmWav(a.segundos) } : a; }
      : audioDaParte;
    return anexosParaMandar(historico, daParte, MAX_AUDIO, max, maxBytes);
  }

  // O CRC do Ogg (RFC 3533): polinômio 0x04c11db7, sem reflexão, começando em 0, sobre a página com o campo do CRC zerado
  let TABELA_CRC_OGG = null;
  function crcOgg(bytes) {
    if (!TABELA_CRC_OGG) {
      TABELA_CRC_OGG = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let r = i << 24;
        for (let k = 0; k < 8; k++) r = (r & 0x80000000) ? ((r << 1) ^ 0x04c11db7) : (r << 1);
        TABELA_CRC_OGG[i] = r >>> 0;
      }
    }
    let crc = 0;
    for (let i = 0; i < bytes.length; i++) crc = ((crc << 8) ^ TABELA_CRC_OGG[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
    return crc;
  }

  /**
   * Quantas amostras (a 48 kHz) um pacote Opus tem, pelo byte TOC (RFC 6716, 3.1): o tamanho do quadro pela
   * configuração e quantos quadros pelo código. 0 = pacote que não vale (vazio, sem a contagem, mais de 120 ms).
   */
  function amostrasDoPacoteOpus(p) {
    if (!(p instanceof Uint8Array) || p.length < 1) return 0;
    const config = p[0] >> 3;
    const quadro = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
    const codigo = p[0] & 3;
    let quadros = 1;
    if (codigo === 1 || codigo === 2) quadros = 2;
    else if (codigo === 3) { if (p.length < 2) return 0; quadros = p[1] & 0x3f; }
    const total = quadros * quadro;
    return total > 0 && total <= 5760 ? total : 0;
  }

  /** O pre-skip de um cabeçalho OpusHead (o `description` que o codificador do navegador dá), ou null se não é um. */
  function preSkipDoCabecalho(d) {
    const b = d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : d && d.buffer instanceof ArrayBuffer ? new Uint8Array(d.buffer, d.byteOffset || 0, d.byteLength) : null;
    if (!b || b.length < 19) return null;
    for (let i = 0; i < 8; i++) if (b[i] !== 'OpusHead'.charCodeAt(i)) return null;
    if ((b[8] & 0xf0) !== 0) return null; // a versão 0.x (só o 1 existe)
    return b[10] | (b[11] << 8);
  }

  /**
   * Os pacotes Opus (mono) de um codificador -> um arquivo .ogg (RFC 7845): o OpusHead sozinho na primeira página, o
   * OpusTags na segunda e o som nas seguintes (no máximo 50 pacotes, uns 1 s, por página). `amostras48`: quantas
   * amostras (a 48 kHz) o som original tem; a última página corta o que o codificador pôs a mais no fim.
   */
  function oggOpus({ pacotes, preSkip = 312, taxaDeEntrada = TAXA_AUDIO, amostras48 = null, serie = 1, fornecedor = 'gemini-code' } = {}) {
    if (!Array.isArray(pacotes) || !pacotes.length) throw new Error('sem som para guardar');
    const paginas = [];
    let sequencia = 0;
    const pagina = (dados, granulo, tipo) => {
      const lacos = [];
      for (const d of dados) { let n = d.length; while (n >= 255) { lacos.push(255); n -= 255; } lacos.push(n); }
      if (lacos.length > 255) throw new Error('página Ogg cheia demais');
      const out = new Uint8Array(27 + lacos.length + dados.reduce((s, d) => s + d.length, 0));
      const v = new DataView(out.buffer);
      out.set([0x4f, 0x67, 0x67, 0x53], 0); // "OggS", versão 0
      out[5] = tipo;
      v.setUint32(6, granulo % 0x100000000, true);
      v.setUint32(10, Math.floor(granulo / 0x100000000), true);
      v.setUint32(14, serie >>> 0, true);
      v.setUint32(18, sequencia++, true);
      out[26] = lacos.length;
      out.set(lacos, 27);
      let o = 27 + lacos.length;
      for (const d of dados) { out.set(d, o); o += d.length; }
      v.setUint32(22, crcOgg(out), true);
      paginas.push(out);
    };
    const cabeca = new Uint8Array(19);
    const vc = new DataView(cabeca.buffer);
    for (let i = 0; i < 8; i++) cabeca[i] = 'OpusHead'.charCodeAt(i);
    cabeca[8] = 1; // versão
    cabeca[9] = 1; // um canal
    vc.setUint16(10, preSkip & 0xffff, true);
    vc.setUint32(12, taxaDeEntrada >>> 0, true); // a taxa do som de entrada (só informativa)
    pagina([cabeca], 0, 0x02); // o começo do fluxo
    const nomeDoFornecedor = Array.from(String(fornecedor), (c) => c.charCodeAt(0) & 0x7f);
    const tags = new Uint8Array(8 + 4 + nomeDoFornecedor.length + 4);
    for (let i = 0; i < 8; i++) tags[i] = 'OpusTags'.charCodeAt(i);
    new DataView(tags.buffer).setUint32(8, nomeDoFornecedor.length, true);
    tags.set(nomeDoFornecedor, 12); // e nenhum comentário (o arquivo novo não leva nada do original)
    pagina([tags], 0, 0);
    const total = pacotes.reduce((s, p) => s + amostrasDoPacoteOpus(p), 0);
    const fim = typeof amostras48 === 'number' && Number.isFinite(amostras48) && amostras48 >= 0 ? Math.min(total, preSkip + amostras48) : total;
    let granulo = 0;
    let anterior = 0;
    for (let i = 0; i < pacotes.length;) {
      const dados = [];
      let lacos = 0;
      while (i < pacotes.length && dados.length < 50) {
        const n = Math.floor(pacotes[i].length / 255) + 1;
        if (lacos + n > 255) break;
        lacos += n;
        granulo += amostrasDoPacoteOpus(pacotes[i]);
        dados.push(pacotes[i++]);
      }
      if (!dados.length) throw new Error('pacote de som grande demais');
      const ultima = i >= pacotes.length;
      // a última página diz onde o som acaba (nunca antes da página anterior)
      const g = ultima ? Math.max(anterior, fim) : granulo;
      pagina(dados, g, ultima ? 0x04 : 0);
      anterior = g;
    }
    const out = new Uint8Array(paginas.reduce((s, p) => s + p.length, 0));
    let o = 0;
    for (const p of paginas) { out.set(p, o); o += p.length; }
    return out;
  }

  /** O som (amostras de -1 a 1, mono) -> um arquivo .wav PCM de 16 bits (o que sobra no navegador sem Opus). */
  function wavPcm16(amostras, taxa = TAXA_AUDIO) {
    const n = amostras && typeof amostras.length === 'number' ? amostras.length : 0;
    const out = new Uint8Array(44 + n * 2);
    const v = new DataView(out.buffer);
    const ascii = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
    ascii(0, 'RIFF');
    v.setUint32(4, 36 + n * 2, true);
    ascii(8, 'WAVE');
    ascii(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); // PCM
    v.setUint16(22, 1, true); // mono
    v.setUint32(24, taxa, true);
    v.setUint32(28, taxa * 2, true);
    v.setUint16(32, 2, true);
    v.setUint16(34, 16, true);
    ascii(36, 'data');
    v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const s = Math.max(-1, Math.min(1, amostras[i] || 0));
      v.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // v0.102.0: os vídeos que a pessoa manda no chat. O vídeo original não sai do aparelho: o navegador tira até
  // MAX_QUADROS quadros (desenhados de novo, no máximo LADO_QUADRO px, em JPEG: nada dos metadados do arquivo, nem o
  // lugar da gravação, nem o aparelho) e refaz o som como o de um áudio (16 kHz, mono, em Opus ou WAV). É isso que a IA
  // recebe: cada quadro com o tempo dele e o som. A conversa guarda a referência ({ video }, antes do texto); os quadros
  // e o som ficam juntos num "pacote" cifrado (pacoteDoVideo), e o vídeo original, pequeno, cifrado à parte, para tocar.
  // ---------------------------------------------------------------------------
  const ID_VIDEO_OK = /^video_[a-f0-9]{16}$/;
  const MAX_QUADROS = 32;
  const LADO_QUADRO = 768;
  const MAX_QUADRO = 512 * 1024; // um quadro em JPEG (uns 80 KB, em geral)
  const MAX_QUADRO_BASE64 = Math.ceil(MAX_QUADRO / 3) * 4;
  const MAX_SEGUNDOS_VIDEO = 6 * 60 * 60;
  const MAX_PACOTE = MAX_QUADROS * MAX_QUADRO + MAX_AUDIO + 64 * 1024;
  const MAX_VIDEOS_NO_PEDIDO = 3;
  // de quadros e som, além das fotos (12 MB) e dos áudios (20 MB): o pedido fica abaixo de 75 MB em base64 (o Google aceita 100 MB)
  const MAX_BYTES_VIDEOS_NO_PEDIDO = 24 * 1024 * 1024;
  const EXTENSAO_DO_VIDEO = Object.freeze(Object.assign(Object.create(null), {
    'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/3gpp': '.3gp', 'video/x-msvideo': '.avi',
  }));
  // por que o som não foi junto (o rótulo diz para a IA, a bandeja diz para a pessoa)
  const SEM_SOM = Object.freeze(Object.assign(Object.create(null), {
    mudo: 'sem som: o vídeo não tem som, ou o navegador não conseguiu abrir o som dele',
    silencio: 'sem som: o som do vídeo é só silêncio',
    grande: 'sem som: o arquivo é grande demais para abrir o som aqui no navegador',
    longo: 'sem som: o som vai só nos vídeos de até 15 minutos',
  }));
  const MAGIA_PACOTE = 'GCV1';
  const MAX_CABECALHO_PACOTE = 64 * 1024;
  const JPEG_OK = /^image\/jpeg$/;

  /** O nome com que o vídeo fica: o do arquivo, limpo (como o da foto), com a extensão do formato dele. */
  function nomeDoVideo(original, tipo) {
    const ext = typeof tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DO_VIDEO, tipo) ? EXTENSAO_DO_VIDEO[tipo] : '.mp4';
    return nomeLimpo(original, ext, 'video');
  }
  const inteiro = (x, max) => (Number.isSafeInteger(x) && x >= 0 ? Math.min(x, max) : 0);
  const segundosDe = (x, max) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(Math.round(x * 10) / 10, max) : 0);

  /**
   * A referência de um vídeo na fala da pessoa (a parte { video }), conferida: { id, nome, tamanho (do pacote), original
   * (os bytes do arquivo), tipo, segundos, largura, altura, quadros, som: { tipo, tamanho, segundos } | null, semSom },
   * ou null.
   */
  function videoDaParte(parte) {
    const v = objetoSimples(parte) ? parte.video : null;
    if (!objetoSimples(v) || typeof v.id !== 'string' || !ID_VIDEO_OK.test(v.id)) return null;
    const tipo = typeof v.tipo === 'string' && Object.prototype.hasOwnProperty.call(EXTENSAO_DO_VIDEO, v.tipo) ? v.tipo : 'video/mp4';
    const s = objetoSimples(v.som) && typeof v.som.tipo === 'string' && AUDIO_OK.test(v.som.tipo)
      ? { tipo: v.som.tipo, tamanho: inteiro(v.som.tamanho, MAX_AUDIO), segundos: segundosDe(v.som.segundos, MAX_SEGUNDOS_AUDIO) } : null;
    const semSom = !s && typeof v.semSom === 'string' && Object.prototype.hasOwnProperty.call(SEM_SOM, v.semSom) ? v.semSom : '';
    return {
      id: v.id, nome: nomeDoVideo(v.nome, tipo), tamanho: inteiro(v.tamanho, MAX_PACOTE), original: inteiro(v.original, Number.MAX_SAFE_INTEGER), tipo,
      segundos: segundosDe(v.segundos, MAX_SEGUNDOS_VIDEO), largura: inteiro(v.largura, 100000), altura: inteiro(v.altura, 100000),
      quadros: inteiro(v.quadros, MAX_QUADROS), som: s, semSom: s ? '' : (semSom || 'mudo'),
    };
  }

  /** O tempo de um quadro: "0,5 s" e "12,0 s" no primeiro minuto (com o décimo), "1:05" depois. */
  function tempoDoQuadro(t) {
    const x = typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
    return x < 60 ? `${x.toFixed(1).replace('.', ',')} s` : duracaoLegivel(x);
  }
  /** "1,8 s", "1 min 5 s" (o espaço entre dois quadros). */
  function intervaloLegivel(s) {
    if (!(s > 0)) return '';
    if (s < 60) return `${(Math.round(s * 10) / 10).toFixed(s < 10 ? 1 : 0).replace('.', ',')} s`;
    const t = Math.round(s);
    return t % 60 ? `${Math.floor(t / 60)} min ${t % 60} s` : `${t / 60} min`;
  }

  /**
   * O texto que vai antes de um vídeo no pedido: o nome entre aspas, a duração e o que vai dele. `foi`: { quadros, som }
   * (o que vai neste pedido: quantos quadros e se o som vai) ou null (nada foi desta vez).
   */
  function rotuloDoVideo(video, foi, semVer = false) {
    const quanto = video.segundos ? `, ${duracaoLegivel(Math.max(1, video.segundos))}` : '';
    const inicio = `[vídeo que a pessoa mandou: "${video.nome}"${quanto}`;
    if (!foi && semVer) return `${inicio} (os quadros não foram: você não vê imagens; se a pergunta for sobre o vídeo, diga isso)]`;
    if (!foi) return `${inicio} (os quadros e o som não foram junto desta vez: passou do limite de vídeos de um pedido ou não está mais guardado neste navegador; se precisar dele, peça para a pessoa mandar de novo)]`;
    const n = foi.quadros;
    const cada = n > 1 && video.segundos ? `, um a cada ${intervaloLegivel(video.segundos / n)}` : '';
    const quadros = n === 1 ? 'vai 1 quadro, com o tempo dele' : `vão ${n} quadros${cada}, cada um com o tempo dele`;
    let som;
    if (foi.som) som = video.som && video.segundos && video.som.segundos < video.segundos - 1 ? `e o som dos primeiros ${duracaoLegivel(video.som.segundos)}` : 'e o som';
    else som = foi.semOuvir ? 'sem o som, que você não ouve' : `${SEM_SOM[video.semSom] || SEM_SOM.mudo}`;
    return `${inicio} (${quadros}; ${som}). Você não vê o vídeo inteiro: só ${n === 1 ? 'este quadro' : 'estes quadros'}${foi.som ? ' e o som' : ''}]`;
  }

  /**
   * Os vídeos da conversa que vão (quadros e som) no próximo pedido: os mais novos primeiro, até `max` e `maxBytes`.
   * `emWav`: o som vai em WAV (o Google recusou o Opus), e conta pelo tamanho que terá em WAV.
   */
  function videosParaMandar(historico, { max = MAX_VIDEOS_NO_PEDIDO, maxBytes = MAX_BYTES_VIDEOS_NO_PEDIDO, emWav = false } = {}) {
    const daParte = (p) => {
      const v = videoDaParte(p);
      if (!v || !emWav || !v.som || v.som.tipo === 'audio/wav') return v;
      return { ...v, tamanho: Math.max(0, v.tamanho - v.som.tamanho) + tamanhoEmWav(v.som.segundos) };
    };
    return anexosParaMandar(historico, daParte, MAX_PACOTE, max, maxBytes);
  }

  /**
   * Os quadros e o som de um vídeo -> um "pacote" (os bytes que ficam guardados, cifrados): "GCV1", o tamanho do
   * cabeçalho (32 bits), o cabeçalho em JSON ({ quadros: [{ t, n }], som: { tipo, n } | null }) e os bytes, na ordem.
   * `quadros`: [{ t (segundos), bytes (JPEG) }]; `som`: { tipo (audio/ogg ou audio/wav), bytes } ou null.
   */
  function pacoteDoVideo({ quadros, som = null } = {}) {
    if (!Array.isArray(quadros) || !quadros.length || quadros.length > MAX_QUADROS) throw new Error('quadros: de 1 a 32');
    for (const q of quadros) {
      if (!objetoSimples(q) || !(q.bytes instanceof Uint8Array) || !q.bytes.length || q.bytes.length > MAX_QUADRO || !ehJpeg(q.bytes)) throw new Error('quadro inválido');
    }
    if (som !== null && (!objetoSimples(som) || typeof som.tipo !== 'string' || !AUDIO_OK.test(som.tipo) || !(som.bytes instanceof Uint8Array) || !som.bytes.length || som.bytes.length > MAX_AUDIO)) throw new Error('som inválido');
    const cabecalho = new TextEncoder().encode(JSON.stringify({
      quadros: quadros.map((q) => ({ t: segundosDoQuadro(q.t), n: q.bytes.length })),
      som: som ? { tipo: som.tipo, n: som.bytes.length } : null,
    }));
    const total = 8 + cabecalho.length + quadros.reduce((s, q) => s + q.bytes.length, 0) + (som ? som.bytes.length : 0);
    const out = new Uint8Array(total);
    for (let i = 0; i < 4; i++) out[i] = MAGIA_PACOTE.charCodeAt(i);
    new DataView(out.buffer).setUint32(4, cabecalho.length, true);
    out.set(cabecalho, 8);
    let o = 8 + cabecalho.length;
    for (const q of quadros) { out.set(q.bytes, o); o += q.bytes.length; }
    if (som) out.set(som.bytes, o);
    return out;
  }
  const ehJpeg = (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const segundosDoQuadro = (t) => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? Math.min(Math.round(t * 100) / 100, MAX_SEGUNDOS_VIDEO) : 0);

  /**
   * O contrário de pacoteDoVideo, conferindo tudo (o pacote vem do armazenamento): { quadros: [{ t, bytes }], som:
   * { tipo, bytes } | null }, ou null se algo não confere (os tamanhos têm de somar exatamente o pacote).
   */
  function lerPacoteDoVideo(b) {
    if (!(b instanceof Uint8Array) || b.length < 8 || b.length > MAX_PACOTE + MAX_CABECALHO_PACOTE) return null;
    for (let i = 0; i < 4; i++) if (b[i] !== MAGIA_PACOTE.charCodeAt(i)) return null;
    const h = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(4, true);
    if (h < 2 || h > MAX_CABECALHO_PACOTE || 8 + h > b.length) return null;
    let c;
    try { c = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(8, 8 + h))); } catch { return null; }
    if (!objetoSimples(c) || !Array.isArray(c.quadros) || !c.quadros.length || c.quadros.length > MAX_QUADROS) return null;
    let o = 8 + h;
    const quadros = [];
    for (const q of c.quadros) {
      if (!objetoSimples(q) || typeof q.t !== 'number' || !Number.isFinite(q.t) || q.t < 0 || q.t > MAX_SEGUNDOS_VIDEO) return null;
      if (!Number.isSafeInteger(q.n) || q.n < 3 || q.n > MAX_QUADRO || o + q.n > b.length) return null;
      const bytes = b.subarray(o, o + q.n);
      if (!ehJpeg(bytes)) return null;
      quadros.push({ t: q.t, bytes });
      o += q.n;
    }
    let som = null;
    if (c.som !== null && c.som !== undefined) {
      const x = c.som;
      if (!objetoSimples(x) || typeof x.tipo !== 'string' || !AUDIO_OK.test(x.tipo) || !Number.isSafeInteger(x.n) || x.n < 12 || x.n > MAX_AUDIO || o + x.n > b.length) return null;
      const bytes = b.subarray(o, o + x.n);
      const f = formatoDoArquivo(bytes);
      if (!f || f.tipo !== x.tipo) return null;
      som = { tipo: x.tipo, bytes };
      o += x.n;
    }
    return o === b.length ? { quadros, som } : null;
  }

  /**
   * O formato de um arquivo pelos primeiros bytes (nunca pelo nome nem pelo tipo que o navegador diz): { tipo, midia }
   * (midia: imagem, video ou audio), ou null se não é nenhum que a página conheça. Só JPEG, PNG e WebP vão ao Gemini
   * como estão; as outras imagens (GIF, BMP, HEIC, AVIF) a página abre (se o navegador souber) e desenha de novo.
   */
  function formatoDoArquivo(b) {
    if (!b || typeof b.length !== 'number' || b.length < 12) return null;
    const ascii = (i, n) => { let s = ''; for (let k = i; k < i + n; k++) s += String.fromCharCode(b[k] & 0xff); return s; };
    const de = (tipo, midia) => ({ tipo, midia });
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return de('image/jpeg', 'imagem');
    if (b[0] === 0x89 && ascii(1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return de('image/png', 'imagem');
    if (ascii(0, 4) === 'RIFF') {
      const forma = ascii(8, 4);
      if (forma === 'WEBP') return de('image/webp', 'imagem');
      if (forma === 'WAVE') return de('audio/wav', 'audio');
      if (forma === 'AVI ') return de('video/x-msvideo', 'video');
      return null;
    }
    if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return de('image/gif', 'imagem');
    if (ascii(0, 2) === 'BM' && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return de('image/bmp', 'imagem');
    if (ascii(4, 4) === 'ftyp') {
      const marca = ascii(8, 4);
      if (marca === 'avif' || marca === 'avis') return de('image/avif', 'imagem');
      if (marca === 'mif1' || marca === 'msf1') {
        // a marca genérica do HEIF: o que ele é está nas marcas compatíveis (do byte 16 até o fim da caixa ftyp, dentro
        // dos bytes lidos). Um AVIF com "mif1" na frente (há programas que gravam assim) não é foto do iPhone.
        const fim = Math.min(b.length, ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0);
        for (let i = 16; i + 4 <= fim; i += 4) {
          const compativel = ascii(i, 4);
          if (compativel === 'avif' || compativel === 'avis') return de('image/avif', 'imagem');
        }
        return de('image/heic', 'imagem');
      }
      if (/^(?:heic|heix|hevc|hevx|heim|heis)$/.test(marca)) return de('image/heic', 'imagem');
      if (/^M4[ABP] $/.test(marca)) return de('audio/mp4', 'audio');
      if (marca === 'qt  ') return de('video/quicktime', 'video');
      if (/^3g[p2]/.test(marca)) return de('video/3gpp', 'video');
      return de('video/mp4', 'video');
    }
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return de('video/webm', 'video');
    if (ascii(0, 4) === 'OggS') return de('audio/ogg', 'audio');
    if (ascii(0, 4) === 'fLaC') return de('audio/flac', 'audio');
    if (ascii(0, 5) === '#!AMR') return de('audio/amr', 'audio');
    if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return de('audio/mpeg', 'audio');
    return null;
  }

  /** Bytes -> base64, em pedaços (String.fromCharCode com milhões de argumentos estoura a pilha). */
  function paraBase64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /**
   * O corpo do pedido ao Gemini. v0.88.0: `imagem` ({ mimeType, data }) vai na última fala da pessoa (nunca no
   * histórico guardado); `esquema` (o responseSchema do Gemini) pede a resposta em JSON nesse formato. v0.101.0:
   * `fotos` (um Map id -> { mimeType, data }): as fotos da conversa que vão como imagem (limparHistorico). v0.102.0:
   * `audios` (o mesmo, de áudio): os áudios da conversa que vão como som; `videos` (Map id -> { quadros: [{ t,
   * mimeType, data }], som: { mimeType, data } | null }): os vídeos que vão em quadros e som.
   */
  function montarPedido({ historico, sistema = '', ultra = false, modelo = PADRAO.normal, limites = {}, seguranca = null, imagem = null, esquema = null, ferramentas = null, fotos = null, audios = null, videos = null, documentos = null, nivel = '', semPensar = false, pesquisa = false } = {}) {
    // v0.96.0: as ferramentas da IA (só o criar_imagem do chat); nunca junto do esquema JSON (o design)
    const declaradas = Array.isArray(ferramentas) && ferramentas.length && !esquema ? ferramentas : null;
    // v0.105.0: a pesquisa no Google (as fontes voltam no groundingMetadata); só sem as outras ferramentas e sem o esquema
    const pesquisar = pesquisa === true && !declaradas && !esquema;
    const gen = {};
    const p = semPensar ? null : pensamentoPara(modelo, ultra, nivel);
    if (p) gen.thinkingConfig = p;
    if (ultra) {
      const lim = Number(limites && Object.prototype.hasOwnProperty.call(limites, modelo) ? limites[modelo] : 0) || 0;
      gen.maxOutputTokens = lim ? Math.min(lim, MAX_SAIDA_ULTRA) : 32768;
    }
    if (esquema && typeof esquema === 'object' && !Array.isArray(esquema)) {
      gen.responseMimeType = 'application/json';
      gen.responseSchema = esquema;
    }
    const contents = limparHistorico(historico, { ferramentas: declaradas ? declaradas.map((f) => (f && typeof f.name === 'string' ? f.name : '')).filter(Boolean) : false, fotos, audios, videos, documentos });
    const ultima = contents[contents.length - 1];
    if (imagem && ultima && ultima.role === 'user' && IMAGEM_OK.test(String(imagem.mimeType)) && typeof imagem.data === 'string'
      && imagem.data.length <= MAX_IMAGEM && BASE64_OK.test(imagem.data)) {
      ultima.parts.push({ inlineData: { mimeType: imagem.mimeType, data: imagem.data } });
    }
    return {
      contents,
      ...(sistema ? { systemInstruction: { parts: [{ text: String(sistema) }] } } : {}),
      ...(declaradas ? { tools: [{ functionDeclarations: declaradas }] } : pesquisar ? { tools: [{ googleSearch: {} }] } : {}),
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

  /**
   * O texto (sem os pensamentos), o motivo do fim e um bloqueio, de um evento. v0.96.0: e as chamadas de ferramenta
   * (`chamadas`: as partes functionCall, limpas, com o id e a assinatura do pensamento; o Google manda cada uma inteira,
   * num pedaço só).
   */
  // ---------------------------------------------------------------------------
  // v0.105.0: a pesquisa no Google com fontes. Liga sozinha só quando o pedido precisa de algo de agora (notícia, preço,
  // placar, previsão, "pesquise"); as fontes que o Google devolve são conferidas (só https, tamanhos limitados).
  // ---------------------------------------------------------------------------
  const MAX_FONTES = 10;
  // eslint-disable-next-line no-control-regex
  const INVISIVEIS_FONTE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u2069\ufeff]/g;
  const PRECISA_PESQUISAR = /\b(?:pesquis[ea]r?|procur[ea]r? na (?:internet|web)|busqu?[ea]r? na (?:internet|web)|no google|na internet agora|hoje|atualmente|nesta semana|esta semana|este m[eê]s|ultimas?|recentes?|noticias?|not[ií]cias?|pre[cç]o|cota[cç][aã]o|quanto (?:esta|est[aá]|ta|t[aá]|custa)|quem ganhou|placar|resultado do jogo|previs[aã]o do tempo|clima (?:em|de|hoje)|tempo (?:em|hoje)|lan[cç]amento|lan[cç]ou|site oficial)\b/i;
  /** Este pedido precisa de informação de agora (pesquisar no Google)? */
  function precisaPesquisar(texto) {
    const t = typeof texto === 'string' ? texto.slice(0, 4000) : '';
    return t.trim().length >= 6 && PRECISA_PESQUISAR.test(t);
  }
  /** As fontes e as pesquisas de um evento (groundingMetadata), conferidas. */
  function fontesDoEvento(c) {
    const g = c && c.groundingMetadata && typeof c.groundingMetadata === 'object' ? c.groundingMetadata : null;
    if (!g) return { fontes: [], consultas: [] };
    const fontes = (Array.isArray(g.groundingChunks) ? g.groundingChunks : []).slice(0, MAX_FONTES * 2).map((x) => {
      const w = x && x.web && typeof x.web === 'object' ? x.web : null;
      const uri = w && typeof w.uri === 'string' && w.uri.length <= 2048 && /^https:\/\/[^\s<>"]+$/.test(w.uri) ? w.uri : '';
      if (!uri) return null;
      const titulo = typeof w.title === 'string' ? w.title.replace(INVISIVEIS_FONTE, '').trim().slice(0, 120) : '';
      return { uri, titulo };
    }).filter(Boolean);
    const consultas = (Array.isArray(g.webSearchQueries) ? g.webSearchQueries : []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 6)
      .map((q) => q.replace(INVISIVEIS_FONTE, ' ').replace(/\s+/g, ' ').trim().slice(0, 200));
    return { fontes, consultas };
  }
  /** Junta as fontes (sem repetir o endereço), no máximo MAX_FONTES. */
  function juntarFontes(antes, novas) {
    const out = Array.isArray(antes) ? antes.slice(0, MAX_FONTES) : [];
    for (const f of Array.isArray(novas) ? novas : []) {
      if (out.length >= MAX_FONTES) break;
      if (f && !out.some((x) => x.uri === f.uri)) out.push(f);
    }
    return out;
  }

  function partesDoEvento(ev) {
    const c = ev && Array.isArray(ev.candidates) ? ev.candidates[0] : null;
    const parts = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
    const pesquisa = fontesDoEvento(c); // v0.105.0: só vem quando o Google mandou fontes ou pesquisas
    return {
      ...(pesquisa.fontes.length || pesquisa.consultas.length ? pesquisa : {}),
      texto: parts.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join(''),
      chamadas: parts.filter((p) => p && p.functionCall).map(parteDeFerramenta).filter((p) => p && p.functionCall),
      fim: (c && typeof c.finishReason === 'string' && c.finishReason) || '',
      bloqueio: (ev && ev.promptFeedback && typeof ev.promptFeedback.blockReason === 'string' && ev.promptFeedback.blockReason) || '',
      uso: (ev && ev.usageMetadata) || null, // v0.107.0: os tokens (o último evento traz o total)
    };
  }
  const FIM_BLOQUEADO = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'RECITATION']);

  // ---------------------------------------------------------------------------
  // Os erros: o que tenta de novo sozinho, e o que vira um texto claro
  // ---------------------------------------------------------------------------
  /**
   * Um erro do Gemini -> { repetir, esperaMs, mensagem, tipo, limiteZero?, cotaDoDia?, chaveRuim?, modeloSumiu? }.
   * v0.83.0: o motivo vem de gemini-erros-nucleo.js (o mesmo do site e do terminal): o `reason` que o Google manda nos
   * detalhes, a cota que estourou (a do minuto ou a do dia) e a frase dele, sem chave nem IP. A cota do dia não repete
   * sozinha (o Google às vezes pede "tente em 33 s", mas ela só volta à meia-noite do horário do Pacífico).
   */
  function classificarErro({ status, corpo, retryAfter, agora } = {}) {
    const r = E.lerErro({ status, corpo, retryAfter, agora });
    return {
      repetir: r.repetir, esperaMs: r.esperaMs, tipo: r.tipo,
      // o que repete vira "<isto>: tentando de novo em N s"; o resto é a frase inteira, com o que fazer
      mensagem: r.repetir ? r.titulo : E.textoParaPessoa(r, { chave: 'Guarde a nova na aba Chave.' }),
      ...(r.tipo === 'sem-cota' ? { limiteZero: true } : {}),
      ...(r.tipo === 'cota-do-dia' ? { cotaDoDia: true } : {}),
      ...(r.trocarChave ? { chaveRuim: true } : {}),
      ...(r.tipo === 'modelo-sumiu' ? { modeloSumiu: true } : {}),
      status: r.status, // v0.102.0: o HTTP (o 400 de um pedido com som em Opus vai de novo em WAV)
    };
  }

  /** O histórico para continuar uma resposta cortada: o que já veio, e o pedido para seguir dali. */
  function pedidoParaContinuar(historico, parcial) {
    return [...(Array.isArray(historico) ? historico : []), { role: 'model', parts: [{ text: String(parcial) }] }, { role: 'user', parts: [{ text: CONTINUAR }] }];
  }

  // ---------------------------------------------------------------------------
  // O cofre (v0.74.0: tudo criptografado — a chave do Gemini e os dados do app)
  // ---------------------------------------------------------------------------
  // Envelope: uma chave dos dados (DK, AES-GCM 256) cifra a chave do Gemini e tudo o que o app guarda. A DK fica
  // guardada só cifrada por uma chave de cima (KEK):
  //   - sem senha: a "mestra", AES-GCM criada no navegador com extractable = false (nem a página exporta);
  //   - com a senha do app: uma chave tirada da senha (PBKDF2-SHA256, 600 mil voltas, sal aleatório), que só existe na
  //     memória depois de destrancar. Sem a senha, nem quem abre este navegador lê a chave ou as conversas.
  // Trocar de modo (pôr, trocar ou tirar a senha) só recifra a DK, numa gravação só (`lote`, uma transação).
  // Aberta, a DK é importada não exportável. Do v0.73.0 (a chave cifrada direto pela mestra) passa sozinho.
  const PBKDF2_VOLTAS = 600000;
  const MIN_SENHA = 8;
  const SESSAO_MS = 15 * 60 * 1000; // v0.88.0: o mesmo tempo sem uso que tranca o app
  const erroTrancado = () => Object.assign(new Error('o app está trancado: digite a senha do app'), { trancado: true });
  const erroSemChave = () => Object.assign(new Error('falta a chave do Gemini: ponha na aba Chave'), { semChave: true });

  /**
   * `cripto`: o crypto do navegador (getRandomValues e subtle); `ler(id)`, `guardar(id, valor)` e `apagar(id)`: a loja
   * do cofre no IndexedDB (nos testes, um Map); `lote(ops)`: as gravações juntas, numa transação ({ k, v } ou
   * { k, apagar: true }; sem ele, uma depois da outra). `voltas`: as do PBKDF2 (só os testes mudam). `sessao`
   * (v0.88.0, `{ ler(), guardar(texto), apagar() }`): onde a aba guarda a metade dela da sessão (o sessionStorage na
   * página); sem ela, cada documento pede a senha de novo. `sessaoMs` e `agora`: o prazo da sessão e o relógio.
   */
  function criarCofre({ cripto, guardar, ler, apagar, lote = null, voltas = PBKDF2_VOLTAS, sessao = null, sessaoMs = SESSAO_MS, agora = () => Date.now() }) {
    const subtle = cripto.subtle;
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const gravar = lote || (async (ops) => { for (const o of ops) { if (o.apagar) await apagar(o.k); else await guardar(o.k, o.v); } });
    let dk = null; // a chave dos dados, aberta (não exportável), só na memória
    let idDaSessao = null; // a sessão desta aba (v0.88.0)

    const aleatorio = (n) => cripto.getRandomValues(new Uint8Array(n));
    async function cifrarBytes(chave, bytes) {
      const iv = aleatorio(12);
      return { iv, dados: new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, chave, bytes)) };
    }
    const decifrarBytes = async (chave, r) => new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: r.iv }, chave, r.dados));
    const importarDK = (bytes, exportavel = false) => subtle.importKey('raw', bytes, { name: 'AES-GCM' }, exportavel, ['encrypt', 'decrypt']);
    async function chaveDaSenha(senha, sal, n) {
      const base = await subtle.importKey('raw', enc.encode(String(senha)), 'PBKDF2', false, ['deriveKey']);
      return subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: n, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    const novaMestra = () => subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

    // -------------------------------------------------------------------------
    // v0.88.0: a sessão da aba. Com a senha do app, o site tem várias páginas (o chat, o estudo, o xadrez...), e cada
    // uma é um documento novo: a chave dos dados aberta na memória some ao trocar de página. Destrancar cria uma
    // sessão — a chave dos dados cifrada por uma chave que só existe juntando duas metades: a base (não exportável,
    // aqui no armazenamento, em "sessoes") e o sal (na aba: o sessionStorage). Uma aba nova não tem o sal; quem copiar
    // o armazenamento não tem o sal; a sessão vence depois de `sessaoMs` sem uso, e trancar apaga as sessões.
    // -------------------------------------------------------------------------
    const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    const doHex = (t) => new Uint8Array(String(t).match(/../g).map((x) => parseInt(x, 16)));
    const TOKEN_OK = /^([0-9a-f]{24})\.([0-9a-f]{64})$/;
    const INFO_SESSAO = enc.encode('gemini-code-web sessao v1');
    const chaveDaSessao = (base, sal) => subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: INFO_SESSAO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const lerTokenDaAba = () => { try { return sessao ? sessao.ler() : null; } catch { return null; } };
    const apagarTokenDaAba = () => { try { if (sessao) sessao.apagar(); } catch { /* sem armazenamento */ } };
    const MAX_SESSOES = 20;
    /** As sessões guardadas, sem as vencidas (no máximo `max`: as que vencem por último). */
    async function lerSessoes(max = MAX_SESSOES) {
      const todas = await ler('sessoes');
      const agoraMs = agora();
      const vivas = Object.entries(todas && typeof todas === 'object' ? todas : {})
        .filter(([id, x]) => /^[0-9a-f]{24}$/.test(id) && x && x.base && x.envelope && Number(x.ate) > agoraMs)
        .sort((a, b) => b[1].ate - a[1].ate).slice(0, max);
      return Object.fromEntries(vivas);
    }
    /** Depois de destrancar com a senha (os bytes da chave dos dados ainda na mão): a sessão desta aba. */
    async function novaSessao(bytesDK) {
      if (!sessao) return;
      const bruta = aleatorio(32);
      const base = await subtle.importKey('raw', bruta, 'HKDF', false, ['deriveKey']);
      bruta.fill(0);
      const sal = aleatorio(32);
      const id = hex(aleatorio(12));
      const envelopeDaSessao = await cifrarBytes(await chaveDaSessao(base, sal), bytesDK);
      const todas = await lerSessoes(MAX_SESSOES - 1);
      todas[id] = { base, envelope: envelopeDaSessao, ate: agora() + sessaoMs };
      await guardar('sessoes', todas);
      try { sessao.guardar(`${id}.${hex(sal)}`); } catch { /* sem armazenamento: esta página só */ }
      idDaSessao = id;
    }
    /** A chave dos dados pela sessão da aba (sem a senha), ou null (sem sessão, vencida, de outro cofre). */
    async function retomarSessao() {
      const m = TOKEN_OK.exec(lerTokenDaAba() || '');
      if (!m) return null;
      const todas = await lerSessoes();
      const s = todas[m[1]];
      if (!s) { apagarTokenDaAba(); return null; }
      try {
        const bytesDK = await decifrarBytes(await chaveDaSessao(s.base, doHex(m[2])), s.envelope);
        const k = await importarDK(bytesDK);
        bytesDK.fill(0);
        idDaSessao = m[1];
        return k;
      } catch {
        apagarTokenDaAba();
        return null;
      }
    }

    /** A DK aberta (cria tudo na primeira vez se `criar`), ou null sem nada guardado. Trancado: erro. */
    async function abrir({ criar = false } = {}) {
      if (dk) return dk;
      const senha = await ler('senha');
      const envelope = await ler('envelope');
      if (senha) {
        if (!envelope) throw new Error('o cofre está incompleto: apague tudo deste aparelho e comece de novo');
        const k = await retomarSessao();
        if (k) { dk = k; return dk; }
        throw erroTrancado();
      }
      const mestra = await ler('mestra');
      if (envelope && mestra) {
        dk = await importarDK(await decifrarBytes(mestra, envelope));
        return dk;
      }
      const antiga = await ler('chave');
      if (!criar && !(mestra && antiga)) return null;
      // a primeira vez (ou o cofre do v0.73.0: a chave cifrada direto pela mestra): uma DK nova, cifrada pela mestra
      const kek = mestra || await novaMestra();
      const bytesDK = aleatorio(32);
      const ops = [];
      if (!mestra) ops.push({ k: 'mestra', v: kek });
      ops.push({ k: 'envelope', v: await cifrarBytes(kek, bytesDK) });
      const nova = await importarDK(bytesDK);
      if (antiga && antiga.dados && !antiga.dk) {
        let claro;
        try { claro = await decifrarBytes(kek, antiga); } catch { claro = null; } // a mestra sumiu: a chave antiga se perdeu
        if (claro) ops.push({ k: 'chave', v: { ...(await cifrarBytes(nova, claro)), desde: Number(antiga.desde) || Date.now(), dk: 1 } });
        else ops.push({ k: 'chave', apagar: true });
      }
      await gravar(ops);
      bytesDK.fill(0);
      dk = nova;
      return dk;
    }

    return {
      /** Só o que dá para mostrar: se há chave (e desde quando), se há senha e se está trancado. Nunca a chave. */
      async estado() {
        const c = await ler('chave');
        const comSenha = Boolean(await ler('senha'));
        // v0.88.0: outra página desta aba já destrancou (a sessão): abre sem pedir a senha de novo
        if (comSenha && !dk) { const k = await retomarSessao(); if (k) dk = k; }
        return { guardada: Boolean(c && c.dados), ...(c && c.dados ? { desde: Number(c.desde) || 0 } : {}), comSenha, trancado: comSenha && !dk };
      },
      async guardarChave(texto) {
        const t = String(texto || '').trim();
        if (!CHAVE_OK.test(t)) throw new Error('formato de chave inválido: confira se você copiou a chave completa do Google AI Studio (começa com AQ. ou AIza), sem espaços ou texto extra');
        const k = await abrir({ criar: true });
        await guardar('chave', { ...(await cifrarBytes(k, enc.encode(t))), desde: Date.now(), dk: 1 });
        return true;
      },
      /** Abre a chave só para `fn` (o pedido ao Google) e devolve o que `fn` devolver. */
      async usarChave(fn) {
        const k = await abrir();
        const c = await ler('chave');
        if (!c || !c.dados || !k) throw erroSemChave();
        let claro;
        try {
          claro = dec.decode(await decifrarBytes(k, c));
        } catch (e) {
          throw Object.assign(new Error('a chave guardada não abre mais (o navegador trocou o cofre): guarde de novo na aba Chave'), { semChave: true, cause: e });
        }
        return fn(claro);
      },
      /** Um valor do app -> o registro cifrado (JSON por dentro). */
      async cifrar(valor) {
        const k = await abrir({ criar: true });
        return { cifrado: 2, ...(await cifrarBytes(k, enc.encode(JSON.stringify(valor === undefined ? null : valor)))) };
      },
      /** O contrário de cifrar. */
      async decifrar(registro) {
        const k = await abrir();
        if (!k) throw new Error('o cofre deste aparelho sumiu: os dados guardados não abrem mais');
        return JSON.parse(dec.decode(await decifrarBytes(k, registro)));
      },
      ehCifrado: (v) => Boolean(v && typeof v === 'object' && v.cifrado === 2 && v.iv && v.dados),
      /** v0.96.0: bytes do app (uma imagem criada) -> o registro cifrado, sem passar por JSON (uma foto 4K tem megas). */
      async cifrarBinario(bytes) {
        if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes: um Uint8Array');
        const k = await abrir({ criar: true });
        return { cifrado: 3, ...(await cifrarBytes(k, bytes)) };
      },
      /** O contrário de cifrarBinario: os bytes. */
      async decifrarBinario(registro) {
        const k = await abrir();
        if (!k) throw new Error('o cofre deste aparelho sumiu: os dados guardados não abrem mais');
        return decifrarBytes(k, registro);
      },
      ehCifradoBinario: (v) => Boolean(v && typeof v === 'object' && v.cifrado === 3 && v.iv && v.dados),
      /** Põe (ou troca) a senha do app. Com senha já posta, precisa da `atual`. */
      async definirSenha(nova, { atual = null } = {}) {
        const s = String(nova || '');
        if (s.length < MIN_SENHA) throw new Error(`a senha precisa de pelo menos ${MIN_SENHA} letras, números ou símbolos (uma frase é melhor)`);
        const senha = await ler('senha');
        const envelope = await ler('envelope');
        let bytesDK;
        if (senha) {
          const kek = await chaveDaSenha(atual == null ? '' : atual, senha.sal, senha.voltas);
          try { bytesDK = await decifrarBytes(kek, envelope); } catch { throw new Error('a senha atual não confere'); }
        } else {
          await abrir({ criar: true });
          bytesDK = await decifrarBytes(await ler('mestra'), await ler('envelope'));
        }
        const sal = aleatorio(16);
        const kekNova = await chaveDaSenha(s, sal, voltas);
        const novoEnvelope = await cifrarBytes(kekNova, bytesDK);
        // v0.88.0: a senha nova vale para todas as abas: as sessões de antes acabam (esta aba ganha uma nova)
        await gravar([{ k: 'senha', v: { sal, voltas } }, { k: 'envelope', v: novoEnvelope }, { k: 'mestra', apagar: true }, { k: 'sessoes', apagar: true }]);
        dk = await importarDK(bytesDK);
        try { await novaSessao(bytesDK); } catch { /* sem a sessão: as outras páginas pedem a senha */ }
        bytesDK.fill(0);
        return true;
      },
      /** Tira a senha (volta à mestra do navegador). Precisa da senha atual. */
      async tirarSenha(atual) {
        const senha = await ler('senha');
        if (!senha) return false;
        const kek = await chaveDaSenha(String(atual == null ? '' : atual), senha.sal, senha.voltas);
        let bytesDK;
        try { bytesDK = await decifrarBytes(kek, await ler('envelope')); } catch { throw new Error('a senha atual não confere'); }
        const mestra = await novaMestra();
        await gravar([{ k: 'mestra', v: mestra }, { k: 'envelope', v: await cifrarBytes(mestra, bytesDK) }, { k: 'senha', apagar: true }, { k: 'sessoes', apagar: true }]);
        dk = await importarDK(bytesDK);
        bytesDK.fill(0);
        apagarTokenDaAba();
        idDaSessao = null;
        return true;
      },
      /** Destranca com a senha do app. @returns {Promise<boolean>} false = senha errada */
      async destrancar(senhaDigitada) {
        const senha = await ler('senha');
        if (!senha) return true;
        const kek = await chaveDaSenha(String(senhaDigitada == null ? '' : senhaDigitada), senha.sal, senha.voltas);
        let bytesDK;
        try { bytesDK = await decifrarBytes(kek, await ler('envelope')); } catch { return false; }
        dk = await importarDK(bytesDK);
        try { await novaSessao(bytesDK); } catch { /* sem a sessão: as outras páginas pedem a senha de novo */ }
        bytesDK.fill(0);
        return true;
      },
      /**
       * Tranca (com senha): a chave dos dados sai da memória. Sem senha, não há o que trancar. v0.88.0: `todas` (o
       * botão Trancar) acaba as sessões de todas as abas; sem ela (o tempo sem uso desta aba), só a desta.
       */
      async trancar({ todas = true } = {}) {
        if (!(await ler('senha'))) return dk === null;
        dk = null;
        if (todas) await apagar('sessoes');
        else if (idDaSessao) {
          const vivas = await lerSessoes();
          delete vivas[idDaSessao];
          await guardar('sessoes', vivas);
        }
        idDaSessao = null;
        apagarTokenDaAba();
        return true;
      },
      /** v0.88.0: a pessoa está usando: a sessão desta aba vale por mais `sessaoMs`. */
      async tocarSessao() {
        if (!idDaSessao || !dk) return false;
        const vivas = await lerSessoes();
        if (!vivas[idDaSessao]) return false;
        vivas[idDaSessao].ate = agora() + sessaoMs;
        await guardar('sessoes', vivas);
        return true;
      },
      /** v0.88.0: outra aba trancou tudo: esta esquece a chave dos dados (sem mexer no armazenamento). */
      esquecer() { dk = null; idDaSessao = null; apagarTokenDaAba(); },
      /** Apaga só a chave do Gemini (os dados do app continuam abrindo). */
      async apagarChave() { await apagar('chave'); },
      /** Apaga tudo do cofre (depois disso, os dados cifrados não abrem mais: apague-os junto). */
      async apagarTudo() {
        await gravar([{ k: 'chave', apagar: true }, { k: 'envelope', apagar: true }, { k: 'mestra', apagar: true }, { k: 'senha', apagar: true }, { k: 'sessoes', apagar: true }]);
        dk = null;
        idDaSessao = null;
        apagarTokenDaAba();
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
    'Nunca escreva no código uma chave, senha, token ou string de conexão (como a do MongoDB): um site de uma página é público, e quem abrir vê tudo. Se o site precisar de banco de dados ou de uma API com chave, diga que isso precisa de um servidor (por exemplo, uma função da hospedagem com a chave nas variáveis de ambiente) e deixe o lugar marcado no código.',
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
    API, CHAVE_OK, MODELO_OK, PADRAO, ESPERAS_MS, MAX_CONTINUACOES, MAX_HTML, MAX_SAIDA_ULTRA, CONTINUAR, REGRAS_DO_CRIADOR, FIM_BLOQUEADO, MAX_ARGS,
    escolherModelos, pensamentoPara, limparHistorico, parteDeFerramenta, montarPedido, enderecoDe, criarLeitorSSE, partesDoEvento, classificarErro,
    MAX_FONTES, precisaPesquisar, fontesDoEvento, juntarFontes,
    pedidoParaContinuar, criarCofre, extrairHtml, pedidoDeMudanca, PBKDF2_VOLTAS, MIN_SENHA, SESSAO_MS,
    // v0.101.0: as fotos do chat
    ID_FOTO_OK, MAX_FOTOS_POR_FALA, MAX_FOTOS_NO_PEDIDO, MAX_BYTES_FOTOS_NO_PEDIDO, MAX_FOTO, MAX_NOME_FOTO,
    nomeDaFoto, fotoDaParte, rotuloDaFoto, nomesDaConversa, fotosParaMandar, formatoDoArquivo, paraBase64,
    // v0.102.0: os áudios do chat
    ID_AUDIO_OK, TAXA_AUDIO, MAX_SEGUNDOS_AUDIO, MAX_AUDIO, MAX_AUDIOS_NO_PEDIDO, MAX_BYTES_AUDIOS_NO_PEDIDO, tamanhoEmWav,
    ID_VIDEO_OK, MAX_QUADROS, LADO_QUADRO, MAX_QUADRO, MAX_SEGUNDOS_VIDEO, MAX_PACOTE, MAX_VIDEOS_NO_PEDIDO, MAX_BYTES_VIDEOS_NO_PEDIDO, SEM_SOM,
    nomeDoVideo, videoDaParte, tempoDoQuadro, rotuloDoVideo, videosParaMandar, pacoteDoVideo, lerPacoteDoVideo,
    nomeDoAudio, duracaoLegivel, audioDaParte, rotuloDoAudio, audiosParaMandar, amostrasDoPacoteOpus, preSkipDoCabecalho,
    oggOpus, wavPcm16, crcOgg,
    // v0.108.0: a voz da IA
    VOZES, MAX_TEXTO_FALA, MAX_FALA, pedidoDeFala, falaDaResposta, wavDoPcm,
  };
});
