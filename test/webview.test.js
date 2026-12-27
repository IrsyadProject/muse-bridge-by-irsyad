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
