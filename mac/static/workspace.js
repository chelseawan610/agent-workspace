(() => {
  const escape = (value) => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17"/></svg>';
  const folderIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';
  async function api(path, options={}) {
    const response = await fetch(path, {...options, headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`, ...(options.body ? {'Content-Type':'application/json'} : {}), ...options.headers}, signal:AbortSignal.timeout(45000)});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }
  function sheet(title, className='') {
    const dialog = document.createElement('dialog'); dialog.className = `workspace-sheet ${className}`; dialog.setAttribute('aria-label',title);
    dialog.innerHTML = `<div class="sheet-inner"><header><h2>${escape(title)}</h2><button class="sheet-close" type="button" aria-label="Close ${escape(title)}">${closeIcon}</button></header><div class="sheet-error" role="alert" hidden></div></div>`;
    dialog.querySelector('.sheet-close').onclick = () => dialog.close();
    dialog.onclick = (event) => { if(event.target === dialog) { const r = dialog.getBoundingClientRect(); if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) dialog.close(); } };
    dialog.onclose = () => dialog.remove(); document.body.append(dialog); return dialog;
  }
  function errorIn(dialog,error) { const node = dialog.querySelector('.sheet-error'); node.textContent=error?.message || error || ''; node.hidden=!node.textContent; }
  function shortPath(path) { return path.replace(/^\/Users\/[^/]+\//,'~/'); }
  function openFolders({current, onChoose}) {
    const dialog=sheet('Open project','folder-sheet'), inner=dialog.querySelector('.sheet-inner');
    const intro=document.createElement('p');intro.className='folder-intro';intro.textContent='Browse your Mac and open a folder as a project.';
    const search=document.createElement('div'); search.className='sheet-search'; search.innerHTML='<input type="search" aria-label="Find folder" placeholder="Filter folders here">';
    const locations=document.createElement('div'); locations.className='folder-locations'; locations.hidden=true;
    const navigation=document.createElement('div'); navigation.className='folder-navigation'; navigation.hidden=true;
    navigation.innerHTML='<button type="button" class="folder-up" aria-label="Parent folder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m14 6-6 6 6 6"/></svg></button><div class="folder-breadcrumbs"></div><button type="button" class="folder-new" aria-label="New folder here"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 5v14M5 12h14"/></svg></button>';
    const create=document.createElement('form'); create.className='folder-create'; create.hidden=true; create.innerHTML='<input aria-label="New folder name" placeholder="New folder name" required maxlength="120"><button type="submit">Create</button><button type="button" aria-label="Cancel new folder">Cancel</button>';
    const list=document.createElement('div'); list.className='folder-list'; list.setAttribute('aria-label','Folders');
    const footer=document.createElement('footer'); footer.className='sheet-footer'; footer.innerHTML='<p></p><button type="button" class="sheet-primary">Open this folder</button>';
    inner.append(intro,locations,navigation,create,search,list,footer);
    let listing=null, request=0, loading=false, choosing=false;
    const choose=async(path)=>{
      if(choosing||loading)return;choosing=true;
      const button=footer.querySelector('button'); button.disabled=true;button.textContent='Opening…'; errorIn(dialog,'');
      try { const data=await api('/api/workspaces/open',{method:'POST',body:JSON.stringify({path})}); if(dialog.isConnected){onChoose(data.workspace);dialog.close();} }
      catch(error){errorIn(dialog,error);} finally{choosing=false;draw();}
    };
    const draw=()=>{
      const term=search.querySelector('input').value.toLowerCase(); list.replaceChildren();
      const entries=listing?.folders||[];
      entries.filter(entry=>entry.name.toLowerCase().includes(term)).forEach(entry=>{
        const row=document.createElement('button');row.type='button';row.className='folder-row';row.setAttribute('aria-current',String(entry.path===current));
        row.innerHTML=`${folderIcon}<span class="folder-copy"><b>${escape(entry.name)}</b>${entry.git?'<small>Git project</small>':''}</span><span class="folder-chevron" aria-hidden="true">›</span>`;
        row.onclick=()=>browse(entry.path);row.disabled=choosing; list.append(row);
      });
      if(!list.childElementCount) list.innerHTML=`<div class="sheet-empty">${loading?'Opening folder…':term?'No matching folders':listing?'No subfolders. You can open this folder.':'Choose a location to browse.'}</div>`;
      list.setAttribute('aria-busy',String(loading));
      footer.querySelector('p').textContent=listing ? shortPath(listing.path) : 'Select a folder above.';
      footer.querySelector('button').disabled=loading||!listing||choosing;
      footer.querySelector('button').textContent=choosing?'Opening…':'Open this folder';
    };
    const browse=async(path)=>{
      if(choosing)return;
      const sequence=++request; loading=true;listing=null;create.hidden=true;search.querySelector('input').value='';navigation.querySelector('.folder-up').disabled=true;navigation.querySelector('.folder-new').disabled=true;errorIn(dialog,'');draw();
      try {
        const data=await api('/api/folders'+(path?'?path='+encodeURIComponent(path):''));
        if(sequence!==request||!dialog.isConnected)return;
        listing=data;locations.hidden=navigation.hidden=false; locations.replaceChildren();
        data.locations.forEach(location=>{const button=document.createElement('button');button.type='button';button.textContent=location.name;button.setAttribute('aria-current',String(location.path===data.path));button.onclick=()=>browse(location.path);locations.append(button);});
        const crumbs=navigation.querySelector('.folder-breadcrumbs');crumbs.replaceChildren();
        const segments=data.path.split('/').filter(Boolean); let running='';
        const root=document.createElement('button');root.type='button';root.textContent='Mac';root.onclick=()=>browse('/');crumbs.append(root);
        segments.forEach(segment=>{running+='/'+segment;const target=running;const button=document.createElement('button');button.type='button';button.textContent=segment;button.onclick=()=>browse(target);crumbs.append(button);});
        navigation.querySelector('.folder-up').disabled=!data.parent;
        navigation.querySelector('.folder-new').disabled=!data.writable;
        requestAnimationFrame(()=>{crumbs.scrollLeft=crumbs.scrollWidth;});
      }catch(error){if(sequence===request)errorIn(dialog,error);}finally{if(sequence===request){loading=false;draw();list.scrollTop=0;}}
    };
    search.querySelector('input').oninput=draw;
    navigation.querySelector('.folder-up').onclick=()=>listing?.parent&&browse(listing.parent);
    navigation.querySelector('.folder-new').onclick=()=>{create.hidden=!create.hidden;if(!create.hidden)create.querySelector('input').focus();};
    create.querySelector('[type=button]').onclick=()=>{create.hidden=true;};
    create.onsubmit=async(event)=>{event.preventDefault();const button=create.querySelector('[type=submit]');button.disabled=true;try{const data=await api('/api/folders/create',{method:'POST',body:JSON.stringify({parent:listing.path,name:create.querySelector('input').value.trim()})});create.querySelector('input').value='';await browse(data.path);}catch(error){errorIn(dialog,error);}finally{button.disabled=false;}};
    footer.querySelector('button').onclick=()=>listing&&choose(listing.path);
    draw();dialog.showModal();browse(current);
  }

  let provider='codex', capabilities=null, modelRequest=null;
  let preferences={}; try{preferences=JSON.parse(localStorage.getItem('agent_model_preferences')||'{}');}catch(_){}
  if(!preferences||typeof preferences!=='object'||Array.isArray(preferences))preferences={};
  const settings=()=>preferences[provider]||{model:'',effort:''};
  const modelButton=document.createElement('button');modelButton.id='modelPicker';modelButton.type='button';modelButton.setAttribute('aria-haspopup','dialog');modelButton.setAttribute('aria-expanded','false');
  document.querySelector('.composer-foot').prepend(modelButton);
  function syncModel(){const config=settings();const entry=capabilities?.[provider]?.models?.find(item=>item.id===config.model);const label=entry?.name||config.model||'Mac default';modelButton.innerHTML=`<span class="model-caption">${escape(label)}</span><svg class="model-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>`;modelButton.title=config.effort?`${label} · ${config.effort}`:label;modelButton.setAttribute('aria-label',`Choose model: ${label}`);}
  async function loadModels(force=false){
    if(capabilities&&!force)return capabilities;if(modelRequest)return modelRequest;
    modelRequest=api('/api/models').then(data=>{capabilities=data;syncModel();return data;}).finally(()=>modelRequest=null);return modelRequest;
  }
  async function chooseClaude(){
    try { if((await loadModels()).claude.available)return true; } catch (_) { /* Show a recoverable setup panel when the Mac cannot be reached. */ }
    if(document.querySelector('.claude-setup'))return false;
    const dialog=sheet('Set up Claude','claude-setup'),inner=dialog.querySelector('.sheet-inner');
    const body=document.createElement('div');body.className='claude-setup-body';
    body.innerHTML='<p>Use your <strong>Anthropic API account</strong> with Claude Code on your Mac.</p><section><h3>Add your key on your Mac</h3><p>Open <strong>agent-control-plane</strong> on your Desktop, then double-click <strong>Configure Claude.command</strong>. Paste your API key in that terminal window. Nothing appears while you type.</p><p>Your key stays on your Mac. Do not paste it into a chat.</p><a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">Anthropic API keys ↗</a></section><section><h3>Then select Claude</h3><p>Check the setup below, close this panel and select Claude. You can choose Sonnet, Haiku or Opus in the model menu.</p><p>API usage is billed to your account. Each task has a $1 budget limit. Commands requiring approval are not run automatically.</p></section>';
    const footer=document.createElement('footer');footer.className='sheet-footer';
    footer.innerHTML='<p class="setup-status" role="status"></p><button type="button" class="sheet-primary">Check Mac setup</button>';
    footer.querySelector('.setup-status').textContent=capabilities?.claude?.setup_message||'Check your Mac connection to continue.';
    footer.querySelector('button').onclick=async()=>{const button=footer.querySelector('button'),status=footer.querySelector('.setup-status');button.disabled=true;button.textContent='Checking…';errorIn(dialog,'');try{const data=await loadModels(true);status.textContent=data.claude.setup_message;}catch(error){status.textContent='Could not check your Mac. Check the connection and retry.';errorIn(dialog,error);}finally{button.disabled=false;button.textContent='Check Mac setup';}};
    inner.append(body,footer);dialog.showModal();return false;
  }
  function openModels(){
    const dialog=sheet('Model & reasoning','models-sheet models-popover'),inner=dialog.querySelector('.sheet-inner');
    const anchor=modelButton.getBoundingClientRect(),viewportWidth=document.documentElement.clientWidth,viewportHeight=window.visualViewport?.height||window.innerHeight;
    dialog.style.left=`${Math.max(12,Math.min(anchor.left,viewportWidth-Math.min(380,viewportWidth-24)-12))}px`;
    dialog.style.bottom=`${Math.max(12,viewportHeight-anchor.top+8)}px`;
    dialog.onclose=()=>{dialog.remove();modelButton.setAttribute('aria-expanded','false');};
    modelButton.setAttribute('aria-expanded','true');
    const list=document.createElement('div');list.className='model-list';list.innerHTML='<p class="sheet-empty">Loading models from your Mac…</p>';
    const footer=document.createElement('footer');footer.className='sheet-footer';footer.innerHTML='<div class="effort-control"><label for="reasoningEffort">Reasoning</label><select id="reasoningEffort" aria-label="Reasoning level"></select></div><button type="button" class="sheet-primary">Done</button>';
    if(provider==='codex'){const policy=document.createElement('p');policy.className='workflow-hint';policy.textContent='Project changes: test → local commit. Push stays manual.';footer.querySelector('button').before(policy);}
    inner.append(list,footer);footer.querySelector('button').onclick=()=>dialog.close();
    const updateEfforts=()=>{const select=footer.querySelector('select'),config=settings(),entry=capabilities?.[provider]?.models?.find(item=>item.id===config.model);select.replaceChildren(new Option('Default',''));(entry?.efforts||[]).forEach(effort=>select.add(new Option(effort[0].toUpperCase()+effort.slice(1),effort)));select.value=config.effort||'';select.disabled=!entry;};
    const draw=()=>{const source=capabilities?.[provider];list.replaceChildren();if(!source?.available){list.innerHTML='<p class="sheet-empty">This agent is not configured on your Mac.</p>';updateEfforts();return;}
      const options=[{id:'',name:'Mac default',description:source.default_model?`Uses your Mac configuration · ${source.default_model}`:'Uses your Mac configuration'},...(source.models||[])];
      options.forEach(entry=>{const row=document.createElement('button');row.type='button';row.className='model-row';row.setAttribute('aria-pressed',String(settings().model===entry.id));row.innerHTML=`<span><b>${escape(entry.name)}</b><small>${escape(entry.description||'')}</small></span><span class="model-check">${settings().model===entry.id?'✓':''}</span>`;row.onclick=()=>{preferences[provider]={model:entry.id,effort:''};localStorage.setItem('agent_model_preferences',JSON.stringify(preferences));syncModel();draw();};list.append(row);});updateEfforts();if(source.error)errorIn(dialog,source.error);
    };
    footer.querySelector('select').onchange=(event)=>{preferences[provider]={...settings(),effort:event.target.value};localStorage.setItem('agent_model_preferences',JSON.stringify(preferences));syncModel();};
    loadModels().then(()=>{if(dialog.isConnected)draw();}).catch(error=>{errorIn(dialog,error);list.innerHTML='<button type="button" class="sheet-primary">Retry loading models</button>';list.querySelector('button').onclick=()=>{dialog.close();capabilities=null;openModels();};});dialog.showModal();
  }
  modelButton.onclick=openModels;syncModel();

  const tray=document.createElement('div');tray.className='image-tray';tray.setAttribute('aria-label','Attached images');document.querySelector('.composer').prepend(tray);
  const attach=document.createElement('button');attach.id='attachImages';attach.type='button';attach.setAttribute('aria-label','Attach images');attach.title='Attach images';attach.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l9-9"/></svg>';modelButton.before(attach);
  const fileInput=document.createElement('input');fileInput.type='file';fileInput.multiple=true;fileInput.accept='image/*';fileInput.hidden=true;document.body.append(fileInput);attach.onclick=()=>fileInput.click();
  let draft=[],activeUploads=0;const uploadQueue=[];const imageURLs=new Map();
  try{draft=JSON.parse(sessionStorage.getItem('image_draft')||'[]').filter(item=>/^[a-f0-9]{32}$/.test(item.id)).slice(0,4).map(item=>({...item,state:'ready'}));}catch(_){}
  const notify=()=>{sessionStorage.setItem('image_draft',JSON.stringify(draft.filter(item=>item.state==='ready').map(({id,name})=>({id,name}))));document.dispatchEvent(new Event('attachments-changed'));};
  async function imageURL(id,thumbnail=false){const key=thumbnail?`${id}:thumb`:id;if(imageURLs.has(id))return imageURLs.get(id);if(!imageURLs.has(key))imageURLs.set(key,(async()=>{const response=await fetch(`/api/attachments/${encodeURIComponent(id)}${thumbnail?'?preview=1':''}`,{headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`}});if(!response.ok)throw new Error('Image is unavailable');return URL.createObjectURL(await response.blob());})().catch(error=>{imageURLs.delete(key);throw error;}));return imageURLs.get(key);}
  function bindGallerySwipe(stage,isZoomed,onStep,onDrag=()=>{},onReset=()=>{}){
    let gesture=null;
    const start=(x,y)=>{onReset(false);gesture={x,y,horizontal:false};};
    const cancel=()=>{gesture=null;onReset(true);};
    const move=(x,y,event)=>{
      if(!gesture)return;
      if(isZoomed()){cancel();return;}
      const dx=x-gesture.x,dy=y-gesture.y;
      if(!gesture.horizontal&&Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){cancel();return;}
      if(gesture.horizontal||(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)*1.4)){
        gesture.horizontal=true;if(event.cancelable)event.preventDefault();onDrag(dx);
      }
    };
    const end=(x,y)=>{
      const first=gesture;gesture=null;if(!first||isZoomed()){onReset(true);return;}
      const dx=x-first.x,dy=y-first.y;
      if(Math.abs(dx)>=Math.max(44,stage.clientWidth*.18)&&Math.abs(dx)>Math.abs(dy)*1.4)onStep(dx<0?1:-1);
      else onReset(true);
    };
    stage.addEventListener('touchstart',event=>{
      if(isZoomed()||event.touches.length!==1){cancel();return;}
      const touch=event.touches[0];start(touch.clientX,touch.clientY);
    },{passive:true});
    stage.addEventListener('touchmove',event=>{
      if(!gesture)return;
      if(isZoomed()||event.touches.length!==1){cancel();return;}
      const touch=event.touches[0];move(touch.clientX,touch.clientY,event);
    },{passive:false});
    stage.addEventListener('touchend',event=>{
      if(event.touches.length||event.changedTouches.length!==1){cancel();return;}
      const touch=event.changedTouches[0];end(touch.clientX,touch.clientY);
    },{passive:true});
    stage.addEventListener('touchcancel',cancel,{passive:true});
    // Desktop dragging uses the same motion as touch; don't process touch twice.
    stage.addEventListener('pointerdown',event=>{if(event.pointerType==='touch'||event.button!==0||isZoomed())return;start(event.clientX,event.clientY);stage.setPointerCapture(event.pointerId);});
    stage.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')move(event.clientX,event.clientY,event);});
    stage.addEventListener('pointerup',event=>{if(event.pointerType!=='touch'&&gesture)end(event.clientX,event.clientY);});
    stage.addEventListener('pointercancel',event=>{if(event.pointerType!=='touch')cancel();});
  }
  async function preview(id,name,group=[{id,name}]){
    const images=group.filter((item,index,all)=>item.id&&all.findIndex(other=>other.id===item.id)===index);
    let index=Math.max(0,images.findIndex(item=>item.id===id)),zoom=1;
    if(!images.length)return;
    const dialog=sheet(name||'Image','image-viewer'),inner=dialog.querySelector('.sheet-inner');
    const counter=document.createElement('span');counter.className='image-counter';counter.setAttribute('aria-live','polite');counter.setAttribute('aria-atomic','true');
    dialog.querySelector('.sheet-close').before(counter);
    const stage=document.createElement('div');stage.className='image-stage';
    const track=document.createElement('div');track.className='image-track';stage.append(track);
    const slides=images.map(item=>{
      const page=document.createElement('div');page.className='image-slide';
      const picture=document.createElement('img');picture.className='preview-image';picture.alt=item.name||'Attached image';picture.draggable=false;picture.style.visibility='hidden';
      const status=document.createElement('p');status.className='image-loading';status.textContent='Loading image…';
      page.append(picture,status);track.append(page);return {page,picture,status,loaded:false};
    });
    let img;
    const toolbar=document.createElement('div');toolbar.className='image-toolbar';
    toolbar.innerHTML='<button type="button" class="gallery-arrow" data-previous aria-label="Previous image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m14 6-6 6 6 6"/></svg></button><div class="image-zoom-controls"><button type="button" data-out aria-label="Zoom out">−</button><button type="button" data-fit>Fit</button><button type="button" data-in aria-label="Zoom in">+</button></div><button type="button" class="gallery-arrow" data-next aria-label="Next image"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m10 6 6 6-6 6"/></svg></button>';
    inner.append(stage,toolbar);dialog.showModal();
    const previous=toolbar.querySelector('[data-previous]'),next=toolbar.querySelector('[data-next]');
    previous.hidden=next.hidden=images.length===1;
    const position=(offset=0,animated=false)=>{track.classList.toggle('is-settling',animated);track.style.transform=`translate3d(calc(${-index*100}% + ${offset}px),0,0)`;};
    const resize=()=>{img.style.width=zoom===1?'100%':`${stage.clientWidth*zoom}px`;img.style.height=zoom===1?'100%':`${stage.clientHeight*zoom}px`;stage.style.touchAction=zoom===1?'pan-y pinch-zoom':'pan-x pan-y pinch-zoom';slides[index].page.classList.toggle('is-zoomed',zoom!==1);toolbar.querySelector('[data-fit]').textContent=zoom===1?'Fit':`${Math.round(zoom*100)}%`;toolbar.querySelector('[data-out]').disabled=zoom===1;toolbar.querySelector('[data-in]').disabled=zoom===3;};
    const load=async(target)=>{
      const slide=slides[target];if(!slide||slide.loaded)return;slide.loaded=true;
      slide.picture.onload=()=>{slide.picture.style.visibility='visible';slide.status.hidden=true;};
      slide.picture.onerror=()=>{slide.status.textContent='Could not display image.';slide.loaded=false;};
      try{const url=await imageURL(images[target].id);if(dialog.isConnected)slide.picture.src=url;}
      catch(error){slide.loaded=false;slide.status.textContent='Image unavailable. Reopen to retry.';}
    };
    const show=(animated=false)=>{
      const item=images[index];zoom=1;errorIn(dialog,'');
      slides.forEach((slide,i)=>{slide.page.setAttribute('aria-hidden',String(i!==index));slide.page.inert=i!==index;slide.page.classList.remove('is-zoomed');slide.picture.style.width='100%';slide.picture.style.height='100%';slide.page.scrollTo(0,0);});
      dialog.querySelector('h2').textContent=item.name||'Image';
      dialog.setAttribute('aria-label',item.name||'Image');
      dialog.querySelector('.sheet-close').setAttribute('aria-label',`Close ${item.name||'Image'}`);
      counter.textContent=`${index+1} / ${images.length}`;counter.setAttribute('aria-label',`Image ${index+1} of ${images.length}`);
      previous.disabled=index===0;next.disabled=index===images.length-1;
      img=slides[index].picture;resize();position(0,animated);
      img.ondblclick=()=>{zoom=zoom===1?2:1;resize();};
      load(index);load(index-1);load(index+1);
    };
    const step=direction=>{const target=index+direction;if(target<0||target>=images.length){position(0,true);return;}index=target;show(true);};
    previous.onclick=()=>step(-1);next.onclick=()=>step(1);
    bindGallerySwipe(stage,()=>zoom!==1,step,dx=>{
      // Resist outward dragging at the first/last image instead of exposing blank pages.
      const boundary=(index===0&&dx>0)||(index===images.length-1&&dx<0);
      position(boundary?dx*.22:Math.max(-stage.clientWidth,Math.min(stage.clientWidth,dx)));
    },animated=>position(0,animated));
    dialog.addEventListener('keydown',event=>{if(event.altKey||event.ctrlKey||event.metaKey)return;if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();step(event.key==='ArrowLeft'?-1:1);}});
    toolbar.querySelector('[data-in]').onclick=()=>{zoom=Math.min(3,zoom+.5);resize();};toolbar.querySelector('[data-out]').onclick=()=>{zoom=Math.max(1,zoom-.5);resize();};toolbar.querySelector('[data-fit]').onclick=()=>{zoom=1;resize();slides[index].page.scrollTo(0,0);};
    await show();
  }
  const uploadLabel=item=>({queued:'Queued',preparing:'Preparing…',processing:'Processing…',failed:'Upload failed'}[item.state]||`Uploading ${item.progress||0}%`);
  function drawImages(){tray.replaceChildren();draft.forEach(item=>{const card=document.createElement('div');card.className='image-card';card.innerHTML=`<img alt="${escape(item.name)}"><button type="button" class="remove-image" aria-label="Remove ${escape(item.name)}">${closeIcon}</button>${item.state==='ready'?'':`<span class="upload-state" role="status">${uploadLabel(item)}</span>`}`;item.card=card;const img=card.querySelector('img');if(item.localURL)img.src=item.localURL;else if(item.id)imageURL(item.id).then(url=>img.src=url).catch(()=>{img.alt='Image unavailable';});if(item.state==='ready')img.onclick=()=>preview(item.id,item.name,draft.filter(value=>value.state==='ready'));card.querySelector('button').onclick=()=>{item.cancelled=true;item.xhr?.abort();draft=draft.filter(value=>value!==item);if(item.localURL&&!item.id)URL.revokeObjectURL(item.localURL);drawImages();notify();};if(item.state==='failed'){const retry=document.createElement('button');retry.type='button';retry.className='retry-image';retry.textContent='Retry';retry.title=item.error||'Upload failed';retry.onclick=()=>upload(item);card.append(retry);}tray.append(card);});}
  async function prepareImage(file){
    if(file.size<512*1024)return file;
    const url=URL.createObjectURL(file),image=new Image();
    try {
      image.src=url;await image.decode();
      const ratio=Math.min(1,2560/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas=document.createElement('canvas');canvas.width=Math.round(image.naturalWidth*ratio);canvas.height=Math.round(image.naturalHeight*ratio);
      if(image.naturalWidth*image.naturalHeight>40_000_000)throw Error('Image is too large. Use a smaller image.');
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      // Preserve screenshot text and transparency; JPEG photographs compress well.
      const type=file.type==='image/png'?'image/png':'image/jpeg';
      const compressed=await new Promise(resolve=>canvas.toBlob(resolve,type,.86));
      return compressed&&compressed.size<file.size?compressed:file;
    }catch(error){if(file.size>8*1024*1024)throw Error('Could not resize this image. Export it as JPEG or a screenshot.');return file;}
    finally{URL.revokeObjectURL(url);}
  }
  function postImage(item,body){return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();item.xhr=xhr;xhr.open('POST','/api/attachments');xhr.timeout=90000;
    xhr.setRequestHeader('Authorization',`Bearer ${localStorage.getItem('control_token')}`);xhr.setRequestHeader('Content-Type','application/json');
    xhr.upload.onprogress=event=>{if(event.lengthComputable){item.progress=Math.round(event.loaded/event.total*100);item.state=item.progress===100?'processing':'uploading';const label=item.card?.querySelector('.upload-state');if(label)label.textContent=uploadLabel(item);}};
    xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300)throw Error(data.error||`Upload failed (${xhr.status})`);resolve(data);}catch(error){reject(error);}};
    xhr.onerror=()=>reject(Error('Connection interrupted. Tap Retry.'));xhr.ontimeout=()=>reject(Error('Upload timed out. Tap Retry.'));xhr.onabort=()=>reject(Error('Upload cancelled'));
    xhr.send(JSON.stringify(body));
  });}
  async function upload(item){
    if(item.inFlight||item.waiting||item.cancelled)return;
    if(activeUploads>=2){item.waiting=true;item.state='queued';uploadQueue.push(item);drawImages();notify();return;}
    activeUploads++;item.inFlight=true;item.state='preparing';drawImages();notify();
    try {
      const file=await prepareImage(item.file);if(item.cancelled)return;
      if(file.size>8*1024*1024)throw Error('Image is still larger than 8 MB. Choose a smaller image.');
      const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error('Could not read image'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});
      if(item.cancelled)return;item.state='uploading';item.progress=0;drawImages();
      const result=await postImage(item,{name:item.name,data:encoded});Object.assign(item,result.attachment,{state:'ready'});
      imageURLs.set(item.id,Promise.resolve(item.localURL));
    }catch(error){if(!item.cancelled){item.state='failed';item.error=error.message;showAttachmentError(`${item.name}: ${error.message}`);}}
    finally{activeUploads--;item.inFlight=false;item.xhr=null;drawImages();notify();let next;while((next=uploadQueue.shift())){next.waiting=false;if(!next.cancelled){upload(next);break;}}}
  }
  async function addFiles(files){for(const file of [...files]){if(draft.length>=4){showAttachmentError('Attach up to four images per message.');break;}if(file.size>25*1024*1024){showAttachmentError(`${file.name} is larger than 25 MB.`);continue;}if(file.type&&!file.type.startsWith('image/')){showAttachmentError('Choose image files.');continue;}const item={name:file.name||'Pasted image',file,state:'queued',localURL:URL.createObjectURL(file)};draft.push(item);upload(item);}drawImages();}
  function showAttachmentError(message){const box=document.querySelector('#sendError');if(box){box.textContent=message;box.hidden=false;}}
  fileInput.onchange=()=>{addFiles(fileInput.files);fileInput.value='';};
  document.querySelector('#prompt').addEventListener('paste',event=>{const images=[...event.clipboardData.items].filter(item=>item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);if(images.length){event.preventDefault();addFiles(images);}});
  const composer=document.querySelector('.composer');composer.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files')){event.preventDefault();composer.classList.add('dragging');}});composer.addEventListener('dragleave',()=>composer.classList.remove('dragging'));composer.addEventListener('drop',event=>{event.preventDefault();composer.classList.remove('dragging');addFiles(event.dataTransfer.files);});
  function clearImages(){draft.forEach(item=>{if(!item.id){item.cancelled=true;item.xhr?.abort();if(item.localURL)URL.revokeObjectURL(item.localURL);}});draft=[];drawImages();notify();}
  function hydrateImages(root){root.querySelectorAll('img[data-image-id]').forEach(img=>{imageURL(img.dataset.imageId,true).then(url=>{img.src=url;}).catch(()=>{img.alt='Image unavailable';});img.onclick=()=>{const group=[...(img.closest('.message-images')||img.parentElement).querySelectorAll('img[data-image-id]')].map(node=>({id:node.dataset.imageId,name:node.alt}));preview(img.dataset.imageId,img.alt,group);};});}
  window.workspaceFeatures={openFolders,loadModels,chooseClaude,snapshot:()=>({...settings(),attachments:draft.filter(item=>item.state==='ready').map(item=>item.id)}),hasPendingImages:()=>draft.some(item=>item.state!=='ready'),clearImages,hydrateImages,
    attachmentRecords:()=>draft.filter(item=>item.state==='ready').map(({id,name})=>({id,name})),
    restoreImages:(records)=>{if(!draft.length){draft=records.map(item=>({...item,state:'ready'}));drawImages();notify();}},
    setProvider:(value,config)=>{provider=value;if(config){preferences[provider]={model:config.model||'',effort:config.effort||''};localStorage.setItem('agent_model_preferences',JSON.stringify(preferences));}syncModel();},
    isAvailable:()=>capabilities?.[provider]?.available!==false};
  drawImages();
})();
