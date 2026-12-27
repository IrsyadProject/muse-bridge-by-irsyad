const {spawn}=require('node:child_process');
const {abortCheck}=require('./abort');
function killTree(child){
  if(!child?.pid)return;
  if(process.platform==='win32'){
    try{const killer=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('error',()=>{try{child.kill();}catch{}});killer.unref();}catch{try{child.kill();}catch{}}
  }else{try{process.kill(-child.pid,'SIGKILL');}catch{try{child.kill('SIGKILL');}catch{}}}
}
function runTerminal(command,{cwd,signal,timeout=120000,onOutput=()=>{},spawnImpl=spawn}={}){
  abortCheck(signal);
  return new Promise((resolve,reject)=>{
    // The exact command is explicitly approved by the user. Shell is not a sandbox.
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(token|secret|password|credential|api.?key|private.?key)/i.test(k)));
    const child=spawnImpl(command,{cwd,shell:true,env,windowsHide:true,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
    let tail='',truncated=false,settled=false,stopReason,logged=0;let timer;
    function append(d){const s=d.toString();if(logged<1000000){const chunk=s.slice(0,1000000-logged);onOutput(chunk);logged+=chunk.length;if(logged>=1000000)onOutput('\n[Output channel limit reached; capturing tail only]\n');}tail+=s;if(tail.length>16000){tail=tail.slice(-16000);truncated=true;}}
    function finish(error,result){if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolve(result);}
    function stop(reason){if(stopReason)return;stopReason=reason;killTree(child);finish(null,{status:reason,exitCode:null,output:tail,truncated});}
    function cancel(){stop('cancelled');}
    child.stdout?.on('data',append);child.stderr?.on('data',append);
    child.on('error',e=>finish(e));child.on('close',(code,sig)=>finish(null,{status:code===0?'ok':'failed',exitCode:code,signal:sig,output:tail,truncated}));
    timer=setTimeout(()=>stop('timeout'),timeout);
    signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  });
}
module.exports={runTerminal};
