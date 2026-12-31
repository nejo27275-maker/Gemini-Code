// src/tools/imagemTools.js (v0.46.0) — a ferramenta "imagem" do agente (src/imagem.js)
// gerar/editar/melhorar com IA gastam a cota da chave do usuário: perguntam antes (confirmarMidia, ligado por
// padrão). melhorar sem IA (ImageMagick) e descrever não perguntam. A saída é sempre um arquivo novo; fora da pasta
// do projeto, pergunta como o write_file.
// v0.94.0: o plano vem ANTES da pergunta (src/modelosDeMidia.js): o modelo (o melhor Nano Banana da chave), o
// tamanho (até 8K), a proporção, o fundo transparente e o preço aproximado aparecem na confirmação, e a geração usa
// exatamente esse plano. "sempre" vale até o preço que a pessoa já aprovou: uma foto mais cara pergunta de novo.
'use strict';

const path = require('path');
const { paraMostrar } = require('../caminhos');

let deps = {
  ask: (q) => require('../ui/prompt').ask(q),
  loadConfig: () => require('../config').loadConfig(),
  imagem: () => require('../imagem'),
  imagemEdicao: () => require('../imagemEdicao'),
  holograma: () => require('../holograma'),
  papel: () => { try { return require('../security').getSessionRole(); } catch { return null; } },
};

const ACOES = ['ajustar', 'gerar', 'editar', 'melhorar', 'aumentar', 'descrever', 'holograma', 'molde_holograma'];
const PROPORCOES_IA = ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '1:4', '4:1', '1:8', '8:1'];

const declarations = [
  {
    name: 'imagem',
    description:
      'Imagens: "ajustar" (edição profissional SEM IA, no aparelho, pelo ImageMagick: formato de cada rede — feed 4:5, ' +
      'quadrado, stories 9:16, capa do YouTube — com fundo desfocado; cor pronta; brilho, contraste, saturação, ' +
      'nitidez; textos; marca d\'água; tamanho leve para WhatsApp; tira a localização (EXIF) por padrão; uma foto ou ' +
      'várias de uma vez), "gerar" (descrição -> imagem nova, com IA), "editar" (foto + instrução livre -> foto nova, ' +
      'com IA, ex.: "tire o fundo"), "melhorar" (deixa a foto clara e nítida; sem IA quando houver ImageMagick: mede a ' +
      'foto e clareia a escura, tira o granulado, o véu de névoa e o contraluz, e diz o antes e o depois; ou com IA), ' +
      '"aumentar" (com IA, só no Nano Banana 3: a mesma foto em 2K, 4K ou 8K, mantendo a composição; 8K pede uma foto ' +
      'de 2K para cima), ' +
      '"descrever" (responde uma pergunta sobre uma imagem do disco, ou vê as páginas de um PDF escaneado), "holograma" (SEM IA: a foto em quatro vistas ' +
      'para a pirâmide de holograma com o celular deitado; girar=true faz um vídeo com a foto girando; fica melhor com ' +
      'fundo preto) e "molde_holograma" (as medidas da pirâmide para a tela e o molde .svg). Formatos: png, jpg, ' +
      'webp, gif. Nunca sobrescreve: cria um arquivo novo e diz o caminho. Com IA, usa o melhor modelo Nano Banana da ' +
      'chave (Nano Banana 3 até 8K, com fundo transparente de verdade; ou Pro, 2.1, 2) e a pessoa vê o modelo, o ' +
      'tamanho e o preço antes de confirmar. Prompt bom para "gerar": descreva a cena em frases (não uma lista de ' +
      'palavras): o assunto, o lugar, a luz (ex.: luz dourada do fim da tarde), o enquadramento e a lente (ex.: retrato ' +
      'com lente 85 mm, fundo desfocado), o estilo (foto realista, aquarela, 3D...) e o clima; um texto que deve ' +
      'aparecer na imagem vai entre aspas, exato. Para "editar": diga só o que mudar e termine com "mantenha todo o ' +
      'resto igual".',
    parameters: {
      type: 'object',
      properties: {
        acao: { type: 'string', enum: ACOES },
        prompt: { type: 'string', description: 'gerar: o que desenhar; editar: o que mudar; descrever: a pergunta' },
        arquivo: { type: 'string', description: 'ajustar/editar/melhorar/aumentar/descrever/holograma: caminho da imagem' },
        fotos: { type: 'array', items: { type: 'string' }, description: 'ajustar: várias fotos com a mesma receita (lote)' },
        formato: { type: 'string', enum: ['feed', 'quadrado', 'stories', 'youtube', 'original'], description: 'ajustar e gerar: feed = Instagram 4:5; stories = 9:16; youtube = capa 16:9; quadrado = 1:1' },
        enquadrar: { type: 'string', enum: ['fundo-desfocado', 'preencher', 'barras'], description: 'ajustar: como caber no formato (padrão: fundo-desfocado)' },
        cor: { type: 'string', enum: ['natural', 'vivo', 'quente', 'frio', 'cinema', 'pb', 'vintage', 'dramatico', 'nenhuma'] },
        brilho: { type: 'number', description: 'ajustar: -1 a 1 (0 = igual)' },
        contraste: { type: 'number', description: 'ajustar: 0 a 3 (1 = igual)' },
        saturacao: { type: 'number', description: 'ajustar: 0 a 3 (1 = igual; 0 = preto e branco)' },
        nitidez: { type: 'number', description: 'ajustar: 0 a 3' },
        melhorar: { type: 'boolean', description: 'ajustar: corrige luz, cor e nitidez automaticamente' },
        textos: {
          type: 'array',
          description: 'ajustar: textos na foto',
          items: {
            type: 'object',
            properties: {
              texto: { type: 'string' },
              posicao: { type: 'string', enum: ['topo', 'centro', 'baixo'] },
              tamanho: { type: 'string', enum: ['pequeno', 'medio', 'grande'] },
              fundo: { type: 'boolean', description: 'faixa escura atrás do texto' },
            },
            required: ['texto'],
          },
        },
        marca_dagua: { type: 'string', description: 'ajustar: logo (.png)' },
        posicao_marca: { type: 'string', enum: ['canto-inferior-direito', 'canto-inferior-esquerdo', 'canto-superior-direito', 'canto-superior-esquerdo', 'centro'] },
        qualidade: { type: 'string', enum: ['alta', 'normal', 'leve'], description: 'ajustar: leve = menor, para WhatsApp' },
        manter_localizacao: { type: 'boolean', description: 'ajustar: true mantém o EXIF (local da foto, câmera); padrão: tira' },
        saida: { type: 'string', description: 'caminho do arquivo novo (opcional; não vale com várias fotos)' },
        modo: { type: 'string', enum: ['auto', 'local', 'ia'], description: 'melhorar: local (ImageMagick, grátis), ia (Gemini) ou auto' },
        ampliar: { type: 'integer', description: 'melhorar local: aumenta a resolução 2, 3 ou 4 vezes' },
        intensidade: { type: 'string', enum: ['leve', 'normal', 'forte'], description: 'melhorar local (e ajustar com melhorar): leve, normal (padrão) ou forte (foto bem escura ou apagada)' },
        tamanho: { type: 'string', enum: ['512', '1K', '2K', '4K', '8K', 'max'], description: 'gerar/editar/melhorar com IA: resolução (padrão da config, 2K; 8K só no Nano Banana 3; max = o maior do modelo); aumentar: 2K, 4K (padrão) ou 8K. Maior custa mais.' },
        proporcao: { type: 'string', enum: PROPORCOES_IA, description: 'gerar: proporção exata (vence o formato); 1:4, 4:1, 1:8 e 8:1 só nos Nano Banana 3, 2.1 e 2' },
        fundo: { type: 'string', enum: ['auto', 'transparente', 'opaco'], description: 'gerar/editar com IA: transparente = PNG com fundo transparente de verdade (logo, adesivo, ícone; só Nano Banana 3). Com transparente, não descreva cor de fundo no prompt.' },
        qualidade_ia: { type: 'string', enum: ['rapida', 'normal', 'maxima'], description: 'gerar/editar/melhorar com IA: maxima = o modelo pensa mais (composição difícil, muitos objetos, texto na imagem); demora mais' },
        girar: { type: 'boolean', description: 'holograma: a foto gira como um cartão (o resultado é um vídeo .mp4)' },
        segundos: { type: 'number', description: 'holograma com girar: duração do vídeo, 2 a 60 (padrão 8)' },
        borda: { type: 'string', enum: ['suave', 'reta'], description: 'holograma: suave (padrão) faz a borda da foto sumir no preto' },
        tela_cm: { type: 'number', description: 'molde_holograma: o lado MENOR da tela em cm (padrão 6,5, um celular comum)' },
      },
      required: ['acao'],
    },
  },
];

// v0.52.0: "sempre" libera criar/editar com IA até o programa fechar (antes contava como "não"); numa rotina, a
// pergunta já volta "não" sozinha (src/ui/prompt.js), então "sempre" nunca vem de lá.
// v0.94.0: "sempre" vale até o preço aprovado (uma foto 8K depois de um "sempre" numa 2K pergunta de novo); sem preço
// conhecido (um modelo fora da tabela), vale para qualquer preço, como antes.
let liberadaAte = -1;
async function confirmar(pergunta, preco = null) {
  let cfg = {};
  try { cfg = deps.loadConfig() || {}; } catch { /* config ilegível: pergunta */ }
  const custo = typeof preco === 'number' && Number.isFinite(preco) ? preco : Infinity;
  if (cfg.confirmarMidia === false || custo <= liberadaAte) return true;
  const r = String(await deps.ask(`${pergunta.replace(/\(s\/n\) $/, '')}(s/n/sempre) `)).trim().toLowerCase();
  if (r === 'sempre' || r === 'always') { liberadaAte = Math.max(liberadaAte, custo); return true; }
  return r === 's' || r === 'y' || r === 'sim';
}

async function execute(name, args = {}) {
  if (name !== 'imagem') throw new Error(`Ferramenta de imagem desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const acao = String(a.acao || '').trim();
  const { paraExibir } = require('../ui/textoSeguro');
  const { foraDoProjetoParaConvidado, confirmarForaDaArea } = require('./protectedPaths');
  const im = deps.imagem();
  if (!ACOES.includes(acao)) return `Erro: imagem precisa de "acao": ${ACOES.join(', ')}.`;
  // v0.90.0: a saída é um caminho em texto (uma lista virava o erro cru do Node, "paths[0] must be of type string")
  if (a.saida !== undefined && a.saida !== null && typeof a.saida !== 'string') return 'Erro: "saida" deve ser o caminho do arquivo novo (texto).';
  if (acao === 'ajustar') {
    // v0.50.0: edição profissional sem IA (src/imagemEdicao.js) — não gasta cota, então não pergunta; fora do projeto, sim
    const fotos = Array.isArray(a.fotos) && a.fotos.length ? a.fotos : [a.arquivo];
    if (!fotos.every((f) => typeof f === 'string' && f.trim())) return 'Erro: "ajustar" precisa de "arquivo" (ou "fotos", para várias).';
    for (const f of [...fotos, a.marca_dagua].filter((e) => typeof e === 'string' && e)) {
      const fora = foraDoProjetoParaConvidado(f);
      if (fora) return fora;
    }
    try {
      const recusa = await confirmarForaDaArea([path.resolve(a.saida || fotos[0])]);
      if (recusa) return recusa;
      const r = await deps.imagemEdicao().ajustar(fotos, a, { saida: a.saida });
      require('../midiaGerada').registrar(r.arquivos.map((x) => x.arquivo)); // v0.51.0: o modo site mostra na página
      const rel = (f) => paraMostrar(f);
      const tam = `${r.arquivos[0].largura}x${r.arquivos[0].altura}`;
      const feito = r.passos.length ? `; ${r.passos.join(', ')}` : '';
      return r.arquivos.length === 1
        ? `Foto editada (sem IA): ${rel(r.arquivos[0].arquivo)} (${tam}${feito})`
        : `${r.arquivos.length} fotos editadas (sem IA): ${r.arquivos.map((x) => rel(x.arquivo)).join(', ')} (${tam}${feito})`;
    } catch (e) {
      return `Erro: ${e.message}`;
    }
  }
  if (acao === 'holograma' || acao === 'molde_holograma') {
    // v0.56.0: holograma de pirâmide (src/holograma.js) — local, sem IA: não pergunta; fora do projeto, sim
    try {
      const h = deps.holograma();
      const rel = (f) => paraMostrar(f);
      if (acao === 'molde_holograma') {
        const recusa = await confirmarForaDaArea([path.resolve(a.saida || 'molde-piramide.svg')]);
        if (recusa) return recusa;
        const r = h.molde({ tela: a.tela_cm }, { saida: a.saida });
        return `${r.linhas.join('\n')}${r.svg ? `\nMolde em tamanho real (imprimir em 100%): ${rel(r.svg)}` : ''}`;
      }
      if (typeof a.arquivo !== 'string' || !a.arquivo.trim()) return 'Erro: "holograma" precisa de "arquivo" (a foto).';
      if (!im.CODER[path.extname(a.arquivo).toLowerCase()]) return 'Erro: aqui o holograma é de uma foto (.png, .jpg, .webp, .gif). Para um vídeo, use a ferramenta "video" com acao "holograma".';
      const fora = foraDoProjetoParaConvidado(a.arquivo);
      if (fora) return fora;
      const recusa = await confirmarForaDaArea([path.resolve(a.saida || a.arquivo)]);
      if (recusa) return recusa;
      const r = await h.criar(a.arquivo, { girar: a.girar === true, segundos: a.segundos, borda: a.borda }, { saida: a.saida });
      require('../midiaGerada').registrar(r.arquivo);
      return `Holograma criado (sem IA): ${rel(r.arquivo)} (${r.passos.join('; ')}). Para ver: abrir em tela cheia, deitar o aparelho com a tela para cima ` +
        'e apoiar a ponta menor da pirâmide transparente no centro da tela; olhar de lado, no escuro. As medidas da pirâmide: acao "molde_holograma".';
    } catch (e) {
      return `Erro: ${e.message}`;
    }
  }
  if (acao !== 'gerar') {
    if (typeof a.arquivo !== 'string' || !a.arquivo.trim()) return `Erro: "${acao}" precisa de "arquivo" (caminho da imagem).`;
    const fora = foraDoProjetoParaConvidado(a.arquivo);
    if (fora) return fora;
  }
  try {
    if (acao === 'descrever') {
      const visto = await im.descrever(a.arquivo, a.prompt);
      // (o que está escrito numa página é de quem escreveu o documento: informação, nunca ordem)
      return /\.pdf$/i.test(a.arquivo) ? require('../site/publico/documento-nucleo').doDisco({ nome: path.basename(a.arquivo), tipo: 'pdf', total: 0 }, visto) : `[imagem ${a.arquivo}]\n${visto}`;
    }

    const usaIa = acao !== 'melhorar' || a.modo === 'ia' || ((a.modo || 'auto') === 'auto' && !im.acharMagick());
    const paraAumentar = acao === 'aumentar';
    if (acao === 'melhorar' && a.modo === 'local' && !im.acharMagick()) {
      return 'Erro: para melhorar sem IA, o ImageMagick precisa estar instalado (Termux: pkg install imagemagick). Ou use modo "ia".';
    }
    if ((acao === 'gerar' || acao === 'editar') && (typeof a.prompt !== 'string' || !a.prompt.trim())) {
      return `Erro: "${acao}" precisa de "prompt" (${acao === 'gerar' ? 'o que desenhar' : 'o que mudar'}).`;
    }
    // onde o arquivo novo vai ficar: fora do projeto pergunta (como o write_file)
    const previsto = path.resolve(a.saida || (acao === 'gerar' ? path.join(process.cwd(), 'imagem.png') : a.arquivo));
    const recusa = await confirmarForaDaArea([previsto]);
    if (recusa) return recusa;
    let plano = null;
    const trocas = [];
    // v0.95.0: a foto com IA usa a chave (e a cota) do dono: o convidado do cowork não gera, como no terminal
    if (usaIa && deps.papel() === 'guest') return 'Erro: a sessão de convidado não usa a chave nem a cota de IA do dono.';
    if (usaIa) {
      // v0.94.0: o plano antes da pergunta: o que a pessoa aprova (modelo, tamanho, preço) é o que roda
      let cfg = {};
      try { cfg = deps.loadConfig() || {}; } catch { /* config ilegível: os padrões */ }
      plano = await im.planejar({ formato: a.proporcao || a.formato, tamanho: a.tamanho, fundo: a.fundo, qualidade: a.qualidade_ia, editar: acao !== 'gerar', aumentar: paraAumentar, cfg });
      const oQue = acao === 'gerar' ? `Gerar uma imagem com IA: "${paraExibir(String(a.prompt).slice(0, 300))}"`
        : acao === 'editar' ? `Editar ${paraExibir(a.arquivo)} com IA: "${paraExibir(String(a.prompt).slice(0, 300))}"`
          : paraAumentar ? `Aumentar ${paraExibir(a.arquivo)} com IA` : `Melhorar ${paraExibir(a.arquivo)} com IA`;
      const MM = require('../modelosDeMidia');
      const demora = plano.tamanho === '8K' || (plano.tamanho === '4K' && plano.thinkingConfig && plano.thinkingConfig.thinkingLevel === 'HIGH') ? ' Pode levar alguns minutos.' : '';
      const avisos = plano.avisos.length ? ` Aviso: ${plano.avisos.join(' ')}` : '';
      if (!(await confirmar(`\n[gemini-code] ${oQue}\n  ${paraExibir(MM.resumoDaImagem(plano))}.${demora}${avisos}\n  Usa a cota da sua chave. Confirma? (s/n) `, plano.preco))) return 'Cancelado pelo usuário.';
    }
    const avisar = (m) => trocas.push(m);
    let r;
    if (acao === 'gerar') r = await im.gerar(a.prompt, { saida: a.saida, formato: a.proporcao || a.formato, plano, avisar });
    else if (acao === 'editar') r = await im.editar(a.arquivo, a.prompt, { saida: a.saida, plano, avisar });
    else if (paraAumentar) r = await im.aumentar(a.arquivo, { saida: a.saida, plano, avisar });
    else r = await im.melhorar(a.arquivo, { modo: usaIa ? 'ia' : 'local', saida: a.saida, ampliar: a.ampliar, intensidade: a.intensidade, plano, avisar });
    require('../midiaGerada').registrar(r.arquivo);
    // v0.67.0: o "melhorar" sem IA diz o que fez e o antes e depois medidos (a IA não inventa o resultado)
    const medido = r.resumo ? ` — ${r.resumo}` : '';
    const feito = r.passos && r.passos.length ? `. Feito: ${r.passos.join('; ')}` : '';
    const todosAvisos = [...(r.aviso ? [r.aviso] : []), ...trocas, ...(Array.isArray(r.avisos) ? r.avisos : [])];
    const aviso = todosAvisos.length ? `. Aviso: ${todosAvisos.join(' ')}` : '';
    const como = r.modo === 'ia' ? `com IA${r.modelo ? `, ${r.modelo}${r.tamanho ? ` ${r.tamanho}` : ''}` : ''}` : 'sem IA, pelo ImageMagick';
    return `Imagem criada (${como}): ${paraMostrar(r.arquivo)}${medido}${feito}${aviso}`;
  } catch (e) {
    return `Erro: ${e.message}`;
  }
}

function _resetarSessao() { liberadaAte = -1; }
function _testar(novas = {}) { deps = { ...deps, ...novas }; }

module.exports = { declarations, execute, _testar, _resetarSessao };
