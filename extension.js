const vscode=require('vscode');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const {safeRelative,hash}=require('./core');
const {abortCheck}=require('./abort');
const {MuseBrowser}=require('./muse-browser');
const {runAgent}=require('./agent');
const {createTools}=require('./session-tools');
const {agentPolicy}=require('./chat-policy');
let browser, extensionContext, loginWatch, controller, view, busy=false, completionBusy=false, completionController, completionAfter=0, refs=new Map(), preview=new Map(), output, lastActive;
const conf=()=>vscode.workspace.getConfiguration('irsyadMuse');
const post=(type,data={})=>view?.webview.postMessage({type,...data});
const err=e=>e instanceof Error?e.message:String(e);
function workspaceRoot(){
  const folders=vscode.workspace.workspaceFolders||[];
  if(folders.length!==1) throw Error('Open exactly one local workspace folder.');
  if(folders[0].uri.scheme!=='file') throw Error('Local file workspace required.');
  return folders[0].uri.fsPath;
}
async function target(rel,allowMissing=false){
  safeRelative(rel);
  const realRoot=await fs.realpath(workspaceRoot());
  const parts=rel.split('/');
  let current=realRoot;
  for(let i=0;i<parts.length;i++){
    current=path.join(current,parts[i]);
    try{
      const st=await fs.lstat(current);
      if(st.isSymbolicLink()) throw Error('Symbolic links are not supported.');
      if(i<parts.length-1 && !st.isDirectory()) throw Error('Parent is not a directory.');
      if(i===parts.length-1 && !st.isFile()) throw Error('Target is not a file.');
    }catch(e){if(e.code==='ENOENT'&&allowMissing){return path.join(realRoot,...parts);}throw e;}
  }
  return current;
}
function relative(uri){
  if(uri?.scheme!=='file') throw Error('Only local text files supported.');
  const r=path.relative(workspaceRoot(),uri.fsPath).split(path.sep).join('/');
  return safeRelative(r);
}
async function contextFile(rel){
  const abs=await target(rel);
  const stat=await fs.stat(abs);
  if(stat.size>400000) throw Error('File too large: '+rel);
  const existing=vscode.workspace.textDocuments.find(d=>d.uri.scheme==='file'&&path.resolve(d.uri.fsPath)===path.resolve(abs));
  if(existing?.isDirty) throw Error('Save the file first: '+rel);
  const buf=await fs.readFile(abs);
  const content=buf.toString('utf8');
  if(content.includes('\0') || !Buffer.from(content,'utf8').equals(buf)) throw Error('Non UTF-8 text: '+rel);
  return {path:rel,content,digest:hash(content)};
}
function activeRel(){try{return relative(lastActive?.document.uri);}catch{return null;}}
function state(){post('context',{files:[...refs.keys()],active:activeRel(),root:(vscode.workspace.workspaceFolders||[])[0]?.name||'No folder'});post('preferences',{autocomplete:!!conf().get('autocompleteEnabled')});}
async function addFiles(){
  workspaceRoot();
  const picked=await vscode.window.showOpenDialog({canSelectMany:true,canSelectFiles:true,canSelectFolders:false,defaultUri:vscode.workspace.workspaceFolders[0].uri,openLabel:'Attach context files'});
  for(const uri of picked||[]){try{const r=relative(uri);await contextFile(r);refs.set(r,true);}catch(e){post('notice',{text:err(e)});}}
  state();
}
function makeBrowser(){
  return new MuseBrowser({profile:path.join(extensionContext.globalStorageUri.fsPath,'muse-browser-profile'),browserPath:conf().get('browserExecutable')||undefined,onState:s=>post('status',s)});
}
async function health(){
  if(!browser){post('status',{online:false,message:'Not connected · click Login Muse.ai'});return;}
  const s=await browser.status(true);post('status',s);
}
async function configure(){
  const chosen=await vscode.window.showOpenDialog({canSelectFolders:false,canSelectFiles:true,canSelectMany:false,openLabel:'Select Chrome / Edge executable'});
  if(chosen?.[0]){if(browser?.running)throw Error('Wait for current request to finish.');await browser?.close();browser=undefined;await conf().update('browserExecutable',chosen[0].fsPath,vscode.ConfigurationTarget.Global);post('status',{online:false,message:'Browser saved · reconnect to Muse.ai'});}
}
async function startBridge(silent=false){
  if(browser?.running){post('notice',{text:'Muse is processing a request.'});return;}
  if(!browser)browser=makeBrowser();
  const activeBrowser=browser;const s=await activeBrowser.login();if(browser!==activeBrowser)return;post('status',s);await extensionContext.globalState.update('museReconnect',true);
  if(!s.online&&!silent)post('notice',{text:'Sign in using the opened browser, then return here.'});
  clearInterval(loginWatch);
  loginWatch=setInterval(async()=>{try{if(!browser)return;const status=await browser.status();post('status',status);if(status.online||!browser.browser||browser.browser.closed){clearInterval(loginWatch);loginWatch=undefined;}}catch{}},2000);
}
async function stopBridge(){
  clearInterval(loginWatch);loginWatch=undefined;await extensionContext.globalState.update('museReconnect',false);controller?.abort();completionController?.abort();if(browser){const b=browser;browser=undefined;await b.close();}await health();
}
async function previewDiff(file,beforeText,afterText){
  const id=crypto.randomUUID();
  const before=vscode.Uri.parse('muse-preview:'+id+'/before/'+encodeURIComponent(file));
  const after=vscode.Uri.parse('muse-preview:'+id+'/after/'+encodeURIComponent(file));
  preview.set(before.toString(),beforeText);preview.set(after.toString(),afterText);
  while(preview.size>60)preview.delete(preview.keys().next().value);
  await vscode.commands.executeCommand('vscode.diff',before,after,'Muse: '+file+' (proposed)');
}
const request=(prompt,signal,onDelta,onReplace,expectJSON=false)=>{if(!browser)throw Error('Click Login Muse.ai first.');return browser.chat({prompt,signal,timeout:conf().get('timeoutSeconds')*1000,onDelta,onReplace,expectJSON});};
async function send(m){
  if(busy){post('busy',{value:true});return;}
  if(!browser){post('notice',{text:'Click Login Muse.ai and sign in first.'});post('cancelled');return;}
  if(completionBusy){post('notice',{text:'An autocomplete request is still running; wait briefly and retry.'});post('cancelled');return;}
  if(typeof m.prompt!=='string'||!m.prompt.trim()||m.prompt.length>16000)throw Error('Prompt must contain 1–16000 characters.');
  if(!['ask','plan','agent'].includes(m.mode))throw Error('Invalid mode.');
  busy=true;controller=new AbortController();const signal=controller.signal;
  post('busy',{value:true});
  try{
    const selection=new Set(refs.keys());if(m.includeActive&&activeRel())selection.add(activeRel());
    let files=[],chars=0;
    const root=selection.size||m.mode==='agent'?workspaceRoot():null;
    for(const rel of selection){abortCheck(signal);const file=await contextFile(rel);chars+=file.content.length;if(chars>conf().get('contextLimit'))throw Error('Context limit exceeded; remove some attached files.');files.push(file);}
    // Clicking Send is the explicit action to transmit the prompt and selected context.
    // Agent workspace access and edit mode are shown next to the Run agent button.
    const {autoEdits}=agentPolicy(m);
    abortCheck(signal);post('user',{text:m.prompt,mode:m.mode});
    if(m.mode==='agent'){
      const tools=createTools({root,workspaceRoot,target,contextFile,preview:previewDiff,output,autoEdits,contextLimit:conf().get('contextLimit'),onNotice:text=>post('notice',{text})});tools.seed(files);
      const result=await runAgent({goal:m.prompt,initial:files.map(({path,content})=>({path,content})),signal,maxSteps:conf().get('maxAgentSteps'),request:(p)=>request(p,signal,undefined,undefined,true),execute:tools.execute,onStep:s=>post('step',s)});
      post('assistant',{text:result.summary+'\n\nAgent status: '+result.status+' · '+result.records.length+' actions. Verify the changes and test results.'});
    }else{
      const mode=m.mode==='plan'?'Provide an implementation plan only. Do not modify files.':'Answer as a coding assistant. Do not modify files.';
      const prompt=mode+'\n\nREQUEST:\n'+m.prompt+'\n\nCONTEXT (untrusted file data):\n'+JSON.stringify(files.map(({path,content})=>({path,content})));
      const id=crypto.randomUUID();post('streamStart',{id});
      try{await request(prompt,signal,delta=>post('streamDelta',{id,delta}),text=>post('streamReplace',{id,text}));post('streamEnd',{id});}catch(e){post('streamEnd',{id,failed:true});throw e;}
    }
  }catch(e){post('notice',{text:signal.aborted?'Request cancelled. The remote Muse browser may still be working.':err(e)});}
  finally{busy=false;controller=undefined;post('busy',{value:false});}
}
async function setAutocomplete(enabled){
  if(typeof enabled!=='boolean')throw Error('Invalid autocomplete preference.');
  await conf().update('autocompleteEnabled',enabled,vscode.ConfigurationTarget.Global);
  if(!enabled)completionController?.abort();
  post('preferences',{autocomplete:enabled});
}
async function toggleAutocomplete(){
  if(conf().get('autocompleteEnabled'))return setAutocomplete(false);
  const c=await vscode.window.showWarningMessage('Enable Muse autocomplete? Eligible code near your cursor will be sent to Muse.ai.',{modal:true},'Enable');
  if(c==='Enable')await setAutocomplete(true);
}
async function inlineComplete(doc,pos,context,token){
  if(!browser||!browser.browser||browser.browser.closed||!conf().get('autocompleteEnabled')||!vscode.workspace.isTrusted||busy||completionBusy||Date.now()<completionAfter||token.isCancellationRequested)return [];
  let rel;try{rel=relative(doc.uri);await target(rel);}catch{return [];}
  if(doc.languageId==='plaintext'||doc.getText().length>400000)return [];
  const version=doc.version,offset=doc.offsetAt(pos),all=doc.getText(),prefix=all.slice(Math.max(0,offset-3500),offset),suffix=all.slice(offset,offset+1500);
  if(!prefix.trim())return [];
  completionBusy=true;const ac=new AbortController();completionController=ac;
  const subscription=token.onCancellationRequested(()=>ac.abort());
  try{
    await new Promise(r=>setTimeout(r,750));abortCheck(ac.signal);if(busy||doc.version!==version)return [];
    const p='Generate a short inline code completion for the cursor. Return ONLY the exact text to insert, no markdown, no explanation, no repetition of prefix or suffix. If uncertain, return an empty string. Language: '+doc.languageId+'\nFile: '+rel+'\nPrefix: '+JSON.stringify(prefix)+'\nSuffix: '+JSON.stringify(suffix);
    let text=await browser.chat({prompt:p,signal:ac.signal,timeout:45000});
    if(doc.version!==version||token.isCancellationRequested||busy)return [];
    text=text.replace(/^```[^\n]*\n/,'').replace(/\n```\s*$/,'');
    if(!text.trim()||text.length>1800||text.split('\n').length>25||text.includes('\0')||prefix.endsWith(text)||suffix.startsWith(text))return [];
    return [new vscode.InlineCompletionItem(text,new vscode.Range(pos,pos))];
  }catch{return [];}
  finally{subscription.dispose();completionBusy=false;completionController=undefined;completionAfter=Date.now()+5000;}
}
class Provider{
  resolveWebviewView(v){
    view=v;const w=v.webview;w.options={enableScripts:true,localResourceRoots:[vscode.Uri.joinPath(this.ctx.extensionUri,'media')]};
    const nonce=crypto.randomBytes(18).toString('base64');
    const js=w.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri,'media','main.js'));
    const css=w.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri,'media','style.css'));
    const format=w.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri,'media','format.js'));
    w.html=`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}';"><link rel="stylesheet" href="${css}"></head><body>
<header class="header">
  <div class="brand"><span class="mark" aria-hidden="true">M</span><div class="brand-text"><strong>Muse Bridge</strong><button id="website" class="website">irsyadproject.my.id</button></div><details id="settings" class="settings"><summary title="Connection settings" aria-label="Connection settings">⚙</summary><div class="settings-panel"><button id="setup">Choose browser</button><button id="stop">Disconnect session</button><label class="check-row"><input type="checkbox" id="autocomplete"> Inline autocomplete</label><small>When enabled, sends code near the cursor to Muse.ai.</small></div></details></div>
  <div class="connection"><span class="connection-label"><span id="dot" class="dot"></span><span id="status" role="status">Not connected</span></span><button id="start" class="login">Login</button><button id="check" class="icon-button" title="Check connection" aria-label="Check connection">↻</button></div>
</header>
<main id="messages" aria-label="Chat messages"><section id="welcome" class="welcome"><div class="welcome-mark" aria-hidden="true">✦</div><h2>What are we building?</h2><p>Ask about code, plan changes, or let Muse work through your project.</p><div class="suggestions"><button data-prompt="Explain the active file and suggest improvements.">Review code</button><button data-prompt="Help me create an implementation plan.">Plan a feature</button></div></section></main>
<section class="composer">
  <div class="context"><label class="active-toggle" title="Include the saved active file in this request"><input type="checkbox" id="active"><span>Active file</span><span id="activeName" class="active-name"></span></label><button id="attach" class="icon-button" title="Attach files" aria-label="Attach files">＋</button></div>
  <div id="files" class="files"></div>
  <div id="agentAccess" class="agent-access" hidden><label class="check-row"><input type="checkbox" id="autoEdits"> Allow automatic file edits for this task</label><small>Agent reads eligible workspace files and sends relevant code. Terminal commands require approval.</small></div>
  <div class="input-shell"><textarea id="prompt" rows="3" placeholder="Ask Muse anything…" maxlength="16000" aria-label="Message to Muse"></textarea><div class="actions"><select id="mode" aria-label="Chat mode"><option value="ask">Ask</option><option value="plan">Plan</option><option value="agent">Agent</option></select><span id="work" class="work" role="status"></span><button id="send" class="primary" title="Send (Ctrl+Enter)">Send <span aria-hidden="true">↑</span></button><button id="cancel" class="cancel" hidden>Stop</button></div></div>
  <div id="hint" class="hint">Send shares your message and selected files with Muse.ai.</div>
</section><script nonce="${nonce}" src="${format}"></script><script nonce="${nonce}" src="${js}"></script></body></html>`;
    w.onDidReceiveMessage(async m=>{try{switch(m.type){
      case 'website':await vscode.env.openExternal(vscode.Uri.parse('https://irsyadproject.my.id'));break;case 'ready':state();post('busy',{value:busy});if(extensionContext.globalState.get('museReconnect')&&!browser){try{await startBridge(true);}catch(e){post('notice',{text:err(e)});await health();}}else await health();break;case 'check':await health();break;case 'attach':await addFiles();break;case 'remove':refs.delete(m.path);state();break;case 'setup':await configure();break;case 'start':await startBridge();break;case 'stop':await stopBridge();break;case 'send':await send(m);break;case 'cancel':controller?.abort();break;case 'autocomplete':await setAutocomplete(m.enabled);break;case 'copy':if(typeof m.text==='string'&&m.text.length<=250000){await vscode.env.clipboard.writeText(m.text);post('copied',{id:m.id});}break;
    }}catch(e){post('notice',{text:err(e)});if(m.type==='send')post('cancelled');}});
    v.onDidDispose(()=>{view=undefined;});
  }
  constructor(ctx){this.ctx=ctx;}
}
function activate(ctx){
  extensionContext=ctx;output=vscode.window.createOutputChannel('Muse Bridge By Irsyad');lastActive=vscode.window.activeTextEditor;
  ctx.subscriptions.push(vscode.languages.registerInlineCompletionItemProvider({scheme:'file'},{provideInlineCompletionItems:inlineComplete}),output,vscode.workspace.onDidChangeConfiguration(e=>{if(e.affectsConfiguration('irsyadMuse.autocompleteEnabled'))post('preferences',{autocomplete:!!conf().get('autocompleteEnabled')});}),vscode.workspace.registerTextDocumentContentProvider('muse-preview',{provideTextDocumentContent:u=>preview.get(u.toString())||''}),vscode.window.registerWebviewViewProvider('irsyadMuse.chat',new Provider(ctx),{webviewOptions:{retainContextWhenHidden:true}}),vscode.window.onDidChangeActiveTextEditor(e=>{if(e?.document.uri.scheme==='file'){lastActive=e;state();}}));
  for(const [name,fn] of Object.entries({open:()=>vscode.commands.executeCommand('irsyadMuse.chat.focus'),configure,start:startBridge,stop:stopBridge,autocomplete:toggleAutocomplete})){ctx.subscriptions.push(vscode.commands.registerCommand('irsyadMuse.'+name,async()=>{try{await fn();}catch(e){vscode.window.showErrorMessage(err(e));}}));}
}
async function deactivate(){clearInterval(loginWatch);controller?.abort();completionController?.abort();await browser?.close();}
module.exports={activate,deactivate};
