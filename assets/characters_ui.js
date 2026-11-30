/* Shared presentation and accessible inspection; no metric calculations. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterUI=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DEFAULT_WINDOW_DAYS=7;
  const normalizeWindowDays=value=>Math.max(1,Math.min(365,Math.floor(Number(value))||DEFAULT_WINDOW_DAYS));
  let currentWindowDays=DEFAULT_WINDOW_DAYS;
  function windowDays(value){
    if(value!=null){currentWindowDays=normalizeWindowDays(value);try{sessionStorage.setItem('characters.windowDays',String(currentWindowDays));}catch(_){}return currentWindowDays;}
    try{const saved=sessionStorage.getItem('characters.windowDays');if(saved!=null)currentWindowDays=normalizeWindowDays(saved);}catch(_){}
    return currentWindowDays;
  }
  function sameHistoryState(a,b,seen=new Set()){
    if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return Object.is(a,b);
    // Only compare the plain data used by viewer routes. Let native History
    // validate other structured-clone types instead of guessing equality.
    const plain=value=>Array.isArray(value)||Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null;
    if(!plain(a)||!plain(b)||Array.isArray(a)!==Array.isArray(b)||seen.has(a))return false;
    if(Array.isArray(a)&&a.length!==b.length)return false;
    const keys=Object.keys(a);if(keys.length!==Object.keys(b).length)return false;
    seen.add(a);const equal=keys.every(key=>Object.prototype.hasOwnProperty.call(b,key)&&sameHistoryState(a[key],b[key],seen));seen.delete(a);return equal;
  }
  function replaceState(data,title,url){
    let unchanged=false;
    try{const target=url==null?location.href:new URL(url,location.href).href;unchanged=target===location.href&&sameHistoryState(history.state,data);}catch(_){}
    if(unchanged)return false;
    history.replaceState(data,title,url);return true;
  }
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function portraitAttributes(path,width){
    if(!/^assets\/portrait\/[\w-]+\.webp$/.test(path||''))return `src="${esc(path)}"`;
    return `src="${esc(path)}" srcset="${esc(path.replace('/portrait/','/portrait_small/'))} 126w, ${esc(path)} 252w" sizes="${Math.ceil(width)}px"`;
  }
  function icon(name){
    const paths={undo:'M8 4L3 9l5 5M3 9h10a7 7 0 0 1 0 14',redo:'M16 4l5 5-5 5M21 9h-10a7 7 0 0 0 0 14',plus:'M12 5v14M5 12h14',menu:'M4 6h16M4 12h16M4 18h16',close:'M6 6l12 12M18 6L6 18',back:'M19 12H5m6-6-6 6 6 6','sort-asc':'M3 6h5M3 12h9M3 18h13M20 16V4m-3 3 3-3 3 3','sort-desc':'M3 6h13M3 12h9M3 18h5M20 4v12m-3-3 3 3 3-3'};
    paths.edit='M15 5l4 4M4 20l4-1L20 7a2.12 2.12 0 0 0-3-3L5 16l-1 4Z';
    Object.assign(paths,{
      download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
      image:'M3 3h18v18H3ZM3 17l6-6 5 5 3-3 4 4M16 7h.01',
      'zoom-in':'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM15 15l6 6M7 10h6M10 7v6',
      'zoom-out':'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM15 15l6 6M7 10h6',
      lock:'M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0v4M12 14v3',
      unlock:'M5 10h14v11H5ZM8 10V6a4 4 0 0 1 7.5-2M12 14v3',
      reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
      'filter-reset':'M3 4h18l-7 8v7l-4 2v-9ZM17 16l5 5M22 16l-5 5',
      range:'M4 5v14M20 5v14M9 8l-4 4 4 4M5 12h14m-4-4 4 4-4 4',
      size:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6',
      select:'M3 3h18v18H3Zm4 9 3 3 7-7',
      deselect:'M3 3h18v18H3ZM7 12h10',
      grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
      list:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
      tier:'M3 4h18v16H3ZM3 9h18M3 14h18M8 4v16',
      distribution:'M3 3v18h18M6 17V9h3v8M12 17V5h3v12M18 17v-5h3v5',
      changes:'M7 20V4m-4 4 4-4 4 4M17 4v16m-4-4 4 4 4-4',
      calendar:'M4 5h16v16H4ZM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2',
      link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
      search:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM15 15l6 6',
      box:'M3 12h18M3 8v8m18-8v8M7 5h10v14H7Zm5 0v14'
    });
    const path=paths[name]||paths.close;
    return `<svg class="ui-icon" data-ui-icon="${esc(name)}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
  }
  const ACTION_ICONS=Object.freeze(Object.fromEntries([
    ['download',['actions.csv','actions.json','rank.csv','overview.csv_posts','overview.csv_students','overview.csv_effective']],
    ['image',['actions.png','export.png_busy']],['zoom-in',['rank.zoom_in']],['zoom-out',['rank.zoom_out']],
    ['lock',['chart.zoom_locked']],['unlock',['chart.zoom_allowed']],
    ['filter-reset',['filter.reset','pairs.reset']],['reset',['actions.reset','groups.reset','groups.revert','compare.reset_all','compare.clear']],
    ['range',['chart.reset_range','chart.reset']],['size',['chart.reset_size']],
    ['select',['rank.select_visible','compare.select_all','compare.select_unassigned','groups.use_forms']],
    ['deselect',['rank.clear_visible','rank.clear_all','overview.clear_stories']],
    ['undo',['groups.undo','compare.undo','relations.restore','relations.restore_all']],['redo',['compare.redo']],
    ['sort-asc',['sort.asc']],['sort-desc',['sort.desc']],
    ['grid',['rank.view.grid']],['list',['rank.view.list']],['tier',['rank.view.tier']],['distribution',['rank.view.distribution','compare.plot.view.bar']],['box',['compare.plot.view.box']],['changes',['rank.view.changes']],
    ['calendar',['rank.all_dates']],['link',['actions.share']],['plus',['condition.add','condition.alternative','compare.add']],
    ['search',['condition.search','condition.all','changes.apply']]
  ].flatMap(([icon,keys])=>keys.map(key=>[key,icon]))));
  // Labels are already escaped by the caller, like the adjacent template text.
  function action(key,label){return ACTION_ICONS[key]?icon(ACTION_ICONS[key])+`<span class="ui-action-label" data-ui-action="${esc(key)}">${label}</span>`:label;}
  function actionSelect(selectHTML,name){return `<span class="ui-icon-select">${icon(name)}${selectHTML}</span>`;}
  function zoomLockButton(id,I,controls){
    return `<button type="button" class="chart-zoom-lock" id="${esc(id)}" aria-pressed="true"${controls?` aria-controls="${esc(controls)}"`:''} title="${esc(I.t('chart.zoom_unlock'))}" aria-label="${esc(I.t('chart.zoom_unlock'))}">${action('chart.zoom_locked',esc(I.t('chart.zoom_locked')))}</button>`;
  }
  function bindZoomLock(button,{I,container}){
    let locked=true,disposed=false;
    function sync(){
      container?.setAttribute('data-zoom-locked',String(locked));if(!button)return;
      const state=locked?'chart.zoom_locked':'chart.zoom_allowed',actionKey=locked?'chart.zoom_unlock':'chart.zoom_lock';
      button.innerHTML=action(state,esc(I.t(state)));button.setAttribute('aria-pressed',String(locked));button.setAttribute('title',I.t(actionKey));button.setAttribute('aria-label',I.t(actionKey));
    }
    if(button)button.onclick=()=>{if(!disposed){locked=!locked;sync();}};sync();
    return {get allowed(){return !disposed&&!locked;},dispose(){disposed=true;if(button)button.onclick=null;container?.removeAttribute('data-zoom-locked');}};
  }
  function returnLink({id,href,label}){
    return `<a class="ui-return"${id?` id="${esc(id)}"`:''} href="${esc(href)}"><span>${esc(label)}</span>${icon('back')}</a>`;
  }
  function chartSize(container,{expanded=false,height}={}){
    const measured=container?.getBoundingClientRect?.().width;
    const width=Math.max(220,Math.round(measured>0?measured:expanded?900:320));
    return {width,height:height||(expanded?300:180),left:width<420?50:60,right:16,font:12};
  }
  function state({kind='loading',message,detail='',action='',id='',compact=false}){
    const spinner=kind==='loading'?`<svg class="ui-loading-spinner" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${[[20,5],[30.6,9.4],[35,20],[30.6,30.6],[20,35],[9.4,30.6],[5,20],[9.4,9.4]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" style="--dot:${i}"></circle>`).join('')}</svg>`:'';
    return `<div class="ui-state ui-state-${esc(kind)}${compact?' ui-state-compact':''}" role="${kind==='error'?'alert':'status'}"${kind==='loading'?' aria-busy="true"':''}>${spinner}<p>${esc(message)}</p>${detail?`<p class="ui-state-detail">${esc(detail)}</p>`:''}${action?`<button type="button" id="${esc(id)}">${esc(action)}</button>`:''}</div>`;
  }
  const busyRegions=new WeakMap();
  function ready(container){
    if(!container)return;
    const previous=busyRegions.get(container);
    if(previous){previous.overlay.remove();container.style.minHeight=previous.minHeight;busyRegions.delete(container);}
    container.classList.remove('ui-loading-region');container.classList.remove('ui-loading-region-long');container.removeAttribute('aria-busy');
  }
  function busy(container,{message,minHeight=160,announce=true}={}){
    if(!container)return;
    ready(container);
    const height=container.getBoundingClientRect?.().height||0,overlay=container.ownerDocument?.createElement('div')||document.createElement('div');
    overlay.className='ui-loading-overlay';overlay.innerHTML=state({kind:'loading',message});
    if(!announce)overlay.setAttribute('aria-hidden','true');
    busyRegions.set(container,{overlay,minHeight:container.style.minHeight||''});
    container.style.minHeight=Math.max(minHeight,height)+'px';container.classList.add('ui-loading-region');container.classList.toggle('ui-loading-region-long',Math.max(minHeight,height)>(globalThis.innerHeight||800));container.setAttribute('aria-busy','true');container.appendChild(overlay);
  }
  function failure(container,{I,message='error.calc',error,retry,id='ui-retry'}){
    ready(container);
    container.innerHTML=state({kind:'error',message:I.t(message),action:retry?I.t('actions.retry'):'',id});
    if(error)container.innerHTML+=`<details class="ui-error-detail"><summary>${esc(I.t('state.diagnostics'))}</summary><pre>${esc(error.message||error)}</pre></details>`;
    if(retry)container.querySelector('#'+id).onclick=retry;
    if(error)console.error(error);
  }
  function scope(label,items){return `<span class="ui-scope-label">${esc(label)}</span>`+items.filter(Boolean).map(item=>`<span>${esc(item)}</span>`).join('');}
  function dismissOnBackdrop(dialog){
    let startedOutside=false;
    const outside=event=>{if(event.target!==dialog)return false;const bounds=dialog.getBoundingClientRect();return event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom;};
    dialog.addEventListener('pointerdown',event=>{startedOutside=outside(event);});
    dialog.addEventListener('pointercancel',()=>{startedOutside=false;});
    dialog.addEventListener('click',event=>{const dismiss=startedOutside&&outside(event);startedOutside=false;if(dismiss)dialog.close();});
  }
  function inspect(svg,{count,initial=0,onInspect,onClear,onActivate}={}){
    let index=Math.max(0,Math.min(count-1,initial));
    svg.setAttribute('tabindex','0');
    const onKey=event=>{
      if(event.target!==svg||event.shiftKey||event.ctrlKey||event.metaKey||event.altKey)return;
      if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)&&count){
        event.preventDefault();index=event.key==='Home'?0:event.key==='End'?count-1:Math.max(0,Math.min(count-1,index+(event.key==='ArrowRight'?1:-1)));onInspect(index,true);
      }else if(event.key==='Escape'){event.preventDefault();onClear?.();}
      else if((event.key==='Enter'||event.key===' ')&&onActivate&&count){event.preventDefault();onActivate(index);}
    };
    const onFocus=event=>{if(event.target===svg&&count&&svg.matches?.(':focus-visible')!==false)onInspect(index,true);};
    svg.addEventListener('keydown',onKey);svg.addEventListener('focus',onFocus);
    return ()=>{svg.removeEventListener('keydown',onKey);svg.removeEventListener('focus',onFocus);};
  }
  function duration(seconds,I){if(!Number.isFinite(seconds))return '—';const hours=Math.round(seconds/3600),days=Math.floor(hours/24);return days?I.t('units.duration_days_hours',{days:I.number(days,0),hours:I.number(hours%24,0)}):I.t('units.duration_hours',{hours:I.number(hours,0)});}
  return {duration,DEFAULT_WINDOW_DAYS,normalizeWindowDays,windowDays,replaceState,esc,portraitAttributes,icon,action,actionSelect,zoomLockButton,bindZoomLock,ACTION_ICONS,returnLink,chartSize,state,busy,ready,failure,scope,inspect,dismissOnBackdrop};
});
