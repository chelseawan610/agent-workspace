const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const swipe=source.slice(source.indexOf('  function installSidebarSwipe('),source.indexOf('  const providerIcons ='));
let handlers={},opened=false,prevented=false,modal=false;
const style=()=>({removeProperty(key){delete this[key];}});
const panelClasses=new Set(),backdropClasses=new Set();
const panel={style:style(),classList:{contains:key=>key==='open'?opened:panelClasses.has(key),add:key=>panelClasses.add(key),remove:key=>panelClasses.delete(key)},getBoundingClientRect:()=>({width:290})};
const backdrop={style:style(),hidden:true,classList:{add:key=>backdropClasses.add(key),remove:key=>backdropClasses.delete(key)}};
const context=vm.createContext({Date,window:{matchMedia:()=>({matches:true})},document:{querySelector:()=>modal,addEventListener:(type,handler)=>handlers[type]=handler}});
vm.runInContext(swipe,context);context.installSidebarSwipe(panel,backdrop,value=>{opened=value;backdrop.hidden=!value;});
function touch(type,x,y,interactive=false,count=1){handlers[type]({touches:Array.from({length:count},()=>({clientX:x,clientY:y})),target:{closest:()=>interactive},preventDefault:()=>prevented=true});}
touch('touchstart',10,200);touch('touchmove',130,205);assert.equal(backdrop.hidden,false);assert.equal(panel.style.transform,'translateX(-170px)');handlers.touchend();assert.equal(opened,true);
touch('touchstart',200,200);touch('touchmove',80,203);handlers.touchend();assert.equal(opened,false);
touch('touchstart',10,200);touch('touchmove',30,201);handlers.touchend();assert.equal(opened,false,'Short swipes cancel');
touch('touchstart',10,200);touch('touchmove',15,240);touch('touchmove',150,260);handlers.touchend();assert.equal(opened,false,'Vertical scrolling is not a drawer gesture');
touch('touchstart',120,200);touch('touchmove',260,200);handlers.touchend();assert.equal(opened,false,'Middle of chat never opens sidebar');
touch('touchstart',10,200,true);touch('touchmove',150,200);handlers.touchend();assert.equal(opened,false,'Editing is untouched');
touch('touchstart',10,200);touch('touchmove',150,200);handlers.touchcancel();assert.equal(opened,false);assert.equal(backdrop.hidden,true);
modal=true;touch('touchstart',10,200);touch('touchmove',150,200);handlers.touchend();assert.equal(opened,false,'Modal wins');
assert.equal(prevented,true);

// Exercise the actual poll rendering block with a new server ID and an old model.
// Rendering history must never overwrite the user's next-message preference.
let changes=0,rendered=false;
const pollStart=source.indexOf('    const selectedJob = jobs.find');
const pollBlock=source.slice(pollStart,source.indexOf('    updateSendState();',pollStart));
vm.runInNewContext(pollBlock,{jobs:[{id:'server-id',model:'old-model',effort:'low'}],selectedJobId:'server-id',
 document:{querySelector:()=>({dataset:{job:'pending-id'}})},setProvider:()=>changes++,
 window:{workspaceFeatures:{setProvider:()=>changes++},renderMessages:()=>rendered=true}});
assert.equal(changes,0);assert.equal(rendered,true);
console.log('Swipe checks passed; polling preserves the composer model during server-ID reconciliation.');
