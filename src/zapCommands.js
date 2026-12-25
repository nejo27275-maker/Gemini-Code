// src/zapCommands.js (v0.104.0) — "gemini-code zap ...": o modo zap (a IA responde o seu WhatsApp por você).
// Usa a biblioteca Baileys, que NÃO é oficial: o WhatsApp pode bloquear o número que usa programa não oficial.
'use strict';

const fs = require('fs');
const path = require('path');
const R = require('./zap/regras');

const L = (nivel, texto) => ({ nivel, texto });
const ok = (...linhas) => ({ linhas, codigo: 0 });
const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });

const ALERTA = 'Atenção: o modo zap usa a biblioteca Baileys, que não é oficial do WhatsApp. O WhatsApp pode bloquear o número que usa programa não oficial. Use por sua conta e, se der, num número que você pode perder.';

const AJUDA = [
  'Uso: gemini-code zap instalar                 instala a biblioteca do WhatsApp (Baileys, não oficial; pergunta antes)',
  '     gemini-code zap conectar --numero 55DDDNUMERO   conecta (na 1ª vez mostra o código de pareamento) e fica respondendo',
  '     gemini-code zap ligar | desligar          liga ou desliga as respostas (vale na hora, até com o "conectar" rodando)',
  '     gemini-code zap status                    as regras e se o aparelho está conectado',
  '     gemini-code zap permitir NUMERO           põe na lista de permitidos   (zap modo so-permitidos: só eles recebem)',
  '     gemini-code zap bloquear NUMERO           nunca responde esse número   (zap tirar NUMERO tira das duas listas)',
  '     gemini-code zap modo todos|so-permitidos  quem recebe resposta (padrão: todos, menos os bloqueados)',
  '     gemini-code zap grupos on|off             responder em grupos (padrão: off)',
  '     gemini-code zap aviso on|off ["texto"]    o aviso no começo da resposta (padrão: on, "🤖 Resposta automática:")',
  '     gemini-code zap pausa MINUTOS             quanto a IA fica quieta numa conversa depois que você responde (padrão: 30)',
  '     gemini-code zap limite N                  respostas por minuto no total (padrão: 6; por contato: 2)',
  '     gemini-code zap ferramentas on|off        imagem, música e modelo 3D nas respostas (padrão: on)',
  '     gemini-code zap historico [N]             o que foi enviado (as últimas N)',
  '     gemini-code zap sair                      desconecta este aparelho e apaga a sessão',
  `  ${ALERTA}`,
];

function onOff(v, nome) {
  if (v === 'on' || v === 'ligar' || v === 'sim') return true;
  if (v === 'off' || v === 'desligar' || v === 'nao' || v === 'não') return false;
  throw new Error(`use: gemini-code zap ${nome} on|off`);
}

function instalado(armazem) {
  try { require.resolve('@whiskeysockets/baileys', { paths: [armazem.P.lib] }); return true; } catch { return false; }
}

/** Instala a Baileys (versão fixa) em ~/.gemini-code/zap/lib, sem scripts de instalação. */
async function instalar(armazem, { perguntar, rodar, versao }) {
  const resposta = await perguntar(`${ALERTA}\nInstalar @whiskeysockets/baileys@${versao} em ${armazem.P.lib}? (s/N) `);
  if (!/^(s|sim|y|yes)$/i.test(String(resposta || '').trim())) return ok(L('dim', 'Nada instalado.'));
  armazem.garantirPasta(armazem.P.raiz);
  armazem.garantirPasta(armazem.P.lib);
  const pj = path.join(armazem.P.lib, 'package.json');
  if (!fs.existsSync(pj)) fs.writeFileSync(pj, '{ "name": "gemini-code-zap-lib", "private": true }\n', { mode: 0o600 });
  const r = await rodar('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--save-exact', `@whiskeysockets/baileys@${versao}`], { cwd: armazem.P.lib });
  if (r.codigo !== 0) return falha(`o npm não instalou (código ${r.codigo}). ${String(r.erro || '').slice(-300)}`);
  return ok(L('ok', 'Biblioteca do WhatsApp instalada.'), L('texto', 'Agora: gemini-code zap ligar e gemini-code zap conectar --numero 55DDDNUMERO'));
}

function rodarPadrao(cmd, args, { cwd }) {
  const { spawn } = require('child_process');
  const c = require('./programas').comoIniciar(cmd, args);
  return new Promise((ok2) => {
    let erro = '';
    const f = spawn(c.arquivo, c.args, { ...c.opcoes, cwd, stdio: ['ignore', 'inherit', 'pipe'], shell: false });
    f.stderr.on('data', (d) => { erro += d; if (erro.length > 20000) erro = erro.slice(-10000); });
    f.on('error', (e) => ok2({ codigo: 1, erro: e.message }));
    f.on('close', (codigo) => ok2({ codigo, erro }));
  });
}

/**
 * @param {string[]} rest os argumentos depois de "zap"
 * @param {object} [deps] { armazem, perguntar, rodar, versao } (para os testes)
 */
async function executar(rest = [], deps = {}) {
  const armazem = deps.armazem || require('./zap/armazem').criarArmazem();
  const [sub, ...a] = rest;
  try {
    switch (sub) {
      case undefined: case 'ajuda': case 'help': case '--help':
        return ok(...AJUDA.map((t) => L('texto', t)));
      case 'instalar':
        return await instalar(armazem, {
          perguntar: deps.perguntar || ((q) => require('./ui/prompt').ask(q)),
          rodar: deps.rodar || rodarPadrao,
          versao: deps.versao || require('./zap/servico').VERSAO_BAILEYS,
        });
      case 'ligar': case 'on': {
        armazem.mudarRegras((c) => ({ ...c, ligado: true }));
        return ok(L('ok', 'Modo zap ligado: a IA responde conforme as regras (gemini-code zap status).'),
          ...(armazem.temSessao() ? [] : [L('dim', 'Falta conectar o WhatsApp: gemini-code zap conectar --numero 55DDDNUMERO')]));
      }
      case 'desligar': case 'off':
        armazem.mudarRegras((c) => ({ ...c, ligado: false }));
        return ok(L('ok', 'Modo zap desligado: ninguém recebe resposta automática.'));
      case 'status': {
        const c = armazem.lerRegras();
        return ok(...R.descrever(c).map((t, i) => L(i === 0 ? (c.ligado ? 'ok' : 'aviso') : 'texto', t)),
          L('texto', `Biblioteca do WhatsApp: ${instalado(armazem) ? 'instalada' : 'não instalada (gemini-code zap instalar)'}`),
          L('texto', `Aparelho: ${armazem.temSessao() ? 'pareado (sessão guardada)' : 'não conectado'}`));
      }
      case 'permitir': case 'bloquear': case 'tirar': {
        const n = R.normalizarNumero(a.join(' '));
        if (!n) return falha(`diga o número com DDD: gemini-code zap ${sub} 11912345678`);
        const c = armazem.mudarRegras((r) => {
          const permitidos = r.permitidos.filter((x) => x !== n);
          const bloqueados = r.bloqueados.filter((x) => x !== n);
          if (sub === 'permitir') permitidos.push(n);
          if (sub === 'bloquear') bloqueados.push(n);
          return { ...r, permitidos, bloqueados };
        });
        const onde = sub === 'permitir' ? 'nos permitidos' : sub === 'bloquear' ? 'nos bloqueados' : 'fora das duas listas';
        return ok(L('ok', `${n} ${onde}.`), ...(sub === 'permitir' && c.modo === 'todos' ? [L('dim', 'No modo "todos" a lista de permitidos não muda nada; para só eles: gemini-code zap modo so-permitidos')] : []));
      }
      case 'modo': {
        if (!R.MODOS.includes(a[0])) return falha('use: gemini-code zap modo todos|so-permitidos');
        armazem.mudarRegras((c) => ({ ...c, modo: a[0] }));
        return ok(L('ok', a[0] === 'todos' ? 'Responde todos, menos os bloqueados.' : 'Responde só os permitidos.'));
      }
      case 'grupos':
        armazem.mudarRegras((c) => ({ ...c, grupos: onOff(a[0], 'grupos') }));
        return ok(L('ok', `Grupos: ${a[0] === 'on' ? 'responde (com o mesmo limite)' : 'não responde'}.`));
      case 'aviso': {
        const ligar = onOff(a[0], 'aviso');
        const texto = a.slice(1).join(' ');
        const c = armazem.mudarRegras((r) => ({ ...r, aviso: ligar, ...(texto ? { textoAviso: texto } : {}) }));
        return ok(L('ok', c.aviso ? `Aviso ligado: "${c.textoAviso}"` : 'Aviso desligado: a resposta vai sem dizer que é automática.'));
      }
      case 'pausa': {
        const n = Number(a[0]);
        if (!Number.isInteger(n) || n < R.LIMITES.pausaMinutos[0] || n > R.LIMITES.pausaMinutos[1]) return falha('use: gemini-code zap pausa MINUTOS (0 a 1440)');
        armazem.mudarRegras((c) => ({ ...c, pausaMinutos: n }));
        return ok(L('ok', n ? `Depois que você responde numa conversa, a IA fica quieta ali por ${n} min.` : 'Sem pausa: a IA responde mesmo depois de você (cuidado).'));
      }
      case 'limite': {
        const n = Number(a[0]);
        if (!Number.isInteger(n) || n < R.LIMITES.maxPorMinuto[0] || n > R.LIMITES.maxPorMinuto[1]) return falha('use: gemini-code zap limite N (1 a 30 respostas por minuto)');
        armazem.mudarRegras((c) => ({ ...c, maxPorMinuto: n }));
        return ok(L('ok', `No máximo ${n} respostas por minuto.`));
      }
      case 'ferramentas':
        armazem.mudarRegras((c) => ({ ...c, ferramentas: onOff(a[0], 'ferramentas') }));
        return ok(L('ok', `Ferramentas de criação: ${a[0] === 'on' ? 'ligadas (imagem, música, 3D)' : 'desligadas (só texto)'}.`),
          ...(a[0] === 'on' ? [L('dim', 'Imagem com IA gasta a cota da chave e só sai sem confirmação: gemini-code config set-confirmar-midia off')] : []));
      case 'historico': case 'histórico': {
        const h = armazem.historico(a[0]);
        if (!h.length) return ok(L('dim', 'Nada enviado ainda.'));
        return ok(...h.map((x) => L('texto', `${x.em.slice(0, 16).replace('T', ' ')}  ${x.para}: ${x.resposta.replace(/\s+/g, ' ').slice(0, 120)}${x.arquivos.length ? ` [+${x.arquivos.join(', ')}]` : ''}`)));
      }
      case 'sair': {
        if (!armazem.temSessao()) return ok(L('dim', 'Nenhum aparelho conectado.'));
        const resp = await (deps.perguntar || ((q) => require('./ui/prompt').ask(q)))('Desconectar e apagar a sessão do WhatsApp deste computador? (s/N) ');
        if (!/^(s|sim|y|yes)$/i.test(String(resp || '').trim())) return ok(L('dim', 'Nada mudou.'));
        armazem.apagarSessao();
        return ok(L('ok', 'Sessão apagada. No celular, confira em WhatsApp › Aparelhos conectados e remova "Gemini Code" se ainda aparecer.'));
      }
      default:
        return { linhas: [L('erro', `Subcomando desconhecido: ${String(sub).slice(0, 40)}`), ...AJUDA.map((t) => L('texto', t))], codigo: 1 };
    }
  } catch (e) {
    return falha(e && e.message ? e.message : String(e));
  }
}

/** "zap conectar": fica rodando até Ctrl+C. */
async function conectar(args, { saida, runOnce, armazem = require('./zap/armazem').criarArmazem(), cwd = process.cwd() } = {}) {
  let numero = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--numero' && i + 1 < args.length) numero = R.normalizarNumero(args[++i]);
    else throw new Error(`opção desconhecida: ${String(args[i]).slice(0, 40)} (use --numero 55DDDNUMERO)`);
  }
  const S = require('./zap/servico');
  const baileys = await S.carregarBaileys(armazem.P.lib);
  const pasta = path.join(cwd, 'zap-arquivos');
  fs.mkdirSync(pasta, { recursive: true });
  process.chdir(pasta); // as ferramentas de criação gravam aqui (dentro do "projeto" desta execução)
  saida.aviso(ALERTA);
  if (!armazem.lerRegras().ligado) saida.aviso('O modo zap está DESLIGADO: conecta, mas não responde ninguém até: gemini-code zap ligar');
  saida.dim(`Os arquivos criados (imagem, música, 3D) ficam em ${pasta}. Ctrl+C para parar.`);
  const serv = S.criarServico({ baileys, armazem, runOnce, pasta, numero, saida });
  await serv.conectar();
  await new Promise((fim) => {
    const sair = () => { serv.parar(); fim(); };
    process.once('SIGINT', sair);
    process.once('SIGTERM', sair);
  });
}

module.exports = { executar, conectar, AJUDA, ALERTA, instalado };
