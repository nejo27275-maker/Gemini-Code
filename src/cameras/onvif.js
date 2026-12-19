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
module.exports = { descobrirONVIF, extrairDispositivos };
