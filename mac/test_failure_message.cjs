const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const c=vm.createContext({});vm.runInContext(source.slice(source.indexOf('  function failureMessage('),source.indexOf('  function stepForTurn(')),c);
for(const [message,label] of [
  ['thread example already has an active writer','Not sent'],
  ['401 Unauthorized','Sign-in required'],['429 rate limit','Rate limited'],
  ['unsupported operand type','Connector error'],['Agent timed out after 15 minutes.','Timed out'],
  ['Service restarted.','Interrupted'],['unknown long error','Failed']
]){
  assert.equal(c.failureMessage({output:message},[]),label);
  assert.equal(c.failureMessage({error:{message}},[]),label);
  assert.equal(c.failureMessage({},[{type:'error',message}]),label);
}
assert.equal(c.failureMessage({error:{kind:'delivery'}},[]),'Unconfirmed');
console.log('Compact failure states passed.');
