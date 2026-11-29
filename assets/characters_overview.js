/* IP-wide series. Cohorts and metrics are calculated by the shared Worker. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CharacterOverview=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const DAY=86400,WIDTH=1000,HEIGHT=214,MARGIN={left:74,right:24,top:34,bottom:34};
  const GRADES=[{id:'all',color:'#17232d',key:'rating.all'},{id:'safe',color:'#0072b2',key:'rating.safe'},{id:'adult',color:'#d55e00',key:'rating.adult'}];
  const METRICS=['cumulative','rolling','rollingMean'],METRIC_KEYS={cumulative:'series.cumulative',rolling:'series.n',rollingMean:'series.mean'},BASES=['pixiv','min','release'],PLOTS=['posts','students','effective'];
  const stamp=day=>Date.parse(day+'T00:00:00+09:00')/1000;
  const date=seconds=>new Date((seconds+32400)*1000).toISOString().slice(0,10);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const finite=value=>value!=null&&Number.isFinite(value);
  function validDay(value,min,max){return /^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(stamp(value))&&date(stamp(value))===value&&value>=min&&value<=max;}
  function clampView(first,last,length){
    const width=Math.max(0,Math.min(length-1,Math.round(last-first)));
    first=Math.max(0,Math.min(length-1-width,Math.round(first)));
    return {first,last:first+width};
  }
  function includeDay(view,index,length){
    if(index>=view.first&&index<=view.last)return {...view};
    const width=view.last-view.first;
    return index<view.first?clampView(index,index+width,length):clampView(index-width,index,length);
  }
  function scale(max,integers=false){
    const value=finite(max)&&max>0?max:1,target=value/4,unit=10**Math.floor(Math.log10(target));
    let step=[1,2,5,10].map(v=>v*unit).find(v=>v>=target);
    if(integers)step=Math.max(1,Math.ceil(step));
    const top=Math.ceil(value/step)*step,ticks=[];
    for(let i=0;i<=Math.round(top/step);i++)ticks.push(i*step);
    return {top,ticks};
  }
  function csvCell(value){const text=value==null?'':String(value);return /[",\r\n]/.test(text)?'"'+text.replace(/"/g,'""')+'"':text;}
  function csv(rows){return '\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';}
  function filename(kind,state){
    const grades=GRADES.filter(g=>state[g.id]).map(g=>g.id).join('-')||'none';
    const cohort=state.npc?'with-NPC':'playable';
    const criteria=kind==='posts'?[state.metric,...(['rolling','rollingMean'].includes(state.metric)?['N'+state.n]:[]),grades]:kind==='effective'?['N'+state.n,grades,cohort]:[cohort,state.basis,state.seasonals?'with-seasonals':'students'];
    return ['ba',kind,...criteria,state.from,state.to,'UTC9'].join('_')+'.csv';
  }
  function linePath(values,first,last,x,y,step=false){
    let path='',previous=null;
    for(let i=Math.max(0,first);i<=Math.min(values.length-1,last);i++){
      if(!finite(values[i])){previous=null;continue;}
      const xx=x(i),yy=y(values[i]);
      if(previous==null)path+='M'+xx.toFixed(2)+','+yy.toFixed(2);
      else path+=(step?'H'+xx.toFixed(2)+'V'+yy.toFixed(2):'L'+xx.toFixed(2)+','+yy.toFixed(2));
      previous=i;
    }
    return path;
  }
  function create(api){
    const {catalog,metadata,I18n:I,task}=api,content=api.content||document.getElementById('content'),UI=globalThis.CharacterUI,Dates=globalThis.CharacterDates,Stories=globalThis.CharacterStories,Timeline=globalThis.CharacterTimeline;
    const t=(key,p)=>I.t(key,p),tx=(key,p)=>esc(t(key,p)),fmt=(value,digits=1,minimum=0)=>I.number(value,digits,minimum);
    const $=id=>content.querySelector('#'+id),characters=new Map(catalog.characters.map(c=>[c.id,c]));
    const entities=new Map(catalog.entities.map(e=>[e.id,e])),stories=metadata.stories||[];
    const length=Math.round((stamp(catalog.scope.end)-stamp(catalog.scope.start))/DAY)+1;
    const dayAt=index=>date(stamp(catalog.scope.start)+Math.round(index)*DAY);
    const indexAt=day=>Math.round((stamp(day)-stamp(catalog.scope.start))/DAY);
    const label=c=>api.name?api.name(c):I.t('character.'+c.id+'.given',{},c.names?.[I.language]?.given||c.names?.ko?.given||c.id);
    let state=null,response=null,cards=null,disposed=false,seriesRequest=0,cardsRequest=0,hover=null,timeline=null;
    let selectedStories=new Set(),chartScales=[],svgWidth=WIDTH,storySelector=null,storyHover=null;
    function defaults(){return {metric:'cumulative',n:globalThis.CharacterUI.windowDays(),from:catalog.scope.start,to:catalog.scope.end,day:catalog.scope.end,all:true,safe:false,adult:false,npc:false,basis:'pixiv',seasonals:false,jp:true,global:false,storyType:'all',storyDesc:false,q:'',stories:'',cardRating:'all'};}
    function read(params){
      const out=defaults();
      for(const key of Object.keys(out)){const value=params?.get?.(key);if(value!=null)out[key]=typeof out[key]==='boolean'?value==='1':typeof out[key]==='number'?Number(value):value;}
      if(out.metric==='rolling24'){out.metric='rolling';out.n=1;}
      if(!METRICS.includes(out.metric))out.metric='cumulative';if(out.basis==='upper')out.basis='min';if(!BASES.includes(out.basis))out.basis='pixiv';
      out.n=globalThis.CharacterUI.windowDays(out.n);
      for(const field of ['from','to','day']){const limits=field==='day'?catalog.scope:viewBounds();if(!validDay(out[field],limits.start,limits.end))out[field]=defaults()[field];}
      if(out.from>out.to)[out.from,out.to]=[out.to,out.from];
      if(!['all','safe','adult'].includes(out.cardRating))out.cardRating='all';if(!['all','main','event'].includes(out.storyType))out.storyType='all';
      const ids=new Set(stories.map(s=>String(s.id)));selectedStories=new Set(out.stories.split(',').filter(id=>ids.has(id)));
      return out;
    }
    function persist(){
      if(disposed||!state)return;
      state.stories=[...selectedStories].sort().join(',');const params=new URLSearchParams();
      for(const [key,value] of Object.entries(state))if(value!==''&&value!=null)params.set(key,typeof value==='boolean'?(value?'1':'0'):String(value));
      UI.replaceState(history.state,'','#/overview?'+params.toString());
    }
    const option=(value,text,current)=>`<option value="${esc(value)}"${current===value?' selected':''}>${esc(text)}</option>`;
    function plotMetric(){return t(METRIC_KEYS[state.metric]);}
    function gradeToggle(grade){return `<label class="settings-choice"><input type="checkbox" id="overview-line-${grade.id}"${state[grade.id]?' checked':''}><span class="legend-line" style="border-color:${grade.color}"></span>${tx(grade.key)}</label>`;}
    function shell(){
      content.innerHTML=`<section class="overview-page"><div class="panel-heading"><h1>${tx('overview.title')}</h1><p class="panel-description">${tx('overview.description')}</p></div>
        <p class="small overview-scope">${tx('overview.scope',{from:catalog.scope.start,to:catalog.scope.end})}</p>
        <fieldset class="context settings-card overview-settings" id="overview-settings"><legend>${tx('series.settings')}</legend><div class="settings-row"><div class="context-fields settings-primary">
          <label class="field setting-metric">${tx('settings.metric')}<select id="overview-metric">${METRICS.map(m=>option(m,t(METRIC_KEYS[m]),state.metric)).join('')}</select></label>
          <label class="field setting-count-basis">${tx('overview.count_basis')}<select id="overview-basis">${BASES.map(b=>option(b,t('overview.basis.'+b),state.basis)).join('')}</select></label>
          <label class="field window-length overview-duration is-active">${tx('n.label')}<input id="overview-days" type="number" min="1" max="365" value="${state.n}"></label></div>
        <div class="context-fields settings-secondary"><div class="field settings-age"><span id="overview-rating-label">${tx('rating.label')} <small>${tx('settings.multiple')}</small></span><div class="settings-options" role="group" aria-labelledby="overview-rating-label">${GRADES.map(gradeToggle).join('')}</div></div><label class="settings-choice settings-population"><input id="overview-npc" type="checkbox"${state.npc?' checked':''}>${tx('npc.include')}</label><label class="settings-choice"><input id="overview-seasonals" type="checkbox"${state.seasonals?' checked':''}>${tx('overview.seasonals')}</label></div></div>
        <div class="settings-extra series-view-controls overview-view-controls">${Dates.field('overview-from',t('series.range_from'),state.from,I)}${Dates.field('overview-to',t('series.range_to'),state.to,I)}${Dates.field('overview-day',t('overview.selected_day'),state.day,I)}
        <div class="chart-navigation-fields"><span class="settings-label" id="overview-navigation-label">${tx('chart.navigation')}</span><div class="overview-zoom chart-zoom" role="group" aria-labelledby="overview-navigation-label"><button id="overview-zoom-in">${globalThis.CharacterUI.action('rank.zoom_in',tx('rank.zoom_in'))}</button><button id="overview-zoom-out">${globalThis.CharacterUI.action('rank.zoom_out',tx('rank.zoom_out'))}</button><button id="overview-zoom-reset">${globalThis.CharacterUI.action('chart.reset_range',tx('chart.reset_range'))}</button><button id="overview-size-reset">${globalThis.CharacterUI.action('chart.reset_size',tx('chart.reset_size'))}</button>${globalThis.CharacterUI.zoomLockButton('overview-zoom-lock',I,'overview-charts')}</div></div></div>
        <p class="settings-hint">${tx('settings.overview_scope')} <span id="overview-window-note">${tx(['rolling','rollingMean'].includes(state.metric)?'overview.window_shared':'overview.window_effective')}</span> ${tx('overview.population_note')}</p></fieldset>
        <p class="ui-scope" id="overview-view-scope"></p><div id="overview-status" class="status" role="status"></div><div id="overview-chart-frame" class="timeline-frame"><div id="overview-charts" class="overview-charts" role="group" aria-describedby="overview-readout" aria-label="${tx('overview.chart_label')}"></div>${Timeline.grip(I)}</div>
        <div class="overview-readout" id="overview-readout" aria-live="off"></div>
        <div class="overview-csv"><span class="small">${tx('overview.csv_visible')}</span><button data-overview-csv="posts" disabled>${globalThis.CharacterUI.action('overview.csv_posts',tx('overview.csv_posts'))}</button><button data-overview-csv="students" disabled>${globalThis.CharacterUI.action('overview.csv_students',tx('overview.csv_students'))}</button><button data-overview-csv="effective" disabled>${globalThis.CharacterUI.action('overview.csv_effective',tx('overview.csv_effective'))}</button></div>
        <details id="overview-missing" class="overview-missing" hidden><summary id="overview-missing-title"></summary><p id="overview-missing-names"></p></details>
        <div class="overview-exploration"><section class="overview-card-section"><div class="overview-section-heading"><h2>${tx('overview.top_students')}</h2><label class="field" id="overview-card-rating-field">${tx('rating.label')} <select id="overview-card-rating"></select></label></div><p class="small">${tx('overview.cards_note')}</p><div id="overview-card-summary" role="status"></div><div id="overview-cards" class="overview-student-cards"></div></section>
        <section class="overview-story-section" id="overview-stories"></section></div></section>`;
      syncCardRating();
      $('overview-metric').onchange=e=>{state.metric=e.target.value;refreshSeries();};
      $('overview-days').onchange=e=>{state.n=globalThis.CharacterUI.windowDays(e.target.value);e.target.value=state.n;api.setDuration?.(state.n);refreshSeries();};
      for(const field of ['from','to','day'])Dates.bind(content,'overview-'+field,{getValue:()=>state[field],bounds:()=>({min:field==='day'?catalog.scope.start:field==='to'?state.from:viewBounds().start,max:field==='day'?catalog.scope.end:viewBounds().end}),onChange:value=>field==='day'?selectDay(value):setDate(field,value),onCalendar:()=>Dates.open({value:state[field],min:field==='day'?catalog.scope.start:field==='to'?state.from:viewBounds().start,max:field==='day'?catalog.scope.end:viewBounds().end,presets:field==='day'?(catalog.presets||[]).map(p=>({date:p.date,label:t('preset.anniversary',{region:t('region.'+p.region),years:p.years})})):Dates.statisticsPresets(catalog,I,field==='to'),I,onSelect:value=>field==='day'?selectDay(value):setDate(field,value)})});
      for(const g of GRADES)$('overview-line-'+g.id).onchange=e=>{state[g.id]=e.target.checked;refreshCards();drawCharts();};
      $('overview-npc').onchange=e=>{state.npc=e.target.checked;refreshSeries();};
      $('overview-basis').onchange=e=>{state.basis=e.target.value;refreshSeries();};
      $('overview-seasonals').onchange=e=>{state.seasonals=e.target.checked;refreshSeries();};
      $('overview-card-rating').onchange=e=>{state.cardRating=e.target.value;refreshCards();};
      $('overview-zoom-in').onclick=()=>zoom(.5);$('overview-zoom-out').onclick=()=>zoom(2);$('overview-zoom-reset').onclick=()=>setView({first:0,last:length-1});$('overview-size-reset').onclick=()=>timeline.resetSize();
      for(const button of content.querySelectorAll('[data-overview-csv]'))button.onclick=()=>exportCSV(button.dataset.overviewCsv);
      const plots=$('overview-charts');
      timeline=Timeline.create({zoomLock:UI.bindZoomLock($('overview-zoom-lock'),{I,container:plots}),frame:$('overview-chart-frame'),container:plots,getView:view,getLength:()=>length,onRange:setView,onResize:drawCharts,onSelect:event=>{const p=eventPoint(event);if(p&&p.index>=0&&p.index<length)selectDay(dayAt(p.index));},onHover:event=>{const p=eventPoint(event);if(p){hover=p.index;updateCursor();}},onLeave:()=>{hover=null;updateCursor();}});
      storySelector=Stories.create({container:$('overview-stories'),stories,characters:catalog.characters,characterStories:metadata.characterStories,I18n:I,prefix:'overview',state:{selected:selectedStories,jp:state.jp,global:state.global,q:state.q,type:state.storyType,desc:state.storyDesc},onChange:next=>{selectedStories=next.selected;state.jp=next.jp;state.global=next.global;state.q=next.q;state.storyType=next.type;state.storyDesc=next.desc;persist();drawCharts();}});storySelector.render();
      storyHover=Stories.createHover({container:plots,I18n:I,getMarkers:storyDates});
    }
    function syncDates(){for(const field of ['from','to','day'])if($('overview-'+field))$('overview-'+field).value=Dates.format(state[field]);}
    function viewBounds(){const limits=Timeline.bounds(length);return {start:dayAt(limits.first),end:dayAt(limits.last)};}
    function view(){return {first:indexAt(state.from),last:indexAt(state.to)};}
    function setView(next){const v=Timeline.limit(next.first,next.last,length);state.from=dayAt(v.first);state.to=dayAt(v.last);syncDates();persist();drawCharts();}
    function setDate(field,value){state[field]=value;if(state.from>state.to)state[field==='from'?'to':'from']=value;setView(view());}
    function zoom(factor){setView(Timeline.zoom(view(),factor,.5,length));}
    function selectDay(value){
      if(!validDay(value,catalog.scope.start,catalog.scope.end))return;
      state.day=value;const next=Timeline.includeDay(view(),indexAt(value),length);state.from=dayAt(next.first);state.to=dayAt(next.last);hover=null;syncDates();persist();drawCharts();refreshCards();
    }
    async function refreshSeries(){
      const version=++seriesRequest;cardsRequest++;response=null;cards=null;
      $('overview-status').textContent='';$('overview-card-summary').textContent='';if(syncCardRating())CharacterUI.busy($('overview-cards'),{message:t('loading.label')});
      CharacterUI.busy($('overview-charts'),{message:t('loading.label'),minHeight:850});$('overview-readout').innerHTML='';
      for(const button of content.querySelectorAll('[data-overview-csv]'))button.disabled=true;
      $('overview-window-note').textContent=t(['rolling','rollingMean'].includes(state.metric)?'overview.window_shared':'overview.window_effective');persist();
      try{
        const next=await task('overviewSeries',{metric:state.metric,nDays:state.n,includeNPC:state.npc,basis:state.basis,seasonals:state.seasonals});
        if(disposed||version!==seriesRequest)return;
        response=next;$('overview-status').textContent=t('overview.evaluation_note',{n:state.n});
        for(const button of content.querySelectorAll('[data-overview-csv]'))button.disabled=false;
        const missing=next.missingUnits||[];$('overview-missing').hidden=!missing.length;$('overview-missing-title').textContent=t('overview.missing',{count:fmt(missing.length,0)});
        $('overview-missing-names').textContent=missing.map(unit=>{const character=characters.get(unit.characterId),title=unit.names?.[I.language]||unit.names?.ko||unit.id;return character&&unit.id!==unit.characterId?label(character)+' ('+title+')':character?label(character):title;}).join(' · ');
        drawCharts();refreshCards();
      }catch(error){if(!disposed&&version===seriesRequest){if(globalThis.CharacterUI){CharacterUI.failure($('overview-charts'),{I,error,retry:refreshSeries,id:'overview-series-retry'});CharacterUI.ready($('overview-cards'));$('overview-cards').innerHTML='';}else $('overview-status').textContent=t('error.calc');$('overview-card-summary').textContent=visibleGrades().length?t('overview.unavailable'):'';}}
    }
    function syncCardRating(){
      const grades=visibleGrades();
      if(grades.length&&!grades.some(g=>g.id===state.cardRating))state.cardRating=grades[0].id;
      $('overview-card-rating').innerHTML=grades.map(g=>option(g.id,t(g.key),state.cardRating)).join('');
      $('overview-card-rating').disabled=grades.length<2;
      $('overview-card-rating-field').hidden=grades.length<2;
      return grades.length>0;
    }
    async function refreshCards(){
      const version=++cardsRequest;cards=null;
      const available=syncCardRating();persist();
      $('overview-card-summary').textContent='';
      if(!available){CharacterUI.ready($('overview-cards'));$('overview-cards').innerHTML='';return;}
      CharacterUI.busy($('overview-cards'),{message:t('loading.label')});
      try{
        const next=await task('overviewCards',{day:state.day,nDays:state.n,includeNPC:state.npc,rating:state.cardRating});
        if(disposed||version!==cardsRequest)return;
        cards=next;renderCards();
      }catch(error){if(!disposed&&version===cardsRequest){if(globalThis.CharacterUI)CharacterUI.failure($('overview-cards'),{I,error,retry:refreshCards,id:'overview-cards-retry'});else $('overview-card-summary').textContent=t('error.calc');}}
    }
    function timestamp(seconds){return new Date((seconds+32400)*1000).toISOString().slice(0,19).replace('T',' ');}
    function displayTimestamp(seconds){const value=timestamp(seconds);return value.endsWith('00:00:00')?t('time.midnight',{date:value.slice(0,10)}):value;}
    function renderCards(){
      CharacterUI.ready($('overview-cards'));
      if(!finite(cards?.effective)){$('overview-card-summary').textContent=t('overview.cards_unavailable',{day:state.day,n:state.n});$('overview-cards').innerHTML='';return;}
      $('overview-card-summary').textContent=t('overview.cards_summary',{day:state.day,n:state.n,rating:t('rating.'+state.cardRating),effective:fmt(cards.effective),actual:fmt(cards.actualCount,0)})+' · '+displayTimestamp(cards.start)+' ≤ t < '+displayTimestamp(cards.end)+' (UTC+9)';
      $('overview-cards').innerHTML=(cards.rows||[]).map(row=>{const c=characters.get(row.id)||characters.get(entities.get(row.entityId)?.characterId);if(!c)return '';const variant=row.entityId&&row.entityId!==c.id?'?variant='+encodeURIComponent(row.entityId):'';return `<a class="overview-student-card" href="#/character/${encodeURIComponent(c.id)}${variant}" data-overview-profile="${esc(c.id)}"><img loading="lazy" src="${esc(c.portrait||'')}" alt=""><div><span class="student-card-identity"><strong class="rank-number">#${esc(fmt(row.rank,0))}</strong> <span class="rank-name">${esc(label(c))}</span></span><strong class="overview-student-value">${esc(fmt(row.raw??row.value,0))}</strong></div></a>`;}).join('');
      for(const link of content.querySelectorAll('[data-overview-profile]'))link.onclick=()=>{persist();try{sessionStorage.setItem('characters.originURL',location.hash);}catch(_){}api.beforeProfile?.(link.dataset.overviewProfile);};
    }
    function visibleGrades(){return GRADES.filter(g=>state[g.id]);}
    function storyDates(){
      return Stories.group(stories,{selected:selectedStories,jp:state.jp,global:state.global},I).map(marker=>({...marker,index:indexAt(marker.date)}));
    }
    function chartSpec(kind){return kind==='posts'?{label:plotMetric(),streams:visibleGrades().map(g=>({...g,values:response.posts[g.id]})),integer:state.metric!=='rollingMean'}:kind==='effective'?{label:t('overview.effective'),streams:visibleGrades().map(g=>({...g,values:response.effective[g.id]})),integer:false}:{label:t(state.seasonals?'overview.costume_count':'overview.student_count'),streams:[{id:'students',color:'#17232d',values:response.students}],integer:true,step:true};}
    function short(value,decimal=1,minimum=0){return Math.abs(value)>=1e6?fmt(value/1e6,Math.max(1,decimal),minimum)+'M':Math.abs(value)>=1000?fmt(value/1000,Math.max(1,decimal),minimum)+'k':fmt(value,decimal,minimum);}
    function drawCharts(){
      if(disposed||!response)return;
      CharacterUI.ready($('overview-charts'));
      $('overview-view-scope').innerHTML=globalThis.CharacterUI?.scope(t('scope.view'),[state.from+' — '+state.to,plotMetric(),t('n.label')+': '+state.n,visibleGrades().map(g=>t(g.key)).join(' / ')])||'';
      svgWidth=Math.max(220,Math.round($('overview-charts').getBoundingClientRect().width)||WIDTH);
      const v=view(),plotWidth=svgWidth-MARGIN.left-MARGIN.right,x=i=>MARGIN.left+(i-v.first)/Math.max(1,v.last-v.first)*plotWidth;
      chartScales=[];const dateLines=storyDates();
      $('overview-charts').innerHTML=PLOTS.map((kind,chartIndex)=>{
        const spec=chartSpec(kind),moving=kind==='posts'&&['rolling','rollingMean'].includes(state.metric);
        const maxima=moving?spec.streams.map(stream=>{let value=-Infinity;for(let i=Math.max(0,v.first);i<=Math.min(length-1,v.last);i++)if(finite(stream.values?.[i]))value=Math.max(value,stream.values[i]);return {stream,value};}).filter(row=>finite(row.value)):[];
        const hasMaxima=maxima.length>0,height=timeline.height(HEIGHT+(moving?18:0)),top=MARGIN.top+(moving?18:0),plotHeight=height-top-MARGIN.bottom;
        let max=0;for(const stream of spec.streams)for(const value of stream.values||[])if(finite(value))max=Math.max(max,value);
        const s=scale(moving?max*1.05:max,spec.integer),y=value=>top+plotHeight-(value/s.top)*plotHeight;chartScales.push({kind,s,y});
        const ticks=s.ticks.map(value=>`<path d="M${MARGIN.left},${y(value)}H${svgWidth-MARGIN.right}" class="overview-grid timeline-grid"/><text x="${MARGIN.left-9}" y="${y(value)+4}" text-anchor="end">${esc(short(value,spec.integer?0:1,kind==='posts'&&state.metric==='rollingMean'?1:0))}</text>`).join('');
        const tickCount=Math.max(2,Math.min(6,Math.floor(plotWidth/95)));
        const indices=Timeline.ticks(v,length,tickCount);
        const dateAxis=Timeline.dateAxis({values:indices,x,top,bottom:height-MARGIN.bottom,label:i=>dayAt(i).slice(2),labelY:height-11}),dates=dateAxis.grid+dateAxis.ticks;
        const events=Stories.markerHTML(dateLines,{x:day=>x(indexAt(day)),y1:top,y2:height-MARGIN.bottom,min:state.from,max:state.to});
        const paths=spec.streams.map(stream=>`<path d="${linePath(stream.values||[],0,length-1,x,y,spec.step)}" fill="none" stroke="${stream.color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`).join('');
        let maximumMarkers='',maximumLegend='';
        for(const {stream,value} of maxima){const tolerance=Math.max(1,Math.abs(value))*1e-10;for(let i=Math.max(0,v.first);i<=Math.min(length-1,v.last);i++)if(finite(stream.values?.[i])&&Math.abs(stream.values[i]-value)<=tolerance)maximumMarkers+=`<g class="overview-maximum series-maximum ${stream.id}" data-day="${dayAt(i)}" data-value="${value}"><title>${tx('series.maximum')} · ${esc(dayAt(i))} · ${esc(fmt(value,spec.integer?0:1,kind==='posts'&&state.metric==='rollingMean'?1:0))}</title><line x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${height-MARGIN.bottom}" stroke="var(--ui-chart-maximum)" stroke-opacity=".7" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/><rect x="${x(i)-5}" y="${y(value)-5}" width="10" height="10" fill="var(--ui-chart-maximum)" stroke="white" stroke-width="1.3" vector-effect="non-scaling-stroke"/></g>`;}
        if(hasMaxima){const context=document.createElement('canvas').getContext?.('2d');if(context)context.font='700 13px Arial,"Noto Sans KR",Meiryo,sans-serif';const labelWidth=context?context.measureText(t('series.maximum')).width:Array.from(t('series.maximum')).length*13;maximumLegend=`<g class="series-maximum-legend"><rect class="series-maximum-swatch" x="${svgWidth-MARGIN.right-labelWidth-16}" y="24" width="10" height="10" fill="var(--ui-chart-maximum)" stroke="white" stroke-width="1.3"/><text class="series-maximum-label" x="${svgWidth-MARGIN.right}" y="34" text-anchor="end">${tx('series.maximum')}</text></g>`;}
        const selected=indexAt(state.day),selectedX=x(selected),selectedIn=selected>=v.first&&selected<=v.last;
        const help=kind==='effective'?`<div class="overview-effective-heading"><strong>${esc(spec.label)}</strong><p class="overview-effective-help">${tx('overview.effective_help')} <a href="#/methods/effective-students">${tx('overview.effective_details')}</a></p></div>`:'';
        return `<div class="overview-chart-shell" data-overview-chart="${chartIndex}">${help}<svg id="overview-svg-${chartIndex}" data-timeline-plot data-plot-left="${MARGIN.left}" data-plot-right="${MARGIN.right}" data-ymax="${s.top}" data-xfirst="${v.first}" data-xlast="${v.last}" class="overview-svg" viewBox="0 0 ${svgWidth} ${height}" role="group" aria-label="${esc(spec.label)}"><defs><clipPath id="overview-clip-${chartIndex}"><rect x="${MARGIN.left}" y="${top}" width="${plotWidth}" height="${plotHeight}"/></clipPath></defs>${kind==='effective'?'':`<text class="overview-ylabel" x="8" y="17">${esc(spec.label)}</text>`}${maximumLegend}${Timeline.layers({id:'overview-'+chartIndex,x,top,bottom:height-MARGIN.bottom,first:v.first,last:v.last,dataFirst:-1,dataLast:length-1,selected,window:state.n,label:tx('series.no_data')})}${ticks}<path d="M${MARGIN.left},${top}V${height-MARGIN.bottom}H${svgWidth-MARGIN.right}V${top}" class="overview-axis"/>${dates}<g clip-path="url(#overview-clip-${chartIndex})">${events}${paths}${maximumMarkers}<line class="overview-selected-line" x1="${selectedX}" x2="${selectedX}" y1="${top}" y2="${height-MARGIN.bottom}"${selectedIn?'':' visibility="hidden"'}/><line class="overview-hover-line" y1="${top}" y2="${height-MARGIN.bottom}" visibility="hidden"/><g class="overview-hover-points"></g></g><text class="overview-selected-label" x="${Math.max(MARGIN.left+4,Math.min(svgWidth-MARGIN.right-4,selectedX))}" y="${top-7}" text-anchor="${selectedX>(svgWidth+MARGIN.left)/2?'end':'start'}"${selectedIn?'':' visibility="hidden"'}>${esc(state.day)}</text></svg></div>`;
      }).join('');
      updateCursor();storyHover?.refresh();
    }
    function updateCursor(){
      if(!response)return;const v=view(),index=hover??indexAt(state.day),x=MARGIN.left+(index-v.first)/Math.max(1,v.last-v.first)*(svgWidth-MARGIN.left-MARGIN.right);
      const active=hover!=null&&index>=v.first&&index<=v.last;
      const svgs=$('overview-charts').querySelectorAll('.overview-svg');
      for(let j=0;j<svgs.length;j++){
        const svg=svgs[j],line=svg.querySelector('.overview-hover-line');line.setAttribute('visibility',active?'visible':'hidden');line.setAttribute('x1',x);line.setAttribute('x2',x);
        const spec=chartSpec(PLOTS[j]),points=svg.querySelector('.overview-hover-points');points.innerHTML=active?spec.streams.filter(g=>finite(g.values?.[index])).map(g=>`<circle cx="${x}" cy="${chartScales[j].y(g.values[index])}" r="3" fill="${g.color}" stroke="#fff" stroke-width="1"/>`).join(''):'';
      }
      const parts=[`<strong>${esc(dayAt(index))}</strong>`];if(index<0||index>=length){$('overview-readout').innerHTML=parts.join('')+'<span>'+tx('series.no_data')+'</span>';return;}
      for(const kind of PLOTS){const spec=chartSpec(kind),values=spec.streams.map(g=>(g.id==='students'||spec.streams.length===1?'':t(g.key)+' ')+fmt(g.values?.[index],spec.integer?0:1,kind==='posts'&&state.metric==='rollingMean'?1:0)).join(' · ');parts.push(`<span><b>${esc(spec.label)}</b> ${esc(values||t('overview.no_lines'))}</span>`);}
      const events=storyDates().filter(line=>line.index===index);if(events.length)parts.push(...events.map(line=>`<span>${tx('overview.server.'+line.region)} · ${esc(line.names.join(' / '))}</span>`));
      const end=response.ends?.[index]??stamp(dayAt(index))+DAY,start=state.metric==='cumulative'?catalog.scope.startTimestamp:end-state.n*DAY;
      parts.push(`<span class="overview-readout-window">${tx('overview.post_window')} ${esc(displayTimestamp(start))} ≤ t &lt; ${esc(displayTimestamp(end))} (UTC+9)</span>`);
      $('overview-readout').innerHTML=parts.join('');
    }
    function eventPoint(event){
      const target=event.target?.closest?.('.overview-svg')||$('overview-charts').querySelector('.overview-svg');if(!target)return null;
      let xx;if(target.createSVGPoint&&target.getScreenCTM?.()){const point=target.createSVGPoint();point.x=event.clientX;point.y=event.clientY;xx=point.matrixTransform(target.getScreenCTM().inverse()).x;}else{const rect=target.getBoundingClientRect();xx=(event.clientX-rect.left)*svgWidth/rect.width;}
      if(xx<MARGIN.left||xx>svgWidth-MARGIN.right)return null;
      const v=view(),ratio=(xx-MARGIN.left)/(svgWidth-MARGIN.left-MARGIN.right);
      return {x:xx,index:Math.max(v.first,Math.min(v.last,Math.round(v.first+ratio*(v.last-v.first))))};
    }
    function exportCSV(kind){
      if(!response)return;const v=view(),grades=visibleGrades(),rows=[];
      if(kind==='students')rows.push(['date_UTC9','students','include_NPC','date_basis','include_official_seasonals','missing_date_units']);
      else if(kind==='effective')rows.push(['date_UTC9','window_start_UTC9','window_end_exclusive_UTC9','window_days','include_NPC',...grades.map(g=>'effective_student_count_'+g.id)]);
      else rows.push(['date_UTC9','window_start_UTC9','window_end_exclusive_UTC9','metric','window_days',...grades.map(g=>'posts_'+g.id)]);
      for(let index=Math.max(0,v.first);index<=Math.min(length-1,v.last);index++){
        const day=response.days[index],end=response.ends[index],n=state.n;
        if(kind==='students')rows.push([day,response.students[index],state.npc,state.basis,state.seasonals,response.missingUnits?.length||0]);
        else if(kind==='effective')rows.push([day,timestamp(end-state.n*DAY),timestamp(end),state.n,state.npc,...grades.map(g=>response.effective[g.id][index])]);
        else rows.push([day,timestamp(state.metric==='cumulative'?catalog.scope.startTimestamp:end-n*DAY),timestamp(end),state.metric,state.metric==='cumulative'?'':n,...grades.map(g=>response.posts[g.id][index])]);
      }
      const blob=new Blob([csv(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename(kind,state);document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function open(params){disposed=false;state=read(params||new URLSearchParams());const v=Timeline.limit(view().first,view().last,length);state.from=dayAt(v.first);state.to=dayAt(v.last);shell();persist();refreshSeries();}
    function dispose(){disposed=true;seriesRequest++;cardsRequest++;timeline?.dispose();timeline=null;storySelector?.dispose();storySelector=null;storyHover?.dispose();storyHover=null;response=null;cards=null;chartScales=[];hover=null;Dates?.close();}
    return {open,dispose,resize:()=>{if(response&&!disposed)drawCharts();}};
  }
  return {create,clampView,includeDay,scale,csv,filename,linePath,validDay};
});
