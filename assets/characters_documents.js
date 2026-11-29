/* Local Markdown pages with optional TeX math; no CDN or private inputs. */
(function(root,factory){
  'use strict';
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CharacterDocuments=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const sources=new Map(),scripts=new Map();
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function safeURL(value,base,image=false){
    if(/[\u0000-\u0020\u007f]/.test(value))return null;
    if(!image&&value.startsWith('#/'))return value;
    try{const url=new URL(value,base);return (image?['https:','http:']:['https:','http:','mailto:']).includes(url.protocol)?url.href:null;}catch(_){return null;}
  }
  function render(source,{marked,katex,base}){
    if(!source.trim())return '';
    const math=token=>katex?katex.renderToString(token.text,{displayMode:token.display,throwOnError:false,trust:false,maxExpand:1000,maxSize:20,output:'htmlAndMathml'}):'<code>'+escape(token.raw)+'</code>';
    const parser=new marked.Marked({gfm:true,breaks:false,renderer:{
      html(token){return escape(token.text);},
      link(token){const label=this.parser.parseInline(token.tokens),url=safeURL(token.href,base);return url?`<a href="${escape(url)}"${url.startsWith('#/')?'':' target="_blank" rel="noopener noreferrer"'}>${label}</a>`:label;},
      image(token){const url=safeURL(token.href,base,true);return url?`<img src="${escape(url)}" alt="${escape(token.text)}" loading="lazy">`:escape(token.text);},
      table(token){return '<div class="document-table">'+marked.Renderer.prototype.table.call(this,token)+'</div>';}
    },extensions:[
      {name:'documentMathBlock',level:'block',start:src=>src.indexOf('$$'),tokenizer(src){const match=/^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$(?:[ \t]*(?:\n|$))/.exec(src);if(match)return {type:'documentMathBlock',raw:match[0],text:match[1],display:true};},renderer:math},
      {name:'documentMathInline',level:'inline',start:src=>src.indexOf('$'),tokenizer(src){const match=/^\$(?!\$)((?:\\[\s\S]|[^$\\\n])+?)\$(?!\$)/.exec(src);if(match)return {type:'documentMathInline',raw:match[0],text:match[1],display:false};},renderer:math}
    ]});
    return parser.parse(source);
  }
  function script(path){
    if(!scripts.has(path))scripts.set(path,new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.src=path;tag.onload=resolve;tag.onerror=()=>{scripts.delete(path);tag.remove();reject(Error('Document library failed: '+path));};document.head.appendChild(tag);}));
    return scripts.get(path);
  }
  async function libraries(source){
    if(!root.marked)await script('assets/vendor/marked/marked.umd.js');
    if(source.includes('$')&&!root.katex){
      if(!document.getElementById('document-math-css')){const link=document.createElement('link');link.id='document-math-css';link.rel='stylesheet';link.href='assets/vendor/katex/katex.min.css';document.head.appendChild(link);}
      await script('assets/vendor/katex/katex.min.js');
    }
    return {marked:root.marked,katex:root.katex};
  }
  function sourceFor(page,language){
    const source=page.sources?.[language];if(source==null)return null;
    if(!['ko','ja','en'].includes(language)||typeof source!=='string'||!new RegExp('^content/(reports|methods)/[a-z0-9_-]+\\.'+language+'\\.md$').test(source))throw Error('Invalid document source');
    return source;
  }
  async function load(page,language='ko',base=root.location?.href){
    const path=sourceFor(page,language);if(path==null)return null;
    if(!sources.has(path))sources.set(path,fetch(path).then(response=>{if(!response.ok)throw Error('HTTP '+response.status);return response.text();}).catch(error=>{sources.delete(path);throw error;}));
    const source=await sources.get(path);
    if(!source.trim())return '';
    return render(source,{...await libraries(source),base:new URL(path,base).href});
  }
  return {render,load,safeURL,sourceFor};
});
