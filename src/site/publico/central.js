'use strict';
(async function(){
 const $=id=>document.getElementById(id);
 async function api(path,options={}){
   const r=await fetch('/api/gc-backend/'+path,{...options,credentials:'same-origin',headers:{'content-type':'application/json',...(options.headers||{})}});
   const d=await r.json().catch(()=>({}));
   if(!r.ok) throw new Error(d.erro||'Erro HTTP '+r.status);
   return d;
 }
 function status(t,error=false){$('status').textContent=t;$('status').classList.toggle('error',error)}
 function item(text,detail=''){const li=document.createElement('li');const strong=document.createElement('strong');strong.textContent=text;li.append(strong);if(detail){const p=document.createElement('p');p.className='muted';p.textContent=detail;li.append(p)}return li}
 async function loadDay(){
   const d=await api('day');
   if(!d.conectado){$('google-status').textContent='Google ainda não conectado.';$('google-connect').hidden=false;return}
   $('google-status').textContent='Conectado'+(d.conta?' como '+d.conta:'')+'.';
   $('google-connect').hidden=true;$('day-content').hidden=false;
   $('events').replaceChildren(...(d.eventos||[]).map(e=>item(e.titulo,(e.inicio||'')+' · '+(e.local||''))));
   $('tasks').replaceChildren(...(d.tarefas||[]).map(t=>item(t.titulo,t.prazo||t.lista||'')));
   $('emails').textContent='E-mails não lidos: '+(d.emailsNaoLidos||0);
   $('updated').textContent='Atualizado: '+new Date(d.atualizadoEm).toLocaleString();
 }
 async function loadAutomations(){
   const d=await api('automations');const list=$('automations');list.replaceChildren();
   for(const a of d.automacoes||[]){
     const li=item(a.nome,a.descricao||'');
     const row=document.createElement('div');row.className='row';
     const toggle=document.createElement('button');toggle.className='secondary';toggle.textContent=a.ativa?'Pausar':'Ativar';
     toggle.onclick=async()=>{await api('automations',{method:'POST',body:JSON.stringify({acao:'alternar',id:a.id,ativa:!a.ativa})});await loadAutomations()};
     const del=document.createElement('button');del.className='danger';del.textContent='Excluir';
     del.onclick=async()=>{if(!globalThis.confirm('Excluir esta automação?'))return;await api('automations',{method:'POST',body:JSON.stringify({acao:'remover',id:a.id})});await loadAutomations()};
     row.append(toggle,del);li.append(row);list.append(li);
   }
 }
 async function loadPlugins(){
   const d=await api('plugins');const list=$('plugins');list.replaceChildren();
   for(const p of d.plugins||[]){
     const li=item(p.nome,(p.descricao||'')+' · '+(p.pronto?'configurado':'precisa configurar'));
     const b=document.createElement('button');b.className='secondary';b.textContent=p.ligado?'Desativar':'Ativar';b.disabled=!p.pronto;
     b.onclick=async()=>{try{await api('plugins',{method:'POST',body:JSON.stringify({id:p.id,ligado:!p.ligado})});await loadPlugins()}catch(e){status(e.message,true)}};
     li.append(b);list.append(li);
   }
 }
 $('ai-send').onclick=async()=>{
   const prompt=$('ai-prompt').value.trim(),button=$('ai-send');
   if(!prompt){$('ai-status').textContent='Escreva uma mensagem.';return}
   button.disabled=true;$('ai-status').textContent='Aguardando resposta…';$('ai-answer').hidden=true;
   try{
     const d=await api('ai',{method:'POST',body:JSON.stringify({provedor:$('ai-provider').value,prompt})});
     $('ai-answer').textContent=d.resposta;$('ai-answer').hidden=false;
     $('ai-status').textContent='Respondido por '+(d.provedor==='anthropic'?'Claude':'OpenAI')+' · '+d.modelo;
   }catch(e){$('ai-status').textContent=e.message;status(e.message,true)}
   finally{button.disabled=false}
 };
 $('google-connect').onclick=()=>{location.href='/api/gc-backend/google'};
 $('automation-form').onsubmit=async ev=>{ev.preventDefault();try{await api('automations',{method:'POST',body:JSON.stringify({acao:'salvar',nome:$('automation-name').value,descricao:$('automation-description').value})});$('automation-name').value='';$('automation-description').value='';await loadAutomations();status('Automação salva.')}catch(e){status(e.message,true)}};
 try{await api('session',{method:'POST'});await Promise.all([loadDay(),loadAutomations(),loadPlugins()]);status('Backend conectado.')}catch(e){status(e.message,true)}
})();