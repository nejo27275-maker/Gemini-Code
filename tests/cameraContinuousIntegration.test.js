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
   return {deteccoes:[{categoria:'pessoa'}],contagens:{pessoa:1}};
  },
  spawnFn:()=>child,
 });
 sistema.cadastrar({id:'entrada',url:'rtsp://192.168.1.50/live',linhas:[{id:'portao',a:{x:500,y:0},b:{x:500,y:1000}}]});
 await assert.rejects(()=>sistema.iniciar('entrada'),/consentimento/);
 await sistema.iniciar('entrada',{consentimento:true});
 child.stdout.emit('data',Buffer.from([255,216,1,2,255,217]));
 await new Promise(r=>setTimeout(r,20));
 assert.equal(recebido,1);
 assert.equal(sistema.eventos({cameraId:'entrada'}).length,1);
 await sistema.parar('entrada');
 fs.rmSync(dir,{recursive:true,force:true});
});
