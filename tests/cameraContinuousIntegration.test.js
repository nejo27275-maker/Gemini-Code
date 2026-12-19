'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {criarSistemaCameras}=require('../src/cameras');

test('fluxo RTSP integrado chama detector, registra eventos e exige consentimento',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-cam-ai-'));
 const child=new EventEmitter(); child.stdout=new EventEmitter(); child.stderr=new EventEmitter(); child.pid=22;
 child.kill=()=>child.emit('close',0,null);
 let recebido=0;
 const sistema=criarSistemaCameras({
  arquivoHistorico:path.join(dir,'events.json'),
  detector:async({cameraId,frame})=>{
   recebido++; assert.equal(cameraId,'entrada'); assert.ok(Buffer.isBuffer(frame));
   return {deteccoes:[{categoria:'pessoa',caixa:{x:recebido===1?380:580,y:400,largura:40,altura:80}}],contagens:{pessoa:1}};
  },
  spawnFn:()=>child,
 });
 sistema.cadastrar({id:'entrada',url:'rtsp://192.168.1.50/live',linhas:[{id:'portao',a:{x:500,y:0},b:{x:500,y:1000}}]});
 await assert.rejects(()=>sistema.iniciar('entrada'),/consentimento/);
 await sistema.iniciar('entrada',{consentimento:true});
 child.stdout.emit('data',Buffer.from([255,216,1,2,255,217]));
 await new Promise(r=>setTimeout(r,20));
 child.stdout.emit('data',Buffer.from([255,216,3,4,255,217]));
 await new Promise(r=>setTimeout(r,20));
 assert.equal(recebido,2);
 const eventos=sistema.eventos({cameraId:'entrada'});
 assert.equal(eventos.filter(e=>e.tipo==='pessoa').length,1);
 assert.equal(eventos.filter(e=>e.tipo==='cruzamento'&&e.linhaId==='portao').length,1);
 await sistema.parar('entrada');
 fs.rmSync(dir,{recursive:true,force:true});
});
