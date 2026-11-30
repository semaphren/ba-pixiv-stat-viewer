/* Independent metric axes reuse the personal-ranking engine and eligibility. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterRelations=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const METRICS=['total','mean','peak','leaderTime','leaderShare','first','peakMultiplier','effectivePresence','effectiveContribution','uniformity','adultShare'];
  const moving=key=>['peak','leaderTime','leaderShare','first','peakMultiplier','effectivePresence','effectiveContribution'].includes(key);
  const KINDS=['playable','npc','seasonal'],COLORS={playable:'#253242',npc:'#1598e5',seasonal:'#efaa3d'},STROKES={playable:'#0b1726',npc:'#075985',seasonal:'#955007'},RED='#bc263d';
  const DAY=86400,stamp=day=>Date.parse(day+'T00:00:00+09:00')/1000;
  function visiblePoints(result,excluded=[]){const hidden=new Set(excluded);return (result?.points||[]).filter(point=>!hidden.has(point.id));}
  function validTick(value,axis,extent){
    if(!Number.isFinite(value)||value<extent[0]||value>extent[1])return false;
    if(axis.measure==='rank')return value>=1&&Number.isInteger(value);
    if(value<0)return false;
    if(['adultShare','effectivePresence','effectiveContribution','leaderShare'].includes(axis.metric))return value<=100;
    return axis.metric!=='uniformity'||value<=1;
  }
  function exclusionGroups(points,reasonFor=(point,key)=>point[key+'Reason']||'unavailable'){
    const axes=new Map(['x','y'].map(key=>[key,new Map()]));
    for(const point of points){const key=!Number.isFinite(point.x)?'x':!Number.isFinite(point.y)?'y':null;if(!key)continue;const reason=reasonFor(point,key),groups=axes.get(key);if(!groups.has(reason))groups.set(reason,[]);groups.get(reason).push(point);}
    return [...axes].filter(([,groups])=>groups.size).map(([axis,groups])=>({axis,reasons:[...groups].map(([reason,points])=>({reason,points}))}));
  }
  function marker(kind,x,y,size=5){
    const shape=attrs=>kind==='npc'?`<rect x="${x-size}" y="${y-size}" width="${size*2}" height="${size*2}" ${attrs}/>`:kind==='seasonal'?`<path d="M${x},${y-size-1}L${x+size+1},${y+size}L${x-size-1},${y+size}Z" ${attrs}/>`:`<circle cx="${x}" cy="${y}" r="${size-.5}" ${attrs}/>`;
    return shape('fill="none" stroke="white" stroke-width="3.4" stroke-linejoin="round"')+shape(`fill="${COLORS[kind]}" stroke="${STROKES[kind]}" stroke-width="1.1" stroke-linejoin="round"`);
  }
  function join(catalog,batches,state,rankings=root.CharacterRankings){
    const tables={};
    for(const batch of batches){const ranked=rankings.ranked(batch.rows,batch.baseIds,batch.comparisonIds,batch.metric,batch.context.to);tables[batch.key]={rows:new Map(batch.rows.map(row=>[row.id,row])),ranks:new Map(ranked.map(row=>[row.id,row.rank]))};}
    const characters=new Map(catalog.characters.map(c=>[c.id,c])),points=[],excluded=[];
    for(const entity of catalog.entities){
      const c=characters.get(entity.characterId||entity.id);if(!c||c.enabled===false||(!state.npc&&!c.playable)||(!state.forms&&entity.costumeId))continue;
      const entry={id:entity.id,characterId:c.id,kind:entity.costumeId?'seasonal':c.playable?'playable':'npc'};
      for(const key of ['x','y']){const axis=state[key],row=tables[key]?.rows.get(entity.id),metric=row?.[axis.metric],valid=row&&rankings.rankEligible(row,axis.metric),raw=valid?(metric.raw??metric.value):null,rank=tables[key]?.ranks.get(entity.id)??null;entry[key+'Raw']=raw;entry[key+'Rank']=rank;entry[key]=valid?(axis.measure==='rank'?rank:raw):null;entry[key+'Reason']=valid&&entry[key]!=null?'':metric?.reason||(axis.metric==='adultShare'&&metric?.denominator<100?'insufficient_posts':'unavailable');}
      (Number.isFinite(entry.x)&&Number.isFinite(entry.y)?points:excluded).push(entry);
    }
    return {points,excluded};
  }
  function create({content,catalog,I18n:I,task,name,entityName,esc,snapshotId}){
    const UI=root.CharacterUI,D=root.CharacterDates,M=root.CharacterRelationsMath,E=root.CharacterExports,V=root.CharacterRelationsView;
    const t=(k,p)=>I.t(k,p),tx=(k,p)=>esc(t(k,p)),characters=new Map(catalog.characters.map(c=>[c.id,c])),entities=new Map(catalog.entities.map(e=>[e.id,e]));
    const $=id=>content.querySelector('#'+id),label=id=>entities.get(id)?.costumeId?entityName(id):name(characters.get(entities.get(id)?.characterId||id));
    let state,result=null,resizer=null,viewport=null,zoomLock=null,disposed=false,version=0,timer=null,png=null,exporting=false;
    const fresh=()=>({x:{metric:'total',measure:'value',from:catalog.scope.start,to:catalog.scope.end,n:UI.windowDays(),rating:'all'},y:{metric:'mean',measure:'value',from:catalog.scope.start,to:catalog.scope.end,n:UI.windowDays(),rating:'all'},npc:false,forms:false,regression:false,fit:'all',pointAction:'portrait',pins:[],excluded:[],viewport:V.reset()});
    const visible=()=>visiblePoints(result,state.excluded),automaticExcluded=()=>(result?.excluded||[]).filter(p=>!state.excluded.includes(p.id));
    function read(params){
      state=fresh();const raw=params.get('s');if(!raw)return;
      if(raw.length>40000)throw Error('Invalid relation state');const value=JSON.parse(raw);
      for(const key of ['x','y']){const source=value[key]||{},a=state[key];if(METRICS.includes(source.metric))a.metric=source.metric;if(['value','rank'].includes(source.measure))a.measure=source.measure;for(const field of ['from','to']){const valid=D.parse(D.digits(source[field]),catalog.scope.start,catalog.scope.end);if(valid)a[field]=valid;}if(a.from>a.to)[a.from,a.to]=[a.to,a.from];a.n=UI.normalizeWindowDays(source.n??a.n);if(['all','safe','adult'].includes(source.rating))a.rating=source.rating;}
      for(const key of ['npc','forms','regression'])state[key]=value[key]===true;state.fit=value.fit==='separate'?'separate':'all';state.pins=Array.isArray(value.pins)?[...new Set(value.pins.filter(id=>entities.has(id)))].slice(0,catalog.entities.length):[];
      state.excluded=Array.isArray(value.excluded)?[...new Set(value.excluded.filter(id=>entities.has(id)))].slice(0,catalog.entities.length):[];state.pointAction=value.pointAction==='exclude'?'exclude':'portrait';
      state.viewport=V.normalize(value.viewport);
    }
    function persist(){if(!disposed)UI.replaceState(history.state,'','#/relations?'+new URLSearchParams({s:JSON.stringify(state)}));}
    const opt=(id,text,value)=>`<option value="${esc(id)}"${id===value?' selected':''}>${esc(text)}</option>`;
    const field=(id,key,html)=>`<div class="field"><label for="${id}">${tx(key)}</label>${html}</div>`;
    function axisFields(key){const a=state[key],id='relation-'+key;return `<fieldset class="context settings-card relation-axis"><legend>${tx('relations.axis.'+key)}</legend><div class="settings-row">
      ${field(id+'-metric','settings.metric',`<select id="${id}-metric">${METRICS.map(k=>opt(k,t('metric.'+k),a.metric)).join('')}</select>`)}
      ${field(id+'-measure','relations.measure',`<select id="${id}-measure">${['value','rank'].map(v=>opt(v,t('condition.'+v),a.measure)).join('')}</select>`)}</div><div class="settings-row">
      ${D.field(id+'-from',t('rank.range_from'),a.from,I)}${D.field(id+'-to',t('rank.range_to'),a.to,I)}
      <div class="field window-length${moving(a.metric)?' is-active':' is-inactive'}"><label for="${id}-n">${tx('n.label')}</label><input id="${id}-n" type="number" min="1" max="365" step="1" value="${a.n}"${moving(a.metric)?'':' disabled'}></div>
      ${field(id+'-rating','rating.label',`<select id="${id}-rating"${a.metric==='adultShare'?' disabled':''}>${['all','safe','adult'].map(v=>opt(v,t('rating.'+v),a.metric==='adultShare'?'all':a.rating)).join('')}</select>`)}</div>
      <p class="small relation-definition">${tx('metric.'+a.metric+'.definition')}</p></fieldset>`;}
    function draw(){
      resizer?.dispose();viewport?.dispose();viewport=null;content.innerHTML=`<div class="panel-heading"><h1>${tx('nav.relations')}</h1><p class="panel-description">${tx('relations.description')}</p></div>
      <div class="relation-axes">${axisFields('x')}${axisFields('y')}</div>
      <fieldset class="context settings-card"><legend>${tx('relations.display')}</legend><div class="settings-row">
      <label class="settings-choice"><input id="relation-npc" type="checkbox"${state.npc?' checked':''}>${tx('npc.include')}</label>
      <label class="settings-choice"><input id="relation-forms" type="checkbox"${state.forms?' checked':''}>${tx('rank.comparisons')}</label>
      <label class="settings-choice"><input id="relation-regression" type="checkbox"${state.regression?' checked':''}>${tx('relations.regression')}</label>
      ${field('relation-fit','relations.fit',`<select id="relation-fit"${state.regression?'':' disabled'}>${['all','separate'].map(v=>opt(v,t('relations.fit.'+v),state.fit)).join('')}</select>`)}
      ${field('relation-point-action','relations.point_action',`<select id="relation-point-action">${['portrait','exclude'].map(v=>opt(v,t('relations.point_action.'+v),state.pointAction)).join('')}</select>`)}
      <button id="relation-reset">${UI.action('actions.reset',tx('actions.reset'))}</button></div></fieldset>
      <section class="relation-results"><div class="section-heading"><h2>${tx('relations.chart')}</h2><div class="action-group"><button id="relation-range">${UI.action('chart.reset_range',tx('chart.reset_range'))}</button><button id="relation-size">${UI.action('chart.reset_size',tx('chart.reset_size'))}</button>${globalThis.CharacterUI.zoomLockButton('relation-zoom-lock',I,'relation-chart')}<button id="relation-csv" disabled>${UI.action('actions.csv',tx('actions.csv'))}</button><button id="relation-png" disabled>${UI.action('actions.png',tx('actions.png'))}</button></div></div>
      <p class="small">${tx('relations.rank_basis')}</p><div id="relation-count" class="ui-scope" role="status"></div>
      <div id="relation-frame" class="timeline-frame relation-frame"><div id="relation-chart" class="relation-chart"></div>${root.CharacterTimeline.grip(I)}<div id="relation-tooltip" class="relation-tooltip" role="tooltip" hidden></div></div>
      <div id="relation-legend" class="relation-legend"></div><p class="small">${tx('relations.portrait_hint')}</p><div id="relation-fits" class="relation-fits"></div></section>
      <section class="relation-manual-exclusions"><div class="section-heading"><h2>${tx('relations.manual_excluded')}</h2><button id="relation-restore-all"${state.excluded.length?'':' disabled'}>${UI.action('relations.restore_all',tx('relations.restore_all'))}</button></div><div id="relation-manual-list"></div></section>
      <section class="relation-exclusions"><div class="section-heading"><h2>${tx('relations.excluded')}</h2><span id="relation-excluded-count" class="small"></span></div><div id="relation-excluded"></div></section>`;
      for(const key of ['x','y']){const a=state[key],prefix='relation-'+key;
        for(const prop of ['metric','measure','rating'])$(prefix+'-'+prop).onchange=event=>{a[prop]=event.target.value;if(prop==='metric'){cancelPNG();draw();}schedule();};
        $(prefix+'-n').onchange=event=>{a.n=UI.normalizeWindowDays(event.target.value);event.target.value=a.n;schedule();};
        for(const prop of ['from','to'])D.bind(content,prefix+'-'+prop,{getValue:()=>a[prop],bounds:()=>({min:prop==='to'?a.from:catalog.scope.start,max:prop==='from'?a.to:catalog.scope.end}),onChange:value=>{a[prop]=value;schedule();},onCalendar:()=>D.open({value:a[prop],min:prop==='to'?a.from:catalog.scope.start,max:prop==='from'?a.to:catalog.scope.end,presets:D.statisticsPresets(catalog,I,prop==='to'),I,onSelect:value=>{a[prop]=value;$(prefix+'-'+prop).value=D.format(value);schedule();}})});
      }
      for(const prop of ['npc','forms'])$('relation-'+prop).onchange=event=>{state[prop]=event.target.checked;schedule();};
      $('relation-regression').onchange=event=>{state.regression=event.target.checked;$('relation-fit').disabled=!state.regression;cancelPNG();persist();renderPlot();};
      $('relation-fit').onchange=event=>{state.fit=event.target.value;cancelPNG();persist();renderPlot();};
      $('relation-point-action').onchange=event=>{state.pointAction=event.target.value;persist();};
      $('relation-restore-all').onclick=()=>restore();
      $('relation-reset').onclick=()=>{cancelPNG();clearTimeout(timer);timer=null;state=fresh();result=null;draw();calculate();};
      $('relation-size').onclick=()=>resizer?.resetSize();$('relation-csv').onclick=saveCSV;$('relation-png').onclick=savePNG;
      $('relation-range').onclick=()=>{viewport?.dispose();viewport=null;state.viewport=V.reset();persist();renderPlot();bindViewport();};
      zoomLock=UI.bindZoomLock($('relation-zoom-lock'),{I,container:$('relation-chart')});resizer=root.CharacterTimeline.create({zoomLock,frame:$('relation-frame'),container:$('relation-chart'),resizeOnly:true,onResize:renderPlot});
      if(result)renderResults();
    }
    function bindViewport(){if(viewport||disposed)return;viewport=V.create({zoomLock,container:$('relation-chart'),getView:()=>state.viewport,onChange:value=>{cancelPNG();state.viewport=value;renderPlot();},onEnd:()=>persist()});}
    function cancelPNG(){if(png){png.abort();const button=$('relation-png');if(button)button.disabled=!visible().length;}png=null;exporting=false;}
    function schedule(){cancelPNG();viewport?.dispose();viewport=null;state.viewport=V.reset();result=null;++version;persist();clearTimeout(timer);$('relation-csv').disabled=$('relation-png').disabled=true;$('relation-count').textContent=t('loading.label');$('relation-fits').style.visibility='hidden';UI.busy($('relation-chart'),{message:t('loading.label'),minHeight:420});timer=setTimeout(calculate,100);}
    function context(axis){return {from:stamp(axis.from),to:stamp(axis.to)+DAY,nDays:axis.n,rating:axis.metric==='adultShare'?'all':axis.rating};}
    async function calculate(){
      const token=++version;result=null;$('relation-csv').disabled=$('relation-png').disabled=true;persist();UI.busy($('relation-chart'),{message:t('loading.label'),minHeight:420});
      try{const batches=await task('relationMetrics',{requests:['x','y'].map(key=>({key,metric:state[key].metric,context:context(state[key])})),includeNPC:state.npc});
        if(disposed||token!==version)return;result=join(catalog,batches,state);UI.ready($('relation-chart'));renderResults();
      }catch(error){if(!disposed&&token===version&&error.name!=='AbortError'){result=null;$('relation-csv').disabled=$('relation-png').disabled=true;$('relation-fits').style.visibility='hidden';UI.failure($('relation-chart'),{I,error,retry:calculate,id:'relation-retry'});}}
    }
    function reason(point,key){const value=point[key+'Reason'];return value?t(I.strings.has('rank.reason.'+value)?'rank.reason.'+value:'rank.reason.unavailable'):'';}
    function compactReason(point,key){const value=point[key+'Reason'],aliases={insufficient_mean_age:'young',insufficient_uniformity_age:'young',not_yet_observed:'not_started'},id='relations.reason.'+(aliases[value]||value);return I.strings.has(id)?t(id):reason(point,key);}
    function renderResults(){
      if(!result)return;const excluded=automaticExcluded();$('relation-count').textContent=t('relations.count',{count:visible().length,excluded:excluded.length,manual:state.excluded.length});$('relation-excluded-count').textContent=t('groups.member_count',{count:excluded.length});
      $('relation-excluded').innerHTML=excluded.length?exclusionGroups(excluded,compactReason).map(group=>`<section class="relation-excluded-axis" data-excluded-axis="${group.axis}"><h3>${tx('relations.axis.'+group.axis)}</h3>${group.reasons.map(({reason,points})=>`<div class="relation-excluded-reason"><p class="small">${esc(reason)} · ${tx('groups.member_count',{count:points.length})}</p><div class="relation-excluded-grid">${points.map(point=>`<div class="relation-excluded-item" data-excluded-point="${esc(point.id)}"><img src="${esc(portrait(point.id))}" width="72" height="58" loading="lazy" alt=""><strong>${esc(label(point.id))}</strong></div>`).join('')}</div></div>`).join('')}</section>`).join(''):`<p class="small">${tx('relations.no_exclusions')}</p>`;
      $('relation-manual-list').innerHTML=state.excluded.length?`<div class="relation-manual-grid">${state.excluded.map(id=>`<div class="relation-excluded-item relation-manual-item"><img src="${esc(portrait(id))}" width="42" height="34" loading="lazy" alt=""><strong>${esc(label(id))}</strong><button type="button" data-restore="${esc(id)}">${UI.action('relations.restore',tx('relations.restore'))}</button></div>`).join('')}</div>`:`<p class="small">${tx('relations.no_manual')}</p>`;
      for(const button of content.querySelectorAll('[data-restore]'))button.onclick=()=>restore(button.dataset.restore);$('relation-restore-all').disabled=!state.excluded.length;
      $('relation-csv').disabled=false;$('relation-png').disabled=!visible().length;renderPlot();bindViewport();
    }
    const kindName=kind=>t(kind==='all'?'relations.fit.all':'relations.kind.'+kind);
    function axisLabel(key){const a=state[key];return t('metric.'+a.metric)+(moving(a.metric)?' ('+t('units.days',{value:a.n})+')':'')+' · '+t('condition.'+a.measure);}
    function fits(points=visible()){return state.regression?M.regressions(points,state.fit):[];}
    function fitText(fit){if(fit.slope==null)return kindName(fit.kind)+' · '+t('relations.no_fit');const coeff=value=>I.number(Math.abs(value)<.00000001?0:value,2,2);return kindName(fit.kind)+' · n='+fit.n+' · y = '+coeff(fit.slope)+'x '+(fit.intercept<0?'−':'+')+' '+coeff(Math.abs(fit.intercept))+' · R² = '+(fit.r2==null?'—':I.number(fit.r2,3,3));}
    function tickValues(range,count,integer){let values=Array.from({length:count},(_,i)=>range[0]+(range[1]-range[0])*i/(count-1));if(integer){const start=Math.ceil(range[0]),end=Math.floor(range[1]);values=start<=end?Array.from({length:count},(_,i)=>Math.round(start+(end-start)*i/(count-1))):[];}return [...new Set(values)];}
    function integerAxis(key){return state[key].measure==='rank'||['total','peak','first'].includes(state[key].metric);}
    function tick(value,key){if(state[key].metric==='leaderTime'&&state[key].measure==='value')return UI.duration(value,I);return I.number(value,integerAxis(key)?0:state[key].metric==='uniformity'?2:1);}
    function portrait(id){const e=entities.get(id),c=characters.get(e.characterId||e.id),path=c.costumes?.find(form=>form.id===id)?.portrait||c.portrait||'';return path===c.portrait?path.replace('/portrait/','/portrait_small/'):path;}
    function svg(width,height,points=visible(),pins=new Set(state.pins)){
      const left=state.y.metric==='leaderTime'&&state.y.measure==='value'?110:width<500?66:84,right=24,top=66,bottom=height-(width<500?86:64),xe=M.extent(points.map(p=>p.x)),ye=M.extent(points.map(p=>p.y)),ranges=V.ranges(xe,ye,state.viewport),xr=ranges.x,yr=ranges.y,x=v=>left+(v-xr[0])/(xr[1]-xr[0])*(width-left-right),y=v=>bottom-(v-yr[0])/(yr[1]-yr[0])*(bottom-top),series=fits(points),plotId='relation-plot-clip';
      const bound=(v,min,max)=>Math.max(min,Math.min(max,v)),inside={left:bound(x(xe[0]),left,width-right),right:bound(x(xe[1]),left,width-right),top:bound(y(ye[1]),top,bottom),bottom:bound(y(ye[0]),top,bottom)};
      const shading=`<path class="relation-outside" d="M${left} ${top}H${width-right}V${bottom}H${left}Z M${inside.left} ${inside.top}H${inside.right}V${inside.bottom}H${inside.left}Z" fill="#dce2eb" fill-rule="evenodd"/>`;
      let lines='',ticks='';
      for(const v of tickValues(xr,width<500?3:6,integerAxis('x'))){const px=x(v);lines+=`<line x1="${px}" x2="${px}" y1="${top}" y2="${bottom}" stroke="#e7edf4"/>`;if(validTick(v,state.x,xe))ticks+=`<line x1="${px}" x2="${px}" y1="${bottom}" y2="${bottom+4}" stroke="#9aa7b4"/><text data-tick-axis="x" data-tick-value="${v}" x="${px}" y="${bottom+22}" text-anchor="middle" font-size="12">${esc(tick(v,'x'))}</text>`;}
      for(const v of tickValues(yr,5,integerAxis('y'))){const py=y(v);lines+=`<line x1="${left}" x2="${width-right}" y1="${py}" y2="${py}" stroke="#e7edf4"/>`;if(validTick(v,state.y,ye))ticks+=`<line x1="${left-4}" x2="${left}" y1="${py}" y2="${py}" stroke="#9aa7b4"/><text data-tick-axis="y" data-tick-value="${v}" x="${left-9}" y="${py+4}" text-anchor="end" font-size="12">${esc(tick(v,'y'))}</text>`;}
      lines=shading+lines;
      const regressions=series.filter(f=>f.slope!=null).map((f,i)=>{const own=points.filter(p=>f.kind==='all'||p.kind===f.kind),lo=Math.min(...own.map(p=>p.x)),hi=Math.max(...own.map(p=>p.x));return `<line class="relation-regression" x1="${x(lo)}" x2="${x(hi)}" y1="${y(f.slope*lo+f.intercept)}" y2="${y(f.slope*hi+f.intercept)}" stroke="${RED}" stroke-width="2"${state.fit==='separate'?` stroke-dasharray="${['','7 3','2 3'][i]}"`:''}/>`;}).join('');
      const marks=points.map((p,i)=>{const px=x(p.x),py=y(p.y),color=COLORS[p.kind],r=pins.has(p.id)?15:5,shape=marker(p.kind,px,py);
        return `<g class="relation-point" data-point="${esc(p.id)}" data-px="${px}" data-py="${py}" role="button" tabindex="0" aria-label="${esc(label(p.id))}" aria-pressed="${pins.has(p.id)}"><circle cx="${px}" cy="${py}" r="${r+4}" fill="transparent"/>${pins.has(p.id)?`<clipPath id="relation-face-${i}"><circle cx="${px}" cy="${py}" r="15"/></clipPath><circle cx="${px}" cy="${py}" r="16" fill="white"/><image href="${esc(portrait(p.id))}" x="${px-15}" y="${py-15}" width="30" height="30" preserveAspectRatio="xMidYMid slice" clip-path="url(#relation-face-${i})"/><circle cx="${px}" cy="${py}" r="15.5" fill="none" stroke="${color}" stroke-width="2"/>`:shape}</g>`;}).join('');
      const textLines=(text,max)=>{const lines=[];let rest=text;while(rest.length>max){let cut=rest.lastIndexOf(' ',max);if(cut<max/2)cut=max;lines.push(rest.slice(0,cut));rest=rest.slice(cut).trim();}lines.push(rest);return lines;};
      const yl=textLines('Y · '+axisLabel('y'),Math.max(20,Math.floor((width-left-right)/11))),xl=textLines('X · '+axisLabel('x'),Math.max(20,Math.floor((width-left-right)/11)));
      return `<svg id="relation-svg" data-timeline-plot="relation" data-scatter-plot="true" data-plot-left="${left}" data-plot-right="${width-right}" data-plot-top="${top}" data-plot-bottom="${bottom}" data-x-min="${xr[0]}" data-x-max="${xr[1]}" data-y-min="${yr[0]}" data-y-max="${yr[1]}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${tx('relations.chart')}"><rect width="${width}" height="${height}" fill="white"/><defs><clipPath id="${plotId}"><rect x="${left}" y="${top}" width="${width-left-right}" height="${bottom-top}"/></clipPath></defs><g fill="#253242" stroke-width="1" font-family="Arial,Noto Sans KR,Meiryo,sans-serif">${lines}<path d="M${left},${top}V${bottom}H${width-right}" fill="none" stroke="#9aa7b4"/>${ticks}<text x="${left}" y="20" font-size="13" font-weight="700">${yl.map((s,i)=>`<tspan x="${left}" dy="${i?17:0}">${esc(s)}</tspan>`).join('')}</text><text x="${left+(width-left-right)/2}" y="${bottom+47}" text-anchor="middle" font-size="13" font-weight="700">${xl.map((s,i)=>`<tspan x="${left+(width-left-right)/2}" dy="${i?17:0}">${esc(s)}</tspan>`).join('')}</text><g clip-path="url(#${plotId})">${regressions}${marks}</g></g></svg>`;
    }
    function renderPlot(){
      const host=$('relation-chart');if(disposed||!host||!result||host.getAttribute('aria-busy')==='true')return;
      $('relation-fits').style.visibility='';
      $('relation-tooltip').hidden=true;
      host.innerHTML=visible().length?svg(Math.max(240,Math.round(host.getBoundingClientRect().width)),resizer?.height(innerWidth<620?390:450)||450):UI.state({kind:'empty',message:t(state.excluded.length?'relations.empty_manual':'relations.empty')});
      $('relation-legend').innerHTML=KINDS.filter(kind=>visible().some(p=>p.kind===kind)).map(kind=>`<span><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${marker(kind,9,9)}</svg>${esc(kindName(kind))}</span>`).join('');
      $('relation-fits').innerHTML=fits().map((fit,i)=>`<p><svg width="28" height="12" aria-hidden="true"><line x1="0" x2="26" y1="6" y2="6" stroke="${RED}" stroke-width="2" stroke-dasharray="${state.fit==='separate'?['','7 3','2 3'][i]:''}"/></svg><span>${esc(fitText(fit))}</span></p>`).join('');
      for(const node of host.querySelectorAll('[data-point]')){node.onpointerenter=()=>showName(node);node.onpointerleave=()=>{$('relation-tooltip').hidden=true;};node.onfocus=()=>showName(node);node.onblur=()=>{$('relation-tooltip').hidden=true;};node.onclick=()=>togglePoint(node.dataset.point);node.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();togglePoint(node.dataset.point);}};}
    }
    function showName(node){const tooltip=$('relation-tooltip'),frame=$('relation-frame'),rect=frame.getBoundingClientRect(),svgRect=$('relation-svg').getBoundingClientRect(),box=$('relation-svg').viewBox.baseVal;tooltip.textContent=label(node.dataset.point);tooltip.hidden=false;tooltip.style.left=Math.max(0,Math.min(rect.width-tooltip.offsetWidth,Number(node.dataset.px)*svgRect.width/box.width+10))+'px';tooltip.style.top=Math.max(0,Number(node.dataset.py)*svgRect.height/box.height-tooltip.offsetHeight-8)+'px';}
    function togglePoint(id){if($('relation-chart').hasAttribute('aria-busy'))return;cancelPNG();if(state.pointAction==='exclude'){if(!state.excluded.includes(id))state.excluded.push(id);persist();renderResults();}else{state.pins=state.pins.includes(id)?state.pins.filter(p=>p!==id):[...state.pins,id];persist();renderPlot();}}
    function restore(id){cancelPNG();state.excluded=id?state.excluded.filter(value=>value!==id):[];persist();renderResults();}
    function axisContext(key){const a=state[key];return t('relations.axis.'+key)+': '+axisLabel(key)+' · '+a.from+' — '+a.to+' · '+t('rating.'+(a.metric==='adultShare'?'all':a.rating));}
    function filename(ext){return E.filename('pixiv-relations',...['x','y'].flatMap(key=>{const a=state[key];return [key,a.metric,a.measure,a.from,a.to,moving(a.metric)?a.n+'d':'',a.metric==='adultShare'?'all':a.rating];}),state.npc?'npc':'playable',state.forms?'forms':'base',state.regression?state.fit:'no-fit')+'.'+ext;}
    function saveCSV(){
      if(!result)return;const rows=[['entity_id','name','kind','included','x','y','x_value','x_rank','y_value','y_rank','x_exclusion','y_exclusion','manual_exclusion','x_settings','y_settings','include_npc','include_forms','viewport','snapshot','x_unit','y_unit']];
      const axisSettings=key=>JSON.stringify({...state[key],rating:state[key].metric==='adultShare'?'all':state[key].rating});
      for(const p of [...result.points,...result.excluded])rows.push([p.id,label(p.id),p.kind,Number.isFinite(p.x)&&Number.isFinite(p.y)&&!state.excluded.includes(p.id),p.x,p.y,p.xRaw,p.xRank,p.yRaw,p.yRank,reason(p,'x'),reason(p,'y'),state.excluded.includes(p.id),axisSettings('x'),axisSettings('y'),state.npc,state.forms,JSON.stringify(state.viewport),snapshotId,state.x.measure==='value'&&state.x.metric==='leaderTime'?'second':'',state.y.measure==='value'&&state.y.metric==='leaderTime'?'second':'']);
      if(state.regression){rows.push([],['regression','n','slope','intercept','r_squared','reason']);for(const fit of fits())rows.push([fit.kind,fit.n,fit.slope,fit.intercept,fit.r2,fit.reason||'']);}E.csv(rows,filename('csv'));
    }
    async function embedPortraits(source,signal){
      const paths=[...new Set([...source.matchAll(/<image href="([^"]+)"/g)].map(m=>m[1]))];let index=0;const replacements=new Map();
      await Promise.all(Array.from({length:Math.min(4,paths.length)},async()=>{while(index<paths.length){const path=paths[index++],response=await fetch(path,{signal});if(!response.ok)throw Error('Image unavailable');const blob=await response.blob(),data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Image unavailable'));reader.readAsDataURL(blob);});if(signal.aborted)throw Object.assign(Error('Export cancelled'),{name:'AbortError'});replacements.set(path,data);}}));
      for(const [path,data] of replacements)source=source.replaceAll('href="'+path+'"','href="'+data+'"');return source;
    }
    async function savePNG(){
      if(!visible().length||exporting)return;cancelPNG();const controller=new AbortController();png=controller;exporting=true;const button=$('relation-png');button.disabled=true;
      const excluded=automaticExcluded(),options={mode:'charts',title:t('nav.relations'),subtitle:[axisContext('x'),axisContext('y'),t('relations.count',{count:visible().length,excluded:excluded.length,manual:state.excluded.length})+' · '+t(state.npc?'npc.include':'section.playable')+' · '+t(state.forms?'rank.comparisons':'relations.base_only')].join('\n'),charts:[{svg:svg(1232,650)}],notes:[...fits().map(fitText),state.excluded.length?t('relations.manual_excluded')+': '+state.excluded.map(label).join(', '):'',excluded.length?t('relations.excluded')+': '+excluded.map(p=>label(p.id)).join(', '):''],legend:KINDS.filter(kind=>visible().some(p=>p.kind===kind)).map(kind=>({label:kindName(kind),color:COLORS[kind],stroke:STROKES[kind],marker:kind,square:true})),legendColumns:3,filename:filename('png')};
      try{options.charts[0].svg=await embedPortraits(options.charts[0].svg,controller.signal);await root.CharacterImageExport.exportPNG({...options,signal:controller.signal});}
      catch(error){if(error.name!=='AbortError'&&!disposed&&png===controller){$('relation-fits').textContent=t('condition.export_failed');}}
      finally{if(png===controller){png=null;exporting=false;if(button.isConnected)button.disabled=!visible().length;}}
    }
    return {async open(params){disposed=false;read(params);draw();await calculate();},dispose(){disposed=true;++version;clearTimeout(timer);resizer?.dispose();resizer=null;viewport?.dispose();viewport=null;cancelPNG();result=null;},getState(){return JSON.parse(JSON.stringify(state));},getRows(){return result;}};
  }
  return {METRICS,moving,join,visiblePoints,validTick,exclusionGroups,create};
});
