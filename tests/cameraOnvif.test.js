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
 // v0.103.0: antes, o relógio da câmera (sem autenticação): o token vai com o horário dela (aqui 2 horas atrás)
 const relogio=new Date(Date.now()-2*3600*1000);
 const respostas=[
  `<s:Envelope><s:Body><tds:GetSystemDateAndTimeResponse><tds:SystemDateAndTime><tt:UTCDateTime><tt:Time><tt:Hour>${relogio.getUTCHours()}</tt:Hour><tt:Minute>${relogio.getUTCMinutes()}</tt:Minute><tt:Second>${relogio.getUTCSeconds()}</tt:Second></tt:Time><tt:Date><tt:Year>${relogio.getUTCFullYear()}</tt:Year><tt:Month>${relogio.getUTCMonth()+1}</tt:Month><tt:Day>${relogio.getUTCDate()}</tt:Day></tt:Date></tt:UTCDateTime></tds:SystemDateAndTime></tds:GetSystemDateAndTimeResponse></s:Body></s:Envelope>`,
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
 assert.equal(chamadas.length,4);
 assert.doesNotMatch(chamadas[0].body,/wsse:Security/,'a hora da câmera é pedida sem credencial');
 assert.match(chamadas[0].body,/GetSystemDateAndTime/);
 const crypto=require('node:crypto');
 for(const chamada of chamadas.slice(1)){
  assert.match(chamada.body,/<wsse:Security/);
  assert.match(chamada.body,/<wsse:Username>camera-user<\/wsse:Username>/);
  assert.match(chamada.body,/PasswordDigest/);
  assert.doesNotMatch(chamada.body,/senha-super-secreta/);
  // o digest confere: Base64(SHA1(nonce + created + senha)), com o created no relógio da câmera
  const nonce=Buffer.from(/<wsse:Nonce[^>]*>([^<]+)</.exec(chamada.body)[1],'base64');
  const criado=/<wsu:Created>([^<]+)</.exec(chamada.body)[1];
  const digest=/PasswordDigest">([^<]+)</.exec(chamada.body)[1];
  assert.equal(digest,crypto.createHash('sha1').update(Buffer.concat([nonce,Buffer.from(criado),Buffer.from('senha-super-secreta')])).digest('base64'));
  assert.ok(Math.abs(Date.parse(criado)-relogio.getTime())<60000,'created segue o relógio da câmera');
 }
 assert.equal(resultado.perfis[0].url,'rtsp://192.168.1.20:554/stream1');
});

test('ONVIF: senha recusada vira mensagem clara e segredo restrito a outro endereço não é usado',async()=>{
 const {consultarPerfisONVIF}=require('../src/cameras/onvif');
 const cofre={usar:()=>({U:'u',S:'segredo-xyz'}),hostsDe:()=>['192.168.1.99']};
 let chamadas=0;
 await assert.rejects(()=>consultarPerfisONVIF('http://192.168.1.20/onvif',{cofre,usuarioSecret:'U',senhaSecret:'S',host:'192.168.1.20',fetchFn:async()=>{chamadas++;}}),/não vale para 192\.168\.1\.20/);
 assert.equal(chamadas,0);
 const fault='<s:Envelope><s:Body><s:Fault><s:Code><s:Value>s:Sender</s:Value><s:Subcode><s:Value>ter:NotAuthorized</s:Value></s:Subcode></s:Code></s:Fault></s:Body></s:Envelope>';
 await assert.rejects(()=>consultarPerfisONVIF('http://192.168.1.20/onvif',{cofre:{usar:()=>({U:'u',S:'segredo-xyz'})},usuarioSecret:'U',senhaSecret:'S',fetchFn:async()=>({ok:true,status:200,text:async()=>fault})}),(e)=>/recusou o usuário ou a senha ONVIF/.test(e.message)&&!e.message.includes('segredo-xyz'));
});

test('consulta ONVIF rejeita endpoint público antes de qualquer requisição',async()=>{
 const {consultarPerfisONVIF}=require('../src/cameras/onvif');
 let chamadas=0;
 await assert.rejects(()=>consultarPerfisONVIF('http://8.8.8.8/onvif',{fetchFn:async()=>{chamadas++;}}),/IPv4 privado/);
 assert.equal(chamadas,0);
});
