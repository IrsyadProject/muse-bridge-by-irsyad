const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const {StringDecoder}=require('node:string_decoder');
function browserCandidates(platform=process.platform,env=process.env){
  const result=[];
  if(platform==='win32'){
    for(const root of [env.PROGRAMFILES,env['PROGRAMFILES(X86)'],env.LOCALAPPDATA].filter(Boolean)){
      result.push(path.win32.join(root,'Google','Chrome','Application','chrome.exe'),path.win32.join(root,'Microsoft','Edge','Application','msedge.exe'));
    }
  }else if(platform==='darwin')result.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium');
  else result.push('/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/microsoft-edge','/usr/bin/chromium','/usr/bin/chromium-browser','/opt/google/chrome/chrome','/snap/bin/chromium');
  return [...new Set(result)];
}
function resolveBrowser(override){
  if(override){if(!path.isAbsolute(override)||!fs.statSync(override).isFile())throw Error('Choose an absolute path to an installed Chrome or Edge executable.');return override;}
  const found=browserCandidates().find(p=>{try{return fs.statSync(p).isFile();}catch{return false;}});
  if(!found)throw Error('Chrome, Edge or Chromium not found. Install a Chromium browser or choose its executable using Muse: Configure Browser.');
  return found;
}
class PipeBrowser{
  constructor(child){
    this.child=child;this.next=1;this.pending=new Map();this.closed=false;this.buffer='';this.decoder=new StringDecoder('utf8');
    const input=child.stdio[3],output=child.stdio[4];this.input=input;this.diagnostics='';child.stderr?.on('data',d=>{this.diagnostics=(this.diagnostics+d.toString()).slice(-1600);});
    output.on('data',chunk=>this.feed(chunk));output.on('end',()=>this.end(Error('Browser closed.')));output.on('error',e=>this.end(e));input.on('error',e=>this.end(e));child.on('error',e=>this.end(e));child.on('exit',()=>this.end(Error('Browser exited.')));
  }
  feed(chunk){
    this.buffer+=this.decoder.write(chunk);if(this.buffer.length>8_000_000){this.end(Error('Browser message exceeds limit.'));return;}
    let i;while((i=this.buffer.indexOf('\0'))!==-1){const packet=this.buffer.slice(0,i);this.buffer=this.buffer.slice(i+1);if(!packet)continue;
      try{const m=JSON.parse(packet);const p=this.pending.get(m.id);if(!p)continue;this.pending.delete(m.id);p.cleanup();if(m.error)p.reject(Error(m.error.message||'Browser command failed.'));else p.resolve(m.result||{});}catch{this.end(Error('Invalid browser protocol message.'));return;}
    }
  }
  end(error){if(this.closed)return;this.closed=true;for(const p of this.pending.values()){p.cleanup();p.reject(error);}this.pending.clear();}
  call(method,params={},sessionId,signal,timeout=15000){
    if(this.closed)return Promise.reject(Error('Browser not connected.'));
    if(signal?.aborted)return Promise.reject(signal.reason||Error('Cancelled.'));
    return new Promise((resolve,reject)=>{
      const id=this.next++;let timer;
      const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
      const abort=()=>{this.pending.delete(id);cleanup();reject(signal.reason||Error('Cancelled.'));};
      this.pending.set(id,{resolve,reject,cleanup});
      timer=setTimeout(()=>{this.pending.delete(id);cleanup();reject(Error('Browser command timed out: '+method));},timeout);
      signal?.addEventListener('abort',abort,{once:true});
      const packet={id,method,params};if(sessionId)packet.sessionId=sessionId;
      try{this.input.write(JSON.stringify(packet)+'\0',e=>{if(e&&this.pending.has(id)){this.pending.delete(id);cleanup();reject(e);}});}catch(e){this.pending.delete(id);cleanup();reject(e);}
    });
  }
  async close(){
    if(!this.closed)try{await this.call('Browser.close',{},undefined,undefined,3000);}catch{}
    this.end(Error('Browser closed.'));
    try{this.input.end();}catch{}
    const child=this.child;const timer=setTimeout(()=>{try{if(child.exitCode===null)child.kill();}catch{}},2500);timer.unref?.();
  }
  static async launch({executable,profile,extraArgs=[]}){
    await fs.promises.mkdir(profile,{recursive:true});
    // Dedicated profile + inherited pipe; do not disable sandbox, use stealth, or expose a TCP debugging port.
    const args=['--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-sync',...extraArgs,'about:blank'];
    const child=spawn(executable,args,{stdio:['ignore','ignore','pipe','pipe','pipe'],windowsHide:false,shell:false});
    const browser=new PipeBrowser(child);
    try{await browser.call('Browser.getVersion',{},undefined,undefined,20000);return browser;}
    catch(e){await browser.close();throw Error('Could not launch the managed browser: '+e.message+(browser.diagnostics?'\n'+browser.diagnostics.replace(/https?:\/\/[^\s]+/g,'[URL]'):''));}
  }
}
module.exports={PipeBrowser,browserCandidates,resolveBrowser};
