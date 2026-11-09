(function (root) {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const md = root.markdownit({html:false, linkify:true, breaks:false, typographer:false});
  const previewableFile = /(?:^|\/)(?:Dockerfile|Makefile|README|LICENSE|AGENTS\.md|[^/]+\.(?:c|cc|cpp|cs|css|csv|docx|go|h|html?|ipynb|java|js|json|jsx|log|md|mjs|pdf|pptx|py|r|rb|rs|sh|sql|swift|toml|ts|tsx|txt|xlsx|xml|ya?ml|zsh))$/i;
  const defaultValidateLink = md.validateLink.bind(md);
  md.validateLink = href => /^file:\/\/\//i.test(href) || defaultValidateLink(href);
  function localFileReference(value) {
    let href=String(value||'').trim();
    try{href=decodeURIComponent(href);}catch(_){}
    if(/^file:\/\/\//i.test(href))href=href.replace(/^file:\/\//i,'');
    if(/^(?:[a-z][a-z\d+.-]*:\/\/|mailto:|tel:|data:|javascript:)/i.test(href))return null;
    let line=0;
    const hash=href.match(/#L?(\d+)(?:-L?\d+)?$/i);
    if(hash){line=Number(hash[1]);href=href.slice(0,hash.index);}
    else if(href.includes('#'))href=href.slice(0,href.indexOf('#'));
    const queryIndex=href.indexOf('?');
    if(queryIndex>=0){
      const query=href.slice(queryIndex+1),match=query.match(/(?:^|&)line=(\d+)(?:&|$)/i);
      if(match)line=Number(match[1]);
      href=href.slice(0,queryIndex);
    }
    const suffix=href.match(/:(\d+)(?::\d+)?$/);
    if(suffix){line=Number(suffix[1]);href=href.slice(0,suffix.index);}
    const explicit=/^(?:\/|~\/|\.\.?\/)/.test(href);
    if(!href || (!explicit && !previewableFile.test(href)))return null;
    return {path:href,line:Number.isSafeInteger(line)&&line>0?line:0};
  }
  md.renderer.rules.link_open = (tokens,index,options,env,self) => {
    const href=tokens[index].attrGet('href')||'';
    const local=localFileReference(href);
    if(local){
      tokens[index].attrSet('href','#');
      tokens[index].attrSet('data-local-file',local.path);
      if(local.line)tokens[index].attrSet('data-local-line',String(local.line));
      tokens[index].attrSet('aria-label',`Preview ${local.path.split('/').pop()} in app${local.line?`, line ${local.line}`:''}`);
      tokens[index].attrSet('title','Preview in app');
    }else{
      tokens[index].attrSet('target','_blank');
      tokens[index].attrSet('rel','noopener noreferrer');
    }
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
  root.chatPresentation={markdown:text=>md.render(String(text||'')),splitResponse,localFileReference};
})(typeof window==='undefined'?globalThis:window);
