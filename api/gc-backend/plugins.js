'use strict';
const B=require('./_lib');
const configured=(...n)=>n.every(k=>Boolean(process.env[k]));
const C=[
{id:'google',nome:'Google Agenda, Tarefas e Gmail',descricao:'Leitura dos seus compromissos, tarefas e e-mails não lidos.',pronto:()=>configured('GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','GC_TOKEN_ENCRYPTION_KEY','KV_REST_API_URL','KV_REST_API_TOKEN')},
{id:'gemini',nome:'Gemini',descricao:'Usa a chave já configurada na aba Chave.',pronto:()=>true},
{id:'openai',nome:'OpenAI',descricao:'Chat no servidor; requer OPENAI_API_KEY na Vercel.',pronto:()=>configured('OPENAI_API_KEY')},
{id:'anthropic',nome:'Claude',descricao:'Chat no servidor; requer ANTHROPIC_API_KEY na Vercel.',pronto:()=>configured('ANTHROPIC_API_KEY')},
{id:'mcp',nome:'Conectores MCP',descricao:'Ainda requer registro seguro de servidores e permissões por conector.',pronto:()=>false}
];
module.exports=async function(req,res){try{
 if(req.method==='POST'&&(!req.headers.origin||!B.sameOrigin(req)))return B.send(res,403,{erro:'Origem não permitida.'});
 const user=B.requireSession(req),key='gc:plugins:'+user;
 if(req.method==='GET'){const on=await B.read(key,['gemini']);return B.send(res,200,{plugins:C.map(p=>({id:p.id,nome:p.nome,descricao:p.descricao,ligado:on.includes(p.id),pronto:p.pronto()}))})}
 if(req.method!=='POST'){res.setHeader('allow','GET, POST');return B.send(res,405,{erro:'Método não permitido.'})}
 const {id,ligado}=B.body(req),p=C.find(x=>x.id===id);if(!p)return B.send(res,404,{erro:'Plugin não encontrado.'});
 if(ligado&&!p.pronto())return B.send(res,409,{erro:'Este plugin ainda não está configurado no servidor.'});
 const on=await B.read(key,['gemini']),next=ligado?[...new Set([...on,id])]:on.filter(x=>x!==id);await B.write(key,next);
 return B.send(res,200,{plugins:C.map(x=>({id:x.id,nome:x.nome,descricao:x.descricao,ligado:next.includes(x.id),pronto:x.pronto()}))});
}catch(e){return B.handleError(res,e)}};
