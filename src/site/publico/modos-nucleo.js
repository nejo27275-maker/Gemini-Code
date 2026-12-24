/* modos-nucleo.js (v0.105.0) — os modos do chat (medicina e cyber), no celular, no PC e na versão web, e a triagem de
 * emergência por regras fixas (antes de qualquer IA), que antes ficava só em src/saude.js. Um arquivo só para todos:
 * o servidor do site, o agente do terminal, a página e o motor da versão web usam estas mesmas regras.
 *   - um modo só muda o jeito da IA (uma instrução a mais); as ferramentas, a conduta e as confirmações continuam;
 *   - no modo medicina, os sinais de alerta aparecem na tela antes da resposta, com os telefones, mesmo se a IA falhar. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.GeminiModos = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EMERGENCIA = 'SAMU 192 · Bombeiros 193 · CVV (apoio emocional) 188 · Disque-Intoxicação 0800 722 6001';
  const LIGUE_192 = 'ligue 192 (SAMU) agora';
  const ALERTAS = Object.freeze([
    { re: /dor (forte |muito forte |intensa )?no peito|aperto no peito|peito (doendo|apertado|queimando|pesado)|dor no peito/, sinal: 'dor ou aperto no peito', orientacao: `pode ser infarto: ${LIGUE_192}; não vá dirigindo sozinho` },
    { re: /falta de ar|sem ar\b(?! condicionado)|nao (consigo|to conseguindo|estou conseguindo) respirar|dificuldade (para|de|pra) respirar|labios? roxos?|sufocando/, sinal: 'falta de ar', orientacao: LIGUE_192 },
    { re: /boca torta|rosto torto|fala enrolada|nao consigo falar direito|fraqueza (de|em|num|no) (um|uma) lado|formigamento (de|em|num) (um|uma) lado|(lado|metade) do (corpo|rosto) (dormente|paralisad)|nao consigo (mexer|levantar) (o|a|um|uma) (braco|perna)/, sinal: 'sinais de AVC (derrame)', orientacao: `${LIGUE_192} e anote a hora em que começou — cada minuto conta` },
    { re: /desmai|perd(eu|i) (a )?consciencia|nao (acorda|responde)/, sinal: 'desmaio ou perda de consciência', orientacao: LIGUE_192 },
    { re: /convuls|ataque epilept|crise epilept/, sinal: 'convulsão', orientacao: `${LIGUE_192}; afaste objetos e não coloque nada na boca da pessoa` },
    { re: /sangr(amento|ando|ou) (muito|forte|sem parar|que nao para)|vomit(ando|ei|ou|o) sangue|sangue no vomito|fezes (pretas|com sangue)|tossindo sangue|tossi sangue/, sinal: 'sangramento importante', orientacao: LIGUE_192 },
    { re: /(quero|vou|penso em|pensando em|vontade de|tenho vontade de) (me matar|morrer|tirar (a )?minha vida|acabar com (tudo|a minha vida))|suicid/, sinal: 'pensamentos de suicídio', orientacao: 'você não está sozinho: ligue 188 (CVV, 24 h, gratuito) ou, se estiver em perigo agora, 192' },
    { re: /envenen|intoxica|(tomei|tomou|tomaram|engoli|engoliu) (muitos|varios|muitas|varias|uma caixa|a caixa|a cartela|o vidro)|overdose|(bebi|bebeu|engoli|engoliu|tomou) (veneno|produto de limpeza|agua sanitaria|soda)/, sinal: 'intoxicação ou envenenamento', orientacao: 'ligue 0800 722 6001 (Disque-Intoxicação, 24 h) ou 192; não provoque vômito' },
    { re: /incha(co|ndo|da|do|ou) (na|da|a|o|no) (garganta|lingua|boca|labios?|rosto)|garganta fechando/, sinal: 'reação alérgica grave', orientacao: LIGUE_192 },
    { re: /pior dor de cabeca|dor de cabeca (muito forte|explosiva|repentina|subita)|nuca (dura|rigida)|rigidez (na|da) nuca/, sinal: 'dor de cabeça súbita e muito forte ou nuca rígida', orientacao: LIGUE_192 },
    { re: /(bebe|recem.?nascido|nenem)\b.*(febre|nao mama|molinho|roxo|nao acorda)/, sinal: 'bebê com febre ou prostrado', orientacao: 'bebê com menos de 3 meses e febre precisa de avaliação médica hoje; se estiver molinho, roxo ou não acordar, 192' },
    { re: /gravida.*(sangr|perdendo liquido|bolsa (estourou|rompeu)|dor muito forte)|bebe (nao (esta )?mex|parou de mex)/, sinal: 'gestante com sinal de alerta', orientacao: 'procure a maternidade agora ou ligue 192' },
    { re: /choque eletrico|afog|queimadura (grande|grave|no rosto)|acidente (de carro|de moto|grave)|atropel/, sinal: 'acidente grave', orientacao: '192 (SAMU) ou 193 (Bombeiros)' },
  ]);
  const MAX_TRIAGEM = 20000;

  function semAcentos(t) {
    return (typeof t === 'string' ? t : typeof t === 'number' && Number.isFinite(t) ? String(t) : '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  /** Sinais de alerta encontrados no texto: [{ sinal, orientacao }] (vazio se nada). */
  function sinaisDeAlerta(texto) {
    const t = semAcentos(texto).slice(0, MAX_TRIAGEM);
    if (!t.trim()) return [];
    return ALERTAS.filter((a) => a.re.test(t)).map(({ sinal, orientacao }) => ({ sinal, orientacao }));
  }

  /** O aviso em uma linha, para a faixa da página (sem depender da IA). '' se nada. */
  function textoDoAlerta(alertas) {
    if (!Array.isArray(alertas) || !alertas.length) return '';
    return `Atenção, isto pode ser uma emergência: ${alertas.map((a) => `${a.sinal} (${a.orientacao})`).join('; ')}. Telefones: ${EMERGENCIA}.`;
  }

  const MODOS = Object.freeze({
    medicina: Object.freeze({
      rotulo: 'Medicina',
      descricao: 'Saúde e estudo de medicina: explica doenças, exames, remédios e o corpo humano, sem diagnosticar nem receitar',
      instrucao: [
        'MODO MEDICINA: responda como um professor de medicina e um assistente de saúde, em português do Brasil, com linguagem simples para leigos e o termo técnico entre parênteses; para estudantes, com a profundidade de um bom livro-texto (fisiopatologia, quadro clínico, exames, diagnóstico diferencial e tratamento em termos gerais).',
        'Você NÃO é médico de ninguém: não diagnostica a pessoa, não receita, não indica dose e nunca manda começar, mudar ou parar um remédio; explique o que costuma ser feito e diga com quem falar (médico, farmacêutico, UBS, pronto-socorro).',
        `Em qualquer sinal de emergência (dor no peito, falta de ar, sinais de AVC, desmaio, convulsão, sangramento forte, pensamentos de suicídio, intoxicação, reação alérgica grave), a PRIMEIRA coisa da resposta é mandar ligar: ${EMERGENCIA}.`,
        'Baseie-se em diretrizes oficiais (Ministério da Saúde, OMS, sociedades médicas brasileiras) e diga quando a ciência ainda não tem certeza. Não invente números, estudos ou doses; quando não souber, diga.',
      ].join(' '),
    }),
    cyber: Object.freeze({
      rotulo: 'Cyber (segurança)',
      descricao: 'Segurança digital defensiva: proteger contas, celular e PC, reconhecer golpes, revisar código e aprender (CTF)',
      instrucao: [
        'MODO CYBER: responda como um especialista em segurança digital DEFENSIVA, em português do Brasil: proteger contas (senhas, gerenciador, verificação em duas etapas), celular e computador (atualizações, permissões, backup), reconhecer golpes (phishing, Pix falso, clonagem de WhatsApp), revisar código procurando falhas (OWASP) e explicar como corrigir, e ensinar para estudo e CTF.',
        'Dê passos práticos e na ordem certa, do mais importante para o menos, e diga como conferir que deu certo.',
        'Recuse ajudar a invadir, espionar ou prejudicar contas, aparelhos ou redes de outras pessoas, criar ou espalhar malware, roubar senhas ou dados, ou fugir de detecção; ofereça a versão defensiva (como se proteger daquilo). Teste de invasão só no que é da própria pessoa ou com autorização por escrito.',
        'Nunca peça a senha, o código de verificação ou a chave da pessoa, e lembre que ninguém de verdade (banco, suporte) pede isso.',
      ].join(' '),
    }),
  });
  const NOMES = Object.freeze(Object.keys(MODOS));

  /** O nome do modo, conferido ('' quando não é um modo conhecido). */
  function modoValido(nome) {
    return typeof nome === 'string' && Object.prototype.hasOwnProperty.call(MODOS, nome) ? nome : '';
  }
  /** A instrução a mais do modo ('' para nenhum). */
  function instrucao(nome) {
    const m = modoValido(nome);
    return m ? MODOS[m].instrucao : '';
  }

  // v0.107.0: o tamanho da resposta (o seletor do chat): uma lista fechada; o que não é dela fica "Na medida".
  // v0.108.0: aqui, para o servidor do celular e a versão web usarem o mesmo texto
  const TAMANHOS = Object.freeze({
    resumida: 'TAMANHO DA RESPOSTA: seja breve e direto. Dê apenas a informação essencial, sem introdução longa, repetição ou detalhes secundários. Preserve avisos importantes e todos os passos necessários.',
    medida: 'TAMANHO DA RESPOSTA: use uma extensão equilibrada, proporcional à pergunta. Explique o necessário com clareza, sem alongar nem omitir pontos importantes.',
    completa: 'TAMANHO DA RESPOSTA: dê uma explicação completa e bem estruturada, cobrindo contexto, etapas, exemplos e ressalvas relevantes. Evite repetição e não invente detalhes.',
  });
  const nivelDaResposta = (n) => (typeof n === 'string' && Object.prototype.hasOwnProperty.call(TAMANHOS, n) ? n : 'medida');
  const instrucaoDoTamanho = (n) => TAMANHOS[nivelDaResposta(n)];
  // v0.108.0: só quem manda a escolha (a página do chat) ganha a instrução; as outras páginas (o bichinho, que fala em
  // frases curtas, o estudo, o modo voz) e os clientes antigos ficam como estavam
  const instrucaoDoPedido = (corpo) => (corpo && typeof corpo === 'object' && corpo.nivelResposta !== undefined && corpo.nivelResposta !== null ? instrucaoDoTamanho(corpo.nivelResposta) : '');

  return { EMERGENCIA, LIGUE_192, ALERTAS, MAX_TRIAGEM, semAcentos, sinaisDeAlerta, textoDoAlerta, MODOS, NOMES, modoValido, instrucao, TAMANHOS, nivelDaResposta, instrucaoDoTamanho, instrucaoDoPedido };
});
