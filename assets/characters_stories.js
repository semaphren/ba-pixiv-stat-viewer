/* Shared story selection and chart markers for IP and student time series. */
(function(root,factory){
  'use strict';const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CharacterStories=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name=(story,I)=>story.names?.[I.language]||story.names?.ko||story.names?.ja||story.names?.en||story.id;
  const searchText=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
  function studentSearch(characters=[],characterStories={},aliases=new Map()){
    const records=characters.filter(character=>character.enabled!==false&&characterStories[character.id]?.length).map(character=>({
      stories:characterStories[character.id],
      terms:[...Object.values(character.names||{}).flatMap(names=>[names.given,names.full]),...Object.values(aliases.get?.('character.'+character.id)||{}).flatMap(value=>String(value).split('|'))].filter(Boolean).map(searchText)
    }));
    return query=>{
      query=searchText(query);const matches=new Set();
      if(query)for(const record of records)if(record.terms.some(term=>term.includes(query)))for(const id of record.stories)matches.add(id);
      return matches;
    };
  }
  function normalize(state={}){return {selected:new Set(state.selected||[]),jp:state.jp!==false,global:state.global===true,q:String(state.q||''),type:['all','main','event'].includes(state.type)?state.type:'all',desc:state.desc===true};}
  function filtered(stories,state,I,studentMatches=new Set()){
    const query=searchText(state.q);
    return stories.filter(story=>(state.type==='all'||story.type===state.type)&&(!query||studentMatches.has(story.id)||searchText([name(story,I),...Object.values(story.names||{}),story.jp,story.global,String(story.episodeStart??''),String(story.episodeEnd??'')].join(' ')).includes(query)))
      .slice().sort((a,b)=>{if(!a.jp||!b.jp)return a.jp?-1:b.jp?1:String(a.id).localeCompare(String(b.id));return (state.desc?-1:1)*a.jp.localeCompare(b.jp)||String(a.id).localeCompare(String(b.id));});
  }
  function group(stories,state,I){
    const selected=new Set(state.selected||[]),groups=new Map();
    for(const story of stories)if(selected.has(String(story.id)))for(const region of ['jp','global']){
      const day=story[region];if(!state[region]||!/^\d{4}-\d{2}-\d{2}$/.test(day||''))continue;
      const key=day+'|'+region;if(!groups.has(key))groups.set(key,{key,date:day,region,names:[],ids:[]});
      const target=groups.get(key),title=name(story,I);if(!target.names.includes(title))target.names.push(title);target.ids.push(String(story.id));
    }
    return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.region.localeCompare(b.region));
  }
  function markerHTML(groups,{x,y1,y2,min,max,focusable=true}){
    return groups.filter(marker=>(!min||marker.date>=min)&&(!max||marker.date<=max)).map(marker=>{
      const xx=x(marker.date);if(!Number.isFinite(xx))return '';
      return `<g class="story-marker story-marker-${marker.region}${marker.preview?' is-preview':''}" data-story-marker="${esc(marker.key)}"${focusable?' tabindex="0"':''} role="img" aria-label="${esc(marker.date+' · '+marker.names.join(' / '))}"><line class="story-marker-line" x1="${xx}" x2="${xx}" y1="${y1}" y2="${y2}"/><line class="story-marker-hit" x1="${xx}" x2="${xx}" y1="${y1}" y2="${y2}"/></g>`;
    }).join('');
  }
  function create(api){
    const {container,stories,I18n:I}=api,prefix=api.prefix||'stories',t=(key,p)=>I.t(key,p),tx=(key,p)=>esc(t(key,p));
    const findStudentStories=studentSearch(api.characters,api.characterStories,I.aliases);
    let state=normalize(api.state),disposed=false;const $=suffix=>container.querySelector('#'+prefix+'-'+suffix);
    function getState(){return {...state,selected:new Set(state.selected)};}
    function changed(){api.onChange?.(getState());}
    function orderLabel(){return t('story.sort_date',{order:t(state.desc?'sort.desc':'sort.asc')});}
    function list(){
      api.onPreview?.(null);
      const rows=filtered(stories,state,I,findStudentStories(state.q));
      $('story-order').innerHTML=globalThis.CharacterUI.action(state.desc?'sort.desc':'sort.asc',esc(orderLabel()));$('story-order').setAttribute('aria-pressed',String(state.desc));
      $('story-count').textContent=t('overview.story_count',{visible:I.number(rows.length,0),selected:I.number(state.selected.size,0)});
      $('story-list').innerHTML=rows.length?rows.map(story=>`<label class="story-choice${state.selected.has(String(story.id))?' is-selected':''}"><input type="checkbox" data-story-choice="${esc(story.id)}"${state.selected.has(String(story.id))?' checked':''}><span class="story-choice-image">${story.image?`<img loading="lazy" src="${esc(story.image)}" alt="">`:''}</span><span class="story-choice-copy"><strong>${esc(name(story,I))}</strong><span class="story-choice-dates"><span>${tx('overview.server.jp')} ${esc(story.jp||'—')}</span><span>${tx('overview.server.global')} ${esc(story.global||'—')}</span><span>${tx('overview.type.'+story.type)}</span></span></span></label>`).join(''):`<p>${tx('empty.filtered')}</p>`;
      for(const checkbox of container.querySelectorAll('[data-story-choice]'))checkbox.onchange=e=>{const id=e.target.dataset.storyChoice;if(e.target.checked)state.selected.add(id);else state.selected.delete(id);list();changed();};
      if(api.onPreview)for(const card of container.querySelectorAll('.story-choice')){const story=stories.find(row=>String(row.id)===card.querySelector('[data-story-choice]').dataset.storyChoice);card.onpointerenter=()=>api.onPreview(story);card.onpointerleave=()=>api.onPreview(null);card.onfocusin=()=>api.onPreview(story);card.onfocusout=()=>api.onPreview(null);}
    }
    function render(next){
      if(disposed)return;if(next)state=normalize(next);
      container.classList.add('story-selector');
      container.innerHTML=`<div class="story-selector-heading"><h2>${tx(api.headingKey||'overview.stories')}</h2><span class="story-server-toggles"><label class="settings-choice"><input type="checkbox" id="${prefix}-jp"${state.jp?' checked':''}>${tx('overview.server.jp')}</label><label class="settings-choice"><input type="checkbox" id="${prefix}-global"${state.global?' checked':''}>${tx('overview.server.global')}</label></span></div><p class="small story-selector-note">${tx(api.noteKey||'overview.stories_note')}</p><div class="story-selector-tools filter-toolbar"><label class="field search-field">${tx('search.label')}<input id="${prefix}-story-search" type="search" value="${esc(state.q)}" placeholder="${tx('overview.story_search')}" aria-label="${tx('overview.story_search')}"></label><label class="field">${tx('overview.story_type')} <select id="${prefix}-story-type">${['all','main','event'].map(type=>`<option value="${type}"${type===state.type?' selected':''}>${tx('overview.type.'+type)}</option>`).join('')}</select></label><button id="${prefix}-story-order" type="button" aria-pressed="${state.desc}">${esc(orderLabel())}</button><button id="${prefix}-story-clear">${globalThis.CharacterUI.action('overview.clear_stories',tx('overview.clear_stories'))}</button></div><p id="${prefix}-story-count" class="small"></p><div id="${prefix}-story-list" class="story-choice-grid"></div>`;
      $('story-search').oninput=e=>{state.q=e.target.value;list();changed();};$('story-type').onchange=e=>{state.type=e.target.value;list();changed();};
      $('story-order').onclick=()=>{state.desc=!state.desc;list();changed();};
      $('story-clear').onclick=()=>{state.selected.clear();list();changed();};
      for(const region of ['jp','global'])$(region).onchange=e=>{state[region]=e.target.checked;changed();};
      list();
    }
    render();return {render,getState,dispose(){disposed=true;}};
  }
  function createHover({container,I18n:I,getMarkers}){
    let disposed=false,lastEvent=null;const document=container.ownerDocument||globalThis.document;
    const tooltip=document.createElement('div');tooltip.className='story-marker-tooltip';tooltip.hidden=true;tooltip.setAttribute('role','status');
    container.classList.add('story-marker-host');container.append(tooltip);
    function clear(){for(const marker of container.querySelectorAll('.story-marker'))marker.classList.remove('is-hovered');tooltip.hidden=true;}
    function svgX(svg,event){
      if(svg.createSVGPoint&&svg.getScreenCTM?.()){const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;return point.matrixTransform(svg.getScreenCTM().inverse()).x;}
      const rect=svg.getBoundingClientRect(),width=Number((svg.getAttribute('viewBox')||'0 0 1000 200').split(/\s+/)[2]);return (event.clientX-rect.left)*width/rect.width;
    }
    function move(event){
      if(disposed)return;lastEvent={clientX:event.clientX,clientY:event.clientY,pointerType:event.pointerType};clear();
      let svg=event.target?.closest?.('svg');
      if(!svg||![...container.querySelectorAll('svg')].includes(svg))svg=[...container.querySelectorAll('svg')].find(candidate=>{const rect=candidate.getBoundingClientRect();return event.clientY>=rect.top&&event.clientY<=rect.bottom&&event.clientX>=rect.left&&event.clientX<=rect.right;});
      if(!svg)return;
      const xx=svgX(svg,event),rect=svg.getBoundingClientRect(),width=Number((svg.getAttribute('viewBox')||'0 0 1000 200').split(/\s+/)[2]),threshold=(event.pointerType==='touch'?15:8)*width/Math.max(1,rect.width);
      const hits=[...svg.querySelectorAll('.story-marker')].map(node=>({key:node.dataset.storyMarker,node,distance:Math.abs(Number(node.querySelector('.story-marker-line')?.getAttribute('x1'))-xx)})).filter(item=>item.distance<=threshold);
      if(!hits.length)return;
      const best=Math.min(...hits.map(hit=>hit.distance)),keys=new Set(hits.filter(hit=>hit.distance<=best+.5).map(hit=>hit.key)),markers=getMarkers().filter(marker=>keys.has(marker.key));
      if(!markers.length)return;
      for(const node of container.querySelectorAll('.story-marker'))if(keys.has(node.dataset.storyMarker))node.classList.add('is-hovered');
      if(!tooltip.parentElement)container.append(tooltip);
      tooltip.innerHTML=markers.map(marker=>`<div><b>${esc(marker.date)} · ${esc(I.t('overview.server.'+marker.region))}</b>${marker.names.map(title=>'<span>'+esc(title)+'</span>').join('')}</div>`).join('');
      tooltip.hidden=false;const host=container.getBoundingClientRect(),maxLeft=Math.max(4,host.width-Math.min(320,host.width-8)-4),left=Math.max(4,Math.min(maxLeft,event.clientX-host.left+12));tooltip.style.left=left+'px';tooltip.style.top=Math.max(4,event.clientY-host.top+14)+'px';
    }
    const leave=()=>{lastEvent=null;clear();};
    const focus=event=>{const marker=event.target?.closest?.('.story-marker');if(!marker)return;const r=marker.querySelector('.story-marker-line').getBoundingClientRect();move({target:marker,clientX:r.left,clientY:r.top+12,pointerType:'keyboard'});};
    const key=event=>{if(event.key==='Escape'&&event.target?.closest?.('.story-marker')){event.preventDefault();leave();}};
    container.addEventListener('pointermove',move,true);container.addEventListener('pointerdown',move,true);container.addEventListener('pointerleave',leave);
    container.addEventListener('focusin',focus);container.addEventListener('focusout',leave);container.addEventListener('keydown',key);
    return {move,clear:leave,refresh(){if(lastEvent)move(lastEvent);},dispose(){disposed=true;lastEvent=null;container.removeEventListener('pointermove',move,true);container.removeEventListener('pointerdown',move,true);container.removeEventListener('pointerleave',leave);container.removeEventListener('focusin',focus);container.removeEventListener('focusout',leave);container.removeEventListener('keydown',key);clear();tooltip.remove();}};
  }
  return {create,group,markerHTML,createHover,filtered,studentSearch};
});
