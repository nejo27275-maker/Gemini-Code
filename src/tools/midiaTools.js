// src/tools/midiaTools.js (v0.46.0) — ferramentas "camera" e "video" do agente (src/camera.js, src/video.js)
// Sob demanda (src/tools/index.js): entram num aliado com o preset "midia" ou com ferramentasExtras.
// camera: pergunta SEMPRE antes de tirar a foto (privacidade), mesmo com confirmações desligadas; numa rotina, recusa.
// video: gerar com IA pergunta (cota, confirmarMidia); o resto é local (ffmpeg) e só pergunta se a saída ficar fora
// da pasta do projeto, como o write_file. v0.50.0: editar como um editor profissional (src/videoEdicao.js): cortar,
// formato de cada rede, cor, textos, legenda, música com a voz por cima, volume das redes, marca d'água; juntar
// clipes; capa; áudio; info.
'use strict';

const path = require('path');
const { paraMostrar } = require('../caminhos');

let deps = {
  ask: (q) => require('../ui/prompt').ask(q),
  loadConfig: () => require('../config').loadConfig(),
  camera: () => require('../camera'),
  video: () => require('../video'),
  videoEdicao: () => require('../videoEdicao'),
  holograma: () => require('../holograma'),
  papel: () => { try { return require('../security').getSessionRole(); } catch { return null; } },
};

const ACOES_VIDEO = ['editar', 'juntar', 'capa', 'audio', 'info', 'melhorar', 'slideshow', 'gerar', 'recuperar', 'holograma', 'legendar', 'publicar'];

const declarations = [
  {
    name: 'camera',
    description:
      'Tira uma foto com a câmera do celular (a do app Gemini Code, se instalado; senão, pelo Termux:API) ou com a webcam do computador. modo="perguntar" responde uma pergunta sobre a imagem; modo="detectar" usa visão multimodal Gemini para detectar e contar categorias genéricas de pessoas, veículos, animais e objetos, com confiança e caixas delimitadoras normalizadas. A detecção é estimativa, não identifica indivíduos, não lê placas e não faz rastreamento. O usuário confirma toda captura. A foto só fica salva com guardar=true.',
    parameters: {
      type: 'object',
      properties: {
        modo: { type: 'string', enum: ['perguntar', 'detectar'], description: 'perguntar responde em texto; detectar retorna categorias, contagens, confiança e caixas delimitadoras' },
        pergunta: { type: 'string', description: 'Pergunta sobre a foto quando modo=perguntar' },
        camera: { type: 'integer', description: 'no celular, 0 = traseira (padrão) e 1 = frontal; no computador, 0 = a primeira webcam (padrão) e 1 = a segunda' },
        guardar: { type: 'boolean', description: 'true para manter a foto na pasta atual' },
      },
    },
  },
  {
    name: 'camera_ip',
    description: 'Gerencia as câmeras IP da rede local (RTSP/ONVIF), o mesmo cadastro do painel "gemini-code cameras": descobrir dispositivos ONVIF, consultar perfis (caminhos de vídeo), cadastrar e configurar câmera (IP, porta, caminho, análise e alertas), testar a conexão, ligar/parar a captura com análise pela IA multimodal (por intervalo ou só quando há movimento), listar o estado (ligada, reconectando, desconectada, último erro, última análise), pedir uma análise agora, consultar e apagar eventos, remover. Credenciais SÓ pelos NOMES de segredos do cofre (usuario_cofre e senha_cofre, de câmera: CAMERA_... ou restritos ao IP dela); os valores nunca chegam ao modelo, nem à URL, nem aos argumentos do FFmpeg (um relé local autentica com Digest). Ligar, remover e apagar histórico pedem confirmação explícita da pessoa e não rodam em rotina.',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ['descobrir','perfis','cadastrar','configurar','testar','iniciar','parar','listar','analisar','eventos','remover','apagar_historico'] },
        id: { type: 'string', description: 'ID local da câmera, por exemplo portao' },
        nome: { type: 'string', description: 'Nome para mostrar, por exemplo Portão' },
        url: { type: 'string', description: 'URL RTSP da câmera na rede local, SEM usuário/senha (ou use host, porta e caminho)' },
        host: { type: 'string', description: 'IP privado da câmera, por exemplo 192.168.1.50' },
        porta: { type: 'integer', description: 'Porta RTSP (padrão 554)' },
        caminho: { type: 'string', description: 'Caminho RTSP do vídeo, por exemplo /stream1' },
        endpoint: { type: 'string', description: 'Endpoint XAddr retornado pela descoberta ONVIF' },
        usuario_cofre: { type: 'string', description: 'Nome do segredo do cofre com o usuário da câmera' },
        senha_cofre: { type: 'string', description: 'Nome do segredo do cofre com a senha da câmera' },
        modo: { type: 'string', enum: ['intervalo','movimento','so-movimento','desligada'], description: 'Quando a IA analisa: a cada intervalo, quando há movimento, nunca (só movimento local) ou nada (só imagem)' },
        intervalo_seg: { type: 'integer', description: 'Intervalo mínimo entre análises da IA, 0 a 3600 s' },
        modelo: { type: 'string', enum: ['auto','local','nuvem'], description: 'Modelo multimodal: automático, local (llama.cpp com projetor) ou nuvem' },
        alertas: { type: 'array', items: { type: 'string', enum: ['movimento','pessoa','veiculo','animal','objeto','cruzamento','zona','falha'] }, description: 'Categorias que geram notificação' },
        limite: { type: 'integer', description: 'Quantos eventos mais recentes listar (padrão 50)' },
        retencao_dias: { type: 'integer', description: 'Retenção do histórico entre 1 e 90 dias (padrão 7)' },
        max_streams: { type: 'integer', description: 'Máximo de fluxos simultâneos, entre 1 e 8 (padrão 2)' },
        zonas: { type: 'array', description: 'Zonas opcionais para contagem por polígono; cada item tem id e poligono com pontos x/y normalizados de 0 a 1000', items: { type: 'object', properties: { id: { type: 'string' }, poligono: { type: 'array', items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x','y'] } } }, required: ['id','poligono'] } },
        linhas: { type: 'array', description: 'Linhas para contar cruzamentos; cada item tem id e extremos a/b com x/y normalizados de 0 a 1000', items: { type: 'object', properties: { id: { type: 'string' }, a: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x','y'] }, b: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x','y'] } }, required: ['id','a','b'] } },
      },
      required: ['acao'],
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
      '"slideshow" (fotos + música), "holograma" (o vídeo em quatro vistas para a pirâmide de holograma com o celular ' +
      'deitado; fica melhor com fundo preto), "legendar" (transcreve com o Whisper local e cria o .srt), "publicar" (envia ' +
      'ao YouTube ou ao TikTok com o token da pessoa; sempre pergunta antes) e "gerar" (com IA: Gemini Omni 1.2 Flash, ' +
      'vídeo COM SOM de 3 a 15 s, só no plano pago do Gemini; pergunta antes mostrando o preço). "recuperar": baixa de ' +
      'novo um vídeo com IA que já foi feito (e cobrado) mas não chegou ao arquivo, pelo número do pedido (v1_...) que o ' +
      'erro do "gerar" mostrou; não gera nada nem cobra. Nunca sobrescreve: cria ' +
      'um arquivo novo. Tempos: segundos (75) ou mm:ss (1:15). ' +
      'Prompt do "gerar" (o Omni domina o INGLÊS: traduza a ideia da pessoa, mas deixe em português, entre aspas, o texto ' +
      'que deve aparecer na tela ou ser falado): escreva como um roteiro — o que acontece, o lugar, a câmera (ex.: slow ' +
      'dolly-in, handheld, drone shot), a luz e o clima, e o SOM (música, ruídos; "No dialogue." se não quiser fala). ' +
      'Uma tomada só: "single continuous shot, no scene cuts". O que não quer, no próprio texto: "Do not ...". Tempos ' +
      'por trechos: "[0-5s] ... [5-10s] ...". Ponha "segundos" quando a pessoa disser a duração (ele vale mais que a ' +
      'duração escrita no prompt).',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES_VIDEO },
        arquivo: { type: 'string', description: 'editar/capa/audio/info/melhorar/holograma: o vídeo' },
        arquivos: { type: 'array', items: { type: 'string' }, description: 'juntar: os vídeos, na ordem' },
        cortar: { type: 'string', description: 'editar: trecho a manter, INICIO-FIM (ex.: "0:05-0:35")' },
        formato: { type: 'string', enum: ['reels', 'feed', 'quadrado', 'youtube', 'original'], description: 'editar/juntar: reels = Reels/TikTok/Shorts/Stories (9:16); gerar: só reels (em pé) ou youtube (deitado, o padrão)' },
        resolucao: { type: 'string', enum: ['360p', '720p', '1080p', '4k'], description: 'gerar: 720p é o padrão; 1080p e 4k saem ampliados pelo Google e custam mais (por segundo: 360p US$ 0,023, 720p 0,07, 1080p 0,104, 4k 0,209)' },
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
        segundos: { type: 'number', description: 'slideshow: segundos por foto (padrão 3); gerar: duração do vídeo, de 3 a 15 (padrão 10)' },
        prompt: { type: 'string', description: 'gerar: o que mostrar no vídeo' },
        id: { type: 'string', description: 'recuperar: o número do pedido (começa com v1_) que o erro do "gerar" mostrou' },
        borda: { type: 'string', enum: ['suave', 'reta'], description: 'holograma: suave (padrão) faz a borda do vídeo sumir no preto' },
        saida: { type: 'string', description: 'arquivo novo (opcional): .mp4; capa .jpg; audio .mp3 ou .m4a' },
      },
      required: ['acao'],
    },
  },
  {
    name: 'audio',
    description: 'Fala um texto com uma voz sintética local (espeak-ng/espeak) e grava um WAV novo. Não imita a voz de ninguém. Precisa do sintetizador instalado.',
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
  const outra = Number(a.camera) === 1;
  const qual = require('../camera').ehTermuxAndroid() ? `a câmera ${outra ? 'frontal' : 'traseira'}` : outra ? 'a segunda webcam do computador' : 'a webcam do computador';
  const modo = a.modo === 'detectar' ? 'detectar' : 'perguntar';
  const pergunta = typeof a.pergunta === 'string' && a.pergunta.trim() ? a.pergunta.trim().slice(0, 1000) : 'O que aparece nesta foto?';
  const objetivo = modo === 'detectar' ? 'detectar e contar objetos visíveis, sem identificar pessoas' : `responder: "${paraExibir(pergunta)}"`;
  const resp = await deps.ask(`\n[gemini-code] O agente quer tirar uma foto com ${qual}${a.guardar ? ' e guardar' : ''} para ${objetivo}. Permitir? (s/n) `);
  if (!sim(resp)) return 'O usuário não autorizou usar a câmera.';
  const r = modo === 'detectar'
    ? await deps.camera().detectar({ camera: outra ? 1 : 0, manterFoto: a.guardar === true })
    : await deps.camera().analisar(pergunta, { camera: outra ? 1 : 0, manterFoto: a.guardar === true });
  if (r.arquivo) require('../midiaGerada').registrar(r.arquivo);
  const saida = modo === 'detectar' ? JSON.stringify({ resumo: r.resumo, contagens: r.contagens, deteccoes: r.deteccoes, aviso: r.aviso }) : r.resposta;
  return `${r.arquivo ? `[foto guardada em ${paraMostrar(r.arquivo)}]\n` : ''}${saida}`;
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
    // v0.84.0: como a ferramenta redes, publicar nunca roda numa rotina (ninguém para aprovar) nem para o convidado
    if (require('../ui/prompt').perguntasSuspensas()) return 'Erro: publicar só com a pessoa aprovando na hora; numa rotina agendada, não publica.';
    let convidado = false;
    try { convidado = require('../security').getSessionRole() === 'guest'; } catch { /* sem sessão: dono */ }
    if (convidado) return 'Erro: a sessão de convidado não publica vídeos.';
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
  const rel = (f) => paraMostrar(f);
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
  if (acao === 'holograma') {
    // v0.56.0: o vídeo em quatro vistas para a pirâmide (src/holograma.js); a foto fica na ferramenta "imagem"
    if (typeof a.arquivo !== 'string' || !v.VIDEOS.has(path.extname(a.arquivo).toLowerCase())) {
      return `Erro: "holograma" precisa de "arquivo" com um vídeo (${[...v.VIDEOS].join(', ')}). Para uma foto, use a ferramenta "imagem" com acao "holograma".`;
    }
    const r = await deps.holograma().criar(a.arquivo, { borda: a.borda }, { saida: a.saida });
    gerou(r.arquivo);
    return `Holograma criado: ${rel(r.arquivo)} (${r.passos.join('; ')}). Para ver: abrir em tela cheia, deitar o aparelho com a tela para cima e ` +
      'apoiar a ponta menor da pirâmide transparente no centro da tela; olhar de lado, no escuro. As medidas da pirâmide: ferramenta "imagem", acao "molde_holograma".';
  }
  // v0.95.0: o vídeo com IA usa a chave (e a cota) do dono: o convidado do cowork não gera nem recupera, como no terminal
  if ((acao === 'gerar' || acao === 'recuperar') && deps.papel() === 'guest') {
    return 'Erro: a sessão de convidado não usa a chave nem a cota de IA do dono.';
  }
  if (acao === 'recuperar') {
    const mm = require('./mediaTools');
    const id = typeof a.id === 'string' ? a.id.trim() : '';
    if (!mm.ID_DA_INTERACAO.test(id)) return 'Erro: "recuperar" precisa de "id": o número do pedido (começa com v1_) que o erro do "gerar" mostrou.';
    const ctrl = new AbortController();
    const tarefa = require('../emAndamento').acompanharTarefa(() => ctrl.abort());
    let r;
    try {
      r = await v.recuperar(id, { signal: ctrl.signal });
    } finally {
      tarefa.fim();
    }
    gerou(r.arquivo);
    return `Vídeo recuperado (sem gerar de novo nem cobrar): ${rel(r.arquivo)}`;
  }
  if (acao === 'gerar') {
    if (typeof a.prompt !== 'string' || !a.prompt.trim()) return 'Erro: "gerar" precisa de "prompt".';
    // v0.94.0: resolução, duração e formato conferidos ANTES de perguntar; a pergunta diz o modelo e o preço
    const MM = require('../modelosDeMidia');
    let plano;
    let proporcao;
    try {
      plano = MM.planoDoVideo({ resolucao: a.resolucao, segundos: a.segundos });
      proporcao = MM.formatoDoVideo(a.formato);
    } catch (e) {
      return `Erro: ${e.message}`;
    }
    let cfg = {};
    try { cfg = deps.loadConfig() || {}; } catch { /* pergunta */ }
    const demora = plano.resolucao === '4k' || plano.segundos > 10 ? ' Pode levar vários minutos.' : ' Pode levar alguns minutos.';
    if (cfg.confirmarMidia !== false && !sim(await deps.ask(`\n[gemini-code] Gerar um vídeo com IA: "${paraExibir(a.prompt.slice(0, 300))}"\n` +
      `  ${paraExibir(MM.resumoDoVideo(plano, proporcao))}.${demora}\n  Usa a cota da sua chave. Confirma? (s/n) `))) {
      return 'Cancelado pelo usuário.';
    }
    // "Parar" no site e Ctrl+C no terminal cortam a espera (o Google pode terminar e cobrar mesmo assim: a mensagem diz)
    const ctrl = new AbortController();
    const tarefa = require('../emAndamento').acompanharTarefa(() => ctrl.abort());
    let r;
    try {
      r = await v.gerar(a.prompt, { resolucao: plano.resolucao, segundos: plano.segundos, proporcao, signal: ctrl.signal });
    } finally {
      tarefa.fim();
    }
    gerou(r.arquivo);
    return `Vídeo criado com IA (${MM.VIDEO.nome}, ${plano.resolucao === '4k' ? '4K' : plano.resolucao}, ${plano.segundos} s): ${rel(r.arquivo)}`;
  }
  if (acao === 'melhorar') {
    const r = await v.melhorar(a.arquivo, { saida: a.saida, estabilizar: a.estabilizar === true });
    gerou(r.arquivo);
    return `Vídeo melhorado: ${paraMostrar(r.arquivo)}${r.passos && r.passos.length ? ` (${r.passos.join('; ')})` : ''}`;
  }
  const r = await v.slideshow(a.fotos, { segundos: a.segundos, musica: a.musica, saida: a.saida });
  gerou(r.arquivo);
  const cores = r.coresConvertidas ? `; cores de ${r.coresConvertidas === 1 ? '1 foto convertidas' : `${r.coresConvertidas} fotos convertidas`} para sRGB (Display P3 do iPhone)` : '';
  return `Slideshow criado: ${paraMostrar(r.arquivo)} (${r.fotos} fotos, ${String(r.segundos).replace('.', ',')} s cada${cores})`;
}


async function executeCameraIp(a) {
  const { paraExibir } = require('../ui/textoSeguro');
  const sistema = require('../cameras/agent').obterSistema({
    ...(Number.isInteger(a.max_streams) ? { maxStreams: Math.max(1, Math.min(8, a.max_streams)) } : {}),
    ...(Number.isInteger(a.retencao_dias) ? { retencaoDias: Math.max(1, Math.min(90, a.retencao_dias)) } : {}),
  });
  const acao = typeof a.acao === 'string' ? a.acao : '';
  const id = typeof a.id === 'string' ? a.id : '';
  const interativo = () => !require('../ui/prompt').perguntasSuspensas();
  const dados = () => {
    const d = {};
    for (const [de, para] of [['nome', 'nome'], ['url', 'url'], ['host', 'host'], ['porta', 'porta'], ['caminho', 'caminho'], ['usuario_cofre', 'usuarioSecret'], ['senha_cofre', 'senhaSecret'], ['endpoint', 'onvifEndpoint']]) if (a[de] !== undefined) d[para] = a[de];
    if (Array.isArray(a.zonas)) d.zonas = a.zonas;
    if (Array.isArray(a.linhas)) d.linhas = a.linhas;
    const analise = {};
    if (typeof a.modo === 'string') analise.modo = a.modo;
    if (Number.isInteger(a.intervalo_seg)) analise.intervaloSeg = a.intervalo_seg;
    if (typeof a.modelo === 'string') analise.modelo = a.modelo;
    if (Object.keys(analise).length) d.analise = analise;
    if (Array.isArray(a.alertas)) d.alertas = { categorias: a.alertas.filter((c) => typeof c === 'string') };
    return d;
  };
  const semQuadro = (st) => JSON.stringify(st);
  if (acao === 'descobrir') {
    const encontrados = await sistema.descobrirONVIF();
    return encontrados.length ? 'Câmeras ONVIF encontradas na rede local:\n' + JSON.stringify(encontrados) : 'Nenhuma câmera ONVIF respondeu na rede local. Você ainda pode cadastrar pelo IP e caminho RTSP.';
  }
  if (acao === 'perfis') {
    if (typeof a.endpoint !== 'string') return 'Informe o endpoint obtido em descobrir.';
    if ((a.usuario_cofre && !a.senha_cofre) || (!a.usuario_cofre && a.senha_cofre)) return 'Informe os nomes dos dois segredos ONVIF guardados no cofre.';
    const opcoes = id ? { cameraId: id } : a.usuario_cofre ? { usuarioSecret: a.usuario_cofre, senhaSecret: a.senha_cofre } : {};
    return JSON.stringify(await sistema.consultarPerfisONVIF(a.endpoint, opcoes));
  }
  if (acao === 'cadastrar') {
    if (!id) return 'Informe o id da câmera.';
    const d = { id, ...dados() };
    if (d.usuarioSecret) {
      if (!interativo()) return 'Erro: cadastrar câmera com segredos do cofre exige confirmação interativa.';
      if (!sim(await deps.ask(`\n[gemini-code] Cadastrar a câmera "${paraExibir(id)}" usando os segredos ${paraExibir(String(d.usuarioSecret))} e ${paraExibir(String(d.senhaSecret))} do cofre para entrar nela? (s/n) `))) return 'Cadastro não feito.';
    }
    const r = sistema.cadastrar(d, { padraoAnalise: 'painel' });
    return 'Câmera cadastrada (parada; ligar pede confirmação): ' + semQuadro(r);
  }
  if (acao === 'configurar') {
    if (!id) return 'Informe o id da câmera.';
    const d = dados();
    if (d.usuarioSecret || d.host || d.url) {
      if (!interativo()) return 'Erro: trocar endereço ou segredos de uma câmera exige confirmação interativa.';
      if (!sim(await deps.ask(`\n[gemini-code] Trocar o endereço ou os segredos da câmera "${paraExibir(id)}"? (s/n) `))) return 'Configuração não alterada.';
    }
    return 'Configuração aplicada: ' + semQuadro(await sistema.atualizar(id, d));
  }
  if (acao === 'testar') {
    if (!id) return 'Informe o id da câmera.';
    const r = await sistema.testar(id);
    return r.ok ? `Conexão OK: imagem recebida em ${r.ms} ms (autenticação: ${r.autenticacao || 'nenhuma'}). A imagem não foi enviada ao modelo.` : `Falhou: ${r.erro}`;
  }
  if (acao === 'iniciar') {
    if (!id) return 'Informe o id da câmera.';
    if (!interativo()) return 'Erro: iniciar uma câmera IP exige confirmação interativa e não pode rodar numa rotina.';
    const st = sistema.status(id);
    if (!st) return 'Câmera não cadastrada.';
    const vaiIa = ['movimento', 'intervalo'].includes(st.analise.modo);
    const ok = await deps.ask(`\n[gemini-code] Ligar a câmera IP "${paraExibir(st.nome)}" (${st.host})? ${vaiIa ? 'Imagens vão ao modelo de IA para análise (usa rede, energia e cota da API).' : 'Nenhuma imagem vai para a IA.'} Confirmar? (s/n) `);
    if (!sim(ok)) return 'Captura não iniciada.';
    return 'Captura iniciada: ' + semQuadro(await sistema.iniciar(id, { consentimento: true }));
  }
  if (acao === 'parar') {
    if (!id) return 'Informe o id da câmera.';
    await sistema.parar(id);
    return 'Captura parada para ' + paraExibir(id) + '.';
  }
  if (acao === 'listar') return JSON.stringify(sistema.listar());
  if (acao === 'analisar') {
    if (!id) return 'Informe o id da câmera.';
    return 'Análise: ' + JSON.stringify(await sistema.analisarAgora(id));
  }
  if (acao === 'eventos') return JSON.stringify(sistema.eventos({ ...(id ? { cameraId: id } : {}), limite: Number.isInteger(a.limite) ? Math.max(1, Math.min(500, a.limite)) : 50 }));
  if (acao === 'remover') {
    if (!id) return 'Informe o id da câmera.';
    if (!interativo()) return 'Erro: remover uma câmera exige confirmação interativa.';
    if (!sim(await deps.ask(`\n[gemini-code] Remover a câmera "${paraExibir(id)}" do cadastro? (s/n) `))) return 'Câmera mantida.';
    const r = await sistema.remover(id);
    return `Câmera ${paraExibir(r.removida)} removida.${r.segredos.length ? ' Os segredos continuam no cofre.' : ''}`;
  }
  if (acao === 'apagar_historico') {
    if (!interativo()) return 'Erro: apagar o histórico exige confirmação interativa.';
    if (!sim(await deps.ask('\n[gemini-code] Apagar todo o histórico local de eventos de câmera? (s/n) '))) return 'Histórico preservado.';
    sistema.apagarHistorico();
    return 'Histórico de eventos apagado.';
  }
  return 'Ação de câmera IP desconhecida.';
}

async function execute(name, args = {}) {
  const a = args && typeof args === 'object' ? args : {};
  try {
    if (name === 'camera') return await executeCamera(a);
    if (name === 'camera_ip') return await executeCameraIp(a);
    if (name === 'video') return await executeVideo(a);
    if (name === 'audio') {
      const r = await require('../audio').gerarFala({ texto: a.texto, saida: a.saida, voz: a.voz || 'pt-br', velocidade: a.velocidade });
      require('../midiaGerada').registrar(r.arquivo);
      return 'Áudio WAV criado: ' + paraMostrar(r.arquivo) + ' (' + r.bytes + ' bytes, ' + r.mecanismo + ').';
    }
  } catch (e) {
    return `Erro: ${e.message}`;
  }
  throw new Error(`Ferramenta de mídia desconhecida: ${name}`);
}

function _testar(novas = {}) { deps = { ...deps, ...novas }; }

module.exports = { declarations, execute, _testar };
