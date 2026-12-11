// src/protecao/dns.js (v0.58.0) — a proteção da web no celular inteiro: o "DNS privado" do Android (DNS por TLS).
// Todo site começa por uma pergunta de DNS ("qual o endereço de tal site?"). Com o DNS privado apontando para um
// serviço de filtro, o celular inteiro (Chrome, apps, jogos) deixa de achar os endereços de anúncio, de golpe ou de
// conteúdo adulto. E a pergunta vai criptografada: a rede Wi-Fi e a operadora não veem os sites que você abre.
// Os nomes dos serviços foram conferidos nas páginas oficiais deles (AdGuard, Cloudflare, CleanBrowsing, Quad9).
// Mudar exige o adb (são configurações globais do Android); sem ele, sai o caminho para fazer à mão.
// Algumas redes bloqueiam o DNS privado (porta 853), e aí o celular fica sem abrir sites. Por isso: testa antes,
// confere depois e, se não funcionou, volta sozinho ao que era.
'use strict';

const tls = require('tls');
const { achado, lerScript, valorDeSetting } = require('./comum');

const PERFIS = Object.freeze({
  familia: Object.freeze({
    host: 'family.adguard-dns.com', nome: 'AdGuard DNS Família', anuncios: true, adulto: true,
    bloqueia: 'anúncios, rastreadores, golpes e conteúdo adulto (+18); liga a Busca Segura do Google e do Bing e o modo restrito do YouTube',
  }),
  anuncios: Object.freeze({ host: 'dns.adguard-dns.com', nome: 'AdGuard DNS', anuncios: true, bloqueia: 'anúncios, rastreadores e sites de golpe e de vírus conhecidos' }),
  adulto: Object.freeze({ host: 'family.cloudflare-dns.com', nome: 'Cloudflare para Famílias', adulto: true, bloqueia: 'conteúdo adulto (+18) e sites de vírus (não bloqueia anúncios)' }),
  rigoroso: Object.freeze({
    host: 'family-filter-dns.cleanbrowsing.org', nome: 'CleanBrowsing Família', adulto: true,
    bloqueia: 'conteúdo adulto, sites para burlar filtros (proxies e VPNs) e sites mistos; liga a Busca Segura',
  }),
  seguranca: Object.freeze({ host: 'security.cloudflare-dns.com', nome: 'Cloudflare Segurança', bloqueia: 'só sites de vírus e de golpe conhecidos' }),
  quad9: Object.freeze({ host: 'dns.quad9.net', nome: 'Quad9', bloqueia: 'só sites de vírus e de golpe conhecidos (fundação sem fins lucrativos)' }),
  privado: Object.freeze({ host: 'one.one.one.one', nome: 'Cloudflare 1.1.1.1', bloqueia: 'nada: só deixa o DNS criptografado (a rede não vê os sites que você abre)' }),
});
const APELIDOS = Object.freeze({
  'família': 'familia', crianca: 'familia', 'criança': 'familia', filhos: 'familia',
  anuncio: 'anuncios', 'anúncio': 'anuncios', 'anúncios': 'anuncios', propaganda: 'anuncios', ads: 'anuncios',
  '18': 'adulto', '+18': 'adulto', mais18: 'adulto', adultos: 'adulto',
  'segurança': 'seguranca', virus: 'seguranca', 'vírus': 'seguranca', golpes: 'seguranca',
  criptografado: 'privado', cloudflare: 'privado',
});
// um nome de servidor escrito pela pessoa (ex.: o endereço do NextDNS dela): só letras, números, - e pontos
const HOST_OK = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const MODOS = Object.freeze({ off: 'desligado', opportunistic: 'automático', hostname: 'com servidor escolhido' });
const ERROS_DE_CERTIFICADO = new Set(['SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_GET_ISSUER_CERT', 'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_UNTRUSTED', 'CERT_REJECTED', 'HOSTNAME_MISMATCH']);

/** "familia", "+18", "anúncios"... -> { chave, ...perfil } ou null */
function escolherPerfil(nome) {
  // v0.92.0: só um perfil DA tabela ("constructor" vinha do Object e virava um perfil sem servidor) e só texto
  const n = (typeof nome === 'string' ? nome : '').trim().toLowerCase();
  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const chave = tem(PERFIS, n) ? n : tem(APELIDOS, n) ? APELIDOS[n] : null;
  return chave ? { chave, ...PERFIS[chave] } : null;
}

/** O perfil de um servidor ("family.adguard-dns.com" -> familia). */
function perfilDoHost(host) {
  const h = String(host || '').toLowerCase();
  const chave = Object.keys(PERFIS).find((k) => PERFIS[k].host === h);
  return chave ? { chave, ...PERFIS[chave] } : null;
}

const validarHost = (host) => HOST_OK.test(String(host || '').toLowerCase());

// ---------------------------------------------------------------------------
// Ler o estado
// ---------------------------------------------------------------------------
// tudo fixo: nenhum dado de fora entra aqui
const SCRIPT_DNS = [
  'echo @@modo; settings get global private_dns_mode',
  'echo @@host; settings get global private_dns_specifier',
  "echo @@validacao; dumpsys connectivity 2>&1 | grep -E 'PrivateDnsServerName|UsePrivateDns' | head -n 20",
  'echo @@fim',
].join('\n');

/**
 * O que o "dumpsys connectivity" diz do DNS privado: as linhas de LinkProperties têm "PrivateDnsServerName: HOST" e,
 * quando o Android conseguiu falar com ele, "ValidatedPrivateDnsAddresses: [ip,ip]".
 * @returns {{ validado: boolean|null, enderecos: string[] }} null: não deu para saber
 */
function lerValidacao(texto, host) {
  const linhas = String(texto || '').split(/\r?\n/).filter((l) => /PrivateDnsServerName|UsePrivateDns/.test(l));
  if (!linhas.length) return { validado: null, enderecos: [] };
  const comHost = host ? linhas.filter((l) => {
    const m = /PrivateDnsServerName:\s*(\S+)/.exec(l);
    return m && m[1].toLowerCase() === String(host).toLowerCase();
  }) : linhas;
  if (!comHost.length) return { validado: host ? false : null, enderecos: [] };
  const enderecos = [];
  for (const l of comHost) {
    const m = /ValidatedPrivateDnsAddresses:\s*\[([^\]]*)\]/.exec(l);
    if (!m) continue;
    for (const e of m[1].split(',').map((x) => x.trim().replace(/^\//, '')).filter(Boolean)) if (/^[0-9a-f.:]{2,45}$/i.test(e) && !enderecos.includes(e)) enderecos.push(e);
  }
  return { validado: enderecos.length > 0, enderecos };
}

/** @returns {Promise<{ modo: string|null, host: string|null, validado: boolean|null, enderecos: string[] } | { erro }>} */
async function lerEstadoDns(executar) {
  const r = await lerScript(executar, SCRIPT_DNS);
  if (r.erro) return { erro: r.erro };
  if (!('modo' in r.secoes)) return { erro: 'o aparelho não respondeu à leitura do DNS privado.' };
  // sem valor gravado, o Android usa o automático
  const modo = valorDeSetting(r.secoes.modo) || 'opportunistic';
  const hostLido = valorDeSetting(r.secoes.host);
  const host = hostLido && validarHost(hostLido) ? hostLido.toLowerCase() : null;
  const v = lerValidacao(r.secoes.validacao, modo === 'hostname' ? host : null);
  return { modo, host, validado: modo === 'hostname' ? v.validado : null, enderecos: v.enderecos };
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------
/**
 * Esta rede deixa falar com o servidor pelo DNS por TLS (porta 853), com o certificado certo? Feito pelo Node daqui
 * (o Termux usa a mesma rede do celular). @returns {Promise<{ ok: boolean, motivo?: 'prazo'|'certificado'|'rede', detalhe?: string }>}
 */
function testarTls(host, { prazoMs = 7000, conectar = tls.connect } = {}) {
  return new Promise((resolve) => {
    let s = null;
    let fim = false;
    let timer = null;
    const terminar = (r) => {
      if (fim) return;
      fim = true;
      clearTimeout(timer);
      try { if (s) s.destroy(); } catch { /* já fechado */ }
      resolve(r);
    };
    timer = setTimeout(() => terminar({ ok: false, motivo: 'prazo' }), prazoMs);
    try {
      s = conectar({ host, port: 853, servername: host }, () => terminar(s.authorized ? { ok: true } : { ok: false, motivo: 'certificado', detalhe: String(s.authorizationError || '') }));
      s.on('error', (e) => terminar({ ok: false, motivo: ERROS_DE_CERTIFICADO.has(e && e.code) ? 'certificado' : 'rede', detalhe: String((e && (e.code || e.message)) || e) }));
    } catch (e) {
      terminar({ ok: false, motivo: 'rede', detalhe: String((e && e.message) || e) });
    }
  });
}

// nomes fixos para conferir no aparelho: um que sempre existe e um endereço de anúncio conhecido
const NOMES_TESTE = Object.freeze({ normal: 'google.com', anuncio: 'ad.doubleclick.net' });
const IP_BLOQUEIO = /^(?:0\.0\.0\.0|127\.\d+\.\d+\.\d+|::|::1)$/;

/**
 * Resolve um dos NOMES_TESTE no aparelho, pelo ping (que usa o DNS do sistema, com o DNS privado). O nome é fixo,
 * nunca vem de fora. @returns {Promise<{ ip: string|null, semPing?: boolean }>} ip null: o nome não resolveu
 */
async function resolverNoAparelho(executar, qual) {
  const nome = NOMES_TESTE[qual];
  if (!nome) throw new Error(`teste de nome desconhecido: ${qual}`);
  const r = await executar(['sh', '-c', `ping -c 1 -W 3 ${nome} 2>&1; true`]);
  const s = `${r.stdout || ''}\n${r.stderr || ''}\n${r.erro || ''}`;
  const m = /PING\s+\S+\s+\(([0-9a-f.:]+)\)/i.exec(s);
  if (m) return { ip: m[1] };
  if (/unknown host|No address associated|Name or service not known|bad address|Temporary failure in name resolution/i.test(s)) return { ip: null };
  return { ip: null, semPing: true };
}

// ---------------------------------------------------------------------------
// Mudar
// ---------------------------------------------------------------------------
function falhou(r) {
  if (r.erro) return r.erro;
  const s = `${r.stdout || ''}\n${r.stderr || ''}`;
  const m = /(Exception|Error:|Failure|Unknown command|Security|denied|Invalid)[^\n]*/i.exec(s);
  return m ? m[0].trim().slice(0, 300) : null;
}

/** Volta o DNS privado ao que era. */
async function voltar(executar, antes) {
  const passos = [];
  if (antes.host) passos.push(['settings', 'put', 'global', 'private_dns_specifier', antes.host]);
  else passos.push(['settings', 'delete', 'global', 'private_dns_specifier']);
  passos.push(['settings', 'put', 'global', 'private_dns_mode', antes.modo && Object.prototype.hasOwnProperty.call(MODOS, antes.modo) ? antes.modo : 'opportunistic']);
  let erro = null;
  for (const argv of passos) erro = falhou(await executar(argv)) || erro;
  return erro;
}

/**
 * Liga o DNS privado num servidor: testa a rede, grava, espera o Android validar, confere que um nome resolve e,
 * se algo falhar, volta ao que era. Quem chama já perguntou à pessoa.
 * @returns {Promise<{ ok: boolean, antes?, depois?, teste?, revertido?: boolean, erro?: string, anuncioBloqueado?: boolean|null }>}
 */
async function aplicarDns(executar, host, {
  testar = testarTls, forcar = false, tentativas = 10, intervaloMs = 1500, dormir = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  const h = String(host || '').toLowerCase();
  if (!validarHost(h)) return { ok: false, erro: `"${host}" não é um nome de servidor válido.` };
  const antes = await lerEstadoDns(executar);
  if (antes.erro) return { ok: false, erro: antes.erro };
  if (testar && !forcar) {
    const teste = await testar(h);
    if (!teste.ok) return { ok: false, teste, antes };
  }
  for (const argv of [['settings', 'put', 'global', 'private_dns_specifier', h], ['settings', 'put', 'global', 'private_dns_mode', 'hostname']]) {
    const erro = falhou(await executar(argv));
    if (erro) {
      await voltar(executar, antes);
      return { ok: false, erro, revertido: true, antes };
    }
  }
  let depois = null;
  let nome = null;
  for (let i = 0; i < tentativas; i++) {
    await dormir(intervaloMs);
    depois = await lerEstadoDns(executar);
    if (depois.erro) continue;
    // o dumpsys não diz (formato de outra versão): vale o teste do nome
    if (depois.validado === false) continue;
    nome = await resolverNoAparelho(executar, 'normal');
    if (nome.ip || nome.semPing) break;
  }
  const funcionou = depois && !depois.erro && depois.validado !== false && nome && (nome.ip || (nome.semPing && depois.validado));
  if (!funcionou) {
    const erroVolta = await voltar(executar, antes);
    return { ok: false, revertido: !erroVolta, erroVolta, antes, depois, motivo: 'nao-validou' };
  }
  let anuncioBloqueado = null;
  if (perfilDoHost(h) && perfilDoHost(h).anuncios && !nome.semPing) {
    const a = await resolverNoAparelho(executar, 'anuncio');
    anuncioBloqueado = !a.semPing ? (!a.ip || IP_BLOQUEIO.test(a.ip)) : null;
  }
  return { ok: true, antes, depois, anuncioBloqueado, semPing: Boolean(nome.semPing) };
}

/** Volta ao "Automático" do Android (sem filtro). */
async function desligarDns(executar) {
  const antes = await lerEstadoDns(executar);
  if (antes.erro) return { ok: false, erro: antes.erro };
  const erro = falhou(await executar(['settings', 'put', 'global', 'private_dns_mode', 'opportunistic']));
  return erro ? { ok: false, erro } : { ok: true, antes };
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------
function comoFazerAMao(host) {
  return [
    'Sem o adb, dá para ligar à mão (leva um minuto):',
    '  Configurações > Rede e internet (ou "Conexões") > DNS privado > "Nome do host do provedor de DNS privado"',
    `  > escreva: ${host}  > Salvar.`,
    '  Samsung: Configurações > Conexões > Mais configurações de conexão > DNS privado.',
    '  Xiaomi/Redmi/Poco: Configurações > Conexão e compartilhamento > DNS privado.',
    'Se depois disso nenhum site abrir, esta rede bloqueia o DNS privado: volte em DNS privado > Automático.',
  ];
}

const LIMITES_DNS = Object.freeze([
  'O que o DNS não faz: anúncios que vêm do mesmo endereço do conteúdo (os vídeos do YouTube, alguns apps) continuam.',
  'Quem quiser burlar (uma criança, por exemplo) pode trocar o DNS privado nas configurações ou usar uma VPN. Para',
  'criança, junte com o Google Family Link. O Chrome tem um "Usar DNS seguro" próprio: deixe no padrão, para ele',
  'seguir o do celular.',
]);

function textoDoTeste(t, host) {
  if (t.motivo === 'certificado') return `A rede respondeu por ${host} com um certificado errado (${t.detalhe || 'não confere'}): alguém pode estar interceptando a conexão. Não liguei.`;
  if (t.motivo === 'prazo') return `Esta rede não deixou falar com ${host} pela porta 853 (o DNS privado): se eu ligasse, o celular ficaria sem abrir sites aqui. Não liguei. Em outra rede (ou nos dados móveis) deve funcionar; para ligar mesmo assim: --forcar.`;
  return `Não consegui falar com ${host} pela porta 853 (${t.detalhe || 'erro de rede'}): se eu ligasse, o celular poderia ficar sem abrir sites aqui. Não liguei. Para ligar mesmo assim: --forcar.`;
}

/** O que o estado do DNS privado significa (para o relatório). */
function avaliarDns(estado) {
  if (!estado || estado.erro) return [achado('info', 'DNS privado: não deu para ver', estado && estado.erro ? String(estado.erro).slice(0, 200) : '', 'Conecte o adb (gemini-code protecao ajuda).')];
  const perfil = perfilDoHost(estado.host);
  if (estado.modo === 'hostname') {
    if (estado.validado === false) {
      return [achado('atencao', `O DNS privado (${estado.host}) não está respondendo nesta rede`, 'Enquanto isso, o celular pode não abrir sites.', 'gemini-code protecao dns desligar (volta ao automático) ou troque de rede.')];
    }
    return [achado('ok', `DNS privado ligado: ${perfil ? perfil.nome : estado.host}${estado.validado ? ' (funcionando)' : ''}`, perfil ? `Bloqueia ${perfil.bloqueia}.` : 'Servidor escolhido por você.')];
  }
  if (estado.modo === 'off') {
    return [achado('atencao', 'DNS privado desligado', 'A rede (o Wi-Fi, a operadora) vê os nomes dos sites que você abre e pode trocar as respostas.', 'gemini-code protecao dns familia (anúncios, +18 e golpes) ou: dns anuncios')];
  }
  return [achado('info', 'DNS privado no automático, sem filtro', 'Sem filtro de anúncios, +18 ou golpes; e a criptografia só acontece se a rede oferecer.', 'Para filtrar: gemini-code protecao dns familia (anúncios, +18 e golpes) ou: dns anuncios')];
}

function listaDePerfis() {
  return Object.entries(PERFIS).map(([k, p]) => `  ${k.padEnd(10)} ${p.nome} — bloqueia ${p.bloqueia}`);
}

module.exports = {
  PERFIS, APELIDOS, HOST_OK, MODOS, SCRIPT_DNS, NOMES_TESTE, LIMITES_DNS,
  escolherPerfil, perfilDoHost, validarHost, lerValidacao, lerEstadoDns, testarTls, resolverNoAparelho, aplicarDns, desligarDns, voltar,
  comoFazerAMao, textoDoTeste, avaliarDns, listaDePerfis,
};
