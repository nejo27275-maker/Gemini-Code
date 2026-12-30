// src/protecao/index.js (v0.58.0) — a proteção do celular, junta: o relatório com nota (aparelho, apps, rede, DNS),
// os apps confiáveis, neutralizar/remover/reativar, o socorro (tirar tudo o que é perigoso de uma vez) e a
// vigilância (avisa — e, se a pessoa pediu, neutraliza na hora — um app que ganha poderes perigosos).
// Quem chama (o comando do terminal ou a ferramenta) é que pergunta à pessoa antes de mudar qualquer coisa.
'use strict';

const fs = require('fs');
const path = require('path');
const { trocarArquivo } = require('../trocarArquivo');
const comum = require('./comum');
const aparelho = require('./aparelho');
const apps = require('./apps');
const dns = require('./dns');
const rede = require('./rede');
const golpes = require('./golpes');
const senha = require('./senha');

const { achado, NIVEIS, ROTULO, nota, rotuloDaNota, ordenar, PACOTE_OK } = comum;

// ---------------------------------------------------------------------------
// Apps confiáveis: ~/.gemini-code/protecao.json (em PROTECTED_PATHS: o modelo não grava)
// ---------------------------------------------------------------------------
const arquivoPadrao = () => require('../config').PROTECAO_PATH;

function lerConfiaveis(arquivo = arquivoPadrao()) {
  try {
    const j = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
    return Array.isArray(j && j.confiaveis) ? j.confiaveis.filter((p) => typeof p === 'string' && PACOTE_OK.test(p)).slice(0, 500) : [];
  } catch { return []; }
}

function gravarConfiaveis(lista, arquivo = arquivoPadrao()) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true, mode: 0o700 });
  const tmp = `${arquivo}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify({ confiaveis: [...new Set(lista)].sort() }, null, 2)}\n`, { mode: 0o600 });
  trocarArquivo(tmp, arquivo);
}

function confiar(pacote, { arquivo } = {}) {
  if (!PACOTE_OK.test(String(pacote || ''))) throw new Error('informe o nome do pacote do app (ex.: com.exemplo.app).');
  const lista = lerConfiaveis(arquivo);
  if (lista.includes(pacote)) return false;
  gravarConfiaveis([...lista, pacote], arquivo);
  return true;
}

function desconfiar(pacote, { arquivo } = {}) {
  const lista = lerConfiaveis(arquivo);
  if (!lista.includes(pacote)) return false;
  gravarConfiaveis(lista.filter((p) => p !== pacote), arquivo);
  return true;
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------
const MARCA = Object.freeze({ perigo: '✖', atencao: '!', info: '·', ok: '✓' });

/** Os achados em linhas: "✖ PERIGO  título", com o detalhe e o que fazer embaixo. */
function linhasDosAchados(achados) {
  const out = [];
  for (const a of ordenar(achados)) {
    out.push(`${MARCA[a.nivel] || '·'} ${a.nivel === 'ok' || a.nivel === 'info' ? '' : `${ROTULO[a.nivel]}  `}${a.titulo}`);
    if (a.detalhe) out.push(`    ${a.detalhe}`);
    if (a.fazer) out.push(`    → ${a.fazer}`);
  }
  return out;
}

/** A lista de apps: um por linha, com nível, origem e poderes. */
function linhasDosApps(lista, { todos = false } = {}) {
  const mostrar = todos ? lista : lista.filter((a) => a.nivel !== 'ok' || a.poderes.some((p) => ['acessibilidade', 'administrador', 'sobreposicao', 'notificacoes', 'vpn'].includes(p)));
  if (!mostrar.length) return ['Nenhum app com poderes que mereçam atenção.'];
  const out = [];
  for (const a of mostrar) {
    const poderes = a.poderes.map((x) => apps.NOME_DO_PODER[x]).filter(Boolean);
    out.push(`${MARCA[a.nivel]} ${(a.nivel === 'ok' ? 'ok' : ROTULO[a.nivel]).padEnd(8)}${a.pacote}${a.desativado ? ' (desativado)' : ''}`);
    out.push(`    ${a.nomeOrigem}${poderes.length ? ` · poderes: ${poderes.join(', ')}` : ''}${a.escondido ? ' · sem ícone' : ''}`);
    if (a.motivos.length && a.nivel !== 'ok') out.push(`    ${a.motivos[0]}`);
    else if (a.motivos.length && a.confiavel) out.push(`    ${a.motivos[0]}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Relatório geral
// ---------------------------------------------------------------------------
/**
 * Olha tudo o que dá: o aparelho, os apps (com adb), a rede e o DNS. `conexao` vem de comum.conectarAparelho (ou
 * null, sem adb). Só lê: nada muda no aparelho.
 * @returns {Promise<{ resumo, secoes: Array<{ nome, achados }>, nota, rotulo, apps?, estado?, semAdb?: string }>}
 */
async function verificarTudo({
  conexao = null, testesDeRede = true, confiaveis = lerConfiaveis(), semAdb = '',
  coletarAparelhoFn = aparelho.coletarAparelho, coletarAppsFn = apps.coletarApps, coletarRedeFn = rede.coletarRede, agora = new Date(),
} = {}) {
  const secoes = [];
  const dadosAparelho = await coletarAparelhoFn(conexao ? conexao.executar : null);
  const av = aparelho.avaliarAparelho(dadosAparelho, { agora });
  secoes.push({ nome: 'Aparelho', achados: av.achados });
  let listaApps = null;
  let estado = null;
  if (conexao) {
    const r = await coletarAppsFn(conexao.executar, { confiaveis });
    if (r.erro) secoes.push({ nome: 'Apps', achados: [achado('info', 'Não deu para ler os apps', String(r.erro).slice(0, 300))] });
    else {
      listaApps = r.apps;
      estado = r.estado;
      secoes.push({ nome: 'Apps', achados: apps.achadosDosApps(r.apps, r.estado) });
    }
  } else {
    secoes.push({ nome: 'Apps', achados: [achado('info', 'Os apps não foram olhados (precisa do adb)', semAdb || 'Sem o adb, o Android não deixa um app ver os poderes dos outros.', 'Veja como ligar: gemini-code protecao ajuda')] });
  }
  const dadosRede = await coletarRedeFn({ conexao, testes: testesDeRede });
  secoes.push({ nome: 'Rede, Wi-Fi e DNS', achados: rede.avaliarRede(dadosRede) });
  const todos = secoes.flatMap((s) => s.achados);
  const n = nota(todos);
  return { resumo: av.resumo, secoes, nota: n, rotulo: rotuloDaNota(n), apps: listaApps, estado, rede: dadosRede, pelo: conexao ? 'adb' : 'local' };
}

function linhasDoRelatorio(r) {
  const out = [`Proteção do celular — ${r.resumo}`, `Nota: ${r.nota}/100 (${r.rotulo})${r.pelo === 'adb' ? '' : ' — sem o adb, só uma parte foi olhada'}`, ''];
  for (const s of r.secoes) {
    out.push(`== ${s.nome} ==`);
    out.push(...linhasDosAchados(s.achados));
    out.push('');
  }
  out.push('A nota só conta o que foi possível ver: não é um antivírus nem uma garantia.');
  return out;
}

// ---------------------------------------------------------------------------
// Neutralizar, remover, reativar (quem chama já confirmou com a pessoa)
// ---------------------------------------------------------------------------
async function estadoAtual(conexao, confiaveis) {
  const r = await apps.coletarApps(conexao.executar, { confiaveis });
  if (r.erro) throw new Error(r.erro);
  return r;
}

/** Tira os poderes e para o app. @returns {Promise<{ pacote, feitos, administrador: boolean, erro? }>} */
async function neutralizar(conexao, pacote, { estado, confiaveis = lerConfiaveis() } = {}) {
  const e = estado || (await estadoAtual(conexao, confiaveis)).estado;
  const proibido = apps.podeMexer(pacote, e);
  if (proibido) return { pacote, feitos: [], erro: proibido };
  const feitos = await apps.executarPassos(conexao.executar, apps.planoNeutralizar(pacote, e));
  const administrador = e.admins.admins.some((a) => a.pacote === pacote);
  return { pacote, feitos, administrador };
}

/**
 * Neutraliza e desinstala. Se o Android recusar por ser administrador, abre a tela dos administradores (ele já não
 * consegue cobri-la nem fechá-la) e devolve as instruções.
 */
async function remover(conexao, pacote, { estado, confiaveis = lerConfiaveis(), abrirTela = true } = {}) {
  const n = await neutralizar(conexao, pacote, { estado, confiaveis });
  if (n.erro) return n;
  const d = await apps.desinstalar(conexao.executar, pacote);
  if (d.ok) return { ...n, removido: true };
  const r = { ...n, removido: false, saida: d.saida };
  if (d.administrador || n.administrador) {
    r.precisaTirarAdministrador = true;
    if (abrirTela) r.telaAberta = await apps.abrirAdministradores(conexao.executar);
    // volta a desativar: até a pessoa tirar o administrador, o app fica parado
    await apps.executarPassos(conexao.executar, [{ titulo: 'desativar de novo', argv: ['pm', 'disable-user', '--user', '0', pacote], alternativa: ['pm', 'suspend', '--user', '0', pacote] }]);
  }
  return r;
}

async function reativar(conexao, pacote) {
  if (!PACOTE_OK.test(String(pacote || ''))) return { erro: 'informe o nome do pacote do app.' };
  if (apps.PROTEGIDOS.includes(pacote)) return { erro: `${pacote} é o app que roda esta proteção: ele nunca é desativado por ela.` };
  return { pacote, feitos: await apps.executarPassos(conexao.executar, apps.planoReativar(pacote)) };
}

function linhasDosPassos(feitos) {
  return feitos.map((f) => `${f.ok ? '✓' : '✖'} ${f.titulo}${f.ok ? (f.viaAlternativa ? ' (pelo outro jeito)' : '') : ` — não deu: ${f.erro}`}`);
}

/** Os apps que o socorro neutraliza: em PERIGO, instalados pelo usuário, nem confiáveis nem do Termux. */
const paraSocorro = (lista) => lista.filter((a) => a.nivel === 'perigo' && a.terceiro && !a.protegido && !a.confiavel && !a.desativado);

const DEPOIS_DO_GOLPE = Object.freeze([
  'Se você digitou a senha do banco, passou um código ou viu um PIX que não fez: ligue AGORA para o banco (o número de',
  'trás do cartão) e peça o bloqueio; no PIX, peça o "MED" (o mecanismo de devolução) o quanto antes.',
  'Troque a senha do seu e-mail e do banco de OUTRO aparelho, e ligue a verificação em duas etapas.',
  'WhatsApp: Configurações > Conta > Confirmação em duas etapas. Se perdeu o acesso, peça ajuda em suporte@whatsapp.com.',
  'Registre um boletim de ocorrência (dá para fazer pela delegacia online do seu estado).',
]);

// ---------------------------------------------------------------------------
// Vigilância
// ---------------------------------------------------------------------------
const PODERES_VIGIADOS = Object.freeze(['acessibilidade', 'administrador', 'sobreposicao', 'notificacoes', 'teclado', 'sms', 'vpn', 'tela', 'instalar']);

/** O que mudou de uma leitura para a outra: apps novos e poderes novos. */
function mudancas(base, lista) {
  const eventos = [];
  for (const a of lista) {
    if (!a.terceiro || a.protegido) continue;
    const antes = base.get(a.pacote);
    const ganhou = a.poderes.filter((p) => PODERES_VIGIADOS.includes(p) && (!antes || !antes.has(p)));
    if (!antes) eventos.push({ app: a, novo: true, ganhou });
    else if (ganhou.length) eventos.push({ app: a, novo: false, ganhou });
  }
  return eventos;
}

const linhaDeBase = (lista) => new Map(lista.map((a) => [a.pacote, new Set(a.poderes)]));

/** A vigilância age sozinha só aqui: PERIGO, de fora de uma loja, não confiável, não do Termux — e mudou agora. */
const agirSozinha = (a) => a.nivel === 'perigo' && a.terceiro && a.origem !== 'loja' && !a.confiavel && !a.protegido;

/**
 * Lê os apps de tempos em tempos e reage ao que muda. Para no `sinal` (AbortSignal) ou depois de `ciclos` (testes).
 * @param {{ conectar: Function, intervaloMs?: number, agir?: boolean, notificar?: Function, aoEvento?: Function,
 *           confiaveis?: Function, ciclos?: number, dormir?: Function, sinal?: AbortSignal }} o
 */
async function vigiar({
  conectar, intervaloMs = 30000, agir = false, notificar = require('../routineRunner').notificarSistema, aoEvento = () => {},
  confiaveis = () => lerConfiaveis(), ciclos = Infinity, dormir = (ms, sinal) => new Promise((r) => { const t = setTimeout(r, ms); if (sinal) sinal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }),
  sinal,
} = {}) {
  let base = null;
  let semAdbAvisado = false;
  for (let i = 0; i < ciclos && !(sinal && sinal.aborted); i++) {
    if (i > 0) await dormir(intervaloMs, sinal);
    if (sinal && sinal.aborted) break;
    const c = await conectar();
    if (c.erro) {
      if (!semAdbAvisado) {
        semAdbAvisado = true;
        aoEvento({ tipo: 'sem-adb', erro: c.erro });
        await notificar('Proteção: perdi a conexão', 'A vigilância perdeu o adb (a depuração por Wi-Fi desliga ao trocar de rede). Conecte de novo: gemini-code adb conectar 127.0.0.1:PORTA');
      }
      continue;
    }
    if (semAdbAvisado) { semAdbAvisado = false; aoEvento({ tipo: 'adb-voltou' }); }
    const r = await apps.coletarApps(c.executar, { confiaveis: confiaveis() });
    if (r.erro) { aoEvento({ tipo: 'erro', erro: r.erro }); continue; }
    if (!base) {
      base = linhaDeBase(r.apps);
      aoEvento({ tipo: 'inicio', apps: r.apps, estado: r.estado });
      continue;
    }
    for (const ev of mudancas(base, r.apps)) {
      const a = ev.app;
      const oQue = ev.novo ? `app novo instalado${ev.ganhou.length ? ` com: ${ev.ganhou.join(', ')}` : ''}` : `ganhou: ${ev.ganhou.join(', ')}`;
      const importa = ev.ganhou.length > 0 || a.nivel === 'perigo' || a.nivel === 'atencao';
      if (!importa || a.confiavel) { aoEvento({ tipo: 'mudanca', app: a, oQue, silenciosa: true }); continue; }
      if (agir && agirSozinha(a)) {
        const n = await neutralizar(c, a.pacote, { estado: r.estado, confiaveis: confiaveis() });
        const ok = !n.erro && n.feitos.some((f) => f.ok);
        aoEvento({ tipo: 'neutralizado', app: a, oQue, resultado: n });
        await notificar(`Proteção: ${a.pacote} foi parado`, `${oQue}. ${a.motivos[0] || ''} ${ok ? 'Tirei os poderes e desativei.' : 'Tentei parar e não deu tudo.'} Para desfazer: gemini-code protecao reativar ${a.pacote}`);
      } else {
        aoEvento({ tipo: 'aviso', app: a, oQue });
        await notificar(`Proteção: ${a.nivel === 'perigo' ? 'PERIGO' : 'atenção'} — ${a.pacote}`, `${oQue}. ${a.motivos[0] || ''} Se não foi você: gemini-code protecao neutralizar ${a.pacote}`);
      }
    }
    base = linhaDeBase(r.apps);
  }
}

module.exports = {
  ...comum, aparelho, apps, dns, rede, golpes, senha,
  MARCA, DEPOIS_DO_GOLPE, PODERES_VIGIADOS,
  lerConfiaveis, gravarConfiaveis, confiar, desconfiar,
  linhasDosAchados, linhasDosApps, linhasDoRelatorio, linhasDosPassos,
  verificarTudo, neutralizar, remover, reativar, paraSocorro, mudancas, linhaDeBase, agirSozinha, vigiar, NIVEIS,
};
