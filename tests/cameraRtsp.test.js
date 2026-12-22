'use strict';
const test=require('node:test'); const assert=require('node:assert/strict'); const {EventEmitter}=require('node:events');
const {abrirFluxoRTSP}=require('../src/cameras/rtsp'); const {validarFonteRTSP}=require('../src/cameras/runtime');

test('RTSP inicia FFmpeg sem shell e entrega JPEG com fila de processamento unitária', async()=>{
 const child=new EventEmitter(); child.stdout=new EventEmitter(); child.stderr=new EventEmitter(); child.pid=42; child.kill=()=>{child.emit('close',0,null);};
 let args, chamadas=0, liberar;
 const gate=new Promise(r=>liberar=r);
 const fluxo=abrirFluxoRTSP({fonte:validarFonteRTSP('rtsp://192.168.1.20/live'),spawnFn:(bin,a,opts)=>{args=a; assert.equal(opts.shell,false); return child;},aoQuadro:async b=>{chamadas++; assert.deepEqual([...b],[255,216,1,2,255,217]); await gate;}});
 assert.ok(args.includes('-rtsp_transport')); assert.equal(args.includes('rtsp://192.168.1.20:554/live'),true);
 const jpg=Buffer.from([255,216,1,2,255,217]); child.stdout.emit('data',Buffer.concat([jpg,jpg]));
 await new Promise(r=>setImmediate(r)); assert.equal(chamadas,1); liberar(); await new Promise(r=>setImmediate(r));
 child.kill(); await fluxo.parar(); assert.equal(fluxo.status().ativo,false);
});
test('RTSP rejeita callbacks ausentes e limites de FPS excessivos',()=>{
 const fonte=validarFonteRTSP('rtsp://192.168.1.20/live');
 assert.throws(()=>abrirFluxoRTSP({fonte}),/callback/);
 assert.throws(()=>abrirFluxoRTSP({fonte,aoQuadro:()=>{},fps:10}),/FPS/);
});

test('RTSP tenta reconectar com backoff limitado após queda inesperada',async()=>{
 const children=[];
 const fluxo=abrirFluxoRTSP({
  fonte:validarFonteRTSP('rtsp://192.168.1.20/live'),
  aoQuadro:async()=>{},
  maxTentativas:1,
  backoffInicialMs:5,
  spawnFn:()=>{
   const child=new EventEmitter(); child.stdout=new EventEmitter(); child.stderr=new EventEmitter();
   child.kill=()=>child.emit('close',0,null);
   children.push(child); return child;
  },
 });
 children[0].emit('close',1,null);
 await new Promise(r=>setTimeout(r,20));
 assert.equal(children.length,2);
 await fluxo.parar();
 assert.equal(fluxo.status().ativo,false);
});
