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
  const created=await fetch(base+'/api/cases',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({domain:'example.org',category:'phishing',reason:'Relato de página que imita a tela de login e pode coletar credenciais.'})});
  assert.equal(created.status,201);
  const item=(await created.json()).case;
  const noProof=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({state:'substantiated'})});
  assert.equal(noProof.status,400);
  const withProof=await fetch(base+'/api/cases/'+item.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({state:'substantiated',evidence:[{label:'Relatório público',url:'https://example.org/report'}]})});
  assert.equal(withProof.status,200);
  assert.equal((await withProof.json()).case.state,'substantiated');
  const invalid=await fetch(base+'/api/cases',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({domain:'not a domain',reason:'Uma justificativa suficientemente longa para testar validação.'})});
  assert.equal(invalid.status,400);
});
