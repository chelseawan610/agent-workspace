const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
 const server=spawn('uv',['run','python','-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','pipe']});
 let browser,stderr='',finishSteer;server.stderr.on('data',data=>stderr+=data);
 try{
  const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(stderr||'Fixture timeout')),20000);server.once('exit',()=>{clearTimeout(timer);reject(Error(stderr));});server.stdout.once('data',data=>{clearTimeout(timer);resolve(Number(String(data).trim()));});});
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
  const jobs=['one','two'].map(id=>({id,title:`Chat ${id}`,workspace:'general',provider:'codex',state:'running',created_at:new Date().toISOString(),turns:[{id:`turn-${id}`,provider:'codex',prompt:`Question ${id}`,state:'running',can_steer:true,created_at:new Date().toISOString(),output:''}]}));
  await page.route('**/api/jobs',route=>route.fulfill({json:{jobs,server_time:new Date().toISOString()}}));
  await page.route('**/api/steer',async route=>{await new Promise(resolve=>finishSteer=resolve);await route.fulfill({status:409,json:{error:'Turn ended'}});});
  await page.goto(`http://127.0.0.1:${port}/`);
  const open=async id=>{await page.getByRole('button',{name:'Open sidebar'}).click();await page.locator(`[data-id="${id}"]`).click();};
  await open('one');await page.locator('#prompt').fill('Keep draft in chat one');
  assert.equal(await page.locator('#steer').isEnabled(),true);
  await open('two');assert.equal(await page.locator('#prompt').inputValue(),'');
  await page.locator('#prompt').fill('Keep draft in chat two');
  await open('one');assert.equal(await page.locator('#prompt').inputValue(),'Keep draft in chat one');
  assert.equal(await page.locator('#steer').isEnabled(),true);
  await page.locator('#steer').click();await page.waitForFunction(()=>document.querySelector('#prompt').value==='');
  await open('two');assert.equal(await page.locator('#prompt').inputValue(),'Keep draft in chat two');
  finishSteer();await page.waitForTimeout(200);
  assert.equal(await page.locator('#prompt').inputValue(),'Keep draft in chat two');
  await open('one');assert.equal(await page.locator('#prompt').inputValue(),'Keep draft in chat one');
  assert.deepEqual(errors,[]);console.log('Mobile chats keep separate drafts and a late steer failure cannot overwrite another chat.');
 }finally{finishSteer?.();await browser?.close();server.kill('SIGTERM');}
})().catch(error=>{console.error(error);process.exitCode=1});
