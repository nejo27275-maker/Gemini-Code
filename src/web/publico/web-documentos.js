/* web-documentos.js (v0.116.0) — os documentos do chat da versão web e do app (PDF, Word, Excel, PowerPoint, livro, código, texto). O
 * arquivo é aberto aqui mesmo, no navegador (documentos-trabalho.js): para a IA vai o texto dele, ou o próprio PDF quando é preciso ver a
 * página. O arquivo e o texto ficam cifrados no cofre (web-api.js). O que é igual no aparelho está no documento-nucleo.js. */
(function () {
  'use strict';
  const N = window.DocumentoNucleo;
  const PRAZO_MS = 120000;
  const MAX_ARQUIVO = 60 * 1024 * 1024;

  /**
   * Abre o arquivo e devolve o que o src/documentos.js leu ({ tipo, titulo, total, texto, cortado, semTexto, imagens, trancado }). O erro traz `codigo`: 'senha' e 'senha-errada' pedem a
   * senha do PDF, que só serve para abrir (não fica guardada nem vai para a IA).
   */
  function abrir(arquivo, { senha = '', sinal = null, aoAndar = () => {} } = {}) {
    const erro = (codigo, mensagem) => Object.assign(new Error(mensagem), { codigo });
    return new Promise((ok, falha) => {
      if (sinal && sinal.aborted) { falha(erro('parado', 'cancelado')); return; }
      const w = new Worker('/documentos-trabalho.js');
      const fim = (fn, x) => { clearTimeout(relogio); if (sinal) sinal.removeEventListener('abort', aoParar); w.terminate(); fn(x); };
      const aoParar = () => fim(falha, erro('parado', 'cancelado'));
      const relogio = setTimeout(() => fim(falha, erro('prazo', 'este documento demorou demais para abrir')), PRAZO_MS);
      if (sinal) sinal.addEventListener('abort', aoParar, { once: true });
      w.onmessage = ({ data }) => {
        if (typeof data.andou === 'number') { aoAndar(data.andou); return; }
        if (data.ok) fim(ok, data.r); else fim(falha, erro(data.codigo, data.erro));
      };
      w.onerror = (ev) => { ev.preventDefault(); fim(falha, erro('sem-leitor', 'o leitor de documentos não carregou: confira a internet e tente de novo')); };
      w.postMessage({ arquivo, nome: String(arquivo.name || ''), senha });
    });
  }

  // ---------------------------------------------------------------------------
  // um documento comprido em partes (o código só vem quando a conversa tem um)
  // ---------------------------------------------------------------------------
  let carregando = null;
  function trechos() {
    if (!carregando) {
      carregando = new Promise((ok, falha) => {
        const s = document.createElement('script');
        s.src = '/documentos-web.js';
        s.async = true;
        s.onload = () => ok(window.GeminiModulos.carregar('documentos/trechos.js'));
        s.onerror = () => { s.remove(); falha(new Error('não baixou')); };
        document.head.append(s);
      }).catch((e) => { carregando = null; throw e; });
    }
    return carregando;
  }
  const cortados = new Map(); // id -> os blocos dele (cortar de novo a cada mensagem seria à toa)

  /** Os documentos da conversa, do mais antigo para o mais novo. */
  function daConversa(historico) {
    const vistos = new Map();
    for (const m of historico) for (const p of m && m.role === 'user' && Array.isArray(m.parts) ? m.parts : []) { const d = N.docDaParte(p); if (d) vistos.set(d.id, d); }
    return [...vistos.values()];
  }
  /** O começo de um texto, até uma quebra de linha. */
  const comecoDe = (t, max) => { const i = t.lastIndexOf('\n', max); return t.slice(0, i > max / 2 ? i : max); };

  /**
   * Os documentos da conversa neste pedido (null se não há nenhum): `para(ia)` dá o que vai de cada um, conforme quem responde (null: o
   * Gemini), num Map id -> { texto, pdf? } que o limparHistorico põe no lugar da referência; `compridos()`, os que foram em partes, que
   * a ferramenta ler_documento lê. `textoDe(id)` e `pdfDe(id)`: o texto e o arquivo (em base64) guardados, ou null.
   */
  function paraOPedido(historico, { pedido = '', novos = [], textoDe, pdfDe }) {
    const docs = daConversa(historico);
    if (!docs.length) return null;
    const compridos = new Map();
    const prontos = new Map();
    const para = (ia) => {
      const quem = !ia ? 'gemini' : ia.formato === 'anthropic' ? 'claude' : 'outra';
      if (!prontos.has(quem)) prontos.set(quem, montar(N.LIMITES[quem]));
      return prontos.get(quem);
    };
    const montar = async (limites) => {
      const mapa = new Map();
      const como = N.plano(docs, { pedido, novos, limites });
      for (const d of docs) {
        const qual = como.get(d.id);
        if (qual === 'pdf') {
          const pdf = await pdfDe(d.id);
          if (pdf) { mapa.set(d.id, { texto: N.comOPdf(d), pdf }); continue; }
        }
        const texto = ['inteiro', 'partes'].includes(qual) || (qual === 'pdf' && !d.ver) ? await textoDe(d.id) : null;
        if (texto === null) { mapa.set(d.id, { texto: N.soONome(d, qual) }); continue; }
        if (qual !== 'partes') { mapa.set(d.id, { texto: N.blocoInteiro(d, texto) }); continue; }
        const T = await trechos();
        if (!cortados.has(d.id)) cortados.set(d.id, T.blocos(texto));
        const blocos = cortados.get(d.id);
        compridos.set(d.id, { nome: d.nome, blocos });
        mapa.set(d.id, { texto: N.blocoComprido(d, { comeco: comecoDe(texto, limites.comeco), mapa: T.mapa(blocos, limites.mapa), partes: T.relevantes(blocos, pedido, limites.partes) }) });
      }
      return mapa;
    };
    return { para, compridos: () => [...compridos.values()] };
  }

  /** A ferramenta da IA para um documento comprido (só depois de um ir em partes): a declaração e a resposta. */
  const declaracao = () => window.GeminiModulos.carregar('documentos/trechos.js').declaracao;
  const responder = (compridos, args) => window.GeminiModulos.carregar('documentos/trechos.js').responder(compridos, args);

  window.GeminiWebDocumentos = Object.freeze({ abrir, paraOPedido, declaracao, responder, MAX_ARQUIVO, esquecer: () => cortados.clear() });
})();
