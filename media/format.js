(function(root){
'use strict';
const indent=s=>s.match(/^\s*/)[0].replace(/\t/g,'    ').length;
const itemRE=/^(\s*)(?:(\d+)[.)]|([-+*]))\s+(.*)$/;
const fenceRE=/^ {0,3}(`{3,}|~{3,})([^\s`~]*)[^\S\n]*$/;
const ruleRE=/^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
function cells(line){return line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'').split(/(?<!\\)\|/).map(x=>x.trim().replace(/\\\|/g,'|'));}
function tableHead(a,b){return !!(a?.includes('|')&&b?.includes('|')&&cells(b).every(c=>/^:?-{3,}:?$/.test(c))&&cells(a).length===cells(b).length);}
function blocks(text,depth=0){
 const lines=String(text).replace(/\r\n?/g,'\n').split('\n'),out=[];
 if(depth>24)return [{type:'paragraph',text:String(text)}];
 let i=0;
 const boundary=(l,n)=>!l.trim()||fenceRE.test(l)||ruleRE.test(l)||/^ {0,3}(#{1,6})\s+/.test(l)||/^\s*>/.test(l)||itemRE.test(l)||tableHead(l,n);
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()){i++;continue;}
  // Some DOM fallbacks expose the language label on its own line above a bare fence.
  if(/^(?:php|javascript|js|typescript|ts|python|py|html|css|sql|json|bash|shell|text|java|cpp|csharp)$/i.test(line.trim())&&fenceRE.test(lines[i+1]||'')&&/^(?:|text|plain|plaintext)$/i.test(fenceRE.exec(lines[i+1])[2])){
   lines[i+1]=fenceRE.exec(lines[i+1])[1]+line.trim();i++;continue;
  }
  const fence=fenceRE.exec(line);
  if(fence){
   i++;const parts=[];let closed=false;const close=new RegExp('^ {0,3}'+fence[1][0]+'{'+fence[1].length+',}\\s*$');
   while(i<lines.length){if(close.test(lines[i])){closed=true;i++;break;}parts.push(lines[i++]);}
   out.push({type:'code',lang:fence[2]||'text',text:parts.join('\n'),closed});continue;
  }
  if(ruleRE.test(line)){out.push({type:'rule'});i++;continue;}
  const head=/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
  if(head){out.push({type:'heading',level:head[1].length,text:head[2]});i++;continue;}
  if(/^\s*>/.test(line)){const quote=[];while(i<lines.length&&/^\s*>/.test(lines[i]))quote.push(lines[i++].replace(/^\s*> ?/,''));out.push({type:'quote',text:quote.join('\n')});continue;}
  if(tableHead(line,lines[i+1])){
   const headers=cells(line),align=cells(lines[i+1]).map(v=>v.startsWith(':')&&v.endsWith(':')?'center':v.endsWith(':')?'right':'left'),rows=[];
   i+=2;while(i<lines.length&&lines[i].trim()&&lines[i].includes('|')&&cells(lines[i]).length===headers.length)rows.push(cells(lines[i++]));
   out.push({type:'table',headers,align,rows});continue;
  }
  const item=itemRE.exec(line);
  if(item){
   const base=indent(item[1]),ordered=!!item[2],start=ordered?Number(item[2]):1,items=[];
   while(i<lines.length){
    const current=itemRE.exec(lines[i]);
    if(!current||indent(current[1])!==base||!!current[2]!==ordered)break;
    const markerWidth=current[0].length-current[4].length-current[1].length,contentIndent=base+Math.max(2,markerWidth);
    const content=[current[4]];i++;
    while(i<lines.length){
     const next=lines[i];if(!next.trim()){
      if(i+1<lines.length&&lines[i+1].trim()&&indent(lines[i+1])>=contentIndent){content.push('');i++;continue;}
      break;
     }
     if(indent(next)<contentIndent)break;
     content.push(next.replace(/^\t/g,'    ').slice(contentIndent));i++;
    }
    items.push(content.join('\n'));
    if(!lines[i]?.trim()&&itemRE.test(lines[i+1]||'')&&indent(itemRE.exec(lines[i+1])[1])===base&&!!itemRE.exec(lines[i+1])[2]===ordered)i++;
   }
   out.push({type:'list',ordered,start,items});continue;
  }
  const parts=[line];i++;
  while(i<lines.length&&!boundary(lines[i],lines[i+1])){
   if(/^[=-]{3,}\s*$/.test(lines[i])&&parts.length===1){out.push({type:'heading',level:lines[i][0]==='='?1:2,text:parts[0]});i++;parts.length=0;break;}
   parts.push(lines[i++]);
  }
  if(parts.length)out.push({type:'paragraph',text:parts.join('\n')});
 }
 return out;
}
function safeURL(url){try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
function inline(text){
 text=String(text);const parts=[];let buffer='',i=0;
 const emit=(type,text,more={})=>{if(buffer){parts.push({type:'text',text:buffer});buffer='';}parts.push({type,text,...more});};
 while(i<text.length){
  const rest=text.slice(i);
  if(!/[\\`\[\*_~]/.test(rest[0])){const end=rest.search(/[\\`\[\*_~]/);const size=end<0?rest.length:end;buffer+=rest.slice(0,size);i+=size;continue;}
  if(rest[0]==='\\'&&/[\\`*_~\[\]<>|#.!+\-]/.test(rest[1]||'')){buffer+=rest[1];i+=2;continue;}
  const code=/^(`+)([\s\S]*?)\1(?!`)/.exec(rest);
  if(code){let value=code[2];if(value.startsWith(' ')&&value.endsWith(' ')&&value.trim())value=value.slice(1,-1);emit('code',value);i+=code[0].length;continue;}
  const link=/^\[([^\]\n]+)\]\(([^\s()<>]+)\)/.exec(rest);
  if(link){const url=safeURL(link[2]);if(url)emit('link',link[1],{url});else buffer+=link[1];i+=link[0].length;continue;}
  const markers=[['**','strong'],['__','strong'],['~~','strike'],['*','em'],['_','em']];
  let matched=false;
  for(const [mark,type] of markers){
   if(!rest.startsWith(mark)||!rest[mark.length]||/\s/.test(rest[mark.length]))continue;
   if(mark[0]==='_'&&i>0&&/\w/.test(text[i-1]))continue;
   const end=rest.indexOf(mark,mark.length);
   if(end<=mark.length||/\s/.test(rest[end-1])||rest.slice(0,end).includes('\n'))continue;
   emit(type,rest.slice(mark.length,end));i+=end+mark.length;matched=true;break;
  }
  if(matched)continue;
  buffer+=text[i++];
 }
 if(buffer)parts.push({type:'text',text:buffer});return parts;
}
// Detect only recognizable code when Muse loses its language metadata.
// Unknown prose and terminal output stay plain instead of being painted at random.
const aliases={php:'php','php-template':'php',phtml:'php',html:'html',xml:'xml',svg:'xml',js:'javascript',javascript:'javascript',jsx:'jsx',ts:'typescript',typescript:'typescript',tsx:'tsx',py:'python',python:'python',json:'json',jsonc:'json',css:'css',scss:'scss',sql:'sql',bash:'bash',sh:'bash',shell:'bash',zsh:'bash',powershell:'powershell',ps1:'powershell',java:'java',c:'c',cpp:'cpp','c++':'cpp',csharp:'csharp','c#':'csharp',cs:'csharp',go:'go',rust:'rust',rs:'rust',ruby:'ruby',rb:'ruby',yaml:'yaml',yml:'yaml',toml:'toml',ini:'ini',dockerfile:'dockerfile',markdown:'markdown',md:'markdown'};
function detectLanguage(text,declared='text'){
 const label=String(declared).trim().toLowerCase().replace(/^(?:language|lang)-/,'');
 if(Object.hasOwn(aliases,label))return aliases[label];
 const t=String(text).slice(0,20000).trim();
 if(!t)return 'text';
 if(/<\?(?:php\b|=)|\$[A-Za-z_]\w*\s*(?:->|=|\[)|\$this\b|\b(?:html_escape|base_url|form_open|form_close|json_encode|password_verify)\s*\(/i.test(t))return 'php';
 if(/^(?:\{|\[)/.test(t)){try{const parsed=JSON.parse(t);if(parsed&&typeof parsed==='object')return 'json';}catch{}}
 if(/<!doctype\s+html|<\/?(?:html|head|title|body|div|form|input|a|script|style|span|button|p|section|table|h[1-6])(?:\s|>|\/)/i.test(t))return 'html';
 if(/^<\?xml\b|<svg\b/i.test(t))return 'xml';
 if(/^\s*(?:SELECT\b[\s\S]*\bFROM\b|INSERT\s+INTO\b|UPDATE\s+\w+\s+SET\b|CREATE\s+TABLE\b|DELETE\s+FROM\b)/i.test(t))return 'sql';
 if(/^(?:#!.*(?:bash|sh)\b|(?:npm|npx|git|composer|pip|python|php|docker|curl|cd|mkdir)\s+[^\n]+)$/m.test(t))return 'bash';
 if(/^(?:\s*async\s+)?\s*def\s+\w+\s*\([^)]*\)\s*:|^\s*(?:from\s+\w+(?:\.\w+)*\s+import|print\s*\()/m.test(t))return 'python';
 if(/(?:^|\n)\s*(?:interface|type)\s+\w+\s*(?:\{|=)|\b(?:const|let|var)\s+\w+\s*:\s*\w+/m.test(t))return 'typescript';
 if(/\b(?:const|let|var)\s+\w+\s*=|\bfunction\s+\w+\s*\(|\bconsole\.\w+\s*\(|=>|\b(?:Swal|Toast)\.fire\s*\(/.test(t))return 'javascript';
 if(/(?:^|\n)\s*[.#][\w-]+[^{}]*\{[\s\S]*?[\w-]+\s*:\s*[^;{}]+[;}]/.test(t))return 'css';
 return 'text';
}
// Tokenization is intentionally local and lossless: no source is executed,
// evaluated, rewritten, or injected as HTML.
const codePattern=/(<\?(?:php\b|=)|\?>|<!--[\s\S]*?-->|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?|<\/?[A-Za-z][\w:-]*|\$[A-Za-z_][\w]*|\b(?:function|class|const|let|var|return|if|elseif|else|endif|foreach|endforeach|for|while|import|export|from|def|async|await|try|catch|finally|new|public|private|protected|static|echo|namespace|use|true|false|null|throw|include|require|array|SELECT|FROM|WHERE|INSERT|INTO|UPDATE|JOIN|CREATE|TABLE|AND|OR|VALUES|SET|DELETE|True|False|None)\b|\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b[A-Za-z_][\w-]*(?=\s*\()|\b[A-Za-z_][\w:-]*(?=\s*=)|===|!==|=>|->|::|\?\?|&&|\|\||[=+*?!:%;{}()[\]<>])/g;
function highlight(text,lang){
 text=String(text);const language=detectLanguage(text,lang);
 if(language==='text'||language==='markdown'||text.length>50000)return [{type:'text',text}];
 // A PHP template may put <?= ... ?> inside a quoted HTML/JS attribute.
 // Split its actual PHP boundaries before coloring surrounding markup, so
 // the quote token cannot swallow the embedded PHP expression.
 const segments=[];
 if(language==='php'&&/<\?(?:php\b|=)/i.test(text)){
  const open=/<\?(?:php\b|=)/gi;let start=0,m;
  while((m=open.exec(text))){
   if(m.index>start)segments.push({text:text.slice(start,m.index),php:false});
   segments.push({text:m[0],delimiter:true});
   const offset=open.lastIndex;let end=offset,quote=null;
   while(end<text.length){
    const c=text[end];
    if(quote){if(c==='\\'){end+=2;continue;}if(c===quote)quote=null;end++;continue;}
    if(c==='"'||c==="'"||c==='`'){quote=c;end++;continue;}
    if(c==='?'&&text[end+1]==='>')break;
    end++;
   }
   end=Math.min(end,text.length);segments.push({text:text.slice(offset,end),php:true});
   if(end<text.length){segments.push({text:'?>',delimiter:true});end+=2;}
   start=end;open.lastIndex=end;
  }
  if(start<text.length)segments.push({text:text.slice(start),php:false});
 }else segments.push({text,php:language==='php'});
 const out=[];
 function push(type,value){if(!value)return;if(out.at(-1)?.type===type)out.at(-1).text+=value;else out.push({type,text:value});}
 const markup=language==='html'||language==='xml'||(language==='php'&&/<\/?[a-z][\w:-]*(?:\s|>)/i.test(text));
 let inTag=false,attributeQuote=null;
 function markupTokens(value){
  let i=0;
  while(i<value.length){
   if(attributeQuote){const end=value.indexOf(attributeQuote,i);if(end<0){push('string',value.slice(i));return;}push('string',value.slice(i,end+1));attributeQuote=null;i=end+1;continue;}
   const rest=value.slice(i);
   if(!inTag){
    const comment=/^<!--[\s\S]*?(?:-->|$)/.exec(rest);
    if(comment){push('comment',comment[0]);i+=comment[0].length;continue;}
    const tag=/^<\/?(?:[A-Za-z][\w:-]*|!DOCTYPE)/i.exec(rest);
    if(tag){push('tag',tag[0]);i+=tag[0].length;inTag=true;continue;}
    const next=rest.indexOf('<',1),count=next<0?rest.length:next;
    push('text',rest.slice(0,count));i+=count;continue;
   }
   if(rest[0]==='>'||rest.startsWith('/>')){const size=rest.startsWith('/>')?2:1;push('tag',rest.slice(0,size));i+=size;inTag=false;continue;}
   if(rest[0]==='"'||rest[0]==="'"){attributeQuote=rest[0];push('string',rest[0]);i++;continue;}
   const attr=/^[A-Za-z_:][\w:.-]*/.exec(rest);
   if(attr){push('attribute',attr[0]);i+=attr[0].length;continue;}
   push(rest[0]==='='?'operator':'text',rest[0]);i++;
  }
 }
 for(const segment of segments){
  if(segment.delimiter){push('delimiter',segment.text);continue;}
  const value=segment.text;
  if(markup&&!segment.php){markupTokens(value);continue;}
  // In CSS/HTML a # is not necessarily a comment; the generic lexer is
  // intentionally approximate, and preserves every character.
  const pattern=new RegExp(codePattern.source,'g');let pos=0,m;
  while((m=pattern.exec(value))){
   if(m.index>pos)push('text',value.slice(pos,m.index));
   const v=m[0],after=value.slice(pattern.lastIndex),type=/^(?:<\?php|<\?=|\?>)/i.test(v)?'delimiter':/^(?:\/\/|\/\*|<!--|#)/.test(v)?'comment':/^["'`]/.test(v)?'string':/^\d/.test(v)?'number':/^\$/.test(v)?'variable':/^<\/?[A-Za-z]/.test(v)?'tag':/^[^\w$]/.test(v)?'operator':/^(?:true|false|null|True|False|None)$/i.test(v)?'literal':/^\s*\(/.test(after)?'function':/^\s*=/.test(after)&&! /^(?:const|let|var)$/.test(v)?'attribute':'keyword';
   push(type,v);pos=pattern.lastIndex;
  }
  if(pos<value.length)push('text',value.slice(pos));
 }
 return out;
}
const exports={blocks,inline,highlight,detectLanguage,safeURL};if(typeof module==='object'&&module.exports)module.exports=exports;else root.MuseFormat=exports;
})(typeof globalThis!=='undefined'?globalThis:this);
