/* funcoes-nucleo.js (v0.104.0) — todas as funções do Gemini Code num lugar só, em categorias, subcategorias e funções
 * (Criar › Design › Caneta), na página /funcoes do celular, do PC e da versão web. Nenhum botão de enfeite: cada função
 * abre uma página que existe naquela versão (com a aba ou a ferramenta já escolhida: "?aba=") ou abre o chat com o
 * pedido já escrito para a pessoa completar e mandar ("#pedido="; nada é enviado sozinho). O que não roda na versão
 * web aparece lá sem botão, com o motivo.
 * Puro: sem DOM. Roda no navegador (window.FuncoesNucleo) e no Node (require), e é testado no Node. */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.FuncoesNucleo = api;
})(globalThis, function () {
  'use strict';

  // os motivos de uma função não estar na versão web (ela roda só no navegador, sem o gemini-code por trás)
  const SO_APP = 'precisa do gemini-code rodando no aparelho (no celular, pelo Termux; no PC, com "npm start")';
  const MOTIVO = Object.freeze({
    arquivos: `${SO_APP}: ele grava o arquivo no aparelho`,
    google: `${SO_APP}: lê a sua conta Google com o app do Google que você ligou nele`,
    aparelho: `${SO_APP}: roda sozinho no aparelho, mesmo com a página fechada`,
    rede: `${SO_APP}: fala com as câmeras da sua rede, o que um site não pode`,
    plugins: `${SO_APP}: liga ferramentas do agente que mexem no aparelho`,
  });
  // v0.105.0: o que a versão web faz pelo gemini-code do aparelho (a página Aparelho, cada pedido com o "s" lá)
  const PELA_PONTE = 'pelo gemini-code do seu aparelho (ligue na página Aparelho; cada pedido pede o seu "s" no terminal de lá)';

  const pagina = (nome, descricao, caminho, extra = {}) => ({ nome, descricao, caminho, ...extra });
  const pedido = (nome, descricao, texto, extra = {}) => ({ nome, descricao, pedido: texto, ...extra });

  const CATEGORIAS = [
    {
      id: 'conversar', nome: 'Conversar', icone: '💬',
      sub: [
        { nome: 'Chat', funcoes: [
          pagina('Conversar', 'Perguntar, pedir código, mandar foto, áudio, vídeo ou documento', '/chat'),
          pedido('Ler um documento', 'PDF, Word, planilha, slides ou livro: resumir, explicar, achar prazos e valores', 'Resuma o documento que eu vou mandar no clipe: '), // v0.116.0
          pedido('Pesquisar na internet', 'A resposta de hoje, com as fontes embaixo: preço, notícia, tempo, versão de um programa', 'Pesquise '),
          pagina('Modo voz', 'A esfera: conversar falando, sem as mãos', '/', { caminhoWeb: '/voz' }),
          pagina('Voz ao vivo', 'Como numa ligação: a IA ouve, responde falando e vê a câmera ou a tela', '/aovivo'),
          pagina('Modo medicina', 'Explica doenças, exames e o corpo, sem diagnosticar', '/chat?modo=medicina', { soWeb: true }),
          pagina('Modo cyber', 'Proteger contas, celular e computador', '/chat?modo=cyber', { soWeb: true }),
          pagina('Modo ciência', 'Curiosidades com os números, uma comparação do dia a dia e se dá para evitar', '/chat?modo=ciencia', { soWeb: true }),
          pagina('Conversas guardadas', 'Abrir uma conversa antiga e continuar', '/chat?painel=conversas', { soWeb: true }),
        ] },
        { nome: 'Companheiro', funcoes: [
          pagina('Bichinho', 'O companheiro animado: dar comida, brincar e conversar', '/bichinho'),
          pagina('Aliados', 'Uma IA com um papel só dela (professor, treinador, o que você inventar), com memória e arquivos', '/aliados', { soWeb: true }),
        ] },
      ],
    },
    {
      id: 'criar', nome: 'Criar', icone: '🎨',
      sub: [
        { nome: 'Imagem', funcoes: [
          pedido('Criar imagem', 'Uma imagem nova a partir de uma descrição', 'Cria uma imagem de '),
          pedido('Editar foto', 'Mande a foto no chat e diga o que mudar', 'Edita a foto que eu vou mandar: '),
          pagina('Ajustar foto sem IA', 'Cortar, girar, luz, filtros e tamanho, sem gastar nada', '/oficina', { aba: 'foto', soWeb: true }),
          pagina('Holograma', 'A sua foto pronta para a pirâmide de holograma, parada ou girando', '/oficina', { aba: 'holograma', soWeb: true }),
        ] },
        { nome: 'Design', funcoes: [
          pagina('Quadro', 'Uma tela, um post ou uma página para desenhar', '/design', { aba: 'quadro' }),
          pagina('Formas', 'Retângulo, elipse, linha e seta', '/design', { aba: 'retangulo' }),
          pagina('Texto', 'Títulos e textos no quadro', '/design', { aba: 'texto' }),
          pagina('Caneta', 'Curvas ponto a ponto', '/design', { aba: 'caneta' }),
          pagina('Lápis', 'Desenhar à mão livre', '/design', { aba: 'lapis' }),
          pagina('Pincel', 'Traço mais grosso onde aperta', '/design', { aba: 'pincel' }),
          pagina('Marca-texto', 'Traço grosso e transparente', '/design', { aba: 'marcador' }),
          pagina('Borracha', 'Apagar traços', '/design', { aba: 'borracha' }),
          pagina('Imagem no quadro', 'Pôr uma foto do aparelho no design', '/design', { aba: 'imagem' }),
        ] },
        { nome: 'Música', funcoes: [
          pagina('Compor', 'Estilo, acordes e melodia no estúdio', '/musica', { aba: 'criar' }),
          pagina('Copiar instrumento', 'Tirar a melodia de uma gravação', '/musica', { aba: 'copiar' }),
          pagina('Ver uma música', 'Tom, andamento e notas de um áudio', '/musica', { aba: 'ver' }),
          pagina('Efeitos sonoros', 'Chuva, sino, alarme e outros, feitos no aparelho', '/musica', { aba: 'efeitos' }),
          pedido('Música pela conversa', 'A IA compõe e entrega o áudio para ouvir e baixar', 'Cria uma música '), // v0.110.0: também na versão web
          pedido('Instrumental com IA', 'Uma música gravada pela Lyria, do Google (plano pago: o preço aparece antes)', 'Cria um instrumental com IA: ', { soWeb: true }),
        ] },
        { nome: 'Modelo 3D', funcoes: [
          pedido('Criar modelo 3D', 'GLB, OBJ ou STL (para imprimir), com prévia e botão de baixar', 'Cria um modelo 3D de '), // v0.106.0: na versão web, montado no navegador
        ] },
        { nome: 'Vídeo', funcoes: [
          pedido('Vídeo com IA', 'Um vídeo novo a partir de uma descrição (plano pago: o preço aparece antes)', 'Cria um vídeo com IA de ', { soWeb: true }),
          pagina('Vídeo com as suas fotos', 'Uma sequência de fotos com movimento e texto, sem IA', '/oficina', { aba: 'video', soWeb: true }),
          pedido('Editar vídeo', 'Cortar, legendar, acelerar e melhorar', 'Edita o vídeo que eu vou mandar: ', { soApp: true }),
          pagina('Editor de vídeo e áudio', 'Cortar um trecho, ajustar o som e pôr legendas (a IA escreve pelo som)', '/editor', { soWeb: true }),
        ] },
        { nome: 'Voz', funcoes: [
          pagina('Minha voz', 'Uma cópia da sua própria voz, com frase de autorização (ElevenLabs, com a sua chave)', '/minha-voz'), // v0.110.0: também na versão web
        ] },
        { nome: 'VTuber', funcoes: [
          pagina('Boneco que imita você', 'A câmera segue o seu rosto e o boneco vira, pisca e fala junto', '/vtuber'),
        ] },
        { nome: 'Sites', funcoes: [
          pagina('Criar site', 'Um site de uma página, com prévia e download', '/web#site', { soWeb: true }),
          pedido('Criar site', 'Um site com os arquivos no seu projeto', 'Cria um site de uma página sobre ', { web: false, soApp: true, motivo: MOTIVO.arquivos }),
          pagina('Projeto para baixar', 'O esqueleto de um site, um app web ou um jogo, em ZIP', '/oficina', { aba: 'projeto', soWeb: true }),
        ] },
        { nome: 'Slides e documentos', funcoes: [ // v0.110.0
          pedido('Apresentação de slides', 'A IA escreve os slides e entrega um arquivo que abre no navegador', 'Faz uma apresentação de slides sobre ', { soWeb: true }),
          pedido('Documento para imprimir', 'Um trabalho, uma carta ou um relatório, pronto para imprimir ou salvar em PDF', 'Faz um documento para imprimir sobre ', { soWeb: true }),
        ] },
      ],
    },
    {
      id: 'estudar', nome: 'Estudar', icone: '📚',
      sub: [
        { nome: 'Modo de estudo', funcoes: [
          pagina('Cartões', 'Revisão espaçada: o que errou volta antes', '/estudo', { aba: 'cartoes' }),
          pagina('Quiz', 'Perguntas de múltipla escolha com a correção', '/estudo', { aba: 'quiz' }),
          pagina('Foco', 'Cronômetro pomodoro com pausas', '/estudo', { aba: 'foco' }),
          pagina('Progresso', 'Sequência de dias, plano até a prova', '/estudo', { aba: 'progresso' }),
          pedido('Tutor do 6º ao 9º ano', 'Explica passo a passo no seu ano, sem dar a resposta de cara', 'Sou do 7º ano e quero estudar '),
        ] },
        { nome: 'Estudar jogando', funcoes: [ // v0.110.0
          pagina('Missão Saber', '6 matérias e 30 assuntos do Fundamental, com fases, vidas e o tutor', '/missao-saber', { soWeb: true }),
          pagina('Estudo Gamer', 'A prova do 5º ano em fases, com simulado e chefão', '/estudo-gamer', { soWeb: true }),
        ] },
        { nome: 'Programação', funcoes: [
          pagina('Dúvidas de código sem IA', 'JavaScript, Python, Git e mais: responde do que já sabe, sem internet', '/oficina', { aba: 'code-ia', soWeb: true }),
        ] },
        { nome: 'Xadrez', funcoes: [
          pagina('Partida', 'Jogar contra a máquina', '/xadrez', { aba: 'partida' }),
          pagina('Problemas', 'Achar o melhor lance', '/xadrez', { aba: 'problemas' }),
          pagina('Lições', 'Aprender com o professor', '/xadrez', { aba: 'licoes' }),
        ] },
      ],
    },
    {
      id: 'corpo-fe', nome: 'Treino e fé', icone: '🏃',
      sub: [
        { nome: 'Treino', funcoes: [
          pagina('Academia', 'Séries, carga e progresso', '/treino', { aba: 'academia' }),
          pagina('Futebol', 'O treino no campo, com apito e voz', '/treino', { aba: 'treinador' }),
          pagina('Por tempo', 'Cronômetro de exercícios', '/treino', { aba: 'livre' }),
          pedido('Treino pela conversa', 'Futebol ou academia: a idade, o tempo e o objetivo, e a IA monta', 'Monta um treino de '),
          pagina('Prancheta tática', 'Desenhar a formação e as jogadas, e baixar a imagem', '/oficina', { aba: 'prancheta', soWeb: true }),
        ] },
        { nome: 'Bíblia', funcoes: [
          pagina('Ler e ouvir', 'A tradução que você escolher, versículo do dia e plano', '/biblia'),
        ] },
      ],
    },
    {
      id: 'organizar', nome: 'Organizar', icone: '🗂️',
      sub: [
        { nome: 'Dia a dia', funcoes: [
          pagina('Meu dia', 'Agenda de hoje e amanhã, tarefas e e-mails não lidos', '/dia'),
          pagina('Agenda', 'Compromissos com aviso, guardados neste navegador', '/oficina', { aba: 'agenda', soWeb: true }),
          pagina('WhatsApp, SMS, e-mail e ligação', 'Escreve a mensagem e abre o app com tudo pronto: quem envia é você', '/oficina', { aba: 'telefone', soWeb: true }),
          pagina('Automações', 'O que o Gemini Code faz sozinho, agora ou depois', '/automacoes'),
          pagina('Câmeras', 'Câmeras IP com alertas de movimento', '/cameras', { soApp: true }),
          pedido('Câmeras', 'As câmeras IP da sua rede: listar, testar e ver os eventos', 'Mostra as minhas câmeras IP e os últimos eventos', { soWeb: true, ponte: true }),
        ] },
        { nome: 'Segurança', funcoes: [ // v0.110.0
          pagina('É golpe?', 'Cole a mensagem ou o link: os sinais de golpe, sem abrir nada', '/oficina', { aba: 'golpe', soWeb: true }),
          pagina('Senha forte', 'Medir uma senha, ver se já vazou e criar uma nova', '/oficina', { aba: 'senha', soWeb: true }),
          pagina('Cofre de arquivos', 'Trancar um arquivo com senha e abrir depois, aqui ou no celular', '/oficina', { aba: 'cofre', soWeb: true }),
        ] },
        { nome: 'Ajustes', funcoes: [
          pagina('Chaves', 'A chave do Gemini e de outras IAs', '/chaves'),
          pagina('Chave e senha', 'A sua chave do Gemini, cifrada neste navegador', '/web#chave', { soWeb: true }),
          pagina('Ajustes', 'Segurança da conversa, Melhorar o pedido e modelos', '/web#ajustes', { soWeb: true }),
          pagina('Plugins', 'Ferramentas extras, conectores e skills', '/plugins'),
          pagina('O que eu aprendi', 'O que a IA anotou sozinha com você: ver, corrigir, mandar estudar um assunto, apagar', '/aprendizado'), // v0.107.0
          pagina('Aparelho', 'Ligar o site ao gemini-code do seu computador ou celular', '/aparelho', { soWeb: true }),
          pagina('Central', 'O que fica no servidor do site: o Google ligado sem refazer e as suas ideias de automação', '/central', { soWeb: true }), // v0.113.0
        ] },
        { nome: 'No seu aparelho', funcoes: [
          pedido('Comandos e arquivos', 'Rodar um comando, ler, editar e buscar nos arquivos', 'No meu computador, ', { soWeb: true, ponte: true }),
          pedido('Celular e TV (adb)', 'Abrir apps, tocar na tela, ver o estado', 'No meu celular pelo adb, ', { soWeb: true, ponte: true }),
          pedido('Telefone e SMS', 'Ligar, mandar SMS ou WhatsApp (com a sua confirmação)', 'Manda uma mensagem para ', { soWeb: true, ponte: true }),
          pedido('Proteção e antivírus', 'Verificar o aparelho, os apps, a rede e os downloads', 'Verifica se o meu aparelho está seguro', { soWeb: true, ponte: true }),
          pedido('Saúde no aparelho', 'O diário de saúde que está no gemini-code do aparelho', 'Mostra o resumo do meu diário de saúde no aparelho', { soWeb: true, ponte: true }),
        ] },
        { nome: 'No site', funcoes: [
          pedido('Lista de compras', 'O que comprar no mês, quanto custa e onde (fica cifrado neste navegador)', 'Põe na minha lista de compras: ', { soWeb: true }),
          pedido('Desafios', 'Um desafio de dias seguidos, com lembrete e calendário', 'Cria um desafio de 30 dias de ', { soWeb: true }),
          pedido('Voz da IA (WAV)', 'A IA lê um texto com a voz do Gemini e entrega o áudio para ouvir e baixar', 'Grava um áudio com a voz da IA dizendo: ', { soWeb: true }),
          pagina('Procurar segredos', 'Chaves e senhas esquecidas numa pasta: mostra só onde, nunca o valor', '/arquivos', { soWeb: true }),
          pagina('Olhar por dentro de um arquivo', 'APK, ZIP, EXE, ELF, DEX: o que é e o que pede, sem executar', '/arquivos', { soWeb: true }),
        ] },
      ],
    },
  ];

  // v0.112.0: o desenho de cada categoria e de cada função (desenhos-nucleo.js); tests/funcoes.test.js confere que nenhuma ficou sem
  const DESENHO_DA_CATEGORIA = Object.freeze({ __proto__: null, conversar: 'conversa', criar: 'pincel', estudar: 'capelo', 'corpo-fe': 'halter', organizar: 'agenda' });
  const DESENHO = Object.freeze({
    __proto__: null,
    Conversar: 'conversa', 'Pesquisar na internet': 'lupa', 'Modo voz': 'esfera', 'Voz ao vivo': 'aovivo', 'Modo medicina': 'medicina', 'Modo cyber': 'escudo', 'Modo ciência': 'ciencia', 'Conversas guardadas': 'guardadas',
    Bichinho: 'bichinho', Aliados: 'aliados',
    'Ler um documento': 'documento', 'Criar imagem': 'imagem', 'Editar foto': 'editarfoto', 'Ajustar foto sem IA': 'ajustes', Holograma: 'holograma',
    Quadro: 'quadro', Formas: 'formas', Texto: 'texto', Caneta: 'caneta', Lápis: 'lapis', Pincel: 'pincel', 'Marca-texto': 'marcador', Borracha: 'borracha', 'Imagem no quadro': 'porimagem',
    Compor: 'musica', 'Copiar instrumento': 'onda', 'Ver uma música': 'teclas', 'Efeitos sonoros': 'efeitos', 'Música pela conversa': 'pedirmusica', 'Instrumental com IA': 'instrumental',
    'Criar modelo 3D': 'cubo', 'Vídeo com IA': 'video', 'Vídeo com as suas fotos': 'filme', 'Editor de vídeo e áudio': 'tesoura', 'Editar vídeo': 'tesoura', 'Minha voz': 'microfone', 'Boneco que imita você': 'mascara',
    'Criar site': 'site', 'Projeto para baixar': 'pastabaixar', 'Apresentação de slides': 'slides', 'Documento para imprimir': 'documento',
    Cartões: 'cartoes', Quiz: 'pergunta', Foco: 'relogio', Progresso: 'grafico', 'Tutor do 6º ao 9º ano': 'capelo', 'Missão Saber': 'foguete', 'Estudo Gamer': 'jogo',
    'Dúvidas de código sem IA': 'codigo', Partida: 'xadrez', Problemas: 'quebracabeca', Lições: 'livro',
    Academia: 'halter', Futebol: 'bola', 'Por tempo': 'relogio', 'Treino pela conversa': 'conversa', 'Prancheta tática': 'prancheta', 'Ler e ouvir': 'biblia',
    'Meu dia': 'agenda', Agenda: 'contatos', 'WhatsApp, SMS, e-mail e ligação': 'mensagem', Automações: 'fluxo', Câmeras: 'camera',
    'É golpe?': 'alerta', 'Senha forte': 'cadeado', 'Cofre de arquivos': 'cofre',
    Chaves: 'chave', 'Chave e senha': 'chave', Ajustes: 'engrenagem', Plugins: 'tomada', 'O que eu aprendi': 'lampada', Aparelho: 'aparelho', Central: 'servidor',
    'Comandos e arquivos': 'terminal', 'Celular e TV (adb)': 'tv', 'Telefone e SMS': 'telefone', 'Proteção e antivírus': 'escudo', 'Saúde no aparelho': 'medicina',
    'Lista de compras': 'carrinho', Desafios: 'trofeu', 'Voz da IA (WAV)': 'som', 'Procurar segredos': 'lupachave', 'Olhar por dentro de um arquivo': 'raiox',
  });

  const ABA_OK = /^[a-z0-9-]{1,30}$/;
  const MAX_PEDIDO = 300;
  // os mesmos controles invisíveis que os outros núcleos tiram de um texto de fora
  // eslint-disable-next-line no-control-regex
  const CONTROLES = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

  /** Onde a função existe: 'web', 'app' (celular ou PC com o gemini-code) ou as duas. */
  function existeEm(f, versao) {
    if (versao === 'web') return !f.soApp;
    return !f.soWeb;
  }

  /**
   * As categorias de uma versão ('web' ou 'app'): só o que existe nela, cada função com `endereco` (a ação) ou, na
   * web, `motivo` (sem botão) quando ela só roda no aparelho.
   */
  function catalogo(versao = 'app') {
    const v = versao === 'web' ? 'web' : 'app';
    return CATEGORIAS.map((c) => ({
      id: c.id, nome: c.nome, icone: c.icone, desenho: DESENHO_DA_CATEGORIA[c.id],
      sub: c.sub.map((s) => ({
        nome: s.nome,
        funcoes: s.funcoes.filter((f) => existeEm(f, v)).map((f) => {
          const out = { nome: f.nome, descricao: f.descricao, desenho: DESENHO[f.nome] };
          if (v === 'web' && f.web === false) out.motivo = f.motivo;
          else out.endereco = endereco(f, v);
          if (v === 'web' && f.ponte) out.ponte = PELA_PONTE;
          return out;
        }),
      })).filter((s) => s.funcoes.length),
    }));
  }

  /** O endereço da ação: a página (com "?aba=") ou o chat com o pedido no fragmento (não vai para servidor nenhum). */
  function endereco(f, versao = 'app') {
    if (typeof f.pedido === 'string') return `/chat#pedido=${encodeURIComponent(f.pedido)}`;
    // na web o "/" é o chat e a esfera mora no /voz
    const caminho = versao === 'web' && f.caminhoWeb ? f.caminhoWeb : f.caminho;
    return f.aba ? `${caminho}?aba=${f.aba}` : caminho;
  }

  /** O "?aba=" de um endereço, conferido (só letras minúsculas, números e hífen), ou ''. */
  function abaDe(search) {
    if (typeof search !== 'string') return '';
    const m = /[?&]aba=([^&#]*)/.exec(search);
    if (!m) return '';
    let a;
    try { a = decodeURIComponent(m[1]); } catch { return ''; }
    return ABA_OK.test(a) ? a : '';
  }

  /** O "#pedido=" de um fragmento: texto limpo (sem controles), de uma linha, curto; ou ''. Nunca é enviado sozinho. */
  function pedidoDe(hash) {
    if (typeof hash !== 'string') return '';
    const m = /[#&]pedido=([^&]*)/.exec(hash);
    if (!m) return '';
    let t;
    try { t = decodeURIComponent(m[1]); } catch { return ''; }
    return t.replace(CONTROLES, '').replace(/\s+/g, ' ').slice(0, MAX_PEDIDO).replace(/^\s+/, '');
  }

  /** Quantas funções a versão tem (as com ação e as só do aparelho). */
  function contar(versao = 'app') {
    let comAcao = 0;
    let soAparelho = 0;
    for (const c of catalogo(versao)) for (const s of c.sub) for (const f of s.funcoes) { if (f.endereco) comAcao++; else soAparelho++; }
    return { comAcao, soAparelho };
  }

  /** O resumo do alto da página. */
  function resumo(versao = 'app') {
    const { comAcao, soAparelho } = contar(versao);
    return soAparelho
      ? `${comAcao} funções aqui; ${soAparelho} só no app do celular ou no PC com o gemini-code.`
      : `${comAcao} funções, em ${CATEGORIAS.length} categorias.`;
  }

  /**
   * A lista desenhada: um <details> por categoria (a primeira aberta). `ladrilho(desenho)`: o quadradinho com o desenho.
   * v0.112.0: a montagem da versão web usa a mesma função para a primeira categoria já vir pronta na página (`soAPrimeira`:
   * das outras, só o título, porque estão fechadas).
   * @returns {{ categorias: object[], itens: { li: object, det: object, sub: object, f: object, c: object, s: object }[] }}
   */
  function montar(doc, versao, ladrilho, { soAPrimeira = false } = {}) {
    const el = (tag, classe, ...filhos) => {
      const e = doc.createElement(tag);
      if (classe) e.className = classe;
      e.append(...filhos.filter((f) => f !== null && f !== ''));
      return e;
    };
    function cartao(f) {
      const nota = f.endereco ? (f.ponte ? `Na versão web: ${f.ponte}.` : '') : `Só no app: ${f.motivo}.`;
      const textos = el('span', 'funcao-textos', el('strong', '', f.nome), el('small', '', f.descricao), nota ? el('small', 'so-app', nota) : null);
      if (!f.endereco) return el('div', 'funcao sem-acao', ladrilho(f.desenho), textos);
      const a = el('a', 'funcao', ladrilho(f.desenho), textos);
      a.setAttribute('href', f.endereco);
      return a;
    }
    const itens = [];
    const categorias = catalogo(versao).map((c, i) => {
      const total = c.sub.reduce((n, s) => n + s.funcoes.length, 0);
      const det = el('details', 'categoria', el('summary', '', ladrilho(c.desenho), el('span', '', c.nome), el('span', 'cat-conta', `${total} ${total === 1 ? 'função' : 'funções'}`)));
      det.setAttribute('data-categoria', c.id);
      if (i === 0) det.setAttribute('open', '');
      if (i > 0 && soAPrimeira) return det;
      for (const s of c.sub) {
        const lista = el('ul', 'funcoes');
        const sub = el('section', 'subcategoria', el('h2', '', s.nome), lista);
        for (const f of s.funcoes) {
          const li = el('li', '', cartao(f));
          lista.append(li);
          itens.push({ li, det, sub, f, c, s });
        }
        det.append(sub);
      }
      return det;
    });
    return { categorias, itens };
  }

  return Object.freeze({ CATEGORIAS, MOTIVO, PELA_PONTE, catalogo, endereco, abaDe, pedidoDe, contar, resumo, montar, MAX_PEDIDO });
});
