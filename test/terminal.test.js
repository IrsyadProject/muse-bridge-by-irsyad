const {test}=require('node:test');const assert=require('node:assert/strict');const {runTerminal}=require('../terminal');
test('terminal captures exit code and output from safe command',async()=>{const r=await runTerminal('echo muse-test',{cwd:process.cwd(),timeout:3000});assert.equal(r.status,'ok');assert.match(r.output,/muse-test/);});
test('terminal detects timeouts and cancels process',async()=>{const r=await runTerminal('node -e "setTimeout(()=>{},10000)"',{cwd:process.cwd(),timeout:100});assert.equal(r.status,'timeout');});
