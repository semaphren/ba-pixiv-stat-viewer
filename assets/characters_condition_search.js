/* Condition search owns its editor/state; shared filter keys and predicates stay external. */
(function(root){'use strict';root.CharacterConditionSearch={create};
  function create({content,catalog,data,metadata,I18n:I,task,name,entityName,groupName,searchIndex,fmt,esc,snapshotId}){
    metadata={...metadata,traits:data.traits};
    const Q=root.CharacterConditionQuery,UI=root.CharacterUI,D=root.CharacterDates,F=root.CharacterFilters,R=root.CharacterRankings;
    const t=(k,p)=>I.t(k,p),tx=(k,p)=>esc(t(k,p)),clone=Q.copy;
    const characters=new Map(catalog.characters.map(c=>[c.id,c])),entities=new Map(catalog.entities.map(e=>[e.id,e]));
    const filters=F.create({catalog,data,I,groupName,searchIndex,esc});
    let state,result=null,preview=null,disposed=false,previewToken=0,runToken=0,timer=null,png=null,busy=false,sequence=0;
    const $=id=>content.querySelector('#'+id),field=(label,html)=>`<div class="field"><label for="${html.match(/\bid="([^"]+)"/)?.[1]||''}">${esc(label)}</label>${html}</div>`;
    const options=(rows,value)=>rows.map(([id,label])=>`<option value="${esc(id)}"${id===value?' selected':''}>${esc(label)}</option>`).join('');
    const select=(id,rows,value,attrs='')=>`<select id="${id}" ${attrs}>${options(rows,value)}</select>`;
    const label=id=>entities.get(id)?.costumeId?entityName(id):characters.has(id)?name(characters.get(id)):id;
    const character=id=>characters.get(entities.get(id)?.characterId||id);
    const image=id=>character(id)?.costumes?.find(c=>c.id===id)?.portrait||character(id)?.portrait||'';
    const href=id=>'#/character/'+encodeURIComponent(character(id).id)+(entities.get(id)?.costumeId?'?variant='+encodeURIComponent(id):'');
    function fallbackPortrait(event){const img=event.target;if(img?.tagName==='IMG'&&img.hasAttribute('srcset')){img.removeAttribute('srcset');img.removeAttribute('sizes');img.src=img.getAttribute('src');}}
    const allRules=()=>state.draft.groups.flatMap(g=>g.rules),byId=id=>allRules().find(r=>r.id===id);
    const metricOptions=()=>Q.METRICS.map(key=>[key,t('metric.'+key)]);
    function fresh(){return {version:1,draft:{...Q.defaults(catalog.scope),filters:F.defaults()},submitted:null,order:{metric:'total',desc:true,n:UI.windowDays(),override:null},view:'grid',forms:false};}
    function persist(){if(disposed)return;const serialized=JSON.stringify(state);UI.replaceState(history.state,'','#/search?'+new URLSearchParams({s:serialized}));try{sessionStorage.setItem('characters.conditionSearch',serialized);}catch(_){} }
    function read(params){
      state=fresh();const raw=params.get('s');
      if(raw){if(raw.length>80000)throw Error('Invalid search state');const value=JSON.parse(raw);if(value.version!==1||Q.validate(value.draft,catalog.scope).some(e=>['schema','context','limit'].includes(e.code))||value.submitted&&Q.validate(value.submitted,catalog.scope).length)throw Error('Invalid search state');state={...state,...value};}
      if(!['grid','list'].includes(state.view)||!Q.METRICS.includes(state.order?.metric))throw Error('Invalid search state');
      for(const query of [state.draft,state.submitted].filter(Boolean)){
        F.read(query.filters,query.filters);query.filters.q='';
        for(const r of query.groups.flatMap(g=>g.rules))r.n=UI.normalizeWindowDays(r.n??r.override?.n??query.common.n);
      }
      state.order.n=UI.windowDays(raw?(state.order.n??state.order.override?.n??state.draft.common.n):UI.windowDays());
      sequence=Math.max(0,...allRules().map(r=>Number(r.id.replace(/^r/,''))||0));
    }
    function bindDate(id,getValue,onChange,{from=catalog.scope.start,to=catalog.scope.end,end=false}={}){
      D.bind(content,id,{getValue,bounds:()=>({min:typeof from==='function'?from():from,max:typeof to==='function'?to():to}),onChange,onCalendar:()=>D.open({value:getValue(),min:typeof from==='function'?from():from,max:typeof to==='function'?to():to,presets:D.statisticsPresets(catalog,I,end),I,onSelect:onChange})});
    }
    function mark(){persist();$('condition-dirty').hidden=!state.submitted||JSON.stringify(state.draft)===JSON.stringify(state.submitted);const needed=Q.moving(state.order.metric),input=$('condition-order-days'),host=input.closest('.field');input.disabled=!needed;host.classList.toggle('is-inactive',!needed);host.classList.toggle('is-active',needed);schedulePreview();}
    function chips(){
      const host=$('condition-chips');host.innerHTML=filters.chips({...state.draft.filters,npc:state.draft.common.npc}).map(([key,text])=>`<button class="filter-chip" data-clear="${key}" aria-label="${tx('filter.remove',{filter:text})}">${esc(text)} <span aria-hidden="true">×</span></button>`).join('');
      for(const button of host.querySelectorAll('[data-clear]'))button.onclick=()=>{state.draft.filters[button.dataset.clear]='';if(button.dataset.clear==='school')state.draft.filters.club='';drawFilters();mark();};
    }
    function drawFilters(){
      const host=$('condition-common-filters'),local={...state.draft.filters,npc:state.draft.common.npc};
      host.innerHTML=filters.controls('condition-filter-',local);
      host.querySelector('.filter-q').hidden=true;host.querySelector('input[type=search]').disabled=true;
      filters.bind(host,'condition-filter-',local,()=>{for(const key of F.keys)state.draft.filters[key]=local[key];chips();mark();});chips();
    }
    function draw(){
      disposed=false;content.innerHTML=`<div class="panel-heading"><h1>${tx('nav.condition_search')}</h1><p class="panel-description">${tx('condition.description')}</p></div>
      <div class="condition-layout"><section class="condition-editor" aria-label="${tx('condition.editor')}">
      <fieldset class="context settings-card"><legend>${tx('condition.common')}</legend><div class="settings-row">
      ${D.field('condition-from',t('rank.range_from'),state.draft.common.from,I)}${D.field('condition-to',t('rank.range_to'),state.draft.common.to,I)}
      ${field(t('rating.label'),select('condition-rating',['all','safe','adult'].map(v=>[v,t('rating.'+v)]),state.draft.common.rating))}
      <label class="settings-choice"><input id="condition-npc" type="checkbox"${state.draft.common.npc?' checked':''}>${tx('npc.include')}</label></div></fieldset>
      <fieldset class="context settings-card"><legend>${tx('condition.filters')}</legend><div id="condition-common-filters" class="filter-toolbar"></div><div id="condition-chips" class="filter-chips"></div></fieldset>
      <section class="condition-rules-section"><div class="section-heading"><h2>${tx('condition.rules')}</h2><span class="small">${tx('condition.and')}</span></div><p class="small">${tx('condition.help')}</p><div id="condition-groups"></div>
      <button id="condition-add" type="button">${globalThis.CharacterUI.action('condition.add',tx('condition.add'))}</button><p class="small">${tx('condition.limit',{count:Q.MAX_RULES})}</p></section>
      <div id="condition-errors" role="status"></div><div class="condition-submit"><button id="condition-submit" type="button">${globalThis.CharacterUI.action('condition.search',tx('condition.search'))}</button><button id="condition-all" type="button">${globalThis.CharacterUI.action('condition.all',tx('condition.all'))}</button><button id="condition-reset" type="button">${globalThis.CharacterUI.action('actions.reset',tx('actions.reset'))}</button></div>
      </section><section class="condition-results" aria-labelledby="condition-result-title"><div class="section-heading"><h2 id="condition-result-title">${tx('condition.results')}</h2></div>
      <p id="condition-dirty" class="notice" hidden>${tx('condition.dirty')}</p><div id="condition-submitted"></div>
      <fieldset class="context settings-card condition-result-tools"><legend>${tx('condition.presentation')}</legend><div class="settings-row">
      ${field(t('condition.order'),select('condition-order',metricOptions().map(([id,text])=>['common:'+id,text]),'common:'+state.order.metric))}
      ${field(t('n.label'),'<input id="condition-order-days" type="number" min="1" max="365" value="'+state.order.n+'">').replace('class="field"','class="field window-length"')}
      <button id="condition-direction" type="button">${globalThis.CharacterUI.action(state.order.desc?'sort.desc':'sort.asc',tx(state.order.desc?'sort.desc':'sort.asc'))}</button>
      <label class="settings-choice"><input id="condition-forms" type="checkbox"${state.forms?' checked':''}>${tx('condition.forms')}</label></div>
      <div class="condition-result-actions"><div role="group" aria-label="${tx('rank.view')}">${['grid','list'].map(view=>`<button data-condition-view="${view}" aria-pressed="${view===state.view}">${globalThis.CharacterUI.action('rank.view.'+view,tx('rank.view.'+view))}</button>`).join('')}</div><div class="toolbar"><button id="condition-csv" disabled>${globalThis.CharacterUI.action('actions.csv',tx('actions.csv'))}</button><button id="condition-png" disabled>${globalThis.CharacterUI.action('actions.png',tx('actions.png'))}</button><button id="condition-link">${globalThis.CharacterUI.action('actions.share',tx('actions.share'))}</button></div></div></fieldset>
      <p class="small">${tx('condition.rank_basis')}</p><p id="condition-forms-note" class="small" hidden>${tx('condition.forms_note')}</p><p id="condition-order-context" class="small"></p><p id="condition-count" role="status"></p><div id="condition-results-body" class="condition-results-body">${UI.state({kind:'empty',message:t('condition.initial'),detail:t('condition.initial_help')})}</div></section></div>`;
      drawFilters();drawRules();
      bindDate('condition-from',()=>state.draft.common.from,v=>{state.draft.common.from=v;mark();},{to:()=>state.draft.common.to});
      bindDate('condition-to',()=>state.draft.common.to,v=>{state.draft.common.to=v;mark();},{from:()=>state.draft.common.from,end:true});
      $('condition-order-days').onchange=e=>{state.order.n=UI.windowDays(e.target.value);e.target.value=state.order.n;mark();if(state.submitted)run(clone(state.submitted));};
      $('condition-rating').onchange=e=>{state.draft.common.rating=e.target.value;mark();};
      $('condition-npc').onchange=e=>{state.draft.common.npc=e.target.checked;drawFilters();drawRules();mark();};
      $('condition-add').onclick=()=>{state.draft.groups.push({rules:[Q.rule('r'+ ++sequence)]});drawRules();mark();};
      $('condition-submit').onclick=()=>submit(false);$('condition-all').onclick=()=>submit(true);
      $('condition-reset').onclick=()=>{previewToken++;runToken++;clearTimeout(timer);state=fresh();result=preview=null;busy=false;draw();persist();};
      $('condition-order').onchange=e=>{const id=e.target.value,query=state.submitted||state.draft,r=query.groups.flatMap(g=>g.rules).find(r=>'rule:'+r.id===id);state.order={...state.order,metric:r?r.metric:id.slice(7),n:UI.windowDays(),override:r?.override||null,ruleId:r?.id};mark();if(state.submitted)run(clone(state.submitted));};
      $('condition-direction').onclick=()=>{state.order.desc=!state.order.desc;$('condition-direction').innerHTML=globalThis.CharacterUI.action(state.order.desc?'sort.desc':'sort.asc',tx(state.order.desc?'sort.desc':'sort.asc'));if(result){result.order.desc=state.order.desc;result.rows.sort((a,b)=>a.value==null?b.value==null?label(a.id).localeCompare(label(b.id)):1:b.value==null?-1:(state.order.desc?-1:1)*(a.value-b.value)||label(a.id).localeCompare(label(b.id)));renderResults();}persist();};
      $('condition-forms').onchange=e=>{state.forms=e.target.checked;persist();renderResults();};
      for(const button of content.querySelectorAll('[data-condition-view]'))button.onclick=()=>{state.view=button.dataset.conditionView;persist();renderResults();};
      $('condition-csv').onclick=exportCSV;$('condition-png').onclick=exportPNG;
      $('condition-link').onclick=async()=>{persist();try{await navigator.clipboard.writeText(location.href);}catch(_){$('condition-count').textContent=t('condition.copy_hint');}};
      mark();return state.submitted?run(clone(state.submitted)):Promise.resolve();
    }
    function operatorRows(r){return (['story','attribute'].includes(r.kind)?['eq','ne']:Q.OPS).map(op=>[op,t('condition.op.'+op)]);}
    function numberText(value,r,standardDeviation=false){
      if(value==null)return '—';if(['firstDate','releaseDate'].includes(r.kind))return standardDeviation?t('units.days',{value:fmt(value/Q.DAY,1)}):Q.date(value);
      return fmt(value,standardDeviation?1:r.measure==='rank'||['costumes','releaseDays','pixivDays'].includes(r.kind)||r.kind==='metric'&&['total','peak','first'].includes(r.metric)?0:r.metric==='uniformity'?2:1);
    }
    function operand(r,key){
      const v=r[key],prefix='condition-'+r.id+'-'+key,refs=catalog.entities.filter(e=>{const c=character(e.id);return c?.enabled!==false&&(state.draft.common.npc||c.playable);}).sort((a,b)=>label(a.id).localeCompare(label(b.id)));
      return `<div class="condition-operand">${field(t('condition.bound.'+key),select(prefix+'-type',[['number',t('condition.literal')],['student',t('condition.student')]],v.type))}${v.type==='student'?`<div class="condition-reference"><img src="${esc(image(v.id)||'')}" alt=""${v.id?'':' hidden'}>${field(t('condition.reference'),select(prefix+'-student',[['',t('condition.choose_student')],...refs.map(e=>[e.id,label(e.id)])],v.id||''))}</div>`:['releaseDate','firstDate'].includes(r.kind)?D.field(prefix,t('condition.date'),v.value,I):field(t('condition.number'),`<input id="${prefix}" inputmode="decimal" type="number" step="any" value="${esc(v.value)}">`)}<span class="small" id="${prefix}-resolved"></span></div>`;
    }
    function ruleHTML(r,index){
      const fixed=r.kind==='metric'&&r.metric==='first',invariant=['story','attribute'].includes(r.kind),ctx={...state.draft.common,...(r.override||{}),n:r.n};
      return `<div class="condition-rule" data-rule="${r.id}"><div class="condition-rule-top"><strong>${tx('condition.rule',{number:index+1})}</strong><button type="button" data-remove="${r.id}" aria-label="${tx('condition.remove')}">${tx('condition.remove')}</button></div>
      <div class="settings-row">${field(t('condition.kind'),select('condition-'+r.id+'-kind',Q.KINDS.map(k=>[k,t('condition.kind.'+k)]),r.kind))}
      ${r.kind==='metric'?field(t('settings.metric'),select('condition-'+r.id+'-metric',metricOptions(),r.metric))+field(t('condition.measure'),select('condition-'+r.id+'-measure',[['value',t('condition.value')],['rank',t('condition.rank')]],r.measure)):''}
      ${r.kind==='metric'&&Q.moving(r.metric)?field(t('n.label'),`<input id="condition-${r.id}-n" type="number" min="1" max="365" value="${r.n}">`).replace('class="field"','class="field window-length is-active"'):''}
      ${r.kind==='costumes'?field(t('condition.count_mode'),select('condition-'+r.id+'-countMode',[['period',t('condition.count.period')],['through',t('condition.count.through')]],r.countMode)):''}
      ${r.kind==='attribute'?field(t('condition.attribute'),select('condition-'+r.id+'-attribute',Q.ATTRIBUTES.map(k=>[k,t(k==='school'||k==='club'?k+'.label':'filter.'+k)]),r.attribute)):''}
      ${field(t('condition.operator'),select('condition-'+r.id+'-op',operatorRows(r),r.op))}</div>
      ${r.kind==='story'?`<label class="field">${tx('condition.story_search')}<input id="condition-${r.id}-story-query" type="search"></label>${field(t('condition.story'),select('condition-'+r.id+'-story',[['',t('condition.choose_story')],...metadata.stories.map(s=>[s.id,(s.jp||'—')+' · '+(s.names[I.language]||s.names.ko||s.names.ja)])],r.story))}<p class="small">${tx('condition.story_note')}</p>`:r.kind==='attribute'?field(t('condition.value'),select('condition-'+r.id+'-attributeValue',[['',t('filter.any')],...filters.options(r.attribute,{...state.draft.filters,npc:state.draft.common.npc})],r.attributeValue)):['available','unavailable'].includes(r.op)?'':operand(r,'a')+(['between','outside'].includes(r.op)?operand(r,'b'):'')}
      ${invariant?'':`<details class="condition-context"${r.override?' open':''}><summary>${tx('condition.override')}</summary><label class="settings-choice"><input data-override="${r.id}" type="checkbox"${r.override?' checked':''}>${tx('condition.override_enable')}</label>${r.override?`<div class="settings-row">${fixed?'':D.field('condition-'+r.id+'-from',t('rank.range_from'),ctx.from,I)+D.field('condition-'+r.id+'-to',t('rank.range_to'),ctx.to,I)}${r.kind==='metric'&&r.metric!=='adultShare'?field(t('rating.label'),select('condition-'+r.id+'-rating',['all','safe','adult'].map(k=>[k,t('rating.'+k)]),ctx.rating)):''}</div>`:''}</details>`}
      ${r.kind==='metric'?`<p class="small condition-definition">${tx('metric.'+r.metric+'.definition')}</p>`:r.kind==='costumes'?`<p class="small">${tx('condition.costume_note')}</p>`:''}
      <p class="small condition-rule-context" id="condition-${r.id}-context"></p><div class="condition-reference-stats" id="condition-${r.id}-stats"></div><p class="condition-rule-error" id="condition-${r.id}-error" role="status"></p></div>`;
    }
    function drawRules(){
      const focused=document.activeElement?.id;
      $('condition-groups').innerHTML=state.draft.groups.map((g,i)=>`<section class="condition-group"><div class="condition-group-heading"><h3>${tx('condition.group',{number:i+1})}</h3><span>${tx('condition.or')}</span></div>${g.rules.map((r,j)=>ruleHTML(r,j)).join('')}<button type="button" data-alternative="${i}">${globalThis.CharacterUI.action('condition.alternative',tx('condition.alternative'))}</button></section>`).join('');
      $('condition-add').disabled=allRules().length>=Q.MAX_RULES;
      for(const button of content.querySelectorAll('[data-alternative]')){button.disabled=allRules().length>=Q.MAX_RULES;button.onclick=()=>{state.draft.groups[Number(button.dataset.alternative)].rules.push(Q.rule('r'+ ++sequence));drawRules();mark();};}
      for(const button of content.querySelectorAll('[data-remove]'))button.onclick=()=>{for(const g of state.draft.groups)g.rules=g.rules.filter(r=>r.id!==button.dataset.remove);state.draft.groups=state.draft.groups.filter(g=>g.rules.length);drawRules();mark();};
      for(const r of allRules()){
        const prefix='condition-'+r.id+'-';
        for(const key of ['kind','metric','measure','op','countMode','story','attribute','attributeValue']){
          const el=$(prefix+key);if(!el)continue;el.onchange=e=>{r[key]=e.target.value;if(key==='kind'){r.op=['story','attribute'].includes(r.kind)?'eq':'gte';r.a={type:'number',value:['releaseDate','firstDate'].includes(r.kind)?state.draft.common.to:'0'};r.b={type:'number',value:['releaseDate','firstDate'].includes(r.kind)?state.draft.common.to:'100'};}if(key==='attribute')r.attributeValue='';drawRules();mark();};
        }
        const storyQuery=$(prefix+'story-query');if(storyQuery)storyQuery.oninput=e=>{const value=root.CharacterSearch.normalize(e.target.value);for(const option of $(prefix+'story').options)option.hidden=!!option.value&&!root.CharacterSearch.normalize(option.textContent).includes(value);};
        for(const key of ['a','b']){
          const type=$(prefix+key+'-type');if(!type)continue;type.onchange=e=>{r[key]={type:e.target.value,value:['releaseDate','firstDate'].includes(r.kind)?state.draft.common.to:'0',id:''};drawRules();mark();};
          const student=$(prefix+key+'-student');if(student)student.onchange=e=>{r[key].id=e.target.value;drawRules();mark();};
          else if(['releaseDate','firstDate'].includes(r.kind))bindDate(prefix+key,()=>r[key].value,v=>{r[key].value=v;mark();},{from:'1900-01-01',to:'2100-12-31'});
          else $(prefix+key).oninput=e=>{r[key].value=e.target.value;mark();};
        }
        const toggle=content.querySelector('[data-override="'+r.id+'"]');if(toggle)toggle.onchange=e=>{r.override=e.target.checked?clone(state.draft.common):null;drawRules();mark();};
        if($(prefix+'n'))$(prefix+'n').onchange=e=>{r.n=UI.normalizeWindowDays(e.target.value);e.target.value=r.n;mark();};
        if(r.override){
          if($(prefix+'from'))bindDate(prefix+'from',()=>r.override.from,v=>{r.override.from=v;mark();},{to:()=>r.override.to});
          if($(prefix+'to'))bindDate(prefix+'to',()=>r.override.to,v=>{r.override.to=v;mark();},{from:()=>r.override.from,end:true});
          if($(prefix+'rating'))$(prefix+'rating').onchange=e=>{r.override.rating=e.target.value;mark();};
        }
      }
      if(focused&&$(focused))$(focused).focus({preventScroll:true});
    }
    function orderChoices(){
      const query=state.submitted||state.draft,rows=metricOptions().map(([key,text])=>['common:'+key,text+' · '+t('condition.common_short')]);
      for(const r of query.groups.flatMap(g=>g.rules).filter(r=>r.kind==='metric'))rows.push(['rule:'+r.id,t('metric.'+r.metric)+' · '+t('condition.rule_context',{id:r.id})]);
      $('condition-order').innerHTML=options(rows,state.order.ruleId?'rule:'+state.order.ruleId:'common:'+state.order.metric);
    }
    function describe(r,query){
      const metric=r.kind==='metric'?t('metric.'+r.metric)+(r.measure==='rank'?' '+t('condition.rank'):''):r.kind==='attribute'?t(r.attribute==='school'||r.attribute==='club'?r.attribute+'.label':'filter.'+r.attribute):t('condition.kind.'+r.kind),operand=v=>v?.type==='student'?label(v.id):String(v?.value??'');
      const c={...query.common,...(r.override||{}),n:r.n},value=['story','attribute'].includes(r.kind)?r.kind==='story'?metadata.stories.find(s=>s.id===r.story)?.names?.ko||r.story:filters.options(r.attribute,{npc:query.common.npc}).find(([id])=>id===r.attributeValue)?.[1]||r.attributeValue:['available','unavailable'].includes(r.op)?'':operand(r.a)+(['between','outside'].includes(r.op)?' — '+operand(r.b):'');
      return metric+' '+t('condition.op.'+r.op)+' '+value+(r.kind==='metric'?' · '+(r.metric==='first'?t('first.period',{days:c.n}):c.from+' — '+c.to)+' · '+(r.metric==='adultShare'?t('condition.adult_context'):t('rating.'+c.rating))+(r.metric!=='first'&&Q.moving(r.metric)?' · '+t('units.days',{value:c.n}):''):r.kind==='costumes'?' · '+t('condition.count.'+r.countMode)+' · '+c.from+' — '+c.to:['releaseDays','pixivDays'].includes(r.kind)?' · '+t('rank.range_to')+': '+c.to:'');
    }
    function showErrors(errors){
      for(const r of allRules())if($('condition-'+r.id+'-error'))$('condition-'+r.id+'-error').textContent='';
      for(const error of errors)if(error.id&&$('condition-'+error.id+'-error'))$('condition-'+error.id+'-error').textContent=t('condition.error.'+error.code);
      $('condition-errors').textContent=errors.filter(e=>!e.id).map(e=>t('condition.error.'+e.code)).join(' ');
      $('condition-submit').disabled=!!errors.length||busy;
    }
    async function calculate(query,order,type){
      const requests=Q.requests(query,order),batches=await task(type,{requests,includeNPC:query.common.npc});
      return Q.evaluate({query,order,batches,catalog,metadata,matches:filters.matches,ranked:R.ranked,rankEligible:R.rankEligible,label});
    }
    function schedulePreview(){clearTimeout(timer);const token=++previewToken;showErrors(Q.validate(state.draft,catalog.scope));timer=setTimeout(async()=>{
      const query=clone(state.draft),errors=Q.validate(query,catalog.scope);if(errors.some(e=>['schema','context','limit'].includes(e.code)))return;
      try{const next=await calculate(query,state.order,'conditionPreview');if(disposed||token!==previewToken)return;preview=next;showErrors([...errors,...next.errors]);
        for(const r of allRules()){
          const host=$('condition-'+r.id+'-stats'),summary=next.summaries[r.id];if(!host)continue;
          $('condition-'+r.id+'-context').textContent=describe(r,state.draft);
          host.innerHTML=['story','attribute'].includes(r.kind)?'':`<span class="small">${tx('condition.reference_scope',{count:summary?.count||0,missing:summary?.missing||0})}</span>`+(summary?'<dl>'+['min','max','median','mean','std'].map(key=>'<div><dt>'+tx('condition.stat.'+key)+'</dt><dd>'+esc(numberText(summary[key],r,key==='std'))+'</dd></div>').join('')+'</dl>':'');
          for(const key of ['a','b'])if(r[key]?.type==='student'&&$('condition-'+r.id+'-'+key+'-resolved'))$('condition-'+r.id+'-'+key+'-resolved').textContent=t('condition.resolved',{value:numberText(next.resolved[r.id]?.[key],r)});
        }
      }catch(error){if(!disposed&&token===previewToken&&error.name!=='AbortError')$('condition-errors').textContent=t('condition.preview_failed');}
    },220);}
    async function submit(all){
      if(all&&state.draft.groups.length){state.draft.groups=[];drawRules();mark();}
      const query=clone(state.draft),errors=Q.validate(query,catalog.scope);if(errors.length){showErrors(errors);return;}
      if(!all&&!query.groups.length&&!Object.values(query.filters).some(Boolean)){$('condition-errors').textContent=t('condition.use_all');return;}
      state.order.override=null;state.order.ruleId=null;await run(query);
    }
    async function run(query){
      const token=++runToken,order=clone(state.order),host=$('condition-results-body'),before=host.getBoundingClientRect().height;busy=true;$('condition-submit').disabled=true;UI.busy(host,{message:t('loading.label'),minHeight:Math.max(360,before)});$('condition-csv').disabled=$('condition-png').disabled=true;
      try{const next=await calculate(query,order,'conditionMetrics');if(disposed||token!==runToken)return;
        if(next.errors.length){showErrors(next.errors);return;}
        state.submitted=query;next.order=order;result=next;persist();orderChoices();renderResults();$('condition-dirty').hidden=JSON.stringify(state.draft)===JSON.stringify(query);
      }catch(error){if(!disposed&&token===runToken&&error.name!=='AbortError')UI.failure(host,{I,error,retry:()=>run(query),id:'condition-retry'});}
      finally{if(!disposed&&token===runToken){busy=false;UI.ready(host);$('condition-submit').disabled=Q.validate(state.draft,catalog.scope).length>0;}}
    }
    const visible=()=>result?.rows.filter(r=>state.forms||!r.comparison)||[];
    function reading(row,key=result?.order?.metric||state.order.metric){if(row.value==null)return '—';return fmt(row.value,['total','peak','first'].includes(key)?0:key==='uniformity'?2:1)+(['share','effectivePresence','effectiveContribution','adultShare'].includes(key)?'%':key==='peakMultiplier'?t('units.multiplier'):'');}
    function renderResults(){
      if(!result||!state.submitted)return;const rows=visible(),host=$('condition-results-body');UI.ready(host);$('condition-forms-note').hidden=!rows.some(row=>row.comparison);
      const conditions=state.submitted.groups.map(g=>g.rules.map(r=>describe(r,state.submitted)).join(' '+t('condition.or_short')+' '));
      $('condition-submitted').innerHTML=`<p class="ui-scope">${esc(state.submitted.common.from+' — '+state.submitted.common.to+' · '+t('rating.'+state.submitted.common.rating)+' · '+t(state.submitted.common.npc?'npc.include':'section.playable'))}</p><details class="condition-query-summary"><summary>${tx('condition.submitted')}</summary><ul>${filters.chips({...state.submitted.filters,npc:state.submitted.common.npc}).map(([,text])=>'<li>'+esc(text)+'</li>').join('')}${conditions.map(c=>'<li>'+esc(c)+'</li>').join('')||'<li>'+tx('condition.all')+'</li>'}</ul></details>`;
      $('condition-result-title').textContent=t('condition.result_heading',{metric:t('metric.'+result.order.metric)});const orderedContext={...state.submitted.common,...(result.order.override||{}),n:result.order.n};$('condition-order-context').textContent=t('condition.order')+': '+(result.order.metric==='first'?t('first.period',{days:orderedContext.n}):orderedContext.from+' — '+orderedContext.to)+' · '+(result.order.metric==='adultShare'?t('condition.adult_context'):t('rating.'+orderedContext.rating))+(result.order.metric!=='first'&&Q.moving(result.order.metric)?' · '+t('units.days',{value:orderedContext.n}):'');
      $('condition-count').textContent=t('condition.result_count',{base:result.rows.filter(r=>!r.comparison).length,forms:result.rows.filter(r=>r.comparison).length,shown:rows.length,unknown:result.unknown});
      for(const b of content.querySelectorAll('[data-condition-view]'))b.setAttribute('aria-pressed',String(b.dataset.conditionView===state.view));
      host.innerHTML=!rows.length?UI.state({kind:'empty',message:t('empty.filtered'),detail:t('condition.empty_help')}):`<div class="condition-${state.view}">${rows.map(row=>`<article class="condition-result-card${row.comparison?' condition-result-comparison':''}"><a href="${esc(href(row.id))}"><img ${UI.portraitAttributes(image(row.id),126)} width="126" height="102" alt="" loading="lazy"><div class="condition-result-identity"><span><b>${row.rank==null?'—':'#'+row.rank+(row.comparison?'*':'')}</b> ${esc(label(row.id))}</span><strong>${esc(reading(row))}</strong></div></a>${state.submitted.groups.length?`<details><summary>${tx('condition.matched_values')}</summary><dl>${state.submitted.groups.flatMap(g=>g.rules).map(r=>'<div><dt>'+esc(r.kind==='metric'?t('metric.'+r.metric):t('condition.kind.'+r.kind))+'</dt><dd>'+esc(numberText(row.values[r.id],r))+'</dd></div>').join('')}</dl></details>`:''}</article>`).join('')}</div>`;
      $('condition-csv').disabled=$('condition-png').disabled=!rows.length||!!png;
    }
    function filename(kind){const c=state.submitted.common;return ['pixiv-condition-search',result.order.metric,c.from,c.to,c.rating,Q.moving(result.order.metric)?'order-'+result.order.n+'d':'no-order-window',c.npc?'npc':'playable',state.submitted.groups.some(g=>g.rules.some(r=>r.override||r.kind==='metric'&&Q.moving(r.metric)&&r.n!==result.order.n))?'mixed-contexts':'shared-context',state.forms?'forms':'base',snapshotId.slice(0,8)].join('_')+'.'+kind;}
    function exportCSV(){
      if(!state.submitted||!result)return;const c=state.submitted.common;
      const rows=[['entity_id','name','rank','comparison','ordering_metric','raw_value','condition_values','query_json','order_json','snapshot']];
      for(const row of visible())rows.push([row.id,label(row.id),row.rank,row.comparison,result.order.metric,row.value,JSON.stringify(row.values),JSON.stringify(state.submitted),JSON.stringify(result.order),snapshotId]);
      root.CharacterExports.csv(rows,filename('csv'));
    }
    async function exportPNG(){
      if(!state.submitted||!result||png)return;const rows=visible().slice(),mode=state.view,query=clone(state.submitted),order=clone(result.order),c=query.common,exportName=filename('png'),controller=new AbortController();png=controller;$('condition-png').disabled=true;
      try{const pages=Math.ceil(rows.length/100),preamble=[$('condition-order-context').textContent,...filters.chips({...query.filters,npc:c.npc}).map(([key,text])=>t(key==='q'?'search.label':key==='school'||key==='club'?key+'.label':'filter.'+key)+': '+text),...query.groups.map((g,i)=>t('condition.group',{number:i+1})+': '+g.rules.map(r=>describe(r,query)).join(' '+t('condition.or_short')+' '))],notes=[t('condition.rank_basis'),...(rows.some(row=>row.comparison)?[t('condition.forms_note')]:[])];
        for(let page=0;page<pages;page++)await root.CharacterImageExport.exportPNG({mode,title:t('condition.result_heading',{metric:t('metric.'+order.metric)}),subtitle:[c.from+' — '+c.to,t('rating.'+c.rating),t(c.npc?'npc.include':'section.playable'),t('condition.png_page',{page:page+1,total:pages})].join(' · '),preamble,sections:[{rows:rows.slice(page*100,(page+1)*100).map(row=>({rank:row.rank==null?'—':'#'+row.rank+(row.comparison?'*':''),label:label(row.id),value:reading(row,order.metric),image:image(row.id)}))}],notes,filename:exportName.replace('.png','_'+(page+1)+'.png'),signal:controller.signal});
      }catch(error){if(error.name!=='AbortError'&&!disposed)$('condition-count').textContent=t('export.png_error');}
      finally{if(png===controller)png=null;if(!disposed)renderResults();}
    }
    return {async open(params){disposed=false;busy=false;content.addEventListener('error',fallbackPortrait,true);try{read(params);await draw();}catch(error){UI.failure(content,{I,error,retry:()=>{state=fresh();result=preview=null;busy=false;draw();persist();},id:'condition-state-retry'});}},dispose(){disposed=true;content.removeEventListener('error',fallbackPortrait,true);previewToken++;runToken++;clearTimeout(timer);png?.abort();png=null;result=preview=null;}};
  }
})(typeof globalThis!=='undefined'?globalThis:this);
