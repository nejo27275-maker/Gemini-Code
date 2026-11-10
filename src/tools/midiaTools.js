// src/tools/midiaTools.js (v0.46.0) — ferramentas "camera" e "video" do agente (src/camera.js, src/video.js)
// Sob demanda (src/tools/index.js): entram num aliado com o preset "midia" ou com ferramentasExtras.
// camera: pergunta SEMPRE antes de tirar a foto (privacidade), mesmo com confirmações desligadas; numa rotina, recusa.
// video: gerar com IA pergunta (cota, confirmarMidia); o resto é local (ffmpeg) e só pergunta se a saída ficar fora
// da pasta do projeto, como o write_file. v0.50.0: editar como um editor profissional (src/videoEdicao.js): cortar,
// formato de cada rede, cor, textos, legenda, música com a voz por cima, volume das redes, marca d'água; juntar
// clipes; capa; áudio; info.
'use strict';

const path = require('path');

let deps = {
  ask: (q) => require('../ui/prompt').ask(q),
  loadConfig: () => require('../config').loadConfig(),
  camera: () => require('../camera'),
  video: () => require('../video'),
  videoEdicao: () => require('../videoEdicao'),
};

const ACOES_VIDEO = ['editar', 'juntar', 'capa', 'audio', 'info', 'melhorar', 'slideshow', 'gerar', 'legendar', 'publicar'];

const declarations = [
  {
    name: 'camera',
    description:
      'Tira uma foto com a câmera do celular (Termux:API) ou a webcam do PC e responde a pergunta sobre ela (ex.: "o ' +
      'que tem na geladeira?", "leia o rótulo"). O usuário confirma toda vez. A foto só fica salva com guardar=true.',
    parameters: {
      type: 'object',
      properties: {
        pergunta: { type: 'string', description: 'O que olhar na foto' },
        camera: { type: 'integer', description: '0 = traseira (padrão), 1 = frontal' },
        guardar: { type: 'boolean', description: 'true para manter a foto na pasta atual' },
      },
    },
  },
  {
    name: 'video',
    description:
      'Edita vídeos como um editor profissional, no aparelho (ffmpeg, sem IA, sem custo). "editar": numa passada só — ' +
      'cortar, velocidade, estabilizar, melhorar, cor pronta, formato de cada rede (reels 9:16 com fundo desfocado, feed ' +
      '4:5, quadrado, youtube 16:9), legenda .srt queimada, textos na tela, fade, marca d\'água, música de fundo que abaixa ' +
      'quando alguém fala e o áudio no volume das redes. "juntar": vários clipes num só (transição suave opcional). ' +
      '"capa": a imagem para a capa do post. "audio": só o som em .mp3. "info": duração e tamanho. Também "melhorar", ' +
      '"slideshow" (fotos + música), "legendar" (transcreve com Whisper local) e "gerar" (com IA, Veo; só se a conta tiver acesso). Nunca sobrescreve: cria um ' +
      'arquivo novo. Tempos: segundos (75) ou mm:ss (1:15).',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES_VIDEO },
        arquivo: { type: 'string', description: 'editar/capa/audio/info/melhorar: o vídeo' },
        arquivos: { type: 'array', items: { type: 'string' }, description: 'juntar: os vídeos, na ordem' },
        cortar: { type: 'string', description: 'editar: trecho a manter, INICIO-FIM (ex.: "0:05-0:35")' },
        formato: { type: 'string', enum: ['reels', 'feed', 'quadrado', 'youtube', 'original'], description: 'editar/juntar: reels = Reels/TikTok/Shorts/Stories (9:16)' },
        enquadrar: { type: 'string', enum: ['fundo-desfocado', 'preencher', 'barras'], description: 'como caber no formato (padrão: fundo-desfocado; juntar: barras)' },
        cor: { type: 'string', enum: ['natural', 'vivo', 'quente', 'frio', 'cinema', 'pb', 'vintage', 'dramatico', 'nenhuma'] },
        brilho: { type: 'number', description: 'editar: -1 a 1 (0 = igual)' },
        contraste: { type: 'number', description: 'editar: 0 a 3 (1 = igual)' },
        saturacao: { type: 'number', description: 'editar: 0 a 3 (1 = igual; 0 = preto e branco)' },
        velocidade: { type: 'number', description: 'editar: 0.25 a 4 (2 = duas vezes mais rápido)' },
        estabilizar: { type: 'boolean', description: 'editar/melhorar: tira a tremedeira' },
        melhorar: { type: 'boolean', description: 'editar: menos ruído e mais nitidez' },
        fade: { type: 'number', description: 'editar: segundos de fade no começo e no fim' },
        normalizar: { type: 'boolean', description: 'editar/juntar: áudio no volume das redes, -14 LUFS (padrão: true)' },
        qualidade: { type: 'string', enum: ['alta', 'normal', 'leve'], description: 'leve: menor, para WhatsApp (até 720p)' },
        textos: {
          type: 'array',
          description: 'editar: textos na tela (tempos do vídeo FINAL)',
          items: {
            type: 'object',
            properties: {
              texto: { type: 'string' },
              inicio: { type: 'number', description: 'segundo em que aparece (padrão: o vídeo todo)' },
              fim: { type: 'number', description: 'segundo em que some' },
              posicao: { type: 'string', enum: ['topo', 'centro', 'baixo'] },
              tamanho: { type: 'string', enum: ['pequeno', 'medio', 'grande'] },
              fundo: { type: 'boolean', description: 'faixa escura atrás do texto' },
            },
            required: ['texto'],
          },
        },
        legenda: { type: 'string', description: 'editar: arquivo .srt/.vtt/.ass com os tempos do vídeo ORIGINAL; use "auto" para transcrever com Whisper local' },
        idioma: { type: 'string', description: 'legendar/legenda auto: idioma Whisper, padrão pt' },
        modelo_transcricao: { type: 'string', description: 'legendar/legenda auto: caminho para o modelo local Whisper .bin' },
        rede: { type: 'string', enum: ['tiktok', 'youtube'], description: 'publicar: plataforma de destino' },
        titulo: { type: 'string', description: 'publicar: título/legenda do vídeo' },
        descricao: { type: 'string', description: 'publicar no YouTube: descrição' },
        tags: { type: 'array', items: { type: 'string' }, description: 'publicar no YouTube: tags' },
        privacidade: { type: 'string', description: 'publicar: TikTok usa opção obtida da conta; YouTube aceita private, unlisted ou public. O padrão é privado.' },
        ia_gerado: { type: 'boolean', description: 'marque true se o vídeo foi gerado por IA, para declarar conteúdo sintético' },
        parceria_paga: { type: 'boolean', description: 'TikTok: true se for uma parceria paga com terceiros' },
        conteudo_de_marca: { type: 'boolean', description: 'TikTok: true se estiver promovendo a própria marca/negócio' },
        musica: { type: 'string', description: 'editar/slideshow: arquivo de áudio' },
        volume_musica: { type: 'number', description: 'editar: 0.02 a 1 (padrão 0.25)' },
        abaixar_musica: { type: 'boolean', description: 'editar: a música abaixa quando alguém fala (padrão: true)' },
        marca_dagua: { type: 'string', description: 'editar: logo (.png)' },
        posicao_marca: { type: 'string', enum: ['canto-inferior-direito', 'canto-inferior-esquerdo', 'canto-superior-direito', 'canto-superior-esquerdo', 'centro'] },
        transicao: { type: 'string', enum: ['nenhuma', 'suave'], description: 'juntar: suave = fade entre os clipes' },
        tempo: { type: 'string', description: 'capa: o instante (ex.: "0:12"); sem ele, escolhe a melhor imagem do começo' },
        fotos: { type: 'array', items: { type: 'string' }, description: 'slideshow: as fotos, na ordem' },
        segundos: { type: 'number', description: 'slideshow: segundos por foto (padrão 3)' },
        prompt: { type: 'string', description: 'gerar: o que mostrar no vídeo' },
        saida: { type: 'string', description: 'arquivo novo (opcional): .mp4; capa .jpg; audio .mp3 ou .m4a' },
      },
      required: ['acao'],
    },
  },
  {
    name: 'voice_clone',
    description:
      'Clona SOMENTE uma voz própria ou uma voz com autorização explícita, informada e documentada do titular. ' +
      'Requer gravação local de referência, transcrição exata, idioma e confirmação interativa do usuário em toda geração. ' +
      'Usa Qwen3-TTS Base local; pode baixar pesos de modelo na primeira execução, mas não envia a gravação para API remota. ' +
      'Não use para fingir ser outra pessoa, atribuir falas falsas, fraude, enganar terceiros ou contornar autenticação por voz. ' +
      'A saída WAV inclui metadados indicando áudio sintético. A rotina agendada não consegue aprovar o consentimento.',
    parameters: {
      type: 'object',
      properties: {
        texto: { type: 'string', description: 'Texto a ser falado na voz autorizada.' },
        referencia_audio: { type: 'string', description: 'Caminho local da gravação de referência (3 a 30 segundos).' },
        texto_referencia: { type: 'string', description: 'Transcrição exata do que é dito no áudio de referência.' },
        idioma: { type: 'string', enum: ['Portuguese', 'English', 'Spanish', 'French', 'German', 'Italian', 'Russian', 'Chinese', 'Japanese', 'Korean'], description: 'Idioma do texto gerado; padrão Portuguese.' },
        saida: { type: 'string', description: 'Caminho de saída WAV; não sobrescreve arquivos.' },
        modelo: { type: 'string', enum: ['Qwen/Qwen3-TTS-12Hz-0.6B-Base', 'Qwen/Qwen3-TTS-12Hz-1.7B-Base'], description: '0.6B padrão (menos memória) ou 1.7B (mais pesado).' },
        base_autorizacao: { type: 'string', enum: ['minha_voz', 'permissao_documentada'], description: 'Declare se a gravação é sua voz ou se existe autorização documentada do titular.' },
      },
      required: ['texto', 'referencia_audio', 'texto_referencia', 'base_autorizacao'],
    },
  },
  {
    name: 'audio',
    description: 'Gera WAV sintético local via espeak-ng/espeak. Para voz própria/autorizada, use a ferramenta voice_clone com consentimento confirmado. Requer sintetizador instalado.',
    parameters: {
      type: 'object',
      properties: {
        texto: { type: 'string', description: 'Texto a ser falado' },
        saida: { type: 'string', description: 'Arquivo WAV novo; padrão audio-gerado.wav' },
        voz: { type: 'string', description: 'Voz instalada no espeak, padrão pt-br' },
        velocidade: { type: 'integer', description: '80 a 300 palavras por minuto, padrão 160' },
      },
      required: ['texto'],
    },
  },
];

const sim = (r) => ['s', 'y', 'sim'].includes(String(r || '').trim().toLowerCase());

async function executeCamera(a) {
  const { paraExibir } = require('../ui/textoSeguro');
  const qual = Number(a.camera) === 1 ? 'frontal' : 'traseira';
  const pergunta = typeof a.pergunta === 'string' && a.pergunta.trim() ? a.pergunta.trim().slice(0, 1000) : 'O que aparece nesta foto?';
  const resp = await deps.ask(`\n[gemini-code] O agente quer tirar uma foto com a câmera ${qual}${a.guardar ? ' e guardar' : ''}` +
    ` para responder: "${paraExibir(pergunta)}". Permitir? (s/n) `);
  if (!sim(resp)) return 'O usuário não autorizou usar a câmera.';
  const r = await deps.camera().analisar(pergunta, { camera: Number(a.camera) === 1 ? 1 : 0, manterFoto: a.guardar === true });
  if (r.arquivo) require('../midiaGerada').registrar(r.arquivo);
  return `${r.arquivo ? `[foto guardada em ${path.relative(process.cwd(), r.arquivo) || r.arquivo}]\n` : ''}${r.resposta}`;
}

async function executeVideo(a) {
  const { paraExibir } = require('../ui/textoSeguro');
  const { confirmarForaDaArea, foraDoProjetoParaConvidado } = require('./protectedPaths');
  const v = deps.video();
  const acao = String(a.acao || '');
  if (!ACOES_VIDEO.includes(acao)) return `Erro: video precisa de "acao": ${ACOES_VIDEO.join(', ')}.`;
  if (a.saida !== undefined && a.saida !== null && (typeof a.saida !== 'string' || !a.saida.trim())) return 'Erro: "saida" precisa ser o caminho de um arquivo novo.';
  // v0.46.1: as entradas passam pela mesma trava de convidado (cowork) da ferramenta "imagem"
  const entradas = [a.arquivo, ...(Array.isArray(a.fotos) ? a.fotos : []), ...(Array.isArray(a.arquivos) ? a.arquivos : []), a.musica, a.legenda === 'auto' ? null : a.legenda, a.marca_dagua]
    .filter((e) => typeof e === 'string' && e);
  for (const e of entradas) {
    const fora = foraDoProjetoParaConvidado(e);
    if (fora) return fora;
  }
  if (acao === 'publicar') {
    const rede = String(a.rede || '').toLowerCase();
    if (!['tiktok', 'youtube'].includes(rede)) return 'Erro: escolha rede "tiktok" ou "youtube".';
    if (typeof a.arquivo !== 'string' || !a.arquivo.trim()) return 'Erro: informe "arquivo" com o vídeo .mp4.';
    if (typeof a.titulo !== 'string' || !a.titulo.trim()) return 'Erro: informe o título/legenda em "titulo".';
    const token = rede === 'tiktok' ? process.env.GEMINI_CODE_TIKTOK_ACCESS_TOKEN : process.env.GEMINI_CODE_YOUTUBE_ACCESS_TOKEN;
    if (!token) return 'Erro: falta o token OAuth em ' + (rede === 'tiktok' ? 'GEMINI_CODE_TIKTOK_ACCESS_TOKEN (escopo video.publish).' : 'GEMINI_CODE_YOUTUBE_ACCESS_TOKEN (escopo youtube.upload).');
    const privacidade = a.privacidade || (rede === 'tiktok' ? 'SELF_ONLY' : 'private');
    const confirmacao = await deps.ask('\n[gemini-code] Enviar ' + paraExibir(a.arquivo) + ' para ' + rede.toUpperCase() + '? Privacidade: ' + paraExibir(privacidade) + '. Título: "' + paraExibir(a.titulo.slice(0, 160)) + '". O upload será feito na conta autorizada pelo token. Confirmar? (s/n) ');
    if (!sim(confirmacao)) return 'Publicação cancelada; nenhum vídeo foi enviado.';
    const r = await require('../videoPublicacao').publicar({
      rede, arquivo: a.arquivo, titulo: a.titulo, descricao: a.descricao,
      tags: a.tags, privacidade, iaGerado: a.ia_gerado === true,
      parceria_paga: a.parceria_paga === true, conteudo_de_marca: a.conteudo_de_marca === true,
    });
    if (rede === 'youtube') return 'Vídeo enviado ao YouTube (' + r.privacidade + '): ' + r.url + ' — estado: ' + r.status;
    return 'Vídeo enviado ao TikTok. ID: ' + r.publishId + ' — estado: ' + r.status + ' — privacidade: ' + r.privacidade + '. ' + r.observacao;
  }
  const rel = (f) => path.relative(process.cwd(), f) || f;
  const gerou = (f) => require('../midiaGerada').registrar(f); // v0.51.0: o modo site mostra o resultado na página
  if (acao === 'info') {
    const i = await deps.videoEdicao().info(a.arquivo);
    if (!i.largura) return `Erro: não achei imagem em ${a.arquivo} (é só áudio?).`;
    const dur = i.duracao ? `${Math.floor(i.duracao / 60)}:${String(Math.round(i.duracao % 60)).padStart(2, '0')}` : 'duração desconhecida';
    return `${rel(i.arquivo)}: ${dur}, ${i.largura}x${i.altura}${i.fps ? `, ${i.fps} fps` : ''}, ${i.temAudio ? 'com áudio' : 'sem áudio'}${i.rotacao ? `, gravado girado ${i.rotacao}°` : ''}${i.hdr ? `, HDR (${i.hdr.toUpperCase()}; "editar" converte para cores normais)` : ''}.`;
  }
  const base = acao === 'legendar'
    ? (a.saida || path.join(process.cwd(), path.basename(String(a.arquivo || 'video'), path.extname(String(a.arquivo || ''))) + '.srt'))
    : acao === 'juntar' ? path.join(process.cwd(), 'juntado.mp4')
      : (typeof a.arquivo === 'string' && a.arquivo ? a.arquivo : path.join(process.cwd(), 'video.mp4'));
  const recusa = await confirmarForaDaArea([path.resolve(a.saida || base)]);
  if (recusa) return recusa;
  if (acao === 'legendar' || (acao === 'editar' && a.legenda === 'auto')) {
    const t = require('../transcricao');
    const r = await t.transcrever(a.arquivo, { saida: acao === 'legendar' ? a.saida : undefined, modelo: a.modelo_transcricao, idioma: a.idioma || 'pt' });
    if (acao === 'legendar') {
      gerou(r.arquivo);
      return 'Legenda SRT criada: ' + rel(r.arquivo) + ' (' + r.bytes + ' bytes). Revise o texto antes de publicar.';
    }
    a.legenda = r.arquivo;
  }
  const ve = deps.videoEdicao();
  if (acao === 'editar') {
    const r = await ve.editar(a.arquivo, a, { saida: a.saida });
    gerou(r.arquivo);
    return `Vídeo editado: ${rel(r.arquivo)} (${ve.descreverResultado(r)})`;
  }
  if (acao === 'juntar') {
    const r = await ve.juntar(a.arquivos, { transicao: a.transicao || 'nenhuma', formato: a.formato, enquadrar: a.enquadrar || 'barras', normalizar: a.normalizar !== false, qualidade: a.qualidade || 'normal', saida: a.saida });
    gerou(r.arquivo);
    return `Vídeos juntados: ${rel(r.arquivo)} (${r.clipes} clipes, ${ve.descreverResultado(r)}${r.transicao === 'suave' ? ', com transição suave' : ''})`;
  }
  if (acao === 'capa') {
    const r = await ve.capa(a.arquivo, { tempo: a.tempo, saida: a.saida });
    gerou(r.arquivo);
    return `Capa salva: ${rel(r.arquivo)} (imagem de ${String(r.tempo).replace('.', ',')} s)`;
  }
  if (acao === 'audio') {
    const r = await ve.extrairAudio(a.arquivo, { saida: a.saida });
    gerou(r.arquivo);
    return `Áudio salvo: ${rel(r.arquivo)}`;
  }
  if (acao === 'gerar') {
    if (typeof a.prompt !== 'string' || !a.prompt.trim()) return 'Erro: "gerar" precisa de "prompt".';
    let cfg = {};
    try { cfg = deps.loadConfig() || {}; } catch { /* pergunta */ }
    if (cfg.confirmarMidia !== false && !sim(await deps.ask(`\n[gemini-code] Gerar um vídeo com IA (Veo; usa a cota da sua chave e pode demorar minutos): "${paraExibir(a.prompt.slice(0, 300))}"? (s/n) `))) {
      return 'Cancelado pelo usuário.';
    }
    const r = await v.gerar(a.prompt);
    gerou(r.arquivo);
    return `Vídeo criado com IA: ${r.arquivo}`;
  }
  if (acao === 'melhorar') {
    const r = await v.melhorar(a.arquivo, { saida: a.saida, estabilizar: a.estabilizar === true });
    gerou(r.arquivo);
    return `Vídeo melhorado: ${path.relative(process.cwd(), r.arquivo) || r.arquivo}${r.passos && r.passos.length ? ` (${r.passos.join('; ')})` : ''}`;
  }
  const r = await v.slideshow(a.fotos, { segundos: a.segundos, musica: a.musica, saida: a.saida });
  gerou(r.arquivo);
  const cores = r.coresConvertidas ? `; cores de ${r.coresConvertidas === 1 ? '1 foto convertidas' : `${r.coresConvertidas} fotos convertidas`} para sRGB (Display P3 do iPhone)` : '';
  return `Slideshow criado: ${path.relative(process.cwd(), r.arquivo) || r.arquivo} (${r.fotos} fotos, ${String(r.segundos).replace('.', ',')} s cada${cores})`;
}


async function executeVoiceClone(a) {
  const { paraExibir } = require('../ui/textoSeguro');
  const { foraDoProjetoParaConvidado, isSecret } = require('./protectedPaths');
  if (typeof a.texto !== 'string' || !a.texto.trim()) return 'Erro: informe texto para gerar.';
  if (typeof a.referencia_audio !== 'string' || !a.referencia_audio.trim()) return 'Erro: informe referencia_audio local.';
  if (typeof a.texto_referencia !== 'string' || !a.texto_referencia.trim()) return 'Erro: informe texto_referencia com a transcrição exata do áudio.';
  if (!['minha_voz', 'permissao_documentada'].includes(a.base_autorizacao)) {
    return 'Erro: base_autorizacao precisa ser minha_voz ou permissao_documentada.';
  }
  const referencia = path.resolve(a.referencia_audio);
  const bloqueio = foraDoProjetoParaConvidado(referencia);
  if (bloqueio) return bloqueio;
  if (isSecret(referencia)) return 'Erro: a gravação de referência está em uma pasta privada e não pode ser usada.';
  const motivo = a.base_autorizacao === 'minha_voz'
    ? 'Você confirma que a gravação contém a SUA própria voz?'
    : 'Você confirma que possui autorização explícita, informada e documentada da pessoa titular da voz para esta clonagem e este uso específico?';
  const confirmacao = await deps.ask(
    '\n[gemini-code] ' + motivo + ' Confirme também que não vai se passar pela pessoa, criar falas falsas atribuídas a ela, enganar terceiros ou contornar autenticação por voz. ' +
    'O áudio de referência será processado localmente; o Qwen3-TTS pode baixar os pesos do modelo na primeira execução. (s/n) '
  );
  if (!sim(confirmacao)) return 'Clonagem cancelada. Nenhum áudio foi gerado.';
  const engine = deps.voiceClone || require('../voiceClone');
  const destino = engine.destinoNovo(a.saida);
  const bloqueioDestino = foraDoProjetoParaConvidado(destino);
  if (bloqueioDestino) return bloqueioDestino;
  const recusaDestino = await require('./protectedPaths').confirmarForaDaArea([destino], { perguntar: deps.ask });
  if (recusaDestino) return recusaDestino;
  const r = await engine.gerar({
    texto: a.texto, referencia, textoReferencia: a.texto_referencia,
    idioma: a.idioma || 'Portuguese', saida: destino, modelo: a.modelo,
    baseAutorizacao: a.base_autorizacao, consentimentoConfirmado: true,
  });
  require('../midiaGerada').registrar(r.arquivo);
  return 'Áudio de voz autorizada gerado localmente: ' +
    path.relative(process.cwd(), r.arquivo) + ' (' + r.bytes + ' bytes). ' +
    'Metadados de áudio sintético: ' + path.relative(process.cwd(), r.metadados) +
    '. Não apresente o resultado como gravação autêntica da pessoa.';
}

async function execute(name, args = {}) {
  const a = args && typeof args === 'object' ? args : {};
  try {
    if (name === 'camera') return await executeCamera(a);
    if (name === 'video') return await executeVideo(a);
    if (name === 'voice_clone') return await executeVoiceClone(a);
    if (name === 'audio') {
      const r = await require('../audio').gerarFala({ texto: a.texto, saida: a.saida, voz: a.voz || 'pt-br', velocidade: a.velocidade });
      require('../midiaGerada').registrar(r.arquivo);
      return 'Áudio WAV criado: ' + path.relative(process.cwd(), r.arquivo) + ' (' + r.bytes + ' bytes, ' + r.mecanismo + ').';
    }
  } catch (e) {
    return `Erro: ${e.message}`;
  }
  throw new Error(`Ferramenta de mídia desconhecida: ${name}`);
}

function _testar(novas = {}) { deps = { ...deps, ...novas }; }

module.exports = { declarations, execute, _testar };
