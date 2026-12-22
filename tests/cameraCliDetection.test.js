'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const camera=require('../src/camera');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');

test('camera.detectar passa modo offline ao detector depois da captura Camera2 simulada',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-camera-cli-'));
 let modoRecebido=null;
 try{
  const resultado=await camera.detectar({
   cwd:dir,manterFoto:true,saida:'captura.jpg',plataforma:'android',modo:'local',
   capturarNativaFn:async({destino})=>{fs.writeFileSync(destino,PNG);return true;},
   detectarFn:async(arquivo,opcoes)=>{modoRecebido=opcoes.modo;return {deteccoes:[],contagens:{},resumo:'vazio'};},
  });
  assert.equal(modoRecebido,'local');
  assert.equal(resultado.resumo,'vazio');
  assert.ok(fs.existsSync(path.join(dir,'captura.jpg')));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
