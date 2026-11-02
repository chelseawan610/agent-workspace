(function (root) {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const md = root.markdownit({html:false, linkify:true, breaks:false, typographer:false});
  md.renderer.rules.link_open = (tokens,index,options,env,self) => {
    tokens[index].attrSet('target','_blank');
    tokens[index].attrSet('rel','noopener noreferrer');
    return self.renderToken(tokens,index,options);
  };
  // Do not load arbitrary remote images automatically from model output.
  md.renderer.rules.image = (tokens,index) => {
    const token=tokens[index], src=token.attrGet('src')||'';
    return /^https?:\/\//i.test(src) ? `<a href="${escape(src)}" target="_blank" rel="noopener noreferrer">${escape(token.content || 'View image')}</a>` : escape(token.content);
  };
  md.renderer.rules.table_open = () => '<div class="table-scroll" tabindex="0" role="region" aria-label="Table"><table>\n';
  md.renderer.rules.table_close = () => '</table></div>\n';
  const codeBlock = (code,language='') => {
    const name=language.trim().split(/\s+/)[0].slice(0,30);
    let body=escape(code);
    if(code.length<100000 && name && root.hljs?.getLanguage(name)) {
      try{body=root.hljs.highlight(code,{language:name,ignoreIllegals:true}).value;}catch(_){}
    }
    return `<div class="code-card"><div class="code-toolbar"><span>${escape(name||'Code')}</span><button type="button" class="copy-code" aria-label="Copy code">Copy</button></div><pre><code>${body}</code></pre></div>`;
  };
  md.renderer.rules.fence=(tokens,index)=>codeBlock(tokens[index].content,tokens[index].info);
  md.renderer.rules.code_block=(tokens,index)=>codeBlock(tokens[index].content);
  function splitResponse(items,state) {
    // exec JSON does not always carry a message phase. Only promote the final
    // message after a successful turn, and only if no tool work follows it.
    const meaningful=items.filter(item=>item.type!=='error');
    const last=meaningful.at(-1);
    const final=state==='succeeded' && last?.type==='agent_message' ? last : null;
    return {final, activity:items.filter(item=>item!==final)};
  }
  root.chatPresentation={markdown:text=>md.render(String(text||'')),splitResponse};
})(typeof window==='undefined'?globalThis:window);
