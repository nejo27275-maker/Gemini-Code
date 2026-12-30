/* resposta-nucleo.js (v0.107.0) — a resposta mais rápida, com mais informação e bem escrita. O mesmo arquivo roda nas
 * páginas, na versão web e no Node (o chat do terminal e o site do celular):
 *   - avaliar(texto): o que o pedido precisa, decidido no aparelho em menos de um milésimo de segundo, sem gastar um
 *     pedido ao Gemini. Um "oi" não espera a IA pensar como numa prova de matemática, e só um pedido de criar (um site,
 *     um texto, um programa) passa antes pelo "Melhorar o pedido";
 *   - pensamento(modelo, nivel): quanto a IA pensa antes de escrever (o que mais demora até a primeira palavra);
 *   - regras({ tamanho, voz }): como a IA escreve (português certo, contas e tabelas que a tela desenha) e o que a
 *     resposta tem que trazer (a resposta primeiro; depois dados, exemplos, passos e cuidados), no tamanho escolhido;
 *   - paraSeguir(resposta): o que dá para pedir em seguida com um toque ("Mais detalhes", "Dê um exemplo"...);
 *   - lerUso, somarUso e detalhes: quanto demorou e quanto gastou, embaixo de cada resposta.
 * Na dúvida, o pedido conta como mais difícil do que é: a pressa nunca tira o raciocínio de quem precisa dele. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiResposta = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_LIDO = 4000; // para decidir, o começo do pedido basta
  const LONGO = 1200; // um pedido deste tamanho já traz um trabalho
  const CURTO = 160; // uma conversa simples não passa disto (nem de duas linhas)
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
  const DELICADO = new RegExp([
    // a saúde, também a dos bichos
    '\\b(?:sintoma\\w*|dor(?:es)?|do(?:i|endo)|doenc\\w+|doente\\w*|remedio\\w*|medicament\\w*|medicac\\w+|comprimid\\w*|dose|doses|dosagem|medic[oa]s?|receita medica|gravid\\w+|bebe|febre|pressao|diabet\\w*|glicemia|exame\\w*|vacin\\w+|alergi\\w*|sangr\\w+|sangue|machuc\\w+|queimad\\w+|desmai\\w+|tont\\w+|engol\\w+|engasg\\w+|vomit\\w+|infart\\w*|avc|convuls\\w+|ansiedade|depress\\w+|dipirona|paracetamol|ibuprofeno|antibiotic\\w*|(?:posso|pode|devo) (?:tomar|comer|beber|usar)|comeu|suicid\\w*|me matar|morr(?:er|endo)|emergencia|veneno\\w*|intoxic\\w+)\\b',
    // a lei, o trabalho e o dinheiro
    '\\b(?:lei|leis|direitos?|process(?:o|ar|ado|ada)|advogad\\w+|imposto\\w*|divida\\w*|emprestimo\\w*|invest\\w+|golpe|pix|multa\\w*|aluguel|salario|ferias|fgts|inss|demit\\w+|demiss\\w+|rescis\\w+|aposentad\\w+|pensao|divorci\\w+|heranca)\\b',
  ].join('|'));
  const CONTA = /\d\s*(?:[-+*/^=×÷]|\bx\b)\s*\d|\$[^$\n]+\$|\d+\s*%|\b(?:quanto e|calcul\w+|porcentagem|juros|some|soma|divid\w+|multiplic\w+|raiz|media)\b/;
  const POR_QUE = /\b(?:por ?que|como (?:funciona|faco|fazer|posso|eu)|expli(?:ca|que|car)|compar\w+|diferenca\w*|qual (?:a )?melhor|devo|vale a pena|ensin\w+|resum\w+)\b/;

  // uma ordem para mexer em alguma coisa: curta para escrever, nem sempre curta para fazer
  const TRABALHO = /^(?:arrum\w+|consert\w+|corr[ie][gj]\w*|instal\w+|configur\w+|atualiz\w+|organiz\w+|mud(?:a|e|ar)|troc(?:a|ue|ar)|adicion\w+|acrescent\w+|coloc\w+|poe|por|implement\w+|integr(?:a|e|ar)|converta|converte\w*|test(?:a|e|ar)|publi\w+|continu\w+|termin\w+)\b/;
  // v0.107.0: os sinais de trabalho em qualquer lugar da frase (a regra da v0.104.0, agora aqui, junto das outras): uma
  // ferramenta para usar, um arquivo, uma notícia de hoje, uma imagem, uma lição...
  const SINAIS_DE_TRABALHO = new RegExp(`(?:^|[^a-z0-9])(?:${[
    'codig', 'code', 'program', 'script', 'funcao', 'function', 'class', 'bug', 'erro', 'error', 'debug', 'corrig', 'consert', 'refator',
    'implement', 'cri[ae]r?\\b', 'fa[cz]a?\\b', 'escrev', 'ger[ae]', 'test', 'deploy', 'instal', 'arquiv', 'pasta', 'commit', 'git', 'npm', 'node',
    'python', 'java', 'kotlin', 'sql', 'html', 'css', 'api', 'calcul', 'conta', 'resolv', 'equac', 'prov[ae]', 'demonstr', 'analis', 'compar',
    'explic', 'ensin', 'passo a passo', 'por ?que', 'como (?:funciona|fa[cz]o|fazer)', 'plano', 'tradu', 'resum', 'redac', 'texto', 'lista', 'tabela',
    'rod[ae]r?\\b', 'execut', 'abr[aei]', 'leia', 'ler\\b', 'quiz', 'exerc', 'dever', 'estud', 'imagem', 'foto', 'desenh', 'musica', '3d', 'video',
    'site', 'pagina', 'pesquis', 'procur', 'busc', 'notici', 'preco', 'clima', 'previs', 'hoje', 'amanha', 'agenda', 'lembr', 'manda', 'envi', 'liga',
    'mensagem', 'e-?mail',
  ].join('|')})`);
  // código, uma conta, um arquivo pelo nome, um caminho ou um link (no texto como a pessoa escreveu)
  const COISA_DE_CODIGO = /[`{}<>;=]|\d\s*[-+*/^%x×÷]\s*\d|[\w-]+\.(?:js|ts|py|kt|java|c|cpp|h|rs|go|rb|php|html|css|json|md|sh|sql|lua|ya?ml|txt|zip|apk)\b|\/[\w.-]+\/|https?:/i;
  // só cumprimento e gentileza ("boa noite, até amanhã!"): simples mesmo com uma palavra que em outra frase pediria trabalho
  const GENTILEZA = /^(?:(?:oi+|ola|opa|e ai|ei|bom dia|boa tarde|boa noite|tudo (?:bem|bom|certo|joia|tranquilo)|como (?:vai|voce esta|vc esta|vc ta|voce ta)|beleza|blz|valeu|obrigad[oa]|brigad[oa]|muito|de nada|ate (?:amanha|logo|mais|ja|depois)|tchau|falou|e voce|e vc|com voce|com vc|por ai|hoje|gemini|tuim|ficou otimo|perfeito|legal|show)(?![a-z0-9])[\s,.!?]*)+$/;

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
    if (anexos || contexto || criar || inteiro.trim().length > CURTO || inteiro.trim().split('\n').length > 2) return { nivel: 'normal', criar };
    if (GENTILEZA.test(t)) return { nivel: 'simples', criar };
    if (DELICADO.test(t) || CONTA.test(t) || POR_QUE.test(t) || TRABALHO.test(limpo) || SINAIS_DE_TRABALHO.test(t) || COISA_DE_CODIGO.test(inteiro)) return { nivel: 'normal', criar };
    if ((t.match(/[?;]/g) || []).length > 1 || t.split(' ').length > 25) return { nivel: 'normal', criar };
    return { nivel: 'simples', criar };
  }
  /** Uma conversa curta e simples ("oi", "valeu", "qual a capital da França?")? Na dúvida, não. */
  const conversaSimples = (texto) => comoTexto(texto).trim() !== '' && avaliar(texto).nivel === 'simples';

  /**
   * Vale a pena pedir antes a outra IA que deixe este pedido mais claro? Só ao criar algo, com o pedido ainda curto. Com uma
   * foto, um áudio ou um vídeo junto (`anexos`), não: ela não vê o arquivo, e a pessoa esperaria à toa ("escreva o texto desta foto").
   */
  function valeMelhorarAntes(texto, { anexos = false } = {}) {
    const t = comoTexto(texto).trim();
    return !anexos && t.length <= MAX_CRIAR && avaliar(t).criar;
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
    'Se o pedido vier curto, responda ao que ela quis dizer; se faltar algo, assuma o mais comum e diga em uma linha o que assumiu. ' +
    'Só pergunte antes quando a resposta mudaria muito.';

  const ESCRITA = 'Escreva em português do Brasil correto e natural (ou no idioma da pessoa): ortografia, acentos, crase, concordância e pontuação certos; ' +
    'frases completas e diretas, com palavras do dia a dia; nada de tradução ao pé da letra do inglês, de repetir a pergunta ou de enrolar. ' +
    'Entenda os erros de digitação da pessoa sem comentá-los. ' +
    'Antes de afirmar um fato, um nome, um número ou uma conta, confira; se não tiver certeza, diga. ' +
    'Formato (Markdown): listas para passos e itens, tabela para comparar (poucas colunas, células curtas), títulos só em resposta longa, ' +
    'código em bloco com o nome da linguagem, e negrito só no que importa. Contas e fórmulas em LaTeX: $...$ no meio da frase e $$...$$ na linha dela. ' +
    'Dinheiro é texto comum (R$ 10,00), nunca entre cifrões. Não use HTML.';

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

  // ------------------------------------------------------------------------------------------------------------------
  // Embaixo da resposta: o que pedir em seguida, quanto demorou e quanto gastou
  // ------------------------------------------------------------------------------------------------------------------
  const SEGUIR = Object.freeze({
    detalhes: Object.freeze({ rotulo: 'Mais detalhes', texto: 'Explique com mais detalhes.' }),
    exemplo: Object.freeze({ rotulo: 'Dê um exemplo', texto: 'Dê um exemplo prático.' }),
    simples: Object.freeze({ rotulo: 'Mais simples', texto: 'Explique de um jeito mais simples.' }),
    resumo: Object.freeze({ rotulo: 'Resuma', texto: 'Resuma em poucas linhas.' }),
  });
  /** Os pedidos de um toque para depois desta resposta: nenhum numa resposta curta ("Oi!", "Pronto."). */
  function paraSeguir(resposta) {
    const n = comoTexto(resposta).trim().length;
    if (n < 160) return [];
    return (n > 1200 ? ['resumo', 'exemplo', 'detalhes'] : ['detalhes', 'exemplo', 'simples']).map((id) => SEGUIR[id]);
  }

  const inteiro = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 1e12) : 0);
  /** O usageMetadata de uma resposta da IA, em números conferidos: `saida` inclui o que ela pensou (cobrado igual). */
  function lerUso(u) {
    const x = u && typeof u === 'object' ? u : {};
    const entrada = inteiro(x.promptTokenCount);
    const total = inteiro(x.totalTokenCount);
    const pensou = inteiro(x.thoughtsTokenCount);
    return { entrada, cache: Math.min(entrada, inteiro(x.cachedContentTokenCount)), saida: total > entrada ? total - entrada : inteiro(x.candidatesTokenCount) + pensou, pensou };
  }
  const somarUso = (a, b) => ({ entrada: a.entrada + b.entrada, cache: a.cache + b.cache, saida: a.saida + b.saida, pensou: a.pensou + b.pensou });

  const decimal = (n) => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',');
  const milhar = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  /** 850 -> "0,9 s"; 12400 -> "12 s"; 65000 -> "1 min 5 s". */
  function tempoLegivel(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
    if (ms < 9950) return `${decimal(ms / 1000)} s`;
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  }
  /**
   * O tempo medido de uma resposta, embaixo dela (v0.105.0): quanto a primeira palavra demorou e quando ficou pronta. São as
   * marcas de performance.now() da página: o relógio é o do aparelho, nada vai para o servidor. `fim: null`: uma pergunta no
   * meio esperou a pessoa, então só a primeira palavra conta. '' quando não dá para dizer.
   */
  function tempoDaResposta(tempos) {
    const { inicio, primeira, fim } = tempos && typeof tempos === 'object' ? tempos : {};
    const num = (x) => typeof x === 'number' && Number.isFinite(x);
    if (!num(inicio) || (fim !== null && (!num(fim) || fim < inicio))) return '';
    const comPrimeira = num(primeira) && primeira >= inicio && (fim === null || primeira <= fim);
    if (!comPrimeira) return fim === null ? '' : `Pronta em ${tempoLegivel(fim - inicio)}`;
    return `1ª palavra em ${tempoLegivel(primeira - inicio)}${fim === null ? '' : ` · pronta em ${tempoLegivel(fim - inicio)}`}`;
  }
  const MODELO_LEGIVEL = /^[\w.:/@+ -]{1,160}$/;
  /** As linhas do detalhe: quem respondeu e os tokens. `uso` vem de fora (o evento da resposta). */
  function detalhes(uso) {
    const linhas = [];
    const x = uso && typeof uso === 'object' ? uso : {};
    if (typeof x.modelo === 'string' && MODELO_LEGIVEL.test(x.modelo)) linhas.push(`Quem respondeu: ${x.modelo}.`);
    const [entrada, cache, saida, pensou] = [x.entrada, x.cache, x.saida, x.pensou].map(inteiro);
    if (entrada || saida) {
      linhas.push(`Tokens: ${milhar(entrada)} de entrada${cache ? ` (${milhar(Math.min(cache, entrada))} do cache, mais baratos)` : ''} e ${milhar(saida)} de saída${pensou ? ` (${milhar(Math.min(pensou, saida))} pensando)` : ''}.`);
    }
    return linhas;
  }

  return Object.freeze({
    TAMANHOS, tamanhoValido, avaliar, conversaSimples, MAX_SIMPLES: CURTO, valeMelhorarAntes, pensamento, regras, criarFrases, ENTENDER, ESCRITA, VOZ, MAX_CRIAR,
    paraSeguir, lerUso, somarUso, tempoLegivel, tempoDaResposta, detalhes,
  });
});
