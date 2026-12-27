const {test}=require('node:test');const assert=require('node:assert/strict');
const vm=require('node:vm');const {pageState,SELECTORS}=require('../muse-browser');const {blocks,inline,highlight,safeURL}=require('../media/format');
function txt(value){return {nodeType:3,nodeValue:value,textContent:value};}
function el(tag,children=[],attrs={}){
 const node={nodeType:1,tagName:tag.toUpperCase(),childNodes:children,children:children.filter(c=>c.nodeType===1),getAttribute:k=>attrs[k]??null,
 getBoundingClientRect:()=>({width:10,height:10}),checkVisibility:()=>true,closest:()=>null,
 get textContent(){return children.map(c=>c.textContent).join('');},
 get innerText(){return this.textContent;},
 querySelectorAll(q){
  const tags=q.split(',').map(x=>x.trim().split(' ').at(-1).toUpperCase());
  const found=[];function walk(n){for(const c of n.children||[]){if(tags.includes(c.tagName)&&(q!=='pre code'||c.parentElement?.tagName==='PRE'))found.push(c);walk(c);}}walk(this);return found;
 },querySelector(q){return this.querySelectorAll(q)[0]||null;}
 };
 for(const child of children)if(child.nodeType===1)child.parentElement=node;
 return node;
}
test('visible DOM decoder preserves rich response structure and code, excludes controls',()=>{
 const source='<?php echo $judul; ?>\n';
 const result=el('div',[
  el('p',[txt('Bisa, Bos Irsyad — file '),el('code',[txt('application/views/notfound.php')]),txt(' terbaca lengkap.')]),
  el('p',[el('strong',[txt('1. '),el('code',[txt('$judul')]),txt(' belum di-escape')])]),
  el('div',[el('div',[txt('php'),el('button',[txt('Copy')])],{class:'code-header'}),el('pre',[el('code',[txt(source)],{class:'language-php'})])]),
  el('ul',[el('li',[el('strong',[txt('Bootstrap JS')]),txt(' tidak diperlukan')]),el('li',[txt('jQuery'),el('ul',[el('li',[txt('Hapus library')])])])]),
  el('blockquote',[el('p',[txt('Catatan')])]),
  el('button',[txt('Regenerate')]),el('div',[txt('Hidden text')],{'aria-hidden':'true'})
 ],{'data-message-id':'new'});
 const map={[SELECTORS.assistant]:[result]};
 const s=vm.runInNewContext('('+pageState.toString()+')(selectors)',{selectors:SELECTORS,location:{origin:'https://muse.ai'},document:{querySelectorAll:q=>map[q]||[]},getComputedStyle:()=>({visibility:'visible'})});
 assert.ok(s.markdown.includes('`application/views/notfound.php`'));
 assert.ok(s.markdown.includes('**1. `$judul` belum di-escape**'));
 assert.ok(s.markdown.includes('```php\n'+source+'```'));
 assert.ok(s.markdown.includes('- **Bootstrap JS** tidak diperlukan'));
 assert.ok(s.markdown.includes('  - Hapus library'));
 assert.ok(s.markdown.includes('> Catatan'));
 assert.doesNotMatch(s.markdown,/Copy|Regenerate|Hidden text/);
 assert.equal(s.json,source.trim()); // agent extraction remains plain.
});
test('rich Markdown renderer parses PHP label fallback, emphasis, nested lists, quote and table',()=>{
 const sample='**1. `$judul` belum di-escape**\n\nphp\n```\n<title><?= html_escape($judul); ?></title>\n```\n\n- **Bootstrap JS** tidak diperlukan\n  - Hapus jQuery\n\n> Catatan\n\n| File | Status |\n| :--- | ---: |\n| index.php | OK |';
 const b=blocks(sample);
 assert.equal(b[0].type,'paragraph');assert.equal(inline(b[0].text)[0].type,'strong');
 assert.equal(b[1].type,'code');assert.equal(b[1].lang,'php');assert.equal(b[1].text,'<title><?= html_escape($judul); ?></title>');
 assert.equal(b[2].type,'list');assert.ok(b[2].items[0].includes('\n- Hapus jQuery'));
 assert.equal(b[3].type,'quote');assert.equal(b[4].type,'table');assert.deepEqual(b[4].align,['left','right']);
});
test('streaming unfinished fences and longer fences preserve literal markup',()=>{
 const incomplete=blocks('```php\n<?php echo "hello";')[0];assert.equal(incomplete.type,'code');assert.equal(incomplete.closed,false);
 const long=blocks('````md\n```\ntext\n```\n````')[0];assert.equal(long.text,'```\ntext\n```');assert.equal(long.closed,true);
 const ordered=blocks('3. First\n4. Second')[0];assert.equal(ordered.start,3);
 assert.equal(blocks('~~~js\nlet a=1;\n~~~')[0].lang,'js');
});
test('inline links are restricted to public web protocols and code remains literal',()=>{
 assert.equal(safeURL('javascript:alert(1)'),null);assert.equal(safeURL('file:///etc/passwd'),null);assert.equal(safeURL('https://a:b@example.com/'),null);
 assert.equal(inline('[Docs](https://example.com/)')[0].type,'link');
 assert.equal(inline('[X](javascript:evil)')[0].type,'text');
 assert.equal(inline('*italic* ~~removed~~').at(-1).type,'strike');
 const source='<script>alert("x")</script>\n<?php echo $x; ?>';assert.equal(highlight(source,'php').map(x=>x.text).join(''),source);
});
test('PHP is inferred when Muse labels CodeIgniter snippets as text, and source stays exact',()=>{
 const {detectLanguage}=require('../media/format');
 const samples=[
  '<form action="<?= base_url() ?>" method="post">',
  "<?= form_open('auth/login'); ?>\n    ...\n<?= form_close(); ?>",
  "icon: \"<?= $this->session->flashdata('message')['type'] ?>\",\ntitle: \"<?= $this->session->flashdata('message')['text'] ?>\"",
  "<?php $message = $this->session->flashdata('message'); ?>\n<?php if (is_array($message)) : ?>\n<script>\nToast.fire({icon: <?= json_encode($message['type']); ?>});\n</script>\n<?php endif; ?>",
  "<title><?= html_escape($judul ?? 'Login'); ?></title>"
 ];
 for(const source of samples){
  assert.equal(detectLanguage(source,'text'),'php');
  const tokens=highlight(source,'text');
  assert.equal(tokens.map(t=>t.text).join(''),source);
  assert.ok(tokens.some(t=>t.type==='delimiter'));
  assert.ok(tokens.some(t=>t.type==='function'));
 }
 const mix=highlight(samples[0],'text');assert.ok(mix.some(t=>t.type==='attribute'&&t.text==='method'));assert.ok(mix.some(t=>t.type==='string'&&t.text==='"post"'));
 assert.equal(detectLanguage('Mas Irsyad, ini kalimat biasa.','text'),'text');
 assert.deepEqual(highlight('plain prose','text'),[{type:'text',text:'plain prose'}]);
 assert.equal(detectLanguage('const x = 1;','text'),'javascript');
 assert.equal(detectLanguage('SELECT * FROM accounts;','text'),'sql');
 assert.equal(detectLanguage('{"hello": 1}','text'),'json');
 assert.equal(detectLanguage('<div>Hello</div>','text'),'html');
 assert.equal(detectLanguage('x = 1','python'),'python');
});
test('DOM code toolbar restores language even when pre code has generic text metadata',()=>{
 const header=el('div',[el('span',[txt('PHP')]),el('button',[txt('Copy')])]);
 const pre=el('pre',[el('code',[txt('$judul;')],{class:'language-text'})]);pre.previousElementSibling=header;
 const result=el('div',[header,pre],{'data-message-id':'new'});
 const map={[SELECTORS.assistant]:[result]};
 const s=vm.runInNewContext('('+pageState.toString()+')(selectors)',{selectors:SELECTORS,location:{origin:'https://muse.ai'},document:{querySelectorAll:q=>map[q]||[]},getComputedStyle:()=>({visibility:'visible'})});
 assert.ok(s.markdown.includes('```PHP\n$judul;\n```'));
});
