/* resposta-nucleo.js (v0.103.0) — a resposta mais rápida, com mais informação e bem escrita. O mesmo arquivo roda nas
 * páginas, na versão web e no Node (o chat do terminal e o site do celular):
 *   - avaliar(texto): o que o pedido precisa, decidido no aparelho em menos de um milésimo de segundo, sem gastar um
 *     pedido ao Gemini. Um "oi" não espera a IA pensar como numa prova de matemática, e só um pedido de criar (um site,
 *     um texto, um programa) passa antes pelo "Melhorar o pedido";
 *   - pensamento(modelo, nivel): quanto a IA pensa antes de escrever (o que mais demora até a primeira palavra);
 *   - regras({ tamanho, voz }): como a IA escreve (português certo, contas e tabelas que a tela desenha) e o que a
 *     resposta tem que trazer (a resposta primeiro; depois dados, exemplos, passos e cuidados), no tamanho escolhido.
 * Na dúvida, o pedido conta como mais difícil do que é: a pressa nunca tira o raciocínio de quem precisa dele. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiResposta = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_LIDO = 4000; // para decidir, o começo do pedido basta
  const LONGO = 1200; // um pedido deste tamanho já traz um trabalho
  const CURTO = 160;
  const MAX_CRIAR = 900; // acima disso, o pedido de criar já vem detalhado

  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');
  /** Sem acento, em minúsculas e com um espaço só: "Você é…" e "voce e" são o mesmo pedido. */
  const simples = (t) => comoTexto(t).slice(0, MAX_LIDO).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  // ------------------------------------------------------------------------------------------------------------------
  // O que o pedido precisa
  // ------------------------------------------------------------------------------------------------------------------
  // o que se diz antes do pedido ("oi, por favor, eu quero que você me...")
  const RODEIO = /^(?:(?:oi+|ola|opa|e ai|ei|bom dia|boa tarde|boa noite|gemini|ia|tuim|entao|agora|por favor|pfv?r?|pf|voce|vc|tu|eu|pode|poderia|consegue|conseguiria|quero|queria|gostaria|preciso|quer|que|de|da|me|para mim|pra mim|uma?|so|ai)[\s,.!?:-]+)*/;
  const VERBO_DE_CRIAR = /^(?:cri(?:a|e|ar|es)|fa(?:z|ca|cas)|fazer|ger(?:a|e|ar)|escrev(?:a|e|er)|mont(?:a|e|ar)|desenvolv(?:a|e|er)|program(?:a|e|ar)|constru(?:a|ir)|constroi|elabor(?:a|e|ar)|bol(?:a|e|ar)|redi(?:ja|gir)|planej(?:a|e|ar)|projet(?:a|e|ar)|prepar(?:a|e|ar)|invent(?:a|e|ar)|desenh(?:a|e|ar)|produz(?:a|ir)?|compo(?:nha|r|e)|melhor(?:a|e|ar)|refa(?:z|ca)|adapt(?:a|e|ar))\b/;
  // "faz sentido?", "faz quanto tempo?": não é um pedido de criar
  const NAO_E_CRIAR = /^(?:faz (?:sentido|mal|bem|tempo|quanto|diferenca|parte|calor|frio|sol)|melhor (?:que|do|de|jeito|forma|hora|opcao)|projeto|programa(?:s)? (?:de tv|da tv)|desenha isso)\b/;

  const DIFICIL = new RegExp([
    // raciocínio, provas e contas de várias etapas
    '\\b(?:resolv\\w+|demonstr\\w+|prov(?:e|ar) (?:que|por)|equac\\w+|inequac\\w+|integra(?:l|is)|derivad\\w+|matriz(?:es)?|probabilidade\\w*|estatistic\\w+|otimiz\\w+|bhaskara|trigonometr\\w+|algoritm\\w+|enigma|charada|quebra-cabeca|logica)\\b',
    // análise, decisão e planejamento
    '\\b(?:analis\\w+|estrateg\\w+|planej\\w+|cronograma|orcamento|contrat\\w+|dissertac\\w+|redac\\w+|artigo|monografia|tcc|relatorio|diagnostic\\w+|investig\\w+|pros e contras|vantagens e desvantagens|passo a passo|em detalhes?|detalhad\\w+|aprofund\\w+|complet[oa]s?)\\b',
    // programação
    '\\b(?:codigo|programac\\w+|script|bug|depur\\w+|debug|refator\\w+|exception|stack ?trace|javascript|typescript|python|kotlin|java|c\\+\\+|rust|html|css|sql|regex|api|react|docker|servidor|banco de dados|deploy)\\b',
  ].join('|'));
  // assuntos em que um engano pesa: a IA pensa o que precisar, mesmo numa pergunta curta
  const DELICADO = /\b(?:sintoma\w*|dor(?:es)?|doenc\w+|remedio\w*|medicament\w*|dose|doses|dosagem|medic[oa]s?|gravid\w+|bebe|febre|pressao|diabet\w*|glicemia|exame\w*|suicid\w*|me matar|morrer|emergencia|veneno\w*|lei|leis|direitos?|processo|advogad\w+|imposto\w*|divida\w*|emprestimo\w*|invest\w+|golpe)\b/;
  const CONTA = /\d\s*(?:[-+*/^=×÷]|\bx\b)\s*\d|\$[^$\n]+\$|\d+\s*%|\b(?:quanto e|calcul\w+|porcentagem|juros|some|soma|divid\w+|multiplic\w+|raiz|media)\b/;
  const POR_QUE = /\b(?:por ?que|como (?:funciona|faco|fazer|posso|eu)|expli(?:ca|que|car)|compar\w+|diferenca\w*|qual (?:a )?melhor|devo|vale a pena|ensin\w+|resum\w+)\b/;

  // uma ordem para mexer em alguma coisa: curta para escrever, nem sempre curta para fazer
  const TRABALHO = /^(?:arrum\w+|consert\w+|corr[ie][gj]\w*|instal\w+|configur\w+|atualiz\w+|organiz\w+|mud(?:a|e|ar)|troc(?:a|ue|ar)|adicion\w+|acrescent\w+|coloc\w+|poe|por|implement\w+|integr(?:a|e|ar)|converta|converte\w*|test(?:a|e|ar)|publi\w+|continu\w+|termin\w+)\b/;

  /**
   * O que este pedido precisa. `anexos`: vão fotos, áudios ou vídeos junto; `contexto`: a página manda mais coisa junto (o
   * tabuleiro, o capítulo...). @returns {{ nivel: 'simples'|'normal'|'dificil', criar: boolean }}
   */
  function avaliar(texto, { anexos = false, contexto = false } = {}) {
    const inteiro = comoTexto(texto);
    const t = simples(inteiro);
    const limpo = t.replace(RODEIO, '');
    const criar = VERBO_DE_CRIAR.test(limpo) && !NAO_E_CRIAR.test(limpo) && limpo.split(' ').length >= 3;
    if (inteiro.length > LONGO || inteiro.includes('```') || DIFICIL.test(t)) return { nivel: 'dificil', criar };
    if (anexos || contexto || criar || t.length > CURTO || DELICADO.test(t) || CONTA.test(t) || POR_QUE.test(t) || TRABALHO.test(limpo)) return { nivel: 'normal', criar };
    if ((t.match(/[?;]/g) || []).length > 1 || t.split(' ').length > 25) return { nivel: 'normal', criar };
    return { nivel: 'simples', criar };
  }

  /** Vale a pena pedir antes a outra IA que deixe este pedido mais claro? Só ao criar algo, com o pedido ainda curto. */
  function valeMelhorarAntes(texto) {
    const t = comoTexto(texto).trim();
    return t.length <= MAX_CRIAR && avaliar(t).criar;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Quanto a IA pensa antes de escrever
  // ------------------------------------------------------------------------------------------------------------------
  const versaoDo = (modelo) => { const m = /^(?:models\/)?gemini-(\d+(?:\.\d+)?)/.exec(comoTexto(modelo)); return m ? Number(m[1]) : 0; };
  /**
   * O thinkingConfig deste pedido, ou null (o modelo decide). Só diminui, e só onde não faz falta: um pedido simples pensa
   * pouco; um comum, no Gemini 3 Flash (que por conta própria pensa no máximo), pensa o meio. O difícil fica com o modelo.
   */
  function pensamento(modelo, nivel) {
    const v = versaoDo(modelo);
    if (nivel === 'simples') return v >= 3 ? { thinkingLevel: 'low' } : v >= 2.5 ? { thinkingBudget: /-pro/.test(modelo) ? 128 : 0 } : null;
    if (nivel === 'normal' && v === 3 && /-flash/.test(modelo)) return { thinkingLevel: 'medium' };
    return null;
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Como a IA escreve e o que a resposta traz (entra na instrução de todos os chats)
  // ------------------------------------------------------------------------------------------------------------------
  const TAMANHOS = Object.freeze(['curta', 'normal', 'completa']);
  const tamanhoValido = (t) => (TAMANHOS.indexOf(t) >= 0 ? t : 'normal');

  const ENTENDER = 'Entenda o pedido antes de responder: o objetivo da pessoa, o que ela já disse na conversa e as restrições. ' +
    'Se o pedido vier curto ou com erros de digitação, responda ao que ela quis dizer; se faltar algo, assuma o mais comum e diga em uma linha o que assumiu. ' +
    'Só pergunte antes quando a resposta mudaria muito.';

  const ESCRITA = 'Escreva em português do Brasil correto e natural (ou no idioma da pessoa): ortografia, acentos, crase, concordância e pontuação certos; ' +
    'frases completas e diretas, com palavras do dia a dia; nada de tradução ao pé da letra do inglês, de repetir a pergunta ou de enrolar. ' +
    'Confira os nomes, os números e as contas. ' +
    'Formato (Markdown): listas para passos e itens, tabela para comparar (poucas colunas, células curtas), títulos só em resposta longa, ' +
    'código em bloco com o nome da linguagem, e negrito só no que importa. Contas e fórmulas em LaTeX: $...$ no meio da frase e $$...$$ na linha dela. ' +
    'Dinheiro é texto comum (R$ 10,00). Não use HTML.';

  const TRAZER = Object.freeze({
    curta: 'Tamanho: curta. Dê a resposta em poucas frases, só com o essencial.',
    normal: 'Comece pela resposta, em uma ou duas frases. Depois traga o que ajuda a entender e a decidir: o porquê, números e fatos concretos, ' +
      'um exemplo, os passos, os cuidados e as exceções que importam e, se couber, o próximo passo. ' +
      'O tamanho acompanha o pedido: a pergunta simples ganha uma resposta curta e completa; o assunto grande ganha partes. Cada frase traz informação nova.',
    completa: 'Tamanho: completa. Comece pela resposta e depois vá fundo: como funciona e por quê, números e fatos concretos, exemplos práticos, ' +
      'comparação em tabela quando houver opções, passos, erros comuns, cuidados, exceções e o que fazer em seguida. Cada frase traz informação nova, sem encher.',
  });

  const VOZ = 'A resposta vai ser lida em voz alta: comece pela resposta, em frases curtas, como numa conversa, em até umas seis frases. ' +
    'Sem listas, tabelas, links, código ou emojis (só se a pessoa pedir), com os números e as siglas do jeito que se fala. Se houver mais a dizer, ofereça continuar.';

  /** As regras da resposta. `tamanho`: 'curta', 'normal' (na medida) ou 'completa'; `voz`: a resposta vai ser ouvida. */
  function regras({ tamanho = 'normal', voz = false } = {}) {
    return [ENTENDER, ESCRITA, voz ? VOZ : TRAZER[tamanhoValido(tamanho)]].join('\n');
  }

  // ------------------------------------------------------------------------------------------------------------------
  // A fala aos pedaços: a voz começa na primeira frase pronta, sem esperar a resposta inteira
  // ------------------------------------------------------------------------------------------------------------------
  const MIN_FALA = 24; // um "Sim." no meio espera a frase seguinte: a voz não fica picada
  const MIN_PRIMEIRA = 12; // a primeira frase sai logo: é ela que tira a espera
  const FIM_DE_FRASE = /[.!?…]["”’)\]*_]*\s|\n/g; // os dois-pontos não: o que vem depois completa a frase
  const ABREVIACAO = /(?:^|[\s(])(?:\p{L}|srt?a?|dra?|prof|profa|etc|ex|av|pag|art|obs|vs|n|nº|tel|aprox|min|max|\d+)\.["”’)\]*_]*\s$/iu;
  /**
   * Separa em frases um texto que chega aos pedaços. `empurrar(pedaco)` devolve as frases que já terminaram; `fim()`, o
   * resto. Um bloco de código, uma tabela ou uma conta em andamento não sai pela metade. `logo`: quem fala já disse tudo e
   * está esperando: a frase seguinte sai mesmo curta, como a primeira (e a primeira depois de um `fim`).
   */
  function criarFrases() {
    let texto = '';
    let primeira = true;
    function prontas(final) {
      const out = [];
      let de = 0;
      FIM_DE_FRASE.lastIndex = 0;
      let m;
      while ((m = FIM_DE_FRASE.exec(texto))) {
        const ate = m.index + m[0].length;
        const trecho = texto.slice(de, ate);
        if (trecho.trim().length < (primeira ? MIN_PRIMEIRA : MIN_FALA) && !/\n\s*$/.test(trecho)) continue;
        if (m[0] !== '\n' && ABREVIACAO.test(trecho)) continue;
        const cercas = (trecho.match(/^[ \t]*(?:```|~~~)/gm) || []).length;
        if (cercas % 2 || (trecho.match(/\$\$/g) || []).length % 2) continue; // no meio de um código ou de uma conta
        // uma linha de tabela espera a tabela inteira
        if (/(?:^|\n)[ \t]*\|[^\n]*\n$/.test(trecho) && (ate === texto.length || /^[ \t]*\|/.test(texto.slice(ate)))) continue;
        out.push(trecho);
        if (trecho.trim()) primeira = false;
        de = ate;
      }
      texto = texto.slice(de);
      if (final) { if (texto.trim()) out.push(texto); texto = ''; primeira = true; }
      return out.filter((x) => x.trim());
    }
    return {
      empurrar(pedaco, logo = false) { texto += comoTexto(pedaco); if (logo) primeira = true; return prontas(false); },
      fim() { return prontas(true); },
    };
  }

  return Object.freeze({
    TAMANHOS, tamanhoValido, avaliar, valeMelhorarAntes, pensamento, regras, criarFrases, ENTENDER, ESCRITA, VOZ, MAX_CRIAR,
  });
});
