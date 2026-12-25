'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const handler=require('../api/gc-backend/ai');
function sessao(secret){const id='a'.repeat(48),exp=String(Date.now()+60000),base=id+'.'+exp;return base+'.'+crypto.createHmac('sha256',secret).update(base).digest('base64url')}
function response(){const out={headers:{},statusCode:0,body:''};out.setHeader=(k,v)=>{out.headers[k]=v};out.end=v=>{out.body=v||''};return out}
async function chamar(provider,fetchReply,prompt='Teste'){
 const old={...process.env},original=global.fetch;
 try{
  process.env.GC_SESSION_SECRET='test-session-secret';process.env.OPENAI_API_KEY='test-openai-secret';process.env.ANTHROPIC_API_KEY='test-anthropic-secret';
  global.fetch=async(url,init)=>{assert.equal(init.redirect,'error');return{ok:true,status:200,json:async()=>fetchReply(url,init)}};
  const res=response();await handler({method:'POST',headers:{origin:'https://example.test',host:'example.test',cookie:'gc_session='+encodeURIComponent(sessao(process.env.GC_SESSION_SECRET))},body:{provedor:provider,prompt}},res);
  return{res,data:JSON.parse(res.body)};
 }finally{global.fetch=original;for(const k of Object.keys(process.env))if(!(k in old))delete process.env[k];Object.assign(process.env,old)}
}
test('endpoint chama OpenAI com chave apenas no servidor e devolve o texto',async()=>{
 const {res,data}=await chamar('openai',async(url,init)=>{assert.equal(url,'https://api.openai.com/v1/chat/completions');assert.equal(init.headers.authorization,'Bearer test-openai-secret');return{choices:[{message:{content:'Resposta OpenAI'}}]}});
 assert.equal(res.statusCode,200);assert.equal(data.resposta,'Resposta OpenAI');
});
test('endpoint chama Anthropic com cabeçalho próprio e devolve o texto',async()=>{
 const {res,data}=await chamar('anthropic',async(url,init)=>{assert.equal(url,'https://api.anthropic.com/v1/messages');assert.equal(init.headers['x-api-key'],'test-anthropic-secret');return{content:[{type:'text',text:'Resposta Claude'}]}});
 assert.equal(res.statusCode,200);assert.equal(data.resposta,'Resposta Claude');
});
test('endpoint rejeita provedor desconhecido e mensagem vazia sem chamar APIs externas',async()=>{
 const unknown=await chamar('outro',async()=>{throw new Error('não deveria chamar')});assert.equal(unknown.res.statusCode,400);
 const empty=await chamar('openai',async()=>{throw new Error('não deveria chamar')},'  ');assert.equal(empty.res.statusCode,400);
});
