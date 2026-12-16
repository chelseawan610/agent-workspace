const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const handler=source.slice(source.indexOf('  if (send) send.onclick = async () => {'),source.indexOf('  let connectionState ='));
let allowPaint,finishRequest,visible=false,networkStarted=false;
const paint=new Promise(resolve=>allowPaint=resolve);
const response=new Promise(resolve=>finishRequest=resolve);
const input={value:'Test instant message'},messages={dataset:{job:'chat'}};
const submittingChats=new Set(),composerDrafts=new Map(),pendingSubmissions=new Map();
const context=vm.createContext({
  takeDraft(){input.value='';return {};},settleDraft(){},
  send:{disabled:false,dataset:{}},submittingChats,isSubmitting:()=>submittingChats.has(context.selectedJobId),pendingSubmissions,composerDrafts,activeDraftKey:'chat',persistComposerDrafts(){},conversationMutationEpoch:0,selectedJobId:'chat',
  latestJobs:[{id:'chat',title:'Chat',state:'succeeded',turns:[]}],messageKeys:new Map(),
  localStorage:{getItem:()=> 'test-token'},sessionStorage:{setItem(){},removeItem(){}},
  document:{querySelector:selector=>({'#prompt':input,'#workspace':{value:'general'},'#messages':messages,'#claude':{classList:{contains:()=>false}}}[selector])},
  window:{workspaceFeatures:{snapshot:()=>({model:'chosen-model'}),isAvailable:()=>true,attachmentRecords:()=>[],clearImages(){}},renderMessages(){throw Error('History rerender blocked the instant path');}},
  sendError:{},updateSendState(){},resizeComposer(){},renderTaskList(){throw Error('Sidebar rerender blocked the instant path');},
  mergePending:jobs=>[...jobs.filter(j=>j.id!=='chat'),{...pendingSubmissions.get('chat').job,turns:[pendingSubmissions.get('chat').turn]}],
  showOutgoing(job,turn){assert.equal(input.value,'');assert.equal(turn.prompt,'Test instant message');visible=true;},
  afterMessagePaint:()=>paint,fetch(){assert.equal(visible,true);networkStarted=true;return response;},AbortSignal,
  poll:async()=>{},
});
vm.runInContext(handler,context);
(async()=>{
  const completion=context.send.onclick();
  assert.equal(visible,true,'Bubble must exist synchronously when Send is clicked');
  assert.equal(networkStarted,false,'The first paint must not wait for a network round trip');
  allowPaint();await new Promise(setImmediate);
  assert.equal(networkStarted,true);
  assert.equal(pendingSubmissions.get('chat').turn.prompt,'Test instant message','Message must survive a stalled request');
  const localKey=pendingSubmissions.get('chat').turn.id;
  context.renderTaskList=()=>{};context.window.renderMessages=()=>{};
  finishRequest({ok:true,json:async()=>({job_id:'chat',job:{id:'chat',turns:[{id:'confirmed',prompt:'Test instant message'}]}})});
  await completion;
  assert.equal(context.messageKeys.get('confirmed'),localKey);
  assert.equal(submittingChats.size,0);
  console.log('Instant-send test passed: synchronous bubble, paint before network, stalled response and stable confirmation identity.');
})().catch(error=>{console.error(error);process.exitCode=1;});
