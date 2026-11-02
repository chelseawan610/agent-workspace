const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const toggle=source.slice(source.indexOf('  async function toggleChatPin('),source.indexOf('  function openChatActions('));
async function mutation(fail){
  let finish,closed=false,warning='';
  const job={id:'one',pinned_at:''},pins=new Map();
  const ctx=vm.createContext({conversationMutationEpoch:0,pendingChatPins:pins,latestJobs:[job],
    visibleJobs:jobs=>jobs.map(j=>pins.has(j.id)?{...j,pinned_at:pins.get(j.id)}:j),
    renderTaskList:()=>{},cacheDeletionState:()=>{},lastJobsSignature:'',
    localStorage:{getItem:()=> 'test'},AbortSignal,mutationError:message=>warning=message,
    fetch:()=>new Promise(resolve=>finish=resolve)});
  vm.runInContext(toggle,ctx);
  const operation=ctx.toggleChatPin(job,{close:()=>closed=true});
  assert.ok(closed);assert.ok(ctx.latestJobs[0].pinned_at,'Pin renders before server response');
  assert.ok(ctx.visibleJobs([job])[0].pinned_at,'Old polling cannot undo the pending pin');
  finish({ok:!fail,json:async()=>fail?{error:'offline'}:{pinned_at:'2026-11-01T00:00:00Z'}});
  await operation;assert.equal(pins.size,0);
  assert.equal(Boolean(ctx.latestJobs[0].pinned_at),!fail);
  assert.equal(Boolean(warning),fail);
}
function rendering(){
  const tasks={innerHTML:'',querySelectorAll:()=>[]};
  const ctx=vm.createContext({visibleJobs:jobs=>jobs,taskView:'recent',selectedJobId:'',activeSidebarMenu:null,
    rememberedProjects:[],hiddenProjects:[],projectSettings:{},lastJobsSignature:'',
    document:{querySelector:s=>s==='#tasks'?tasks:{value:''},querySelectorAll:()=>[]},
    currentStep:()=>'',projectName:()=> 'Test',escapeHtml:String,providerIcons:{},labels:{succeeded:'Completed'},chatPinIcon:'<svg></svg>'});
  vm.runInContext(source.slice(source.indexOf('  function renderTaskList('),source.indexOf('  document.querySelectorAll("[data-view]").forEach((button) => { button.onclick')),ctx);
  const jobs=[{id:'new',title:'Newest',updated_at:'2026-11-02',state:'succeeded'},
    {id:'pinned',title:'Pinned older chat',updated_at:'2026-10-01',pinned_at:'2026-11-01',state:'succeeded'}];
  ctx.renderTaskList(jobs);
  assert.equal((tasks.innerHTML.match(/data-id="pinned"/g)||[]).length,1);
  assert.ok(tasks.innerHTML.indexOf('data-id="pinned"')<tasks.innerHTML.indexOf('data-id="new"'));
  assert.match(tasks.innerHTML,/Pinned in Recent/);
  jobs[1].pinned_at='';ctx.renderTaskList(jobs);
  assert.ok(tasks.innerHTML.indexOf('data-id="new"')<tasks.innerHTML.indexOf('data-id="pinned"'));
  assert.doesNotMatch(tasks.innerHTML,/pinned-heading/);
}
(async()=>{await mutation(false);await mutation(true);rendering();console.log('Chat pin: immediate feedback, stale-poll protection, rollback, one pinned row, and unpin time ordering passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
