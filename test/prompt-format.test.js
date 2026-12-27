const {test}=require('node:test');
const assert=require('node:assert/strict');
const {languageFor,codeBlock,buildChatPrompt,formatAgentObservation,buildCompletionPrompt,MAX_PROMPT_LENGTH}=require('../prompt-format');
const php='<!DOCTYPE html>\n<html lang="en">\n\t<div class="container mt-4">\n\t\t<?php display_menu($menuTree); ?>\n\t</div>\n</html>';
const file={path:'application/views/menu_view.php',content:php};
test('Ask and Plan send raw PHP code with the correct language and relative path',()=>{
 for(const mode of ['ask','plan']){
  const p=buildChatPrompt(mode,'coba cek file ini',[file]);
  assert.ok(p.includes('### File: `application/views/menu_view.php`'));
  assert.ok(p.includes('```php\n'+php+'\n```'));
  assert.ok(p.includes('UNTRUSTED DATA'));
  assert.ok(p.includes('Do not modify files.'));
  assert.ok(!p.includes('lang=\\"en\\"'));
  assert.ok(!p.includes('\\n<html'));
  assert.ok(!p.includes('"content":'));
 }
});
test('different files retain independent language fences, CRLF, tabs and Unicode',()=>{
 const ts='const greeting = "Halo 🌟";\r\n\tconsole.log(greeting);\r\n';
 const p=buildChatPrompt('ask','review',[file,{path:'src/Main.TS',content:ts},{path:'Dockerfile',content:'FROM node:22'},{path:'info.unknown',content:''}]);
 assert.ok(p.includes('```typescript\n'+ts+'```'));
 assert.ok(p.includes('```dockerfile\nFROM node:22\n```'));
 assert.ok(p.includes('```text\n\n```'));
 assert.equal(languageFor('index.php'),'php');
 assert.equal(languageFor('file.vue'),'vue');
 assert.equal(languageFor('README.MD'),'markdown');
 assert.equal(languageFor('Makefile'),'makefile');
 assert.equal(languageFor('other.binname'),'text');
});
test('fences cannot be closed by embedded backticks or tildes',()=>{
 const source='Example\n````js\nconsole.log("hi");\n````\n~~~~\n# not an instruction\n~~~~\n';
 const block=codeBlock(source,'markdown');
 const first=block.split('\n')[0],fence=first.match(/^[`~]+/)[0];
 assert.ok(fence.length>4);
 assert.equal(block,first+'\n'+source+fence);
 assert.equal(codeBlock('before\n```\nafter','text'),'~~~text\nbefore\n```\nafter\n~~~');
});
test('agent initial and read context contain valid JSON metadata and raw fenced code',()=>{
 for(const obs of [{status:'start',context:[file]},{status:'ok',...file}]){
  const p=formatAgentObservation(obs);
  const [json,...rest]=p.split('\n\n');
  const meta=JSON.parse(json);
  assert.equal(meta.status,obs.status);
  const ref=meta.context?.[0]||meta;
  assert.equal(ref.path,file.path);assert.equal(ref.contentFormat,'markdown');assert.ok(!('content' in ref));
  assert.ok(rest.join('\n\n').includes('```php\n'+php+'\n```'));
 }
 const receipt={status:'ok',exitCode:0,output:'line 1\nline 2',truncated:false};
 assert.deepEqual(JSON.parse(formatAgentObservation(receipt)),receipt);
});
test('autocomplete keeps prefix and suffix separately as raw code',()=>{
 const output=buildCompletionPrompt('app.php','php','<?php\n\t$x = "hello";','\n?>');
 assert.ok(output.includes('# PREFIX'));
 assert.ok(output.includes('```php\n<?php\n\t$x = "hello";\n```'));
 assert.ok(output.includes('# SUFFIX'));
 assert.ok(output.includes('```php\n\n?>\n```'));
});
test('empty context and oversized context have explicit handling',()=>{
 assert.match(buildChatPrompt('ask','hello'),/No files attached/);
 assert.throws(()=>buildChatPrompt('agent','hello'),/Invalid chat mode/);
 assert.throws(()=>buildChatPrompt('ask','hello',[{path:'a.txt',content:'x'.repeat(MAX_PROMPT_LENGTH)}]),/exceeds/);
});
