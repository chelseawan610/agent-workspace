/* Browser regression for tab eviction, per-project drafts and editing stopped turns.
   No real tasks: HTTP fixture for uploads, simulated job lifecycle. */
const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
  const server=spawn('uv',['run','python','-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','inherit']});
  let browser;
  try{
    const port=await new Promise((resolve,reject)=>{
      server.once('exit',()=>reject(Error('Fixture exited')));
      server.stdout.once('data',d=>resolve(Number(String(d).trim())));
    });
    const url='http://127.0.0.1:'+port;
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    await context.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
    const errors=[],sent=[];
    let page;
    const first={id:'first',provider:'codex',state:'running',started_at:new Date().toISOString(),prompt:'把结论整理成五页幻灯片',output:''};
    const job={id:'phone',title:'组会准备',workspace:'general',provider:'codex',state:'running',created_at:first.started_at,turns:[first]};
    await context.route('**/api/jobs',route=>route.fulfill({json:{jobs:[job]}}));
    await context.route('**/api/stop',route=>{
      assert.deepEqual(route.request().postDataJSON(),{conversation_id:job.id,turn_ids:['first']});
      first.state=job.state='stopped';
      return route.fulfill({json:{job}});
    });
    let rejectNext=true;
    await context.route('**/api/codex',route=>{
      const body=route.request().postDataJSON();
      if(rejectNext){rejectNext=false;return route.fulfill({status:409,json:{error:'retry'}});}
      sent.push(body);
      job.state='succeeded';
      job.turns.push({...first,id:'revision',state:'succeeded',prompt:body.prompt});
      return route.fulfill({json:{job_id:job.id,job}});
    });
    const click=selector=>page.locator(selector).first().click();
    const input=()=>page.locator('#prompt');
    const check=async text=>assert.equal(await input().inputValue(),text);
    async function reopen(){
      await page?.close();
      page=await context.newPage();
      page.setDefaultTimeout(6000);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      await page.goto(url);
      await page.waitForFunction(()=>document.querySelector('#workspace').dataset.loaded);
    }
    const snap=async name=>{
      if(process.env.MAC_CHAT_SHOTS)await page.screenshot({path:path.join(process.env.MAC_CHAT_SHOTS,name+'.png')});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth&&
        document.querySelector('.composer').scrollWidth<=document.querySelector('.composer').clientWidth+1),true);
    };
    await reopen();
    const general='没打完的文字，\n换行也要保留  ';
    await input().fill(general);
    await reopen();await check(general);
    await click('#sidebarToggle');await click('[data-view=projects]');
    await click('[data-project-menu]:not([data-project-menu=general])');await click('[data-new]');
    const workspace=await page.locator('#workspace').inputValue();
    assert.notEqual(workspace,'general');
    await check('');await input().fill('项目专属草稿');
    await page.locator('input[type=file]').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('demo')});
    await page.waitForFunction(()=>workspaceFeatures.snapshot().attachments.length===1);
    first.attachments=await page.evaluate(()=>workspaceFeatures.attachmentRecords());
    await reopen();await check('项目专属草稿');
    assert.equal(await page.locator('#workspace').inputValue(),workspace);
    assert.equal(await page.locator('.image-card').count(),1);
    await click('#sidebarToggle');await click('[data-view=recent]');await click('[data-id=phone]');
    await check('');assert.equal(await page.locator('.image-card').count(),0);
    await input().fill('这是我刚写的下一条');
    await reopen();await check('这是我刚写的下一条');
    await click('#stopRun');
    await page.locator('.stopped-notice [data-edit-message=first]').waitFor();
    assert.equal(await page.locator('[data-edit-message=first]').count(),1);
    assert.equal(await page.locator('.activity-info').count(),0);
    await snap('stopped');
    await click('[data-edit-message=first]');
    await check(first.prompt);assert.equal(await page.locator('.image-card').count(),1);
    assert.equal(await input().evaluate(el=>el===document.activeElement),true);
    const revised='把结论整理成三页幻灯片';
    await input().fill(revised);
    await page.reload();await page.locator('.edit-bar button').waitFor();
    await check(revised);
    await page.setViewportSize({width:320,height:500});
    await page.waitForTimeout(120);await snap('editing-small');
    await click('.edit-bar button');await check('这是我刚写的下一条');
    assert.equal(await page.locator('.image-card').count(),0);
    assert.equal(sent.length,0);
    await page.setViewportSize({width:390,height:844});
    await click('[data-edit-message=first]');await input().fill(revised);
    await snap('editing');
    await click('#send');await page.locator('#sendError').waitFor();await check(revised);
    await click('#send');await page.locator('[data-edit-message=revision]').waitFor();await page.waitForFunction(()=>document.querySelector('#prompt').value==='这是我刚写的下一条');
    assert.equal(sent.length,1);assert.equal(sent[0].prompt,revised);
    assert.equal(sent[0].conversation_id,job.id);assert.deepEqual(sent[0].attachments,[first.attachments[0].id]);
    await reopen();await check('这是我刚写的下一条');
    await input().fill('');await reopen();await check('');
    job.turns.push({id:'cancelled',state:'stopped',prompt:'还没开始就取消了',provider:'codex'});
    job.state='stopped';
    await reopen();
    await click('.stopped-notice [data-edit-message=cancelled]');
    await check('还没开始就取消了');
    await click('.edit-bar button');await check('');
    await click('#sidebarToggle');await click('#newConversation');await check(general);

    // Simulate a suspended page after Send, before a new conversation gets its ID.
    let release;
    const stalled=new Promise(resolve=>{release=resolve;});
    await context.route('**/api/codex',async route=>{await stalled;await route.abort().catch(()=>{});});
    const request=page.waitForRequest('**/api/codex');
    await click('#send');await request;await check('');
    await input().fill('等待确认时写的下一条');
    await page.close();page=null;release();
    await reopen();await check('等待确认时写的下一条');
    assert.deepEqual(errors,[]);
    console.log('Cold reopen, project + file drafts, stop/edit, reload, cancel, failed retry, resend, cancelled queue and mid-send recovery passed.');
  }finally{await browser?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
