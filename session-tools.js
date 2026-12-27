const vscode=require('vscode');
const fs=require('node:fs/promises');
const path=require('node:path');
const {safeRelative,hash}=require('./core');
const {abortCheck}=require('./abort');
const {runTerminal}=require('./terminal');
function createTools({root,workspaceRoot,target,contextFile,preview,output,autoEdits,contextLimit,onNotice}){
 const snapshots=new Map();let totalRead=0;
 const guard=signal=>{abortCheck(signal);if(workspaceRoot()!==root||!vscode.workspace.isTrusted)throw Error('Workspace changed or is not trusted.');};
 const remaining=()=>Math.max(0,contextLimit*4-totalRead);
 async function list(dir,signal){
  guard(signal);const realRoot=await fs.realpath(root);let abs=realRoot;
  if(dir!=='.'){safeRelative(dir);for(const part of dir.split('/')){abs=path.join(abs,part);const st=await fs.lstat(abs);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Directory required; symlinks excluded.');}}
  const files=[];let truncated=false,visited=0;
  async function walk(current,prefix,depth){
   guard(signal);if(depth>6||visited>=2000||files.length>=300){truncated=true;return;}
   const entries=await fs.readdir(current,{withFileTypes:true});entries.sort((a,b)=>a.name.localeCompare(b.name));
   for(const e of entries){
    if(++visited>2000||files.length>=300){truncated=true;break;}
    const rel=prefix?prefix+'/'+e.name:e.name;try{safeRelative(rel);}catch{continue;}
    if(e.isSymbolicLink())continue;
    if(e.isDirectory())await walk(path.join(current,e.name),rel,depth+1);else if(e.isFile())files.push(rel);
   }
  }
  await walk(abs,dir==='.'?'':dir,0);return {files,truncated};
 }
 async function read(file,signal){
  guard(signal);const f=await contextFile(file);if(f.content.length>contextLimit||f.content.length>remaining())throw Error('Agent context budget exceeded.');totalRead+=f.content.length;snapshots.set(file,f.digest);return {status:'ok',path:file,content:f.content};
 }
 async function search(query,signal){
  const listing=await list('.',signal);const results=[];let scanned=0;
  for(const file of listing.files){guard(signal);if(scanned>=120||results.length>=60||remaining()===0)break;
   try{const f=await contextFile(file);if(f.content.length>contextLimit||f.content.length>remaining())continue;totalRead+=f.content.length;scanned++;const lines=f.content.split(/\r?\n/);for(let i=0;i<lines.length&&results.length<60;i++){if(lines[i].toLowerCase().includes(query.toLowerCase()))results.push({path:file,line:i+1,text:lines[i].slice(0,500)});}}catch{}
  }
  return {status:'ok',results,scanned,bounded:true};
 }
 async function write(a,signal){
  guard(signal);const abs=await target(a.path,true),uri=vscode.Uri.file(abs);let before,exists=true;
  try{before=await contextFile(a.path);}catch(e){if(e.code!=='ENOENT')throw e;exists=false;}
  if(exists&&snapshots.get(a.path)!==before.digest)throw Error('Read this file first or reread after changes.');
  if(!exists&&snapshots.has(a.path))throw Error('File disappeared since last read.');
  if(exists&&before.content===a.content)return {status:'ok',path:a.path,message:'Already identical.'};
  if(!autoEdits){
   await preview(a.path,before?.content||'',a.content);
   const choice=await vscode.window.showWarningMessage('Muse proposes '+(exists?'replacing ':'creating ')+a.path+'. Review the diff; save the proposed change to disk?',{modal:true},'Apply and save','Skip');
   guard(signal);if(choice!=='Apply and save')return {status:'denied',path:a.path};
  }
  await target(a.path,true);guard(signal);
  if(exists){const current=await contextFile(a.path);if(current.digest!==before.digest)throw Error('File changed during approval.');}
  else{try{await fs.lstat(abs);throw Error('New target now exists.');}catch(e){if(e.code!=='ENOENT')throw e;}}
  if(!exists){await fs.mkdir(path.dirname(abs),{recursive:true});await target(a.path,true);guard(signal);}
  const edit=new vscode.WorkspaceEdit();
  if(exists){const doc=await vscode.workspace.openTextDocument(uri);if(doc.isDirty||hash(doc.getText())!==before.digest)throw Error('Editor changed; reread.');edit.replace(uri,new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),a.content);}
  else{edit.createFile(uri,{overwrite:false,ignoreIfExists:false});edit.insert(uri,new vscode.Position(0,0),a.content);}
  guard(signal);if(!await vscode.workspace.applyEdit(edit))throw Error('Workspace edit failed.');
  const doc=await vscode.workspace.openTextDocument(uri);
  if(doc.isDirty&&!await doc.save())throw Error('Edit applied, but saving failed; review editor before continuing.');
  const saved=await contextFile(a.path);snapshots.set(a.path,saved.digest);onNotice('Saved '+a.path);
  return {status:'ok',path:a.path,message:saved.content===a.content?'Saved':'Saved; editor formatting changed the content. Read again if necessary.'};
 }
 async function terminal(command,signal){
  guard(signal);const choice=await vscode.window.showWarningMessage('Execute this exact command on your computer? It is NOT sandboxed.',{modal:true,detail:'Working directory: '+root+'\n\n'+command+'\n\nThe shell can access files, network, and system resources available to your user account.'},'Run once','Skip');
  guard(signal);if(choice!=='Run once')return {status:'denied'};
  output.show(true);output.appendLine('\n$ '+command+'\n');
  const r=await runTerminal(command,{cwd:root,signal,timeout:120000,onOutput:s=>output.append(s)});
  guard(signal);output.appendLine('\n[exit '+r.exitCode+'; '+r.status+']');
  let share=false;
  if(r.output){const choice=await vscode.window.showWarningMessage('Share the captured terminal output with Muse.ai? Review the Muse Bridge output channel first; output may contain confidential information.',{modal:true},'Share output','Exit status only');guard(signal);share=choice==='Share output';}
  return {status:r.status,exitCode:r.exitCode,output:share?r.output:undefined,truncated:r.truncated,message:share?'Output shared at your request.':'Output withheld; only exit status shared.'};
 }
 return {seed(files){for(const f of files)snapshots.set(f.path,f.digest);},async execute(a,signal){
  guard(signal);switch(a.action){case 'list':return {status:'ok',...await list(a.path,signal)};case 'read':return read(a.path,signal);case 'search':return search(a.query,signal);case 'write':return write(a,signal);case 'terminal':return terminal(a.command,signal);default:throw Error('Unknown tool');}
 }};
}
module.exports={createTools};
