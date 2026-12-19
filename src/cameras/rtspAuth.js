'use strict';

// Relé RTSP autenticado (v0.103.0). O FFmpeg só recebe um endereço de loopback com um caminho aleatório desta execução
// (rtsp://127.0.0.1:PORTA/<ficha>/caminho): nem o usuário nem a senha da câmera entram na URL, nos argumentos do
// processo, no ambiente ou em arquivo. O relé abre a conexão TCP com a câmera, troca o endereço de cada pedido, responde
// ao desafio 401 com Digest (MD5 ou SHA-256, RFC 2617/7616) ou, se a câmera só aceitar, Basic, e repassa os quadros
// intercalados ($) do RTP/RTCP sem tocar neles. As credenciais só existem na memória deste processo, lidas do cofre.
//
// Travas: só escuta em 127.0.0.1, aceita uma conexão por vez, recusa pedido sem a ficha (outro programa do aparelho
// que ache a porta não chega à câmera), cabeçalho até 64 KiB e corpo até 1 MiB, prazo para conectar e para o primeiro
// pedido. Nenhuma mensagem de erro leva a senha, o cabeçalho Authorization ou o desafio da câmera.
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');

const MAX_CABECALHO = 64 * 1024;
const MAX_CORPO = 1024 * 1024;
const FIM_CABECALHO = Buffer.from('\r\n\r\n');

function hash(algoritmo, texto) {
  return crypto.createHash(algoritmo === 'SHA-256' ? 'sha256' : 'md5').update(texto, 'utf8').digest('hex');
}

/** Lê os parâmetros de um desafio WWW-Authenticate (aspas, vírgulas dentro de aspas). */
function lerParametros(texto) {
  const out = Object.create(null);
  const re = /([a-zA-Z][\w-]*)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g;
  let m;
  while ((m = re.exec(texto)) !== null) out[m[1].toLowerCase()] = m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3];
  return out;
}

/**
 * Escolhe o desafio mais forte entre os cabeçalhos WWW-Authenticate: Digest SHA-256 > Digest MD5 > Basic.
 * Devolve null se nenhum for suportado.
 */
function escolherDesafio(cabecalhos) {
  const lista = (Array.isArray(cabecalhos) ? cabecalhos : [cabecalhos]).filter((v) => typeof v === 'string');
  const digests = [];
  let basic = null;
  for (const valor of lista) {
    const m = /^\s*(\w+)\s*(.*)$/s.exec(valor);
    if (!m) continue;
    const esquema = m[1].toLowerCase();
    if (esquema === 'digest') {
      const p = lerParametros(m[2]);
      const algoritmo = String(p.algorithm || 'MD5').toUpperCase();
      if (!p.nonce || !['MD5', 'SHA-256'].includes(algoritmo)) continue;
      const qops = String(p.qop || '').split(',').map((q) => q.trim().toLowerCase()).filter(Boolean);
      if (qops.length && !qops.includes('auth')) continue;
      digests.push({ esquema: 'digest', realm: p.realm || '', nonce: p.nonce, opaque: p.opaque, algoritmo, qop: qops.includes('auth') ? 'auth' : '' });
    } else if (esquema === 'basic') {
      basic = { esquema: 'basic', realm: lerParametros(m[2]).realm || '' };
    }
  }
  return digests.find((d) => d.algoritmo === 'SHA-256') || digests[0] || basic;
}

/** O valor do cabeçalho Authorization para um pedido (método e URI como vão para a câmera). */
function autorizacao(desafio, { usuario, senha }, metodo, uri, nc = 1, cnonce = crypto.randomBytes(8).toString('hex')) {
  if (!desafio) return null;
  if (desafio.esquema === 'basic') return 'Basic ' + Buffer.from(`${usuario}:${senha}`, 'utf8').toString('base64');
  const ha1 = hash(desafio.algoritmo, `${usuario}:${desafio.realm}:${senha}`);
  const ha2 = hash(desafio.algoritmo, `${metodo}:${uri}`);
  const ncHex = nc.toString(16).padStart(8, '0');
  const resposta = desafio.qop
    ? hash(desafio.algoritmo, `${ha1}:${desafio.nonce}:${ncHex}:${cnonce}:${desafio.qop}:${ha2}`)
    : hash(desafio.algoritmo, `${ha1}:${desafio.nonce}:${ha2}`);
  const aspas = (v) => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
  const partes = [`username=${aspas(usuario)}`, `realm=${aspas(desafio.realm)}`, `nonce=${aspas(desafio.nonce)}`, `uri=${aspas(uri)}`, `response=${aspas(resposta)}`];
  if (desafio.algoritmo !== 'MD5') partes.push(`algorithm=${desafio.algoritmo}`);
  if (desafio.opaque !== undefined) partes.push(`opaque=${aspas(desafio.opaque)}`);
  if (desafio.qop) partes.push(`qop=${desafio.qop}`, `nc=${ncHex}`, `cnonce=${aspas(cnonce)}`);
  return 'Digest ' + partes.join(', ');
}

/** Separa a próxima mensagem do buffer: { tipo: 'intercalado'|'rtsp', tamanho, ... } ou null se falta byte. */
function proximaMensagem(buf) {
  if (!buf.length) return null;
  if (buf[0] === 0x24) {
    if (buf.length < 4) return null;
    const total = 4 + buf.readUInt16BE(2);
    return buf.length < total ? null : { tipo: 'intercalado', tamanho: total };
  }
  const fim = buf.indexOf(FIM_CABECALHO);
  if (fim < 0) {
    if (buf.length > MAX_CABECALHO) throw new Error('cabeçalho RTSP grande demais');
    return null;
  }
  if (fim > MAX_CABECALHO) throw new Error('cabeçalho RTSP grande demais');
  const linhas = buf.subarray(0, fim).toString('latin1').split('\r\n');
  const primeira = linhas.shift();
  const cabecalhos = [];
  for (const l of linhas) {
    const i = l.indexOf(':');
    if (i <= 0) throw new Error('cabeçalho RTSP inválido');
    cabecalhos.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]);
  }
  const cl = cabecalhos.find(([n]) => n.toLowerCase() === 'content-length');
  const tamCorpo = cl ? Number(cl[1]) : 0;
  if (!Number.isInteger(tamCorpo) || tamCorpo < 0 || tamCorpo > MAX_CORPO) throw new Error('corpo RTSP inválido ou grande demais');
  const total = fim + 4 + tamCorpo;
  if (buf.length < total) return null;
  return { tipo: 'rtsp', tamanho: total, primeira, cabecalhos, corpo: Buffer.from(buf.subarray(fim + 4, total)) };
}

function serializar(primeira, cabecalhos, corpo) {
  const cab = cabecalhos.filter(([n]) => n.toLowerCase() !== 'content-length');
  if (corpo && corpo.length) cab.push(['Content-Length', String(corpo.length)]);
  const texto = [primeira, ...cab.map(([n, v]) => `${n}: ${v}`), '', ''].join('\r\n');
  return corpo && corpo.length ? Buffer.concat([Buffer.from(texto, 'latin1'), corpo]) : Buffer.from(texto, 'latin1');
}

const valorDe = (cabecalhos, nome) => { const h = cabecalhos.find(([n]) => n.toLowerCase() === nome); return h ? h[1] : undefined; };
const todosDe = (cabecalhos, nome) => cabecalhos.filter(([n]) => n.toLowerCase() === nome).map(([, v]) => v);

/**
 * Cria o relé. `fonte` = validarFonteRTSP(...) (IP privado, sem credenciais); `credencial` = { usuario, senha } ou null.
 * Devolve { url, pronto, fechar(), estado() }. `url` é o que o FFmpeg recebe.
 */
function criarRelayRTSP({ fonte, credencial = null, conectarFn, timeoutConexaoMs = 8000, tlsInseguro = false } = {}) {
  if (!fonte || typeof fonte.host !== 'string' || !Number.isInteger(fonte.porta)) throw new Error('Fonte RTSP não validada.');
  if (credencial && (typeof credencial.usuario !== 'string' || typeof credencial.senha !== 'string' || !credencial.usuario || credencial.usuario.length > 256 || credencial.senha.length > 1024)) {
    throw new Error('Credenciais da câmera inválidas; confira os segredos no cofre.');
  }
  const ficha = crypto.randomBytes(16).toString('hex');
  const baseCamera = `${fonte.protocolo}//${fonte.host}:${fonte.porta}`;
  const estado = { conexoes: 0, autenticacao: null, autenticacaoRecusada: false, ultimoErro: null, fechado: false };
  let baseLocal = '';
  let ativa = null;
  const conectar = conectarFn || ((opcoes) => (fonte.protocolo === 'rtsps:'
    ? tls.connect({ host: opcoes.host, port: opcoes.port, rejectUnauthorized: !tlsInseguro })
    : net.connect({ host: opcoes.host, port: opcoes.port })));

  function erroSeguro(e) {
    const codigo = e && e.code ? String(e.code) : '';
    const mapa = { ECONNREFUSED: 'a câmera recusou a conexão (porta errada ou serviço RTSP desligado)', EHOSTUNREACH: 'a câmera não está acessível na rede', ENETUNREACH: 'a rede da câmera não está acessível', ETIMEDOUT: 'a câmera não respondeu a tempo', ECONNRESET: 'a câmera fechou a conexão', DEPTH_ZERO_SELF_SIGNED_CERT: 'o certificado RTSPS da câmera não é confiável', SELF_SIGNED_CERT_IN_CHAIN: 'o certificado RTSPS da câmera não é confiável' };
    return mapa[codigo] || (e && e.seguro) || 'falha na conexão com a câmera';
  }

  function paraCamera(uri) {
    if (uri === '*') return '*';
    const prefixo = `${baseLocal}/${ficha}`;
    if (!uri.startsWith(prefixo)) return null;
    const resto = uri.slice(prefixo.length);
    if (resto && !resto.startsWith('/')) return null;
    return baseCamera + (resto || '');
  }
  // todo endereço RTSP absoluto que a câmera manda (Content-Base, a:control do SDP, RTP-Info) passa a apontar para o
  // relé: algumas câmeras anunciam outro IP ou um nome (atrás de NAT, com DHCP), e o FFmpeg repetiria esse endereço no
  // SETUP. O relé sempre fala com o endereço cadastrado, nunca com o que a câmera anuncia.
  function paraLocal(texto) {
    return String(texto).replace(/rtsps?:\/\/[^/\s;,"'<>]+/gi, `${baseLocal}/${ficha}`);
  }

  function atender(cliente) {
    const remoto = String(cliente.remoteAddress || '');
    if (ativa || estado.fechado || !['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(remoto)) { cliente.destroy(); return; }
    estado.conexoes++;
    const camera = conectar({ host: fonte.host, port: fonte.porta });
    ativa = { cliente, camera };
    let bufCliente = Buffer.alloc(0), bufCamera = Buffer.alloc(0);
    let desafio = null, nc = 0, cseqCamera = 0, conectada = false, encerrada = false;
    const pendentes = new Map();
    const fila = [];
    const encerrar = (erro) => {
      if (encerrada) return;
      encerrada = true;
      if (erro) estado.ultimoErro = erro;
      clearTimeout(prazo);
      cliente.destroy();
      camera.destroy();
      if (ativa && ativa.cliente === cliente) ativa = null;
    };
    const prazo = setTimeout(() => { if (!conectada) encerrar('a câmera não respondeu a tempo'); }, timeoutConexaoMs);
    prazo.unref?.();
    camera.setNoDelay?.(true);
    cliente.setNoDelay?.(true);
    camera.on('error', (e) => encerrar(erroSeguro(e)));
    cliente.on('error', () => encerrar());
    camera.on('close', () => encerrar());
    cliente.on('close', () => encerrar());
    camera.on(fonte.protocolo === 'rtsps:' ? 'secureConnect' : 'connect', () => {
      conectada = true;
      clearTimeout(prazo);
      for (const b of fila.splice(0)) camera.write(b);
    });
    const enviarCamera = (b) => { if (conectada) camera.write(b); else fila.push(b); };

    function enviarPedido(p) {
      cseqCamera++;
      const cab = p.cabecalhos.filter(([n]) => !['authorization', 'cseq', 'proxy-authorization'].includes(n.toLowerCase()));
      cab.unshift(['CSeq', String(cseqCamera)]);
      if (desafio && credencial) {
        nc++;
        cab.push(['Authorization', autorizacao(desafio, credencial, p.metodo, p.uri, nc)]);
      }
      pendentes.set(String(cseqCamera), p);
      if (pendentes.size > 64) pendentes.delete(pendentes.keys().next().value);
      enviarCamera(serializar(`${p.metodo} ${p.uri} ${p.versao}`, cab, p.corpo));
    }

    cliente.on('data', (chunk) => {
      bufCliente = Buffer.concat([bufCliente, chunk]);
      try {
        for (;;) {
          const m = proximaMensagem(bufCliente);
          if (!m) break;
          const bruto = bufCliente.subarray(0, m.tamanho);
          bufCliente = bufCliente.subarray(m.tamanho);
          if (m.tipo === 'intercalado') { enviarCamera(Buffer.from(bruto)); continue; }
          const [metodo, uriLocal, versao] = m.primeira.split(' ');
          if (!/^[A-Z_]{3,20}$/.test(metodo || '') || !/^RTSP\/1\.0$/.test(versao || '')) throw new Error('pedido RTSP inválido');
          const uri = paraCamera(uriLocal || '');
          if (!uri) { encerrar('um pedido sem a ficha do relé foi recusado'); return; }
          enviarPedido({ metodo, uri, versao, cabecalhos: m.cabecalhos, corpo: m.corpo, cseqCliente: valorDe(m.cabecalhos, 'cseq'), tentativa: 0 });
        }
      } catch (e) { encerrar(String(e.message || 'pedido inválido')); }
    });

    camera.on('data', (chunk) => {
      bufCamera = Buffer.concat([bufCamera, chunk]);
      try {
        for (;;) {
          const m = proximaMensagem(bufCamera);
          if (!m) break;
          const bruto = bufCamera.subarray(0, m.tamanho);
          bufCamera = bufCamera.subarray(m.tamanho);
          if (m.tipo === 'intercalado') { cliente.write(Buffer.from(bruto)); continue; }
          const status = /^RTSP\/1\.0 (\d{3})\b/.exec(m.primeira);
          if (!status) {
            // um pedido da câmera ao cliente (raro: ANNOUNCE/SET_PARAMETER); passa com o endereço trocado
            cliente.write(serializar(paraLocal(m.primeira), m.cabecalhos.map(([n, v]) => [n, paraLocal(v)]), m.corpo));
            continue;
          }
          const p = pendentes.get(String(valorDe(m.cabecalhos, 'cseq')));
          if (p) pendentes.delete(String(valorDe(m.cabecalhos, 'cseq')));
          if (status[1] === '401' && p && credencial && p.tentativa < 1) {
            const novo = escolherDesafio(todosDe(m.cabecalhos, 'www-authenticate'));
            if (novo) {
              desafio = novo;
              nc = 0;
              estado.autenticacao = novo.esquema === 'basic' ? 'basic' : `digest-${novo.algoritmo.toLowerCase()}`;
              enviarPedido({ ...p, tentativa: p.tentativa + 1 });
              continue;
            }
          }
          if (status[1] === '401') {
            estado.autenticacaoRecusada = true;
            estado.ultimoErro = credencial ? 'a câmera recusou o usuário ou a senha' : 'a câmera exige usuário e senha';
          }
          // o desafio da câmera não vai ao FFmpeg (ele não tem a senha e não deve tentar sozinho)
          const cab = m.cabecalhos.filter(([n]) => n.toLowerCase() !== 'www-authenticate')
            .map(([n, v]) => [n, n.toLowerCase() === 'cseq' && p && p.cseqCliente !== undefined ? p.cseqCliente : ['content-base', 'content-location', 'rtp-info', 'location'].includes(n.toLowerCase()) ? paraLocal(v) : v]);
          const tipo = String(valorDe(m.cabecalhos, 'content-type') || '').toLowerCase();
          const corpo = tipo.startsWith('application/sdp') ? Buffer.from(paraLocal(m.corpo.toString('latin1')), 'latin1') : m.corpo;
          cliente.write(serializar(m.primeira, cab, corpo));
        }
      } catch (e) { encerrar(String(e.message || 'resposta inválida da câmera')); }
    });
  }

  const servidor = net.createServer(atender);
  servidor.maxConnections = 2;
  const pronto = new Promise((resolve, reject) => {
    servidor.once('error', () => reject(new Error('Não foi possível abrir o relé RTSP local.')));
    servidor.listen(0, '127.0.0.1', () => {
      baseLocal = `rtsp://127.0.0.1:${servidor.address().port}`;
      resolve(`${baseLocal}/${ficha}${fonte.caminho}`);
    });
  });
  return {
    pronto,
    get url() { return baseLocal ? `${baseLocal}/${ficha}${fonte.caminho}` : null; },
    estado: () => ({ ...estado, conexaoAtiva: Boolean(ativa) }),
    fechar() {
      estado.fechado = true;
      if (ativa) { ativa.cliente.destroy(); ativa.camera.destroy(); ativa = null; }
      return new Promise((resolve) => servidor.close(() => resolve()));
    },
  };
}

module.exports = { criarRelayRTSP, escolherDesafio, autorizacao, proximaMensagem, lerParametros };
