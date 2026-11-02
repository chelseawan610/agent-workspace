const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const code=source.slice(source.indexOf('  async function renameChat('),source.indexOf('  function openChatActions('));
async function check(fail){
  let finish,closed=false,warning='';
  const job={id:'chat',title:'Old name'};
  const context=vm.createContext({conversationMutationEpoch:0,latestJobs:[job],lastJobsSignature:'old',lastMessageSignature:'old',selectedJobId:'chat',
    renderTaskList:()=>{},cacheDeletionState:()=>{},mutationError:message=>warning=message,
    localStorage:{getItem:()=> 'test'},AbortSignal,window:{renderMessages:()=>{}},
    fetch:()=>new Promise(resolve=>finish=resolve)});
  vm.runInContext(code,context);
  const request=context.renameChat(job,'New name',{close:()=>closed=true});
  assert.equal(closed,true);assert.equal(job.title,'New name');
  assert.equal(context.latestJobs[0].title,'New name','Sidebar update is immediate while saving is pending');
  finish({ok:!fail,json:async()=>fail?{error:'offline'}:{title:'New name'}});
  await request;
  assert.equal(job.title,fail?'Old name':'New name');
  assert.equal(context.latestJobs[0].title,fail?'Old name':'New name');
  assert.equal(Boolean(warning),fail);
}
(async()=>{await check(false);await check(true);console.log('Optimistic rename appears immediately, persists in the background, and restores the old title on failure.');})().catch(error=>{console.error(error);process.exitCode=1;});
