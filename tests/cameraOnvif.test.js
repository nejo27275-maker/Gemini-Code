'use strict';
const test=require('node:test'); const assert=require('node:assert/strict'); const {EventEmitter}=require('node:events');
const {descobrirONVIF,extrairDispositivos}=require('../src/cameras/onvif');

test('ONVIF filtra endpoints para IPs privados e remove credenciais e parâmetros',()=>{
 const xml='<XAddrs>http://192.168.1.20/onvif/device_service http://8.8.8.8/evil http://user:pass@192.168.1.30/onvif http://192.168.1.21/onvif?token=x</XAddrs>';
 assert.deepEqual(extrairDispositivos(xml),[{endpoint:'http://192.168.1.20:80/onvif/device_service'}]);
});
test('ONVIF envia probe multicast e coleta resposta local',async()=>{
 const s=new EventEmitter(); let destino=null, fechado=false;
 s.bind=(p,cb)=>cb(); s.setMulticastTTL=n=>assert.equal(n,2); s.send=(buf,port,host,cb)=>{destino={port,host,probe:buf.toString()};cb();setImmediate(()=>s.emit('message',Buffer.from('<XAddrs>http://192.168.1.44/onvif/device_service</XAddrs>')));}; s.close=()=>{fechado=true;};
 const r=await descobrirONVIF({timeoutMs:200,createSocket:()=>s});
 assert.equal(destino.port,3702); assert.equal(destino.host,'239.255.255.250'); assert.match(destino.probe,/NetworkVideoTransmitter/);
 assert.equal(r[0].endpoint,'http://192.168.1.44:80/onvif/device_service'); assert.equal(fechado,true);
});
