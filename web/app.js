/* global document, window */
'use strict';
const root = document.getElementById('root');
const state = { sessions: [], currentId: null, busy: false, authRequired: false };
const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
};
async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || ('HTTP ' + response.status));
  return data;
}
function showLogin(message = '') {
  root.replaceChildren();
  const card = el('section',{className:'login-card'},[
    el('h1',{text:'Gemini Code'}),
    el('p',{text:'Entre para abrir seu espaço de conversas.'}),
  ]);
  const form = el('form');
  const input = el('input',{type:'password',placeholder:'Senha de acesso',autocomplete:'current-password',required:'true'});
  const error = el('div',{className:'error',text:message});
  const submit = el('button',{type:'submit',text:'Entrar'});
  form.append(input,error,submit);
  form.addEventListener('submit',async event=>{
    event.preventDefault(); submit.disabled=true; error.textContent='Entrando…';
    try { await api('/api/login',{method:'POST',body:JSON.stringify({password:input.value})}); await boot(); }
    catch(err){ error.textContent=err.message; }
    finally { submit.disabled=false; }
  });
  card.append(form); root.append(el('div',{className:'login'},[card]));
}
function renderShell(){
  root.replaceChildren();
  const app=el('div',{className:'app'});
  const sidebar=el('aside',{className:'sidebar',id:'sidebar'});
  const brand=el('div',{className:'brand'},[el('span',{className:'brand-mark',text:'G'}),el('span',{text:'Gemini Code'})]);
  const newBtn=el('button',{className:'new',text:'+  Nova conversa',onclick:()=>createSession()});
  const label=el('div',{className:'list-head',text:'Recentes'});
  const history=el('nav',{className:'history',id:'history','aria-label':'Conversas anteriores'});
  const foot=el('div',{className:'sidebar-foot',text:'As conversas ficam salvas neste servidor. Ferramentas de sistema ficam desativadas no chat web.'});
  sidebar.append(brand,newBtn,label,history,foot);
  const main=el('main',{className:'main'});
  const top=el('header',{className:'top'});
  const toggle=el('button',{className:'mobile-toggle',text:'☰',onclick:()=>sidebar.classList.toggle('open')});
  const title=el('div',{className:'top-title',id:'title',text:'Nova conversa'});
  const status=el('div',{className:'status',id:'status',text:'Conectado'});
  const remove=el('button',{className:'delete',id:'delete',text:'Excluir',onclick:deleteCurrentSession});
  top.append(toggle,title,remove,status);
  const messages=el('section',{className:'messages',id:'messages','aria-live':'polite'});
  const composerWrap=el('div',{className:'composer-wrap'});
  const composer=el('form',{className:'composer',id:'composer'});
  const textarea=el('textarea',{id:'prompt',placeholder:'Envie uma mensagem…',rows:'1','aria-label':'Mensagem'});
  const send=el('button',{className:'send',type:'submit',text:'Enviar'});
  composer.append(textarea,send);
  composer.addEventListener('submit',sendMessage);
  textarea.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();composer.requestSubmit();}});
  textarea.addEventListener('input',()=>{textarea.style.height='auto';textarea.style.height=Math.min(textarea.scrollHeight,180)+'px';});
  composerWrap.append(composer,el('div',{className:'hint',text:'Enter envia • Shift + Enter quebra a linha'}));
  main.append(top,messages,composerWrap); app.append(sidebar,main); root.append(app);
}
function renderHistory(){
  const list=document.getElementById('history'); if(!list)return; list.replaceChildren();
  for(const item of state.sessions){
    const button=el('button',{className:'item'+(item.id===state.currentId?' active':''),text:item.name||'Nova conversa',title:item.name||'Nova conversa',onclick:()=>openSession(item.id)});
    list.append(button);
  }
}
function renderMessages(history){
  const area=document.getElementById('messages'); area.replaceChildren();
  if(!history.length){area.append(el('div',{className:'welcome'},[el('h1',{text:'Como posso ajudar?' }),el('p',{text:'Converse com seu modelo configurado. O histórico aparece na lateral.'})]));return;}
  for(const item of history){
    const user=item.role==='user';
    const message=el('article',{className:'message '+(user?'user':'assistant')});
    message.append(el('div',{className:'avatar',text:user?'Você':'GC'}));
    const body=el('div',{className:'body'});
    body.append(el('p',{text:item.text}));
    message.append(body); area.append(message);
  }
  area.scrollTop=area.scrollHeight;
}
async function refreshSessions(){
  const data=await api('/api/sessions');state.sessions=data.sessions||[];renderHistory();
}
async function openSession(id){
  try{
    const data=await api('/api/sessions/'+encodeURIComponent(id));
    state.currentId=id; document.getElementById('title').textContent=data.session.name||'Conversa';
    renderMessages(data.history||[]); await refreshSessions();
    document.getElementById('sidebar').classList.remove('open');
  }catch(error){setStatus(error.message);}
}
async function deleteCurrentSession(){
  if(!state.currentId||!window.confirm('Excluir esta conversa permanentemente?'))return;
  const id=state.currentId;
  try{
    await api('/api/sessions/'+encodeURIComponent(id),{method:'DELETE'});
    state.currentId=null;await refreshSessions();
    if(state.sessions.length)await openSession(state.sessions[0].id);else await createSession();
  }catch(error){setStatus(error.message);}
}
async function createSession(){
  try{
    const data=await api('/api/sessions',{method:'POST',body:JSON.stringify({name:'Nova conversa'})});
    state.currentId=data.session.id; document.getElementById('title').textContent=data.session.name;
    renderMessages([]); await refreshSessions();
    document.getElementById('prompt').focus();
    document.getElementById('sidebar').classList.remove('open');
  }catch(error){setStatus(error.message);}
}
function setStatus(value){const node=document.getElementById('status');if(node)node.textContent=value;}
async function sendMessage(event){
  event.preventDefault(); if(state.busy)return;
  const input=document.getElementById('prompt');const message=input.value.trim();if(!message)return;
  try{
    if(!state.currentId) await createSession();
    if(!state.currentId)return;
    state.busy=true;const button=document.querySelector('.send');button.disabled=true;
    const localHistory=Array.from(document.querySelectorAll('.message')).map(node=>({role:node.classList.contains('user')?'user':'assistant',text:node.querySelector('.body p').textContent}));
    localHistory.push({role:'user',text:message});renderMessages(localHistory);input.value='';input.style.height='auto';setStatus('Pensando…');
    const result=await api('/api/chat',{method:'POST',body:JSON.stringify({sessionId:state.currentId,message})});
    renderMessages(result.history||[]);document.getElementById('title').textContent=result.name||'Conversa';await refreshSessions();setStatus('Conectado');
  }catch(error){setStatus(error.message);}
  finally{state.busy=false;const button=document.querySelector('.send');if(button)button.disabled=false;input.focus();}
}
async function boot(){
  try{
    const health=await api('/healthz');state.authRequired=health.authenticationRequired===true;
    if(state.authRequired){
      try{await api('/api/config');}catch(error){if(error.message==='Faça login para continuar.')return showLogin();}
    }
    renderShell();await refreshSessions();
    if(state.sessions.length)await openSession(state.sessions[0].id);else await createSession();
  }catch(error){showLogin(error.message);}
}
boot();