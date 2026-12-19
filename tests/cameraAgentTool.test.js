'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const midia=require('../src/tools/midiaTools');
const plugins=require('../src/plugins');

test('camera IP is exposed by the media tool and camera plugin',()=>{
 const declaracao=midia.declarations.find(d=>d.name==='camera_ip');
 assert.ok(declaracao);
 assert.deepEqual(declaracao.parameters.properties.acao.enum,['descobrir','perfis','cadastrar','iniciar','parar','listar','eventos','apagar_historico']);
 assert.ok(declaracao.parameters.properties.zonas);
 assert.ok(declaracao.parameters.properties.linhas);
 const camera=plugins.CATALOGO.find(p=>p.id==='camera');
 assert.ok(camera.ferramentas.includes('camera_ip'));
});
