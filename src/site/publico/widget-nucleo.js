/* widget-nucleo.js (v0.107.0) — o núcleo do widget do Gemini Code na tela inicial do Android: o texto que o widget mostra
 * (Markdown -> texto com negrito e letra de código), o formato de linhas que o app lê (montarSaida), os avisos e a
 * instrução da IA. UMD: o mesmo arquivo roda no gemini-code do Termux (src/widget.js) e dentro do app do Android, sem o
 * Termux (src/web/publico/widget-motor.js). O Java do app só lê o formato: nenhuma regra dessas é repetida lá.
 *
 * Nada escrito pela IA vira estilo, linha nova nem outro campo da saída: uma barra que veio no texto sempre sai dobrada. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./markdown-nucleo'), require('./formula-nucleo'), require('./conversas-nucleo'));
  else raiz.WidgetNucleo = fabrica(raiz.MarkdownNucleo, raiz.FormulaNucleo, raiz.GeminiConversas);
})(typeof self !== 'undefined' ? self : this, (M, F, N) => {
  'use strict';

  const MARCA_SAIDA = '@gemini-code-widget 1';
  const MAX_PERGUNTA = 4000;
  const MAX_FALAS = 12; // as mensagens que o widget mostra
  const MAX_RESPOSTA = 6000; // letras da última resposta
  const MAX_FALA_ANTIGA = 1200; // letras das outras
  const MAX_TURNOS_ENVIADOS = 20; // o que vai para a IA: as últimas perguntas com as respostas
  const MAX_BYTES_ENVIADOS = 200 * 1024;
  const RESTO_NO_CHAT = '… (o resto está no chat)';

  /** O que cada problema diz para a pessoa (o texto aparece no widget). */
  const TEXTOS = Object.freeze(Object.assign(Object.create(null), {
    vazia: 'Escreva ou fale uma pergunta.',
    longa: `A pergunta é grande demais para o widget (até ${MAX_PERGUNTA} letras). Mande pelo chat.`,
    segredo: 'Achei uma chave ou senha no seu texto e não mandei nada. Escreva sem ela.',
    'sem-chave': 'Para responder, falta a sua chave do Gemini (é grátis). Cole a chave no app e a resposta vem.',
    'chave-recusada': 'O Google recusou a sua chave do Gemini. Troque a chave no app.',
    trancada: 'O Gemini Code está protegido por senha, e o widget não pode pedir a senha. Converse pelo chat.',
    demorou: 'A resposta demorou demais e eu parei. Tente de novo ou faça uma pergunta menor.',
    'sem-resposta': 'A IA não respondeu nada desta vez. Tente de novo.',
    falhou: 'Algo deu errado. Tente de novo.',
  }));
  const textoDoMotivo = (motivo) => (Object.prototype.hasOwnProperty.call(TEXTOS, motivo) ? TEXTOS[motivo] : TEXTOS.falhou);

  // eslint-disable-next-line no-control-regex
  const CONTROLES = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/g;
  /** Texto para mostrar ou guardar: sem controles nem inversão de direção; a tabulação vira espaço. */
  const limpo = (t) => (typeof t === 'string' ? t : '').replace(/\r\n?/g, '\n').replace(CONTROLES, '').replace(/\t/g, '  ');
  const limparPergunta = (t) => limpo(t).trim();

  // -------------------------------------------------------------------------
  // Markdown -> o texto do widget
  // -------------------------------------------------------------------------
  /**
   * Escapa um texto para uma linha da saída: "\\" é a barra, "\n" a quebra, "\b".."\B" o negrito e "\c".."\C" a letra de
   * código. Uma barra que veio no texto sempre sai dobrada, então nada escrito pela IA vira estilo nem linha nova.
   */
  const escapar = (t) => t.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');

  /** Junta o texto escapado, contando só as letras que aparecem, até `max`. */
  function criarTexto(max) {
    let saida = '';
    let visiveis = 0;
    let cheio = false;
    let prefixo = '';
    const abertos = { b: 0, c: 0 };
    const por = (t) => {
      if (cheio || !t) return;
      let s = t;
      if (visiveis + s.length > max) {
        cheio = true;
        s = s.slice(0, Math.max(0, max - visiveis));
        if (/[\ud800-\udbff]$/.test(s)) s = s.slice(0, -1); // não corta um emoji ao meio
      }
      visiveis += s.length;
      saida += escapar(s);
    };
    const dentroDe = (mais, fn) => { const antes = prefixo; prefixo += mais; fn(); prefixo = antes; };
    const estilo = (k, abrir) => {
      if (cheio) return; // o que ficou aberto fecha no fim
      abertos[k] += abrir ? 1 : -1;
      if (abrir ? abertos[k] === 1 : abertos[k] === 0) saida += `\\${abrir ? k : k.toUpperCase()}`;
    };
    return {
      por,
      linha: () => por(`\n${prefixo}`),
      com: (k, fn) => { estilo(k, true); fn(); estilo(k, false); },
      citar: (fn) => { por('│ '); dentroDe('│ ', fn); },
      recuar: (fn) => dentroDe('  ', fn), // as linhas de dentro de um item da lista
      fim: () => {
        for (const k of ['c', 'b']) if (abertos[k] > 0) saida += `\\${k.toUpperCase()}`;
        return cheio ? `${saida}${escapar(RESTO_NO_CHAT)}` : saida;
      },
    };
  }

  function porInline(t, nos) {
    for (const n of Array.isArray(nos) ? nos : []) {
      if (n.t === 'texto') t.por(n.v);
      else if (n.t === 'quebra') t.linha();
      else if (n.t === 'codigo') t.com('c', () => t.por(n.v));
      else if (n.t === 'negrito') t.com('b', () => porInline(t, n.filhos));
      else if (n.t === 'formula') { // uma conta vira texto corrido, como no terminal: x², √2, 1/3
        const conta = `${n.bloco ? '' : n.antes}${F.paraTexto(n.tex)}${n.depois}`;
        if (n.bloco) t.linha();
        conta.split('\n').forEach((l, i) => { if (i) t.linha(); t.por(l); });
        if (n.bloco) t.linha();
      } else if (n.t === 'sub' || n.t === 'sup') {
        const so = n.filhos.length === 1 && n.filhos[0].t === 'texto' ? n.filhos[0].v : '';
        if (/^[\p{L}\p{N}+-]{1,12}$/u.test(so)) t.por(F.paraTexto(`x${n.t === 'sub' ? '_' : '^'}{${so}}`).slice(1)); // H₂O
        else porInline(t, n.filhos);
      } else if (n.t === 'link') {
        let host = '';
        try { host = new URL(n.href).host; } catch { /* sem endereço legível */ }
        // um endereço solto comprido vira só o site; um link com nome mostra o site de verdade ao lado (como no chat)
        if (n.nu) t.por(n.href.length > 60 && host ? `${host}/…` : n.href);
        else { porInline(t, n.filhos); if (host) t.por(` (${host})`); }
      } else porInline(t, n.filhos); // itálico e riscado: só o texto
    }
  }

  function porBlocos(t, blocos, naLista = false) {
    let antes = null;
    for (const b of blocos) {
      if (b.tipo === 'regua') continue;
      if (antes) { t.linha(); if (!naLista && b.tipo !== 'lista' && antes !== 'titulo') t.linha(); }
      antes = b.tipo;
      if (b.tipo === 'titulo') t.com('b', () => porInline(t, b.inline));
      else if (b.tipo === 'paragrafo') porInline(t, b.inline);
      else if (b.tipo === 'codigo') t.com('c', () => b.texto.split('\n').forEach((l, i) => { if (i) t.linha(); t.por(l); }));
      else if (b.tipo === 'formula') `${F.paraTexto(b.tex)}${b.depois || ''}`.split('\n').forEach((l, i) => { if (i) t.linha(); t.por(l); });
      else if (b.tipo === 'citacao') {
        t.citar(() => {
          if (b.titulo) { t.com('b', () => t.por(b.titulo)); if (b.blocos.length) t.linha(); }
          porBlocos(t, b.blocos);
        });
      } else if (b.tipo === 'lista') {
        let n = b.ordenada ? b.itens[0].numero : 0;
        b.itens.forEach((it, i) => {
          if (i) t.linha();
          // o número que a IA escreveu vale; só "1. 1. 1." é o jeito preguiçoso de contar
          if (b.ordenada && i && it.numero !== b.itens[i - 1].numero) n = it.numero;
          t.por(it.marcado === true ? '☑ ' : it.marcado === false ? '☐ ' : b.ordenada ? `${n}. ` : '• ');
          n++;
          t.recuar(() => porBlocos(t, it.blocos, true));
        });
      } else if (b.tipo === 'tabela') {
        // numa tela pequena, cada linha da tabela vira uma linha de texto: "Brasil: Capital Brasília · Moeda real"
        b.linhas.forEach((celulas, i) => {
          if (i) t.linha();
          celulas.forEach((c, k) => {
            if (k === 0) { t.com('b', () => porInline(t, c)); return; }
            t.por(k === 1 ? ': ' : ' · ');
            if (celulas.length > 2 && b.cabecalho[k].length) { porInline(t, b.cabecalho[k]); t.por(' '); }
            porInline(t, c);
          });
        });
      }
    }
  }

  /** A resposta da IA (Markdown) no texto escapado do widget: o mesmo leitor de Markdown das páginas do site. */
  function paraTexto(markdown, max = MAX_RESPOSTA) {
    const t = criarTexto(max);
    porBlocos(t, M.analisar(limpo(markdown)));
    return t.fim();
  }
  /** Um texto comum (a fala da pessoa) no texto escapado. */
  function textoComum(texto, max = MAX_FALA_ANTIGA) {
    const t = criarTexto(max);
    t.por(limpo(texto));
    return t.fim();
  }

  // -------------------------------------------------------------------------
  // A saída que o app do Android lê (app/android, Resposta.java)
  // -------------------------------------------------------------------------
  /**
   * A marca, os campos (um por linha, "nome=valor") e "fim". Uma saída sem "fim" foi cortada no caminho.
   * @param {{ estado: 'ok'|'erro', motivo?, texto?, conversa?, titulo?, encerrada?, falas? }} r
   */
  function montarSaida(r) {
    const linhas = [MARCA_SAIDA, `estado=${r.estado === 'ok' ? 'ok' : 'erro'}`];
    if (r.motivo) linhas.push(`motivo=${String(r.motivo).replace(/[^a-z0-9-]/g, '')}`);
    if (r.texto) linhas.push(`texto=${textoComum(r.texto, 600)}`);
    if (typeof r.conversa === 'string' && N.ID_OK.test(r.conversa)) linhas.push(`conversa=${r.conversa}`);
    if (r.titulo) linhas.push(`titulo=${textoComum(limpo(r.titulo).replace(/\n/g, ' '), 100)}`);
    if (r.encerrada) linhas.push('encerrada=1');
    const falas = (Array.isArray(r.falas) ? r.falas : []).slice(-MAX_FALAS);
    falas.forEach((f, i) => {
      const max = i === falas.length - 1 ? MAX_RESPOSTA : MAX_FALA_ANTIGA;
      if (f.quem === 'voce') linhas.push(`fala=voce|${textoComum(f.texto, max)}`);
      else if (f.quem === 'agente' && f.texto) linhas.push(`fala=ia|${paraTexto(f.texto, max)}`);
    });
    linhas.push('fim');
    return `${linhas.join('\n')}\n`;
  }
  /** Um problema, no formato de quem responde: { estado: 'erro', motivo, texto }. */
  const erro = (motivo, texto, resto = {}) => ({ estado: 'erro', motivo, texto: texto || textoDoMotivo(motivo), ...resto });
  /** O texto de um erro qualquer (do Gemini, da rede) numa linha curta e limpa. */
  const erroNumaLinha = (t) => limpo(String(t || '')).replace(/\s+/g, ' ').trim().slice(0, 500);

  // -------------------------------------------------------------------------
  // O pedido à IA
  // -------------------------------------------------------------------------
  function dataDeAgora(agora = new Date()) {
    let fuso = '';
    try { fuso = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* sem o nome do fuso */ }
    return `${agora.toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${fuso ? ` (${fuso})` : ''}`;
  }
  /**
   * A instrução da resposta no widget. `leArquivos`: no Termux, o agente tem as ferramentas de leitura. `dados` (v0.114.0), de onde
   * vem o que é de agora: 'junto' (o app já buscou, e o resultado vai com a pergunta), 'pesquisar' (a ferramenta, no Termux) ou nada.
   */
  const DE_AGORA = Object.freeze({
    __proto__: null,
    junto: 'O app acabou de procurar na internet o que esta pergunta quer, e o resultado vai junto dela: responda com ele, dizendo a fonte e de quando é. ',
    pesquisar: 'O que é de agora (o tempo, uma cotação, as notícias) você procura com pesquisar, dizendo a fonte e de quando é; se ela não achar, diga isso em vez de inventar. ',
    nada: 'Você não tem dados ao vivo (o tempo, placares, preços de hoje): se perguntarem, diga isso em vez de inventar. ',
  });
  const instrucao = (agora, { leArquivos = true, dados = 'nada' } = {}) => 'Você está respondendo pelo widget do Gemini Code, na tela inicial do Android da pessoa. A tela é pequena: '
    + 'responda direto, na língua dela, em poucas linhas (até umas 6, ou uma lista curta); só dê uma resposta longa se ela pedir. '
    + 'Evite tabelas e blocos de código, a não ser que ela peça. A conversa continua de uma pergunta para a outra. '
    + `Aqui você só conversa${leArquivos ? ' e lê arquivos' : ''}: não muda nada, não roda comandos, não abre apps, não cria imagens, e ninguém pode confirmar nada. `
    + 'Se o pedido precisar disso, diga em uma frase que dá para fazer tocando em "Abrir no chat", que continua esta mesma conversa. '
    + (DE_AGORA[dados] || DE_AGORA.nada)
    + `Agora são ${dataDeAgora(agora)}.`;

  /** O que vai para a IA: as últimas perguntas com as respostas (a conversa guardada continua inteira). */
  function recentes(historico) {
    const falas = [];
    historico.forEach((m, i) => { if (m.role === 'user' && !m.parts.some((p) => p && p.functionResponse)) falas.push(i); });
    let h = historico;
    if (falas.length > MAX_TURNOS_ENVIADOS) {
      h = [{ role: 'user', parts: [{ text: N.AVISO_CORTE }] }, { role: 'model', parts: [{ text: 'Certo.' }] }, ...historico.slice(falas[falas.length - MAX_TURNOS_ENVIADOS])];
    }
    return N.encurtar(h, MAX_BYTES_ENVIADOS).historico;
  }

  return Object.freeze({
    MARCA_SAIDA, MAX_PERGUNTA, MAX_FALAS, MAX_RESPOSTA, MAX_FALA_ANTIGA, MAX_TURNOS_ENVIADOS, RESTO_NO_CHAT, TEXTOS,
    limpo, limparPergunta, paraTexto, textoComum, montarSaida, erro, erroNumaLinha, dataDeAgora, instrucao, recentes,
  });
});
