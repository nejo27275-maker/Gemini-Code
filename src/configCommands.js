// src/configCommands.js (v0.31.0)
// Comandos simples `gemini-code config set-*` fora do bin/gemini-code.js, para poderem ser testados sem abrir o
// terminal. Devolve a linha de texto pronta, ou null se o subcomando não é um destes (o bin trata o resto:
// set-key, passphrases, unlock, show). Novidade: endereços (URL) agora são validados antes de salvar.
'use strict';

const PROVEDORES = ['gemini', 'openai', 'ollama', 'llamacpp', 'code-ia', 'hybrid'];
const MH = require('./modeloHydrogen');
const ias = require('./ias');
const MN = require('./site/publico/modelos-nucleo');
const E = require('./escolhaDeModelo');

// v0.100.0: as outras IAs (src/ias.js) também valem como provedor e como lado nuvem do modo híbrido, pelo id ou por um
// apelido ("chatgpt" é o gpt). Devolve o id, ou null. "openai" continua sendo o provedor de antes (a API compatível com
// a OpenAI, com o endereço que a pessoa escolheu), não o apelido do GPT.
const iaDoTexto = (t, antigos) => (typeof t === 'string' && !antigos.includes(t) ? ias.idDe(t) : null);
const faltaChave = (id) => {
  let cfg = {};
  try { cfg = require('./config').loadConfig() || {}; } catch { /* config ilegível: avisa como se faltasse */ }
  return ias.chaveDe(id, cfg) ? '' : ` Falta a chave: gemini-code ia chave ${id}. Pegue a sua em ${ias.info(id).ondePegar}.`;
};

function urlValida(v) {
  if (typeof v !== 'string') return false;
  try { const u = new URL(v); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
}

const SETTERS = {
  'set-model': { campo: 'model', ok: (v) => `Modelo principal definido: ${v}`, uso: 'gemini-code config set-model NOME' },
  'set-fast-model': { campo: 'fastModel', ok: (v) => `Modelo rápido definido: ${v}`, uso: 'gemini-code config set-fast-model NOME' },
  'set-llamacpp-model': { campo: 'llamaCppModel', ok: (v) => `Modelo llama.cpp definido: ${v}`, uso: 'gemini-code config set-llamacpp-model local-model' },
  'set-llamacpp-path': { campo: 'llamaCppModelPath', ok: (v) => `Arquivo GGUF local definido: ${v}`, uso: 'gemini-code config set-llamacpp-path /caminho/para/modelo.gguf' },
  'set-ollama-model': { campo: 'ollamaModel', ok: (v) => `Modelo local definido: ${v}`, uso: 'gemini-code config set-ollama-model NOME (ex.: qwen3:4b-instruct)' },
  'set-llamacpp-url': { campo: 'llamaCppUrl', url: true, ok: (v) => `Endereço do llama.cpp definido: ${v}`, uso: 'gemini-code config set-llamacpp-url http://127.0.0.1:8080' },
  'set-ollama-url': { campo: 'ollamaUrl', url: true, ok: (v) => `Endereço do Ollama definido: ${v}`, uso: 'gemini-code config set-ollama-url http://127.0.0.1:11434' },
  'set-openai-url': { campo: 'openaiBaseUrl', url: true, ok: (v) => `API compatível com OpenAI: ${v}`, uso: 'gemini-code config set-openai-url https://openrouter.ai/api/v1' },
  'set-openai-model': { campo: 'openaiModel', ok: (v) => `Modelo da API OpenAI-compatível: ${v}`, uso: 'gemini-code config set-openai-model NOME (ex.: anthropic/claude-sonnet-4.5 no OpenRouter)' },
  // v0.43.0: ADB (controlar TV/celular do usuário).
  'set-adb-path': { campo: 'adbPath', ok: (v) => `Caminho do adb definido: ${v}`, uso: 'gemini-code config set-adb-path /caminho/do/adb' },
  'set-adb-serial': { campo: 'adbSerial', ok: (v) => `Aparelho adb padrão definido: ${v}`, uso: 'gemini-code config set-adb-serial SERIAL_OU_IP[:PORTA]' },
  // v0.44.0: navegador do agente.
  'set-navegador-path': { campo: 'navegadorPath', ok: (v) => `Navegador do agente: ${v}`, uso: 'gemini-code config set-navegador-path /caminho/do/chrome' },
};

/** @returns {string|null} texto para mostrar, ou null se `sub` não é daqui. */
function aplicar(sub, args, saveConfig) {
  const a = Array.isArray(args) ? args : [];
  // v0.92.0: só um comando DA tabela: "config toString x" vinha do Object, gravava "undefined": "x" no config.json e
  // quebrava ("s.ok is not a function"); "config constructor" respondia "Uso: undefined"
  if (typeof sub === 'string' && Object.prototype.hasOwnProperty.call(SETTERS, sub)) {
    const s = SETTERS[sub];
    if (!a[0] || (sub === 'set-llamacpp-path' && (a[0].includes('\0') || /[\r\n]/.test(a[0])))) return `Uso: ${s.uso}`;
    if (s.url && !urlValida(a[0])) return `Endereço inválido: "${a[0]}" (precisa começar com http:// ou https://).\nUso: ${s.uso}`;
    saveConfig({ [s.campo]: a[0] });
    return s.ok(a[0]);
  }
  if (sub === 'set-navegador-local') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-navegador-local on|off   (on: o navegador do agente abre 127.0.0.1/localhost; o resto da rede local continua bloqueado)';
    saveConfig({ navegadorPermitirLocal: a[0] === 'on' });
    return a[0] === 'on' ? 'O navegador do agente agora abre 127.0.0.1/localhost (para testar o seu app). O resto da rede local continua bloqueado.' : 'O navegador do agente voltou a bloquear 127.0.0.1/localhost.';
  }
  // v0.47.0: navegador do agente com janela (a pessoa vê, entra na conta, resolve uma verificação humana)
  if (sub === 'set-navegador-visivel') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-navegador-visivel on|off   (on: o Chrome do agente abre com janela — você acompanha, entra na conta ou resolve um CAPTCHA ali)';
    saveConfig({ navegadorVisivel: a[0] === 'on' });
    return a[0] === 'on' ? 'O navegador do agente agora abre com janela (precisa de tela; as mesmas regras de sites aprovados e de rede valem).' : 'O navegador do agente voltou a rodar sem janela.';
  }
  // v0.50.0: conferir a sintaxe depois de cada edição (src/tools/sintaxe.js; só analisa, nunca roda o código)
  if (sub === 'set-conferir-sintaxe') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-conferir-sintaxe on|off   (on: depois de editar .js/.json/.py/.sh, avisa o agente se a edição quebrou a sintaxe)';
    saveConfig({ conferirSintaxe: a[0] === 'on' });
    return a[0] === 'on' ? 'Depois de cada edição, a sintaxe de .js, .json, .py e .sh é conferida (só análise, o código não roda).' : 'A conferência de sintaxe depois das edições foi desligada.';
  }
  // v0.52.0: o modelo de imagem (criar/editar imagem com IA) é separado do modelo do chat
  // v0.94.0: "auto" (o padrão) usa o melhor Nano Banana que a chave enxerga (src/modelosDeMidia.js)
  // v0.96.0: também pelo apelido (nb3, "nano banana 3", pro, 2.1, 2, lite...: src/site/publico/imagem-nucleo.js)
  if (sub === 'set-image-model') {
    const escrito = a.filter((x) => typeof x === 'string').join(' ').trim();
    const nome = require('./site/publico/imagem-nucleo').modeloDoApelido(escrito);
    if (nome === 'auto') {
      saveConfig({ imageModel: '' });
      return 'Modelo de imagem: automático, o padrão (o Nano Banana 3 quando a sua chave tem; se não tiver, o melhor que ela tiver: Pro, 2.1, 2...). A confirmação de cada foto mostra qual vai.';
    }
    // um modelo de IMAGEM do Google: o nome sempre tem "image" ou "banana" (um modelo de chat, ou o de outra empresa,
    // aqui só daria erro depois de perguntar)
    if (!nome) return 'Uso: gemini-code config set-image-model auto|nb3|pro|2.1|2|lite|NOME   (um modelo de imagem do Google: o apelido ou o nome, como gemini-nano-banana-3 ou gemini-3-pro-image)';
    saveConfig({ imageModel: nome });
    const info = require('./modelosDeMidia').infoDaImagem(nome);
    const padrao = info && info.id === 'gemini-nano-banana-3' ? ' É o padrão: o mesmo que "auto" escolhe quando a sua chave tem.' : ' O padrão é o Nano Banana 3: gemini-code config set-image-model auto.';
    return `Modelo de imagem: ${nome}${info ? ` (${info.nome})` : ''} (vale para criar e editar imagem com IA).${padrao}`;
  }
  // v0.94.0: o tamanho e a qualidade da foto com IA (o modelo que não fizer o tamanho usa o maior que faz, com aviso)
  if (sub === 'set-imagem-tamanho') {
    const t = require('./modelosDeMidia').lerTamanho(a[0]);
    if (!t) return 'Uso: gemini-code config set-imagem-tamanho 512|1K|2K|4K|8K|max   (8K só no Nano Banana 3; max = o maior que o modelo fizer)';
    saveConfig({ imagemTamanho: t });
    return `Tamanho da foto com IA: ${t === 'MAX' ? 'o maior que o modelo fizer (8K no Nano Banana 3, cerca de US$ 0,34 por foto)' : t}. A confirmação mostra o preço de cada foto.`;
  }
  if (sub === 'set-imagem-qualidade') {
    const q = typeof a[0] === 'string' ? a[0].trim().toLowerCase().replace('á', 'a') : '';
    if (!['rapida', 'normal', 'maxima'].includes(q)) return 'Uso: gemini-code config set-imagem-qualidade rapida|normal|maxima   (maxima: o modelo pensa mais na composição; demora mais)';
    saveConfig({ imagemQualidade: q });
    return q === 'maxima'
      ? 'Qualidade da foto com IA: máxima (o modelo pensa mais antes de desenhar; 4K e 8K podem levar alguns minutos).'
      : q === 'rapida' ? 'Qualidade da foto com IA: rápida (pensa o mínimo).' : 'Qualidade da foto com IA: normal (a do modelo).';
  }
  // v0.52.0: modo até terminar (src/agent.js): o agente continua sozinho até a tarefa estar feita
  if (sub === 'set-ate-terminar') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-ate-terminar on|off   (on: o chat e o modo site começam no modo até terminar — o agente só para quando a tarefa estiver feita)';
    saveConfig({ modoAteTerminar: a[0] === 'on' });
    return a[0] === 'on'
      ? 'Modo até terminar ligado por padrão: o agente continua sozinho até a tarefa estar feita (o Parar e as permissões continuam valendo). No chat: /ate-terminar off desliga só na conversa.'
      : 'Modo até terminar desligado por padrão (no chat: /ate-terminar liga na conversa).';
  }
  // v0.45.0: sandbox do run_shell (src/sandbox.js) e pastas onde o agente grava sem perguntar.
  if (sub === 'set-sandbox') {
    if (!['auto', 'sempre', 'off'].includes(a[0])) {
      return 'Uso: gemini-code config set-sandbox auto|sempre|off\n' +
        '  auto   (padrão) comando que roda sem você aprovar na hora (confirmShell desligado, regra "permitir", rotinas) vai para a sandbox\n' +
        '  sempre todo comando roda na sandbox, mesmo os que você aprova\n' +
        '  off    sem sandbox (como antes da v0.45.0)';
    }
    saveConfig({ shellSandbox: a[0] });
    return a[0] === 'off' ? 'Sandbox do run_shell desligada: os comandos rodam com todos os seus poderes (a confirmação continua valendo).'
      : `Sandbox do run_shell: ${a[0]}. Veja se funciona nesta máquina com: gemini-code sandbox`;
  }
  if (sub === 'set-sandbox-rede') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-sandbox-rede on|off   (on: comandos na sandbox acessam a internet — mais útil, menos isolado)';
    saveConfig({ shellSandboxRede: a[0] === 'on' });
    return a[0] === 'on' ? 'Comandos na sandbox agora acessam a rede (npm install, git pull...). Os segredos continuam invisíveis.' : 'Comandos na sandbox voltaram a ficar sem rede.';
  }
  if (sub === 'add-pasta-gravavel' || sub === 'rm-pasta-gravavel') {
    const path = require('path');
    const bruto = a.join(' ').trim();
    if (!bruto) return `Uso: gemini-code config ${sub} /caminho/da/pasta`;
    // v0.49.3: a pasta do usuário de verdade (com HOME vazio, o os.homedir() dava '' e a checagem abaixo comparava com a pasta atual)
    const casa = require('./config').pastaDoUsuario();
    const dir = path.resolve(bruto.replace(/^~(?=$|\/)/, casa));
    const { loadConfig } = require('./config');
    const atuais = Array.isArray(loadConfig().pastasGravaveis) ? loadConfig().pastasGravaveis : [];
    if (sub === 'rm-pasta-gravavel') {
      if (!atuais.includes(dir)) return `Essa pasta não estava liberada: ${dir}`;
      saveConfig({ pastasGravaveis: atuais.filter((d) => d !== dir) });
      return `Pasta removida: ${dir}`;
    }
    const home = path.resolve(casa);
    if (dir === path.parse(dir).root || home === dir || home.startsWith(dir + path.sep)) return `Não dá para liberar ${dir}: ela contém a sua HOME (~/.bashrc e companhia rodariam o que o agente gravasse).`;
    if (!atuais.includes(dir)) saveConfig({ pastasGravaveis: [...atuais, dir] });
    return `Pasta liberada: ${dir} — o agente grava ali sem perguntar (write_file e a sandbox do run_shell).`;
  }
  // v0.46.0: ferramentas sob demanda (saude_*, compras, camera, video) também no chat comum
  if (sub === 'ferramentas-extras') {
    const disponiveis = require('./tools').nomesSobDemanda();
    const bruto = a.join(',').trim();
    if (!bruto) {
      const atuais = require('./config').loadConfig().ferramentasExtras || [];
      return `Ferramentas extras no chat comum: ${atuais.length ? atuais.join(', ') : '(nenhuma)'}\nDisponíveis: ${disponiveis.join(', ')}\nUso: gemini-code config ferramentas-extras compras,video   (ou "nenhuma")`;
    }
    const lista = ['nenhuma', 'none'].includes(bruto.toLowerCase()) ? [] : [...new Set(bruto.split(/[\s,]+/).filter(Boolean))];
    const desconhecida = lista.find((n) => !disponiveis.includes(n));
    if (desconhecida) return `Ferramenta "${desconhecida}" não é sob demanda. Disponíveis: ${disponiveis.join(', ')}`;
    saveConfig({ ferramentasExtras: lista });
    return lista.length ? `No chat comum agora: ${lista.join(', ')}${lista.some((n) => n.startsWith('saude_')) ? ' (ATENÇÃO: o chat comum passa a ler o seu diário de saúde)' : ''}` : 'Ferramentas extras desligadas: elas só aparecem nos aliados que as usam.';
  }
  if (sub === 'set-confirmar-midia') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-confirmar-midia on|off   (on: pergunta antes de gerar imagem/vídeo com IA — gasta a cota da chave)';
    saveConfig({ confirmarMidia: a[0] === 'on' });
    return a[0] === 'on' ? 'Gerar imagem/vídeo com IA volta a perguntar antes.' : 'Gerar imagem/vídeo com IA não pergunta mais (a câmera continua perguntando sempre).';
  }
  if (sub === 'set-confirmar-fora') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-confirmar-fora on|off   (on: write_file/edit_file perguntam antes de gravar fora da pasta do projeto)';
    saveConfig({ confirmarForaDoProjeto: a[0] === 'on' });
    return a[0] === 'on' ? 'Gravar fora da pasta do projeto volta a pedir confirmação.' : 'ATENÇÃO: o agente agora grava em qualquer lugar sem perguntar (inclusive ~/.bashrc).';
  }
  // v0.59.0: quanto o modelo pensa (src/economia.js) — o pensamento é cobrado como saída, a parte mais cara
  // v0.104.0: o "auto" adaptativo (pensamento baixo só nas conversas curtas e simples: a resposta começa mais cedo)
  if (sub === 'set-pensamento-adaptativo') {
    const v = String(a[0] || '').toLowerCase();
    if (!['on', 'off'].includes(v)) return 'Uso: gemini-code config set-pensamento-adaptativo on|off   (on, o padrão: "oi", "valeu" e perguntas curtas sem código respondem mais rápido; off: o modelo sempre decide)';
    saveConfig({ pensamentoAdaptativo: v === 'on' });
    return `Pensamento adaptativo: ${v === 'on' ? 'ligado (conversas simples respondem mais rápido)' : 'desligado (o modelo sempre decide)'}.`;
  }
  if (sub === 'set-pensamento') {
    const { MODOS_PENSAMENTO } = require('./economia');
    if (!MODOS_PENSAMENTO.includes(a[0])) return 'Uso: gemini-code config set-pensamento auto|economico|baixo|alto   (auto: na medida do pedido: um simples pensa pouco, o resto fica com o modelo — o padrão; economico: pensa no 1º passo de cada pedido e pouco nos passos de ferramenta; baixo/alto: fixo)';
    saveConfig({ pensamento: a[0] });
    return {
      auto: 'Pensamento: na medida do pedido (uma pergunta simples pensa pouco e responde logo; no resto, o modelo decide).',
      economico: 'Pensamento econômico: pensa à vontade no começo de cada pedido e pouco nos passos de ferramenta (bem menos crédito).',
      baixo: 'Pensamento baixo em tudo: o mais barato (respostas mais rasas em tarefa difícil).',
      alto: 'Pensamento alto em tudo: o mais caro.',
    }[a[0]];
  }
  // v0.73.0: a segurança da conversa (src/seguranca.js)
  if (sub === 'set-seguranca') {
    const { NIVEIS_OK } = require('./seguranca');
    if (!NIVEIS_OK.includes(a[0])) return 'Uso: gemini-code config set-seguranca padrao|familia|desligada   (padrao: o Gemini bloqueia ofensa, ódio e conteúdo sexual; familia: bloqueia mais; desligada: só a proteção do próprio modelo)';
    saveConfig({ segurancaConversa: a[0] });
    return {
      padrao: 'Segurança da conversa: padrão (o Gemini bloqueia ofensa, ódio e conteúdo sexual a partir do médio; o perigoso só no alto).',
      familia: 'Segurança da conversa: família (o Gemini bloqueia tudo isso a partir do baixo; pode recusar mais coisas inocentes).',
      desligada: 'Segurança da conversa: desligada (só a proteção do próprio modelo; as regras de respeito continuam valendo).',
    }[a[0]];
  }
  if (sub === 'set-modelo-ultra') {
    const nome = String(a[0] || '');
    // v0.107.0: também um modelo de outra IA (ID:MODELO) ou um local (src/escolhaDeModelo.js); a lista: gemini-code modelos
    const e = nome && !ias.pareceChave(nome.slice(nome.indexOf(':') + 1), {}) ? MN.lerEscolha(nome, E.existe) : null;
    if (!e) return 'Uso: gemini-code config set-modelo-ultra auto|NOME|ID:NOME   (auto: o "pro" mais novo que a sua chave enxerga; ex.: gemini-3.6-pro, claude:NOME-DO-MODELO; a lista: gemini-code modelos)';
    saveConfig({ modeloUltra: MN.escreverEscolha(e.ia, e.modelo) });
    return e.ia ? `Modo Ultra: ${MN.escreverEscolha(e.ia, e.modelo)}, pensando no máximo.${ias.existe(e.ia) ? faltaChave(e.ia) : ''}` : 'Modo Ultra: o modelo "pro" mais novo que a sua chave enxerga.';
  }
  if (sub === 'set-palavroes') {
    if (!['filtrar', 'mostrar'].includes(a[0])) return 'Uso: gemini-code config set-palavroes filtrar|mostrar   (filtrar: o que aparece sai sem palavrão — o padrão)';
    saveConfig({ filtroPalavroes: a[0] === 'filtrar' });
    return a[0] === 'filtrar' ? 'Palavrões filtrados no que aparece (terminal e site).' : 'Palavrões não são mais filtrados no que aparece (as regras de respeito continuam valendo).';
  }
  // v0.107.0: o tamanho da resposta (src/site/publico/resposta-nucleo.js)
  if (sub === 'set-resposta') {
    const T = Object.assign(Object.create(null), { curta: 'curta', normal: 'normal', medida: 'normal', completa: 'completa', longa: 'completa' });
    const t = T[String(a[0] || '').toLowerCase()];
    if (!t) return 'Uso: gemini-code config set-resposta curta|normal|completa   (normal: a resposta primeiro e depois o que ajuda, no tamanho do pedido — o padrão)';
    saveConfig({ tamanhoResposta: t });
    return {
      curta: 'Tamanho da resposta: curta. Só o essencial, em poucas frases.',
      normal: 'Tamanho da resposta: na medida. A resposta primeiro; depois o porquê, os números, o exemplo e os passos que ajudam.',
      completa: 'Tamanho da resposta: completa. Vai fundo: exemplos, comparação, erros comuns e cuidados.',
    }[t];
  }
  // v0.74.0: o "Melhorar o pedido" (src/melhorarPedido.js): o pedido de criar algo fica mais claro antes de ir para a IA
  // (v0.107.0: as perguntas vão direto, sem esperar outro pedido)
  if (sub === 'set-melhorar') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-melhorar on|off   (on: quando você pede para criar algo, o pedido fica mais claro antes de ir para a IA — o padrão)';
    saveConfig({ melhorarPedido: a[0] === 'on' });
    return a[0] === 'on'
      ? 'Melhorar o pedido: ligado. Quando você pede para criar algo (um site, um texto, um programa), o pedido fica mais claro e completo antes de ir para a IA (o seu original vai junto e sempre vale). As perguntas vão direto, sem espera.'
      : 'Melhorar o pedido: desligado. Os pedidos vão como você escreveu.';
  }
  // v0.84.0: o modo contínuo (src/gemini.js): quando o Gemini recusa por cota, sem capacidade ou um modelo que sumiu,
  // o mesmo pedido continua em outro modelo da chave, com um aviso
  if (sub === 'set-continuo') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-continuo on|off   (on: quando o Gemini recusa por cota ou fica sem capacidade, continua em outro modelo da sua chave — o padrão)';
    saveConfig({ modoContinuo: a[0] === 'on' });
    return a[0] === 'on'
      ? 'Modo contínuo: ligado. Quando um modelo do Gemini recusa por cota (do dia ou do minuto), fica sem capacidade ou sai do ar, o mesmo pedido continua em outro modelo da sua chave, com um aviso. O modelo reserva (set-fallback-model) é o primeiro a ser tentado.'
      : 'Modo contínuo: desligado. Uma recusa do Gemini para o pedido (só o modelo reserva, se houver, é tentado uma vez).';
  }
  // v0.112.0: rodar os testes do projeto antes de encerrar (src/conferencia.js) e o pedido leve (src/tools/ocasionais.js)
  if (sub === 'set-conferir') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: gemini-code config set-conferir on|off   (on: quando a IA muda código e vai encerrar sem testar, o gemini-code roda os testes do projeto — o padrão)';
    saveConfig({ conferirAoTerminar: a[0] === 'on' });
    return a[0] === 'on'
      ? 'Conferir ao terminar: ligado. Se o código mudou e nada foi testado depois, o gemini-code roda os testes do projeto antes de encerrar; se algo falhar, a IA vê a saída e corrige.'
      : 'Conferir ao terminar: desligado. Os testes só rodam quando a IA ou você mandar.';
  }
  if (sub === 'set-pedido') {
    if (!['leve', 'completo'].includes(a[0])) return 'Uso: gemini-code config set-pedido leve|completo   (leve: as ferramentas grandes, como fotos, celular e navegador, só vão para a IA quando a conversa fala delas — o padrão)';
    saveConfig({ pedidoLeve: a[0] === 'leve' });
    return a[0] === 'leve'
      ? 'Pedido leve: ligado. As ferramentas de fotos, celular, navegador, print, chaves e workflows entram quando a conversa fala delas ou quando a IA pede. A resposta começa antes e gasta menos.'
      : 'Pedido completo: todas as ferramentas vão em todo pedido (mais lento e mais caro).';
  }
  // v0.112.0: a busca na internet do agente (src/tools/pesquisaTools.js)
  if (sub === 'set-pesquisa') {
    if (!require('./tools/pesquisaTools').MODOS.includes(a[0])) return 'Uso: gemini-code config set-pesquisa on|abertas|off   (on: a IA pesquisa na internet quando precisa, no Google com a sua chave do Gemini ou, sem ela, nas fontes abertas — o padrão; abertas: só as fontes abertas, sem gastar a chave; off: não pesquisa)';
    saveConfig({ pesquisa: a[0] });
    return {
      on: 'Busca na internet: ligada. A IA pesquisa no Google com a sua chave do Gemini (numa chave paga, a pesquisa do Google tem uma franquia por mês e depois é cobrada). Sem chave, ou quando a chave não tem a pesquisa, usa as fontes abertas: Wikipédia, notícias, Stack Overflow, cotação do Banco Central e previsão do tempo.',
      abertas: 'Busca na internet: só nas fontes abertas (Wikipédia, notícias, Stack Overflow, cotação do Banco Central e previsão do tempo). Não usa a sua chave nem cobra nada.',
      off: 'Busca na internet: desligada. A IA responde com o que sabe.',
    }[a[0]];
  }
  if (sub === 'set-fallback-model') {
    saveConfig({ fallbackModel: a[0] || '' });
    return a[0] ? `Modelo reserva definido: ${a[0]}` : 'Modelo reserva desligado.';
  }
  // v0.41.0: regras de permissão (src/permissions.js). Só o usuário muda: o config.json é protegido do modelo.
  if (sub === 'permitir' || sub === 'negar' || sub === 'remover-regra' || sub === 'regras') {
    const { loadConfig } = require('./config');
    const atuais = loadConfig().permissoes || {};
    const perm = { permitir: [...(atuais.permitir || [])], negar: [...(atuais.negar || [])] };
    if (sub === 'regras') {
      return [`negar: ${perm.negar.length ? perm.negar.join(' | ') : '(nenhuma)'}`,
        `permitir: ${perm.permitir.length ? perm.permitir.join(' | ') : '(nenhuma)'}`].join('\n');
    }
    const regra = a.join(' ').trim();
    if (!regra) return `Uso: gemini-code config ${sub} "FERRAMENTA(PADRÃO)"   ex.: config negar "run_shell(git push*)"`;
    if (sub === 'remover-regra') {
      const antes = perm.permitir.length + perm.negar.length;
      perm.permitir = perm.permitir.filter((r) => r !== regra);
      perm.negar = perm.negar.filter((r) => r !== regra);
      if (perm.permitir.length + perm.negar.length === antes) return `Regra não encontrada: ${regra}`;
      saveConfig({ permissoes: perm });
      return `Regra removida: ${regra}`;
    }
    const erro = require('./permissions').validar(regra);
    if (erro) return erro;
    if (sub === 'permitir' && !/\(.+\)$/.test(regra)) return 'Em "permitir", informe o padrão do comando: config permitir "run_shell(npm test*)" (liberar o shell inteiro é o mesmo que desligar a confirmação).';
    if (!perm[sub].includes(regra)) perm[sub].push(regra);
    saveConfig({ permissoes: perm });
    return sub === 'negar' ? `Regra de bloqueio adicionada: ${regra}` : `Regra de permissão adicionada: ${regra} (só comandos simples; destrutivos continuam pedindo confirmação)`;
  }
  if (sub === 'set-openai-key') {
    if (!a[0] || /\s/.test(a[0])) return 'Uso: gemini-code config set-openai-key SUA_CHAVE (ou defina GEMINI_CODE_OPENAI_KEY)';
    saveConfig({ openaiApiKey: a[0] });
    return 'Chave da API OpenAI-compatível salva (só seu usuário lê o config; o modelo não consegue ler).';
  }
  if (sub === 'set-hybrid-cloud') {
    const ia = iaDoTexto(a[0], ['gemini', 'openai']);
    if (!['gemini', 'openai'].includes(a[0]) && !ia) return `Uso: gemini-code config set-hybrid-cloud gemini|openai|${ias.USO_DOS_IDS}`;
    const lado = ia || a[0];
    saveConfig({ hybridCloud: lado });
    return `Lado nuvem do modo hybrid: ${ia ? ias.info(ia).nome : lado}.${ia ? faltaChave(ia) : ''}`;
  }
  if (sub === 'set-provider') {
    if (require('./solo').ativo() && a[0] !== 'code-ia') return 'Modo solo ligado: só o code-ia é usado. Para trocar de provedor, rode antes: gemini-code solo off';
    const ia = iaDoTexto(a[0], PROVEDORES);
    if (!PROVEDORES.includes(a[0]) && !ia) return `Uso: gemini-code config set-provider hybrid|llamacpp|gemini|openai|ollama|code-ia|${ias.USO_DOS_IDS}`;
    const provedor = ia || a[0];
    saveConfig({ provider: provedor });
    return `Provedor definido: ${ia ? `${ias.info(ia).nome} (${ia})` : provedor}${ia ? `.${faltaChave(ia)}` : ''}`;
  }
  if (sub === 'set-wait-quota') {
    const n = Number(a[0]);
    if (a[0] === undefined || !Number.isFinite(n) || n < 0 || n > 300) return 'Uso: config set-wait-quota SEGUNDOS (0 desliga; máximo 300). Ex.: 60';
    saveConfig({ esperarCotaSegundos: Math.floor(n) });
    return n > 0 ? `Cota por minuto (429): espera até ${Math.floor(n)}s e repete UMA vez.` : 'Espera automática do 429 desligada.';
  }
  if (sub === 'set-llamacpp-ctx') {
    const n = Number(a[0]);
    if (a[0] === undefined || !Number.isInteger(n) || n < 1024 || n > 131072) return 'Uso: config set-llamacpp-ctx TOKENS (1024 a 131072; precisa ser o mesmo do servidor). Ex.: 4096';
    saveConfig({ llamaCppCtx: n });
    return `Contexto do llama.cpp definido: ${n} tokens. Reinicie o servidor com LLAMA_CTX=${n} (gemini-code llamacpp stop && gemini-code llamacpp start).`;
  }
  if (sub === 'set-llamacpp-autostart') {
    if (!['on', 'off'].includes(a[0])) return 'Uso: config set-llamacpp-autostart on|off';
    saveConfig({ llamaCppAutoStart: a[0] === 'on' });
    return a[0] === 'on' ? 'Servidor local sobe sozinho quando o chat precisar dele.' : 'Servidor local só sobe com: gemini-code llamacpp start.';
  }
  return null;
}

/**
 * Setter assíncrono do modelo de texto. Só resolve apelidos Hydrogen se a consulta à lista da chave concluiu;
 * sem modelo ou sem rede, não grava um nome presumido e preserva a configuração existente.
 */
async function aplicarSetModel(args, saveConfig, { resolverModeloHydrogen } = {}) {
  const a = Array.isArray(args) ? args : [];
  const escrito = a.join(' ').trim();
  if (!MH.ehApelidoHydrogen(escrito)) return aplicar('set-model', a, saveConfig);
  if (typeof resolverModeloHydrogen !== 'function') {
    return 'Não consegui consultar os modelos da sua chave agora; nenhuma configuração foi alterada.';
  }
  let resolvido;
  try { resolvido = await resolverModeloHydrogen(); } catch { resolvido = null; }
  if (!resolvido || !resolvido.consultaOk) {
    return 'Não consegui consultar os modelos da sua chave agora; nenhuma configuração foi alterada.';
  }
  if (!resolvido.modelo) {
    return 'sua chave ainda não enxerga o Gemini 4 Hydrogen. Mantive o modelo atual.';
  }
  saveConfig({ model: resolvido.modelo });
  return `Modelo principal definido: Gemini 4 Hydrogen (${resolvido.modelo}).`;
}

module.exports = { aplicar, aplicarSetModel, urlValida, PROVEDORES };
