// Exercise the rendered workspace with deterministic jobs and no external agent requests.
const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
(async()=>{
  const server=spawn(process.env.PYTHON||'python3.12',['-u',path.join(__dirname,'mobile_fixture_server.py')],{stdio:['ignore','pipe','inherit']});
  let browser,release;
  try{
    const port=await new Promise((resolve,reject)=>{
      server.once('exit',()=>reject(Error('Fixture exited')));
      server.stdout.once('data',data=>resolve(Number(String(data).trim())));
    });
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
    const errors=[],sent=[];
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await page.addInitScript(()=>localStorage.setItem('control_token','local-browser-test'));
    const jobs=['claude','codex'].map((provider,i)=>({id:provider+'-chat',workspace:'general',provider,
      model:i?'':'haiku',state:'running',pinned_at:i?'':new Date().toISOString(),title:i?'任务中断与重试':'组会论文与研究笔记 · 实验结果与下一阶段安排'.repeat(4),
      created_at:new Date().toISOString(),turns:[{id:provider+'-turn',provider,model:i?'':'haiku',prompt:'继续',state:'running',output:''}]}));
    let configured=false;
    await page.route('**/api/jobs',route=>route.fulfill({json:{jobs}}));
    await page.route('**/api/models',route=>route.fulfill({json:{codex:{available:true,models:[]},
      claude:{available:configured,installed:true,configured,models:['sonnet','haiku','opus'].map(id=>({id,name:'Claude '+id}))}}}));
    await page.route('**/api/codex',async route=>{
      sent.push(route.request().postDataJSON());
      if(sent.length===1){
        await new Promise(resolve=>release=resolve);
        return route.fulfill({status:409,json:{error:'Rejected'}});
      }
      const job={...jobs[0],id:'server-chat',title:'Retry',model:sent.at(-1).model};
      jobs.push(job);return route.fulfill({json:{job_id:job.id,job}});
    });
    const click=s=>page.locator(s).first().click(),input=page.locator('#prompt');
    const snap=async name=>{if(process.env.MAC_CHAT_SHOTS)await page.screenshot({path:path.join(process.env.MAC_CHAT_SHOTS,name+'.png')});};
    await page.goto('http://127.0.0.1:'+port);
    await click('#sidebarToggle');await page.locator('[data-id=claude-chat] .task-dot.running').waitFor();
    jobs[0].state=jobs[0].turns[0].state='succeeded';
    await page.locator('[data-id=claude-chat] [data-unread=true]').waitFor();
    for(const width of [320,390,1024]){
      await page.setViewportSize({width,height:844});
      await page.locator('[data-id=claude-chat] .task-dot.succeeded').waitFor();
      const metrics=await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const x=s=>rect(s).left+rect(s).width/2,y=s=>rect(s).top+rect(s).height/2;
        const icons=['#newConversation svg','.task-search-wrap svg','#browseMac svg','#openProject svg'].map(x);
        return {dots:document.querySelectorAll('[data-id=claude-chat] i').length,
          unread:getComputedStyle(document.querySelector('[data-unread=true]')).fontWeight,
          offsets:[Math.max(...icons)-Math.min(...icons),y('.task-dot')-y('.chat-row-title'),y('.chat-pin')-y('.chat-row-title'),
            y('.provider-tag svg')-y('.state-tag'),x('.project-menu-button')-x('.task-menu-button')],
          overflow:[...document.querySelectorAll('.task-row,.task,.task-detail,.project-group,.composer,.chat-head')].some(n=>n.scrollWidth>n.clientWidth+1)};
      });
      await snap('projects-'+width);
      assert.equal(metrics.dots,1);assert.equal(metrics.unread,'700');assert.equal(metrics.overflow,false);
      assert.ok(metrics.offsets.every(n=>Math.abs(n)<=1),JSON.stringify(metrics));
    }
    await page.setViewportSize({width:390,height:844});
    if(!await page.locator('#sidebar').isVisible())await click('#sidebarToggle');
    await click('[data-view=recent]');await snap('recent');
    await click('[data-id=claude-chat]');await page.locator('#claude.active').waitFor();
    assert.equal(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('chat_reads_')).some(([,v])=>JSON.parse(v)['claude-chat'].unread)),false);
    await page.reload();await page.locator('#claude.active').waitFor();
    await click('#codex');await input.fill('Claude 草稿');await click('#claude');
    await page.locator('.claude-setup').waitFor();await snap('setup');
    assert.equal(await page.locator('#codex.active').count(),1);
    configured=true;await click('.claude-setup .sheet-primary');await page.locator('#claude.active').waitFor();
    await click('#modelPicker');await page.locator('.model-row').first().waitFor();
    assert.equal(await page.locator('#reasoningEffort').isVisible(),false);
    await page.locator('.model-row').last().click();await click('.models-sheet .sheet-primary');
    await page.reload();await page.waitForFunction(()=>document.querySelector('#workspace').dataset.loaded);
    assert.equal(await input.inputValue(),'Claude 草稿');
    assert.equal(await page.evaluate(()=>workspaceFeatures.snapshot().model),'opus');
    await click('#sidebarToggle');await click('#newConversation');
    await input.fill('切换前的输入');
    await page.locator('input[type=file]').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('demo')});
    await page.waitForFunction(()=>workspaceFeatures.snapshot().attachments.length===1);
    await click('#send');await page.locator('#sendError').waitFor();
    assert.equal(sent.length,0);assert.equal(await input.inputValue(),'切换前的输入');
    await page.evaluate(()=>workspaceFeatures.clearImages());
    await input.fill('第一次');await input.press('Control+Enter');
    await page.waitForFunction(()=>!document.querySelector('#prompt').value);
    await input.fill('下一条');while(!release)await page.waitForTimeout(20);release();
    await page.locator('#sendError').waitFor();assert.equal(await input.inputValue(),'第一次');
    assert.equal(await page.locator('[data-id^="pending-"]').count(),0);
    await page.reload();await page.locator('.edit-bar').waitFor();await click('#send');
    await page.waitForFunction(()=>document.querySelector('#messages').dataset.job==='server-chat');
    assert.equal(await input.inputValue(),'下一条');assert.equal(sent.length,2);
    assert.ok(sent.every(body=>body.provider==='claude'&&body.prompt==='第一次'&&body.conversation_id===null));
    assert.equal(await page.locator('[data-id^="pending-"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Sidebar geometry, unread transitions, Claude setup, model recovery and slow first-message retry passed.');
  }finally{release?.();await browser?.close();server.kill();}
})().catch(error=>{console.error(error);process.exitCode=1;});
