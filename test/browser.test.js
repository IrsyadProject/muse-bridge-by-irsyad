const {test}=require('node:test');const assert=require('node:assert/strict');const {PassThrough}=require('node:stream');const {EventEmitter}=require('node:events');const {PipeBrowser,browserCandidates,resolveBrowser}=require('../browser-pipe');const {MuseBrowser}=require('../muse-browser');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const http=require('node:http');
test('browser lookup covers Chrome and Edge on Windows',()=>{const p=browserCandidates('win32',{PROGRAMFILES:'C:\\Program Files',LOCALAPPDATA:'C:\\Users\\Me\\AppData\\Local'});assert.ok(p.some(x=>x.endsWith('chrome.exe')));assert.ok(p.some(x=>x.endsWith('msedge.exe')));});
test('CDP pipe handles UTF8 and fragmented responses, correlates request IDs',async()=>{
 const child=new EventEmitter();child.stdio=[null,null,null,new PassThrough(),new PassThrough()];
 const b=new PipeBrowser(child);let commands=[];child.stdio[3].on('data',x=>commands.push(JSON.parse(x.toString().slice(0,-1))));
 const p=b.call('Runtime.evaluate',{expression:'example'},'test');
 const bytes=Buffer.from(JSON.stringify({id:commands[0].id,result:{text:'🌟'}})+'\0');
 for(let i=0;i<bytes.length;i+=2)child.stdio[4].write(bytes.subarray(i,i+2));
 assert.deepEqual(await p,{text:'🌟'});b.end(Error('closed'));
});
test('CDP abort rejects pending request',async()=>{const child=new EventEmitter();child.stdio=[null,null,null,new PassThrough(),new PassThrough()];const b=new PipeBrowser(child);const c=new AbortController();const p=b.call('Example',{},undefined,c.signal);c.abort();await assert.rejects(p);b.end(Error('closed'));});
const html=`<!doctype html><html><body><main id="messages"></main><div data-hatch-composer-root><textarea style="width:400px;height:80px"></textarea><span id="stop"></span></div><script>
const ed=document.querySelector('textarea'), messages=document.querySelector('#messages'), root=document.querySelector('[data-hatch-composer-root]'), stop=document.querySelector('#stop');let n=0;
function add(role,txt){const e=document.createElement('div');e.setAttribute('data-message-item','');e.setAttribute('data-message-role',role);e.setAttribute('data-message-id',String(++n));e.textContent=txt;messages.append(e);return e;}
ed.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();const value=ed.value;if(!value)return;ed.value='';add('user',value);root.setAttribute('aria-busy','true');stop.innerHTML='<button data-testid="hatch-composer-stop-button">Stop</button>';const result=add('assistant','');let count=0;const steps=['Hello','Hello from','Hello from Muse'];const ticker=setInterval(()=>{result.textContent=steps[count++];if(count===steps.length){clearInterval(ticker);stop.innerHTML='';root.setAttribute('aria-busy','false');}},350);};
</script></body></html>`;
test('managed Chromium sends prompt via DOM and receives genuine progressive fixture replies',{skip:process.env.MUSE_BROWSER_TEST!=='1',timeout:30000},async()=>{
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'muse-browser-test-'));const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html'});res.end(html);});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const driver=new MuseBrowser({profile,browserPath:resolveBrowser(),url:'http://127.0.0.1:'+server.address().port+'/',extraArgs:['--headless=new',...(process.env.MUSE_TEST_NO_SANDBOX==='1'?['--no-sandbox']:[])]});
 try{
  await driver.login();
  for(let i=0;i<40;i++){if((await driver.status()).online)break;await new Promise(r=>setTimeout(r,100));}
  assert.equal((await driver.status()).online,true);
  let progressive='';const pieces=[];
  const result=await driver.chat({prompt:'Multiple lines\nhello',timeout:10000,onDelta:d=>{pieces.push(d);progressive+=d;},onReplace:t=>{progressive=t;}});
  assert.equal(result,'Hello from Muse');assert.equal(progressive,result);assert.ok(pieces.length>=2);
  const second=await driver.chat({prompt:'Second prompt',timeout:10000});assert.equal(second,result);
  await driver.eval(()=>{document.querySelector('textarea').value='my draft';});
  await assert.rejects(driver.chat({prompt:'new',timeout:3000}),/Existing draft/);
  assert.equal(await driver.eval(()=>document.querySelector('textarea').value),'my draft');
 }finally{await driver.close();server.closeAllConnections();await new Promise(r=>server.close(r));for(let i=0;i<10;i++){try{await fs.rm(profile,{recursive:true,force:true});break;}catch{await new Promise(r=>setTimeout(r,200));}}}
});
function mockDriver(states){
 const driver=new MuseBrowser({profile:'/unused'});driver.browser={closed:false};driver.session='test';
 const commands=[];driver.command=async(method,params,signal)=>{if(signal.aborted)throw signal.reason;commands.push({method,params});};
 let index=0;driver.eval=async(fn)=>{if(fn.name==='pageState'){return states[Math.min(index++,states.length-1)];}return true;};
 driver.status=async()=>({online:true,message:'fixture'});return {driver,commands};
}
const state=(over={})=>({editor:true,draft:'',busy:false,approval:false,error:'',assistantCount:1,userCount:1,lastId:'old',lastUserId:'user-old',reply:'Old answer',json:'',...over});
test('DOM chat engine streams new assistant snapshots and rewrites, not old answer', {timeout:10000}, async()=>{
 const draft='Hello Muse';const {driver,commands}=mockDriver([
  state(),state({draft}),state({busy:true,userCount:2,lastUserId:'new-user'}),
  state({busy:true,userCount:2,assistantCount:2,lastId:'new',reply:'Thinking'}),
  state({busy:true,userCount:2,assistantCount:2,lastId:'new',reply:'Hello'}),
  state({userCount:2,assistantCount:2,lastId:'new',reply:'Hello again'})
 ]);
 let visible='',replaced=false;
 const reply=await driver.chat({prompt:draft,timeout:8000,onDelta:d=>visible+=d,onReplace:t=>{visible=t;replaced=true;}});
 assert.equal(reply,'Hello again');assert.equal(visible,reply);assert.ok(replaced);
 assert.deepEqual(commands.map(p=>p.method),['Input.insertText','Input.dispatchKeyEvent','Input.dispatchKeyEvent']);
});
test('existing draft stops before any browser command',async()=>{
 const {driver,commands}=mockDriver([state({draft:'unsent user draft'})]);
 await assert.rejects(driver.chat({prompt:'new request'}),/Existing draft/);assert.equal(commands.length,0);
});
test('remote approval is never approved by chat engine',async()=>{
 const {driver,commands}=mockDriver([state(),state({draft:'request'}),state({approval:true})]);
 await assert.rejects(driver.chat({prompt:'request',timeout:3000}),/approval/);
 assert.equal(driver.uncertain,true);assert.equal(commands.length,3);
});
test('prompt mismatch fails closed without Enter submission',async()=>{
 const {driver,commands}=mockDriver([state(),state({draft:'unexpected'})]);
 await assert.rejects(driver.chat({prompt:'request',timeout:3000}),/complete prompt/);assert.equal(commands.length,1);
});
const vm=require('node:vm');const {pageState,SELECTORS}=require('../muse-browser');
function snapshot({rootBusy=true,activeStop=false,disabledStop=false,send=true,editorDisabled=false,assistantBusy=false,hiddenStop=false,finalActions=false}={}){
 const element=(attrs={},extra={})=>({getAttribute:k=>attrs[k]??null,getBoundingClientRect:()=>({width:10,height:10}),checkVisibility:()=>true,closest:()=>null,querySelectorAll:()=>[],innerText:'',...extra});
 const editor=element({}, {value:'',disabled:editorDisabled});
 const root=element({'aria-busy':String(rootBusy)});
 const stop=element({}, {disabled:disabledStop,checkVisibility:()=>!hiddenStop});
 const result=element({'aria-busy':String(assistantBusy),'data-message-id':'reply'},{innerText:'Completed response',querySelectorAll:q=>q==='pre code'?[]:finalActions?[element()]:[]});
 const map={[SELECTORS.editor]:[editor],[SELECTORS.root]:[root],[SELECTORS.stop]:activeStop||disabledStop||hiddenStop?[stop]:[],[SELECTORS.send]:send?[element({}, {disabled:true})]:[],[SELECTORS.assistant]:[result]};
 return vm.runInNewContext('('+pageState.toString()+')(selectors)',{selectors:SELECTORS,location:{origin:'https://muse.ai'},document:{querySelectorAll:q=>map[q]||[]},getComputedStyle:()=>({visibility:'visible'})});
}
test('stale composer aria-busy does not prevent completion when send returns',()=>{
 assert.equal(snapshot().busy,false);assert.equal(snapshot({disabledStop:true}).busy,false);
 assert.equal(snapshot({hiddenStop:true}).busy,false);assert.equal(snapshot({send:false,finalActions:true}).busy,false);
 assert.equal(snapshot({activeStop:true}).busy,true);
 assert.equal(snapshot({assistantBusy:true}).busy,true);
 assert.equal(snapshot({editorDisabled:true}).busy,true);
 assert.equal(snapshot({send:false}).busy,true);
});
test('stream completion does not wait for stalled connection diagnostics', {timeout:7000},async()=>{
 const done=state({userCount:2,assistantCount:2,lastId:'new',reply:'Complete'});
 const {driver}=mockDriver([state(),state({draft:'hello'}),state({...done,busy:true}),done]);
 driver.status=()=>new Promise(()=>{});
 assert.equal(await driver.chat({prompt:'hello',timeout:5000}),'Complete');
 assert.equal(driver.running,false);
});
test('brief idle during streaming does not finalize partial reply', {timeout:10000},async()=>{
 const partial=state({userCount:2,assistantCount:2,lastId:'new',reply:'Partial'});
 const done={...partial,reply:'Partial and final'};
 const {driver}=mockDriver([state(),state({draft:'hello'}),{...partial,busy:true},partial,partial,partial,{...partial,busy:true},done]);
 let output='';
 assert.equal(await driver.chat({prompt:'hello',timeout:8000,onDelta:d=>output+=d}),done.reply);
 assert.equal(output,done.reply);
});
test('rich chat streams Markdown while JSON mode retains literal action', {timeout:10000},async()=>{
 const done=state({userCount:2,assistantCount:2,lastId:'new',reply:'Copy Plain',markdown:'**Plain**',json:'{"action":"finish","summary":"done"}'});
 const rich=mockDriver([state(),state({draft:'hello'}),{...done,busy:true},done]).driver;
 let streamed='';assert.equal(await rich.chat({prompt:'hello',richText:true,timeout:5000,onDelta:d=>streamed+=d}),'**Plain**');assert.equal(streamed,'**Plain**');
 const json=mockDriver([state(),state({draft:'hello'}),{...done,busy:true},done]).driver;
 assert.equal(await json.chat({prompt:'hello',expectJSON:true,richText:true,timeout:5000}),done.json);
});
