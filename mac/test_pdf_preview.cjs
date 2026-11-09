const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
 const server=spawn('uv',['run','python','-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','pipe']});
 let browser,stderr='';server.stderr.on('data',data=>stderr+=data);
 try{
  const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(stderr||'Fixture timeout')),20000);server.once('exit',()=>{clearTimeout(timer);reject(Error(stderr));});server.stdout.once('data',data=>{clearTimeout(timer);resolve(Number(String(data).trim()));});});
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
  await page.goto(`http://127.0.0.1:${port}/`);
  const project=await page.evaluate(async()=>{const response=await fetch('/api/workspaces',{headers:{Authorization:'Bearer local-browser-test'}});return (await response.json()).workspaces[0].id;});
  await page.evaluate(root=>workspaceFeatures.openFiles(root,'sample.pdf',true),project);
  const canvas=page.locator('canvas.pdf-page');await canvas.waitFor({timeout:15000});
  await page.waitForFunction(()=>{const canvas=document.querySelector('canvas.pdf-page');if(!canvas)return false;const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;for(let i=0;i<data.length;i+=4)if(data[i]<180&&data[i+1]<180&&data[i+2]<180)return true;return false;});
  assert.equal(await page.locator('[data-page]').textContent(),'1 / 2');
  await page.getByRole('button',{name:'Next page'}).click();await page.waitForFunction(()=>document.querySelector('[data-page]')?.textContent==='2 / 2');
  assert.equal(await page.locator('[data-prev]').isEnabled(),true);
  assert.ok((await page.getByRole('link',{name:'Open PDF'}).getAttribute('href')).startsWith('blob:'));
  assert.equal(await page.getByRole('button',{name:'Save to Files'}).isEnabled(),true);
  await page.screenshot({path:'/tmp/agent-workspace-pdf-preview.png'});
  assert.deepEqual(errors,[]);console.log('Mobile PDF preview renders both pages and exposes open/save actions.');
 }finally{await browser?.close();server.kill('SIGTERM');}
})().catch(error=>{console.error(error);process.exitCode=1});
