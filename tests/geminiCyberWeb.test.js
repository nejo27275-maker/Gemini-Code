'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

test('Gemini Cyber web API registra casos e exige fonte HTTPS para confirmar',async(t)=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'gemini-cyber-'));
  const port=43000+Math.floor(Math.random()*1000);
  const child=spawn(process.execPath,[path.join(__dirname,'../cyber-web/server.js')],{env:{...process.env,HOME:home,GEMINI_CYBER_PORT:String(port)},stdio:'ignore'});
  const base='http://127.0.0.1:'+port;
  t.after(()=>{child.kill('SIGTERM');fs.rmSync(home,{recursive:true,force:true})});
  let ready=false;
  for(let i=0;i<50;i++){try{const r=await fetch(base+'/api/health');if(r.ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,100))}
  assert.equal(ready,true,'servidor iniciou');
  // v0.84.0: as mudanças exigem a origem do próprio painel (proteção contra CSRF); sem ela, 403
  const semOrigem=await fetch(base+'/api/usb/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'test-api'})});
  assert.equal(semOrigem.status,403);
  const usbStatus=await (await fetch(base+'/api/usb/status')).json();
  assert.ok(Array.isArray(usbStatus.modules));
  assert.ok(usbStatus.permissionScopes.includes('create_local_api'));
  const denied=await fetch(base+'/api/usb/api',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({name:'test-api'})});
  assert.equal(denied.status,400);
  const grant=await fetch(base+'/api/usb/permissions',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({scope:'create_local_api',allowed:true})});
  assert.equal(grant.status,200);
  const built=await fetch(base+'/api/usb/api',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({name:'test-api'})});
  assert.equal(built.status,201);
  assert.equal(fs.existsSync(path.join(home,'Gemini-Code-APIs','test-api','server.js')),true);
  const page=await (await fetch(base+'/')).text();
  assert.match(page,/id="homeView"/);
  assert.match(page,/id="cyberView"/);
  assert.match(page,/id="usbView"/);
  assert.match(page,/USB Manager/);
  assert.match(page,/data-view="cyber"/);
  assert.match(page,/CENTRAL GEMINI-CODE/);
  assert.match(page,/Modo pendrive/);
  const initial=await (await fetch(base+'/api/cases')).json();
  assert.deepEqual(initial.cases.map(x=>x.domain).sort(),['pornhub.com','xvideos.com']);
  const created=await fetch(base+'/api/cases',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({domain:'example.org',category:'phishing',reason:'Relato de página que imita a tela de login e pode coletar credenciais.'})});
  assert.equal(created.status,201);
  const item=(await created.json()).case;
  // v0.84.0: a conclusão passa pela revisão humana (pendente -> em análise -> fundamentado), como o servidor exige
  const pulando=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({state:'substantiated'})});
  assert.equal(pulando.status,409);
  const emAnalise=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({state:'reviewing'})});
  assert.equal(emAnalise.status,200);
  const noProof=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({state:'substantiated'})});
  assert.equal(noProof.status,400);
  const withProof=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({state:'substantiated',evidence:[{label:'Relatório público',url:'https://example.org/report'}]})});
  assert.equal(withProof.status,200);
  assert.equal((await withProof.json()).case.state,'substantiated');
  const invalid=await fetch(base+'/api/cases',{method:'POST',headers:{'content-type':'application/json',origin:base},body:JSON.stringify({domain:'not a domain',reason:'Uma justificativa suficientemente longa para testar validação.'})});
  assert.equal(invalid.status,400);
});
