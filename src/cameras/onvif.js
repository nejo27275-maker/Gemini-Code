'use strict';

const dgram = require('node:dgram');
const crypto = require('node:crypto');

function enderecoLocal(valor) {
  let u;
  try { u = new URL(valor); } catch { return null; }
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) return null;
  const ip = u.hostname;
  const partes = ip.split('.').map(Number);
  if (partes.length !== 4 || partes.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const privado = partes[0] === 10 || partes[0] === 192 && partes[1] === 168 ||
    partes[0] === 172 && partes[1] >= 16 && partes[1] <= 31 || partes[0] === 169 && partes[1] === 254;
  if (!privado) return null;
  return `${u.protocol}//${ip}:${u.port || (u.protocol === 'https:' ? 443 : 80)}${u.pathname}`;
}

function extrairDispositivos(xml) {
  const encontrados = new Map();
  const regex = /<[^>]*XAddrs[^>]*>([\s\S]*?)<\/[^>]*XAddrs>/gi;
  let m;
  while ((m = regex.exec(String(xml))) !== null) {
    for (const endereco of m[1].trim().split(/\s+/)) {
      const seguro = enderecoLocal(endereco);
      if (seguro) encontrados.set(seguro, { endpoint: seguro });
    }
  }
  return [...encontrados.values()].slice(0, 16);
}

async function descobrirONVIF({ timeoutMs = 1800, createSocket = dgram.createSocket } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10000) throw new Error('Timeout ONVIF deve ficar entre 100 e 10000 ms.');
  const socket = createSocket({ type: 'udp4', reuseAddr: true });
  const id = `uuid:${crypto.randomUUID()}`;
  const probe = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl"><e:Header><w:MessageID>${id}</w:MessageID><w:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body></e:Envelope>`);
  return new Promise((resolve, reject) => {
    const resultados = new Map();
    let encerrado = false;
    const finalizar = (erro) => {
      if (encerrado) return;
      encerrado = true;
      clearTimeout(timer);
      try { socket.close(); } catch {}
      if (erro) reject(erro); else resolve([...resultados.values()].slice(0,16));
    };
    const timer = setTimeout(() => finalizar(), timeoutMs);
    socket.on('error', e => finalizar(new Error(`Falha na descoberta ONVIF: ${String(e.message || e).slice(0,120)}`)));
    socket.on('message', msg => {
      for (const item of extrairDispositivos(msg.toString('utf8'))) resultados.set(item.endpoint,item);
      if (resultados.size >= 16) finalizar();
    });
    socket.bind(0, () => {
      try {
        socket.setMulticastTTL(2);
        socket.send(probe, 3702, '239.255.255.250', err => { if (err) finalizar(new Error('Não foi possível enviar a descoberta ONVIF.')); });
      } catch { finalizar(new Error('Não foi possível iniciar a descoberta ONVIF.')); }
    });
  });
}

function xmlTexto(xml, tag) {
  const nome=String(tag);
  const m=new RegExp('<(?:[\\w.-]+:)?'+nome+'\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?'+nome+'\\s*>','i').exec(xml);
  return m ? m[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim() : '';
}
function escaparXml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;'); }

function cabecalhoWSSE({ usuario, senha }, deslocamentoMs = 0) {
  if (typeof usuario !== 'string' || !usuario || usuario.length > 256 ||
      typeof senha !== 'string' || !senha || senha.length > 1024) {
    throw new Error('Credenciais ONVIF inválidas; confira os nomes guardados no cofre.');
  }
  const nonce = crypto.randomBytes(20);
  // v0.103.0: o horário da câmera (GetSystemDateAndTime): muitas recusam o token com o relógio do celular adiantado
  const criado = new Date(Date.now() + (Number.isFinite(deslocamentoMs) ? deslocamentoMs : 0)).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const digest = crypto.createHash('sha1').update(Buffer.concat([
    nonce, Buffer.from(criado, 'utf8'), Buffer.from(senha, 'utf8'),
  ])).digest('base64');
  return '<s:Header><wsse:Security s:mustUnderstand="1" xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd" xmlns:wsu="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">' +
    '<wsse:UsernameToken><wsse:Username>' + escaparXml(usuario) + '</wsse:Username>' +
    '<wsse:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">' + digest + '</wsse:Password>' +
    '<wsse:Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">' + nonce.toString('base64') + '</wsse:Nonce>' +
    '<wsu:Created>' + criado + '</wsu:Created></wsse:UsernameToken></wsse:Security></s:Header>';
}
async function soap(endpoint, action, body, { fetchFn = globalThis.fetch, timeoutMs = 2500, credencial, deslocamentoMs = 0 } = {}) {
  if (typeof fetchFn !== 'function') throw new Error('Fetch HTTP não está disponível neste Node.js.');
  const alvo=enderecoLocal(endpoint);
  if(!alvo) throw new Error('Endpoint ONVIF precisa ser HTTP(S) em IPv4 privado.');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const xmlBody = credencial ? body.replace('<s:Body>', cabecalhoWSSE(credencial, deslocamentoMs) + '<s:Body>') : body;
    const response=await fetchFn(alvo,{method:'POST',headers:{'Content-Type':'application/soap+xml; charset=utf-8; action="'+action+'"'},body:xmlBody,signal:controller.signal,redirect:'error'});
    if(!response.ok) throw new Error('Serviço ONVIF respondeu HTTP '+response.status+'.');
    const xml=await response.text();
    if(Buffer.byteLength(xml,'utf8')>256*1024) throw new Error('Resposta ONVIF excede 256 KiB.');
    if(/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Resposta XML ONVIF não permitida.');
    if(/<[^>]*Fault\b/i.test(xml)) {
      const motivo = /NotAuthorized|FailedAuthentication|InvalidSecurity|Sender/i.test(xml) && credencial
        ? 'A câmera recusou o usuário ou a senha ONVIF.' : 'A câmera recusou a consulta ONVIF (pode exigir autenticação).';
      throw new Error(motivo);
    }
    return xml;
  } finally { clearTimeout(timer); }
}
async function consultarPerfisONVIF(endpoint, opcoes = {}) {
  let credencial = opcoes.credencial || null;
  if (opcoes.usuarioSecret || opcoes.senhaSecret) {
    if (typeof opcoes.usuarioSecret !== 'string' || typeof opcoes.senhaSecret !== 'string' ||
        !opcoes.usuarioSecret || !opcoes.senhaSecret) {
      throw new Error('Informe os nomes dos dois segredos ONVIF guardados no cofre.');
    }
    const cofre = opcoes.cofre || require('../cofre').padrao();
    const valores = cofre.usar([opcoes.usuarioSecret, opcoes.senhaSecret]);
    credencial = { usuario: valores[opcoes.usuarioSecret], senha: valores[opcoes.senhaSecret] };
  }
  if (credencial && opcoes.host) {
    // o segredo restrito a outros endereços não vale para esta câmera
    const cofre = opcoes.cofre;
    for (const nome of [opcoes.usuarioSecret, opcoes.senhaSecret].filter(Boolean)) {
      const hosts = cofre && typeof cofre.hostsDe === 'function' ? cofre.hostsDe(nome) : null;
      if (Array.isArray(hosts) && hosts.length && !hosts.includes(opcoes.host)) throw new Error(`O segredo ${nome} do cofre não vale para ${opcoes.host}.`);
    }
  }
  let deslocamentoMs = 0;
  if (credencial) {
    // o relógio da câmera, sem autenticação (o ONVIF permite): o token vai com o horário dela
    try {
      const hora = await soap(endpoint, 'http://www.onvif.org/ver10/device/wsdl/GetSystemDateAndTime',
        '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl"><s:Body><tds:GetSystemDateAndTime/></s:Body></s:Envelope>', { ...opcoes, credencial: null });
      deslocamentoMs = deslocamentoDoRelogio(hora);
    } catch { /* câmera sem o serviço: usa o relógio do aparelho */ }
  }
  const opcoesSoap = { ...opcoes, credencial, deslocamentoMs };
  const caps=await soap(endpoint,'http://www.onvif.org/ver10/device/wsdl/GetCapabilities',
    '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl"><s:Body><tds:GetCapabilities><tds:Category>Media</tds:Category></tds:GetCapabilities></s:Body></s:Envelope>',opcoesSoap);
  const media=xmlTexto(caps,'XAddr');
  const mediaEndpoint=enderecoLocal(media);
  if(!mediaEndpoint) throw new Error('A câmera não informou um endpoint Media ONVIF privado válido.');
  const profilesXml=await soap(mediaEndpoint,'http://www.onvif.org/ver10/media/wsdl/GetProfiles',
    '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:trt="http://www.onvif.org/ver10/media/wsdl"><s:Body><trt:GetProfiles/></s:Body></s:Envelope>',opcoesSoap);
  const profiles=[];
  const re=/<(?:[\w.-]+:)?Profiles\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?Profiles>/gi;
  let m;
  while((m=re.exec(profilesXml))&&profiles.length<8){
    const token=/\btoken\s*=\s*["']([^"']{1,128})["']/i.exec(m[1]);
    if(!token) continue;
    const name=xmlTexto(m[2],'Name').slice(0,80);
    const uriXml=await soap(mediaEndpoint,'http://www.onvif.org/ver10/media/wsdl/GetStreamUri',
      '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:trt="http://www.onvif.org/ver10/media/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema"><s:Body><trt:GetStreamUri><trt:StreamSetup><tt:Stream>RTP-Unicast</tt:Stream><tt:Transport><tt:Protocol>RTSP</tt:Protocol></tt:Transport></trt:StreamSetup><trt:ProfileToken>'+escaparXml(token[1])+'</trt:ProfileToken></trt:GetStreamUri></s:Body></s:Envelope>',opcoesSoap);
    const raw=xmlTexto(uriXml,'Uri');
    let url=null,autenticacaoNecessaria=false;
    try{
      const u=new URL(raw);
      autenticacaoNecessaria=!!(u.username||u.password);
      u.username='';u.password='';
      const safe=u.toString();
      const {validarFonteRTSP}=require('./runtime');
      const fonte=validarFonteRTSP(safe);
      url=fonte.protocolo+'//'+fonte.host+':'+fonte.porta+fonte.caminho;
    }catch{ /* URI pública, inválida ou com esquema não RTSP: não oferecer como fonte utilizável */ }
    profiles.push({nome:name||'Perfil',token:token[1],url,autenticacaoNecessaria});
  }
  return {endpoint:mediaEndpoint,perfis:profiles};
}

/** Diferença (ms) entre o relógio UTC da câmera (resposta de GetSystemDateAndTime) e o deste aparelho. */
function deslocamentoDoRelogio(xml, agora = Date.now()) {
  const utc = /<(?:[\w.-]+:)?UTCDateTime\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?UTCDateTime>/i.exec(String(xml));
  if (!utc) return 0;
  const n = (tag) => Number(xmlTexto(utc[1], tag));
  const [ano, mes, dia, hora, minuto, segundo] = ['Year', 'Month', 'Day', 'Hour', 'Minute', 'Second'].map(n);
  if (![ano, mes, dia, hora, minuto, segundo].every(Number.isInteger) || ano < 2000 || ano > 2100) return 0;
  const camera = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo);
  const d = camera - agora;
  return Math.abs(d) > 366 * 86400000 ? 0 : d;
}

module.exports = { descobrirONVIF, extrairDispositivos, consultarPerfisONVIF, cabecalhoWSSE, deslocamentoDoRelogio, enderecoLocal };
