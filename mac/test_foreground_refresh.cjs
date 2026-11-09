// Isolated mobile browser regression: no real agent calls or user chat changes.
const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
 const server=spawn('uv',['run','python','-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','pipe']});
 let browser,stderr='',releaseOld;server.stderr.on('data',d=>stderr+=d);
 try{
  const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(stderr||'Fixture timeout')),20000);server.once('exit',()=>{clearTimeout(timer);reject(Error(stderr));});server.stdout.once('data',d=>{clearTimeout(timer);resolve(Number(String(d).trim()));});});
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  const context=await browser.newContext({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
  await context.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const start=Date.now()-60000;
  let mode='running',requests=0,blocked=false;
  await page.route('**/api/jobs',async route=>{
   requests++;
   const captured=mode;
   if(captured==='blocked'){
    blocked=true;await new Promise(resolve=>releaseOld=resolve);
   }
   if(captured==='slow')await new Promise(resolve=>setTimeout(resolve,1500));
   const complete=['complete','slow'].includes(captured);
   const state=complete?'succeeded':'running';
   const output=complete?JSON.stringify({type:'item.completed',item:{id:'answer',type:'agent_message',text:'Foreground refresh verified.'}}):'';
   try{await route.fulfill({json:{server_time:new Date().toISOString(),jobs:[{id:'foreground',title:'Foreground test',workspace:'general',provider:'codex',state,turns:[{id:'turn',provider:'codex',prompt:'Check foreground refresh',state,started_at:new Date(start).toISOString(),finished_at:complete?new Date(start+30000).toISOString():'',output}]}]}});}catch(_){/* The old request was deliberately cancelled. */}
  });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.getByRole('button',{name:'Open sidebar',exact:true}).click();
  await page.locator('[data-id="foreground"]').click();
  await page.locator('.activity[data-state="running"]').waitFor();
  // Simulate Safari suspending a request that would otherwise hold the poll lock.
  mode='blocked';while(!blocked)await page.waitForTimeout(50);
  const visibility=hidden=>page.evaluate(value=>{Object.defineProperty(document,'hidden',{configurable:true,value});document.dispatchEvent(new Event('visibilitychange'));},hidden);
  await visibility(true);const before=requests;
  await page.waitForTimeout(1300);assert.equal(requests,before,'Hidden pages must not keep polling');
  mode='slow';const resumed=Date.now();await visibility(false);
  await page.waitForFunction(()=>document.querySelector('.activity-label')?.textContent==='Syncing…');
  const frozen=await page.locator('.activity-clock').textContent();
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('.activity-clock').textContent(),frozen,'Old running clock must pause during synchronization');
  await page.getByText('Foreground refresh verified.',{exact:true}).waitFor({timeout:3000});
  assert.ok(Date.now()-resumed<3000,'Must not wait for the old 15-second timeout');
  assert.equal(await page.locator('.activity-clock').textContent(),'30s','Use the actual finish time');
  // A late pre-background response cannot replace the completed state.
  mode='complete';releaseOld();releaseOld=null;
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('.activity').getAttribute('data-state'),'succeeded');
  assert.equal(await page.locator('.activity-clock').textContent(),'30s');
  for(const event of ['online','focus','pageshow']){
   await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
   const previous=requests;
   await page.evaluate(type=>window.dispatchEvent(new Event(type)),event);
   await page.waitForFunction(()=>document.querySelector('.activity-label')?.textContent==='Completed');
   await page.waitForTimeout(100);
   assert.ok(requests>previous,`${event} must start a fresh request`);
  }
  await page.screenshot({path:'/tmp/workspace-foreground-refresh.png'});
  assert.deepEqual(errors,[]);
  console.log('Passed: background cancellation, immediate foreground refresh, frozen stale clock, actual finish time, late-response rejection, online/focus/pageshow recovery.');
 }finally{releaseOld?.();await browser?.close();server.kill('SIGTERM');}
})().catch(error=>{console.error(error);process.exitCode=1});
