const assert=require('node:assert/strict'),path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');

(async()=>{
  const server=spawn(process.env.PYTHON||'python3.12',['-u',path.join(__dirname,'test_mac_history.py')],{stdio:['ignore','pipe','inherit']});
  let browser;
  try{
    const port=await new Promise((resolve,reject)=>{
      server.once('exit',()=>reject(Error('Fixture exited')));
      server.stdout.once('data',data=>resolve(Number(String(data).trim())));
    });
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    await page.addInitScript(()=>localStorage.setItem('control_token','fixture'));
    page.setDefaultTimeout(5000);
    const click=s=>page.locator(s).first().click(),open=()=>click('#sidebarToggle');
    const snap=async name=>{
      if(process.env.MAC_CHAT_SHOTS)await page.screenshot({path:path.join(process.env.MAC_CHAT_SHOTS,name+'.png')});
      assert.equal(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.mac-sheet, .mac-list, .mac-preview, .mac-sheet footer')].every(x=>x.scrollWidth<=x.clientWidth+1)),true);
    };
    await page.goto('http://127.0.0.1:'+port);
    await open();await click('#browseMac');await page.locator('.mac-row').first().waitFor();
    await snap('library');
    await page.locator('.mac-filters input').fill('选校');
    assert.equal(await page.locator('.mac-row').count(),1);
    await click('[data-preview]');await page.getByText('这是电脑上的回复。').waitFor();
    await snap('preview');
    assert.equal(await page.locator('.task-row').count(),0);
    await click('[data-continue]');await page.locator('#messages').getByText('这是电脑上的回复。').waitFor();
    await page.locator('#prompt').fill('continue');await click('#send');
    await page.getByText('Resumed desktop-0').waitFor();
    await open();await page.waitForTimeout(350);await snap('sidebar');
    await click('.task-menu-button');await click('[data-hide]');
    await page.locator('.mac-toast').waitFor();
    await page.locator('.task-row').waitFor({state:'detached'});
    await click('#browseMac');await click('[data-filter=hidden]');
    await page.getByText('Restore',{exact:true}).click();
    await page.getByText('Resumed desktop-0').waitFor();
    await open();await click('#browseMac');await click('[data-filter=available]');
    await click('[data-multi]');await page.locator('.mac-row input').first().check();
    await page.locator('.mac-row input').nth(1).check();await click('[data-batch]');
    await page.getByText('2 chats',{exact:true}).waitFor();
    await click('[data-close]');await page.locator('.task-row').nth(2).waitFor();
    await click('.task-row:has-text("模型评估") .task');
    await page.locator('#chatMeta.mac_busy').waitFor();await page.locator('#prompt').fill('wait');
    await page.locator('#send:enabled').waitFor();
    assert.equal(await page.locator('#send').textContent(),'Queue');
    assert.equal(await page.locator('.mac-notice').count(),0);
    assert.ok(await page.locator('#stopRun').isHidden());await page.waitForTimeout(350);await snap('busy');
    await open();await click('[data-view=projects]');await click('[data-project-menu]:not([data-project-menu=general])');
    await click('[data-sync]');await snap('sync');
    await click('[value=private]');await click('.mac-primary');
    await page.getByText('Mac only',{exact:true}).waitFor();
    await click('#browseMac');await page.getByText('No matching chats').waitFor();await click('[data-close]');
    await click('[data-project-menu]:not([data-project-menu=general])');await click('[data-sync]');
    await click('[value=manual]');await click('.mac-primary');
    await click('[data-view=recent]');await page.locator('.task-row').nth(2).waitFor();
    await click('#browseMac');await page.locator('.mac-row').first().waitFor();
    for(const [width,height] of [[320,510],[430,932],[1024,768]]){
      await page.setViewportSize({width,height});await page.waitForTimeout(200);await snap('width'+width);
    }
    assert.deepEqual(errors,[]);
    console.log('Mac browser, preview, continuation, hide, restore, batch, busy, private project, layouts passed.');
  }finally{if(browser)await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
