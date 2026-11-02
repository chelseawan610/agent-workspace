const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/workspace.js','utf8');
let canvas,encodedType,revoked=0;
const context=vm.createContext({Image:class{constructor(){this.naturalWidth=4000;this.naturalHeight=3000;}async decode(){}},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>revoked++},
 document:{createElement:()=>canvas={width:0,height:0,getContext:()=>({drawImage(){}}),toBlob:(cb,type)=>{encodedType=type;cb({size:100000,type});}}}});
vm.runInContext(source.slice(source.indexOf('  async function prepareImage('),source.indexOf('  function postImage(')),context);
(async()=>{
 const small={size:10000,type:'image/png'};assert.equal(await context.prepareImage(small),small);
 const photo=await context.prepareImage({size:2e6,type:'image/jpeg'});assert.equal(photo.size,100000);assert.equal(canvas.width,2560);assert.equal(canvas.height,1920);assert.equal(encodedType,'image/jpeg');
 await context.prepareImage({size:2e6,type:'image/png'});assert.equal(encodedType,'image/png','Screenshots retain lossless PNG');assert.equal(revoked,2);
 console.log('Image preparation: small images untouched, photos resized to 2560px, PNG text preserved, temporary URLs released.');
})().catch(error=>{console.error(error);process.exitCode=1;});
