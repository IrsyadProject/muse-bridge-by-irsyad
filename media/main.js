(()=>{'use strict';const vscode=acquireVsCodeApi();const $=id=>document.getElementById(id);
const messages=$('messages'),send=$('send'),prompt=$('prompt'),cancel=$('cancel'),mode=$('mode');
let busy=false,connected=false,activePath='',copier=0,progress=null,pendingPrompt=null;const streams=new Map(),copyButtons=new Map();const emit=(type,data={})=>vscode.postMessage({type,...data});
const nearBottom=()=>messages.scrollHeight-messages.scrollTop-messages.clientHeight<100;
function scroll(follow=true){if(follow)messages.scrollTop=messages.scrollHeight;}
function button(label,click,cls){const b=document.createElement('button');b.textContent=label;if(cls)b.className=cls;b.addEventListener('click',click);return b;}
function copyButton(text){const id='copy-'+(++copier);const b=button('Copy',()=>emit('copy',{id,text}),'copy');b.title='Copy code';copyButtons.set(id,b);return b;}
function addInline(el,text){for(const token of MuseFormat.inline(text)){if(token.type==='text')el.append(document.createTextNode(token.text));else{const n=document.createElement(token.type==='code'?'code':'strong');n.textContent=token.text;el.append(n);}}}
function renderMarkdown(el,text){el.replaceChildren();for(const b of MuseFormat.blocks(text)){
 if(b.type==='code'){const frame=document.createElement('section');frame.className='code-block';const toolbar=document.createElement('div');toolbar.className='code-head';const lang=document.createElement('span');lang.textContent=b.lang;toolbar.append(lang,copyButton(b.text));const pre=document.createElement('pre');const code=document.createElement('code');code.textContent=b.text;pre.append(code);frame.append(toolbar,pre);el.append(frame);}
 else if(b.type==='list'){const list=document.createElement(b.ordered?'ol':'ul');for(const item of b.items){const li=document.createElement('li');addInline(li,item);list.append(li);}el.append(list);}
 else{const n=document.createElement(b.type==='heading'?'h'+Math.min(6,b.level+2):'p');addInline(n,b.text);el.append(n);}
}}
function message(role,text,stream=false){
 const follow=nearBottom();$('welcome').hidden=true;const el=document.createElement('article');el.className='message '+role;
 const head=document.createElement('div');head.className='message-head';const badge=document.createElement('span');badge.className='speaker';badge.textContent=role==='user'?'You':role==='assistant'?'Muse':'Notice';head.append(badge);
 const body=document.createElement('div');body.className='message-body';if(role==='assistant'&&!stream)renderMarkdown(body,text);else body.textContent=text;el.append(head,body);messages.append(el);scroll(follow);return body;
}
function refresh(){
 send.disabled=busy||!connected||!prompt.value.trim();
 prompt.disabled=false;mode.disabled=busy;$('active').disabled=busy||!activePath;$('attach').disabled=busy;$('autoEdits').disabled=busy;
 cancel.hidden=!busy;send.hidden=busy;$('work').textContent=busy?'Working…':'';
 $('start').hidden=connected;$('agentAccess').hidden=mode.value!=='agent';
 send.replaceChildren(document.createTextNode(mode.value==='agent'?'Run agent':'Send'),document.createTextNode(' ↑'));
 $('hint').textContent=mode.value==='agent'?'Run agent grants workspace read access for this task.':'Send shares your message and selected files with Muse.ai.';
}
function submit(){if(busy||!connected||!prompt.value.trim())return;busy=true;pendingPrompt=prompt.value;refresh();emit('send',{prompt:pendingPrompt,mode:mode.value,includeActive:$('active').checked,workspaceAccess:mode.value==='agent',autoEdits:mode.value==='agent'&&$('autoEdits').checked});}
send.onclick=submit;cancel.onclick=()=>emit('cancel');
prompt.oninput=refresh;mode.onchange=()=>{$('autoEdits').checked=false;refresh();};prompt.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();submit();}};
for(const type of ['check','start','setup','stop','attach','website'])$(type).onclick=()=>{if(type==='setup'||type==='stop')$('settings').open=false;emit(type);};
$('autocomplete').onchange=()=>emit('autocomplete',{enabled:$('autocomplete').checked});
for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>{prompt.value=b.dataset.prompt;prompt.focus();refresh();};
window.addEventListener('message',({data:m})=>{switch(m.type){
 case 'status':connected=!!m.online;$('status').textContent=m.message;$('status').title=m.message;$('dot').className='dot '+(connected?'connected':'');refresh();break;
 case 'preferences':$('autocomplete').checked=!!m.autocomplete;break;
 case 'context':activePath=m.active||'';$('activeName').textContent=activePath?activePath.split('/').pop():'';$('activeName').title=activePath;if(!activePath)$('active').checked=false;$('files').replaceChildren();for(const file of m.files){const chip=document.createElement('div');chip.className='chip';chip.title=file;const label=document.createElement('span');label.textContent=file;const remove=button('×',()=>{if(!busy)emit('remove',{path:file});});remove.title='Remove '+file;chip.append(label,remove);$('files').append(chip);}refresh();break;
 case 'busy':busy=!!m.value;if(!busy){$('autoEdits').checked=false;progress=null;pendingPrompt=null;}refresh();break;
 case 'cancelled':busy=false;progress=null;pendingPrompt=null;refresh();break;
 case 'user':if(prompt.value===pendingPrompt)prompt.value='';pendingPrompt=null;refresh();message('user',m.text);break;
 case 'assistant':message('assistant',m.text);break;
 case 'notice':message('notice',m.text);break;
 case 'streamStart':{const body=message('assistant','',true);body.classList.add('streaming');streams.set(m.id,{body,text:''});break;}
 case 'streamDelta':case 'streamReplace':{const s=streams.get(m.id);if(s){const follow=nearBottom();s.text=m.type==='streamDelta'?s.text+m.delta:m.text;s.body.textContent=s.text;scroll(follow);}break;}
 case 'streamEnd':{const s=streams.get(m.id);if(s){const follow=nearBottom();s.body.classList.remove('streaming');renderMarkdown(s.body,s.text+(m.failed?'\n\n[Response incomplete]':''));streams.delete(m.id);scroll(follow);}break;}
 case 'step':{const follow=nearBottom();if(!progress){progress=document.createElement('section');progress.className='agent-progress';messages.append(progress);}const line=document.createElement('div');line.className='step';const count=document.createElement('span');count.className='step-count';count.textContent=m.step+'/'+m.maxSteps;const label=document.createElement('span');label.textContent=m.label;line.append(count,label);progress.append(line);scroll(follow);break;}
 case 'copied':{const b=copyButtons.get(m.id);if(b){b.textContent='Copied';setTimeout(()=>{b.textContent='Copy';},1200);}break;}
}});refresh();emit('ready');
})();
