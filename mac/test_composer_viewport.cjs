const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const code=source.slice(source.indexOf('  let restingViewportHeight'),source.indexOf('  const sidebar ='));
const handlers={},properties={},dataset={};let editing=false,resized=0;
const viewport={height:844,offsetTop:0,scale:1,addEventListener:(key,fn)=>handlers[key]=fn};
const c=vm.createContext({window:{visualViewport:viewport,innerHeight:844,addEventListener:(key,fn)=>handlers['window-'+key]=fn},
document:{activeElement:{matches:()=>editing},documentElement:{dataset,style:{setProperty:(k,v)=>properties[k]=v}},addEventListener:(key,fn)=>handlers[key]=fn},resizeComposer:()=>resized++,requestAnimationFrame:fn=>fn()});
vm.runInContext(code,c);
assert.equal(properties['--viewport-height'],'844px');assert.equal(dataset.keyboardOpen,'false');
editing=true;viewport.height=510;viewport.offsetTop=12;handlers.resize();
assert.equal(dataset.keyboardOpen,'true');assert.equal(properties['--viewport-height'],'510px');assert.equal(properties['--viewport-top'],'12px');
editing=false;handlers.focusout();assert.equal(dataset.keyboardOpen,'true','Focus can leave the input before iOS hides its keyboard');
viewport.height=844;viewport.offsetTop=0;handlers.resize();assert.equal(dataset.keyboardOpen,'false');
viewport.height=790;handlers.resize();assert.equal(dataset.keyboardOpen,'false','Safari toolbar is not a keyboard');
editing=true;viewport.height=470;handlers.resize();assert.equal(dataset.keyboardOpen,'true');
viewport.scale=1.4;viewport.height=300;handlers.resize();assert.equal(properties['--viewport-height'],'470px','Pinch zoom must not resize the app');
assert.ok(resized>0);console.log('Viewport checks passed: keyboard open, delayed dismiss, browser toolbar and pinch zoom.');
