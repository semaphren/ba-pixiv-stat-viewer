/* Shared student-list filters; presentation never changes analytical cohorts. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CharacterFilters=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const keys=['q','school','club','year','official','glasses','ears','children','hair'];
  const colors=['red','pink','black','white','silver','blue','purple','blond','green','brown'];
  const defaults=()=>Object.fromEntries(keys.map(key=>[key,'']));
  function read(state,value={}){for(const key of keys)if(typeof value[key]==='string')state[key]=value[key].slice(0,200);return state;}
  function clear(state){Object.assign(state,defaults());}
  function create({catalog,data,I,groupName,searchIndex,esc}){
    const t=(k,p)=>I.t(k,p),A=globalThis.CharacterAffiliations,groups=data.groups||[],traits=data.traits||{};
    const official=groups.filter(g=>g.kind==='official'||g.alsoOfficial),children=groups.find(g=>g.id==='template:children');
    const col=()=>new Intl.Collator(I.language,{numeric:true,sensitivity:'base'});
    const member=(g,id)=>g?.members.find(m=>m.id===id);
    function options(key,state){
      const eligible=catalog.characters.filter(c=>c.enabled!==false&&(state.npc||c.playable)),map=new Map();
      if(key==='school'||key==='club'){
        for(const c of eligible){if(key==='club'&&state.school&&A.schoolOf(c)?.id!==state.school)continue;for(const g of key==='school'?[A.schoolOf(c)]:(c.clubs||[]))if(g?.id)map.set(g.id,g);}
        const order=A.create(catalog.characters,{label:groupName,collator:col(),includeNPC:state.npc});
        return [...map.values()].sort(key==='school'?order.school:(a,b)=>col().compare(groupName(a,'club'),groupName(b,'club'))).map(g=>[g.id,groupName(g,key)]);
      }
      if(key==='year')return [1,2,3].map(y=>[String(y),t('groups.year',{year:y})]);
      if(key==='official')return official.map(g=>[g.id,t(g.labelKey)]).sort((a,b)=>col().compare(a[1],b[1]));
      if(key==='hair')return colors.map(c=>[c,t('filter.hair.'+c)]);
      if(key==='ears')return ['no','yes','wolf_dog','cat','fox','other'].map(v=>[v,t('filter.ears.'+v)]);
      return ['yes','no'].map(v=>[v,t(key==='children'?'filter.children.'+v:'filter.'+v)]);
    }
    let measuringContext;
    function fitSelect(el){
      if(typeof getComputedStyle!=='function')return;
      if(!measuringContext)measuringContext=document.createElement('canvas').getContext('2d');
      const style=getComputedStyle(el),selected=el.options[el.selectedIndex]?.textContent||'',font=style.font||style.fontSize+' '+style.fontFamily;
      if(measuringContext)measuringContext.font=font;
      const textWidth=measuringContext?measuringContext.measureText(selected).width:selected.length*14;
      el.style.width=Math.ceil(textWidth+(parseFloat(style.paddingLeft)||0)+(parseFloat(style.paddingRight)||0)+30)+'px';
    }
    function sync(host,prefix,state){
      for(const key of keys.filter(k=>k!=='q')){const el=host.querySelector('#'+prefix+key);if(!el)continue;if(key==='hair'&&['orange','yellow_blond'].includes(state.hair))state.hair='blond';const rows=options(key,state);if(state[key]&&!rows.some(([id])=>id===state[key])&&(key!=='school'||catalog.characters.some(c=>A.schoolOf(c)?.id===state[key])))state[key]='';el.innerHTML=`<option value="">${esc(t(key==='school'||key==='club'?key+'.any':'filter.any'))}</option>`+rows.map(([id,label])=>`<option value="${esc(id)}"${state[key]===id?' selected':''}>${esc(label)}</option>`).join('');el.value=state[key];fitSelect(el);}
    }
    function controls(prefix,state){return `<div class="field search-field student-filter-field filter-q"><label for="${prefix}search">${esc(t('search.label'))}</label><input id="${prefix}search" type="search" value="${esc(state.q)}" placeholder="${esc(t('filter.search_hint'))}"></div>`+keys.filter(k=>k!=='q').map(key=>`<div class="field student-filter-field filter-${key}"><label for="${prefix+key}">${esc(t(key==='school'||key==='club'?key+'.label':'filter.'+key))}</label><select id="${prefix+key}"></select></div>`).join('');}
    function bind(host,prefix,state,update){for(const key of keys){const el=host.querySelector('#'+prefix+(key==='q'?'search':key));el[key==='q'?'oninput':'onchange']=e=>{state[key]=e.target.value;if(key==='school')state.club='';sync(host,prefix,state);update(key);};}sync(host,prefix,state);}
    function contextual(state){const result=new Set();for(const g of [official.find(g=>g.id===state.official),state.children==='yes'?children:null])for(const m of g?.members||[])for(const id of [...(m.scopes||[]),...(m.suggested||[])])result.add(id);return result;}
    function matches(c,state,e=null){
      if(state.school&&A.schoolOf(c)?.id!==state.school||state.club&&!(c.clubs||[]).some(g=>g.id===state.club)||state.year&&String(c.year)!==state.year)return false;
      if(state.official&&!member(official.find(g=>g.id===state.official),c.id))return false;
      const trait=traits[c.id],child=member(children,c.id);
      if(state.glasses&&(state.glasses==='unknown'?typeof trait?.glasses==='boolean':trait?.glasses!==(state.glasses==='yes')))return false;
      if(state.hair&&(state.hair==='blond'?!trait?.hairColors?.some(color=>['orange','blond','yellow_blond'].includes(color)):!trait?.hairColors?.includes(state.hair)))return false;
      if(state.ears){const v=state.ears;if(v==='unknown'?typeof trait?.animalEars==='boolean':v==='yes'?trait?.animalEars!==true:v==='no'?trait?.animalEars!==false:v==='other'?trait?.animalEars!==true||trait.animalEarTypes?.length:!trait?.animalEarTypes?.includes(v))return false;}
      if(state.children&&(state.children==='yes'?!child:!!child))return false;
      if(e&&state.children==='yes'&&child?.scopes?.length&&!child.scopes.some(id=>globalThis.CharacterGroups.scopeContains(c.id,id,e.id)))return false;
      return !state.q||searchIndex.matches(c.id,state.q)||(e&&globalThis.CharacterSearch.normalize(e.names?.[I.language]||e.names?.ko||'').includes(globalThis.CharacterSearch.normalize(state.q)));
    }
    function chips(state){return keys.filter(k=>state[k]).map(key=>[key,key==='q'?state.q:(options(key,state).find(([id])=>id===state[key])?.[1]||state[key])]);}
    return {controls,sync,bind,matches,contextual,chips,options};
  }
  return {keys,defaults,read,clear,create};
});
