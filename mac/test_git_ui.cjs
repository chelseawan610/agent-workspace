// Browser integration tests with mocked GitHub responses. Never writes GitHub.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 const page=await browser.newPage({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let state,account,repo,created=0,edited=0,cloned=0;
 const reset=()=>{state={is_git:true,root:'/test/project',branch:'main',has_commit:true,name:'Test',email:'test@example.com',changed_files:0,remotes:[],suggested_name:'project'};account={connected:true,login:'tester'};repo={id:1,full_name:'tester/project',description:'Description',private:true,default_branch:'main',permissions:{admin:true}};};reset();
 await page.route('http://workspace.test/**',async route=>{
  const req=route.request();if(req.method()!=='POST')return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1">'});
  const body=req.postDataJSON();let data={};
  if(req.url().endsWith('/api/git/setup')){
   if(body.action==='init')state.is_git=true;
   if(body.action==='identity'){state.name=body.name;state.email=body.email;}
   if(body.action==='connect')state.remotes=[{name:'origin',url:body.url}];
   data=state;
  }else{
   if(body.action==='account')data=account;
   if(body.action==='repository')data=repo;
   if(body.action==='create'){created++;assert.equal(body.confirm,'tester/project');assert.equal(body.private,false);state.remotes=[{name:'origin',url:'https://github.com/tester/project.git'}];data={created:'tester/project'};}
   if(body.action==='edit'){edited++;assert.equal(body.confirm_visibility,'public');data={updated:'tester/project'};}
   if(body.action==='repos')data={repos:[{name:'tester/existing',url:'https://github.com/tester/existing.git',private:true}],has_more:false};
   if(body.action==='login')data={state:'starting'};
   if(body.action==='login-status')data={state:'waiting',code:'ABCD-EFGH'};
   if(body.action==='clone'){cloned++;assert.equal(body.parent,'/test');assert.equal(body.name,'copy');data={workspace:{id:'/test/copy'}};}
  }
  return route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
 });
 await page.goto('http://workspace.test/');
 for(const name of ['ui.css','workspace.css'])await page.addStyleTag({content:fs.readFileSync(path.join(__dirname,'static',name),'utf8')});
 await page.addScriptTag({path:path.join(__dirname,'static/git-ui.js')});
 await page.evaluate(()=>{window.workspaceFeatures={openFolders:({onChoose})=>onChoose({id:'/test'})};window.openGit=()=>window.gitManager.open({workspace:'/test/project',name:'Project',onPrepare:()=>window.prepared=true,onPush:()=>window.pushed=true});});
 const open=()=>page.evaluate(()=>window.openGit());
 const close=async()=>{await page.getByRole('button',{name:'Close Git & GitHub',exact:true}).click();await page.locator('.github-dialog').waitFor({state:'detached'});};
 // Local-only state is usable even with no GitHub account.
 state.is_git=false;await open();await page.getByRole('button',{name:'Initialize Git',exact:true}).click();await page.getByRole('button',{name:'Create repository',exact:true}).waitFor();await close();
 state.name='';state.email='';await open();await page.getByLabel('Name',{exact:true}).fill('Name');await page.getByLabel('Email',{exact:true}).fill('test@example.com');await page.getByRole('button',{name:'Save author'}).click();await page.getByRole('button',{name:'Create repository',exact:true}).waitFor();await close();
 // Creation has a review screen, and public/private matches the submitted value.
 await open();await page.getByRole('button',{name:'Create repository',exact:true}).click();await page.getByLabel('Visibility').selectOption('public');await page.getByRole('button',{name:'Review creation'}).click();assert.equal(created,0);await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'Review push'}).waitFor();assert.equal(created,1);
 await page.getByRole('button',{name:'GitHub settings'}).click();await page.getByLabel('Visibility').selectOption('public');await page.getByRole('button',{name:'Review changes'}).click();assert.equal(edited,0);await page.getByRole('button',{name:'Confirm',exact:true}).click();await page.getByRole('button',{name:'Review push'}).waitFor();assert.equal(edited,1);await close();
 // Existing repo selection; no cloud creation required.
 reset();await open();await page.getByRole('button',{name:'Link existing repository'}).click();await page.getByRole('button',{name:'Browse Mac account repositories'}).click();await page.getByRole('button',{name:'tester/existing Private'}).click();await page.getByRole('button',{name:'Review push'}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Open repository'}).getAttribute('href'),'https://github.com/tester/existing');
 assert.equal(await page.getByRole('link',{name:'Repository settings'}).getAttribute('href'),'https://github.com/tester/existing/settings');await close();
 // Website access and URL linking stay available without a Mac OAuth account.
 reset();account={connected:false,state:'not_signed_in'};await open();
 assert.equal(await page.getByRole('link',{name:'Open GitHub',exact:true}).getAttribute('href'),'https://github.com/');
 assert.equal(await page.getByRole('link',{name:'Create on website'}).getAttribute('href'),'https://github.com/new');
 await page.getByRole('button',{name:'Link existing repository'}).click();await page.getByLabel('Repository URL').fill('https://github.com/tester/public.git');
 await page.getByRole('button',{name:'Link repository',exact:true}).click();await page.getByRole('button',{name:'Review push'}).waitFor();await close();
 // Public URL cloning works before Mac GitHub authorization.
 account={connected:false};await page.evaluate(()=>gitManager.openClone({onCloned:w=>window.clonedWorkspace=w}));
 await page.getByLabel('Repository URL').fill('https://github.com/tester/public');await page.getByRole('button',{name:'Continue'}).click();
 await page.getByLabel('New folder name').fill('copy');await page.getByRole('button',{name:'Choose Mac destination'}).click();await page.getByRole('button',{name:'Clone & open project'}).click();await page.waitForFunction(()=>window.clonedWorkspace?.id==='/test/copy');assert.equal(cloned,1);
 // Account browsing is still available after connecting the Mac GitHub CLI.
 account={connected:false};await page.evaluate(()=>gitManager.openClone({onCloned:()=>{}}));await page.getByRole('button',{name:'Browse my GitHub repositories'}).click();await page.getByRole('button',{name:'Connect GitHub',exact:true}).click();await page.getByText('ABCD-EFGH').waitFor();await page.getByRole('button',{name:'Close Open from GitHub'}).click();await page.locator('.github-dialog').waitFor({state:'detached'});
 account={connected:true,login:'tester'};await page.evaluate(()=>gitManager.openClone({onCloned:w=>window.clonedWorkspace=w}));await page.getByRole('button',{name:'Browse my GitHub repositories'}).click();await page.getByRole('button',{name:'tester/existing Private'}).click();await page.getByRole('button',{name:'Close Open from GitHub'}).click();await page.locator('.github-dialog').waitFor({state:'detached'});
 // Small mobile width: fields/buttons do not overflow the dialog.
 reset();await open();await page.getByRole('button',{name:'Create repository',exact:true}).click();await page.setViewportSize({width:320,height:568});
 assert.ok(await page.evaluate(()=>{const d=document.querySelector('.github-dialog');return d.scrollWidth<=d.clientWidth+1;}));
 assert.equal(await page.getByText(/gitignore/i).count(),0);
 await page.screenshot({path:'/tmp/agent-workspace-git-ui.png'});assert.deepEqual(errors,[]);
 await browser.close();console.log('Git UI: local setup, author, create review, settings review, existing repo, OAuth code, clone and mobile layout passed.');
})().catch(e=>{console.error(e);process.exit(1)});
