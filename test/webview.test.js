const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
test('composer unlocks after busy false and preserves next draft while streaming',()=>{
 const messages=[],nodes=new Map();
 const element=()=>({value:'',hidden:false,disabled:false,checked:false,append(){},replaceChildren(){},classList:{add(){},remove(){}},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 get('mode').value='ask';
 let receive;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../media/main.js'),'utf8'),{
  acquireVsCodeApi:()=>({postMessage:m=>messages.push(m)}),
  document:{getElementById:get,createElement:element,createTextNode:t=>t,querySelectorAll:()=>[]},
  window:{addEventListener:(type,handler)=>receive=data=>handler({data})}
 });
 receive({type:'status',online:true,message:'Connected'});const prompt=get('prompt'),send=get('send'),stop=get('cancel');
 prompt.value='First';prompt.oninput();assert.equal(send.disabled,false);
 send.onclick();assert.equal(stop.hidden,false);assert.equal(send.hidden,true);assert.equal(prompt.disabled,false);
 prompt.value='Next draft';prompt.oninput();
 receive({type:'user',text:'First'});assert.equal(prompt.value,'Next draft');
 send.onclick();assert.equal(messages.filter(m=>m.type==='send').length,1);
 receive({type:'busy',value:false});assert.equal(stop.hidden,true);assert.equal(send.hidden,false);assert.equal(send.disabled,false);
 send.onclick();assert.equal(messages.filter(m=>m.type==='send').at(-1).prompt,'Next draft');
 receive({type:'user',text:'Next draft'});assert.equal(prompt.value,'');
 receive({type:'cancelled'});assert.equal(stop.hidden,true);assert.equal(prompt.disabled,false);
});
test('streamed assistant messages render code, bold and lists as safe DOM before completion',()=>{
 const messages=[],nodes=new Map();
 const element=tag=>({tag,children:[],attrs:{},value:'',hidden:false,disabled:false,checked:false,textContent:'',append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},setAttribute(k,v){this.attrs[k]=v;},classList:{add(){},remove(){}},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};get('mode').value='ask';
 let receive;
 const format=require('../media/format');
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../media/main.js'),'utf8'),{
  acquireVsCodeApi:()=>({postMessage:m=>messages.push(m)}),
  document:{getElementById:get,createElement:element,createTextNode:t=>({tag:'#text',textContent:t,children:[]}),querySelectorAll:()=>[]},
  window:{addEventListener:(type,handler)=>receive=data=>handler({data})},MuseFormat:format,setTimeout
 });
 const walk=(n,tag)=>[...(n.tag===tag?[n]:[]),...n.children.flatMap(x=>walk(x,tag))];
 const response='**Catatan**\n\n```php\n<title><?= $judul; ?></title>\n```\n\n- Satu\n- Dua\n\n<script>alert(1)</script>';
 receive({type:'streamStart',id:'test'});receive({type:'streamDelta',id:'test',delta:response});
 const root=get('messages');
 assert.equal(walk(root,'strong').length,1);assert.equal(walk(root,'pre').length,1);assert.equal(walk(root,'li').length,2);assert.equal(walk(root,'script').length,0);
 receive({type:'streamEnd',id:'test'});assert.equal(walk(root,'pre').length,1);assert.ok(walk(root,'button').some(b=>b.textContent==='Copy response'));
});
test('generic text code fence becomes PHP and gets colored token elements',()=>{
 const nodes=new Map();
 const element=tag=>({tag,children:[],attrs:{},value:'',hidden:false,disabled:false,checked:false,textContent:'',append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},setAttribute(k,v){this.attrs[k]=v;},classList:{add(){},remove(){}},addEventListener(){}});
 const get=id=>{if(!nodes.has(id))nodes.set(id,element(id));return nodes.get(id);};get('mode').value='ask';
 let receive;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../media/main.js'),'utf8'),{
  acquireVsCodeApi:()=>({postMessage(){}}),document:{getElementById:get,createElement:element,createTextNode:t=>({tag:'#text',textContent:t,children:[]}),querySelectorAll:()=>[]},
  window:{addEventListener:(type,handler)=>receive=data=>handler({data})},MuseFormat:require('../media/format'),setTimeout
 });
 const walk=(n,tag)=>[...(n.tag===tag?[n]:[]),...n.children.flatMap(x=>walk(x,tag))];
 receive({type:'streamStart',id:'test'});
 receive({type:'streamDelta',id:'test',delta:'```text\n<title><?= html_escape($judul ?? "Login"); ?></title>\n```'});
 const spans=walk(get('messages'),'span');
 assert.ok(spans.some(s=>s.textContent==='php'));
 assert.ok(spans.some(s=>s.className==='syntax-function'&&s.textContent==='html_escape'));
 assert.ok(spans.some(s=>s.className==='syntax-variable'&&s.textContent==='$judul'));
 assert.ok(spans.some(s=>s.className==='syntax-delimiter'));
 receive({type:'streamEnd',id:'test'});
 assert.ok(walk(get('messages'),'span').some(s=>s.className==='syntax-variable'));
});
