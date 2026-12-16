// Browser + real HTTP/upload/persistence tests; fake agent, isolated temporary DB.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
 const server=spawn('uv',['run','python','-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','pipe']});
 let browser;let stderr='';server.stderr.on('data',d=>stderr+=d);
 try{
  const port=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Fixture startup timed out: '+stderr)),20000);server.once('exit',code=>{clearTimeout(timeout);reject(Error('Fixture exited '+code+': '+stderr));});server.stdout.once('data',d=>{clearTimeout(timeout);resolve(Number(String(d).trim()));});});
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  const context=await browser.newContext({viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await context.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.getByRole('button',{name:'Open sidebar',exact:true}).click();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#sidebarBackdrop')).opacity==='1',null,{timeout:2000});
  let sidebarState=await page.evaluate(()=>{const panel=getComputedStyle(document.querySelector('#sidebar')),backdrop=getComputedStyle(document.querySelector('#sidebarBackdrop'));return {panel:panel.transform,panelVisibility:panel.visibility,opacity:Number(backdrop.opacity),backdropVisibility:backdrop.visibility};});
  assert.equal(sidebarState.panelVisibility,'visible');assert.equal(sidebarState.backdropVisibility,'visible');assert.equal(sidebarState.opacity,1);
  sidebarState=await page.evaluate(()=>{document.querySelector('#sidebarBackdrop').click();const panel=getComputedStyle(document.querySelector('#sidebar')),backdrop=getComputedStyle(document.querySelector('#sidebarBackdrop'));return {panel:panel.transform,panelVisibility:panel.visibility,opacity:Number(backdrop.opacity),backdropVisibility:backdrop.visibility};});
  assert.equal(sidebarState.panelVisibility,'visible','Closing sidebar stays visible for its slide-out transition');
  assert.equal(sidebarState.backdropVisibility,'visible','Backdrop fades with the panel instead of flashing away');
  await page.waitForTimeout(80);
  sidebarState=await page.evaluate(()=>{const panel=getComputedStyle(document.querySelector('#sidebar')),backdrop=getComputedStyle(document.querySelector('#sidebarBackdrop'));return {panel:panel.transform,opacity:Number(backdrop.opacity)};});
  assert.ok(sidebarState.opacity>0&&sidebarState.opacity<1,JSON.stringify(sidebarState));
  await page.waitForTimeout(220);await page.getByRole('button',{name:'Open sidebar',exact:true}).click();await page.waitForTimeout(300);
  await page.locator('[data-id="fixture"]').click();
  await page.locator('.final-answer').waitFor();
  await page.waitForTimeout(250);
  await page.setViewportSize({width:430,height:520});
  const conversationRail=page.getByRole('scrollbar',{name:'Scroll conversation'});await conversationRail.waitFor();
  const scrollBefore=await page.locator('#messages').evaluate(e=>({top:e.scrollTop,max:e.scrollHeight-e.clientHeight}));
  assert.ok(scrollBefore.max>0,JSON.stringify(scrollBefore));
  const railBox=await conversationRail.boundingBox();
  await page.mouse.click(railBox.x+railBox.width/2,railBox.y+20);
  const scrollAfter=await page.locator('#messages').evaluate(e=>e.scrollTop);
  assert.ok(scrollAfter<scrollBefore.top,JSON.stringify({scrollBefore,scrollAfter}));
  await page.locator('#messages').evaluate(e=>e.scrollTop=e.scrollHeight);
  await page.setViewportSize({width:430,height:932});
  let layout=await page.evaluate(()=>({top:document.querySelector('#messages').getBoundingClientRect().top,
   composer:document.querySelector('.composer').getBoundingClientRect().bottom,
   bg:getComputedStyle(document.body).backgroundColor,bar:getComputedStyle(document.querySelector('.top')).backgroundColor,
   shadow:getComputedStyle(document.querySelector('.composer')).boxShadow,overflow:document.documentElement.scrollWidth>innerWidth}));
  assert.ok(layout.top<150,JSON.stringify(layout));assert.equal(layout.shadow,'none');assert.equal(layout.bar,'rgba(0, 0, 0, 0)');assert.equal(layout.overflow,false);
  const paragraph=page.locator('.final-answer p').first();await paragraph.dblclick();
  assert.equal(await page.evaluate(()=>getSelection().toString()),await paragraph.textContent());
  await page.getByRole('link',{name:/Preview example.py in app/}).click();
  try{await page.locator('.project-code-line.target-line').waitFor({timeout:5000});}
  catch(error){const state=await page.evaluate(()=>({options:[...document.querySelector('#workspace').options].map(o=>o.value),workspace:document.querySelector('#workspace').value,link:{...document.querySelector('a[data-local-file]').dataset},dialog:document.querySelector('.project-files-sheet')?.innerText,notice:document.querySelector('#mutationError')?.textContent}));throw Error(error.message+'\nFile preview state: '+JSON.stringify(state));}
  assert.equal((await page.locator('.project-code-line.target-line').textContent()).trim(),'selected_line = 42');
  assert.match(await page.locator('.project-file-title span').textContent(),/Line 2/);
  await page.locator('.project-files-sheet .sheet-close').click();
  await page.screenshot({path:'/tmp/workspace-refined-chat.png'});
  // A long title wraps, caret survives polling, and editing in the middle saves.
  await page.getByRole('button',{name:'Open sidebar',exact:true}).click();
  await page.locator('[data-actions="fixture"]').click();await page.getByRole('button',{name:'Rename chat',exact:true}).click();
  const name=page.getByRole('textbox',{name:'Chat name',exact:true});
  assert.equal(await name.evaluate(e=>e.tagName),'TEXTAREA');
  await name.evaluate(e=>{e.focus();e.setSelectionRange(8,8);});await page.waitForTimeout(3200);
  assert.equal(await name.evaluate(e=>e.selectionStart),8);
  await page.setViewportSize({width:430,height:520});
  await name.fill('这是一个重新命名的长聊天标题，用于检查手机编辑是否完整，以及保存以后是否保持不变。');
  await page.screenshot({path:'/tmp/workspace-refined-rename.png'});
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.locator('[data-id="fixture"]').click();
  // One click opens the native picker for both documents and images.
  const chooserPromise=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Add attachments',exact:true}).click();const chooser=await chooserPromise;
  assert.equal(await page.locator('.attachment-picker').count(),0);
  assert.equal(await chooser.element().getAttribute('accept'),null);
  await chooser.setFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('browser-file-proof-42')});
  await page.waitForFunction(()=>workspaceFeatures.snapshot().attachments.length===1);
  const photoPromise=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Add attachments',exact:true}).click();const photo=await photoPromise;
  assert.equal(await photo.element().getAttribute('accept'),null);
  await photo.setFiles({name:'screenshot.png',mimeType:'image/png',buffer:fs.readFileSync('/tmp/workspace-refined-chat.png')});
  await page.waitForFunction(()=>workspaceFeatures.snapshot().attachments.length===2);
  await page.getByRole('textbox',{name:'Message Codex',exact:true}).fill('Read the file and image.');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  try{await page.getByText(/Attachment read: browser-file-proof-42/).waitFor({timeout:10000});}
  catch(error){const job=await page.evaluate(async()=>await (await fetch('/api/jobs/fixture',{headers:{Authorization:'Bearer '+localStorage.getItem('control_token')}})).json());throw Error(error.message+'\nFixture job: '+JSON.stringify(job));}
  assert.equal(await page.locator('.message-file').count(),1);
  assert.equal(await page.locator('.message-images img').count(),1);
  const downloadPromise=page.waitForEvent('download');await page.locator('.message-file-download').click();const download=await downloadPromise;
  assert.equal(download.suggestedFilename(),'notes.txt');assert.equal(fs.readFileSync(await download.path(),'utf8'),'browser-file-proof-42');
  await page.reload();await page.getByText(/Attachment read: browser-file-proof-42/).waitFor();
  assert.equal(await page.locator('.message-file').count(),1);
  await page.getByRole('textbox',{name:'Message Codex',exact:true}).focus();
  const bounds=await page.evaluate(()=>({messages:document.querySelector('#messages').getBoundingClientRect().bottom,composer:document.querySelector('.composer').getBoundingClientRect().top}));
  assert.ok(bounds.messages<=bounds.composer+1);
  await page.screenshot({path:'/tmp/workspace-refined-keyboard.png'});
  assert.deepEqual(errors,[]);console.log('Mobile layout, long-title caret + save, file/photo pickers, real uploads, agent dispatch, downloads and reload persistence passed.');
 }finally{await browser?.close();server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1});
