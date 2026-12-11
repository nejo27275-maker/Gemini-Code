'use strict';
// src/musica/lyria.js (v0.94.0) — o instrumental com IA: a Lyria do Google (Interactions API). Quem chama pergunta
// antes, com o preço (a ferramenta "musica", ação "instrumental", e o "gemini-code media music --ia").
//  - Só instrumental: o pedido termina sempre com "Instrumental only, no vocals." Nada de voz cantada (nem a de
//    ninguém) e nada de letra.
//  - "completa" é a Lyria 3.5 (a música inteira, cerca de 2 minutos ou o que a descrição pedir); "trecho" é a Lyria 3
//    Clip (30 s, mais barata: boa para testar a ideia antes). MP3 é o padrão; WAV só na Lyria 3.5.
//  - A chave vai só no cabeçalho x-goog-api-key, para o endereço fixo da API, com redirect: 'error' e um prazo. Nunca
//    repete sozinho: um pedido que chegou ao Google pode ter sido feito (e cobrado) mesmo sem resposta.
//  - A pasta é conferida ANTES de pedir (um problema nela não joga fora uma música já paga), mas só depois da chave
//    (sem chave, nenhuma pasta nova). A resposta é lida com
//    limite de tamanho, o áudio é conferido pelos bytes (MP3 ou WAV de verdade; a duração é medida no arquivo) e vira
//    um arquivo NOVO em <projeto>/musicas (ou na pasta que a pessoa escolheu no terminal), anunciado ao site.
//  - O texto que a Lyria devolve junto (a estrutura da música) é de fora: limpo, curto e entregue como dados.
//  - Os erros do Google passam pelo leitor único (src/site/publico/gemini-erros-nucleo.js).

const MM = require('../modelosDeMidia');

const INSTRUMENTAL = 'Instrumental only, no vocals.';
// a revisão dos exemplos oficiais da Lyria (a resposta em "steps"); as outras formas também são lidas. v0.95.0: a
// mesma do vídeo, num lugar só (src/modelosDeMidia.js)
const REVISAO_DA_API = MM.REVISAO_DA_API;
const MAX_DESCRICAO = 2000;
const MAX_AUDIO = 64 * 1024 * 1024; // um WAV de uns 6 minutos
const MAX_BASE64 = Math.ceil(MAX_AUDIO / 3) * 4;
const MAX_RESPOSTA = MAX_BASE64 + 512 * 1024; // o áudio em base64 e o resto do JSON
const MAX_ESTRUTURA = 1500;
const PRAZO_MS = 10 * 60 * 1000;
const LOGS_DO_AI_STUDIO = 'https://aistudio.google.com/logs';
const TALVEZ_COBRADO = 'O pedido já tinha chegado ao Google, que pode ter feito (e cobrado) a música mesmo assim: antes de pedir de novo, ' +
  `confira na página de registros do Google AI Studio (${LOGS_DO_AI_STUDIO}).`;

// controles C0/C1 (menos a quebra de linha e o tab), zero-width, bidi e o BOM
// eslint-disable-next-line no-control-regex
const INVISIVEIS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// pedidos de voz ou letra (a música aqui é só instrumental: vira um aviso). v0.95.0: um coral também é voz
const PEDE_VOZ = /\b(?:voz|vozes|vocal|vocais|vocals?|cantad[ao]s?|cantando|cant[ae]|cantor(?:a|es)?|letras?|lyrics?|singing|singer|rap|rapper|coral|corais|coros?|choir|choral)\b/i;
const SEM_VOZ = /\b(?:sem|no|without|nada de)\s+(?:voz|vozes|vocal|vocais|vocals?|letras?|lyrics?|canto|coral|coro|choir)\b/gi;

const comoTexto = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

// ---------------------------------------------------------------------------
// v0.95.0: o pedido nas palavras do guia de prompts da Lyria (aistudio.google.com/docs/lyria-prompt-guide)
// ---------------------------------------------------------------------------
// O guia pede o gênero, o clima, os instrumentos, o andamento ("120 BPM"), o tom ("in D minor"), as partes ([Intro],
// [Verse], [Chorus]...) e a duração ("a 2-minute song"). A descrição da pessoa vai primeiro, inteira, e manda; depois
// dela vai um bloco curto, em inglês, com o que ela disse em português. Uma descrição já em inglês sai quase igual: o
// bloco só traz o que o texto ainda não diz com as mesmas palavras. Nada é inventado: sem andamento, tom, partes ou
// duração escritos, a Lyria escolhe. As listas são nossas e fixas (o texto só é procurado nelas), com os apelidos já
// normalizados (sem acento, minúsculos, como descricao-nucleo.js deixa o texto). Um apelido em inglês só entra se for
// o próprio termo (ou o deixar mais claro, como "dnb" ou "808"): "soft" não vira "gentle", nem "strings" "string section".
const GENEROS = Object.freeze([
  ['lo-fi hip hop', ['lofi hip hop', 'lo fi hip hop', 'chillhop']],
  ['lo-fi', ['lofi', 'lo fi']],
  ['bossa nova', ['bossa nova', 'bossanova', 'bossa']],
  ['samba', ['samba', 'sambinha']],
  ['pagode (Brazilian samba)', ['pagode', 'pagodinho']],
  ['choro (Brazilian instrumental)', ['choro', 'chorinho']],
  ['MPB (Brazilian popular music)', ['mpb', 'musica popular brasileira']],
  ['forró', ['forro', 'arrasta pe']],
  ['xote', ['xote', 'xotezinho']],
  ['baião', ['baiao']],
  ['piseiro (Brazilian electronic forró)', ['piseiro', 'pisadinha']],
  ['sertanejo (Brazilian country)', ['sertanejo', 'sertaneja', 'modao', 'sertanejo universitario']],
  ['axé (Brazilian carnival music)', ['axe', 'axe music']],
  ['frevo (Brazilian carnival brass)', ['frevo']],
  ['maracatu (Brazilian percussion)', ['maracatu']],
  ['arrocha (Brazilian romantic ballad)', ['arrocha']],
  ['tecnobrega', ['tecnobrega', 'tecno brega']],
  ['brega', ['brega']],
  ['Brazilian funk (baile funk)', ['funk carioca', 'baile funk', 'funk brasileiro', 'funk de baile', 'tamborzao', 'funk mandelao']],
  ['funk', ['funk', 'funky']],
  ['hard rock', ['hard rock']],
  ['heavy metal', ['heavy metal', 'metal', 'metaleira']],
  ['punk rock', ['punk', 'punk rock']],
  ['grunge', ['grunge']],
  ['alternative rock', ['rock alternativo', 'alternative rock']],
  ['surf rock', ['surf rock', 'surf music']],
  ['indie', ['indie']],
  ['rock', ['rock', 'roqueira', 'roqueiro', 'rock n roll', 'rock and roll']],
  ['K-pop', ['kpop', 'k pop']],
  ['synthpop', ['synthpop', 'synth pop']],
  ['pop', ['pop']],
  ['jazz', ['jazz', 'jazzy', 'jazzista']],
  ['blues', ['blues']],
  ['soul', ['soul']],
  ['R&B', ['r b', 'rnb']],
  ['gospel', ['gospel', 'louvor', 'worship']],
  ['reggaeton', ['reggaeton', 'regueton']],
  ['reggae', ['reggae', 'regue']],
  ['trap', ['trap']],
  ['drill', ['drill']],
  ['boom bap', ['boom bap']],
  ['hip hop', ['hip hop', 'hiphop', 'rap']],
  ['drum and bass', ['drum and bass', 'drum n bass', 'drum bass', 'dnb']],
  ['dubstep', ['dubstep']],
  ['house', ['house', 'deep house']],
  ['techno', ['techno', 'tecno']],
  ['trance', ['trance', 'psytrance', 'psy']],
  ['EDM', ['edm']],
  ['synthwave', ['synthwave', 'retrowave', 'outrun']],
  ['vaporwave', ['vaporwave']],
  ['phonk', ['phonk']],
  ['electronic', ['eletronica', 'eletronico', 'electronic', 'musica eletronica']],
  ['dance', ['dance', 'eurodance']],
  ['disco', ['musica disco', 'disco music', 'discoteca']],
  ['chiptune', ['chiptune', '8 bits', '8 bit', '8bit', '8bits']],
  ['video game soundtrack', ['trilha de jogo', 'musica de jogo', 'videogame']],
  ['cinematic film score', ['trilha sonora', 'trilha de filme', 'cinematica', 'cinematico', 'cinematografica', 'cinematografico']],
  ['orchestral', ['orquestral', 'orquestra', 'sinfonica', 'sinfonico', 'orchestral']],
  ['classical', ['classica', 'classico', 'erudita', 'erudito', 'classical', 'musica classica']],
  ['solo piano', ['piano solo', 'so piano', 'so de piano', 'apenas piano', 'somente piano', 'solo piano']],
  ['ambient', ['ambient', 'musica ambiente', 'som ambiente']],
  ['new age', ['new age']],
  ['meditation music', ['meditacao', 'meditar', 'zen']],
  ['lullaby', ['cancao de ninar', 'musica de ninar', 'ninar', 'lullaby']],
  ['romantic ballad', ['balada romantica', 'romantic ballad']],
  ['ballad', ['ballad']],
  ['country', ['country']],
  ['folk', ['folk', 'folclorica', 'folclorico']],
  ['Celtic folk', ['celta', 'irlandesa']],
  ['flamenco', ['flamenco']],
  ['tango', ['tango']],
  ['salsa', ['salsa']],
  ['cumbia', ['cumbia']],
  ['bachata', ['bachata']],
  ['afrobeat', ['afrobeat', 'afrobeats']],
  ['ska', ['ska']],
  ['waltz', ['valsa', 'waltz']],
  ['bolero', ['bolero']],
  ['march', ['marcha', 'marchinha']],
  ['Christmas music', ['natal', 'natalina', 'natalino']],
  ['lounge', ['lounge']],
  ['chill-out', ['chill out', 'chillout']],
  ['acoustic', ['acustica', 'acustico', 'acoustic']],
]);
const CLIMAS = Object.freeze([
  ['calm', ['calma', 'calmo', 'tranquila', 'tranquilo', 'serena', 'sereno', 'calm']],
  ['gentle', ['suave', 'delicada', 'delicado', 'gentle']],
  ['relaxing', ['relaxante', 'relaxar', 'relaxada', 'relaxado', 'relaxing']],
  ['chill', ['chill', 'de boa']],
  ['peaceful', ['paz', 'pacifica', 'pacifico', 'peaceful']],
  ['soothing', ['para dormir', 'dormir', 'soothing']],
  ['focused', ['para estudar', 'estudar', 'para focar', 'foco', 'concentracao', 'concentrar', 'focused']],
  ['sad', ['triste', 'tristeza', 'sad']],
  ['melancholic', ['melancolica', 'melancolico', 'melancolia', 'melancholic']],
  ['nostalgic', ['nostalgica', 'nostalgico', 'nostalgia', 'saudade', 'saudosa', 'saudoso', 'nostalgic']],
  ['happy', ['alegre', 'feliz', 'alegria', 'happy']],
  ['upbeat', ['animada', 'animado', 'empolgante', 'contagiante', 'pra cima', 'para cima', 'upbeat']],
  ['energetic', ['energetica', 'energetico', 'agitada', 'agitado', 'energia', 'energetic']],
  ['high-energy', ['para treinar', 'para malhar', 'academia', 'treino']],
  ['danceable', ['dancante', 'para dancar', 'danceable']],
  ['groovy', ['gingado', 'gingada', 'groovy', 'com groove']],
  ['intense', ['intensa', 'intenso', 'intense']],
  ['dark', ['sombria', 'sombrio', 'escura', 'escuro', 'obscura', 'obscuro', 'dark']],
  ['mysterious', ['misteriosa', 'misterioso', 'misterio', 'mysterious']],
  ['epic', ['epica', 'epico', 'grandiosa', 'grandioso', 'epic']],
  ['heroic', ['heroica', 'heroico', 'heroic']],
  ['triumphant', ['triunfante', 'vitoriosa', 'vitorioso', 'triumphant']],
  ['majestic', ['majestosa', 'majestoso', 'majestic']],
  ['uplifting', ['inspiradora', 'inspirador', 'motivacional', 'motivadora', 'motivador', 'esperancosa', 'esperancoso', 'uplifting']],
  ['romantic', ['romantica', 'romantico', 'romance', 'apaixonada', 'apaixonado', 'romantic']],
  ['dreamy', ['sonhadora', 'sonhador', 'onirica', 'onirico', 'dreamy']],
  ['ethereal', ['eterea', 'etereo', 'ethereal']],
  ['tense', ['tensa', 'tenso', 'tensao', 'suspense', 'tense']],
  ['eerie', ['assustadora', 'assustador', 'terror', 'sinistra', 'sinistro', 'eerie']],
  ['aggressive', ['agressiva', 'agressivo', 'raivosa', 'raivoso', 'aggressive']],
  ['heavy', ['pesada', 'pesado', 'heavy']],
  ['playful', ['divertida', 'divertido', 'brincalhona', 'brincalhao', 'engracada', 'engracado', 'playful']],
  ['festive', ['festiva', 'festivo', 'festa', 'festive']],
  ['dramatic', ['dramatica', 'dramatico', 'drama', 'dramatic']],
  ['solemn', ['solene', 'solemn']],
  ['cute', ['fofa', 'fofo', 'fofinha', 'fofinho', 'cute']],
  ['warm', ['aconchegante', 'quentinha', 'quentinho', 'warm']],
]);
// sem um número de bpm, só a palavra (uma só: "começa lenta e fica rápida" fica no texto da pessoa)
const ANDAMENTOS = Object.freeze([
  ['fast', ['rapida', 'rapido', 'acelerada', 'acelerado', 'veloz', 'fast']],
  ['slow', ['lenta', 'lento', 'devagar', 'arrastada', 'arrastado', 'slow']],
  ['moderate', ['andamento medio', 'moderada', 'moderado', 'moderate']],
]);
const INSTRUMENTOS = Object.freeze([
  ['Rhodes piano', ['rhodes', 'rhodes piano', 'fender rhodes']],
  ['electric piano', ['piano eletrico', 'electric piano']],
  ['grand piano', ['piano de cauda', 'grand piano']],
  ['piano', ['piano', 'pianinho', 'pianos']],
  ['keyboard', ['teclado', 'teclados', 'keyboard']],
  ['Hammond organ', ['hammond', 'orgao hammond', 'hammond organ']],
  ['organ', ['orgao', 'organ']],
  ['synthesizer', ['sintetizador', 'sintetizadores', 'sintetizado', 'synthesizer']],
  ['synth pads', ['pad', 'pads', 'synth pads']],
  ['nylon-string guitar', ['violao de nylon', 'violao nylon', 'violao classico']],
  ['acoustic guitar', ['violao', 'violaozinho', 'violao acustico', 'violao de aco', 'guitarra acustica', 'acoustic guitar']],
  ['distorted electric guitar', ['guitarra distorcida', 'guitarra com distorcao']],
  ['electric guitar', ['guitarra', 'guitarra eletrica', 'electric guitar']],
  ['guitar', ['guitar']],
  ['upright bass', ['contrabaixo acustico', 'baixo acustico', 'baixo de pau', 'upright bass']],
  ['bass', ['baixo', 'baixo eletrico', 'contrabaixo', 'linha de baixo', 'bass']],
  ['808 bass', ['808', 'tr 808']],
  ['drums', ['bateria', 'drums']],
  ['brushed drums', ['vassourinha', 'vassourinhas', 'bateria com vassourinha', 'brushed drums']],
  ['drum machine', ['bateria eletronica', 'drum machine']],
  ['percussion', ['percussao', 'percussiva', 'percussivo', 'percussion']],
  ['pandeiro', ['pandeiro', 'pandeirinho']],
  ['surdo', ['surdo']],
  ['tamborim', ['tamborim']],
  ['cuíca', ['cuica']],
  ['agogô', ['agogo']],
  ['zabumba', ['zabumba']],
  ['triangle', ['triangulo', 'triangle']],
  ['berimbau', ['berimbau']],
  ['atabaque', ['atabaque', 'atabaques']],
  ['congas', ['conga', 'congas', 'tumbadora']],
  ['bongos', ['bongo', 'bongos']],
  ['cajón', ['cajon']],
  ['shaker', ['chocalho', 'ganza', 'shaker']],
  ['hand claps', ['palmas', 'hand claps']],
  ['tabla', ['tabla']],
  ['timpani', ['timpano', 'timpanos', 'timpani']],
  ['cavaquinho', ['cavaquinho', 'cavaco']],
  ['ukulele', ['ukulele']],
  ['viola caipira (Brazilian ten-string guitar)', ['viola caipira', 'viola de dez cordas', 'viola sertaneja']],
  ['mandolin', ['bandolim', 'mandolin']],
  ['banjo', ['banjo']],
  ['harp', ['harpa', 'harp']],
  ['violin', ['violino', 'violinos', 'violin']],
  ['rabeca (Brazilian fiddle)', ['rabeca']],
  ['cello', ['violoncelo', 'violoncelos', 'cello']],
  ['string section', ['cordas', 'naipe de cordas', 'orquestra de cordas', 'quarteto de cordas', 'string section']],
  ['flute', ['flauta', 'flautas', 'flute']],
  ['recorder', ['flauta doce', 'recorder']],
  ['pan flute', ['flauta de pa', 'flauta de pan', 'pan flute']],
  ['saxophone', ['saxofone', 'sax', 'saxophone']],
  ['trumpet', ['trompete', 'pistom', 'trumpet']],
  ['trombone', ['trombone']],
  ['clarinet', ['clarinete', 'clarinet']],
  ['oboe', ['oboe']],
  ['French horn', ['trompa', 'french horn']],
  ['tuba', ['tuba']],
  ['brass section', ['metais', 'naipe de metais', 'brass section']],
  ['harmonica', ['gaita de boca', 'harmonica']],
  ['bagpipes', ['gaita de fole', 'bagpipes']],
  ['accordion', ['sanfona', 'acordeon', 'acordeao', 'gaita ponto', 'gaita gaucha', 'accordion']],
  ['bells', ['sino', 'sinos', 'sininho', 'sininhos', 'bells']],
  ['wind chimes', ['sinos de vento', 'mensageiro dos ventos', 'wind chimes']],
  ['music box', ['caixinha de musica', 'music box']],
  ['xylophone', ['xilofone', 'xylophone']],
  ['marimba', ['marimba']],
  ['vibraphone', ['vibrafone', 'vibraphone']],
  ['glockenspiel', ['glockenspiel', 'metalofone']],
  ['celesta', ['celesta']],
  ['kalimba', ['kalimba']],
  ['steel drums', ['steel drums']],
  ['sitar', ['sitar']],
  ['koto', ['koto']],
  ['didgeridoo', ['didgeridoo']],
]);
const TEXTURAS = Object.freeze([
  ['vinyl crackle', ['vinil', 'disco de vinil', 'chiado de vinil', 'chiado do vinil', 'chiado', 'vinyl crackle']],
  ['tape hiss', ['fita cassete', 'cassete', 'k7', 'tape hiss']],
  ['rain', ['chuva', 'chuvinha', 'barulho de chuva', 'som de chuva', 'rain']],
  ['thunder', ['trovao', 'trovoes', 'trovoada', 'thunder']],
  ['ocean waves', ['ondas', 'mar', 'ondas do mar', 'ocean waves']],
  ['birdsong', ['passaros', 'passarinhos', 'canto de passaros', 'birdsong']],
  ['crackling fire', ['fogueira', 'lareira', 'fogo crepitando', 'crackling fire']],
  ['wind', ['vento', 'ventania', 'wind']],
  ['forest ambience', ['floresta', 'mata', 'forest ambience']],
  ['city ambience', ['barulho da cidade', 'sons da cidade', 'city ambience']],
]);
// as partes na ordem de uma música (a ordem do texto não diz a da música: "refrão forte e introdução calma")
const PARTES = Object.freeze([
  ['Intro', ['introducao', 'intro', 'abertura']],
  ['Verse', ['verso', 'versos', 'estrofe', 'estrofes', 'verse']],
  ['Pre-Chorus', ['pre refrao', 'pre chorus']],
  ['Chorus', ['refrao', 'refroes', 'chorus']],
  ['Build-up', ['build up', 'buildup', 'subida', 'crescendo']],
  ['Drop', ['drop']],
  ['Bridge', ['ponte', 'bridge']],
  ['Solo', ['solo', 'solos']],
  ['Breakdown', ['breakdown']],
  ['Outro', ['final', 'encerramento', 'fade out', 'fadeout']],
]);
const FORMAS = Object.freeze([['seamless loop', ['loop', 'em loop', 'looping', 'loopavel', 'seamless loop', 'base que repete', 'base para repetir', 'beat para repetir']]]);
const BALANCOS = Object.freeze([
  ['swing', ['swing', 'suingue', 'suingado', 'suingada', 'com balanco', 'balancado', 'balancada', 'shuffle']],
  ['straight', ['ritmo reto', 'straight']],
]);
// o que parece um instrumento ou uma parte e não é: "volume baixo", "no final das contas", "cordas vocais"
const IGNORAR = Object.freeze([[null, [
  'volume baixo', 'som baixo', 'bem baixo', 'mais baixo', 'muito baixo', 'para baixo', 'pra baixo', 'em baixo', 'tom baixo',
  'baixo volume', 'de cima a baixo', 'de cima para baixo', 'final das contas', 'no final das contas', 'cordas vocais',
  'bateria do celular', 'bateria fraca',
]]]);
const TABELAS = Object.freeze([
  ['genero', GENEROS], ['clima', CLIMAS], ['andamento', ANDAMENTOS], ['instrumento', INSTRUMENTOS], ['textura', TEXTURAS],
  ['parte', PARTES], ['forma', FORMAS], ['balanco', BALANCOS], ['ignorar', IGNORAR],
]);
// "sem bateria", "nada triste", "não quero eletrônica" (até duas palavras de enchimento entre os dois)
const NEGA = new Set(['sem', 'nem', 'nao', 'nada', 'nunca', 'zero', 'evite', 'evitar', 'exceto', 'without', 'not', 'never', 'avoid', 'except']);
const ENCHE = new Set(['a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos', 'muito', 'muita', 'muitos', 'muitas',
  'tanto', 'tanta', 'tao', 'quero', 'ter', 'tenha', 'tem', 'usar', 'use', 'coloque', 'coloca', 'bota', 'the', 'any', 'too', 'some']);
// "sem bateria e baixo", "sem bateria, baixo ou piano": a negação continua por uma lista do mesmo tipo
const LIGA = new Set(['e', 'ou', 'nem', 'and', 'or', 'nor']);
const NEGA_EM_LISTA = new Set(['instrumento', 'textura', 'parte']);
// um número de duração ("20 segundos", "2 min") perto de uma parte é o tamanho dela, não o da música
const DURACAO_NO_TEXTO = /(?:^| )(?:\d{1,4}(?:\.\d{1,3})?|meio|um|uma|dois|duas|tres|quatro|cinco|dez|quinze|vinte|trinta|quarenta|cinquenta|sessenta) ?(?:s|seg|segs|segundos?|sec|secs|seconds?|min|mins|minutos?|minutes?)(?= |$)/;
// a duração já escrita em inglês ("a 30-second beat", "2 minutes"): o bloco não repete
const DURACAO_EM_INGLES = /(?:^| )\d{1,4}(?:\.\d{1,3})? ?(?:second|seconds|sec|secs|minute|minutes|mins?)(?= |$)/;
const MIN_DURACAO = 20; // menos que isso é quase sempre o tamanho de uma parte ("4 segundos de silêncio")
const MAX_WAV_SEGUNDOS = 300; // 48 kHz, 16 bits, estéreo: uns 11 MB por minuto; 5 minutos cabem com folga em MAX_AUDIO

/** O termo sem acento, minúsculo e sem espaços: "Lo-fi hip hop" -> "lofihiphop". */
function compacto(termo) {
  return require('../site/publico/descricao-nucleo').normalizar(termo, 200).replace(/ /g, '');
}

/** Os itens das listas no texto normalizado, sem sobreposição (o mais longo ganha), na ordem do texto, com a negação. */
function achados(norm) {
  const s = ` ${norm} `;
  const todos = [];
  for (const [tipo, tabela] of TABELAS) {
    for (const [termo, apelidos] of tabela) {
      for (const a of apelidos) {
        const alvo = ` ${a} `;
        // "mesmo": o apelido é o próprio termo escrito junto ou separado ("lofi hip hop" e "lo-fi hip hop")
        const mesmo = typeof termo === 'string' && a.replace(/ /g, '') === compacto(termo);
        for (let i = s.indexOf(alvo); i !== -1; i = s.indexOf(alvo, i + 1)) todos.push({ tipo, termo, mesmo, ini: i + 1, fim: i + 1 + a.length });
      }
    }
  }
  // o mais longo primeiro: "piano elétrico" ganha de "piano", "hard rock" de "rock", "volume baixo" de "baixo"
  todos.sort((x, y) => (y.fim - y.ini) - (x.fim - x.ini) || x.ini - y.ini);
  const aceitos = [];
  for (const m of todos) if (!aceitos.some((o) => m.ini < o.fim && o.ini < m.fim)) aceitos.push(m);
  aceitos.sort((x, y) => x.ini - y.ini);
  let anterior = null;
  for (const m of aceitos) {
    const antes = s.slice(0, m.ini).trim().split(' ');
    let k = antes.length - 1;
    for (let pulos = 0; k >= 0 && pulos < 2 && ENCHE.has(antes[k]); pulos++) k--;
    m.negado = k >= 0 && NEGA.has(antes[k]);
    if (!m.negado && anterior && anterior.negado && NEGA_EM_LISTA.has(m.tipo) && NEGA_EM_LISTA.has(anterior.tipo)) {
      const meio = s.slice(anterior.fim, m.ini).trim();
      m.negado = meio === '' || meio.split(' ').every((p) => LIGA.has(p) || ENCHE.has(p));
    }
    if (m.tipo !== 'ignorar') anterior = m;
  }
  return aceitos.filter((m) => m.tipo !== 'ignorar');
}

/** "2 minutes", "1 minute 30 seconds", "45 seconds" */
function duracaoEmIngles(segundos) {
  const t = Math.round(segundos);
  if (t < 60) return `${t} seconds`;
  const m = Math.floor(t / 60);
  const r = t % 60;
  const min = `${m} minute${m === 1 ? '' : 's'}`;
  return r ? `${min} ${r} seconds` : min;
}

/**
 * O bloco em inglês que vai depois da descrição: só o que o texto ainda não diz com as mesmas palavras. A duração só
 * vale para a música inteira (o trecho tem sempre 30 s); em WAV, uma música longa demais é recusada antes de pedir
 * (passaria de MAX_AUDIO, e o Google cobraria uma música que não daria para gravar).
 * @returns {{ linhas: string[], avisos: string[] }}
 */
function blocoDoPedido(texto, { tipo = 'completa', formato = 'mp3' } = {}) {
  const D = require('../site/publico/descricao-nucleo');
  const norm = D.normalizar(texto, MAX_DESCRICAO);
  const ms = achados(norm);
  const s = ` ${norm} `;
  // já dito: o termo inteiro aparece no texto com as mesmas palavras, ou o texto o escreveu junto ("lofi hip hop")
  const dito = (termo) => s.includes(` ${D.normalizar(termo, 200)} `) || ms.some((m) => m.termo === termo && m.mesmo);
  const termos = (t, negado) => [...new Set(ms.filter((m) => m.tipo === t && m.negado === negado).map((m) => m.termo))];
  const novos = (lista) => lista.filter((x) => !dito(x));
  const linhas = [];
  const avisos = [];
  const add = (rotulo, lista) => { if (lista.length) linhas.push(`${rotulo}: ${lista.join(', ')}`); };

  add('Genre', novos(termos('genero', false)));
  add('Mood', novos(termos('clima', false)));
  const bpm = D.lerBpm(norm);
  if (bpm !== null) {
    if (bpm >= 30 && bpm <= 300 && !dito(`${bpm} bpm`)) linhas.push(`Tempo: ${bpm} BPM`);
  } else {
    const andamento = termos('andamento', false);
    if (andamento.length === 1) add('Tempo', novos(andamento));
  }
  const tom = D.lerTom(texto, norm, MAX_DESCRICAO);
  if (tom) {
    const k = `${tom.tom}${tom.escala === 'maior' ? ' major' : tom.escala === 'menor' ? ' minor' : ''}`;
    // uma letra só ("em E") sempre vai: o "e" do texto não quer dizer que o tom já está dito em inglês
    if (!tom.escala || !dito(k)) linhas.push(`Key: ${k}`);
  }
  const balanco = ms.filter((m) => m.tipo === 'balanco');
  if (balanco.length) {
    const reto = balanco.some((m) => m.termo === 'straight' || m.negado);
    if (!dito(reto ? 'straight' : 'swing')) linhas.push(reto ? 'Feel: straight, no swing' : 'Feel: swing');
  }
  add('Instruments', novos(termos('instrumento', false)));
  add('Sound textures', novos(termos('textura', false)));
  const partes = ms.filter((m) => m.tipo === 'parte');
  add('Leave out', novos([...termos('instrumento', true), ...termos('textura', true), ...termos('parte', true).map((p) => p.toLowerCase())]));
  if (ms.some((m) => m.tipo === 'forma' && !m.negado)) {
    if (!dito('seamless loop')) linhas.push('Structure: seamless loop, with no intro and no ending');
  } else {
    const pedidas = new Set(partes.filter((m) => !m.negado).map((m) => m.termo));
    add('Sections', PARTES.map(([p]) => p).filter((p) => pedidas.has(p) && !dito(p)).map((p) => `[${p}]`));
  }

  const segundos = D.lerSegundos(norm);
  const daParte = partes.some((m) => DURACAO_NO_TEXTO.test(s.slice(Math.max(0, m.ini - 30), m.fim + 30)));
  if (segundos !== null && !daParte && segundos >= MIN_DURACAO) {
    if (tipo === 'trecho') {
      if (Math.abs(segundos - 30) > 2) avisos.push('o trecho tem sempre 30 s: para outro tamanho, peça a música inteira.');
    } else {
      if (formato === 'wav' && segundos > MAX_WAV_SEGUNDOS) {
        throw new Error(`em WAV, a música inteira cabe até ${MAX_WAV_SEGUNDOS / 60} minutos aqui (o arquivo passaria de ${MAX_AUDIO / 1048576} MB): peça em MP3, que é o padrão, ou uma música mais curta.`);
      }
      if (segundos > 6 * 60) avisos.push(`a Lyria 3.5 faz músicas de alguns minutos: uma de ${tempo(segundos)} pode sair mais curta.`);
      if (!DURACAO_EM_INGLES.test(norm)) linhas.push(`Length: about ${duracaoEmIngles(segundos)}`);
    }
  }
  return { linhas, avisos };
}

function limparTexto(t, max) {
  let s = t.replace(/\r\n?/g, '\n').replace(INVISIVEIS, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const letras = Array.from(s);
  if (letras.length > max) s = letras.slice(0, max).join('').trim();
  return { texto: s, cortado: letras.length > max };
}

/**
 * A descrição (da pessoa ou da IA) pronta para a Lyria: limpa, no máximo MAX_DESCRICAO caracteres, seguida do bloco em
 * inglês (v0.95.0, blocoDoPedido) e sempre terminando com "Instrumental only, no vocals.". O plano (tipo e formato)
 * decide a duração: o trecho tem sempre 30 s. @returns {{ prompt: string, avisos: string[], acrescimo: string }}
 * acrescimo: o bloco numa linha, para a pergunta mostrar o que vai junto
 */
function promptInstrumental(descricao, plano = {}) {
  const { texto, cortado } = limparTexto(comoTexto(descricao), MAX_DESCRICAO);
  if (!texto) throw new Error('descreva a música (ex.: "lofi calmo com piano elétrico e chuva, 80 bpm, em ré menor").');
  const avisos = [];
  if (cortado) avisos.push(`a descrição passou de ${MAX_DESCRICAO} caracteres: mandei só o começo.`);
  if (PEDE_VOZ.test(texto.replace(SEM_VOZ, ' '))) avisos.push('aqui a música com IA é só instrumental: sai sem voz e sem letra.');
  // o fim "Instrumental only, no vocals." escrito pela pessoa (ou pela IA) sai daqui e volta uma vez só, no fim
  const fim = texto.toLowerCase().endsWith(INSTRUMENTAL.toLowerCase());
  const corpo = fim ? texto.slice(0, texto.length - INSTRUMENTAL.length).trim() : texto;
  const bloco = blocoDoPedido(corpo || texto, plano);
  avisos.push(...bloco.avisos);
  const partes = [corpo, bloco.linhas.join('\n')].filter(Boolean);
  const prompt = fim && !bloco.linhas.length ? texto : `${partes.join('\n\n')}\n\n${INSTRUMENTAL}`;
  return { prompt, avisos, acrescimo: bloco.linhas.join('; ') };
}

/** O corpo do pedido: o modelo, o texto e, no WAV, o formato da resposta. */
function corpoDoPedido(prompt, plano) {
  const corpo = { model: plano.modelo, input: prompt };
  if (plano.formato === 'wav') corpo.response_format = { type: 'audio', mime_type: 'audio/wav' };
  return corpo;
}

/**
 * O áudio e o texto da resposta: os blocos de "steps" (model_output), o formato antigo ("outputs") e as
 * propriedades de conveniência ("output_audio", "output_text"). Vale o último bloco de áudio (como no exemplo
 * oficial). @returns {{ audio: string|null, texto: string }} o áudio em base64
 */
function extrairAudio(dados) {
  const audios = [];
  const textos = [];
  const blocos = (lista) => {
    if (!Array.isArray(lista)) return;
    for (const b of lista.slice(0, 500)) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'audio' && typeof b.data === 'string' && b.data) audios.push(b.data);
      else if (b.type === 'text' && typeof b.text === 'string') textos.push(b.text);
    }
  };
  if (dados && typeof dados === 'object' && !Array.isArray(dados)) {
    if (Array.isArray(dados.steps)) {
      for (const p of dados.steps.slice(0, 500)) if (p && typeof p === 'object' && p.type === 'model_output') blocos(p.content);
    }
    if (!audios.length) blocos(dados.outputs);
    const conv = dados.output_audio;
    if (!audios.length && conv && typeof conv === 'object' && typeof conv.data === 'string' && conv.data) audios.push(conv.data);
    if (!textos.length && typeof dados.output_text === 'string') textos.push(dados.output_text);
  }
  return { audio: audios.length ? audios[audios.length - 1] : null, texto: textos.join('\n\n') };
}

/** 'wav' | 'mp3' pelos primeiros bytes (RIFF....WAVE; ID3 ou o sincronismo de um quadro MPEG), ou null. */
function tipoDoAudio(b) {
  if (!b || b.length < 12) return null;
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') return 'wav';
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) return 'mp3';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0 && (b[2] & 0xf0) !== 0xf0) return 'mp3';
  return null;
}

/** A duração de um WAV pelo cabeçalho (bytes por segundo do "fmt " e o tamanho do "data"), ou null. */
function duracaoDoWav(b) {
  if (tipoDoAudio(b) !== 'wav') return null;
  let i = 12;
  let porSegundo = 0;
  let dados = -1;
  for (let voltas = 0; i + 8 <= b.length && voltas < 64; voltas++) {
    const id = b.toString('latin1', i, i + 4);
    const tam = b.readUInt32LE(i + 4);
    if (id === 'fmt ' && i + 20 <= b.length) porSegundo = b.readUInt32LE(i + 16);
    if (id === 'data') { dados = Math.min(tam, b.length - (i + 8)); break; }
    i += 8 + tam + (tam & 1);
  }
  return porSegundo > 0 && dados >= 0 ? dados / porSegundo : null;
}

// MPEG Layer III: kbps por índice (MPEG-1 e MPEG-2/2.5) e a taxa por versão (bits 11 = 1, 10 = 2, 00 = 2.5)
const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const TAXAS_MPEG = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** A duração de um MP3 contando os quadros (vale para taxa fixa e variável), ou null se não achar quadros. */
function duracaoDoMp3(b) {
  if (!b || b.length < 4) return null;
  let i = 0;
  if (b.length >= 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const tam = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    i = 10 + tam + ((b[5] & 0x10) ? 10 : 0);
  }
  const limiteDaBusca = i + 8192; // depois da etiqueta pode haver enchimento até o primeiro quadro
  let amostras = 0;
  let taxa = 0;
  let quadros = 0;
  while (i + 4 <= b.length && quadros < 500000) {
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) {
      if (quadros === 0 && i < limiteDaBusca) { i++; continue; }
      break;
    }
    const versao = (b[i + 1] >> 3) & 3;
    const camada = (b[i + 1] >> 1) & 3;
    const bi = (b[i + 2] >> 4) & 15;
    const ti = (b[i + 2] >> 2) & 3;
    if (versao === 1 || camada !== 1 || bi === 0 || bi === 15 || ti === 3) {
      if (quadros === 0 && i < limiteDaBusca) { i++; continue; }
      break;
    }
    const t = TAXAS_MPEG[versao][ti];
    const porQuadro = versao === 3 ? 1152 : 576;
    const kbps = (versao === 3 ? KBPS_V1 : KBPS_V2)[bi];
    amostras += porQuadro;
    taxa = t;
    quadros++;
    i += Math.floor(((porQuadro / 8) * kbps * 1000) / t) + ((b[i + 2] >> 1) & 1);
  }
  return quadros >= 2 && taxa ? amostras / taxa : null;
}

/** "2:05" */
function tempo(segundos) {
  const s = Math.round(segundos);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** O texto da Lyria (a estrutura da música): limpo e curto; é de fora, quem mostra marca como dados. */
function limparEstrutura(texto) {
  const { texto: t, cortado } = limparTexto(comoTexto(texto), MAX_ESTRUTURA);
  return cortado ? `${t} …` : t;
}

/** Lê o corpo contando os bytes; passou do limite, para e corta a conexão. @returns {Promise<Buffer|null>} */
async function lerComLimite(resposta, limite, controle) {
  const cab = resposta.headers && typeof resposta.headers.get === 'function' ? resposta.headers.get('content-length') : null;
  const declarado = cab === null || cab === undefined ? NaN : Number(cab);
  if (Number.isFinite(declarado) && declarado > limite) { controle.abort(); return null; }
  if (!resposta.body || typeof resposta.body.getReader !== 'function') {
    const t = await resposta.text();
    return Buffer.byteLength(t) > limite ? null : Buffer.from(t);
  }
  const leitor = resposta.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      try { await leitor.cancel(); } catch { /* a conexão já caiu */ }
      controle.abort();
      return null;
    }
    partes.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(partes, total);
}

function erroDeRede(e, { signal, prazoMs }) {
  if (signal && signal.aborted) return new Error(`Parado por você. ${TALVEZ_COBRADO}`, { cause: e });
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
    const prazo = prazoMs >= 60000 ? `${Math.round(prazoMs / 60000)} minutos` : `${Math.max(1, Math.round(prazoMs / 1000))} segundos`;
    return new Error(`A música passou de ${prazo} e a espera parou. ${TALVEZ_COBRADO}`, { cause: e });
  }
  if (require('../tools/mediaTools').conexaoEsgotada(e)) {
    return new Error(`O Google demorou demais para responder e a conexão caiu antes de a música chegar. ${TALVEZ_COBRADO} ` +
      'Para testar a ideia mais rápido, peça um trecho (30 s).', { cause: e });
  }
  const { mascararSegredos } = require('../securityScan');
  const msg = e && typeof e.message === 'string' ? e.message : 'erro de rede';
  const GE = require('../site/publico/gemini-erros-nucleo');
  return new Error(`Não foi possível conectar à API de música: ${mascararSegredos(GE.limpar(GE.semChaves(msg), 300))}`, { cause: e });
}

function erroHttp(status, dados, plano) {
  const GE = require('../site/publico/gemini-erros-nucleo');
  const { mascararSegredos } = require('../securityScan');
  const lido = GE.lerErro({ status, corpo: dados });
  const err = dados && typeof dados === 'object' ? dados.error : null;
  const detalhe = err && typeof err === 'object' && typeof err.message === 'string' ? err.message : 'sem detalhe fornecido';
  const disponivel = `Confira se o modelo ${plano.modelo} está disponível para sua chave e região.`;
  const filtro = 'Se a descrição citava um artista, uma música conhecida ou pedia voz, o filtro do Google barra: descreva o estilo com outras palavras.';
  const explicacao = lido.tipo === 'sem-cota'
    ? `A música com IA (${plano.nome}) só funciona no plano pago do Gemini, com o faturamento ativo no projeto da chave.`
    : lido.tipo === 'outro' ? `${disponivel} ${filtro}` : `${GE.textoParaPessoa(lido, { comOriginal: false })} ${disponivel}`;
  const erro = new Error(`A API Gemini respondeu HTTP ${status}. ${mascararSegredos(GE.limpar(GE.semChaves(detalhe), 600))} ${explicacao}`);
  erro.status = status;
  erro.motivoGoogle = lido.tipo;
  return erro;
}

/**
 * Pede o instrumental à Lyria e grava o arquivo NOVO. Não pergunta nada: quem chama já perguntou (com o preço).
 * @param {object} o
 * @param {string} o.descricao   o que tocar (gênero, instrumentos, andamento, tom, clima, estrutura)
 * @param {'completa'|'trecho'} [o.tipo]
 * @param {boolean} [o.wav]      WAV em vez de MP3 (só na Lyria 3.5)
 * @param {string} [o.nome]      o nome do arquivo (sem ele, a descrição)
 * @param {string} [o.saida]     a pasta que a pessoa escolheu no terminal (conferida e criada por pastaDeSaida, só
 *                               depois da chave); sem ela, <raiz>/musicas
 * @param {AbortSignal} [o.signal]
 * @returns {Promise<{ arquivo: string, formato: string, bytes: number, segundos: number|null, modelo: string,
 *   nome: string, preco: number, estrutura: string, avisos: string[] }>}
 */
async function gerar({ descricao, tipo, wav, nome, saida, raiz = process.cwd(), signal, fetchImpl = global.fetch, prazoMs = PRAZO_MS, chave } = {}) {
  const plano = MM.planoDaMusica({ tipo, wav });
  const { prompt, avisos } = promptInstrumental(descricao, plano);
  avisos.push(...plano.avisos);
  const apiKey = chave !== undefined ? chave : require('../config').loadConfig().apiKey;
  if (!apiKey) throw new Error('Configure a chave do Gemini primeiro: gemini-code config set-key');
  if (typeof fetchImpl !== 'function') throw new Error('A API fetch não está disponível neste Node.js.');
  if (signal && signal.aborted) throw new Error('Parado antes de pedir a música ao Google; nada foi cobrado.');
  const arquivos = require('./arquivos');
  const d = saida !== undefined ? arquivos.pastaDeSaida(saida) : arquivos.pastaDasMusicas(raiz);

  const controle = new AbortController();
  const sinais = [AbortSignal.timeout(prazoMs), controle.signal];
  if (signal) sinais.push(signal);
  let resposta;
  let corpo;
  try {
    resposta = await fetchImpl(`${require('../tools/mediaTools').API_BASE}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Api-Revision': REVISAO_DA_API, 'x-goog-api-key': apiKey },
      body: JSON.stringify(corpoDoPedido(prompt, plano)),
      redirect: 'error',
      signal: AbortSignal.any(sinais),
    });
    corpo = await lerComLimite(resposta, MAX_RESPOSTA, controle);
  } catch (e) {
    throw erroDeRede(e, { signal, prazoMs });
  }
  if (!corpo) throw new Error(`A resposta passou de ${Math.round(MAX_RESPOSTA / 1048576)} MB e foi cortada; nada foi gravado. ${TALVEZ_COBRADO}`);
  let dados;
  try { dados = JSON.parse(corpo.toString('utf8')); } catch { dados = null; }
  if (!resposta.ok) throw erroHttp(resposta.status, dados, plano);
  if (!dados || typeof dados !== 'object') throw new Error(`A API de música devolveu uma resposta que não é JSON; nada foi gravado. ${TALVEZ_COBRADO}`);
  const status = typeof dados.status === 'string' ? dados.status.toLowerCase().replace(/[^a-z_-]/g, '').slice(0, 30) : '';
  if (status && !['completed', 'succeeded'].includes(status)) throw new Error(`A Lyria terminou com o status "${status}"; nada foi gravado.`);

  const { audio, texto } = extrairAudio(dados);
  if (!audio) {
    throw new Error('A resposta veio sem áudio; nada foi gravado. Se a descrição citava um artista, uma música conhecida ou pedia voz, ' +
      'o filtro do Google pode ter barrado: descreva o estilo com outras palavras.');
  }
  if (audio.length > MAX_BASE64) throw new Error(`O áudio passou de ${MAX_AUDIO / 1048576} MB; nada foi gravado.`);
  const bytes = Buffer.from(audio, 'base64');
  const formato = tipoDoAudio(bytes);
  if (!formato) throw new Error('O que veio não é um MP3 nem um WAV; nada foi gravado.');
  if (formato !== plano.formato) avisos.push(`pedi ${plano.formato.toUpperCase()} e veio ${formato.toUpperCase()}: gravei como veio.`);
  const segundos = formato === 'wav' ? duracaoDoWav(bytes) : duracaoDoMp3(bytes);
  const [arquivo] = arquivos.gravarNovos(d, arquivos.nomeDeArquivo(comoTexto(nome) || comoTexto(descricao)), [[`.${formato}`, bytes]]);
  require('../midiaGerada').registrar([arquivo]);
  return { arquivo, formato, bytes: bytes.length, segundos, modelo: plano.modelo, nome: plano.nome, preco: plano.preco, estrutura: limparEstrutura(texto), avisos };
}

module.exports = {
  INSTRUMENTAL, REVISAO_DA_API, MAX_DESCRICAO, MAX_AUDIO, MAX_WAV_SEGUNDOS, PRAZO_MS, TALVEZ_COBRADO, TABELAS,
  promptInstrumental, blocoDoPedido, corpoDoPedido, extrairAudio, tipoDoAudio, duracaoDoWav, duracaoDoMp3, tempo, limparEstrutura, lerComLimite, gerar,
};
