/* GitHub credentials and all Git commands stay on the Mac. */
(() => {
  const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  async function post(path, body, timeout=120000) {
    const response=await fetch(path,{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
    const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed.');return data;
  }
  const github=(action,values={})=>post('/api/github',{action,...values},action==='clone'?210000:120000);
  const git=(workspace,action,values={})=>post('/api/git/setup',{workspace,action,...values});
  const closeIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const field=(label,name,value='',extra='')=>`<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${extra}></label>`;
  const visibility=privateRepo=>`<label>Visibility<select name="visibility"><option value="private" ${privateRepo?'selected':''}>Private — only people you invite</option><option value="public" ${privateRepo?'':'selected'}>Public — anyone can view</option></select></label>`;
  function repositoryURL(value){const match=String(value||'').match(/^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/);return match?`https://github.com/${match[1]}/${match[2]}`:null;}
  const webLink=(url,label)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} <span aria-hidden="true">↗</span></a>`;
  function panel(title) {
    const dialog=document.createElement('dialog');dialog.className='project-dialog github-dialog';dialog.setAttribute('aria-label',title);
    dialog.innerHTML=`<header><h2>${esc(title)}</h2><button type="button" aria-label="Close ${esc(title)}">${closeIcon}</button></header><div class="github-body"></div><p class="dialog-error" role="alert" hidden></p><nav class="github-web" aria-label="GitHub website">${webLink('https://github.com/','Open GitHub')}${webLink('https://github.com/new','Create on website')}</nav>`;
    const ui={dialog,body:dialog.querySelector('.github-body'),busy:false};
    ui.error=message=>{const node=dialog.querySelector('.dialog-error');node.textContent=message||'';node.hidden=!message;};
    ui.run=async work=>{
      if(ui.busy)return;ui.busy=true;ui.error('');
      const controls=[...dialog.querySelectorAll('button,input,select')].map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);
      dialog.setAttribute('aria-busy','true');
      try{await work();}catch(reason){if(dialog.isConnected)ui.error(reason.message||'Operation failed.');}
      finally{ui.busy=false;dialog.removeAttribute('aria-busy');controls.forEach(([el,disabled])=>{if(el.isConnected)el.disabled=disabled;});}
    };
    dialog.querySelector('header button').onclick=()=>{if(!ui.busy)dialog.close();};
    dialog.oncancel=event=>{if(ui.busy)event.preventDefault();};dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();return ui;
  }
  function authPanel(ui,account,onConnected) {
    ui.body.innerHTML=`<section class="github-card"><h3>Connect GitHub on your Mac</h3><p>Your Mac is connected to this app. GitHub authorization is separate.</p><p data-account-status>${esc(account.message||'Authorize your Mac with a one-time code on GitHub.')}</p><button type="button" class="primary" data-login>Connect GitHub</button><div class="github-login" hidden><p>Enter this one-time code on GitHub:</p><strong class="github-code" aria-live="polite">Waiting for code…</strong><a href="https://github.com/login/device" target="_blank" rel="noopener noreferrer">Open GitHub authorization ↗</a><p role="status">Waiting for authorization…</p></div><button type="button" data-check>Check connection</button><p>You can also use the website links below. Signing in on your phone alone does not authorize Git operations on the Mac.</p></section>`;
    ui.error('');
    let polling=false;
    const check=async()=>{const next=await github('account');if(!next.connected)throw Error(next.message||'Not connected yet.');await onConnected(next);};
    ui.body.querySelector('[data-check]').onclick=()=>ui.run(check);
    ui.body.querySelector('[data-login]').onclick=async event=>{
      if(polling)return;polling=true;ui.error('');const button=event.currentTarget;button.disabled=true;button.textContent='Requesting authorization code…';
      try {
        let state=await github('login');
        for(let i=0;i<450&&ui.dialog.isConnected;i++){
          if(state.state==='waiting'){
            const login=ui.body.querySelector('.github-login');if(!login)return;
            login.hidden=false;ui.body.querySelector('.github-code').textContent=state.code;
            button.textContent='Waiting for your authorization…';
          }
          if(state.state==='connected'){await check();return;}
          if(state.state==='error')throw Error(state.message);
          await new Promise(resolve=>setTimeout(resolve,2000));
          if(!ui.dialog.isConnected||!button.isConnected)return;
          state=await github('login-status');
        }
        if(ui.dialog.isConnected)throw Error('Authorization expired. Try connecting again.');
      }catch(reason){if(ui.dialog.isConnected)ui.error(reason.message);}
      finally{polling=false;if(button.isConnected){button.disabled=false;button.textContent='Connect GitHub';}}
    };
  }
  function repoPicker(ui,onChoose) {
    ui.body.innerHTML='<section class="github-repos"><p>Choose a repository</p><input type="search" aria-label="Filter repositories" placeholder="Filter loaded repositories"><div class="github-repo-list"></div><button type="button" data-more>Load repositories</button><details><summary>Use a repository URL</summary><form data-url>'+field('Repository URL','url','','required placeholder="https://github.com/owner/repository" autocapitalize="none"')+'<button type="submit">Use repository</button></form></details></section>';
    const list=ui.body.querySelector('.github-repo-list'),filter=ui.body.querySelector('input[type=search]'),more=ui.body.querySelector('[data-more]');let page=1,rows=[];
    const draw=()=>{
      list.replaceChildren();const matching=rows.filter(r=>r.name.toLowerCase().includes(filter.value.toLowerCase()));
      for(const repo of matching){const button=document.createElement('button');button.type='button';button.className='github-repo-row';button.innerHTML=`<span>${esc(repo.name)}</span><small>${repo.private?'Private':'Public'}</small>`;button.onclick=()=>ui.run(()=>onChoose(repo.name));list.append(button);}
      if(!matching.length){const text=document.createElement('p');text.textContent=rows.length?'No matching repositories.':'No repositories loaded.';list.append(text);}
    };
    filter.oninput=draw;
    const load=async()=>{const data=await github('repos',{page});rows.push(...data.repos);page++;draw();more.hidden=!data.has_more;more.textContent='Load more';};
    more.onclick=()=>ui.run(load);
    const form=ui.body.querySelector('[data-url]');form.onsubmit=event=>{event.preventDefault();ui.run(()=>onChoose(form.elements.url.value.trim()));};
    return load();
  }
  function open(options) {
    if(document.querySelector('.github-dialog'))return;
    const ui=panel('Git & GitHub');let state,account;
    const header=()=>`<div class="github-project"><strong>${esc(options.name)}</strong><small>${esc(state.root)}</small></div>`;
    const prepare=()=>{ui.dialog.close();options.onPrepare();};
    const load=async()=>{
      state=await git(options.workspace,'status');if(!ui.dialog.isConnected)return;
      ui.body.innerHTML=header();
      if(!state.is_git){
        ui.body.innerHTML+='<section class="github-card"><h3>Start version history</h3><p>This folder has no Git repository, so completed project work cannot have a commit yet. Initialize it on main, then review and commit the changes.</p><button type="button" class="primary" data-init>Initialize Git</button></section>';
        ui.body.querySelector('[data-init]').onclick=()=>ui.run(async()=>{await git(options.workspace,'init');await load();});return;
      }
      if(state.in_parent){ui.body.innerHTML+='<section class="github-card"><h3>Open the repository root</h3><p>This folder belongs to the repository shown above. Manage Git from that root folder to avoid nested repositories.</p></section>';return;}
      const author=(!state.name||!state.email)?'<section class="github-card"><h3>Commit author</h3><form data-author>'+field('Name','name',state.name,'required maxlength="254"')+field('Email','email',state.email,'required type="email" maxlength="254"')+'<p>This project only. A GitHub no-reply email is supported.</p><button type="submit">Save author</button></form></section>':'';
      ui.body.innerHTML+=`<section class="github-card"><div class="github-facts"><span>Branch</span><strong>${esc(state.branch||'Detached HEAD')}</strong></div><div class="github-facts"><span>Local changes</span><strong>${state.changed_files||0} files</strong></div><div class="github-facts"><span>History</span><strong>${state.has_commit?'Commits saved':'No commits yet'}</strong></div>${!state.has_commit||state.changed_files?'<button type="button" data-prepare>Review & commit with Codex</button>':''}</section>${author}<section class="github-card github-cloud"></section>`;
      ui.body.querySelector('[data-prepare]')?.addEventListener('click',prepare);
      const form=ui.body.querySelector('[data-author]');if(form)form.onsubmit=event=>{event.preventDefault();ui.run(async()=>{await git(options.workspace,'identity',{name:form.elements.name.value,email:form.elements.email.value});await load();});};
      const cloud=ui.body.querySelector('.github-cloud');
      // Git push can work with existing Git credentials without GitHub CLI OAuth.
      if(state.remotes.length){cloud.innerHTML=`<h3>Remote repository</h3>${state.remotes.map(r=>`<p class="github-url">${esc(r.name)} · ${esc(r.url)}</p>${repositoryURL(r.url)?`<div class="github-web repo-web">${webLink(repositoryURL(r.url),'Open repository')}${webLink(repositoryURL(r.url)+'/settings','Repository settings')}</div>`:''}`).join('')}<button type="button" class="primary" data-push ${!state.has_commit?'disabled':''}>Review push</button><button type="button" data-settings>GitHub settings</button>`;
        cloud.querySelector('[data-push]').onclick=()=>{ui.dialog.close();options.onPush();};
        cloud.querySelector('[data-settings]').onclick=()=>ui.run(async()=>{account=await github('account');if(!account.connected){authPanel(ui,account,async()=>settings());return;}await settings();});return;
      }
      cloud.innerHTML='<h3>GitHub</h3><p>Keep this project local, or connect a remote copy.</p><button type="button" class="primary" data-create>Create repository</button><button type="button" data-existing>Link existing repository</button>';
      const authenticated=async next=>{account=await github('account');if(!account.connected){authPanel(ui,account,async current=>{account=current;await next();});return;}await next();};
      cloud.querySelector('[data-create]').onclick=()=>ui.run(()=>authenticated(createForm));
      const link=async selected=>{await git(options.workspace,'connect',{url:selected.startsWith('https://')||selected.startsWith('git@')?selected:`https://github.com/${selected}.git`});await load();};
      cloud.querySelector('[data-existing]').onclick=()=>{
        ui.body.innerHTML=header()+`<section class="github-card"><h3>Link an existing repository</h3><p>Copy the URL from GitHub. Use an empty repository for this local project; clone repositories that already contain code.</p><form>${field('Repository URL','url','','required placeholder="https://github.com/owner/repository" autocapitalize="none"')}<button type="submit" class="primary">Link repository</button></form><button type="button" data-browse>Browse Mac account repositories</button><p>Public repositories can be checked without GitHub CLI sign-in. Private repositories still require Git credentials on the Mac.</p></section>`;
        const form=ui.body.querySelector('form');form.onsubmit=event=>{event.preventDefault();ui.run(()=>link(form.elements.url.value.trim()));};
        ui.body.querySelector('[data-browse]').onclick=()=>ui.run(()=>authenticated(()=>repoPicker(ui,link)));
      };
    };
    const createForm=()=>{
      ui.body.innerHTML=header()+`<section class="github-card"><h3>Create on GitHub</h3><p>Owner: <strong>${esc(account.login)}</strong></p><form data-create>${field('Repository name','name',state.suggested_name,'required maxlength="100" pattern="[A-Za-z0-9_.-]+" autocapitalize="none"')}${field('Description (optional)','description','','maxlength="350"')}${visibility(true)}<p>An empty remote will be linked to this project. Push is a separate step.</p><button type="submit" class="primary">Review creation</button></form></section>`;
      const form=ui.body.querySelector('form');form.onsubmit=event=>{event.preventDefault();const values={name:form.elements.name.value.trim(),description:form.elements.description.value.trim(),private:form.elements.visibility.value==='private'};const full=`${account.login}/${values.name}`;
        confirmView('Create repository',`${full} · ${values.private?'Private':'Public'}`,values.private?'Only invited people can view it.':'Anyone can view files you push to this repository.',async()=>{await github('create',{workspace:options.workspace,...values,confirm:full});await load();},createForm);
      };
    };
    const settings=async()=>{
      const repo=await github('repository',{workspace:options.workspace});if(!ui.dialog.isConnected)return;
      ui.body.innerHTML=`<section class="github-card"><h3>${esc(repo.full_name)}</h3><div class="github-facts"><span>Default branch</span><strong>${esc(repo.default_branch||'Not set yet')}</strong></div><form>${field('Description','description',repo.description,'maxlength="350"')}${visibility(repo.private)}<button type="submit" class="primary" ${!(repo.permissions||{}).admin?'disabled':''}>Review changes</button></form>${!(repo.permissions||{}).admin?'<p>Repository admin access is required to change settings.</p>':''}<button type="button" data-back>Back to project</button></section>`;
      ui.body.querySelector('[data-back]').onclick=()=>ui.run(load);
      const form=ui.body.querySelector('form');form.onsubmit=event=>{event.preventDefault();const values={description:form.elements.description.value.trim(),private:form.elements.visibility.value==='private'};
        confirmView('Save repository settings',`${repo.full_name} · ${values.private?'Private':'Public'}`,`${values.private!==repo.private?(values.private?'Visibility will change to private.':'Visibility will change to public; anyone can view the repository.'):'Visibility stays unchanged.'} Description: ${values.description||'(empty)'}`,async()=>{await github('edit',{workspace:options.workspace,...values,repo_id:repo.id,confirm:repo.full_name,confirm_visibility:values.private?'private':'public'});await load();},settings);
      };
    };
    const confirmView=(title,target,note,apply,back)=>{
      ui.body.innerHTML=`<section class="github-card"><h3>${esc(title)}</h3><p class="github-target">${esc(target)}</p><p>${esc(note)}</p><div class="dialog-actions"><button type="button" data-back>Back</button><button type="button" class="primary" data-confirm>Confirm</button></div></section>`;
      ui.body.querySelector('[data-back]').onclick=()=>ui.run(back);ui.body.querySelector('[data-confirm]').onclick=()=>ui.run(apply);
    };
    ui.body.innerHTML='<p role="status">Checking project…</p>';ui.run(load);
  }
  function openClone({onCloned}) {
    const ui=panel('Open from GitHub');let repository='',destination='';
    const choose=async repo=>{repository=repo;ui.body.innerHTML=`<section class="github-card"><h3>Clone repository</h3><p class="github-target">${esc(repo)}</p><form>${field('New folder name','name',repo.split('/').pop().replace(/\.git$/,''),'required maxlength="120"')}<button type="button" data-location>Choose Mac destination</button><p data-path>No destination selected</p><button type="submit" class="primary" disabled>Clone & open project</button></form><p>A new folder is created. Existing folders are never overwritten.</p></section>`;
      const form=ui.body.querySelector('form');
      ui.body.querySelector('[data-location]').onclick=()=>window.workspaceFeatures.openFolders({current:destination,selectOnly:true,onChoose:location=>{destination=location.id;ui.body.querySelector('[data-path]').textContent=destination;form.querySelector('[type=submit]').disabled=false;}});
      form.onsubmit=event=>{event.preventDefault();ui.run(async()=>{form.querySelector('[type=submit]').textContent='Cloning…';try{const result=await github('clone',{repo:repository,parent:destination,name:form.elements.name.value.trim()});onCloned(result.workspace);ui.dialog.close();}finally{form.querySelector('[type=submit]').textContent='Clone & open project';}});};
    };
    ui.body.innerHTML=`<section class="github-card"><h3>Clone a GitHub repository</h3><p>Paste a public repository URL or owner/repository. A private repository needs Git access on your Mac.</p><form data-clone-url>${field('Repository URL','url','','required placeholder="https://github.com/owner/repository" autocapitalize="none"')}<button type="submit" class="primary">Continue</button></form><button type="button" data-browse>Browse my GitHub repositories</button></section>`;
    const form=ui.body.querySelector('[data-clone-url]');form.onsubmit=event=>{event.preventDefault();ui.run(()=>choose(form.elements.url.value.trim()));};
    ui.body.querySelector('[data-browse]').onclick=()=>ui.run(async()=>{const account=await github('account');if(account.connected)await repoPicker(ui,choose);else authPanel(ui,account,()=>repoPicker(ui,choose));});
  }
  window.gitManager={open,openClone};
})();
