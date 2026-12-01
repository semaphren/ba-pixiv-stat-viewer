/* Ranking display filters and chart emphasis never change the ranking cohort. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CharacterRankings=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const schoolOf=c=>globalThis.CharacterAffiliations.schoolOf(c);
  const DAY=86400,EPS=1e-8,METRICS=['total','mean','peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution','uniformity','adultShare'];
  function raw(metric){return metric?.raw??metric?.value;}
  function rankEligible(row,key){const value=raw(row[key]);return value!=null&&Number.isFinite(value)&&row[key]?.eligible!==false&&(key!=='adultShare'||row[key]?.denominator>=100);}
  function lowAdultRows(rows,baseIds,comparisonIds,key,end){
    if(key!=='adultShare')return [];
    const bases=new Set(baseIds),comparisons=new Set(comparisonIds);
    return rows.filter(row=>(bases.has(row.id)||comparisons.has(row.id))&&row.firstTimestamp!=null&&row.firstTimestamp<end&&Number.isFinite(row.adultShare?.denominator)&&row.adultShare.denominator<100)
      .map(row=>({...row,metric:{...row.adultShare,value:null},value:null,rank:null,comparison:!bases.has(row.id)}))
      .sort((a,b)=>b.adultShare.denominator-a.adultShare.denominator||a.id.localeCompare(b.id));
  }
  function lowAgeRows(rows,baseIds,comparisonIds,key,end){
    if(!['mean','uniformity'].includes(key))return [];
    const bases=new Set(baseIds),comparisons=new Set(comparisonIds);
    return rows.filter(row=>(bases.has(row.id)||comparisons.has(row.id))&&row.firstTimestamp!=null&&row.firstTimestamp<end&&row[key]?.reason===(key==='mean'?'insufficient_mean_age':'insufficient_uniformity_age'))
      .map(row=>({...row,metric:row[key],value:null,rank:null,comparison:!bases.has(row.id)}))
      .sort((a,b)=>a.firstTimestamp-b.firstTimestamp||a.id.localeCompare(b.id));
  }
  function lowPeakRows(rows,baseIds,comparisonIds,key,end){
    if(key!=='peakMultiplier')return [];
    const ids=new Set([...baseIds,...comparisonIds]),bases=new Set(baseIds);
    return rows.filter(row=>ids.has(row.id)&&row.firstTimestamp!=null&&row.firstTimestamp<end&&['insufficient_peak_history','empty_peak_baseline'].includes(row.peakMultiplier?.reason))
      .map(row=>({...row,metric:row.peakMultiplier,value:null,rank:null,comparison:!bases.has(row.id)}))
      .sort((a,b)=>a.firstTimestamp-b.firstTimestamp||a.id.localeCompare(b.id));
  }
  function ranked(rows,baseIds,comparisonIds,key,end,eligible=rankEligible){
    const bases=new Set(baseIds),comparisons=new Set(comparisonIds),valid=row=>{
      return eligible(row,key)&&(key==='first'||(row.firstTimestamp!=null&&row.firstTimestamp<end));
    };
    const cohort=rows.filter(row=>bases.has(row.id)&&valid(row));
    const values=cohort.map(row=>raw(row[key]));
    return rows.filter(row=>(bases.has(row.id)||comparisons.has(row.id))&&valid(row)).map(row=>({
      ...row,metric:row[key],value:raw(row[key]),comparison:!bases.has(row.id),
      rank:1+values.filter(value=>value>raw(row[key])+EPS).length
    })).sort((a,b)=>b.value-a.value||Number(a.comparison)-Number(b.comparison)||a.id.localeCompare(b.id));
  }
  function tierBounds(key,rows){
    const max=Math.max(0,...rows.filter(row=>!row.comparison).map(row=>row.value));
    if(['adultShare','effectivePresence'].includes(key))return [100,90,80,70,60,50,40,30,20,10,0];
    if(key==='share')return [20,10,5,2,1,0];
    if(key==='uniformity')return [1,.9,.8,.7,.6,.5,.4,.3,.2,.1,0];
    if(max<=0)return [0];
    const order=Math.floor(Math.log10(max)),candidates=[];
    for(let exponent=order-3;exponent<=order;exponent++)for(const factor of [1,2,5]){
      const value=factor*10**exponent;
      if(value<=max*(1+EPS)&&(!['total','peak','first'].includes(key)||value>=1))candidates.push(value);
    }
    return [...candidates.sort((a,b)=>b-a).slice(0,6),0];
  }
  function tierRows(rows,bounds){
    return [...bounds.map((lower,index)=>({lower,upper:index?bounds[index-1]:null,rows:rows.filter(row=>row.value>0&&row.value>=lower&&(index===0||row.value<bounds[index-1]))})),
      {lower:0,upper:0,rows:rows.filter(row=>row.value===0)}].filter(tier=>tier.rows.length);
  }
  function clampView(start,count,length){
    count=Math.max(Math.min(6,length),Math.min(length,count));
    return {start:Math.max(0,Math.min(Math.max(0,length-count),start)),count};
  }
  function countScale(max){
    const target=Math.max(1,max)/4,unit=10**Math.floor(Math.log10(target)),step=Math.max(1,[1,2,5,10].map(factor=>factor*unit).find(value=>value>=target));
    const top=Math.ceil(Math.max(1,max)/step)*step,values=[];for(let value=0;value<=top;value+=step)values.push(value);
    return {top,values};
  }
  function rankColor(rank,total,chosen=false,comparison=false){
    if(chosen)return '#002b67';
    const fraction=Math.max(0,Math.min(1,(rank-1)/Math.max(1,total-1)));
    const channels=comparison?[135+35*fraction,183+22*fraction,210+15*fraction]:Array(3).fill(160+28*fraction);
    return '#'+channels.map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
  }
  function create(api){
    const {catalog,I18n:I,task,name,entityName,costumeName,groupName,searchIndex,date,stamp,esc,fmt}=api;
    const content=api.content||document.getElementById('content'),UI=globalThis.CharacterUI,t=(key,p)=>I.t(key,p),tx=(key,p)=>esc(t(key,p));
    const entities=new Map(catalog.entities.map(e=>[e.id,e])),characters=new Map(catalog.characters.map(c=>[c.id,c]));
    const filters=api.studentFilters,filterKeys=globalThis.CharacterFilters.keys,viewKey=key=>'view'+key[0].toUpperCase()+key.slice(1);
    let state=null,response=null,allRows=[],allUnranked=[],rows=[],unranked=[],selected=new Set(),hovered=null,request=0,disposed=false,chart={start:0,count:0},cleanup=[],pngBusy=false,pngController=null,pngToken=0;
    const $=id=>content.querySelector('#'+id),percent=key=>['share','adultShare','effectivePresence','effectiveContribution','leaderShare'].includes(key);
    const metricText=(row,key=state.metric)=>key==='leaderTime'?globalThis.CharacterUI.duration(row?.metric?.raw??row?.metric?.value,I):row?.metric?.value!=null?fmt(row.metric.value,['total','peak','first'].includes(key)?0:key==='uniformity'?2:1,key==='mean'?1:0)+(key==='peakMultiplier'?t('units.multiplier'):percent(key)?'%':''):'—';
    const exclusionKey=key=>key==='peakMultiplier'?'metric.peakMultiplier.excluded':'rank.reason.'+(key==='mean'?'insufficient_mean_age':key==='uniformity'?'insufficient_uniformity_age':'insufficient_posts');
    const character=id=>characters.get(entities.get(id)?.characterId||id);
    const label=id=>entities.get(id)?.costumeId?entityName(id):character(id)?name(character(id)):entityName(id);
    const variant=id=>character(id)?.costumes?.find(costume=>costume.id===id);
    const portrait=id=>variant(id)?.portrait||character(id)?.portrait||'';
    const profileImage=id=>variant(id)?.profile||variant(id)?.portrait||character(id)?.profile||portrait(id);
    const rankText=row=>row.rank==null?'—':'#'+fmt(row.rank,0)+(row.comparison?'*':'');
    const href=id=>{const c=character(id);return '#/character/'+encodeURIComponent(c?.id||id)+(id!==c?.id?'?variant='+encodeURIComponent(id):'');};
    const viewFilters=(s=state)=>Object.fromEntries([['npc',s.npc],...filterKeys.map(key=>[key,s[viewKey(key)]||''])]);
    const viewMatches=(row,s=state)=>{const c=character(row.id);return !!c&&filters.matches(c,viewFilters(s),entities.get(row.id));};
    const filterText=(s=state)=>filters.chips(viewFilters(s)).map(([,text])=>text).join(' · ');
    function applyViewFilters(){rows=allRows.filter(row=>viewMatches(row));unranked=allUnranked.filter(row=>viewMatches(row));}
    function updateViewFilters(value){for(const key of filterKeys)state[viewKey(key)]=value[key];cancelPNG();bindRange();persist();if(changeView())changeController().refilter(state);else {applyViewFilters();chart=clampView(0,rows.length,rows.length);persist();renderResults();}}
    let changes=null;
    function changeView(){return state.view==='changes';}
    function changeController(){return changes||(changes=globalThis.CharacterRankChanges.create({content,catalog,I,prefix:'rank',results:'results',onApply:patch=>{Object.assign(state,patch);refresh();},
      calculate:async s=>{const result=await task('rankings',{context:{from:stamp(s.from),to:stamp(s.to)+DAY,nDays:s.n,rating:s.metric==='adultShare'?'adult':s.rating},metric:s.metric,includeNPC:s.npc,comparisons:s.comparisons});return {rows:ranked(result.rows,result.baseIds,result.comparisonIds||[],s.metric,stamp(s.to)+DAY),all:result.rows};},
      identity:row=>({label:label(row.id),image:portrait(row.id),href:href(row.id)}),value:row=>metricText(row),reason:row=>(state.metric==='adultShare'&&row?.adultShare?.denominator<100?'insufficient_posts':row?.[state.metric]?.reason)||(row?.firstTimestamp==null?'not_observed':'unavailable'),
      filter:(row,s)=>viewMatches(row,s),context:s=>s,provenance:api.provenance||{snapshot:catalog.scope},filename:s=>['students',s.metric,s.n+'d',s.rating,s.npc?'npc':'playable',s.comparisons?'seasonals':'base'].join('_'),title:s=>t('metric.'+s.metric),scope:s=>[t('rating.'+s.rating),t(s.npc?'npc.include':'section.playable'),t('units.days',{value:s.n}),filterText(s)].filter(Boolean).join(' · '),note:s=>s.comparisons?t('rank.comparison_note'):'',
      onReady:result=>{$('rank-csv').disabled=!result||!(result.rows.length||result.departed.length);$('rank-png-range').disabled=$('rank-csv').disabled;$('rank-png').hidden=true;$('rank-png-range').hidden=false;},onBusy:busy=>{$('rank-png-range').disabled=busy;},onStatus:message=>{$('rank-status').textContent=message;}}));}
    function defaults(){return {metric:'total',from:catalog.scope.start,to:catalog.scope.end,priorFrom:'',priorTo:'',n:globalThis.CharacterUI.windowDays(),rating:'all',npc:false,comparisons:false,view:'grid',q:'',school:'',club:'',selected:'',zoomStart:0,zoomCount:0,...Object.fromEntries(filterKeys.map(key=>[viewKey(key),'']))};}
    function persist(){
      if(!state||disposed)return;
      state.selected=[...selected].join(',');state.zoomStart=Math.round(chart.start*100)/100;state.zoomCount=Math.round(chart.count*100)/100;
      const params=new URLSearchParams();for(const [key,value] of Object.entries(state))if(value!==''&&value!=null)params.set(key,typeof value==='boolean'?(value?'1':'0'):String(value));
      const url='#/rankings?'+params.toString();UI.replaceState(history.state,'',url);
      sessionStorage.setItem('characters.rankingsURL',url);
    }
    function read(params){
      const out=defaults(),get=key=>params instanceof URLSearchParams?params.get(key):params?.[key];
      for(const key of Object.keys(out)){const value=get(key);if(value!=null)out[key]=typeof out[key]==='boolean'?value==='1'||value===true:typeof out[key]==='number'?Number(value):String(value);}
      if(!METRICS.includes(out.metric))out.metric='total';if(!['grid','tier','list','distribution','changes'].includes(out.view))out.view='grid';if(out.metric==='first'&&out.view==='changes')out.view='grid';
      out.n=globalThis.CharacterUI.windowDays(out.n);
      for(const key of ['from','to'])if(!/^\d{4}-\d{2}-\d{2}$/.test(out[key])||!Number.isFinite(stamp(out[key]))||date(stamp(out[key]))!==out[key])out[key]=defaults()[key];
      for(const key of ['from','to'])out[key]=out[key]<catalog.scope.start?catalog.scope.start:out[key]>catalog.scope.end?catalog.scope.end:out[key];
      if(out.from>out.to)[out.from,out.to]=[out.to,out.from];if(!['all','safe','adult'].includes(out.rating))out.rating='all';
      return out;
    }
    function option(value,text,current,disabled=false){return `<option value="${esc(value)}"${value===current?' selected':''}${disabled?' disabled':''}>${esc(text)}</option>`;}
    function datePresets(end=false){return CharacterDates.statisticsPresets(catalog,I,end);}
    function presetOptions(end=false){return option('',t('rank.preset_choose'),'')+datePresets(end).map(p=>option(p.id,p.label+' · '+p.date,'',p.date<catalog.scope.start||p.date>catalog.scope.end||(end&&p.date<state.from))).join('');}
    function shell(){
      const fixed=state.metric==='first',duration=['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(state.metric),adult=state.metric==='adultShare';
      content.innerHTML=`<div class="rankings-page"><div class="panel-heading"><h1>${tx('rank.title')}</h1><p class="panel-description">${tx('rank.description')}</p></div>
        <fieldset class="context settings-card" id="rank-settings"><legend>${tx('rank.settings')}</legend><div class="settings-row"><div class="context-fields settings-primary">
        <label class="field setting-metric">${tx('settings.metric')}<select id="rank-metric">${METRICS.map(key=>option(key,t('metric.'+key),state.metric)).join('')}</select></label>
        ${CharacterDates.field('rank-from',t('rank.range_from'),state.from,I,fixed)}
        ${CharacterDates.field('rank-to',t('rank.range_to'),state.to,I,fixed)}
        <label class="field window-length${duration?' is-active':' is-inactive'}">${tx('n.label')}<input id="rank-days" type="number" min="1" max="365" value="${state.n}"${duration?'':' disabled'}></label></div>
        <div class="context-fields settings-secondary"><label class="field settings-age">${tx('rating.label')}<select id="rank-rating"${adult?' disabled':''}>${['all','safe','adult'].map(key=>option(key,t('rating.'+key),state.rating)).join('')}</select></label>
        <label class="settings-choice settings-population"><input id="rank-npc" type="checkbox"${state.npc?' checked':''}>${tx('npc.include')}</label>
        <label class="settings-choice"><input id="rank-comparisons" type="checkbox"${state.comparisons?' checked':''}>${tx('rank.comparisons')}</label></div></div>
        <p class="small rank-metric-definition">${tx('metric.'+state.metric+'.definition')}</p>
        ${['effectivePresence','effectiveContribution'].includes(state.metric)?`<p class="small">${tx('metric.'+state.metric+'.ranking_scope')}</p>`:''}
        ${fixed?'':`<div class="rank-date-presets settings-presets"><label class="field">${tx('rank.date_presets')} <select id="rank-preset">${presetOptions()}</select></label><label class="field">${tx('rank.end_date_presets')} <select id="rank-end-preset">${presetOptions(true)}</select></label><button id="rank-all-dates">${globalThis.CharacterUI.action('rank.all_dates',tx('rank.all_dates'))}</button></div>`}
        <section class="rank-view-filters" aria-labelledby="rank-view-filter-title"><div class="rank-view-filter-heading"><h3 id="rank-view-filter-title">${tx('rank.display_filters')}</h3><p class="small">${tx('rank.display_filters.note')}</p></div><div class="settings-row filter-toolbar">${filters.controls('rank-view-',viewFilters())}<button id="rank-view-reset" type="button">${UI.action('filter.reset',tx('filter.reset'))}</button></div></section></fieldset><div id="rank-changes-editor"></div>
        <p class="ui-scope" id="rank-scope"></p><div class="rank-controls"><div class="rank-view-heading"><h2 class="rank-metric-heading">${tx('rank.metric_title',{metric:t('metric.'+state.metric)+(['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(state.metric)?' ('+t('units.days',{value:state.n})+')':'')})}</h2><div class="rank-views" role="group" aria-label="${tx('rank.view')}">${['grid','tier','list','distribution','changes'].map(view=>`<button${view==='changes'&&fixed?' disabled title="'+tx('changes.fixed')+'"':''} data-rank-view="${view}" aria-pressed="${view===state.view}">${globalThis.CharacterUI.action('rank.view.'+view,tx('rank.view.'+view))}</button>`).join('')}</div></div>
        <div class="toolbar">${globalThis.CharacterUI.actionSelect(`<select id="rank-png-range" aria-label="${tx('actions.png')}" disabled>${globalThis.CharacterRankExport.options(I)}</select>`,'image')}<button id="rank-png" disabled>${globalThis.CharacterUI.action('actions.png',tx('actions.png'))}</button><button id="rank-csv" disabled>${globalThis.CharacterUI.action('rank.csv',tx('rank.csv'))}</button><button id="rank-share">${globalThis.CharacterUI.action('actions.share',tx('actions.share'))}</button><button id="rank-reset">${globalThis.CharacterUI.action('actions.reset',tx('actions.reset'))}</button></div></div>
        <p class="rank-result-note small" id="rank-result-note" aria-live="polite"></p>
        <p class="notice small" id="rank-comparison-note"${state.comparisons?'':' hidden'}>${tx('rank.comparison_note')}</p>
        <details class="rank-exclusions" id="rank-exclusions" hidden><summary id="rank-exclusions-title"></summary><div id="rank-exclusions-body"></div></details>
        <div id="rank-status" role="status"></div><div id="rank-results"></div><div id="rank-selector"></div></div>`;
      $('rank-metric').onchange=e=>{state.metric=e.target.value;if(state.metric==='first'&&changeView())state.view='grid';refresh();};
      for(const field of ['from','to'])CharacterDates.bind(content,'rank-'+field,{getValue:()=>state[field],bounds:()=>({min:field==='to'?state.from:catalog.scope.start,max:catalog.scope.end}),onChange:value=>setDate(field,value),onCalendar:()=>CharacterDates.open({value:state[field],min:field==='to'?state.from:catalog.scope.start,max:catalog.scope.end,presets:datePresets(field==='to'),I,onSelect:value=>setDate(field,value)})});
      $('rank-days').onchange=e=>{state.n=globalThis.CharacterUI.windowDays(e.target.value);api.setDuration?.(state.n);refresh();};
      $('rank-rating').onchange=e=>{state.rating=e.target.value;refresh();};
      for(const [id,key] of [['npc','npc'],['comparisons','comparisons']])$('rank-'+id).onchange=e=>{state[key]=e.target.checked;refresh();};
      for(const id of ['rank-from','rank-to'])if(changeView())$(id).closest('.date-field').hidden=true;
      if(changeView())content.querySelector('.rank-date-presets')?.setAttribute('hidden','');
      for(const button of content.querySelectorAll('[data-rank-view]'))button.onclick=()=>{const was=changeView();state.view=button.dataset.rankView;if(!was&&changeView()&&(!state.priorFrom||!state.priorTo))Object.assign(state,globalThis.CharacterRankChanges.periods(catalog.scope));persist();if(was||changeView())refresh();else renderResults();};
      const filterState=viewFilters();filters.bind(content,'rank-view-',filterState,()=>updateViewFilters(filterState));for(const key of filterKeys)state[viewKey(key)]=filterState[key];
      $('rank-view-reset').onclick=()=>{const value=viewFilters();globalThis.CharacterFilters.clear(value);$('rank-view-search').value='';filters.sync(content,'rank-view-',value);Object.assign(filterState,value);updateViewFilters(value);};
      $('rank-csv').onclick=exportCSV;
      $('rank-png').onclick=()=>exportRankingPNG();bindRange();
      $('rank-share').onclick=async()=>{persist();if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(location.href);$('rank-status').textContent=t('copied');}catch(_){$('rank-status').textContent=t('rank.copy_failed');}}};
      $('rank-reset').onclick=()=>{state=defaults();selected.clear();chart={start:0,count:0};refresh();};
      if($('rank-all-dates'))$('rank-all-dates').onclick=()=>{state.from=catalog.scope.start;state.to=catalog.scope.end;refresh();};
      if($('rank-preset'))$('rank-preset').onchange=e=>{const p=datePresets().find(p=>p.id===e.target.value);if(p&&p.date>=catalog.scope.start&&p.date<=catalog.scope.end){state.from=p.date;state.to=catalog.scope.end;refresh();}};
      if($('rank-end-preset'))$('rank-end-preset').onchange=e=>{const p=datePresets(true).find(p=>p.id===e.target.value);if(p&&p.date>=state.from&&p.date<=catalog.scope.end){state.to=p.date;refresh();}else e.target.value='';};
    }
    function setDate(field,value){state[field]=value;if(field==='from'&&state.from>state.to)state.to=state.from;refresh();}
    async function refresh(){
      const minHeight=$('rank-results')?.getBoundingClientRect().height||350,version=++request;changes?.cancel();cancelPNG();response=null;allRows=[];allUnranked=[];rows=[];unranked=[];hovered=null;clearHandlers();shell();CharacterUI.busy($('rank-results'),{message:t('loading.label'),minHeight});persist();
      if(changeView()){await changeController().load(state);return;}
      try{
        const next=await task('rankings',{context:{from:stamp(state.from),to:stamp(state.to)+DAY,nDays:state.n,rating:state.metric==='adultShare'?'adult':state.rating},metric:state.metric,includeNPC:state.npc,comparisons:state.comparisons});
        if(disposed||version!==request)return;
        response=next;
        allRows=ranked(response.rows,response.baseIds,response.comparisonIds||[],state.metric,stamp(state.to)+DAY);
        allUnranked=(state.metric==='peakMultiplier'?lowPeakRows:['mean','uniformity'].includes(state.metric)?lowAgeRows:lowAdultRows)(response.rows,response.baseIds,response.comparisonIds||[],state.metric,stamp(state.to)+DAY);applyViewFilters();
        chart=clampView(chart.start,chart.count||rows.length,rows.length);persist();renderResults();
      }catch(error){if(!disposed&&version===request){if(globalThis.CharacterUI)CharacterUI.failure($('rank-results'),{I,error,retry:refresh,id:'rank-retry'});else $('rank-status').textContent=t('error.calc');}}
    }
    function card(row,large=false){
      const image=large?profileImage(row.id):portrait(row.id),fullProfile=large&&!image.includes('/portrait/');
      return `<a class="rank-card${large?' rank-card-large':''}${row.comparison?' rank-comparison':''}" href="${esc(href(row.id))}" data-rank-profile="${esc(row.id)}"><img loading="lazy" width="${fullProfile?404:252}" height="${fullProfile?456:204}" src="${esc(image)}" alt=""><div class="rank-card-copy"><span class="student-card-identity"><strong class="rank-number">${esc(rankText(row))}</strong> <span class="rank-name">${esc(label(row.id))}</span></span><strong class="rank-value">${esc(metricText(row))}</strong></div></a>`;
    }
    function renderResults(){
      if(disposed)return;
      for(const button of content.querySelectorAll('[data-rank-view]'))button.setAttribute('aria-pressed',String(button.dataset.rankView===state.view));
      syncPNGButton();
      if(!response)return;CharacterUI.ready($('rank-results'));clearHandlers();
      const baseRows=rows.filter(row=>!row.comparison),compareRows=rows.filter(row=>row.comparison);
      $('rank-result-note').textContent=t('rank.result_count',{base:fmt(baseRows.length,0),comparisons:fmt(compareRows.length,0)});
      $('rank-status').textContent='';$('rank-csv').disabled=!rows.length;$('rank-scope').innerHTML=globalThis.CharacterUI?.scope(t('scope.selected'),[state.metric==='first'?t('first.period',{days:state.n}):state.from+' — '+state.to,t('rating.'+state.rating),...(['peak','leaderTime','leaderShare','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(state.metric)?[t('units.days',{value:state.n})]:[]),t(state.npc?'npc.include':'section.playable')])||'';
      const ids=new Set(allRows.map(row=>row.id)),excluded=response.rows.filter(row=>!ids.has(row.id)&&viewMatches(row)),groups=new Map();
      for(const row of excluded){const reason=state.metric==='peakMultiplier'?row.peakMultiplier?.reason||'unavailable':unranked.some(x=>x.id===row.id)?(state.metric==='mean'?'insufficient_mean_age':state.metric==='uniformity'?'insufficient_uniformity_age':'insufficient_posts'):row[state.metric]?.reason||(row.firstTimestamp==null?'not_observed':row.firstTimestamp>=stamp(state.to)+DAY?'not_yet_observed':'unavailable');groups.set(reason,(groups.get(reason)||0)+1);}
      $('rank-exclusions').hidden=!excluded.length;$('rank-exclusions-title').textContent=t('rank.exclusions',{count:fmt(excluded.length,0)});
      $('rank-exclusions-body').innerHTML=[...groups].map(([reason,count])=>`<p>${tx('rank.reason.'+reason)} · ${esc(fmt(count,0))}</p>`).join('');
      $('rank-selector').innerHTML='';
      if(!rows.length)$('rank-results').innerHTML=globalThis.CharacterUI?.state({kind:'empty',message:t('empty.filtered'),detail:t('state.empty_help')})||'<p>'+tx('empty.filtered')+'</p>';
      else if(state.view==='grid')$('rank-results').innerHTML=`<div class="rank-grid rank-grid-top">${rows.filter(row=>row.rank<=10).map(row=>card(row,true)).join('')}</div><div class="rank-grid">${rows.filter(row=>row.rank>10).map(row=>card(row)).join('')}</div>`;
      else if(state.view==='list')$('rank-results').innerHTML=`<ol class="rank-list">${rows.map(row=>`<li style="--rank-tint:${row.rank<=10?.05+.15*(11-row.rank)/10:0};--rank-identity-size:${row.rank<=10?14+.5*(11-row.rank):14}px">${card(row)}</li>`).join('')}</ol>`;
      else if(state.view==='tier')$('rank-results').innerHTML=`<div class="rank-tiers">${tierRows(rows,tierBounds(state.metric,allRows)).map(tier=>`<section class="rank-tier"><h2>${esc(tierLabel(tier))}</h2><div class="rank-tier-cards">${tier.rows.map(row=>card(row)).join('')}</div></section>`).join('')}</div><p class="small">${tx('rank.tier_note')}</p>`;
      else {drawChartShell();renderSelector();}
      if(state.view==='distribution'&&['mean','uniformity','peakMultiplier'].includes(state.metric)&&unranked.length){const note=document.createElement('p');note.className='small rank-unranked-note';note.textContent=t(exclusionKey(state.metric))+' · '+fmt(unranked.length,0);$('rank-selector').appendChild(note);}
      if(state.view!=='distribution'&&unranked.length)$('rank-results').innerHTML+=`<section class="rank-unranked"><h2>${tx(exclusionKey(state.metric))}</h2>${state.view==='tier'?`<div class="rank-tiers"><section class="rank-tier"><h2>—</h2><div class="rank-tier-cards">${unranked.map(row=>card(row)).join('')}</div></section></div>`:state.view==='list'?`<div class="rank-list">${unranked.map(row=>card(row)).join('')}</div>`:`<div class="rank-grid">${unranked.map(row=>card(row)).join('')}</div>`}</section>`;
      for(const link of content.querySelectorAll('[data-rank-profile]'))link.onclick=()=>{persist();sessionStorage.setItem('characters.returnURL',location.hash);sessionStorage.setItem('characters.rankingsScroll',String(window.scrollY));api.beforeProfile?.(link.dataset.rankProfile);};
    }
    function tierLabel(tier){
      const suffix=state.metric==='peakMultiplier'?t('units.multiplier'):percent(state.metric)?'%':'';
      const decimal=['total','peak','first'].includes(state.metric)?0:state.metric==='uniformity'?2:1;
      if(tier.upper===0)return state.metric==='leaderTime'?globalThis.CharacterUI.duration(0,I):fmt(0,decimal)+suffix;
      const number=value=>state.metric==='leaderTime'?globalThis.CharacterUI.duration(value,I):value>0&&value<.1?new Intl.NumberFormat(I.language,{maximumSignificantDigits:3}).format(value):fmt(value,decimal);
      return tier.upper==null?t('rank.at_least',{value:number(tier.lower)+suffix}):t('rank.band',{lower:number(tier.lower)+suffix,upper:number(tier.upper)+suffix});
    }
    let rangeControl=null;
    function bindRange(){rangeControl?.dispose();rangeControl=globalThis.CharacterRankExport.bind($('rank-png-range'),{I,getMax:()=>Math.max(0,...(changeView()?changes?.getResult()?.rows||[]:rows).map(row=>row.rank)),onExport:range=>changeView()?changeController().png(range):exportRankingPNG(range)});}
    function syncPNGButton(){const button=$('rank-png');if(button){button.hidden=false;button.disabled=pngBusy||!response||!(rows.length||state.view!=='distribution'&&unranked.length);button.hidden=['grid','list'].includes(state.view);const select=$('rank-png-range');if(select){select.hidden=!button.hidden;select.disabled=button.disabled;}button.innerHTML=globalThis.CharacterUI.action(pngBusy?'export.png_busy':'actions.png',tx(pngBusy?'export.png_busy':'actions.png'));}}
    function cancelPNG(){rangeControl?.dispose();rangeControl=null;++pngToken;pngController?.abort();pngController=null;pngBusy=false;}
    async function exportRankingPNG(range={mode:'all'}){
      if(disposed||pngBusy||!response||!(rows.length||state.view!=='distribution'&&unranked.length))return;
      const snapshot={...state},key=snapshot.metric,groups=tierRows(rows,tierBounds(key,allRows)),effectiveRating=key==='adultShare'?'adult':snapshot.rating;
      const tiers=groups.map(tier=>({label:tierLabel(tier),rows:tier.rows.map(row=>({rank:rankText(row),label:label(row.id),value:metricText(row,key),portrait:portrait(row.id),comparison:row.comparison}))}));
      if(unranked.length)tiers.push({label:t(exclusionKey(key)),rows:unranked.map(row=>({rank:'—',label:label(row.id),value:'—',portrait:portrait(row.id),comparison:row.comparison}))});
      const scope=key==='first'?t('first.period',{days:snapshot.n}):snapshot.from+' ~ '+snapshot.to+' · UTC+9';
      const subtitle=[scope,...(['peak','leaderTime','leaderShare','first','share','peakMultiplier','effectivePresence','effectiveContribution'].includes(key)?[t('n.label')+': '+snapshot.n]:[]),t('rating.'+effectiveRating),t(snapshot.npc?'npc.include':'section.playable'),filterText(snapshot)].filter(Boolean).join(' · ');
      const filename=['pixiv-'+snapshot.view,key,key==='first'?'first-publication':snapshot.from+'_'+snapshot.to,snapshot.n+'d',effectiveRating,snapshot.npc?'with-npc':'playable',snapshot.comparisons?'with-comparisons':'base',I.language].join('_')+'.png';
      const displayRow=row=>({rank:rankText(row),rankNumber:row.rank,label:label(row.id),value:row.rank==null?'—':metricText(row,key),image:snapshot.view==='grid'&&row.rank!=null&&row.rank<=10?profileImage(row.id):portrait(row.id),large:snapshot.view==='grid'&&row.rank!=null&&row.rank<=10,comparison:row.comparison}),title=t('rank.metric_title',{metric:t('metric.'+key)})+' · '+t('rank.view.'+snapshot.view),note=snapshot.comparisons?t('rank.comparison_note'):'';
      const selectedRows=globalThis.CharacterRankExport.select(rows,range),selectedUnranked=range.mode==='all'?unranked:[];
      if(['grid','list'].includes(snapshot.view)&&!selectedRows.length&&!selectedUnranked.length){$('rank-status').textContent=t('export.ranks.empty');return;}
      const imageOptions=snapshot.view==='tier'?null:{mode:snapshot.view,title,subtitle:subtitle+' · '+globalThis.CharacterRankExport.label(I,range),filename:filename.replace('.png',range.mode==='range'?'_ranks-'+range.from+'-'+range.to+'.png':'.png'),sections:[{rows:selectedRows.map(displayRow)},...(selectedUnranked.length?[{title:t(exclusionKey(key)),rows:selectedUnranked.map(displayRow)}]:[])],charts:snapshot.view==='distribution'?[{title:t('metric.'+key),svg:drawBars({width:1232,height:400}),description:t('rank.visible_range',{first:fmt(1,0),last:fmt(rows.length,0),total:fmt(rows.length,0)})}]:[],legend:snapshot.view==='distribution'?[{color:rankColor(1,rows.length),label:t('rank.color_neutral')},...(snapshot.comparisons?[{color:rankColor(1,rows.length,false,true),label:t('rank.color_comparison')}]:[]),{color:'#002b67',label:t('rank.color_selected')}]:[],notes:[note].filter(Boolean)};
      const token=++pngToken;pngController=typeof AbortController==='undefined'?null:new AbortController();pngBusy=true;syncPNGButton();$('rank-status').textContent=t('export.png_busy');
      try{
        if(snapshot.view==='tier')await (api.tierExporter||globalThis.CharacterTierExport).exportPNG({tiers,title:t('app.title')+' · '+t('metric.'+key),subtitle,filename,comparisonNote:note,signal:pngController?.signal});
        else await (api.imageExporter||globalThis.CharacterImageExport).exportPNG({...imageOptions,signal:pngController?.signal});
        if(!disposed&&token===pngToken)$('rank-status').textContent=t('export.png_done');
      }catch(error){if(!disposed&&token===pngToken&&error.name!=='AbortError')$('rank-status').textContent=t('export.png_error');}
      finally{if(token===pngToken){pngBusy=false;pngController=null;if(!disposed)syncPNGButton();}}
    }
    function chartGeometry(){const w=globalThis.CharacterUI?.chartSize($('rank-chart')?.parentElement).width||1000,h=w<600?300:350;return {w,h,left:state.metric==='leaderTime'?108:58,right:w-16,top:22,bottom:h-46};}
    function drawChartShell(){
      $('rank-results').innerHTML=`<div class="rank-chart-actions"><div class="rank-chart-buttons" role="group" aria-label="${tx('chart.navigation')}"><button id="rank-zoom-in">${globalThis.CharacterUI.action('rank.zoom_in',tx('rank.zoom_in'))}</button><button id="rank-zoom-out">${globalThis.CharacterUI.action('rank.zoom_out',tx('rank.zoom_out'))}</button><button id="rank-chart-reset">${globalThis.CharacterUI.action('chart.reset',tx('chart.reset'))}</button>${globalThis.CharacterUI.zoomLockButton('rank-zoom-lock',I,'rank-chart')}</div><span class="small">${tx('rank.pointer_help')}</span></div>
        <div class="rank-colors small"><span><i class="rank-color-neutral" aria-hidden="true"></i>${tx('rank.color_neutral')}</span>${state.comparisons?`<span><i class="rank-color-comparison" aria-hidden="true"></i>${tx('rank.color_comparison')}</span>`:''}<span><i class="rank-color-selected" aria-hidden="true"></i>${tx('rank.color_selected')}</span></div>
        <div class="rank-chart-wrap"><svg id="rank-chart" viewBox="0 0 1000 390" role="group" focusable="false" aria-label="${tx('rank.chart_label')}"></svg><div class="rank-hover" id="rank-hover" hidden></div></div><p class="small" id="rank-chart-range"></p>`;
      const move=(delta,scale)=>{hideHover();chart=clampView(chart.start+delta,chart.count*scale,rows.length);persist();drawBars();};
      $('rank-zoom-in').onclick=()=>move(chart.count*.1,.8);$('rank-zoom-out').onclick=()=>move(-chart.count*.125,1.25);
      $('rank-chart-reset').onclick=()=>{hideHover();chart=clampView(0,rows.length,rows.length);persist();drawBars();};
      const svg=$('rank-chart'),zoomLock=globalThis.CharacterUI.bindZoomLock($('rank-zoom-lock'),{I,container:svg});cleanup.push(()=>zoomLock.dispose());let drag=null;
      const point=e=>{const matrix=svg.getScreenCTM?.();if(matrix&&svg.createSVGPoint){const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(matrix.inverse());}const r=svg.getBoundingClientRect(),g=chartGeometry();return {x:(e.clientX-r.left)/r.width*g.w,y:(e.clientY-r.top)/r.height*g.h};};
      const show=e=>{const p=point(e),g=chartGeometry(),index=Math.floor(chart.start+(p.x-g.left)/(g.right-g.left)*chart.count);if(index>=0&&index<rows.length&&p.x>=g.left&&p.x<=g.right&&p.y>=g.top&&p.y<=g.bottom)showHover(rows[index],e);else hideHover();};
      const onWheel=e=>{if(!zoomLock.allowed)return;e.preventDefault();hideHover();const p=point(e),g=chartGeometry(),ratio=Math.max(0,Math.min(1,(p.x-g.left)/(g.right-g.left))),newCount=chart.count*(e.deltaY>0?1.2:.8),anchor=chart.start+ratio*chart.count;chart=clampView(anchor-ratio*newCount,newCount,rows.length);persist();drawBars();};
      const onDown=e=>{const p=point(e),g=chartGeometry();if(p.x<g.left||p.x>g.right||p.y<g.top||p.y>g.bottom)return;drag={x:p.x,start:chart.start,moved:false,id:e.pointerId};svg.setPointerCapture?.(e.pointerId);};
      const onMove=e=>{if(drag){hideHover();const p=point(e),g=chartGeometry(),delta=(p.x-drag.x)/(g.right-g.left)*chart.count;if(Math.abs(p.x-drag.x)>4)drag.moved=true;chart=clampView(drag.start-delta,chart.count,rows.length);drawBars();}else show(e);};
      const onUp=e=>{if(drag&&!drag.moved){const p=point(e),g=chartGeometry(),index=Math.floor(chart.start+(p.x-g.left)/(g.right-g.left)*chart.count);if(p.x>=g.left&&p.x<=g.right&&p.y>=g.top&&p.y<=g.bottom&&index>=0&&index<rows.length){toggle(rows[index].id);showHover(rows[index],e);}}drag=null;persist();};
      const onCancel=()=>{drag=null;hideHover();},onLeave=()=>{if(!drag)hideHover();};
      const handlers={wheel:onWheel,pointerdown:onDown,pointermove:onMove,pointerup:onUp,pointercancel:onCancel,pointerleave:onLeave};
      for(const [event,handler] of Object.entries(handlers))svg.addEventListener(event,handler,event==='wheel'?{passive:false}:undefined);
      cleanup.push(()=>{for(const [event,handler] of Object.entries(handlers))svg.removeEventListener(event,handler);});drawBars();
    }
    function drawBars(imageOptions=null){
      const svg=$('rank-chart');if(!svg)return;
      const annotated=imageOptions&&rows.some(row=>selected.has(row.id)),view=imageOptions?{start:0,count:rows.length}:chart;
      const {w,h,left,right,top,bottom}=imageOptions?{w:imageOptions.width,h:imageOptions.height,left:state.metric==='leaderTime'?108:58,right:imageOptions.width-16,top:annotated?76:22,bottom:imageOptions.height-46}:chartGeometry(),max=Math.max(...rows.map(row=>row.value),1),integer=['total','peak','first'].includes(state.metric),scale=integer?countScale(max*1.06):null,ymax=scale?.top||max*1.06,x=i=>left+(i-view.start)/view.count*(right-left),y=value=>bottom-value/ymax*(bottom-top),bar=(right-left)/view.count,baseCount=allRows.filter(row=>!row.comparison).length;
      if(!imageOptions)svg.setAttribute('viewBox',`0 0 ${w} ${h}`);let source=`<defs><clipPath id="rank-clip"><rect x="${left}" y="${top}" width="${right-left}" height="${bottom-top}"/></clipPath></defs>`;
      for(const value of scale?.values||[0,ymax/4,ymax/2,ymax*3/4,ymax])source+=`<line x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" stroke="#ddd" stroke-dasharray="3 3"/><text x="${left-8}" y="${y(value)+4}" text-anchor="end" font-size="13">${esc(state.metric==='leaderTime'?globalThis.CharacterUI.duration(value,I):fmt(value,integer?0:state.metric==='uniformity'?2:1,state.metric==='mean'?1:0))}${percent(state.metric)?'%':''}</text>`;
      source+=`<g clip-path="url(#rank-clip)">`;
      for(let i=Math.max(0,Math.floor(view.start));i<Math.min(rows.length,Math.ceil(view.start+view.count));i++){
        const row=rows[i],chosen=selected.has(row.id);source+=`<rect data-rank-bar="${esc(row.id)}" x="${x(i)+Math.min(.5,bar*.06)}" y="${y(row.value)}" width="${Math.max(.4,bar*.88)}" height="${Math.max(.6,bottom-y(row.value))}" fill="${rankColor(row.rank,baseCount,chosen,row.comparison)}" stroke="${chosen?'#001c45':'none'}" stroke-width="${chosen?1.3:0}"><title>${esc(label(row.id)+' · '+rankText(row)+' · '+metricText(row))}</title></rect>`;
      }
      source+=`</g><path d="M${left},${top}V${bottom}H${right}" stroke="black" fill="none"/>`;
      if(annotated){
        const labels=rows.flatMap((row,i)=>selected.has(row.id)?[{row,anchor:x(i+.44),width:Math.min(220,Array.from(label(row.id)).reduce((sum,ch)=>sum+(ch.codePointAt(0)>127?13:7),0))}]:[]),spread=labels.length<=24&&labels.length<rows.length&&labels.reduce((sum,item)=>sum+item.width+10,0)<=right-left;
        // Separate a small highlighted set, but do not force a dense/all-selected
        // roster into hundreds of disjoint labels or grow the report unboundedly.
        for(let i=0;i<labels.length;i++){const item=labels[i],prior=labels[i-1];item.textX=Math.max(left+item.width/2,Math.min(right-item.width/2,item.anchor));if(spread&&prior)item.textX=Math.max(item.textX,prior.textX+(prior.width+item.width)/2+10);}
        if(spread)for(let i=labels.length-1;i>=0;i--){const item=labels[i],next=labels[i+1];item.textX=Math.min(item.textX,next?next.textX-(next.width+item.width)/2-10:right-item.width/2);}
        labels.forEach(({row,anchor,textX},i)=>{const textY=16+(i%3)*17;source+=`<g class="rank-export-annotation" data-rank-annotation="${esc(row.id)}"><path d="M${anchor},${y(row.value)}V${top-5}L${textX},${textY+4}" fill="none" stroke="#002b67" stroke-width=".9" stroke-dasharray="3 3"/><text x="${textX}" y="${textY}" text-anchor="middle" font-size="13" fill="#002b67">${esc(label(row.id))}</text></g>`;});
      }
      const first=Math.max(0,Math.ceil(view.start)),last=Math.min(rows.length-1,Math.floor(view.start+view.count-1));
      for(const i of new Set([first,Math.floor((first+last)/2),last]))if(rows[i])source+=`<text x="${x(i+.5)}" y="${bottom+22}" text-anchor="${i===first?'start':i===last?'end':'middle'}" font-size="13">${esc(rankText(rows[i]))}</text>`;
      source+=`<text x="${(left+right)/2}" y="${h-7}" text-anchor="middle" font-size="13">${tx('rank.chart_axis')}</text>`;if(imageOptions)return `<svg viewBox="0 0 ${w} ${h}">${source}</svg>`;svg.innerHTML=source;applyHover();
      $('rank-chart-range').textContent=t('rank.visible_range',{first:fmt(first+1,0),last:fmt(last+1,0),total:fmt(rows.length,0)});
    }
    function applyHover(){for(const bar of $('rank-chart')?.querySelectorAll('[data-rank-bar]')||[])bar.classList.toggle('rank-bar-hovered',bar.getAttribute('data-rank-bar')===hovered);}
    function hideHover(){hovered=null;applyHover();const box=$('rank-hover');if(box)box.hidden=true;}
    function showHover(row,event){
      if(hovered!==row.id){hovered=row.id;applyHover();}
      const box=$('rank-hover'),wrap=box.parentElement.getBoundingClientRect(),image=portrait(row.id);
      box.innerHTML=`${image?`<img src="${esc(image)}" alt="">`:''}<strong>${esc(label(row.id))}</strong><span>${esc(rankText(row)+' · '+metricText(row))}</span>`;box.hidden=false;
      box.style.left=Math.max(4,Math.min(wrap.width-148,event.clientX-wrap.left-70))+'px';box.style.top=Math.max(4,event.clientY-wrap.top-box.offsetHeight-12)+'px';
    }
    function toggle(id){if(selected.has(id))selected.delete(id);else selected.add(id);persist();drawBars();renderSelectorCards();}
    function selectorMatches(row){const c=character(row.id);return c&&(!state.school||schoolOf(c)?.id===state.school)&&(!state.club||(c.clubs||[]).some(g=>g.id===state.club))&&(!state.q||searchIndex.matches(c.id,state.q)||label(row.id).toLocaleLowerCase().includes(state.q.toLocaleLowerCase()));}
    function selectorRows(){return rows.filter(selectorMatches);}
    function renderSelector(){
      const schools=new Map(),clubs=new Map();for(const row of rows){const c=character(row.id);const school=schoolOf(c);if(school?.id)schools.set(school.id,school);for(const club of c?.clubs||[])clubs.set(club.id,club);}
      const sorted=(map,kind)=>[...map.values()].sort(kind==='school'?globalThis.CharacterAffiliations.create(catalog.characters,{label:groupName,collator:new Intl.Collator(I.language),includeNPC:state.npc}).school:(a,b)=>groupName(a,kind).localeCompare(groupName(b,kind),I.language));
      $('rank-selector').innerHTML=`<section class="rank-selector-section"><h2>${tx('rank.select_heading')}</h2><p class="small">${tx('rank.select_note')}</p><div class="filters filter-toolbar">
        <label class="field search-field">${tx('search.label')}<input id="rank-search" type="search" value="${esc(state.q)}" placeholder="${tx('search')}" aria-label="${tx('search')}"></label>
        <label class="field">${tx('school.label')}<select id="rank-school">${option('',t('school.any'),state.school)}${sorted(schools,'school').map(g=>option(g.id,groupName(g,'school'),state.school)).join('')}</select></label>
        <label class="field">${tx('club.label')}<select id="rank-club">${option('',t('club.any'),state.club)}${sorted(clubs,'club').map(g=>option(g.id,groupName(g,'club'),state.club)).join('')}</select></label></div>
        <div id="rank-filter-chips" class="filter-chips"></div><div class="toolbar"><button id="rank-select-visible">${globalThis.CharacterUI.action('rank.select_visible',tx('rank.select_visible'))}</button><button id="rank-clear-visible">${globalThis.CharacterUI.action('rank.clear_visible',tx('rank.clear_visible'))}</button><button id="rank-clear-all">${globalThis.CharacterUI.action('rank.clear_all',tx('rank.clear_all'))}</button><span id="rank-selected-count" class="small" aria-live="polite"></span></div><div id="rank-selector-cards" class="rank-selector-grid"></div></section>`;
      $('rank-search').oninput=e=>{state.q=e.target.value;persist();renderSelectorCards();};
      for(const key of ['school','club'])$('rank-'+key).onchange=e=>{state[key]=e.target.value;persist();renderSelectorCards();};
      $('rank-select-visible').onclick=()=>{for(const row of selectorRows())selected.add(row.id);persist();drawBars();renderSelectorCards();};
      $('rank-clear-visible').onclick=()=>{for(const row of selectorRows())selected.delete(row.id);persist();drawBars();renderSelectorCards();};
      $('rank-clear-all').onclick=()=>{selected.clear();persist();drawBars();renderSelectorCards();};renderSelectorCards();
    }
    function renderSelectorCards(){
      if(!$('rank-selector-cards'))return;
      const chips=[];if(state.q)chips.push(['q',t('search')+': '+state.q]);
      for(const kind of ['school','club'])if(state[kind]){const c=catalog.characters.find(c=>kind==='school'?schoolOf(c)?.id===state.school:c.clubs?.some(g=>g.id===state.club)),g=kind==='school'?schoolOf(c):c?.clubs.find(g=>g.id===state.club);chips.push([kind,groupName(g,kind)]);}
      $('rank-filter-chips').innerHTML=chips.map(([key,text])=>`<span class="filter-chip">${esc(text)}<button data-rank-chip="${key}" aria-label="${tx('filter.remove',{filter:text})}">${globalThis.CharacterUI.icon('close')}</button></span>`).join('');
      for(const button of content.querySelectorAll('[data-rank-chip]'))button.onclick=()=>{const key=button.dataset.rankChip;state[key]='';const input=$('rank-'+(key==='q'?'search':key));if(input)input.value='';persist();renderSelectorCards();};
      $('rank-selected-count').textContent=t('rank.selected_count',{count:fmt(selected.size,0),visible:fmt(selectorRows().length,0)});
      $('rank-selector-cards').innerHTML=selectorRows().map(row=>`<div class="rank-selector-card${selected.has(row.id)?' selected':''}${row.comparison?' rank-comparison':''}"><button data-rank-toggle="${esc(row.id)}" aria-pressed="${selected.has(row.id)}"><img loading="lazy" width="252" height="204" src="${esc(portrait(row.id))}" alt=""><span>${esc(label(row.id))}</span></button><a href="${esc(href(row.id))}" data-rank-profile="${esc(row.id)}" aria-label="${tx('rank.open_profile',{name:label(row.id)})}">${tx('rank.profile_link')}</a></div>`).join('')||`<p>${tx('empty.filtered')}</p>`;
      for(const button of content.querySelectorAll('[data-rank-toggle]'))button.onclick=()=>toggle(button.dataset.rankToggle);
      for(const link of content.querySelectorAll('[data-rank-profile]'))link.onclick=()=>{persist();sessionStorage.setItem('characters.returnURL',location.hash);sessionStorage.setItem('characters.rankingsScroll',String(window.scrollY));api.beforeProfile?.(link.dataset.rankProfile);};
    }
    function exportCSV(){
      if(changeView()){changeController().csv();return;}
      if(!response||!rows.length)return;
      const headings=['rank.csv.rank','rank.csv.name','rank.csv.type','rank.csv.metric','rank.csv.value','rank.csv.raw','range.from','range.to','rating.label','n.label','rank.csv.window_start','rank.csv.window_end','metric.effectivePresence.evaluated','metric.effectivePresence.included'].map(key=>t(key)).concat('metric_unit'),cell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
      headings.push(t('rank.display_filters'));
      const output=[headings,...rows.map(row=>[rankText(row),label(row.id),t(row.comparison?'rank.comparison':'rank.base'),t('metric.'+state.metric),row.metric.value,row.value,state.metric==='first'?'':state.from,state.metric==='first'?'':state.to,state.metric==='adultShare'?'adult':state.rating,state.n,row.metric.start==null?'':new Date(row.metric.start*1000).toISOString(),row.metric.end==null?'':new Date(row.metric.end*1000).toISOString(),['effectivePresence','effectiveContribution'].includes(state.metric)?row.metric.days:null,['effectivePresence','effectiveContribution'].includes(state.metric)?row.metric.insideDays:null,row.metric.unit||'',JSON.stringify(viewFilters())])].map(record=>record.map(cell).join(',')).join('\r\n');
      const blob=new Blob(['\uFEFF'+output],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=['pixiv-rankings',state.metric,state.metric==='first'?'first-publication':state.from+'_'+state.to,state.n+'d',state.metric==='adultShare'?'adult':state.rating,state.npc?'with-npc':'playable',state.comparisons?'with-comparisons':'base'].join('_')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    let arrivalCard=null,arrivalFrame=null,arrivalEnd=null;
    function clearArrival(){
      if(arrivalFrame!=null)globalThis.cancelAnimationFrame?.(arrivalFrame);arrivalFrame=null;
      clearTimeout(arrivalEnd);arrivalEnd=null;
      if(arrivalCard){arrivalCard.classList.remove('rank-arrival');arrivalCard=null;}
    }
    function revealArrival(id){
      clearArrival();
      const card=[...content.querySelectorAll('[data-rank-profile]')].find(link=>link.dataset.rankProfile===id);
      if(!card)return false;
      arrivalCard=card;
      const show=()=>{
        arrivalFrame=null;if(disposed||arrivalCard!==card)return;
        card.scrollIntoView({block:'center',behavior:'instant'});card.classList.add('rank-arrival');
        arrivalEnd=setTimeout(clearArrival,3000);
      };
      if(globalThis.requestAnimationFrame)arrivalFrame=requestAnimationFrame(show);else show();
      return true;
    }
    function clearHandlers(){clearArrival();for(const dispose of cleanup)dispose();cleanup=[];}
    return {
      async open(params){disposed=false;state=read(params);selected=new Set(state.selected.split(',').filter(id=>entities.has(id)));chart={start:Number.isFinite(state.zoomStart)?state.zoomStart:0,count:Number.isFinite(state.zoomCount)?state.zoomCount:0};const highlight=params instanceof URLSearchParams?params.get('highlight'):params?.highlight,version=request+1;await refresh();return !disposed&&version===request&&!!response&&!!highlight?revealArrival(highlight):false;},
      resize(){if(state?.view==='distribution'&&response)drawBars();},
      dispose(){disposed=true;++request;changes?.dispose();cancelPNG();clearHandlers();response=null;allRows=[];allUnranked=[];rows=[];unranked=[];hovered=null;globalThis.CharacterDates?.close();},
      getState(){return {...state,selected:[...selected]};},
      getRows(){return rows.map(row=>({...row}));}
    };
  }
  return {create,ranked,rankEligible,lowAdultRows,lowAgeRows,lowPeakRows,tierBounds,tierRows,clampView,countScale,rankColor};
});
