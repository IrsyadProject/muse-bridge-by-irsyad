const {test}=require('node:test');const assert=require('node:assert/strict');const Module=require('node:module');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const {safeRelative,hash}=require('../core');
const old=Module._load;Module._load=function(id,...args){if(id==='vscode')return {workspace:{isTrusted:true},Uri:{file:fsPath=>({fsPath})}};return old.call(this,id,...args);};const {createTools}=require('../session-tools');Module._load=old;
test('workspace discovery and search omit protected paths and report stale read',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'muse-test-'));
 try{
  await fs.writeFile(path.join(root,'app.js'),'marker');await fs.writeFile(path.join(root,'.env'),'marker-secret');
  const target=async(p,missing=false)=>{safeRelative(p);const abs=path.join(root,p);if(!missing)await fs.access(abs);return abs;};
  const contextFile=async(p)=>{const content=await fs.readFile(await target(p),'utf8');return {path:p,content,digest:hash(content)};};
  const tools=createTools({root,workspaceRoot:()=>root,target,contextFile,contextLimit:60000,autoEdits:true,onNotice:()=>{}});
  const list=await tools.execute({action:'list',path:'.'});assert.deepEqual(list.files,['app.js']);
  const search=await tools.execute({action:'search',query:'marker'});assert.equal(search.results.length,1);assert.equal(search.results[0].path,'app.js');
  await tools.execute({action:'read',path:'app.js'});await fs.writeFile(path.join(root,'app.js'),'changed');
  await assert.rejects(tools.execute({action:'write',path:'app.js',content:'edit'}),/Read this file first/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
