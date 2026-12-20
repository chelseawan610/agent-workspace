(function () {
  window.__enhancedUI = true;
  // Safari may restore :focus-visible to a summary after a dialog closes,
  // even when the entire interaction was a tap. Track real input modality.
  document.documentElement.dataset.sidebarInput='pointer';
  const pointerInput=()=>{document.documentElement.dataset.sidebarInput='pointer';};
  document.addEventListener('pointerdown',pointerInput,true);
  document.addEventListener('touchstart',pointerInput,{capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))document.documentElement.dataset.sidebarInput='keyboard';
  },true);
  const promptInput = document.querySelector("#prompt");
  promptInput.autocomplete="off";
  function installMessageResizeAnchor(messages) {
    if(!messages||typeof ResizeObserver==='undefined')return;
    let height=messages.clientHeight;
    let top=messages.scrollTop;
    let follow=messages.scrollHeight-top-height<80;
    // Keyboard/composer layout can emit scroll events before ResizeObserver.
    // Only intentional scrolling at the known height changes follow mode.
    messages.addEventListener('scroll',()=>{
      if(messages.clientHeight!==height)return;
      top=messages.scrollTop;
      follow=messages.scrollHeight-top-height<80;
    },{passive:true});
    const observer=new ResizeObserver(()=>{
      const nextHeight=messages.clientHeight;
      if(nextHeight===height)return;
      messages.scrollTop=follow?messages.scrollHeight:top;
      height=nextHeight;
      top=messages.scrollTop;
    });
    observer.observe(messages);
  }
  installMessageResizeAnchor(document.querySelector('#messages'));
  function installMessageTextSelection(messages) {
    if(!messages)return;
    messages.addEventListener('dblclick',event=>{
      if(event.button!==0||event.target.closest('a,button,input,textarea,select,summary'))return;
      const block=event.target.closest('.bubble.user,.final-answer p,.final-answer li,.final-answer blockquote,.final-answer pre,.activity-update p,.activity-update li,.activity-update blockquote,.tool-body pre,.run-warning,.stopped-notice');
      if(!block)return;
      const selection=window.getSelection?.();if(!selection)return;
      const range=document.createRange();range.selectNodeContents(block);
      selection.removeAllRanges();selection.addRange(range);
    });
  }
  function captureMessageSelection(messages) {
    const selection=window.getSelection?.();
    if(!selection||selection.isCollapsed||!selection.rangeCount||!messages.contains(selection.anchorNode)||!messages.contains(selection.focusNode))return null;
    const element=node=>node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
    const anchorRoot=element(selection.anchorNode)?.closest('[data-message-key]'),focusRoot=element(selection.focusNode)?.closest('[data-message-key]');
    if(!anchorRoot||anchorRoot!==focusRoot)return null;
    const offset=(node,index)=>{const range=document.createRange();range.selectNodeContents(anchorRoot);range.setEnd(node,index);return range.toString().length;};
    try{return {key:anchorRoot.dataset.messageKey,start:Math.min(offset(selection.anchorNode,selection.anchorOffset),offset(selection.focusNode,selection.focusOffset)),end:Math.max(offset(selection.anchorNode,selection.anchorOffset),offset(selection.focusNode,selection.focusOffset))};}
    catch(_){return null;}
  }
  function restoreMessageSelection(messages,saved) {
    if(!saved)return;
    const root=[...messages.children].find(node=>node.dataset.messageKey===saved.key);if(!root)return;
    const position=value=>{
      const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node,remaining=value,last=null;
      while((node=walker.nextNode())){last=node;if(remaining<=node.data.length)return [node,remaining];remaining-=node.data.length;}
      return last?[last,last.data.length]:[root,0];
    };
    try{const range=document.createRange(),selection=window.getSelection(),start=position(saved.start),end=position(saved.end);range.setStart(...start);range.setEnd(...end);selection.removeAllRanges();selection.addRange(range);}catch(_){}
  }
  installMessageTextSelection(document.querySelector('#messages'));
  const resizeComposer = () => {
    promptInput.style.height = "34px";
    const limit = Math.max(34, Math.min(140, (window.visualViewport?.height || window.innerHeight) * .25));
    const height = Math.min(limit, Math.max(34, promptInput.scrollHeight));
    promptInput.style.height = `${height}px`;
    promptInput.style.overflowY = promptInput.scrollHeight > height ? "auto" : "hidden";
  };
  promptInput.addEventListener("input", resizeComposer);
  // Follow the visible area when Safari's toolbar or software keyboard changes it.
  let restingViewportHeight = window.visualViewport?.height || window.innerHeight;
  const fitViewport = () => {
    const viewport = window.visualViewport;
    if (viewport && Math.abs(viewport.scale - 1) > 0.05) return;
    const height = viewport?.height || window.innerHeight;
    const editing = document.activeElement?.matches("input,textarea,[contenteditable=true]");
    const keyboardOpen = Boolean((editing || document.documentElement.dataset.keyboardOpen === 'true') && Math.max(restingViewportHeight, window.innerHeight) - height > 120);
    // A focusout can precede keyboard dismissal; do not learn its reduced height.
    if (!editing && height >= restingViewportHeight - 120) restingViewportHeight = height;
    document.documentElement.dataset.keyboardOpen = String(keyboardOpen);
    document.documentElement.style.setProperty("--viewport-height", `${height}px`);
    document.documentElement.style.setProperty("--viewport-top", `${viewport?.offsetTop || 0}px`);
    if(editing)resizeComposer();
  };
  window.visualViewport?.addEventListener("resize", fitViewport);
  window.visualViewport?.addEventListener("scroll", fitViewport);
  window.addEventListener("resize", fitViewport);
  document.addEventListener("focusin", fitViewport);
  document.addEventListener("focusout", () => requestAnimationFrame(fitViewport));
  window.addEventListener("orientationchange", () => { restingViewportHeight = 0; });
  fitViewport();
  const sidebar = document.querySelector("#sidebar");
  const collapse = document.querySelector("#collapse");
  const top = document.querySelector(".top");
  if (sidebar && top && !document.querySelector("#sidebarToggle")) {
    const heading = top.firstElementChild;
    const toggle = document.createElement("button");
    toggle.id = "sidebarToggle";
    toggle.type = "button";
    toggle.title = "Collapse sidebar";
    toggle.setAttribute("aria-label", "Collapse sidebar");
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>';
    const backdrop = document.createElement("button");
    backdrop.id = "sidebarBackdrop";
    backdrop.setAttribute("aria-label", "Close sidebar");
    backdrop.hidden = true;
    const app=document.querySelector(".app");
    app.appendChild(backdrop);
    heading?.classList.add("top-left");
    heading?.prepend(toggle);
    const sidebarMedia=window.matchMedia("(max-width: 720px)");
    const setSidebar = (open) => {
      if (sidebarMedia.matches) {
        sidebar.classList.remove("collapsed");
        app.classList.remove("sidebar-hidden");
        backdrop.hidden = false;
        sidebar.classList.toggle("open", open);
        backdrop.classList.toggle("open", open);
        backdrop.tabIndex = open ? 0 : -1;
        backdrop.setAttribute("aria-hidden", String(!open));
        toggle.title = open ? "Close sidebar" : "Open sidebar";
        toggle.setAttribute("aria-label", toggle.title);
      } else {
        sidebar.classList.remove("open", "dragging");
        sidebar.classList.toggle("collapsed", !open);
        app.classList.toggle("sidebar-hidden", !open);
        backdrop.classList.remove("open", "dragging");
        backdrop.hidden = true;
        toggle.title = open ? "Collapse sidebar" : "Expand sidebar";
        toggle.setAttribute("aria-label", toggle.title);
      }
      toggle.setAttribute("aria-expanded", String(open));
    };
    window.closeTaskSidebar = () => { if (sidebarMedia.matches) setSidebar(false); };
    backdrop.onclick = () => setSidebar(false);
    toggle.onclick = () => {
      const open = sidebarMedia.matches
        ? !sidebar.classList.contains("open")
        : sidebar.classList.contains("collapsed");
      setSidebar(open);
    };
    collapse?.remove();
    installSidebarSwipe(sidebar, backdrop, setSidebar);
    document.querySelector(".main")?.addEventListener("click", (event) => {
      if (sidebarMedia.matches && sidebar.classList.contains("open") && !event.target.closest("#sidebarToggle")) {
        setSidebar(false);
      }
    });
    sidebarMedia.addEventListener?.('change',event=>setSidebar(!event.matches));
    setSidebar(!sidebarMedia.matches);
  }
  document.querySelector("#mobileMenu")?.remove();
  installTaskScrollbar();
  installMessageScrollbar();
  function installScrollRail(list,{regionClass,railClass,label,minThumb=28,observeAttributes=false}) {
    if(!list||list.closest(`.${regionClass}`))return;
    const region=document.createElement('div');region.className=regionClass;
    list.before(region);region.append(list);
    const rail=document.createElement('div');rail.className=railClass;
    rail.tabIndex=0;rail.setAttribute('role','scrollbar');rail.setAttribute('aria-label',label);
    rail.setAttribute('aria-controls',list.id);rail.setAttribute('aria-orientation','vertical');
    rail.innerHTML='<span class="scroll-thumb"></span>';region.append(rail);
    const thumb=rail.firstElementChild;
    let drag=null;
    const update=()=>{
      const max=list.scrollHeight-list.clientHeight;rail.hidden=max<=1;
      if(max<=1)return;
      const height=Math.min(rail.clientHeight,Math.max(minThumb,rail.clientHeight*list.clientHeight/list.scrollHeight));
      thumb.style.height=`${height}px`;thumb.style.transform=`translateY(${(rail.clientHeight-height)*list.scrollTop/max}px)`;
      rail.setAttribute('aria-valuemin','0');rail.setAttribute('aria-valuemax',String(Math.round(max)));
      rail.setAttribute('aria-valuenow',String(Math.round(list.scrollTop)));
    };
    list.addEventListener('scroll',update,{passive:true});
    new ResizeObserver(update).observe(region);
    const mutationOptions={childList:true,subtree:true};
    if(observeAttributes)Object.assign(mutationOptions,{attributes:true,attributeFilter:['open']});
    new MutationObserver(update).observe(list,mutationOptions);
    rail.onpointerdown=event=>{
      event.preventDefault();event.stopPropagation();
      const travel=rail.clientHeight-thumb.offsetHeight,max=list.scrollHeight-list.clientHeight;
      if(event.target!==thumb)list.scrollTop=Math.max(0,Math.min(max,(event.clientY-rail.getBoundingClientRect().top-thumb.offsetHeight/2)*max/Math.max(1,travel)));
      drag={y:event.clientY,scroll:list.scrollTop,ratio:max/Math.max(1,travel)};
      rail.setPointerCapture(event.pointerId);rail.classList.add('dragging');update();
    };
    rail.onpointermove=event=>{if(drag){list.scrollTop=drag.scroll+(event.clientY-drag.y)*drag.ratio;update();}};
    rail.onpointerup=rail.onpointercancel=rail.onlostpointercapture=()=>{drag=null;rail.classList.remove('dragging');};
    rail.onkeydown=event=>{
      const deltas={ArrowDown:48,ArrowUp:-48,PageDown:list.clientHeight*.8,PageUp:-list.clientHeight*.8,Home:-list.scrollHeight,End:list.scrollHeight};
      if(event.key in deltas){event.preventDefault();list.scrollTop+=deltas[event.key];update();}
    };
    requestAnimationFrame(update);
    return {rail,update};
  }
  function installTaskScrollbar() {
    const list=document.querySelector('#tasks');
    installScrollRail(list,{regionClass:'task-scroll-region',railClass:'task-scroll-rail',label:'Scroll chats and projects',observeAttributes:true});
  }
  function installMessageScrollbar() {
    const messages=document.querySelector('#messages');
    installScrollRail(messages,{regionClass:'message-scroll-region',railClass:'message-scroll-rail',label:'Scroll conversation',minThumb:44,observeAttributes:true});
  }
  function installSidebarSwipe(panel, backdrop, setOpen) {
    let gesture = null, ignoreClickUntil = 0;
    const clearDrag = () => {
      panel.style.removeProperty('transform'); panel.style.removeProperty('visibility');
      panel.style.removeProperty('transition'); backdrop.style.removeProperty('opacity');
      panel.classList.remove('dragging'); backdrop.classList.remove('dragging');
    };
    document.addEventListener('touchstart', event => {
      if (event.touches.length !== 1 || !window.matchMedia('(max-width:720px)').matches || document.querySelector('dialog[open]')) return;
      const touch = event.touches[0], opened = panel.classList.contains('open');
      if (event.target.closest('input,textarea,select,[contenteditable=true],.task-scroll-rail,.message-scroll-rail')) return;
      if (!opened && touch.clientX > 28) return;
      gesture = {x:touch.clientX,y:touch.clientY,opened,width:panel.getBoundingClientRect().width,claimed:false,dx:0};
    }, {passive:true});
    document.addEventListener('touchmove', event => {
      if (!gesture) return;
      if (event.touches.length !== 1) { finish(true); return; }
      const dx=event.touches[0].clientX-gesture.x, dy=event.touches[0].clientY-gesture.y;
      if (!gesture.claimed) {
        if (Math.abs(dy)>12 && Math.abs(dy)>=Math.abs(dx)) {gesture=null;return;}
        if (Math.abs(dx)<12 || Math.abs(dx)<Math.abs(dy)*1.4) return;
        if ((!gesture.opened && dx<0) || (gesture.opened && dx>0)) {gesture=null;return;}
        gesture.claimed=true;panel.classList.add('dragging');backdrop.classList.add('dragging');
      }
      event.preventDefault(); gesture.dx=dx;
      const visible=Math.max(0,Math.min(gesture.width,(gesture.opened?gesture.width:0)+dx));
      panel.style.transition='none'; panel.style.visibility='visible';
      panel.style.transform=`translateX(${visible-gesture.width}px)`;
      backdrop.hidden=false; backdrop.style.opacity=String(visible/gesture.width);
    }, {passive:false});
    const finish = cancelled => {
      if (!gesture) return;
      const current=gesture; gesture=null;
      if (!current.claimed) return;
      const changed=!cancelled && Math.abs(current.dx)>=Math.min(80,current.width*.25);
      setOpen(changed?!current.opened:current.opened);
      // Keep the finger's last transform as the transition start, then settle to
      // the class-based position on the next frame so there is no snap-back.
      panel.getBoundingClientRect();
      (window.requestAnimationFrame||((callback)=>callback()))(clearDrag);
      ignoreClickUntil=Date.now()+350;
    };
    document.addEventListener('touchend',()=>finish(false),{passive:true});
    document.addEventListener('touchcancel',()=>finish(true),{passive:true});
    document.addEventListener('click',event=>{
      if(Date.now()<ignoreClickUntil){event.preventDefault();event.stopImmediatePropagation();}
    },true);
  }
  const providerIcons = {
    codex: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 5-5 5 5 5m6-10 5 5-5 5m-2-12-2 14"/></svg>',
    claude: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M10 2v16M2 10h16M4.3 4.3l11.4 11.4M4.3 15.7 15.7 4.3M6.9 2.6l6.2 14.8M2.6 13.1l14.8-6.2"/></svg>',
  };
  for (const provider of ["codex", "claude"]) {
    const button = document.querySelector(`#${provider}`);
    const name = provider === "claude" ? "Claude" : "Codex";
    button.innerHTML = `${providerIcons[provider]}<span>${name}</span>`;
    button.title = `Use ${name} for the next reply`;
  }
  const setProvider = (provider,config) => {
    const selected = provider === "claude" ? "claude" : "codex";
    for (const name of ["codex", "claude"]) {
      const button = document.querySelector(`#${name}`);
      button.classList.toggle("active", name === selected);
      button.setAttribute("aria-pressed", String(name === selected));
    }
    const name = selected === "claude" ? "Claude" : "Codex";
    document.querySelector("#prompt").placeholder = `Message ${name}…`;
    document.querySelector("#prompt").setAttribute("aria-label", `Message ${name}`);
    document.querySelector("#send").title = `Send to ${name}`;
    window.workspaceFeatures?.setProvider(selected,config);
    if (document.querySelector('#steer')) updateSendState();
  };
  function selectAgent(name){
    setProvider(name);
    persistComposerDrafts();
    sendError.hidden=true;
  }
  document.querySelector("#codex")?.addEventListener("click", () => selectAgent("codex"));
  document.querySelector("#claude")?.addEventListener("click", async () => {
    const key=activeDraftKey;
    if (await window.workspaceFeatures?.chooseClaude() && activeDraftKey===key && !document.querySelector('#claude').disabled) selectAgent('claude');
  });
  setProvider("codex");
  const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
  // Full Markdown parsing with raw HTML disabled; assets are served locally.
  function markdown(text) {
    return window.chatPresentation.markdown(text);
  }
  const cacheScope=()=>{let hash=2166136261;for(const char of localStorage.getItem('control_token')||'')hash=Math.imul(hash^char.charCodeAt(0),16777619);return hash>>>0;};
  const draftPrefix='composer.v2.'+cacheScope()+'.';
  const draftLocation=draftPrefix+'location';
  const draftStorageKey=key=>draftPrefix+'draft.'+key;
  const composerDrafts=new Map();
  // A brand-new chat has no permanent ID until the first request returns.
  const pendingDraftOrigins=new Map();
  const hasContent=draft=>Boolean(draft.text||draft.attachments.length||draft.editing);
  const blankDraft=()=>({text:'',attachments:[]});
  const editBar=document.createElement('div');
  editBar.className='edit-bar';editBar.hidden=true;
  editBar.innerHTML='<span role="status">Editing</span><button type="button">Cancel</button>';
  document.querySelector('.composer').prepend(editBar);
  const readLocation=()=>sessionStorage.getItem(draftLocation)||localStorage.getItem(draftLocation);
  const initialLocation=readLocation();
  let activeDraftKey=initialLocation||sessionStorage.getItem('selected_job')||'new:general';
  let selectedJobId=activeDraftKey.startsWith('new:')?'':activeDraftKey;

  const rememberLocation=()=>{
    const key=pendingDraftOrigins.get(activeDraftKey)||activeDraftKey;
    if(key.startsWith('pending-'))return;
    try{
      sessionStorage.setItem(draftLocation,key);
      localStorage.setItem(draftLocation,key);
    }catch(_){draftWarning();}
  };
  function draftWarning(){
    mutationError('Draft could not be saved on this device. Keep this tab open or copy your text.');
  }
  // Save references to completed uploads only. File objects, blob URLs, and
  // in-flight requests must stay in memory, even when switching conversations.
  function storedDraft(draft){
    const attachments=draft.attachments.filter(item=>item.id&&item.state==='ready')
      .map(({id,name,kind,mime,size})=>({id,name,kind,mime,size,state:'ready'}));
    const saved={text:draft.text,attachments,agent:draft.agent};
    if(draft.editing){
      saved.editing=draft.editing;
      saved.previous=storedDraft(draft.previous);
    }
    return saved;
  }
  function readDraft(key){
    if(composerDrafts.has(key))return composerDrafts.get(key);
    let draft=blankDraft();
    try{
      const saved=JSON.parse(localStorage.getItem(draftStorageKey(key))||'null');
      if(typeof saved?.text==='string'&&Array.isArray(saved.attachments))draft=saved;
    }catch(_){}
    composerDrafts.set(key,draft);
    return draft;
  }
  function writeDraft(key,draft){
    composerDrafts.set(key,draft);
    const saved=storedDraft(draft);
    // If the tab is evicted mid-send, recover new typing in the project's
    // new-chat composer. Never overwrite a separate draft opened there.
    const origin=pendingDraftOrigins.get(key);
    if(origin&&hasContent(readDraft(origin)))return;
    const name=draftStorageKey(origin||key);
    const save=()=>{
      if(hasContent(saved))localStorage.setItem(name,JSON.stringify(saved));
      else localStorage.removeItem(name);
    };
    try{save();}catch(_){
      // Prefer an unsent message to the replaceable chat history cache.
      try{localStorage.removeItem('workspace_snapshot');save();}catch(_){draftWarning();}
    }
  }
  function discardDraft(key){
    composerDrafts.delete(key);
    localStorage.removeItem(draftStorageKey(key));
  }
  function selectedAgent(){
    const {model,effort}=window.workspaceFeatures.snapshot();
    return {provider:document.querySelector('#claude').classList.contains('active')?'claude':'codex',model,effort};
  }
  function restoreAgent(draft,job){
    const agent=draft.agent||job;
    if(job?.mac_thread||job?.state==='mac_busy')setProvider('codex',agent?.provider==='codex'?agent:job);
    else if(agent?.provider)setProvider(agent.provider,agent);
  }
  function persistComposerDrafts(){
    const draft=readDraft(activeDraftKey);
    draft.text=promptInput.value;
    draft.agent=selectedAgent();
    draft.attachments=window.workspaceFeatures.draftItems();
    writeDraft(activeDraftKey,draft);
    rememberLocation();
  }
  function displayDraft(key,draft){
    activeDraftKey=key;
    composerDrafts.set(key,draft);
    promptInput.value=draft.text;
    editBar.hidden=!draft.editing;
    window.workspaceFeatures.swapDraft(draft.attachments);
    restoreAgent(draft,latestJobs.find(job=>job.id===key));
    resizeComposer();
  }
  function switchComposerDraft(key){
    if(key===activeDraftKey)return;
    displayDraft(key,readDraft(key));
    rememberLocation();updateSendState();
  }
  function beginEdit(turn){
    const current=readDraft(activeDraftKey);
    if(current.editing||isSubmitting())return;
    sendError.hidden=true;
    current.agent=selectedAgent();
    const edited={agent:turn.provider?{provider:turn.provider,model:turn.model,effort:turn.effort}:current.agent,text:turn.prompt||'',attachments:(turn.attachments||[]).map(a=>({...a,state:'ready'})),
      editing:turn.id,previous:current};
    displayDraft(activeDraftKey,edited);
    persistComposerDrafts();updateSendState();
    promptInput.focus({preventScroll:true});
    promptInput.setSelectionRange(promptInput.value.length,promptInput.value.length);
  }
  editBar.querySelector('button').onclick=()=>{
    const old=readDraft(activeDraftKey).previous;
    if(!old)return;
    sendError.hidden=true;
    window.workspaceFeatures.clearImages();
    displayDraft(activeDraftKey,old);persistComposerDrafts();updateSendState();
    promptInput.focus({preventScroll:true});
  };
  // Keep the outgoing draft on disk until the server confirms. New typing
  // during the request goes to a separate, live composer buffer.
  function takeDraft(localId){
    const key=activeDraftKey;
    const original=readDraft(key);
    original.agent=selectedAgent();
    const next=original.previous||{...blankDraft(),agent:original.agent};
    if(key!==localId){
      pendingDraftOrigins.set(localId,key);
      composerDrafts.set(key,blankDraft());
    }
    displayDraft(localId,next);
    updateSendState();
    return {key,original};
  }
  function settleDraft(outgoing,localId,target,success){
    const next=readDraft(localId);
    pendingDraftOrigins.delete(localId);
    if(localId!==target)discardDraft(localId);
    if(outgoing.key!==localId){
      if(hasContent(readDraft(outgoing.key))){
        if(!success)return;
      }else if(success)discardDraft(outgoing.key);
    }
    if(activeDraftKey===localId){activeDraftKey=target;rememberLocation();}
    if(success){writeDraft(target,next);return;}
    // Keep both texts if a second message was typed before the failure.
    // Cancel or a successful retry returns to the newer draft.
    const restored=hasContent(next)&&next!==outgoing.original.previous
      ? {...outgoing.original,editing:'retry',previous:next} : outgoing.original;
    writeDraft(target,restored);
    if(activeDraftKey===target)displayDraft(target,restored);
  }
  function remapProjectDrafts(remap){
    const prefix=draftStorageKey('new:');
    const keys=new Set([...composerDrafts.keys(),...Object.keys(localStorage)
      .filter(k=>k.startsWith(prefix)).map(k=>k.slice(draftStorageKey('').length))]);
    for(const key of keys){
      if(!key.startsWith('new:'))continue;
      const target='new:'+remap(key.slice(4));
      if(target===key)continue;
      writeDraft(target,readDraft(key));discardDraft(key);
      if(activeDraftKey===key){activeDraftKey=target;rememberLocation();}
    }
  }
  function initDrafts(){
    try{
      // Migrate drafts saved by the previous version of this tab.
      const legacy=JSON.parse(sessionStorage.getItem('conversation_drafts')||'{}');
      for(const [key,text] of Object.entries(legacy)){
        if(typeof text==='string'&&text&&!localStorage.getItem(draftStorageKey(key)))writeDraft(key,{text,attachments:[]});
      }
      const images=JSON.parse(sessionStorage.getItem('image_draft')||'[]');
      const current=readDraft(activeDraftKey);
      if(!initialLocation&&images.length&&!current.attachments.length){
        current.attachments=images.filter(i=>/^[a-f0-9]{32}$/.test(i.id)).slice(0,4).map(i=>({...i,state:'ready'}));
        writeDraft(activeDraftKey,current);
      }
      sessionStorage.removeItem('image_draft');
      sessionStorage.removeItem('conversation_drafts');
      sessionStorage.removeItem('selected_job');
    }catch(_){}
    if(activeDraftKey.startsWith('new:'))selectWorkspace(activeDraftKey.slice(4));
    displayDraft(activeDraftKey,readDraft(activeDraftKey));
    rememberLocation();updateSendState();
    promptInput.addEventListener('input',persistComposerDrafts);
    document.addEventListener('attachments-changed',persistComposerDrafts);
    document.addEventListener('model-changed',persistComposerDrafts);
    document.addEventListener('upload-finished',event=>{
      for(const [key,draft] of composerDrafts){
        if((key!==activeDraftKey&&draft.attachments.includes(event.detail))||
           draft.previous?.attachments.includes(event.detail))writeDraft(key,draft);
      }
    });
    const flush=()=>{
      if(promptInput.value!==readDraft(activeDraftKey).text)persistComposerDrafts();
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();});
    window.addEventListener('pagehide',flush);
  }
  const pendingSubmissions = new Map();
  const pendingGuidance = new Map();
  let conversationMutationEpoch = 0;
  const messageKeys = new Map();
  const deletedChatIds = new Set();
  const confirmedDeletedChatIds = new Set();
  const removingProjects = new Set();
  const pendingChatPins = new Map();
  const visibleJobs = jobs => jobs.filter(job=>!deletedChatIds.has(job.id)).map(job=>pendingChatPins.has(job.id)?{...job,pinned_at:pendingChatPins.get(job.id)}:job);
  const chatPinIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6m-5 0v6l-3 4v3h10v-3l-3-4V3M12 16v5"/></svg>';
  const messageKey = turn => messageKeys.get(turn.id) || turn.id;
  const attachmentMarkup = record => record.kind === 'file'
    ? `<div class="message-file"><button type="button" class="message-file-download" data-file-id="${escapeHtml(record.id)}" data-file-name="${escapeHtml(record.name)}" title="Download ${escapeHtml(record.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v5h4M9 12h6M9 16h6"/></svg><span>${escapeHtml(record.name)}</span></button><button type="button" class="message-file-preview" data-file-id="${escapeHtml(record.id)}" data-file-name="${escapeHtml(record.name)}">Preview</button></div>`
    : `<img data-image-id="${escapeHtml(record.id)}" alt="${escapeHtml(record.name)}" width="96" height="96">`;
  function userBubble(turn) {
    const images=(turn.attachments||[]).map(attachmentMarkup).join('');
    return `<div class="bubble user" data-message-key="${escapeHtml(messageKey(turn))}:user">${images?`<div class="message-images">${images}</div>`:''}${escapeHtml(turn.prompt)}</div>`;
  }
  function editButton(turn){
    return `<button type="button" data-edit-message="${escapeHtml(turn.id)}" aria-label="Edit message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>Edit</button>`;
  }
  function editAction(turn){
    return `<div class="message-edit" data-message-key="${escapeHtml(turn.id)}:edit">${editButton(turn)}</div>`;
  }
  function stoppedNotice(turn,job){
    const text=turn.started_at?'Stopped':'Cancelled';
    const edit=turn.id&&turn.prompt&&!job.mac_notice?editButton(turn):'';
    return `<div class="stopped-notice" data-message-key="${escapeHtml(turn.id)}:stopped"><span role="status">${text}</span>${edit}</div>`;
  }
  document.querySelector('#messages').addEventListener('click',event=>{
    const button=event.target.closest('[data-edit-message]');
    if(!button||button.disabled)return;
    const job=latestJobs.find(item=>item.id===selectedJobId);
    const turn=job?.turns?.find(item=>item.id===button.dataset.editMessage);
    if(turn&&!job.mac_notice&&!turn.local_pending)beginEdit(turn);
  });
  function pendingBubble(turn) {
    return `<div class="pending-reply" role="status" data-message-key="${escapeHtml(messageKey(turn))}:pending">${turn.state==='failed'?'<span class="pending-failed">Unconfirmed</span>':'<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>Sending…</span>'}</div>`;
  }
  function showOutgoing(job, turn) {
    // This fast path only inserts the new bubble; it never reparses previous replies.
    const messages=document.querySelector('#messages');
    if(messages.dataset.job!==job.id)messages.replaceChildren();
    const template=document.createElement('template');template.innerHTML=userBubble(turn)+pendingBubble(turn);
    const nodes=[...template.content.children];
    for(const node of nodes){node.__renderSource=node.outerHTML;messages.append(node);}
    messages.dataset.job=job.id;
    window.workspaceFeatures?.hydrateImages(nodes[0]);
    messages.scrollTop=messages.scrollHeight;
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      nodes[0].animate([{opacity:.4,transform:'translateY(16px) scale(.985)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:260,easing:'cubic-bezier(.2,.8,.2,1)'});
      nodes[1].animate([{opacity:0},{opacity:1}],{duration:200,delay:70,fill:'backwards'});
    }
    document.querySelector('#chatTitle').textContent=job.title||'Chat';
    const meta=document.querySelector('#chatMeta');meta.textContent=job.state==='running'?'Running':'Sending';meta.className=`meta state-tag ${job.state==='running'?'running':'queued'}`;
    requestAnimationFrame(()=>{if(selectedJobId===job.id)messages.scrollTop=messages.scrollHeight;});
  }
  function afterMessagePaint() {
    return new Promise(resolve=>{
      // Let the browser paint the local message before costly history/sidebar updates.
      const fallback=setTimeout(resolve,100);
      requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(fallback);resolve();},0));
    });
  }
  let lastJobsSignature = "";
  let lastMessageSignature = "";
  let serverClockOffset = 0;
  let lastSuccessfulPoll = 0;
  let activitySyncPending = false;
  const activityPreferences = new Map();
  function parsedItems(turn) {
    const items = [], positions = new Map(), errors = new Set();
    for (const line of String(turn.output || "").split("\n")) {
      try {
        const event = JSON.parse(line);
        const item = event.item || (["error", "turn.failed"].includes(event.type) ? {type:"error", message:event.message || event.error?.message || "Agent failed"} : null);
        if (!item?.type || item.type === "reasoning") continue;
        if (item.type === "error") { if (errors.has(item.message)) continue; errors.add(item.message); }
        if (item.id && positions.has(item.id)) items[positions.get(item.id)] = item;
        else { if (item.id) positions.set(item.id, items.length); items.push(item); }
      } catch (_) {}
    }
    return items;
  }
  function toolName(item) {
    if (item.type === "command_execution") return "Terminal";
    if (item.type === "file_change") return "File changes";
    if (item.type === "web_search") return "Web search";
    if (item.type === "todo_list") return "Plan";
    if (item.type === "error") return "Notice";
    return item.tool || item.name || item.type.replaceAll("_", " ");
  }
  function failureMessage(turn,items) {
    const raw=String(turn.output||'').split('\n').filter(line=>{try{JSON.parse(line);return false;}catch{return Boolean(line.trim());}}).slice(-3).join(' ');
    const error=turn.error?.message||items.filter(item=>item.type==='error').at(-1)?.message||raw;
    if(turn.error?.kind==='delivery')return 'Unconfirmed';
    if(/already has an active writer/i.test(error))return 'Not sent';
    if(/NoneType.*str|unsupported operand type/.test(error))return 'Connector error';
    if(/\b429\b|rate.?limit|too many requests/i.test(error))return 'Rate limited';
    if(/\b401\b|unauthorized|authentication/i.test(error))return 'Sign-in required';
    if(/timed out/i.test(error))return 'Timed out';
    if(/service restarted/i.test(error))return 'Interrupted';
    return 'Failed';
  }
  function stepForTurn(turn) {
    if (turn.state==='mac_busy'||(turn.desktop_message_id&&turn.state==='running')) return 'On Mac';
    if (turn.stop_requested && turn.state === 'running') return 'Stopping…';
    if (turn.state === 'stopped') return 'Stopped';
    if (turn.state === "queued") return turn.desktop_message_id?'Queued on Mac':'Queued';
    if (turn.state === "succeeded") return "Completed";
    if (turn.state === "failed") return failureMessage(turn,parsedItems(turn));
    const items = parsedItems(turn);
    const active = items.findLast((item) => ["in_progress", "running"].includes(item.status));
    if (active) return `Running ${toolName(active)}`;
    return items.at(-1)?.type === "agent_message" ? "Writing reply" : items.length ? "Processing results" : "Waiting for agent";
  }
  function duration(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2,"0")}s`;
  }
  function toolDetails(item) {
    const value = (data) => typeof data === "string" ? data : JSON.stringify(data, null, 2);
    const section = (label, data) => data == null || data === "" ? "" : `<div class="tool-section">${escapeHtml(label)}</div><pre>${escapeHtml(value(data))}</pre>`;
    if (item.type === "command_execution") return section("Command", item.command) + section("Result", item.aggregated_output || item.output) + (item.exit_code != null ? `<div class="tool-section">Exit code ${escapeHtml(item.exit_code)}</div>` : "");
    if (["mcp_tool_call", "tool_call"].includes(item.type)) return section("Tool", [item.server, item.tool || item.name].filter(Boolean).join(" / ")) + section("Arguments", item.arguments || item.input) + section("Result", item.result || item.output) + section("Error", item.error);
    if (item.type === "file_change" && Array.isArray(item.changes)) return item.changes.map((change) => section(`${change.kind || "Modified"} · ${change.path || "File"}`, change.diff || change.patch || "No patch content was provided by the agent.")).join("");
    if (item.type === "web_search") return section("Search", item.query) + section("Results", item.results || item.result);
    if (item.type === "todo_list" && Array.isArray(item.items)) return `<ul>${item.items.map((step) => `<li>${step.completed ? "✓ " : "○ "}${escapeHtml(step.text)}</li>`).join("")}</ul>`;
    if (item.type === "error") return section("Notice", item.message);
    return section("Details", item);
  }
  function updateActivityClocks() {
    document.querySelectorAll(".activity").forEach((node) => {
      const active = ["running", "queued"].includes(node.dataset.state);
      const started = Date.parse(node.dataset.started), finished = Date.parse(node.dataset.finished);
      const now = Date.now() + serverClockOffset;
      const disconnected = !lastSuccessfulPoll || Date.now() - lastSuccessfulPoll > 7000;
      const uncertain = active && (activitySyncPending || disconnected || document.hidden);
      const observed = lastSuccessfulPoll ? lastSuccessfulPoll + serverClockOffset : started;
      node.querySelector(".activity-clock").textContent = Number.isFinite(started) && (active || Number.isFinite(finished)) ? duration((active ? (uncertain ? observed : now) : finished) - started) : "";
      if (!active) return;
      node.querySelector(".activity-label").textContent = activitySyncPending ? "Syncing…" : disconnected ? "Reconnecting…" : node.dataset.step;
    });
  }
  setInterval(updateActivityClocks, 1000);
  window.renderMessages = (job) => {
    const messages = document.querySelector("#messages");
    if (!messages || !job) return;
    const turns = job.turns?.length ? job.turns : [job];
    const guidancePending=pendingGuidance.get(job.id);
    const signature = JSON.stringify([job.id, job.title, job.state, job.mac_notice, turns, guidancePending]);
    if (signature === lastMessageSignature) return;
    const sameJob = messages.dataset.job === job.id;
    const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 80;
    const previousScroll = messages.scrollTop;
    const savedSelection=captureMessageSelection(messages);
    const expanded = new Set([...messages.querySelectorAll("details[open]")].map((node) => node.dataset.key));
    lastMessageSignature = signature;
    const parts = [];
    for (const [turnIndex, turn] of turns.entries()) {
    if(job.mac_notice&&!job.turns?.length)break;
    parts.push(userBubble({...turn,id:turn.id||String(turnIndex)}));
    if(!turn.local_pending&&turn.prompt&&turn.id&&!job.mac_notice&&
       (turn.state==='failed'||(turnIndex===turns.length-1&&turn.state==='succeeded'))){
      parts.push(editAction(turn));
    }
    if (turn.local_pending) {
      parts.push(pendingBubble(turn));
      continue;
    }
    const guidance = [...(turn.steers || [])];
    if (guidancePending?.turnId === turn.id) guidance.push(guidancePending);
    for (const message of guidance) {
      const pictures=(message.attachments||[]).map(attachmentMarkup).join('');
      parts.push(`<div class="bubble user guidance-message" data-message-key="${escapeHtml(message.id)}:guidance">${pictures?`<div class="message-images">${pictures}</div>`:''}${escapeHtml(message.prompt)}<small>${message.pending?'Sending guidance…':'Guidance sent to this turn'}</small></div>`);
    }
    if(turn.state==='stopped'&&!turn.started_at){
      parts.push(stoppedNotice(turn,job));
      continue;
    }
    if (turn.state === 'queued') {
      parts.push(`<div class="queued-message" role="status" data-message-key="${escapeHtml(turn.id)}:queued"><i></i>${turn.cancelling?'Cancelling…':stepForTurn(turn)}</div>`);
      continue;
    }
    const items = parsedItems(turn);
    const state = turn.state || job.state;
    const active = ["running", "queued"].includes(state);
    const {final:lastReply} = window.chatPresentation.splitResponse(items,state);
    const key = `${turn.id || turnIndex}:activity`;
    const identity=`<article class="assistant-turn" data-message-key="${escapeHtml(turn.id||turnIndex)}:assistant" data-state="${escapeHtml(state)}"><header class="assistant-identity"><span class="assistant-avatar ${turn.provider==='claude'?'claude':'codex'}">${providerIcons[turn.provider]||providerIcons.codex||''}</span><span>${turn.provider==='claude'?'Claude':'Codex'}</span>${turn.model?`<span class="model-used" title="${escapeHtml(turn.model)}">${escapeHtml(turn.model)}${turn.effort?` · ${escapeHtml(turn.effort)}`:''}</span>`:''}</header>`;
    const tools = items.filter((item) => !["agent_message", "error"].includes(item.type));
    const activity = [];
    for (const [index, item] of items.entries()) {
      if (item === lastReply) continue;
      if (item.type === "agent_message") {
        activity.push(`<div class="activity-update"><div class="markdown">${markdown(item.text)}</div></div>`);
        continue;
      }
      const failed = item.status === "failed" || (item.exit_code != null && item.exit_code !== 0);
      const status = item.type === "error" ? "" : failed ? "Failed" : ["completed", "succeeded"].includes(item.status) ? "Done" : active ? "Running" : ['failed','stopped'].includes(state) ? "Interrupted" : "Done";
      const command = String(item.command || "").replace(/^.*?\b(?:zsh|bash|sh)\s+-lc\s+(['"])([\s\S]*)\1$/, "$2");
      const description = command || item.query || item.path || item.tool || item.name || (Array.isArray(item.changes) ? item.changes.map((change) => change.path).join(", ") : "");
      const body = toolDetails(item);
      activity.push(`<details class="bubble tool" data-key="${escapeHtml(key + ':' + (item.id || index))}"><summary><span>${escapeHtml(toolName(item))}</span><span class="tool-summary">${escapeHtml(description)}</span><span class="tool-status ${failed ? "failed" : ""}">${status}</span></summary><div class="tool-body">${body}</div></details>`);
    }
    if (state === 'failed') {
      const diagnostic=turn.error?.message||String(turn.output||'').split('\n')
        .filter(line=>{try{JSON.parse(line);return false;}catch{return line.trim();}}).join('\n');
      if(diagnostic)activity.push(`<pre class="run-warning">${escapeHtml(diagnostic)}</pre>`);
    }
    const step = stepForTurn({...turn, state});
    const preferenceKey=`${job.id}:${key}:${active?'live':'done'}`;
    const shouldOpen=activityPreferences.has(preferenceKey)?activityPreferences.get(preferenceKey):active&&!turn.desktop_message_id;
    // The header already shows On Mac. Skip empty desktop activity panels.
    if(!activity.length&&!lastReply?.text&&(state==='mac_busy'||(active&&turn.desktop_message_id)))continue;
    parts.push(identity);
    if(state!=='stopped'||activity.length)parts.push(`<details class="activity" data-key="${key}" data-preference="${escapeHtml(preferenceKey)}" ${shouldOpen?'open':''} data-state="${escapeHtml(state)}" data-step="${escapeHtml(step)}" data-started="${escapeHtml(turn.started_at || '')}" data-finished="${escapeHtml(turn.finished_at || '')}" data-last-output="${escapeHtml(turn.last_output_at || '')}"><summary><i class="activity-mark"></i><span class="activity-label">${escapeHtml(step)}</span>${tools.length ? `<span class="activity-count">· ${tools.length} tool${tools.length === 1 ? '' : 's'}</span>` : ''}<span class="activity-clock"></span></summary><div class="activity-body"><p class="activity-info">${state==='failed'&&!activity.length?'No details':''}</p>${activity.join('')}</div></details>`);
    const reply = lastReply?.text || (!items.length && turn.provider === "claude" && state !== "failed" ? turn.output : "");
    if (reply) parts.push(`<div class="final-answer markdown">${markdown(reply)}</div>`);
    if(state==='stopped')parts.push(stoppedNotice(turn,job));
    parts.push('</article>');
    }
    if(job.mac_notice)parts.push('<div class="mac-notice" data-message-key="mac-notice" role="status">'+escapeHtml(job.mac_notice)+(job.mac_folder?'<button type="button" data-open-mac>Open project</button>':'')+'</div>');
    const template=document.createElement('template');template.innerHTML=parts.join('');
    const previousNodes=new Map([...messages.children].map(node=>[node.dataset.messageKey,node]));
    const nodes=[...template.content.children].map(node=>{
      const previous=previousNodes.get(node.dataset.messageKey),html=node.outerHTML;
      if(sameJob&&previous?.__renderSource===html)return previous;
      node.__renderSource=html;return node;
    });
    // Keep unchanged nodes in place: removing/reinserting them restarts animations
    // and makes sent messages blink when the acknowledgement arrives.
    const retained=new Set(nodes);
    for(const child of [...messages.children])if(!retained.has(child))child.remove();
    nodes.forEach((node,index)=>{if(messages.children[index]!==node)messages.insertBefore(node,messages.children[index]||null);});
    const openMac=messages.querySelector('[data-open-mac]');
    if(openMac)openMac.onclick=async()=>{
      openMac.disabled=true;
      try{await window.macChats.register(job.mac_folder);refreshMobile();}
      catch(reason){mutationError(reason.message);openMac.disabled=false;}
    };
    restoreMessageSelection(messages,savedSelection);
    window.workspaceFeatures?.hydrateImages(messages);
    messages.querySelectorAll("details:not(.activity)").forEach((node) => {
      node.open = sameJob && expanded.has(node.dataset.key);
    });
    messages.querySelectorAll('.activity > summary').forEach(summary=>{summary.onclick=()=>{const panel=summary.parentElement;activityPreferences.set(panel.dataset.preference,!panel.open);};});
    messages.querySelectorAll('.copy-code').forEach(button=>{button.onclick=async()=>{
      const code=button.closest('.code-card').querySelector('code').textContent;
      try {
        if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(code);
        else {const textarea=document.createElement('textarea');textarea.value=code;textarea.style.cssText='position:fixed;left:-9999px;font-size:16px';document.body.append(textarea);textarea.select();const ok=document.execCommand('copy');textarea.remove();if(!ok)throw Error('Copy unavailable');}
        button.textContent='Copied';setTimeout(()=>{if(button.isConnected)button.textContent='Copy';},1800);
      }catch(_){button.textContent='Select to copy';}
    };});
    updateActivityClocks();
    messages.dataset.job = job.id;
    messages.scrollTop = !sameJob || nearBottom ? messages.scrollHeight : previousScroll;
    const title = document.querySelector("#chatTitle");
    const meta = document.querySelector("#chatMeta");
    if (title) title.textContent = job.title || "Chat";
    if (meta) { meta.textContent = (job.state==='failed'||(job.state==='running'&&turns.some(t=>t.state==='running'&&t.desktop_message_id)))?currentStep(job):labels[job.state] || job.state; meta.className = `meta state-tag ${job.state}`; }
  };
  const send = document.querySelector("#send");
  const composerActions=document.createElement('div');composerActions.className='composer-actions';
  send.replaceWith(composerActions);composerActions.append(send);
  function mergePending(jobs) {
    let combinedJobs=jobs;
    for(const [key,pending] of pendingSubmissions){
      const actual=combinedJobs.find(job=>job.id===pending.job.id);
      if(actual?.turns?.length>pending.beforeCount&&!actual.turns[pending.beforeCount]?.local_pending&&actual.turns[pending.beforeCount]?.prompt===pending.turn.prompt){
        messageKeys.set(actual.turns[pending.beforeCount].id,pending.turn.id);
        pendingSubmissions.delete(key);continue;
      }
      const combined={...pending.job,...(actual||{}),model:pending.turn.model,effort:pending.turn.effort,state:actual?.state==='running'?'running':pending.turn.state,
        turns:[...(actual?.turns||pending.history).filter(turn=>!turn.local_pending),pending.turn]};
      combinedJobs=actual?combinedJobs.map(job=>job.id===actual.id?combined:job):[...combinedJobs,combined];
    }
    return combinedJobs;
  }
  const submittingChats=new Set();
  const isSubmitting=(id=selectedJobId)=>submittingChats.has(id);
  const sendError = document.createElement("div");
  sendError.id = "sendError";
  sendError.setAttribute("role", "alert");
  sendError.hidden = true;
  document.querySelector(".composer")?.append(sendError);
  const steer = document.createElement('button');
  steer.id='steer';steer.type='button';steer.className='steer';steer.textContent='Steer';steer.hidden=true;
  send.before(steer);
  const stopRequests=new Set();
  const stopIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  const stopButton=document.createElement('button');stopButton.id='stopRun';stopButton.type='button';stopButton.className='stop-run';stopButton.innerHTML=stopIcon;stopButton.hidden=true;
  steer.before(stopButton);
  function composerState(job,hasDraft,uploading,sending,requestingStop) {
    const turns=job?.turns||[];
    const busy=turns.some(t=>['running','queued'].includes(t.state))||['running','queued'].includes(job?.state);
    const running=turns.find(t=>t.state==='running');
    const stopping=Boolean(requestingStop||turns.some(t=>t.state==='running'&&t.stop_requested));
    const desktop=job?.state==='mac_busy'||turns.some(t=>t.desktop_message_id&&['running','queued'].includes(t.state));
    const stoppable=turns.some(t=>(t.state==='queued'||(t.state==='running'&&!t.desktop_message_id))&&!t.local_pending);
    if(desktop){
      const cancel=stoppable&&!hasDraft;
      return {busy:true,stopping,action:cancel?'stop':'send',label:cancel?'Cancel':'Queue',
        sendDisabled:stopping||sending||(!cancel&&(uploading||!hasDraft)),
        showSteer:false,showStop:stoppable&&hasDraft,stopDisabled:stopping||sending,
        steerDisabled:true,steerTitle:'',desktop:true};
    }
    return {busy,stopping,action:busy&&!hasDraft?'stop':'send',
      label:stopping?'Stopping…':sending?'Sending…':busy?hasDraft?'Queue':'Stop':'Send',
      sendDisabled:stopping||sending||(busy&&!hasDraft?!stoppable:uploading||!hasDraft),
      showSteer:busy&&hasDraft&&running?.provider==='codex',steerDisabled:stopping||sending||uploading||!running?.can_steer||running.provider!=='codex',
      showStop:busy&&hasDraft,stopDisabled:stopping||sending||!stoppable,
      steerTitle:running?.provider==='codex'&&running.can_steer?'Guide the current Codex reply using its current model.':'Guidance is available once a Codex turn is ready. Queue remains available.'};
  }
  function updateSendState() {
    const active = latestJobs.find((job) => job.id === selectedJobId);
    const uploading = Boolean(window.workspaceFeatures?.hasPendingImages());
    const hasDraft=Boolean(promptInput.value.trim()||window.workspaceFeatures?.attachmentRecords()?.length||uploading);
    const state=composerState(active,hasDraft,uploading,isSubmitting(),stopRequests.has(selectedJobId));
    const claude=document.querySelector('#claude');
    claude.disabled=Boolean(active?.mac_thread||state.desktop);
    if(claude.disabled&&claude.classList.contains('active'))return setProvider('codex',active.provider==='codex'?active:undefined);
    if(active?.mac_notice){state.sendDisabled=true;state.label='View only';state.action='send';state.showStop=false;state.showSteer=false;}
    const editing=!editBar.hidden;
    if(editing||claude.classList.contains('active'))state.showSteer=false;
    document.querySelectorAll('[data-edit-message]').forEach(b=>{b.disabled=editing||isSubmitting();});
    if((selectedJobId&&!active)||active?.cachedSummary){state.sendDisabled=true;state.steerDisabled=true;state.steerTitle='Loading this conversation before sending guidance.';}
    send.disabled=state.sendDisabled;send.dataset.action=state.action;
    send.classList.toggle('is-stop',state.action==='stop');
    const content=!state.desktop&&state.action==='stop'&&!state.stopping&&!isSubmitting()?stopIcon:state.label;
    if(send.dataset.visual!==content){send.innerHTML=content;send.dataset.visual=content;}
    send.setAttribute('aria-label',state.action==='stop'&&!state.desktop?'Stop reply and queued messages':state.label);
    send.title=state.action==='stop'?'Stop current reply and cancel queued messages':state.busy?'Queue after this reply, using the selected model':'Send message';
    steer.hidden=!state.showSteer;steer.disabled=state.steerDisabled;steer.title=state.steerTitle;
    stopButton.hidden=!state.showStop;stopButton.disabled=state.stopDisabled;
    if(state.desktop)send.title=state.label;
    stopButton.title=state.desktop?'Cancel queued messages':'Stop current reply and cancel queued messages';stopButton.setAttribute('aria-label',stopButton.title);
  }
  promptInput.addEventListener('input',()=>{sendError.hidden=true;updateSendState();});
  promptInput.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)&&!event.isComposing&&!event.repeat){
      event.preventDefault();
      if(send.dataset.action==='send'&&!send.disabled)send.click();
    }
  });
  document.addEventListener('attachments-changed',()=>{sendError.hidden=true;updateSendState();});
  async function stopCurrentRun(){
    const job=latestJobs.find(item=>item.id===selectedJobId);
    const turnIds=(job?.turns||[]).filter(t=>(t.state==='queued'||(t.state==='running'&&!t.desktop_message_id))&&!t.local_pending).map(t=>t.id);
    if(!turnIds.length||isSubmitting(job.id)||stopRequests.has(job.id))return;
    stopRequests.add(job.id);conversationMutationEpoch++;sendError.hidden=true;updateSendState();
    try{
      const response=await fetch('/api/stop',{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({conversation_id:job.id,turn_ids:turnIds}),signal:AbortSignal.timeout(25000)});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Stop request failed.');
      conversationMutationEpoch++;
      if(data.job){
        latestJobs=latestJobs.map(item=>item.id===job.id?data.job:item);
        if(selectedJobId===job.id){
          window.renderMessages(data.job);
          const messages=document.querySelector('#messages');
          messages.scrollTop=messages.scrollHeight;
        }
        renderTaskList(latestJobs);
      }
    }catch(error){if(selectedJobId===job.id){sendError.textContent='Stop unconfirmed';sendError.hidden=false;}}
    finally{stopRequests.delete(job.id);updateSendState();void poll().catch(()=>{});}
  }
  stopButton.onclick=stopCurrentRun;
  steer.onclick=async()=>{
    const job=latestJobs.find(item=>item.id===selectedJobId);
    const turn=job?.turns?.find(item=>item.state==='running'&&item.can_steer);
    const input=document.querySelector('#prompt');
    const settings=window.workspaceFeatures?.snapshot()||{};
    const prompt=input.value.trim()||(settings.attachments?.length?'Use these attachments as additional context.':'');
    if(!turn||!prompt||isSubmitting(job.id)||steer.disabled)return;
    submittingChats.add(job.id);sendError.hidden=true;
    conversationMutationEpoch++;
    const guidance={id:`guidance-${Date.now()}`,turnId:turn.id,prompt,attachments:window.workspaceFeatures?.attachmentRecords()||[],pending:true};
    pendingGuidance.set(job.id,guidance);
    const outgoing=takeDraft(job.id);
    window.renderMessages(job);updateSendState();
    try{
      const response=await fetch('/api/steer',{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},
        body:JSON.stringify({conversation_id:job.id,turn_id:turn.id,prompt,attachments:settings.attachments||[]}),signal:AbortSignal.timeout(45000)});
      const data=await response.json();if(!response.ok)throw Error(data.error||`HTTP ${response.status}`);
      conversationMutationEpoch++;
      settleDraft(outgoing,job.id,job.id,true);
      pendingGuidance.delete(job.id);
      if(data.job){latestJobs=latestJobs.map(item=>item.id===job.id?data.job:item);if(selectedJobId===job.id)window.renderMessages(data.job);}
      void poll().catch(()=>{});
    }catch(error){
      settleDraft(outgoing,job.id,job.id,false);
      pendingGuidance.delete(job.id);
      if(selectedJobId===job.id){sendError.textContent='Guidance unconfirmed';sendError.hidden=false;
        lastMessageSignature='';window.renderMessages(latestJobs.find(item=>item.id===job.id));}
    }finally{submittingChats.delete(job.id);updateSendState();}
  };
  if (send) send.onclick = async () => {
    if(send.disabled)return;
    if(send.dataset.action==='stop'){await stopCurrentRun();return;}
    const settings = window.workspaceFeatures?.snapshot() || {};
    const prompt = document.querySelector("#prompt")?.value.trim() || (settings.attachments?.length ? "Read and summarize the attachments." : "");
    const currentToken = localStorage.getItem("control_token");
    if (!prompt) return;
    if (!currentToken) {
      document.querySelector("#healthButton")?.click();
      return;
    }
    if (send.disabled || isSubmitting()) return;
    const claude=document.querySelector('#claude');
    const provider = !claude?.disabled&&claude?.classList.contains("active") ? "claude" : "codex";
    if (!window.workspaceFeatures?.isAvailable()) {
      if(provider==='claude')claude.click();
      else {sendError.textContent='Codex unavailable';sendError.hidden=false;}
      return;
    }
    const workspace = document.querySelector("#workspace")?.value;
    if(provider==='claude' && settings.attachments?.length &&
       (workspace==='general'||window.workspaceFeatures.attachmentRecords().some(a=>a.kind!=='file'))){
      sendError.textContent=workspace==='general'?'Use Codex for attachments':'Use Codex for images';
      sendError.hidden=false;return;
    }
    const conversationId = selectedJobId || null;
    const original = latestJobs.find(job=>job.id===conversationId);
    const history = (original?.turns || []).filter(turn=>!turn.local_pending);
    const localId = conversationId || `pending-${Date.now()}`;
    submittingChats.add(localId);conversationMutationEpoch++;sendError.hidden=true;
    const turn = {id:`pending-turn-${Date.now()}`,local_pending:true,provider,prompt,model:settings.model||'',effort:settings.effort||'',
      attachments:window.workspaceFeatures?.attachmentRecords()||[],state:'queued',created_at:new Date().toISOString()};
    const pendingSubmission = {beforeCount:history.length,history,turn,
      job:{...(original||{}),id:localId,title:original?.title||prompt.slice(0,34),provider,workspace,model:turn.model,effort:turn.effort,created_at:original?.created_at||turn.created_at}};
    pendingSubmissions.set(localId,pendingSubmission);
    selectedJobId = localId;
    const outgoing=takeDraft(localId);
    latestJobs = mergePending(latestJobs);

    showOutgoing(latestJobs.find(job=>job.id===localId),turn);
    try {
      await afterMessagePaint();
      const response = await fetch("/api/codex", {
        method: "POST",
        headers: { Authorization: `Bearer ${currentToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ provider, workspace, prompt, conversation_id: conversationId, ...settings }),
        signal:AbortSignal.timeout(45000),
      });
      const data = await response.json();
      if (!response.ok || !data.job_id) throw Object.assign(new Error(data.error || `HTTP ${response.status}`),{status:response.status});
      conversationMutationEpoch++;
      const confirmed=data.job?.turns?.[history.length];
      if(confirmed?.prompt===turn.prompt)messageKeys.set(confirmed.id,turn.id);
      const messages=document.querySelector('#messages');
      if(messages.dataset.job===localId)messages.dataset.job=data.job_id;
      if(pendingSubmissions.get(localId)===pendingSubmission){pendingSubmissions.delete(localId);if(!data.job){pendingSubmission.job.id=data.job_id;pendingSubmissions.set(data.job_id,pendingSubmission);}}
      // A poll can see the new server ID before the original POST returns.
      if(localId!==data.job_id)latestJobs=latestJobs.filter(job=>job.id!==data.job_id);
      latestJobs=latestJobs.map(job=>job.id===localId?{...job,id:data.job_id}:job);
      if(selectedJobId===localId)selectedJobId=data.job_id;
      settleDraft(outgoing,localId,data.job_id,true);
      if(data.job){
        latestJobs=latestJobs.map(job=>job.id===data.job_id?data.job:job);
        if(selectedJobId===data.job_id)window.renderMessages(data.job);
        renderTaskList(latestJobs);
      }
      void poll().catch(()=>{});
    } catch (error) {
      // Polling may have confirmed an existing conversation before the POST timed out.
      if(pendingSubmissions.get(localId)!==pendingSubmission){
        settleDraft(outgoing,localId,localId,true);
        return;
      }
      conversationMutationEpoch++;
      pendingSubmissions.delete(localId);
      settleDraft(outgoing,localId,outgoing.key,false);
      latestJobs=latestJobs.filter(job=>job.id!==localId);
      if(original)latestJobs.push(original);
      if(selectedJobId===localId){
        if(original){lastMessageSignature='';window.renderMessages(original);}
        else newConversation(workspace,true);
        const rejected=error.status>=400&&error.status<500;
        sendError.textContent=rejected?'Not sent':'Send unconfirmed';
        sendError.title=String(error.message||error);sendError.hidden=false;
      }
      renderTaskList(latestJobs);
      void poll().catch(()=>{});
    } finally {
      submittingChats.delete(localId);
      updateSendState();
    }
  };
  let connectionState = "checking";
  let connectionPermission = '';
  let lastConnectionCheck = null;
  let healthRequest = null;
  function refreshConnectionPanel() {
    const panel = document.querySelector("#connectionPanel");
    if (!panel) return;
    const names = {online:"Mac online", missing:"Token required", invalid:"Token expired or invalid", retry:"Mac unreachable", checking:"Checking connection…"};
    const state = panel.querySelector(".connection-status");
    state.textContent = names[connectionState]; state.dataset.state = connectionState;
    panel.querySelector(".connection-time").textContent = lastConnectionCheck ? `Last checked ${lastConnectionCheck.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit", second:"2-digit"})}` : "Not checked yet";
    let access=panel.querySelector('#accessMode');
    if(!access){access=document.createElement('p');access.id='accessMode';panel.querySelector('.connection-time').after(access);}
    access.textContent=connectionPermission;
    panel.querySelector("#changeConnectionToken").textContent = ["missing", "invalid"].includes(connectionState) ? "Enter token" : "Change token";
    const notice = panel.querySelector("#connectionNotice");
    if (connectionState !== "online" && notice.dataset.success === "true") {
      notice.hidden = true; notice.dataset.success = "false";
    }
  }
  function openConnectionPanel(openToken) {
    const existing = document.querySelector("#connectionPanel");
    if (existing) { existing.close(); return; }
    const dialog = document.createElement("dialog");
    dialog.id = "connectionPanel"; dialog.className = "project-dialog connection-dialog";
    dialog.setAttribute("aria-label", "Mac connection");
    dialog.innerHTML = '<header><h2>Mac connection</h2><button type="button" aria-label="Close connection panel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="connection-status"></div><p class="project-hint connection-time"></p><div class="connection-actions"><button type="button" id="checkConnection"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6"/></svg><span>Check connection</span></button><button type="button" id="changeConnectionToken" class="connection-secondary">Change token</button></div><p id="connectionNotice" role="status" hidden></p>';
    dialog.querySelector("header button").onclick = () => dialog.close();
    dialog.onclick = (event) => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } };
    const healthButton = document.querySelector("#healthButton");
    dialog.onclose = () => { dialog.remove(); healthButton.setAttribute("aria-expanded", "false"); healthButton.focus(); };
    dialog.querySelector("#changeConnectionToken").onclick = () => { dialog.close(); openToken(); };
    dialog.querySelector("#checkConnection").onclick = async () => {
      const check = dialog.querySelector("#checkConnection");
      const notice = dialog.querySelector("#connectionNotice");
      check.disabled = true; check.querySelector("span").textContent = "Checking…";
      notice.hidden = false; notice.dataset.success = "false"; notice.textContent = "Contacting your Mac…";
      const result = await updateHealth();
      if (!dialog.isConnected) return;
      notice.dataset.success = String(result === "online");
      notice.textContent = result === "online" ? "Connection successful." : result === "missing" || result === "invalid" ? "Enter a valid token to connect." : "Could not reach your Mac. Automatic retries continue; no new token is needed.";
      check.disabled = false; check.querySelector("span").textContent = "Check connection";
    };
    document.body.append(dialog);
    refreshConnectionPanel(); dialog.showModal(); healthButton.setAttribute("aria-expanded", "true");
    updateHealth();
  }
  const health = document.querySelector("#health");
  if (health && !document.querySelector("#healthButton")) {
    const button = document.createElement("button");
    button.id = "healthButton";
    button.className = "health";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    button.title = "View connection status";
    button.innerHTML = `<i></i><span id="health">${localStorage.getItem('control_token')?'Connecting…':'Connect Mac'}</span>`;
    health.parentElement.replaceWith(button);
    const openToken = () => {
      if (document.querySelector("#tokenOverlay")) return;
      const overlay = document.createElement("div");
      overlay.id = "tokenOverlay";
      overlay.style.cssText = "position:fixed;inset:0;background:#f7f7f5ed;display:grid;place-items:center;z-index:30;padding:18px";
      overlay.innerHTML = '<form style="width:min(420px,100%);background:#fff;border:1px solid #e3e2dd;border-radius:12px;padding:22px;box-shadow:0 12px 40px #0002"><h2 style="margin:0 0 6px;font-size:18px">Connect Mac</h2><p id="tokenMessage" style="color:#77766f;font-size:13px">Paste your control token to connect.</p><input id="tokenInput" type="password" autocomplete="off" style="width:100%;padding:11px;border:1px solid #d3d1ca;border-radius:8px"><button type="submit" style="width:100%;margin-top:10px;padding:11px;border:0;border-radius:8px;background:#2b2b29;color:#fff">Connect</button></form>';
      document.body.appendChild(overlay);
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Cancel";
      cancel.style.cssText = "display:block;margin:12px auto 0;border:0;background:none;padding:8px";
      cancel.onclick = () => overlay.remove();
      overlay.querySelector("form").appendChild(cancel);
      overlay.querySelector("form").onsubmit = async (event) => {
        event.preventDefault();
        const value = overlay.querySelector("#tokenInput").value.trim();
        if (!value) return;
        const message = overlay.querySelector("#tokenMessage");
        try {
          const response = await fetch("/api/health", { headers: { Authorization: `Bearer ${value}` }, signal: AbortSignal.timeout(8000) });
          if (!response.ok) {
            message.textContent = response.status === 401 ? "Invalid token. Check it and try again." : "Mac is temporarily unavailable. Retry without changing your token.";
            return;
          }
          localStorage.setItem("control_token", value);
          location.reload();
        } catch (_) {
          message.textContent = "Connection timed out. Please retry.";
        }
      };
      overlay.querySelector("#tokenInput").focus();
    };
    button.onclick = () => openConnectionPanel(openToken);
  }
  function updateHealth() {
    if (healthRequest) return healthRequest;
    healthRequest = checkHealth().finally(() => { healthRequest = null; });
    return healthRequest;
  }
  async function checkHealth() {
    const status = document.querySelector("#health");
    if (!status) return;
    const token = localStorage.getItem("control_token");
    const showStatus = (state, text) => {
      connectionState = state; lastConnectionCheck = new Date();
      status.textContent = text; status.closest(".health").dataset.state = state;
      refreshConnectionPanel();
    };
    if (!token) {
      showStatus("missing", "Connect Mac");
      return "missing";
    }
    try {
      const response = await fetch("/api/health", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
      if (response.ok) {
        const health = await response.json();
        connectionPermission=health.permissions?.label ? `${health.permissions.label} · Runs on your Mac. macOS privacy permissions still apply.` : '';
        showStatus("online", "Mac online");
        return "online";
      }
      if (response.status === 401) {
        showStatus("invalid", "Update token");
        return "invalid";
      }
      showStatus("retry", "Reconnecting…");
      return "retry";
    } catch (_) {
      showStatus("retry", "Reconnecting…");
      return "retry";
    }
  }
  updateHealth();
  setInterval(updateHealth, 3000);
  const labels = { queued: "Queued", running: "Running", succeeded: "Completed", failed: "Failed", stopped:"Stopped", mac_busy:"On Mac", mac_unavailable:"Offline" };
  const folderIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></svg>';
  function syncWorkspacePicker() {
    const select = document.querySelector("#workspace");
    let button = document.querySelector("#workspacePicker");
    if (!select) return;
    const heading=document.querySelector('.chat-heading');
    let context=document.querySelector('#workspaceContext');
    if(!context){context=document.createElement('div');context.id='workspaceContext';context.className='workspace-context';heading.prepend(context);}
    const actions=document.querySelector('#chatHeadActions');
    if(actions){const provider=actions.querySelector('.provider');if(provider)actions.replaceWith(provider);else actions.remove();}
    if (!button) {
      button = document.createElement("button");
      button.id = "workspacePicker";
      button.type = "button";
      context.append(button);
    }
    let files=document.querySelector('#browseProjectFiles');
    files?.remove();
    context.append(button);
    const name = projectName(select.value);
    button.innerHTML = `${select.value === 'general' ? '' : folderIcon}<span>${escapeHtml(name)}</span>`;
    button.disabled=select.value==='general';
    button.title = select.value === 'general' ? 'General chat · no project selected' : `Browse files in ${name}`;
    button.setAttribute("aria-label", select.value==='general'?`Project: ${name}`:`Browse files in ${name}`);
    button.onclick=button.disabled?null:()=>window.workspaceFeatures?.openFiles(select.value);
  }
  function askText(title, placeholder) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.style.cssText = "position:fixed;inset:0;background:#f7f7f5ed;display:grid;place-items:center;z-index:30;padding:18px";
      overlay.innerHTML = `<form style="width:min(420px,100%);background:#fff;border:1px solid #e3e2dd;border-radius:16px;padding:22px;box-shadow:0 12px 40px #0002"><h2 style="margin:0 0 10px;font-size:18px">${escapeHtml(title)}</h2><input autofocus placeholder="${escapeHtml(placeholder)}" style="width:100%;padding:11px;border:1px solid #d3d1ca;border-radius:8px"><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button type="button" data-cancel style="padding:9px 12px;border:1px solid #d3d1ca;border-radius:8px;background:#fff">Cancel</button><button type="submit" style="padding:9px 12px;border:0;border-radius:8px;background:#2b2b29;color:#fff">Confirm</button></div></form>`;
      document.body.appendChild(overlay);
      const finish = (value) => { overlay.remove(); resolve(value); };
      overlay.querySelector("[data-cancel]").onclick = () => finish("");
      overlay.querySelector("form").onsubmit = (event) => { event.preventDefault(); finish(overlay.querySelector("input").value.trim()); };
      overlay.querySelector("input").focus();
    });
  }
  function currentStep(job) {
    return stepForTurn(job.turns?.find(turn=>turn.state==='running') || job.turns?.find(turn=>turn.state==='queued') || job.turns?.at(-1) || job);
  }
  let taskView = localStorage.getItem('task_view') === 'recent' ? 'recent' : 'projects';
  let latestJobs = [];
  let activeSidebarMenu = null;
  function setSidebarMenu(kind, id) {
    activeSidebarMenu=kind?{kind,id}:null;
    document.querySelectorAll('[data-actions],[data-project-menu]').forEach(button=>{
      const match=kind==='chat'?button.dataset.actions===id:kind==='project'?button.dataset.projectMenu===id:false;
      button.setAttribute('aria-expanded',String(match));
    });
  }
  function restoreSidebarFocus(kind,id,pointerOpened) {
    requestAnimationFrame(()=>{
      if(document.querySelector('dialog[open]'))return;
      const attribute=kind==='project'?'projectMenu':'actions';
      const button=[...document.querySelectorAll('[data-project-menu],[data-actions]')].find(node=>node.dataset[attribute]===id);
      if(!pointerOpened){button?.focus({preventScroll:true});return;}
      const focused=document.activeElement;
      // Polling may have replaced the original anchor. Clear the live node,
      // including the parent summary Safari sometimes restores focus to.
      if(focused===button || (kind==='project'&&focused===button?.closest('summary')))focused?.blur();
    });
  }
  const readSavedList = (key) => { try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value.filter((item) => typeof item === "string") : []; } catch (_) { return []; } };
  const rememberedProjects = new Set(readSavedList("task_projects"));
  let hiddenProjects = new Set();
  let projectSettings = {};
  const pendingProjectSettings = new Map();
  let folderRenamePending=false;
  async function renameProjectFolder(path,name,dialog) {
    if(folderRenamePending||pendingProjectSettings.size)throw Error('Wait for the current project change to finish.');
    folderRenamePending=true;conversationMutationEpoch++;
    try {
      const response=await fetch('/api/workspaces/rename-folder',{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({path,name})});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Could not rename folder.');
      const remap=value=>value===path||value?.startsWith(path+'/')?data.path+value.slice(path.length):value;
      for(const set of [rememberedProjects,hiddenProjects,expandedProjects]){const values=[...set].map(remap);set.clear();values.forEach(value=>set.add(value));}
      projectSettings=Object.fromEntries(Object.entries(projectSettings).map(([key,value])=>[remap(key),key===path?{...value,name}:value]));
      latestJobs=latestJobs.map(job=>({...job,workspace:remap(job.workspace)}));
      lastWorkspaceData={...lastWorkspaceData,settings:projectSettings,hidden:[...hiddenProjects],workspaces:lastWorkspaceData.workspaces.map(item=>({...item,id:remap(item.id),name:item.id===path?name:item.name}))};
      remapProjectDrafts(remap);
      const select=document.querySelector('#workspace'),selected=remap(select.value);
      for(const option of select.options){const old=option.value;option.value=remap(old);if(old===path)option.textContent=name;}
      select.value=selected;localStorage.setItem('selected_workspace',selected);
      localStorage.setItem('expanded_projects',JSON.stringify([...expandedProjects]));
      localStorage.setItem('task_projects',JSON.stringify([...rememberedProjects]));
      dialog.close();refreshProjectSettings();
    } finally {folderRenamePending=false;conversationMutationEpoch++;}
  }
  function mergeProjectSettings(data) {
    const settings={...(data.settings||{})};
    for(const [path,values] of pendingProjectSettings)settings[path]={...(settings[path]||{}),...values};
    return {...data,settings,workspaces:(data.workspaces||[]).map(item=>({...item,name:settings[item.id]?.name||item.name}))};
  }
  function refreshProjectSettings() {
    lastWorkspaceData=mergeProjectSettings({...lastWorkspaceData,settings:projectSettings});
    projectSettings=lastWorkspaceData.settings;
    lastJobsSignature='';renderTaskList(latestJobs);syncWorkspacePicker();cacheDeletionState();
  }
  async function saveProjectSettings(path,values,dialog) {
    if(pendingProjectSettings.has(path))return;
    const previous=projectSettings[path];
    const next={...(previous||{}),...values};
    if('pinned' in values)next.pinned_at=values.pinned?(previous?.pinned_at||new Date().toISOString()):'';
    conversationMutationEpoch++;pendingProjectSettings.set(path,next);
    projectSettings={...projectSettings,[path]:next};dialog.close();refreshProjectSettings();
    try {
      const response=await fetch('/api/workspaces/update',{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({path,...values}),signal:AbortSignal.timeout(15000)});
      const data=await response.json();if(!response.ok)throw Error(data.error||'Could not save project.');
      conversationMutationEpoch++;pendingProjectSettings.delete(path);
      projectSettings={...projectSettings,[path]:data.settings};
    } catch(error) {
      conversationMutationEpoch++;pendingProjectSettings.delete(path);
      if(previous)projectSettings={...projectSettings,[path]:previous};else delete projectSettings[path];
      lastWorkspaceData={...lastWorkspaceData,workspaces:lastWorkspaceData.workspaces.map(item=>item.id===path?{...item,name:previous?.name||path.split('/').pop()}:item)};
      mutationError(`Project change not confirmed. Previous settings restored. ${error.message||'Please retry.'}`);
    }
    refreshProjectSettings();
  }
  const expandedProjects = new Set(readSavedList("expanded_projects"));
  if(!localStorage.getItem('expanded_projects'))expandedProjects.add('general');
  const projectName = (path) => !path || path === 'general' ? 'General' : projectSettings[path]?.name || path.split("/").filter(Boolean).pop();
  const shortPath = (path) => path.replace(/^\/Users\/[^/]+\/Desktop\//, "Desktop/");
  function selectWorkspace(path) {
    const select = document.querySelector("#workspace");
    if (!path || !select) return;
    if (![...select.options].some((option) => option.value === path)) select.add(new Option(projectName(path), path));
    select.value = path;
    select.dispatchEvent(new Event("change"));
    syncWorkspacePicker();
  }
  function openJob(job) {
    if(job.unread){
      job.unread=false;
      try{
        const key='chat_reads_'+cacheScope();
        const reads=JSON.parse(localStorage.getItem(key)||'{}');
        if(reads[job.id]){
          reads[job.id].unread=false;
          localStorage.setItem(key,JSON.stringify(reads));
        }
      }catch(_){/* Read markers are optional. */}
    }
    initialAgentPending=null;
    selectedJobId=job.id;
    if(activeDraftKey===job.id)restoreAgent(readDraft(job.id),job);
    else switchComposerDraft(job.id);
    conversationMutationEpoch++;
    lastJobsSignature = ""; lastMessageSignature = "";
    selectWorkspace(job.workspace);
    if(job.cachedSummary) {document.querySelector('#messages').innerHTML='<div class="history-skeleton" role="status" aria-label="Loading conversation"><i></i><i></i><i></i></div>';document.querySelector('#chatTitle').textContent=job.title||'Chat';document.querySelector('#chatMeta').textContent='Loading…';}
    else window.renderMessages(job);
    sendError.hidden = true;
    updateSendState();
    renderTaskList(latestJobs);
    saveWorkspaceSnapshot(latestJobs,lastWorkspaceData);
    window.closeTaskSidebar?.();
    if(job.cachedSummary){cancelPoll();void poll(true);}
  }
  function newConversation(path='general', keepSidebar=false) {
    selectedJobId = "";
    switchComposerDraft(`new:${path}`);
    selectWorkspace(path);
    lastJobsSignature = ""; lastMessageSignature = "";
    const messages = document.querySelector("#messages");
    messages.dataset.job = "";
    messages.innerHTML = '<div class="welcome"><h3>What would you like to do?</h3><p>Choose an agent and start a conversation.</p></div>';
    document.querySelector("#chatTitle").textContent = "New chat";
    document.querySelector("#chatMeta").textContent = "";
    document.querySelector("#chatMeta").className = "meta";
    resizeComposer();
    renderTaskList(latestJobs);
    sendError.hidden = true;
    updateSendState();
    saveWorkspaceSnapshot(latestJobs,lastWorkspaceData);
    if(!keepSidebar){window.closeTaskSidebar?.();document.querySelector("#prompt").focus();}
  }
  function mutationError(message) {
    let notice=document.querySelector('#mutationError');
    if(!notice){notice=document.createElement('div');notice.id='mutationError';notice.setAttribute('role','alert');document.querySelector('.app').append(notice);}
    notice.textContent=message;clearTimeout(notice.dismissTimer);notice.dismissTimer=setTimeout(()=>notice.remove(),10000);
  }
  function cacheDeletionState() {
    snapshotSignature='';saveWorkspaceSnapshot(visibleJobs(latestJobs),lastWorkspaceData);
    try{localStorage.setItem('deleted_chats',JSON.stringify({scope:cacheScope(),ids:[...confirmedDeletedChatIds]}));}catch(_){}
  }
  async function removeChatEverywhere(job,dialog) {
    conversationMutationEpoch++;
    deletedChatIds.add(job.id);
    latestJobs=visibleJobs(latestJobs);
    pendingSubmissions.delete(job.id);pendingGuidance.delete(job.id);
    if(sessionStorage.getItem('pending_job')===job.id)sessionStorage.removeItem('pending_job');
    dialog.close();
    if(selectedJobId===job.id)newConversation('general',true);
    lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
    try{
      const response=await fetch(`/api/jobs/${encodeURIComponent(job.id)}`,{method:'DELETE',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`},signal:AbortSignal.timeout(15000)});
      // Already deleted on another device is also success.
      if(!response.ok&&response.status!==404){const result=await response.json();throw Error(result.error||'Please retry.');}
      conversationMutationEpoch++;confirmedDeletedChatIds.add(job.id);discardDraft(job.id);cacheDeletionState();
    }catch(error){
      conversationMutationEpoch++;deletedChatIds.delete(job.id);
      if(!latestJobs.some(item=>item.id===job.id))latestJobs.push(job);
      lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
      mutationError(`Deletion not confirmed. Chat restored in the list. ${error.message||''}`);
    }
  }
  async function toggleChatPin(job,dialog) {
    const previous=job.pinned_at||'', next=previous?'':new Date().toISOString();
    conversationMutationEpoch++;pendingChatPins.set(job.id,next);
    latestJobs=visibleJobs(latestJobs);dialog.close();
    lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
    try {
      const response=await fetch(`/api/jobs/${encodeURIComponent(job.id)}`,{method:'PATCH',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({pinned:Boolean(next)}),signal:AbortSignal.timeout(15000)});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Please retry.');
      conversationMutationEpoch++;pendingChatPins.delete(job.id);
      latestJobs=latestJobs.map(item=>item.id===job.id?{...item,pinned_at:result.pinned_at||''}:item);
    } catch(error) {
      conversationMutationEpoch++;pendingChatPins.delete(job.id);
      latestJobs=latestJobs.map(item=>item.id===job.id?{...item,pinned_at:previous}:item);
      mutationError(`Pin change not saved. ${error.message||'Please retry.'}`);
    }
    lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
  }
  async function renameChat(job,title,dialog) {
    const previous=job.title||'';
    conversationMutationEpoch++;job.title=title;
    latestJobs=latestJobs.map(item=>item.id===job.id?{...item,title}:item);
    dialog.close();lastJobsSignature='';lastMessageSignature='';renderTaskList(latestJobs);cacheDeletionState();
    if(selectedJobId===job.id)window.renderMessages(job);
    try {
      const response=await fetch(`/api/jobs/${encodeURIComponent(job.id)}`,{method:'PATCH',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({title}),signal:AbortSignal.timeout(15000)});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Please retry.');
      conversationMutationEpoch++;job.title=result.title;
      latestJobs=latestJobs.map(item=>item.id===job.id?{...item,title:result.title}:item);
    } catch(error) {
      conversationMutationEpoch++;job.title=previous;
      latestJobs=latestJobs.map(item=>item.id===job.id?{...item,title:previous}:item);
      mutationError(`Rename not saved. The previous name was restored. ${error.message||'Please retry.'}`);
    }
    lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
    if(selectedJobId===job.id)window.renderMessages(job);
  }
  function openChatActions(job, anchor) {
    const pointerOpened=document.documentElement.dataset.sidebarInput!=='keyboard';
    const dialog = document.createElement("dialog");
    dialog.className = "project-dialog chat-actions-dialog";
    dialog.setAttribute("aria-label", "Chat options");
    dialog.innerHTML = '<header><h2>Chat options</h2><button type="button" aria-label="Close chat options"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="chat-action-content"></div>';
    const content = dialog.querySelector(".chat-action-content");
    const showMenu = () => {
      dialog.classList.remove('rename-dialog');dialog.querySelector('h2').textContent='Chat options';dialog.setAttribute('aria-label','Chat options');
      content.innerHTML = `<p class="project-hint" style="margin-bottom:14px;overflow-wrap:anywhere">${escapeHtml(job.title || "Chat")}</p><div class="action-list"><button type="button" data-pin>${chatPinIcon}<span>${job.pinned_at?'Unpin chat':'Pin chat'}</span></button><button type="button" data-rename><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg><span>Rename chat</span></button><button type="button" class="danger" data-delete ${["queued", "running"].includes(job.state) ? "disabled" : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg><span>Delete chat</span></button></div>${["queued", "running"].includes(job.state) ? '<p class="project-hint">Wait for this run to finish before deleting it.</p>' : ''}`;
      const hide=document.createElement('button');
      hide.type='button';hide.dataset.hide='';
      hide.disabled=['running','queued'].includes(job.state);
      hide.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 3l18 18M9 5a11 11 0 0 1 13 7l-3 4m-3 2a11 11 0 0 1-14-6l3-4m4 2a3 3 0 0 0 5 5"/></svg><span>Hide from web</span>';
      content.querySelector('[data-delete]').before(hide);
      hide.onclick=()=>{dialog.close();void window.macChats.hide(job,refreshMobile,mutationError);};
      content.querySelector('[data-pin]').onclick=()=>{void toggleChatPin(job,dialog);};
      content.querySelector("[data-rename]").onclick = () => showForm("rename");
      content.querySelector("[data-delete]").onclick = () => showForm("delete");
    };
    const showForm = (action) => {
      const rename = action === "rename";
      dialog.classList.toggle('rename-dialog',rename);
      dialog.querySelector('h2').textContent=rename?'Rename chat':'Delete chat';
      dialog.setAttribute('aria-label',rename?'Rename chat':'Delete chat');
      dialog.querySelector('header button').setAttribute('aria-label',rename?'Close rename chat':'Close delete chat');
      content.innerHTML = `<form>${rename ? '<label for="chatRename">Chat name</label><textarea id="chatRename" rows="3" maxlength="80" required autocomplete="off" spellcheck="false"></textarea>' : '<p>Delete this chat from Projects and Recent?</p><p class="project-hint">The conversation is deleted everywhere in this web workspace. Project files, Git commits and CLI history stay on your Mac.</p>'}<p class="dialog-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="${rename ? "primary" : "danger"}">${rename ? "Save" : "Delete chat"}</button></div></form>`;
      if (rename) { const input=content.querySelector("textarea");input.value=job.title||"";input.focus({preventScroll:true}); }
      content.querySelector("[data-cancel]").onclick = () => dialog.close();
      content.querySelector("form").onsubmit = async (event) => {
        event.preventDefault();
        if(!rename){void removeChatEverywhere(job,dialog);return;}
        const title = content.querySelector("textarea").value.replace(/\s+/g,' ').trim().slice(0,80);
        if (!title) return;
        void renameChat(job,title,dialog);
      };
    };
    dialog.querySelector("header button").onclick = () => dialog.close();
    dialog.onclick = (event) => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } };
    setSidebarMenu('chat',job.id);
    dialog.onclose = () => {dialog.remove();setSidebarMenu(null);restoreSidebarFocus('chat',job.id,pointerOpened);};
    document.body.append(dialog); showMenu(); dialog.showModal();
  }
  function renderTaskList(jobs) {
    jobs=visibleJobs(jobs);
    const search = document.querySelector("#taskSearch")?.value.trim().toLowerCase() || "";
    const signature = JSON.stringify([taskView, search, selectedJobId, activeSidebarMenu, [...rememberedProjects], [...hiddenProjects], projectSettings, jobs.map((job) => [job.id, job.title, job.workspace, job.updated_at || job.created_at, job.provider, job.state, job.pinned_at, job.unread])]);
    if (signature === lastJobsSignature) return;
    lastJobsSignature = signature;
    document.querySelectorAll("[data-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === taskView)));
    const tasks = document.querySelector("#tasks");
    const sorted = jobs.slice().sort((a, b) => String(b.updated_at || b.created_at || "").localeCompare(String(a.updated_at || a.created_at || "")));
    const matches = (job) => `${job.title || job.prompt || ""} ${job.workspace || ""} ${projectName(job.workspace)} ${job.provider || ""}`.toLowerCase().includes(search);
    const taskHTML = (job, showProject) => {
      const providerName = job.provider === "claude" ? "Claude" : job.provider === "codex" ? "Codex" : job.provider || "Agent";
      const badge = `<span class="provider-tag ${job.provider === "claude" ? "claude" : job.provider === "codex" ? "codex" : ""}">${providerIcons[job.provider] || ""}${escapeHtml(providerName)}</span>`;
      return `<div class="task-row ${job.id === selectedJobId ? "selected" : ""}"><button class="task" data-id="${escapeHtml(job.id)}"><i class="task-dot ${escapeHtml(job.state)}" ${job.unread?'role="img" aria-label="Unread"':'aria-hidden="true"'}></i><span><b class="chat-row-title" data-unread="${Boolean(job.unread)}"><span>${escapeHtml(job.title || `${job.provider || job.command} task`)}</span>${job.pinned_at?`<span class="chat-pin" aria-label="Pinned" title="Pinned in Recent">${chatPinIcon}</span>`:''}</b>${showProject ? `<span class="task-project" title="${escapeHtml(job.workspace || "")}">${escapeHtml(projectName(job.workspace))}</span>` : ""}<span class="task-detail">${badge}<span class="state-tag ${escapeHtml(job.state)}">${escapeHtml(labels[job.state] || job.state)}</span></span></span></button><button type="button" class="task-menu-button" data-actions="${escapeHtml(job.id)}" aria-label="Chat options: ${escapeHtml(job.title || 'Chat')}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button></div>`;
    };
    if (taskView === "recent") {
      let previousDay = "";
      const running=job=>['running','queued','mac_busy'].includes(job.state);
      const matching=sorted.filter(matches).sort((a,b)=>Number(running(b))-Number(running(a)));
      const pinned=matching.filter(job=>job.pinned_at).sort((a,b)=>String(a.pinned_at).localeCompare(String(b.pinned_at))||a.id.localeCompare(b.id));
      const pinnedHTML=pinned.length?`<div class="task-date pinned-heading">${chatPinIcon}<span>Pinned</span></div>${pinned.map(job=>taskHTML(job,true)).join('')}`:'';
      tasks.innerHTML = pinnedHTML + matching.filter(job=>!job.pinned_at).map((job) => {
        const date = new Date(job.updated_at || job.created_at);
        const today = new Date(); const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
        const day = running(job) ? "In progress" : Number.isNaN(date.getTime()) ? "Earlier" : date.toDateString() === today.toDateString() ? "Today" : date.toDateString() === yesterday.toDateString() ? "Yesterday" : date.toLocaleDateString("en-US");
        const heading = day !== previousDay ? `<div class="task-date">${escapeHtml(day)}</div>` : "";
        previousDay = day;
        return heading + taskHTML(job, true);
      }).join("") || '<p class="empty-tasks">No matching chats</p>';
    } else {
      const groups = new Map([['general', []]]);
      sorted.forEach((job) => { const path = job.workspace || 'general'; if(hiddenProjects.has(path))return; if (!groups.has(path)) groups.set(path, []); groups.get(path).push(job); });
      rememberedProjects.forEach((path) => { if (path.startsWith('/') && !hiddenProjects.has(path) && !groups.has(path)) groups.set(path, []); });
      const ordered=[...groups].sort(([a],[b])=>a==='general'?-1:b==='general'?1:Number(Boolean(projectSettings[b]?.pinned))-Number(Boolean(projectSettings[a]?.pinned)) || (projectSettings[a]?.pinned&&projectSettings[b]?.pinned ? projectSettings[a].pinned_at.localeCompare(projectSettings[b].pinned_at):0));
      tasks.innerHTML = ordered.map(([path, items]) => {
        const pathMatches = `${path} ${projectName(path)}`.toLowerCase().includes(search);
        const shown = pathMatches ? items : items.filter(matches);
        if (search && !pathMatches && !shown.length) return "";
        const running = items.filter((job) => ["running", "queued", "mac_busy"].includes(job.state)).length;
        const pinned=projectSettings[path]?.pinned;
        const mode=projectSettings[path]?.sync;
        const count=mode==='private'?'Mac only':(mode==='auto'?'Auto · ':'')+(running?running+' Running · ':'')+items.length;
        return `<details class="project-group" data-path="${escapeHtml(path)}" ${expandedProjects.has(path) || search ? "open" : ""}><summary title="${escapeHtml(path)}">${folderIcon}<span class="project-heading"><b><span>${escapeHtml(projectName(path))}</span>${pinned?'<span class="project-pin" aria-label="Pinned"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m16 3 5 5-4 1-4 5v4l-3-3-6 6 6-6-3-3h4l5-4z"/></svg></span>':''}</b><small>${path==='general'?'No project':escapeHtml(shortPath(path))}</small></span><span class="project-count">${count}</span><button type="button" class="project-menu-button" data-project-menu="${escapeHtml(path)}" aria-haspopup="dialog" aria-label="Project options: ${escapeHtml(projectName(path))}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button></summary><div class="project-threads">${shown.map((job) => taskHTML(job, false)).join("") || '<p class="empty-tasks">No chats yet</p>'}</div></details>`;
      }).join("") || '<p class="empty-tasks">Choose a folder to start your first project.</p>';
      tasks.querySelectorAll(".project-group").forEach((group) => {
        group.addEventListener("toggle", () => {
          if (search || !group.isConnected) return;
          if (group.open) expandedProjects.add(group.dataset.path); else expandedProjects.delete(group.dataset.path);
          localStorage.setItem("expanded_projects", JSON.stringify([...expandedProjects]));
        });
      });
      tasks.querySelectorAll('[data-project-menu]').forEach(button=>{button.onclick=event=>{event.preventDefault();event.stopPropagation();openProjectActions(button.dataset.projectMenu,button);};});
    }
    tasks.querySelectorAll("[data-id]").forEach((button) => {
      const job = jobs.find((item) => item.id === button.dataset.id);
      button.onclick = () => openJob(job);
    });
    tasks.querySelectorAll("[data-actions]").forEach((button) => { button.onclick = () => openChatActions(latestJobs.find((job) => job.id === button.dataset.actions),button); });
    if(activeSidebarMenu)setSidebarMenu(activeSidebarMenu.kind,activeSidebarMenu.id);
  }
  document.querySelectorAll("[data-view]").forEach((button) => { button.onclick = () => { taskView = button.dataset.view; localStorage.setItem("task_view", taskView); renderTaskList(latestJobs); }; });
  document.querySelector("#taskSearch")?.addEventListener("input", () => renderTaskList(latestJobs));
  document.querySelector("#newConversation")?.addEventListener("click", () => newConversation());
  const openProject = document.createElement("button");
  openProject.className = "project-new";
  openProject.innerHTML = `${folderIcon}<span>Open project…</span>`;
  openProject.id = 'openProject';
  openProject.onclick = () => window.workspaceFeatures.openFolders({current:'',recent:[...rememberedProjects].filter(path=>!hiddenProjects.has(path)),onChoose:(workspace)=>{
    rememberedProjects.add(workspace.id);hiddenProjects.delete(workspace.id);expandedProjects.add(workspace.id);
    localStorage.setItem('expanded_projects',JSON.stringify([...expandedProjects]));
    taskView='projects';lastJobsSignature='';renderTaskList(latestJobs);
    requestAnimationFrame(()=>[...document.querySelectorAll('.project-group')].find(group=>group.dataset.path===workspace.id)?.scrollIntoView({block:'nearest'}));
    // Adding a project leaves the current conversation and draft untouched.
  }});
  document.querySelector("#sidebar")?.appendChild(openProject);
  function openProjectActions(path,anchor) {
    const dialog=document.createElement('dialog');dialog.className='project-options';dialog.setAttribute('aria-label','Project options');
    // Repositioning a tall menu can put an item underneath a stationary cursor.
    // Do not paint hover until the user actually moves the mouse in the menu.
    dialog.addEventListener('pointermove',event=>{if(event.pointerType==='mouse'&&(event.movementX||event.movementY))dialog.dataset.hoverReady='true';});
    dialog.addEventListener('pointerleave',()=>{delete dialog.dataset.hoverReady;});
    const pinned=Boolean(projectSettings[path]?.pinned),running=latestJobs.some(job=>job.workspace===path&&['queued','running'].includes(job.state));
    const icon=paths=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    dialog.innerHTML=`<p class="project-options-title">${escapeHtml(projectName(path))}</p><button type="button" data-new>${icon('<path d="M12 5v14M5 12h14"/>')}<span>New chat</span></button>${path==='general'?'':`<button type="button" data-rename>${icon('<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/>')}<span>Rename</span></button><button type="button" data-pin>${icon('<path d="m16 3 5 5-4 1-4 5v4l-3-3-6 6 6-6-3-3h4l5-4z"/>')}<span>${pinned?'Unpin':'Pin to top'}</span></button><div class="project-menu-divider" role="separator"></div><button type="button" class="danger" data-remove ${running?'disabled title="Wait for running chats to finish"':''}>${icon('<path d="M5 12h14"/>')}<span>Remove project</span></button>`}<p class="dialog-error" hidden></p>`;
    if(path!=='general'){
      const sync=document.createElement('button'),mode=projectSettings[path]?.sync||'manual';
      sync.type='button';sync.dataset.sync='';
      sync.innerHTML=window.macChats.syncIcon+'<span>Project sync · '+window.macChats.modes[mode][0]+'</span>';
      sync.onclick=()=>{dialog.close();window.macChats.settings(path,projectName(path),mode,refreshMobile);};
      dialog.querySelector('[data-pin]').after(sync);
      if(mode==='private')dialog.querySelector('[data-new]').disabled=true;
    }
    const rect=anchor.getBoundingClientRect(),pointerOpened=document.documentElement.dataset.sidebarInput!=='keyboard';
    // A tap opens the menu without suggesting that its first action is selected.
    // Tab can still move from the title to the first enabled action.
    if(pointerOpened){const title=dialog.querySelector('.project-options-title');title.tabIndex=-1;title.setAttribute('autofocus','');}
    setSidebarMenu('project',path);
    document.body.append(dialog);dialog.showModal();
    const position=()=>{if(dialog.classList.contains('rename-dialog'))return;dialog.style.left=`${Math.max(8,Math.min(rect.right-dialog.offsetWidth,window.innerWidth-dialog.offsetWidth-8))}px`;dialog.style.top=`${Math.max(8,Math.min(rect.bottom+4,window.innerHeight-dialog.offsetHeight-8))}px`;};position();
    dialog.onclose=()=>{dialog.remove();setSidebarMenu(null);restoreSidebarFocus('project',path,pointerOpened);};
    dialog.onclick=event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}};
    dialog.querySelector('[data-new]').onclick=()=>{dialog.close();newConversation(path);};
    if(path!=='general'){
      const gitButton=document.createElement('button');gitButton.type='button';
      gitButton.innerHTML=icon('<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M6 8v8m12-8a10 10 0 0 1-10 10"/>')+'<span>Git & GitHub</span>';
      dialog.querySelector('[data-new]').after(gitButton);gitButton.onclick=()=>{dialog.close();openGitSetup(path);};
    }
    const save=values=>saveProjectSettings(path,values,dialog);
    const failure=error=>{const node=dialog.querySelector('.dialog-error');node.textContent=error.message;node.hidden=false;position();};
    dialog.querySelector('[data-pin]')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{await save({pinned:!pinned});}catch(error){failure(error);dialog.querySelector('[data-pin]').disabled=false;}});
    dialog.querySelector('[data-remove]')?.addEventListener('click',()=>{dialog.close();removeProject(path);});
    const renameAction=dialog.querySelector('[data-rename]');
    if(renameAction){
      const folderAction=document.createElement('button');folderAction.type='button';folderAction.innerHTML=folderIcon+'<span>Rename folder</span>';
      const renameBlocked=lastWorkspaceData.workspaces.find(item=>item.id===path)?.rename_blocked;
      folderAction.disabled=Boolean(renameBlocked)||running||folderRenamePending||pendingProjectSettings.size>0;
      renameAction.after(folderAction);
      if(renameBlocked){folderAction.title=renameBlocked;const note=document.createElement('p');note.className='project-menu-note';note.textContent=renameBlocked;folderAction.after(note);}
      folderAction.onclick=()=>{
        dialog.className='project-dialog rename-dialog';dialog.style.left='';dialog.style.top='';dialog.setAttribute('aria-label','Rename folder');
        dialog.innerHTML='<header><h2>Rename folder</h2></header><form><label for="folderName">Mac folder name</label><input id="folderName" required maxlength="255" autocomplete="off"><p class="project-hint">Renames the actual folder on your Mac and updates this app’s chat paths. Other apps and scripts may need their paths updated.</p><p class="project-hint folder-path"></p><p class="dialog-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Rename folder</button></div></form>';
        dialog.querySelector('.folder-path').textContent=path;dialog.querySelector('input').value=path.split('/').pop();
        dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
        dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const button=dialog.querySelector('[type=submit]');button.disabled=true;button.textContent='Renaming…';try{await renameProjectFolder(path,dialog.querySelector('input').value,dialog);}catch(error){failure(error);button.disabled=false;button.textContent='Rename folder';}};
        dialog.querySelector('input').focus();
      };
    }
    if(renameAction){renameAction.querySelector('span').textContent='Rename display name';renameAction.disabled=pendingProjectSettings.has(path);}
    const pinAction=dialog.querySelector('[data-pin]');if(pinAction)pinAction.disabled=pendingProjectSettings.has(path);
    dialog.querySelector('[data-rename]')?.addEventListener('click',()=>{
      dialog.className='project-dialog rename-dialog';dialog.style.left='';dialog.style.top='';dialog.setAttribute('aria-label','Rename project');dialog.innerHTML='<header><h2>Rename project</h2><button type="button" aria-label="Close rename project"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><form><label for="projectDisplayName">Project name</label><input id="projectDisplayName" maxlength="80" required autocomplete="off"><p class="project-hint">Only the display name changes. Your folder stays the same.</p><p class="dialog-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Save</button></div></form>';
      dialog.setAttribute('aria-label','Rename display name');
      dialog.querySelector('h2').textContent='Rename display name';
      dialog.querySelector('label').textContent='Display name';
      dialog.querySelector('.project-hint').textContent='Changes the name in this app only. The Mac folder name and path stay unchanged.';
      dialog.querySelector('header button').onclick=()=>dialog.close();
      dialog.querySelector('input').value=projectName(path);dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();position();dialog.querySelector('input').focus();dialog.querySelector('input').select();
      dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const button=dialog.querySelector('[type=submit]');button.disabled=true;try{await save({name:dialog.querySelector('input').value.trim()});}catch(error){failure(error);button.disabled=false;}};
    });
    position();
  }
  function removeProject(path) {
    const dialog=document.createElement('dialog');dialog.className='project-dialog';dialog.setAttribute('aria-label','Remove project');
    dialog.innerHTML=`<h2>Remove ${escapeHtml(projectName(path))}?</h2><p class="project-hint">Remove this project and delete its chats from both Projects and Recent. Your Mac files, Git commits and CLI history are not deleted.</p><p class="dialog-error" hidden></p><div class="dialog-actions"><button type="button" data-cancel>Cancel</button><button type="button" data-remove>Remove project & chats</button></div>`;
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
    dialog.querySelector('[data-remove]').onclick=async()=>{
      const button=dialog.querySelector('[data-remove]');button.disabled=true;
      const removed=latestJobs.filter(job=>job.workspace===path);
      removed.forEach(job=>deletedChatIds.add(job.id));latestJobs=visibleJobs(latestJobs);
      if(activeDraftKey==='new:'+path||removed.some(job=>job.id===selectedJobId))newConversation('general',true);
      conversationMutationEpoch++;removingProjects.add(path);hiddenProjects.add(path);rememberedProjects.delete(path);
      lastWorkspaceData={...lastWorkspaceData,hidden:[...hiddenProjects],workspaces:lastWorkspaceData.workspaces.filter(item=>item.id!==path)};
      dialog.close();lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();
      try {const response=await fetch('/api/workspaces/remove',{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({path,delete_chats:true}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok)throw Error(data.error);conversationMutationEpoch++;removed.forEach(job=>{confirmedDeletedChatIds.add(job.id);discardDraft(job.id);});discardDraft('new:'+path);removingProjects.delete(path);cacheDeletionState();}
      catch(error){conversationMutationEpoch++;removed.forEach(job=>{deletedChatIds.delete(job.id);if(!latestJobs.some(item=>item.id===job.id))latestJobs.push(job);});removingProjects.delete(path);hiddenProjects.delete(path);rememberedProjects.add(path);lastWorkspaceData={...lastWorkspaceData,hidden:[...hiddenProjects],workspaces:[...lastWorkspaceData.workspaces,{id:path,name:projectName(path)}]};lastJobsSignature='';renderTaskList(latestJobs);cacheDeletionState();mutationError(`Removal not confirmed. Project restored. ${error.message||''}`);}
    };document.body.append(dialog);dialog.showModal();
  }
  function openGitSetup(workspace) {
    if(!workspace||workspace==='general')return;
    window.gitManager.open({
      workspace, name:projectName(workspace),
      onPush:()=>openPushDialog(workspace),
      onPrepare:()=>{
        newConversation(workspace);
        if(promptInput.value||window.workspaceFeatures.draftItems().length){
          mutationError('Your draft is still here. Send it or clear it before preparing a commit.');
          return;
        }
        setProvider('codex');
        promptInput.value='请检查这个项目的 Git 状态，排除密钥、环境文件、依赖、缓存和不适合提交的大文件。检查已有改动并运行相关测试；没有阻碍时，仅暂存确认属于本次任务的文件并创建本地 commit。不要 push，也不要修改 GitHub 仓库。';
        persistComposerDrafts();resizeComposer();updateSendState();promptInput.focus();
      }
    });
  }
  function openPushDialog(workspace) {
    if(!workspace||workspace==='general'||document.querySelector('.push-dialog'))return;
    const dialog=document.createElement('dialog');dialog.className='project-dialog push-dialog';dialog.setAttribute('aria-label','Push commits');
    dialog.innerHTML='<header><h2>Push commits</h2></header><div class="push-body"></div><p class="dialog-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" data-close>Cancel</button><button type="button" data-check>Check again</button><button type="button" class="primary" data-push disabled>Push</button></div>';
    const body=dialog.querySelector('.push-body'),error=dialog.querySelector('.dialog-error'),push=dialog.querySelector('[data-push]'),check=dialog.querySelector('[data-check]'),close=dialog.querySelector('[data-close]');
    let plan=null,busy=false;
    const request=async(path,payload)=>{const response=await fetch(path,{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('control_token')}`,'Content-Type':'application/json'},body:JSON.stringify({workspace,...payload}),signal:AbortSignal.timeout(120000)});const data=await response.json();if(!response.ok)throw Error(data.error||'Git operation failed.');return data;};
    const preview=async()=>{
      plan=null;push.disabled=true;check.disabled=true;error.hidden=true;body.innerHTML='<p class="project-hint" role="status">Checking repository, branch and remote…</p>';
      try {const data=await request('/api/git/preview-push',{});if(!dialog.isConnected)return;plan=data;
        body.innerHTML=`<dl><dt>Repository</dt><dd>${escapeHtml(data.root)}</dd><dt>Local branch</dt><dd>${escapeHtml(data.branch)}</dd><dt>Remote</dt><dd>${escapeHtml(data.remote)} · ${escapeHtml(data.destination)}</dd><dt>Target branch</dt><dd>${escapeHtml(data.target)}${data.new_branch?' · new branch':''}</dd><dt>Commits</dt><dd>${data.count} to push · ${escapeHtml(data.head.slice(0,8))}</dd></dl>${data.protected_name?'<p class="project-hint">You are pushing directly to the main branch. Repository branch protection still applies.</p>':''}<ol class="push-commits">${data.commits.map(commit=>`<li>${escapeHtml(commit)}</li>`).join('')}</ol><p class="project-hint">${data.count?'Push publishes these committed changes only. It does not commit files or merge branches.':'Already up to date.'}</p>`;
        push.disabled=!data.count;push.textContent='Confirm push';
      }catch(reason){body.innerHTML='<button type="button" data-setup>Open Git setup</button>';body.querySelector('[data-setup]').onclick=()=>{dialog.close();dialog.remove();openGitSetup(workspace);};error.textContent=reason.message;error.hidden=false;}finally{check.disabled=false;}
    };
    push.onclick=async()=>{if(!plan||busy)return;busy=true;push.disabled=true;check.disabled=true;close.disabled=true;push.textContent='Pushing…';error.hidden=true;
      try {const result=await request('/api/git/push',{token:plan.token});body.innerHTML=`<p role="status">${escapeHtml(result.message)}</p>`;push.hidden=true;check.hidden=true;close.textContent='Done';}
      catch(reason){error.textContent=`${reason.message} Check again to verify the remote before retrying.`;error.hidden=false;push.textContent='Confirm push';}
      finally{plan=null;busy=false;close.disabled=false;check.disabled=false;}
    };
    check.onclick=preview;close.onclick=()=>{if(!busy)dialog.close();};dialog.oncancel=event=>{if(busy)event.preventDefault();};dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();preview();
  }
  function refreshMobile(){
    conversationMutationEpoch++;
    workspaceRefreshedAt=0;
    localStorage.removeItem('workspace_snapshot');
    document.querySelector('.chat-complete')?.remove();
    cancelPoll();void poll(true);
  }
  document.querySelector('#browseMac').onclick=()=>{
    const search=document.querySelector('#taskSearch');
    window.macChats.browse({escape:escapeHtml,project:projectName,query:search.value,markdown,changed:refreshMobile,
      select(job){
        search.value='';taskView='recent';localStorage.setItem('task_view',taskView);
        latestJobs=[job,...latestJobs.filter(j=>j.id!==job.id)];
        openJob(job);
      }});
  };
  // Read markers are per browser and contain only IDs, dates and task states.
  function markUpdates(jobs){
    const key='chat_reads_'+cacheScope();
    const previous=JSON.parse(localStorage.getItem(key)||'{}')||{};
    const next={};
    const busy=state=>['running','queued','mac_busy'].includes(state);
    for(const job of jobs){
      const old=previous[job.id],at=job.updated_at||job.created_at;
      const done=old&&busy(old.state)&&!busy(job.state)&&!job.mac_notice;
      job.unread=Boolean(job.id!==selectedJobId&&!busy(job.state)&&old&&(old.unread||done||at>old.at));
      next[job.id]={at,state:job.state,unread:job.unread};
    }
    const encoded=JSON.stringify(next);
    if(encoded!==JSON.stringify(previous))localStorage.setItem(key,encoded);
  }
  async function decorate(signal) {
    if(folderRenamePending)return;
    const requestEpoch=conversationMutationEpoch;
    const token = localStorage.getItem("control_token");
    if (!token) return;
    const headers={Authorization:`Bearer ${token}`,'X-Selected-Chat':selectedJobId};
    const workspaceRequest=Date.now()-workspaceRefreshedAt>15000
      ? fetch('/api/workspaces',{headers,signal,cache:'no-store'}).then(async response=>{if(!response.ok)return null;workspaceRefreshedAt=Date.now();return response.json();}).catch(()=>null)
      : Promise.resolve(null);
    const response = await fetch("/api/jobs", { headers,signal,cache:'no-store' });
    if(signal.aborted)return;
    if (!response.ok) {if(response.status===401)localStorage.removeItem('workspace_snapshot');return;}
    const payload = await response.json();
    if(signal.aborted||requestEpoch!==conversationMutationEpoch)return;
    lastSuccessfulPoll = Date.now();
    activitySyncPending = false;
    if (payload.server_time) serverClockOffset = Date.parse(payload.server_time) - Date.now();
    const jobs = visibleJobs(mergePending(payload.jobs || []));
    try{markUpdates(jobs);}catch(_){/* Browsing also works without storage. */}
    latestJobs = jobs;
    renderTaskList(jobs);
    const immediate=jobs.find(job=>job.id===selectedJobId);
    if(selectedJobId&&!immediate&&!isSubmitting()&&!pendingSubmissions.has(selectedJobId)){
      newConversation('general',true);
    }
    if(immediate&&!immediate.cachedSummary){
      if(initialAgentPending===immediate.id){
        restoreAgent(readDraft(immediate.id),immediate);
        initialAgentPending=null;
      }
      window.renderMessages(immediate);
    }
    else if(!selectedJobId){document.querySelector('#messages').innerHTML='<div class="welcome"><h3>What would you like to do?</h3><p>Choose an agent and start a conversation.</p></div>';}
    document.querySelector('#historySync')?.remove();
    const workspaceData=mergeProjectSettings(await workspaceRequest || lastWorkspaceData);
    if(signal.aborted||requestEpoch!==conversationMutationEpoch)return;
    lastWorkspaceData=workspaceData;
    hiddenProjects=new Set([...(workspaceData.hidden||[]),...removingProjects]);
    projectSettings=workspaceData.settings||{};
    rememberedProjects.clear();(workspaceData.workspaces||[]).forEach(item=>rememberedProjects.add(item.id));
    renderTaskList(jobs);
    const selectedJob = jobs.find((job) => job.id === selectedJobId);
    if (selectedJob&&!selectedJob.cachedSummary) {
      // Polling updates history only. The composer owns the next reply's model.
      // A pending chat receiving its server ID is not a user switching chats.
      window.renderMessages(selectedJob);
    }
    updateSendState();
    const workspaceSelect = document.querySelector("#workspace");
    if (workspaceSelect && !workspaceSelect.dataset.loaded) {
      const previous = selectedJob?.workspace || (activeDraftKey.startsWith('new:')?activeDraftKey.slice(4):'general');
      workspaceSelect.replaceChildren(new Option('General','general'),...(workspaceData.workspaces || []).map((item) => new Option(item.name, item.id)));
      if(![...workspaceSelect.options].some(option=>option.value===previous))workspaceSelect.add(new Option(projectName(previous),previous));
      if ([...workspaceSelect.options].some((option) => option.value === previous)) workspaceSelect.value = previous;
      workspaceSelect.onchange = () => {
        if(!selectedJobId)switchComposerDraft(`new:${workspaceSelect.value}`);
        localStorage.setItem("selected_workspace", workspaceSelect.value);
        syncWorkspacePicker(); renderTaskList(latestJobs);
      };
      workspaceSelect.dataset.loaded = "1";
      syncWorkspacePicker();
    }
    const pendingJob = sessionStorage.getItem("pending_job");
    const pending = jobs.find((job) => job.id === pendingJob);
    if (pending) {
      sessionStorage.removeItem("pending_job");
      openJob(pending);
    }
    document.querySelector("#commit-workspace")?.remove();
    document.querySelector('#composerPush')?.remove();
    document.querySelector('#new-workspace')?.remove();
    syncWorkspacePicker();
    saveWorkspaceSnapshot(jobs,workspaceData);
    document.querySelectorAll(".log").forEach((log) => {
      if (log.dataset.formatted) return;
      const raw = log.textContent || "";
      if (!raw.includes('"item"') && !raw.includes('"type":"thread')) return;
      const blocks = [];
      raw.split("\n").forEach((line) => {
        if (!line.trim()) return;
        try {
          const event = JSON.parse(line);
          const item = event.item || {};
          if (item.type === "agent_message") blocks.push(`Reply\n${item.text || ""}`);
          else if (item.type === "command_execution") blocks.push(`Running command\n$ ${item.command || ""}`);
          else if (item.type === "command_execution_output") blocks.push(`Output\n${item.aggregated_output || ""}`);
          else if (item.type === "error") blocks.push(`Notice\n${item.message || ""}`);
        } catch (_) {
          if (line.trim()) blocks.push(line);
        }
      });
      if (blocks.length) log.textContent = blocks.join("\n\n");
      log.dataset.formatted = "1";
    });
  }
  let polling = null;
  let lastPollStarted=0,workspaceRefreshedAt=0;
  let lastWorkspaceData={workspaces:[],hidden:[],settings:{}};
  let snapshotSignature='';
  function saveWorkspaceSnapshot(jobs,workspaces) {
    const signature=JSON.stringify([selectedJobId,workspaces,jobs.map(job=>[job.id,job.title,job.updated_at,job.state,job.turns?.length])]);
    if(signature===snapshotSignature)return;snapshotSignature=signature;
    const compact=jobs.filter(job=>!job.id.startsWith('pending-')).map(job=>{const {turns,output,prompt,...meta}=job;
      if(job.mac_thread)return {...meta,cachedSummary:true,turns:[]};return {...meta,cachedSummary:Boolean(job.cachedSummary)||job.id!==selectedJobId,turns:job.id===selectedJobId?(turns||[]).filter(t=>!t.local_pending).slice(-4):[]};});
    try{const value=JSON.stringify({scope:cacheScope(),selectedJobId,jobs:compact,workspaces,savedAt:Date.now()});if(value.length<2000000)localStorage.setItem('workspace_snapshot',value);}catch(_){/* Storage may be full or disabled. Live history still works. */}
  }
  function restoreWorkspaceSnapshot() {
    if(!localStorage.getItem('control_token'))return;
    try {
      const deleted=JSON.parse(localStorage.getItem('deleted_chats')||'null');
      if(deleted?.scope===cacheScope())for(const id of deleted.ids||[]){deletedChatIds.add(id);confirmedDeletedChatIds.add(id);}
      const saved=JSON.parse(localStorage.getItem('workspace_snapshot')||'null');
      if(!saved||saved.scope!==cacheScope()||Date.now()-saved.savedAt>7*86400000)return;
      latestJobs=visibleJobs(saved.jobs||[]);lastWorkspaceData=saved.workspaces||lastWorkspaceData;
      hiddenProjects=new Set(lastWorkspaceData.hidden||[]);projectSettings=lastWorkspaceData.settings||{};
      (lastWorkspaceData.workspaces||[]).forEach(item=>rememberedProjects.add(item.id));
      if(!initialLocation&&!selectedJobId&&saved.selectedJobId&&!saved.selectedJobId.startsWith('pending-')){
        selectedJobId=saved.selectedJobId;
        activeDraftKey=selectedJobId;
      }
      const selected=latestJobs.find(job=>job.id===selectedJobId);
      renderTaskList(latestJobs);
      if(selected&&!selected.cachedSummary){selectWorkspace(selected.workspace);window.renderMessages(selected);}
      updateSendState();
      const notice=document.createElement('span');notice.id='historySync';notice.textContent='Syncing…';document.querySelector('.top-left').append(notice);
    }catch(_){localStorage.removeItem('workspace_snapshot');}
  }
  // A suspended mobile fetch must not block a fresh foreground request.
  function cancelPoll() {
    if (!polling) return;
    clearTimeout(polling.timeout);
    polling.controller.abort();
    polling = null;
  }
  const poll = async (force=false) => {
    if (polling || document.hidden) return;
    const active=latestJobs.some(job=>['running','queued','mac_busy'].includes(job.state));
    if(!force&&Date.now()-lastPollStarted<(active?1200:5000))return;
    lastPollStarted=Date.now();
    const request = {controller:new AbortController(), started:Date.now()};
    request.timeout = setTimeout(() => request.controller.abort(),15000);
    polling = request;
    try { await decorate(request.controller.signal); } catch (_) { /* Connection status is handled by updateHealth. */ }
    finally {
      clearTimeout(request.timeout);
      // An aborted background request may settle after its replacement.
      if (polling === request) polling = null;
    }
  };
  function resumeLiveUpdates() {
    if (document.hidden) return;
    // Safari can emit visibilitychange, pageshow and focus together.
    if (polling && Date.now() - polling.started < 500) return;
    cancelPoll();
    activitySyncPending = true;
    updateActivityClocks();
    void poll(true);
    void updateHealth();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelPoll(); activitySyncPending = true; }
    else resumeLiveUpdates();
  });
  window.addEventListener('pagehide', () => { cancelPoll(); activitySyncPending = true; });
  window.addEventListener('pageshow', resumeLiveUpdates);
  window.addEventListener('focus', resumeLiveUpdates);
  window.addEventListener('online', resumeLiveUpdates);
  restoreWorkspaceSnapshot();
  let initialAgentPending=selectedJobId||null;
  initDrafts();
  poll();
  if(localStorage.getItem('control_token')) window.workspaceFeatures?.loadModels().catch(()=>{});
  setInterval(poll, 1200);
})();
