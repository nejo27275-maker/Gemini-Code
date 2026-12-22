'use strict';
const test=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const os=require('node:os'); const path=require('node:path'); const {EventEmitter}=require('node:events');
const {criarSistemaCameras}=require('../src/cameras');

test('serviço integra cadastro, consentimento, captura RTSP e parada',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-cam-system-')); const children=[];
 const sistema=criarSistemaCameras({arquivoHistorico:path.join(dir,'events.json'),aoQuadro:async()=>({deteccoes:[]}),spawnFn:()=>{const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>c.emit('close',0,null);children.push(c);return c;}});
 sistema.cadastrar({id:'portao',url:'rtsp://192.168.1.50/live'});
 await assert.rejects(()=>sistema.iniciar('portao'),/consentimento/);
 await sistema.iniciar('portao',{consentimento:true});
 assert.equal(sistema.listar()[0].estado,'ativa');
 await sistema.parar('portao'); assert.equal(sistema.listar()[0].estado,'parada');
 await sistema.pararTodas(); fs.rmSync(dir,{recursive:true,force:true});
});


test('parar câmera cancela a análise multimodal pendente e impede novos eventos',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-cam-cancel-')); const children=[];
 let iniciouAnalise; let sinalRecebido;
 const analiseIniciada=new Promise(resolve=>{iniciouAnalise=resolve;});
 const sistema=criarSistemaCameras({arquivoHistorico:path.join(dir,'events.json'),fps:0.2,detector:({signal})=>{
  sinalRecebido=signal; iniciouAnalise();
  return new Promise((resolve,reject)=>{
   if(signal.aborted) return reject(signal.reason);
   signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  });
 },spawnFn:()=>{const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>c.emit('close',0,null);children.push(c);return c;}});
 sistema.cadastrar({id:'portao',url:'rtsp://192.168.1.50/live'});
 await sistema.iniciar('portao',{consentimento:true});
 const jpeg=Buffer.from([0xff,0xd8,0xff,0xd9]);
 children[0].stdout.emit('data',jpeg);
 await analiseIniciada;
 await sistema.parar('portao');
 assert.equal(sinalRecebido.aborted,true);
 assert.equal(sistema.listar()[0].estado,'parada');
 assert.deepEqual(sistema.eventos(),[]);
 fs.rmSync(dir,{recursive:true,force:true});
});


test('timeout cancela análise multimodal travada sem bloquear o fluxo RTSP',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-cam-timeout-')); const children=[];
 let sinalRecebido; let abortou;
 const abortado=new Promise(resolve=>{abortou=resolve;});
 const sistema=criarSistemaCameras({arquivoHistorico:path.join(dir,'events.json'),timeoutAnaliseMs:1000,detector:({signal})=>{
  sinalRecebido=signal;
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{abortou();reject(signal.reason);},{once:true}));
 },spawnFn:()=>{const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>c.emit('close',0,null);children.push(c);return c;}});
 sistema.cadastrar({id:'portao',url:'rtsp://192.168.1.50/live'});
 await sistema.iniciar('portao',{consentimento:true});
 children[0].stdout.emit('data',Buffer.from([0xff,0xd8,0xff,0xd9]));
 await abortado;
 assert.equal(sinalRecebido.aborted,true);
 assert.equal(sistema.listar()[0].estado,'ativa');
 await sistema.parar('portao');
 fs.rmSync(dir,{recursive:true,force:true});
});
