'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ContadorCruzamento}=require('../src/cameras/linhas');
const caixa=(x,y=400)=>({categoria:'pessoa',caixa:{x:x-20,y:y-40,largura:40,altura:80}});
test('conta cruzamento de linha nos dois sentidos sem persistir rastros',()=>{
 const c=new ContadorCruzamento([{id:'portao',a:{x:500,y:0},b:{x:500,y:1000}}]);
 assert.deepEqual(c.atualizar([caixa(420)],1000),[]);
 assert.deepEqual(c.atualizar([caixa(580)],1500),[{linhaId:'portao',categoria:'pessoa',direcao:'ida'}]);
 assert.deepEqual(c.atualizar([caixa(400)],2000),[{linhaId:'portao',categoria:'pessoa',direcao:'volta'}]);
 c.limpar();
 assert.equal(c.trilhas.size,0);
});
test('não conta salto fora do segmento da linha nem mantém trilhas expiradas',()=>{
 const c=new ContadorCruzamento([{id:'curta',a:{x:500,y:300},b:{x:500,y:700}}],{vidaMs:100});
 c.atualizar([caixa(420,100)],1000);
 assert.deepEqual(c.atualizar([caixa(580,100)],1050),[]);
 c.atualizar([caixa(420,440)],1100);
 assert.deepEqual(c.atualizar([caixa(580,440)],1300),[]);
 assert.equal(c.trilhas.size,1);
});
