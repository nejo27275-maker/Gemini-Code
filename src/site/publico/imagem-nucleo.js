/* imagem-nucleo.js (v0.96.0) — a foto com IA do Google, num núcleo só: o mesmo arquivo roda no Node (o terminal e o
 * site do celular, por src/modelosDeMidia.js, src/imagem.js e src/gemini.js) e no navegador (a versão web). Veio de
 * src/modelosDeMidia.js (v0.94.0), que continua exportando os mesmos nomes:
 *   - a tabela dos modelos, do melhor para o mais simples (o Nano Banana 3 primeiro: o padrão em todo lugar), com o que
 *     cada um aceita (tamanhos, proporções compridas, fundo transparente, pensamento, aumentar) e o preço do plano pago;
 *   - o plano de uma foto: o pedido nunca leva um campo que o modelo não aceita (seria um 400 e nada de foto), o que não
 *     dá vira o mais próximo, com um aviso; as reservas (o mesmo tamanho, proporção, fundo e pensamento, e o preço até
 *     o aprovado) e o resumo que a confirmação mostra;
 *   - v0.96.0: os apelidos dos modelos ("nb3", "nano banana 3", "pro"...), o aviso quando a chave não lista o Nano
 *     Banana 3, a leitura do pedido (formato, tamanho, fundo, qualidade), o corpo do pedido ao Google, a imagem final da
 *     resposta (ou o motivo de não ter vindo) e o tipo da imagem pelos primeiros bytes.
 * Os preços são do plano PAGO em dólar (no plano grátis o Google não libera esses modelos) e servem para a pessoa saber
 * antes de confirmar: a conta de verdade é a do Google. Sem lookbehind e sem nada de fora: roda em qualquer navegador. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./gemini-erros-nucleo.js'));
  else raiz.GeminiImagem = fabrica(raiz.GeminiErros);
})(typeof self !== 'undefined' ? self : this, function (GE) {
  'use strict';

  const PROPORCOES_CLASSICAS = Object.freeze(['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']);
  const PROPORCOES_COMPRIDAS = Object.freeze(['1:4', '4:1', '1:8', '8:1']);
  // do menor para o maior; "512" é o 0,5K do Nano Banana 2 (sem o K, como a API pede)
  const TAMANHOS = Object.freeze(['512', '1K', '2K', '4K', '8K']);
  const QUALIDADES = Object.freeze(['rapida', 'normal', 'maxima']);
  const FUNDOS = Object.freeze(['auto', 'transparente', 'opaco']);
  // v0.96.0: o padrão em todo lugar (o primeiro da tabela; o automático usa ele quando a chave o enxerga)
  const NB3 = 'gemini-nano-banana-3';
  // o nome do modelo vai na URL: só letras, números, ponto, hífen e sublinhado
  const MODELO_DE_IMAGEM_OK = /^[a-z0-9][a-z0-9._-]{1,80}$/i;
  // no máximo 3 modelos por foto (o primeiro e 2 reservas de mesmo tamanho e preço até o aprovado)
  const MAX_TENTATIVAS_IMAGEM = 3;

  function modelo(m) {
    return Object.freeze(Object.assign({}, m, { tamanhos: Object.freeze(m.tamanhos), pensar: m.pensar ? Object.freeze(m.pensar) : null, precos: Object.freeze(m.precos) }));
  }

  // Do melhor para o mais simples. Preço por imagem (US$), pelos tokens de saída de cada tamanho.
  const MODELOS_IMAGEM = Object.freeze([
    // aumentar: a ampliação direta (imageConfig.task UPSCALE) para 2K, 4K ou 8K, só neste modelo
    modelo({ id: NB3, nome: 'Nano Banana 3', tamanhos: ['1K', '2K', '4K', '8K'], compridas: true, fundo: true, aumentar: true, pensar: ['MINIMAL', 'MEDIUM', 'HIGH'], precos: { '1K': 0.0336, '2K': 0.0504, '4K': 0.1134, '8K': 0.3402 } }),
    modelo({ id: 'gemini-3-pro-image', nome: 'Nano Banana Pro', tamanhos: ['1K', '2K', '4K'], compridas: false, fundo: false, pensar: null, precos: { '1K': 0.134, '2K': 0.134, '4K': 0.24 } }),
    modelo({ id: 'gemini-nano-banana-2.1', nome: 'Nano Banana 2.1', tamanhos: ['1K', '2K', '4K'], compridas: true, fundo: false, pensar: ['MINIMAL', 'MEDIUM', 'HIGH'], precos: { '1K': 0.0336, '2K': 0.0504, '4K': 0.1134 } }),
    modelo({ id: 'gemini-3.1-flash-image', nome: 'Nano Banana 2', tamanhos: ['512', '1K', '2K', '4K'], compridas: true, fundo: false, pensar: ['MINIMAL', 'HIGH'], precos: { 512: 0.045, '1K': 0.067, '2K': 0.101, '4K': 0.151 } }),
    modelo({ id: 'gemini-3.1-flash-lite-image', nome: 'Nano Banana 2 Lite', tamanhos: ['1K'], compridas: false, fundo: false, pensar: ['MINIMAL', 'HIGH'], precos: { '1K': 0.0336 } }),
    // o antigo: não aceita imageSize (sempre ~1024 px) e sai do ar em 15/03/2027
    modelo({ id: 'gemini-2.5-flash-image', nome: 'Nano Banana (2.5 Flash Image)', tamanhos: [], compridas: false, fundo: false, pensar: null, precos: { '1K': 0.039 } }),
  ]);

  /** Texto de fora para texto: só string ou número finito (o resto, inclusive objetos hostis, vira ''). */
  function comoTexto(v) {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return '';
  }
  const tem = (tabela, chave) => typeof chave === 'string' && Object.prototype.hasOwnProperty.call(tabela, chave);

  /** O modelo da tabela para um nome (aceita "models/..." e as versões "-preview"), ou null. */
  function infoDaImagem(nome) {
    const n = comoTexto(nome).trim().toLowerCase().replace(/^models\//, '');
    if (!n) return null;
    const base = n.replace(/-preview(?:-[a-z0-9-]+)?$/, '');
    return MODELOS_IMAGEM.find((m) => m.id === base) || null;
  }

  /** "2k", "8K", "0.5K", "512", "máximo"... -> "2K", "8K", "512" ou "MAX"; null se não for um tamanho. */
  function lerTamanho(valor) {
    const t = comoTexto(valor).trim().toUpperCase().replace(/\s+/g, '').replace(/PX$/, '');
    if (!t) return null;
    if (t === '512' || t === '0.5K' || t === '0,5K') return '512';
    if (/^[1248]K$/.test(t)) return t;
    if (['MAX', 'MAXIMO', 'MÁXIMO', 'MAXIMA', 'MÁXIMA'].includes(t)) return 'MAX';
    return null;
  }

  const posTamanho = (t) => TAMANHOS.indexOf(t);

  /** O tamanho que o modelo faz para o pedido: o pedido, ou o maior que ele faz abaixo dele (ou o menor). */
  function tamanhoParaModelo(info, pedido) {
    if (!info) return { tamanho: null, aviso: pedido && pedido !== '1K' ? 'modelo de imagem fora da tabela: usei o tamanho padrão dele.' : null };
    if (!info.tamanhos.length) {
      return { tamanho: null, aviso: pedido && pedido !== '1K' && pedido !== '512' ? `o ${info.nome} só faz cerca de 1024 px (1K).` : null };
    }
    const maior = info.tamanhos[info.tamanhos.length - 1];
    if (!pedido) return { tamanho: null, aviso: null };
    if (pedido === 'MAX') return { tamanho: maior, aviso: null };
    if (info.tamanhos.includes(pedido)) return { tamanho: pedido, aviso: null };
    const abaixo = info.tamanhos.filter((t) => posTamanho(t) < posTamanho(pedido));
    const escolhido = abaixo.length ? abaixo[abaixo.length - 1] : info.tamanhos[0];
    return {
      tamanho: escolhido,
      aviso: posTamanho(pedido) > posTamanho(maior)
        ? `o ${info.nome} vai até ${maior}: usei ${escolhido}.`
        : `o ${info.nome} não faz ${pedido}: usei ${escolhido}.`,
    };
  }

  /** A proporção aceita mais parecida (pela razão largura/altura). */
  function proporcaoMaisPerto(aspecto, aceitas) {
    const [w, h] = aspecto.split(':').map(Number);
    const r = Math.log(w / h);
    let melhor = aceitas[0];
    let dist = Infinity;
    for (const a of aceitas) {
      const [aw, ah] = a.split(':').map(Number);
      const d = Math.abs(Math.log(aw / ah) - r);
      if (d < dist) { dist = d; melhor = a; }
    }
    return melhor;
  }

  function proporcaoParaModelo(info, aspecto) {
    if (!aspecto) return { aspecto: null, aviso: null };
    if (PROPORCOES_CLASSICAS.includes(aspecto)) return { aspecto, aviso: null };
    if (PROPORCOES_COMPRIDAS.includes(aspecto)) {
      if (info && info.compridas) return { aspecto, aviso: null };
      const perto = proporcaoMaisPerto(aspecto, PROPORCOES_CLASSICAS);
      return { aspecto: perto, aviso: `o ${info ? info.nome : 'modelo de imagem'} não faz ${aspecto}: usei ${perto}.` };
    }
    return { aspecto: null, aviso: null };
  }

  /**
   * O pedido de verdade para um modelo: imageConfig e thinkingConfig só com o que ele aceita, o preço estimado e os
   * avisos do que mudou. pedido: { tamanho, aspecto, fundo, qualidade } (já lidos e válidos).
   */
  function planoDaImagem(nome, pedido) {
    const p = pedido || {};
    const info = infoDaImagem(nome);
    const avisos = [];
    const tam = tamanhoParaModelo(info, p.tamanho || null);
    if (tam.aviso) avisos.push(tam.aviso);
    const prop = proporcaoParaModelo(info, p.aspecto || null);
    if (prop.aviso) avisos.push(prop.aviso);
    const imageConfig = {};
    if (prop.aspecto) imageConfig.aspectRatio = prop.aspecto;
    if (tam.tamanho) imageConfig.imageSize = tam.tamanho;
    const fundo = p.fundo || 'auto';
    if (info && info.fundo) {
      if (fundo === 'transparente') imageConfig.background = 'TRANSPARENT';
      else if (fundo === 'opaco') imageConfig.background = 'OPAQUE';
    } else if (fundo === 'transparente') {
      avisos.push(`fundo transparente de verdade só no Nano Banana 3; o ${info ? info.nome : comoTexto(nome)} faz a imagem com fundo.`);
    }
    let thinkingConfig = null;
    const niveis = info && info.pensar;
    if (niveis && p.qualidade === 'maxima' && niveis.includes('HIGH')) thinkingConfig = { thinkingLevel: 'HIGH' };
    else if (niveis && p.qualidade === 'rapida' && niveis.includes('MINIMAL')) thinkingConfig = { thinkingLevel: 'MINIMAL' };
    const tamanhoFinal = tam.tamanho || '1K';
    const preco = info && tem(info.precos, tamanhoFinal) ? info.precos[tamanhoFinal] : null;
    return {
      modelo: comoTexto(nome).replace(/^models\//, ''),
      nome: info ? info.nome : comoTexto(nome),
      conhecido: Boolean(info),
      tamanho: tam.tamanho,
      aspecto: prop.aspecto,
      imageConfig,
      thinkingConfig,
      preco,
      avisos,
    };
  }

  // a ampliação direta do Nano Banana 3: 2K, 4K ou 8K (8K pede uma foto de 2K para cima: cerca de 2 MP)
  const TAMANHOS_AUMENTAR = Object.freeze(['2K', '4K', '8K']);

  /**
   * O plano para AUMENTAR uma foto (a mesma imagem em mais resolução, sem texto no pedido nem proporção: a API
   * recusa os dois). Só o Nano Banana 3 faz; outro modelo é um erro claro antes de gastar.
   */
  function planoDeAumentar(nome, tamanho) {
    const info = infoDaImagem(nome);
    if (!info || !info.aumentar) {
      throw new Error(`aumentar com IA só no Nano Banana 3 (${NB3})${info ? `; a sua chave usa o ${info.nome}` : ''}. Sem IA: gemini-code imagem melhorar FOTO --ampliar 2`);
    }
    const avisos = [];
    let t = tamanho === 'MAX' ? '8K' : tamanho || '4K';
    if (!TAMANHOS_AUMENTAR.includes(t)) { avisos.push('aumentar vai de 2K a 8K: usei 2K.'); t = '2K'; }
    if (t === '8K') avisos.push('8K pede uma foto de 2K para cima (cerca de 2 MP); se a sua for menor, aumente para 4K primeiro.');
    return {
      modelo: comoTexto(nome).replace(/^models\//, ''), nome: info.nome, conhecido: true, tarefa: 'aumentar',
      tamanho: t, aspecto: null, imageConfig: { task: 'UPSCALE', imageSize: t }, thinkingConfig: null, preco: info.precos[t], avisos,
    };
  }

  /**
   * Os modelos de imagem da tabela que a chave enxerga, do melhor para o mais simples. Entre a versão estável e a
   * "-preview" do mesmo modelo, fica a estável. Sem lista (não deu para ler), a tabela inteira na ordem.
   */
  function ordemDaImagem(nomesDaChave) {
    const lista = Array.isArray(nomesDaChave) ? nomesDaChave.map((n) => comoTexto(n && typeof n === 'object' ? n.name : n).replace(/^models\//, '')).filter(Boolean) : [];
    if (!lista.length) return MODELOS_IMAGEM.map((m) => m.id);
    const ordem = [];
    for (const m of MODELOS_IMAGEM) {
      if (lista.includes(m.id)) { ordem.push(m.id); continue; }
      const previas = lista.filter((n) => n.startsWith(`${m.id}-preview`)).sort();
      if (previas.length) ordem.push(previas[previas.length - 1]);
    }
    return ordem;
  }

  /**
   * Os modelos que podem substituir o primeiro sem mudar o que a pessoa aprovou: o mesmo tamanho, a mesma proporção,
   * o mesmo fundo e o mesmo pensamento, e o preço até o que ela viu na confirmação.
   */
  function reservasDaImagem(ordem, plano, pedido) {
    if (!plano || !plano.conhecido || plano.preco == null) return [];
    const tamanhoAprovado = plano.tamanho || '1K';
    return ordem
      .filter((nome) => nome !== plano.modelo)
      .map((nome) => planoDaImagem(nome, pedido))
      .filter((p) => p.conhecido && p.preco != null && p.preco <= plano.preco + 1e-9 && (p.tamanho || '1K') === tamanhoAprovado
        && p.aspecto === plano.aspecto && (p.imageConfig.background || null) === (plano.imageConfig.background || null)
        && JSON.stringify(p.thinkingConfig) === JSON.stringify(plano.thinkingConfig));
  }

  /**
   * v0.96.0: a ordem para a chave: `nomes` é a lista de modelos que ela enxerga (null ou [] = não deu para ler).
   * `lida`: a lista foi lida e tem algum modelo da tabela (só então dá para avisar que falta o Nano Banana 3); sem
   * isso, a tabela inteira na ordem (o Nano Banana 3 primeiro), sem aviso.
   */
  function ordemDaChave(nomes) {
    const ordem = Array.isArray(nomes) && nomes.length ? ordemDaImagem(nomes) : [];
    return ordem.length ? { ordem, lida: true } : { ordem: ordemDaImagem([]), lida: false };
  }

  /** O plano do automático: o melhor da ordem (o Nano Banana 3, quando a chave o enxerga) e as reservas dele. */
  function planoAutomatico(ordem, pedido) {
    const plano = planoDaImagem(ordem[0], pedido);
    return Object.assign(plano, { reservas: reservasDaImagem(ordem, plano, pedido) });
  }

  /**
   * v0.96.0: a lista da chave foi lida e o primeiro dela não é o Nano Banana 3 (o padrão): o aviso que a confirmação
   * mostra, com o modelo que vai no lugar. null quando o primeiro é ele (ou não há ordem).
   */
  function avisoSemNb3(ordem) {
    const primeiro = Array.isArray(ordem) && ordem.length ? comoTexto(ordem[0]) : '';
    if (!primeiro) return null;
    const info = infoDaImagem(primeiro);
    if (info && info.id === NB3) return null;
    return `o Nano Banana 3 (o padrão) não aparece na lista de modelos da sua chave: vou usar o ${info ? info.nome : primeiro}, o melhor que ela tem.`;
  }

  // v0.96.0: como as pessoas chamam os modelos de imagem (já sem acento, em minúsculas e com espaço no lugar de - e _)
  // -> o id do Google; "auto" é o melhor que a chave tiver (o Nano Banana 3, quando ela o enxerga)
  const APELIDOS_IMAGEM = Object.freeze(Object.assign(Object.create(null), {
    auto: 'auto', automatico: 'auto', melhor: 'auto', 'o melhor': 'auto', 'nano banana': 'auto', padrao: 'auto',
    nb3: NB3, 'nb 3': NB3, 'nano banana 3': NB3, 'banana 3': NB3, nanobanana3: NB3, 'nanobanana 3': NB3, '3': NB3,
    pro: 'gemini-3-pro-image', 'nb pro': 'gemini-3-pro-image', nbpro: 'gemini-3-pro-image', 'nano banana pro': 'gemini-3-pro-image', 'banana pro': 'gemini-3-pro-image',
    'nb2.1': 'gemini-nano-banana-2.1', 'nb 2.1': 'gemini-nano-banana-2.1', 'nano banana 2.1': 'gemini-nano-banana-2.1', 'banana 2.1': 'gemini-nano-banana-2.1', '2.1': 'gemini-nano-banana-2.1',
    nb2: 'gemini-3.1-flash-image', 'nb 2': 'gemini-3.1-flash-image', 'nano banana 2': 'gemini-3.1-flash-image', 'banana 2': 'gemini-3.1-flash-image', '2': 'gemini-3.1-flash-image',
    'nb2 lite': 'gemini-3.1-flash-lite-image', 'nb 2 lite': 'gemini-3.1-flash-lite-image', 'nano banana 2 lite': 'gemini-3.1-flash-lite-image', 'banana 2 lite': 'gemini-3.1-flash-lite-image', lite: 'gemini-3.1-flash-lite-image',
    nb1: 'gemini-2.5-flash-image', 'nb 1': 'gemini-2.5-flash-image', 'nano banana 1': 'gemini-2.5-flash-image', 'nano banana 2.5': 'gemini-2.5-flash-image', 'banana 2.5': 'gemini-2.5-flash-image', '2.5': 'gemini-2.5-flash-image',
  }));

  /**
   * v0.96.0: o modelo de imagem que a pessoa escreveu ("nb3", "Nano Banana 3", "nano-banana-pro", "auto" ou o nome do
   * Google, como gemini-nano-banana-3) -> 'auto', o id do Google, ou null (não é um modelo de imagem). Um nome do Google
   * fora da tabela (um modelo novo) passa: um gemini-... com "image" ou "banana", ou um nome com "banana" (os apelidos
   * do próprio Google, como nano-banana-pro-preview). O de outra empresa (gpt-image-1) não: o pedido vai ao Google.
   */
  function modeloDoApelido(texto) {
    const cru = comoTexto(texto).trim().toLowerCase().replace(/^models\//, '');
    if (!cru || cru.length > 100) return null;
    const chave = cru.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (tem(APELIDOS_IMAGEM, chave)) return APELIDOS_IMAGEM[chave];
    if (MODELO_DE_IMAGEM_OK.test(cru) && ((/^gemini-/.test(cru) && /image|banana/.test(cru)) || /(?:^|-)banana(?:-|$)/.test(cru))) return cru;
    return null;
  }

  // v0.52.0 (de src/imagem.js): a proporção de cada rede, para criar a imagem já no formato certo. v0.94.0: também as
  // compridas (1:4, 4:1, 1:8, 8:1: banner, marcador de página) — o modelo que não as fizer usa a mais parecida, com aviso
  const PROPORCOES = Object.freeze(Object.assign(Object.create(null), {
    feed: '4:5', instagram: '4:5', quadrado: '1:1', stories: '9:16', reels: '9:16', status: '9:16', vertical: '9:16',
    youtube: '16:9', capa: '16:9', horizontal: '16:9', cinema: '21:9', faixa: '4:1',
  }));
  const ACEITAS = Object.freeze([...PROPORCOES_CLASSICAS, ...PROPORCOES_COMPRIDAS]);

  /** "feed", "stories", "16:9"... -> a proporção para a API; undefined sem formato. Erro claro para um desconhecido. */
  function proporcao(formato) {
    if (formato === undefined || formato === null || formato === '' || formato === 'original') return undefined;
    // v0.92.0: só texto e só uma proporção DA tabela ("constructor" vinha do Object e ia para a API)
    const f = comoTexto(formato).trim().toLowerCase();
    const r = (tem(PROPORCOES, f) && PROPORCOES[f]) || (ACEITAS.includes(f) ? f : null);
    if (!r) throw new Error(`formato "${f.slice(0, 40)}" desconhecido para criar imagem: use feed, quadrado, stories, youtube, cinema, faixa ou uma proporção (${ACEITAS.join(', ')}).`);
    return r;
  }

  /**
   * v0.96.0 (de src/imagem.js planejar): o pedido de uma foto, lido de fora (a ferramenta do agente, a da versão web, o
   * terminal). O que não entende é um erro claro, antes de gastar cota. `editar`: sem proporção (a da foto vale);
   * `qualidadePadrao`: a da config (sem ela, normal); `maxTamanho` (a versão web: 4K): acima dele, vira ele, com aviso.
   * @returns {{ aspecto: string|undefined, tamanho: string|undefined, fundo: string, qualidade: string, avisos: string[] }}
   */
  function lerPedido(pedido, opcoes) {
    const { formato, tamanho, fundo, qualidade } = pedido && typeof pedido === 'object' ? pedido : {};
    const { editar = false, qualidadePadrao = '', maxTamanho = null } = opcoes && typeof opcoes === 'object' ? opcoes : {};
    const avisos = [];
    const aspecto = editar ? undefined : proporcao(formato);
    const validos = maxTamanho ? TAMANHOS.filter((t) => posTamanho(t) <= posTamanho(maxTamanho)) : TAMANHOS;
    let tam;
    if (tamanho !== undefined && tamanho !== null && tamanho !== '') {
      tam = lerTamanho(tamanho);
      if (!tam) throw new Error(`tamanho "${comoTexto(tamanho).slice(0, 20)}" inválido: use ${validos.join(', ')} ou max.`);
      if (maxTamanho && tam === 'MAX') tam = maxTamanho;
      else if (maxTamanho && posTamanho(tam) > posTamanho(maxTamanho)) {
        avisos.push(`aqui a foto vai até ${maxTamanho} (uma ${tam} pesa demais para o navegador): usei ${maxTamanho}.`);
        tam = maxTamanho;
      }
    }
    const f = fundo === undefined || fundo === null || fundo === '' ? 'auto' : comoTexto(fundo).trim().toLowerCase();
    if (!FUNDOS.includes(f)) throw new Error(`fundo "${f.slice(0, 20)}" inválido: use auto, transparente ou opaco.`);
    const qPedida = qualidade === undefined || qualidade === null || qualidade === '' ? comoTexto(qualidadePadrao) || 'normal' : comoTexto(qualidade);
    const q = qPedida.trim().toLowerCase().replace('á', 'a');
    if (!QUALIDADES.includes(q)) throw new Error(`qualidade "${q.slice(0, 20)}" inválida: use rapida, normal ou maxima.`);
    return { aspecto, tamanho: tam, fundo: f, qualidade: q, avisos };
  }

  /** "US$ 0,05" (duas casas; abaixo de 1 centavo, "menos de US$ 0,01"). */
  function dinheiro(usd) {
    if (typeof usd !== 'number' || !Number.isFinite(usd) || usd < 0) return null;
    if (usd > 0 && usd < 0.005) return 'menos de US$ 0,01';
    // arredonda a metade para cima de verdade (3,135 em binário é 3,1349999...: o toFixed sozinho dava 3,13)
    return `US$ ${(Math.round(usd * 100 + 1e-7) / 100).toFixed(2).replace('.', ',')}`;
  }

  /** O texto curto do plano para a confirmação: "Nano Banana 3, 2K, 16:9 — cerca de US$ 0,05". */
  function resumoDaImagem(plano) {
    const partes = [plano.nome];
    if (plano.tamanho) partes.push(plano.tamanho === '512' ? '512 px' : plano.tamanho);
    if (plano.aspecto) partes.push(plano.aspecto);
    if (plano.imageConfig && plano.imageConfig.background === 'TRANSPARENT') partes.push('fundo transparente');
    if (plano.thinkingConfig && plano.thinkingConfig.thinkingLevel === 'HIGH') partes.push('qualidade máxima');
    if (plano.tarefa === 'aumentar') partes.push('aumentar a foto');
    const custo = dinheiro(plano.preco);
    return `${partes.join(', ')}${custo ? ` — cerca de ${custo} no plano pago` : ''}`;
  }

  /**
   * O corpo do pedido ao Google (generateContent): `imagens` ([{ inlineData }]) vão antes do texto (é assim que se pede
   * para EDITAR uma foto); a ampliação (task UPSCALE) vai só com as imagens (um texto no pedido é um 400). O pensamento
   * só nos modelos que o aceitam, e os pensamentos não voltam na resposta.
   */
  function corpoDoPedido(plano, prompt, imagens) {
    const generationConfig = { responseModalities: ['TEXT', 'IMAGE'] };
    if (plano.imageConfig && Object.keys(plano.imageConfig).length) generationConfig.imageConfig = Object.assign({}, plano.imageConfig);
    if (plano.thinkingConfig) generationConfig.thinkingConfig = Object.assign({}, plano.thinkingConfig, { includeThoughts: false });
    const aumentar = Boolean(plano.imageConfig && plano.imageConfig.task === 'UPSCALE');
    const partes = (Array.isArray(imagens) ? imagens : []).map((i) => ({ inlineData: i.inlineData }));
    if (!aumentar) partes.push({ text: comoTexto(prompt) });
    return { contents: [{ role: 'user', parts: partes }], generationConfig };
  }

  /** A imagem final da resposta: a primeira parte com imagem que NÃO é pensamento (o Nano Banana 3 manda "imagens de
   *  rascunho" com thought: true antes da final; elas não são cobradas e não são o resultado). */
  function imagemFinal(parts) {
    return (Array.isArray(parts) ? parts : []).find((p) => p && p.thought !== true && p.inlineData && typeof p.inlineData.data === 'string') || null;
  }

  /** As partes da resposta (candidates[0].content.parts), ou []. */
  function partesDaResposta(data) {
    const c = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
    return c && c.content && Array.isArray(c.content.parts) ? c.content.parts : [];
  }

  /**
   * Por que a resposta veio sem imagem: o que o modelo disse (quando recusa ou só comenta), o bloqueio do Google, ou a
   * dica do acesso (só no plano pago).
   */
  function semImagem(data) {
    const c = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
    const explicacao = GE.limpar(partesDaResposta(data).filter((p) => p && p.thought !== true && typeof p.text === 'string').map((p) => p.text).join(' '), 400);
    const bloqueio = data && data.promptFeedback && typeof data.promptFeedback.blockReason === 'string' ? data.promptFeedback.blockReason : '';
    const motivo = bloqueio || (c && typeof c.finishReason === 'string' ? c.finishReason : '');
    if (explicacao) return `O modelo não retornou imagem. Ele disse: "${explicacao}"`;
    if (bloqueio || /SAFETY|PROHIBITED|BLOCK|IMAGE_OTHER|RECITATION/i.test(motivo)) return `O modelo não retornou imagem. O Google barrou o pedido (${GE.limpar(motivo, 40)}): mude a descrição.`;
    return 'O modelo não retornou imagem. Verifique se sua conta tem acesso à geração de imagem no Google AI Studio (só no plano pago).';
  }

  // v0.96.0: o motivo da troca em palavras (o tipo que o núcleo dos erros deu; antes aparecia o código, "sem-cota")
  const MOTIVOS_DA_RESERVA = Object.freeze(Object.assign(Object.create(null), {
    'cota-do-dia': 'a cota do dia acabou',
    'cota-do-minuto': 'a cota por minuto acabou',
    cota: 'a cota acabou por agora',
    'sem-cota': 'sem cota na sua chave',
    ocupado: 'o Google estava sem capacidade',
    'modelo-sumiu': 'o modelo não está liberado para a sua chave',
  }));
  /** O aviso de quando um reserva fez a foto (só DEPOIS que ele fez), com todos os que não puderam e o porquê. */
  function avisoDaReserva(tentados, motivo, nome) {
    const t = Array.isArray(tentados) && tentados.length ? tentados.map((x) => GE.limpar(comoTexto(x), 60) || 'modelo') : ['modelo escolhido'];
    const quem = t.length === 1 ? `O ${t[0]} não pôde` : `O ${t.slice(0, -1).join(', o ')} e o ${t[t.length - 1]} não puderam`;
    const porque = tem(MOTIVOS_DA_RESERVA, motivo) ? ` (${MOTIVOS_DA_RESERVA[motivo]})` : '';
    return `${quem} agora${porque}: usei o ${GE.limpar(comoTexto(nome), 60) || 'outro modelo'}, no mesmo tamanho e sem custar mais.`;
  }

  // o tipo da imagem pelos primeiros bytes (a resposta diz o mimeType, mas a página serve o que os bytes são)
  const EXTENSOES = Object.freeze(Object.assign(Object.create(null), { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }));
  /** 'image/png', 'image/jpeg', 'image/webp' ou null (bytes: um Uint8Array ou um Buffer). */
  function tipoDaImagem(b) {
    if (!b || typeof b.length !== 'number' || b.length < 12) return null;
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
    return null;
  }

  return Object.freeze({
    PROPORCOES_CLASSICAS, PROPORCOES_COMPRIDAS, TAMANHOS, QUALIDADES, FUNDOS, MODELOS_IMAGEM, NB3, MODELO_DE_IMAGEM_OK, MAX_TENTATIVAS_IMAGEM,
    APELIDOS_IMAGEM, PROPORCOES, EXTENSOES, MOTIVOS_DA_RESERVA,
    comoTexto, infoDaImagem, lerTamanho, tamanhoParaModelo, proporcaoParaModelo, planoDaImagem, planoDeAumentar, ordemDaImagem,
    reservasDaImagem, ordemDaChave, planoAutomatico, avisoSemNb3, modeloDoApelido, proporcao, lerPedido, dinheiro, resumoDaImagem,
    corpoDoPedido, imagemFinal, partesDaResposta, semImagem, avisoDaReserva, tipoDaImagem,
  });
});
