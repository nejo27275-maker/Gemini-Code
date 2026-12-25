'use strict';
const B=require('./_lib');
const MODELOS={openai:process.env.GC_OPENAI_MODEL||'gpt-4.1-mini',anthropic:process.env.GC_ANTHROPIC_MODEL||'claude-sonnet-4-5'};
function promptVal(v){if(typeof v!=='string'||!v.trim())throw Object.assign(new Error('Escreva uma mensagem.'),{status:400});if(v.length>12000)throw Object.assign(new Error('A mensagem passou do limite de 12.000 caracteres.'),{status:413});return v.trim()}
async function chamar(provider,prompt){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),9000);
 try{
  let url,headers,payload;
  if(provider==='openai'){url='https://api.openai.com/v1/chat/completions';headers={authorization:'Bearer '+B.secret('OPENAI_API_KEY'),'content-type':'application/json'};payload={model:MODELOS.openai,messages:[{role:'user',content:prompt}],max_tokens:1024}}
  else if(provider==='anthropic'){url='https://api.anthropic.com/v1/messages';headers={'x-api-key':B.secret('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01','content-type':'application/json'};payload={model:MODELOS.anthropic,max_tokens:1024,messages:[{role:'user',content:prompt}]}}
  else throw Object.assign(new Error('Provedor não suportado.'),{status:400});
  const r=await fetch(url,{method:'POST',headers,body:JSON.stringify(payload),signal:c.signal,redirect:'error'}),d=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(new Error(r.status===429?'Limite de uso do provedor atingido.':'O provedor recusou a solicitação. Confira a chave e o modelo configurados.'),{status:r.status===429?429:502});
  const answer=provider==='openai'?d.choices?.[0]?.message?.content:(d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n');
  if(typeof answer!=='string'||!answer.trim())throw Object.assign(new Error('O provedor respondeu sem texto.'),{status:502});
  return{resposta:answer.slice(0,30000),provedor:provider,modelo:MODELOS[provider]};
 }catch(e){if(e.name==='AbortError')throw Object.assign(new Error('O provedor demorou mais de 9 segundos para responder. Tente novamente.'),{status:504});throw e}
 finally{clearTimeout(timer)}
}
module.exports=async function(req,res){try{
 if(req.method!=='POST'){res.setHeader('allow','POST');return B.send(res,405,{erro:'Método não permitido.'})}
 if(!req.headers.origin||!B.sameOrigin(req))return B.send(res,403,{erro:'Origem não permitida.'});
 B.requireSession(req);const d=B.body(req);return B.send(res,200,await chamar(d.provedor,promptVal(d.prompt)));
}catch(e){return B.handleError(res,e)}};
