const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const code=source.slice(source.indexOf('  async function removeChatEverywhere('),source.indexOf('  function openChatActions('));
async function check(fail){
 let finish,closed=false,rendered=[],cached=[],warning='';
 const job={id:'delete-me',title:'Test chat',workspace:'/test'},keep={id:'keep'};
 const deleted=new Set(),request=new Promise(resolve=>finish=resolve);
 const context=vm.createContext({discardDraft(){},conversationMutationEpoch:0,deletedChatIds:deleted,confirmedDeletedChatIds:new Set(),latestJobs:[job,keep],pendingSubmissions:new Map(),pendingGuidance:new Map(),
   selectedJobId:'keep',sessionStorage:{getItem:()=>null},localStorage:{getItem:()=> 'test-token'},
   visibleJobs:jobs=>jobs.filter(j=>!deleted.has(j.id)),lastJobsSignature:'',
   renderTaskList:jobs=>rendered=jobs.map(j=>j.id),cacheDeletionState:()=>cached=context.latestJobs.map(j=>j.id),
   fetch:()=>request,AbortSignal,mutationError:text=>warning=text});
 vm.runInContext(code,context);
 const operation=context.removeChatEverywhere(job,{close:()=>closed=true});
 assert.equal(closed,true);assert.deepEqual(rendered,['keep']);assert.deepEqual(cached,['keep']);
 assert.equal(context.confirmedDeletedChatIds.size,0,'A pending request must not be permanently treated as deleted');
 assert.deepEqual(context.visibleJobs([job,keep]).map(j=>j.id),['keep'],'A stale poll must not resurrect the chat in either view');
 finish({ok:!fail,status:fail?409:200,json:async()=>({error:'Chat is running'})});await operation;
 if(fail){assert.equal(deleted.has(job.id),false);assert.ok(rendered.includes(job.id));assert.match(warning,/restored/);}
 else{assert.equal(deleted.has(job.id),true);assert.equal(context.confirmedDeletedChatIds.has(job.id),true);assert.deepEqual(rendered,['keep']);}
}
(async()=>{await check(false);await check(true);console.log('Deletion checks passed: immediate disappearance, shared-list/cache sync, stale polling protection and failure restoration.');})().catch(error=>{console.error(error);process.exitCode=1;});
