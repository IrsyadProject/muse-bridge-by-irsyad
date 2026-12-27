(function(root){
'use strict';
function blocks(text){
  const lines=String(text).replace(/\r\n/g,'\n').split('\n');const out=[];let paragraph=[],list=null;
  function flush(){if(paragraph.length){out.push({type:'paragraph',text:paragraph.join('\n')});paragraph=[];}if(list){out.push(list);list=null;}}
  for(let i=0;i<lines.length;i++){
    const l=lines[i];const fence=/^\s*```([\w+.#-]*)\s*$/.exec(l);
    if(fence){flush();const code=[];while(i+1<lines.length&&!/^\s*```\s*$/.test(lines[i+1]))code.push(lines[++i]);if(i+1<lines.length)i++;out.push({type:'code',lang:fence[1]||'text',text:code.join('\n')});continue;}
    if(!l.trim()){flush();continue;}
    const head=/^(#{1,6})\s+(.+)$/.exec(l);if(head){flush();out.push({type:'heading',level:head[1].length,text:head[2]});continue;}
    const item=/^\s*(?:([-*+])|(\d+)\.)\s+(.+)$/.exec(l);
    if(item){if(paragraph.length)flush();const ordered=!!item[2];if(list&&list.ordered!==ordered)flush();if(!list)list={type:'list',ordered,items:[]};list.items.push(item[3]);continue;}
    if(list)flush();paragraph.push(l);
  }
  flush();return out;
}
function inline(text){const parts=[],regex=/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;let pos=0,m;
  while((m=regex.exec(text))){if(m.index>pos)parts.push({type:'text',text:text.slice(pos,m.index)});parts.push({type:m[0][0]==='`'?'code':'strong',text:m[0].startsWith('`')?m[0].slice(1,-1):m[0].slice(2,-2)});pos=regex.lastIndex;}if(pos<text.length)parts.push({type:'text',text:text.slice(pos)});return parts;
}
const exports={blocks,inline};if(typeof module==='object'&&module.exports)module.exports=exports;else root.MuseFormat=exports;
})(typeof globalThis!=='undefined'?globalThis:this);
