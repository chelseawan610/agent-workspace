/* Mac history is fetched only on demand. Previews never enter the web chat cache. */
window.macChats = (() => {
  const icon = path => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  const closeIcon = icon('<path d="m6 6 12 12M18 6 6 18"/>');
  const backIcon = icon('<path d="M15 5l-7 7 7 7"/>');
  const syncIcon = icon('<path d="M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6"/>');
  const modes = {
    manual:['Manual','Choose which Mac chats to add.'],
    auto:['Auto-sync','Add new Mac chats in this folder from now on. Hidden chats stay hidden.'],
    private:['Mac only','Hide all chats in this project from the web. Change this setting to restore them.']
  };
  const request = async (body, url='/api/mac-chats') => {
    const response = await fetch(url, {
      method:body?'POST':'GET', cache:'no-store', signal:AbortSignal.timeout(25000),
      headers:{Authorization:'Bearer '+localStorage.getItem('control_token'),'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined
    });
    const data = await response.json();
    if(!response.ok)throw Error(data.error || 'Could not reach your Mac.');
    return data;
  };
  function sheet(label, content) {
    document.querySelector('.mac-toast')?.remove();
    const dialog = document.createElement('dialog');
    dialog.className='mac-sheet';
    dialog.setAttribute('aria-label',label);
    dialog.innerHTML='<header><button data-back hidden aria-label="Back to Mac chats">'+backIcon+'</button><h2>'+label+'</h2><button data-close autofocus aria-label="Close">'+closeIcon+'</button></header>'+content+'<div class="mac-error" role="alert" hidden></div>';
    const find = selector=>dialog.querySelector(selector);
    find('[data-close]').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    document.body.append(dialog);
    dialog.showModal();
    const error = message=>{
      find('.mac-error').hidden=!message;
      find('.mac-error').textContent=message;
    };
    return {dialog,find,error};
  }
  function settings(path,name,mode,refresh) {
    const {dialog,find,error}=sheet('Project sync','<p class="mac-folder"></p><div class="mac-choices"></div><footer><button class="mac-primary">Save</button></footer>');
    dialog.classList.add('mac-settings');
    find('.mac-folder').textContent=name;
    for(const [key,[label,hint]] of Object.entries(modes)){
      const row=document.createElement('label');
      row.innerHTML='<input type="radio" name="sync" value="'+key+'"><span>'+label+'<small>'+hint+'</small></span>';
      row.firstChild.checked=key===(mode||'manual');
      find('.mac-choices').append(row);
    }
    find('footer button').onclick=async e=>{
      const button=e.currentTarget;
      button.disabled=true;
      try {
        const sync=find('input:checked').value;
        await request({path,sync},'/api/workspaces/update');
        dialog.close();
        refresh();
      }catch(reason){error(reason.message);button.disabled=false;}
    };
  }
  function browse({escape,project,query,changed,select,markdown}) {
    const {dialog,find,error}=sheet('Mac chats',
      '<div class="mac-filters"><input type="search" placeholder="Search chats or projects" aria-label="Search Mac chats"><div class="mac-tabs"><button data-filter="all">All</button><button data-filter="available">Not added</button><button data-filter="hidden">Hidden</button></div></div>'+
      '<div class="mac-list"></div><div class="mac-preview" hidden></div><footer><span role="status">Loading from Mac…</span><button data-multi hidden>Select</button></footer>');
    const list=find('.mac-list'), input=find('input'), preview=find('.mac-preview'), filters=find('.mac-filters');
    const footer=find('footer'), back=find('[data-back]');
    let rows=[], filter='all', multi=false, ticket=0, adding=false;
    const chosen=new Set();
    input.value=query;
    function render(){
      const q=input.value.trim().toLowerCase();
      const matches=rows.filter(row=>(filter==='all'||row.membership===filter)&&
        [row.title,row.workspace,project(row.workspace)].join(' ').toLowerCase().includes(q));
      dialog.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
      list.innerHTML=matches.map(row=>{
        const added=row.membership==='added', hidden=row.membership==='hidden';
        const when=new Date(row.updated_at||row.created_at).toLocaleDateString('en-US',{month:'short',day:'numeric'});
        const action=added?'Open':hidden?'Restore':'Add';
        const i=row.index;
        return '<div class="mac-row" data-index="'+i+'"><button class="mac-title" data-preview><b>'+escape(row.title||'Untitled')+'</b><small>'+
          escape(project(row.workspace))+' · '+when+(row.busy?' · Running':hidden?' · Hidden':'')+'</small></button>'+
          (multi?added?'<small>Added</small>':'<label><input type="checkbox" aria-label="Select '+escape(row.title)+'" '+(chosen.has(row)?'checked':'')+'></label>':
          '<button class="mac-add" data-add data-added="'+added+'">'+action+'</button>')+'</div>';
      }).join('') || '<p class="mac-empty">No matching chats</p>';
      footer.innerHTML=multi?'<button data-multi>Cancel</button><button class="mac-primary" data-batch '+(chosen.size?'':'disabled')+'>Add selected ('+chosen.size+')</button>':
        '<span role="status">'+matches.length+' chats</span><button data-multi>Select</button>';
    }
    async function add(items,open){
      if(adding)return;
      adding=true;
      error('');
      dialog.setAttribute('aria-busy','true');
      try {
        for(const row of items){
          const {job}=await request({key:row.key,action:'add'});
          row.membership='added';row.key='web:'+job.id;
          chosen.delete(row);
          if(open&&dialog.open){dialog.close();select(job);}
        }
        if(!open){multi=false;render();}
      }catch(reason){error(reason.message);if(!list.hidden)render();}
      finally{adding=false;dialog.removeAttribute('aria-busy');changed();}
    }
    function goBack(){
      ticket++;error('');back.hidden=preview.hidden=true;
      preview.replaceChildren();filters.hidden=list.hidden=false;
      find('h2').textContent='Mac chats';render();
    }
    async function show(row){
      const seq=++ticket;
      filters.hidden=list.hidden=true;back.hidden=preview.hidden=false;
      error('');find('h2').textContent='Preview';preview.textContent='Loading messages…';footer.replaceChildren();
      try{
        const {job}=await request({key:row.key,action:'preview'});
        if(seq!==ticket||!dialog.open)return;
        preview.innerHTML='<h3>'+escape(job.title)+'</h3><small>'+escape(project(job.workspace))+'</small>'+
          (job.turns||[]).map(t=>{
            const replies=[];
            for(const line of (t.output||'').split('\n')){
              try{const item=JSON.parse(line).item;if(item?.type==='agent_message'&&item.text)replies.push(item.text);}catch{}
            }
            return '<div class="mac-question">'+escape(t.prompt||'Attachment')+'</div><div class="markdown">'+markdown(replies.join('\n\n')||(t.provider==='claude'?t.output:'')||'No text reply yet.')+'</div>';
          }).join('');
        preview.scrollTop=preview.scrollHeight;
        footer.innerHTML='<span></span><button class="mac-primary" data-continue>'+ (row.membership==='added'?'Open chat':job.mac_notice?'Add to list':'Add & continue')+'</button>';
        footer.firstChild.textContent=job.mac_notice||'Preview only';
        find('[data-continue]').onclick=()=>add([row],true);
      }catch(reason){if(seq===ticket){preview.textContent='';error(reason.message);}}
    }
    list.onclick=e=>{
      const box=e.target.closest('[data-index]');
      if(!box||adding)return;
      const row=rows[box.dataset.index];
      if(e.target.closest('[data-add]'))void add([row],true);
      else if(e.target.closest('[data-preview]')){
        if(multi)box.querySelector('input')?.click();
        else void show(row);
      }
    };
    list.onchange=e=>{
      const row=rows[e.target.closest('[data-index]').dataset.index];
      if(e.target.checked)chosen.add(row);else chosen.delete(row);
      const button=find('[data-batch]');
      button.disabled=!chosen.size;button.textContent='Add selected ('+chosen.size+')';
    };
    footer.onclick=e=>{
      if(e.target.closest('[data-multi]')){multi=!multi;chosen.clear();render();}
      else if(e.target.closest('[data-batch]'))void add([...chosen],false);
      else if(e.target.closest('[data-retry]'))void load();
    };
    back.onclick=goBack;
    dialog.oncancel=e=>{if(!back.hidden){e.preventDefault();goBack();}};
    input.oninput=()=>{list.scrollTop=0;render();};
    filters.onclick=e=>{if(e.target.dataset.filter){filter=e.target.dataset.filter;list.scrollTop=0;render();}};
    async function load(){
      filters.inert=true;
      error('');footer.innerHTML='<span role="status">Loading from Mac…</span>';
      try{rows=(await request()).chats.map((row,index)=>({...row,index}));if(dialog.open)render();}
      catch(reason){error(reason.message);footer.innerHTML='<button data-retry>Retry</button>';}
      finally{filters.inert=false;}
    }
    void load();
  }
  async function hide(job,changed,report){
    const key='web:'+job.id;
    try{
      await request({action:'hide',key});
      changed();
      document.querySelector('.mac-toast')?.remove();
      const toast=document.createElement('div');toast.className='mac-toast';toast.setAttribute('role','status');
      toast.innerHTML='Hidden from web<button>Undo</button>';
      toast.querySelector('button').onclick=async()=>{
        toast.remove();
        try{await request({action:'add',key});changed();}catch(reason){report(reason.message);}
      };
      document.body.append(toast);setTimeout(()=>toast.remove(),6500);
    }catch(reason){report(reason.message);}
  }
  const register=path=>request({path},'/api/workspaces/open');
  return {browse,hide,settings,syncIcon,modes,register};
})();
