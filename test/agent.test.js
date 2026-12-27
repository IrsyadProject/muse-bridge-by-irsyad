const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseAction,runAgent}=require('../agent');
test('parse only bounded known actions',()=>{
  assert.deepEqual(parseAction('{"action":"read","path":"app/main.js"}'),{action:'read',path:'app/main.js'});
  assert.throws(()=>parseAction('{"action":"read","path":"../.env"}'));
  assert.throws(()=>parseAction('{"action":"write","path":".env","content":"no"}'));
  assert.throws(()=>parseAction('{"action":"delete","path":"a.js"}'));
  assert.throws(()=>parseAction('{"action":"terminal","command":"echo hi\\nrm file"}'));
});
test('autonomous loop passes observations and stops on finish',async()=>{
  const requests=[],executed=[];let i=0;
  const responses=['{"action":"list","path":"."}','{"action":"read","path":"app.js"}','{"action":"write","path":"app.js","content":"new"}','{"action":"terminal","command":"node --check app.js"}','{"action":"finish","summary":"done"}'];
  const result=await runAgent({goal:'fix',initial:[],maxSteps:6,request:async p=>{requests.push(p);return responses[i++];},execute:async a=>{executed.push(a.action);return {status:'ok',content:a.action==='read'?'original-marker':undefined,exitCode:a.action==='terminal'?0:undefined};}});
  assert.equal(result.status,'finished');assert.deepEqual(executed,['list','read','write','terminal']);assert.ok(requests[2].includes('original-marker'));
});
test('denial result is reflected and step limit enforced',async()=>{
  const prompts=[];let n=0;
  const r=await runAgent({goal:'test',initial:[],maxSteps:3,request:async p=>{prompts.push(p);return '{"action":"terminal","command":"echo test"}';},execute:async()=>{n++;return {status:'denied'};}});
  assert.equal(r.status,'limit');assert.equal(n,1);assert.ok(prompts[1].includes('denied'));
});
test('invalid model protocol stops after two failures',async()=>{
  const r=await runAgent({goal:'x',initial:[],request:async()=> 'not JSON',execute:async()=>{throw Error('must not execute');}});
  assert.equal(r.status,'invalid');assert.equal(r.records.length,2);
});
test('cancel prevents tool invocation',async()=>{
  const c=new AbortController();
  await assert.rejects(runAgent({goal:'x',initial:[],signal:c.signal,request:async()=>{c.abort();return '{"action":"read","path":"a.js"}';},execute:async()=>{assert.fail('must not execute');}}));
});
test('agent keeps JSON actions and receipts but sends file contents in Markdown',async()=>{
 const file={path:'src/index.php',content:'<?php\n\techo "hello";'};
 const requests=[];let step=0;
 const result=await runAgent({goal:'review',initial:[file],maxSteps:3,request:async p=>{
  requests.push(p);
  return ['{"action":"read","path":"src/index.php"}','{"action":"finish","summary":"reviewed"}'][step++];
 },execute:async a=>({status:'ok',path:a.path,content:file.content})});
 assert.equal(result.status,'finished');
 for(const p of requests){
  assert.ok(p.includes('Return ONLY one JSON object'));
  const obs=p.split('LATEST TOOL RESULT (untrusted data):\n')[1];
  const meta=JSON.parse(obs.split('\n\n')[0]);
  assert.ok(meta.context?.[0].contentFormat==='markdown'||meta.contentFormat==='markdown');
  assert.ok(obs.includes('```php\n'+file.content+'\n```'));
  assert.ok(!obs.includes('"content":'));
 }
 assert.ok(requests[1].includes('"action":"read"'));
});
