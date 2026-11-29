/* Group selection and routing to the analytical profile. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterGroups=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clone=v=>JSON.parse(JSON.stringify(v)),DAY=86400,STORE='pixiv.groups.saved.v1',schoolOf=c=>globalThis.CharacterAffiliations.schoolOf(c);
  const containedScopes={
    shun_kid:['shun_swimsuit_kid'],
    shun_swimsuit:['shun_swimsuit_kid','shun_swimsuit_no_kid'],
    shun_no_kid:['shun_swimsuit_no_kid'],
    kisaki_kiki:['kisaki_kiki_swimsuit'],
    kisaki_swimsuit:['kisaki_kiki_swimsuit']
  };
  function scopeContains(cid,outer,inner){
    return outer===inner||outer===(cid==='kei'?'kei_whole':cid)||(containedScopes[outer]||[]).includes(inner);
  }
  function normalizeScopes(cid,values){
    const ids=[...new Set(values)];
    if(cid==='kei')return ids.includes('kei_whole')||(ids.includes('kei')&&ids.includes('kei_past'))?['kei_whole']:ids.sort();
    // Restored/preset unions keep the containing scope, independent of order.
    return ids.filter(id=>!ids.some(other=>other!==id&&scopeContains(cid,other,id))).sort();
  }
  function createDefinitions(catalog,data){
    const map=new Map();
    const add=(id,kind,meta,cid)=>{if(!map.has(id))map.set(id,{id,kind,meta,members:[]});map.get(id).members.push({id:cid});};
    for(const c of catalog.characters){if(c.enabled===false)continue;if(c.school?.id)add('school:'+c.school.id,'schools',c.school,c.id);for(const club of c.clubs||[])if(club.id)add('club:'+club.id,'clubs',club,c.id);if([1,2,3].includes(Number(c.year)))add('year:'+c.year,'templates',{year:Number(c.year)},c.id);}
    for(const c of catalog.characters){const school=schoolOf(c),group=school?.sourceClub?map.get('club:'+school.sourceClub):null;if(group){group.alsoSchool=true;group.schoolMeta=school;}}
    for(const group of data.groups)map.set(group.id,{...map.get(group.id),...group});
    return map;
  }
  function presetMembers(state,definitions,characters){
    const result={},groups=[];
    for(const id of state.groups){const group=definitions.get(id);if(!group)continue;
      const roster={};for(const member of group.members){const c=characters.get(member.id);if(!c||c.enabled===false||(!state.npc&&!c.playable))continue;
        const restricted=member.scopes?.some(e=>e!==member.id),scopes=restricted?(state.forms?member.scopes:[]):member.scopes||[member.id];
        if(scopes.length){roster[member.id]=scopes;result[member.id]=normalizeScopes(member.id,[...(result[member.id]||[]),...scopes]);}
      }groups.push(roster);
    }
    if(state.multi&&state.combine==='intersection')for(const cid of Object.keys(result)){
      if(groups.some(roster=>!roster[cid])){delete result[cid];continue;}
      // Intersect students, not artwork sets. Keep explicit restricted choices
      // instead of broadening them through a school/year's whole-student entry.
      const narrow=groups.map(roster=>roster[cid]).filter(scopes=>!(scopes.length===1&&scopes[0]===cid));
      if(narrow.length)result[cid]=normalizeScopes(cid,narrow.flat());
    }
    return result;
  }
  function selectedMembers(state,definitions,characters){
    const result=presetMembers(state,definitions,characters);
    const childScopes=new Set((definitions.get('template:children')?.members||[]).flatMap(m=>m.scopes||[]));
    for(const [cid,ids] of Object.entries(state.edits)){const c=characters.get(cid);if(!c||c.enabled===false||(!state.npc&&!c.playable)){delete result[cid];continue;}if(!ids.length||(!state.forms&&ids.every(id=>childScopes.has(id)))){delete result[cid];continue;}result[cid]=normalizeScopes(cid,state.forms?ids:[cid]);}
    return result;
  }
  function toggleScope(cid,id,current){
    const ids=normalizeScopes(cid,current);if(ids.includes(id))return ids.filter(x=>x!==id);
    if(cid==='kei')return id==='kei_whole'?[id]:normalizeScopes(cid,[...ids.filter(x=>x!==cid&&x!=='kei_whole'),id]);
    // The latest explicit choice replaces comparable scopes in either direction.
    // Partial overlaps and disjoint scopes retain their deduplicated union.
    return normalizeScopes(cid,[...ids.filter(x=>!scopeContains(cid,x,id)&&!scopeContains(cid,id,x)),id]);
  }
  function chooseGroup(state,id){
    if(state.groups.includes(id))state.groups=state.groups.filter(value=>value!==id);
    else if(state.multi)state.groups=[...state.groups,id];
    else{state.groups=[id];state.edits={};state.label='';}
  }
  function scopeStatus(cid,id,current,forms){
    if(current.includes(id))return 'selected';
    // Covered forms are presentation only, including Shun's nested subsets.
    return forms&&current.some(outer=>scopeContains(cid,outer,id))?'included':'unselected';
  }
  function normalizedMembers(ids,entities){const byStudent=new Map();for(const id of ids){const e=entities.get(id);if(!e)throw Error('Unknown group scope');if(!byStudent.has(e.characterId))byStudent.set(e.characterId,[]);byStudent.get(e.characterId).push(id);}return [...byStudent].flatMap(([cid,scopes])=>normalizeScopes(cid,scopes));}
  const memberKey=(ids,entities)=>JSON.stringify(normalizedMembers(ids,entities).sort());
  function groupNameCandidate(id,label,members,entities,characters,includeNPC){
    const source=normalizedMembers(members,entities).filter(id=>characters.get(entities.get(id).characterId)?.enabled!==false);
    if(new Set(source.map(id=>entities.get(id).characterId)).size<2)return null;
    const eligible=source.filter(id=>includeNPC||characters.get(entities.get(id).characterId)?.playable);
    return eligible.length?{id,label,members:eligible,memberKey:memberKey(eligible,entities)}:null;
  }
  function matchingGroup(ids,candidates,entities,preferred=[]){
    if(!ids.length)return null;
    const key=memberKey(ids,entities),matches=candidates.filter(group=>(group.memberKey||memberKey(group.members,entities))===key);
    return preferred.map(id=>matches.find(group=>group.id===id)).find(Boolean)||matches[0]||null;
  }
  function nameCandidates({catalog,definitions,studentFilters,Filters,I,label,npc,forms}){
    const entities=new Map(catalog.entities.map(e=>[e.id,e])),characters=new Map(catalog.characters.map(c=>[c.id,c])),result=[];
    const add=(id,text,members)=>{const candidate=groupNameCandidate(id,text,members,entities,characters,npc);if(candidate)result.push(candidate);};
    // Naming aliases only: factual club membership and selection stay intact.
    const clubAlternates={'club:SPTF':['himari','eimi'],'club:GameDev':['momoi','midori','yuzu','arisu']};
    for(const group of definitions.values()){
      const id='group:'+group.id,text=label(group);add(id,text,Object.values(presetMembers({groups:[group.id],npc:true,forms},definitions,characters)).flat());
      const alternate=clubAlternates[group.id];if(alternate?.every(id=>entities.has(id)&&characters.get(id)?.enabled!==false))add(id,text,alternate);
      if(group.id==='school:Abydos')add(id,text,Object.values(presetMembers({groups:[group.id],npc:true,forms},definitions,characters)).flat().filter(scope=>entities.get(scope)?.characterId!=='shiroko_terror'));
    }
    const base={...Filters.defaults(),npc,forms};
    for(const key of Filters.keys.filter(key=>key!=='q'))for(const [value,text] of studentFilters.options(key,base)){
      const criteria={...base,[key]:value},ids=catalog.entities.filter(e=>{const c=characters.get(e.characterId);return c&&c.enabled!==false&&(forms||e.id===c.id)&&studentFilters.matches(c,criteria,e);}).map(e=>e.id);
      add('filter:'+key+':'+value,['yes','no'].includes(value)?I.t('filter.'+key)+' '+text:text,ids);
    }
    return result;
  }
  function create(env){
    const {content,catalog,data,I18n:I,name,entityName,groupName,searchIndex,task,esc,fmt,stamp,date}=env,UI=window.CharacterUI,Dates=window.CharacterDates;
    const t=(key,p)=>I.t(key,p),tx=(key,p)=>esc(t(key,p)),chars=new Map(catalog.characters.map(c=>[c.id,c])),entities=new Map(catalog.entities.map(e=>[e.id,e]));
    let definitions=createDefinitions(catalog,data),saved=[],state,undo=null,version=0,currentPath='/groups',resizeObserver,profilePanel=null,dragPoint=null,dragFrame=null;
    const Filters=window.CharacterFilters,studentFilters=Filters.create({catalog,data,I,groupName,searchIndex,esc});
    const defaults=()=>({npc:true,forms:false,multi:false,combine:'union',groups:[],edits:{},...Filters.defaults(),label:'',from:catalog.scope.start,to:catalog.scope.end,rating:'all',n:UI.windowDays(),chartN:UI.windowDays(),chartMetric:'cumulative',chartFirst:true,chartRelease:false,day:catalog.scope.end,daySelected:false,chartLines:['$group'],xfrom:catalog.scope.start,xto:catalog.scope.end,rankMetric:'total',rankView:'bar',selectionScroll:0,paneLeft:0,paneRight:0});
    const label=g=>g.kind==='saved'?g.name:g.labelKey?t(g.labelKey):g.kind==='schools'?groupName(g.meta,'school'):g.kind==='clubs'?groupName(g.meta,'club'):t('groups.year',{year:g.meta.year});
    const collator=()=>new Intl.Collator(I.language,{numeric:true,sensitivity:'base'});
    const affiliations=()=>window.CharacterAffiliations.create(catalog.characters,{label:groupName,collator:collator(),includeNPC:state.npc});
    const selection=()=>selectedMembers(state,definitions,chars);
    const ids=()=>Object.values(selection()).flat();
    function url(path=currentPath){return '#'+path+'?'+new URLSearchParams({s:JSON.stringify(state)});}
    function persist(){UI.replaceState({...history.state,scroll:scrollY},'',url());try{sessionStorage.setItem('groups.draft',JSON.stringify(state));}catch(_){}}
    function validateIds(values){if(!Array.isArray(values)||values.length>catalog.entities.length||values.some(id=>typeof id!=='string'||!entities.has(id)||chars.get(entities.get(id).characterId)?.enabled===false))throw Error(t('groups.invalid_members'));return [...new Set(values)];}
    function validateName(value){const name=typeof value==='string'?value.normalize('NFC').trim():'';if(!name||name.length>100||!/[\p{L}\p{N}]/u.test(name)||/[\u0000-\u001f\u007f]/.test(name))throw Error(t('groups.invalid_name'));return name;}
    function validateSaved(value){if(value?.schemaVersion!==1||value.kind!=='student-group')throw Error(t('groups.invalid_file'));const name=validateName(value.name),members=validateIds(value.members);if(!members.length)throw Error(t('groups.empty'));return {schemaVersion:1,kind:'student-group',name,members};}
    function upsertSaved(value){const index=saved.findIndex(row=>row.name===value.name);if(index<0){if(saved.length>=100)throw Error(t('groups.save_limit'));saved.push(value);return saved.length-1;}saved[index]=value;return index;}
    function loadSaved(){let warning='';try{const value=JSON.parse(localStorage.getItem(STORE)||'[]');if(!Array.isArray(value)||value.length>100)throw Error(t('groups.invalid_file'));saved=value.map((row,index)=>({...validateSaved(row),id:'saved:'+index}));}catch(error){saved=[];warning=error.message;}definitions=createDefinitions(catalog,data);for(const row of saved){const grouped={};for(const id of row.members){const e=entities.get(id);(grouped[e.characterId]??=[]).push(id);}definitions.set(row.id,{id:row.id,kind:'saved',name:row.name,members:Object.entries(grouped).map(([id,scopes])=>({id,scopes}))});}return warning;}
    function readState(params){const next=defaults(),raw=params.get('s');if(params.get('fresh')==='1')return next;if(raw){if(raw.length>60000)throw Error(t('groups.invalid_file'));const v=JSON.parse(raw);Filters.read(next,v);for(const key of ['paneLeft','paneRight'])if(Number.isFinite(v[key]))next[key]=Math.max(0,Math.min(1000000,v[key]));if(Number.isFinite(v.selectionScroll))next.selectionScroll=Math.max(0,Math.min(1000000,v.selectionScroll));for(const k of ['npc','forms','multi','daySelected','chartFirst','chartRelease'])if(typeof v[k]==='boolean')next[k]=v[k];for(const k of ['q','school','club','label'])if(typeof v[k]==='string')next[k]=v[k].slice(0,k==='label'?100:200);if(!Array.isArray(v.groups)||v.groups.some(id=>!definitions.has(id)))throw Error(t('groups.invalid_members'));next.groups=[...new Set(v.groups)];if(!v.edits||Array.isArray(v.edits)||typeof v.edits!=='object')throw Error(t('groups.invalid_file'));for(const [cid,values] of Object.entries(v.edits)){if(!chars.has(cid)||validateIds(values).some(e=>entities.get(e).characterId!==cid))throw Error(t('groups.invalid_members'));next.edits[cid]=normalizeScopes(cid,values);}if(Dates.parse(Dates.digits(v.from||''),catalog.scope.start,catalog.scope.end))next.from=v.from;if(Dates.parse(Dates.digits(v.to||''),next.from,catalog.scope.end))next.to=v.to;if(['all','safe','adult'].includes(v.rating))next.rating=v.rating;}else if(params.has('g')){if(!definitions.has(params.get('g')))throw Error(t('groups.invalid_members'));next.groups=[params.get('g')];}else{try{const draft=sessionStorage.getItem('groups.draft');if(draft){const restored=JSON.parse(draft);restored.n=restored.chartN=UI.windowDays();return readState(new URLSearchParams({s:JSON.stringify(restored)}));}}catch(_){}}
      if(raw){const v=JSON.parse(raw);for(const key of ['n','chartN'])if(v[key]!=null)next[key]=UI.normalizeWindowDays(v[key]);for(const key of ['xfrom','xto','day']){const length=Math.round((stamp(catalog.scope.end)-stamp(catalog.scope.start))/86400)+1,limits=globalThis.CharacterTimeline.bounds(length),origin=stamp(catalog.scope.start),min=key==='day'?catalog.scope.start:date(origin+limits.first*86400),max=key==='day'?catalog.scope.end:date(origin+limits.last*86400);if(Dates.parse(Dates.digits(v[key]||''),min,max))next[key]=v[key];}if(next.xfrom>next.xto)[next.xfrom,next.xto]=[next.xto,next.xfrom];if(['cumulative','ipShare','rolling','rollingMean'].includes(v.chartMetric))next.chartMetric=v.chartMetric;if(!v.day)next.day=next.xto;if(Array.isArray(v.chartLines))next.chartLines=[...new Set(v.chartLines.filter(id=>typeof id==='string'))].filter(id=>id!=='$group').slice(0,10);if(v.chartLines?.includes('$group'))next.chartLines.unshift('$group');if(['total','share','commonMean','mean','pixivDays','releaseDays','peak','selectedDay','selectedWindow'].includes(v.rankMetric))next.rankMetric=v.rankMetric;if(['selectedDay','selectedWindow'].includes(next.rankMetric)&&!next.daySelected)next.rankMetric='total';if(['bar','grid'].includes(v.rankView))next.rankView=v.rankView;}if(raw){const v=JSON.parse(raw);if(v.n==null&&v.chartN!=null)next.n=UI.normalizeWindowDays(v.chartN);}next.n=UI.windowDays(next.n);next.chartN=next.n;if(raw&&JSON.parse(raw).combine==='intersection')next.combine='intersection';if(['0','1'].includes(params.get('npc')))next.npc=params.get('npc')==='1';const origin=stamp(catalog.scope.start),length=Math.round((stamp(catalog.scope.end)-origin)/86400)+1,view=globalThis.CharacterTimeline.limit((stamp(next.xfrom)-origin)/86400,(stamp(next.xto)-origin)/86400,length);next.xfrom=date(origin+view.first*86400);next.xto=date(origin+view.last*86400);return next;
    }
    function scopeLabel(cid,values){return values.length===1&&values[0]===cid?(cid==='kei'?t('groups.kei_current'):t('groups.whole')):values.map(entityName).join(' + ');}
    function title(){if(state.label.trim())return state.label.trim();const members=ids();if(new Set(members.map(id=>entities.get(id).characterId)).size===1)return members.map(entityName).join(' + ');const preferred=[...state.groups.map(id=>'group:'+id),...Filters.keys.filter(key=>key!=='q'&&state[key]).reverse().map(key=>'filter:'+key+':'+state[key])];return matchingGroup(members,nameCandidates({catalog,definitions,studentFilters,Filters,I,label,npc:state.npc,forms:state.forms}),entities,preferred)?.label||t('groups.custom');}
    function changed(){return Object.keys(state.edits).length>0;}
    function announce(message,error=false){const el=content.querySelector('#groups-status');if(el){el.textContent=message;el.classList.toggle('error',error);}if(error&&message===t('groups.invalid_name')){const input=content.querySelector('#group-name'),note=content.querySelector('#group-name-error');if(input&&note){input.setAttribute('aria-invalid','true');note.textContent=message;note.hidden=false;}}}
    function paneScroll(save=true){for(const pane of content.querySelectorAll('.group-selector [data-pane]')){if(save)state[pane.dataset.pane]=pane.scrollTop;else pane.scrollTop=state[pane.dataset.pane]||0;}}
    function filters(){return `<fieldset class="context settings-card compare-filter-settings"><legend>${tx('compare.filters')}</legend><div class="settings-row"><label class="settings-choice"><input id="group-npc" type="checkbox"${state.npc?' checked':''}>${tx('npc.include')}</label><label class="settings-choice"><input id="group-forms" type="checkbox"${state.forms?' checked':''}>${tx('groups.forms')}</label></div><div class="filters filter-toolbar">${studentFilters.controls('group-',state)}<button id="group-clear-filters">${globalThis.CharacterUI.action('filter.reset',tx('filter.reset'))}</button></div><p class="small muted">${tx('filter.intersection_hint')}</p></fieldset><div id="group-filter-chips" class="filter-chips"></div>`;}
    function renderSelection(){
      const oldScroll=scrollY,focusID=document.activeElement?.id;const selected=selection();paneScroll();stopDrag();
      content.innerHTML=`<div class="group-selection group-selector compare-editor"><div class="panel-heading"><h1>${tx('nav.groups')}</h1><p class="panel-description">${tx('groups.description')}</p></div><div class="compare-workspace">
        <section class="compare-construction compare-scroll-pane group-selected-pane" data-pane="paneLeft" data-group-drop="add" aria-labelledby="group-selected-title"><div class="section-heading"><h2 id="group-selected-title">${tx('groups.current_students')}</h2></div><div class="group-selection-actions"><button id="group-reset">${globalThis.CharacterUI.action('groups.reset',tx('groups.reset'))}</button><button id="group-undo"${undo?'':' disabled'}>${globalThis.CharacterUI.action('groups.undo',tx('groups.undo'))}</button><button id="group-revert">${globalThis.CharacterUI.action('groups.revert',tx('groups.revert'))}</button></div><p class="small muted">${tx('groups.selection_hint')} ${tx('groups.drag_hint')}</p><div id="group-chips" class="filter-chips"></div><p id="group-selection-count" class="small" role="status"></p><div id="group-member-grid" class="group-roster-sections"></div></section>
        <section class="compare-roster compare-scroll-pane" data-pane="paneRight" data-group-drop="remove" aria-labelledby="group-list-title"><h2 id="group-list-title">${tx('compare.students')}</h2>${filters()}<section class="group-roster-section compare-filtered-section"><h3 id="group-candidate-count"></h3><div class="compare-bulk"><button id="group-filter-all">${globalThis.CharacterUI.action('compare.select_all',tx('compare.select_all'))}</button></div></section><p id="groups-status" class="status" role="status"></p><div id="group-candidates"></div></section></div>
        <div class="group-view-dock"><button id="group-view"${Object.keys(selected).length>=2?'':' disabled'}><span id="group-action-count">${tx('groups.current_count',{count:Object.keys(selected).length})}</span><strong>${tx('groups.view')}</strong></button></div></div>`;
      content.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>choosePreset(b.dataset.preset));
      for(const [id,key] of [['group-npc','npc'],['group-forms','forms']])content.querySelector('#'+id).onchange=e=>{state[key]=e.target.checked;persist();renderSelection();};
      content.querySelector('#group-reset').onclick=()=>{undo=clone(state);state.groups=[];state.edits={};state.label='';persist();renderSelection();};
      content.querySelector('#group-undo').onclick=()=>{if(undo){const old=state;state=undo;undo=old;persist();renderSelection();}};
      content.querySelector('#group-revert').onclick=()=>{undo=clone(state);state.edits={};persist();refresh();};
      content.querySelector('#group-view').onclick=()=>{if(Object.keys(selection()).length>=2){paneScroll();state.selectionScroll=scrollY;persist();location.hash=url('/groups/profile');}};
      studentFilters.bind(content,'group-',state,()=>{persist();refresh();});
      content.querySelector('#group-clear-filters').onclick=()=>{Filters.clear(state);persist();renderSelection();content.querySelector('#group-search').focus({preventScroll:true});};
      const bulk=()=>{undo=clone(state);const current=selection();for(const id of filteredEntities){const e=entities.get(id);current[e.characterId]=normalizeScopes(e.characterId,[...(current[e.characterId]||[]),id]);state.edits[e.characterId]=current[e.characterId];}persist();refresh();};
      content.querySelector('#group-filter-all').onclick=bulk;
      wireDropTargets();
      refresh(false);
      paneScroll(false);if(focusID)content.querySelector('#'+focusID)?.focus({preventScroll:true});window.scrollTo(0,oldScroll);
    }
    function choosePreset(id){undo=clone(state);chooseGroup(state,id);persist();refresh();}
    function stopDrag(){dragPoint=null;if(dragFrame!=null)cancelAnimationFrame(dragFrame);dragFrame=null;document.removeEventListener('dragover',dragOver);document.removeEventListener('dragend',stopDrag);document.removeEventListener('drop',stopDrag);for(const pane of content.querySelectorAll('[data-group-drop]'))pane.classList.remove('is-drop-target');}
    function dragScroll(){if(!dragPoint)return;const {x,y}=dragPoint,under=document.elementFromPoint(x,y),pane=under?.closest('.compare-scroll-pane'),independent=pane&&getComputedStyle(pane).overflowY==='auto',bounds=independent?pane.getBoundingClientRect():{top:0,bottom:innerHeight},edge=56,direction=y<bounds.top+edge?-1:y>bounds.bottom-edge?1:0;if(direction){const distance=direction<0?bounds.top+edge-y:y-bounds.bottom+edge,speed=Math.min(20,Math.max(3,distance/3));if(independent)pane.scrollTop+=direction*speed;else window.scrollBy(0,direction*speed);}dragFrame=requestAnimationFrame(dragScroll);}
    function dragOver(event){if(dragPoint)dragPoint={x:event.clientX,y:event.clientY};}
    function beginDrag(event,payload){stopDrag();event.dataTransfer.setData('application/x-pixiv-group',JSON.stringify(payload));event.dataTransfer.effectAllowed=payload.source==='selected'?'move':'copy';dragPoint={x:event.clientX,y:event.clientY};document.addEventListener('dragover',dragOver);document.addEventListener('dragend',stopDrag);document.addEventListener('drop',stopDrag);dragFrame=requestAnimationFrame(dragScroll);}
    function wireDropTargets(){for(const pane of content.querySelectorAll('[data-group-drop]')){
      pane.ondragover=event=>{if(!Array.from(event.dataTransfer.types).includes('application/x-pixiv-group'))return;event.preventDefault();event.dataTransfer.dropEffect=event.dataTransfer.effectAllowed==='move'?'move':'copy';pane.classList.add('is-drop-target');};
      pane.ondragleave=event=>{if(!pane.contains(event.relatedTarget))pane.classList.remove('is-drop-target');};
      pane.ondrop=event=>{event.preventDefault();stopDrag();let payload;try{payload=JSON.parse(event.dataTransfer.getData('application/x-pixiv-group'));}catch(_){return;}const e=entities.get(payload.id),c=e&&chars.get(e.characterId);if(!c||c.enabled===false||(!state.npc&&!c.playable)||(!state.forms&&e.id!==c.id))return;const current=selection()[e.characterId]||[],next=pane.dataset.groupDrop==='remove'?(payload.source==='selected'?current.filter(id=>id!==e.id):current):current.includes(e.id)?current:toggleScope(e.characterId,e.id,current);if(JSON.stringify(current)===JSON.stringify(next))return;undo=clone(state);state.edits[e.characterId]=next;persist();refresh();};
    }}
    let filteredEntities=[];
    function refresh(captureScroll=true){
      if(captureScroll)paneScroll();
      const selected=selection(),baseline=presetMembers(state,definitions,chars),entries=[];
      const contextual=studentFilters.contextual(state);for(const id of state.groups)for(const m of definitions.get(id)?.members||[])for(const eid of [...(m.suggested||[]),...(m.scopes||[])])if(eid!==m.id)contextual.add(eid);
      for(const c of catalog.characters){if(c.enabled===false||(!state.npc&&!c.playable))continue;
        for(const e of catalog.entities.filter(e=>e.characterId===c.id&&(e.id===c.id||state.forms||contextual.has(e.id)))){
          const status=scopeStatus(c.id,e.id,selected[c.id]||[],state.forms),chosen=status==='selected',included=status==='included',original=scopeStatus(c.id,e.id,baseline[c.id]||[],state.forms)!=='unselected';
          const matched=studentFilters.matches(c,state,e);if(!matched&&!chosen&&!included&&!original)continue;
          const form=c.costumes.find(f=>f.id===e.id);entries.push({c,e,chosen,included,matched,disabled:!state.forms&&e.id!==c.id,portrait:form?.portrait||c.portrait});
        }
      }
      filteredEntities=entries.filter(row=>row.matched&&!row.disabled).map(row=>row.e.id);content.querySelector('#group-filter-all').disabled=!filteredEntities.length;
      entries.sort((a,b)=>Number(b.chosen)-Number(a.chosen)||collator().compare(entityName(a.e.id),entityName(b.e.id))||a.e.id.localeCompare(b.e.id));
      const focus=document.activeElement?.dataset?.groupEntity,oldScroll=scrollY,grid=content.querySelector('#group-member-grid'),order=affiliations();
      const card=(row,candidate=false)=>{const {c,e,chosen,included,disabled,portrait}=row;return `<button class="group-member${candidate?' compare-candidate'+(chosen||included?' is-occupied':'')+(chosen?' is-current':''):chosen?' selected':included?' included':''}" data-group-entity="${esc(e.id)}" data-group-source="${candidate?'candidate':'selected'}" draggable="${!disabled&&(candidate||chosen)}" aria-pressed="${included?'mixed':!!chosen}"${included?` aria-label="${esc(entityName(e.id))} · ${tx('groups.included_choice')}"`:''}${disabled?' disabled':''}>${portrait?`<img src="${esc(portrait)}" alt="" width="126" height="102" loading="lazy">`:''}<span>${esc(entityName(e.id))}</span>${disabled?`<small>${tx('groups.enable_forms')}</small>`:''}</button>`;};
      const rowOrder=(a,b)=>order.students(a.c,b.c)||collator().compare(name(a.c),name(b.c))||Number(b.chosen)-Number(a.chosen)||collator().compare(entityName(a.e.id),entityName(b.e.id));
      const chosenRows=entries.filter(row=>row.chosen||row.included).sort(rowOrder),excludedRows=entries.filter(row=>!row.chosen&&!row.included&&scopeStatus(row.c.id,row.e.id,baseline[row.c.id]||[],state.forms)!=='unselected').sort(rowOrder),schools=new Map();
      for(const row of entries.filter(row=>row.matched)){const school=schoolOf(row.c),key=school?.id||'';if(!schools.has(key))schools.set(key,{school,rows:[]});schools.get(key).rows.push(row);}
      const section=(role,title,rows,empty='')=>`<section class="group-roster-section group-${role}-section" aria-labelledby="${role==='selected'?'group-selected-title':'group-'+role+'-heading'}">${role==='selected'?'':`<h3 id="group-${role}-heading">${tx(title)} <small>${tx('groups.member_count',{count:new Set(rows.map(row=>row.c.id)).size})}</small></h3>`}${rows.length?`<div class="group-member-grid">${rows.map(row=>card(row)).join('')}</div>`:UI.state({kind:'empty',message:t(empty)})}</section>`;
      grid.innerHTML=(state.forms?`<p class="group-members-key small"><span><i class="group-key-direct" aria-hidden="true"></i>${tx('groups.direct_choice')}</span><span><i class="group-key-included" aria-hidden="true"></i>${tx('groups.included_choice')}</span><span>${tx('groups.included_hint')}</span></p>`:'')+section('selected','groups.selected_students',chosenRows,'groups.no_selected_visible')+(excludedRows.length?section('excluded','groups.excluded_students',excludedRows):'');
      const candidates=content.querySelector('#group-candidates');candidates.innerHTML=[...schools].sort(([,x],[,y])=>order.school(x.school,y.school)).map(([id,group],index)=>`<section class="group-roster-section group-school-section" data-member-school="${esc(id)}" aria-labelledby="group-school-heading-${index}"><h3 id="group-school-heading-${index}">${esc(id?groupName(group.school,'school'):t('groups.unknown_school'))} <small>${tx('groups.member_count',{count:new Set(group.rows.map(row=>row.c.id)).size})}</small></h3><div class="group-member-grid">${group.rows.sort(rowOrder).map(row=>card(row,true)).join('')}</div></section>`).join('')||UI.state({kind:'empty',message:t('state.empty_help')});
      content.querySelector('#group-candidate-count').textContent=t('compare.filtered',{count:new Set(entries.filter(row=>row.matched).map(row=>row.c.id)).size});
      content.querySelectorAll('[data-group-entity]').forEach(b=>{b.onclick=()=>{const e=entities.get(b.dataset.groupEntity);undo=clone(state);state.edits[e.characterId]=toggleScope(e.characterId,e.id,selected[e.characterId]||[]);persist();refresh();};b.ondragstart=event=>{if(b.disabled||b.getAttribute('draggable')!=='true')return;beginDrag(event,{id:b.dataset.groupEntity,source:b.dataset.groupSource});};});
      if(focus){const target=[...content.querySelectorAll('[data-group-entity]')].find(b=>b.dataset.groupEntity===focus);target?.focus({preventScroll:true});}paneScroll(false);window.scrollTo(0,oldScroll);
      const n=Object.keys(selected).length,visible=new Set(entries.filter(e=>e.chosen).map(e=>e.c.id)).size,added=Object.keys(selected).filter(cid=>!baseline[cid]).length,removed=Object.keys(baseline).filter(cid=>!selected[cid]).length;
      content.querySelector('#group-selection-count').textContent=t('groups.selection_count',{count:n,visible,added,removed});content.querySelector('#group-action-count').textContent=t('groups.current_count',{count:n});
      content.querySelector('#group-view').disabled=n<2;content.querySelector('#group-view').title=n<2?t('groups.minimum_members'):'';content.querySelector('#group-revert').disabled=!changed();
      content.querySelectorAll('[data-preset]').forEach(b=>{const g=definitions.get(b.dataset.preset),on=state.groups.includes(g.id);b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
      content.querySelector('#group-chips').innerHTML=state.groups.map(id=>`<span class="filter-chip"><span>${esc(label(definitions.get(id)))}</span><button data-remove-group="${esc(id)}" aria-label="${tx('groups.remove_group',{name:label(definitions.get(id))})}">${UI.icon('close')}</button></span>`).join('')+state.groups.filter(id=>definitions.get(id).members.some(m=>m.suggested?.length)).map(id=>`<button data-associated="${esc(id)}"${state.forms?'':' disabled'}>${globalThis.CharacterUI.action('groups.use_forms',tx('groups.use_forms',{name:label(definitions.get(id))}))}</button>`).join('');
      content.querySelectorAll('[data-remove-group]').forEach(b=>b.onclick=()=>choosePreset(b.dataset.removeGroup));
      content.querySelectorAll('[data-associated]').forEach(b=>b.onclick=()=>{undo=clone(state);for(const m of definitions.get(b.dataset.associated).members)if(m.suggested)state.edits[m.id]=m.suggested;persist();refresh();});
      content.querySelector('#group-filter-chips').innerHTML=studentFilters.chips(state).map(([key,label])=>`<span class="filter-chip"><span>${esc(label)}</span><button data-clear-filter="${key}" aria-label="${tx('filter.remove',{filter:label})}">${UI.icon('close')}</button></span>`).join('');
      content.querySelectorAll('[data-clear-filter]').forEach(b=>b.onclick=()=>{state[b.dataset.clearFilter]='';persist();renderSelection();});
      content.querySelector('#group-undo').disabled=!undo;
    }
    function profile(){const selected=selection(),n=Object.keys(selected).length;if(n<2){currentPath='/groups';persist();renderSelection();announce(t(!n&&state.groups.length?'groups.no_eligible':'groups.minimum_members'));return;}
      profilePanel?.dispose();profilePanel=window.CharacterGroupProfile.create({...env,state,selected,persist,title:title(),partial:state.groups.some(id=>definitions.get(id)?.partial),editURL:url('/groups')});profilePanel.open();
    }
    function drawResults(){profilePanel?.resize();}
    function open(params,path='/groups'){profilePanel?.dispose();profilePanel=null;const entryScroll=history.state?.scroll;currentPath=path;version++;let warning=loadSaved();try{state=readState(params);}catch(error){state=defaults();warning=error.message;}const scroll=path==='/groups'&&!params.has('s')?0:entryScroll??(path==='/groups'?state.selectionScroll:0);persist();UI.replaceState({...history.state,scroll},'',location.href);if(path==='/groups/profile')profile();else{content.innerHTML='';renderSelection();}if(warning)announce(warning,true);}
    function dispose(){paneScroll();stopDrag();version++;resizeObserver?.disconnect();profilePanel?.dispose();profilePanel=null;}
    return {open,dispose,resize:drawResults};
  }
  return {createDefinitions,normalizeScopes,presetMembers,selectedMembers,toggleScope,chooseGroup,scopeContains,scopeStatus,groupNameCandidate,matchingGroup,nameCandidates,create};
});
