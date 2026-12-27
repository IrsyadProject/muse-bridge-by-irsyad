(()=>{'use strict';const vscode=acquireVsCodeApi();const $=id=>document.getElementById(id);
const messages=$('messages'),send=$('send'),prompt=$('prompt'),cancel=$('cancel'),mode=$('mode');
let busy=false,connected=false,activePath='',copier=0,progress=null,pendingPrompt=null;const streams=new Map(),copyButtons=new Map();const emit=(type,data={})=>vscode.postMessage({type,...data});
const nearBottom=()=>messages.scrollHeight-messages.scrollTop-messages.clientHeight<100;
function scroll(follow=true){if(follow)messages.scrollTop=messages.scrollHeight;}
function button(label,click,cls){const b=document.createElement('button');b.textContent=label;if(cls)b.className=cls;b.addEventListener('click',click);return b;}
const copyOwners=new WeakMap();
function copyButton(text,owner,label='Copy'){const id='copy-'+(++copier);const b=button(label,()=>emit('copy',{id,text}),'copy');b.title=label==='Copy response'?'Copy response as Markdown':'Copy code';copyButtons.set(id,b);if(owner){if(!copyOwners.has(owner))copyOwners.set(owner,new Set());copyOwners.get(owner).add(id);}return b;}
function clearCopies(owner){for(const id of copyOwners.get(owner)||[])copyButtons.delete(id);copyOwners.delete(owner);}
function addInline(el,text,depth=0){
 if(depth>12){el.append(document.createTextNode(text));return;}
 for(const token of MuseFormat.inline(text)){
  if(token.type==='text'){el.append(document.createTextNode(token.text));continue;}
  const tags={code:'code',strong:'strong',em:'em',strike:'del',link:'a'};
  const n=document.createElement(tags[token.type]||'span');
  if(token.type==='code')n.textContent=token.text;
  else addInline(n,token.text,depth+1);
  if(token.type==='link'){n.href=token.url;n.title=token.url;n.addEventListener('click',e=>{e.preventDefault();emit('openLink',{url:token.url});});}
  el.append(n);
 }
}
function renderBlocks(el,text,owner,depth=0){
 if(depth>24){el.textContent=text;return;}
 for(const b of MuseFormat.blocks(text,depth)){
  if(b.type==='code'){
   const frame=document.createElement('section');frame.className='code-block';const toolbar=document.createElement('div');toolbar.className='code-head';const lang=document.createElement('span');const resolvedLanguage=MuseFormat.detectLanguage(b.text,b.lang);lang.textContent=resolvedLanguage==='text'?'Code':resolvedLanguage;toolbar.append(lang,copyButton(b.text,owner));const pre=document.createElement('pre');const code=document.createElement('code');
   for(const token of MuseFormat.highlight(b.text,resolvedLanguage)){if(token.type==='text')code.append(document.createTextNode(token.text));else{const span=document.createElement('span');span.className='syntax-'+token.type;span.textContent=token.text;code.append(span);}}
   pre.append(code);frame.append(toolbar,pre);el.append(frame);
  }else if(b.type==='list'){
   const list=document.createElement(b.ordered?'ol':'ul');if(b.ordered&&b.start!==1)list.start=b.start;
   for(const item of b.items){const li=document.createElement('li');if(!item.includes('\n'))addInline(li,item);else renderBlocks(li,item,owner,depth+1);list.append(li);}el.append(list);
  }else if(b.type==='quote'){const quote=document.createElement('blockquote');renderBlocks(quote,b.text,owner,depth+1);el.append(quote);}
  else if(b.type==='rule')el.append(document.createElement('hr'));
  else if(b.type==='table'){
   const wrap=document.createElement('div');wrap.className='table-scroll';const table=document.createElement('table'),head=document.createElement('thead'),row=document.createElement('tr'),body=document.createElement('tbody');
   b.headers.forEach((value,i)=>{const cell=document.createElement('th');cell.className='align-'+b.align[i];addInline(cell,value);row.append(cell);});head.append(row);
   for(const values of b.rows){const tr=document.createElement('tr');values.forEach((value,i)=>{const cell=document.createElement('td');cell.className='align-'+b.align[i];addInline(cell,value);tr.append(cell);});body.append(tr);}
   table.append(head,body);wrap.append(table);el.append(wrap);
  }else{const n=document.createElement(b.type==='heading'?'h'+b.level:'p');addInline(n,b.text);el.append(n);}
 }
}
function renderMarkdown(el,text,final=false){
 clearCopies(el);el.replaceChildren();renderBlocks(el,text,el);
 if(final&&text.trim()){const actions=document.createElement('div');actions.className='response-actions';actions.append(copyButton(text,el,'Copy response'));el.append(actions);}
}
function message(role,text,stream=false){
 const follow=nearBottom();$('welcome').hidden=true;const el=document.createElement('article');el.className='message '+role;
 const head=document.createElement('div');head.className='message-head';const badge=document.createElement('span');badge.className='speaker';badge.textContent=role==='user'?'You':role==='assistant'?'Muse':'Notice';head.append(badge);
 const body=document.createElement('div');body.className='message-body';if(role==='assistant'&&!stream)renderMarkdown(body,text,true);else body.textContent=text;el.append(head,body);messages.append(el);scroll(follow);return body;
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
 case 'streamStart':{const body=message('assistant','',true);body.classList.add('streaming');body.setAttribute('aria-busy','true');streams.set(m.id,{body,text:''});break;}
 case 'streamDelta':case 'streamReplace':{const s=streams.get(m.id);if(s){const follow=nearBottom();s.text=m.type==='streamDelta'?s.text+m.delta:m.text;renderMarkdown(s.body,s.text);scroll(follow);}break;}
 case 'streamEnd':{const s=streams.get(m.id);if(s){const follow=nearBottom();s.body.classList.remove('streaming');s.body.setAttribute('aria-busy','false');renderMarkdown(s.body,s.text+(m.failed?'\n\n[Response incomplete]':''),true);streams.delete(m.id);scroll(follow);}break;}
 case 'step':{const follow=nearBottom();if(!progress){progress=document.createElement('section');progress.className='agent-progress';messages.append(progress);}const line=document.createElement('div');line.className='step';const count=document.createElement('span');count.className='step-count';count.textContent=m.step+'/'+m.maxSteps;const label=document.createElement('span');label.textContent=m.label;line.append(count,label);progress.append(line);scroll(follow);break;}
 case 'copied':{const b=copyButtons.get(m.id);if(b){b.textContent='Copied';setTimeout(()=>{b.textContent='Copy';},1200);}break;}
}});refresh();emit('ready');
})();
