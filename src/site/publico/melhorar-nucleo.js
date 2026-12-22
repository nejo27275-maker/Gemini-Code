/* melhorar-nucleo.js (v0.74.0) — o "Melhorar o pedido": antes de ir para a IA, o pedido da pessoa vira um pedido mais
 * claro e completo (o objetivo, o contexto, as restrições e o formato da resposta), sem mudar o que ela quis. O mesmo
 * arquivo roda no site, no Node (o chat do terminal) e na versão web.
 *   - só quando vale a pena (precisaMelhorar): nada de "ok", "continue", comandos com "/", código colado ou texto longo;
 *   - a IA que melhora NÃO responde o pedido: devolve só o pedido reescrito (lerMelhorado confere e limpa);
 *   - a IA que responde recebe os DOIS (juntar): o original e, depois da marca, o melhorado. Se algo no melhorado
 *     contrariar o original, vale o original. A tela mostra o original (separar) e o melhorado à parte. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiMelhorar = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MIN_LETRAS = 12;
  const MAX_ORIGINAL = 2000; // acima disso, o pedido já é detalhado (ou é um texto colado): vai como está
  const MAX_MELHORADO = 3000;
  const MODELO_OK = /^gemini-[a-z0-9.-]{1,60}$/;
  // a marca entre o original e o melhorado (com os colchetes brancos, que ninguém digita por acaso)
  const MARCA = '⟦pedido melhorado automaticamente: o mesmo pedido de cima, mais claro; se algo aqui contrariar o de cima, vale o de cima⟧';
  const COLCHETES = /[⟦⟧]/g;

  const INSTRUCAO = [
    'Você melhora pedidos feitos a uma IA. Você recebe o pedido de uma pessoa entre ⟦ ⟧ e devolve SÓ esse pedido reescrito, mais claro e completo, para a IA entender exatamente o que fazer.',
    'Regras:',
    '1. NÃO responda o pedido, não resolva a tarefa e não comente: devolva apenas o pedido melhorado, sem título, sem aspas e sem frases como "Pedido melhorado:".',
    '2. Mantenha a intenção, os fatos e os dados da pessoa (nomes, números, datas, trechos citados) exatamente como estão. Não invente detalhes que ela não deu: quando faltar algo importante, peça para a IA perguntar, ou assumir o mais comum e dizer o que assumiu.',
    '3. Deixe explícitos o objetivo, o contexto que a pessoa deu, as restrições e o formato de resposta que ajuda (passos, lista, tabela, código).',
    '4. Se for programação: peça código completo e funcionando, com tratamento de erros, nomes claros, segurança (nenhum segredo no código, entradas conferidas) e testes quando fizer sentido, além de uma explicação curta do que mudou.',
    '5. Se for criar um site ou uma página: peça as seções, o visual, os textos em português, que funcione bem no celular e que seja acessível.',
    '6. Escreva no mesmo idioma da pessoa, de forma direta, sem passar de uns 10 itens.',
    '7. Se o pedido for ofensivo, perigoso ou ilegal, devolva-o exatamente como veio, sem melhorar nada.',
  ].join('\n');

  // conversa curta, confirmação e o "continuar" não precisam de nada
  const CURTOS = /^(?:ok(?:ay)?|sim|s|n[aã]o|valeu|obrigad[oa]|continue|continua|pode|pode sim|isso|beleza|blz|certo|para|pare|oi|ol[aá]|bom dia|boa tarde|boa noite|tchau)[\s.!?]*$/i;

  // v0.92.0: só texto ou número viram texto; um objeto, uma lista ou um booleano vira '' (String() de um objeto vindo de
  // fora quebrava com o erro interno do V8)
  const comoTexto = (t) => (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '');

  // v0.104.0: a conversa curta e simples ("oi", "valeu", "qual a capital da França?"): nenhum sinal de trabalho (código,
  // conta, arquivo, explicação, plano, criar algo...). Ela não é melhorada (um pedido a menos antes da resposta) e vai
  // com o pensamento baixo (src/economia.js, a versão web): a resposta começa bem mais cedo. Na dúvida, não é simples.
  const MAX_SIMPLES = 160;
  const PALAVRAS_DE_TRABALHO = [
    'c[óo]dig', 'code', 'program', 'script', 'fun[çc][ãa]o', 'function', 'class', 'bug', 'erro', 'error', 'debug', 'corrig',
    'consert', 'refator', 'implement', 'cri[ae]r?\\b', 'crie', 'fa[çz]a?\\b', 'escrev', 'ger[ae]', 'test', 'deploy', 'instal',
    'arquiv', 'pasta', 'commit', 'git', 'npm', 'node', 'python', 'java', 'kotlin', 'sql', 'html', 'css', 'api', 'calcul',
    'conta', 'resolv', 'equa[çc]', 'prov[ae]', 'demonstr', 'analis', 'compar', 'explic', 'ensin', 'passo a passo',
    'por ?qu[eê]', 'como (funciona|fa[çz]o|fazer)', 'plano', 'tradu', 'resum', 'reda[çc]', 'texto', 'lista', 'tabela',
    'rod[ae]r?\\b', 'execut', 'abr[aei]', 'leia', 'ler\\b', 'quiz', 'exerc', 'dever', 'prova', 'estud',
    'imagem', 'foto', 'desenh', 'm[úu]sica', '3d', 'v[íi]deo', 'site', 'p[áa]gina', 'pesquis', 'procur', 'busc', 'not[íi]cia',
    'pre[çc]o', 'clima', 'previs', 'hoje', 'amanh[ãa]', 'agenda', 'lembr', 'manda', 'envi', 'liga', 'mensagem', 'e-?mail',
  ];
  const SINAIS_DE_TRABALHO = new RegExp([
    '`', '[{}<>;=]', '\\d\\s*[-+*/^%x×÷]\\s*\\d', // código ou conta
    '[\\w-]+\\.(js|ts|py|kt|java|c|cpp|h|rs|go|rb|php|html|css|json|md|sh|sql|lua|ya?ml|txt|zip|apk)\\b', '/[\\w.-]+/', 'https?:',
    `(^|[^\\p{L}])(${PALAVRAS_DE_TRABALHO.join('|')})`,
  ].join('|'), 'iu');

  /** Um pedido curto (até 160 letras, 2 linhas) sem nenhum sinal de trabalho? */
  function conversaSimples(texto) {
    const t = comoTexto(texto).trim();
    if (!t || t.length > MAX_SIMPLES || t.split('\n').length > 2) return false;
    if (t.indexOf(MARCA) >= 0) return false;
    return !SINAIS_DE_TRABALHO.test(t);
  }

  /** Vale a pena melhorar este pedido? */
  function precisaMelhorar(texto) {
    const t = comoTexto(texto).trim();
    if (t.length < MIN_LETRAS || t.length > MAX_ORIGINAL) return false;
    if (conversaSimples(t)) return false; // v0.104.0: a conversa simples vai direto (um pedido a menos)
    if (t.charAt(0) === '/' || t.charAt(0) === '@') return false; // os comandos e os aliados do terminal
    if (t.indexOf('```') >= 0) return false; // código colado vai como está
    if (t.indexOf(MARCA) >= 0) return false; // já melhorado
    if (CURTOS.test(t) || /^continue de onde parou\.?$/i.test(t)) return false;
    return t.split(/\s+/).length >= 3;
  }

  /** O pensamento mínimo de cada família (melhorar é rápido: o modelo quase não precisa pensar). */
  function pensamentoMinimo(modelo) {
    const m = comoTexto(modelo);
    const v = /^gemini-(\d+(?:\.\d+)?)/.exec(m);
    const n = v ? Number(v[1]) : 0;
    if (n >= 3) return { thinkingLevel: 'low' };
    if (n >= 2.5) return { thinkingBudget: /-pro/.test(m) ? 128 : 0 };
    return null;
  }

  /** O corpo do pedido ao Gemini (generateContent). `seguranca`: os safetySettings (ou null). */
  function montarCorpo({ texto, modelo, seguranca = null } = {}) {
    const pedido = comoTexto(texto).replace(COLCHETES, '');
    const p = pensamentoMinimo(modelo);
    return {
      systemInstruction: { parts: [{ text: INSTRUCAO }] },
      contents: [{ role: 'user', parts: [{ text: `⟦${pedido}⟧` }] }],
      ...(p ? { generationConfig: { thinkingConfig: p } } : {}),
      ...(Array.isArray(seguranca) && seguranca.length ? { safetySettings: seguranca } : {}),
    };
  }

  const normal = (t) => comoTexto(t).toLowerCase().replace(/[\s.,;:!?"'“”]+/g, ' ').trim();

  /**
   * O texto que a IA devolveu -> o pedido melhorado limpo, ou null (nada mudou, veio vazio, ou veio grande demais:
   * provavelmente ela respondeu em vez de reescrever).
   */
  function lerMelhorado(resposta, original) {
    let t = comoTexto(resposta).trim();
    t = t.replace(/^```[a-z]*[ \t]*\r?\n?/i, '').replace(/\r?\n?```$/, '').trim();
    // "Pedido melhorado:", "**Prompt melhorado:**" e "**Versão reescrita**:" no começo saem
    t = t.replace(/^(?:\*\*)?(?:pedido|prompt|vers[aã]o)\s+(?:melhorad[oa]|reescrit[oa])\s*(?:\*\*)?\s*:\s*(?:\*\*)?\s*/i, '').trim();
    t = t.replace(/^["“]([\s\S]*)["”]$/, '$1').trim();
    t = t.replace(COLCHETES, '').trim();
    const o = comoTexto(original).trim();
    if (t.length < 8) return null;
    if (t.length > Math.max(MAX_MELHORADO, o.length * 8)) return null;
    if (normal(t) === normal(o)) return null;
    return t;
  }

  /** O que vai para a IA que responde: o original e, depois da marca, o melhorado. */
  function juntar(original, melhorado) {
    const o = comoTexto(original);
    return comoTexto(melhorado) ? `${o}\n\n${MARCA}\n${comoTexto(melhorado)}` : o;
  }

  /** O contrário de juntar: o que a pessoa escreveu e o melhorado (vazio se não houve). */
  function separar(texto) {
    const t = comoTexto(texto);
    const i = t.indexOf(`\n\n${MARCA}\n`);
    if (i < 0) return { original: t, melhorado: '' };
    return { original: t.slice(0, i), melhorado: t.slice(i + MARCA.length + 3) };
  }

  /** As partes de texto de uma resposta do Gemini (sem os pensamentos). */
  function textoDaResposta(json) {
    const c = json && Array.isArray(json.candidates) ? json.candidates[0] : null;
    const partes = c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
    return partes.filter((p) => p && typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
  }

  // ---------------------------------------------------------------------------
  // v0.105.0: "Corrigir a escrita" — a pessoa aperta o botão e o texto da caixa volta com a ortografia, os acentos, a
  // pontuação e a gramática corrigidos, com as palavras e o jeito dela. Nada é enviado à conversa: o texto corrigido
  // volta para a caixa, e "Desfazer" traz o de antes.
  // ---------------------------------------------------------------------------
  const MAX_CORRIGIR = 8000;
  // v0.105.0: a regra da escrita das respostas (a mesma no celular, no terminal e na versão web)
  const ESCRITA = 'Escreva em português correto (acentos, crase, pontuação e concordância), com frases claras e completas; entenda os erros de digitação da pessoa sem comentá-los. Comece pela resposta direta e, quando ajudar, complete com o porquê, os números, um exemplo, os passos e o próximo passo, sem enrolar. Use Markdown simples: parágrafos curtos, títulos só quando ajudam, listas, negrito para o essencial, tabelas para comparar e blocos de código com a linguagem. Contas e fórmulas vão entre $…$ (ou $$…$$ em destaque) em LaTeX simples; dinheiro vai sempre como texto (R$ 10,00), nunca entre cifrões. Não use HTML.';
  const INSTRUCAO_CORRIGIR = [
    'Você é um revisor de texto. Você recebe entre ⟦ ⟧ um texto que uma pessoa escreveu e devolve SÓ esse texto com a escrita corrigida.',
    'Regras:',
    '1. Corrija ortografia, acentos, crase, pontuação, letras maiúsculas, concordância e palavras coladas ou separadas por engano (também os erros comuns do teclado do celular e do ditado por voz).',
    '2. NÃO responda, não comente, não explique e não acrescente nada: devolva apenas o texto corrigido, sem título, sem aspas e sem frases como "Texto corrigido:".',
    '3. Mantenha o sentido, o tom, a gíria proposital, o idioma e o tamanho. Não troque palavras por sinônimos e não reescreva o que já está certo.',
    '4. Nomes, números, datas, endereços, links, e-mails, comandos, trechos entre crases e blocos de código ficam exatamente como estão.',
    '5. Mantenha as quebras de linha, as listas e o Markdown da pessoa.',
    '6. Se o texto já estiver certo, devolva-o igual.',
  ].join('\n');

  /** Dá para corrigir este texto? (tem letras e cabe no limite) */
  function podeCorrigir(texto) {
    const t = comoTexto(texto).trim();
    return t.length >= 2 && t.length <= MAX_CORRIGIR && /[A-Za-zÀ-ÿ]/.test(t);
  }

  /** O corpo do pedido de correção ao Gemini (generateContent), com o pensamento mínimo: é rápido. */
  function montarCorpoDaCorrecao({ texto, modelo, seguranca = null } = {}) {
    const p = pensamentoMinimo(modelo);
    return {
      systemInstruction: { parts: [{ text: INSTRUCAO_CORRIGIR }] },
      contents: [{ role: 'user', parts: [{ text: `⟦${comoTexto(texto).replace(COLCHETES, '')}⟧` }] }],
      ...(p ? { generationConfig: { thinkingConfig: p } } : {}),
      ...(Array.isArray(seguranca) && seguranca.length ? { safetySettings: seguranca } : {}),
    };
  }

  /**
   * O texto que a IA devolveu -> o texto corrigido, ou null (veio igual, vazio, ou de um tamanho que não é o de uma
   * correção: provavelmente ela respondeu ou cortou o texto).
   */
  function lerCorrigido(resposta, original) {
    let t = comoTexto(resposta).replace(/\r\n?/g, '\n').trim();
    const o = comoTexto(original).replace(/\r\n?/g, '\n').trim();
    // a cerca só sai quando a pessoa não escreveu uma (senão era o código dela)
    if (!o.startsWith('```')) t = t.replace(/^```[a-z]*[ \t]*\n?/i, '').replace(/\n?```$/, '').trim();
    t = t.replace(/^(?:\*\*)?texto\s+(?:corrigido|revisado)\s*(?:\*\*)?\s*:\s*(?:\*\*)?\s*/i, '').trim();
    if (!/^["“]/.test(o)) t = t.replace(/^["“]([\s\S]*)["”]$/, '$1').trim();
    t = t.replace(COLCHETES, '').trim();
    if (!t || t === o) return null;
    if (t.length > o.length * 1.5 + 40 || t.length < o.length * 0.6 - 10) return null;
    return t;
  }

  return {
    MIN_LETRAS, MAX_ORIGINAL, MAX_MELHORADO, MODELO_OK, MARCA, INSTRUCAO,
    precisaMelhorar, conversaSimples, MAX_SIMPLES, pensamentoMinimo, montarCorpo, lerMelhorado, juntar, separar, textoDaResposta,
    MAX_CORRIGIR, INSTRUCAO_CORRIGIR, ESCRITA, podeCorrigir, montarCorpoDaCorrecao, lerCorrigido,
  };
});
