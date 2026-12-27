const path = require('node:path');
const crypto = require('node:crypto');
function baseURL(value) {
  const u = new URL(value);
  if (u.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(u.hostname) || u.username || u.password || u.search || u.hash || u.pathname.replace(/\/$/,'') !== '/v1') throw Error('Use a loopback HTTP URL ending in /v1.');
  return u.origin + '/v1';
}
function safeRelative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || /[:<>|?*"\x00-\x1f]/.test(value) || path.posix.isAbsolute(value) || value.split('/').some(p=>!p || p==='.' || p==='..' || /[. ]$/.test(p) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) throw Error('Invalid relative path.');
  if (value.split('/').some(p=> /^\.(?!gitignore$|editorconfig$)/i.test(p) || /^(node_modules|vendor|dist|build|coverage|secrets?|credentials?)$/i.test(p) || /(?:token|credential|secret|password|private[-_.]?key|id_rsa|id_ed25519|\.pem$|\.pfx$|\.key$|\.p12$)/i.test(p))) throw Error('Protected or excluded path.');
  return value;
}
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
function parseProposal(reply) {
  let raw=reply.trim();
  const block=raw.match(/^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i);
  if(block) raw=block[1];
  const data=JSON.parse(raw);
  if(!data || typeof data.summary!=='string' || !Array.isArray(data.changes) || data.changes.length>12) throw Error('Invalid proposal shape.');
  const seen=new Set();
  const changes=data.changes.map(c=>{
    const file=safeRelative(c.path);
    if(seen.has(file.toLowerCase())) throw Error('Duplicate proposal path.');
    seen.add(file.toLowerCase());
    if(typeof c.content!=='string' || c.content.length>150000 || c.content.includes('\0')) throw Error('Invalid file content.');
    return {path:file,content:c.content};
  });
  return {summary:data.summary,changes};
}
module.exports={baseURL,safeRelative,hash,parseProposal};
