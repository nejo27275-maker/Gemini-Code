'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { conferirModo } = require('./sistemaDoTeste');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validarFonteRTSP, FilaQuadros, contarEmZonas, filtroDesfoqueRegiao, RegistroEventos, GerenciadorCamera } = require('../src/cameras/runtime');

test('RTSP aceita apenas IP privado sem credenciais nem query', () => {
  assert.deepEqual(validarFonteRTSP('rtsp://192.168.1.20:554/live'), { protocolo:'rtsp:', host:'192.168.1.20', porta:554, caminho:'/live' });
  for (const u of ['https://192.168.1.2/a','rtsp://user:pass@192.168.1.2/a','rtsp://8.8.8.8/a','rtsp://192.168.1.2/a?token=x','rtsp://localhost/a']) assert.throws(() => validarFonteRTSP(u));
});
test('fila limitada descarta quadro antigo e mantém os mais recentes', () => {
  const q = new FilaQuadros(2); q.adicionar(Buffer.from('1')); q.adicionar(Buffer.from('2')); q.adicionar(Buffer.from('3'));
  assert.equal(q.tamanho,2); assert.equal(q.descartados,1); assert.equal(q.retirar().toString(),'2');
});
test('contagem por polígono usa centro da caixa sem identidade persistente', () => {
  const r = contarEmZonas([{caixa:{x:100,y:100,largura:100,altura:100}},{caixa:{x:800,y:800,largura:100,altura:100}}],[{id:'entrada',poligono:[{x:0,y:0},{x:500,y:0},{x:500,y:500},{x:0,y:500}]}]);
  assert.equal(r.entrada,1);
});
test('filtro desfoca região manual sem OCR', () => {
  assert.match(filtroDesfoqueRegiao({x:100,y:100,largura:200,altura:200}),/boxblur=20/);
  assert.throws(() => filtroDesfoqueRegiao({x:900,y:900,largura:200,altura:200}));
});
test('eventos têm retenção, limite, sem URL ou credenciais e podem ser apagados', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gc-cameras-')); const arquivo=path.join(dir,'events.json'); let now=100000000;
  const store=new RegistroEventos({arquivo,retencaoDias:1,maxEventos:2,agora:()=>now});
  store.adicionar({cameraId:'entrada',tipo:'movimento'}); now+=1000; store.adicionar({cameraId:'entrada',tipo:'pessoa',quantidade:2});
  now+=1000; store.adicionar({cameraId:'entrada',tipo:'veiculo'});
  assert.equal(store.listar().length,2); conferirModo(arquivo, 0o600);
  store.apagar(); assert.equal(store.listar().length,0); fs.rmSync(dir,{recursive:true,force:true});
});
test('gerenciador exige consentimento e limita fluxos simultâneos', async () => {
  const abertos=[]; const g=new GerenciadorCamera({maxStreams:1,abrir:async x=>abertos.push(x.id),fechar:async()=>{}});
  g.cadastrar({id:'a',url:'rtsp://192.168.1.20/live'}); g.cadastrar({id:'b',url:'rtsp://192.168.1.21/live'});
  await assert.rejects(()=>g.iniciar('a'),/consentimento/); await g.iniciar('a',{consentimento:true});
  await assert.rejects(()=>g.iniciar('b',{consentimento:true}),/Limite/); await g.parar('a'); await g.iniciar('b',{consentimento:true});
  assert.deepEqual(abertos,['a','b']); await g.pararTodas();
});
