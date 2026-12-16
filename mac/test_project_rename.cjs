const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/static/ui.js','utf8');
const helpers=source.slice(source.indexOf('  let folderRenamePending='),source.indexOf('  const expandedProjects ='));
async function check(fail){
  let finish,closed=false,warning='';
  const c=vm.createContext({pendingProjectSettings:new Map(),projectSettings:{'/old':{name:'Old',pinned:true}},conversationMutationEpoch:0,
    lastWorkspaceData:{settings:{'/old':{name:'Old',pinned:true}},workspaces:[{id:'/old',name:'Old'}]},latestJobs:[],lastJobsSignature:'',
    renderTaskList:()=>{},syncWorkspacePicker:()=>{},cacheDeletionState:()=>{},mutationError:value=>warning=value,
    localStorage:{getItem:()=> 'test'},AbortSignal,fetch:()=>new Promise(resolve=>finish=resolve)});
  vm.runInContext(helpers,c);
  const pending=c.saveProjectSettings('/old',{name:'New'},{close:()=>closed=true});
  assert.ok(closed);assert.equal(c.projectSettings['/old'].name,'New');
  const stale=c.mergeProjectSettings({settings:{'/old':{name:'Old'}},workspaces:[{id:'/old',name:'Old'}]});
  assert.equal(stale.settings['/old'].name,'New','Old polling data must not flash the old name');
  assert.equal(stale.workspaces[0].name,'New');
  finish({ok:!fail,json:async()=>fail?{error:'rejected'}:{settings:{name:'New',pinned:true}}});await pending;
  assert.equal(c.projectSettings['/old'].name,fail?'Old':'New');
  assert.equal(c.lastWorkspaceData.workspaces[0].name,fail?'Old':'New');assert.equal(Boolean(warning),fail);
  assert.equal(c.pendingProjectSettings.size,0);
}
async function folder(){
  const select={value:'/old/child',options:[{value:'/old',textContent:'Old'},{value:'/old/child',textContent:'Child'}]};
  const c=vm.createContext({remapProjectDrafts(){},pendingProjectSettings:new Map(),projectSettings:{'/old':{name:'Alias'}},conversationMutationEpoch:0,
    rememberedProjects:new Set(['/old','/old/child']),hiddenProjects:new Set(),expandedProjects:new Set(['/old']),
    latestJobs:[{id:'chat',workspace:'/old/child'}],lastJobsSignature:'',
    lastWorkspaceData:{workspaces:[{id:'/old',name:'Alias'}]},
    localStorage:{getItem:()=> 'test',setItem:()=>{}},document:{querySelector:()=>select},
    renderTaskList:()=>{},syncWorkspacePicker:()=>{},cacheDeletionState:()=>{},
    fetch:async()=>({ok:true,json:async()=>({path:'/new'})})});
  vm.runInContext(helpers,c);await c.renameProjectFolder('/old','new',{close:()=>{}});
  assert.equal(select.value,'/new/child');assert.equal(c.latestJobs[0].workspace,'/new/child');
  assert.ok(c.rememberedProjects.has('/new'));assert.ok(!c.rememberedProjects.has('/old'));
  assert.equal(c.lastWorkspaceData.workspaces[0].id,'/new');assert.equal(c.projectSettings['/new'].name,'new');
}
(async()=>{await check(false);await check(true);await folder();console.log('Project rename: immediate display, stale poll protection, rollback, folder path migration passed.');})().catch(error=>{console.error(error);process.exitCode=1;});
