const {PipeBrowser,resolveBrowser}=require('./browser-pipe');
const {abortCheck}=require('./abort');
// Visible DOM selectors documented by the community Muse-Chat-MCP project.
// No private endpoint, credential extraction, or protocol reverse engineering.
const SELECTORS={
  root:'[data-hatch-composer-root]',
  editor:'[data-lexical-editor="true"], [data-hatch-composer-root] textarea, [data-hatch-composer-prehydration-input], [data-hatch-composer-root] [contenteditable="true"]',
  stop:'[data-testid="hatch-composer-stop-button"]',
  assistant:'[data-message-item][data-message-role="assistant"]',
  user:'[data-message-item][data-message-role="user"]',
  error:'[data-testid="assistant-response-error-notice"]',
  approval:'[data-hatch-composer-approval-stack]',
  send:'[data-hatch-composer-root] button[aria-label="Send" i], [data-hatch-composer-root] button[title="Send" i], [data-hatch-composer-root] [data-testid="hatch-composer-send-button"], [data-hatch-composer-root] button[aria-label="Send message" i], [data-hatch-composer-root] button[title="Send message" i], [data-hatch-composer-root] button[type="submit"]'
};
const MUSE_URL='https://muse.ai/';
function wait(ms,signal){abortCheck(signal);return new Promise((resolve,reject)=>{const done=()=>{signal?.removeEventListener('abort',abort);resolve();};const t=setTimeout(done,ms);const abort=()=>{clearTimeout(t);signal?.removeEventListener('abort',abort);reject(signal.reason||Error('Cancelled.'));};signal?.addEventListener('abort',abort,{once:true});});}
function pageState(s){
  const visible=e=>!!(e&&e.getBoundingClientRect().width&&e.getBoundingClientRect().height&&getComputedStyle(e).visibility!=='hidden'&&(!e.checkVisibility||e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})));
  const pick=q=>Array.from(document.querySelectorAll(q)).find(visible);
  const enabled=e=>!!e&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&!e.closest('[inert]');
  const editable=e=>enabled(e)&&!e.readOnly&&e.getAttribute('contenteditable')!=='false';
  const stops=Array.from(document.querySelectorAll(s.stop)).filter(visible);
  const stop=stops.find(enabled)||stops[0],send=pick(s.send);
  const editor=pick(s.editor),root=pick(s.root),assist=Array.from(document.querySelectorAll(s.assistant)),users=Array.from(document.querySelectorAll(s.user));
  const last=assist.at(-1),user=users.at(-1);
  const text=e=>e?.innerText||'';
  const id=e=>e?.getAttribute('data-message-id')||e?.getAttribute('data-id')||e?.id||'';
  let reply=text(last).trim();
  // Recover visible semantic formatting instead of flattening rich replies to innerText.
  // This executes on the Muse origin only; no HTML is passed through to the webview.
  function markdownFrom(root){
    if(!root?.childNodes)return text(root).trim();
    const blockTags=new Set(['P','DIV','SECTION','ARTICLE','MAIN','H1','H2','H3','H4','H5','H6','UL','OL','LI','PRE','BLOCKQUOTE','TABLE','HR']);
    const semantic=root.querySelectorAll?.('p,h1,h2,h3,h4,h5,h6,strong,b,em,i,del,s,code,pre,ul,ol,blockquote,table,a,hr,br')||[];
    if(!semantic.length)return text(root).trim();
    const tag=n=>String(n?.tagName||'').toUpperCase();
    const attr=(n,k)=>n?.getAttribute?.(k)||'';
    const children=n=>Array.from(n?.childNodes||[]);
    const ignore=n=>{
      if(n.nodeType!==1)return false;
      if(['BUTTON','SVG','IMG','INPUT','TEXTAREA','SELECT','SCRIPT','STYLE','NOSCRIPT','TEMPLATE'].includes(tag(n)))return true;
      if(attr(n,'role')==='button'||attr(n,'role')==='toolbar'||attr(n,'aria-hidden')==='true'||n.hidden)return true;
      if(/(?:code[-_ ]?(?:header|toolbar|actions)|(?:header|toolbar)[-_ ]?code)/i.test(attr(n,'class')+' '+attr(n,'data-testid'))&&n.parentElement?.querySelector?.('pre'))return true;
      const style=getComputedStyle(n);return style.display==='none'||style.visibility==='hidden'||style.opacity==='0';
    };
    const esc=t=>String(t).replace(/\\/g,'\\\\').replace(/([*`_~\[\]])/g,'\\$1');
    const fenceFor=(body,char='`')=>char.repeat((body.match(char==='`'?/`+/g:/~+/g)||[]).reduce((max,x)=>Math.max(max,x.length+1),3));
    const codeSpan=t=>{const fence='`'.repeat((String(t).match(/`+/g)||[]).reduce((max,x)=>Math.max(max,x.length+1),1));return fence+(t.startsWith('`')||t.endsWith('`')?' '+t+' ':t)+fence;};
    function language(n,code){
      const valid=lang=>typeof lang==='string'&&/^[\w.+#-]{1,32}$/.test(lang)&&!/^(?:text|plain|plaintext|none|auto)$/i.test(lang);
      for(const e of [code,n,n.parentElement,n.parentElement?.parentElement]){
        const lang=attr(e,'data-language')||attr(e,'data-lang')||attr(e,'data-highlight-language')||(/(?:^|\s)(?:language|lang)-([\w.+#-]+)(?:\s|$)/i.exec(attr(e,'class'))||[])[1];
        if(valid(lang))return lang;
      }
      // Muse may expose the language only in its code toolbar, not on <pre>.
      // Read recognized labels from the nearest preceding sibling, excluding buttons.
      const known=/^(?:php|phtml|html|xml|css|scss|javascript|js|jsx|typescript|ts|tsx|python|py|json|jsonc|sql|bash|sh|shell|powershell|ps1|java|c|cpp|c\+\+|csharp|c#|rust|go|ruby|yaml|yml|toml|ini|dockerfile|markdown|md)$/i;
      const label=node=>{if(!node)return '';if(node.nodeType===3)return node.nodeValue||'';if(node.nodeType!==1||['BUTTON','SVG','IMG'].includes(tag(node))||attr(node,'role')==='button'||attr(node,'aria-hidden')==='true')return '';return children(node).map(label).join('');};
      for(const block of [n,n.parentElement]){
        const sibling=block?.previousElementSibling;
        if(!sibling||sibling.querySelector?.('pre'))continue;
        const visibleLabel=label(sibling).trim();
        if(known.test(visibleLabel))return visibleLabel;
      }
      return 'text';
    }
    function pre(n){
      const code=n.querySelector?.('code')||n;
      const body=String(code.textContent??'');
      const fence=fenceFor(body);
      return fence+language(n,code)+'\n'+body+(body.endsWith('\n')?'':'\n')+fence;
    }
    function group(n,depth){
      let out='',previousBlock=false;
      for(const c of children(n)){
        if(ignore(c))continue;
        const value=render(c,depth+1);
        if(!value)continue;
        const block=blockTags.has(tag(c));
        if(block||previousBlock){if(out.trim())out=out.trimEnd()+'\n\n';else out='';}
        out+=value;previousBlock=block;
      }
      return out;
    }
    function render(n,depth=0){
      if(!n||depth>90||ignore(n))return '';
      if(n.nodeType===3)return esc(n.nodeValue||'');
      if(n.nodeType!==1)return '';
      const t=tag(n);
      if(t==='BR')return '\n';
      if(t==='HR')return '---';
      if(t==='PRE')return pre(n);
      if(t==='CODE')return codeSpan(String(n.textContent||''));
      if(t==='UL'||t==='OL'){
        let i=Number(attr(n,'start'))||1;
        return children(n).filter(c=>tag(c)==='LI'&&!ignore(c)).map(c=>{
          let item=group(c,depth+1).trim();
          const marker=t==='OL'?(i++)+'. ':'- ';
          return marker+item.replace(/\n/g,'\n'+' '.repeat(marker.length));
        }).join('\n');
      }
      if(t==='TABLE'){
        const rows=Array.from(n.querySelectorAll?.('tr')||[]).filter(r=>!ignore(r)).map(r=>Array.from(r.children||[]).filter(c=>['TD','TH'].includes(tag(c))).map(c=>group(c,depth+1).trim().replace(/\n/g,' ').replace(/\|/g,'\\|')));
        if(rows.length&&rows[0].length){const row=r=>'| '+r.join(' | ')+' |';return [row(rows[0]),row(rows[0].map(()=>'---')),...rows.slice(1).map(row)].join('\n');}
      }
      const value=group(n,depth);
      if(/^H[1-6]$/.test(t))return '#'.repeat(Number(t[1]))+' '+value.trim();
      if(t==='BLOCKQUOTE')return value.trim().split('\n').map(l=>'> '+l).join('\n');
      if(t==='STRONG'||t==='B')return value.trim()?'**'+value.trim()+'**':'';
      if(t==='EM'||t==='I')return value.trim()?'*'+value.trim()+'*':'';
      if(t==='DEL'||t==='S')return value.trim()?'~~'+value.trim()+'~~':'';
      if(t==='A'){
        const href=attr(n,'href');
        // Non-HTTP links are intentionally returned as text, never executable markup.
        return /^https?:\/\/[^\s()<>]+$/i.test(href)?'['+value+']('+href+')':value;
      }
      return value;
    }
    return group(root,0).trim();
  }
  const markdown=markdownFrom(last);
  // If a single JSON code block is rendered, preserve the literal JSON rather than toolbar text.
  const code=last?.querySelectorAll('pre code');
  const json=code?.length===1?code[0].textContent.trim():'';
  const approval=pick(s.approval);
  const draft=editor?String(editor.value??editor.innerText??'').trim():'';
  // aria-busy on the composer can remain true after the visible send control returns.
  // An active stop or explicitly busy assistant still takes precedence.
  const explicitComplete=['complete','completed','finished','done'].includes((last?.getAttribute('data-message-status')||last?.getAttribute('data-status')||'').toLowerCase());
  const responseActions=last&&Array.from(last.querySelectorAll('button[aria-label="Copy response" i], button[title="Copy response" i], button[aria-label="Regenerate response" i], button[title="Regenerate response" i]')).some(e=>visible(e)&&enabled(e));
  const composerReady=editable(editor)&&!!(send||responseActions||explicitComplete)&&!enabled(stop);
  const assistantBusy=last?.getAttribute('aria-busy')==='true';
  const rootBusy=root?.getAttribute('aria-busy')==='true';
  const busy=enabled(stop)||assistantBusy||(!!stop&&!composerReady)||(rootBusy&&!composerReady);
  return {origin:location.origin,editor:!!editor,composerReady,draft,busy,stop:!!stop,approval:!!(approval&&approval.innerText.trim()),error:text(pick(s.error)).trim(),assistantCount:assist.length,userCount:users.length,lastId:id(last),lastUserId:id(user),reply:reply.slice(0,250001),markdown:markdown.slice(0,250001),json:json.slice(0,250001)};
}
class MuseBrowser{
  constructor({profile,browserPath,onState=()=>{},url=MUSE_URL,launch=PipeBrowser.launch,extraArgs=[]}){
    this.profile=profile;this.browserPath=browserPath;this.onState=onState;this.url=url;this.origin=new URL(url).origin;this.launchBrowser=launch;this.extraArgs=extraArgs;this.browser=null;this.target=null;this.session=null;this.starting=null;this.running=false;this.uncertain=false;this.requestVersion=0;
  }
  async open(){
    if(this.browser&&!this.browser.closed&&this.session)return;
    if(this.starting)return this.starting;
    this.starting=(async()=>{
      this.onState({online:false,message:'Opening your Muse.ai browser…'});
      const executable=resolveBrowser(this.browserPath);
      this.browser=await this.launchBrowser({executable,profile:this.profile,extraArgs:this.extraArgs});
      try{
        const created=await this.browser.call('Target.createTarget',{url:this.url});this.target=created.targetId;
        const attached=await this.browser.call('Target.attachToTarget',{targetId:this.target,flatten:true});this.session=attached.sessionId;
        await this.browser.call('Target.activateTarget',{targetId:this.target});this.uncertain=false;
      }catch(e){await this.browser.close();this.browser=null;this.session=null;throw e;}
    })();
    try{await this.starting;}finally{this.starting=null;}
  }
  async eval(fn,args=[],signal,allowOtherOrigin=false){
    if(!this.browser||this.browser.closed||!this.session)throw Error('Muse browser is closed. Click Login Muse.ai.');
    // All content reads and input helpers run only on the exact Muse origin.
    const expression='(()=>{if(!'+JSON.stringify(allowOtherOrigin)+' && location.origin!=='+JSON.stringify(this.origin)+')throw new Error("Complete login in the managed browser."); return ('+fn.toString()+')(...'+JSON.stringify(args)+');})()';
    const r=await this.browser.call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},this.session,signal);
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'Browser page is not ready.');
    return r.result?.value;
  }
  async status(recover=false){
    if(!this.browser||this.browser.closed||!this.session)return {online:false,message:'Not connected · click Login Muse.ai'};
    try{
      const origin=await this.eval(()=>location.origin,[],undefined,true);if(origin!==this.origin)return {online:false,message:'Finish signing in through the opened browser'};
      const s=await this.eval(pageState,[SELECTORS]);
      if(recover&&this.uncertain&&!s.busy&&!s.approval&&!s.draft){this.uncertain=false;}
      return {online:!!s.editor&&!s.approval&&!this.uncertain,message:s.approval?'Action approval needed in Muse.ai':this.uncertain?'Previous request interrupted · check Muse.ai':s.editor?(s.busy?'Connected · Muse is responding':'Connected · chat composer ready'):'Waiting for sign-in or chat composer',busy:s.busy};
    }catch{return {online:false,message:'Waiting for Muse.ai browser · click Login Muse.ai if closed'};}
  }
  async login(){
    await this.open();
    // Focus the real browser. The user enters credentials directly on the website.
    try{await this.browser.call('Target.activateTarget',{targetId:this.target});}
    catch{await this.close();await this.open();}
    return this.status();
  }
  async command(method,params,signal){abortCheck(signal);return this.browser.call(method,params,this.session,signal);}
  async chat({prompt,signal,timeout=300000,onDelta,onReplace,expectJSON=false,richText=false}){
    if(this.running)throw Error('A Muse request is already running.');
    if(!this.browser||this.browser.closed||!this.session)throw Error('Click Login Muse.ai first.');
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>220000)throw Error('Prompt empty or too large.');
    this.running=true;const requestVersion=++this.requestVersion;let sent=false,inserted=false;const timer=AbortSignal.timeout(timeout),combined=signal?AbortSignal.any([signal,timer]):timer;
    try{
      abortCheck(combined);
      const before=await this.eval(pageState,[SELECTORS],combined);
      if(!before.editor)throw Error('Complete login and open a Muse chat, then click Check connection.');
      if(before.busy||before.approval||this.uncertain)throw Error('Muse is busy or needs your attention. Check the browser before sending another message.');
      if(before.draft)throw Error('Existing draft in Muse.ai. Send or clear it manually first; extension will not overwrite your draft.');
      const focused=await this.eval((s)=>{const e=Array.from(document.querySelectorAll(s.editor)).find(x=>x.getBoundingClientRect().width&&x.getBoundingClientRect().height);if(!e)return false;e.focus();e.scrollIntoView({block:'nearest'});return document.activeElement===e||e.contains(document.activeElement);},[SELECTORS],combined);
      if(!focused)throw Error('Unable to focus Muse chat composer.');
      await this.command('Input.insertText',{text:prompt},combined);inserted=true;
      await wait(160,combined);
      const written=await this.eval(pageState,[SELECTORS],combined);
      // Never send if the input is missing or obviously changed.
      const norm=x=>x.replace(/\s+/g,' ').trim();
      if(!written.draft||norm(written.draft)!==norm(prompt))throw Error('Muse composer did not retain the complete prompt. Review or clear the browser draft.');
      await this.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},combined);
      await this.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},combined);
      sent=true;let seenBusy=false,last='',stable=Date.now(),idleSince=null,emitted='',ack=false;
      const started=Date.now();
      while(true){
        abortCheck(combined);
        const now=await this.eval(pageState,[SELECTORS],combined);
        if(now.approval)throw Error('Muse requests an in-browser approval. Review it manually; no automatic approval was given.');
        if(now.error&&now.error!==before.error)throw Error('Muse displayed an error: '+now.error.slice(0,300));
        seenBusy ||= now.busy;
        const newUser=now.userCount>before.userCount||!!(now.lastUserId&&now.lastUserId!==before.lastUserId);
        ack ||= now.busy||newUser||(!now.draft&&inserted);
        if(now.busy||now.draft)idleSince=null;
        else if(idleSince===null)idleSince=Date.now();
        if(!ack&&Date.now()-started>5000)throw Error('Muse did not confirm sending the prompt. Check its browser; no retry was sent.');
        const fresh=ack&&(now.assistantCount>before.assistantCount||!!(now.lastId&&now.lastId!==before.lastId)||((seenBusy||newUser)&&now.reply!==before.reply));
        if(fresh){
          const reply=expectJSON&&now.json?now.json:richText?(now.markdown??now.reply):now.reply;
          if(reply.length>250000)throw Error('Muse reply exceeded the safe size limit.');
          if(reply!==last){last=reply;stable=Date.now();}
          if(last&&last!==emitted){
            if(last.startsWith(emitted)){onDelta?.(last.slice(emitted.length));}
            else onReplace?.(last);
            emitted=last;
          }
          // Require both a quiet reply AND a sustained idle composer; a brief
          // disappearance of Stop between tool calls/chunks cannot end the request.
          const quietMs=seenBusy?1600:3000;
          if(last&&idleSince!==null&&Date.now()-idleSince>=quietMs&&Date.now()-stable>=quietMs)return last;
        }
        await wait(300,combined);
      }
    }catch(e){if(sent||inserted)this.uncertain=true;throw e;}
    finally{
      this.running=false;
      // Connection diagnostics are best-effort. Do not delay the completed chat
      // (or its UI unlock) while CDP is waiting for a status request.
      if(this.uncertain)try{this.onState({online:false,message:'Previous request interrupted · check Muse.ai'});}catch{}
      void Promise.resolve().then(()=>this.status()).then(s=>{
        if(!this.running&&requestVersion===this.requestVersion)this.onState(s);
      }).catch(()=>{});
    }
  }
  async close(){
    if(this.starting)try{await this.starting;}catch{}
    ++this.requestVersion;const b=this.browser;this.browser=null;this.target=null;this.session=null;this.uncertain=false;
    if(b)await b.close();this.onState({online:false,message:'Disconnected · login is saved in your dedicated browser profile'});
  }
}
module.exports={MuseBrowser,SELECTORS,pageState,wait,MUSE_URL};
