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

test('consulta perfis ONVIF e remove credenciais embutidas da URI RTSP',async()=>{
 const {consultarPerfisONVIF}=require('../src/cameras/onvif');
 const chamadas=[];
 const respostas=[
  '<s:Envelope><s:Body><tds:GetCapabilitiesResponse><tt:Media><tt:XAddr>http://192.168.1.20:80/onvif/media</tt:XAddr></tt:Media></tds:GetCapabilitiesResponse></s:Body></s:Envelope>',
  '<s:Envelope><s:Body><trt:GetProfilesResponse><trt:Profiles token="profile1"><tt:Name>Main</tt:Name></trt:Profiles></trt:GetProfilesResponse></s:Body></s:Envelope>',
  '<s:Envelope><s:Body><trt:GetStreamUriResponse><tt:Uri>rtsp://camerauser:secret@192.168.1.20:554/stream1</tt:Uri></trt:GetStreamUriResponse></s:Body></s:Envelope>',
 ];
 const resultado=await consultarPerfisONVIF('http://192.168.1.20/onvif/device_service',{
  fetchFn:async(url,opts)=>{chamadas.push({url,opts});return {ok:true,status:200,text:async()=>respostas.shift()};}
 });
 assert.equal(chamadas.length,3);
 assert.equal(resultado.perfis[0].url,'rtsp://192.168.1.20:554/stream1');
 assert.equal(resultado.perfis[0].autenticacaoNecessaria,true);
 assert.equal(JSON.stringify(resultado).includes('secret'),false);
});

test('consulta ONVIF usa WS-Security com segredos resolvidos no cofre sem enviar senha em texto',async()=>{
 const {consultarPerfisONVIF}=require('../src/cameras/onvif');
 const chamadas=[];
 const respostas=[
  '<s:Envelope><s:Body><tds:GetCapabilitiesResponse><tt:Media><tt:XAddr>http://192.168.1.20:80/onvif/media</tt:XAddr></tt:Media></tds:GetCapabilitiesResponse></s:Body></s:Envelope>',
  '<s:Envelope><s:Body><trt:GetProfilesResponse><trt:Profiles token="profile1"><tt:Name>Main</tt:Name></trt:Profiles></trt:GetProfilesResponse></s:Body></s:Envelope>',
  '<s:Envelope><s:Body><trt:GetStreamUriResponse><tt:Uri>rtsp://192.168.1.20:554/stream1</tt:Uri></trt:GetStreamUriResponse></s:Body></s:Envelope>',
 ];
 const cofre={usar(nomes){
  assert.deepEqual(nomes,['CAM_USER','CAM_PASS']);
  return {CAM_USER:'camera-user',CAM_PASS:'senha-super-secreta'};
 }};
 const resultado=await consultarPerfisONVIF('http://192.168.1.20/onvif/device_service',{
  cofre,usuarioSecret:'CAM_USER',senhaSecret:'CAM_PASS',
  fetchFn:async(url,opts)=>{chamadas.push({url,body:opts.body});return {ok:true,status:200,text:async()=>respostas.shift()};}
 });
 assert.equal(chamadas.length,3);
 for(const chamada of chamadas){
  assert.match(chamada.body,/<wsse:Security/);
  assert.match(chamada.body,/<wsse:Username>camera-user<\\/wsse:Username>/);
  assert.match(chamada.body,/PasswordDigest/);
  assert.doesNotMatch(chamada.body,/senha-super-secreta/);
 }
 assert.equal(resultado.perfis[0].url,'rtsp://192.168.1.20:554/stream1');
});

test('consulta ONVIF rejeita endpoint público antes de qualquer requisição',async()=>{
 const {consultarPerfisONVIF}=require('../src/cameras/onvif');
 let chamadas=0;
 await assert.rejects(()=>consultarPerfisONVIF('http://8.8.8.8/onvif',{fetchFn:async()=>{chamadas++;}}),/IPv4 privado/);
 assert.equal(chamadas,0);
});
