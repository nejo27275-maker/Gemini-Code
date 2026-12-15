/* ate-terminar-nucleo.js (v0.99.0) — o modo até terminar, o mesmo no agente do Node (src/agent.js: o terminal, o site do
 * Termux) e na versão web (web-api.js, o "servidor" dentro do navegador):
 *   - as marcas que a IA escreve no fim: tarefa concluída, preciso de você e (v0.74.0) encerrar a conversa;
 *   - INSTRUCAO (vai no prompt do sistema quando a pessoa liga o modo) e CONTINUAR (a fala que manda seguir quando a IA
 *     parou sem marcar), com os tetos: MAX_CONTINUACOES e PASSOS (o do agente, que tem ferramentas);
 *   - marcaDoFim: a resposta sem as marcas e qual veio; criarFiltro: o mesmo nos pedaços que aparecem aos poucos (o fim
 *     que ainda pode virar uma marca espera o próximo pedaço);
 *   - seguir: o que fazer com uma resposta sem marca (continuar, ou parar por repetir ou pelo teto, com o aviso).
 * Nada aqui vai para a rede nem toca em arquivo: é texto. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiAteTerminar = fabrica();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MARCA_CONCLUIDA = '[TAREFA CONCLUÍDA]';
  const MARCA_PRECISA = '[PRECISO DE VOCÊ]';
  const MARCA_ENCERRAR = '[ENCERRAR CONVERSA]';
  const RE_MARCAS = /\[\s*(TAREFA\s+CONCLU[IÍ]DA|PRECISO\s+DE\s+VOC[EÊ]|ENCERRAR\s+CONVERSA)\s*\]/gi;
  const MAX_CONTINUACOES = 25;
  const PASSOS = 400;
  const INSTRUCAO = 'MODO ATÉ TERMINAR (a pessoa ligou): trabalhe sozinho até a tarefa estar completa. Não pare no ' +
    'meio para perguntar "posso continuar?" ou "quer que eu faça X?": escolha o caminho razoável e siga. As permissões das ' +
    'ferramentas continuam sendo pedidas pelo sistema; isso não depende de você. Antes de dizer que terminou, confira o ' +
    'resultado (rode os testes, leia o arquivo gravado, veja a imagem criada). Quando a tarefa estiver feita de verdade, ' +
    `escreva na última linha exatamente ${MARCA_CONCLUIDA}. Se só a pessoa puder destravar (uma informação que você não ` +
    `tem, uma decisão de gosto, um acesso), diga exatamente o que precisa e termine com ${MARCA_PRECISA}.`;
  // começa com "[modo até terminar]": a conversa guardada esconde esta fala (conversas-nucleo.js, NAO_E_FALA)
  const CONTINUAR = '[modo até terminar] Você parou sem marcar a tarefa como concluída. Continue de onde parou, ' +
    'sem repetir o que já fez nem pedir confirmação. Se ela já está pronta, confira o resultado e termine com ' +
    `${MARCA_CONCLUIDA}; se só a pessoa pode destravar, diga o quê e termine com ${MARCA_PRECISA}.`;
  const AVISOS = Object.freeze({
    teto: `(modo até terminar: parei depois de ${MAX_CONTINUACOES} continuações sem a tarefa ser marcada como concluída)`,
    repetiu: '(modo até terminar: parei — o agente deu a mesma resposta duas vezes seguidas, sem avançar)',
    vazio: '(modo até terminar: parei — o agente respondeu vazio duas vezes seguidas)',
  });

  /**
   * Tira as marcas do texto. @returns {{ limpo: string, marca: 'concluida'|'precisa'|'encerrar'|null }} (a última marca
   * vale; a de encerrar vale sobre as outras)
   */
  function marcaDoFim(texto) {
    let marca = null;
    let encerrar = false;
    const limpo = (typeof texto === 'string' ? texto : '').replace(RE_MARCAS, (m, qual) => {
      if (/^ENCERRAR/i.test(qual)) encerrar = true;
      else marca = /^TAREFA/i.test(qual) ? 'concluida' : 'precisa';
      return '';
    }).replace(/[ \t]+$/gm, '').trimEnd();
    return { limpo, marca: encerrar ? 'encerrar' : marca };
  }

  // os acentos soltos depois do NFD (de U+0300 a U+036F), sem escrever o caractere no código
  const RE_ACENTOS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g');
  const semAcento = (s) => s.normalize('NFD').replace(RE_ACENTOS, '');
  const INICIOS_DE_MARCA = ['TAREFA CONCLUIDA]', 'PRECISO DE VOCE]', 'ENCERRAR CONVERSA]'];
  /** O texto depois do último "[" ainda pode virar uma marca? ("[TAREFA CONC", "[PRECISO DE V") */
  function podeVirarMarca(resto) {
    if (resto.length > 24 || resto.indexOf(']') >= 0) return false;
    const r = semAcento(resto.slice(1)).toUpperCase().replace(/\s+/g, ' ').replace(/^ /, '');
    return INICIOS_DE_MARCA.some((m) => m.startsWith(r));
  }

  /** As marcas fora dos pedaços: empurrar(pedaço) devolve o que já pode aparecer; fim() solta o que estava esperando. */
  function criarFiltro() {
    let pendente = '';
    return {
      empurrar(pedaco) {
        let s = (pendente + (typeof pedaco === 'string' ? pedaco : '')).replace(RE_MARCAS, '');
        pendente = '';
        const i = s.lastIndexOf('[');
        if (i >= 0 && podeVirarMarca(s.slice(i))) { pendente = s.slice(i); s = s.slice(0, i); }
        return s;
      },
      fim() { const s = pendente.replace(RE_MARCAS, ''); pendente = ''; return s; },
    };
  }

  /**
   * Uma resposta final sem marca: continua, ou para. Sem avançar = a mesma resposta (inclusive vazia) logo depois da
   * anterior, sem nenhuma ferramenta no meio (quem chama zera `anterior` quando a IA usa uma ferramenta).
   * @returns {{ parar: true, aviso: string, fim: 'repetiu'|'teto' } | { parar: false, anterior: string }}
   */
  function seguir({ texto, anterior = null, continuacoes = 0 } = {}) {
    const t = (typeof texto === 'string' ? texto : '').trim();
    const repetiu = typeof anterior === 'string' && t === anterior;
    if (repetiu || !(continuacoes < MAX_CONTINUACOES)) {
      return { parar: true, aviso: !repetiu ? AVISOS.teto : t ? AVISOS.repetiu : AVISOS.vazio, fim: repetiu ? 'repetiu' : 'teto' };
    }
    return { parar: false, anterior: t };
  }

  return Object.freeze({
    MARCA_CONCLUIDA, MARCA_PRECISA, MARCA_ENCERRAR, RE_MARCAS, MAX_CONTINUACOES, PASSOS, INSTRUCAO, CONTINUAR, AVISOS,
    marcaDoFim, podeVirarMarca, criarFiltro, seguir,
  });
});
